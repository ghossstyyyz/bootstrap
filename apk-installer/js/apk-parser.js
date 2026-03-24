/**
 * apk-parser.js — APK / XAPK / APKS binary parser
 *
 * Parses:
 *   • ZIP structure (APK is a ZIP file)
 *   • Binary AndroidManifest.xml (AXML format) — no external deps
 *   • XAPK manifest.json (XApkPure bundles)
 *   • APKS bundles (Bundletool output)
 *
 * Returns rich metadata: package name, version, icon, permissions, features.
 */

'use strict';

// ─── ZIP Parser ───────────────────────────────────────────────────────────────
export class ZipReader {
  constructor(data) {
    this.data = data instanceof Uint8Array ? data : new Uint8Array(data);
    this._entries = null;
  }

  get entries() {
    if (!this._entries) this._entries = this._parseEntries();
    return this._entries;
  }

  _parseEntries() {
    const dv  = new DataView(this.data.buffer, this.data.byteOffset, this.data.byteLength);
    const len = this.data.length;

    // Find End of Central Directory (EOCD) signature: 0x06054b50
    let eocdOffset = -1;
    for (let i = len - 22; i >= 0; i--) {
      if (dv.getUint32(i, true) === 0x06054b50) { eocdOffset = i; break; }
    }
    if (eocdOffset === -1) throw new Error('Not a ZIP file');

    const cdCount  = dv.getUint16(eocdOffset + 8,  true);
    const cdOffset = dv.getUint32(eocdOffset + 16, true);

    const entries = new Map();
    let pos = cdOffset;

    for (let i = 0; i < cdCount; i++) {
      if (dv.getUint32(pos, true) !== 0x02014b50) break;
      const comprMethod  = dv.getUint16(pos + 10, true);
      const compSize     = dv.getUint32(pos + 20, true);
      const uncompSize   = dv.getUint32(pos + 24, true);
      const nameLen      = dv.getUint16(pos + 28, true);
      const extraLen     = dv.getUint16(pos + 30, true);
      const commentLen   = dv.getUint16(pos + 32, true);
      const localOffset  = dv.getUint32(pos + 42, true);
      const name         = new TextDecoder().decode(this.data.subarray(pos + 46, pos + 46 + nameLen));
      entries.set(name, { name, comprMethod, compSize, uncompSize, localOffset });
      pos += 46 + nameLen + extraLen + commentLen;
    }
    return entries;
  }

  getEntryData(name) {
    const entry = this.entries.get(name);
    if (!entry) return null;

    const dv        = new DataView(this.data.buffer, this.data.byteOffset, this.data.byteLength);
    const localPos  = entry.localOffset;
    if (dv.getUint32(localPos, true) !== 0x04034b50) throw new Error('Bad local file header');
    const nameLen   = dv.getUint16(localPos + 26, true);
    const extraLen  = dv.getUint16(localPos + 28, true);
    const dataStart = localPos + 30 + nameLen + extraLen;
    const raw       = this.data.subarray(dataStart, dataStart + entry.compSize);

    if (entry.comprMethod === 0) return raw; // stored
    if (entry.comprMethod === 8) {
      // deflate — use DecompressionStream (modern browsers)
      return this._inflate(raw, entry.uncompSize);
    }
    throw new Error(`Unsupported compression method: ${entry.comprMethod}`);
  }

  _inflate(data, expectedSize) {
    // Synchronous inflate via DecompressionStream + ReadableStream
    // Returns a Promise<Uint8Array>
    const ds = new DecompressionStream('deflate-raw');
    const writer = ds.writable.getWriter();
    const reader = ds.readable.getReader();
    writer.write(data);
    writer.close();

    const chunks = [];
    return (async () => {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
      }
      const out = new Uint8Array(chunks.reduce((s, c) => s + c.length, 0));
      let off = 0;
      for (const c of chunks) { out.set(c, off); off += c.length; }
      return out;
    })();
  }

  hasEntry(name) {
    return this.entries.has(name);
  }

  getEntryNames() {
    return [...this.entries.keys()];
  }
}

// ─── Binary XML (AXML) Parser ─────────────────────────────────────────────────
const CHUNK_TYPE = {
  STRING_POOL:       0x0001,
  XML:               0x0003,
  XML_RESOURCE_MAP:  0x0180,
  XML_START_NAMESPACE: 0x0100,
  XML_END_NAMESPACE:   0x0101,
  XML_START_ELEMENT:   0x0102,
  XML_END_ELEMENT:     0x0103,
  XML_CDATA:           0x0104,
};

const VALUE_TYPE = {
  NULL:      0x00, REFERENCE: 0x01, ATTRIBUTE: 0x02, STRING: 0x03,
  FLOAT:     0x04, DIMENSION:  0x05, FRACTION:  0x06,
  FIRST_INT: 0x10, INT_DEC:    0x10, INT_HEX:   0x11, INT_BOOL: 0x12,
  FIRST_COLOR: 0x1c, COLOR_ARGB8: 0x1c, COLOR_RGB8: 0x1d,
};

export class BinaryXmlParser {
  constructor(data) {
    this.buf  = data instanceof Uint8Array ? data : new Uint8Array(data);
    this.dv   = new DataView(this.buf.buffer, this.buf.byteOffset, this.buf.byteLength);
    this.strings = [];
  }

  parse() {
    let pos = 0;
    const events = [];

    // Check magic
    const magic = this.dv.getUint32(pos, true);
    if (magic !== 0x00080003 && magic !== 0x00090003) {
      throw new Error(`Not an AXML file (magic: 0x${magic.toString(16)})`);
    }

    while (pos < this.buf.length) {
      if (pos + 8 > this.buf.length) break;
      const chunkType   = this.dv.getUint16(pos,     true);
      const headerSize  = this.dv.getUint16(pos + 2, true);
      const chunkSize   = this.dv.getUint32(pos + 4, true);

      if (chunkSize === 0 || pos + chunkSize > this.buf.length) break;

      switch (chunkType) {
        case CHUNK_TYPE.STRING_POOL:
          this._parseStringPool(pos, chunkSize);
          break;
        case CHUNK_TYPE.XML_START_ELEMENT: {
          const evt = this._parseStartElement(pos);
          if (evt) events.push(evt);
          break;
        }
        case CHUNK_TYPE.XML_END_ELEMENT: {
          const name = this.strings[this.dv.getUint32(pos + 12, true)] || '';
          events.push({ type: 'end', name });
          break;
        }
      }
      pos += chunkSize;
    }
    return events;
  }

  _parseStringPool(pos, size) {
    const stringCount = this.dv.getUint32(pos + 8,  true);
    const styleCount  = this.dv.getUint32(pos + 12, true);
    const flags       = this.dv.getUint32(pos + 16, true);
    const stringsStart= this.dv.getUint32(pos + 20, true);
    const utf8Flag    = (flags & (1 << 8)) !== 0;

    const offsBase = pos + 28;
    const dataBase = pos + stringsStart;

    this.strings = [];
    for (let i = 0; i < stringCount; i++) {
      const strOff = this.dv.getUint32(offsBase + i * 4, true);
      this.strings.push(this._readString(dataBase + strOff, utf8Flag));
    }
  }

  _readString(pos, utf8) {
    if (utf8) {
      // skip utf16 len (1-2 bytes)
      let len8 = this.buf[pos++];
      if (len8 & 0x80) { len8 = ((len8 & 0x7F) << 8) | this.buf[pos++]; }
      // utf8 byte len
      let byteLen = this.buf[pos++];
      if (byteLen & 0x80) { byteLen = ((byteLen & 0x7F) << 8) | this.buf[pos++]; }
      return new TextDecoder('utf-8').decode(this.buf.subarray(pos, pos + byteLen));
    } else {
      // UTF-16LE
      let charLen = this.dv.getUint16(pos, true); pos += 2;
      if (charLen & 0x8000) {
        charLen = ((charLen & 0x7FFF) << 16) | this.dv.getUint16(pos, true);
        pos += 2;
      }
      const bytes = this.buf.subarray(pos, pos + charLen * 2);
      return new TextDecoder('utf-16le').decode(bytes);
    }
  }

  _parseStartElement(pos) {
    const line       = this.dv.getUint32(pos + 8,  true);
    const nsIdx      = this.dv.getInt32( pos + 12, true);
    const nameIdx    = this.dv.getUint32(pos + 16, true);
    const attrStart  = this.dv.getUint16(pos + 20, true);
    const attrSize   = this.dv.getUint16(pos + 22, true);
    const attrCount  = this.dv.getUint16(pos + 24, true);

    const name = this.strings[nameIdx] || `el_${nameIdx}`;
    const attrs = {};

    for (let i = 0; i < attrCount; i++) {
      const base      = pos + attrStart + i * attrSize;
      const attrNsIdx = this.dv.getInt32( base,      true);
      const attrNameI = this.dv.getUint32(base + 4,  true);
      const attrRawI  = this.dv.getInt32( base + 8,  true);
      const dataType  = this.dv.getUint8( base + 15);
      const data      = this.dv.getInt32( base + 16, true);

      const attrName = this.strings[attrNameI] || `attr_${attrNameI}`;
      let value;

      switch (dataType) {
        case VALUE_TYPE.STRING:
          value = (attrRawI >= 0 && attrRawI < this.strings.length)
            ? this.strings[attrRawI] : '';
          break;
        case VALUE_TYPE.INT_DEC:
        case VALUE_TYPE.FIRST_INT:
          value = data;
          break;
        case VALUE_TYPE.INT_HEX:
          value = `0x${(data >>> 0).toString(16)}`;
          break;
        case VALUE_TYPE.INT_BOOL:
          value = data !== 0;
          break;
        case VALUE_TYPE.REFERENCE:
          value = `@0x${(data >>> 0).toString(16)}`;
          break;
        default:
          value = data;
      }
      attrs[attrName] = value;
    }
    return { type: 'start', name, attrs, line };
  }
}

// ─── APK Info Extractor ───────────────────────────────────────────────────────
export class ApkParser {
  constructor(data) {
    this.data = data instanceof Uint8Array ? data : new Uint8Array(data);
  }

  async parse() {
    const zip = new ZipReader(this.data);
    const manifestRaw = zip.getEntryData('AndroidManifest.xml');
    if (!manifestRaw) throw new Error('AndroidManifest.xml not found');

    const manifest = manifestRaw instanceof Promise ? await manifestRaw : manifestRaw;
    const parser   = new BinaryXmlParser(manifest);
    const events   = parser.parse();

    const info = {
      packageName:   '',
      versionCode:   0,
      versionName:   '',
      minSdkVersion: 0,
      targetSdk:     0,
      label:         '',
      permissions:   [],
      features:      [],
      activities:    [],
      services:      [],
      isDebuggable:  false,
      hasInternet:   false,
      iconPath:      '',
      splitName:     '',
    };

    for (const evt of events) {
      if (evt.type !== 'start') continue;
      const a = evt.attrs;

      switch (evt.name) {
        case 'manifest':
          info.packageName  = a.package   || a['android:package']   || '';
          info.versionCode  = a.versionCode || a['android:versionCode'] || 0;
          info.versionName  = a.versionName || a['android:versionName'] || '';
          info.splitName    = a.split      || '';
          break;
        case 'uses-sdk':
          info.minSdkVersion = a.minSdkVersion || a['android:minSdkVersion'] || 0;
          info.targetSdk     = a.targetSdkVersion || a['android:targetSdkVersion'] || 0;
          break;
        case 'application':
          info.label        = a.label    || a['android:label'] || '';
          info.iconPath     = a.icon     || a['android:icon']  || '';
          info.isDebuggable = a.debuggable || a['android:debuggable'] || false;
          break;
        case 'uses-permission':
          { const perm = a.name || a['android:name'] || '';
            if (perm) {
              info.permissions.push(perm);
              if (perm === 'android.permission.INTERNET') info.hasInternet = true;
            }
          }
          break;
        case 'uses-feature':
          { const feat = a.name || a['android:name'] || '';
            if (feat) info.features.push({ name: feat, required: a.required !== false });
          }
          break;
        case 'activity':
          info.activities.push(a.name || a['android:name'] || '');
          break;
        case 'service':
          info.services.push(a.name || a['android:name'] || '');
          break;
      }
    }

    // Extract icon
    try {
      info.iconData = await this._extractIcon(zip, info.iconPath);
    } catch (_) {}

    // File size
    info.fileSizeBytes = this.data.length;

    return info;
  }

  async _extractIcon(zip, iconRef) {
    // Try common icon paths, highest density first
    const densities = ['xxxhdpi', 'xxhdpi', 'xhdpi', 'hdpi', 'mdpi'];
    const exts = ['png', 'webp', 'jpg'];

    for (const density of densities) {
      for (const ext of exts) {
        for (const prefix of ['res/mipmap-', 'res/drawable-']) {
          const path = `${prefix}${density}/ic_launcher.${ext}`;
          if (zip.hasEntry(path)) {
            const raw = zip.getEntryData(path);
            const data = raw instanceof Promise ? await raw : raw;
            return URL.createObjectURL(new Blob([data], { type: `image/${ext}` }));
          }
        }
      }
    }
    // Fallback: adaptive icon foreground
    const adaptives = zip.getEntryNames().filter(n =>
      n.match(/res\/mipmap-.*\/ic_launcher.*foreground\.(png|webp)/)
    );
    if (adaptives.length) {
      const raw  = zip.getEntryData(adaptives[0]);
      const data = raw instanceof Promise ? await raw : raw;
      const ext  = adaptives[0].endsWith('.webp') ? 'webp' : 'png';
      return URL.createObjectURL(new Blob([data], { type: `image/${ext}` }));
    }
    return null;
  }
}

// ─── XAPK Parser (xapkpure bundles) ──────────────────────────────────────────
export class XApkParser {
  constructor(data) {
    this.data = data instanceof Uint8Array ? data : new Uint8Array(data);
  }

  async parse() {
    const zip = new ZipReader(this.data);

    if (!zip.hasEntry('manifest.json')) throw new Error('Not an XAPK bundle');

    const manifestRaw  = zip.getEntryData('manifest.json');
    const manifestData = manifestRaw instanceof Promise ? await manifestRaw : manifestRaw;
    const manifest     = JSON.parse(new TextDecoder().decode(manifestData));

    const parts = [];
    for (const apk of (manifest.split_apks || [])) {
      const raw  = zip.getEntryData(apk.file);
      const data = raw instanceof Promise ? await raw : raw;
      parts.push({ name: apk.id || apk.file, data });
    }

    // If no split_apks, try to find APKs by name
    if (parts.length === 0) {
      for (const name of zip.getEntryNames()) {
        if (name.endsWith('.apk')) {
          const raw  = zip.getEntryData(name);
          const data = raw instanceof Promise ? await raw : raw;
          parts.push({ name, data });
        }
      }
    }

    return {
      packageName:  manifest.package_name,
      versionName:  manifest.version_name,
      versionCode:  manifest.version_code,
      label:        manifest.name,
      minSdkVersion: manifest.min_sdk_version,
      targetSdk:    manifest.target_sdk_version,
      permissions:  manifest.permissions || [],
      parts,
    };
  }
}

// ─── APKS Parser (bundletool output) ─────────────────────────────────────────
export class ApksParser {
  constructor(data) {
    this.data = data instanceof Uint8Array ? data : new Uint8Array(data);
  }

  async parse() {
    const zip = new ZipReader(this.data);
    const names = zip.getEntryNames();

    // Extract base APK + master splits
    const parts = [];
    const priority = ['splits/base-master.apk', 'base.apk'];
    for (const p of priority) {
      if (zip.hasEntry(p)) {
        const raw  = zip.getEntryData(p);
        const data = raw instanceof Promise ? await raw : raw;
        parts.push({ name: p.split('/').pop(), data });
      }
    }

    // Add remaining splits (language, density, abi)
    for (const name of names) {
      if (name.endsWith('.apk') && !priority.includes(name)) {
        // Only include master splits and base
        if (name.includes('master') || name === 'splits/base-master.apk') continue;
        const raw  = zip.getEntryData(name);
        const data = raw instanceof Promise ? await raw : raw;
        parts.push({ name: name.split('/').pop(), data });
      }
    }

    if (parts.length === 0) throw new Error('No APKs found in APKS bundle');

    // Get metadata from base APK
    let info = { parts };
    try {
      const baseIdx  = parts.findIndex(p => p.name === 'base-master.apk' || p.name === 'base.apk');
      if (baseIdx >= 0) {
        const baseParser = new ApkParser(parts[baseIdx].data);
        const baseInfo   = await baseParser.parse();
        info = { ...baseInfo, parts };
      }
    } catch (_) {}
    return info;
  }
}

// ─── Auto-detect and parse any APK-family file ───────────────────────────────
export async function parseApkFile(data, filename = '') {
  const u8 = data instanceof Uint8Array ? data : new Uint8Array(data);
  const ext = filename.toLowerCase().split('.').pop();

  // All formats are ZIP-based; check magic
  const dv = new DataView(u8.buffer, u8.byteOffset, Math.min(u8.byteLength, 8));
  if (dv.getUint32(0, true) !== 0x04034b50) {
    throw new Error('Not a ZIP-based file (APK/XAPK/APKS)');
  }

  if (ext === 'xapk') return { format: 'xapk', ...(await new XApkParser(u8).parse()) };
  if (ext === 'apks') return { format: 'apks', ...(await new ApksParser(u8).parse()) };

  // .apk or unknown → try manifest first
  const zip = new ZipReader(u8);
  if (zip.hasEntry('manifest.json')) {
    return { format: 'xapk', ...(await new XApkParser(u8).parse()) };
  }

  return { format: 'apk', parts: [{ name: 'base.apk', data: u8 }], ...(await new ApkParser(u8).parse()) };
}

// ─── Permissions metadata ─────────────────────────────────────────────────────
export const PERMISSION_CATEGORIES = {
  dangerous: [
    'android.permission.ACCESS_FINE_LOCATION',
    'android.permission.ACCESS_COARSE_LOCATION',
    'android.permission.ACCESS_BACKGROUND_LOCATION',
    'android.permission.CAMERA',
    'android.permission.RECORD_AUDIO',
    'android.permission.READ_CONTACTS',
    'android.permission.WRITE_CONTACTS',
    'android.permission.READ_CALL_LOG',
    'android.permission.WRITE_CALL_LOG',
    'android.permission.READ_PHONE_STATE',
    'android.permission.CALL_PHONE',
    'android.permission.SEND_SMS',
    'android.permission.RECEIVE_SMS',
    'android.permission.READ_SMS',
    'android.permission.READ_EXTERNAL_STORAGE',
    'android.permission.WRITE_EXTERNAL_STORAGE',
    'android.permission.READ_MEDIA_IMAGES',
    'android.permission.READ_MEDIA_VIDEO',
    'android.permission.READ_MEDIA_AUDIO',
    'android.permission.MANAGE_EXTERNAL_STORAGE',
    'android.permission.BODY_SENSORS',
    'android.permission.ACTIVITY_RECOGNITION',
    'android.permission.BLUETOOTH_SCAN',
    'android.permission.BLUETOOTH_CONNECT',
    'android.permission.USE_BIOMETRIC',
    'android.permission.USE_FINGERPRINT',
  ],
  network: [
    'android.permission.INTERNET',
    'android.permission.ACCESS_NETWORK_STATE',
    'android.permission.ACCESS_WIFI_STATE',
    'android.permission.CHANGE_WIFI_STATE',
    'android.permission.CHANGE_NETWORK_STATE',
  ],
  system: [
    'android.permission.INSTALL_PACKAGES',
    'android.permission.DELETE_PACKAGES',
    'android.permission.REQUEST_INSTALL_PACKAGES',
    'android.permission.QUERY_ALL_PACKAGES',
    'android.permission.READ_LOGS',
    'android.permission.DUMP',
    'android.permission.WRITE_SECURE_SETTINGS',
  ],
};

export function categorizePermissions(permissions) {
  const result = { dangerous: [], network: [], system: [], other: [] };
  for (const p of permissions) {
    if (PERMISSION_CATEGORIES.dangerous.includes(p))    result.dangerous.push(p);
    else if (PERMISSION_CATEGORIES.network.includes(p)) result.network.push(p);
    else if (PERMISSION_CATEGORIES.system.includes(p))  result.system.push(p);
    else result.other.push(p);
  }
  return result;
}

export function permissionLabel(perm) {
  const labels = {
    'android.permission.INTERNET':                  'Internet Access',
    'android.permission.ACCESS_FINE_LOCATION':      'Precise Location',
    'android.permission.ACCESS_COARSE_LOCATION':    'Approximate Location',
    'android.permission.ACCESS_BACKGROUND_LOCATION':'Background Location',
    'android.permission.CAMERA':                    'Camera',
    'android.permission.RECORD_AUDIO':              'Microphone',
    'android.permission.READ_CONTACTS':             'Read Contacts',
    'android.permission.WRITE_CONTACTS':            'Write Contacts',
    'android.permission.READ_PHONE_STATE':          'Phone State',
    'android.permission.CALL_PHONE':                'Make Calls',
    'android.permission.SEND_SMS':                  'Send SMS',
    'android.permission.RECEIVE_SMS':               'Receive SMS',
    'android.permission.READ_SMS':                  'Read SMS',
    'android.permission.READ_EXTERNAL_STORAGE':     'Read Storage',
    'android.permission.WRITE_EXTERNAL_STORAGE':    'Write Storage',
    'android.permission.MANAGE_EXTERNAL_STORAGE':   'Manage All Files',
    'android.permission.BODY_SENSORS':              'Body Sensors',
    'android.permission.ACTIVITY_RECOGNITION':      'Activity Recognition',
    'android.permission.BLUETOOTH_SCAN':            'Bluetooth Scan',
    'android.permission.BLUETOOTH_CONNECT':         'Bluetooth Connect',
    'android.permission.USE_BIOMETRIC':             'Biometrics',
    'android.permission.INSTALL_PACKAGES':          'Install Packages',
    'android.permission.REQUEST_INSTALL_PACKAGES':  'Request Install',
    'android.permission.QUERY_ALL_PACKAGES':        'Query All Packages',
    'android.permission.READ_LOGS':                 'Read System Logs',
    'android.permission.WRITE_SECURE_SETTINGS':     'Write Secure Settings',
    'android.permission.ACCESS_NETWORK_STATE':      'Network State',
    'android.permission.ACCESS_WIFI_STATE':         'WiFi State',
  };
  const short = perm.replace('android.permission.', '');
  return labels[perm] || short.replace(/_/g, ' ').toLowerCase()
    .replace(/\b\w/g, c => c.toUpperCase());
}

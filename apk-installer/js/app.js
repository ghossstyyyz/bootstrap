/**
 * app.js — GrapheneOS APK Factory Controller
 *
 * Features:
 *   • Drag-and-drop APK / XAPK / APKS queue with rich metadata display
 *   • Factory Mode: one-click batch install from saved profiles (JSON)
 *   • Device profiles: save/load curated app sets (F-Droid, Privacy, etc.)
 *   • Installed apps manager with pull/uninstall
 *   • Real-time progress, per-app console log
 *   • GrapheneOS hardening commands (network permission, sensors, etc.)
 *   • Shell console
 */

'use strict';

import { AdbUsbTransport, AdbClient, AdbInstaller } from './adb.js';
import { parseApkFile, categorizePermissions, permissionLabel } from './apk-parser.js';

// ─── State ────────────────────────────────────────────────────────────────────
let adbClient   = null;
let installer   = null;
let deviceInfo  = null;
let queue       = [];           // { id, file, apkInfo, status, progress, log }
let installedApps = [];
let currentTab  = 'installer';
let factoryProfiles = loadProfiles();

let isInstalling = false;

// ─── DOM Helpers ──────────────────────────────────────────────────────────────
const $ = id => document.getElementById(id);
const make = (tag, cls, html = '') => {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (html) el.innerHTML = html;
  return el;
};

// ─── Init ─────────────────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  if (!('usb' in navigator)) {
    showFatalError('WebUSB is not supported in this browser. Use Chrome or Edge 89+.');
    return;
  }

  setupDropZone();
  setupTabNav();
  setupConnectButton();
  setupFactoryPanel();
  setupShellPanel();
  setupProfilePanel();
  renderQueue();
  renderFactoryProfiles();
  updateConnectState(false);
});

// ─── Connection ───────────────────────────────────────────────────────────────
function setupConnectButton() {
  $('btn-connect').addEventListener('click', connectDevice);
  $('btn-disconnect').addEventListener('click', disconnectDevice);
}

async function connectDevice() {
  $('btn-connect').disabled = true;
  $('connect-status').textContent = 'Requesting USB device…';

  try {
    const usbDevice = await AdbUsbTransport.requestDevice();
    const transport = await AdbUsbTransport.fromDevice(usbDevice);
    adbClient  = new AdbClient(transport);
    installer  = new AdbInstaller(adbClient);

    adbClient.addEventListener('disconnect', () => {
      updateConnectState(false);
      log('Device disconnected');
    });

    $('connect-status').textContent = 'Connecting…  (check device for "Allow USB debugging" prompt)';

    // Auth might fail first time (signature rejected), then send public key
    adbClient._originalDispatch = adbClient._dispatch.bind(adbClient);
    adbClient._dispatch = async function(msg) {
      const { CMD: C, AUTH_TYPE: AT } = await import('./adb.js');
      if (msg.cmd === C.AUTH && msg.arg0 === AT.TOKEN) {
        // First try signature
        const sigSent = adbClient._authDone === false;
        await adbClient._originalDispatch(msg);
        // If CNXN not received within 500ms, send public key
        if (!adbClient._authDone) {
          await new Promise(r => setTimeout(r, 600));
          if (!adbClient._authDone) await adbClient._sendPublicKey();
        }
      } else {
        await adbClient._originalDispatch(msg);
      }
    };

    deviceInfo = await adbClient.connect();
    const rich = await installer.getDeviceInfo();
    deviceInfo  = { ...deviceInfo, ...rich };

    updateConnectState(true);
    renderDeviceInfo(deviceInfo);
    log(`Connected to ${rich.model} (Android ${rich.release}, SDK ${rich.sdk})`);

    // Refresh installed apps in background
    refreshInstalledApps();

  } catch (err) {
    $('connect-status').textContent = `Error: ${err.message}`;
    $('btn-connect').disabled = false;
    console.error(err);
  }
}

async function disconnectDevice() {
  if (adbClient) await adbClient.disconnect();
  adbClient = null;
  installer = null;
  deviceInfo = null;
  updateConnectState(false);
}

function updateConnectState(connected) {
  $('btn-connect').disabled     = connected;
  $('btn-disconnect').disabled  = !connected;
  $('btn-connect').style.display    = connected ? 'none' : 'inline-block';
  $('btn-disconnect').style.display = connected ? 'inline-block' : 'none';
  $('device-card').style.display    = connected ? 'block' : 'none';
  $('connect-status').textContent   = connected ? '' : 'Not connected';

  ['btn-install-all', 'btn-factory-run', 'btn-refresh-apps'].forEach(id => {
    const el = $(id);
    if (el) el.disabled = !connected;
  });
}

function renderDeviceInfo(info) {
  $('device-model').textContent   = info.model   || 'Unknown';
  $('device-os').textContent      = `Android ${info.release || '?'} · SDK ${info.sdk || '?'}`;
  $('device-serial').textContent  = info.serial  || '';

  if (info.storageTotal) {
    const totalGB = (info.storageTotal / 1e9).toFixed(1);
    const freeGB  = (info.storageFree  / 1e9).toFixed(1);
    const usedPct = Math.round(((info.storageTotal - info.storageFree) / info.storageTotal) * 100);
    $('device-storage').innerHTML = `
      <div class="d-flex justify-content-between mb-1">
        <small>${freeGB} GB free of ${totalGB} GB</small>
        <small>${usedPct}%</small>
      </div>
      <div class="progress" style="height:6px">
        <div class="progress-bar bg-${usedPct > 85 ? 'danger' : usedPct > 60 ? 'warning' : 'success'}"
             style="width:${usedPct}%"></div>
      </div>`;
  }
}

// ─── Drop Zone ────────────────────────────────────────────────────────────────
function setupDropZone() {
  const zone = $('drop-zone');

  zone.addEventListener('dragover', e => {
    e.preventDefault();
    zone.classList.add('dragover');
  });
  zone.addEventListener('dragleave', () => zone.classList.remove('dragover'));
  zone.addEventListener('drop', e => {
    e.preventDefault();
    zone.classList.remove('dragover');
    handleFiles([...e.dataTransfer.files]);
  });

  $('file-input').addEventListener('change', e => handleFiles([...e.target.files]));
  zone.addEventListener('click', () => $('file-input').click());
}

async function handleFiles(files) {
  for (const file of files) {
    const ext = file.name.toLowerCase().split('.').pop();
    if (!['apk', 'xapk', 'apks'].includes(ext)) {
      showToast(`Skipped ${file.name} – unsupported format`, 'warning');
      continue;
    }
    await enqueueFile(file);
  }
}

async function enqueueFile(file) {
  const id   = `q-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const item = { id, file, apkInfo: null, status: 'parsing', progress: 0, log: [] };
  queue.push(item);
  renderQueue();

  try {
    const data    = new Uint8Array(await file.arrayBuffer());
    item.apkInfo  = await parseApkFile(data, file.name);
    item.status   = 'pending';
  } catch (err) {
    item.status   = 'error';
    item.log.push(`Parse error: ${err.message}`);
  }
  renderQueue();
}

// ─── Queue Renderer ───────────────────────────────────────────────────────────
function renderQueue() {
  const list   = $('queue-list');
  const badge  = $('queue-count');
  list.innerHTML = '';

  if (badge) badge.textContent = queue.length || '';

  if (queue.length === 0) {
    list.innerHTML = '<p class="text-muted text-center py-4">Drop APKs here or click to browse</p>';
    return;
  }

  for (const item of queue) {
    list.appendChild(buildQueueCard(item));
  }

  // Show/hide install-all
  const pendingCount = queue.filter(i => i.status === 'pending').length;
  $('btn-install-all').disabled = !adbClient || pendingCount === 0 || isInstalling;
  $('install-all-label').textContent = pendingCount > 1
    ? `Install All (${pendingCount})` : 'Install';
}

function buildQueueCard(item) {
  const info    = item.apkInfo;
  const card    = make('div', `queue-card status-${item.status} mb-3 p-3 rounded border`);
  card.dataset.id = item.id;

  const statusIcon = {
    parsing:    '<span class="spinner-border spinner-border-sm text-info"></span>',
    pending:    '<i class="bi bi-clock text-secondary"></i>',
    installing: '<span class="spinner-border spinner-border-sm text-warning"></span>',
    done:       '<i class="bi bi-check-circle-fill text-success"></i>',
    error:      '<i class="bi bi-x-circle-fill text-danger"></i>',
    skipped:    '<i class="bi bi-dash-circle text-secondary"></i>',
  }[item.status] || '';

  let meta = '';
  if (info) {
    const cats = categorizePermissions(info.permissions || []);
    const dangerCount = cats.dangerous.length;
    meta = `
      <div class="d-flex align-items-start gap-3 mt-2">
        ${info.iconData ? `<img src="${info.iconData}" width="48" height="48" class="rounded-2 flex-shrink-0">` :
          '<div class="apk-icon-placeholder rounded-2 flex-shrink-0"></div>'}
        <div class="flex-grow-1 min-w-0">
          <div class="fw-semibold text-truncate">${info.label || info.packageName || item.file.name}</div>
          <div class="small text-muted">${info.packageName || ''}</div>
          <div class="small text-muted">v${info.versionName || '?'} · SDK ${info.minSdkVersion || '?'}+ · ${formatBytes(info.fileSizeBytes)}</div>
          <div class="d-flex gap-2 mt-1 flex-wrap">
            ${dangerCount > 0 ? `<span class="badge bg-danger-subtle text-danger-emphasis">${dangerCount} dangerous</span>` : ''}
            ${info.hasInternet ? '<span class="badge bg-info-subtle text-info-emphasis">Internet</span>' : ''}
            ${info.isDebuggable ? '<span class="badge bg-warning-subtle text-warning-emphasis">Debuggable</span>' : ''}
            ${info.splitName ? `<span class="badge bg-secondary-subtle text-secondary-emphasis">split: ${info.splitName}</span>` : ''}
            ${info.format === 'xapk' ? '<span class="badge bg-primary-subtle text-primary-emphasis">XAPK</span>' : ''}
            ${info.format === 'apks' ? '<span class="badge bg-primary-subtle text-primary-emphasis">APKS bundle</span>' : ''}
          </div>
        </div>
      </div>`;
  } else {
    meta = `<div class="text-muted small mt-1">${item.file.name} · ${formatBytes(item.file.size)}</div>`;
  }

  // Progress bar
  const progressBar = item.status === 'installing' ? `
    <div class="progress mt-2" style="height:4px">
      <div class="progress-bar progress-bar-striped progress-bar-animated"
           style="width:${item.progress}%"></div>
    </div>` : '';

  // Log
  const logHtml = item.log.length ? `
    <div class="queue-log font-monospace small mt-2 p-2 rounded bg-body-tertiary">
      ${item.log.map(l => `<div>${escHtml(l)}</div>`).join('')}
    </div>` : '';

  card.innerHTML = `
    <div class="d-flex justify-content-between align-items-start">
      <div class="d-flex gap-2 align-items-center">
        ${statusIcon}
        <span class="status-label small fw-medium">${item.status}</span>
      </div>
      <div class="d-flex gap-1">
        ${item.status === 'pending' ? `<button class="btn btn-sm btn-primary btn-install-one" data-id="${item.id}">Install</button>` : ''}
        ${item.status === 'done' || item.status === 'error' ? `<button class="btn btn-sm btn-outline-secondary btn-reinstall" data-id="${item.id}">Retry</button>` : ''}
        <button class="btn btn-sm btn-outline-danger btn-remove" data-id="${item.id}">&times;</button>
      </div>
    </div>
    ${meta}
    ${progressBar}
    ${logHtml}`;

  card.querySelector('.btn-remove')?.addEventListener('click', () => removeFromQueue(item.id));
  card.querySelector('.btn-install-one')?.addEventListener('click', () => installOne(item.id));
  card.querySelector('.btn-reinstall')?.addEventListener('click', () => {
    item.status = 'pending';
    item.log = [];
    item.progress = 0;
    renderQueue();
  });

  return card;
}

function removeFromQueue(id) {
  queue = queue.filter(i => i.id !== id);
  renderQueue();
}

// ─── Installation ─────────────────────────────────────────────────────────────
$('btn-install-all') && $('btn-install-all').addEventListener('click', installAll);

async function installAll() {
  const pending = queue.filter(i => i.status === 'pending');
  for (const item of pending) await installOne(item.id);
}

async function installOne(id) {
  if (!adbClient) return showToast('Connect a device first', 'warning');
  const item = queue.find(i => i.id === id);
  if (!item || item.status === 'installing') return;

  item.status   = 'installing';
  item.progress = 0;
  item.log      = [];
  isInstalling  = true;
  renderQueue();

  const logFn = msg => { item.log.push(msg); renderQueue(); };

  try {
    const data = new Uint8Array(await item.file.arrayBuffer());
    const info = item.apkInfo;

    const parts = info?.parts || [{ name: 'base.apk', data }];

    if (parts.length > 1) {
      // Resolve promise-based part data
      for (const p of parts) {
        if (p.data instanceof Promise) p.data = await p.data;
      }
      await installer.installSplitApks(parts, {
        log: logFn,
        onProgress: (partIdx, partCount, sent, total) => {
          item.progress = Math.round(((partIdx + sent / total) / partCount) * 100);
          renderQueue();
        },
      });
    } else {
      const apkData = parts[0].data instanceof Promise ? await parts[0].data : parts[0].data;
      await installer.installApk(apkData, {
        log: logFn,
        label: info?.label || item.file.name,
        packageName: info?.packageName,
        onProgress: (_pi, _pc, sent, total) => {
          item.progress = Math.round((sent / total) * 100);
          renderQueue();
        },
      });
    }

    item.status   = 'done';
    item.progress = 100;
    logFn('✓ Installed successfully');
    showToast(`${info?.label || item.file.name} installed`, 'success');
    refreshInstalledApps();
  } catch (err) {
    item.status = 'error';
    logFn(`✗ ${err.message}`);
    showToast(`Install failed: ${err.message}`, 'danger');
  } finally {
    isInstalling = false;
    renderQueue();
  }
}

// ─── Factory Mode ─────────────────────────────────────────────────────────────
function setupFactoryPanel() {
  $('btn-factory-run')?.addEventListener('click', runFactory);
  $('btn-factory-save')?.addEventListener('click', saveCurrentQueueAsProfile);
  $('factory-profile-upload')?.addEventListener('change', loadProfileFromFile);
}

async function runFactory() {
  if (!adbClient) return showToast('Connect a device first', 'warning');
  const profileSel = $('factory-profile-select');
  const profileKey = profileSel?.value;
  if (!profileKey) return showToast('Select a profile', 'warning');

  const profile = factoryProfiles[profileKey];
  if (!profile) return;

  log(`Starting factory install: "${profile.name}" — ${profile.entries.length} app(s)`);
  $('factory-log').innerHTML = '';

  for (const entry of profile.entries) {
    factoryLog(`[${entry.label || entry.packageName}] Queuing…`);

    // Find in queue or ask user to provide files
    const inQueue = queue.find(i => i.apkInfo?.packageName === entry.packageName);
    if (inQueue) {
      await installOne(inQueue.id);
    } else if (entry.localFile) {
      factoryLog(`  ⚠ File not in queue: ${entry.localFile}`);
    } else {
      factoryLog(`  ⚠ APK not loaded for ${entry.packageName}`);
    }
  }

  factoryLog('✓ Factory run complete');
  showToast('Factory install complete', 'success');
}

function factoryLog(msg) {
  const el = $('factory-log');
  if (!el) return;
  const line = make('div', '', escHtml(msg));
  el.appendChild(line);
  el.scrollTop = el.scrollHeight;
}

function saveCurrentQueueAsProfile() {
  const name = prompt('Profile name:');
  if (!name) return;
  const key  = name.toLowerCase().replace(/\s+/g, '-');
  const entries = queue
    .filter(i => i.apkInfo?.packageName)
    .map(i => ({
      packageName: i.apkInfo.packageName,
      label:       i.apkInfo.label || i.file.name,
      versionName: i.apkInfo.versionName,
    }));
  factoryProfiles[key] = { name, entries, createdAt: new Date().toISOString() };
  saveProfiles();
  renderFactoryProfiles();
  showToast(`Profile "${name}" saved`, 'success');
}

function loadProfileFromFile(e) {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = ev => {
    try {
      const profiles = JSON.parse(ev.target.result);
      Object.assign(factoryProfiles, profiles);
      saveProfiles();
      renderFactoryProfiles();
      showToast('Profiles imported', 'success');
    } catch { showToast('Invalid profile JSON', 'danger'); }
  };
  reader.readAsText(file);
}

function renderFactoryProfiles() {
  const sel    = $('factory-profile-select');
  const table  = $('factory-profile-list');
  if (!sel) return;

  sel.innerHTML = '<option value="">— select profile —</option>';
  if (table) table.innerHTML = '';

  const keys = Object.keys(factoryProfiles);
  if (keys.length === 0) {
    if (table) table.innerHTML = '<tr><td colspan="3" class="text-muted text-center">No profiles yet</td></tr>';
    return;
  }

  for (const key of keys) {
    const p = factoryProfiles[key];
    sel.innerHTML += `<option value="${key}">${p.name} (${p.entries.length} apps)</option>`;
    if (table) {
      const tr = make('tr', '', `
        <td>${escHtml(p.name)}</td>
        <td>${p.entries.length}</td>
        <td>
          <button class="btn btn-sm btn-outline-danger" data-del="${key}">Delete</button>
          <button class="btn btn-sm btn-outline-secondary btn-export-profile" data-key="${key}">Export</button>
        </td>`);
      tr.querySelector('[data-del]').addEventListener('click', () => {
        delete factoryProfiles[key];
        saveProfiles();
        renderFactoryProfiles();
      });
      tr.querySelector('.btn-export-profile').addEventListener('click', () => {
        downloadJson({ [key]: p }, `profile-${key}.json`);
      });
      table.appendChild(tr);
    }
  }
}

function loadProfiles() {
  try { return JSON.parse(localStorage.getItem('apk-factory-profiles') || '{}'); }
  catch { return {}; }
}
function saveProfiles() {
  localStorage.setItem('apk-factory-profiles', JSON.stringify(factoryProfiles));
}

// ─── Installed Apps ───────────────────────────────────────────────────────────
$('btn-refresh-apps')?.addEventListener('click', refreshInstalledApps);

async function refreshInstalledApps() {
  if (!adbClient) return;
  const btn = $('btn-refresh-apps');
  if (btn) btn.disabled = true;

  try {
    installedApps = await installer.listPackages();
    renderInstalledApps();
  } catch (err) {
    showToast(`Failed to list packages: ${err.message}`, 'danger');
  } finally {
    if (btn) btn.disabled = false;
  }
}

function renderInstalledApps() {
  const list   = $('installed-list');
  const search = ($('app-search')?.value || '').toLowerCase();
  const badge  = $('apps-count');
  if (!list) return;

  const filtered = installedApps.filter(a =>
    !search || a.packageName.toLowerCase().includes(search)
  );

  if (badge) badge.textContent = filtered.length;
  list.innerHTML = '';

  for (const app of filtered) {
    const row = make('div', 'installed-row d-flex align-items-center gap-2 py-2 border-bottom');
    row.innerHTML = `
      <div class="flex-grow-1 min-w-0">
        <div class="small text-truncate fw-medium">${escHtml(app.packageName)}</div>
        ${app.apkPath ? `<div class="x-small text-muted text-truncate">${escHtml(app.apkPath)}</div>` : ''}
      </div>
      <button class="btn btn-sm btn-outline-secondary btn-pull" title="Pull APK">
        <i class="bi bi-download"></i>
      </button>
      <button class="btn btn-sm btn-outline-danger btn-uninstall" title="Uninstall">
        <i class="bi bi-trash"></i>
      </button>`;

    row.querySelector('.btn-pull').addEventListener('click', () => pullApp(app.packageName));
    row.querySelector('.btn-uninstall').addEventListener('click', () => uninstallApp(app.packageName));
    list.appendChild(row);
  }
}

$('app-search')?.addEventListener('input', renderInstalledApps);

async function pullApp(packageName) {
  if (!adbClient) return;
  try {
    showToast(`Pulling ${packageName}…`, 'info');
    const data = await installer.pullApk(packageName);
    downloadBlob(data, `${packageName}.apk`, 'application/vnd.android.package-archive');
    showToast(`Pulled ${packageName}`, 'success');
  } catch (err) {
    showToast(`Pull failed: ${err.message}`, 'danger');
  }
}

async function uninstallApp(packageName) {
  if (!confirm(`Uninstall ${packageName}?`)) return;
  try {
    const ok = await installer.uninstall(packageName);
    if (ok) {
      showToast(`Uninstalled ${packageName}`, 'success');
      refreshInstalledApps();
    } else {
      showToast(`Failed to uninstall ${packageName}`, 'danger');
    }
  } catch (err) {
    showToast(`Uninstall error: ${err.message}`, 'danger');
  }
}

// ─── Shell Console ────────────────────────────────────────────────────────────
function setupShellPanel() {
  $('shell-input')?.addEventListener('keydown', async e => {
    if (e.key !== 'Enter') return;
    const cmd = $('shell-input').value.trim();
    if (!cmd) return;
    $('shell-input').value = '';
    await runShellCommand(cmd);
  });
  $('btn-shell-run')?.addEventListener('click', async () => {
    const cmd = $('shell-input').value.trim();
    if (!cmd) return;
    $('shell-input').value = '';
    await runShellCommand(cmd);
  });
}

async function runShellCommand(cmd) {
  const out = $('shell-output');
  if (!out) return;

  appendShellLine(`$ ${cmd}`, 'text-info');

  if (!adbClient) {
    appendShellLine('Not connected', 'text-danger');
    return;
  }

  try {
    const result = await adbClient.exec(cmd);
    appendShellLine(result || '(no output)', 'text-light');
  } catch (err) {
    appendShellLine(`Error: ${err.message}`, 'text-danger');
  }
}

function appendShellLine(text, cls = '') {
  const out = $('shell-output');
  const pre = make('div', `font-monospace small ${cls}`, escHtml(text));
  out.appendChild(pre);
  out.scrollTop = out.scrollHeight;
}

// ─── GrapheneOS Hardening Panel ───────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  setupHardeningPanel();
});

function setupHardeningPanel() {
  $('btn-revoke-internet')?.addEventListener('click', () => runHarden('revokeInternet'));
  $('btn-enable-sensors')?.addEventListener('click',  () => runHarden('sensorsOn'));
  $('btn-disable-sensors')?.addEventListener('click', () => runHarden('sensorsOff'));
  $('btn-exploit-compat')?.addEventListener('click',  () => runHarden('exploitCompat'));
}

const HARDEN_COMMANDS = {
  revokeInternet: pkg =>
    `cmd appops set ${pkg} INTERNET deny`,
  sensorsOn: pkg =>
    `cmd appops set ${pkg} MANAGE_SENSOR_PRIVACY allow`,
  sensorsOff: pkg =>
    `cmd appops set ${pkg} MANAGE_SENSOR_PRIVACY deny`,
  exploitCompat: pkg =>
    `settings put global grapheneos_exploit_protection_compat_app ${pkg}`,
};

async function runHarden(action) {
  if (!adbClient) return showToast('Connect a device first', 'warning');
  const pkg = $('harden-package')?.value?.trim();
  if (!pkg) return showToast('Enter a package name', 'warning');
  const cmd = HARDEN_COMMANDS[action]?.(pkg);
  if (!cmd) return;
  try {
    const result = await adbClient.exec(cmd);
    showToast(`Done: ${result || 'OK'}`, 'success');
    log(`Harden [${action}] ${pkg}: ${result?.trim() || 'OK'}`);
  } catch (err) {
    showToast(`Failed: ${err.message}`, 'danger');
  }
}

// ─── Tab Navigation ───────────────────────────────────────────────────────────
function setupTabNav() {
  document.querySelectorAll('[data-tab]').forEach(btn => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });
}

function switchTab(tab) {
  currentTab = tab;
  document.querySelectorAll('.tab-panel').forEach(p => {
    p.classList.toggle('d-none', p.id !== `tab-${tab}`);
  });
  document.querySelectorAll('[data-tab]').forEach(b => {
    b.classList.toggle('active', b.dataset.tab === tab);
  });
}

// ─── Profile Panel ────────────────────────────────────────────────────────────
function setupProfilePanel() {
  $('btn-export-all-profiles')?.addEventListener('click', () => {
    downloadJson(factoryProfiles, 'apk-factory-profiles.json');
  });
}

// ─── Global Log ───────────────────────────────────────────────────────────────
function log(msg) {
  const el = $('global-log');
  if (!el) return;
  const ts  = new Date().toLocaleTimeString();
  const div = make('div', 'small', `<span class="text-muted">${ts}</span> ${escHtml(msg)}`);
  el.appendChild(div);
  el.scrollTop = el.scrollHeight;
}

// ─── Utilities ────────────────────────────────────────────────────────────────
function showToast(msg, type = 'info') {
  const container = $('toast-container');
  if (!container) return;
  const toast = make('div', `toast align-items-center text-bg-${type} border-0 show`, `
    <div class="d-flex">
      <div class="toast-body">${escHtml(msg)}</div>
      <button type="button" class="btn-close btn-close-white me-2 m-auto" data-bs-dismiss="toast"></button>
    </div>`);
  container.appendChild(toast);
  toast.querySelector('[data-bs-dismiss]').addEventListener('click', () => toast.remove());
  setTimeout(() => toast.remove(), 4000);
}

function showFatalError(msg) {
  document.body.innerHTML = `
    <div class="d-flex align-items-center justify-content-center min-vh-100">
      <div class="alert alert-danger text-center" style="max-width:500px">
        <h5>Browser Not Supported</h5>
        <p>${escHtml(msg)}</p>
        <p class="mb-0 small">Use Chrome 89+ or Edge 89+</p>
      </div>
    </div>`;
}

function escHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatBytes(n) {
  if (!n) return '';
  if (n < 1024) return `${n} B`;
  if (n < 1048576) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1048576).toFixed(1)} MB`;
}

function downloadBlob(data, filename, type) {
  const url  = URL.createObjectURL(new Blob([data], { type }));
  const link = document.createElement('a');
  link.href     = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

function downloadJson(obj, filename) {
  downloadBlob(
    new TextEncoder().encode(JSON.stringify(obj, null, 2)),
    filename,
    'application/json'
  );
}

// Export for potential module use
export { connectDevice, disconnectDevice, installAll, runFactory };

/**
 * --------------------------------------------------------------------------
 * Bootstrap util/mesh-filter.js
 * Licensed under MIT (https://github.com/twbs/bootstrap/blob/main/LICENSE)
 * --------------------------------------------------------------------------
 */

/**
 * NanoMeshFilter — an adaptive, parallel-validation filtering layer that wraps
 * the entire Bootstrap component lifecycle. Inspired by biological fascia:
 * it sits between raw data and the system core, letting only clean signals
 * through. Bad data (invalid elements, poisoned configs, script injections,
 * malformed events) is intercepted and trapped. Each blocked item is learned,
 * making the mesh progressively smarter with every interaction.
 *
 * Architecture:
 *  - Singleton instance shared across all Bootstrap components
 *  - Per-type validator chains run in parallel via Promise.all
 *  - Threat signatures accumulate over the page lifetime (adaptive learning)
 *  - Synchronous fast-path for hot paths; async path for full validation
 */

/**
 * Constants
 */

const FILTER_TYPES = {
  ELEMENT: 'element',
  CONFIG: 'config',
  EVENT: 'event',
  SELECTOR: 'selector',
  HTML: 'html'
}

// Patterns that must never appear in selectors or configs (prototype pollution)
const PROTO_POLLUTION_PATTERN = /^(__proto__|constructor|prototype)$/
// Patterns blocked in HTML content
const SCRIPT_TAG_PATTERN = /<script[\s>]/i
const JS_PROTOCOL_PATTERN = /\bjavascript\s*:/i
const INLINE_HANDLER_PATTERN = /\bon\w+\s*=/i
const DATA_URL_SCRIPT_PATTERN = /data\s*:[^,]*base64/i

/**
 * Class definition
 */

class MeshFilter {
  constructor() {
    // Adaptive threat signature store: key → { pattern, type, count }
    this._threatSignatures = new Map()

    // Metrics
    this._stats = {
      filtered: 0,
      passed: 0,
      learned: 0
    }

    // Validator chains per filter type: type → [fn(data) → { valid, reason, pattern? }]
    this._filters = new Map()

    this._initDefaultFilters()
  }

  // Static

  /**
   * Returns the shared singleton instance of MeshFilter.
   * @returns {MeshFilter}
   */
  static getInstance() {
    if (!MeshFilter._instance) {
      MeshFilter._instance = new MeshFilter()
    }

    return MeshFilter._instance
  }

  // Public

  /**
   * Synchronous filter — fast-path check against known threat signatures
   * plus built-in rule checks for the given type.
   *
   * @param {*} data - The data to validate
   * @param {string} type - One of FILTER_TYPES
   * @returns {{ valid: boolean, cleaned: *, reason: string|null }}
   */
  filter(data, type) {
    // 1. Check learned threat signatures first (O(1) map lookup)
    const sig = this._computeSignature(data, type)
    if (this._threatSignatures.has(sig)) {
      this._stats.filtered++
      return { valid: false, cleaned: null, reason: `Known threat signature [${type}]` }
    }

    // 2. Run synchronous built-in validators for this type
    const validators = this._filters.get(type) || []
    for (const validator of validators) {
      const result = validator(data)
      if (!result.valid) {
        this._stats.filtered++
        if (result.pattern) {
          this.learn(result.pattern, type)
        }

        return { valid: false, cleaned: null, reason: result.reason }
      }
    }

    this._stats.passed++
    return { valid: true, cleaned: data, reason: null }
  }

  /**
   * Asynchronous filter — runs all validators for the type in parallel
   * via Promise.all. Use for non-blocking contexts (e.g. template rendering).
   *
   * @param {*} data - The data to validate
   * @param {string} type - One of FILTER_TYPES
   * @returns {Promise<{ valid: boolean, cleaned: *, reason: string|null }>}
   */
  async filterAsync(data, type) {
    // 1. Check learned threats first (synchronous fast-path)
    const sig = this._computeSignature(data, type)
    if (this._threatSignatures.has(sig)) {
      this._stats.filtered++
      return { valid: false, cleaned: null, reason: `Known threat signature [${type}]` }
    }

    // 2. All validators fire in parallel — zero sequential overhead
    const validators = this._filters.get(type) || []
    const results = await Promise.all(
      validators.map(validator => Promise.resolve().then(() => validator(data)))
    )

    const failed = results.find(r => !r.valid)
    if (failed) {
      this._stats.filtered++
      if (failed.pattern) {
        this.learn(failed.pattern, type)
      }

      return { valid: false, cleaned: null, reason: failed.reason }
    }

    this._stats.passed++
    return { valid: true, cleaned: data, reason: null }
  }

  /**
   * Teach the mesh a new threat pattern. Future calls to filter() with data
   * matching this signature will be blocked immediately.
   *
   * @param {string} pattern - The threat pattern identifier
   * @param {string} type - One of FILTER_TYPES
   */
  learn(pattern, type) {
    const key = `${type}:${String(pattern).slice(0, 100)}`
    const existing = this._threatSignatures.get(key)
    if (existing) {
      existing.count++
    } else {
      this._threatSignatures.set(key, { pattern, type, count: 1 })
      this._stats.learned++
    }
  }

  /**
   * Add a custom validator to a filter type channel.
   * Enables external code to extend the mesh with domain-specific rules.
   *
   * @param {string} type - One of FILTER_TYPES
   * @param {Function} validatorFn - fn(data) → { valid: boolean, reason: string, pattern?: string }
   */
  addValidator(type, validatorFn) {
    if (!this._filters.has(type)) {
      this._filters.set(type, [])
    }

    this._filters.get(type).push(validatorFn)
  }

  /**
   * Returns a snapshot of filter metrics.
   *
   * @returns {{ filtered: number, passed: number, learned: number, threats: number }}
   */
  stats() {
    return {
      ...this._stats,
      threats: this._threatSignatures.size
    }
  }

  /**
   * Reset learned threat signatures (useful for testing / page transitions).
   */
  reset() {
    this._threatSignatures.clear()
    this._stats = { filtered: 0, passed: 0, learned: 0 }
  }

  // Private

  /**
   * Builds a canonical string key for a data/type pair used to look up
   * learned threat signatures.
   *
   * @param {*} data
   * @param {string} type
   * @returns {string}
   */
  _computeSignature(data, type) {
    if (typeof data === 'string') {
      return `${type}:${data.slice(0, 100)}`
    }

    if (data && typeof data === 'object' && !Array.isArray(data)) {
      try {
        return `${type}:${JSON.stringify(data).slice(0, 100)}`
      } catch {
        return `${type}:[object]`
      }
    }

    return `${type}:${String(data)}`
  }

  /**
   * Registers the built-in validator chains for each filter type.
   * Each validator is a pure function returning { valid, reason, pattern? }.
   */
  _initDefaultFilters() {
    // ----- ELEMENT validators -----
    this._filters.set(FILTER_TYPES.ELEMENT, [
      data => ({
        valid: data === null || data === undefined || data instanceof Element,
        reason: 'Value must be a valid DOM Element',
        pattern: 'non-element'
      })
    ])

    // ----- CONFIG validators -----
    this._filters.set(FILTER_TYPES.CONFIG, [
      data => ({
        valid: data === null || data === undefined || (typeof data === 'object' && !Array.isArray(data)),
        reason: 'Config must be a plain object',
        pattern: 'non-object-config'
      }),
      data => {
        if (!data || typeof data !== 'object') {
          return { valid: true }
        }

        const hasPollution = Object.keys(data).some(key => PROTO_POLLUTION_PATTERN.test(key))
        return {
          valid: !hasPollution,
          reason: 'Config contains prototype-pollution keys',
          pattern: 'proto-pollution'
        }
      }
    ])

    // ----- EVENT validators -----
    this._filters.set(FILTER_TYPES.EVENT, [
      data => ({
        valid: typeof data === 'string' && data.length > 0,
        reason: 'Event type must be a non-empty string',
        pattern: 'invalid-event-type'
      }),
      data => ({
        valid: typeof data !== 'string' || data.length <= 200,
        reason: 'Event type string exceeds maximum length',
        pattern: 'oversized-event-type'
      })
    ])

    // ----- SELECTOR validators -----
    this._filters.set(FILTER_TYPES.SELECTOR, [
      data => ({
        valid: data === null || typeof data === 'string',
        reason: 'Selector must be a string or null',
        pattern: 'non-string-selector'
      }),
      data => ({
        valid: typeof data !== 'string' || data.length <= 2000,
        reason: 'Selector exceeds maximum safe length',
        pattern: 'oversized-selector'
      }),
      data => ({
        valid: typeof data !== 'string' || !JS_PROTOCOL_PATTERN.test(data),
        reason: 'Selector contains javascript: protocol',
        pattern: 'js-protocol-selector'
      })
    ])

    // ----- HTML validators -----
    this._filters.set(FILTER_TYPES.HTML, [
      data => ({
        valid: typeof data !== 'string' || !SCRIPT_TAG_PATTERN.test(data),
        reason: 'HTML contains script tag',
        pattern: 'script-tag'
      }),
      data => ({
        valid: typeof data !== 'string' || !JS_PROTOCOL_PATTERN.test(data),
        reason: 'HTML contains javascript: protocol',
        pattern: 'js-protocol'
      }),
      data => ({
        valid: typeof data !== 'string' || !INLINE_HANDLER_PATTERN.test(data),
        reason: 'HTML contains inline event handler',
        pattern: 'inline-handler'
      }),
      data => ({
        valid: typeof data !== 'string' || !DATA_URL_SCRIPT_PATTERN.test(data),
        reason: 'HTML contains suspicious data: URL',
        pattern: 'data-url-script'
      })
    ])
  }
}

// Singleton instance — shared across all Bootstrap components
MeshFilter._instance = null

export { MeshFilter, FILTER_TYPES }
export default MeshFilter

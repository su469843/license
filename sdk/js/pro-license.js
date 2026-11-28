/**
 * 尊重授权 · Pro License Client（ES256）
 * ---------------------------------------------------------------------------
 * 设计目标：
 *   1. 离线也能验证：授权令牌由服务端 ES256 签名，公钥钉在应用里。
 *   2. 限制不被轻易绕过：设备绑定 + 短有效期 + 撤销同步 + 时钟回拨检测。
 *   3. 尊重用户：只上传设备指纹哈希，不上传原始信息；离线有宽限。
 *
 * 浏览器 / Node 18+ / 支持 WebCrypto 的环境可直接使用。
 * React Native 等环境可通过 fingerprint / hash / verifySignature 注入实现。
 *
 * 注意：客户端授权只能提高破解成本，不能替代服务端校验。
 * 真正有价值的服务端资源，请用服务端 SDK 再验一次令牌与权益。
 */

const DAY_MS = 86400000;
const DEFAULT_ISSUER = 'pro-license';
const STATE_VERSION = 1;
const CLOCK_INTERVAL_MS = 6 * 60 * 60 * 1000;

const MESSAGES = {
  zh: {
    active: ['专业版已激活', '授权有效。'],
    offline_grace: [
      '当前处于离线宽限期',
      '请在宽限期内联网验证一次授权，专业功能会保持可用。',
    ],
    needs_online: [
      '需要联网验证',
      '离线时间较长，请连接网络刷新授权后继续使用专业版。你的数据不会丢失。',
    ],
    clock_tampered: [
      '系统时间似乎不正确',
      '专业版暂时无法验证。请把系统时间校准后联网重试。',
    ],
    expired: ['授权已到期', '数据与设置都会保留，续期后即可恢复专业版。'],
    revoked: ['授权已被暂停', '如果这是误操作，请联系开发者。'],
    inactive: ['设备已解绑', '此设备已不再处于激活状态，请重新激活。'],
    license_missing: ['找不到授权记录', '请联系开发者确认授权状态。'],
    device_mismatch: [
      '授权与当前设备不匹配',
      '此授权已绑定到另一台设备。可在原设备使用，或联系开发者释放设备。',
    ],
    invalid: ['授权凭证无效', '授权令牌可能损坏或被修改，请重新激活。'],
    not_activated: ['这是免费版', '输入授权密钥即可激活专业版。'],
    not_yet: ['授权尚未生效', '请稍后再试，或联系开发者确认开始时间。'],
  },
  en: {
    active: ['Pro activated', 'Your license is valid.'],
    offline_grace: [
      'Offline grace period',
      'Connect to the internet before the grace period ends to keep Pro features.',
    ],
    needs_online: [
      'Online check required',
      'You have been offline for a while. Connect to refresh the license. Your data is safe.',
    ],
    clock_tampered: [
      'System clock looks incorrect',
      'Pro features cannot be verified. Please fix the clock and reconnect.',
    ],
    expired: ['License expired', 'Your data is safe. Pro returns after renewal.'],
    revoked: ['License paused', 'If this is unexpected, please contact the developer.'],
    inactive: ['Device unbound', 'This device is no longer activated. Please activate again.'],
    license_missing: ['License not found', 'Please contact the developer.'],
    device_mismatch: [
      'License is bound to another device',
      'Use it on the original device, or ask the developer to release a seat.',
    ],
    invalid: ['Invalid license token', 'The token may be corrupted or modified. Please reactivate.'],
    not_activated: ['Free edition', 'Enter a license key to activate Pro.'],
    not_yet: ['License not active yet', 'Please try later or contact the developer.'],
  },
};

export class LicenseError extends Error {
  constructor(code, message, status = null, detail = null) {
    super(message);
    this.name = 'LicenseError';
    this.code = code;
    this.status = status;
    this.detail = detail;
  }
}

export function memoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    async getItem(key) {
      return map.has(key) ? map.get(key) : null;
    },
    async setItem(key, value) {
      map.set(key, String(value));
    },
    async removeItem(key) {
      map.delete(key);
    },
    _map: map,
  };
}

function defaultStorage() {
  try {
    const storage = globalThis.localStorage;
    if (storage) {
      return {
        async getItem(key) {
          return storage.getItem(key);
        },
        async setItem(key, value) {
          storage.setItem(key, String(value));
        },
        async removeItem(key) {
          storage.removeItem(key);
        },
      };
    }
  } catch {
    /* 隐私模式可能禁止 localStorage */
  }
  return memoryStorage();
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function b64urlToBytes(value) {
  const padded = value.replace(/-/g, '+').replace(/_/g, '/').padEnd(
    Math.ceil(value.length / 4) * 4,
    '=',
  );
  if (typeof atob === 'function') {
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return bytes;
  }
  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(padded, 'base64'));
  }
  throw new LicenseError('CRYPTO_UNAVAILABLE', '当前环境无法解码授权令牌。');
}

function bytesToHex(bytes) {
  return [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function defaultHash(text) {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new LicenseError(
      'CRYPTO_UNAVAILABLE',
      '当前环境没有 WebCrypto。请使用 HTTPS，或通过 ProLicense 的 hash 选项注入 SHA-256 实现。',
    );
  }
  const digest = await subtle.digest('SHA-256', encoder.encode(text));
  return bytesToHex(digest);
}

function randomId() {
  const cryptoObj = globalThis.crypto;
  if (cryptoObj?.randomUUID) return cryptoObj.randomUUID();
  if (cryptoObj?.getRandomValues) {
    const bytes = new Uint8Array(16);
    cryptoObj.getRandomValues(bytes);
    return bytesToHex(bytes);
  }
  return `dev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

function clampNumber(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(n)));
}

function normalizeServerStatus(status) {
  const allowed = [
    'revoked',
    'expired',
    'not_yet',
    'inactive',
    'license_missing',
    'device_mismatch',
  ];
  return allowed.includes(status) ? status : 'invalid';
}

export class ProLicense {
  constructor(options = {}) {
    if (!options.productId) {
      throw new LicenseError('MISSING_PRODUCT_ID', 'new ProLicense 需要 productId。');
    }
    if (!options.publicKey) {
      throw new LicenseError(
        'MISSING_PUBLIC_KEY',
        'new ProLicense 需要 publicKey（服务端设置页导出的 JWK）。',
      );
    }
    this.productId = String(options.productId);
    this.publicKey =
      typeof options.publicKey === 'string'
        ? JSON.parse(options.publicKey)
        : options.publicKey;
    let base = String(options.apiBase || '').replace(/\/+$/, '');
    if (/\/api\/v1$/.test(base)) base = base.slice(0, -'/api/v1'.length);
    this.apiBase = base;
    this.apiPath = options.apiPath || '/api/v1';
    this.appVersion = String(options.appVersion || '');
    this.deviceName = String(options.deviceName || '');
    this.locale = options.locale === 'en' ? 'en' : 'zh';
    this.issuer = options.issuer || DEFAULT_ISSUER;
    this.keyId = options.keyId || null;
    this.upgradeUrl = options.upgradeUrl || '';
    this.autoRefresh = options.autoRefresh !== false;
    this.clockToleranceMs = clampNumber(options.clockToleranceMs, 0, DAY_MS, 10 * 60 * 1000);
    this.storage = options.storage || defaultStorage();
    this.fetchImpl = options.fetch || globalThis.fetch?.bind(globalThis) || null;
    this.fingerprintFn = options.fingerprint || null;
    this.hashFn = options.hash || null;
    this.verifySignature = options.verifySignature || null;
    this.stateKey = options.stateKey || `prolicense:${this.productId}`;
    this.deviceIdKey = options.deviceIdKey || 'prolicense:device-id';

    this._state = null;
    this._claims = null;
    this._status = 'not_activated';
    this._fingerprintHash = null;
    this._lastError = null;
    this._cryptoKey = null;
    this._listeners = new Set();
    this._timer = null;
    this._initialized = false;
    this._epoch = 0;
  }

  // ---------------------------------------------------------------- 公共 API

  get status() {
    return this._status;
  }

  get edition() {
    return this._claims?.edition || null;
  }

  get licenseId() {
    return this._claims?.sub || null;
  }

  /** 当前授权令牌；调用服务端门禁时放在 Authorization: License <token>。 */
  get token() {
    return this._state?.token || null;
  }

  get fingerprintHash() {
    return this._fingerprintHash;
  }

  get daysLeft() {
    if (!this._claims) return null;
    if (!this._claims.licExp) return null;
    return Math.ceil((this._claims.licExp * 1000 - this.now()) / DAY_MS);
  }

  get features() {
    return { ...(this._claims?.features || {}) };
  }

  get limits() {
    return { ...(this._claims?.limits || {}) };
  }

  isPro() {
    return this.allowed() && this.edition !== 'free';
  }

  allowed() {
    return this._status === 'active' || this._status === 'offline_grace';
  }

  has(featureKey) {
    if (!this.allowed()) return false;
    const value = this._claims?.features?.[featureKey];
    if (value === true) return true;
    if (typeof value === 'number') return value > 0;
    return false;
  }

  limit(featureKey) {
    if (!this.allowed()) return 0;
    const value = this._claims?.features?.[featureKey];
    return typeof value === 'number' ? value : 0;
  }

  gate(featureKey) {
    const allowed = this.has(featureKey);
    return {
      allowed,
      value: allowed ? this._claims?.features?.[featureKey] : 0,
      reason: allowed ? null : this._status,
    };
  }

  message() {
    const table = MESSAGES[this.locale] || MESSAGES.zh;
    const entry = table[this._status] || table.invalid;
    return { title: entry[0], text: entry[1] };
  }

  onChange(listener) {
    if (typeof listener !== 'function') return () => {};
    this._listeners.add(listener);
    return () => this._listeners.delete(listener);
  }

  report() {
    const message = this.message();
    const allowed = this.allowed();
    return {
      status: this._status,
      allowed,
      isPro: this.isPro(),
      edition: this.edition,
      licensee: this._claims?.name || null,
      licenseId: this.licenseId,
      expiresAt: this._claims?.licExp ? new Date(this._claims.licExp * 1000).toISOString() : null,
      perpetual: Boolean(this._claims && !this._claims.licExp),
      daysLeft: this.daysLeft,
      features: allowed ? this.features : {},
      limits: allowed ? this.limits : {},
      fingerprintHash: this._fingerprintHash,
      upgradeUrl: this.upgradeUrl || null,
      message,
      lastCheckedAt: this._state?.lastCheckedAt || null,
      lastError: this._lastError || this._state?.lastError || null,
    };
  }

  async init({ refresh = this.autoRefresh } = {}) {
    this._state = await this.loadState();
    await this.ensureFingerprint();
    this._lastError = null;

    if (!this._state.token) {
      this._status = 'not_activated';
      this._claims = null;
      await this.saveState();
      this._initialized = true;
      this._emit();
      return this.report();
    }

    try {
      const { header, payload } = await this.verifyCompact(this._state.token);
      this.validateClaims(payload, header);
      const binding = await this.machineBinding(payload.sub, header.kid);
      if (payload.mch !== binding) {
        this._status = 'device_mismatch';
        this._claims = null;
        this._lastError = '设备指纹与授权绑定不匹配';
      } else {
        this._claims = payload;
        const clockTampered = this.detectClockTamper();
        let status = this.evaluate(payload);
        if (
          clockTampered &&
          !['revoked', 'inactive', 'license_missing'].includes(status)
        ) {
          status = 'clock_tampered';
        }
        this._status = status;
      }
    } catch (error) {
      this._status = 'invalid';
      this._claims = null;
      this._lastError = error.message;
    }

    if (this._status !== 'clock_tampered') {
      this._state.highWater = Math.max(this._state.highWater || 0, this.now());
    }
    await this.saveState();
    this._initialized = true;
    this._schedule();
    this._emit();

    if (refresh && this._state.token && this.fetchImpl) {
      this._backgroundRefresh();
    }
    return this.report();
  }

  async activate(licenseKey, { deviceName } = {}) {
    if (!licenseKey) {
      throw new LicenseError('MISSING_LICENSE_KEY', '请输入授权密钥。');
    }
    if (!this._state) this._state = await this.loadState();
    await this.ensureFingerprint();
    const epoch = ++this._epoch;
    const payload = await this.request('/activate', {
      method: 'POST',
      body: {
        productId: this.productId,
        licenseKey: String(licenseKey).trim(),
        fingerprintHash: this._fingerprintHash,
        deviceName: deviceName || this.deviceName,
        appVersion: this.appVersion,
        platform: this.detectPlatform(),
      },
    });
    if (epoch !== this._epoch) {
      throw new LicenseError('CONCURRENT_UPDATE', '授权状态已被其他操作更新，请重试。');
    }
    if (!payload.token) {
      throw new LicenseError('INVALID_RESPONSE', '服务器没有返回授权令牌。');
    }
    const applied = await this.applyToken(payload.token, payload.serverTime, epoch);
    if (!applied) {
      throw new LicenseError('CONCURRENT_UPDATE', '授权状态已被其他操作更新，请重试。');
    }
    this._state.activatedAt = new Date().toISOString();
    this._state.denied = null;
    await this.saveState();
    this._schedule();
    this._emit();
    return this.report();
  }

  async refresh() {
    if (!this._state) this._state = await this.loadState();
    if (!this._state.token) {
      throw new LicenseError('NOT_ACTIVATED', '当前没有可刷新的授权令牌。');
    }
    await this.ensureFingerprint();
    const startingToken = this._state.token;
    const epoch = this._epoch;
    let response;
    try {
      response = await this.request('/heartbeat', {
        method: 'POST',
        body: {
          token: this._state.token,
          fingerprintHash: this._fingerprintHash,
          productId: this.productId,
          appVersion: this.appVersion,
          deviceName: this.deviceName,
        },
      });
    } catch (error) {
      // 请求期间用户可能切换授权或解绑，旧请求的结果必须丢弃
      if (this._state.token !== startingToken || epoch !== this._epoch) {
        return this.report();
      }
      if (error instanceof LicenseError) {
        if (error.code === 'INVALID_TOKEN') {
          this._status = 'invalid';
          this._lastError = error.message;
          await this.saveState();
          this._emit();
          return this.report();
        }
        if (error.code === 'MACHINE_MISMATCH') {
          this._status = 'device_mismatch';
          this._lastError = error.message;
          await this.saveState();
          this._emit();
          return this.report();
        }
      }
      throw error;
    }

    if (this._state.token !== startingToken || epoch !== this._epoch) {
      return this.report();
    }

    if (response.valid && response.token) {
      const applied = await this.applyToken(
        response.token,
        response.serverTime,
        epoch,
      );
      if (!applied) return this.report();
      this._state.denied = null;
      await this.saveState();
      this._emit();
      this.syncRevocations().catch(() => {});
      return this.report();
    }

    this._status = normalizeServerStatus(response.status);
    this._lastError = response.reason || null;
    this._state.denied = {
      status: this._status,
      reason: response.reason || '',
      at: new Date().toISOString(),
    };
    this._state.lastCheckedAt = new Date().toISOString();
    this._state.lastError = this._lastError;
    await this.saveState();
    this._emit();
    return this.report();
  }

  async syncRevocations() {
    if (!this._state) this._state = await this.loadState();
    const response = await this.request(
      `/revocations?productId=${encodeURIComponent(this.productId)}`,
      { method: 'GET' },
    );
    if (!response.token) {
      throw new LicenseError('INVALID_RESPONSE', '撤销列表缺少签名。');
    }
    const { payload } = await this.verifyCompact(response.token);
    if (
      payload.v !== 1 ||
      payload.type !== 'revocations' ||
      payload.iss !== this.issuer ||
      !Array.isArray(payload.entries)
    ) {
      throw new LicenseError('INVALID_RESPONSE', '撤销列表格式不正确。');
    }
    const map = {};
    for (const entry of payload.entries) {
      if (entry && typeof entry.licenseId === 'string') {
        map[entry.licenseId] = entry.revokedAt || true;
      }
    }
    this._state.revocations = map;
    this._state.revocationSyncAt = Date.now();
    if (this._claims?.sub) {
      if (map[this._claims.sub]) {
        this._status = 'revoked';
      } else if (this._status === 'revoked' && !this._state.denied) {
        // 撤销列表已不再包含此授权（例如已恢复）
        this._status = this.evaluate(this._claims);
      }
    }
    await this.saveState();
    this._emit();
    return payload.entries.length;
  }

  async deactivate() {
    if (!this._state) this._state = await this.loadState();
    await this.ensureFingerprint();
    const epoch = ++this._epoch;
    if (this._state.token) {
      try {
        await this.request('/deactivate', {
          method: 'POST',
          body: {
            token: this._state.token,
            fingerprintHash: this._fingerprintHash,
            productId: this.productId,
          },
        });
      } catch (error) {
        if (!(error instanceof LicenseError) || error.code !== 'INVALID_TOKEN') {
          throw error;
        }
      }
    }
    // 请求期间如果用户又激活了另一份授权，不要把新状态清掉
    if (epoch !== this._epoch) return this.report();
    this._state.token = null;
    this._state.denied = null;
    this._state.lastError = null;
    this._claims = null;
    this._status = 'not_activated';
    await this.saveState();
    this._schedule();
    this._emit();
    return this.report();
  }

  destroy() {
    if (this._timer) clearInterval(this._timer);
    this._timer = null;
    this._listeners.clear();
  }

  // ---------------------------------------------------------------- 内部实现

  now() {
    return Date.now() + (this._state?.serverOffsetMs || 0);
  }

  detectClockTamper() {
    if (!this._state?.highWater) return false;
    return this._state.highWater - this.now() > this.clockToleranceMs;
  }

  evaluate(payload) {
    if (
      this._state?.denied &&
      ['revoked', 'inactive', 'expired', 'not_yet', 'license_missing'].includes(
        this._state.denied.status,
      )
    ) {
      return this._state.denied.status;
    }
    if (this._state?.revocations?.[payload.sub]) return 'revoked';

    const now = this.now();
    const nbf = Number(payload.nbf || payload.iat || 0) * 1000;
    if (now + this.clockToleranceMs < nbf) return 'not_yet';

    const graceMs = clampNumber(payload.graceDays, 0, 60, 0) * DAY_MS;
    const tokenExp = Number(payload.exp || 0) * 1000;
    const licenseExp = payload.licExp ? Number(payload.licExp) * 1000 : null;

    if (licenseExp && now > licenseExp + graceMs) return 'expired';
    if (now > tokenExp + graceMs) return 'needs_online';
    if (now > tokenExp) return 'offline_grace';
    return 'active';
  }

  validateClaims(payload, header) {
    if (!payload || typeof payload !== 'object') {
      throw new LicenseError('INVALID_TOKEN', '授权令牌内容为空。');
    }
    if (payload.v !== STATE_VERSION) {
      throw new LicenseError('INVALID_TOKEN', '授权令牌版本不受支持。');
    }
    if (payload.iss !== this.issuer) {
      throw new LicenseError('INVALID_TOKEN', '授权签发方不匹配。');
    }
    if (payload.aud !== this.productId) {
      throw new LicenseError('PRODUCT_MISMATCH', '此授权不属于当前产品。');
    }
    if (typeof payload.sub !== 'string' || !payload.sub) {
      throw new LicenseError('INVALID_TOKEN', '授权令牌缺少授权 ID。');
    }
    if (!payload.exp || !payload.mch) {
      throw new LicenseError('INVALID_TOKEN', '授权令牌缺少必要字段。');
    }
    if (this.keyId && header.kid && header.kid !== this.keyId) {
      throw new LicenseError('KEY_MISMATCH', '授权令牌使用的公钥与固定公钥不一致。');
    }
  }

  async verifyCompact(token) {
    const parts = String(token).split('.');
    if (parts.length !== 3) {
      throw new LicenseError('INVALID_TOKEN', '授权令牌格式不正确。');
    }
    let header;
    let payload;
    try {
      header = JSON.parse(decoder.decode(b64urlToBytes(parts[0])));
      payload = JSON.parse(decoder.decode(b64urlToBytes(parts[1])));
    } catch {
      throw new LicenseError('INVALID_TOKEN', '授权令牌无法解析。');
    }
    if (header.alg !== 'ES256' || header.typ !== 'JWT') {
      throw new LicenseError('INVALID_TOKEN', '授权令牌算法不受支持。');
    }
    const data = encoder.encode(`${parts[0]}.${parts[1]}`);
    const signature = b64urlToBytes(parts[2]);
    let valid = false;
    if (this.verifySignature) {
      valid = Boolean(await this.verifySignature(data, signature, this.publicKey));
    } else {
      const subtle = globalThis.crypto?.subtle;
      if (!subtle) {
        throw new LicenseError(
          'CRYPTO_UNAVAILABLE',
          '当前环境没有 WebCrypto。请使用 HTTPS，或通过 verifySignature 注入验证实现。',
        );
      }
      if (!this._cryptoKey) {
        this._cryptoKey = await subtle.importKey(
          'jwk',
          this.publicKey,
          { name: 'ECDSA', namedCurve: 'P-256' },
          false,
          ['verify'],
        );
      }
      valid = await subtle.verify(
        { name: 'ECDSA', hash: 'SHA-256' },
        this._cryptoKey,
        signature,
        data,
      );
    }
    if (!valid) {
      throw new LicenseError('INVALID_SIGNATURE', '授权令牌签名校验失败。');
    }
    return { header, payload };
  }

  async applyToken(token, serverTime, epoch = this._epoch) {
    const { header, payload } = await this.verifyCompact(token);
    this.validateClaims(payload, header);
    const binding = await this.machineBinding(payload.sub, header.kid);
    if (payload.mch !== binding) {
      throw new LicenseError('MACHINE_MISMATCH', '授权令牌与当前设备不匹配。');
    }
    // 异步验签期间可能发生了 activate / deactivate，放弃过期结果
    if (epoch !== this._epoch) return false;
    if (typeof serverTime === 'number' && Number.isFinite(serverTime)) {
      this._state.serverOffsetMs = serverTime - Date.now();
      this._state.highWater = Math.max(this._state.highWater || 0, serverTime);
    } else {
      this._state.highWater = Math.max(this._state.highWater || 0, this.now());
    }
    this._claims = payload;
    this._state.token = token;
    this._state.licenseId = payload.sub;
    this._state.denied = null;
    // 服务端刚刚确认令牌有效；清除该授权的旧撤销缓存（可能来自恢复授权前的快照）
    if (this._state.revocations) delete this._state.revocations[payload.sub];
    this._state.lastCheckedAt = new Date().toISOString();
    this._state.lastError = null;
    this._lastError = null;
    this._status = this.evaluate(payload);
    if (this.detectClockTamper()) this._status = 'clock_tampered';
    await this.saveState();
    return true;
  }

  async machineBinding(licenseId, kid) {
    const hash = await this.hashString(
      `${this._fingerprintHash}|${licenseId}|${kid || ''}|${this.productId}`,
    );
    return hash.toLowerCase();
  }

  async ensureFingerprint() {
    if (this._fingerprintHash) return this._fingerprintHash;
    let raw;
    if (this.fingerprintFn) {
      raw = String(await this.fingerprintFn());
    } else {
      const deviceId = await this.ensureDeviceId();
      const signals = await environmentSignals();
      raw = [deviceId, ...signals].join('|');
    }
    this._fingerprintHash = (await this.hashString(raw)).toLowerCase();
    return this._fingerprintHash;
  }

  async ensureDeviceId() {
    let id = await this.storage.getItem(this.deviceIdKey);
    if (!id) {
      id = randomId();
      await this.storage.setItem(this.deviceIdKey, id);
    }
    return id;
  }

  async hashString(text) {
    if (this.hashFn) return String(await this.hashFn(text));
    return defaultHash(text);
  }

  detectPlatform() {
    if (typeof navigator !== 'undefined' && navigator.platform) return navigator.platform;
    if (typeof process !== 'undefined' && process.platform) return process.platform;
    return '';
  }

  async loadState() {
    const raw = await this.storage.getItem(this.stateKey);
    if (!raw) {
      return {
        v: STATE_VERSION,
        token: null,
        licenseId: null,
        highWater: 0,
        serverOffsetMs: 0,
        revocations: {},
        denied: null,
        lastCheckedAt: null,
        lastError: null,
      };
    }
    try {
      const parsed = JSON.parse(raw);
      return {
        v: STATE_VERSION,
        token: parsed.token || null,
        licenseId: parsed.licenseId || null,
        highWater: Number(parsed.highWater) || 0,
        serverOffsetMs: Number(parsed.serverOffsetMs) || 0,
        revocations: parsed.revocations || {},
        denied: parsed.denied || null,
        lastCheckedAt: parsed.lastCheckedAt || null,
        lastError: parsed.lastError || null,
        activatedAt: parsed.activatedAt || null,
        refreshAfter: parsed.refreshAfter || null,
        revocationSyncAt: parsed.revocationSyncAt || null,
      };
    } catch {
      return {
        v: STATE_VERSION,
        token: null,
        licenseId: null,
        highWater: 0,
        serverOffsetMs: 0,
        revocations: {},
        denied: null,
        lastCheckedAt: null,
        lastError: '本地授权状态损坏',
      };
    }
  }

  async saveState() {
    await this.storage.setItem(this.stateKey, JSON.stringify(this._state));
  }

  async request(path, { method = 'GET', body } = {}) {
    if (!this.fetchImpl) {
      throw new LicenseError('FETCH_UNAVAILABLE', '当前环境没有 fetch，无法联网验证授权。');
    }
    const headers = {};
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    let response;
    try {
      response = await this.fetchImpl(`${this.apiBase}${this.apiPath}${path}`, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal:
          typeof AbortSignal !== 'undefined' && AbortSignal.timeout
            ? AbortSignal.timeout(10000)
            : undefined,
      });
    } catch (error) {
      throw new LicenseError('NETWORK', `无法连接授权服务器：${error.message}`);
    }
    let data = {};
    try {
      data = await response.json();
    } catch {
      /* 空响应 */
    }
    if (!response.ok) {
      throw new LicenseError(
        data.error?.code || `HTTP_${response.status}`,
        data.error?.message || `授权服务器返回错误（${response.status}）。`,
        response.status,
        data.error?.detail || null,
      );
    }
    return data;
  }

  _backgroundRefresh() {
    this.refresh()
      .then(() => {
        if (this._claims?.sub) this.syncRevocations().catch(() => {});
      })
      .catch(() => {
        /* 离线时保持本地状态，不打扰用户 */
      });
  }

  _schedule() {
    if (this._timer) clearInterval(this._timer);
    this._timer = null;
    if (!this.autoRefresh || !this._state?.token) return;
    this._timer = setInterval(() => {
      this._backgroundRefresh();
    }, CLOCK_INTERVAL_MS);
    if (typeof this._timer.unref === 'function') this._timer.unref();
  }

  _emit() {
    if (!this._initialized) return;
    const report = this.report();
    for (const listener of this._listeners) {
      try {
        listener(report);
      } catch {
        /* 监听器异常不应影响授权状态 */
      }
    }
  }
}

async function environmentSignals() {
  if (typeof navigator !== 'undefined') {
    const screenInfo =
      typeof screen !== 'undefined'
        ? `${screen.width}x${screen.height}x${screen.colorDepth || 0}`
        : '';
    let timezone = '';
    try {
      timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    } catch {
      /* ignore */
    }
    return [
      navigator.userAgent || '',
      navigator.platform || '',
      navigator.language || '',
      screenInfo,
      timezone,
      String(navigator.hardwareConcurrency || ''),
    ];
  }
  if (typeof process !== 'undefined' && process.versions?.node) {
    try {
      const os = await import('node:os');
      const cpu = os.cpus?.()[0]?.model || '';
      return [os.hostname?.() || '', os.platform?.() || '', os.arch?.() || '', cpu, String(os.totalmem?.() || '')];
    } catch {
      return ['node', process.platform || '', process.arch || ''];
    }
  }
  return ['unknown'];
}

export default ProLicense;
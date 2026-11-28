import {
  computeMachineBinding,
  signJws,
  verifyJws,
} from './crypto.js';
import { assert, HttpError } from './errors.js';
import {
  getEdition,
  getLicenseByKey,
  getLicense,
  getProduct,
  licenseStatus,
  resolveEntitlements,
} from './domain.js';
import {
  createRouter,
  RateLimiter,
  readJson,
  requestIp,
  sendError,
  sendJson,
} from './http.js';
import { clampInt, maskIp, normalizeLicenseKey, nowIso, randomId } from './util.js';

const MESSAGES = {
  expired: '授权已到期。你的数据与设置都会保留，续期后即可继续使用专业版。',
  revoked: '此授权已被暂停。如果这是误操作，请联系开发者。',
  not_yet: '授权尚未生效，请稍后再试，或联系开发者确认开始时间。',
  inactive: '此设备已不再处于激活状态，请重新激活。',
  license_missing: '签发记录不存在，请联系开发者。',
};

function fingerprintValid(value) {
  return typeof value === 'string' && /^[a-f0-9]{64}$/i.test(value.trim());
}

function requireFingerprint(value) {
  assert(fingerprintValid(value), 400, 'INVALID_FINGERPRINT', '设备指纹格式不正确。');
  return value.trim().toLowerCase();
}

function seatLimitError(license, maxDevices) {
  return new HttpError(
    403,
    'DEVICE_LIMIT',
    `已达到该授权允许的设备数量（${maxDevices} 台）。可以解绑旧设备，或联系开发者调整上限。`,
    { maxDevices },
  );
}

// ---------------------------------------------------------------------------
// 签发设备绑定的 ES256 紧凑令牌。令牌短有效期 + 设备绑定 + 可撤销。
// ---------------------------------------------------------------------------
function buildToken(db, license, edition, activation, keys, config) {
  const { features, limits } = resolveEntitlements(db, license, edition);
  const now = Date.now();
  const ttlMs = Math.max(1, Number(limits.tokenTtlDays) || 30) * 86400000;
  const licenseEnd = license.validUntil ? new Date(license.validUntil).getTime() : null;
  let exp = now + ttlMs;
  if (licenseEnd && exp > licenseEnd) exp = licenseEnd;
  const mch = computeMachineBinding(
    activation.fingerprintHash,
    license.id,
    keys.kid,
    license.productId,
  );
  const claims = {
    v: 1,
    iss: config.issuer,
    aud: license.productId,
    sub: license.id,
    jti: activation.tokenJti,
    iat: Math.floor(now / 1000),
    nbf: Math.floor(now / 1000),
    exp: Math.floor(exp / 1000),
    licExp: licenseEnd ? Math.floor(licenseEnd / 1000) : null,
    name: license.licensee.name,
    edition: license.editionKey,
    features,
    limits,
    mch,
    graceDays: Number(limits.graceDays) || 0,
  };
  return {
    token: signJws(claims, keys),
    claims,
    refreshAfter: Math.max(3600, Math.floor((exp - now) / 1000 / 3)),
  };
}

function licensePayload(db, license, edition, extras = {}) {
  const { features, limits } = resolveEntitlements(db, license, edition);
  return {
    id: license.id,
    productId: license.productId,
    edition: license.editionKey,
    editionName: edition?.name || license.editionKey,
    licenseeName: license.licensee.name,
    validFrom: license.validFrom,
    validUntil: license.validUntil || null,
    features,
    limits,
    ...extras,
  };
}

export function createClientApi(ctx) {
  const { store, keys, config } = ctx;
  const router = createRouter();
  const activateLimiter = new RateLimiter(60, 10 * 60 * 1000);
  const heartbeatLimiter = new RateLimiter(1200, 10 * 60 * 1000);
  const revokeLimiter = new RateLimiter(60, 10 * 60 * 1000);

  function enforce(limiter, req, res) {
    const result = limiter.take(
      requestIp(req, { trustProxy: config.trustProxy, trustProxyHops: config.trustProxyHops }),
    );
    if (!result.ok) {
      res.setHeader('Retry-After', String(result.retryAfter));
      throw new HttpError(429, 'RATE_LIMITED', '请求过于频繁，请稍后再试。');
    }
  }

  router.get('/health', async (req, res) => {
    sendJson(res, 200, { ok: true, service: 'pro-license', time: nowIso() });
  });

  router.get('/public-key', async (req, res) => {
    res.setHeader('Cache-Control', 'public, max-age=3600');
    sendJson(res, 200, {
      kid: keys.kid,
      alg: keys.alg,
      jwk: keys.jwk,
      pem: keys.publicPem,
    });
  });

  router.post('/activate', async (req, res) => {
    enforce(activateLimiter, req, res);
    const body = await readJson(req);
    const productId = String(body.productId || '').trim();
    assert(productId, 400, 'MISSING_PRODUCT', '缺少 productId。');
    const product = getProduct(store.db, productId);
    assert(product, 404, 'PRODUCT_NOT_FOUND', '产品不存在，请检查 productId。');
    assert(product.status !== 'archived', 403, 'PRODUCT_ARCHIVED', '该产品已暂停发放授权。');

    const licenseKey = normalizeLicenseKey(body.licenseKey);
    assert(licenseKey, 400, 'MISSING_LICENSE_KEY', '请输入授权密钥。');
    const license = getLicenseByKey(store.db, licenseKey);
    if (!license) {
      throw new HttpError(404, 'INVALID_LICENSE_KEY', '授权密钥无效，请检查是否输入完整。');
    }
    assert(license.productId === productId, 403, 'PRODUCT_MISMATCH', '此授权密钥不属于当前产品。');

    const status = licenseStatus(license);
    if (status === 'revoked') {
      throw new HttpError(403, 'LICENSE_REVOKED', MESSAGES.revoked);
    }
    if (status === 'expired') {
      throw new HttpError(403, 'LICENSE_EXPIRED', MESSAGES.expired);
    }
    if (status === 'not_yet') {
      throw new HttpError(403, 'LICENSE_NOT_YET_VALID', MESSAGES.not_yet);
    }

    const edition = getEdition(store.db, product.id, license.editionKey);
    assert(edition, 500, 'EDITION_MISSING', '授权版本配置丢失，请联系开发者。');

    const fingerprintHash = requireFingerprint(body.fingerprintHash);
    const deviceName = String(body.deviceName || '').trim().slice(0, 60);
    const platform = String(body.platform || '').trim().slice(0, 40);
    const appVersion = String(body.appVersion || '').trim().slice(0, 40);
    const at = nowIso();
    const maxDevices = clampInt(
      license.maxDevices,
      1,
      100,
      edition.limits?.maxDevices || 1,
    );
    license.maxDevices = maxDevices;

    let activation =
      store.db.activations.find(
        (a) => a.licenseId === license.id && a.fingerprintHash === fingerprintHash,
      ) || null;
    const activeSeats = store.db.activations.filter(
      (a) => a.licenseId === license.id && a.status === 'active',
    );
    if (!activation || activation.status !== 'active') {
      if (activeSeats.length >= maxDevices) {
        throw seatLimitError(license, maxDevices);
      }
    }

    if (!activation) {
      activation = {
        id: randomId('act'),
        licenseId: license.id,
        fingerprintHash,
        deviceName,
        platform,
        appVersion,
        status: 'active',
        firstSeenAt: at,
        lastSeenAt: at,
        lastIpMasked: maskIp(requestIp(req, { trustProxy: config.trustProxy, trustProxyHops: config.trustProxyHops })),
        tokenJti: randomId('tok'),
        createdAt: at,
      };
      store.db.activations.push(activation);
    } else {
      activation.status = 'active';
      activation.deviceName = deviceName || activation.deviceName;
      activation.platform = platform || activation.platform;
      activation.appVersion = appVersion || activation.appVersion;
      activation.lastSeenAt = at;
      activation.lastIpMasked = maskIp(requestIp(req, { trustProxy: config.trustProxy, trustProxyHops: config.trustProxyHops }));
      activation.tokenJti = randomId('tok');
      activation.reactivatedAt = at;
      delete activation.deactivatedAt;
      delete activation.deactivatedReason;
    }

    const { token, refreshAfter } = buildToken(store.db, license, edition, activation, keys, config);
    const seatsAfter = store.db.activations.filter(
      (a) => a.licenseId === license.id && a.status === 'active',
    ).length;

    store.audit(
      'client',
      'activation.create',
      'activation',
      activation.id,
      `设备激活：${license.licensee.name}`,
      {
        licenseId: license.id,
        licenseSuffix: license.key.slice(-4),
        deviceName,
        platform,
        appVersion,
        fingerprintShort: fingerprintHash.slice(0, 12),
        seat: `${seatsAfter}/${maxDevices}`,
      },
    );
    store.save();

    sendJson(res, 200, {
      ok: true,
      token,
      kid: keys.kid,
      publicKey: keys.jwk,
      serverTime: Date.now(),
      refreshAfter,
      license: licensePayload(store.db, license, edition),
      activation: {
        id: activation.id,
        deviceName: activation.deviceName,
        fingerprintShort: fingerprintHash.slice(0, 12),
        firstSeenAt: activation.firstSeenAt,
      },
    });
  });

  router.post('/heartbeat', async (req, res) => {
    enforce(heartbeatLimiter, req, res);
    const body = await readJson(req);
    let verified;
    try {
      verified = verifyJws(body.token, keys);
    } catch {
      throw new HttpError(401, 'INVALID_TOKEN', '授权凭证无效或已被篡改，请重新激活。');
    }
    const claims = verified.payload;
    if (claims.v !== 1 || claims.iss !== config.issuer) {
      throw new HttpError(401, 'INVALID_TOKEN', '授权凭证版本不受支持。');
    }
    if (body.productId && claims.aud !== body.productId) {
      throw new HttpError(403, 'PRODUCT_MISMATCH', '授权凭证不属于当前产品。');
    }
    const fingerprintHash = requireFingerprint(body.fingerprintHash);
    const license = getLicense(store.db, claims.sub);
    if (!license) {
      sendJson(res, 200, {
        valid: false,
        status: 'license_missing',
        reason: MESSAGES.license_missing,
      });
      return;
    }
    if (claims.aud !== license.productId) {
      throw new HttpError(401, 'INVALID_TOKEN', '授权凭证与授权产品不匹配。');
    }

    // 授权本身的状态优先于设备状态：撤销/到期应给出准确原因
    const licenseState = licenseStatus(license);
    if (licenseState !== 'active') {
      sendJson(res, 200, {
        valid: false,
        status: licenseState,
        reason: MESSAGES[licenseState] || '授权当前不可用。',
      });
      return;
    }

    const activation = store.db.activations.find(
      (a) =>
        a.licenseId === license.id &&
        a.fingerprintHash === fingerprintHash &&
        a.status === 'active',
    );
    if (!activation) {
      sendJson(res, 200, {
        valid: false,
        status: 'inactive',
        reason: MESSAGES.inactive,
      });
      return;
    }
    const expectedBinding = computeMachineBinding(
      fingerprintHash,
      license.id,
      keys.kid,
      license.productId,
    );
    if (claims.mch !== expectedBinding) {
      throw new HttpError(401, 'MACHINE_MISMATCH', '授权凭证与当前设备不匹配，请在原设备使用或联系开发者。');
    }

    const edition = getEdition(store.db, license.productId, license.editionKey);
    assert(edition, 500, 'EDITION_MISSING', '授权版本配置丢失，请联系开发者。');

    activation.lastSeenAt = nowIso();
    activation.lastIpMasked = maskIp(requestIp(req, { trustProxy: config.trustProxy, trustProxyHops: config.trustProxyHops }));
    if (body.appVersion) activation.appVersion = String(body.appVersion).slice(0, 40);
    if (body.deviceName) activation.deviceName = String(body.deviceName).slice(0, 60);
    activation.tokenJti = randomId('tok');
    const { token, refreshAfter } = buildToken(store.db, license, edition, activation, keys, config);
    store.save();

    sendJson(res, 200, {
      valid: true,
      status: 'active',
      serverTime: Date.now(),
      token,
      kid: keys.kid,
      refreshAfter,
      license: licensePayload(store.db, license, edition),
    });
  });

  router.post('/deactivate', async (req, res) => {
    enforce(activateLimiter, req, res);
    const body = await readJson(req);
    let verified;
    try {
      verified = verifyJws(body.token, keys);
    } catch {
      throw new HttpError(401, 'INVALID_TOKEN', '授权凭证无效或已被篡改。');
    }
    const claims = verified.payload;
    if (claims.v !== 1 || claims.iss !== config.issuer) {
      throw new HttpError(401, 'INVALID_TOKEN', '授权凭证版本或签发方不受支持。');
    }
    const productId = String(body.productId || '').trim();
    if (productId && claims.aud !== productId) {
      throw new HttpError(403, 'PRODUCT_MISMATCH', '授权凭证不属于当前产品。');
    }
    const fingerprintHash = requireFingerprint(body.fingerprintHash);
    const license = getLicense(store.db, claims.sub);
    if (!license) {
      sendJson(res, 200, { ok: true, alreadyInactive: true });
      return;
    }
    if (claims.aud !== license.productId) {
      throw new HttpError(401, 'INVALID_TOKEN', '授权凭证与授权产品不匹配。');
    }
    const expectedBinding = computeMachineBinding(
      fingerprintHash,
      license.id,
      keys.kid,
      license.productId,
    );
    if (claims.mch !== expectedBinding) {
      throw new HttpError(401, 'MACHINE_MISMATCH', '授权凭证与当前设备不匹配。');
    }
    const activation = store.db.activations.find(
      (a) => a.licenseId === license.id && a.fingerprintHash === fingerprintHash,
    );
    if (!activation || activation.status !== 'active') {
      sendJson(res, 200, { ok: true, alreadyInactive: true });
      return;
    }
    activation.status = 'deactivated';
    activation.deactivatedAt = nowIso();
    activation.deactivatedReason = '用户在应用中解绑';
    store.audit('client', 'activation.deactivate', 'activation', activation.id, '用户主动解绑设备', {
      licenseId: license.id,
      deviceName: activation.deviceName,
    });
    store.save();
    sendJson(res, 200, { ok: true });
  });

  router.get('/revocations', async (req, res) => {
    enforce(revokeLimiter, req, res);
    const url = new URL(req.url, 'http://localhost');
    const productId = String(url.searchParams.get('productId') || '').trim();
    const entries = store.db.licenses
      .filter((l) => l.status === 'revoked' && (!productId || l.productId === productId))
      .map((l) => ({
        licenseId: l.id,
        productId: l.productId,
        revokedAt: l.revokedAt,
      }));
    const payload = {
      v: 1,
      type: 'revocations',
      iss: config.issuer,
      issuedAt: Math.floor(Date.now() / 1000),
      entries,
    };
    res.setHeader('Cache-Control', 'public, max-age=300');
    sendJson(res, 200, {
      kid: keys.kid,
      issuedAt: payload.issuedAt,
      token: signJws(payload, keys),
    });
  });

  return async function handleClientApi(req, res) {
    const url = new URL(req.url, 'http://localhost');
    const pathname = url.pathname.startsWith('/api/v1')
      ? url.pathname.slice('/api/v1'.length) || '/'
      : url.pathname;
    const matched = router.match(req.method, pathname);
    if (!matched) {
      sendError(res, new HttpError(404, 'NOT_FOUND', '接口不存在。'));
      return;
    }
    try {
      req.params = matched.params;
      await matched.route.handler(req, res, matched.params);
    } catch (error) {
      sendError(res, error);
    }
  };
}
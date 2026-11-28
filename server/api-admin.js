import {
  addDays,
  clampInt,
  csvCell,
  generateLicenseKey,
  nowIso,
  parseDateInput,
  randomId,
  slugify,
} from './util.js';
import { assert, HttpError } from './errors.js';
import {
  createRouter,
  readJson,
  sendError,
  sendJson,
  serializeCookie,
  serveDownload,
} from './http.js';
import {
  activationView,
  getEdition,
  getLicense,
  getProduct,
  getProductEditions,
  getProductFeatures,
  licenseStatus,
  licenseView,
  overviewData,
} from './domain.js';
import { DEFAULT_EDITION_LIMITS } from './config.js';

const CSRF_HEADER = 'prolicense-admin';

function isSecure(req) {
  return Boolean(req.socket.encrypted) || process.env.PROLICENSE_SECURE_COOKIE === '1';
}

function setSessionCookie(ctx, req, res, token) {
  res.setHeader(
    'Set-Cookie',
    serializeCookie(ctx.config.cookieName, token, {
      maxAge: Math.floor(ctx.config.sessionTtlMs / 1000),
      httpOnly: true,
      sameSite: 'Strict',
      secure: isSecure(req),
    }),
  );
}

function clearSessionCookie(ctx, res) {
  res.setHeader(
    'Set-Cookie',
    serializeCookie(ctx.config.cookieName, '', {
      maxAge: 0,
      httpOnly: true,
      sameSite: 'Strict',
      secure: process.env.PROLICENSE_SECURE_COOKIE === '1',
    }),
  );
}

function actor(session) {
  return `admin:${session.adminName}`;
}

function productDetail(db, product) {
  const editions = getProductEditions(db, product.id).map((edition) => ({
    ...edition,
    licenseCount: db.licenses.filter((l) => l.productId === product.id && l.editionKey === edition.key).length,
  }));
  const features = getProductFeatures(db, product.id);
  const licenses = db.licenses.filter((l) => l.productId === product.id);
  const active = licenses.filter((l) => licenseStatus(l) === 'active');
  return {
    ...product,
    editions,
    features,
    licenseCount: licenses.length,
    activeLicenseCount: active.length,
  };
}

function normalizeLimits(input, fallback = DEFAULT_EDITION_LIMITS) {
  const limits = input && typeof input === 'object' ? input : {};
  const source = { ...fallback, ...limits };
  return {
    maxDevices: clampInt(source.maxDevices, 1, 100, fallback.maxDevices),
    tokenTtlDays: clampInt(source.tokenTtlDays, 1, 365, fallback.tokenTtlDays),
    graceDays: clampInt(source.graceDays, 0, 60, fallback.graceDays),
  };
}

function normalizeFeatureKey(key) {
  return String(key || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);
}

function uniqueFeatureKey(db, productId, desired) {
  let base = normalizeFeatureKey(desired);
  if (!base) base = 'feature';
  if (/^[0-9]/.test(base)) base = `f_${base}`;
  let candidate = base;
  let index = 2;
  while (
    db.features.some((f) => f.productId === productId && f.key.toLowerCase() === candidate.toLowerCase())
  ) {
    candidate = `${base}_${index}`;
    index += 1;
  }
  return candidate;
}

function validateFeatureName(name) {
  const value = String(name || '').trim();
  assert(value.length >= 1 && value.length <= 60, 400, 'INVALID_NAME', '功能名称需为 1-60 个字符。');
  return value;
}

function featuresForKind(productFeatures, values, { allowOverride = false } = {}) {
  const input = values && typeof values === 'object' ? values : {};
  const result = {};
  for (const feature of productFeatures) {
    const value = Object.prototype.hasOwnProperty.call(input, feature.key)
      ? input[feature.key]
      : undefined;
    if (value === undefined) {
      result[feature.key] = feature.kind === 'quota' ? 0 : false;
      continue;
    }
    if (feature.kind === 'quota') {
      const n = Number(value);
      assert(Number.isFinite(n) && n >= 0 && n <= 100000, 400, 'INVALID_FEATURE_VALUE', `「${feature.name}」的配额必须是 0-100000 的数字。`);
      result[feature.key] = Math.trunc(n);
    } else {
      assert(typeof value === 'boolean', 400, 'INVALID_FEATURE_VALUE', `「${feature.name}」必须是开启或关闭。`);
      result[feature.key] = value;
    }
  }
  return result;
}

function validateOverrides(productFeatures, input) {
  if (!input || typeof input !== 'object') return {};
  const result = {};
  for (const [rawKey, value] of Object.entries(input)) {
    const key = normalizeFeatureKey(rawKey);
    const feature = productFeatures.find((f) => f.key === key);
    assert(feature, 400, 'UNKNOWN_FEATURE', `未知功能项：${rawKey}`);
    if (feature.kind === 'quota') {
      const n = Number(value);
      assert(Number.isFinite(n) && n >= 0 && n <= 100000, 400, 'INVALID_FEATURE_VALUE', `「${feature.name}」的配额不合法。`);
      result[key] = Math.trunc(n);
    } else {
      assert(typeof value === 'boolean', 400, 'INVALID_FEATURE_VALUE', `「${feature.name}」必须是布尔值。`);
      result[key] = value;
    }
  }
  return result;
}

function editionFeatureValues(productFeatures, input) {
  return featuresForKind(productFeatures, input);
}

function normalizeProductId(input, name) {
  const raw = String(input || '').trim().toLowerCase();
  if (raw) {
    assert(/^[a-z0-9][a-z0-9-]{1,39}$/.test(raw), 400, 'INVALID_PRODUCT_ID', '产品 ID 只能使用小写字母、数字和短横线（2-40 位）。');
    return raw;
  }
  const slug = slugify(name);
  if (slug && slug.length >= 2) return slug;
  return `app-${Date.now().toString(36).slice(-5)}`;
}

function buildDefaultEditions(db, productId, productFeatures) {
  const base = {};
  for (const feature of productFeatures) {
    base[feature.key] = feature.kind === 'quota' ? 0 : false;
  }
  const at = nowIso();
  return [
    {
      id: randomId('edt'),
      productId,
      key: 'free',
      name: '免费版',
      tier: 0,
      description: '基础功能，无需授权。',
      priceLabel: '',
      limits: { maxDevices: 1, tokenTtlDays: 30, graceDays: 7 },
      features: { ...base },
      createdAt: at,
      updatedAt: at,
    },
    {
      id: randomId('edt'),
      productId,
      key: 'pro',
      name: '专业版',
      tier: 1,
      description: '完整功能与更多设备。',
      priceLabel: '',
      limits: { maxDevices: 3, tokenTtlDays: 30, graceDays: 7 },
      features: { ...base },
      createdAt: at,
      updatedAt: at,
    },
  ];
}

function createFeatureRecord(db, productId, input, index = 1) {
  const name = validateFeatureName(input?.name);
  const kind = input?.kind === 'quota' ? 'quota' : 'boolean';
  const key = input?.key
    ? normalizeFeatureKey(input.key)
    : uniqueFeatureKey(db, productId, slugify(name).replace(/-/g, '_') || `feature_${index}`);
  assert(/^[a-z][a-z0-9_]{1,39}$/.test(key), 400, 'INVALID_FEATURE_KEY', '功能标识需以小写字母开头，仅含小写字母、数字、下划线（2-40 位）。');
  assert(!db.features.some((f) => f.productId === productId && f.key === key), 409, 'DUPLICATE_FEATURE_KEY', `功能标识「${key}」已存在。`);
  const feature = {
    id: randomId('ftr'),
    productId,
    key,
    name,
    description: String(input?.description || '').trim().slice(0, 300),
    kind,
    unit: kind === 'quota' ? String(input?.unit || '次').trim().slice(0, 10) : '',
    archived: false,
    createdAt: nowIso(),
    updatedAt: nowIso(),
  };
  db.features.push(feature);
  for (const edition of db.editions.filter((e) => e.productId === productId)) {
    edition.features[feature.key] = kind === 'quota' ? 0 : false;
  }
  return feature;
}

function createLicenseRecord(db, body, session, edition, product) {
  const licenseeName = String(body.licenseeName || '').trim();
  assert(licenseeName.length >= 1 && licenseeName.length <= 80, 400, 'INVALID_LICENSEE', '授权对象名称需为 1-80 个字符。');
  const reason = String(body.reason || '').trim();
  assert(reason.length >= 3 && reason.length <= 500, 400, 'INVALID_REASON', '请填写至少 3 个字符的授权理由（为什么给他开）。');
  const email = String(body.licenseeEmail || '').trim();
  if (email) {
    assert(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 120, 400, 'INVALID_EMAIL', '邮箱格式不正确。');
  }
  const start = parseDateInput(body.validFrom) || new Date();
  let end = null;
  if (!body.perpetual) {
    if (body.validUntil) {
      end = parseDateInput(body.validUntil, { endOfDay: true });
      assert(end, 400, 'INVALID_DATE', '到期时间格式不正确。');
    } else if (body.days !== undefined && body.days !== null && body.days !== '') {
      const days = clampInt(body.days, 1, 36500, 0);
      assert(days >= 1, 400, 'INVALID_DAYS', '授权天数需为 1-36500。');
      end = addDays(start, days);
    } else {
      throw new HttpError(400, 'MISSING_EXPIRY', '请指定到期时间，或选择永久授权。');
    }
    assert(end.getTime() > start.getTime(), 400, 'INVALID_DATE_RANGE', '到期时间必须晚于开始时间。');
    assert(end.getTime() > Date.now() - 86400000, 400, 'EXPIRED_ON_CREATE', '到期时间已过，无法签发。');
  }

  let key = generateLicenseKey();
  let guard = 0;
  while (db.licenses.some((l) => l.key === key) && guard < 20) {
    key = generateLicenseKey();
    guard += 1;
  }

  const productFeatures = getProductFeatures(db, product.id);
  const featureOverrides = validateOverrides(productFeatures, body.featureOverrides);
  const maxDevices = clampInt(
    body.maxDevices,
    1,
    100,
    edition.limits?.maxDevices || DEFAULT_EDITION_LIMITS.maxDevices,
  );

  const at = nowIso();
  const license = {
    id: randomId('lic'),
    key,
    productId: product.id,
    editionKey: edition.key,
    licensee: {
      name: licenseeName,
      email,
      org: String(body.licenseeOrg || '').trim().slice(0, 120),
    },
    reason,
    grantedBy: String(body.grantedBy || session.adminName || '维护者').trim().slice(0, 80),
    issuedAt: at,
    validFrom: start.toISOString(),
    validUntil: end ? end.toISOString() : null,
    maxDevices,
    featureOverrides,
    note: String(body.note || '').trim().slice(0, 2000),
    status: 'active',
    createdAt: at,
    updatedAt: at,
    revokedAt: null,
    revokeReason: '',
  };
  db.licenses.push(license);
  return license;
}

export function createAdminApi(ctx) {
  const { store, auth, keys, config } = ctx;
  const router = createRouter();

  router.post('/login', async (req, res) => {
    const body = await readJson(req);
    const { token, profile } = auth.login(req, body.password);
    setSessionCookie(ctx, req, res, token);
    store.audit(
      `admin:${profile.name}`,
      'admin.login',
      'admin',
      'admin',
      '管理员登录',
      { ip: auth.clientIpMasked(req) },
    );
    store.save();
    sendJson(res, 200, { ok: true, profile, publicKey: { kid: keys.kid } });
  });

  router.post('/logout', async (req, res) => {
    const session = auth.getSession(req);
    if (session) {
      store.audit(actor(session), 'admin.logout', 'admin', 'admin', '管理员退出', {
        ip: auth.clientIpMasked(req),
      });
      store.save();
      auth.logout(req);
    }
    clearSessionCookie(ctx, res);
    sendJson(res, 200, { ok: true });
  });

  router.get('/session', async (req, res) => {
    const session = auth.getSession(req);
    if (!session) {
      sendJson(res, 200, { authenticated: false });
      return;
    }
    sendJson(res, 200, {
      authenticated: true,
      profile: auth.profile(),
      publicKey: { kid: keys.kid },
    });
  });

  router.get('/overview', async (req, res) => {
    auth.require(req);
    const data = overviewData(store.db);
    data.security = {
      auditChain: store.verifyAudit(),
      keyKid: keys.kid,
      adminName: auth.profile().name,
      dataDir: config.dataDir,
    };
    sendJson(res, 200, data);
  });

  // ---------------------------------------------------------------- products

  router.get('/products', async (req, res) => {
    auth.require(req);
    const items = store.db.products
      .map((product) => productDetail(store.db, product))
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    sendJson(res, 200, { items });
  });

  router.post('/products', async (req, res) => {
    const session = auth.require(req);
    const body = await readJson(req);
    const name = String(body.name || '').trim();
    assert(name.length >= 1 && name.length <= 60, 400, 'INVALID_NAME', '产品名称需为 1-60 个字符。');
    const id = normalizeProductId(body.id, name);
    assert(!getProduct(store.db, id), 409, 'DUPLICATE_PRODUCT', `产品 ID「${id}」已存在。`);

    const at = nowIso();
    const product = {
      id,
      name,
      description: String(body.description || '').trim().slice(0, 300),
      status: 'active',
      createdAt: at,
      updatedAt: at,
    };
    store.db.products.push(product);
    const editions = buildDefaultEditions(store.db, id, []);
    store.db.editions.push(...editions);

    const createdFeatures = [];
    const featureInputs = Array.isArray(body.features) ? body.features : [];
    for (let i = 0; i < featureInputs.length; i += 1) {
      const raw = featureInputs[i];
      const input = typeof raw === 'string' ? { name: raw } : raw;
      if (!input || typeof input !== 'object') continue;
      if (featureInputs.length > 40) break;
      createdFeatures.push(createFeatureRecord(store.db, id, input, i + 1));
    }

    store.audit(
      actor(session),
      'product.create',
      'product',
      id,
      `创建产品「${name}」`,
      {
        productId: id,
        features: createdFeatures.map((f) => f.key),
        editions: editions.map((e) => e.key),
      },
    );
    store.save();
    sendJson(res, 201, { product: productDetail(store.db, product) });
  });

  router.patch('/products/:id', async (req, res) => {
    const session = auth.require(req);
    const product = getProduct(store.db, req.params.id);
    assert(product, 404, 'NOT_FOUND', '产品不存在。');
    const body = await readJson(req);
    const changes = {};
    if (body.name !== undefined) {
      const name = String(body.name).trim();
      assert(name.length >= 1 && name.length <= 60, 400, 'INVALID_NAME', '产品名称需为 1-60 个字符。');
      changes.name = name;
    }
    if (body.description !== undefined) {
      changes.description = String(body.description).trim().slice(0, 300);
    }
    if (body.status !== undefined) {
      assert(['active', 'archived'].includes(body.status), 400, 'INVALID_STATUS', '产品状态不合法。');
      changes.status = body.status;
    }
    Object.assign(product, changes, { updatedAt: nowIso() });
    store.audit(actor(session), 'product.update', 'product', product.id, `更新产品「${product.name}」`, {
      changes,
    });
    store.save();
    sendJson(res, 200, { product: productDetail(store.db, product) });
  });

  // ---------------------------------------------------------------- features

  router.get('/features', async (req, res) => {
    auth.require(req);
    const url = new URL(req.url, 'http://localhost');
    const productId = url.searchParams.get('productId');
    const items = store.db.features
      .filter((f) => !productId || f.productId === productId)
      .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
    sendJson(res, 200, { items });
  });

  router.post('/features', async (req, res) => {
    const session = auth.require(req);
    const body = await readJson(req);
    const product = getProduct(store.db, body.productId);
    assert(product, 404, 'NOT_FOUND', '产品不存在。');
    const feature = createFeatureRecord(store.db, product.id, body);
    store.audit(
      actor(session),
      'feature.create',
      'feature',
      feature.id,
      `新增功能项「${feature.name}」`,
      { productId: product.id, key: feature.key, kind: feature.kind },
    );
    store.save();
    sendJson(res, 201, { feature });
  });

  router.patch('/features/:id', async (req, res) => {
    const session = auth.require(req);
    const feature = store.db.features.find((f) => f.id === req.params.id);
    assert(feature, 404, 'NOT_FOUND', '功能项不存在。');
    const body = await readJson(req);
    const changes = {};
    if (body.name !== undefined) changes.name = validateFeatureName(body.name);
    if (body.description !== undefined) {
      changes.description = String(body.description).trim().slice(0, 300);
    }
    if (body.unit !== undefined && feature.kind === 'quota') {
      changes.unit = String(body.unit).trim().slice(0, 10);
    }
    if (body.archived !== undefined) changes.archived = Boolean(body.archived);
    Object.assign(feature, changes, { updatedAt: nowIso() });
    store.audit(actor(session), 'feature.update', 'feature', feature.id, `更新功能项「${feature.name}」`, {
      changes,
    });
    store.save();
    sendJson(res, 200, { feature });
  });

  // ---------------------------------------------------------------- editions

  router.get('/editions', async (req, res) => {
    auth.require(req);
    const url = new URL(req.url, 'http://localhost');
    const productId = url.searchParams.get('productId');
    const items = store.db.editions
      .filter((e) => !productId || e.productId === productId)
      .sort((a, b) => (a.tier ?? 0) - (b.tier ?? 0));
    sendJson(res, 200, { items });
  });

  router.post('/editions', async (req, res) => {
    const session = auth.require(req);
    const body = await readJson(req);
    const product = getProduct(store.db, body.productId);
    assert(product, 404, 'NOT_FOUND', '产品不存在。');
    const key = normalizeFeatureKey(body.key || '');
    assert(/^[a-z][a-z0-9_]{1,29}$/.test(key), 400, 'INVALID_EDITION_KEY', '版本标识需以小写字母开头，仅含小写字母、数字、下划线（2-30 位）。');
    assert(!getEdition(store.db, product.id, key), 409, 'DUPLICATE_EDITION', `版本标识「${key}」已存在。`);
    const name = String(body.name || '').trim();
    assert(name.length >= 1 && name.length <= 40, 400, 'INVALID_NAME', '版本名称需为 1-40 个字符。');
    const productFeatures = getProductFeatures(store.db, product.id);
    const edition = {
      id: randomId('edt'),
      productId: product.id,
      key,
      name,
      tier: clampInt(body.tier, 0, 99, 2),
      description: String(body.description || '').trim().slice(0, 200),
      priceLabel: String(body.priceLabel || '').trim().slice(0, 40),
      limits: normalizeLimits(body.limits),
      features: editionFeatureValues(productFeatures, body.features),
      createdAt: nowIso(),
      updatedAt: nowIso(),
    };
    store.db.editions.push(edition);
    store.audit(actor(session), 'edition.create', 'edition', edition.id, `新增版本「${name}」`, {
      productId: product.id,
      key,
    });
    store.save();
    sendJson(res, 201, { edition });
  });

  router.patch('/editions/:id', async (req, res) => {
    const session = auth.require(req);
    const edition = store.db.editions.find((e) => e.id === req.params.id);
    assert(edition, 404, 'NOT_FOUND', '版本不存在。');
    const body = await readJson(req);
    const productFeatures = getProductFeatures(store.db, edition.productId);
    const changes = {};
    if (body.name !== undefined) {
      const name = String(body.name).trim();
      assert(name.length >= 1 && name.length <= 40, 400, 'INVALID_NAME', '版本名称需为 1-40 个字符。');
      changes.name = name;
    }
    if (body.description !== undefined) {
      changes.description = String(body.description).trim().slice(0, 200);
    }
    if (body.priceLabel !== undefined) {
      changes.priceLabel = String(body.priceLabel).trim().slice(0, 40);
    }
    if (body.limits !== undefined) {
      changes.limits = normalizeLimits(body.limits, edition.limits);
    }
    if (body.features !== undefined) {
      changes.features = featuresForKind(productFeatures, {
        ...edition.features,
        ...(body.features || {}),
      });
    }
    Object.assign(edition, changes, { updatedAt: nowIso() });
    store.audit(actor(session), 'edition.update', 'edition', edition.id, `更新版本「${edition.name}」`, {
      changes,
    });
    store.save();
    sendJson(res, 200, { edition });
  });

  // 一次性保存某个产品的权限矩阵（UI 使用）
  router.post('/products/:id/entitlements', async (req, res) => {
    const session = auth.require(req);
    const product = getProduct(store.db, req.params.id);
    assert(product, 404, 'NOT_FOUND', '产品不存在。');
    const body = await readJson(req);
    assert(Array.isArray(body.editions), 400, 'INVALID_BODY', 'editions 必须是数组。');
    const productFeatures = getProductFeatures(store.db, product.id);
    const updated = [];
    for (const input of body.editions) {
      if (!input || typeof input !== 'object' || Array.isArray(input)) {
        throw new HttpError(400, 'INVALID_BODY', 'editions 的每个元素必须是对象。');
      }
      const edition = store.db.editions.find(
        (e) => e.productId === product.id && (e.id === input.id || e.key === input.key),
      );
      assert(edition, 404, 'NOT_FOUND', `版本不存在：${input.id || input.key}`);
      if (input.features !== undefined) {
        edition.features = featuresForKind(productFeatures, {
          ...edition.features,
          ...(input.features || {}),
        });
      }
      if (input.limits !== undefined) {
        edition.limits = normalizeLimits(input.limits, edition.limits);
      }
      edition.updatedAt = nowIso();
      updated.push(edition.key);
    }
    store.audit(
      actor(session),
      'edition.matrix',
      'product',
      product.id,
      `保存「${product.name}」的权限矩阵`,
      { editions: updated },
    );
    store.save();
    sendJson(res, 200, {
      editions: getProductEditions(store.db, product.id),
      features: productFeatures,
    });
  });

  // ---------------------------------------------------------------- licenses

  router.get('/licenses', async (req, res) => {
    auth.require(req);
    const url = new URL(req.url, 'http://localhost');
    const q = String(url.searchParams.get('q') || '').trim().toLowerCase();
    const status = String(url.searchParams.get('status') || '').trim();
    const productId = String(url.searchParams.get('productId') || '').trim();
    const editionKey = String(url.searchParams.get('editionKey') || '').trim();
    const limit = clampInt(url.searchParams.get('limit'), 1, 1000, 500);

    let items = store.db.licenses.map((license) => licenseView(store.db, license));
    if (productId) items = items.filter((l) => l.productId === productId);
    if (editionKey) items = items.filter((l) => l.editionKey === editionKey);
    if (status) items = items.filter((l) => l.status === status);
    if (q) {
      items = items.filter((l) =>
        [
          l.key,
          l.licensee.name,
          l.licensee.email,
          l.licensee.org,
          l.note,
          l.reason,
          l.productName,
        ]
          .join(' ')
          .toLowerCase()
          .includes(q),
      );
    }
    items.sort((a, b) => String(b.issuedAt).localeCompare(String(a.issuedAt)));
    const total = items.length;
    sendJson(res, 200, { items: items.slice(0, limit), total });
  });

  router.post('/licenses', async (req, res) => {
    const session = auth.require(req);
    const body = await readJson(req);
    const product = getProduct(store.db, body.productId);
    assert(product, 404, 'NOT_FOUND', '产品不存在。');
    const edition = getEdition(store.db, product.id, body.editionKey);
    assert(edition, 404, 'NOT_FOUND', '版本不存在，请先在产品中创建版本。');
    const license = createLicenseRecord(store.db, body, session, edition, product);
    store.audit(
      actor(session),
      'license.issue',
      'license',
      license.id,
      `向「${license.licensee.name}」签发 ${edition.name}`,
      {
        productId: product.id,
        edition: edition.key,
        reason: license.reason,
        grantedBy: license.grantedBy,
        validFrom: license.validFrom,
        validUntil: license.validUntil,
        maxDevices: license.maxDevices,
        keySuffix: license.key.slice(-4),
      },
    );
    store.save();
    sendJson(res, 201, { license: licenseView(store.db, license) });
  });

  router.get('/licenses/:id', async (req, res) => {
    auth.require(req);
    const license = getLicense(store.db, req.params.id);
    assert(license, 404, 'NOT_FOUND', '授权不存在。');
    const activations = store.db.activations
      .filter((a) => a.licenseId === license.id)
      .sort((a, b) => String(b.lastSeenAt).localeCompare(String(a.lastSeenAt)))
      .map((a) => activationView(store.db, a));
    const audit = store.db.audit
      .filter((event) => event.targetId === license.id || event.detail?.licenseId === license.id)
      .sort((a, b) => b.seq - a.seq)
      .slice(0, 60);
    sendJson(res, 200, {
      license: licenseView(store.db, license),
      activations,
      audit,
    });
  });

  router.post('/licenses/:id/revoke', async (req, res) => {
    const session = auth.require(req);
    const license = getLicense(store.db, req.params.id);
    assert(license, 404, 'NOT_FOUND', '授权不存在。');
    assert(license.status !== 'revoked', 400, 'ALREADY_REVOKED', '该授权已经撤销。');
    const body = await readJson(req);
    const reason = String(body.reason || '').trim();
    assert(reason.length >= 3 && reason.length <= 300, 400, 'INVALID_REASON', '请填写至少 3 个字符的撤销原因。');
    const at = nowIso();
    license.status = 'revoked';
    license.revokedAt = at;
    license.revokeReason = reason;
    license.updatedAt = at;
    let released = 0;
    for (const activation of store.db.activations) {
      if (activation.licenseId === license.id && activation.status === 'active') {
        activation.status = 'deactivated';
        activation.deactivatedAt = at;
        activation.deactivatedReason = '授权已撤销';
        released += 1;
      }
    }
    store.audit(actor(session), 'license.revoke', 'license', license.id, `撤销「${license.licensee.name}」的授权`, {
      licenseId: license.id,
      reason,
      releasedDevices: released,
    });
    store.save();
    sendJson(res, 200, { license: licenseView(store.db, license), releasedDevices: released });
  });

  router.post('/licenses/:id/reinstate', async (req, res) => {
    const session = auth.require(req);
    const license = getLicense(store.db, req.params.id);
    assert(license, 404, 'NOT_FOUND', '授权不存在。');
    assert(license.status === 'revoked', 400, 'NOT_REVOKED', '该授权未被撤销。');
    const body = await readJson(req);
    const reason = String(body.reason || '').trim().slice(0, 300);
    license.status = 'active';
    license.revokedAt = null;
    license.revokeReason = '';
    license.updatedAt = nowIso();
    store.audit(actor(session), 'license.reinstate', 'license', license.id, `恢复「${license.licensee.name}」的授权`, {
      licenseId: license.id,
      reason,
      note: '设备需要重新激活',
    });
    store.save();
    sendJson(res, 200, { license: licenseView(store.db, license) });
  });

  router.post('/licenses/:id/renew', async (req, res) => {
    const session = auth.require(req);
    const license = getLicense(store.db, req.params.id);
    assert(license, 404, 'NOT_FOUND', '授权不存在。');
    assert(license.status !== 'revoked', 400, 'LICENSE_REVOKED', '请先恢复授权，再进行续期。');
    assert(license.validUntil, 400, 'PERPETUAL_LICENSE', '永久授权无需续期。');
    const body = await readJson(req);
    const now = Date.now();
    const currentEnd = new Date(license.validUntil).getTime();
    const previousEnd = license.validUntil;
    let end;
    if (body.validUntil) {
      end = parseDateInput(body.validUntil, { endOfDay: true });
      assert(end, 400, 'INVALID_DATE', '到期时间格式不正确。');
    } else {
      const days = clampInt(body.days, 1, 36500, 0);
      assert(days >= 1, 400, 'INVALID_DAYS', '请指定续期天数。');
      const base = currentEnd > now ? new Date(currentEnd) : new Date(now);
      end = addDays(base, days);
    }
    assert(end.getTime() > now, 400, 'INVALID_DATE', '新的到期时间必须晚于当前时间。');
    if (currentEnd > now && end.getTime() < currentEnd) {
      throw new HttpError(
        400,
        'RENEWAL_SHORTENS',
        '新的到期时间早于当前到期时间，续期不能缩短已售期限。如确需缩短，请先撤销授权后重新签发。',
      );
    }
    license.validUntil = end.toISOString();
    license.updatedAt = nowIso();
    store.audit(actor(session), 'license.renew', 'license', license.id, `为「${license.licensee.name}」续期`, {
      licenseId: license.id,
      from: previousEnd,
      to: license.validUntil,
      reason: String(body.reason || '').slice(0, 300),
    });
    store.save();
    sendJson(res, 200, { license: licenseView(store.db, license) });
  });

  router.post('/licenses/:id/devices/reset', async (req, res) => {
    const session = auth.require(req);
    const license = getLicense(store.db, req.params.id);
    assert(license, 404, 'NOT_FOUND', '授权不存在。');
    const body = await readJson(req);
    const at = nowIso();
    let released = 0;
    for (const activation of store.db.activations) {
      if (activation.licenseId === license.id && activation.status === 'active') {
        activation.status = 'deactivated';
        activation.deactivatedAt = at;
        activation.deactivatedReason = String(body.reason || '管理员重置设备').slice(0, 200);
        released += 1;
      }
    }
    store.audit(actor(session), 'license.devices_reset', 'license', license.id, `重置「${license.licensee.name}」的设备`, {
      licenseId: license.id,
      released,
      reason: String(body.reason || '').slice(0, 200),
    });
    store.save();
    sendJson(res, 200, { license: licenseView(store.db, license), releasedDevices: released });
  });

  router.patch('/licenses/:id/note', async (req, res) => {
    const session = auth.require(req);
    const license = getLicense(store.db, req.params.id);
    assert(license, 404, 'NOT_FOUND', '授权不存在。');
    const body = await readJson(req);
    license.note = String(body.note || '').trim().slice(0, 2000);
    license.updatedAt = nowIso();
    store.audit(actor(session), 'license.note', 'license', license.id, `更新「${license.licensee.name}」的备注`, {
      licenseId: license.id,
    });
    store.save();
    sendJson(res, 200, { license: licenseView(store.db, license) });
  });

  router.get('/licenses/:id/card', async (req, res) => {
    const session = auth.require(req);
    const license = getLicense(store.db, req.params.id);
    assert(license, 404, 'NOT_FOUND', '授权不存在。');
    const product = getProduct(store.db, license.productId);
    const edition = getEdition(store.db, license.productId, license.editionKey);
    const protocol = isSecure(req) ? 'https' : 'http';
    const rawHost = String(req.headers.host || '');
    const host = /^[a-zA-Z0-9.\-:[\]]+$/.test(rawHost)
      ? rawHost
      : `127.0.0.1:${config.port}`;
    const card = {
      format: 'pro-license-card',
      version: 1,
      issuedAt: license.issuedAt,
      apiBase: `${protocol}://${host}`,
      productId: license.productId,
      productName: product?.name || '',
      editionKey: license.editionKey,
      editionName: edition?.name || '',
      licenseKey: license.key,
      licensee: { name: license.licensee.name },
      validFrom: license.validFrom,
      validUntil: license.validUntil,
      note: license.note,
      activationHint:
        '在应用中输入 licenseKey 并联网激活。激活后请妥善保管本文件，它等同于一串授权密钥。',
      publicKeyJwk: keys.jwk,
    };
    store.audit(actor(session), 'license.export_card', 'license', license.id, `导出授权卡：${license.licensee.name}`, {
      licenseId: license.id,
    });
    store.save();
    serveDownload(
      res,
      `${license.productId}-${license.licensee.name}-${license.key}.prolicense`,
      JSON.stringify(card, null, 2),
      'application/json; charset=utf-8',
    );
  });

  // ---------------------------------------------------------------- activations

  router.get('/activations', async (req, res) => {
    auth.require(req);
    const url = new URL(req.url, 'http://localhost');
    const productId = String(url.searchParams.get('productId') || '').trim();
    const status = String(url.searchParams.get('status') || '').trim();
    const q = String(url.searchParams.get('q') || '').trim().toLowerCase();
    let items = store.db.activations.map((a) => activationView(store.db, a));
    if (productId) items = items.filter((a) => a.productId === productId);
    if (status) items = items.filter((a) => a.status === status);
    if (q) {
      items = items.filter((a) =>
        [a.licenseeName, a.licenseKey, a.deviceName, a.platform, a.appVersion, a.fingerprintShort]
          .join(' ')
          .toLowerCase()
          .includes(q),
      );
    }
    items.sort((a, b) => String(b.lastSeenAt).localeCompare(String(a.lastSeenAt)));
    sendJson(res, 200, { items, total: items.length });
  });

  router.post('/activations/:id/deactivate', async (req, res) => {
    const session = auth.require(req);
    const activation = store.db.activations.find((a) => a.id === req.params.id);
    assert(activation, 404, 'NOT_FOUND', '设备记录不存在。');
    assert(activation.status === 'active', 400, 'NOT_ACTIVE', '该设备已不在激活状态。');
    const body = await readJson(req);
    activation.status = 'deactivated';
    activation.deactivatedAt = nowIso();
    activation.deactivatedReason = String(body.reason || '管理员解绑').slice(0, 200);
    store.audit(actor(session), 'activation.deactivate', 'activation', activation.id, '解绑设备', {
      licenseId: activation.licenseId,
      deviceName: activation.deviceName,
      reason: activation.deactivatedReason,
    });
    store.save();
    sendJson(res, 200, { activation: activationView(store.db, activation) });
  });

  // ---------------------------------------------------------------- audit

  router.get('/audit', async (req, res) => {
    auth.require(req);
    const url = new URL(req.url, 'http://localhost');
    const limit = clampInt(url.searchParams.get('limit'), 1, 500, 100);
    const offset = clampInt(url.searchParams.get('offset'), 0, 100000, 0);
    const action = String(url.searchParams.get('action') || '').trim();
    const q = String(url.searchParams.get('q') || '').trim().toLowerCase();
    let items = [...store.db.audit].reverse();
    if (action) items = items.filter((e) => e.action === action);
    if (q) {
      items = items.filter((e) =>
        [e.actor, e.action, e.summary, e.targetId, JSON.stringify(e.detail || {})]
          .join(' ')
          .toLowerCase()
          .includes(q),
      );
    }
    const total = items.length;
    sendJson(res, 200, {
      items: items.slice(offset, offset + limit),
      total,
      chain: store.verifyAudit(),
    });
  });

  router.get('/audit/verify', async (req, res) => {
    auth.require(req);
    sendJson(res, 200, store.verifyAudit());
  });

  // ---------------------------------------------------------------- export

  router.get('/export/licenses.csv', async (req, res) => {
    const session = auth.require(req);
    const rows = store.db.licenses
      .map((license) => licenseView(store.db, license))
      .sort((a, b) => String(b.issuedAt).localeCompare(String(a.issuedAt)));
    const header = [
      '授权密钥',
      '产品',
      '版本',
      '授权对象',
      '邮箱',
      '组织',
      '授权理由',
      '签发人',
      '开始时间',
      '到期时间',
      '状态',
      '设备上限',
      '已激活设备',
      '备注',
    ];
    const lines = [header.map(csvCell).join(',')];
    for (const row of rows) {
      lines.push(
        [
          row.key,
          row.productName,
          row.editionName,
          row.licensee.name,
          row.licensee.email,
          row.licensee.org,
          row.reason,
          row.grantedBy,
          row.validFrom,
          row.validUntil || '永久',
          row.status,
          row.maxDevices,
          row.activeDevices,
          row.note,
        ]
          .map(csvCell)
          .join(','),
      );
    }
    store.audit(actor(session), 'license.export_csv', 'license', 'csv', '导出授权 CSV', {
      count: rows.length,
    });
    store.save();
    serveDownload(
      res,
      `pro-licenses-${new Date().toISOString().slice(0, 10)}.csv`,
      `\uFEFF${lines.join('\r\n')}\r\n`,
      'text/csv; charset=utf-8',
    );
  });

  // ---------------------------------------------------------------- settings

  router.get('/settings', async (req, res) => {
    auth.require(req);
    sendJson(res, 200, {
      profile: auth.profile(),
      publicKey: {
        kid: keys.kid,
        alg: keys.alg,
        jwk: keys.jwk,
        pem: keys.publicPem,
      },
      security: {
        auditChain: store.verifyAudit(),
        dataDir: config.dataDir,
        host: config.host,
        port: config.port,
      },
      counts: {
        licenses: store.db.licenses.length,
        activations: store.db.activations.length,
        audit: store.db.audit.length,
      },
    });
  });

  router.post('/settings/profile', async (req, res) => {
    const session = auth.require(req);
    const body = await readJson(req);
    const profile = auth.updateProfile(body.name);
    store.audit(actor(session), 'admin.profile', 'admin', 'admin', '更新管理员显示名称', {
      name: profile.name,
    });
    store.save();
    sendJson(res, 200, { profile });
  });

  router.post('/settings/password', async (req, res) => {
    const session = auth.require(req);
    const body = await readJson(req);
    auth.changePassword(body.current, body.next);
    auth.updateProfile(session.adminName);
    const { token, profile } = auth.login(req, body.next);
    setSessionCookie(ctx, req, res, token);
    store.audit(actor(session), 'admin.password', 'admin', 'admin', '修改管理员密码', {
      note: '所有旧会话已失效',
    });
    store.save();
    sendJson(res, 200, { ok: true, profile });
  });

  router.get('/settings/public-key.pem', async (req, res) => {
    auth.require(req);
    serveDownload(res, 'pro-license-public.pem', keys.publicPem, 'application/x-pem-file');
  });

  router.get('/settings/public-key.jwk', async (req, res) => {
    auth.require(req);
    serveDownload(
      res,
      'pro-license-public.jwk.json',
      JSON.stringify(keys.jwk, null, 2),
      'application/json; charset=utf-8',
    );
  });

  return async function handleAdminApi(req, res) {
    const url = new URL(req.url, 'http://localhost');
    const pathname = url.pathname.startsWith('/api/admin')
      ? url.pathname.slice('/api/admin'.length) || '/'
      : url.pathname;
    const matched = router.match(req.method, pathname);
    if (!matched) {
      sendError(res, new HttpError(404, 'NOT_FOUND', '接口不存在。'));
      return;
    }
    try {
      if (req.method !== 'GET') {
        const header = String(req.headers['x-requested-with'] || '').toLowerCase();
        if (header !== CSRF_HEADER) {
          throw new HttpError(403, 'CSRF_REJECTED', '请求被安全策略拒绝，请刷新页面后重试。');
        }
      }
      req.params = matched.params;
      await matched.route.handler(req, res, matched.params);
    } catch (error) {
      sendError(res, error);
    }
  };
}
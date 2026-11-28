import { DEFAULT_EDITION_LIMITS } from './config.js';
import { nowIso } from './util.js';

export function getProduct(db, productId) {
  return db.products.find((p) => p.id === productId) || null;
}

export function getEdition(db, productId, editionKey) {
  return (
    db.editions.find((e) => e.productId === productId && e.key === editionKey) ||
    null
  );
}

export function getLicense(db, licenseId) {
  return db.licenses.find((l) => l.id === licenseId) || null;
}

export function getLicenseByKey(db, key) {
  return db.licenses.find((l) => l.key === key) || null;
}

export function getProductFeatures(db, productId) {
  return db.features
    .filter((f) => f.productId === productId && !f.archived)
    .sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''));
}

export function getProductEditions(db, productId) {
  return db.editions
    .filter((e) => e.productId === productId)
    .sort((a, b) => (a.tier ?? 0) - (b.tier ?? 0) || a.name.localeCompare(b.name));
}

export function licenseStatus(license, now = Date.now()) {
  if (!license) return 'missing';
  if (license.status === 'revoked') return 'revoked';
  const start = license.validFrom ? new Date(license.validFrom).getTime() : 0;
  if (start && now < start) return 'not_yet';
  const end = license.validUntil ? new Date(license.validUntil).getTime() : 0;
  if (end && now > end) return 'expired';
  return 'active';
}

export function daysLeft(license, now = Date.now()) {
  if (!license?.validUntil) return null;
  const end = new Date(license.validUntil).getTime();
  return Math.ceil((end - now) / 86400000);
}

export function resolveEntitlements(db, license, edition) {
  const features = {};
  const productFeatures = getProductFeatures(db, license.productId);
  for (const feature of productFeatures) {
    const raw = edition?.features?.[feature.key];
    if (feature.kind === 'quota') {
      features[feature.key] = Number.isFinite(Number(raw)) ? Number(raw) : 0;
    } else {
      features[feature.key] = Boolean(raw);
    }
  }
  const overrides = license.featureOverrides || {};
  for (const [key, value] of Object.entries(overrides)) {
    const feature = productFeatures.find((f) => f.key === key);
    if (!feature) continue;
    if (feature.kind === 'quota') {
      features[key] = Number.isFinite(Number(value)) ? Number(value) : 0;
    } else {
      features[key] = Boolean(value);
    }
  }
  const limits = {
    ...DEFAULT_EDITION_LIMITS,
    ...(edition?.limits || {}),
    maxDevices: Number(license.maxDevices || edition?.limits?.maxDevices || 1),
  };
  return { features, limits };
}

export function activeActivations(db, licenseId) {
  return db.activations.filter(
    (a) => a.licenseId === licenseId && a.status === 'active',
  );
}

export function licenseView(db, license, options = {}) {
  const now = options.now ?? Date.now();
  const product = getProduct(db, license.productId);
  const edition = getEdition(db, license.productId, license.editionKey);
  const { features, limits } = resolveEntitlements(db, license, edition);
  const activations = activeActivations(db, license.id);
  const status = licenseStatus(license, now);
  const left = daysLeft(license, now);
  const lastSeenAt = activations.reduce((latest, item) => {
    if (!latest) return item.lastSeenAt || null;
    return (item.lastSeenAt || '') > latest ? item.lastSeenAt : latest;
  }, null);

  return {
    id: license.id,
    key: options.includeKey === false ? maskLicenseKey(license.key) : license.key,
    productId: license.productId,
    productName: product?.name || '未知产品',
    editionKey: license.editionKey,
    editionName: edition?.name || license.editionKey,
    licensee: license.licensee,
    reason: license.reason,
    grantedBy: license.grantedBy,
    issuedAt: license.issuedAt,
    validFrom: license.validFrom,
    validUntil: license.validUntil || null,
    perpetual: !license.validUntil,
    status,
    expiringSoon:
      status === 'active' && left !== null && left >= 0 && left <= 30,
    daysLeft: left,
    maxDevices: limits.maxDevices,
    activeDevices: activations.length,
    features,
    limits,
    featureOverrides: license.featureOverrides || {},
    note: license.note || '',
    revokedAt: license.revokedAt || null,
    revokeReason: license.revokeReason || '',
    createdAt: license.createdAt,
    updatedAt: license.updatedAt,
    lastSeenAt,
  };
}

export function activationView(db, activation) {
  const license = getLicense(db, activation.licenseId);
  const product = license ? getProduct(db, license.productId) : null;
  return {
    id: activation.id,
    licenseId: activation.licenseId,
    licenseKey: license?.key || '',
    licenseeName: license?.licensee?.name || '',
    productId: license?.productId || '',
    productName: product?.name || '未知产品',
    editionKey: license?.editionKey || '',
    fingerprintHash: activation.fingerprintHash,
    fingerprintShort: activation.fingerprintHash.slice(0, 12),
    deviceName: activation.deviceName || '',
    platform: activation.platform || '',
    appVersion: activation.appVersion || '',
    status: activation.status,
    firstSeenAt: activation.firstSeenAt,
    lastSeenAt: activation.lastSeenAt,
    lastIpMasked: activation.lastIpMasked || '',
    tokenJti: activation.tokenJti || '',
  };
}

export function maskLicenseKey(key) {
  if (!key) return '';
  const parts = key.split('-');
  if (parts.length < 3) return `${key.slice(0, 6)}••••`;
  return `${parts.slice(0, 2).join('-')}-••••-${parts[parts.length - 1]}`;
}

export function makeLicenseSummary(license, edition) {
  return {
    id: license.id,
    edition: license.editionKey,
    editionName: edition?.name || license.editionKey,
    licensee: license.licensee?.name || '',
    validFrom: license.validFrom,
    validUntil: license.validUntil || null,
    perpetual: !license.validUntil,
  };
}

export function overviewData(db, now = Date.now()) {
  const licenses = db.licenses.map((license) => licenseView(db, license, { now }));
  const active = licenses.filter((l) => l.status === 'active');
  const expiring = licenses
    .filter((l) => l.expiringSoon)
    .sort((a, b) => new Date(a.validUntil) - new Date(b.validUntil));
  const revoked = licenses.filter((l) => l.status === 'revoked');
  const expired = licenses.filter((l) => l.status === 'expired');
  const activations = db.activations.filter((a) => a.status === 'active');
  const pro = active.filter((l) => l.editionKey !== 'free');

  const mixMap = new Map();
  for (const license of licenses) {
    const key = `${license.productId}::${license.editionKey}`;
    const item = mixMap.get(key) || {
      productId: license.productId,
      productName: license.productName,
      editionKey: license.editionKey,
      editionName: license.editionName,
      count: 0,
    };
    item.count += 1;
    mixMap.set(key, item);
  }

  const recent = [...db.audit]
    .sort((a, b) => b.seq - a.seq)
    .slice(0, 10)
    .map((event) => ({
      id: event.id,
      at: event.at,
      actor: event.actor,
      action: event.action,
      summary: event.summary,
      targetType: event.targetType,
      targetId: event.targetId,
    }));

  return {
    stats: {
      licensesTotal: licenses.length,
      active: active.length,
      pro: pro.length,
      expiring30: expiring.length,
      revoked: revoked.length,
      expired: expired.length,
      activationsActive: activations.length,
      products: db.products.length,
      features: db.features.filter((f) => !f.archived).length,
    },
    editionMix: [...mixMap.values()].sort((a, b) => b.count - a.count),
    recent,
    expiring: expiring.slice(0, 6),
    products: db.products.map((product) => ({
      id: product.id,
      name: product.name,
    })),
    generatedAt: nowIso(),
  };
}
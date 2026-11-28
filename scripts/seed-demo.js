import crypto from 'node:crypto';
import process from 'node:process';
import { loadConfig } from '../server/config.js';
import { loadStore } from '../server/store.js';
import { generateLicenseKey, nowIso, randomId } from '../server/util.js';

const config = loadConfig();
const store = loadStore(config);

if (store.db.products.length || store.db.licenses.length) {
  console.log('数据库里已经存在产品或授权，演示数据未写入。');
  console.log('如果想从演示数据开始，可先运行：npm run reset:data -- --yes');
  process.exit(0);
}

const day = 86400000;
const ago = (days) => new Date(Date.now() - days * day).toISOString();
const later = (days) => new Date(Date.now() + days * day).toISOString();

function makeProduct({ id, name, description, features, editions }) {
  const atTime = ago(120);
  store.db.products.push({
    id,
    name,
    description,
    status: 'active',
    createdAt: atTime,
    updatedAt: atTime,
  });
  const featureRecords = features.map((feature, index) => ({
    id: randomId('ftr'),
    productId: id,
    key: feature.key,
    name: feature.name,
    description: feature.description || '',
    kind: feature.kind || 'boolean',
    unit: feature.kind === 'quota' ? feature.unit || '次' : '',
    archived: false,
    createdAt: ago(118 - index),
    updatedAt: ago(118 - index),
  }));
  store.db.features.push(...featureRecords);
  for (const edition of editions) {
    const values = {};
    for (const feature of featureRecords) {
      values[feature.key] =
        feature.kind === 'quota' ? Number(edition.values[feature.key] || 0) : Boolean(edition.values[feature.key]);
    }
    store.db.editions.push({
      id: randomId('edt'),
      productId: id,
      key: edition.key,
      name: edition.name,
      tier: edition.tier,
      description: edition.description || '',
      priceLabel: edition.priceLabel || '',
      limits: edition.limits,
      features: values,
      createdAt: ago(120),
      updatedAt: ago(120),
    });
  }
  store.audit('admin:维护者', 'product.create', 'product', id, `创建产品「${name}」`, {
    productId: id,
    features: featureRecords.map((feature) => feature.key),
    editions: editions.map((edition) => edition.key),
  });
}

makeProduct({
  id: 'inknote',
  name: '墨记 InkNote',
  description: '安静、克制的长文写作与素材整理工具。',
  features: [
    { key: 'cloud_sync', name: '云同步', description: '把文稿同步到自己的云端' },
    { key: 'batch_export', name: '批量导出', description: '一次导出多篇文稿' },
    { key: 'ai_polish', name: 'AI 润色', description: '本地与云端模型辅助修改' },
    { key: 'seats', name: '协作人数', kind: 'quota', unit: '人' },
    { key: 'themes', name: '自定义主题', description: '纸张、字体与排版的完整自定义' },
  ],
  editions: [
    {
      key: 'free',
      name: '免费版',
      tier: 0,
      description: '基础写作功能，永久免费。',
      values: {},
      limits: { maxDevices: 1, tokenTtlDays: 30, graceDays: 7 },
    },
    {
      key: 'pro',
      name: '专业版',
      tier: 1,
      description: '云同步、AI 润色与完整导出。',
      priceLabel: '¥168 / 年',
      values: { cloud_sync: true, batch_export: true, ai_polish: true, seats: 1, themes: true },
      limits: { maxDevices: 3, tokenTtlDays: 30, graceDays: 7 },
    },
    {
      key: 'studio',
      name: '工作室版',
      tier: 2,
      description: '面向小型创作团队，含协作席位。',
      priceLabel: '¥598 / 年',
      values: { cloud_sync: true, batch_export: true, ai_polish: true, seats: 10, themes: true },
      limits: { maxDevices: 6, tokenTtlDays: 14, graceDays: 5 },
    },
  ],
});

makeProduct({
  id: 'traillog',
  name: '旅途 TrailLog',
  description: '把旅行照片、路线和随笔整理成一本册子。',
  features: [
    { key: 'offline_map', name: '离线地图' },
    { key: 'multi_sync', name: '多端同步' },
    { key: 'export_book', name: '导出旅行册' },
    { key: 'photos', name: '照片额度', kind: 'quota', unit: '张' },
  ],
  editions: [
    {
      key: 'free',
      name: '免费版',
      tier: 0,
      description: '记录 30 张照片的轻量旅程。',
      values: {},
      limits: { maxDevices: 1, tokenTtlDays: 30, graceDays: 7 },
    },
    {
      key: 'pro',
      name: '专业版',
      tier: 1,
      description: '离线地图、无限照片与旅行册导出。',
      priceLabel: '¥98 / 年',
      values: { offline_map: true, multi_sync: true, export_book: true, photos: 1000 },
      limits: { maxDevices: 3, tokenTtlDays: 30, graceDays: 7 },
    },
  ],
});

const inkPro = store.db.editions.find((e) => e.productId === 'inknote' && e.key === 'pro');
const inkStudio = store.db.editions.find((e) => e.productId === 'inknote' && e.key === 'studio');
const trailPro = store.db.editions.find((e) => e.productId === 'traillog' && e.key === 'pro');

function addLicense({
  productId,
  edition,
  name,
  email,
  org,
  reason,
  grantedBy = '维护者',
  issuedDaysAgo = 7,
  validFromDaysAgo = 7,
  validUntilDays = 365,
  perpetual = false,
  maxDevices,
  note = '',
  status = 'active',
  revokedDaysAgo = null,
  revokeReason = '',
}) {
  const key = generateLicenseKey();
  const license = {
    id: randomId('lic'),
    key,
    productId,
    editionKey: edition.key,
    licensee: { name, email, org },
    reason,
    grantedBy,
    issuedAt: ago(issuedDaysAgo),
    validFrom: ago(validFromDaysAgo),
    validUntil: perpetual ? null : later(validUntilDays),
    maxDevices: maxDevices || edition.limits.maxDevices,
    featureOverrides: {},
    note,
    status,
    createdAt: ago(issuedDaysAgo),
    updatedAt: ago(issuedDaysAgo),
    revokedAt: revokedDaysAgo === null ? null : ago(revokedDaysAgo),
    revokeReason,
  };
  store.db.licenses.push(license);
  store.audit(`admin:${grantedBy}`, 'license.issue', 'license', license.id, `向「${name}」签发 ${edition.name}`, {
    licenseId: license.id,
    edition: edition.key,
    reason,
    validUntil: license.validUntil,
    maxDevices: license.maxDevices,
  });
  return license;
}

const licLin = addLicense({
  productId: 'inknote',
  edition: inkPro,
  name: '林墨',
  email: 'linmo@example.com',
  org: '独立写作者',
  reason: '2026 年 11 月购买专业版，用于长篇非虚构写作；希望优先体验 AI 润色。',
  issuedDaysAgo: 12,
  validFromDaysAgo: 12,
  validUntilDays: 353,
  note: '订单号 INK-20261116-042，用户希望年付自动续费提醒。',
});
addLicense({
  productId: 'inknote',
  edition: inkPro,
  name: '周予',
  email: 'zhouyu@example.com',
  org: '',
  reason: '内测用户，持续反馈导出与同步问题；给 30 天专业版作为感谢。',
  grantedBy: '维护者',
  issuedDaysAgo: 5,
  validFromDaysAgo: 5,
  validUntilDays: 25,
  maxDevices: 1,
  note: '内测结束后转为正式购买意愿较高。',
});
addLicense({
  productId: 'inknote',
  edition: inkStudio,
  name: '拾光工作室',
  email: 'hello@shiguang.example',
  org: '拾光工作室',
  reason: '合作伙伴演示账号，用于联调团队协作与批量导出接口。',
  issuedDaysAgo: 28,
  validFromDaysAgo: 28,
  validUntilDays: 18,
  note: '20 天后到期，需提前确认是否续费。',
});
addLicense({
  productId: 'inknote',
  edition: inkPro,
  name: '陈屿',
  email: 'chenyu@example.com',
  org: '',
  reason: '早期支持者，2024 年参与第一轮众筹。永久专业版是当时的承诺。',
  issuedDaysAgo: 400,
  validFromDaysAgo: 400,
  perpetual: true,
  note: '永久授权，承诺兑现。',
});
addLicense({
  productId: 'traillog',
  edition: trailPro,
  name: '阿岚',
  email: 'alan@example.com',
  org: '',
  reason: '购买 TrailLog 专业版，用于记录川西徒步。',
  issuedDaysAgo: 3,
  validFromDaysAgo: 3,
  validUntilDays: 362,
});
const licRevoked = addLicense({
  productId: 'traillog',
  edition: trailPro,
  name: '某转售账号',
  email: 'reseller@example.com',
  org: '',
  reason: '通过第三方渠道购买，来源存疑，先用后查。',
  issuedDaysAgo: 20,
  validFromDaysAgo: 20,
  validUntilDays: 345,
  status: 'revoked',
  revokedDaysAgo: 2,
  revokeReason: '确认密钥在二手平台公开转售，违反授权条款。',
});
addLicense({
  productId: 'traillog',
  edition: trailPro,
  name: '苏禾',
  email: 'suhe@example.com',
  org: '',
  reason: '试用期结束未续费，保留记录。',
  issuedDaysAgo: 60,
  validFromDaysAgo: 60,
  validUntilDays: -10,
  status: 'active',
});

function addActivation(license, deviceName, platform, appVersion, lastSeenDaysAgo, status = 'active') {
  const activation = {
    id: randomId('act'),
    licenseId: license.id,
    fingerprintHash: crypto.randomBytes(32).toString('hex'),
    deviceName,
    platform,
    appVersion,
    status,
    firstSeenAt: ago(lastSeenDaysAgo + 20),
    lastSeenAt: ago(lastSeenDaysAgo),
    lastIpMasked: '203.0.113.*',
    tokenJti: randomId('tok'),
    createdAt: ago(lastSeenDaysAgo + 20),
  };
  if (status !== 'active') {
    activation.deactivatedAt = ago(2);
    activation.deactivatedReason = '授权已撤销';
  }
  store.db.activations.push(activation);
  if (status === 'active') {
    store.audit('client', 'activation.create', 'activation', activation.id, `设备激活：${license.licensee.name}`, {
      licenseId: license.id,
      deviceName,
      platform,
      appVersion,
      fingerprintShort: activation.fingerprintHash.slice(0, 12),
    });
  }
  return activation;
}

addActivation(licLin, 'Lin 的 MacBook Pro', 'macOS 15.2', '1.4.2', 0.2);
addActivation(licLin, 'Lin 的 iPhone', 'iOS 19.1', '1.4.2', 1.1);
addActivation(licLin, 'Lin 的备用机', 'Windows 11', '1.3.9', 16, 'deactivated');
addActivation(licRevoked, '未知 Windows 设备', 'Windows 10', '1.2.0', 2, 'deactivated');
const trailLicense = store.db.licenses.find((l) => l.productId === 'traillog' && l.licensee.name === '阿岚');
addActivation(trailLicense, 'Alan 的 iPad', 'iPadOS 19', '2.0.1', 0.6);

store.audit('admin:维护者', 'license.revoke', 'license', licRevoked.id, `撤销「${licRevoked.licensee.name}」的授权`, {
  licenseId: licRevoked.id,
  reason: licRevoked.revokeReason,
  releasedDevices: 1,
});
store.audit('admin:维护者', 'admin.login', 'admin', 'admin', '管理员登录', {
  ip: '127.0.0.*',
});
store.save();

console.log('演示数据已写入：');
console.log(`  产品 ${store.db.products.length} 个，功能 ${store.db.features.length} 项，版本 ${store.db.editions.length} 个`);
console.log(`  授权 ${store.db.licenses.length} 份，设备 ${store.db.activations.length} 台，审计 ${store.db.audit.length} 条`);
console.log('现在启动服务：');
console.log(`  npm start（源码目录）`);
console.log(`  pro-license-center --data-dir "${config.dataDir}"（npm 包）`);
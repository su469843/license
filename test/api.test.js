import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FINGERPRINT_A,
  FINGERPRINT_B,
  adminClient,
  clientPost,
  configurePro,
  createProduct,
  issueLicense,
  login,
  startServer,
} from './helpers.js';

function expectError(result, status, code) {
  assert.equal(result.response.status, status, JSON.stringify(result.data));
  assert.equal(result.data.error?.code, code, JSON.stringify(result.data));
}

test('管理端与客户端完整流程', async () => {
  const server = await startServer();
  try {
    const base = server.url;

    // 未登录访问被拒绝
    const anonymous = await fetch(`${base}/api/admin/licenses`);
    assert.equal(anonymous.status, 401);

    // 错误密码
    const wrong = await login(base, 'wrong-password');
    assert.equal(wrong.response.status, 401);
    assert.equal(wrong.data.error.code, 'INVALID_CREDENTIALS');

    // 正确登录
    const session = await login(base);
    assert.equal(session.response.status, 200);
    assert.ok(session.cookie.startsWith('pl_session='));
    const admin = adminClient(base, session.cookie);

    const sessionInfo = await admin('/session');
    assert.equal(sessionInfo.data.authenticated, true);

    // CSRF 自定义头缺失
    const noCsrf = await admin('/products', {
      method: 'POST',
      body: { name: '没有 CSRF 头' },
      headers: { 'X-Requested-With': '' },
    });
    expectError(noCsrf, 403, 'CSRF_REJECTED');

    // 创建产品
    const productResult = await createProduct(admin);
    assert.equal(productResult.response.status, 201);
    const product = productResult.data.product;
    assert.equal(product.id, 'test-app');
    assert.deepEqual(
      product.editions.map((edition) => edition.key),
      ['free', 'pro'],
    );
    assert.equal(product.features.length, 3);

    // 保存权限矩阵
    const matrix = await configurePro(admin);
    assert.equal(matrix.response.status, 200);
    const pro = matrix.data.editions.find((edition) => edition.key === 'pro');
    assert.equal(pro.features.cloud_sync, true);
    assert.equal(pro.features.ai_quota, 50);

    // 缺少理由不能签发
    const noReason = await issueLicense(admin, { reason: '' });
    expectError(noReason, 400, 'INVALID_REASON');

    // 正常签发
    const issued = await issueLicense(admin, { maxDevices: 1 });
    assert.equal(issued.response.status, 201);
    const license = issued.data.license;
    assert.match(license.key, /^PL(-[A-Z0-9]{4}){4}$/);
    assert.equal(license.features.cloud_sync, true);
    assert.equal(license.maxDevices, 1);

    // 激活
    const activated = await clientPost(base, '/activate', {
      productId: 'test-app',
      licenseKey: license.key,
      fingerprintHash: FINGERPRINT_A,
      deviceName: '测试设备 A',
      platform: 'test',
      appVersion: '1.0.0',
    });
    assert.equal(activated.response.status, 200, JSON.stringify(activated.data));
    assert.ok(activated.data.token);
    assert.equal(activated.data.license.features.ai_quota, 50);

    // 设备上限
    const secondDevice = await clientPost(base, '/activate', {
      productId: 'test-app',
      licenseKey: license.key,
      fingerprintHash: FINGERPRINT_B,
      deviceName: '测试设备 B',
    });
    expectError(secondDevice, 403, 'DEVICE_LIMIT');

    // 心跳
    const heartbeat = await clientPost(base, '/heartbeat', {
      token: activated.data.token,
      fingerprintHash: FINGERPRINT_A,
      productId: 'test-app',
    });
    assert.equal(heartbeat.data.valid, true);
    const refreshedToken = heartbeat.data.token;
    assert.ok(refreshedToken);

    // 篡改令牌
    const parts = refreshedToken.split('.');
    const tampered = `${parts[0]}.${Buffer.from(
      JSON.stringify({ hijacked: true }),
    ).toString('base64url')}.${parts[2]}`;
    const tamperedResult = await clientPost(base, '/heartbeat', {
      token: tampered,
      fingerprintHash: FINGERPRINT_A,
      productId: 'test-app',
    });
    expectError(tamperedResult, 401, 'INVALID_TOKEN');

    // 解绑也必须校验设备绑定，不能拿别人令牌跨设备解绑
    const badDeactivate = await clientPost(base, '/deactivate', {
      token: refreshedToken,
      fingerprintHash: FINGERPRINT_B,
      productId: 'test-app',
    });
    expectError(badDeactivate, 401, 'MACHINE_MISMATCH');

    // 撤销需要理由
    const noRevokeReason = await admin(`/licenses/${license.id}/revoke`, {
      method: 'POST',
      body: { reason: '' },
    });
    expectError(noRevokeReason, 400, 'INVALID_REASON');

    // 撤销授权，设备释放，心跳返回 revoked
    const revoked = await admin(`/licenses/${license.id}/revoke`, {
      method: 'POST',
      body: { reason: '自动化测试撤销' },
    });
    assert.equal(revoked.data.license.status, 'revoked');
    assert.equal(revoked.data.releasedDevices, 1);
    const revokedHeartbeat = await clientPost(base, '/heartbeat', {
      token: refreshedToken,
      fingerprintHash: FINGERPRINT_A,
      productId: 'test-app',
    });
    assert.equal(revokedHeartbeat.data.valid, false);
    assert.equal(revokedHeartbeat.data.status, 'revoked');

    // 撤销列表带签名
    const revocations = await fetch(`${base}/api/v1/revocations?productId=test-app`);
    const revocationData = await revocations.json();
    assert.equal(revocations.status, 200);
    assert.ok(revocationData.token.split('.').length === 3);

    // 恢复 + 续期 + 重新激活
    const reinstated = await admin(`/licenses/${license.id}/reinstate`, {
      method: 'POST',
      body: { reason: '自动化测试恢复' },
    });
    assert.equal(reinstated.data.license.status, 'active');
    const renewed = await admin(`/licenses/${license.id}/renew`, {
      method: 'POST',
      body: { days: 10 },
    });
    assert.equal(renewed.response.status, 200);
    const reactivated = await clientPost(base, '/activate', {
      productId: 'test-app',
      licenseKey: license.key,
      fingerprintHash: FINGERPRINT_A,
    });
    assert.equal(reactivated.response.status, 200);
    assert.ok(reactivated.data.token);

    // 续期不能静默缩短已售期限
    const shortened = await admin(`/licenses/${license.id}/renew`, {
      method: 'POST',
      body: { validUntil: new Date(Date.now() + 5 * 86400000).toISOString() },
    });
    expectError(shortened, 400, 'RENEWAL_SHORTENS');

    // 到期后心跳返回 expired
    server.ctx.store.mutate((db) => {
      const record = db.licenses.find((item) => item.id === license.id);
      record.validUntil = new Date(Date.now() - 86400000).toISOString();
    });
    const expiredHeartbeat = await clientPost(base, '/heartbeat', {
      token: reactivated.data.token,
      fingerprintHash: FINGERPRINT_A,
      productId: 'test-app',
    });
    assert.equal(expiredHeartbeat.data.valid, false);
    assert.equal(expiredHeartbeat.data.status, 'expired');

    // 未生效授权
    const future = await issueLicense(admin, {
      days: 30,
      validFrom: new Date(Date.now() + 3 * 86400000).toISOString(),
      maxDevices: 1,
    });
    assert.equal(future.response.status, 201);
    const notYet = await clientPost(base, '/activate', {
      productId: 'test-app',
      licenseKey: future.data.license.key,
      fingerprintHash: FINGERPRINT_B,
    });
    expectError(notYet, 403, 'LICENSE_NOT_YET_VALID');

    // 概览与审计
    const overview = await admin('/overview');
    assert.equal(overview.data.stats.licensesTotal, 2);
    assert.equal(overview.data.security.auditChain.ok, true);
    const audit = await admin('/audit');
    assert.equal(audit.data.chain.ok, true);
    assert.ok(audit.data.total >= 8);

    // 授权详情
    const detail = await admin(`/licenses/${license.id}`);
    assert.ok(detail.data.activations.length >= 1);
    assert.ok(detail.data.audit.length >= 3);

    // 授权卡与 CSV
    const card = await fetch(`${base}/api/admin/licenses/${license.id}/card`, {
      headers: { Cookie: session.cookie },
    });
    assert.equal(card.status, 200);
    const cardData = await card.json();
    assert.equal(cardData.format, 'pro-license-card');
    assert.ok(cardData.licenseKey);

    const csv = await fetch(`${base}/api/admin/export/licenses.csv`, {
      headers: { Cookie: session.cookie },
    });
    assert.equal(csv.status, 200);
    const csvText = await csv.text();
    assert.ok(csvText.includes('授权密钥'));
    assert.ok(csvText.includes(license.key));

    // 设置与公钥
    const settings = await admin('/settings');
    assert.equal(settings.data.publicKey.alg, 'ES256');
    assert.equal(settings.data.publicKey.jwk.crv, 'P-256');
    assert.ok(settings.data.publicKey.pem.includes('BEGIN PUBLIC KEY'));

    // 管理台静态页 + 安全头
    const page = await fetch(base);
    assert.equal(page.status, 200);
    assert.match(page.headers.get('content-type'), /text\/html/);
    assert.ok(page.headers.get('content-security-policy'));

    // CORS 预检
    const preflight = await fetch(`${base}/api/v1/activate`, { method: 'OPTIONS' });
    assert.equal(preflight.status, 204);
    assert.equal(preflight.headers.get('access-control-allow-origin'), '*');

    // 健康检查
    const health = await fetch(`${base}/api/health`);
    assert.equal(health.status, 200);
    assert.equal((await health.json()).ok, true);
  } finally {
    await server.cleanup();
  }
});

test('登录失败限流', async () => {
  const server = await startServer();
  try {
    let last;
    for (let i = 0; i < 9; i += 1) {
      last = await login(server.url, `wrong-${i}`);
    }
    assert.equal(last.response.status, 429);
    const blocked = await login(server.url);
    assert.equal(blocked.response.status, 429);
    assert.equal(blocked.data.error.code, 'RATE_LIMITED');
  } finally {
    await server.cleanup();
  }
});
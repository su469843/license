import test from 'node:test';
import assert from 'node:assert/strict';
import { ProLicense, LicenseError, memoryStorage } from '../sdk/js/pro-license.js';
import {
  LicenseGateError,
  createLicenseGate,
  verifyLicenseToken,
} from '../sdk/server/node-license-gate.js';
import {
  FINGERPRINT_A,
  FINGERPRINT_B,
  adminClient,
  configurePro,
  createProduct,
  issueLicense,
  login,
  startServer,
} from './helpers.js';

const STATE_KEY = 'prolicense:test-app';

function cloneState(storage) {
  const raw = storage._map.get(STATE_KEY);
  assert.ok(raw, '授权状态应该已经写入');
  return JSON.parse(raw);
}

test('JS SDK：激活、刷新、设备上限、撤销同步、时钟回拨与篡改检测', async () => {
  const server = await startServer();
  const clients = [];
  try {
    const base = server.url;
    const session = await login(base);
    const admin = adminClient(base, session.cookie);
    await createProduct(admin);
    await configurePro(admin);
    const issued = await issueLicense(admin, { maxDevices: 1 });
    const license = issued.data.license;
    const settings = await admin('/settings');
    const jwk = settings.data.publicKey.jwk;
    const pem = settings.data.publicKey.pem;

    const storage = memoryStorage();
    const makeClient = (fingerprint, store = storage) => {
      const client = new ProLicense({
        productId: 'test-app',
        publicKey: jwk,
        apiBase: base,
        fingerprint: async () => fingerprint,
        storage: store,
        appVersion: '1.0.0',
        autoRefresh: false,
      });
      clients.push(client);
      return client;
    };

    const client = makeClient('sdk-machine-a');
    let report = await client.init({ refresh: false });
    assert.equal(report.status, 'not_activated');
    assert.equal(report.allowed, false);

    report = await client.activate(license.key);
    assert.equal(report.status, 'active');
    assert.equal(report.isPro, true);
    assert.equal(report.edition, 'pro');
    assert.equal(client.has('cloud_sync'), true);
    assert.equal(client.has('missing_feature'), false);
    assert.equal(client.limit('ai_quota'), 50);
    assert.ok(client.fingerprintHash);

    const activeState = cloneState(storage);
    const activeToken = activeState.token;
    assert.ok(activeToken);

    // 服务端门禁：有效令牌可以访问受保护功能
    const claims = verifyLicenseToken(activeToken, {
      publicKey: pem,
      productId: 'test-app',
      feature: 'cloud_sync',
    });
    assert.equal(claims.sub, license.id);
    assert.equal(claims.features.ai_quota, 50);
    assert.throws(
      () =>
        verifyLicenseToken(activeToken, {
          publicKey: pem,
          productId: 'test-app',
          feature: 'missing_feature',
        }),
      (error) => error instanceof LicenseGateError && error.status === 403,
    );
    assert.throws(
      () =>
        verifyLicenseToken(activeToken, {
          publicKey: pem,
          productId: 'another-app',
        }),
      (error) => error instanceof LicenseGateError && error.status === 403,
    );

    // 刷新
    report = await client.refresh();
    assert.equal(report.status, 'active');

    // 解绑与重新激活
    report = await client.deactivate();
    assert.equal(report.status, 'not_activated');
    assert.equal(client.has('cloud_sync'), false);
    report = await client.activate(license.key);
    assert.equal(report.status, 'active');

    // 设备上限
    const other = makeClient('sdk-machine-b', memoryStorage());
    await other.init({ refresh: false });
    await assert.rejects(
      () => other.activate(license.key),
      (error) => error instanceof LicenseError && error.code === 'DEVICE_LIMIT',
    );

    // 撤销后在线刷新立即失效
    await admin(`/licenses/${license.id}/revoke`, {
      method: 'POST',
      body: { reason: 'SDK 测试撤销' },
    });
    report = await client.refresh();
    assert.equal(report.status, 'revoked');
    assert.equal(client.has('cloud_sync'), false);
    assert.equal(report.allowed, false);

    // 离线缓存：旧令牌在没有撤销缓存时仍会被本地接受，同步撤销列表后立即失效
    const offlineStorage = memoryStorage({
      [STATE_KEY]: JSON.stringify(activeState),
    });
    const offline = makeClient('sdk-machine-a', offlineStorage);
    report = await offline.init({ refresh: false });
    assert.equal(report.status, 'active');
    const count = await offline.syncRevocations();
    assert.ok(count >= 1);
    report = offline.report();
    assert.equal(report.status, 'revoked');
    assert.equal(offline.has('cloud_sync'), false);

    // 服务端门禁必须结合撤销查询
    let gateStatus = null;
    let gateBody = '';
    const fakeRes = {
      headersSent: false,
      writeHead(status) {
        gateStatus = status;
        this.headersSent = true;
      },
      end(body) {
        gateBody = body;
      },
    };
    const gate = createLicenseGate({
      publicKey: pem,
      productId: 'test-app',
      feature: 'cloud_sync',
      isRevoked: async (tokenClaims) => tokenClaims.sub === license.id,
    });
    await gate(
      { method: 'GET', headers: { authorization: `License ${activeToken}` } },
      fakeRes,
      () => {
        throw new Error('被撤销的授权不应通过门禁');
      },
    );
    assert.equal(gateStatus, 403);
    assert.match(gateBody, /LICENSE_REVOKED/);

    // 恢复了授权并续期后，可以重新激活（同时清除旧的撤销缓存与服务端拒绝状态）
    await client.syncRevocations();
    assert.equal(client.report().status, 'revoked');
    await admin(`/licenses/${license.id}/reinstate`, {
      method: 'POST',
      body: { reason: 'SDK 测试恢复' },
    });
    await admin(`/licenses/${license.id}/renew`, {
      method: 'POST',
      body: { days: 30 },
    });
    report = await client.activate(license.key);
    assert.equal(report.status, 'active');
    assert.equal(client.has('cloud_sync'), true);
    const freshState = cloneState(storage);

    // 时钟回拨检测
    const clockStorage = memoryStorage({
      [STATE_KEY]: JSON.stringify({
        ...freshState,
        highWater: Date.now() + 5 * 86400000,
      }),
    });
    const clockClient = makeClient('sdk-machine-a', clockStorage);
    report = await clockClient.init({ refresh: false });
    assert.equal(report.status, 'clock_tampered');
    assert.equal(report.allowed, false);
    assert.equal(clockClient.has('cloud_sync'), false);

    // 篡改令牌检测
    const tamperStorage = memoryStorage({
      [STATE_KEY]: JSON.stringify({
        ...freshState,
        token: `${freshState.token.slice(0, -4)}AAAA`,
      }),
    });
    const tamperedClient = makeClient('sdk-machine-a', tamperStorage);
    report = await tamperedClient.init({ refresh: false });
    assert.equal(report.status, 'invalid');
    assert.equal(report.allowed, false);
  } finally {
    clients.forEach((client) => client.destroy());
    await server.cleanup();
  }
});
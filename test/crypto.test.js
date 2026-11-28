import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  ensureSigningKeys,
  hashPassword,
  signJws,
  verifyJws,
  verifyPassword,
} from '../server/crypto.js';
import { loadConfig } from '../server/config.js';
import { loadStore } from '../server/store.js';
import { requestIp } from '../server/http.js';
import { maskIp } from '../server/util.js';

test('ES256 令牌：签名、验签、篡改检测、换钥检测', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pl-crypto-'));
  try {
    const keys = ensureSigningKeys(path.join(dir, 'keys'));
    const token = signJws({ hello: '世界', n: 1 }, keys);
    const verified = verifyJws(token, keys);
    assert.equal(verified.payload.hello, '世界');
    assert.equal(verified.header.alg, 'ES256');
    assert.equal(verified.header.kid, keys.kid);

    const parts = token.split('.');
    const tamperedPayload = Buffer.from(
      JSON.stringify({ hello: '篡改', n: 1 }),
    ).toString('base64url');
    const tampered = `${parts[0]}.${tamperedPayload}.${parts[2]}`;
    assert.throws(() => verifyJws(tampered, keys), /签名/);

    const otherKeys = ensureSigningKeys(path.join(dir, 'other-keys'));
    assert.throws(() => verifyJws(token, otherKeys), /签名/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('管理员密码：scrypt 哈希与校验', () => {
  const stored = hashPassword('correct horse battery staple');
  assert.equal(verifyPassword('correct horse battery staple', stored), true);
  assert.equal(verifyPassword('wrong password', stored), false);
  assert.notEqual(hashPassword('same password'), hashPassword('same password'));
});

test('签名密钥：只缺公钥可恢复，缺私钥或公私钥不匹配则拒绝启动', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pl-keys-'));
  try {
    const keys = ensureSigningKeys(path.join(dir, 'main'));
    fs.unlinkSync(keys.paths.publicPath);
    const recovered = ensureSigningKeys(path.join(dir, 'main'));
    assert.equal(recovered.kid, keys.kid);
    assert.equal(recovered.publicPem.trim(), keys.publicPem.trim());

    // Windows 编辑器/备份可能把换行改成 CRLF，密钥本身没有变化，应继续启动
    fs.writeFileSync(
      recovered.paths.publicPath,
      recovered.publicPem.replace(/\n/g, '\r\n'),
    );
    assert.equal(ensureSigningKeys(path.join(dir, 'main')).kid, keys.kid);

    const other = ensureSigningKeys(path.join(dir, 'other'));
    fs.copyFileSync(other.paths.publicPath, keys.paths.publicPath);
    assert.throws(() => ensureSigningKeys(path.join(dir, 'main')), /不匹配/);

    fs.unlinkSync(keys.paths.privatePath);
    assert.throws(() => ensureSigningKeys(path.join(dir, 'main')), /私钥缺失/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('CSV 单元格：公式注入会被中和', async () => {
  const { csvCell } = await import('../server/util.js');
  assert.equal(csvCell('=HYPERLINK("http://x")'), `"'=HYPERLINK(""http://x"")"`);
  assert.equal(csvCell('+123'), "'+123");
  assert.equal(csvCell('普通文本'), '普通文本');
});

test('代理 IP：默认不信任 XFF，多级反代按跳数取右侧地址', () => {
  const request = {
    headers: { 'x-forwarded-for': '1.2.3.4, 5.6.7.8, 9.10.11.12' },
    socket: { remoteAddress: '127.0.0.1' },
  };
  assert.equal(requestIp(request, { trustProxy: false }), '127.0.0.1');
  assert.equal(
    requestIp(request, { trustProxy: true, trustProxyHops: 1 }),
    '9.10.11.12',
  );
  assert.equal(
    requestIp(request, { trustProxy: true, trustProxyHops: 2 }),
    '5.6.7.8',
  );
  assert.equal(maskIp('::1'), '::1');
  assert.equal(maskIp('2001:db8:abcd::1'), '2001:db8::');
});

test('审计链：写入、校验、篡改检测', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pl-audit-'));
  try {
    const config = loadConfig({ dataDir: dir });
    const store = loadStore(config);
    store.audit('admin:测试', 'license.issue', 'license', 'lic_1', '签发授权', {
      reason: '测试',
    });
    store.audit('admin:测试', 'license.revoke', 'license', 'lic_1', '撤销授权', {
      reason: '测试撤销',
    });
    store.save();
    assert.equal(store.verifyAudit().ok, true);
    assert.equal(store.verifyAudit().total, 2);

    store.db.audit[0].summary = '被悄悄修改的摘要';
    const result = store.verifyAudit();
    assert.equal(result.ok, false);
    assert.equal(result.brokenSeq, 1);

    store.db.audit[0].summary = '签发授权';
    assert.equal(store.verifyAudit().ok, true);
    store.db.audit.pop();
    const truncated = store.verifyAudit();
    assert.equal(truncated.ok, false);
    assert.equal(truncated.reason, 'tail_truncated');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
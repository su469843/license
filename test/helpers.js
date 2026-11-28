import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { boot } from '../server/bootstrap.js';

export const TEST_PASSWORD = 'test-password-123';

export async function startServer({ password = TEST_PASSWORD } = {}) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pro-license-test-'));
  const app = await boot({
    dataDir,
    port: 0,
    quiet: true,
    adminPassword: password,
  });
  return {
    ...app,
    dataDir,
    async cleanup() {
      await app.close();
      fs.rmSync(dataDir, { recursive: true, force: true });
    },
  };
}

export async function login(base, password = TEST_PASSWORD) {
  const response = await fetch(`${base}/api/admin/login`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'ProLicense-Admin',
    },
    body: JSON.stringify({ password }),
  });
  const data = await response.json();
  const cookies = response.headers.getSetCookie?.() || [];
  const cookie = cookies[0]?.split(';')[0] || '';
  return { response, data, cookie };
}

export function adminClient(base, cookie) {
  return async function admin(path, { method = 'GET', body, headers = {} } = {}) {
    const response = await fetch(`${base}/api/admin${path}`, {
      method,
      headers: {
        Cookie: cookie,
        'X-Requested-With': 'ProLicense-Admin',
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...headers,
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    let data = {};
    try {
      data = await response.json();
    } catch {
      /* 文件下载等非 JSON 响应 */
    }
    return { response, data };
  };
}

export async function clientPost(base, path, body) {
  const response = await fetch(`${base}/api/v1${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await response.json();
  return { response, data };
}

export async function createProduct(admin, overrides = {}) {
  const result = await admin('/products', {
    method: 'POST',
    body: {
      name: '测试应用',
      id: 'test-app',
      description: '测试产品',
      features: [
        { name: '云同步', key: 'cloud_sync' },
        { name: '导出', key: 'export' },
        { name: 'AI 次数', key: 'ai_quota', kind: 'quota', unit: '次' },
        ...(overrides.features || []),
      ],
      ...overrides,
    },
  });
  return result;
}

export async function configurePro(admin, productId = 'test-app') {
  return admin(`/products/${productId}/entitlements`, {
    method: 'POST',
    body: {
      editions: [
        {
          key: 'pro',
          features: { cloud_sync: true, export: true, ai_quota: 50 },
          limits: { maxDevices: 2, tokenTtlDays: 30, graceDays: 7 },
        },
      ],
    },
  });
}

export async function issueLicense(admin, overrides = {}) {
  return admin('/licenses', {
    method: 'POST',
    body: {
      productId: 'test-app',
      editionKey: 'pro',
      licenseeName: '测试用户',
      licenseeEmail: 'test@example.com',
      reason: '自动化测试授权',
      days: 30,
      maxDevices: 2,
      ...overrides,
    },
  });
}

export const FINGERPRINT_A = 'a'.repeat(64);
export const FINGERPRINT_B = 'b'.repeat(64);
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');

/**
 * 所有路径都可以通过环境变量覆盖，方便测试与部署。
 * 默认只监听本机 127.0.0.1，避免把管理台误暴露到公网。
 */
export function loadConfig(overrides = {}) {
  const dataDir =
    overrides.dataDir ||
    process.env.PROLICENSE_DATA_DIR ||
    path.join(root, 'data');

  return {
    root,
    publicDir: path.join(root, 'public'),
    dataDir,
    dbPath: path.join(dataDir, 'db.json'),
    keysDir: path.join(dataDir, 'keys'),
    adminPath: path.join(dataDir, 'admin.json'),
    backupsDir: path.join(dataDir, 'backups'),
    host: overrides.host || process.env.HOST || '127.0.0.1',
    port: overrides.port ?? Number(process.env.PORT || 4318),
    issuer: 'pro-license',
    sessionTtlMs: 12 * 60 * 60 * 1000,
    cookieName: 'pl_session',
    quiet: Boolean(overrides.quiet),
    trustProxy:
      overrides.trustProxy ??
      process.env.PROLICENSE_TRUST_PROXY === '1',
    trustProxyHops: Number(
      overrides.trustProxyHops ??
        process.env.PROLICENSE_TRUST_PROXY_HOPS ??
        1,
    ),
    adminPassword:
      overrides.adminPassword ?? process.env.ADMIN_PASSWORD ?? '',
  };
}

export const DEFAULT_EDITION_LIMITS = {
  maxDevices: 3,
  tokenTtlDays: 30,
  graceDays: 7,
};
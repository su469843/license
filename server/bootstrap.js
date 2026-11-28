import http from 'node:http';
import { loadConfig } from './config.js';
import { loadStore } from './store.js';
import { ensureSigningKeys } from './crypto.js';
import { AdminAuth } from './auth.js';
import { createAdminApi } from './api-admin.js';
import { createClientApi } from './api-client.js';
import {
  applySecurityHeaders,
  sendError,
  sendJson,
  serveStatic,
} from './http.js';
import { HttpError } from './errors.js';

function printBanner({ url, config, keys, initialPassword, firstRun, licenseCount }) {
  const lines = [
    '',
    '  ┌─────────────────────────────────────────────────────────┐',
    '  │  尊重开发者 · Pro License Center                        │',
    '  └─────────────────────────────────────────────────────────┘',
    '',
    `  控制台   ${url}`,
    `  数据目录 ${config.dataDir}`,
    `  公钥指纹 ${keys.kid}`,
    '',
  ];
  if (keys.generated && licenseCount > 0) {
    lines.push('  注意：本次启动重新生成了签名密钥对。');
    lines.push(`  现有 ${licenseCount} 份授权的已签发令牌将无法验证，用户需要重新激活。`);
    lines.push('  如果这不是有意的密钥轮换，请立即停止服务并从备份恢复 data/keys/。');
    lines.push('');
  }
  if (firstRun) {
    lines.push('  ── 首次启动 · 管理员密码只显示这一次 ──────────────────────');
    if (initialPassword) {
      lines.push('');
      lines.push(`     管理员密码：  ${initialPassword}`);
      lines.push('');
      lines.push('     请立即保存到密码管理器。忘记密码可运行：');
      lines.push('       pro-license-center set-password   （npm 安装）');
      lines.push('       npm run set-password              （源码目录）');
    } else {
      lines.push('     已使用 ADMIN_PASSWORD 环境变量初始化。');
    }
    lines.push('  ──────────────────────────────────────────────────────────');
    lines.push('');
  }
  lines.push('  提示：默认只监听 127.0.0.1。部署到服务器时请使用 HTTPS 反向代理，');
  lines.push('  并在环境变量中设置 PROLICENSE_SECURE_COOKIE=1；在可信反代后设置');
  lines.push('  PROLICENSE_TRUST_PROXY=1（多级反代再加 PROLICENSE_TRUST_PROXY_HOPS），');
  lines.push('  让登录限流与审计 IP 使用真实来源。');
  lines.push('');
  console.log(lines.join('\n'));
}

export async function boot(overrides = {}) {
  const config = loadConfig(overrides);
  const store = loadStore(config);
  const keys = ensureSigningKeys(config.keysDir);
  const auth = new AdminAuth(config);
  const initResult = auth.init();

  const ctx = { config, store, keys, auth };
  const adminApi = createAdminApi(ctx);
  const clientApi = createClientApi(ctx);

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      const isClientApi = url.pathname.startsWith('/api/v1/');
      const isAdminApi = url.pathname.startsWith('/api/admin/');

      if (isClientApi) {
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Requested-With');
        res.setHeader('Access-Control-Max-Age', '600');
        if (req.method === 'OPTIONS') {
          res.writeHead(204);
          res.end();
          return;
        }
        applySecurityHeaders(res, { api: true });
        await clientApi(req, res);
        return;
      }

      if (isAdminApi) {
        applySecurityHeaders(res, { api: true });
        await adminApi(req, res);
        return;
      }

      if (url.pathname === '/api/health') {
        applySecurityHeaders(res, { api: true });
        sendJson(res, 200, {
          ok: true,
          service: 'pro-license',
          time: new Date().toISOString(),
        });
        return;
      }

      if (url.pathname.startsWith('/api/')) {
        applySecurityHeaders(res, { api: true });
        sendError(res, new HttpError(404, 'NOT_FOUND', '接口不存在。'));
        return;
      }

      if (req.method !== 'GET' && req.method !== 'HEAD') {
        sendError(res, new HttpError(405, 'METHOD_NOT_ALLOWED', '只支持 GET 请求。'));
        return;
      }
      serveStatic(req, res, config.publicDir, url.pathname);
    } catch (error) {
      if (!res.headersSent) {
        sendError(res, error);
      } else {
        res.end();
      }
    }
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(config.port, config.host, () => {
      server.removeListener('error', reject);
      resolve();
    });
  });

  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : config.port;
  const configuredPort = overrides.port ?? Number(process.env.PORT ?? config.port);
  // 端口为 0 时使用系统分配的端口
  const actualPort = configuredPort === 0 ? port : config.port;
  const url = `http://${config.host}:${actualPort}`;

  if (!config.quiet) {
    printBanner({
      url,
      config,
      keys,
      initialPassword: initResult.initialPassword,
      firstRun: initResult.firstRun,
      licenseCount: store.db.licenses.length,
    });
  }

  return {
    server,
    url,
    port: actualPort,
    ctx,
    close: () =>
      new Promise((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections?.();
      }),
  };
}

export { loadConfig };
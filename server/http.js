import fs from 'node:fs';
import path from 'node:path';
import { HttpError } from './errors.js';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json',
};

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
};

const CSP =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; " +
  "img-src 'self' data:; connect-src 'self'; font-src 'self'; " +
  "frame-ancestors 'none'; base-uri 'none'; form-action 'self'";

export function parseCookies(header) {
  const result = {};
  if (!header) return result;
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index < 0) continue;
    const key = part.slice(0, index).trim();
    const value = part.slice(index + 1).trim();
    if (!key) continue;
    try {
      result[key] = decodeURIComponent(value);
    } catch {
      result[key] = value;
    }
  }
  return result;
}

export function serializeCookie(name, value, options = {}) {
  const segments = [`${name}=${encodeURIComponent(value)}`];
  segments.push(`Path=${options.path || '/'}`);
  if (options.maxAge !== undefined) segments.push(`Max-Age=${options.maxAge}`);
  if (options.httpOnly !== false) segments.push('HttpOnly');
  segments.push(`SameSite=${options.sameSite || 'Strict'}`);
  if (options.secure) segments.push('Secure');
  return segments.join('; ');
}

export function applySecurityHeaders(res, { html = false, api = false } = {}) {
  for (const [key, value] of Object.entries(SECURITY_HEADERS)) {
    res.setHeader(key, value);
  }
  if (html) {
    res.setHeader('Content-Security-Policy', CSP);
  }
  if (api) {
    res.setHeader('Cache-Control', 'no-store');
  }
}

export function sendJson(res, status, data, headers = {}) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    ...headers,
  });
  res.end(body);
}

export function sendText(res, status, text, contentType = 'text/plain; charset=utf-8', headers = {}) {
  res.writeHead(status, {
    'Content-Type': contentType,
    'Content-Length': Buffer.byteLength(text),
    ...headers,
  });
  res.end(text);
}

export function sendError(res, error) {
  if (error instanceof HttpError) {
    sendJson(res, error.status, {
      error: {
        code: error.code,
        message: error.message,
        detail: error.detail,
      },
    });
    return;
  }
  console.error('[pro-license] 未处理的错误：', error);
  sendJson(res, 500, {
    error: {
      code: 'INTERNAL_ERROR',
      message: '服务器内部错误，请查看启动终端日志。',
      detail: null,
    },
  });
}

export async function readJson(req, { limit = 1024 * 1024 } = {}) {
  const contentType = String(req.headers['content-type'] || '');
  if (req.method !== 'GET' && contentType && !contentType.includes('application/json')) {
    throw new HttpError(415, 'UNSUPPORTED_MEDIA_TYPE', '请求体必须是 JSON。');
  }
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > limit) {
      throw new HttpError(413, 'PAYLOAD_TOO_LARGE', '请求体过大。');
    }
    chunks.push(chunk);
  }
  if (!total) return {};
  try {
    const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new HttpError(400, 'INVALID_JSON', '请求体必须是 JSON 对象。');
    }
    return parsed;
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(400, 'INVALID_JSON', 'JSON 格式不正确。');
  }
}

export function clientIp(req) {
  return req.socket.remoteAddress || '';
}

/**
 * 获取请求来源 IP。
 * 只有显式开启 trustProxy 时才信任 X-Forwarded-For；
 * 默认取最右一跳（由直接反代追加，客户端不可控），多级反代请设置 hops。
 */
export function requestIp(req, { trustProxy = false, trustProxyHops = 1 } = {}) {
  if (trustProxy) {
    const header = req.headers['x-forwarded-for'];
    if (typeof header === 'string' && header.trim()) {
      const parts = header
        .split(',')
        .map((part) => part.trim())
        .filter(Boolean);
      const hops = Math.max(1, Math.min(10, Math.trunc(Number(trustProxyHops) || 1)));
      const candidate = parts[parts.length - hops] || parts[parts.length - 1];
      if (candidate) return candidate;
    }
  }
  return clientIp(req);
}

export class RateLimiter {
  constructor(limit, windowMs) {
    this.limit = limit;
    this.windowMs = windowMs;
    this.records = new Map();
  }

  take(key) {
    const now = Date.now();
    let record = this.records.get(key);
    if (!record || now - record.start > this.windowMs) {
      record = { start: now, count: 0 };
      this.records.set(key, record);
    }
    record.count += 1;
    if (this.records.size > 5000) {
      for (const [k, r] of this.records) {
        if (now - r.start > this.windowMs) this.records.delete(k);
      }
    }
    if (record.count > this.limit) {
      return {
        ok: false,
        retryAfter: Math.ceil((record.start + this.windowMs - now) / 1000),
      };
    }
    return { ok: true, retryAfter: 0 };
  }
}

export function createRouter() {
  const routes = [];

  function add(method, pattern, handler) {
    const segments = pattern.split('/').filter(Boolean);
    routes.push({ method, segments, handler });
  }

  function match(method, pathname) {
    const parts = pathname.split('/').filter(Boolean);
    for (const route of routes) {
      if (route.method !== method) continue;
      if (route.segments.length !== parts.length) continue;
      const params = {};
      let matched = true;
      for (let i = 0; i < route.segments.length; i += 1) {
        const expected = route.segments[i];
        if (expected.startsWith(':')) {
          params[expected.slice(1)] = decodeURIComponent(parts[i]);
        } else if (expected !== parts[i]) {
          matched = false;
          break;
        }
      }
      if (matched) return { route, params };
    }
    return null;
  }

  return {
    add,
    get: (pattern, handler) => add('GET', pattern, handler),
    post: (pattern, handler) => add('POST', pattern, handler),
    patch: (pattern, handler) => add('PATCH', pattern, handler),
    delete: (pattern, handler) => add('DELETE', pattern, handler),
    match,
  };
}

export function serveStatic(req, res, publicDir, pathname) {
  let relative;
  try {
    relative = decodeURIComponent(pathname);
  } catch {
    sendError(res, new HttpError(400, 'BAD_PATH', '路径格式不正确。'));
    return;
  }
  if (pathname === '/' || pathname === '') {
    relative = '/index.html';
  }
  // 单页应用回退：没有扩展名的路径一律返回 index.html
  const hasExtension = path.extname(relative) !== '';
  if (!hasExtension) relative = '/index.html';

  const filePath = path.join(publicDir, path.normalize(relative).replace(/^([/\\])+/, ''));
  const resolved = path.resolve(filePath);
  if (!resolved.startsWith(path.resolve(publicDir) + path.sep)) {
    sendError(res, new HttpError(403, 'FORBIDDEN', '禁止访问该路径。'));
    return;
  }
  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) {
    sendError(res, new HttpError(404, 'NOT_FOUND', '页面不存在。'));
    return;
  }

  const ext = path.extname(resolved).toLowerCase();
  const isHtml = ext === '.html';
  applySecurityHeaders(res, { html: isHtml });
  res.setHeader('Content-Type', MIME[ext] || 'application/octet-stream');
  res.setHeader(
    'Cache-Control',
    isHtml ? 'no-cache' : 'public, max-age=300, must-revalidate',
  );
  res.setHeader('Content-Length', fs.statSync(resolved).size);
  fs.createReadStream(resolved).pipe(res);
}

export function serveDownload(res, filename, content, contentType = 'application/octet-stream') {
  const encoded = encodeURIComponent(filename).replace(/'/g, '%27');
  res.writeHead(200, {
    'Content-Type': contentType,
    'Content-Length': Buffer.byteLength(content),
    'Content-Disposition': `attachment; filename="download.bin"; filename*=UTF-8''${encoded}`,
    'Cache-Control': 'no-store',
  });
  res.end(content);
}
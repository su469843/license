/**
 * 服务端授权门禁（Node.js，Express/Koa 风格的 (req,res,next) 中间件）
 * ---------------------------------------------------------------------------
 * 客户端 gate 只是体验层；真正值钱的服务端能力必须在这里再验一次。
 *
 * 用法：
 *   app.use('/api/pro', createLicenseGate({
 *     publicKey: process.env.PRO_LICENSE_PUBLIC_KEY, // PEM
 *     productId: 'inknote',
 *     feature: 'ai_polish',
 *   }));
 *
 * 客户端请求头：
 *   Authorization: License <token-from-ProLicense>
 *   X-License-Token: <token>   // 二选一
 */
import crypto from 'node:crypto';

export class LicenseGateError extends Error {
  constructor(status, code, message) {
    super(message);
    this.name = 'LicenseGateError';
    this.status = status;
    this.code = code;
  }
}

function decodeJson(part) {
  return JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));
}

export function licenseHasFeature(claims, feature) {
  const value = claims?.features?.[feature];
  if (value === true) return true;
  if (typeof value === 'number') return value > 0;
  return false;
}

export function verifyLicenseToken(token, options = {}) {
  if (typeof token !== 'string' || token.split('.').length !== 3) {
    throw new LicenseGateError(401, 'INVALID_TOKEN', '授权凭证格式不正确。');
  }
  if (!options.publicKey) {
    throw new Error('verifyLicenseToken 需要 publicKey（PEM 或 KeyObject）。');
  }
  const [encodedHeader, encodedPayload, encodedSignature] = token.split('.');
  let header;
  let claims;
  try {
    header = decodeJson(encodedHeader);
    claims = decodeJson(encodedPayload);
  } catch {
    throw new LicenseGateError(401, 'INVALID_TOKEN', '授权凭证无法解析。');
  }
  if (header.alg !== 'ES256' || header.typ !== 'JWT') {
    throw new LicenseGateError(401, 'INVALID_TOKEN', '授权凭证算法不受支持。');
  }
  const key =
    typeof options.publicKey === 'string' || Buffer.isBuffer(options.publicKey)
      ? crypto.createPublicKey(options.publicKey)
      : options.publicKey;
  const valid = crypto.verify(
    'sha256',
    Buffer.from(`${encodedHeader}.${encodedPayload}`),
    { key, dsaEncoding: 'ieee-p1363' },
    Buffer.from(encodedSignature, 'base64url'),
  );
  if (!valid) {
    throw new LicenseGateError(401, 'INVALID_SIGNATURE', '授权凭证签名无效。');
  }

  const issuer = options.issuer || 'pro-license';
  const tolerance = options.clockToleranceMs ?? 60 * 1000;
  const now = Date.now();
  if (claims.iss !== issuer) {
    throw new LicenseGateError(401, 'INVALID_TOKEN', '授权签发方不匹配。');
  }
  if (options.productId && claims.aud !== options.productId) {
    throw new LicenseGateError(403, 'PRODUCT_MISMATCH', '授权不属于当前产品。');
  }
  if (!claims.exp || now > Number(claims.exp) * 1000 + tolerance) {
    throw new LicenseGateError(401, 'LICENSE_EXPIRED', '授权已到期。');
  }
  if (claims.nbf && now + tolerance < Number(claims.nbf) * 1000) {
    throw new LicenseGateError(401, 'LICENSE_NOT_YET_VALID', '授权尚未生效。');
  }

  const required = [];
  if (Array.isArray(options.feature)) required.push(...options.feature);
  else if (options.feature) required.push(options.feature);
  for (const feature of required) {
    if (!licenseHasFeature(claims, feature)) {
      throw new LicenseGateError(403, 'FEATURE_NOT_LICENSED', `当前授权不包含功能：${feature}`);
    }
  }

  return claims;
}

function extractToken(req) {
  const authorization = String(req.headers.authorization || '');
  const match = authorization.match(/^(?:License|Bearer)\s+(.+)$/i);
  if (match) return match[1].trim();
  const headerToken = req.headers['x-license-token'];
  return headerToken ? String(headerToken).trim() : '';
}

export function createLicenseGate(options = {}) {
  return async function licenseGate(req, res, next) {
    if (req.method === 'OPTIONS') {
      if (typeof next === 'function') return next();
      return true;
    }
    try {
      const token = extractToken(req);
      if (!token) {
        throw new LicenseGateError(401, 'MISSING_LICENSE', '请求缺少授权凭证。');
      }
      const claims = verifyLicenseToken(token, options);
      if (typeof options.isRevoked === 'function') {
        const revoked = await options.isRevoked(claims);
        if (revoked) {
          throw new LicenseGateError(403, 'LICENSE_REVOKED', '授权已被暂停。');
        }
      }
      req.license = claims;
      if (typeof next === 'function') return next();
      return claims;
    } catch (error) {
      const status = error.status || 500;
      const code = error.code || 'GATE_ERROR';
      const message = error.message || '授权校验失败。';
      if (typeof options.onError === 'function') {
        return options.onError(error, req, res);
      }
      if (res.headersSent) {
        res.end();
        return undefined;
      }
      res.writeHead(status, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        ...(options.corsOrigin
          ? { 'Access-Control-Allow-Origin': options.corsOrigin }
          : {}),
      });
      res.end(JSON.stringify({ error: { code, message } }));
      return undefined;
    }
  };
}
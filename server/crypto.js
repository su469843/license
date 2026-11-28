import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { sha256Hex } from './util.js';

const ALG = 'ES256';
const SCRYPT_PARAMS = { N: 16384, r: 8, p: 1, keylen: 64 };

function b64url(input) {
  return Buffer.from(input).toString('base64url');
}

/**
 * 加载或生成 ES256（P-256）签名密钥。
 * 选择 P-256 而不是 Ed25519，是为了浏览器 WebCrypto、Java/Android、
 * Go 三端都能直接验证，无需额外依赖。
 */
export function ensureSigningKeys(keysDir) {
  fs.mkdirSync(keysDir, { recursive: true });
  const privatePath = path.join(keysDir, 'private.pem');
  const publicPath = path.join(keysDir, 'public.pem');
  const hasPrivate = fs.existsSync(privatePath);
  const hasPublic = fs.existsSync(publicPath);
  let generated = false;

  if (!hasPrivate && hasPublic) {
    throw new Error(
      `签名私钥缺失但公钥仍存在（${privatePath}）。为防止所有已签发授权立即失效，已拒绝自动更换密钥。请恢复私钥；如确实要轮换，请同时删除公钥与私钥，并更新客户端钉住的公钥。`,
    );
  }

  if (!hasPrivate && !hasPublic) {
    const { privateKey, publicKey } = crypto.generateKeyPairSync('ec', {
      namedCurve: 'prime256v1',
      publicKeyEncoding: { type: 'spki', format: 'pem' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    });
    fs.writeFileSync(privatePath, privateKey, { mode: 0o600 });
    fs.writeFileSync(publicPath, publicKey, { mode: 0o644 });
    generated = true;
  }

  const privatePem = fs.readFileSync(privatePath, 'utf8');
  const privateKey = crypto.createPrivateKey(privatePem);
  const derivedDer = crypto
    .createPublicKey(privateKey)
    .export({ type: 'spki', format: 'der' });

  let publicPem;
  let publicKey;
  if (hasPublic) {
    publicPem = fs.readFileSync(publicPath, 'utf8');
    publicKey = crypto.createPublicKey(publicPem);
    const existingDer = publicKey.export({ type: 'spki', format: 'der' });
    if (!existingDer.equals(derivedDer)) {
      throw new Error(
        '公钥与私钥不匹配。为避免客户端无法验证新签发的令牌，已拒绝启动。请恢复匹配的密钥对。',
      );
    }
  } else {
    // 公钥文件缺失是可恢复的：从私钥重新导出，不更换密钥
    publicPem = crypto
      .createPublicKey(privateKey)
      .export({ type: 'spki', format: 'pem' });
    fs.writeFileSync(publicPath, publicPem, { mode: 0o644 });
    publicKey = crypto.createPublicKey(publicPem);
  }

  const jwk = publicKey.export({ format: 'jwk' });
  delete jwk.key_ops;
  delete jwk.ext;
  const kid = sha256Hex(Buffer.from(derivedDer)).slice(0, 16);

  return {
    privateKey,
    publicKey,
    privatePem,
    publicPem,
    jwk,
    kid,
    generated,
    alg: ALG,
    paths: { privatePath, publicPath },
  };
}

export function signJws(payload, keys) {
  const header = { alg: ALG, typ: 'JWT', kid: keys.kid };
  const encodedHeader = b64url(JSON.stringify(header));
  const encodedPayload = b64url(JSON.stringify(payload));
  const signingInput = Buffer.from(`${encodedHeader}.${encodedPayload}`);
  const signature = crypto.sign('sha256', signingInput, {
    key: keys.privateKey,
    dsaEncoding: 'ieee-p1363',
  });
  return `${encodedHeader}.${encodedPayload}.${signature.toString('base64url')}`;
}

export function verifyJws(token, keys) {
  if (typeof token !== 'string') {
    throw new Error('令牌格式不正确');
  }
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new Error('令牌格式不正确');
  }
  const [encodedHeader, encodedPayload, encodedSignature] = parts;
  let header;
  let payload;
  try {
    header = JSON.parse(Buffer.from(encodedHeader, 'base64url').toString('utf8'));
    payload = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8'));
  } catch {
    throw new Error('令牌内容无法解析');
  }
  if (header.alg !== ALG || header.typ !== 'JWT') {
    throw new Error('不支持的令牌算法');
  }
  const signature = Buffer.from(encodedSignature, 'base64url');
  const ok = crypto.verify(
    'sha256',
    Buffer.from(`${encodedHeader}.${encodedPayload}`),
    { key: keys.publicKey, dsaEncoding: 'ieee-p1363' },
    signature,
  );
  if (!ok) {
    throw new Error('令牌签名校验失败');
  }
  return { header, payload };
}

/**
 * 设备绑定摘要。客户端用同样的公式在本地计算，无需上传原始指纹。
 * productId 参与计算，避免同一指纹跨产品复用。
 */
export function computeMachineBinding(fingerprintHash, licenseId, kid, productId) {
  return sha256Hex(`${fingerprintHash}|${licenseId}|${kid}|${productId}`);
}

// ---------------------------------------------------------------------------
// 管理员密码：scrypt + 随机盐 + 常量时间比较
// ---------------------------------------------------------------------------

export function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, SCRYPT_PARAMS.keylen, {
    N: SCRYPT_PARAMS.N,
    r: SCRYPT_PARAMS.r,
    p: SCRYPT_PARAMS.p,
    maxmem: 64 * 1024 * 1024,
  });
  return [
    'scrypt',
    SCRYPT_PARAMS.N,
    SCRYPT_PARAMS.r,
    SCRYPT_PARAMS.p,
    salt.toString('base64url'),
    hash.toString('base64url'),
  ].join('$');
}

export function verifyPassword(password, stored) {
  try {
    const [scheme, n, r, p, saltB64, hashB64] = String(stored).split('$');
    if (scheme !== 'scrypt') return false;
    const salt = Buffer.from(saltB64, 'base64url');
    const expected = Buffer.from(hashB64, 'base64url');
    const actual = crypto.scryptSync(password, salt, expected.length, {
      N: Number(n),
      r: Number(r),
      p: Number(p),
      maxmem: 64 * 1024 * 1024,
    });
    return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

export function passwordStrengthError(password) {
  if (typeof password !== 'string' || password.length < 10) {
    return '密码至少需要 10 个字符';
  }
  if (password.length > 200) {
    return '密码过长';
  }
  return '';
}
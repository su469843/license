import fs from 'node:fs';
import path from 'node:path';
import {
  hashPassword,
  passwordStrengthError,
  verifyPassword,
} from './crypto.js';
import { HttpError } from './errors.js';
import { generateReadablePassword, maskIp, nowIso, randomToken } from './util.js';
import { parseCookies, requestIp } from './http.js';

export function readAdminFile(config) {
  if (!fs.existsSync(config.adminPath)) return null;
  try {
    return JSON.parse(fs.readFileSync(config.adminPath, 'utf8'));
  } catch (error) {
    throw new Error(`管理员配置文件损坏：${error.message}`);
  }
}

export function writeAdminFile(config, data) {
  fs.mkdirSync(path.dirname(config.adminPath), { recursive: true });
  const tmp = `${config.adminPath}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(data, null, 2)}\n`, { mode: 0o600 });
  fs.renameSync(tmp, config.adminPath);
}

export function setAdminPassword(config, password) {
  const strength = passwordStrengthError(password);
  if (strength) throw new Error(strength);
  const existing = readAdminFile(config) || {};
  writeAdminFile(config, {
    name: existing.name || '维护者',
    createdAt: existing.createdAt || nowIso(),
    ...existing,
    passwordHash: hashPassword(password),
    updatedAt: nowIso(),
  });
}

export class AdminAuth {
  constructor(config) {
    this.config = config;
    this.sessions = new Map();
    this.loginAttempts = new Map();
    this.admin = null;
    this.initialPassword = null;
    this.firstRun = false;
  }

  init() {
    const existing = readAdminFile(this.config);
    if (existing) {
      this.admin = existing;
      return { firstRun: false, initialPassword: null };
    }

    let password = this.config.adminPassword || '';
    if (password) {
      const strength = passwordStrengthError(password);
      if (strength) {
        throw new Error(`ADMIN_PASSWORD 不符合要求：${strength}`);
      }
    } else {
      password = generateReadablePassword();
      this.initialPassword = password;
    }

    this.admin = {
      name: '维护者',
      createdAt: nowIso(),
      updatedAt: nowIso(),
      passwordHash: hashPassword(password),
      firstRunCompletedAt: null,
    };
    writeAdminFile(this.config, this.admin);
    this.firstRun = true;
    return { firstRun: true, initialPassword: this.initialPassword };
  }

  clientKey(req) {
    return requestIp(req, {
      trustProxy: this.config.trustProxy,
      trustProxyHops: this.config.trustProxyHops,
    });
  }

  clientIpMasked(req) {
    return maskIp(this.clientKey(req));
  }

  checkLoginRate(req) {
    this.pruneLoginAttempts();
    const key = this.clientKey(req);
    const now = Date.now();
    const record = this.loginAttempts.get(key);
    if (!record) return;
    if (record.blockedUntil && now < record.blockedUntil) {
      const retry = Math.ceil((record.blockedUntil - now) / 1000);
      throw new HttpError(
        429,
        'RATE_LIMITED',
        `尝试次数过多，请在 ${retry} 秒后再试。`,
      );
    }
    if (record.blockedUntil && now >= record.blockedUntil) {
      this.loginAttempts.delete(key);
    }
  }

  pruneLoginAttempts() {
    if (this.loginAttempts.size <= 5000) return;
    const now = Date.now();
    for (const [key, record] of this.loginAttempts) {
      const expired =
        now - record.windowStart > 10 * 60 * 1000 &&
        (!record.blockedUntil || now >= record.blockedUntil);
      if (expired) this.loginAttempts.delete(key);
    }
    if (this.loginAttempts.size > 5000) {
      const oldest = [...this.loginAttempts.entries()]
        .sort((a, b) => a[1].windowStart - b[1].windowStart)
        .slice(0, this.loginAttempts.size - 4000);
      for (const [key] of oldest) this.loginAttempts.delete(key);
    }
  }

  recordLoginFailure(req) {
    const key = this.clientKey(req);
    const now = Date.now();
    const record = this.loginAttempts.get(key) || {
      count: 0,
      windowStart: now,
      blockedUntil: 0,
    };
    if (now - record.windowStart > 10 * 60 * 1000) {
      record.count = 0;
      record.windowStart = now;
      record.blockedUntil = 0;
    }
    record.count += 1;
    if (record.count >= 8) {
      record.blockedUntil = now + 5 * 60 * 1000;
    }
    this.loginAttempts.set(key, record);
  }

  clearLoginFailures(req) {
    this.loginAttempts.delete(this.clientKey(req));
  }

  login(req, password) {
    this.checkLoginRate(req);
    if (typeof password !== 'string' || !verifyPassword(password, this.admin.passwordHash)) {
      this.recordLoginFailure(req);
      throw new HttpError(401, 'INVALID_CREDENTIALS', '密码不正确。');
    }
    this.clearLoginFailures(req);
    if (!this.admin.firstRunCompletedAt) {
      this.admin.firstRunCompletedAt = nowIso();
      writeAdminFile(this.config, this.admin);
    }
    const token = randomToken(32);
    const now = Date.now();
    this.sessions.set(token, {
      token,
      adminName: this.admin.name,
      createdAt: now,
      expiresAt: now + this.config.sessionTtlMs,
      ipMasked: this.clientIpMasked(req),
      userAgent: String(req.headers['user-agent'] || '').slice(0, 200),
    });
    this.pruneSessions();
    return { token, profile: this.profile() };
  }

  profile() {
    return {
      name: this.admin?.name || '维护者',
      createdAt: this.admin?.createdAt || null,
      firstRun: Boolean(this.admin && !this.admin.firstRunCompletedAt),
    };
  }

  pruneSessions() {
    const now = Date.now();
    for (const [token, session] of this.sessions) {
      if (session.expiresAt <= now) this.sessions.delete(token);
    }
    // 避免无限增长：最多保留 50 个会话，淘汰最早的
    if (this.sessions.size > 50) {
      const sorted = [...this.sessions.values()].sort((a, b) => a.createdAt - b.createdAt);
      for (const session of sorted.slice(0, this.sessions.size - 50)) {
        this.sessions.delete(session.token);
      }
    }
  }

  getSession(req) {
    const cookies = parseCookies(req.headers.cookie || '');
    const token = cookies[this.config.cookieName];
    if (!token) return null;
    const session = this.sessions.get(token);
    if (!session) return null;
    if (session.expiresAt <= Date.now()) {
      this.sessions.delete(token);
      return null;
    }
    // 滑动续期：剩余不足 1 小时时延长
    if (session.expiresAt - Date.now() < 60 * 60 * 1000) {
      session.expiresAt = Date.now() + this.config.sessionTtlMs;
    }
    return session;
  }

  require(req) {
    const session = this.getSession(req);
    if (!session) {
      throw new HttpError(401, 'UNAUTHENTICATED', '请先登录管理台。');
    }
    return session;
  }

  logout(req) {
    const session = this.getSession(req);
    if (session) {
      this.sessions.delete(session.token);
    }
  }

  changePassword(currentPassword, nextPassword) {
    if (!verifyPassword(currentPassword, this.admin.passwordHash)) {
      throw new HttpError(400, 'WRONG_PASSWORD', '当前密码不正确。');
    }
    const strength = passwordStrengthError(nextPassword);
    if (strength) {
      throw new HttpError(400, 'WEAK_PASSWORD', strength);
    }
    if (currentPassword === nextPassword) {
      throw new HttpError(400, 'SAME_PASSWORD', '新密码不能与当前密码相同。');
    }
    this.admin.passwordHash = hashPassword(nextPassword);
    this.admin.updatedAt = nowIso();
    writeAdminFile(this.config, this.admin);
    this.sessions.clear();
  }

  updateProfile(name) {
    const next = String(name || '').trim();
    if (next.length < 1 || next.length > 40) {
      throw new HttpError(400, 'INVALID_NAME', '显示名称需为 1-40 个字符。');
    }
    this.admin.name = next;
    this.admin.updatedAt = nowIso();
    writeAdminFile(this.config, this.admin);
    for (const session of this.sessions.values()) {
      session.adminName = next;
    }
    return this.profile();
  }
}
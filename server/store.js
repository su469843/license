import fs from 'node:fs';
import path from 'node:path';
import { canonicalJson, nowIso, randomId, sha256Hex } from './util.js';

const GENESIS_HASH = 'GENESIS';

function createEmptyDb() {
  const at = nowIso();
  return {
    schema: 1,
    createdAt: at,
    updatedAt: at,
    meta: { lastBackupDay: '' },
    products: [],
    features: [],
    editions: [],
    licenses: [],
    activations: [],
    audit: [],
  };
}

function validateDb(db, filePath) {
  const arrays = ['products', 'features', 'editions', 'licenses', 'activations', 'audit'];
  for (const key of arrays) {
    if (!Array.isArray(db[key])) {
      throw new Error(`数据文件结构异常：${key} 不是数组（${filePath}）`);
    }
  }
  if (!db.meta || typeof db.meta !== 'object') db.meta = {};
  return db;
}

function pruneBackups(backupsDir, keep = 30) {
  try {
    const files = fs
      .readdirSync(backupsDir)
      .filter((name) => /^db-\d{4}-\d{2}-\d{2}\.json$/.test(name))
      .sort();
    while (files.length > keep) {
      const old = files.shift();
      fs.unlinkSync(path.join(backupsDir, old));
    }
  } catch {
    /* 备份清理失败不应影响主流程 */
  }
}

export function loadStore(config) {
  fs.mkdirSync(config.dataDir, { recursive: true });
  fs.mkdirSync(config.backupsDir, { recursive: true });

  let db;
  if (fs.existsSync(config.dbPath)) {
    const raw = fs.readFileSync(config.dbPath, 'utf8');
    try {
      db = validateDb(JSON.parse(raw), config.dbPath);
    } catch (error) {
      const quarantine = `${config.dbPath}.corrupt-${Date.now()}`;
      fs.copyFileSync(config.dbPath, quarantine);
      throw new Error(
        `无法读取授权数据库：${error.message}。原文件已备份到 ${quarantine}，请检查后再启动。`,
      );
    }
  } else {
    db = createEmptyDb();
  }

  // 旧版本数据库没有尾部封条，首次加载时补一个，避免误报
  let auditSealAdded = false;
  if (db.audit.length && !db.meta.auditSeal) {
    const last = db.audit[db.audit.length - 1];
    db.meta.auditSeal = { count: db.audit.length, hash: last.hash, at: last.at };
    auditSealAdded = true;
  }

  function backupIfNeeded() {
    if (!fs.existsSync(config.dbPath)) return;
    const day = new Date().toISOString().slice(0, 10);
    if (db.meta.lastBackupDay === day) return;
    const target = path.join(config.backupsDir, `db-${day}.json`);
    try {
      fs.copyFileSync(config.dbPath, target);
      db.meta.lastBackupDay = day;
      pruneBackups(config.backupsDir);
    } catch {
      /* 备份失败不阻塞写入 */
    }
  }

  function save() {
    backupIfNeeded();
    db.updatedAt = nowIso();
    const tmp = `${config.dbPath}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, `${JSON.stringify(db, null, 2)}\n`, { mode: 0o600 });
    fs.renameSync(tmp, config.dbPath);
  }

  function audit(actor, action, targetType, targetId, summary, detail = null) {
    const prev = db.audit.length
      ? db.audit[db.audit.length - 1].hash
      : GENESIS_HASH;
    const fields = {
      seq: db.audit.length + 1,
      at: nowIso(),
      actor: String(actor || 'system'),
      action: String(action || 'unknown'),
      targetType: String(targetType || ''),
      targetId: String(targetId || ''),
      summary: String(summary || ''),
      detail: detail ?? null,
    };
    const hash = sha256Hex(`${prev}\n${canonicalJson(fields)}`);
    const event = { id: randomId('evt'), ...fields, prevHash: prev, hash };
    db.audit.push(event);
    db.meta.auditSeal = {
      count: db.audit.length,
      hash,
      at: fields.at,
    };
    return event;
  }

  function verifyAudit(events = db.audit) {
    let prev = GENESIS_HASH;
    for (let i = 0; i < events.length; i += 1) {
      const event = events[i];
      const fields = {
        seq: event.seq,
        at: event.at,
        actor: event.actor,
        action: event.action,
        targetType: event.targetType,
        targetId: event.targetId,
        summary: event.summary,
        detail: event.detail ?? null,
      };
      const expected = sha256Hex(`${prev}\n${canonicalJson(fields)}`);
      if (event.prevHash !== prev || event.hash !== expected) {
        return { ok: false, brokenAt: event.id, brokenSeq: event.seq, total: events.length };
      }
      prev = event.hash;
    }
    if (events === db.audit && db.meta.auditSeal) {
      const seal = db.meta.auditSeal;
      const tailHash = events.length ? events[events.length - 1].hash : GENESIS_HASH;
      if (seal.count !== events.length || seal.hash !== tailHash) {
        return {
          ok: false,
          brokenAt: events.length ? events[events.length - 1].id : null,
          brokenSeq: events.length + 1,
          total: events.length,
          reason: 'tail_truncated',
        };
      }
    }
    return { ok: true, total: events.length };
  }

  function mutate(fn) {
    const result = fn(db);
    save();
    return result;
  }

  // 首次创建或补写旧库封条时立即落盘
  if (!fs.existsSync(config.dbPath) || auditSealAdded) save();

  return {
    db,
    filePath: config.dbPath,
    save,
    mutate,
    audit,
    verifyAudit,
  };
}
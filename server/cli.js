import fs from 'node:fs';
import readline from 'node:readline/promises';
import process from 'node:process';
import { loadConfig } from './config.js';
import { setAdminPassword, readAdminFile } from './auth.js';
import { ensureSigningKeys } from './crypto.js';
import { loadStore } from './store.js';

const config = loadConfig();

function ask(question) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return rl.question(question).finally(() => rl.close());
}

async function setPasswordCommand() {
  let password = process.argv[3] || '';
  if (!password) {
    password = await ask('请输入新的管理员密码（至少 10 个字符，输入时可见）：');
  }
  setAdminPassword(config, password);
  console.log('\n管理员密码已更新。');
  console.log('如果服务正在运行，请重启服务后新密码才会生效（旧会话会随重启失效）。');
}

async function resetDataCommand() {
  const force = process.argv.includes('--yes');
  console.log('这会删除授权数据库 data/db.json：所有授权、激活记录和审计日志都会丢失。');
  console.log('签名密钥和管理员密码会保留，已经签发的设备令牌在到期前仍然可以离线使用。');
  if (!force) {
    const answer = await ask('确认继续？输入 RESET 以确认：');
    if (answer.trim() !== 'RESET') {
      console.log('已取消。');
      return;
    }
  }
  if (fs.existsSync(config.dbPath)) {
    const backup = `${config.dbPath}.before-reset-${Date.now()}`;
    fs.copyFileSync(config.dbPath, backup);
    fs.unlinkSync(config.dbPath);
    console.log(`已删除数据库。原文件备份到：${backup}`);
  } else {
    console.log('数据库不存在，无需重置。');
  }
}

async function showInfoCommand() {
  const admin = readAdminFile(config);
  const keys = ensureSigningKeys(config.keysDir);
  const store = loadStore(config);
  console.log('尊重开发者 · Pro License Center');
  console.log('--------------------------------');
  console.log(`数据目录：   ${config.dataDir}`);
  console.log(`数据库：     ${config.dbPath}`);
  console.log(`管理员名称： ${admin?.name || '（尚未初始化）'}`);
  console.log(`公钥指纹：   ${keys.kid}`);
  console.log(`产品数量：   ${store.db.products.length}`);
  console.log(`授权数量：   ${store.db.licenses.length}`);
  console.log(`激活设备：   ${store.db.activations.filter((a) => a.status === 'active').length}`);
  console.log(`审计记录：   ${store.db.audit.length}`);
  console.log(`审计链：     ${store.verifyAudit().ok ? '完整' : '⚠ 已损坏'}`);
}

const command = process.argv[2] || 'help';

try {
  if (command === 'set-password') {
    await setPasswordCommand();
  } else if (command === 'reset-data') {
    await resetDataCommand();
  } else if (command === 'show-info') {
    await showInfoCommand();
  } else {
    console.log('用法：');
    console.log('  node server/cli.js set-password [新密码]');
    console.log('  node server/cli.js reset-data [--yes]');
    console.log('  node server/cli.js show-info');
  }
} catch (error) {
  console.error(`错误：${error.message}`);
  process.exit(1);
}
#!/usr/bin/env node
/**
 * pro-license-center CLI
 * ---------------------------------------------------------------------------
 * 默认数据目录：~/.pro-license（可用 --data-dir 或 PROLICENSE_DATA_DIR 覆盖）
 *
 *   pro-license-center [--data-dir ./license-data] [--port 4318] [--host 127.0.0.1]
 *   pro-license-center set-password [新密码]
 *   pro-license-center reset-data [--yes]
 *   pro-license-center show-info
 *   pro-license-center seed-demo
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const packageJson = JSON.parse(
  fs.readFileSync(path.join(packageRoot, 'package.json'), 'utf8'),
);

const rawArgs = process.argv.slice(2);

function takeOption(args, name) {
  const index = args.findIndex(
    (arg) => arg === `--${name}` || arg.startsWith(`--${name}=`),
  );
  if (index < 0) return { value: undefined, args };
  const arg = args[index];
  let value;
  if (arg.includes('=')) {
    value = arg.slice(arg.indexOf('=') + 1);
  } else {
    value = args[index + 1];
    args = [...args.slice(0, index), ...args.slice(index + 2)];
    return { value, args };
  }
  return { value, args: [...args.slice(0, index), ...args.slice(index + 1)] };
}

let args = [...rawArgs];
const dataDirOption = takeOption(args, 'data-dir');
args = dataDirOption.args;
const portOption = takeOption(args, 'port');
args = portOption.args;
const hostOption = takeOption(args, 'host');
args = hostOption.args;

const dataDir = path.resolve(
  dataDirOption.value ||
    process.env.PROLICENSE_DATA_DIR ||
    path.join(os.homedir(), '.pro-license'),
);

if (args.includes('--help') || args.includes('-h') || args[0] === 'help') {
  console.log(`pro-license-center ${packageJson.version}

用法：
  pro-license-center [选项]                 启动授权控制台
  pro-license-center set-password [新密码]  重设管理员密码
  pro-license-center reset-data [--yes]     清空授权数据库（保留密钥）
  pro-license-center show-info              查看数据目录、公钥指纹与统计
  pro-license-center seed-demo              写入演示数据（仅空库）

选项：
  --data-dir <目录>   数据目录，默认 ~/.pro-license
  --port <端口>       监听端口，默认 4318
  --host <地址>       监听地址，默认 127.0.0.1
  --version           显示版本
  --help              显示帮助

环境变量：
  PROLICENSE_DATA_DIR           数据目录
  PROLICENSE_SECURE_COOKIE=1    HTTPS 部署时启用 Secure Cookie
  PROLICENSE_TRUST_PROXY=1      在可信反代后使用 X-Forwarded-For
  PROLICENSE_TRUST_PROXY_HOPS   可信反代层数，默认 1
  ADMIN_PASSWORD                首次初始化管理员密码

示例：
  npx @su469843/pro-license-center --data-dir ./license-data
  npx @su469843/pro-license-center set-password
  npx @su469843/pro-license-center seed-demo
`);
  process.exit(0);
}

if (args.includes('--version') || args.includes('-v')) {
  console.log(packageJson.version);
  process.exit(0);
}

const command = args[0] || 'start';
const rest = args.slice(1);

function runNode(scriptPath, scriptArgs) {
  const result = spawnSync(process.execPath, [scriptPath, ...scriptArgs], {
    stdio: 'inherit',
    env: {
      ...process.env,
      PROLICENSE_DATA_DIR: dataDir,
    },
  });
  process.exit(result.status ?? 1);
}

if (command === 'set-password' || command === 'reset-data' || command === 'show-info') {
  runNode(path.join(packageRoot, 'server', 'cli.js'), [command, ...rest]);
}

if (command === 'seed-demo') {
  runNode(path.join(packageRoot, 'scripts', 'seed-demo.js'), rest);
}

if (command !== 'start') {
  console.error(`未知命令：${command}`);
  console.error('运行 pro-license-center --help 查看用法。');
  process.exit(1);
}

let app;
try {
  const { boot } = await import('../server/bootstrap.js');
  app = await boot({
    dataDir,
    port: portOption.value !== undefined ? Number(portOption.value) : undefined,
    host: hostOption.value,
  });
} catch (error) {
  console.error('[pro-license-center] 启动失败：', error.message);
  process.exit(1);
}

let closing = false;
async function shutdown(signal) {
  if (closing) return;
  closing = true;
  console.log(`\n[pro-license-center] 收到 ${signal}，正在关闭…`);
  await app.close();
  process.exit(0);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
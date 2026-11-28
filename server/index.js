import { boot } from './bootstrap.js';

let instance;
try {
  instance = await boot();
} catch (error) {
  console.error('[pro-license] 启动失败：', error.message);
  process.exit(1);
}

let closing = false;
async function shutdown(signal) {
  if (closing) return;
  closing = true;
  console.log(`\n[pro-license] 收到 ${signal}，正在关闭…`);
  await instance.close();
  process.exit(0);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
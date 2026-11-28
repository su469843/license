import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import process from 'node:process';

const root = process.cwd();
const dist = path.join(root, 'dist');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
fs.mkdirSync(dist, { recursive: true });

const result = spawnSync('npm pack --pack-destination dist', {
  stdio: 'inherit',
  cwd: root,
  shell: true,
});

if (result.status !== 0) {
  process.exit(result.status ?? 1);
}

const tarballName = `${pkg.name.replace(/^@/, '').replace(/\//g, '-')}-${pkg.version}.tgz`;
const tarball = path.join(dist, tarballName);
console.log('\n打包完成：');
console.log(`  ${tarball}`);
console.log('\n本地安装测试：');
console.log(`  npm install -g "${tarball}"`);
console.log('\n发布到 GitHub Packages：');
console.log('  推送与 package.json 版本一致的 v* tag，由 .github/workflows/publish.yml 自动发布。');

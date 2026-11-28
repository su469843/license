# npm 发布流程

包名：`pro-license-center`（服务端 CLI + JS SDK + 服务端门禁）。
当前版本：`1.0.0`。

> 发布前请确认包名仍可用：`npm view pro-license-center version`。
> 如果已被占用，修改 `package.json` 的 `name`，并同步更新 README / 文档里的 import 示例。

---

## 1. 包内容

`package.json` 的 `files` 白名单决定发布内容：

- `bin/`：CLI
- `server/`：服务端
- `public/`：管理控制台
- `sdk/`：JS / 服务端门禁 / Go / Android
- `docs/`、`README.md`
- `scripts/seed-demo.js`

不会打包：`data/`（密钥与授权库）、`test/`、`.github/`、`dist/`。

验证：

```bash
npm run package:check
```

预期约 40 个文件、110 KB 左右。

---

## 2. 本地打包

```bash
npm run build
# dist/pro-license-center-1.0.0.tgz
```

脚本只做 `npm pack`，没有编译步骤（源码即产物）。

本地安装验证：

```bash
npm install -g ./dist/pro-license-center-1.0.0.tgz
pro-license-center --data-dir ./license-data
pro-license-center --help
```

或在一个临时项目里：

```bash
mkdir /tmp/test-pkg && cd /tmp/test-pkg
npm init -y
npm install /path/to/dist/pro-license-center-1.0.0.tgz
node -e "import('pro-license-center').then(m => console.log(typeof m.ProLicense))"
```

---

## 3. 手动发布到 npm

```bash
npm login
npm test
npm publish --access public
```

说明：

- 包当前 `license` 字段是 `UNLICENSED`。如果打算公开分发，请先决定许可证并修改 `package.json`（例如 MIT / Apache-2.0），必要时补 `LICENSE` 文件。
- 需要 npm 账号开启 2FA 时，本地发布会要求一次性密码；CI 使用 Automation / Granular token。
- 发布后验证：`npm view pro-license-center`、`npx pro-license-center --version`。
- 不要尝试发布包含 `data/` 的目录：签名私钥和授权库不会进入包，也不应该进入。

---

## 4. GitHub Actions 自动发布

当前仓库如果托管在 ModelScope，**不会运行 GitHub Actions**。要自动发布，需要把本目录推到一个 GitHub 仓库。

工作流：

- `.github/workflows/ci.yml`：每次 push / PR 跑 Node 20、22 测试、Go 测试，并打包 tarball 作为 artifact。
- `.github/workflows/publish.yml`：推送 `v*` tag 时，校验 tag 与 `package.json` 版本一致 → 测试 → 检查包内容 → `npm publish`。

### 一次性配置

1. 在 GitHub 新建仓库（建议独立仓库，不要把 Smind 模型仓库和它混在一起）。
2. 在 npm 生成 Automation token（或带 publish 权限的 Granular token），保存为 GitHub 仓库 Secret：`NPM_TOKEN`。
3. 推送代码：

   ```bash
   git remote add origin https://github.com/<you>/pro-license-center.git
   git push -u origin main
   ```

4. 修改版本并打 tag：

   ```bash
   npm version patch --no-git-tag-version   # 或手动改 package.json
   git add package.json
   git commit -m "chore: release v1.0.1"
   git tag v1.0.1
   git push origin main --tags
   ```

5. 工作流会自动测试并发布到 npm。

### 注意

- tag 必须与 `package.json` 的 `version` 一致（工作流会校验，不一致直接失败）。
- 第一次发布前建议先手动 `npm publish` 一次占住包名，再启用 CI。
- 工作流没有启用 `--provenance`，因为目前没有写死 `repository` 字段。补上 GitHub 仓库地址后，可在 `publish.yml` 改为：

  ```yaml
  npm publish --access public --provenance
  permissions:
    contents: read
    id-token: write
  ```

- npm 现在对 `UNLICENSED` 包也能发布，但公开仓库建议使用正式许可证。
- 发布后 72 小时内可 `npm unpublish`，之后只能 `npm deprecate`；谨慎操作，优先发新版本修正。
- 不要泄露 `NPM_TOKEN`；只放在 GitHub Secret 或本地环境变量里。

---

## 5. 版本与数据兼容

- 客户端 SDK 与令牌格式版本为 `v: 1`。升级服务端时要保证旧客户端还能验签，否则请提升令牌版本并做迁移。
- 签名密钥轮换会让所有旧令牌失效，必须配合客户端发版；不要为了发 npm 包而轮换密钥。
- CLI 默认数据目录是 `~/.pro-license`，与源码目录下的 `data/` 相互独立。部署时建议显式 `--data-dir` 并做备份。
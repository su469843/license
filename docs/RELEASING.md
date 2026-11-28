# GitHub Packages 发布流程

包名：`@su469843/pro-license-center`（服务端 CLI + JS SDK + 服务端门禁）。
当前版本：`1.0.0`。
发布位置：GitHub Packages 的 npm registry，`https://npm.pkg.github.com`。

`package.json` 已配置 `repository` 与 `publishConfig.registry`，发布会自动关联本仓库并路由到 GitHub Packages，不会发布到 npmjs。

---

## 1. 包内容

`package.json` 的 `files` 白名单决定发布内容：

- `bin/`：CLI
- `server/`：服务端
- `public/`：管理控制台
- `sdk/`：JS / 服务端门禁 / Go / Android
- `docs/`、`README.md`、`LICENSE`
- `scripts/seed-demo.js`

不会打包：`data/`（密钥与授权库）、`test/`、`.github/`、`dist/`。

验证：

```bash
npm run package:check
```

---

## 2. 本地打包

```bash
npm run build
# dist/su469843-pro-license-center-1.0.0.tgz
```

脚本只做 `npm pack`，没有编译步骤（源码即产物）。

本地安装验证：

```bash
npm install -g ./dist/su469843-pro-license-center-1.0.0.tgz
pro-license-center --data-dir ./license-data
pro-license-center --help
```

或在临时项目中：

```bash
npm install ./dist/su469843-pro-license-center-1.0.0.tgz
node -e "import('@su469843/pro-license-center').then(m => console.log(typeof m.ProLicense))"
```

---

## 3. 自动发布到 GitHub Packages

工作流：`.github/workflows/publish.yml`。

触发方式：推送与 `package.json` 版本一致的 `v*` tag，例如 `v1.0.0`。

流程：

1. 校验 tag 与 `package.json` 的 `version` 一致。
2. 运行 Node 测试。
3. 检查 npm 包内容。
4. 使用工作流自动提供的 `GITHUB_TOKEN` 发布到 GitHub Packages。

不需要配置 `NPM_TOKEN`。工作流已包含 `packages: write` 权限。

发布命令：

```bash
npm version patch --no-git-tag-version
git add package.json
git commit -m "chore: release v1.0.1"
git tag v1.0.1
git push origin main
git push origin v1.0.1
```

也可以在 GitHub 仓库页面创建 Release/tag 触发同一工作流。

发布后可查看：

- Actions：https://github.com/su469843/license/actions
- Packages：https://github.com/su469843/license/packages

---

## 4. 安装与使用

GitHub Packages 的 npm 包即使公开，安装时也需要认证。推荐使用 classic PAT，至少具备 `read:packages`；发布时还需要 `write:packages`。

```bash
npm login --scope=@su469843 --auth-type=legacy --registry=https://npm.pkg.github.com
npm install -g @su469843/pro-license-center
pro-license-center --data-dir ./license-data
```

项目中使用时，在项目根目录 `.npmrc` 添加：

```ini
@su469843:registry=https://npm.pkg.github.com
```

然后安装：

```bash
npm install @su469843/pro-license-center
```

代码引用：

```js
import { ProLicense } from '@su469843/pro-license-center';
import { createLicenseGate } from '@su469843/pro-license-center/server-gate';
```

`npx` 使用带 scope 的包名：

```bash
npx @su469843/pro-license-center --data-dir ./license-data
```

---

## 5. 发布注意

- 包名和 scope 必须全小写，GitHub Packages 只支持 scoped npm 包。
- tag 必须与 `package.json` 的 `version` 完全一致。
- 首次发布的默认可见性可能为 private；如需公开，在 GitHub Packages 页面调整可见性。关联公开仓库后可按仓库权限继承。
- 不要把 PAT 写进仓库或提交到 GitHub Secret 之外的地方；自动发布不需要 PAT。
- 不要发布包含 `data/` 的目录：签名私钥和授权库不会进入包，也不应该进入。
- 签名密钥轮换会使旧令牌失效，必须配合客户端发版；不要为了发版而轮换密钥。

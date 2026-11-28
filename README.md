# 尊重授权 · Pro License Center

> 为独立应用准备的专业版 / 权限 / 授权管理系统。零依赖 Node.js，自带管理台与多端 SDK。
>
> 授权不是围墙，是一份被认真对待的约定：**给谁、为什么、到什么时候、允许什么**，全部说清楚。

---

## 三个子系统

| 模块 | 解决的问题 | 在这个项目里 |
| --- | --- | --- |
| **专业版管理** | 免费版和专业版到底差什么、卖什么价、限制几台设备 | 每个产品有独立的功能项、版本矩阵、设备上限、令牌 TTL、离线宽限 |
| **授权管理** | 为什么给 TA 开、开多久、给几台、怎么收回 | 签发（必须写理由）、续期、撤销、恢复、释放设备、导出授权卡 / CSV |
| **权限管理** | 有些能力不能让客户端随便绕过去 | ES256 签名令牌、设备绑定、短有效期、撤销列表、时钟回拨检测、服务端门禁示例 |

所有管理工作都带**哈希链审计**：谁在什么时候签发/撤销/改了哪项权限，链条可校验。

---

## 安装与启动

### A. 从 GitHub Packages 使用（自托管服务 + SDK）

包名：`@su469843/pro-license-center`（服务端控制台 + JS SDK + 服务端门禁）。

GitHub Packages 即使包是公开的，也需要先认证：

```bash
npm login --scope=@su469843 --auth-type=legacy --registry=https://npm.pkg.github.com

npx @su469843/pro-license-center --data-dir ./license-data

# 或安装到全局
npm install -g @su469843/pro-license-center
pro-license-center --data-dir ./license-data
```

- 默认数据目录：`~/.pro-license`；可用 `--data-dir` 或 `PROLICENSE_DATA_DIR` 覆盖。
- 默认地址：`http://127.0.0.1:4318`。
- 首次启动会在终端打印一次管理员密码。
- 写入演示数据：`pro-license-center seed-demo`
- 重设密码：`pro-license-center set-password`
- 清空授权库：`pro-license-center reset-data --yes`（保留签名密钥与管理员）
- 查看数据目录与公钥指纹：`pro-license-center show-info`
- `--port` / `--host` / `--help` 可查看完整参数。

客户端接入：

```js
import { ProLicense } from '@su469843/pro-license-center';
import { createLicenseGate } from '@su469843/pro-license-center/server-gate';
```

> 当前包版本 1.0.0，已准备好本地 tarball 构建与 GitHub Actions 自动发布到 GitHub Packages。
> 发布步骤见 [docs/RELEASING.md](docs/RELEASING.md)。

### B. 从源码运行（本目录，含演示数据）

要求：Node.js 20+（零依赖，无需 `npm install`）。

```bash
cd 到本项目目录        # 例如 D:\Smind\pro-license
npm start
```

首次启动会在终端打印一次管理员密码，例如：

```
── 首次启动 · 管理员密码只显示这一次 ──
   管理员密码：  XXXX-XXXX-XXXX-XXXX
```

打开 <http://127.0.0.1:4318>，登录即可。

> 密码只显示一次。忘记可在服务器上运行 `npm run set-password`。
> 当前工作目录已附带演示数据（墨记 InkNote / 旅途 TrailLog）；如果你是从 Git 克隆的（`data/` 不随仓库分发），先运行 `npm run seed:demo`。
> 想从空白开始：`npm run reset:data -- --yes`，然后重启服务。

### 第一次使用建议顺序

1. 新建产品（创建时会自动生成「免费版」与「专业版」）。
2. 在「专业版与权限」里添加功能项，勾选专业版能力，设置设备上限和令牌 TTL。
3. 「签发授权」：填写对象、**理由**、有效期、设备数；把密钥通过私密渠道发给对方。
4. 在应用里接入 SDK，用密钥激活；在控制台能看到设备、可解绑、可撤销。
5. 到「设置与密钥」下载公钥 JWK，钉进客户端。

---

## 核心概念

```
产品 Product
 ├─ 功能项 Feature        例如 cloud_sync（开关）、ai_quota（配额）
 ├─ 版本 Edition          免费版 / 专业版 / 工作室版 → 默认功能集合
 └─ 授权 License          为某个人/团队签发的凭证
     ├─ 理由 reason       为什么给他开（必填，进审计）
     ├─ 时长 validFrom / validUntil（或永久）
     ├─ 上限 maxDevices
     ├─ 单独权限覆盖 featureOverrides
     └─ 设备激活 Activation（指纹哈希、最近验证、可解绑）
```

- **版本决定默认权限**，单份授权可再微调。
- **设备上限与令牌 TTL 是安全边界**：TTL 越短，撤销越及时。
- **理由不是装饰**：半年后你还能知道当时为什么开通。

---

## 安全模型（诚实版）

| 层 | 做法 | 挡住什么 |
| --- | --- | --- |
| 1 | ES256（P-256）签名令牌，公钥钉在客户端 | 伪造授权、修改到期时间 / 权限 |
| 2 | 设备指纹哈希绑定（`mch`） | 把授权文件直接复制到另一台机器 |
| 3 | 短有效期 + 离线宽限 | 撤销 / 到期后的长期离线使用 |
| 4 | 在线心跳 + 签名撤销列表 | 已撤销授权继续使用 |
| 5 | 时钟回拨检测（高水位 + 服务端时差） | 把系统时间调回去延长使用 |
| 6 | 服务端门禁（Node / Go 示例） | 绕过客户端 UI 直接调用接口 |
| 7 | 哈希链审计 + 登录限流 + CSRF 防护 | 管理端误操作、悄悄改记录、跨站请求 |

**必须说清楚的话：**

- 客户端代码在用户机器上，**没有绝对防破解**。以上手段是提高成本，不是物理隔离。
- 真正值钱的能力（AI 调用、云同步、导出服务）**必须在服务端再验一次**。客户端 `has()` 只是体验层。
- 不监控用户内容、不收集无关隐私。设备绑定只上传指纹的 SHA-256，不上传原始设备信息。
- 撤销对离线设备存在窗口：离线令牌会一直被本地接受到 `到期 + 宽限` 结束。高风险版本把 TTL 调到 7-14 天。

详细威胁模型、残余风险、事故处理见 [docs/SECURITY.md](docs/SECURITY.md)。

---

## 接入应用

### 浏览器 / Vue / React / Node

```js
import { ProLicense } from './sdk/js/pro-license.js';

const lic = new ProLicense({
  productId: 'inknote',
  publicKey,                      // 从「设置与密钥」复制 JWK，钉在代码里
  apiBase: 'https://license.example.com',
  appVersion: '1.4.2',
  upgradeUrl: 'https://inknote.example.com/pricing',
});

await lic.init();

lic.onChange((report) => {
  console.log(report.status, report.message.title);
  updateProBadge(report.isPro);
});

if (lic.has('batch_export')) {
  showBatchExport();
} else {
  showUpgradeHint(lic.message());
}

// 用户输入密钥
await lic.activate('PL-XXXX-XXXX-XXXX-XXXX');
```

- `lic.has('cloud_sync')`：布尔能力是否可用。
- `lic.limit('seats')`：配额；未授权返回 0。
- `lic.report()`：状态、到期、设备、原因说明，便于 UI 展示。
- 离线宽限期仍允许专业功能，但会提示联网；超过宽限后进入 `needs_online`。
- Node / Electron 需要自己提供 `storage`（文件存储示例见集成文档）。

### 服务端门禁（关键）

```js
import { createLicenseGate } from './sdk/server/node-license-gate.js';

app.use('/api/pro', createLicenseGate({
  publicKey: process.env.PRO_LICENSE_PUBLIC_KEY, // PEM
  productId: 'inknote',
  feature: 'ai_polish',
  isRevoked: async (claims) => await db.isLicenseRevoked(claims.sub),
}));
```

客户端请求时带 `Authorization: License <token>`。这样即使有人改了前端，也拿不到服务端能力。

### 其他端

- [Vue / Node / React Native 集成](docs/INTEGRATION.md)
- [Go 验证器](sdk/go)（附 `go test` 通过的跨语言测试）
- [Android / Java 验证器](sdk/android/LicenseVerifier.java)
- [JS SDK API](sdk/js/README.md)
- [HTTP API](docs/API.md)

---

## 目录结构

```
pro-license/
├─ bin/               npm CLI（npx @su469843/pro-license-center）
├─ server/            零依赖 Node 服务：认证、API、签名、存储、审计
├─ public/            管理控制台（原生 JS，无构建步骤）
├─ sdk/
│  ├─ js/             浏览器 / Node 授权 SDK（ES256 离线验签）
│  ├─ server/         服务端门禁中间件
│  ├─ go/             Go 验证器 + 测试
│  └─ android/        Android / Java 验证器
├─ docs/              安全模型、集成、API、授权理念、发布流程
├─ scripts/           演示数据与本地打包脚本
├─ test/              node:test 端到端测试
├─ .github/           CI 与 GitHub Packages 自动发布工作流
└─ data/              运行后生成：数据库、签名密钥、备份（已 gitignore）
```

## 常用命令

| 命令 | 说明 |
| --- | --- |
| `npm start` | 启动服务（默认 127.0.0.1:4318） |
| `npm run dev` | 文件变化自动重启 |
| `npm run set-password` | 重设管理员密码（需重启生效） |
| `npm run seed:demo` | 写入演示数据（仅空库） |
| `npm run reset:data -- --yes` | 清空授权数据库（保留密钥/管理员） |
| `npm test` | 管理端 + 客户端 + SDK 端到端测试 |
| `npm run test:go` | Go 验证器测试 |
| `npm run build` | 本地打包到 `dist/su469843-pro-license-center-<version>.tgz` |
| `npm run package:check` | 预览 npm 包内容（不生成文件） |

---

## 部署清单

- 默认只监听 `127.0.0.1`，请用 Caddy / Nginx 做 HTTPS 反向代理，不要裸奔公网。
- 设置 `PROLICENSE_SECURE_COOKIE=1`（HTTPS 下）。
- 在可信反向代理后设置 `PROLICENSE_TRUST_PROXY=1`，否则所有请求都会被看成同一个 IP，登录限流与审计 IP 会失真。多级反代再设置 `PROLICENSE_TRUST_PROXY_HOPS=2`（默认 1，取 XFF 最右第 N 跳）。
- `data/` 含私钥与授权数据库：**不要提交 Git，不要放进静态资源目录**，做好离线备份。
- 备份 `data/keys/private.pem`。丢失私钥后，所有已签发令牌将无法验证（用户需要重新激活）。
- 定期导出授权 CSV；审计链只能证明「链条未被修改」，不能阻止管理员整体重写，关键操作请异地备份。
- 管理台建议只对固定 IP / VPN 开放；管理员密码使用密码管理器保存。

### 规模与限制

当前实现是**单进程 + JSON 文件存储 + 内存会话**，适合：

- 独立开发者 / 小团队自用；
- 数千到数万份授权、少量并发心跳；
- 单实例部署。

不擅长：

- 多实例水平扩展（会话在内存中，写文件没有跨进程锁）；
- 超大规模心跳（心跳每次都写盘 + 写令牌）。

需要扩展时，把 `server/store.js` 换成 SQLite / PostgreSQL，把会话改为共享存储（Redis），客户端协议无需改动。

环境变量：

| 变量 | 默认 | 说明 |
| --- | --- | --- |
| `PORT` | `4318` | 端口 |
| `HOST` | `127.0.0.1` | 监听地址 |
| `ADMIN_PASSWORD` | 首次随机生成 | 首次初始化密码 |
| `PROLICENSE_DATA_DIR` | `./data` | 数据目录 |
| `PROLICENSE_SECURE_COOKIE` | 关闭 | HTTPS 部署时设为 `1` |
| `PROLICENSE_TRUST_PROXY` | 关闭 | 在可信反向代理后设为 `1`，从 `X-Forwarded-For` 右侧取真实 IP |
| `PROLICENSE_TRUST_PROXY_HOPS` | `1` | 可信反代层数；多级反代时设为实际层数 |

---

## 尊重开发者

我们相信：**好的授权不是和用户对抗，而是把规则讲清楚，并且可靠地执行。**

- 用户付费后，正常使用不应该被反复打扰；
- 到期不销毁数据，不搞惩罚式锁定；
- 撤销要写理由，设备可以释放，误操作可以恢复；
- 不监控内容、不收集无关隐私、不做隐蔽遥测；
- 对破解保持清醒：提高成本 + 服务端校验，而不是把用户当嫌疑人。

授权协议模板、拦截提示文案（中英）、退款/申诉建议见 [docs/RESPECT.md](docs/RESPECT.md)。

---

## 文档

- [安全模型与防绕过](docs/SECURITY.md)
- [多端集成指南](docs/INTEGRATION.md)
- [HTTP API](docs/API.md)
- [尊重开发者：理念、协议模板与文案](docs/RESPECT.md)
- [JS SDK 参考](sdk/js/README.md)
- [npm 发布流程](docs/RELEASING.md)

本项目为独立开发者自用工具，不提供任何「绝对防破解」承诺。
# JS SDK · ProLicense

> 通过 npm 安装后：
>
> ```js
> import { ProLicense } from '@su469843/pro-license-center';
> ```
>
> 本目录源码文件也可以直接复制使用。

文件：

- `pro-license.js`：ESM，浏览器 / Node 18+ 直接可用，零依赖。
- `pro-license.d.ts`：TypeScript 类型。
- 服务端门禁：[`../server/node-license-gate.js`](../server/node-license-gate.js)。

## 快速使用

```js
import { ProLicense } from './pro-license.js';

const license = new ProLicense({
  productId: 'inknote',
  publicKey,                          // 设置页导出的 JWK（对象或 JSON 字符串）
  apiBase: 'https://license.example.com',
  appVersion: '1.4.2',
  upgradeUrl: 'https://inknote.example.com/pricing',
  locale: 'zh',
});

await license.init();

if (!license.has('batch_export')) {
  showUpgrade();
}

await license.activate('PL-XXXX-XXXX-XXXX-XXXX');
```

`apiBase` 只写到域名（或反代子路径），SDK 会自动拼 `/api/v1`。如果服务不在子域而是同源，可省略（默认同源）。

---

## 选项

| 选项 | 默认 | 说明 |
| --- | --- | --- |
| `productId` | 必填 | 产品 ID，必须与服务端一致 |
| `publicKey` | 必填 | JWK 对象/字符串；请钉在构建产物里 |
| `apiBase` | `''` | 授权服务地址（同源留空） |
| `apiPath` | `/api/v1` | 反代改变路径时可改 |
| `appVersion` | `''` | 上报到设备记录，便于排查 |
| `deviceName` | `''` | 设备显示名 |
| `locale` | `'zh'` | `zh` / `en` 内置文案 |
| `upgradeUrl` | `''` | 放在 `report.upgradeUrl`，由 UI 使用 |
| `autoRefresh` | `true` | 每 6 小时后台心跳 + init 时后台刷新 |
| `keyId` | `null` | 固定 `kid`，防止换钥攻击 |
| `clockToleranceMs` | 10 分钟 | 时钟回拨/超前容差 |
| `storage` | localStorage | 需要实现 `getItem/setItem/removeItem`（可返回 Promise） |
| `fetch` | 全局 fetch | 自定义请求实现 |
| `fingerprint` | 内置 | 返回原始设备标识的 async 函数 |
| `hash` | WebCrypto | 自定义 SHA-256（返回 hex） |
| `verifySignature` | WebCrypto | 自定义 ES256 验签，返回 boolean |

> `fingerprint()` 返回原始字符串，SDK 会在本地做 SHA-256 后上传；不要自己上传主机名、用户名等原始信息。

---

## 方法

| 方法 | 返回 | 说明 |
| --- | --- | --- |
| `init({refresh?})` | `report` | 读取状态、离线验签、后台刷新、启动定时器 |
| `activate(key, {deviceName?})` | `report` | 联网激活并写本地状态 |
| `refresh()` | `report` | 心跳换新令牌；网络失败会抛 `LicenseError('NETWORK')` |
| `deactivate()` | `report` | 解绑本机、释放席位 |
| `syncRevocations()` | `number` | 拉取并验证签名撤销列表 |
| `has(key)` | boolean | 布尔能力 / 配额 > 0 且授权可用 |
| `limit(key)` | number | 配额值，不可用时为 0 |
| `gate(key)` | `{allowed,value,reason}` | UI 门禁便捷方法 |
| `isPro()` / `allowed()` | boolean | 版本 / 状态判断 |
| `report()` | `LicenseReport` | 完整状态、文案、到期、权限 |
| `message()` | `{title,text}` | 当前状态的内置文案 |
| `onChange(fn)` | 取消函数 | 状态变化订阅 |
| `destroy()` | — | 清理定时器与监听器 |

属性：`status`、`edition`、`licenseId`、`token`、`fingerprintHash`、`daysLeft`、`features`、`limits`。

`token` 用于请求你自己的服务端门禁：

```js
fetch('/api/pro/export', {
  headers: { Authorization: `License ${license.token}` },
});
```

---

## 状态

`not_activated` · `active` · `offline_grace` · `needs_online` · `clock_tampered` · `expired` · `revoked` · `inactive` · `license_missing` · `device_mismatch` · `invalid` · `not_yet`

- 只有 `active` 和 `offline_grace` 会放行专业功能。
- `needs_online` 之后需要一次成功心跳才能恢复（数据不受影响）。
- 服务端返回的 `revoked / expired / inactive` 会被记住，直到成功刷新。
- `expired` 表示授权本身到期；`needs_online` 表示令牌需要刷新。

---

## 存储

默认使用 `localStorage`，键名为 `prolicense:<productId>`；设备 ID 存在 `prolicense:device-id`。

Node / Electron 需要自己实现持久化：

```js
import fs from 'node:fs';
import path from 'node:path';

const dir = '/path/to/app-data';
const file = (key) => path.join(dir, Buffer.from(key).toString('hex') + '.json');

const storage = {
  getItem: async (key) => {
    try { return fs.readFileSync(file(key), 'utf8'); } catch { return null; }
  },
  setItem: async (key, value) => {
    fs.writeFileSync(`${file(key)}.tmp`, value, { mode: 0o600 });
    fs.renameSync(`${file(key)}.tmp`, file(key));
  },
  removeItem: async (key) => {
    try { fs.unlinkSync(file(key)); } catch {}
  },
};
```

React Native：适配 AsyncStorage，令牌建议存 Keychain / Keystore；没有 WebCrypto 时注入 `hash` / `verifySignature`，或把校验放到服务端。详见 [集成指南](../../docs/INTEGRATION.md#3-react-native)。

---

## 错误

`activate()` / `refresh()` 在服务器拒绝时抛出：

```js
import { LicenseError } from './pro-license.js';

try {
  await license.activate(key);
} catch (error) {
  if (error.code === 'DEVICE_LIMIT') {
    showReleaseSeatHint(error.message);
  }
}
```

常见 code：`INVALID_LICENSE_KEY`、`DEVICE_LIMIT`、`LICENSE_EXPIRED`、`LICENSE_REVOKED`、`LICENSE_NOT_YET_VALID`、`PRODUCT_MISMATCH`、`NETWORK`、`INVALID_TOKEN`、`MACHINE_MISMATCH`。

`message` 来自服务端，已写成可展示的友好文案。

---

## 设备指纹

默认指纹 = 持久化随机设备 ID + 浏览器/系统稳定特征，SHA-256 后上传。

- 浏览器：清空 localStorage / 换浏览器会被视为新设备（占用新席位）。
- Node：主机名、平台、架构、CPU 型号、内存。
- 自定义：`fingerprint: async () => machineId`。

指纹只提高复制成本，**不等于不可伪造**。原生应用应把系统级稳定标识作为输入，并通过服务端再次校验。

---

## 注意事项

- 必须在 HTTPS / localhost 下使用，否则浏览器没有 `crypto.subtle`。
- 不要从网络动态获取公钥；公钥必须随应用发布。
- 不要把 `token` 写日志、URL、崩溃报告。
- 客户端 gate 只负责体验。服务端受保护接口必须用 `node-license-gate.js`（或 Go/Java 等价实现）再验一次。
- 组件卸载 / 窗口关闭时调用 `destroy()`。
- `init()` 的后台刷新失败不会打扰用户，状态保持离线评估结果。
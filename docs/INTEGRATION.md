# 多端集成指南

> 已安装 npm 包时，引用路径为：
>
> ```js
> import { ProLicense } from '@su469843/pro-license-center';
> import { createLicenseGate } from '@su469843/pro-license-center/server-gate';
> ```
>
> 本文示例使用源码相对路径，二者 API 完全一致。

先做三件事：

1. 在控制台「设置与密钥」复制 **公钥 JWK**，钉在客户端代码里（不要运行时动态拉取）。
2. 把服务地址 `apiBase` 指向你的授权服务（生产环境必须 HTTPS）。
3. 真正值钱的服务端接口，接上 [服务端门禁](#5-服务端门禁) —— 客户端 gate 只负责体验。

---

## 1. 浏览器 / Vue

### 1.1 初始化

```js
// license.js
import { ProLicense } from './sdk/js/pro-license.js';

export const license = new ProLicense({
  productId: 'inknote',
  publicKey: {
    kty: 'EC',
    crv: 'P-256',
    x: '...',
    y: '...',
  },
  apiBase: 'https://license.example.com',
  appVersion: '1.4.2',
  upgradeUrl: 'https://inknote.example.com/pricing',
});

await license.init();
```

`init()` 会：

- 读取本地缓存令牌并离线验签；
- 校验设备绑定、撤销缓存、时钟回拨；
- 有令牌时在后台尝试一次心跳刷新；
- 返回 `LicenseReport`，并通过 `onChange` 推送后续状态变化。

### 1.2 激活

```js
try {
  await license.activate(inputKey);
  router.push('/pro');
} catch (error) {
  // error.code: INVALID_LICENSE_KEY / DEVICE_LIMIT / LICENSE_EXPIRED / ...
  showInlineMessage(error.message);
}
```

### 1.3 权限门禁

```js
if (license.has('batch_export')) {
  enableBatchExport();
}

const seats = license.limit('seats'); // 未授权时为 0
if (seats > 0) renderSeatPicker(seats);

license.onChange((report) => {
  proBadge.visible = report.isPro;
  if (report.status === 'offline_grace') showSoftBanner(report.message);
});
```

Vue 3 组件示例（用 `report` 驱动响应式）：

```vue
<!-- ProGate.vue -->
<script setup>
import { inject, computed } from 'vue';
const license = inject('license');
const props = defineProps({ feature: String });
const allowed = computed(() => license.client.has(props.feature));
</script>

<template>
  <slot v-if="allowed" />
  <slot v-else name="fallback" />
</template>
```

```js
// main.js
import { createApp, reactive } from 'vue';
import { license as client } from './license.js';

const state = reactive({ report: await client.init() });
client.onChange((report) => { state.report = report; });

const app = createApp(App);
app.provide('license', { client, state });
```

React：

```jsx
const [report, setReport] = useState(null);
useEffect(() => {
  const client = new ProLicense({ /* ... */ });
  const off = client.onChange(setReport);
  client.init().then(setReport);
  return () => { off(); client.destroy(); };
}, []);
```

> 刷新页面后 `init()` 会读取 localStorage 里的令牌，不需要用户每次输密钥。

### 1.4 解绑设备

```js
await license.deactivate(); // 释放一个席位，用户可换机
```

建议在「账户 / 关于」中提供入口，并在文案里说明：解绑后本机恢复免费版，重新激活即可。

---

## 2. Node / Electron

浏览器环境用默认 `localStorage`；Node / Electron 主进程需要传入持久化 storage。

```js
import fs from 'node:fs';
import path from 'node:path';
import { app } from 'electron';
import { ProLicense } from './sdk/js/pro-license.js';

const dir = path.join(app.getPath('userData'), 'pro-license');
fs.mkdirSync(dir, { recursive: true });

function fileNameForKey(key) {
  return path.join(dir, Buffer.from(key, 'utf8').toString('hex') + '.json');
}

const storage = {
  getItem: async (key) => {
    try { return fs.readFileSync(fileNameForKey(key), 'utf8'); } catch { return null; }
  },
  setItem: async (key, value) => {
    const target = fileNameForKey(key);
    fs.writeFileSync(`${target}.tmp`, String(value), { mode: 0o600 });
    fs.renameSync(`${target}.tmp`, target);
  },
  removeItem: async (key) => {
    try { fs.unlinkSync(fileNameForKey(key)); } catch {}
  },
};

const license = new ProLicense({
  productId: 'inknote',
  publicKey,
  apiBase: 'https://license.example.com',
  storage,                          // <- 关键
  fingerprint: async () => `${os.hostname()}|${os.platform()}|${os.arch()}|${cpuModel()}`,
});
```

Node 18+ 自带 `fetch` 与 WebCrypto；Electron 的渲染进程直接用浏览器路径即可。

> 指纹只在本机计算，SDK 只上传 SHA-256。不要上传主机名、用户名等原始值。

---

## 3. React Native

WebCrypto / localStorage 在 RN 中不完整，需要注入适配器。**优先方案：服务端校验**，客户端只保存令牌并定期心跳。

```js
import AsyncStorage from '@react-native-async-storage/async-storage';
import DeviceInfo from 'react-native-device-info';
import { ProLicense } from './sdk/js/pro-license.js';

const storage = {
  getItem: (key) => AsyncStorage.getItem(key),
  setItem: (key, value) => AsyncStorage.setItem(key, value),
  removeItem: (key) => AsyncStorage.removeItem(key),
};

const license = new ProLicense({
  productId: 'inknote',
  publicKey,
  apiBase: 'https://license.example.com',
  storage,
  fingerprint: async () => {
    const id = await DeviceInfo.getUniqueId(); // Android ID / IDFV
    return `${id}|${DeviceInfo.getSystemName()}|${DeviceInfo.getModel()}`;
  },
  // 见下一节：无 WebCrypto 时注入 hash / verifySignature
});
```

### 3.1 没有 WebCrypto 时

`ProLicense` 支持三个注入点：

| 选项 | 作用 |
| --- | --- |
| `hash(text)` | 返回 SHA-256 十六进制，用于指纹与设备绑定 |
| `verifySignature(data, sig, jwk)` | 验证 ES256 签名 |
| `fingerprint()` | 返回稳定的原始设备标识 |

如果你使用 `react-native-quick-crypto`：

```js
import { createHash, createPublicKey, verify as nodeVerify } from 'react-native-quick-crypto';

const license = new ProLicense({
  // ...
  hash: async (text) => createHash('sha256').update(text).digest('hex'),
  verifySignature: async (data, signature, jwk) => {
    const key = createPublicKey({ key: jwk, format: 'jwk' });
    return nodeVerify(
      'sha256',
      Buffer.from(data),
      { key, dsaEncoding: 'ieee-p1363' },
      Buffer.from(signature),
    );
  },
});
```

不同 polyfill 的 API 可能不同，请以对应库文档为准。如果验证实现成本太高，**更稳的做法**是：

- RN 只负责激活与心跳；
- 每次需要专业能力时，把 `license.token` 发给你的服务端；
- 由服务端做验签与权益判断（见第 5 节）。
- 客户端仍可显示 `license.report()` 的离线状态，但不把 `has()` 当作安全边界。

### 3.2 存储令牌

令牌是敏感数据，移动端建议放进 Keychain / Keystore（例如 `react-native-keychain`），而不是明文 AsyncStorage。SDK 的 `storage` 接口是异步的，可以直接适配。

---

## 4. Go

完整代码在 [`sdk/go`](../sdk/go/license.go)，并有跨语言测试。

```go
import (
    "net/http"
    "os"
    prolicense "your/module/prolicense"
)

verifier, err := prolicense.NewVerifier(os.Getenv("PRO_LICENSE_PUBLIC_KEY"))
if err != nil { panic(err) }
verifier.ProductID = "inknote"

claims, err := verifier.Verify(token)
if err != nil {
    // *prolicense.Error: INVALID_SIGNATURE / LICENSE_EXPIRED / PRODUCT_MISMATCH ...
}
if !claims.HasFeature("batch_export") {
    http.Error(w, "upgrade required", http.StatusForbidden)
}
if !claims.CheckBinding(fingerprintHash) {
    http.Error(w, "device mismatch", http.StatusForbidden)
}
```

HTTP 门禁示例：

```go
func LicenseGate(next http.Handler) http.Handler {
    return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
        token := strings.TrimPrefix(r.Header.Get("Authorization"), "License ")
        claims, err := verifier.Verify(token)
        if err != nil || !claims.HasFeature("ai_polish") || isRevoked(r.Context(), claims.Subject) {
            w.Header().Set("Content-Type", "application/json")
            w.WriteHeader(http.StatusForbidden)
            w.Write([]byte(`{"error":{"code":"FEATURE_NOT_LICENSED"}}`))
            return
        }
        r = r.WithContext(context.WithValue(r.Context(), licenseKey{}, claims))
        next.ServeHTTP(w, r)
    })
}
```

> Go 端没有「在线撤销缓存」实现；请在你的数据库/Redis 中查 `license_id` 是否撤销，再决定是否放行。

---

## 5. 服务端门禁

### 5.1 Node 中间件（Express / Connect 风格）

```js
import { createLicenseGate } from './sdk/server/node-license-gate.js';

const gate = createLicenseGate({
  publicKey: process.env.PRO_LICENSE_PUBLIC_KEY, // PEM，一行即可
  productId: 'inknote',
  feature: 'ai_polish',
  isRevoked: async (claims) => {
    const row = await db.getLicense(claims.sub);
    return row?.status === 'revoked';
  },
});

// Express
app.use('/api/pro', gate);
```

客户端：

```js
const response = await fetch('/api/pro/summarize', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    Authorization: `License ${license.token}`,
  },
  body: JSON.stringify({ text }),
});
```

### 5.2 门禁要检查什么

1. 签名（ES256，公钥固定）
2. `iss` / `aud`（产品）
3. `exp` / `nbf`
4. `features` 是否包含当前能力
5. 撤销状态（查你的数据库）
6. 可选：`mch` 与请求携带的 `fingerprintHash` 重新计算，确认设备一致

### 5.3 不要把令牌当会话

授权令牌不是用户登录态。它证明「这台设备拥有这个产品的某项权益」，不证明「这个人是账号本人」。业务侧仍需自己的用户体系。

### 5.4 错误返回建议

```json
{ "error": { "code": "FEATURE_NOT_LICENSED", "message": "当前授权不包含该功能。" } }
```

客户端收到 401/403 时可以调用 `license.refresh()` 再试一次；若状态变为 `revoked / expired`，展示对应提示。

---

## 6. Android / Java

```java
import com.prolicense.LicenseVerifier;

try {
    LicenseVerifier.Claims claims = LicenseVerifier.verify(
        token,
        PUBLIC_KEY_PEM,       // 来自设置页，钉在代码里
        "inknote"
    );
    if (!claims.hasFeature("offline_map")) {
        showUpgrade();
    }
    if (!claims.checkBinding(LicenseVerifier.sha256Hex(stableDeviceId))) {
        showDeviceMismatch();
    }
    long days = claims.daysLeft();
} catch (LicenseVerifier.LicenseException error) {
    // error.code
}
```

- `stableDeviceId` 建议来自 `Settings.Secure.ANDROID_ID` 或自建 Keystore 密钥；不要用 IMEI 等需要权限的标识。
- 令牌存储使用 `EncryptedSharedPreferences`，不要写日志。
- 服务端能力仍在服务端验一次（第 5 节）。

---

## 7. 状态与 UI 文案

| `report.status` | 含义 | 建议 UI |
| --- | --- | --- |
| `not_activated` | 免费版 | 展示升级入口，不阻断基础功能 |
| `active` | 专业版正常 | 安静显示 Pro 标识 |
| `offline_grace` | 令牌过期但在宽限内 | 顶部软提示「请联网验证」，功能保持可用 |
| `needs_online` | 离线太久 | 引导联网，数据不丢；可提供「稍后」 |
| `clock_tampered` | 系统时间异常 | 提示校准时间；不要指责用户 |
| `expired` | 授权到期 | 展示续期入口，保留数据 |
| `revoked` | 被暂停 | 提供联系方式，不要恐吓 |
| `inactive` | 设备已解绑 | 重新激活入口 |
| `device_mismatch` | 换机 / 指纹变化 | 引导释放席位或联系开发者 |
| `invalid` | 令牌损坏 | 重新激活 |

文案示例见 [RESPECT.md](RESPECT.md)。原则：**解释原因、给出下一步、保留数据、不羞辱用户。**

---

## 8. 常见坑

- **公钥没钉住**：从网络拉公钥等于把签名验证交给中间人。把 JWK 写进构建产物。
- **apiBase 写错**：SDK 会自动拼 `/api/v1`；`apiBase` 只写域名或域名 + 子路径（如 `https://license.example.com/licensing`，前提是反代保留 `/api/v1`）。
- **HTTP 环境没有 WebCrypto**：浏览器只在安全上下文（HTTPS / localhost）提供 `crypto.subtle`。生产必须 HTTPS。
- **只做客户端 gate**：改几行 JS 就绕过了。服务端门禁才是安全边界。
- **把密钥发给用户后公开讨论**：密钥等同密码，工单、群聊、截图都会泄漏。
- **忘记 `license.destroy()`**：定时器与监听器会常驻；组件卸载/窗口关闭时调用。
- **多产品共用一个状态**：SDK 默认按 `productId` 隔离存储；同一应用多产品是支持的。
- **测试环境删除数据后旧令牌还有效**：删数据库不会吊销已签发的令牌；需要撤销或换钥才立即失效。

---

## 9. 本地联调

```bash
npm start
# 另一个终端
curl -s http://127.0.0.1:4318/api/health
```

激活一次（把 KEY 换成控制台签发的密钥）：

```bash
curl -s -X POST http://127.0.0.1:4318/api/v1/activate \
  -H 'Content-Type: application/json' \
  -d '{
    "productId": "inknote",
    "licenseKey": "PL-XXXX-XXXX-XXXX-XXXX",
    "fingerprintHash": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    "deviceName": "curl 测试机"
  }'
```

> 指纹只是 64 位十六进制哈希；真实客户端由 SDK 计算，不要手工伪造发放。测试用例见 [`test/`](../test)。
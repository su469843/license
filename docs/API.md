# HTTP API

默认地址：`http://127.0.0.1:4318`

- 管理端：`/api/admin/*`，Cookie 会话 + 写操作要求 `X-Requested-With: ProLicense-Admin`。
- 客户端：`/api/v1/*`，无 Cookie，允许跨域（`Access-Control-Allow-Origin: *`）。
- 所有请求/响应均为 JSON（文件下载除外），时间使用 ISO 8601 UTC 字符串。

## 错误格式

```json
{
  "error": {
    "code": "DEVICE_LIMIT",
    "message": "已达到该授权允许的设备数量（1 台）。可以解绑旧设备，或联系开发者调整上限。",
    "detail": { "maxDevices": 1 }
  }
}
```

常见状态码：`400` 参数错误、`401` 未登录/令牌无效、`403` 无权限/设备上限、`404` 不存在、`409` 冲突、`429` 限流、`500` 服务端错误。

常见错误码：`INVALID_CREDENTIALS`、`UNAUTHENTICATED`、`CSRF_REJECTED`、`RATE_LIMITED`、`INVALID_LICENSE_KEY`、`INVALID_LICENSE`、`INVALID_FINGERPRINT`、`MISSING_PRODUCT`、`PRODUCT_NOT_FOUND`、`PRODUCT_MISMATCH`、`PRODUCT_ARCHIVED`、`LICENSE_EXPIRED`、`LICENSE_REVOKED`、`LICENSE_NOT_YET_VALID`、`DEVICE_LIMIT`、`INVALID_TOKEN`、`MACHINE_MISMATCH`、`RENEWAL_SHORTENS`、`NOT_FOUND`。

---

## 1. 管理端

### 1.1 登录 / 会话

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| POST | `/api/admin/login` | 密码登录，成功后设置 `pl_session` HttpOnly Cookie |
| POST | `/api/admin/logout` | 退出并清除 Cookie |
| GET | `/api/admin/session` | 返回 `{ authenticated, profile? }` |

```bash
curl -i -c cookies.txt -X POST http://127.0.0.1:4318/api/admin/login \
  -H 'Content-Type: application/json' \
  -H 'X-Requested-With: ProLicense-Admin' \
  -d '{"password":"你的管理员密码"}'
```

后续请求：

```bash
curl -b cookies.txt http://127.0.0.1:4318/api/admin/licenses
```

登录失败 8 次 / 10 分钟会触发 5 分钟限流（按 IP）。

### 1.2 总览

`GET /api/admin/overview`

```json
{
  "stats": {
    "licensesTotal": 7,
    "active": 5,
    "pro": 5,
    "expiring30": 2,
    "revoked": 1,
    "expired": 1,
    "activationsActive": 3,
    "products": 2,
    "features": 9
  },
  "editionMix": [{ "productName": "墨记 InkNote", "editionName": "专业版", "count": 3 }],
  "recent": [{ "id": "evt_…", "at": "…", "actor": "admin:维护者", "action": "license.issue", "summary": "…" }],
  "expiring": [],
  "security": { "auditChain": { "ok": true, "total": 15 }, "keyKid": "…" }
}
```

### 1.3 产品

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/admin/products` | 产品 + 版本 + 功能项 + 授权计数 |
| POST | `/api/admin/products` | 新建产品（自动生成免费版 / 专业版） |
| PATCH | `/api/admin/products/:id` | 更新名称、简介、状态 |

创建请求：

```json
{
  "name": "墨记 InkNote",
  "id": "inknote",
  "description": "写作应用",
  "features": [
    { "name": "云同步", "key": "cloud_sync" },
    { "name": "AI 次数", "key": "ai_quota", "kind": "quota", "unit": "次" }
  ]
}
```

`id` 可省略，会自动生成；默认版本：

- `free`：免费版，设备上限 1
- `pro`：专业版，设备上限 3

### 1.4 功能项

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/admin/features?productId=` | 列出功能项 |
| POST | `/api/admin/features` | 新增 |
| PATCH | `/api/admin/features/:id` | 改名、说明、单位、停用 |

```json
{
  "productId": "inknote",
  "name": "批量导出",
  "key": "batch_export",
  "kind": "boolean",
  "description": "一次导出多篇文稿"
}
```

- `kind`: `boolean` 或 `quota`（配额）。
- `key` 会进入客户端代码，建议英文；不填时自动生成（中文名可能得到 `feature_1`）。
- `archived: true` 会从新令牌中移除该功能，历史记录保留。

### 1.5 版本

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/admin/editions?productId=` | 列出 |
| POST | `/api/admin/editions` | 新增 |
| PATCH | `/api/admin/editions/:id` | 更新名称、描述、价格文案、限制、功能 |
| POST | `/api/admin/products/:id/entitlements` | 一次性保存权限矩阵 |

版本字段：

```json
{
  "productId": "inknote",
  "key": "studio",
  "name": "工作室版",
  "tier": 2,
  "priceLabel": "¥598 / 年",
  "description": "小型团队",
  "limits": { "maxDevices": 6, "tokenTtlDays": 14, "graceDays": 5 },
  "features": { "cloud_sync": true, "seats": 10 }
}
```

矩阵保存：

```json
{
  "editions": [
    {
      "key": "pro",
      "features": { "cloud_sync": true, "batch_export": true, "seats": 3 },
      "limits": { "maxDevices": 3, "tokenTtlDays": 30, "graceDays": 7 }
    }
  ]
}
```

### 1.6 授权

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/admin/licenses?q=&status=&productId=&editionKey=&limit=` | 查询（默认 500 条） |
| POST | `/api/admin/licenses` | 签发 |
| GET | `/api/admin/licenses/:id` | 详情 + 设备 + 关联审计 |
| POST | `/api/admin/licenses/:id/renew` | 续期 |
| POST | `/api/admin/licenses/:id/revoke` | 撤销（同时释放设备） |
| POST | `/api/admin/licenses/:id/reinstate` | 恢复（设备需重新激活） |
| POST | `/api/admin/licenses/:id/devices/reset` | 释放全部设备 |
| PATCH | `/api/admin/licenses/:id/note` | 更新备注 |
| GET | `/api/admin/licenses/:id/card` | 下载 `.prolicense` 授权卡 |
| GET | `/api/admin/export/licenses.csv` | 导出 CSV（UTF-8 BOM） |

签发请求：

```json
{
  "productId": "inknote",
  "editionKey": "pro",
  "licenseeName": "林墨",
  "licenseeEmail": "lin@example.com",
  "licenseeOrg": "独立写作者",
  "reason": "2026 年 11 月购买专业版",
  "grantedBy": "维护者",
  "validFrom": "2026-11-28",
  "days": 365,
  "maxDevices": 2,
  "note": "订单号 …",
  "featureOverrides": { "ai_quota": 100 }
}
```

- `reason` 必填（3-500 字符）。
- 到期时间三种方式：`validUntil`（日期/ISO）、`days`、`perpetual: true`。
- 单份授权可覆盖版本权限。

撤销：

```json
{ "reason": "确认密钥在二手平台公开转售" }
```

`status` 查询值：`active` / `expired` / `revoked` / `not_yet`。

授权详情返回：

```json
{
  "license": {
    "id": "lic_…",
    "key": "PL-…",
    "productId": "inknote",
    "editionKey": "pro",
    "licensee": { "name": "林墨", "email": "…", "org": "…" },
    "reason": "…",
    "grantedBy": "维护者",
    "issuedAt": "…",
    "validFrom": "…",
    "validUntil": "…",
    "status": "active",
    "expiringSoon": false,
    "maxDevices": 2,
    "activeDevices": 1,
    "features": { "cloud_sync": true, "ai_quota": 50 },
    "limits": { "maxDevices": 2, "tokenTtlDays": 30, "graceDays": 7 },
    "featureOverrides": {}
  },
  "activations": [],
  "audit": []
}
```

### 1.7 设备

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/admin/activations?productId=&status=&q=` | 设备列表 |
| POST | `/api/admin/activations/:id/deactivate` | 解绑（释放席位） |

### 1.8 审计

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/admin/audit?limit=&offset=&action=&q=` | 倒序列表 + 链校验结果 |
| GET | `/api/admin/audit/verify` | 仅返回校验结果 |

审计记录：

```json
{
  "id": "evt_…",
  "seq": 12,
  "at": "2026-11-28T10:00:00.000Z",
  "actor": "admin:维护者",
  "action": "license.revoke",
  "targetType": "license",
  "targetId": "lic_…",
  "summary": "撤销「某转售账号」的授权",
  "detail": { "reason": "…", "releasedDevices": 1 },
  "prevHash": "…",
  "hash": "…"
}
```

### 1.9 设置

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/admin/settings` | 管理员资料、公钥、路径、统计 |
| POST | `/api/admin/settings/profile` | 更新显示名称 |
| POST | `/api/admin/settings/password` | 修改密码（所有会话失效，返回新 Cookie） |
| GET | `/api/admin/settings/public-key.jwk` | 下载 JWK |
| GET | `/api/admin/settings/public-key.pem` | 下载 PEM |

---

## 2. 客户端

### 2.1 健康检查 / 公钥

`GET /api/v1/health`

`GET /api/v1/public-key` → `{ kid, alg, jwk, pem }`

> 公钥虽然公开，但客户端应**钉住**它，不要每次运行时动态替换。

### 2.2 激活

`POST /api/v1/activate`

```json
{
  "productId": "inknote",
  "licenseKey": "PL-XXXX-XXXX-XXXX-XXXX",
  "fingerprintHash": "64位十六进制",
  "deviceName": "Lin 的 MacBook Pro",
  "platform": "macOS",
  "appVersion": "1.4.2"
}
```

成功：

```json
{
  "ok": true,
  "token": "eyJ…",
  "kid": "…",
  "publicKey": { "kty": "EC", "crv": "P-256", "x": "…", "y": "…" },
  "serverTime": 1764324000000,
  "refreshAfter": 864000,
  "license": {
    "id": "lic_…",
    "productId": "inknote",
    "edition": "pro",
    "editionName": "专业版",
    "licenseeName": "林墨",
    "validFrom": "…",
    "validUntil": "…",
    "features": { "cloud_sync": true, "ai_quota": 50 },
    "limits": { "maxDevices": 2, "tokenTtlDays": 30, "graceDays": 7 }
  },
  "activation": { "id": "act_…", "deviceName": "…", "firstSeenAt": "…" }
}
```

错误码：`INVALID_LICENSE_KEY`、`PRODUCT_MISMATCH`、`LICENSE_EXPIRED`、`LICENSE_REVOKED`、`LICENSE_NOT_YET_VALID`、`DEVICE_LIMIT`、`PRODUCT_ARCHIVED`。

### 2.3 心跳

`POST /api/v1/heartbeat`

```json
{
  "token": "eyJ…",
  "fingerprintHash": "64位十六进制",
  "productId": "inknote",
  "appVersion": "1.4.2",
  "deviceName": "Lin 的 MacBook Pro"
}
```

有效：返回新的短令牌（`token`）、`serverTime`、`refreshAfter` 与权益摘要。

无效但仍可解析（HTTP 200）：

```json
{
  "valid": false,
  "status": "revoked",
  "reason": "此授权已被暂停。如果这是误操作，请联系开发者。"
}
```

`status`：`revoked` / `expired` / `not_yet` / `inactive` / `license_missing`。

签名无效或设备不匹配返回 `401`。

### 2.4 解绑

`POST /api/v1/deactivate`

```json
{ "token": "eyJ…", "fingerprintHash": "…", "productId": "inknote" }
```

幂等：已解绑也返回 `{ "ok": true, "alreadyInactive": true }`。

### 2.5 撤销列表

`GET /api/v1/revocations?productId=inknote`

```json
{
  "kid": "…",
  "issuedAt": 1764324000,
  "token": "eyJ…签名后的撤销列表…"
}
```

签名载荷：

```json
{
  "v": 1,
  "type": "revocations",
  "iss": "pro-license",
  "issuedAt": 1764324000,
  "entries": [
    { "licenseId": "lic_…", "productId": "inknote", "revokedAt": "2026-11-28T09:00:00.000Z" }
  ]
}
```

客户端应当缓存并在离线时也拒绝已撤销授权。

---

## 3. 授权令牌（Claims）

```json
{
  "v": 1,
  "iss": "pro-license",
  "aud": "inknote",
  "sub": "lic_…",
  "jti": "tok_…",
  "iat": 1764324000,
  "nbf": 1764324000,
  "exp": 1766916000,
  "licExp": 1795860000,
  "name": "林墨",
  "edition": "pro",
  "features": { "cloud_sync": true, "ai_quota": 50 },
  "limits": { "maxDevices": 2, "tokenTtlDays": 30, "graceDays": 7 },
  "mch": "…",
  "graceDays": 7
}
```

- `exp` 为短令牌到期，`licExp` 为授权到期（`null` 表示永久）。
- `mch` 绑定公式见 [SECURITY.md](SECURITY.md#42-绑定公式)。
- 验证算法：ES256（P-256 + SHA-256），签名为 JWS 的 R||S 64 字节。

---

## 4. 限流

| 接口 | 限制 |
| --- | --- |
| 管理员登录 | 8 次失败 / 10 分钟 → 封 5 分钟 |
| 激活 / 解绑 | 60 次 / 10 分钟 / IP |
| 心跳 | 1200 次 / 10 分钟 / IP |
| 撤销列表 | 60 次 / 10 分钟 / IP |

> 反代后如需按真实 IP 限流，请设置 `PROLICENSE_TRUST_PROXY=1`，并确保只有可信反代能访问服务；否则应保持关闭，避免伪造 `X-Forwarded-For`。实现从 XFF 右侧取第 N 跳（默认 1 跳），多级反代请设置 `PROLICENSE_TRUST_PROXY_HOPS`。
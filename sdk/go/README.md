# Go 验证器

```bash
cd sdk/go
go test ./...
```

```go
verifier, err := prolicense.NewVerifier(publicKeyPEM)
verifier.ProductID = "inknote"

claims, err := verifier.Verify(token)
if err != nil {
    var licenseErr *prolicense.Error
    if errors.As(err, &licenseErr) {
        // licenseErr.Code: INVALID_SIGNATURE / LICENSE_EXPIRED / PRODUCT_MISMATCH ...
    }
}
if !claims.HasFeature("batch_export") { /* 403 */ }
if !claims.CheckBinding(fingerprintHash) { /* 设备不匹配 */ }
```

- 公钥使用设置页导出的 PEM。
- `Claims.CheckBinding` 与服务端 / JS SDK 的绑定公式一致。
- `Verifier.VerifyRevocations` 可验证签名的撤销列表。
- 测试数据 `testdata/` 由 Node 端真实签发，证明跨语言格式兼容。
- 服务端接口仍应结合数据库中的撤销状态再判断一次（`isRevoked`）。

包名与模块名可按你的项目修改。依赖说明见 [集成指南](../../docs/INTEGRATION.md#4-go)。
# Android / Java 验证器

`LicenseVerifier.java` 是一个可直接拷进 Android 项目的 ES256 离线验证器。

```java
try {
    LicenseVerifier.Claims claims = LicenseVerifier.verify(
        token,
        PUBLIC_KEY_PEM,          // 设置页导出的 PEM，钉在代码里
        "inknote"
    );

    if (!claims.hasFeature("offline_map")) {
        // 403 / 升级提示
    }

    String fingerprintHash = LicenseVerifier.sha256Hex(stableDeviceId);
    if (!claims.checkBinding(fingerprintHash)) {
        // 设备不匹配
    }
} catch (LicenseVerifier.LicenseException error) {
    // error.code: INVALID_SIGNATURE / LICENSE_EXPIRED / PRODUCT_MISMATCH ...
    showLicenseError(error.code);
}
```

要点：

- 依赖 `org.json`（Android 内置）与 Java 8 `java.util.Base64`（API 26+）。
- 已处理 JWS 的 R||S → DER 签名格式转换。
- 令牌建议存放在 `EncryptedSharedPreferences`，不要写日志。
- `stableDeviceId` 建议使用 `Settings.Secure.ANDROID_ID` 或 Keystore 生成的稳定标识；不要使用需要权限的硬件号。
- 离线验证只能提高破解成本；核心接口仍需在服务端验证（见 [集成指南](../../docs/INTEGRATION.md#5-服务端门禁)）。

本文件未附带 Gradle 工程，按需拷入 `app/src/main/java/...` 即可。
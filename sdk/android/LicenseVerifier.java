package com.prolicense;

import java.io.ByteArrayOutputStream;
import java.math.BigInteger;
import java.nio.charset.StandardCharsets;
import java.security.KeyFactory;
import java.security.MessageDigest;
import java.security.PublicKey;
import java.security.Signature;
import java.security.spec.X509EncodedKeySpec;
import java.util.Arrays;
import java.util.Base64;

import org.json.JSONObject;

/**
 * 尊重授权 · Android/Java 离线验证器（ES256 / P-256）
 * ---------------------------------------------------------------------------
 * 1. 公钥请钉在应用里（设置页下载的 PEM 或 JWK 的 x/y），不要在运行时从网络拉取。
 * 2. 这只是离线验证。真正有价值的服务端接口仍应在服务端再验一次令牌。
 * 3. 建议同时实现：设备绑定 CheckBinding、撤销列表同步、服务端短 TTL。
 *
 * 依赖：Android 自带的 org.json（API 26+ 可直接使用 java.util.Base64）。
 */
public final class LicenseVerifier {

    private static final String ISSUER = "pro-license";
    private static final long CLOCK_TOLERANCE_MS = 60_000L;

    private LicenseVerifier() {}

    public static final class LicenseException extends Exception {
        public final String code;

        public LicenseException(String code, String message) {
            super(message);
            this.code = code;
        }
    }

    public static final class Claims {
        public final String keyId;
        public final JSONObject raw;

        Claims(String keyId, JSONObject raw) {
            this.keyId = keyId;
            this.raw = raw;
        }

        public String licenseId() {
            return raw.optString("sub", "");
        }

        public String edition() {
            return raw.optString("edition", "");
        }

        public String licenseeName() {
            return raw.optString("name", "");
        }

        public boolean isPro() {
            return !edition().isEmpty() && !"free".equals(edition());
        }

        public boolean hasFeature(String key) {
            JSONObject features = raw.optJSONObject("features");
            if (features == null) return false;
            Object value = features.opt(key);
            if (value instanceof Boolean) return (Boolean) value;
            if (value instanceof Number) return ((Number) value).doubleValue() > 0;
            return false;
        }

        public double limit(String key) {
            JSONObject features = raw.optJSONObject("features");
            if (features == null) return 0;
            Object value = features.opt(key);
            return value instanceof Number ? ((Number) value).doubleValue() : 0;
        }

        /** 与 JS SDK / 服务端一致的设备绑定摘要校验。 */
        public boolean checkBinding(String fingerprintHash) throws LicenseException {
            String expected = sha256Hex(
                fingerprintHash + "|" + licenseId() + "|" + keyId + "|" + raw.optString("aud", "")
            );
            return expected.equalsIgnoreCase(raw.optString("mch", ""));
        }

        public long daysLeft() {
            long licenseExp = raw.optLong("licExp", 0L);
            if (licenseExp == 0L) return -1L;
            return (licenseExp * 1000L - System.currentTimeMillis()) / 86_400_000L;
        }
    }

    /**
     * 验证授权令牌。
     *
     * @param token        服务端返回的紧凑 JWS
     * @param publicKeyPem 设置页导出的 PEM 公钥
     * @param productId    应用的产品 ID；为空则不校验 aud
     */
    public static Claims verify(String token, String publicKeyPem, String productId)
        throws LicenseException {
        try {
            String[] parts = token.split("\\.");
            if (parts.length != 3) {
                throw new LicenseException("INVALID_TOKEN", "授权令牌格式不正确。");
            }
            JSONObject header = new JSONObject(new String(base64Url(parts[0]), StandardCharsets.UTF_8));
            if (!"ES256".equals(header.optString("alg")) || !"JWT".equals(header.optString("typ"))) {
                throw new LicenseException("INVALID_TOKEN", "授权令牌算法不受支持。");
            }
            byte[] payloadBytes = base64Url(parts[1]);
            byte[] signatureBytes = base64Url(parts[2]);
            if (signatureBytes.length != 64) {
                throw new LicenseException("INVALID_SIGNATURE", "授权令牌签名格式不正确。");
            }
            byte[] signingInput = (parts[0] + "." + parts[1]).getBytes(StandardCharsets.UTF_8);
            Signature signature = Signature.getInstance("SHA256withECDSA");
            signature.initVerify(parsePublicKey(publicKeyPem));
            signature.update(signingInput);
            if (!signature.verify(rawSignatureToDer(signatureBytes))) {
                throw new LicenseException("INVALID_SIGNATURE", "授权令牌签名无效。");
            }

            JSONObject payload = new JSONObject(new String(payloadBytes, StandardCharsets.UTF_8));
            if (payload.optInt("v", 0) != 1) {
                throw new LicenseException("INVALID_TOKEN", "授权令牌版本不受支持。");
            }
            if (!ISSUER.equals(payload.optString("iss"))) {
                throw new LicenseException("INVALID_TOKEN", "授权签发方不匹配。");
            }
            if (productId != null && !productId.isEmpty()
                && !productId.equals(payload.optString("aud"))) {
                throw new LicenseException("PRODUCT_MISMATCH", "授权不属于当前产品。");
            }
            long now = System.currentTimeMillis();
            long exp = payload.optLong("exp", 0L) * 1000L;
            if (exp == 0L || now > exp + CLOCK_TOLERANCE_MS) {
                throw new LicenseException("LICENSE_EXPIRED", "授权已到期。");
            }
            long nbf = payload.optLong("nbf", 0L) * 1000L;
            if (nbf > 0L && now + CLOCK_TOLERANCE_MS < nbf) {
                throw new LicenseException("LICENSE_NOT_YET_VALID", "授权尚未生效。");
            }
            return new Claims(header.optString("kid"), payload);
        } catch (LicenseException error) {
            throw error;
        } catch (Exception error) {
            throw new LicenseException("INVALID_TOKEN", "授权令牌无法验证：" + error.getMessage());
        }
    }

    public static String sha256Hex(String text) throws LicenseException {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] hash = digest.digest(text.getBytes(StandardCharsets.UTF_8));
            StringBuilder builder = new StringBuilder(hash.length * 2);
            for (byte b : hash) {
                builder.append(String.format("%02x", b & 0xff));
            }
            return builder.toString();
        } catch (Exception error) {
            throw new LicenseException("CRYPTO_UNAVAILABLE", "当前环境缺少 SHA-256。");
        }
    }

    private static byte[] base64Url(String value) {
        String unpadded = value.replace("=", "");
        StringBuilder padded = new StringBuilder(unpadded);
        while (padded.length() % 4 != 0) padded.append('=');
        return Base64.getUrlDecoder().decode(padded.toString());
    }

    private static PublicKey parsePublicKey(String pem) throws Exception {
        String cleaned = pem
            .replace("-----BEGIN PUBLIC KEY-----", "")
            .replace("-----END PUBLIC KEY-----", "")
            .replaceAll("\\s", "");
        byte[] der = Base64.getDecoder().decode(cleaned);
        return KeyFactory.getInstance("EC").generatePublic(new X509EncodedKeySpec(der));
    }

    /** JWS 的 R||S 签名需要转成 Java Signature 接受的 DER 编码。 */
    private static byte[] rawSignatureToDer(byte[] raw) throws Exception {
        BigInteger r = new BigInteger(1, Arrays.copyOfRange(raw, 0, 32));
        BigInteger s = new BigInteger(1, Arrays.copyOfRange(raw, 32, 64));
        byte[] rBytes = r.toByteArray();
        byte[] sBytes = s.toByteArray();
        ByteArrayOutputStream body = new ByteArrayOutputStream();
        body.write(0x02);
        writeDerLength(body, rBytes.length);
        body.write(rBytes);
        body.write(0x02);
        writeDerLength(body, sBytes.length);
        body.write(sBytes);
        byte[] content = body.toByteArray();
        ByteArrayOutputStream result = new ByteArrayOutputStream();
        result.write(0x30);
        writeDerLength(result, content.length);
        result.write(content);
        return result.toByteArray();
    }

    private static void writeDerLength(ByteArrayOutputStream out, int length) {
        if (length < 0x80) {
            out.write(length);
            return;
        }
        int bytes = (Integer.SIZE - Integer.numberOfLeadingZeros(length) + 7) / 8;
        out.write(0x80 | bytes);
        for (int i = bytes - 1; i >= 0; i -= 1) {
            out.write((length >> (8 * i)) & 0xff);
        }
    }
}
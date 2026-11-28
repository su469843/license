// Package prolicense 在 Go 端离线验证 Pro License Center 签发的 ES256 授权令牌。
//
// 用法：
//
//	verifier, err := prolicense.NewVerifier(publicKeyPEM)
//	verifier.ProductID = "inknote"
//	claims, err := verifier.Verify(token)
//	if !claims.HasFeature("batch_export") { ... }
package prolicense

import (
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/sha256"
	"crypto/x509"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"encoding/pem"
	"errors"
	"fmt"
	"math/big"
	"strings"
	"time"
)

const defaultIssuer = "pro-license"

// Error 保留与服务端一致的错误码，便于客户端做分支处理。
type Error struct {
	Code    string
	Message string
}

func (e *Error) Error() string { return e.Message }

func newError(code, message string) *Error {
	return &Error{Code: code, Message: message}
}

type jwsHeader struct {
	Alg string `json:"alg"`
	Typ string `json:"typ"`
	Kid string `json:"kid"`
}

// Claims 是授权令牌中可验证的声明。
type Claims struct {
	Version        int                    `json:"v"`
	Issuer         string                 `json:"iss"`
	Audience       string                 `json:"aud"`
	Subject        string                 `json:"sub"`
	TokenID        string                 `json:"jti"`
	IssuedAt       int64                  `json:"iat"`
	NotBefore      int64                  `json:"nbf"`
	ExpiresAt      int64                  `json:"exp"`
	LicenseExpires *int64                 `json:"licExp"`
	Name           string                 `json:"name"`
	Edition        string                 `json:"edition"`
	Features       map[string]interface{} `json:"features"`
	Limits         map[string]interface{} `json:"limits"`
	Machine        string                 `json:"mch"`
	GraceDays      int                    `json:"graceDays"`
	KeyID          string                 `json:"-"`
	Raw            map[string]interface{} `json:"-"`
}

// HasFeature 判断布尔能力或配额是否可用。
func (c *Claims) HasFeature(key string) bool {
	value, ok := c.Features[key]
	if !ok {
		return false
	}
	switch typed := value.(type) {
	case bool:
		return typed
	case float64:
		return typed > 0
	default:
		return false
	}
}

// Limit 返回配额值；不存在的功能返回 0。
func (c *Claims) Limit(key string) float64 {
	if value, ok := c.Features[key].(float64); ok {
		return value
	}
	return 0
}

// IsPro 判断是否为非免费版本。
func (c *Claims) IsPro() bool {
	return c.Edition != "" && c.Edition != "free"
}

// DaysLeft 返回距离授权到期的天数；永久授权返回 -1。
func (c *Claims) DaysLeft(now time.Time) int {
	if c.LicenseExpires == nil {
		return -1
	}
	return int(time.Unix(*c.LicenseExpires, 0).Sub(now).Hours() / 24)
}

// CheckBinding 校验设备绑定摘要，算法与 JS SDK / 服务端一致。
// fingerprintHash 是客户端本地计算并随请求发送的 SHA-256 十六进制串。
func (c *Claims) CheckBinding(fingerprintHash string) bool {
	sum := sha256.Sum256([]byte(fmt.Sprintf("%s|%s|%s|%s", fingerprintHash, c.Subject, c.KeyID, c.Audience)))
	return strings.EqualFold(hex.EncodeToString(sum[:]), c.Machine)
}

// Verifier 保存公钥与校验策略。
type Verifier struct {
	PublicKey      *ecdsa.PublicKey
	Issuer         string
	ProductID      string
	ClockTolerance time.Duration
}

// NewVerifier 从 PEM 公钥创建验证器。
func NewVerifier(publicKeyPEM string) (*Verifier, error) {
	block, _ := pem.Decode([]byte(publicKeyPEM))
	if block == nil {
		return nil, errors.New("prolicense: 公钥不是有效的 PEM")
	}
	parsed, err := x509.ParsePKIXPublicKey(block.Bytes)
	if err != nil {
		return nil, fmt.Errorf("prolicense: 解析公钥失败: %w", err)
	}
	publicKey, ok := parsed.(*ecdsa.PublicKey)
	if !ok || publicKey.Curve != elliptic.P256() {
		return nil, errors.New("prolicense: 需要 P-256 公钥")
	}
	return &Verifier{
		PublicKey:      publicKey,
		Issuer:         defaultIssuer,
		ClockTolerance: time.Minute,
	}, nil
}

func b64urlDecode(value string) ([]byte, error) {
	return base64.RawURLEncoding.DecodeString(value)
}

func (v *Verifier) verifySignature(token string) (jwsHeader, []byte, error) {
	var header jwsHeader
	parts := strings.Split(token, ".")
	if len(parts) != 3 {
		return header, nil, newError("INVALID_TOKEN", "授权令牌格式不正确")
	}
	headerBytes, err := b64urlDecode(parts[0])
	if err != nil {
		return header, nil, newError("INVALID_TOKEN", "授权令牌头部无法解码")
	}
	if err := json.Unmarshal(headerBytes, &header); err != nil {
		return header, nil, newError("INVALID_TOKEN", "授权令牌头部无法解析")
	}
	if header.Alg != "ES256" || header.Typ != "JWT" {
		return header, nil, newError("INVALID_TOKEN", "授权令牌算法不受支持")
	}
	payloadBytes, err := b64urlDecode(parts[1])
	if err != nil {
		return header, nil, newError("INVALID_TOKEN", "授权令牌载荷无法解码")
	}
	signature, err := b64urlDecode(parts[2])
	if err != nil || len(signature) != 64 {
		return header, nil, newError("INVALID_SIGNATURE", "授权令牌签名格式不正确")
	}
	digest := sha256.Sum256([]byte(parts[0] + "." + parts[1]))
	r := new(big.Int).SetBytes(signature[:32])
	s := new(big.Int).SetBytes(signature[32:])
	if !ecdsa.Verify(v.PublicKey, digest[:], r, s) {
		return header, nil, newError("INVALID_SIGNATURE", "授权令牌签名无效")
	}
	return header, payloadBytes, nil
}

// Verify 验证签名、时间与产品，并返回声明。
func (v *Verifier) Verify(token string) (*Claims, error) {
	header, payloadBytes, err := v.verifySignature(token)
	if err != nil {
		return nil, err
	}
	var claims Claims
	if err := json.Unmarshal(payloadBytes, &claims); err != nil {
		return nil, newError("INVALID_TOKEN", "授权令牌载荷无法解析")
	}
	if claims.Version != 1 {
		return nil, newError("INVALID_TOKEN", "授权令牌版本不受支持")
	}
	issuer := v.Issuer
	if issuer == "" {
		issuer = defaultIssuer
	}
	if claims.Issuer != issuer {
		return nil, newError("INVALID_TOKEN", "授权签发方不匹配")
	}
	if v.ProductID != "" && claims.Audience != v.ProductID {
		return nil, newError("PRODUCT_MISMATCH", "授权不属于当前产品")
	}
	now := time.Now()
	tolerance := v.ClockTolerance
	if tolerance == 0 {
		tolerance = time.Minute
	}
	if claims.ExpiresAt == 0 || now.After(time.Unix(claims.ExpiresAt, 0).Add(tolerance)) {
		return nil, newError("LICENSE_EXPIRED", "授权已到期")
	}
	if claims.NotBefore > 0 && now.Before(time.Unix(claims.NotBefore, 0).Add(-tolerance)) {
		return nil, newError("LICENSE_NOT_YET_VALID", "授权尚未生效")
	}
	claims.KeyID = header.Kid
	claims.Raw = map[string]interface{}{}
	_ = json.Unmarshal(payloadBytes, &claims.Raw)
	return &claims, nil
}

// RevocationEntry 是撤销列表中的一条记录。
type RevocationEntry struct {
	LicenseID string `json:"licenseId"`
	ProductID string `json:"productId"`
	RevokedAt string `json:"revokedAt"`
}

// RevocationList 是签名的撤销列表载荷。
type RevocationList struct {
	Version  int               `json:"v"`
	Type     string            `json:"type"`
	Issuer   string            `json:"iss"`
	IssuedAt int64             `json:"issuedAt"`
	Entries  []RevocationEntry `json:"entries"`
}

// VerifyRevocations 验证签名的撤销列表，并返回条目。
func (v *Verifier) VerifyRevocations(token string) (*RevocationList, error) {
	_, payloadBytes, err := v.verifySignature(token)
	if err != nil {
		return nil, err
	}
	var list RevocationList
	if err := json.Unmarshal(payloadBytes, &list); err != nil {
		return nil, newError("INVALID_TOKEN", "撤销列表无法解析")
	}
	if list.Version != 1 || list.Type != "revocations" {
		return nil, newError("INVALID_TOKEN", "撤销列表格式不正确")
	}
	issuer := v.Issuer
	if issuer == "" {
		issuer = defaultIssuer
	}
	if list.Issuer != issuer {
		return nil, newError("INVALID_TOKEN", "撤销列表签发方不匹配")
	}
	return &list, nil
}

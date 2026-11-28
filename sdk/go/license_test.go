package prolicense

import (
	"os"
	"strings"
	"testing"
)

func readFixture(t *testing.T, name string) string {
	t.Helper()
	raw, err := os.ReadFile("testdata/" + name)
	if err != nil {
		t.Fatalf("读取测试数据失败: %v", err)
	}
	return strings.TrimSpace(string(raw))
}

func TestVerifyToken(t *testing.T) {
	verifier, err := NewVerifier(readFixture(t, "public.pem"))
	if err != nil {
		t.Fatal(err)
	}
	verifier.ProductID = "test-app"
	claims, err := verifier.Verify(readFixture(t, "token.txt"))
	if err != nil {
		t.Fatalf("验证失败: %v", err)
	}
	if claims.Issuer != "pro-license" || claims.Audience != "test-app" {
		t.Fatalf("unexpected claims: %+v", claims)
	}
	if claims.Edition != "pro" || !claims.IsPro() {
		t.Fatal("expected pro edition")
	}
	if !claims.HasFeature("cloud_sync") {
		t.Fatal("cloud_sync should be enabled")
	}
	if claims.HasFeature("missing") {
		t.Fatal("missing feature should be disabled")
	}
	if claims.Limit("ai_quota") != 50 {
		t.Fatalf("unexpected quota: %v", claims.Limit("ai_quota"))
	}
	if !claims.CheckBinding(readFixture(t, "machine.txt")) {
		t.Fatal("machine binding should match")
	}
	if claims.CheckBinding(strings.Repeat("b", 64)) {
		t.Fatal("wrong fingerprint should not match")
	}
}

func TestWrongProduct(t *testing.T) {
	verifier, err := NewVerifier(readFixture(t, "public.pem"))
	if err != nil {
		t.Fatal(err)
	}
	verifier.ProductID = "other-app"
	_, err = verifier.Verify(readFixture(t, "token.txt"))
	verificationError, ok := err.(*Error)
	if !ok || verificationError.Code != "PRODUCT_MISMATCH" {
		t.Fatalf("expected PRODUCT_MISMATCH, got %v", err)
	}
}

func TestTamperedToken(t *testing.T) {
	verifier, err := NewVerifier(readFixture(t, "public.pem"))
	if err != nil {
		t.Fatal(err)
	}
	token := readFixture(t, "token.txt")
	tampered := token[:len(token)-4] + "AAAA"
	_, err = verifier.Verify(tampered)
	if err == nil {
		t.Fatal("tampered token should fail")
	}
}

func TestRevocations(t *testing.T) {
	verifier, err := NewVerifier(readFixture(t, "public.pem"))
	if err != nil {
		t.Fatal(err)
	}
	list, err := verifier.VerifyRevocations(readFixture(t, "revocations.txt"))
	if err != nil {
		t.Fatal(err)
	}
	if len(list.Entries) != 1 || list.Entries[0].LicenseID != "lic_fixture" {
		t.Fatalf("unexpected revocations: %+v", list)
	}
}

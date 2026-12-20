package internal_test

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/merse13/tbank/backend/internal/model"
)

func TestSecurityHeadersPresent(t *testing.T) {
	app := newAdminTestApp(t, testAdminPass)

	paths := []string{
		"/api/health",
		"/api/pets",
		"/api/unknown-route",
	}

	for _, path := range paths {
		rec := doJSON(t, app.handler, http.MethodGet, path, nil)
		if got := rec.Header().Get("X-Content-Type-Options"); got != "nosniff" {
			t.Fatalf("%s: expected X-Content-Type-Options=nosniff, got %q", path, got)
		}
		if got := rec.Header().Get("X-Frame-Options"); got != "DENY" {
			t.Fatalf("%s: expected X-Frame-Options=DENY, got %q", path, got)
		}
		if got := rec.Header().Get("Referrer-Policy"); got != "strict-origin-when-cross-origin" {
			t.Fatalf("%s: expected Referrer-Policy=strict-origin-when-cross-origin, got %q", path, got)
		}
	}
}

func TestAdminLoginRateLimit(t *testing.T) {
	app := newAdminTestApp(t, testAdminPass)

	sendLogin := func(remoteAddr string) *httptest.ResponseRecorder {
		t.Helper()
		payload, _ := json.Marshal(map[string]string{
			"username": testAdminUser,
			"password": "wrong-password",
		})
		req := httptest.NewRequest(http.MethodPost, "/api/admin/login", bytes.NewReader(payload))
		req.Header.Set("Content-Type", "application/json")
		req.RemoteAddr = remoteAddr
		rec := httptest.NewRecorder()
		app.handler.ServeHTTP(rec, req)
		return rec
	}

	for i := range 10 {
		rec := sendLogin("198.51.100.10:12345")
		if rec.Code != http.StatusUnauthorized {
			t.Fatalf("attempt %d: expected 401, got %d (%s)", i+1, rec.Code, rec.Body.String())
		}
	}

	blocked := sendLogin("198.51.100.10:54321")
	if blocked.Code != http.StatusTooManyRequests {
		t.Fatalf("expected 429 after 10 attempts, got %d (%s)", blocked.Code, blocked.Body.String())
	}
	if blocked.Header().Get("Retry-After") == "" {
		t.Fatalf("expected Retry-After header on 429 response")
	}

	var errResp model.ErrorResponse
	if err := json.Unmarshal(blocked.Body.Bytes(), &errResp); err != nil {
		t.Fatalf("decode 429 body: %v", err)
	}
	if errResp.Error.Code != model.ErrCodeTooManyRequests {
		t.Fatalf("expected error code %q, got %q", model.ErrCodeTooManyRequests, errResp.Error.Code)
	}

	// Separate client IP must not be affected by the blocked IP.
	otherIP := sendLogin("203.0.113.7:22222")
	if otherIP.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 for separate IP, got %d", otherIP.Code)
	}
}

package service

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/hex"
	"fmt"
	"strings"
	"time"

	"github.com/merse13/tbank/backend/internal/model"
	"github.com/merse13/tbank/backend/internal/repository"
)

const adminTokenBytes = 32

// AdminLoginResult is returned after successful admin authentication.
type AdminLoginResult struct {
	Token     string `json:"token"`
	Username  string `json:"username"`
	ExpiresAt string `json:"expires_at"`
}

// AdminAuthService manages admin credential verification and SQLite-backed bearer sessions.
type AdminAuthService struct {
	sessions     *repository.AdminSessionRepository
	username     string
	passwordHash [sha256.Size]byte
	enabled      bool
	sessionTTL   time.Duration
}

// NewAdminAuthService constructs an AdminAuthService.
// If password is empty, the admin API is explicitly disabled and rejects requests with 503.
func NewAdminAuthService(
	sessions *repository.AdminSessionRepository,
	username, password string,
	sessionTTL time.Duration,
) *AdminAuthService {
	if sessionTTL <= 0 {
		sessionTTL = 24 * time.Hour
	}
	trimmedUser := strings.TrimSpace(username)
	if trimmedUser == "" {
		trimmedUser = "admin"
	}
	enabled := password != ""
	var hash [sha256.Size]byte
	if enabled {
		hash = sha256.Sum256([]byte(password))
	}
	return &AdminAuthService{
		sessions:     sessions,
		username:     trimmedUser,
		passwordHash: hash,
		enabled:      enabled,
		sessionTTL:   sessionTTL,
	}
}

// Enabled reports whether admin authentication is configured.
func (s *AdminAuthService) Enabled() bool {
	return s.enabled
}

// Login validates credentials in constant time and creates a persisted opaque bearer session.
func (s *AdminAuthService) Login(ctx context.Context, req model.AdminLoginRequest) (AdminLoginResult, error) {
	if !s.enabled {
		return AdminLoginResult{}, adminDisabledError("Admin API is disabled: ADMIN_PASSWORD is not configured")
	}

	user := strings.TrimSpace(req.Username)
	if user == "" || req.Password == "" {
		return AdminLoginResult{}, validationError("username and password are required")
	}

	expectedUserHash := sha256.Sum256([]byte(s.username))
	providedUserHash := sha256.Sum256([]byte(user))
	providedPassHash := sha256.Sum256([]byte(req.Password))

	userMatch := subtle.ConstantTimeCompare(expectedUserHash[:], providedUserHash[:]) == 1
	passMatch := subtle.ConstantTimeCompare(s.passwordHash[:], providedPassHash[:]) == 1
	if !userMatch || !passMatch {
		return AdminLoginResult{}, unauthorizedError("Invalid admin credentials")
	}

	rawToken := make([]byte, adminTokenBytes)
	if _, err := rand.Read(rawToken); err != nil {
		return AdminLoginResult{}, fmt.Errorf("generate admin token: %w", err)
	}
	token := hex.EncodeToString(rawToken)
	tokenHash := hashToken(token)

	now := time.Now().UTC()
	createdAt := now.Format(time.RFC3339)
	expiresAt := now.Add(s.sessionTTL).Format(time.RFC3339)

	if err := s.sessions.Create(ctx, tokenHash, s.username, createdAt, expiresAt); err != nil {
		return AdminLoginResult{}, err
	}

	return AdminLoginResult{
		Token:     token,
		Username:  s.username,
		ExpiresAt: expiresAt,
	}, nil
}

// Authenticate validates an opaque bearer token against active persisted sessions.
func (s *AdminAuthService) Authenticate(ctx context.Context, token string) (model.AdminSession, error) {
	if !s.enabled {
		return model.AdminSession{}, adminDisabledError("Admin API is disabled: ADMIN_PASSWORD is not configured")
	}
	trimmed := strings.TrimSpace(token)
	if trimmed == "" {
		return model.AdminSession{}, unauthorizedError("Missing admin bearer token")
	}

	session, err := s.sessions.GetValid(ctx, hashToken(trimmed), nowRFC3339UTC())
	if err != nil {
		return model.AdminSession{}, err
	}
	if session == nil {
		return model.AdminSession{}, unauthorizedError("Invalid or expired admin token")
	}
	return *session, nil
}

// Logout revokes the session associated with token.
func (s *AdminAuthService) Logout(ctx context.Context, token string) error {
	if !s.enabled {
		return adminDisabledError("Admin API is disabled: ADMIN_PASSWORD is not configured")
	}
	trimmed := strings.TrimSpace(token)
	if trimmed == "" {
		return nil
	}
	return s.sessions.Delete(ctx, hashToken(trimmed))
}

func hashToken(token string) string {
	sum := sha256.Sum256([]byte(token))
	return hex.EncodeToString(sum[:])
}

package repository

import (
	"context"
	"database/sql"
	"errors"
	"fmt"

	"github.com/merse13/tbank/backend/internal/model"
)

// AdminSessionRepository manages persisted admin bearer sessions in SQLite.
type AdminSessionRepository struct {
	db *sql.DB
}

// NewAdminSessionRepository constructs an AdminSessionRepository.
func NewAdminSessionRepository(db *sql.DB) *AdminSessionRepository {
	return &AdminSessionRepository{db: db}
}

// Create stores a hashed session token and lazily purges expired sessions.
func (r *AdminSessionRepository) Create(
	ctx context.Context,
	tokenHash, username, createdAt, expiresAt string,
) error {
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return fmt.Errorf("begin session tx: %w", err)
	}
	defer func() { _ = tx.Rollback() }()

	if _, err := tx.ExecContext(ctx, "DELETE FROM admin_sessions WHERE expires_at <= ?", createdAt); err != nil {
		return fmt.Errorf("purge expired admin sessions: %w", err)
	}

	if _, err := tx.ExecContext(
		ctx,
		`INSERT INTO admin_sessions (token_hash, username, expires_at, created_at)
		VALUES (?, ?, ?, ?)`,
		tokenHash,
		username,
		expiresAt,
		createdAt,
	); err != nil {
		return fmt.Errorf("insert admin session: %w", err)
	}

	if err := tx.Commit(); err != nil {
		return fmt.Errorf("commit session tx: %w", err)
	}
	return nil
}

// GetValid returns the active session for tokenHash, or (nil, nil) if missing/expired.
// Expired rows are cleaned up on access.
func (r *AdminSessionRepository) GetValid(
	ctx context.Context,
	tokenHash, nowRFC3339 string,
) (*model.AdminSession, error) {
	var session model.AdminSession
	err := r.db.QueryRowContext(
		ctx,
		"SELECT username, expires_at FROM admin_sessions WHERE token_hash = ?",
		tokenHash,
	).Scan(&session.Username, &session.ExpiresAt)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("query admin session: %w", err)
	}

	if session.ExpiresAt <= nowRFC3339 {
		_, _ = r.db.ExecContext(ctx, "DELETE FROM admin_sessions WHERE token_hash = ?", tokenHash)
		return nil, nil
	}

	return &session, nil
}

// Delete removes the session identified by tokenHash.
func (r *AdminSessionRepository) Delete(ctx context.Context, tokenHash string) error {
	if _, err := r.db.ExecContext(ctx, "DELETE FROM admin_sessions WHERE token_hash = ?", tokenHash); err != nil {
		return fmt.Errorf("delete admin session: %w", err)
	}
	return nil
}

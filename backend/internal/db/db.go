package db

import (
	"context"
	"database/sql"
	_ "embed"
	"fmt"
	"os"
	"path/filepath"

	_ "modernc.org/sqlite"
)

//go:embed schema.sql
var schemaSQL string

// OpenOptions configures SQLite initialization and one-time seeding.
type OpenOptions struct {
	DBPath        string
	UploadDir     string
	SeedAssetsDir string
	SkipSeed      bool
}

// Open ensures required directories exist, opens SQLite with safe pragmas,
// applies idempotent schema migrations, and seeds initial data when empty.
func Open(ctx context.Context, opts OpenOptions) (*sql.DB, error) {
	if err := os.MkdirAll(filepath.Dir(opts.DBPath), 0o755); err != nil {
		return nil, fmt.Errorf("create db directory: %w", err)
	}
	if err := os.MkdirAll(opts.UploadDir, 0o755); err != nil {
		return nil, fmt.Errorf("create upload directory: %w", err)
	}

	sqlDB, err := sql.Open("sqlite", opts.DBPath)
	if err != nil {
		return nil, fmt.Errorf("open sqlite: %w", err)
	}

	sqlDB.SetMaxOpenConns(1)

	pragmas := []string{
		"PRAGMA journal_mode = WAL;",
		"PRAGMA foreign_keys = ON;",
		"PRAGMA busy_timeout = 5000;",
	}
	for _, pragma := range pragmas {
		if _, err := sqlDB.ExecContext(ctx, pragma); err != nil {
			_ = sqlDB.Close()
			return nil, fmt.Errorf("apply pragma %q: %w", pragma, err)
		}
	}

	if err := sqlDB.PingContext(ctx); err != nil {
		_ = sqlDB.Close()
		return nil, fmt.Errorf("ping sqlite: %w", err)
	}

	if _, err := sqlDB.ExecContext(ctx, schemaSQL); err != nil {
		_ = sqlDB.Close()
		return nil, fmt.Errorf("run migrations: %w", err)
	}

	if err := migrateExistingTables(ctx, sqlDB); err != nil {
		_ = sqlDB.Close()
		return nil, fmt.Errorf("run additive migrations: %w", err)
	}

	if !opts.SkipSeed {
		if err := seedIfEmpty(ctx, sqlDB, opts.SeedAssetsDir, opts.UploadDir); err != nil {
			_ = sqlDB.Close()
			return nil, fmt.Errorf("seed database: %w", err)
		}
	}

	return sqlDB, nil
}

// migrateExistingTables adds newer columns to pre-existing SQLite tables idempotently
// and ensures secondary indexes exist after those columns are present.
func migrateExistingTables(ctx context.Context, sqlDB *sql.DB) error {
	cols, err := tableColumns(ctx, sqlDB, "adoption_requests")
	if err != nil {
		return err
	}

	if !cols["status"] {
		if _, err := sqlDB.ExecContext(
			ctx,
			"ALTER TABLE adoption_requests ADD COLUMN status TEXT NOT NULL DEFAULT 'new' CHECK(status IN ('new', 'in_review', 'approved', 'rejected'))",
		); err != nil {
			return fmt.Errorf("add adoption_requests.status: %w", err)
		}
	}
	if !cols["admin_note"] {
		if _, err := sqlDB.ExecContext(
			ctx,
			"ALTER TABLE adoption_requests ADD COLUMN admin_note TEXT NOT NULL DEFAULT ''",
		); err != nil {
			return fmt.Errorf("add adoption_requests.admin_note: %w", err)
		}
	}
	if !cols["updated_at"] {
		if _, err := sqlDB.ExecContext(
			ctx,
			"ALTER TABLE adoption_requests ADD COLUMN updated_at TEXT NOT NULL DEFAULT ''",
		); err != nil {
			return fmt.Errorf("add adoption_requests.updated_at: %w", err)
		}
	}

	if _, err := sqlDB.ExecContext(
		ctx,
		"UPDATE adoption_requests SET updated_at = created_at WHERE updated_at = ''",
	); err != nil {
		return fmt.Errorf("backfill adoption_requests.updated_at: %w", err)
	}

	indexes := []string{
		"CREATE INDEX IF NOT EXISTS idx_adoption_requests_status ON adoption_requests(status)",
		"CREATE INDEX IF NOT EXISTS idx_adoption_requests_pet_id ON adoption_requests(pet_id)",
		"CREATE INDEX IF NOT EXISTS idx_admin_sessions_expires_at ON admin_sessions(expires_at)",
	}
	for _, stmt := range indexes {
		if _, err := sqlDB.ExecContext(ctx, stmt); err != nil {
			return fmt.Errorf("create index %q: %w", stmt, err)
		}
	}

	return nil
}

func tableColumns(ctx context.Context, sqlDB *sql.DB, table string) (map[string]bool, error) {
	rows, err := sqlDB.QueryContext(ctx, fmt.Sprintf("PRAGMA table_info(%s)", table))
	if err != nil {
		return nil, fmt.Errorf("inspect columns of %s: %w", table, err)
	}
	defer func() { _ = rows.Close() }()

	cols := map[string]bool{}
	for rows.Next() {
		var cid int
		var name, colType string
		var notNull, pk int
		var dflt sql.NullString
		if err := rows.Scan(&cid, &name, &colType, &notNull, &dflt, &pk); err != nil {
			return nil, fmt.Errorf("scan column info for %s: %w", table, err)
		}
		cols[name] = true
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate column info for %s: %w", table, err)
	}
	return cols, nil
}

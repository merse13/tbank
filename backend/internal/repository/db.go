package repository

import (
	"context"
	"database/sql"
)

// Querier abstracts *sql.DB and *sql.Tx so read helpers can run inside transactions.
type Querier interface {
	ExecContext(ctx context.Context, query string, args ...any) (sql.Result, error)
	QueryContext(ctx context.Context, query string, args ...any) (*sql.Rows, error)
	QueryRowContext(ctx context.Context, query string, args ...any) *sql.Row
}

func boolToInt(v bool) int {
	if v {
		return 1
	}
	return 0
}

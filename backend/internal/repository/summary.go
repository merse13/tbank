package repository

import (
	"context"
	"database/sql"
	"fmt"

	"github.com/merse13/tbank/backend/internal/model"
)

// SummaryRepository computes live SQL aggregations for the transparency dashboard.
type SummaryRepository struct {
	db *sql.DB
}

// NewSummaryRepository constructs a SummaryRepository.
func NewSummaryRepository(db *sql.DB) *SummaryRepository {
	return &SummaryRepository{db: db}
}

// Get calculates live fundraising and expense totals using the provided querier (DB or Tx).
func (r *SummaryRepository) Get(ctx context.Context, q Querier) (model.Summary, error) {
	if q == nil {
		q = r.db
	}

	var s model.Summary
	if err := q.QueryRowContext(
		ctx,
		"SELECT COALESCE(SUM(amount), 0), COUNT(*) FROM donations",
	).Scan(&s.TotalCollected, &s.DonationsCount); err != nil {
		return model.Summary{}, fmt.Errorf("aggregate donations: %w", err)
	}

	if err := q.QueryRowContext(
		ctx,
		"SELECT COALESCE(SUM(amount), 0) FROM expenses",
	).Scan(&s.TotalSpent); err != nil {
		return model.Summary{}, fmt.Errorf("aggregate expenses: %w", err)
	}

	if err := q.QueryRowContext(
		ctx,
		`SELECT
			COUNT(*),
			COALESCE(SUM(CASE WHEN status = 'closed' THEN 1 ELSE 0 END), 0)
		FROM pets`,
	).Scan(&s.PetsTotal, &s.PetsClosed); err != nil {
		return model.Summary{}, fmt.Errorf("aggregate pets: %w", err)
	}

	s.Balance = s.TotalCollected - s.TotalSpent
	s.ExpensesByCategory = []model.CategoryTotal{}

	rows, err := q.QueryContext(
		ctx,
		`SELECT category, SUM(amount) AS amount
		FROM expenses
		GROUP BY category
		ORDER BY amount DESC, category ASC`,
	)
	if err != nil {
		return model.Summary{}, fmt.Errorf("aggregate expenses by category: %w", err)
	}
	defer func() { _ = rows.Close() }()

	for rows.Next() {
		var ct model.CategoryTotal
		if err := rows.Scan(&ct.Category, &ct.Amount); err != nil {
			return model.Summary{}, fmt.Errorf("scan category total: %w", err)
		}
		s.ExpensesByCategory = append(s.ExpensesByCategory, ct)
	}
	if err := rows.Err(); err != nil {
		return model.Summary{}, fmt.Errorf("iterate category totals: %w", err)
	}

	return s, nil
}

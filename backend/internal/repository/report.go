package repository

import (
	"context"
	"database/sql"
	"fmt"

	"github.com/merse13/tbank/backend/internal/model"
)

// ReportRepository queries combined financial ledger rows for CSV exports.
type ReportRepository struct {
	db *sql.DB
}

// NewReportRepository constructs a ReportRepository.
func NewReportRepository(db *sql.DB) *ReportRepository {
	return &ReportRepository{db: db}
}

// ListLedgerRows returns donations (positive) and expenses (negative) in deterministic reverse-chronological order.
func (r *ReportRepository) ListLedgerRows(ctx context.Context) ([]model.LedgerRow, error) {
	rows, err := r.db.QueryContext(
		ctx,
		`SELECT type, date, pet_name, category_or_purpose, title_or_donor, amount_byn
		FROM (
			SELECT
				'donation' AS type,
				substr(d.created_at, 1, 10) AS date,
				d.created_at AS created_at,
				d.id AS id,
				p.name AS pet_name,
				d.purpose AS category_or_purpose,
				d.donor_name AS title_or_donor,
				d.amount AS amount_byn
			FROM donations d
			JOIN pets p ON p.id = d.pet_id

			UNION ALL

			SELECT
				'expense' AS type,
				e.spent_at AS date,
				e.created_at AS created_at,
				e.id AS id,
				COALESCE(p.name, '') AS pet_name,
				e.category AS category_or_purpose,
				e.title AS title_or_donor,
				-e.amount AS amount_byn
			FROM expenses e
			LEFT JOIN pets p ON p.id = e.pet_id
		)
		ORDER BY date DESC, created_at DESC, type ASC, id DESC`,
	)
	if err != nil {
		return nil, fmt.Errorf("query ledger rows: %w", err)
	}
	defer func() { _ = rows.Close() }()

	items := []model.LedgerRow{}
	for rows.Next() {
		var row model.LedgerRow
		if err := rows.Scan(
			&row.Type,
			&row.Date,
			&row.PetName,
			&row.CategoryOrPurpose,
			&row.TitleOrDonor,
			&row.AmountBYN,
		); err != nil {
			return nil, fmt.Errorf("scan ledger row: %w", err)
		}
		items = append(items, row)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate ledger rows: %w", err)
	}
	return items, nil
}

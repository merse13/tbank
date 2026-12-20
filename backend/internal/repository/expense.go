package repository

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"strings"

	"github.com/merse13/tbank/backend/internal/model"
)

// ExpenseRepository handles parameterized SQL operations for expenses.
type ExpenseRepository struct {
	db      *sql.DB
	pets    *PetRepository
	summary *SummaryRepository
}

// NewExpenseRepository constructs an ExpenseRepository.
func NewExpenseRepository(
	db *sql.DB,
	pets *PetRepository,
	summary *SummaryRepository,
) *ExpenseRepository {
	return &ExpenseRepository{
		db:      db,
		pets:    pets,
		summary: summary,
	}
}

// ExpenseResult contains the created expense and refreshed global summary.
type ExpenseResult struct {
	Expense model.ExpenseWithPet
	Summary model.Summary
}

// Create inserts a new expense inside a transaction, validating optional pet_id existence.
func (r *ExpenseRepository) Create(
	ctx context.Context,
	req model.CreateExpenseRequest,
	createdAt string,
) (ExpenseResult, error) {
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return ExpenseResult{}, fmt.Errorf("begin expense tx: %w", err)
	}
	defer func() { _ = tx.Rollback() }()

	if req.PetID != nil {
		exists, err := r.pets.Exists(ctx, tx, *req.PetID)
		if err != nil {
			return ExpenseResult{}, err
		}
		if !exists {
			return ExpenseResult{}, ErrPetNotFound
		}
	}

	var petIDArg any
	if req.PetID != nil {
		petIDArg = *req.PetID
	}

	res, err := tx.ExecContext(
		ctx,
		`INSERT INTO expenses (
			pet_id, category, title, amount, receipt_url, spent_at, created_at
		) VALUES (?, ?, ?, ?, ?, ?, ?)`,
		petIDArg,
		req.Category,
		req.Title,
		req.Amount,
		req.ReceiptURL,
		req.SpentAt,
		createdAt,
	)
	if err != nil {
		return ExpenseResult{}, fmt.Errorf("insert expense: %w", err)
	}
	id, err := res.LastInsertId()
	if err != nil {
		return ExpenseResult{}, fmt.Errorf("last insert id for expense: %w", err)
	}

	expense, err := getExpenseWithPet(ctx, tx, id)
	if err != nil {
		return ExpenseResult{}, err
	}

	summary, err := r.summary.Get(ctx, tx)
	if err != nil {
		return ExpenseResult{}, err
	}

	if err := tx.Commit(); err != nil {
		return ExpenseResult{}, fmt.Errorf("commit expense tx: %w", err)
	}

	return ExpenseResult{
		Expense: expense,
		Summary: summary,
	}, nil
}

// ListByPet returns all expenses linked to a single pet, newest first.
func (r *ExpenseRepository) ListByPet(ctx context.Context, petID int64) ([]model.Expense, error) {
	rows, err := r.db.QueryContext(
		ctx,
		`SELECT id, pet_id, category, title, amount, receipt_url, spent_at, created_at
		FROM expenses
		WHERE pet_id = ?
		ORDER BY spent_at DESC, created_at DESC, id DESC`,
		petID,
	)
	if err != nil {
		return nil, fmt.Errorf("query expenses for pet %d: %w", petID, err)
	}
	defer func() { _ = rows.Close() }()

	items := []model.Expense{}
	for rows.Next() {
		var e model.Expense
		var nullablePetID sql.NullInt64
		if err := rows.Scan(
			&e.ID,
			&nullablePetID,
			&e.Category,
			&e.Title,
			&e.Amount,
			&e.ReceiptURL,
			&e.SpentAt,
			&e.CreatedAt,
		); err != nil {
			return nil, fmt.Errorf("scan expense: %w", err)
		}
		if nullablePetID.Valid {
			v := nullablePetID.Int64
			e.PetID = &v
		}
		items = append(items, e)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate expenses: %w", err)
	}
	return items, nil
}

// ListWithPet returns expenses filtered by optional category and pet_id.
func (r *ExpenseRepository) ListWithPet(
	ctx context.Context,
	category string,
	petID *int64,
) ([]model.ExpenseWithPet, error) {
	query := `
		SELECT
			e.id, e.pet_id, e.category, e.title, e.amount,
			e.receipt_url, e.spent_at, e.created_at, p.name
		FROM expenses e
		LEFT JOIN pets p ON p.id = e.pet_id`

	clauses := []string{}
	args := []any{}
	if category != "" {
		clauses = append(clauses, "e.category = ?")
		args = append(args, category)
	}
	if petID != nil {
		clauses = append(clauses, "e.pet_id = ?")
		args = append(args, *petID)
	}
	if len(clauses) > 0 {
		query += " WHERE " + strings.Join(clauses, " AND ")
	}
	query += " ORDER BY e.spent_at DESC, e.created_at DESC, e.id DESC"

	rows, err := r.db.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, fmt.Errorf("query expenses: %w", err)
	}
	defer func() { _ = rows.Close() }()

	items := []model.ExpenseWithPet{}
	for rows.Next() {
		item, err := scanExpenseWithPet(rows)
		if err != nil {
			return nil, err
		}
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate expenses: %w", err)
	}
	return items, nil
}

type scanner interface {
	Scan(dest ...any) error
}

func getExpenseWithPet(ctx context.Context, q Querier, id int64) (model.ExpenseWithPet, error) {
	row := q.QueryRowContext(
		ctx,
		`SELECT
			e.id, e.pet_id, e.category, e.title, e.amount,
			e.receipt_url, e.spent_at, e.created_at, p.name
		FROM expenses e
		LEFT JOIN pets p ON p.id = e.pet_id
		WHERE e.id = ?`,
		id,
	)
	item, err := scanExpenseWithPet(row)
	if errors.Is(err, sql.ErrNoRows) {
		return model.ExpenseWithPet{}, fmt.Errorf("expense %d not found after insert", id)
	}
	return item, err
}

func scanExpenseWithPet(s scanner) (model.ExpenseWithPet, error) {
	var item model.ExpenseWithPet
	var nullablePetID sql.NullInt64
	var nullablePetName sql.NullString
	if err := s.Scan(
		&item.ID,
		&nullablePetID,
		&item.Category,
		&item.Title,
		&item.Amount,
		&item.ReceiptURL,
		&item.SpentAt,
		&item.CreatedAt,
		&nullablePetName,
	); err != nil {
		return model.ExpenseWithPet{}, fmt.Errorf("scan expense row: %w", err)
	}
	if nullablePetID.Valid {
		v := nullablePetID.Int64
		item.PetID = &v
	}
	if nullablePetName.Valid {
		v := nullablePetName.String
		item.PetName = &v
	}
	return item, nil
}

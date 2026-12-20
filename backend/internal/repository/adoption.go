package repository

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"strings"

	"github.com/merse13/tbank/backend/internal/model"
)

// ErrAdoptionRequestNotFound is returned when an adoption request ID does not exist.
var ErrAdoptionRequestNotFound = errors.New("adoption request not found")

// AdoptionRepository handles parameterized SQL operations for adoption requests.
type AdoptionRepository struct {
	db   *sql.DB
	pets *PetRepository
}

// NewAdoptionRepository constructs an AdoptionRepository.
func NewAdoptionRepository(db *sql.DB, pets *PetRepository) *AdoptionRepository {
	return &AdoptionRepository{
		db:   db,
		pets: pets,
	}
}

// AdoptionResult contains the created adoption request and updated request count for the pet.
type AdoptionResult struct {
	Request               model.AdoptionRequest
	AdoptionRequestsCount int64
}

// CreateAtomic verifies the pet exists (open or closed), inserts the adoption request,
// and returns the updated request count for that pet in one transaction.
func (r *AdoptionRepository) CreateAtomic(
	ctx context.Context,
	petID int64,
	req model.CreateAdoptionRequest,
	createdAt string,
) (AdoptionResult, error) {
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return AdoptionResult{}, fmt.Errorf("begin adoption tx: %w", err)
	}
	defer func() { _ = tx.Rollback() }()

	exists, err := r.pets.Exists(ctx, tx, petID)
	if err != nil {
		return AdoptionResult{}, err
	}
	if !exists {
		return AdoptionResult{}, ErrPetNotFound
	}

	res, err := tx.ExecContext(
		ctx,
		`INSERT INTO adoption_requests (
			pet_id, applicant_name, contact, message, status, admin_note, created_at, updated_at
		) VALUES (?, ?, ?, ?, ?, '', ?, ?)`,
		petID,
		req.ApplicantName,
		req.Contact,
		req.Message,
		model.AdoptionStatusNew,
		createdAt,
		createdAt,
	)
	if err != nil {
		return AdoptionResult{}, fmt.Errorf("insert adoption request: %w", err)
	}
	id, err := res.LastInsertId()
	if err != nil {
		return AdoptionResult{}, fmt.Errorf("last insert id for adoption request: %w", err)
	}

	count, err := r.CountByPet(ctx, tx, petID)
	if err != nil {
		return AdoptionResult{}, err
	}

	if err := tx.Commit(); err != nil {
		return AdoptionResult{}, fmt.Errorf("commit adoption tx: %w", err)
	}

	return AdoptionResult{
		Request: model.AdoptionRequest{
			ID:            id,
			PetID:         petID,
			ApplicantName: req.ApplicantName,
			Contact:       req.Contact,
			Message:       req.Message,
			Status:        model.AdoptionStatusNew,
			AdminNote:     "",
			CreatedAt:     createdAt,
			UpdatedAt:     createdAt,
		},
		AdoptionRequestsCount: count,
	}, nil
}

// CountByPet returns the total number of adoption requests for a pet.
func (r *AdoptionRepository) CountByPet(ctx context.Context, q Querier, petID int64) (int64, error) {
	if q == nil {
		q = r.db
	}
	var count int64
	if err := q.QueryRowContext(
		ctx,
		"SELECT COUNT(*) FROM adoption_requests WHERE pet_id = ?",
		petID,
	).Scan(&count); err != nil {
		return 0, fmt.Errorf("count adoption requests for pet %d: %w", petID, err)
	}
	return count, nil
}

// ListWithPet returns adoption requests with pet names for the admin panel.
// Case-insensitive search for filter.Query is applied in Go so Cyrillic case-folding works reliably.
func (r *AdoptionRepository) ListWithPet(
	ctx context.Context,
	filter model.AdoptionFilter,
) ([]model.AdoptionRequestWithPet, error) {
	query := `
		SELECT
			a.id, a.pet_id, a.applicant_name, a.contact, a.message,
			a.status, a.admin_note, a.created_at, a.updated_at, p.name
		FROM adoption_requests a
		JOIN pets p ON p.id = a.pet_id`

	clauses := []string{}
	args := []any{}
	if filter.Status != "" {
		clauses = append(clauses, "a.status = ?")
		args = append(args, filter.Status)
	}
	if filter.PetID != nil {
		clauses = append(clauses, "a.pet_id = ?")
		args = append(args, *filter.PetID)
	}
	if len(clauses) > 0 {
		query += " WHERE " + strings.Join(clauses, " AND ")
	}
	query += `
		ORDER BY
			CASE a.status
				WHEN 'new' THEN 0
				WHEN 'in_review' THEN 1
				WHEN 'approved' THEN 2
				ELSE 3
			END ASC,
			a.created_at DESC,
			a.id DESC`

	rows, err := r.db.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, fmt.Errorf("query adoption requests: %w", err)
	}
	defer func() { _ = rows.Close() }()

	needle := strings.ToLower(strings.TrimSpace(filter.Query))
	items := []model.AdoptionRequestWithPet{}
	for rows.Next() {
		item, err := scanAdoptionWithPet(rows)
		if err != nil {
			return nil, err
		}
		if needle != "" && !matchesAdoptionQuery(item, needle) {
			continue
		}
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate adoption requests: %w", err)
	}
	return items, nil
}

// GetWithPetByID returns a single adoption request joined with its pet name, or (nil, nil) if missing.
func (r *AdoptionRepository) GetWithPetByID(
	ctx context.Context,
	q Querier,
	id int64,
) (*model.AdoptionRequestWithPet, error) {
	if q == nil {
		q = r.db
	}
	row := q.QueryRowContext(
		ctx,
		`SELECT
			a.id, a.pet_id, a.applicant_name, a.contact, a.message,
			a.status, a.admin_note, a.created_at, a.updated_at, p.name
		FROM adoption_requests a
		JOIN pets p ON p.id = a.pet_id
		WHERE a.id = ?`,
		id,
	)
	item, err := scanAdoptionWithPet(row)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &item, nil
}

// Update persists status and admin_note for an existing adoption request.
func (r *AdoptionRepository) Update(
	ctx context.Context,
	id int64,
	status, adminNote, updatedAt string,
) (model.AdoptionRequestWithPet, error) {
	res, err := r.db.ExecContext(
		ctx,
		`UPDATE adoption_requests
		SET status = ?, admin_note = ?, updated_at = ?
		WHERE id = ?`,
		status,
		adminNote,
		updatedAt,
		id,
	)
	if err != nil {
		return model.AdoptionRequestWithPet{}, fmt.Errorf("update adoption request %d: %w", id, err)
	}
	affected, err := res.RowsAffected()
	if err != nil {
		return model.AdoptionRequestWithPet{}, fmt.Errorf("rows affected for adoption request %d: %w", id, err)
	}
	if affected == 0 {
		return model.AdoptionRequestWithPet{}, ErrAdoptionRequestNotFound
	}
	updated, err := r.GetWithPetByID(ctx, nil, id)
	if err != nil {
		return model.AdoptionRequestWithPet{}, err
	}
	if updated == nil {
		return model.AdoptionRequestWithPet{}, ErrAdoptionRequestNotFound
	}
	return *updated, nil
}

// Delete removes an adoption request by ID.
func (r *AdoptionRepository) Delete(ctx context.Context, id int64) error {
	res, err := r.db.ExecContext(ctx, "DELETE FROM adoption_requests WHERE id = ?", id)
	if err != nil {
		return fmt.Errorf("delete adoption request %d: %w", id, err)
	}
	affected, err := res.RowsAffected()
	if err != nil {
		return fmt.Errorf("rows affected for delete adoption request %d: %w", id, err)
	}
	if affected == 0 {
		return ErrAdoptionRequestNotFound
	}
	return nil
}

func scanAdoptionWithPet(s scanner) (model.AdoptionRequestWithPet, error) {
	var item model.AdoptionRequestWithPet
	if err := s.Scan(
		&item.ID,
		&item.PetID,
		&item.ApplicantName,
		&item.Contact,
		&item.Message,
		&item.Status,
		&item.AdminNote,
		&item.CreatedAt,
		&item.UpdatedAt,
		&item.PetName,
	); err != nil {
		return model.AdoptionRequestWithPet{}, fmt.Errorf("scan adoption request: %w", err)
	}
	return item, nil
}

func matchesAdoptionQuery(item model.AdoptionRequestWithPet, needle string) bool {
	return strings.Contains(strings.ToLower(item.ApplicantName), needle) ||
		strings.Contains(strings.ToLower(item.Contact), needle) ||
		strings.Contains(strings.ToLower(item.Message), needle) ||
		strings.Contains(strings.ToLower(item.PetName), needle) ||
		strings.Contains(strings.ToLower(item.AdminNote), needle)
}

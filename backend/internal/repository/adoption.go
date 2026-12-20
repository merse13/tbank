package repository

import (
	"context"
	"database/sql"
	"fmt"

	"github.com/merse13/tbank/backend/internal/model"
)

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
		`INSERT INTO adoption_requests (pet_id, applicant_name, contact, message, created_at)
		VALUES (?, ?, ?, ?, ?)`,
		petID,
		req.ApplicantName,
		req.Contact,
		req.Message,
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
			CreatedAt:     createdAt,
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

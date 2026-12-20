package repository

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"strings"

	"github.com/merse13/tbank/backend/internal/model"
)

// PetRepository handles parameterized SQL operations for pets.
type PetRepository struct {
	db *sql.DB
}

// NewPetRepository constructs a PetRepository.
func NewPetRepository(db *sql.DB) *PetRepository {
	return &PetRepository{db: db}
}

// List returns pets matching optional filters, sorted with urgent open pets first.
// Case-insensitive search for q is applied in Go so Cyrillic case-folding works reliably.
func (r *PetRepository) List(ctx context.Context, filter model.PetFilter) ([]model.Pet, error) {
	query := `
		SELECT
			id, name, species, age, shelter_name, description, photo_url,
			goal_amount, collected_amount, status, is_urgent, created_at
		FROM pets`

	clauses := []string{}
	args := []any{}

	if filter.Species != "" {
		clauses = append(clauses, "species = ?")
		args = append(args, filter.Species)
	}
	if filter.Status != "" {
		clauses = append(clauses, "status = ?")
		args = append(args, filter.Status)
	}
	if filter.Urgent != nil {
		clauses = append(clauses, "is_urgent = ?")
		args = append(args, boolToInt(*filter.Urgent))
	}

	if len(clauses) > 0 {
		query += " WHERE " + strings.Join(clauses, " AND ")
	}
	query += `
		ORDER BY
			CASE
				WHEN status = 'open' AND is_urgent = 1 THEN 0
				WHEN status = 'open' THEN 1
				ELSE 2
			END ASC,
			created_at DESC,
			id DESC`

	rows, err := r.db.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, fmt.Errorf("query pets: %w", err)
	}
	defer func() { _ = rows.Close() }()

	needle := strings.ToLower(strings.TrimSpace(filter.Query))
	items := []model.Pet{}

	for rows.Next() {
		var p model.Pet
		var urgentInt int
		err := rows.Scan(
			&p.ID,
			&p.Name,
			&p.Species,
			&p.Age,
			&p.ShelterName,
			&p.Description,
			&p.PhotoURL,
			&p.GoalAmount,
			&p.CollectedAmount,
			&p.Status,
			&urgentInt,
			&p.CreatedAt,
		)
		if err != nil {
			return nil, fmt.Errorf("scan pet: %w", err)
		}
		p.IsUrgent = urgentInt == 1

		if needle != "" && !matchesPetQuery(p, needle) {
			continue
		}
		items = append(items, p)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate pets: %w", err)
	}

	return items, nil
}

// GetByID returns a pet by ID, or (nil, nil) if not found.
func (r *PetRepository) GetByID(ctx context.Context, q Querier, id int64) (*model.Pet, error) {
	if q == nil {
		q = r.db
	}
	var p model.Pet
	var urgentInt int
	err := q.QueryRowContext(
		ctx,
		`SELECT
			id, name, species, age, shelter_name, description, photo_url,
			goal_amount, collected_amount, status, is_urgent, created_at
		FROM pets
		WHERE id = ?`,
		id,
	).Scan(
		&p.ID,
		&p.Name,
		&p.Species,
		&p.Age,
		&p.ShelterName,
		&p.Description,
		&p.PhotoURL,
		&p.GoalAmount,
		&p.CollectedAmount,
		&p.Status,
		&urgentInt,
		&p.CreatedAt,
	)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("get pet %d: %w", id, err)
	}
	p.IsUrgent = urgentInt == 1
	return &p, nil
}

// Exists reports whether a pet with the given ID exists.
func (r *PetRepository) Exists(ctx context.Context, q Querier, id int64) (bool, error) {
	if q == nil {
		q = r.db
	}
	var exists int
	err := q.QueryRowContext(ctx, "SELECT 1 FROM pets WHERE id = ?", id).Scan(&exists)
	if errors.Is(err, sql.ErrNoRows) {
		return false, nil
	}
	if err != nil {
		return false, fmt.Errorf("check pet %d existence: %w", id, err)
	}
	return true, nil
}

// Create inserts a new pet with collected_amount=0 and status='open'.
func (r *PetRepository) Create(
	ctx context.Context,
	req model.CreatePetRequest,
	createdAt string,
) (model.Pet, error) {
	res, err := r.db.ExecContext(
		ctx,
		`INSERT INTO pets (
			name, species, age, shelter_name, description, photo_url,
			goal_amount, collected_amount, status, is_urgent, created_at
		) VALUES (?, ?, ?, ?, ?, ?, ?, 0, 'open', ?, ?)`,
		req.Name,
		req.Species,
		req.Age,
		req.ShelterName,
		req.Description,
		req.PhotoURL,
		req.GoalAmount,
		boolToInt(req.IsUrgent),
		createdAt,
	)
	if err != nil {
		return model.Pet{}, fmt.Errorf("insert pet: %w", err)
	}
	id, err := res.LastInsertId()
	if err != nil {
		return model.Pet{}, fmt.Errorf("last insert id for pet: %w", err)
	}

	return model.Pet{
		ID:              id,
		Name:            req.Name,
		Species:         req.Species,
		Age:             req.Age,
		ShelterName:     req.ShelterName,
		Description:     req.Description,
		PhotoURL:        req.PhotoURL,
		GoalAmount:      req.GoalAmount,
		CollectedAmount: 0,
		Status:          model.StatusOpen,
		IsUrgent:        req.IsUrgent,
		CreatedAt:       createdAt,
	}, nil
}

func matchesPetQuery(p model.Pet, needle string) bool {
	return strings.Contains(strings.ToLower(p.Name), needle) ||
		strings.Contains(strings.ToLower(p.Description), needle) ||
		strings.Contains(strings.ToLower(p.ShelterName), needle)
}

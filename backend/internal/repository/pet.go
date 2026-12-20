package repository

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"strings"

	"github.com/merse13/tbank/backend/internal/model"
)

// ErrPetHasDependencies is returned when attempting to delete a pet linked to donations or adoption requests.
var ErrPetHasDependencies = errors.New("pet has linked donations or adoption requests")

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

// ListAdmin returns pets matching optional filters together with operational counters for the admin panel.
func (r *PetRepository) ListAdmin(ctx context.Context, filter model.PetFilter) ([]model.AdminPetItem, error) {
	query := `
		SELECT
			p.id, p.name, p.species, p.age, p.shelter_name, p.description, p.photo_url,
			p.goal_amount, p.collected_amount, p.status, p.is_urgent, p.created_at,
			COALESCE((SELECT COUNT(*) FROM donations d WHERE d.pet_id = p.id), 0),
			COALESCE((SELECT SUM(e.amount) FROM expenses e WHERE e.pet_id = p.id), 0),
			COALESCE((SELECT COUNT(*) FROM adoption_requests a WHERE a.pet_id = p.id), 0),
			COALESCE((SELECT COUNT(*) FROM adoption_requests a WHERE a.pet_id = p.id AND a.status = 'new'), 0)
		FROM pets p`

	clauses := []string{}
	args := []any{}

	if filter.Species != "" {
		clauses = append(clauses, "p.species = ?")
		args = append(args, filter.Species)
	}
	if filter.Status != "" {
		clauses = append(clauses, "p.status = ?")
		args = append(args, filter.Status)
	}
	if filter.Urgent != nil {
		clauses = append(clauses, "p.is_urgent = ?")
		args = append(args, boolToInt(*filter.Urgent))
	}

	if len(clauses) > 0 {
		query += " WHERE " + strings.Join(clauses, " AND ")
	}
	query += `
		ORDER BY
			CASE
				WHEN p.status = 'open' AND p.is_urgent = 1 THEN 0
				WHEN p.status = 'open' THEN 1
				ELSE 2
			END ASC,
			p.created_at DESC,
			p.id DESC`

	rows, err := r.db.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, fmt.Errorf("query admin pets: %w", err)
	}
	defer func() { _ = rows.Close() }()

	needle := strings.ToLower(strings.TrimSpace(filter.Query))
	items := []model.AdminPetItem{}

	for rows.Next() {
		var item model.AdminPetItem
		var urgentInt int
		err := rows.Scan(
			&item.ID,
			&item.Name,
			&item.Species,
			&item.Age,
			&item.ShelterName,
			&item.Description,
			&item.PhotoURL,
			&item.GoalAmount,
			&item.CollectedAmount,
			&item.Status,
			&urgentInt,
			&item.CreatedAt,
			&item.DonationsCount,
			&item.ExpensesTotal,
			&item.AdoptionRequestsCount,
			&item.AdoptionNewCount,
		)
		if err != nil {
			return nil, fmt.Errorf("scan admin pet: %w", err)
		}
		item.IsUrgent = urgentInt == 1

		if needle != "" && !matchesPetQuery(item.Pet, needle) {
			continue
		}
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate admin pets: %w", err)
	}

	return items, nil
}

// Update persists updated editable fields for an existing pet and returns the updated record.
func (r *PetRepository) Update(ctx context.Context, pet model.Pet) (model.Pet, error) {
	res, err := r.db.ExecContext(
		ctx,
		`UPDATE pets
		SET name = ?, species = ?, age = ?, shelter_name = ?, description = ?,
		    photo_url = ?, goal_amount = ?, status = ?, is_urgent = ?
		WHERE id = ?`,
		pet.Name,
		pet.Species,
		pet.Age,
		pet.ShelterName,
		pet.Description,
		pet.PhotoURL,
		pet.GoalAmount,
		pet.Status,
		boolToInt(pet.IsUrgent),
		pet.ID,
	)
	if err != nil {
		return model.Pet{}, fmt.Errorf("update pet %d: %w", pet.ID, err)
	}
	affected, err := res.RowsAffected()
	if err != nil {
		return model.Pet{}, fmt.Errorf("rows affected for pet %d update: %w", pet.ID, err)
	}
	if affected == 0 {
		return model.Pet{}, ErrPetNotFound
	}
	return pet, nil
}

// DeleteAtomic removes a pet if it has no donations or adoption requests.
// Expenses linked to the pet are preserved with pet_id set to NULL (ON DELETE SET NULL).
func (r *PetRepository) DeleteAtomic(
	ctx context.Context,
	id int64,
	summary *SummaryRepository,
) (model.Summary, error) {
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return model.Summary{}, fmt.Errorf("begin delete pet tx: %w", err)
	}
	defer func() { _ = tx.Rollback() }()

	exists, err := r.Exists(ctx, tx, id)
	if err != nil {
		return model.Summary{}, err
	}
	if !exists {
		return model.Summary{}, ErrPetNotFound
	}

	var donationsCount, adoptionsCount int64
	if err := tx.QueryRowContext(ctx, "SELECT COUNT(*) FROM donations WHERE pet_id = ?", id).Scan(&donationsCount); err != nil {
		return model.Summary{}, fmt.Errorf("count donations for pet %d: %w", id, err)
	}
	if err := tx.QueryRowContext(ctx, "SELECT COUNT(*) FROM adoption_requests WHERE pet_id = ?", id).Scan(&adoptionsCount); err != nil {
		return model.Summary{}, fmt.Errorf("count adoptions for pet %d: %w", id, err)
	}
	if donationsCount > 0 || adoptionsCount > 0 {
		return model.Summary{}, ErrPetHasDependencies
	}

	if _, err := tx.ExecContext(ctx, "DELETE FROM pets WHERE id = ?", id); err != nil {
		return model.Summary{}, fmt.Errorf("delete pet %d: %w", id, err)
	}

	updatedSummary, err := summary.Get(ctx, tx)
	if err != nil {
		return model.Summary{}, err
	}

	if err := tx.Commit(); err != nil {
		return model.Summary{}, fmt.Errorf("commit delete pet tx: %w", err)
	}
	return updatedSummary, nil
}

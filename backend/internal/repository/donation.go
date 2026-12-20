package repository

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"strings"

	"github.com/merse13/tbank/backend/internal/model"
)

// ErrPetNotFound is returned when a donation references a nonexistent pet.
var ErrPetNotFound = errors.New("pet not found")

// ErrPetClosed is returned when a donation targets an already closed fundraiser.
var ErrPetClosed = errors.New("fundraiser is already closed")

// ErrDonationNotFound is returned when a donation ID does not exist.
var ErrDonationNotFound = errors.New("donation not found")

// DonationRepository handles donation queries and atomic donation transactions.
type DonationRepository struct {
	db      *sql.DB
	pets    *PetRepository
	summary *SummaryRepository
}

// NewDonationRepository constructs a DonationRepository.
func NewDonationRepository(
	db *sql.DB,
	pets *PetRepository,
	summary *SummaryRepository,
) *DonationRepository {
	return &DonationRepository{
		db:      db,
		pets:    pets,
		summary: summary,
	}
}

// DonationResult contains the consistent snapshot returned after creating a donation.
type DonationResult struct {
	Donation model.Donation
	Pet      model.Pet
	Summary  model.Summary
}

// CreateAtomic verifies the pet is open, inserts the donation, increments collected_amount,
// auto-closes the fundraiser when goal_amount is reached, and computes summary in one transaction.
func (r *DonationRepository) CreateAtomic(
	ctx context.Context,
	req model.CreateDonationRequest,
	createdAt string,
) (DonationResult, error) {
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return DonationResult{}, fmt.Errorf("begin donation tx: %w", err)
	}
	defer func() { _ = tx.Rollback() }()

	var status string
	var goalAmount int64
	var collectedAmount int64
	err = tx.QueryRowContext(
		ctx,
		"SELECT status, goal_amount, collected_amount FROM pets WHERE id = ?",
		req.PetID,
	).Scan(&status, &goalAmount, &collectedAmount)
	if errors.Is(err, sql.ErrNoRows) {
		return DonationResult{}, ErrPetNotFound
	}
	if err != nil {
		return DonationResult{}, fmt.Errorf("select pet %d for donation: %w", req.PetID, err)
	}
	if status == model.StatusClosed {
		return DonationResult{}, ErrPetClosed
	}

	res, err := tx.ExecContext(
		ctx,
		`INSERT INTO donations (
			pet_id, donor_name, is_anonymous, amount, purpose, message, created_at
		) VALUES (?, ?, ?, ?, ?, ?, ?)`,
		req.PetID,
		req.DonorName,
		boolToInt(req.IsAnonymous),
		req.Amount,
		req.Purpose,
		req.Message,
		createdAt,
	)
	if err != nil {
		return DonationResult{}, fmt.Errorf("insert donation: %w", err)
	}
	donationID, err := res.LastInsertId()
	if err != nil {
		return DonationResult{}, fmt.Errorf("last insert id for donation: %w", err)
	}

	_, err = tx.ExecContext(
		ctx,
		`UPDATE pets
		SET collected_amount = collected_amount + ?,
			status = CASE
				WHEN collected_amount + ? >= goal_amount THEN 'closed'
				ELSE status
			END
		WHERE id = ?`,
		req.Amount,
		req.Amount,
		req.PetID,
	)
	if err != nil {
		return DonationResult{}, fmt.Errorf("update pet collected amount: %w", err)
	}

	updatedPet, err := r.pets.GetByID(ctx, tx, req.PetID)
	if err != nil {
		return DonationResult{}, err
	}
	if updatedPet == nil {
		return DonationResult{}, ErrPetNotFound
	}

	summary, err := r.summary.Get(ctx, tx)
	if err != nil {
		return DonationResult{}, err
	}

	if err := tx.Commit(); err != nil {
		return DonationResult{}, fmt.Errorf("commit donation tx: %w", err)
	}

	return DonationResult{
		Donation: model.Donation{
			ID:          donationID,
			PetID:       req.PetID,
			DonorName:   req.DonorName,
			IsAnonymous: req.IsAnonymous,
			Amount:      req.Amount,
			Purpose:     req.Purpose,
			Message:     req.Message,
			CreatedAt:   createdAt,
		},
		Pet:     *updatedPet,
		Summary: summary,
	}, nil
}

// ListByPet returns all donations for a single pet, newest first.
func (r *DonationRepository) ListByPet(ctx context.Context, petID int64) ([]model.Donation, error) {
	rows, err := r.db.QueryContext(
		ctx,
		`SELECT id, pet_id, donor_name, is_anonymous, amount, purpose, message, created_at
		FROM donations
		WHERE pet_id = ?
		ORDER BY created_at DESC, id DESC`,
		petID,
	)
	if err != nil {
		return nil, fmt.Errorf("query donations for pet %d: %w", petID, err)
	}
	defer func() { _ = rows.Close() }()

	items := []model.Donation{}
	for rows.Next() {
		var d model.Donation
		var anonInt int
		if err := rows.Scan(
			&d.ID,
			&d.PetID,
			&d.DonorName,
			&anonInt,
			&d.Amount,
			&d.Purpose,
			&d.Message,
			&d.CreatedAt,
		); err != nil {
			return nil, fmt.Errorf("scan donation: %w", err)
		}
		d.IsAnonymous = anonInt == 1
		items = append(items, d)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate donations: %w", err)
	}
	return items, nil
}

// ListWithPet returns recent donations joined with pet names.
func (r *DonationRepository) ListWithPet(
	ctx context.Context,
	limit int,
	petID *int64,
) ([]model.DonationWithPet, error) {
	query := `
		SELECT
			d.id, d.pet_id, d.donor_name, d.is_anonymous,
			d.amount, d.purpose, d.message, d.created_at, p.name
		FROM donations d
		JOIN pets p ON p.id = d.pet_id`

	args := []any{}
	if petID != nil {
		query += " WHERE d.pet_id = ?"
		args = append(args, *petID)
	}
	query += " ORDER BY d.created_at DESC, d.id DESC LIMIT ?"
	args = append(args, limit)

	rows, err := r.db.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, fmt.Errorf("query donations feed: %w", err)
	}
	defer func() { _ = rows.Close() }()

	items := []model.DonationWithPet{}
	for rows.Next() {
		var item model.DonationWithPet
		var anonInt int
		if err := rows.Scan(
			&item.ID,
			&item.PetID,
			&item.DonorName,
			&anonInt,
			&item.Amount,
			&item.Purpose,
			&item.Message,
			&item.CreatedAt,
			&item.PetName,
		); err != nil {
			return nil, fmt.Errorf("scan donation feed row: %w", err)
		}
		item.IsAnonymous = anonInt == 1
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate donations feed: %w", err)
	}
	return items, nil
}

// DeleteDonationResult contains the updated pet and global summary after deleting a donation.
type DeleteDonationResult struct {
	Pet     model.Pet
	Summary model.Summary
}

// ListAdminWithPet returns paginated donations joined with pet names and the total matching count.
// Case-insensitive search for query is applied in Go so Cyrillic case-folding works reliably.
func (r *DonationRepository) ListAdminWithPet(
	ctx context.Context,
	limit, offset int,
	petID *int64,
	search string,
) ([]model.DonationWithPet, int64, error) {
	where := ""
	filterArgs := []any{}
	if petID != nil {
		where = " WHERE d.pet_id = ?"
		filterArgs = append(filterArgs, *petID)
	}

	needle := strings.ToLower(strings.TrimSpace(search))
	if needle == "" {
		var total int64
		if err := r.db.QueryRowContext(ctx, "SELECT COUNT(*) FROM donations d"+where, filterArgs...).Scan(&total); err != nil {
			return nil, 0, fmt.Errorf("count donations: %w", err)
		}

		query := `
			SELECT
				d.id, d.pet_id, d.donor_name, d.is_anonymous,
				d.amount, d.purpose, d.message, d.created_at, p.name
			FROM donations d
			JOIN pets p ON p.id = d.pet_id` + where + " ORDER BY d.created_at DESC, d.id DESC LIMIT ? OFFSET ?"

		args := append(append([]any{}, filterArgs...), limit, offset)
		items, err := r.queryAdminDonations(ctx, query, args...)
		if err != nil {
			return nil, 0, err
		}
		return items, total, nil
	}

	query := `
		SELECT
			d.id, d.pet_id, d.donor_name, d.is_anonymous,
			d.amount, d.purpose, d.message, d.created_at, p.name
		FROM donations d
		JOIN pets p ON p.id = d.pet_id` + where + " ORDER BY d.created_at DESC, d.id DESC"

	allItems, err := r.queryAdminDonations(ctx, query, filterArgs...)
	if err != nil {
		return nil, 0, err
	}

	matched := make([]model.DonationWithPet, 0, len(allItems))
	for _, item := range allItems {
		if matchesDonationQuery(item, needle) {
			matched = append(matched, item)
		}
	}

	total := int64(len(matched))
	if offset >= len(matched) {
		return []model.DonationWithPet{}, total, nil
	}
	end := min(offset+limit, len(matched))
	return matched[offset:end], total, nil
}

func (r *DonationRepository) queryAdminDonations(
	ctx context.Context,
	query string,
	args ...any,
) ([]model.DonationWithPet, error) {
	rows, err := r.db.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, fmt.Errorf("query admin donations: %w", err)
	}
	defer func() { _ = rows.Close() }()

	items := []model.DonationWithPet{}
	for rows.Next() {
		var item model.DonationWithPet
		var anonInt int
		if err := rows.Scan(
			&item.ID,
			&item.PetID,
			&item.DonorName,
			&anonInt,
			&item.Amount,
			&item.Purpose,
			&item.Message,
			&item.CreatedAt,
			&item.PetName,
		); err != nil {
			return nil, fmt.Errorf("scan admin donation row: %w", err)
		}
		item.IsAnonymous = anonInt == 1
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate admin donations: %w", err)
	}
	return items, nil
}

func matchesDonationQuery(item model.DonationWithPet, needle string) bool {
	return strings.Contains(strings.ToLower(item.PetName), needle) ||
		strings.Contains(strings.ToLower(item.DonorName), needle) ||
		strings.Contains(strings.ToLower(item.Purpose), needle) ||
		strings.Contains(strings.ToLower(item.Message), needle)
}

// DeleteAtomic removes a donation, decrements pets.collected_amount, reopens the fundraiser
// if it had been closed and falls below goal_amount, and returns updated pet and summary.
func (r *DonationRepository) DeleteAtomic(ctx context.Context, id int64) (DeleteDonationResult, error) {
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return DeleteDonationResult{}, fmt.Errorf("begin delete donation tx: %w", err)
	}
	defer func() { _ = tx.Rollback() }()

	var petID, amount int64
	err = tx.QueryRowContext(
		ctx,
		"SELECT pet_id, amount FROM donations WHERE id = ?",
		id,
	).Scan(&petID, &amount)
	if errors.Is(err, sql.ErrNoRows) {
		return DeleteDonationResult{}, ErrDonationNotFound
	}
	if err != nil {
		return DeleteDonationResult{}, fmt.Errorf("select donation %d for delete: %w", id, err)
	}

	if _, err := tx.ExecContext(ctx, "DELETE FROM donations WHERE id = ?", id); err != nil {
		return DeleteDonationResult{}, fmt.Errorf("delete donation %d: %w", id, err)
	}

	if _, err := tx.ExecContext(
		ctx,
		`UPDATE pets
		SET collected_amount = MAX(0, collected_amount - ?),
			status = CASE
				WHEN status = 'closed' AND MAX(0, collected_amount - ?) < goal_amount THEN 'open'
				ELSE status
			END
		WHERE id = ?`,
		amount,
		amount,
		petID,
	); err != nil {
		return DeleteDonationResult{}, fmt.Errorf("decrement pet %d collected amount: %w", petID, err)
	}

	updatedPet, err := r.pets.GetByID(ctx, tx, petID)
	if err != nil {
		return DeleteDonationResult{}, err
	}
	if updatedPet == nil {
		return DeleteDonationResult{}, ErrPetNotFound
	}

	summary, err := r.summary.Get(ctx, tx)
	if err != nil {
		return DeleteDonationResult{}, err
	}

	if err := tx.Commit(); err != nil {
		return DeleteDonationResult{}, fmt.Errorf("commit delete donation tx: %w", err)
	}

	return DeleteDonationResult{
		Pet:     *updatedPet,
		Summary: summary,
	}, nil
}

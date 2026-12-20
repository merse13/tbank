package service

import (
	"context"
	"errors"
	"strings"

	"github.com/merse13/tbank/backend/internal/model"
	"github.com/merse13/tbank/backend/internal/repository"
)

// ExpenseService implements validation and business rules for expenses.
type ExpenseService struct {
	expenses *repository.ExpenseRepository
}

// NewExpenseService constructs an ExpenseService.
func NewExpenseService(expenses *repository.ExpenseRepository) *ExpenseService {
	return &ExpenseService{expenses: expenses}
}

// List validates filters and returns matching expenses.
func (s *ExpenseService) List(
	ctx context.Context,
	category string,
	petID *int64,
) ([]model.ExpenseWithPet, error) {
	category = strings.TrimSpace(category)
	if category != "" && !isValidCategory(category) {
		return nil, validationError("category must be one of: food, medical, shelter, sterilization, other")
	}
	if petID != nil && *petID <= 0 {
		return nil, validationError("pet_id must be a positive integer")
	}
	return s.expenses.ListWithPet(ctx, category, petID)
}

// Create validates input and persists a new charity expense.
func (s *ExpenseService) Create(
	ctx context.Context,
	req model.CreateExpenseRequest,
) (repository.ExpenseResult, error) {
	if req.PetID != nil && *req.PetID <= 0 {
		return repository.ExpenseResult{}, validationError("pet_id must be a positive integer")
	}

	req.Category = strings.TrimSpace(req.Category)
	if !isValidCategory(req.Category) {
		return repository.ExpenseResult{}, validationError(
			"category must be one of: food, medical, shelter, sterilization, other",
		)
	}

	req.Title = strings.TrimSpace(req.Title)
	if err := validateRuneLength("title", req.Title, 3, 150); err != nil {
		return repository.ExpenseResult{}, err
	}

	if req.Amount < 1 || req.Amount > 1_000_000 {
		return repository.ExpenseResult{}, validationError("Expense amount must be between 1 and 1000000")
	}

	req.ReceiptURL = strings.TrimSpace(req.ReceiptURL)
	if req.ReceiptURL != "" {
		validatedURL, err := validateMediaURL("receipt_url", req.ReceiptURL)
		if err != nil {
			return repository.ExpenseResult{}, err
		}
		req.ReceiptURL = validatedURL
	}

	spentAt, err := validateDateYYYYMMDD("spent_at", req.SpentAt)
	if err != nil {
		return repository.ExpenseResult{}, err
	}
	req.SpentAt = spentAt

	result, err := s.expenses.Create(ctx, req, nowRFC3339UTC())
	if errors.Is(err, repository.ErrPetNotFound) {
		return repository.ExpenseResult{}, notFoundError("Pet not found")
	}
	if err != nil {
		return repository.ExpenseResult{}, err
	}
	return result, nil
}

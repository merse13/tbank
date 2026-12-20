package service

import (
	"context"
	"strings"

	"github.com/merse13/tbank/backend/internal/model"
	"github.com/merse13/tbank/backend/internal/repository"
)

// PetDetail bundles a pet with its linked donations, expenses, and adoption request count.
// Applicant PII is never exposed on this public endpoint.
type PetDetail struct {
	Pet                   model.Pet        `json:"pet"`
	Donations             []model.Donation `json:"donations"`
	Expenses              []model.Expense  `json:"expenses"`
	AdoptionRequestsCount int64            `json:"adoption_requests_count"`
}

// PetService implements validation and business rules for pets.
type PetService struct {
	pets      *repository.PetRepository
	donations *repository.DonationRepository
	expenses  *repository.ExpenseRepository
	adoptions *repository.AdoptionRepository
}

// NewPetService constructs a PetService.
func NewPetService(
	pets *repository.PetRepository,
	donations *repository.DonationRepository,
	expenses *repository.ExpenseRepository,
	adoptions *repository.AdoptionRepository,
) *PetService {
	return &PetService{
		pets:      pets,
		donations: donations,
		expenses:  expenses,
		adoptions: adoptions,
	}
}

// List validates query filters and returns matching pets.
func (s *PetService) List(ctx context.Context, filter model.PetFilter) ([]model.Pet, error) {
	filter.Species = strings.TrimSpace(filter.Species)
	filter.Status = strings.TrimSpace(filter.Status)
	filter.Query = strings.TrimSpace(filter.Query)

	if filter.Species != "" && !isValidSpecies(filter.Species) {
		return nil, validationError("species must be one of: cat, dog, other")
	}
	if filter.Status != "" && !isValidStatus(filter.Status) {
		return nil, validationError("status must be one of: open, closed")
	}

	return s.pets.List(ctx, filter)
}

// GetDetail fetches a single pet with its linked donations and expenses.
func (s *PetService) GetDetail(ctx context.Context, id int64) (PetDetail, error) {
	pet, err := s.pets.GetByID(ctx, nil, id)
	if err != nil {
		return PetDetail{}, err
	}
	if pet == nil {
		return PetDetail{}, notFoundError("Pet not found")
	}

	donations, err := s.donations.ListByPet(ctx, id)
	if err != nil {
		return PetDetail{}, err
	}
	expenses, err := s.expenses.ListByPet(ctx, id)
	if err != nil {
		return PetDetail{}, err
	}
	adoptionCount, err := s.adoptions.CountByPet(ctx, nil, id)
	if err != nil {
		return PetDetail{}, err
	}

	return PetDetail{
		Pet:                   *pet,
		Donations:             donations,
		Expenses:              expenses,
		AdoptionRequestsCount: adoptionCount,
	}, nil
}

// Create validates input and persists a new pet fundraising card.
func (s *PetService) Create(ctx context.Context, req model.CreatePetRequest) (model.Pet, error) {
	req.Name = strings.TrimSpace(req.Name)
	req.Species = strings.TrimSpace(req.Species)
	req.Age = strings.TrimSpace(req.Age)
	req.ShelterName = strings.TrimSpace(req.ShelterName)
	req.Description = strings.TrimSpace(req.Description)

	if err := validateRuneLength("name", req.Name, 2, 80); err != nil {
		return model.Pet{}, err
	}
	if !isValidSpecies(req.Species) {
		return model.Pet{}, validationError("species must be one of: cat, dog, other")
	}
	if err := validateRuneLength("age", req.Age, 1, 40); err != nil {
		return model.Pet{}, err
	}
	if err := validateRuneLength("shelter_name", req.ShelterName, 2, 80); err != nil {
		return model.Pet{}, err
	}
	if err := validateRuneLength("description", req.Description, 10, 2000); err != nil {
		return model.Pet{}, err
	}

	photoURL, err := validateMediaURL("photo_url", req.PhotoURL)
	if err != nil {
		return model.Pet{}, err
	}
	req.PhotoURL = photoURL

	if req.GoalAmount < 10 || req.GoalAmount > 1_000_000 {
		return model.Pet{}, validationError("goal_amount must be between 10 and 1000000")
	}

	return s.pets.Create(ctx, req, nowRFC3339UTC())
}

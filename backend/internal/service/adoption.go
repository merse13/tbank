package service

import (
	"context"
	"errors"
	"strings"

	"github.com/merse13/tbank/backend/internal/model"
	"github.com/merse13/tbank/backend/internal/repository"
)

// AdoptionService implements validation and business rules for adoption requests.
type AdoptionService struct {
	adoptions *repository.AdoptionRepository
}

// NewAdoptionService constructs an AdoptionService.
func NewAdoptionService(adoptions *repository.AdoptionRepository) *AdoptionService {
	return &AdoptionService{adoptions: adoptions}
}

// Create validates and persists a new adoption interest request for a pet.
func (s *AdoptionService) Create(
	ctx context.Context,
	petID int64,
	req model.CreateAdoptionRequest,
) (repository.AdoptionResult, error) {
	if petID <= 0 {
		return repository.AdoptionResult{}, validationError("id must be a positive integer")
	}

	req.ApplicantName = strings.TrimSpace(req.ApplicantName)
	if err := validateRuneLength("applicant_name", req.ApplicantName, 1, 60); err != nil {
		return repository.AdoptionResult{}, err
	}

	req.Contact = strings.TrimSpace(req.Contact)
	if err := validateRuneLength("contact", req.Contact, 3, 120); err != nil {
		return repository.AdoptionResult{}, err
	}

	req.Message = strings.TrimSpace(req.Message)
	if err := validateMaxRuneLength("message", req.Message, 300); err != nil {
		return repository.AdoptionResult{}, err
	}

	result, err := s.adoptions.CreateAtomic(ctx, petID, req, nowRFC3339UTC())
	if errors.Is(err, repository.ErrPetNotFound) {
		return repository.AdoptionResult{}, notFoundError("Pet not found")
	}
	if err != nil {
		return repository.AdoptionResult{}, err
	}
	return result, nil
}

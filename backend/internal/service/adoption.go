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

// List validates filters and returns adoption requests with pet names for the admin queue.
func (s *AdoptionService) List(
	ctx context.Context,
	filter model.AdoptionFilter,
) ([]model.AdoptionRequestWithPet, error) {
	filter.Status = strings.TrimSpace(filter.Status)
	filter.Query = strings.TrimSpace(filter.Query)

	if filter.Status != "" && !isValidAdoptionStatus(filter.Status) {
		return nil, validationError("status must be one of: new, in_review, approved, rejected")
	}
	if filter.PetID != nil && *filter.PetID <= 0 {
		return nil, validationError("pet_id must be a positive integer")
	}
	return s.adoptions.ListWithPet(ctx, filter)
}

// Update validates and applies a partial update to an adoption request's workflow status or admin note.
func (s *AdoptionService) Update(
	ctx context.Context,
	id int64,
	req model.UpdateAdoptionRequest,
) (model.AdoptionRequestWithPet, error) {
	if req.Status == nil && req.AdminNote == nil {
		return model.AdoptionRequestWithPet{}, validationError("at least one of status or admin_note must be provided")
	}

	existing, err := s.adoptions.GetWithPetByID(ctx, nil, id)
	if err != nil {
		return model.AdoptionRequestWithPet{}, err
	}
	if existing == nil {
		return model.AdoptionRequestWithPet{}, notFoundError("Adoption request not found")
	}

	status := existing.Status
	if req.Status != nil {
		status = strings.TrimSpace(*req.Status)
		if !isValidAdoptionStatus(status) {
			return model.AdoptionRequestWithPet{}, validationError(
				"status must be one of: new, in_review, approved, rejected",
			)
		}
	}

	adminNote := existing.AdminNote
	if req.AdminNote != nil {
		adminNote = strings.TrimSpace(*req.AdminNote)
		if err := validateMaxRuneLength("admin_note", adminNote, 500); err != nil {
			return model.AdoptionRequestWithPet{}, err
		}
	}

	updated, err := s.adoptions.Update(ctx, id, status, adminNote, nowRFC3339UTC())
	if errors.Is(err, repository.ErrAdoptionRequestNotFound) {
		return model.AdoptionRequestWithPet{}, notFoundError("Adoption request not found")
	}
	return updated, err
}

// Delete removes an adoption request by ID.
func (s *AdoptionService) Delete(ctx context.Context, id int64) error {
	err := s.adoptions.Delete(ctx, id)
	if errors.Is(err, repository.ErrAdoptionRequestNotFound) {
		return notFoundError("Adoption request not found")
	}
	return err
}

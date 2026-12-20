package service

import (
	"context"
	"errors"
	"strings"

	"github.com/merse13/tbank/backend/internal/model"
	"github.com/merse13/tbank/backend/internal/repository"
)

const (
	defaultDonationsLimit = 20
	maxDonationsLimit     = 100
)

// DonationService implements validation and business rules for donations.
type DonationService struct {
	donations *repository.DonationRepository
}

// NewDonationService constructs a DonationService.
func NewDonationService(donations *repository.DonationRepository) *DonationService {
	return &DonationService{donations: donations}
}

// Create validates and atomically processes a donation.
func (s *DonationService) Create(
	ctx context.Context,
	req model.CreateDonationRequest,
) (repository.DonationResult, error) {
	if req.PetID <= 0 {
		return repository.DonationResult{}, validationError("pet_id must be a positive integer")
	}
	if req.Amount < 1 || req.Amount > 100_000 {
		return repository.DonationResult{}, validationError("Donation amount must be between 1 and 100000")
	}

	if req.IsAnonymous {
		req.DonorName = model.AnonymousDonorName
	} else {
		req.DonorName = strings.TrimSpace(req.DonorName)
		if err := validateRuneLength("donor_name", req.DonorName, 1, 60); err != nil {
			return repository.DonationResult{}, err
		}
	}

	req.Purpose = strings.TrimSpace(req.Purpose)
	if err := validateMaxRuneLength("purpose", req.Purpose, 80); err != nil {
		return repository.DonationResult{}, err
	}

	req.Message = strings.TrimSpace(req.Message)
	if err := validateMaxRuneLength("message", req.Message, 300); err != nil {
		return repository.DonationResult{}, err
	}

	result, err := s.donations.CreateAtomic(ctx, req, nowRFC3339UTC())
	if errors.Is(err, repository.ErrPetNotFound) {
		return repository.DonationResult{}, notFoundError("Pet not found")
	}
	if errors.Is(err, repository.ErrPetClosed) {
		return repository.DonationResult{}, validationError("Fundraiser is already closed")
	}
	if err != nil {
		return repository.DonationResult{}, err
	}
	return result, nil
}

// List validates pagination/filter arguments and returns recent donations.
func (s *DonationService) List(
	ctx context.Context,
	limit int,
	petID *int64,
) ([]model.DonationWithPet, error) {
	if limit == 0 {
		limit = defaultDonationsLimit
	}
	if limit < 1 || limit > maxDonationsLimit {
		return nil, validationError("limit must be between 1 and 100")
	}
	if petID != nil && *petID <= 0 {
		return nil, validationError("pet_id must be a positive integer")
	}
	return s.donations.ListWithPet(ctx, limit, petID)
}

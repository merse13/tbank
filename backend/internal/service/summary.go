package service

import (
	"context"

	"github.com/merse13/tbank/backend/internal/model"
	"github.com/merse13/tbank/backend/internal/repository"
)

// SummaryService exposes live aggregated transparency metrics.
type SummaryService struct {
	summary *repository.SummaryRepository
}

// NewSummaryService constructs a SummaryService.
func NewSummaryService(summary *repository.SummaryRepository) *SummaryService {
	return &SummaryService{summary: summary}
}

// Get returns live fundraising and expense totals.
func (s *SummaryService) Get(ctx context.Context) (model.Summary, error) {
	return s.summary.Get(ctx, nil)
}

// GetAdminOverview returns public summary metrics plus admin operational counters.
func (s *SummaryService) GetAdminOverview(ctx context.Context) (model.AdminOverview, error) {
	return s.summary.GetAdminOverview(ctx)
}

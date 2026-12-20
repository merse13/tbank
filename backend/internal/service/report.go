package service

import (
	"context"

	"github.com/merse13/tbank/backend/internal/model"
	"github.com/merse13/tbank/backend/internal/repository"
)

// ReportService builds chronological financial ledger rows for export.
type ReportService struct {
	reports *repository.ReportRepository
}

// NewReportService constructs a ReportService.
func NewReportService(reports *repository.ReportRepository) *ReportService {
	return &ReportService{reports: reports}
}

// ListLedgerRows returns unified donations and expenses for CSV export.
func (s *ReportService) ListLedgerRows(ctx context.Context) ([]model.LedgerRow, error) {
	return s.reports.ListLedgerRows(ctx)
}

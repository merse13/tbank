package handler

import (
	"encoding/csv"
	"log/slog"
	"net/http"
	"strconv"
	"strings"

	"github.com/merse13/tbank/backend/internal/service"
)

type reportHandler struct {
	service *service.ReportService
}

func (h *reportHandler) exportCSV(w http.ResponseWriter, r *http.Request) {
	rows, err := h.service.ListLedgerRows(r.Context())
	if err != nil {
		writeServiceError(w, err)
		return
	}

	w.Header().Set("Content-Type", "text/csv; charset=utf-8")
	w.Header().Set("Content-Disposition", `attachment; filename="daylapu-report.csv"`)
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.WriteHeader(http.StatusOK)

	// UTF-8 BOM so Microsoft Excel renders Cyrillic cleanly.
	if _, err := w.Write([]byte{0xEF, 0xBB, 0xBF}); err != nil {
		slog.Error("failed writing csv bom", "error", err)
		return
	}

	writer := csv.NewWriter(w)
	header := []string{
		"type",
		"date",
		"pet_name",
		"category_or_purpose",
		"title_or_donor",
		"amount_byn",
	}
	if err := writer.Write(header); err != nil {
		slog.Error("failed writing csv header", "error", err)
		return
	}

	for _, row := range rows {
		record := []string{
			row.Type,
			row.Date,
			sanitizeCSVCell(row.PetName),
			sanitizeCSVCell(row.CategoryOrPurpose),
			sanitizeCSVCell(row.TitleOrDonor),
			strconv.FormatInt(row.AmountBYN, 10),
		}
		if err := writer.Write(record); err != nil {
			slog.Error("failed writing csv row", "error", err)
			return
		}
	}

	writer.Flush()
	if err := writer.Error(); err != nil {
		slog.Error("failed flushing csv writer", "error", err)
	}
}

// sanitizeCSVCell neutralizes spreadsheet formula injection in text columns.
func sanitizeCSVCell(value string) string {
	if value == "" {
		return value
	}
	if strings.ContainsRune("=+-@\t\r", rune(value[0])) {
		return "'" + value
	}
	return value
}

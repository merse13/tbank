package handler

import (
	"net/http"

	"github.com/merse13/tbank/backend/internal/service"
)

type summaryHandler struct {
	service *service.SummaryService
}

func (h *summaryHandler) get(w http.ResponseWriter, r *http.Request) {
	summary, err := h.service.Get(r.Context())
	if err != nil {
		writeServiceError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, summary)
}

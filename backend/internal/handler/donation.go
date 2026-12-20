package handler

import (
	"net/http"
	"strconv"
	"strings"

	"github.com/merse13/tbank/backend/internal/model"
	"github.com/merse13/tbank/backend/internal/service"
)

type donationHandler struct {
	service *service.DonationService
}

func (h *donationHandler) create(w http.ResponseWriter, r *http.Request) {
	var req model.CreateDonationRequest
	if !decodeJSON(w, r, &req) {
		return
	}

	result, err := h.service.Create(r.Context(), req)
	if err != nil {
		writeServiceError(w, err)
		return
	}

	writeJSON(w, http.StatusCreated, map[string]any{
		"donation": result.Donation,
		"pet":      result.Pet,
		"summary":  result.Summary,
	})
}

func (h *donationHandler) list(w http.ResponseWriter, r *http.Request) {
	query := r.URL.Query()

	limit := 0
	if rawLimit := strings.TrimSpace(query.Get("limit")); rawLimit != "" {
		parsed, err := strconv.Atoi(rawLimit)
		if err != nil || parsed < 1 {
			writeError(w, http.StatusBadRequest, model.ErrCodeValidation, "limit must be a positive integer between 1 and 100")
			return
		}
		limit = parsed
	}

	petID, ok := parseOptionalPositiveInt64(strings.TrimSpace(query.Get("pet_id")))
	if !ok {
		writeError(w, http.StatusBadRequest, model.ErrCodeValidation, "pet_id must be a positive integer")
		return
	}

	items, err := h.service.List(r.Context(), limit, petID)
	if err != nil {
		writeServiceError(w, err)
		return
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"items": items,
	})
}

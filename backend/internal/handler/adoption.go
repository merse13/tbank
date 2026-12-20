package handler

import (
	"net/http"

	"github.com/merse13/tbank/backend/internal/model"
	"github.com/merse13/tbank/backend/internal/service"
)

type adoptionHandler struct {
	service *service.AdoptionService
}

func (h *adoptionHandler) create(w http.ResponseWriter, r *http.Request) {
	petID, ok := parsePositiveID(r.PathValue("id"))
	if !ok {
		writeError(w, http.StatusBadRequest, model.ErrCodeValidation, "id must be a positive integer")
		return
	}

	var req model.CreateAdoptionRequest
	if !decodeJSON(w, r, &req) {
		return
	}

	result, err := h.service.Create(r.Context(), petID, req)
	if err != nil {
		writeServiceError(w, err)
		return
	}

	writeJSON(w, http.StatusCreated, map[string]any{
		"request":                 result.Request,
		"adoption_requests_count": result.AdoptionRequestsCount,
	})
}

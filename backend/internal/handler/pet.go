package handler

import (
	"net/http"
	"strings"

	"github.com/merse13/tbank/backend/internal/model"
	"github.com/merse13/tbank/backend/internal/service"
)

type petHandler struct {
	service *service.PetService
}

func parsePetFilter(r *http.Request) (model.PetFilter, string, bool) {
	query := r.URL.Query()
	filter := model.PetFilter{
		Species: query.Get("species"),
		Status:  query.Get("status"),
		Query:   query.Get("q"),
	}

	urgentRaw := strings.TrimSpace(query.Get("urgent"))
	if urgentRaw != "" {
		switch urgentRaw {
		case "true":
			v := true
			filter.Urgent = &v
		case "false":
			v := false
			filter.Urgent = &v
		default:
			return model.PetFilter{}, "urgent must be true or false", false
		}
	}
	return filter, "", true
}

func (h *petHandler) list(w http.ResponseWriter, r *http.Request) {
	filter, errMsg, ok := parsePetFilter(r)
	if !ok {
		writeError(w, http.StatusBadRequest, model.ErrCodeValidation, errMsg)
		return
	}

	items, err := h.service.List(r.Context(), filter)
	if err != nil {
		writeServiceError(w, err)
		return
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"items": items,
		"total": len(items),
	})
}

func (h *petHandler) getByID(w http.ResponseWriter, r *http.Request) {
	id, ok := parsePositiveID(r.PathValue("id"))
	if !ok {
		writeError(w, http.StatusBadRequest, model.ErrCodeValidation, "id must be a positive integer")
		return
	}

	detail, err := h.service.GetDetail(r.Context(), id)
	if err != nil {
		writeServiceError(w, err)
		return
	}

	writeJSON(w, http.StatusOK, detail)
}

func (h *petHandler) create(w http.ResponseWriter, r *http.Request) {
	var req model.CreatePetRequest
	if !decodeJSON(w, r, &req) {
		return
	}

	pet, err := h.service.Create(r.Context(), req)
	if err != nil {
		writeServiceError(w, err)
		return
	}

	writeJSON(w, http.StatusCreated, map[string]any{
		"pet": pet,
	})
}

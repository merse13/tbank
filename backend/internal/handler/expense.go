package handler

import (
	"net/http"
	"strings"

	"github.com/merse13/tbank/backend/internal/model"
	"github.com/merse13/tbank/backend/internal/service"
)

type expenseHandler struct {
	service *service.ExpenseService
}

func (h *expenseHandler) list(w http.ResponseWriter, r *http.Request) {
	query := r.URL.Query()
	category := query.Get("category")

	petID, ok := parseOptionalPositiveInt64(strings.TrimSpace(query.Get("pet_id")))
	if !ok {
		writeError(w, http.StatusBadRequest, model.ErrCodeValidation, "pet_id must be a positive integer")
		return
	}

	items, err := h.service.List(r.Context(), category, petID)
	if err != nil {
		writeServiceError(w, err)
		return
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"items": items,
	})
}

func (h *expenseHandler) create(w http.ResponseWriter, r *http.Request) {
	var req model.CreateExpenseRequest
	if !decodeJSON(w, r, &req) {
		return
	}

	result, err := h.service.Create(r.Context(), req)
	if err != nil {
		writeServiceError(w, err)
		return
	}

	writeJSON(w, http.StatusCreated, map[string]any{
		"expense": result.Expense,
		"summary": result.Summary,
	})
}

package handler

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"strconv"
	"strings"
	"unicode/utf8"

	"github.com/merse13/tbank/backend/internal/middleware"
	"github.com/merse13/tbank/backend/internal/model"
	"github.com/merse13/tbank/backend/internal/service"
)

type adminContextKey string

const (
	adminSessionKey adminContextKey = "admin_session"
	adminTokenKey   adminContextKey = "admin_token"
)

type adminHandler struct {
	auth      *service.AdminAuthService
	pets      *service.PetService
	donations *service.DonationService
	expenses  *service.ExpenseService
	adoptions *service.AdoptionService
	summary   *service.SummaryService
}

func (h *adminHandler) requireAuth(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		token, ok := extractBearerToken(r.Header.Get("Authorization"))
		if !ok {
			if !h.auth.Enabled() {
				writeError(w, http.StatusServiceUnavailable, model.ErrCodeAdminDisabled, "Admin API is disabled: ADMIN_PASSWORD is not configured")
				return
			}
			writeError(w, http.StatusUnauthorized, model.ErrCodeUnauthorized, "Missing or invalid Authorization Bearer header")
			return
		}

		session, err := h.auth.Authenticate(r.Context(), token)
		if err != nil {
			writeServiceError(w, err)
			return
		}

		ctx := context.WithValue(r.Context(), adminSessionKey, session)
		ctx = context.WithValue(ctx, adminTokenKey, token)
		next(w, r.WithContext(ctx))
	}
}

func extractBearerToken(header string) (string, bool) {
	parts := strings.Fields(header)
	if len(parts) != 2 || !strings.EqualFold(parts[0], "Bearer") || parts[1] == "" {
		return "", false
	}
	return parts[1], true
}

func truncateForLog(s string, maxRunes int) string {
	if maxRunes <= 0 || utf8.RuneCountInString(s) <= maxRunes {
		return s
	}
	runes := []rune(s)
	return string(runes[:maxRunes]) + "..."
}

func (h *adminHandler) login(w http.ResponseWriter, r *http.Request) {
	var req model.AdminLoginRequest
	if !decodeJSON(w, r, &req) {
		return
	}

	result, err := h.auth.Login(r.Context(), req)
	if err != nil {
		var appErr *service.AppError
		if errors.As(err, &appErr) && appErr.Code == model.ErrCodeUnauthorized {
			slog.Warn(
				"admin login failed",
				"ip", middleware.ClientIP(r),
				"username", truncateForLog(strings.TrimSpace(req.Username), 64),
			)
		}
		writeServiceError(w, err)
		return
	}

	slog.Info(
		"admin login succeeded",
		"ip", middleware.ClientIP(r),
		"username", truncateForLog(result.Username, 64),
	)
	writeJSON(w, http.StatusOK, result)
}

func (h *adminHandler) logout(w http.ResponseWriter, r *http.Request) {
	token, _ := r.Context().Value(adminTokenKey).(string)
	if err := h.auth.Logout(r.Context(), token); err != nil {
		writeServiceError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{
		"status": "ok",
	})
}

func (h *adminHandler) me(w http.ResponseWriter, r *http.Request) {
	session, _ := r.Context().Value(adminSessionKey).(model.AdminSession)
	writeJSON(w, http.StatusOK, session)
}

func (h *adminHandler) overview(w http.ResponseWriter, r *http.Request) {
	overview, err := h.summary.GetAdminOverview(r.Context())
	if err != nil {
		writeServiceError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, overview)
}

func (h *adminHandler) listPets(w http.ResponseWriter, r *http.Request) {
	filter, errMsg, ok := parsePetFilter(r)
	if !ok {
		writeError(w, http.StatusBadRequest, model.ErrCodeValidation, errMsg)
		return
	}

	items, err := h.pets.ListAdmin(r.Context(), filter)
	if err != nil {
		writeServiceError(w, err)
		return
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"items": items,
		"total": len(items),
	})
}

func (h *adminHandler) createPet(w http.ResponseWriter, r *http.Request) {
	var req model.CreatePetRequest
	if !decodeJSON(w, r, &req) {
		return
	}

	pet, err := h.pets.Create(r.Context(), req)
	if err != nil {
		writeServiceError(w, err)
		return
	}

	writeJSON(w, http.StatusCreated, map[string]any{
		"pet": pet,
	})
}

func (h *adminHandler) updatePet(w http.ResponseWriter, r *http.Request) {
	id, ok := parsePositiveID(r.PathValue("id"))
	if !ok {
		writeError(w, http.StatusBadRequest, model.ErrCodeValidation, "id must be a positive integer")
		return
	}

	var req model.UpdatePetRequest
	if !decodeJSON(w, r, &req) {
		return
	}

	pet, err := h.pets.Update(r.Context(), id, req)
	if err != nil {
		writeServiceError(w, err)
		return
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"pet": pet,
	})
}

func (h *adminHandler) deletePet(w http.ResponseWriter, r *http.Request) {
	id, ok := parsePositiveID(r.PathValue("id"))
	if !ok {
		writeError(w, http.StatusBadRequest, model.ErrCodeValidation, "id must be a positive integer")
		return
	}

	summary, err := h.pets.Delete(r.Context(), id)
	if err != nil {
		writeServiceError(w, err)
		return
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"deleted_id": id,
		"summary":    summary,
	})
}

func (h *adminHandler) listAdoptionRequests(w http.ResponseWriter, r *http.Request) {
	query := r.URL.Query()
	petID, ok := parseOptionalPositiveInt64(strings.TrimSpace(query.Get("pet_id")))
	if !ok {
		writeError(w, http.StatusBadRequest, model.ErrCodeValidation, "pet_id must be a positive integer")
		return
	}

	items, err := h.adoptions.List(r.Context(), model.AdoptionFilter{
		Status: query.Get("status"),
		PetID:  petID,
		Query:  query.Get("q"),
	})
	if err != nil {
		writeServiceError(w, err)
		return
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"items": items,
		"total": len(items),
	})
}

func (h *adminHandler) updateAdoptionRequest(w http.ResponseWriter, r *http.Request) {
	id, ok := parsePositiveID(r.PathValue("id"))
	if !ok {
		writeError(w, http.StatusBadRequest, model.ErrCodeValidation, "id must be a positive integer")
		return
	}

	var req model.UpdateAdoptionRequest
	if !decodeJSON(w, r, &req) {
		return
	}

	item, err := h.adoptions.Update(r.Context(), id, req)
	if err != nil {
		writeServiceError(w, err)
		return
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"request": item,
	})
}

func (h *adminHandler) deleteAdoptionRequest(w http.ResponseWriter, r *http.Request) {
	id, ok := parsePositiveID(r.PathValue("id"))
	if !ok {
		writeError(w, http.StatusBadRequest, model.ErrCodeValidation, "id must be a positive integer")
		return
	}

	if err := h.adoptions.Delete(r.Context(), id); err != nil {
		writeServiceError(w, err)
		return
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"deleted_id": id,
	})
}

func (h *adminHandler) listExpenses(w http.ResponseWriter, r *http.Request) {
	query := r.URL.Query()
	petID, ok := parseOptionalPositiveInt64(strings.TrimSpace(query.Get("pet_id")))
	if !ok {
		writeError(w, http.StatusBadRequest, model.ErrCodeValidation, "pet_id must be a positive integer")
		return
	}

	items, err := h.expenses.List(r.Context(), query.Get("category"), petID)
	if err != nil {
		writeServiceError(w, err)
		return
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"items": items,
		"total": len(items),
	})
}

func (h *adminHandler) createExpense(w http.ResponseWriter, r *http.Request) {
	var req model.CreateExpenseRequest
	if !decodeJSON(w, r, &req) {
		return
	}

	result, err := h.expenses.Create(r.Context(), req)
	if err != nil {
		writeServiceError(w, err)
		return
	}

	writeJSON(w, http.StatusCreated, map[string]any{
		"expense": result.Expense,
		"summary": result.Summary,
	})
}

func (h *adminHandler) updateExpense(w http.ResponseWriter, r *http.Request) {
	id, ok := parsePositiveID(r.PathValue("id"))
	if !ok {
		writeError(w, http.StatusBadRequest, model.ErrCodeValidation, "id must be a positive integer")
		return
	}

	var req model.UpdateExpenseRequest
	if !decodeJSON(w, r, &req) {
		return
	}

	result, err := h.expenses.Update(r.Context(), id, req)
	if err != nil {
		writeServiceError(w, err)
		return
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"expense": result.Expense,
		"summary": result.Summary,
	})
}

func (h *adminHandler) deleteExpense(w http.ResponseWriter, r *http.Request) {
	id, ok := parsePositiveID(r.PathValue("id"))
	if !ok {
		writeError(w, http.StatusBadRequest, model.ErrCodeValidation, "id must be a positive integer")
		return
	}

	summary, err := h.expenses.Delete(r.Context(), id)
	if err != nil {
		writeServiceError(w, err)
		return
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"deleted_id": id,
		"summary":    summary,
	})
}

func (h *adminHandler) listDonations(w http.ResponseWriter, r *http.Request) {
	query := r.URL.Query()

	limit := 0
	if rawLimit := strings.TrimSpace(query.Get("limit")); rawLimit != "" {
		parsed, err := strconv.Atoi(rawLimit)
		if err != nil || parsed < 1 {
			writeError(w, http.StatusBadRequest, model.ErrCodeValidation, "limit must be a positive integer between 1 and 500")
			return
		}
		limit = parsed
	}

	offset := 0
	if rawOffset := strings.TrimSpace(query.Get("offset")); rawOffset != "" {
		parsed, err := strconv.Atoi(rawOffset)
		if err != nil || parsed < 0 {
			writeError(w, http.StatusBadRequest, model.ErrCodeValidation, "offset must be 0 or greater")
			return
		}
		offset = parsed
	}

	petID, ok := parseOptionalPositiveInt64(strings.TrimSpace(query.Get("pet_id")))
	if !ok {
		writeError(w, http.StatusBadRequest, model.ErrCodeValidation, "pet_id must be a positive integer")
		return
	}

	items, total, err := h.donations.ListAdmin(r.Context(), limit, offset, petID, query.Get("q"))
	if err != nil {
		writeServiceError(w, err)
		return
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"items":  items,
		"total":  total,
		"offset": offset,
	})
}

func (h *adminHandler) deleteDonation(w http.ResponseWriter, r *http.Request) {
	id, ok := parsePositiveID(r.PathValue("id"))
	if !ok {
		writeError(w, http.StatusBadRequest, model.ErrCodeValidation, "id must be a positive integer")
		return
	}

	result, err := h.donations.Delete(r.Context(), id)
	if err != nil {
		writeServiceError(w, err)
		return
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"deleted_id": id,
		"pet":        result.Pet,
		"summary":    result.Summary,
	})
}

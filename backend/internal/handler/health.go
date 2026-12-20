package handler

import (
	"database/sql"
	"log/slog"
	"net/http"

	"github.com/merse13/tbank/backend/internal/model"
)

type healthHandler struct {
	db *sql.DB
}

func (h *healthHandler) check(w http.ResponseWriter, r *http.Request) {
	if err := h.db.PingContext(r.Context()); err != nil {
		slog.Error("healthcheck db ping failed", "error", err)
		writeError(w, http.StatusInternalServerError, model.ErrCodeInternal, "Database unavailable")
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{
		"status": "ok",
		"db":     "ok",
	})
}

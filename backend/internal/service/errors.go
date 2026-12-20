package service

import (
	"net/http"

	"github.com/merse13/tbank/backend/internal/model"
)

// AppError represents a structured, client-safe error returned by services.
type AppError struct {
	Status  int
	Code    string
	Message string
}

func (e *AppError) Error() string {
	return e.Message
}

func validationError(message string) *AppError {
	return &AppError{
		Status:  http.StatusBadRequest,
		Code:    model.ErrCodeValidation,
		Message: message,
	}
}

func notFoundError(message string) *AppError {
	return &AppError{
		Status:  http.StatusNotFound,
		Code:    model.ErrCodeNotFound,
		Message: message,
	}
}

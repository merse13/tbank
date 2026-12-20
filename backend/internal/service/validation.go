package service

import (
	"fmt"
	"net/url"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/merse13/tbank/backend/internal/model"
)

const maxURLLength = 500

func isValidSpecies(s string) bool {
	switch s {
	case model.SpeciesCat, model.SpeciesDog, model.SpeciesOther:
		return true
	default:
		return false
	}
}

func isValidStatus(s string) bool {
	switch s {
	case model.StatusOpen, model.StatusClosed:
		return true
	default:
		return false
	}
}

func isValidCategory(s string) bool {
	switch s {
	case model.CategoryFood,
		model.CategoryMedical,
		model.CategoryShelter,
		model.CategorySterilization,
		model.CategoryOther:
		return true
	default:
		return false
	}
}

func validateRuneLength(field, value string, minLen, maxLen int) error {
	length := utf8.RuneCountInString(value)
	if length < minLen || length > maxLen {
		return validationError(fmt.Sprintf("%s must be between %d and %d characters", field, minLen, maxLen))
	}
	return nil
}

func validateMaxRuneLength(field, value string, maxLen int) error {
	if utf8.RuneCountInString(value) > maxLen {
		return validationError(fmt.Sprintf("%s must be at most %d characters", field, maxLen))
	}
	return nil
}

// validateMediaURL allows single-slash relative paths (rejecting protocol-relative //)
// or absolute http:// / https:// URLs with a valid host, and forbids control characters.
func validateMediaURL(field, raw string) (string, error) {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return "", validationError(fmt.Sprintf("%s is required", field))
	}
	if utf8.RuneCountInString(trimmed) > maxURLLength {
		return "", validationError(fmt.Sprintf("%s must be at most %d characters", field, maxURLLength))
	}
	for _, r := range trimmed {
		if unicode.IsControl(r) {
			return "", validationError(fmt.Sprintf("%s contains invalid control characters", field))
		}
	}

	if strings.HasPrefix(trimmed, "/") {
		if strings.HasPrefix(trimmed, "//") || strings.HasPrefix(trimmed, `/\`) {
			return "", validationError(fmt.Sprintf("%s must not be protocol-relative", field))
		}
		return trimmed, nil
	}

	parsed, err := url.Parse(trimmed)
	if err != nil {
		return "", validationError(fmt.Sprintf("%s must be a valid URL", field))
	}
	scheme := strings.ToLower(parsed.Scheme)
	if (scheme != "http" && scheme != "https") || parsed.Host == "" {
		return "", validationError(fmt.Sprintf("%s must be a relative path or http/https URL", field))
	}
	return trimmed, nil
}

func validateDateYYYYMMDD(field, raw string) (string, error) {
	trimmed := strings.TrimSpace(raw)
	if len(trimmed) != len("2006-01-02") {
		return "", validationError(fmt.Sprintf("%s must be in YYYY-MM-DD format", field))
	}
	parsed, err := time.Parse("2006-01-02", trimmed)
	if err != nil || parsed.Format("2006-01-02") != trimmed {
		return "", validationError(fmt.Sprintf("%s must be a valid date in YYYY-MM-DD format", field))
	}
	return trimmed, nil
}

func nowRFC3339UTC() string {
	return time.Now().UTC().Format(time.RFC3339)
}

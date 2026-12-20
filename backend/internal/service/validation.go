package service

import (
	"fmt"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/merse13/tbank/backend/internal/model"
)

const (
	maxURLLength   = 500
	maxDogAgeYears = 25.0
	maxCatAgeYears = 30.0
	maxOtherYears  = 30.0
	ageEpsilon     = 1e-9
)

var (
	calendarYearPattern = regexp.MustCompile(
		`(?i)(?:(?:^|[^\p{L}\d])(?:19|20)\d{2}\s*г\.?\s*р\.?|(?:^|[^\p{L}\d])в\s+(?:19|20)\d{2}(?:\s*(?:г\.?|году))?(?:$|[^\p{L}\d]))`,
	)
	ageRangePattern = regexp.MustCompile(
		`(?i)(?:^|[^\p{L}\d\-−])(\d+(?:[.,]\d+)?)\s*[-–—]\s*(\d+(?:[.,]\d+)?)\s*(месяц(?:ев|а)?|мес\.?|months?|mos?|недел[ьяию]|нед\.?|weeks?|год(?:а|ов)?|лет|г\.?|years?|yrs?|дней|дня|день|days?|дн\.?|м\.?|y|d)?`,
	)
	agePartPattern = regexp.MustCompile(
		`(?i)(?:^|[^\p{L}\d])([-−+]?\d+(?:[.,]\d+)?)\s*(месяц(?:ев|а)?|мес\.?|months?|mos?|недел[ьяию]|нед\.?|weeks?|год(?:а|ов)?|лет|г\.?|years?|yrs?|дней|дня|день|days?|дн\.?|м\.?|y|d)?`,
	)
)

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

func isValidAdoptionStatus(s string) bool {
	switch s {
	case model.AdoptionStatusNew,
		model.AdoptionStatusInReview,
		model.AdoptionStatusApproved,
		model.AdoptionStatusRejected:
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

// validatePetAge enforces length bounds and realistic numeric limits per species
// when the free-form age string contains numbers (e.g. "2 года", "10 месяцев", "15-20 лет").
func validatePetAge(species, raw string) error {
	if err := validateRuneLength("age", raw, 1, 40); err != nil {
		return err
	}

	var totalYears float64
	var sawNumber bool

	// Ignore explicit calendar-year notes (e.g. "2024 г.р.", "найден в 2025").
	sanitized := calendarYearPattern.ReplaceAllString(raw, " ")

	// Evaluate explicit ranges like "15-20 лет" using their upper bound instead of summing both ends.
	remaining := ageRangePattern.ReplaceAllStringFunc(sanitized, func(segment string) string {
		m := ageRangePattern.FindStringSubmatch(segment)
		if len(m) < 4 {
			return segment
		}
		v1, err1 := parseAgeNumber(m[1])
		v2, err2 := parseAgeNumber(m[2])
		if err1 != nil || err2 != nil {
			return segment
		}
		sawNumber = true
		totalYears += ageToYears(max(v1, v2), m[3])
		return " "
	})

	matches := agePartPattern.FindAllStringSubmatch(remaining, -1)
	for _, m := range matches {
		val, err := parseAgeNumber(m[1])
		if err != nil {
			continue
		}
		sawNumber = true
		if val < 0 {
			return validationError("Возраст должен быть больше 0.")
		}
		totalYears += ageToYears(val, m[2])
	}

	if !sawNumber {
		return nil
	}
	if totalYears <= 0 {
		return validationError("Возраст должен быть больше 0.")
	}

	switch species {
	case model.SpeciesDog:
		if totalYears > maxDogAgeYears+ageEpsilon {
			return validationError(fmt.Sprintf("Возраст собаки не должен превышать %.0f лет.", maxDogAgeYears))
		}
	case model.SpeciesCat:
		if totalYears > maxCatAgeYears+ageEpsilon {
			return validationError(fmt.Sprintf("Возраст кота не должен превышать %.0f лет.", maxCatAgeYears))
		}
	default:
		if totalYears > maxOtherYears+ageEpsilon {
			return validationError(fmt.Sprintf("Возраст не должен превышать %.0f лет.", maxOtherYears))
		}
	}
	return nil
}

func parseAgeNumber(raw string) (float64, error) {
	normalized := strings.ReplaceAll(strings.ReplaceAll(raw, "−", "-"), ",", ".")
	return strconv.ParseFloat(normalized, 64)
}

func ageToYears(val float64, rawUnit string) float64 {
	unit := strings.TrimSuffix(strings.ToLower(rawUnit), ".")
	switch {
	case strings.HasPrefix(unit, "мес"), strings.HasPrefix(unit, "month"), strings.HasPrefix(unit, "mo"), unit == "м":
		return val / 12.0
	case strings.HasPrefix(unit, "нед"), strings.HasPrefix(unit, "week"):
		return val / 52.0
	case strings.HasPrefix(unit, "дн"), strings.HasPrefix(unit, "ден"), strings.HasPrefix(unit, "day"), unit == "d":
		return val / 365.0
	default:
		return val
	}
}

func nowRFC3339UTC() string {
	return time.Now().UTC().Format(time.RFC3339)
}

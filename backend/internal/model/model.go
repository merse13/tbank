package model

import (
	"bytes"
	"encoding/json"
)

// Species enum values.
const (
	SpeciesCat   = "cat"
	SpeciesDog   = "dog"
	SpeciesOther = "other"
)

// Pet fundraising status values.
const (
	StatusOpen   = "open"
	StatusClosed = "closed"
)

// Expense category enum values.
const (
	CategoryFood          = "food"
	CategoryMedical       = "medical"
	CategoryShelter       = "shelter"
	CategorySterilization = "sterilization"
	CategoryOther         = "other"
)

// Adoption request status enum values.
const (
	AdoptionStatusNew      = "new"
	AdoptionStatusInReview = "in_review"
	AdoptionStatusApproved = "approved"
	AdoptionStatusRejected = "rejected"
)

// Standard API error codes.
const (
	ErrCodeValidation           = "VALIDATION_ERROR"
	ErrCodeUnauthorized         = "UNAUTHORIZED"
	ErrCodeNotFound             = "NOT_FOUND"
	ErrCodeConflict             = "CONFLICT"
	ErrCodePayloadTooLarge      = "PAYLOAD_TOO_LARGE"
	ErrCodeUnsupportedMediaType = "UNSUPPORTED_MEDIA_TYPE"
	ErrCodeInternal             = "INTERNAL_ERROR"
	ErrCodeTooManyRequests      = "TOO_MANY_REQUESTS"
	ErrCodeAdminDisabled        = "ADMIN_DISABLED"
)

// AnonymousDonorName is persisted when is_anonymous is true.
const AnonymousDonorName = "Аноним"

// Pet represents a fundraising card for an animal.
type Pet struct {
	ID              int64  `json:"id"`
	Name            string `json:"name"`
	Species         string `json:"species"`
	Age             string `json:"age"`
	ShelterName     string `json:"shelter_name"`
	Description     string `json:"description"`
	PhotoURL        string `json:"photo_url"`
	GoalAmount      int64  `json:"goal_amount"`
	CollectedAmount int64  `json:"collected_amount"`
	Status          string `json:"status"`
	IsUrgent        bool   `json:"is_urgent"`
	CreatedAt       string `json:"created_at"`
}

// Donation represents a single donation linked to a pet.
type Donation struct {
	ID          int64  `json:"id"`
	PetID       int64  `json:"pet_id"`
	DonorName   string `json:"donor_name"`
	IsAnonymous bool   `json:"is_anonymous"`
	Amount      int64  `json:"amount"`
	Purpose     string `json:"purpose"`
	Message     string `json:"message"`
	CreatedAt   string `json:"created_at"`
}

// DonationWithPet extends Donation with the linked pet's name for global feeds.
type DonationWithPet struct {
	Donation
	PetName string `json:"pet_name"`
}

// Expense represents a categorized charity expense entry.
type Expense struct {
	ID         int64  `json:"id"`
	PetID      *int64 `json:"pet_id"`
	Category   string `json:"category"`
	Title      string `json:"title"`
	Amount     int64  `json:"amount"`
	ReceiptURL string `json:"receipt_url"`
	SpentAt    string `json:"spent_at"`
	CreatedAt  string `json:"created_at"`
}

// ExpenseWithPet extends Expense with the optional linked pet's name.
type ExpenseWithPet struct {
	Expense
	PetName *string `json:"pet_name"`
}

// AdoptionRequest represents a user's interest form to adopt a pet.
type AdoptionRequest struct {
	ID            int64  `json:"id"`
	PetID         int64  `json:"pet_id"`
	ApplicantName string `json:"applicant_name"`
	Contact       string `json:"contact"`
	Message       string `json:"message"`
	Status        string `json:"status"`
	AdminNote     string `json:"admin_note"`
	CreatedAt     string `json:"created_at"`
	UpdatedAt     string `json:"updated_at"`
}

// AdoptionRequestWithPet extends AdoptionRequest with the linked pet name for admin queues.
type AdoptionRequestWithPet struct {
	AdoptionRequest
	PetName string `json:"pet_name"`
}

// AdminPetItem extends Pet with admin operational counters.
type AdminPetItem struct {
	Pet
	DonationsCount        int64 `json:"donations_count"`
	ExpensesTotal         int64 `json:"expenses_total"`
	AdoptionRequestsCount int64 `json:"adoption_requests_count"`
	AdoptionNewCount      int64 `json:"adoption_new_count"`
}

// AdoptionStatusCounts groups adoption request totals by workflow status.
type AdoptionStatusCounts struct {
	New      int64 `json:"new"`
	InReview int64 `json:"in_review"`
	Approved int64 `json:"approved"`
	Rejected int64 `json:"rejected"`
}

// AdminOverview bundles public summary metrics with admin operational counters.
type AdminOverview struct {
	Summary                  Summary              `json:"summary"`
	PetsOpen                 int64                `json:"pets_open"`
	PetsUrgentOpen           int64                `json:"pets_urgent_open"`
	ExpensesCount            int64                `json:"expenses_count"`
	AdoptionRequestsTotal    int64                `json:"adoption_requests_total"`
	AdoptionRequestsByStatus AdoptionStatusCounts `json:"adoption_requests_by_status"`
}

// AdminSession represents an authenticated admin session persisted in SQLite.
type AdminSession struct {
	Username  string `json:"username"`
	ExpiresAt string `json:"expires_at"`
}

// AdminLoginRequest is the payload for POST /api/admin/login.
type AdminLoginRequest struct {
	Username string `json:"username"`
	Password string `json:"password"`
}

// OptionalInt64 distinguishes an omitted JSON field from an explicit null or integer value.
type OptionalInt64 struct {
	Set   bool
	Value *int64
}

// UnmarshalJSON tracks field presence so PATCH can explicitly clear nullable foreign keys.
func (o *OptionalInt64) UnmarshalJSON(data []byte) error {
	o.Set = true
	trimmed := bytes.TrimSpace(data)
	if bytes.Equal(trimmed, []byte("null")) {
		o.Value = nil
		return nil
	}
	var v int64
	if err := json.Unmarshal(trimmed, &v); err != nil {
		return err
	}
	o.Value = &v
	return nil
}

// UpdatePetRequest is the partial-update payload for PATCH /api/admin/pets/{id}.
type UpdatePetRequest struct {
	Name        *string `json:"name"`
	Species     *string `json:"species"`
	Age         *string `json:"age"`
	ShelterName *string `json:"shelter_name"`
	Description *string `json:"description"`
	PhotoURL    *string `json:"photo_url"`
	GoalAmount  *int64  `json:"goal_amount"`
	IsUrgent    *bool   `json:"is_urgent"`
	Status      *string `json:"status"`
}

// UpdateExpenseRequest is the partial-update payload for PATCH /api/admin/expenses/{id}.
type UpdateExpenseRequest struct {
	PetID      OptionalInt64 `json:"pet_id"`
	Category   *string       `json:"category"`
	Title      *string       `json:"title"`
	Amount     *int64        `json:"amount"`
	ReceiptURL *string       `json:"receipt_url"`
	SpentAt    *string       `json:"spent_at"`
}

// UpdateAdoptionRequest is the partial-update payload for PATCH /api/admin/adoption-requests/{id}.
type UpdateAdoptionRequest struct {
	Status    *string `json:"status"`
	AdminNote *string `json:"admin_note"`
}

// AdoptionFilter specifies optional filters for listing adoption requests in the admin panel.
type AdoptionFilter struct {
	Status string
	PetID  *int64
	Query  string
}

// CategoryTotal represents total expenses for a single category.
type CategoryTotal struct {
	Category string `json:"category"`
	Amount   int64  `json:"amount"`
}

// Summary contains live SQL-aggregated transparency metrics.
type Summary struct {
	TotalCollected     int64           `json:"total_collected"`
	TotalSpent         int64           `json:"total_spent"`
	Balance            int64           `json:"balance"`
	DonationsCount     int64           `json:"donations_count"`
	PetsTotal          int64           `json:"pets_total"`
	PetsClosed         int64           `json:"pets_closed"`
	ExpensesByCategory []CategoryTotal `json:"expenses_by_category"`
}

// LedgerRow represents a unified donation/expense row for CSV export.
type LedgerRow struct {
	Type              string
	Date              string
	PetName           string
	CategoryOrPurpose string
	TitleOrDonor      string
	AmountBYN         int64
}

// PetFilter specifies optional filtering parameters for listing pets.
type PetFilter struct {
	Species string
	Status  string
	Urgent  *bool
	Query   string
}

// CreatePetRequest is the validated payload for POST /api/pets.
type CreatePetRequest struct {
	Name        string `json:"name"`
	Species     string `json:"species"`
	Age         string `json:"age"`
	ShelterName string `json:"shelter_name"`
	Description string `json:"description"`
	PhotoURL    string `json:"photo_url"`
	GoalAmount  int64  `json:"goal_amount"`
	IsUrgent    bool   `json:"is_urgent"`
}

// CreateDonationRequest is the validated payload for POST /api/donations.
type CreateDonationRequest struct {
	PetID       int64  `json:"pet_id"`
	DonorName   string `json:"donor_name"`
	IsAnonymous bool   `json:"is_anonymous"`
	Amount      int64  `json:"amount"`
	Purpose     string `json:"purpose"`
	Message     string `json:"message"`
}

// CreateExpenseRequest is the validated payload for POST /api/expenses.
type CreateExpenseRequest struct {
	PetID      *int64 `json:"pet_id"`
	Category   string `json:"category"`
	Title      string `json:"title"`
	Amount     int64  `json:"amount"`
	ReceiptURL string `json:"receipt_url"`
	SpentAt    string `json:"spent_at"`
}

// CreateAdoptionRequest is the validated payload for POST /api/pets/{id}/adopt.
type CreateAdoptionRequest struct {
	ApplicantName string `json:"applicant_name"`
	Contact       string `json:"contact"`
	Message       string `json:"message"`
}

// ErrorBody matches the uniform JSON error contract.
type ErrorBody struct {
	Code    string `json:"code"`
	Message string `json:"message"`
}

// ErrorResponse wraps ErrorBody under the top-level "error" key.
type ErrorResponse struct {
	Error ErrorBody `json:"error"`
}

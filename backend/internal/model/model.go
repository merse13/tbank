package model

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

// Standard API error codes.
const (
	ErrCodeValidation           = "VALIDATION_ERROR"
	ErrCodeNotFound             = "NOT_FOUND"
	ErrCodePayloadTooLarge      = "PAYLOAD_TOO_LARGE"
	ErrCodeUnsupportedMediaType = "UNSUPPORTED_MEDIA_TYPE"
	ErrCodeInternal             = "INTERNAL_ERROR"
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
	CreatedAt     string `json:"created_at"`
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

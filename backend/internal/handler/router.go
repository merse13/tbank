package handler

import (
	"database/sql"
	"net/http"
	"time"

	"github.com/merse13/tbank/backend/internal/middleware"
	"github.com/merse13/tbank/backend/internal/model"
	"github.com/merse13/tbank/backend/internal/repository"
	"github.com/merse13/tbank/backend/internal/service"
)

// Dependencies groups runtime dependencies required to build the HTTP handler.
type Dependencies struct {
	DB              *sql.DB
	UploadDir       string
	CORSOrigins     []string
	AdminUsername   string
	AdminPassword   string
	AdminSessionTTL time.Duration
}

// NewHandler wires repositories, services, handlers, routes, and middleware.
func NewHandler(deps Dependencies) http.Handler {
	petRepo := repository.NewPetRepository(deps.DB)
	summaryRepo := repository.NewSummaryRepository(deps.DB)
	donationRepo := repository.NewDonationRepository(deps.DB, petRepo, summaryRepo)
	expenseRepo := repository.NewExpenseRepository(deps.DB, petRepo, summaryRepo)
	adoptionRepo := repository.NewAdoptionRepository(deps.DB, petRepo)
	reportRepo := repository.NewReportRepository(deps.DB)
	adminSessionRepo := repository.NewAdminSessionRepository(deps.DB)

	petSvc := service.NewPetService(petRepo, donationRepo, expenseRepo, adoptionRepo, summaryRepo)
	donationSvc := service.NewDonationService(donationRepo)
	expenseSvc := service.NewExpenseService(expenseRepo)
	adoptionSvc := service.NewAdoptionService(adoptionRepo)
	summarySvc := service.NewSummaryService(summaryRepo)
	reportSvc := service.NewReportService(reportRepo)
	adminAuthSvc := service.NewAdminAuthService(
		adminSessionRepo,
		deps.AdminUsername,
		deps.AdminPassword,
		deps.AdminSessionTTL,
	)

	healthH := &healthHandler{db: deps.DB}
	petH := &petHandler{service: petSvc}
	donationH := &donationHandler{service: donationSvc}
	expenseH := &expenseHandler{service: expenseSvc}
	adoptionH := &adoptionHandler{service: adoptionSvc}
	summaryH := &summaryHandler{service: summarySvc}
	uploadH := &uploadHandler{uploadDir: deps.UploadDir}
	reportH := &reportHandler{service: reportSvc}
	adminH := &adminHandler{
		auth:      adminAuthSvc,
		pets:      petSvc,
		donations: donationSvc,
		expenses:  expenseSvc,
		adoptions: adoptionSvc,
		summary:   summarySvc,
	}

	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/health", healthH.check)

	mux.HandleFunc("GET /api/pets", petH.list)
	mux.HandleFunc("GET /api/pets/{id}", petH.getByID)
	mux.HandleFunc("POST /api/pets", petH.create)
	mux.HandleFunc("POST /api/pets/{id}/adopt", adoptionH.create)

	mux.HandleFunc("POST /api/uploads", uploadH.upload)
	mux.HandleFunc("GET /uploads/{filename}", uploadH.serve)

	mux.HandleFunc("POST /api/donations", donationH.create)
	mux.HandleFunc("GET /api/donations", donationH.list)

	mux.HandleFunc("GET /api/expenses", expenseH.list)
	mux.HandleFunc("POST /api/expenses", expenseH.create)

	mux.HandleFunc("GET /api/summary", summaryH.get)
	mux.HandleFunc("GET /api/reports/export.csv", reportH.exportCSV)

	// Admin routes (auth required except /api/admin/login).
	loginRateLimit := middleware.RateLimit(10, time.Minute)
	mux.Handle("POST /api/admin/login", loginRateLimit(http.HandlerFunc(adminH.login)))
	mux.HandleFunc("POST /api/admin/logout", adminH.requireAuth(adminH.logout))
	mux.HandleFunc("GET /api/admin/me", adminH.requireAuth(adminH.me))
	mux.HandleFunc("GET /api/admin/overview", adminH.requireAuth(adminH.overview))

	mux.HandleFunc("GET /api/admin/pets", adminH.requireAuth(adminH.listPets))
	mux.HandleFunc("POST /api/admin/pets", adminH.requireAuth(adminH.createPet))
	mux.HandleFunc("PATCH /api/admin/pets/{id}", adminH.requireAuth(adminH.updatePet))
	mux.HandleFunc("DELETE /api/admin/pets/{id}", adminH.requireAuth(adminH.deletePet))

	mux.HandleFunc("GET /api/admin/adoption-requests", adminH.requireAuth(adminH.listAdoptionRequests))
	mux.HandleFunc("PATCH /api/admin/adoption-requests/{id}", adminH.requireAuth(adminH.updateAdoptionRequest))
	mux.HandleFunc("DELETE /api/admin/adoption-requests/{id}", adminH.requireAuth(adminH.deleteAdoptionRequest))

	mux.HandleFunc("GET /api/admin/expenses", adminH.requireAuth(adminH.listExpenses))
	mux.HandleFunc("POST /api/admin/expenses", adminH.requireAuth(adminH.createExpense))
	mux.HandleFunc("PATCH /api/admin/expenses/{id}", adminH.requireAuth(adminH.updateExpense))
	mux.HandleFunc("DELETE /api/admin/expenses/{id}", adminH.requireAuth(adminH.deleteExpense))

	mux.HandleFunc("GET /api/admin/donations", adminH.requireAuth(adminH.listDonations))
	mux.HandleFunc("DELETE /api/admin/donations/{id}", adminH.requireAuth(adminH.deleteDonation))

	// Return uniform JSON 404 for unknown routes under /api/.
	mux.HandleFunc("/api/", func(w http.ResponseWriter, r *http.Request) {
		writeError(w, http.StatusNotFound, model.ErrCodeNotFound, "API endpoint not found")
	})

	cors := middleware.CORS(deps.CORSOrigins)
	return middleware.Recovery(middleware.SecurityHeaders(middleware.RequestLogger(cors(mux))))
}

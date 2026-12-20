package handler

import (
	"database/sql"
	"net/http"

	"github.com/merse13/tbank/backend/internal/middleware"
	"github.com/merse13/tbank/backend/internal/model"
	"github.com/merse13/tbank/backend/internal/repository"
	"github.com/merse13/tbank/backend/internal/service"
)

// Dependencies groups runtime dependencies required to build the HTTP handler.
type Dependencies struct {
	DB          *sql.DB
	UploadDir   string
	CORSOrigins []string
}

// NewHandler wires repositories, services, handlers, routes, and middleware.
func NewHandler(deps Dependencies) http.Handler {
	petRepo := repository.NewPetRepository(deps.DB)
	summaryRepo := repository.NewSummaryRepository(deps.DB)
	donationRepo := repository.NewDonationRepository(deps.DB, petRepo, summaryRepo)
	expenseRepo := repository.NewExpenseRepository(deps.DB, petRepo, summaryRepo)
	adoptionRepo := repository.NewAdoptionRepository(deps.DB, petRepo)
	reportRepo := repository.NewReportRepository(deps.DB)

	petSvc := service.NewPetService(petRepo, donationRepo, expenseRepo, adoptionRepo)
	donationSvc := service.NewDonationService(donationRepo)
	expenseSvc := service.NewExpenseService(expenseRepo)
	adoptionSvc := service.NewAdoptionService(adoptionRepo)
	summarySvc := service.NewSummaryService(summaryRepo)
	reportSvc := service.NewReportService(reportRepo)

	healthH := &healthHandler{db: deps.DB}
	petH := &petHandler{service: petSvc}
	donationH := &donationHandler{service: donationSvc}
	expenseH := &expenseHandler{service: expenseSvc}
	adoptionH := &adoptionHandler{service: adoptionSvc}
	summaryH := &summaryHandler{service: summarySvc}
	uploadH := &uploadHandler{uploadDir: deps.UploadDir}
	reportH := &reportHandler{service: reportSvc}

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

	// Return uniform JSON 404 for unknown routes under /api/.
	mux.HandleFunc("/api/", func(w http.ResponseWriter, r *http.Request) {
		writeError(w, http.StatusNotFound, model.ErrCodeNotFound, "API endpoint not found")
	})

	cors := middleware.CORS(deps.CORSOrigins)
	return middleware.Recovery(middleware.RequestLogger(cors(mux)))
}

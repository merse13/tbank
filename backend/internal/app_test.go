package internal_test

import (
	"bytes"
	"context"
	"database/sql"
	"encoding/csv"
	"encoding/json"
	"io"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"

	"github.com/merse13/tbank/backend/internal/db"
	"github.com/merse13/tbank/backend/internal/handler"
	"github.com/merse13/tbank/backend/internal/model"
)

type testApp struct {
	handler   http.Handler
	sqlDB     *sql.DB
	dbPath    string
	uploadDir string
}

func newTestApp(t *testing.T) *testApp {
	t.Helper()
	dir := t.TempDir()
	dbPath := filepath.Join(dir, "daylapu.db")
	uploadDir := filepath.Join(dir, "uploads")

	sqlDB, err := db.Open(context.Background(), db.OpenOptions{
		DBPath:        dbPath,
		UploadDir:     uploadDir,
		SeedAssetsDir: "",
	})
	if err != nil {
		t.Fatalf("open test db: %v", err)
	}
	t.Cleanup(func() {
		_ = sqlDB.Close()
	})

	h := handler.NewHandler(handler.Dependencies{
		DB:          sqlDB,
		UploadDir:   uploadDir,
		CORSOrigins: []string{"http://localhost:5173"},
	})
	return &testApp{
		handler:   h,
		sqlDB:     sqlDB,
		dbPath:    dbPath,
		uploadDir: uploadDir,
	}
}

func doJSON(t *testing.T, h http.Handler, method, target string, body any) *httptest.ResponseRecorder {
	t.Helper()
	var reader io.Reader
	if body != nil {
		raw, err := json.Marshal(body)
		if err != nil {
			t.Fatalf("marshal body: %v", err)
		}
		reader = bytes.NewReader(raw)
	}
	req := httptest.NewRequest(method, target, reader)
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	return rec
}

func decodeBody[T any](t *testing.T, rec *httptest.ResponseRecorder) T {
	t.Helper()
	var out T
	if err := json.Unmarshal(rec.Body.Bytes(), &out); err != nil {
		t.Fatalf("unmarshal response %q: %v", rec.Body.String(), err)
	}
	return out
}

func TestHealthAndCORS(t *testing.T) {
	app := newTestApp(t)

	rec := doJSON(t, app.handler, http.MethodGet, "/api/health", nil)
	if rec.Code != http.StatusOK {
		t.Fatalf("GET /api/health status = %d, want 200: %s", rec.Code, rec.Body.String())
	}
	body := decodeBody[map[string]string](t, rec)
	if body["status"] != "ok" || body["db"] != "ok" {
		t.Fatalf("unexpected health body: %v", body)
	}

	req := httptest.NewRequest(http.MethodOptions, "/api/pets", nil)
	req.Header.Set("Origin", "http://localhost:5173")
	optRec := httptest.NewRecorder()
	app.handler.ServeHTTP(optRec, req)
	if optRec.Code != http.StatusNoContent {
		t.Fatalf("OPTIONS status = %d, want 204", optRec.Code)
	}
	if got := optRec.Header().Get("Access-Control-Allow-Origin"); got != "http://localhost:5173" {
		t.Fatalf("Allow-Origin = %q, want http://localhost:5173", got)
	}

	notFound := doJSON(t, app.handler, http.MethodGet, "/api/does-not-exist", nil)
	if notFound.Code != http.StatusNotFound {
		t.Fatalf("unknown /api route status = %d, want 404", notFound.Code)
	}
	errResp := decodeBody[model.ErrorResponse](t, notFound)
	if errResp.Error.Code != model.ErrCodeNotFound {
		t.Fatalf("error code = %q, want %q", errResp.Error.Code, model.ErrCodeNotFound)
	}

	// Unsupported method on matched /api/ route returns JSON error, not plain text.
	wrongMethod := doJSON(t, app.handler, http.MethodDelete, "/api/pets", nil)
	if wrongMethod.Code != http.StatusNotFound && wrongMethod.Code != http.StatusMethodNotAllowed {
		t.Fatalf("DELETE /api/pets status = %d, want 404 or 405", wrongMethod.Code)
	}
	if ct := wrongMethod.Header().Get("Content-Type"); !strings.Contains(ct, "application/json") {
		t.Fatalf("DELETE /api/pets Content-Type = %q, want application/json", ct)
	}

	// Disallowed Origin does not receive ACAO and still carries Vary: Origin.
	disallowedReq := httptest.NewRequest(http.MethodGet, "/api/health", nil)
	disallowedReq.Header.Set("Origin", "https://evil.example")
	disallowedRec := httptest.NewRecorder()
	app.handler.ServeHTTP(disallowedRec, disallowedReq)
	if got := disallowedRec.Header().Get("Access-Control-Allow-Origin"); got != "" {
		t.Fatalf("disallowed Origin got Allow-Origin = %q, want empty", got)
	}
	if got := disallowedRec.Header().Get("Vary"); !strings.Contains(got, "Origin") {
		t.Fatalf("disallowed Origin Vary = %q, want to include Origin", got)
	}
}

func TestSeedInvariantsAndRestartPersistence(t *testing.T) {
	app := newTestApp(t)

	var petCount int
	if err := app.sqlDB.QueryRow("SELECT COUNT(*) FROM pets").Scan(&petCount); err != nil {
		t.Fatalf("count pets: %v", err)
	}
	if petCount != 8 {
		t.Fatalf("seeded pets = %d, want 8", petCount)
	}

	// Verify SUM(donations.amount) == pet.collected_amount for every pet.
	rows, err := app.sqlDB.Query(`
		SELECT p.id, p.name, p.collected_amount, COALESCE(SUM(d.amount), 0)
		FROM pets p
		LEFT JOIN donations d ON d.pet_id = p.id
		GROUP BY p.id`)
	if err != nil {
		t.Fatalf("verify seed donations: %v", err)
	}
	defer func() { _ = rows.Close() }()
	for rows.Next() {
		var id, collected, sumDonations int64
		var name string
		if err := rows.Scan(&id, &name, &collected, &sumDonations); err != nil {
			t.Fatalf("scan row: %v", err)
		}
		if collected != sumDonations {
			t.Fatalf("pet %d (%s): collected=%d != sum(donations)=%d", id, name, collected, sumDonations)
		}
	}

	summaryRec := doJSON(t, app.handler, http.MethodGet, "/api/summary", nil)
	summary := decodeBody[model.Summary](t, summaryRec)
	if summary.Balance <= 0 {
		t.Fatalf("initial balance = %d, want > 0", summary.Balance)
	}
	if len(summary.ExpensesByCategory) != 5 {
		t.Fatalf("seeded categories = %d, want 5", len(summary.ExpensesByCategory))
	}

	// Create a new pet, close DB, reopen same DB path, confirm no duplicate seed and pet persists.
	createRec := doJSON(t, app.handler, http.MethodPost, "/api/pets", model.CreatePetRequest{
		Name:        "Тузик",
		Species:     "dog",
		Age:         "3 года",
		ShelterName: "Добрый Дом",
		Description: "Весёлый пёс ищет поддержку на плановую вакцинацию и корм.",
		PhotoURL:    "/uploads/tuzik.jpg",
		GoalAmount:  200,
		IsUrgent:    false,
	})
	if createRec.Code != http.StatusCreated {
		t.Fatalf("POST /api/pets status = %d, want 201: %s", createRec.Code, createRec.Body.String())
	}

	if err := app.sqlDB.Close(); err != nil {
		t.Fatalf("close db: %v", err)
	}
	reopened, err := db.Open(context.Background(), db.OpenOptions{
		DBPath:        app.dbPath,
		UploadDir:     app.uploadDir,
		SeedAssetsDir: "",
	})
	if err != nil {
		t.Fatalf("reopen db: %v", err)
	}
	app.sqlDB = reopened

	var afterCount int
	if err := reopened.QueryRow("SELECT COUNT(*) FROM pets").Scan(&afterCount); err != nil {
		t.Fatalf("count pets after reopen: %v", err)
	}
	if afterCount != 9 {
		t.Fatalf("pets after reopen = %d, want 9 (no duplicate seed)", afterCount)
	}
}

func TestPetsFilteringAndValidation(t *testing.T) {
	app := newTestApp(t)

	// Case-insensitive Cyrillic search.
	rec := doJSON(t, app.handler, http.MethodGet, "/api/pets?q=%D0%B1%D0%B0%D1%80%D1%81%D0%B8%D0%BA", nil)
	if rec.Code != http.StatusOK {
		t.Fatalf("GET /api/pets?q=барсик status = %d, want 200: %s", rec.Code, rec.Body.String())
	}
	list := decodeBody[struct {
		Items []model.Pet `json:"items"`
		Total int         `json:"total"`
	}](t, rec)
	if list.Total != 1 || list.Items[0].Name != "Барсик" {
		t.Fatalf("unexpected search result: total=%d items=%v", list.Total, list.Items)
	}

	// Filter urgent open cats.
	urgentRec := doJSON(t, app.handler, http.MethodGet, "/api/pets?species=cat&status=open&urgent=true", nil)
	if urgentRec.Code != http.StatusOK {
		t.Fatalf("urgent filter status = %d, want 200", urgentRec.Code)
	}
	urgentList := decodeBody[struct {
		Items []model.Pet `json:"items"`
		Total int         `json:"total"`
	}](t, urgentRec)
	if urgentList.Total != 1 || urgentList.Items[0].Name != "Барсик" {
		t.Fatalf("unexpected urgent cat filter result: %+v", urgentList)
	}

	// Invalid media URLs rejected (protocol-relative // and /\, javascript:, data:).
	for _, badURL := range []string{"//evil.com/x.jpg", `/\evil.com/x.jpg`, "javascript:alert(1)", "data:image/png;base64,abc"} {
		t.Run("bad_url_"+badURL, func(t *testing.T) {
			badRec := doJSON(t, app.handler, http.MethodPost, "/api/pets", model.CreatePetRequest{
				Name:        "Мурка",
				Species:     "cat",
				Age:         "1 год",
				ShelterName: "Добрый Дом",
				Description: "Описание длиной более десяти символов.",
				PhotoURL:    badURL,
				GoalAmount:  100,
			})
			if badRec.Code != http.StatusBadRequest {
				t.Fatalf("bad URL %q status = %d, want 400", badURL, badRec.Code)
			}
		})
	}

	// Additional filter checks and invalid query parameter.
	closedRec := doJSON(t, app.handler, http.MethodGet, "/api/pets?status=closed", nil)
	if closedRec.Code != http.StatusOK {
		t.Fatalf("closed filter status = %d, want 200", closedRec.Code)
	}
	closedList := decodeBody[struct {
		Items []model.Pet `json:"items"`
		Total int         `json:"total"`
	}](t, closedRec)
	if closedList.Total != 2 {
		t.Fatalf("closed pets total = %d, want 2", closedList.Total)
	}
	if r := doJSON(t, app.handler, http.MethodGet, "/api/pets?urgent=false&status=open", nil); r.Code != http.StatusOK {
		t.Fatalf("urgent=false filter status = %d, want 200", r.Code)
	}
	if r := doJSON(t, app.handler, http.MethodGet, "/api/pets?species=bird", nil); r.Code != http.StatusBadRequest {
		t.Fatalf("invalid species filter status = %d, want 400", r.Code)
	}

	// Invalid pet fields rejected.
	if r := doJSON(t, app.handler, http.MethodPost, "/api/pets", model.CreatePetRequest{
		Name:        "А",
		Species:     "cat",
		Age:         "1 год",
		ShelterName: "Добрый Дом",
		Description: "Описание длиной более десяти символов.",
		PhotoURL:    "/uploads/cat.jpg",
		GoalAmount:  100,
	}); r.Code != http.StatusBadRequest {
		t.Fatalf("short name status = %d, want 400", r.Code)
	}
	if r := doJSON(t, app.handler, http.MethodPost, "/api/pets", model.CreatePetRequest{
		Name:        "Мурка",
		Species:     "cat",
		Age:         "1 год",
		ShelterName: "Добрый Дом",
		Description: "Описание длиной более десяти символов.",
		PhotoURL:    "/uploads/cat.jpg",
		GoalAmount:  5,
	}); r.Code != http.StatusBadRequest {
		t.Fatalf("goal below min status = %d, want 400", r.Code)
	}

	// Oversized JSON body exceeding 1 MB after valid JSON object returns 413.
	trailingBig := append([]byte(`{"name":"ok"} `), bytes.Repeat([]byte(" "), (1<<20)+100)...)
	bigReq := httptest.NewRequest(http.MethodPost, "/api/pets", bytes.NewReader(trailingBig))
	bigReq.Header.Set("Content-Type", "application/json")
	bigRec := httptest.NewRecorder()
	app.handler.ServeHTTP(bigRec, bigReq)
	if bigRec.Code != http.StatusRequestEntityTooLarge {
		t.Fatalf("trailing oversized JSON status = %d, want 413", bigRec.Code)
	}

	// Happy-path GET /api/pets/{id} returns linked donations and expenses.
	detailRec := doJSON(t, app.handler, http.MethodGet, "/api/pets/1", nil)
	if detailRec.Code != http.StatusOK {
		t.Fatalf("GET /api/pets/1 status = %d, want 200: %s", detailRec.Code, detailRec.Body.String())
	}
	detail := decodeBody[struct {
		Pet       model.Pet        `json:"pet"`
		Donations []model.Donation `json:"donations"`
		Expenses  []model.Expense  `json:"expenses"`
	}](t, detailRec)
	if detail.Pet.ID != 1 || len(detail.Donations) == 0 || detail.Expenses == nil {
		t.Fatalf("unexpected pet detail payload: %+v", detail)
	}

	// Invalid ID -> 400, missing ID -> 404.
	if r := doJSON(t, app.handler, http.MethodGet, "/api/pets/abc", nil); r.Code != http.StatusBadRequest {
		t.Fatalf("invalid pet id status = %d, want 400", r.Code)
	}
	if r := doJSON(t, app.handler, http.MethodGet, "/api/pets/99999", nil); r.Code != http.StatusNotFound {
		t.Fatalf("missing pet id status = %d, want 404", r.Code)
	}
}

func TestDonationLifecycleAndAutoClose(t *testing.T) {
	app := newTestApp(t)

	// Create a pet with goal 100 BYN.
	petRec := doJSON(t, app.handler, http.MethodPost, "/api/pets", model.CreatePetRequest{
		Name:        "Джек",
		Species:     "dog",
		Age:         "2 года",
		ShelterName: "Шанс на жизнь",
		Description: "Нужна прививка и запас корма на первый месяц.",
		PhotoURL:    "/uploads/jack.jpg",
		GoalAmount:  100,
		IsUrgent:    true,
	})
	if petRec.Code != http.StatusCreated {
		t.Fatalf("create pet failed: %d %s", petRec.Code, petRec.Body.String())
	}
	petResp := decodeBody[struct {
		Pet model.Pet `json:"pet"`
	}](t, petRec)
	petID := petResp.Pet.ID

	// Anonymous donation of 40 BYN.
	d1Rec := doJSON(t, app.handler, http.MethodPost, "/api/donations", model.CreateDonationRequest{
		PetID:       petID,
		DonorName:   "Ignored Name",
		IsAnonymous: true,
		Amount:      40,
		Purpose:     "Корм",
		Message:     "Удачи!",
	})
	if d1Rec.Code != http.StatusCreated {
		t.Fatalf("first donation failed: %d %s", d1Rec.Code, d1Rec.Body.String())
	}
	d1 := decodeBody[struct {
		Donation model.Donation `json:"donation"`
		Pet      model.Pet      `json:"pet"`
		Summary  model.Summary  `json:"summary"`
	}](t, d1Rec)
	if d1.Donation.DonorName != model.AnonymousDonorName {
		t.Fatalf("anonymous donor_name = %q, want %q", d1.Donation.DonorName, model.AnonymousDonorName)
	}
	if d1.Pet.CollectedAmount != 40 || d1.Pet.Status != model.StatusOpen {
		t.Fatalf("unexpected pet state after first donation: %+v", d1.Pet)
	}
	if d1.Summary.TotalCollected <= 0 || d1.Summary.Balance != d1.Summary.TotalCollected-d1.Summary.TotalSpent {
		t.Fatalf("unexpected summary after donation: %+v", d1.Summary)
	}

	// Second donation of 70 BYN (overfunds to 110 >= 100 -> auto-close).
	d2Rec := doJSON(t, app.handler, http.MethodPost, "/api/donations", model.CreateDonationRequest{
		PetID:     petID,
		DonorName: "Ольга",
		Amount:    70,
		Purpose:   "Прививка",
	})
	if d2Rec.Code != http.StatusCreated {
		t.Fatalf("second donation failed: %d %s", d2Rec.Code, d2Rec.Body.String())
	}
	d2 := decodeBody[struct {
		Pet model.Pet `json:"pet"`
	}](t, d2Rec)
	if d2.Pet.CollectedAmount != 110 || d2.Pet.Status != model.StatusClosed {
		t.Fatalf("pet did not auto-close: %+v", d2.Pet)
	}

	// Third donation to already closed pet must be rejected with 400 VALIDATION_ERROR.
	d3Rec := doJSON(t, app.handler, http.MethodPost, "/api/donations", model.CreateDonationRequest{
		PetID:     petID,
		DonorName: "Иван",
		Amount:    10,
	})
	if d3Rec.Code != http.StatusBadRequest {
		t.Fatalf("donation to closed pet status = %d, want 400: %s", d3Rec.Code, d3Rec.Body.String())
	}
	errResp := decodeBody[model.ErrorResponse](t, d3Rec)
	if errResp.Error.Code != model.ErrCodeValidation {
		t.Fatalf("error code = %q, want %q", errResp.Error.Code, model.ErrCodeValidation)
	}

	// Negative / zero amount rejected; missing pet returns 404.
	for _, amt := range []int64{-5, 0} {
		badRec := doJSON(t, app.handler, http.MethodPost, "/api/donations", model.CreateDonationRequest{
			PetID:     petID,
			DonorName: "Иван",
			Amount:    amt,
		})
		if badRec.Code != http.StatusBadRequest {
			t.Fatalf("donation amount %d status = %d, want 400", amt, badRec.Code)
		}
	}
	missingRec := doJSON(t, app.handler, http.MethodPost, "/api/donations", model.CreateDonationRequest{
		PetID:     99999,
		DonorName: "Иван",
		Amount:    10,
	})
	if missingRec.Code != http.StatusNotFound {
		t.Fatalf("donation missing pet status = %d, want 404", missingRec.Code)
	}

	// GET /api/donations feed filtering and limit validation.
	feedRec := doJSON(t, app.handler, http.MethodGet, "/api/donations?limit=5", nil)
	if feedRec.Code != http.StatusOK {
		t.Fatalf("GET /api/donations status = %d, want 200", feedRec.Code)
	}
	feed := decodeBody[struct {
		Items []model.DonationWithPet `json:"items"`
	}](t, feedRec)
	if len(feed.Items) != 5 {
		t.Fatalf("GET /api/donations?limit=5 returned %d items, want 5", len(feed.Items))
	}
	if r := doJSON(t, app.handler, http.MethodGet, "/api/donations?limit=0", nil); r.Code != http.StatusBadRequest {
		t.Fatalf("limit=0 status = %d, want 400", r.Code)
	}
	if r := doJSON(t, app.handler, http.MethodGet, "/api/donations?limit=101", nil); r.Code != http.StatusBadRequest {
		t.Fatalf("limit=101 status = %d, want 400", r.Code)
	}
}

func TestExpensesAndCSVExport(t *testing.T) {
	app := newTestApp(t)

	before := decodeBody[model.Summary](t, doJSON(t, app.handler, http.MethodGet, "/api/summary", nil))

	// Create expense with formula-like title to test CSV neutralization.
	expRec := doJSON(t, app.handler, http.MethodPost, "/api/expenses", model.CreateExpenseRequest{
		PetID:    nil,
		Category: "food",
		Title:    "=SUM(A1:A2) закупка корма",
		Amount:   120,
		SpentAt:  "2026-12-20",
	})
	if expRec.Code != http.StatusCreated {
		t.Fatalf("POST /api/expenses failed: %d %s", expRec.Code, expRec.Body.String())
	}
	expResp := decodeBody[struct {
		Expense model.ExpenseWithPet `json:"expense"`
		Summary model.Summary        `json:"summary"`
	}](t, expRec)
	if expResp.Expense.PetID != nil || expResp.Expense.PetName != nil {
		t.Fatalf("expected nil pet link for general expense, got %+v", expResp.Expense)
	}
	if expResp.Summary.TotalSpent != before.TotalSpent+120 {
		t.Fatalf("total_spent = %d, want %d", expResp.Summary.TotalSpent, before.TotalSpent+120)
	}
	if expResp.Summary.Balance != before.Balance-120 {
		t.Fatalf("balance = %d, want %d", expResp.Summary.Balance, before.Balance-120)
	}

	// Invalid date, invalid category, and missing pet_id rejected.
	badDate := doJSON(t, app.handler, http.MethodPost, "/api/expenses", model.CreateExpenseRequest{
		Category: "food",
		Title:    "Корм",
		Amount:   50,
		SpentAt:  "2026-13-40",
	})
	if badDate.Code != http.StatusBadRequest {
		t.Fatalf("invalid spent_at status = %d, want 400", badDate.Code)
	}
	badCat := doJSON(t, app.handler, http.MethodPost, "/api/expenses", model.CreateExpenseRequest{
		Category: "toys",
		Title:    "Игрушка",
		Amount:   50,
		SpentAt:  "2026-12-20",
	})
	if badCat.Code != http.StatusBadRequest {
		t.Fatalf("invalid category status = %d, want 400", badCat.Code)
	}
	missingPetID := int64(99999)
	missingPetExp := doJSON(t, app.handler, http.MethodPost, "/api/expenses", model.CreateExpenseRequest{
		PetID:    &missingPetID,
		Category: "food",
		Title:    "Корм для несуществующего",
		Amount:   50,
		SpentAt:  "2026-12-20",
	})
	if missingPetExp.Code != http.StatusNotFound {
		t.Fatalf("missing pet expense status = %d, want 404", missingPetExp.Code)
	}

	// GET /api/expenses filtering by category and pet_id.
	linkedPetID := int64(1)
	linkedExp := doJSON(t, app.handler, http.MethodPost, "/api/expenses", model.CreateExpenseRequest{
		PetID:    &linkedPetID,
		Category: "medical",
		Title:    "Повторный осмотр Барсика",
		Amount:   30,
		SpentAt:  "2026-12-20",
	})
	if linkedExp.Code != http.StatusCreated {
		t.Fatalf("linked expense failed: %d %s", linkedExp.Code, linkedExp.Body.String())
	}
	listExp := doJSON(t, app.handler, http.MethodGet, "/api/expenses?category=medical&pet_id=1", nil)
	if listExp.Code != http.StatusOK {
		t.Fatalf("GET /api/expenses status = %d, want 200", listExp.Code)
	}
	expListResp := decodeBody[struct {
		Items []model.ExpenseWithPet `json:"items"`
	}](t, listExp)
	if len(expListResp.Items) < 2 {
		t.Fatalf("filtered medical expenses for pet 1 = %d, want >= 2", len(expListResp.Items))
	}

	// Export CSV and verify headers, BOM, Cyrillic, donations, formula neutralization, negative numeric amount.
	csvRec := doJSON(t, app.handler, http.MethodGet, "/api/reports/export.csv", nil)
	if csvRec.Code != http.StatusOK {
		t.Fatalf("CSV export status = %d, want 200", csvRec.Code)
	}
	if got := csvRec.Header().Get("Content-Type"); got != "text/csv; charset=utf-8" {
		t.Fatalf("CSV Content-Type = %q, want text/csv; charset=utf-8", got)
	}
	if got := csvRec.Header().Get("Content-Disposition"); got != `attachment; filename="daylapu-report.csv"` {
		t.Fatalf("CSV Content-Disposition = %q", got)
	}
	if got := csvRec.Header().Get("X-Content-Type-Options"); got != "nosniff" {
		t.Fatalf("CSV X-Content-Type-Options = %q, want nosniff", got)
	}
	raw := csvRec.Body.Bytes()
	if len(raw) < 3 || raw[0] != 0xEF || raw[1] != 0xBB || raw[2] != 0xBF {
		t.Fatalf("CSV export missing UTF-8 BOM")
	}

	records, err := csv.NewReader(bytes.NewReader(raw[3:])).ReadAll()
	if err != nil {
		t.Fatalf("parse CSV: %v", err)
	}
	if len(records) < 2 || strings.Join(records[0], ",") != "type,date,pet_name,category_or_purpose,title_or_donor,amount_byn" {
		t.Fatalf("unexpected CSV header: %v", records[0])
	}

	foundSanitized := false
	foundDonation := false
	for _, row := range records[1:] {
		if row[0] == "expense" && row[4] == "'=SUM(A1:A2) закупка корма" && row[5] == "-120" {
			foundSanitized = true
		}
		if row[0] == "donation" && row[2] == "Барсик" {
			foundDonation = true
		}
	}
	if !foundSanitized {
		t.Fatalf("expected sanitized expense row with negative amount_byn in CSV")
	}
	if !foundDonation {
		t.Fatalf("expected Cyrillic donation row for Барсик in CSV")
	}
}

func TestUploadsAndPathTraversal(t *testing.T) {
	app := newTestApp(t)

	// Minimal valid 1x1 PNG bytes.
	pngBytes := []byte{
		0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A,
		0x00, 0x00, 0x00, 0x0D, 0x49, 0x48, 0x44, 0x52,
		0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
		0x08, 0x06, 0x00, 0x00, 0x00, 0x1F, 0x15, 0xC4,
		0x89, 0x00, 0x00, 0x00, 0x0A, 0x49, 0x44, 0x41,
		0x54, 0x78, 0x9C, 0x63, 0x00, 0x01, 0x00, 0x00,
		0x05, 0x00, 0x01, 0x0D, 0x0A, 0x2D, 0xB4, 0x00,
		0x00, 0x00, 0x00, 0x49, 0x45, 0x4E, 0x44, 0xAE,
		0x42, 0x60, 0x82,
	}

	upload := func(filename string, content []byte) *httptest.ResponseRecorder {
		var buf bytes.Buffer
		mw := multipart.NewWriter(&buf)
		part, err := mw.CreateFormFile("file", filename)
		if err != nil {
			t.Fatalf("create form file: %v", err)
		}
		if _, err := part.Write(content); err != nil {
			t.Fatalf("write form file: %v", err)
		}
		if err := mw.Close(); err != nil {
			t.Fatalf("close multipart writer: %v", err)
		}
		req := httptest.NewRequest(http.MethodPost, "/api/uploads", &buf)
		req.Header.Set("Content-Type", mw.FormDataContentType())
		rec := httptest.NewRecorder()
		app.handler.ServeHTTP(rec, req)
		return rec
	}

	// Valid PNG accepted and served back.
	okRec := upload("photo.png", pngBytes)
	if okRec.Code != http.StatusCreated {
		t.Fatalf("valid PNG upload status = %d, want 201: %s", okRec.Code, okRec.Body.String())
	}
	res := decodeBody[map[string]string](t, okRec)
	if !strings.HasPrefix(res["url"], "/uploads/") || !strings.HasSuffix(res["url"], ".png") {
		t.Fatalf("unexpected upload url: %q", res["url"])
	}
	serveRec := doJSON(t, app.handler, http.MethodGet, res["url"], nil)
	if serveRec.Code != http.StatusOK {
		t.Fatalf("GET %s status = %d, want 200", res["url"], serveRec.Code)
	}
	if !bytes.Equal(serveRec.Body.Bytes(), pngBytes) {
		t.Fatalf("served bytes do not match uploaded PNG")
	}

	// Valid JPEG and WebP magic bytes accepted.
	jpegBytes := []byte{0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10, 0x4A, 0x46, 0x49, 0x46, 0x00, 0x01}
	jpegRec := upload("photo.jpg", jpegBytes)
	if jpegRec.Code != http.StatusCreated {
		t.Fatalf("valid JPEG upload status = %d, want 201: %s", jpegRec.Code, jpegRec.Body.String())
	}
	webpBytes := []byte("RIFF\x1a\x00\x00\x00WEBPVP8 \x0e\x00\x00\x000\x01\x00\x9d\x01*\x01\x00\x01\x00\x02\x004%\xa4\x00\x03p\x00\xfe\xfb")
	webpRec := upload("photo.webp", webpBytes)
	if webpRec.Code != http.StatusCreated {
		t.Fatalf("valid WebP upload status = %d, want 201: %s", webpRec.Code, webpRec.Body.String())
	}

	// Non-image rejected with 415.
	badRec := upload("evil.png", []byte("<html>not an image</html>"))
	if badRec.Code != http.StatusUnsupportedMediaType {
		t.Fatalf("non-image upload status = %d, want 415", badRec.Code)
	}

	// Oversized file between 5 MB and 6 MB rejected with 413 by file size limit.
	midBig := make([]byte, (5<<20)+(200<<10))
	copy(midBig, pngBytes)
	midBigRec := upload("midbig.png", midBig)
	if midBigRec.Code != http.StatusRequestEntityTooLarge {
		t.Fatalf("5.2 MB upload status = %d, want 413: %s", midBigRec.Code, midBigRec.Body.String())
	}

	// Missing upload file returns JSON 404.
	missRec := doJSON(t, app.handler, http.MethodGet, "/uploads/nonexistent.jpg", nil)
	if missRec.Code != http.StatusNotFound {
		t.Fatalf("missing upload status = %d, want 404", missRec.Code)
	}

	// Encoded traversal rejected safely.
	encRec := doJSON(t, app.handler, http.MethodGet, "/uploads/%2e%2e/secret", nil)
	if encRec.Code != http.StatusBadRequest && encRec.Code != http.StatusNotFound {
		t.Fatalf("encoded traversal status = %d, want 400 or 404", encRec.Code)
	}

	// Verify seed_assets copy into UPLOAD_DIR on initial seed.
	seedDir := filepath.Join("..", "seed_assets")
	dir := t.TempDir()
	sUploadDir := filepath.Join(dir, "uploads")
	sDB, err := db.Open(context.Background(), db.OpenOptions{
		DBPath:        filepath.Join(dir, "daylapu.db"),
		UploadDir:     sUploadDir,
		SeedAssetsDir: seedDir,
	})
	if err != nil {
		t.Fatalf("open db with seed_assets: %v", err)
	}
	defer func() { _ = sDB.Close() }()

	sh := handler.NewHandler(handler.Dependencies{
		DB:          sDB,
		UploadDir:   sUploadDir,
		CORSOrigins: []string{"http://localhost:5173"},
	})
	for _, file := range []string{
		"seed-barsik.jpg", "seed-reks.jpg", "seed-laima.jpg", "seed-musya.jpg",
		"seed-baron.jpg", "seed-plyusha.jpg", "seed-snezhok.jpg", "seed-nora.jpg",
	} {
		r := doJSON(t, sh, http.MethodGet, "/uploads/"+file, nil)
		if r.Code != http.StatusOK {
			t.Fatalf("seeded asset %s status = %d, want 200", file, r.Code)
		}
	}
}

func TestAdoptionRequestsFlow(t *testing.T) {
	app := newTestApp(t)

	// Initial adoption_requests_count on GET /api/pets/1 is 0.
	initRec := doJSON(t, app.handler, http.MethodGet, "/api/pets/1", nil)
	if initRec.Code != http.StatusOK {
		t.Fatalf("GET /api/pets/1 status = %d, want 200", initRec.Code)
	}
	initDetail := decodeBody[struct {
		AdoptionRequestsCount int64 `json:"adoption_requests_count"`
	}](t, initRec)
	if initDetail.AdoptionRequestsCount != 0 {
		t.Fatalf("initial adoption_requests_count = %d, want 0", initDetail.AdoptionRequestsCount)
	}

	// Submit adoption request on open pet.
	adoptRec := doJSON(t, app.handler, http.MethodPost, "/api/pets/1/adopt", model.CreateAdoptionRequest{
		ApplicantName: "  Дарья Привалова  ",
		Contact:       "  @darya_private  ",
		Message:       "Есть опыт с кошками, готова приехать на знакомство.",
	})
	if adoptRec.Code != http.StatusCreated {
		t.Fatalf("POST /api/pets/1/adopt status = %d, want 201: %s", adoptRec.Code, adoptRec.Body.String())
	}
	adoptResp := decodeBody[struct {
		Request               model.AdoptionRequest `json:"request"`
		AdoptionRequestsCount int64                 `json:"adoption_requests_count"`
	}](t, adoptRec)
	if adoptResp.AdoptionRequestsCount != 1 {
		t.Fatalf("adoption_requests_count = %d, want 1", adoptResp.AdoptionRequestsCount)
	}
	if adoptResp.Request.PetID != 1 || adoptResp.Request.ApplicantName != "Дарья Привалова" || adoptResp.Request.Contact != "@darya_private" {
		t.Fatalf("unexpected trimmed adoption request: %+v", adoptResp.Request)
	}

	// Public GET /api/pets/1 increments count and does NOT leak applicant PII.
	afterRec := doJSON(t, app.handler, http.MethodGet, "/api/pets/1", nil)
	if afterRec.Code != http.StatusOK {
		t.Fatalf("GET /api/pets/1 after adopt status = %d, want 200", afterRec.Code)
	}
	rawDetail := afterRec.Body.String()
	if strings.Contains(rawDetail, "@darya_private") || strings.Contains(rawDetail, "Дарья Привалова") {
		t.Fatalf("GET /api/pets/1 leaked applicant PII: %s", rawDetail)
	}
	afterDetail := decodeBody[struct {
		AdoptionRequestsCount int64 `json:"adoption_requests_count"`
	}](t, afterRec)
	if afterDetail.AdoptionRequestsCount != 1 {
		t.Fatalf("after adoption_requests_count = %d, want 1", afterDetail.AdoptionRequestsCount)
	}

	// Allowed for closed fundraising pets too (seeded pet #7 Снежок is closed).
	closedRec := doJSON(t, app.handler, http.MethodPost, "/api/pets/7/adopt", model.CreateAdoptionRequest{
		ApplicantName: "Андрей",
		Contact:       "+375291234567",
		Message:       "",
	})
	if closedRec.Code != http.StatusCreated {
		t.Fatalf("POST /api/pets/7/adopt (closed pet) status = %d, want 201: %s", closedRec.Code, closedRec.Body.String())
	}

	// Invalid ID -> 400, missing pet -> 404, invalid body fields -> 400.
	if r := doJSON(t, app.handler, http.MethodPost, "/api/pets/abc/adopt", model.CreateAdoptionRequest{
		ApplicantName: "Анна",
		Contact:       "@anna",
	}); r.Code != http.StatusBadRequest {
		t.Fatalf("invalid id adopt status = %d, want 400", r.Code)
	}
	if r := doJSON(t, app.handler, http.MethodPost, "/api/pets/99999/adopt", model.CreateAdoptionRequest{
		ApplicantName: "Анна",
		Contact:       "@anna",
	}); r.Code != http.StatusNotFound {
		t.Fatalf("missing pet adopt status = %d, want 404", r.Code)
	}
	if r := doJSON(t, app.handler, http.MethodPost, "/api/pets/1/adopt", model.CreateAdoptionRequest{
		ApplicantName: "   ",
		Contact:       "@anna",
	}); r.Code != http.StatusBadRequest {
		t.Fatalf("empty applicant_name status = %d, want 400", r.Code)
	}
	if r := doJSON(t, app.handler, http.MethodPost, "/api/pets/1/adopt", model.CreateAdoptionRequest{
		ApplicantName: "Анна",
		Contact:       "ab",
	}); r.Code != http.StatusBadRequest {
		t.Fatalf("short contact status = %d, want 400", r.Code)
	}
}

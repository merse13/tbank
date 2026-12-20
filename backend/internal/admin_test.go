package internal_test

import (
	"bytes"
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"path/filepath"
	"testing"
	"time"

	"github.com/merse13/tbank/backend/internal/db"
	"github.com/merse13/tbank/backend/internal/handler"
	"github.com/merse13/tbank/backend/internal/model"
)

const (
	testAdminUser = "admin"
	testAdminPass = "super-secret-test-pass"
)

func newAdminTestApp(t *testing.T, password string) *testApp {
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
		DB:              sqlDB,
		UploadDir:       uploadDir,
		CORSOrigins:     []string{"http://localhost:5173"},
		AdminUsername:   testAdminUser,
		AdminPassword:   password,
		AdminSessionTTL: time.Hour,
	})
	return &testApp{
		handler:   h,
		sqlDB:     sqlDB,
		dbPath:    dbPath,
		uploadDir: uploadDir,
	}
}

func doAuthJSON(t *testing.T, h http.Handler, method, target, token string, body any) *httptest.ResponseRecorder {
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
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	return rec
}

func loginAdmin(t *testing.T, h http.Handler) string {
	t.Helper()
	rec := doJSON(t, h, http.MethodPost, "/api/admin/login", map[string]string{
		"username": testAdminUser,
		"password": testAdminPass,
	})
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 login, got %d: %s", rec.Code, rec.Body.String())
	}
	resp := decodeBody[struct {
		Token     string `json:"token"`
		Username  string `json:"username"`
		ExpiresAt string `json:"expires_at"`
	}](t, rec)
	if resp.Token == "" || resp.Username != testAdminUser || resp.ExpiresAt == "" {
		t.Fatalf("unexpected login response: %+v", resp)
	}
	return resp.Token
}

func TestAdminDisabledWhenPasswordUnset(t *testing.T) {
	app := newAdminTestApp(t, "")

	rec := doJSON(t, app.handler, http.MethodPost, "/api/admin/login", map[string]string{
		"username": testAdminUser,
		"password": "anything",
	})
	if rec.Code != http.StatusServiceUnavailable {
		t.Fatalf("expected 503 on login when disabled, got %d: %s", rec.Code, rec.Body.String())
	}
	errResp := decodeBody[model.ErrorResponse](t, rec)
	if errResp.Error.Code != model.ErrCodeAdminDisabled {
		t.Fatalf("expected ADMIN_DISABLED, got %q", errResp.Error.Code)
	}

	rec = doAuthJSON(t, app.handler, http.MethodGet, "/api/admin/overview", "", nil)
	if rec.Code != http.StatusServiceUnavailable {
		t.Fatalf("expected 503 on overview when disabled, got %d: %s", rec.Code, rec.Body.String())
	}
}

func TestAdminAuthLifecycleAndRestartPersistence(t *testing.T) {
	app := newAdminTestApp(t, testAdminPass)

	// Missing token -> 401.
	rec := doAuthJSON(t, app.handler, http.MethodGet, "/api/admin/me", "", nil)
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 without token, got %d", rec.Code)
	}

	// Wrong password -> 401.
	rec = doJSON(t, app.handler, http.MethodPost, "/api/admin/login", map[string]string{
		"username": testAdminUser,
		"password": "wrong",
	})
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 with wrong password, got %d", rec.Code)
	}

	token := loginAdmin(t, app.handler)

	// Session survives server handler rebuild (restart simulation).
	restarted := handler.NewHandler(handler.Dependencies{
		DB:              app.sqlDB,
		UploadDir:       app.uploadDir,
		CORSOrigins:     []string{"http://localhost:5173"},
		AdminUsername:   testAdminUser,
		AdminPassword:   testAdminPass,
		AdminSessionTTL: time.Hour,
	})

	rec = doAuthJSON(t, restarted, http.MethodGet, "/api/admin/me", token, nil)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 on /me after restart, got %d: %s", rec.Code, rec.Body.String())
	}
	me := decodeBody[model.AdminSession](t, rec)
	if me.Username != testAdminUser {
		t.Fatalf("expected username %q, got %q", testAdminUser, me.Username)
	}

	// CORS preflight permits PATCH, DELETE, Authorization.
	req := httptest.NewRequest(http.MethodOptions, "/api/admin/pets/1", nil)
	req.Header.Set("Origin", "http://localhost:5173")
	rec = httptest.NewRecorder()
	restarted.ServeHTTP(rec, req)
	if rec.Code != http.StatusNoContent {
		t.Fatalf("expected 204 preflight, got %d", rec.Code)
	}
	if got := rec.Header().Get("Access-Control-Allow-Methods"); got != "GET, POST, PATCH, DELETE, OPTIONS" {
		t.Fatalf("unexpected allow-methods: %q", got)
	}
	if got := rec.Header().Get("Access-Control-Allow-Headers"); got != "Content-Type, Accept, Authorization" {
		t.Fatalf("unexpected allow-headers: %q", got)
	}

	// Logout revokes token.
	rec = doAuthJSON(t, restarted, http.MethodPost, "/api/admin/logout", token, nil)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 on logout, got %d: %s", rec.Code, rec.Body.String())
	}
	rec = doAuthJSON(t, restarted, http.MethodGet, "/api/admin/me", token, nil)
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 after logout, got %d", rec.Code)
	}
}

func TestAdminAdoptionRequestsWorkflow(t *testing.T) {
	app := newAdminTestApp(t, testAdminPass)
	token := loginAdmin(t, app.handler)

	// Submit adoption request via public endpoint.
	rec := doJSON(t, app.handler, http.MethodPost, "/api/pets/1/adopt", map[string]string{
		"applicant_name": "Мария",
		"contact":        "@maria_minsk",
		"message":        "Хотим познакомиться в выходные.",
	})
	if rec.Code != http.StatusCreated {
		t.Fatalf("expected 201 adopt create, got %d: %s", rec.Code, rec.Body.String())
	}
	created := decodeBody[struct {
		Request model.AdoptionRequest `json:"request"`
	}](t, rec)
	if created.Request.Status != model.AdoptionStatusNew {
		t.Fatalf("expected default status 'new', got %q", created.Request.Status)
	}

	// Public pet detail must still not expose PII.
	rec = doJSON(t, app.handler, http.MethodGet, "/api/pets/1", nil)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 public pet detail, got %d", rec.Code)
	}
	if bytes.Contains(rec.Body.Bytes(), []byte("@maria_minsk")) {
		t.Fatalf("public pet detail leaked applicant contact")
	}

	// Filter by status & Cyrillic query in admin endpoint.
	rec = doAuthJSON(t, app.handler, http.MethodGet, "/api/admin/adoption-requests?status=new&q=мария", token, nil)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 list adoptions, got %d: %s", rec.Code, rec.Body.String())
	}
	list := decodeBody[struct {
		Items []model.AdoptionRequestWithPet `json:"items"`
		Total int                            `json:"total"`
	}](t, rec)
	if list.Total != 1 || len(list.Items) != 1 || list.Items[0].Contact != "@maria_minsk" {
		t.Fatalf("unexpected adoption list: %+v", list)
	}

	// Reject empty PATCH.
	rec = doAuthJSON(t, app.handler, http.MethodPatch, fmt.Sprintf("/api/admin/adoption-requests/%d", created.Request.ID), token, map[string]any{})
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 on empty patch, got %d", rec.Code)
	}

	// Update status and note.
	rec = doAuthJSON(t, app.handler, http.MethodPatch, fmt.Sprintf("/api/admin/adoption-requests/%d", created.Request.ID), token, map[string]string{
		"status":     "approved",
		"admin_note": "Созвонились, встреча в субботу",
	})
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 patch adoption, got %d: %s", rec.Code, rec.Body.String())
	}
	updated := decodeBody[struct {
		Request model.AdoptionRequestWithPet `json:"request"`
	}](t, rec)
	if updated.Request.Status != "approved" || updated.Request.AdminNote != "Созвонились, встреча в субботу" {
		t.Fatalf("unexpected updated adoption: %+v", updated.Request)
	}

	// Overview reflects approved status.
	rec = doAuthJSON(t, app.handler, http.MethodGet, "/api/admin/overview", token, nil)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 overview, got %d", rec.Code)
	}
	ov := decodeBody[model.AdminOverview](t, rec)
	if ov.AdoptionRequestsTotal != 1 || ov.AdoptionRequestsByStatus.Approved != 1 {
		t.Fatalf("unexpected overview adoption counts: %+v", ov)
	}

	// Delete adoption request.
	rec = doAuthJSON(t, app.handler, http.MethodDelete, fmt.Sprintf("/api/admin/adoption-requests/%d", created.Request.ID), token, nil)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 delete adoption, got %d: %s", rec.Code, rec.Body.String())
	}
}

func TestAdminPetsUpdateDeleteAndConflict(t *testing.T) {
	app := newAdminTestApp(t, testAdminPass)
	token := loginAdmin(t, app.handler)

	// Create clean pet via admin endpoint.
	rec := doAuthJSON(t, app.handler, http.MethodPost, "/api/admin/pets", token, map[string]any{
		"name":         "Тестовый Кот",
		"species":      "cat",
		"age":          "1 год",
		"shelter_name": "Добрый Дом",
		"description":  "Спокойный котик, нужна прививка и базовый осмотр.",
		"photo_url":    "/uploads/seed-barsik.jpg",
		"goal_amount":  100,
		"is_urgent":    false,
	})
	if rec.Code != http.StatusCreated {
		t.Fatalf("expected 201 create pet, got %d: %s", rec.Code, rec.Body.String())
	}
	created := decodeBody[struct {
		Pet model.Pet `json:"pet"`
	}](t, rec)
	petID := created.Pet.ID

	// Link an expense to verify ON DELETE SET NULL keeps ledger history.
	rec = doAuthJSON(t, app.handler, http.MethodPost, "/api/admin/expenses", token, map[string]any{
		"pet_id":   petID,
		"category": "medical",
		"title":    "Прививка тестовому коту",
		"amount":   35,
		"spent_at": "2026-12-20",
	})
	if rec.Code != http.StatusCreated {
		t.Fatalf("expected 201 create expense, got %d: %s", rec.Code, rec.Body.String())
	}
	expCreated := decodeBody[struct {
		Expense model.ExpenseWithPet `json:"expense"`
	}](t, rec)

	// Update pet fields (urgent + closed).
	rec = doAuthJSON(t, app.handler, http.MethodPatch, fmt.Sprintf("/api/admin/pets/%d", petID), token, map[string]any{
		"is_urgent":   true,
		"goal_amount": 150,
		"status":      "closed",
	})
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 update pet, got %d: %s", rec.Code, rec.Body.String())
	}
	updated := decodeBody[struct {
		Pet model.Pet `json:"pet"`
	}](t, rec)
	if !updated.Pet.IsUrgent || updated.Pet.GoalAmount != 150 || updated.Pet.Status != "closed" {
		t.Fatalf("unexpected updated pet: %+v", updated.Pet)
	}

	// Admin pets list returns enriched counters.
	rec = doAuthJSON(t, app.handler, http.MethodGet, "/api/admin/pets?q=тестовый", token, nil)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 admin pets list, got %d", rec.Code)
	}
	adminPets := decodeBody[struct {
		Items []model.AdminPetItem `json:"items"`
		Total int                  `json:"total"`
	}](t, rec)
	if adminPets.Total != 1 || adminPets.Items[0].ExpensesTotal != 35 {
		t.Fatalf("unexpected admin pets list: %+v", adminPets)
	}

	// Deleting a seeded pet with donations must return 409 CONFLICT.
	rec = doAuthJSON(t, app.handler, http.MethodDelete, "/api/admin/pets/1", token, nil)
	if rec.Code != http.StatusConflict {
		t.Fatalf("expected 409 conflict deleting pet with donations, got %d: %s", rec.Code, rec.Body.String())
	}

	// Deleting the clean pet succeeds and unlinks the expense instead of deleting it.
	rec = doAuthJSON(t, app.handler, http.MethodDelete, fmt.Sprintf("/api/admin/pets/%d", petID), token, nil)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 delete clean pet, got %d: %s", rec.Code, rec.Body.String())
	}

	rec = doAuthJSON(t, app.handler, http.MethodGet, "/api/admin/expenses", token, nil)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 list expenses, got %d", rec.Code)
	}
	exps := decodeBody[struct {
		Items []model.ExpenseWithPet `json:"items"`
	}](t, rec)
	var found bool
	for _, e := range exps.Items {
		if e.ID == expCreated.Expense.ID {
			found = true
			if e.PetID != nil {
				t.Fatalf("expected expense pet_id to be nil after pet deletion, got %v", *e.PetID)
			}
		}
	}
	if !found {
		t.Fatalf("expected expense %d to remain after pet deletion", expCreated.Expense.ID)
	}
}

func TestAdminExpensesPatchNullPetAndDelete(t *testing.T) {
	app := newAdminTestApp(t, testAdminPass)
	token := loginAdmin(t, app.handler)

	rec := doAuthJSON(t, app.handler, http.MethodPost, "/api/admin/expenses", token, map[string]any{
		"pet_id":      1,
		"category":    "food",
		"title":       "Сухой корм 5кг",
		"amount":      50,
		"receipt_url": "/uploads/seed-barsik.jpg",
		"spent_at":    "2026-12-19",
	})
	if rec.Code != http.StatusCreated {
		t.Fatalf("expected 201 create expense, got %d: %s", rec.Code, rec.Body.String())
	}
	created := decodeBody[struct {
		Expense model.ExpenseWithPet `json:"expense"`
	}](t, rec)

	// Omit pet_id -> keeps pet_id=1.
	rec = doAuthJSON(t, app.handler, http.MethodPatch, fmt.Sprintf("/api/admin/expenses/%d", created.Expense.ID), token, map[string]any{
		"amount": 75,
	})
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 patch amount, got %d: %s", rec.Code, rec.Body.String())
	}
	patched := decodeBody[struct {
		Expense model.ExpenseWithPet `json:"expense"`
	}](t, rec)
	if patched.Expense.Amount != 75 || patched.Expense.PetID == nil || *patched.Expense.PetID != 1 {
		t.Fatalf("expected amount=75 and pet_id=1 preserved, got %+v", patched.Expense)
	}

	// Explicit pet_id: null and receipt_url: "" -> clears both.
	rec = doAuthJSON(t, app.handler, http.MethodPatch, fmt.Sprintf("/api/admin/expenses/%d", created.Expense.ID), token, map[string]any{
		"pet_id":      nil,
		"receipt_url": "",
	})
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 patch null pet_id, got %d: %s", rec.Code, rec.Body.String())
	}
	unlinked := decodeBody[struct {
		Expense model.ExpenseWithPet `json:"expense"`
	}](t, rec)
	if unlinked.Expense.PetID != nil || unlinked.Expense.ReceiptURL != "" {
		t.Fatalf("expected pet_id=nil and empty receipt_url, got %+v", unlinked.Expense)
	}

	// Delete expense.
	rec = doAuthJSON(t, app.handler, http.MethodDelete, fmt.Sprintf("/api/admin/expenses/%d", created.Expense.ID), token, nil)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 delete expense, got %d: %s", rec.Code, rec.Body.String())
	}
}

func TestAdminDonationsListAndDeleteReopensClosedPet(t *testing.T) {
	app := newAdminTestApp(t, testAdminPass)
	token := loginAdmin(t, app.handler)

	// Create a pet with small goal=50.
	rec := doAuthJSON(t, app.handler, http.MethodPost, "/api/admin/pets", token, map[string]any{
		"name":         "Лучик",
		"species":      "dog",
		"age":          "2 года",
		"shelter_name": "Верность",
		"description":  "Нужен осмотр и корм на две недели передержки.",
		"photo_url":    "/uploads/seed-reks.jpg",
		"goal_amount":  50,
		"is_urgent":    true,
	})
	if rec.Code != http.StatusCreated {
		t.Fatalf("expected 201 create pet, got %d: %s", rec.Code, rec.Body.String())
	}
	petID := decodeBody[struct {
		Pet model.Pet `json:"pet"`
	}](t, rec).Pet.ID

	// Donate 50 -> auto-closes fundraiser.
	rec = doJSON(t, app.handler, http.MethodPost, "/api/donations", map[string]any{
		"pet_id":     petID,
		"donor_name": "Анна",
		"amount":     50,
	})
	if rec.Code != http.StatusCreated {
		t.Fatalf("expected 201 donate, got %d: %s", rec.Code, rec.Body.String())
	}
	donResp := decodeBody[struct {
		Donation model.Donation `json:"donation"`
		Pet      model.Pet      `json:"pet"`
	}](t, rec)
	if donResp.Pet.Status != model.StatusClosed {
		t.Fatalf("expected pet to auto-close, got %q", donResp.Pet.Status)
	}

	// Admin lists donations filtered by pet_id with pagination metadata.
	rec = doAuthJSON(t, app.handler, http.MethodGet, fmt.Sprintf("/api/admin/donations?pet_id=%d&limit=10&offset=0", petID), token, nil)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 admin donations, got %d: %s", rec.Code, rec.Body.String())
	}
	donList := decodeBody[struct {
		Items  []model.DonationWithPet `json:"items"`
		Total  int64                   `json:"total"`
		Offset int                     `json:"offset"`
	}](t, rec)
	if donList.Total != 1 || len(donList.Items) != 1 || donList.Items[0].ID != donResp.Donation.ID {
		t.Fatalf("unexpected admin donations list: %+v", donList)
	}

	// Admin searches donations across all pages using case-insensitive Cyrillic q.
	rec = doAuthJSON(t, app.handler, http.MethodGet, "/api/admin/donations?q="+url.QueryEscape("лучик")+"&limit=1&offset=0", token, nil)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 admin donations search by pet, got %d: %s", rec.Code, rec.Body.String())
	}
	searchPetList := decodeBody[struct {
		Items  []model.DonationWithPet `json:"items"`
		Total  int64                   `json:"total"`
		Offset int                     `json:"offset"`
	}](t, rec)
	if searchPetList.Total != 1 || len(searchPetList.Items) != 1 || searchPetList.Items[0].ID != donResp.Donation.ID {
		t.Fatalf("unexpected admin donations search by pet: %+v", searchPetList)
	}

	rec = doAuthJSON(t, app.handler, http.MethodGet, "/api/admin/donations?q="+url.QueryEscape("анна")+"&limit=1&offset=1", token, nil)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 admin donations search page 2, got %d: %s", rec.Code, rec.Body.String())
	}
	searchSecondPage := decodeBody[struct {
		Items  []model.DonationWithPet `json:"items"`
		Total  int64                   `json:"total"`
		Offset int                     `json:"offset"`
	}](t, rec)
	if searchSecondPage.Total != 2 || len(searchSecondPage.Items) != 1 || searchSecondPage.Items[0].DonorName != "Анна" {
		t.Fatalf("expected total=2 and second Anna donation on page 2, got %+v", searchSecondPage)
	}

	rec = doAuthJSON(t, app.handler, http.MethodGet, "/api/admin/donations?q="+url.QueryEscape("анна")+"&limit=1&offset=2", token, nil)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 admin donations search past end, got %d: %s", rec.Code, rec.Body.String())
	}
	searchEmptyPage := decodeBody[struct {
		Items  []model.DonationWithPet `json:"items"`
		Total  int64                   `json:"total"`
		Offset int                     `json:"offset"`
	}](t, rec)
	if searchEmptyPage.Total != 2 || len(searchEmptyPage.Items) != 0 {
		t.Fatalf("expected total=2 and empty slice for offset beyond matches, got %+v", searchEmptyPage)
	}

	// Admin deletes the donation -> collected_amount=0 and pet reopens.
	rec = doAuthJSON(t, app.handler, http.MethodDelete, fmt.Sprintf("/api/admin/donations/%d", donResp.Donation.ID), token, nil)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 delete donation, got %d: %s", rec.Code, rec.Body.String())
	}
	delResp := decodeBody[struct {
		Pet model.Pet `json:"pet"`
	}](t, rec)
	if delResp.Pet.CollectedAmount != 0 || delResp.Pet.Status != model.StatusOpen {
		t.Fatalf("expected pet reopened with collected=0, got %+v", delResp.Pet)
	}
}

func TestLegacyAdoptionRequestsMigration(t *testing.T) {
	dir := t.TempDir()
	dbPath := filepath.Join(dir, "legacy.db")
	uploadDir := filepath.Join(dir, "uploads")

	rawDB, err := sql.Open("sqlite", dbPath)
	if err != nil {
		t.Fatalf("open legacy sqlite: %v", err)
	}
	legacyDDL := `
CREATE TABLE pets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    species TEXT NOT NULL CHECK(species IN ('cat', 'dog', 'other')),
    age TEXT NOT NULL,
    shelter_name TEXT NOT NULL,
    description TEXT NOT NULL,
    photo_url TEXT NOT NULL,
    goal_amount INTEGER NOT NULL CHECK(goal_amount > 0),
    collected_amount INTEGER NOT NULL DEFAULT 0 CHECK(collected_amount >= 0),
    status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open', 'closed')),
    is_urgent INTEGER NOT NULL DEFAULT 0 CHECK(is_urgent IN (0, 1)),
    created_at TEXT NOT NULL
);
CREATE TABLE adoption_requests (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    pet_id INTEGER NOT NULL REFERENCES pets(id) ON DELETE RESTRICT,
    applicant_name TEXT NOT NULL,
    contact TEXT NOT NULL,
    message TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
);
INSERT INTO pets (name, species, age, shelter_name, description, photo_url, goal_amount, collected_amount, status, is_urgent, created_at)
VALUES ('Барсик', 'cat', '2 года', 'Добрый Дом', 'Старый питомец для проверки миграции.', '/uploads/seed-barsik.jpg', 100, 0, 'open', 0, '2026-12-01T10:00:00Z');
INSERT INTO adoption_requests (pet_id, applicant_name, contact, message, created_at)
VALUES (1, 'Иван', '+375291112233', 'Старая заявка', '2026-12-02T12:00:00Z');
`
	if _, err := rawDB.Exec(legacyDDL); err != nil {
		_ = rawDB.Close()
		t.Fatalf("seed legacy db: %v", err)
	}
	_ = rawDB.Close()

	migratedDB, err := db.Open(context.Background(), db.OpenOptions{
		DBPath:        dbPath,
		UploadDir:     uploadDir,
		SeedAssetsDir: "",
	})
	if err != nil {
		t.Fatalf("db.Open failed on legacy db: %v", err)
	}
	defer func() { _ = migratedDB.Close() }()

	var status, note, updatedAt string
	if err := migratedDB.QueryRow(
		"SELECT status, admin_note, updated_at FROM adoption_requests WHERE id = 1",
	).Scan(&status, &note, &updatedAt); err != nil {
		t.Fatalf("query migrated row: %v", err)
	}
	if status != "new" || note != "" || updatedAt != "2026-12-02T12:00:00Z" {
		t.Fatalf("unexpected migrated values: status=%q note=%q updatedAt=%q", status, note, updatedAt)
	}
}

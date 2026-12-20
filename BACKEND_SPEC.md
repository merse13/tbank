# Backend Specification — Dai Lapu (`backend/`)

> **Status:** Draft for independent agent verification  
> **Source of truth:** [AGENTS.md](AGENTS.md), [PLAN.md](PLAN.md), and `/grill-me` design decisions  
> **Scope:** Track 1 (`backend/**`) — REST API v1, SQLite persistence, local file uploads, CSV export, seed data, and automated tests

---

## 1. Confirmed Decisions & Clarifications Over `AGENTS.md`

The following decisions resolve ambiguities left open in `AGENTS.md` / `PLAN.md`. The reviewing agent should explicitly verify each one:

1. **HTTP Router:** Standard library `net/http` (`http.ServeMux` with Go 1.22+ method/path routing, e.g. `GET /api/pets/{id}`). No third-party router (`chi`, `gin`, etc.).
2. **Donation to closed pet (`status == 'closed'`):** **Rejected** with `400 VALIDATION_ERROR` (`"Fundraiser is already closed"`). Overfunding is allowed only on the single atomic donation that transitions `open -> closed` (i.e., `collected_amount + amount >= goal_amount`).
3. **`.env` loading:** Look up `./.env` first, then `../.env` (since standard run command is `cd backend && go run ./cmd/server`). Ignore missing-file errors; real process env vars always take precedence (`godotenv.Load` default behavior).
4. **Offline seed photos:** Store seed image files in `backend/seed_assets/` (JPEG/PNG/WebP). On initial seed (only when `COUNT(*) FROM pets == 0`), copy each referenced file into `UPLOAD_DIR` and set `photo_url = "/uploads/<filename>"`. Skip copying if the target file already exists in `UPLOAD_DIR`.
5. **Testing scope:** Automated Go tests (`httptest` + temporary SQLite file via `t.TempDir()`) covering critical flows, plus a manual `curl` smoke check and restart persistence check.

---

## 2. Tech Stack & Dependencies

- **Go version:** `go 1.22` in `go.mod` for team compatibility (Go `1.22+` toolchain required; local machine may run a newer minor version).
- **Module path:** `github.com/merse13/tbank/backend`
- **Dependencies (keep minimal):**
  - `modernc.org/sqlite` — pure-Go SQLite driver (zero CGO)
  - `github.com/google/uuid` — random UUID filenames for uploads
  - `github.com/joho/godotenv` — optional `.env` loader
- **Standard library:** `net/http`, `database/sql`, `encoding/json`, `encoding/csv`, `log/slog`, `embed`, `time`, `os`, `path/filepath`, `io`, `strings`, `strconv`.

---

## 3. Package Layout

```text
backend/
├── go.mod
├── go.sum
├── cmd/
│   └── server/
│       └── main.go              # Entrypoint, graceful shutdown (SIGINT/SIGTERM), wiring
├── seed_assets/                 # Offline pet photos (seed-*.jpg|png|webp)
└── internal/
    ├── config/
    │   └── config.go            # Env loading (./.env -> ../.env -> defaults)
    ├── db/
    │   ├── db.go                # Open SQLite, pragmas, mkdir, migrate, seed trigger
    │   ├── schema.sql           # Embedded DDL (//go:embed schema.sql)
    │   └── seed.go              # Idempotent seed + copy seed_assets -> UPLOAD_DIR
    ├── model/
    │   └── model.go             # Domain entities, DTOs, enums, error codes
    ├── repository/
    │   ├── db.go                # Shared querier interface (*sql.DB / *sql.Tx)
    │   ├── pet.go               # Pet queries + filter builder
    │   ├── donation.go          # Atomic donation tx + feed query
    │   ├── expense.go           # Expense insert/list + pet existence check
    │   ├── adoption.go          # Adoption request insert + count
    │   ├── summary.go           # SQL aggregations for /api/summary
    │   └── report.go            # Chronological UNION ALL query for CSV export
    ├── service/
    │   ├── errors.go            # Typed domain errors (AppError{Status, Code, Message})
    │   ├── validation.go        # Input validation helpers (UTF-8 rune length, URL, date)
    │   ├── pet.go
    │   ├── donation.go
    │   ├── expense.go
    │   ├── adoption.go
    │   ├── summary.go
    │   └── report.go
    ├── handler/
    │   ├── response.go          # writeJSON, writeError, decodeJSON, parseIDParam
    │   ├── router.go            # Register all routes on *http.ServeMux
    │   ├── health.go
    │   ├── pet.go
    │   ├── donation.go
    │   ├── expense.go
    │   ├── adoption.go
    │   ├── summary.go
    │   ├── upload.go            # POST /api/uploads & GET /uploads/{filename}
    │   └── report.go            # GET /api/reports/export.csv
    ├── middleware/
    │   └── middleware.go        # Recovery, RequestLogger, CORS
    └── app_test.go              # End-to-end HTTP integration tests against temp SQLite
```

> **Note:** Keep `handler/router.go` exposing `NewHandler(...) http.Handler` so `app_test.go` exercises the exact same middleware + mux + services + repositories + SQLite stack as `cmd/server/main.go`.

---

## 4. Configuration (`internal/config`)

| Env Var | Type | Default | Notes |
| --- | --- | --- | --- |
| `PORT` | `string` | `"8080"` | Listen address `":" + PORT` |
| `DB_PATH` | `string` | `"./data/daylapu.db"` | Parent dir auto-created via `os.MkdirAll` |
| `UPLOAD_DIR` | `string` | `"./uploads"` | Auto-created via `os.MkdirAll` |
| `CORS_ORIGINS` | `[]string` | `["http://localhost:5173"]` | Comma-separated, trimmed, empty entries ignored |
| `SEED_ASSETS_DIR` | `string` | `"./seed_assets"` | Optional override for tests |

Load sequence:
1. If `./.env` exists, call `godotenv.Load("./.env")`.
2. Else if `../.env` exists, call `godotenv.Load("../.env")`.
3. Read values from `os.Getenv` with defaults above.

---

## 5. SQLite Database & Seeding (`internal/db`)

### 5.1 Open & Pragmas
Open with driver name `"sqlite"` (`modernc.org/sqlite`):
- Create parent directory of `DB_PATH` (`os.MkdirAll(filepath.Dir(dbPath), 0o755)`).
- Create `UPLOAD_DIR` (`os.MkdirAll(uploadDir, 0o755)`).
- Execute immediately after `sql.Open`:
  ```sql
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;
  PRAGMA busy_timeout = 5000;
  ```
- Call `db.SetMaxOpenConns(1)`.
- Call `db.PingContext(ctx)` before returning.

### 5.2 Schema (`schema.sql`, embedded)
Exact match to `AGENTS.md`:
- `pets`: `id`, `name`, `species` (`cat|dog|other`), `age`, `shelter_name`, `description`, `photo_url`, `goal_amount > 0`, `collected_amount >= 0`, `status` (`open|closed`), `is_urgent` (`0|1`), `created_at` (RFC3339 UTC).
- `donations`: `id`, `pet_id` (`NOT NULL REFERENCES pets(id) ON DELETE RESTRICT`), `donor_name`, `is_anonymous` (`0|1`), `amount > 0`, `purpose`, `message`, `created_at` (RFC3339 UTC).
- `expenses`: `id`, `pet_id` (`NULLABLE REFERENCES pets(id) ON DELETE SET NULL`), `category` (`food|medical|shelter|sterilization|other`), `title`, `amount > 0`, `receipt_url`, `spent_at` (`YYYY-MM-DD`), `created_at` (RFC3339 UTC).
- `adoption_requests`: `id`, `pet_id` (`NOT NULL REFERENCES pets(id) ON DELETE RESTRICT`), `applicant_name`, `contact`, `message`, `created_at` (RFC3339 UTC).

### 5.3 Idempotent Seed Invariants
Run inside a transaction only if `SELECT COUNT(*) FROM pets` equals `0`:
- **8 Russian-language pets** covering:
  - `species`: cats (3), dogs (4), other (1 — e.g. rabbit or ferret)
  - `status`: mix of `open` (6) and `closed` (2)
  - `is_urgent`: 2–3 urgent open pets
  - Realistic Belarusian shelter names (e.g. `Добрый Дом`, `Шанс на жизнь`, `Хвостики Минска`, `Лапа помощи`)
- **Initial donations** matching **every** pet's `collected_amount`:
  - For every pet `p`, `SUM(donations.amount WHERE pet_id = p.id) == p.collected_amount`.
  - If `p.status == 'closed'`, `p.collected_amount >= p.goal_amount`.
  - If `p.status == 'open'`, `p.collected_amount < p.goal_amount`.
  - Include mix of named and anonymous (`is_anonymous = 1`, `donor_name = "Аноним"`), with wishes (`message`) and purposes (`purpose`).
- **6 expenses** covering **all 5 categories** (`medical`, `food`, `shelter`, `sterilization`, `other`), mix of linked `pet_id` and `pet_id = NULL` (general shelter expense).
- Ensure total seeded collected > total seeded spent so `balance > 0` on first launch.
- **Seed assets:** Copy files from `SEED_ASSETS_DIR` to `UPLOAD_DIR` (if destination does not exist) before/during seed. If a specific asset file is missing during tests, log a warning rather than failing the whole server startup.

---

## 6. JSON Models & Contract Rules (`internal/model`)

- **Monetary amounts:** `int64` (integer BYN).
- **Timestamps:** `string` in RFC3339 UTC (`time.Now().UTC().Format(time.RFC3339)`).
- **`spent_at`:** `string` in `YYYY-MM-DD`.
- **Empty lists:** Always serialize as `[]`, **never `null`**.
- **Nullable `pet_id` / `pet_name` on expenses:** `*int64` and `*string` (serialize as JSON `null` when absent).
- **`is_urgent` / `is_anonymous`:** stored as `0|1` in SQLite, serialized as JSON `bool`.

### Error Envelope (all non-2xx API responses)
```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Human-readable error message"
  }
}
```
Codes & HTTP statuses:
- `VALIDATION_ERROR` -> `400`
- `NOT_FOUND` -> `404`
- `PAYLOAD_TOO_LARGE` -> `413`
- `UNSUPPORTED_MEDIA_TYPE` -> `415`
- `INTERNAL_ERROR` -> `500`

### Struct Shapes (matching `AGENTS.md` 1:1)
- `Pet`: `id`, `name`, `species`, `age`, `shelter_name`, `description`, `photo_url`, `goal_amount`, `collected_amount`, `status`, `is_urgent`, `created_at`
- `Donation`: `id`, `pet_id`, `donor_name`, `is_anonymous`, `amount`, `purpose`, `message`, `created_at`
- `DonationWithPet`: embeds `Donation` + `pet_name`
- `Expense`: `id`, `pet_id` (`*int64`), `category`, `title`, `amount`, `receipt_url`, `spent_at`, `created_at`
- `ExpenseWithPet`: embeds `Expense` + `pet_name` (`*string`)
- `AdoptionRequest`: `id`, `pet_id`, `applicant_name`, `contact`, `message`, `created_at`
- `CategoryTotal`: `category`, `amount`
- `Summary`: `total_collected`, `total_spent`, `balance`, `donations_count`, `pets_total`, `pets_closed`, `expenses_by_category` (`[]CategoryTotal`, ordered by `amount DESC`, never `null`)

---

## 7. Middleware (`internal/middleware`)

Execution order (outermost -> innermost):
1. **`Recovery`:** catches any panic, logs stack trace via `slog.Error`, responds `500 INTERNAL_ERROR` JSON.
2. **`RequestLogger`:** wraps `http.ResponseWriter` to capture status code, logs `method`, `path`, `status`, `duration_ms` via `slog.Info`.
3. **`CORS`:**
   - Reads `CORS_ORIGINS`.
   - If `CORS_ORIGINS` contains `*`, set `Access-Control-Allow-Origin: *` (do not reflect arbitrary origins).
   - Otherwise, if `Origin` matches an allowed origin, set `Access-Control-Allow-Origin: <origin>` and `Vary: Origin`.
   - Set:
     - `Access-Control-Allow-Methods: GET, POST, OPTIONS`
     - `Access-Control-Allow-Headers: Content-Type, Accept`
   - For `OPTIONS` preflight, responds `204 No Content`.

---

## 8. Endpoint-by-Endpoint Specification

### General Request Handling
- JSON request bodies limited to `1 MB` via `http.MaxBytesReader`; exceeding the limit (`*http.MaxBytesError`) returns `413 PAYLOAD_TOO_LARGE`.
- Malformed JSON, wrong field types, or trailing garbage -> `400 VALIDATION_ERROR`. Unknown fields are ignored to avoid brittle client/server coupling.
- Save trimmed string values (`strings.TrimSpace`) to SQLite for all validated text fields.
- Invalid numeric `{id}` path param (`<= 0` or non-integer) -> `400 VALIDATION_ERROR`.
- String length validation counts **Unicode runes** (`utf8.RuneCountInString(strings.TrimSpace(s))`), not raw UTF-8 bytes (critical for Cyrillic!).
- Unknown API routes under `/api/` return JSON `404 NOT_FOUND` (not default plain-text Go 404). Register a catch-all `/api/` handler on `ServeMux` (and return JSON `405` or `404` for unsupported methods on matched `/api/` routes rather than plain text).

### 8.1 `GET /api/health`
- Calls `db.PingContext(ctx)`.
- `200`: `{ "status": "ok", "db": "ok" }`
- `500`: `INTERNAL_ERROR` if ping fails.

### 8.2 `GET /api/pets`
- Query params (all optional; trimmed):
  - `species`: must be `cat|dog|other` if non-empty (else `400 VALIDATION_ERROR`).
  - `status`: must be `open|closed` if non-empty (else `400 VALIDATION_ERROR`).
  - `urgent`: must be `true|false` if non-empty (else `400 VALIDATION_ERROR`).
  - `q`: case-insensitive substring match against `name`, `description`, `shelter_name`.
    - **Important SQLite note:** SQLite's `LOWER()`/`LIKE` only case-folds ASCII by default, NOT Cyrillic! Handle case-insensitive Cyrillic search cleanly (filter normalized `strings.ToLower` in Go after querying filtered rows; guarantees Russian search like `"барсик"` matches `"Барсик"`).
- Sort order:
  1. `CASE WHEN status = 'open' AND is_urgent = 1 THEN 0 WHEN status = 'open' THEN 1 ELSE 2 END ASC`
  2. `created_at DESC, id DESC`
- `200`: `{ "items": Pet[], "total": int }`

### 8.3 `GET /api/pets/{id}`
- `400` if `id` is not a positive integer.
- `404` if pet does not exist.
- `200`: `{ "pet": Pet, "donations": Donation[], "expenses": Expense[], "adoption_requests_count": int }`
  - `donations` sorted by `created_at DESC, id DESC`.
  - `expenses` sorted by `spent_at DESC, created_at DESC, id DESC`.
  - `adoption_requests_count` is `COUNT(*)` from `adoption_requests WHERE pet_id = ?` (never expose applicant PII/contacts on this public endpoint).
  - Both arrays serialized as `[]` if empty.

### 8.4 `POST /api/pets`
- Body fields & validation:
  - `name`: required, 2..80 runes
  - `species`: required, `cat|dog|other`
  - `age`: required, 1..40 runes
  - `shelter_name`: required, 2..80 runes
  - `description`: required, 10..2000 runes
  - `photo_url`: required, validated via shared `validateMediaURL` — trimmed non-empty, max 500 runes, no control chars, allows only single-slash relative paths (e.g. `/uploads/...`, rejecting protocol-relative `//...`) or `http://` / `https://` URLs with a valid host (reject `javascript:`, `data:`, etc.).
  - `goal_amount`: required integer `10..1000000`
  - `is_urgent`: boolean (default `false`)
- Server sets `collected_amount = 0`, `status = 'open'`, `created_at = now RFC3339 UTC`.
- `201`: `{ "pet": Pet }`

### 8.5 `POST /api/uploads`
- Enforce max request body `20 MB` file limit (`20<<20 + 1<<20` overhead headroom on `MaxBytesReader`, plus check actual uploaded file size `<= 20<<20`). Oversized -> `413 PAYLOAD_TOO_LARGE`.
- Expect `multipart/form-data`, field name `file`. Missing field or invalid multipart -> `400 VALIDATION_ERROR`.
- Read up to first 512 bytes and call `http.DetectContentType`. Allowed MIME types:
  - `image/jpeg` -> `.jpg`
  - `image/png` -> `.png`
  - `image/webp` -> `.webp`
  - Anything else -> `415 UNSUPPORTED_MEDIA_TYPE`.
- Generate `<uuid>.<ext>` via `uuid.NewString()`. Never use client filename.
- Stream remaining bytes (re-including the first 512 bytes) to `filepath.Join(uploadDir, filename)` and close cleanly. Remove partial file on error.
- `201`: `{ "url": "/uploads/<uuid>.<ext>" }`

### 8.6 `GET /uploads/{filename}`
- Reject any filename containing `/`, `\`, `..`, or null bytes (`400 VALIDATION_ERROR` or `404 NOT_FOUND`).
- Check `filepath.Clean(filename) == filename` and verify resolved path is strictly inside `filepath.Clean(uploadDir)`.
- Serve with `http.ServeFile`, returning JSON `404 NOT_FOUND` if missing or directory.
- Set `X-Content-Type-Options: nosniff`.

### 8.7 `POST /api/donations`
- Body fields & validation:
  - `pet_id`: positive integer
  - `amount`: integer `1..100000`
  - `is_anonymous`: boolean (default `false`)
  - `donor_name`: if `is_anonymous == true`, force `"Аноним"`; else required, 1..60 runes
  - `purpose`: optional, max 80 runes
  - `message`: optional, max 300 runes
- **Atomic SQLite transaction:**
  1. `SELECT id, status, goal_amount, collected_amount FROM pets WHERE id = ?`.
     - If `sql.ErrNoRows` -> rollback, `404 NOT_FOUND`.
     - If `status == 'closed'` -> rollback, `400 VALIDATION_ERROR` (`"Fundraiser is already closed"`).
  2. `INSERT INTO donations (pet_id, donor_name, is_anonymous, amount, purpose, message, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`.
  3. `UPDATE pets SET collected_amount = collected_amount + ?, status = CASE WHEN collected_amount + ? >= goal_amount THEN 'closed' ELSE status END WHERE id = ?`.
  4. Fetch updated `pet`.
  5. Compute refreshed `summary` inside the same transaction via the shared `querier` interface (consistent snapshot; avoids `SQLITE_BUSY` with `SetMaxOpenConns(1)`).
  6. Commit.
- `201`: `{ "donation": Donation, "pet": Pet, "summary": Summary }`

### 8.8 `GET /api/donations`
- Query params:
  - `limit`: optional int, default `20`, must be `1..100` (if invalid -> `400 VALIDATION_ERROR`).
  - `pet_id`: optional positive int (if invalid -> `400 VALIDATION_ERROR`).
- Joins `pets.name AS pet_name`.
- Sort: `created_at DESC, id DESC`.
- `200`: `{ "items": DonationWithPet[] }`

### 8.9 `GET /api/expenses`
- Query params:
  - `category`: optional, `food|medical|shelter|sterilization|other` (else `400 VALIDATION_ERROR`).
  - `pet_id`: optional positive int (else `400 VALIDATION_ERROR`).
- `LEFT JOIN pets ON pets.id = expenses.pet_id` for optional `pet_name`.
- Sort: `spent_at DESC, created_at DESC, id DESC`.
- `200`: `{ "items": ExpenseWithPet[] }`

### 8.10 `POST /api/expenses`
- Body fields & validation:
  - `pet_id`: optional `*int64`; if non-nil, must be `> 0` and exist in `pets` (if not found -> `404 NOT_FOUND`).
  - `category`: required, `food|medical|shelter|sterilization|other`.
  - `title`: required, 3..150 runes.
  - `amount`: required integer `1..1000000`.
  - `receipt_url`: optional string; if non-empty, validated with the same shared `validateMediaURL` helper as `photo_url` (max 500 runes, no control chars, no `//`, no `javascript:` / `data:`).
  - `spent_at`: required valid date `YYYY-MM-DD` (validated via `time.Parse("2006-01-02", spentAt)`).
- Insert row inside transaction, fetch `ExpenseWithPet` (with optional `pet_name`) and refreshed `Summary`, commit.
- `201`: `{ "expense": ExpenseWithPet, "summary": Summary }`

### 8.11 `GET /api/summary`
- Direct SQL aggregations (never cached/hardcoded):
  - `total_collected`: `COALESCE(SUM(amount), 0)` from `donations`
  - `donations_count`: `COUNT(*)` from `donations`
  - `total_spent`: `COALESCE(SUM(amount), 0)` from `expenses`
  - `balance`: `total_collected - total_spent`
  - `pets_total`: `COUNT(*)` from `pets`
  - `pets_closed`: `COUNT(*)` from `pets WHERE status = 'closed'`
  - `expenses_by_category`: `SELECT category, SUM(amount) AS amount FROM expenses GROUP BY category ORDER BY amount DESC, category ASC` (always `[]`, never `null`).
- `200`: `Summary`

### 8.12 `GET /api/reports/export.csv`
- Headers:
  - `Content-Type: text/csv; charset=utf-8`
  - `Content-Disposition: attachment; filename="daylapu-report.csv"`
  - `X-Content-Type-Options: nosniff`
- Write UTF-8 BOM `\xEF\xBB\xBF` first so Excel opens Cyrillic cleanly.
- Header row: `type,date,pet_name,category_or_purpose,title_or_donor,amount_byn`
- Rows: `UNION ALL` of donations (`type = 'donation'`, `date = substr(created_at, 1, 10)`, `amount_byn = positive`) and expenses (`type = 'expense'`, `date = spent_at`, `amount_byn = negative` e.g. `-120`).
- Sort chronologically (`date DESC, created_at DESC, type ASC, id DESC` for deterministic ordering when timestamps share the same second).
- Use `encoding/csv.Writer` (proper RFC 4180 quoting/escaping for commas, quotes, newlines).
- Neutralize CSV formula injection in text columns (`pet_name`, `category_or_purpose`, `title_or_donor`): if a cell starts with `=`, `+`, `-`, `@`, `\t`, or `\r`, prefix it with `'`. Do **not** prefix the numeric `amount_byn` column (expenses must stay negative numbers like `-120`).

### 8.13 `POST /api/pets/{id}/adopt`
- Path param `{id}`: positive integer (`400 VALIDATION_ERROR` if invalid).
- Body fields & validation (all text fields trimmed via `strings.TrimSpace`):
  - `applicant_name`: required, 1..60 runes.
  - `contact`: required, 3..120 runes (phone, email, or Telegram handle).
  - `message`: optional, max 300 runes.
- Allowed for both `open` and `closed` fundraising pets (fundraising completion does not mean the pet is adopted).
- Inside transaction: verify pet exists (`404 NOT_FOUND` if missing), insert into `adoption_requests`, read updated `adoption_requests_count` for this `pet_id`, commit.
- `201`: `{ "request": AdoptionRequest, "adoption_requests_count": int }`

---

## 9. Verification Matrix (`internal/app_test.go` + `curl`)

The automated test suite must verify:
1. `GET /api/health` returns `200` with `{"status":"ok","db":"ok"}`.
2. Initial seed runs once, creates realistic Russian pets/donations/expenses, and `SUM(donations) == SUM(pets.collected_amount)` for every pet.
3. Re-opening the same SQLite DB path does **not** duplicate seed rows and preserves user-created data (restart persistence).
4. `GET /api/pets` filters by `species`, `status`, `urgent`, and **case-insensitive Cyrillic `q`** (e.g. `"барсик"`).
5. `POST /api/pets` creates valid pet (`201`) and rejects invalid fields (`400 VALIDATION_ERROR`).
6. `GET /api/pets/{id}` returns linked `donations` and `expenses`; invalid ID returns `400`; missing ID returns `404`.
7. `POST /api/donations`:
   - Happy path updates `pet.collected_amount`, `summary.total_collected`, `summary.balance`.
   - Anonymous donation stores `"Аноним"`.
   - Donation reaching `goal_amount` auto-closes pet (`status = 'closed'`).
   - Subsequent donation to that `closed` pet is rejected with `400 VALIDATION_ERROR`.
   - Negative / zero / missing pet returns clean `400` / `404`.
8. `POST /api/expenses` & `GET /api/expenses` (with and without `pet_id`, filtering by `category`, updating `summary.total_spent` and `balance`, invalid date/category returns `400`).
9. `POST /api/uploads`:
   - Accepts valid PNG/JPEG magic bytes (`201`), saves file to disk, serves via `GET /uploads/{filename}`.
   - Rejects non-image bytes (`415 UNSUPPORTED_MEDIA_TYPE`).
   - Rejects oversized payload (`413 PAYLOAD_TOO_LARGE`).
   - Path traversal attempts rejected safely: raw `/uploads/../secret` (normalized to `301` by `http.ServeMux` before reaching the handler) and encoded `/uploads/%2e%2e/secret` (rejected by handler with `400` or `404`).
10. `GET /api/reports/export.csv` starts with UTF-8 BOM, contains expected header, Cyrillic values, donations and negative expenses.
11. `CORS` preflight `OPTIONS` returns `204` with expected headers for configured origin.
12. `POST /api/pets/{id}/adopt`:
    - Creates adoption request (`201`), increments `adoption_requests_count` returned by both `POST` and `GET /api/pets/{id}`.
    - Public `GET /api/pets/{id}` does **not** leak `contact` or `applicant_name`.
    - Works for `closed` fundraising pets too.
    - Invalid `{id}` -> `400`, missing pet -> `404`, empty name/contact -> `400 VALIDATION_ERROR`.

# AGENTS.md — Dai Lapu (T-Bank Student Hackathon)

Shared engineering contract for all developers and AI coding agents working in `merse13/tbank`.

## 1. Product Choice & Evaluation Rubric (100 Points + Penalties)

**Selected Concept (Variant A): Transparent Animal Crowdfunding & Expense Tracker ("Дай лапу")**
A web platform for targeted animal shelter fundraising with live, auditable financial transparency.

### Core MVP + 3 Committed Bonus Features
- **Core MVP (4 mandatory functions from hackathon brief):** Pet catalog -> Add new pet -> Pet detail with **"Забрать в семью"** adoption interest form -> Donate -> Honest report (collected/spent/balance) -> Survives browser reload AND backend restart.
- **Bonus 1 (Transparency 2.0):** Itemized expense ledger linked to pets/categories, receipt image upload/preview, category breakdown visualization, and live CSV financial report export.
- **Bonus 2 (Live Feed + Auto-Close):** Atomic transaction on donation increments `collected_amount`, auto-closes the fundraiser (`status = 'closed'`) when `collected_amount >= goal_amount`, supports donor wishes + anonymous mode + quick need/amount presets.
- **Bonus 3 (Real Photo Uploads + Smart Filters):** Local disk image upload (`POST /api/uploads`) persisted across restarts, plus multi-criteria filtering (`species`, `status`, `urgent`, search query `q`).

> Rule: Do **not** start bonuses until all 4 Core MVP functions pass reload + backend restart. Never demo an unfinished feature or broken button (−5…−10 penalty).

### Rubric Targets & Zero-Tolerance Penalties
| Criterion | Points | Non-Negotiable Requirement |
| --- | --- | --- |
| Working MVP | 25 | Catalog -> Add Pet -> Donate -> Totals work E2E without errors. |
| Frontend + Backend + DB | 20 | React/TS + Go REST API + SQLite on disk (persists across reload & server restart). |
| UX / Design | 15 | Clean, responsive mobile-first UI (verified at `375px` width), T-Bank-inspired clean palette. |
| Charity Transparency | 10 | Live totals: collected, spent, balance, category breakdown, itemized expense ledger. |
| Code Quality & Security | 10 | Layered code, server-side validation, uniform JSON errors, zero secrets, parameterized SQL. |
| Bonus Features | 10 | Only ship the 3 working bonus features above; zero broken placeholders. |
| Demo / Presentation | 10 | Rehearsed E2E demo + honest disclosure of simulated payments & roadmap. |

## 2. Locked Tech Stack (No Docker)

- **Frontend:** React 18+, TypeScript, Vite, Tailwind CSS, React Router (`react-router-dom`).
- **Backend:** Go 1.26+, standard `net/http` (Go 1.22+ method/path routing), `log/slog`.
- **Database:** SQLite via pure-Go `modernc.org/sqlite` (zero CGO, zero external services, persisted at `./data/daylapu.db`).
- **Local Runtime (No Docker):**
  - Backend runs directly via `go run ./cmd/server` on `:8080`.
  - Frontend runs via `npm run dev` on `:5173` with Vite dev proxy forwarding `/api` and `/uploads` to `http://localhost:8080`.
  - Backend also serves static uploaded files at `GET /uploads/{filename}` (and optionally serves `../frontend/dist` if built).

## 3. Repository Structure

```text
.
├── AGENTS.md
├── PLAN.md
├── README.md
├── .env.example
├── .gitignore
├── backend/
│   ├── go.mod
│   ├── cmd/server/main.go
│   └── internal/
│       ├── config/        # Env config loader with safe defaults
│       ├── db/            # SQLite init, pragmas, embedded SQL schema & idempotent seed
│       ├── model/         # Domain structs & request/response DTOs
│       ├── repository/    # Parameterized SQL queries & transactions
│       ├── service/       # Input validation & business rules
│       ├── handler/       # HTTP handlers, upload handler, CSV export, JSON responder
│       └── middleware/    # CORS, panic recovery, request logging
└── frontend/
    ├── package.json
    ├── vite.config.ts     # Proxy /api and /uploads -> http://localhost:8080
    ├── tailwind.config.ts
    └── src/
        ├── api/           # Typed fetch wrapper & API functions
        ├── types/         # Shared TypeScript interfaces matching API contract
        ├── components/    # Navbar, SummaryBanner, PetCard, ProgressBar, DonateModal, etc.
        └── pages/         # CatalogPage, PetDetailPage, AddPetPage, ReportsPage
```

## 4. SQLite Schema & Persistence Rules

Configure SQLite immediately on open:
- `PRAGMA journal_mode = WAL;`
- `PRAGMA foreign_keys = ON;`
- `PRAGMA busy_timeout = 5000;`
- `db.SetMaxOpenConns(1)` (prevents `SQLITE_BUSY` under concurrent HTTP requests).

### Tables
```sql
CREATE TABLE IF NOT EXISTS pets (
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

CREATE TABLE IF NOT EXISTS donations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    pet_id INTEGER NOT NULL REFERENCES pets(id) ON DELETE RESTRICT,
    donor_name TEXT NOT NULL,
    is_anonymous INTEGER NOT NULL DEFAULT 0 CHECK(is_anonymous IN (0, 1)),
    amount INTEGER NOT NULL CHECK(amount > 0),
    purpose TEXT NOT NULL DEFAULT '',
    message TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS expenses (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    pet_id INTEGER REFERENCES pets(id) ON DELETE SET NULL,
    category TEXT NOT NULL CHECK(category IN ('food', 'medical', 'shelter', 'sterilization', 'other')),
    title TEXT NOT NULL,
    amount INTEGER NOT NULL CHECK(amount > 0),
    receipt_url TEXT NOT NULL DEFAULT '',
    spent_at TEXT NOT NULL,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS adoption_requests (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    pet_id INTEGER NOT NULL REFERENCES pets(id) ON DELETE RESTRICT,
    applicant_name TEXT NOT NULL,
    contact TEXT NOT NULL,
    message TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
);
```

### Seeding Rules (Critical)
- Run `CREATE TABLE IF NOT EXISTS` migrations automatically on every startup.
- Seed sample data (6-8 realistic pets, initial donations matching each pet's `collected_amount`, and 5-6 categorized expenses) **ONLY if `SELECT COUNT(*) FROM pets` equals `0`**.
- **NEVER** drop tables, truncate data, or re-seed on restart. All user-added pets, donations, and expenses MUST survive backend restarts.
- Ensure `DB_PATH` parent directory (`./data`) and `UPLOAD_DIR` (`./uploads`) are created automatically via `os.MkdirAll`.

## 5. Frozen REST API Contract (v1)

- All monetary fields are **integer BYN** (`int64`, strictly positive).
- All timestamps are RFC3339 UTC strings (`time.RFC3339`); `spent_at` is `YYYY-MM-DD`.
- **Uniform Error Response** (never leak raw SQL/Go errors or stack traces):
```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Donation amount must be between 1 and 100000"
  }
}
```
Standard error codes: `VALIDATION_ERROR` (400), `NOT_FOUND` (404), `PAYLOAD_TOO_LARGE` (413), `UNSUPPORTED_MEDIA_TYPE` (415), `INTERNAL_ERROR` (500).

### Endpoints

1. **`GET /api/health`**
   - Runs `db.Ping()`.
   - `200`: `{ "status": "ok", "db": "ok" }`

2. **`GET /api/pets`**
   - Query params: `species` (`cat|dog|other`), `status` (`open|closed`), `urgent` (`true|false`), `q` (case-insensitive search in `name`, `description`, `shelter_name`).
   - Sort: urgent & open first, then newest (`created_at DESC`).
   - `200`: `{ "items": [Pet], "total": number }`

3. **`GET /api/pets/{id}`**
   - `200`: `{ "pet": Pet, "donations": [Donation], "expenses": [Expense], "adoption_requests_count": number }`
   - Never expose applicant contact info (`applicant_name`, `contact`, `message`) on this public endpoint.
   - `404`: `NOT_FOUND`

4. **`POST /api/pets`**
   - Request JSON:
     ```json
     {
       "name": "Barsik",
       "species": "cat",
       "age": "2 года",
       "shelter_name": "Добрый Дом",
       "description": "Нужна операция на зубах и лечебный корм на период восстановления.",
       "photo_url": "/uploads/abc.jpg",
       "goal_amount": 350,
       "is_urgent": true
     }
     ```
   - Validation: `name` 2..80 chars, `species` in `cat|dog|other`, `age` 1..40 chars, `shelter_name` 2..80 chars, `description` 10..2000 chars, `goal_amount` 10..1000000, `photo_url` non-empty (single-slash relative path like `/uploads/...`, rejecting protocol-relative `//`, or `http://`/`https://`; reject `javascript:`, `data:`, and control chars).
   - `201`: `{ "pet": Pet }`

5. **`POST /api/uploads`**
   - `multipart/form-data`, field name `file`, max size `20 MB` (enforce via `http.MaxBytesReader`), compressed server-side (max `1600px` longest side).
   - Detect actual MIME type via `http.DetectContentType` on first 512 bytes; allow only `image/jpeg`, `image/png`, `image/webp`.
   - Generate random UUID filename (`<uuid>.<ext>`), save to `UPLOAD_DIR`. Never trust client filename.
   - `201`: `{ "url": "/uploads/<uuid>.<ext>" }`

6. **`POST /api/donations`**
   - Request JSON:
     ```json
     {
       "pet_id": 1,
       "donor_name": "Алексей",
       "is_anonymous": false,
       "amount": 25,
       "purpose": "Корм и лекарства",
       "message": "Выздоравливай скорее!"
     }
     ```
   - Validation: `pet_id` exists, `amount` `1..100000`, `donor_name` required (1..60 chars) unless `is_anonymous == true` (then store `"Аноним"`), `purpose` max 80 chars, `message` max 300 chars.
   - Single SQLite transaction:
     1. Verify `pet_id` exists (`404 NOT_FOUND` if missing) and is not already closed (`400 VALIDATION_ERROR`: `"Fundraiser is already closed"`). Overfunding is allowed only on the single donation that transitions `open -> closed`.
     2. Insert into `donations`.
     3. `UPDATE pets SET collected_amount = collected_amount + ?, status = CASE WHEN collected_amount + ? >= goal_amount THEN 'closed' ELSE status END WHERE id = ?`.
     4. Return updated `donation`, updated `pet`, and refreshed `summary`.
   - `201`: `{ "donation": Donation, "pet": Pet, "summary": Summary }`

7. **`GET /api/donations`**
   - Query params: `limit` (default `20`, max `100`), `pet_id` (optional).
   - Joins pet name (`pet_name`) for display in the global donation feed.
   - `200`: `{ "items": [DonationWithPet] }`

8. **`GET /api/expenses`**
   - Query params: `category` (`food|medical|shelter|sterilization|other`), `pet_id` (optional).
   - Joins optional `pet_name`.
   - `200`: `{ "items": [ExpenseWithPet] }`

9. **`POST /api/expenses`**
   - Request JSON:
     ```json
     {
       "pet_id": 1,
       "category": "medical",
       "title": "Осмотр в ветклинике и анализ крови",
       "amount": 120,
       "receipt_url": "/uploads/receipt-1.jpg",
       "spent_at": "2026-12-20"
     }
     ```
   - Validation: `category` in allowed enum, `title` 3..150 chars, `amount` `1..1000000`, `spent_at` valid `YYYY-MM-DD`, optional `pet_id` must exist if provided, optional `receipt_url` follows the same URL rules as `photo_url`.
   - `201`: `{ "expense": ExpenseWithPet, "summary": Summary }`

10. **`GET /api/summary`**
    - Computed directly via SQL aggregations (never cached/hardcoded):
    - `200`:
      ```json
      {
        "total_collected": 1250,
        "total_spent": 840,
        "balance": 410,
        "donations_count": 34,
        "pets_total": 8,
        "pets_closed": 3,
        "expenses_by_category": [
          { "category": "medical", "amount": 520 },
          { "category": "food", "amount": 220 },
          { "category": "shelter", "amount": 100 }
        ]
      }
      ```

11. **`GET /api/reports/export.csv`**
    - Sets `Content-Type: text/csv; charset=utf-8` (with UTF-8 BOM `\xEF\xBB\xBF` so Excel opens Cyrillic cleanly) and `Content-Disposition: attachment; filename="daylapu-report.csv"`.
    - Exports chronological ledger rows (`type,date,pet_name,category_or_purpose,title_or_donor,amount_byn`).

12. **`POST /api/pets/{id}/adopt`**
    - Request JSON:
      ```json
      {
        "applicant_name": "Мария",
        "contact": "@maria_minsk",
        "message": "Есть опыт с кошками, готова приехать на знакомство."
      }
      ```
    - Validation: `id` positive int (existing pet, `404 NOT_FOUND` if missing; allowed for both `open` and `closed` fundraising status), `applicant_name` 1..60 runes, `contact` 3..120 runes, `message` optional max 300 runes.
    - `201`: `{ "request": AdoptionRequest, "adoption_requests_count": number }`

## 6. Security, Frontend UX & Quality Rules

- **SQL Safety:** Parameterized queries (`?`) only. Zero string interpolation in SQL.
- **No Raw Errors:** Log internal errors with `slog.Error(...)` server-side; return clean `INTERNAL_ERROR` JSON to clients.
- **Middleware:** Panic recovery, CORS (`CORS_ORIGINS`), structured request logger on all routes.
- **Frontend Resilience:** Always handle `loading`, `empty`, and `error` states. Never crash if `items` is empty or API returns 4xx/5xx.
- **Mobile-First (`375px`):** Single-column cards on mobile, reachable primary CTA buttons, responsive modals/forms, no horizontal scroll overflow.
- **Vite Dev Proxy:** Configure `vite.config.ts` to proxy `/api` and `/uploads` to `http://localhost:8080` so relative URLs work without CORS or broken image paths.
- **Secrets Hygiene:** Never commit `.env`, API keys, tokens, or DB files.

## 7. Team Ownership & Workflow

See [PLAN.md](PLAN.md) for the full role-by-role task checklist and timeline, and [BACKEND_SPEC.md](BACKEND_SPEC.md) for the detailed backend implementation specification.

- **Backend Dev:** `backend/**`
- **Frontend Core Dev:** `frontend/src/api/**`, `frontend/src/types/**`, `CatalogPage`, `PetDetailPage`, `AddPetPage`, `DonateModal`
- **Frontend Transparency & UX Dev:** `ReportsPage`, `SummaryBanner`, `ExpenseLedger`, `AddExpenseModal`, shared UI components & mobile polish
- **QA / Integration / Pitch (shared or Dev 4):** clean-machine launch test, persistence test, mobile check, 7-minute defense (live demo + stack, roles, honest limitations & roadmap)

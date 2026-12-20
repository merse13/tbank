# PLAN.md — Dai Lapu Development Plan & Checklists

Detailed execution blueprint for **Variant A (Transparent Animal Crowdfunding & Expense Tracker)** using **React + TypeScript**, **Go 1.22+**, and **SQLite (`modernc.org/sqlite`)** without Docker.

All developers MUST follow the frozen API contract and schema in [AGENTS.md](AGENTS.md) and the detailed backend specification in [BACKEND_SPEC.md](BACKEND_SPEC.md).

---

## 1. Architecture Summary

- **Backend (`backend/`):** Single Go HTTP server on `:8080`, SQLite file `./data/daylapu.db` (WAL mode, FK enabled, `MaxOpenConns(1)`), uploaded files stored in `./uploads` and served at `/uploads/{filename}`.
- **Frontend (`frontend/`):** Vite + React + TypeScript + Tailwind CSS on `:5173`, proxying `/api` and `/uploads` to `http://localhost:8080`.
- **Visual Direction:** Clean T-Bank-inspired palette — warm yellow primary CTA (`#FFDD2D`, hover `#FCC521`), charcoal text (`#1F2937`), soft light background (`#F6F7F8`), crisp white cards, clear emerald progress bars (`#16A34A`) and coral urgent badges (`#EF4444`).
- **UI Copy Language:** Russian (matching the Minsk T-Bank hackathon audience); currency `BYN`.

---

## 2. Parallel Work Split & Detailed Checklists

### Track 1: Backend Core & SQLite (Dev 1 — owns `backend/**`)

#### 1.1 Bootstrap & Database
- [ ] Initialize Go module (`go mod init github.com/merse13/tbank/backend`) and add `modernc.org/sqlite` + `github.com/google/uuid` (and `github.com/joho/godotenv` for optional `.env` loading).
- [ ] Implement `internal/config` loading `PORT`, `DB_PATH`, `UPLOAD_DIR`, `CORS_ORIGINS` with safe defaults (never fail if `.env` is absent).
- [ ] Implement `internal/db`:
  - [ ] Auto-create parent directory for `DB_PATH` and `UPLOAD_DIR`.
  - [ ] Open SQLite with `WAL`, `foreign_keys=ON`, `busy_timeout=5000`, `SetMaxOpenConns(1)`.
  - [ ] Run idempotent `CREATE TABLE IF NOT EXISTS` migrations for `pets`, `donations`, `expenses`, `adoption_requests`.
  - [ ] Implement idempotent seed (`COUNT(*) FROM pets == 0`): 8 realistic Russian-language shelter pets (cats, dogs, other; mix of urgent/open/closed), matching donations so `SUM(donations.amount WHERE pet_id = p.id) == p.collected_amount` for every pet, and 6 expenses across all 5 categories (`medical`, `food`, `shelter`, `sterilization`, `other`).

#### 1.2 Middleware & Error Handling
- [ ] Centralized JSON responder (`writeJSON`, `writeError`) returning `{ "error": { "code", "message" } }`.
- [ ] Panic recovery middleware (logs stack trace via `slog`, returns `500 INTERNAL_ERROR` JSON).
- [ ] CORS middleware reading `CORS_ORIGINS`.
- [ ] Request logging middleware (method, path, status, duration).

#### 1.3 Endpoints & Business Logic
- [ ] `GET /api/health` — pings SQLite, returns `{ "status": "ok", "db": "ok" }`.
- [ ] `POST /api/uploads` — enforces 5 MB limit (`http.MaxBytesReader`), validates actual magic bytes (`image/jpeg`, `image/png`, `image/webp`), saves `<uuid>.<ext>` into `UPLOAD_DIR`, returns `{ "url": "/uploads/<uuid>.<ext>" }`.
- [ ] `GET /uploads/{filename}` — safely serves files from `UPLOAD_DIR` (reject path traversal).
- [ ] `GET /api/pets` — supports `species`, `status`, `urgent`, `q` filters via parameterized SQL; returns `{ "items", "total" }` (always `[]`, never `null`).
- [ ] `GET /api/pets/{id}` — returns pet + its `donations` (`DESC`) + its `expenses` (`DESC`) + `adoption_requests_count` (no public PII); returns `404 NOT_FOUND` if missing.
- [ ] `POST /api/pets/{id}/adopt` — validates `applicant_name`, `contact`, optional `message`, saves row in `adoption_requests` (works for both `open` and `closed` fundraising status), returns `201` with `{ "request", "adoption_requests_count" }`.
- [ ] `POST /api/pets` — validates all fields strictly per `AGENTS.md`, inserts with `collected_amount = 0, status = 'open'`, returns `201`.
- [ ] `POST /api/donations` — validates payload, executes atomic SQLite transaction (verify pet exists and is not already `closed` else `400 VALIDATION_ERROR` -> insert donation -> increment `collected_amount` -> auto-set `status = 'closed'` if `collected_amount >= goal_amount`), returns `201` with `{ "donation", "pet", "summary" }`.
- [ ] `GET /api/donations` — returns recent donations joined with `pet_name` (`limit` default 20, max 100, optional `pet_id`).
- [ ] `GET /api/expenses` & `POST /api/expenses` — filterable by `category` and `pet_id`; validates category enum, positive amount, valid date `YYYY-MM-DD`, optional `pet_id`; returns updated `summary` on POST.
- [ ] `GET /api/summary` — live SQL aggregation (`total_collected`, `total_spent`, `balance`, `donations_count`, `pets_total`, `pets_closed`, `expenses_by_category`).
- [ ] `GET /api/reports/export.csv` — streams UTF-8 CSV (with BOM) combining donations and expenses chronologically.

#### 1.4 Backend Self-Test
- [ ] Verify every endpoint with `curl` (valid inputs + invalid inputs returning clean `400 VALIDATION_ERROR`).
- [ ] Restart `go run ./cmd/server` and confirm newly created pet, donation, expense, and uploaded file persist without duplicate seed rows.

---

### Track 2: Frontend Core MVP (Dev 2 — owns `frontend/src/api/**`, `types/**`, Catalog, Pet Detail, Add Pet, Donate)

#### 2.1 Scaffold & Typed Client
- [ ] Scaffold Vite + React + TypeScript + Tailwind CSS + `react-router-dom` in `frontend/`.
- [ ] Configure `vite.config.ts` proxy: `/api` and `/uploads` -> `http://localhost:8080`.
- [ ] Define TypeScript interfaces in `src/types/index.ts` matching `AGENTS.md` 1:1.
- [ ] Build typed API client in `src/api/client.ts` (parses `{ error: { code, message } }` cleanly, supports `uploadImage(file)`).

#### 2.2 Catalog Page (`/`)
- [ ] Render `SummaryBanner` at the top (shared component from Dev 3) showing live totals.
- [ ] Filter bar: search input (`q`), species chips (`Все / Коты / Собаки / Другие`), status toggle (`Все / Открытые / Закрытые`), urgent-only switch.
- [ ] Responsive grid of `PetCard` components: photo (with fallback image), urgent/closed badge, name, shelter, short description, progress bar (`collected / goal BYN` + `%`), primary **"Помочь"** button (opens DonateModal) + click to open details.
- [ ] Proper loading skeletons, empty-filter state ("Питомцы не найдены — сбросить фильтры"), and API error retry banner.

#### 2.3 Add Pet Page (`/add-pet`)
- [ ] Form fields: name, species selector, age, shelter name, description, goal amount (BYN), urgent checkbox.
- [ ] Photo section: real file upload (`POST /api/uploads` with live preview & loading spinner) **AND** fallback quick preset gallery / image URL input so demo never stalls.
- [ ] Client-side + server-side validation messages shown cleanly under fields.
- [ ] On submit (`201`): show success toast and navigate directly to the new pet's card or catalog with refreshed list.

#### 2.4 Pet Detail Page (`/pets/:id`) & Donate Modal
- [ ] Pet Detail page: large photo, full story, shelter info, progress bar, primary **"Забрать в семью"** CTA (opens `AdoptModal` with name, phone/Telegram contact, optional comment -> `POST /api/pets/{id}/adopt`, shows confirmation & persisted interest counter), big **"Поддержать питомца"** CTA, two tabs/sections below: **Пожертвования** (donor feed with wishes) and **Расходы на питомца** (receipts & amounts).
- [ ] `DonateModal` (works from both Catalog and Pet Detail):
  - [ ] Quick amount/need presets: `5 BYN — Корм`, `15 BYN — Лекарства`, `30 BYN — Прививка`, `50 BYN — Лечение` + custom integer amount input.
  - [ ] Donor name input + **"Помочь анонимно"** checkbox.
  - [ ] Optional message/wish for the pet.
  - [ ] Clear honest note: *"Демо-режим: реальное списание средств с карты не производится"*.
  - [ ] On `201`: immediately update pet progress bar, donation feed, and global totals; show congratulatory state (extra celebration if `pet.status === 'closed'`).

---

### Track 3: Frontend Transparency, Reports & UX Polish (Dev 3 — owns `ReportsPage`, `SummaryBanner`, `ExpenseLedger`, Layout & Mobile UX)

#### 3.1 App Shell & Shared UI Components
- [ ] Responsive header/navbar with logo **"Дай лапу"**, links (**Каталог**, **Отчёты и прозрачность**, **+ Добавить питомца**), and mobile-friendly navigation (bottom nav or clean mobile menu at `375px`).
- [ ] `SummaryBanner`: 4 crisp KPI cards — **Собрано**, **Потрачено**, **Остаток в фонде**, **Сборов закрыто / Питомцев** — updated live from `/api/summary`.
- [ ] Shared UI primitives: `ProgressBar`, `Badge` (Срочно / Сбор закрыт / Открыт), `Toast` notification system, `EmptyState`, `ErrorBanner`.

#### 3.2 Transparency & Reports Page (`/reports`)
- [ ] Live financial header: **Собрано** vs **Потрачено** vs **Остаток** + prominent **"Скачать отчёт (CSV)"** button (`/api/reports/export.csv`).
- [ ] Visual category breakdown (clean horizontal progress bars or lightweight SVG donut chart — no heavy broken chart libraries) showing BYN and `%` per category (`Лечение`, `Корм`, `Передержка`, `Стерилизация`, `Другое`).
- [ ] Itemized **Expense Ledger** (`ExpenseLedger`):
  - [ ] Filter by category (`Все`, `Лечение`, `Корм`, `Передержка`, `Стерилизация`, `Другое`).
  - [ ] Each row/card shows date, category badge, title, linked pet link (if any), amount (`-120 BYN`), and clickable receipt preview modal if `receipt_url` is attached.
- [ ] **"Добавить расход"** modal/form (proves live DB transparency to jury!):
  - [ ] Fields: category, optional pet selector, title, amount, date (`spent_at`), optional receipt photo upload (`POST /api/uploads`).
  - [ ] On `201`: immediately refreshes ledger, category chart, and global balance.
- [ ] Recent global **Donations Feed** tab/section on `/reports` showing last 20 donations with pet link, donor name (or Аноним), purpose, message, and timestamp.

#### 3.3 Mobile & UX Audit (`375px`)
- [ ] Verify every page (`/`, `/pets/:id`, `/add-pet`, `/reports`) at `375px` mobile viewport in Chrome DevTools: zero horizontal scroll, readable typography, tappable buttons (`>= 44px`).
- [ ] Add subtle footer with honest demo disclaimer ("Учебный проект хакатона «Дай лапу» · Оплата симулируется").

---

### Track 4: Integration, QA & Pitch (Shared or Dev 4)

- [ ] Test clean-machine setup following [README.md](README.md) step-by-step from scratch.
- [ ] Prepare 7-minute defense script:
  - ~3 min live demo: catalog -> pet detail & **"Забрать в семью"** -> add pet -> donate & updated totals -> honest report.
  - ~4 min pitch & Q&A: tech stack, team roles, what didn't make it & why, honest disclosure of simulated payments & roadmap.
- [ ] Execute the Mandatory Pre-Demo Checklist below at least 15 minutes before deadline.

---

## 3. Execution Timeline (2 Hours / 120 Minutes)

> Rule from hackathon brief: **no bonuses until all 4 Core MVP functions work end-to-end and survive restart.** Cut any unfinished bonus cleanly instead of showing a broken button (−5…−10 penalty).

| Time | Milestone | Goal |
| --- | --- | --- |
| **0–20 min** | **Scaffold & Contract** | Backend skeleton + SQLite migrations/seed + `seed_assets/` on `:8080`; Frontend Vite+TS+Tailwind + proxy + types/API client on `:5173`. |
| **20–60 min** | **Core MVP (4 Functions)** | Catalog, Add Pet, Pet Detail + **"Забрать в семью"** (`POST /api/pets/{id}/adopt`), Donate, and basic Reports (`GET /api/summary` + seeded expenses ledger). |
| **60–75 min** | **MVP Freeze & Persistence** | Verify browser reload + backend restart right here. Fix any blocking bugs before touching bonuses. |
| **75–100 min** | **Bonuses (One at a Time)** | Real photo uploads, smart filters (`species`, `status`, `urgent`, `q`), auto-close + wishes/anonymous presets, category breakdown, `AddExpenseModal`, CSV export (ship only finished ones). |
| **100–120 min** | **Feature Freeze & Jury Test** | Zero new features. `375px` mobile check, clean `README.md` launch test, secrets check (`git status`), 7-minute defense rehearsal. |

---

## 4. Mandatory Pre-Demo Jury Checklist

Run every item right before the pitch:

- [ ] **Clean README Start:** Follow [README.md](README.md) commands verbatim — both backend and frontend start with zero manual hacks.
- [ ] **Scenario 1 (Catalog & Filters):** Seeded pets load with photos (`backend/seed_assets/`); search, species, and urgent filters work cleanly.
- [ ] **Scenario 2 (Pet Detail & Adopt):** Open a pet card, click **"Забрать в семью"**, submit name + contact -> confirmation appears and `adoption_requests_count` persists across reload/restart.
- [ ] **Scenario 3 (Add Pet):** Add a new pet with an uploaded photo -> appears immediately in catalog.
- [ ] **Scenario 4 (Donate & Totals):** Donate to the new pet -> pet progress bar, donation feed, and global collected total update immediately.
- [ ] **Scenario 5 (Auto-Close, if shipped):** Donate enough to reach 100% of a pet's goal -> status switches to **"Сбор закрыт"** automatically and subsequent donation is cleanly rejected.
- [ ] **Scenario 6 (Transparency):** Open `/reports` -> total collected, total spent, and balance match reality; if `AddExpenseModal` / CSV export are shipped, verify both work cleanly (otherwise hide unfinished controls).
- [ ] **Scenario 7 (Persistence — CRITICAL):** Hard-refresh browser (`Ctrl+Shift+R`), stop Go server (`Ctrl+C`), restart Go server (`go run ./cmd/server`), refresh browser -> newly added pet, adoption request count, photo, donation, and expense are ALL still there (and seed data did NOT duplicate).
- [ ] **Scenario 8 (Validation & Error Safety):** Try submitting `amount = -5` or empty pet name -> clean human-readable error message, zero 500s, zero raw SQL errors.
- [ ] **Scenario 9 (Mobile `375px`):** Check all 4 pages on mobile viewport — clean layout, no overflow.
- [ ] **Scenario 10 (Security Audit):** Run `git status` and search repo for keys/tokens/`.env` — confirm zero secrets committed.

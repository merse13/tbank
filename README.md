# Dai Lapu

Web platform for animal shelter crowdfunding, adoption interest requests, and transparent charity reporting. Built for the T-Bank Student Hackathon.

[Русская версия](README_RU.md)

## Tech Stack

- Frontend: React 19, TypeScript, Vite, Tailwind CSS, React Router
- Backend: Go 1.26+ (`net/http` REST API, `log/slog`)
- Database: SQLite (`modernc.org/sqlite`, persistent local file with WAL mode, foreign keys, automatic migrations, and idempotent initial seed)

## Features

- Pet catalog with search, species/status/urgency filters, and live fundraising progress
- Pet detail page with "Забрать в семью" (adoption interest) form persisted in SQLite; applicant contacts are hidden from public endpoints and visible only in the admin panel
- Add pet form with real image upload (JPEG/PNG/WebP up to 20 MB, full decode check, server-side compression to max 1600 px) and server-side validation
- Donation flow with quick presets, donor wishes/anonymous mode, atomic SQLite transaction updating pet/global totals, and automatic fundraiser closing upon reaching the goal
- Transparency report (`/reports`): live collected/spent/balance totals, expense category breakdown, itemized expense ledger with receipt preview, public donation feed, and UTF-8 CSV export (with Excel BOM and formula-injection protection)
- Protected admin panel (`/admin`, enabled when `ADMIN_PASSWORD` is set): overview dashboard, adoption request moderation (statuses and notes), pets/expenses/donations management, receipt uploads, and persistent SQLite-backed bearer sessions
- Security hardening: parameterized SQL queries, uniform JSON errors (no stack traces/raw DB errors), security headers, `Cache-Control: no-store` on API JSON responses, CORS allowlist, login rate limiting (10 attempts/min per IP), and admin login audit logs
- Full persistence across browser reloads and backend server restarts

## Prerequisites

- Docker and Docker Compose (for single-command launch), **or**
- Go 1.26+ and Node.js 20+ with npm (for local run without Docker)

## Quick Start (Docker)

Run backend and frontend together with a single command (no `.env` file required):

```bash
docker compose up --build
```

To enable the `/admin` panel in Docker, pass `ADMIN_PASSWORD`:

```bash
ADMIN_PASSWORD=your-strong-password docker compose up --build
```

Application URLs:
- Frontend UI: `http://localhost` (override via `FRONTEND_PORT=3000`)
- Backend API healthcheck: `http://localhost:8080/api/health` (override via `BACKEND_PORT`)

Data persists in named Docker volumes (`daylapu_data`, `daylapu_uploads`).
- Stop containers while keeping data: `docker compose down`
- Reset database and uploaded files back to the initial seed: `docker compose down -v`

## Quick Start (Local, without Docker)

1. Create `.env` from the example:
```bash
cp .env.example .env
```
To enable the admin panel (`/admin`), set a non-empty `ADMIN_PASSWORD` in `.env` (never commit `.env`).

2. Start the backend (creates `./data/daylapu.db` and `./uploads`, runs migrations, seeds 8 pets with local photos on first launch):
```bash
cd backend
go run ./cmd/server
```

3. Start the frontend in a second terminal:
```bash
cd frontend
npm install
npm run dev
```

Application URLs:
- Frontend UI: `http://localhost:5173`
- Admin panel: `http://localhost:5173/admin` (requires `ADMIN_PASSWORD`)
- Backend API healthcheck: `http://localhost:8080/api/health`

Note: Vite proxies `/api` and `/uploads` requests to `http://localhost:8080` automatically during local development.

## Environment Variables

Configured via `.env` or shell environment (see `.env.example`):

| Variable | Default | Description |
| --- | --- | --- |
| `PORT` | `8080` | Backend HTTP server port |
| `DB_PATH` | `./data/daylapu.db` | Path to persistent SQLite database file |
| `UPLOAD_DIR` | `./uploads` | Directory for uploaded pet photos and receipts |
| `SEED_ASSETS_DIR` | `./seed_assets` | Directory containing initial seed pet photos |
| `CORS_ORIGINS` | `http://localhost:5173` | Allowed CORS origins (comma-separated) |
| `ADMIN_USERNAME` | `admin` | Admin login username |
| `ADMIN_PASSWORD` | `""` (disabled) | Admin login password (empty disables `/api/admin/*` with `503`) |
| `ADMIN_SESSION_TTL` | `24h` | Admin bearer session lifetime |
| `VITE_API_URL` | `/api` | Frontend API base path |
| `VITE_CURRENCY` | `BYN` | Display currency code |
| `FRONTEND_PORT` | `80` | Host port for Docker Compose frontend |
| `BACKEND_PORT` | `8080` | Host port for Docker Compose backend |

## API Endpoints

- `GET /api/health` - Service and SQLite database health check
- `GET /api/pets` - List pets (`species`, `status`, `urgent`, `q`)
- `GET /api/pets/{id}` - Pet details with linked donations, expenses, and adoption request count (no applicant contacts)
- `POST /api/pets` - Create a new pet fundraising card
- `POST /api/pets/{id}/adopt` - Submit an adoption interest request for a pet
- `POST /api/uploads` - Upload JPEG/PNG/WebP image (max 20 MB, full decode check, compressed to max 1600 px)
- `POST /api/donations` - Create a donation and atomically update pet/global totals (auto-closes goal when reached)
- `GET /api/donations` - Recent public donation feed
- `GET /api/expenses` - List charity expenses (`category`, `pet_id`)
- `POST /api/expenses` - Add an expense entry to the transparency ledger
- `GET /api/summary` - Live fundraising totals and expense breakdown by category
- `GET /api/reports/export.csv` - Download UTF-8 CSV financial report
- `/api/admin/*` - Protected admin API (auth, overview, pets/expenses/donations/adoption-requests management). Full contract: [ADMIN_SPEC.md](ADMIN_SPEC.md) ([RU](ADMIN_SPEC_RU.md))

## Verification Scenario

1. Start backend and frontend using either Quick Start section above (optionally set `ADMIN_PASSWORD` to verify `/admin`).
2. Open `http://localhost:5173` (or `http://localhost` for Docker) and verify 8 seeded pets and live totals load.
3. Add a new pet with a photo upload and fundraising goal.
4. Open the pet page, submit an adoption interest request ("Забрать в семью"), and confirm the public request counter increments without displaying contact data.
5. Submit a donation for the new pet and confirm its progress bar, donation feed, and global totals update immediately (reaching the goal closes the fundraiser automatically).
6. Open `/reports`, inspect collected/spent/balance totals, category breakdown, expense ledger, and download `daylapu-report.csv`.
7. (If `ADMIN_PASSWORD` is set) Open `/admin`, sign in, verify the submitted adoption request with contact details is visible, and add a new expense entry; confirm `/reports` updates immediately.
8. Hard-refresh the browser page, stop the backend (`Ctrl+C`), start it again (`go run ./cmd/server` or `docker compose restart backend`), and reload.
9. Confirm the new pet, adoption request, donation, expense, uploaded photo, and admin session remain intact.

## Tests and Build Checks

```bash
cd backend && go vet ./... && go test -count=1 ./...
```

```bash
cd frontend && npm run build && npm run lint
```

## Limitations and Roadmap

- Payment flow is simulated for hackathon demo purposes; no real bank card data is collected or processed.
- Public user/donor accounts and multi-shelter roles are out of scope for the MVP; a single-admin shelter panel is available at `/admin` when `ADMIN_PASSWORD` is set.
- In the current MVP API contract, `POST /api/pets` and `POST /api/expenses` remain open without authentication, while the UI button for adding expenses has been moved to `/admin`. Locking down public write endpoints behind roles/moderation is planned next.
- Seeded pets use local image files in `/uploads`; fallback photos for newly created pets without an uploaded image point to `images.unsplash.com` (requires internet access).
- Planned next steps: ERIP / payment gateway integration, shelter moderation and verification roles, authenticated write endpoints, automated receipt checks, and Telegram notifications when goals close or new pets arrive.

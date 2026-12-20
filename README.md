# Dai Lapu

Web platform for animal shelter crowdfunding and transparent charity reporting. Built for the T-Bank Student Hackathon.

## Tech Stack

- Frontend: React, TypeScript, Vite, Tailwind CSS
- Backend: Go 1.26+ (REST API)
- Database: SQLite (`modernc.org/sqlite`, persistent local file with automatic migrations and initial seed)

## Features

- Pet catalog with search, species/status/urgency filters, and live fundraising progress
- Pet detail page with "Adopt" (interest request) form persisted in SQLite
- Add pet form with real image upload and server-side validation
- Donation flow with quick presets, donor wishes/anonymous option, atomic totals update, and automatic goal closing
- Transparency report: total collected, total spent, current balance, expense category breakdown, itemized expense ledger with receipts, and CSV report export
- Full persistence across browser reloads and backend server restarts

## Prerequisites

- Go 1.26+
- Node.js 20+ and npm

## Quick Start (Docker)

Run backend + frontend together with a single command (no `.env` file required):
```bash
docker compose up --build
```

Application URLs:
- Frontend UI: `http://localhost` (override host port via `FRONTEND_PORT=3000 docker compose up --build`)
- Backend API healthcheck: `http://localhost:8080/api/health` (override via `BACKEND_PORT`)

Data persists in named Docker volumes (`daylapu_data`, `daylapu_uploads`). To stop containers while keeping data:
```bash
docker compose down
```

To reset the database and uploaded files back to the initial seed:
```bash
docker compose down -v
```

## Quick Start (Local, without Docker)

1. Create environment file from example:
```bash
cp .env.example .env
```

2. Start backend (creates `./data/daylapu.db`, runs migrations, seeds initial pets on first launch):
```bash
cd backend
go run ./cmd/server
```

3. Start frontend (in a second terminal):
```bash
cd frontend
npm install
npm run dev
```

Application URLs:
- Frontend UI: `http://localhost:5173`
- Backend API healthcheck: `http://localhost:8080/api/health`

Note: Vite proxies `/api` and `/uploads` requests to `http://localhost:8080` automatically during local run.

## Environment Variables

Configured via `.env` or shell environment (see `.env.example`):

| Variable | Default | Description |
| --- | --- | --- |
| `PORT` | `8080` | Backend HTTP server port |
| `DB_PATH` | `./data/daylapu.db` | Path to persistent SQLite database file |
| `UPLOAD_DIR` | `./uploads` | Directory for uploaded pet photos and receipts |
| `CORS_ORIGINS` | `http://localhost:5173` | Allowed CORS origins (comma-separated) |
| `ADMIN_USERNAME` | `admin` | Admin API login username |
| `ADMIN_PASSWORD` | `""` (disabled) | Admin API password (required to enable `/api/admin/*`) |
| `ADMIN_SESSION_TTL` | `24h` | Admin bearer session TTL |
| `VITE_API_URL` | `/api` | Frontend API base path |
| `VITE_CURRENCY` | `BYN` | Display currency code |

## API Endpoints

- `GET /api/health` - Service and SQLite database health check
- `GET /api/pets` - List pets (`species`, `status`, `urgent`, `q`)
- `GET /api/pets/{id}` - Pet details with linked donations, expenses, and adoption request count
- `POST /api/pets/{id}/adopt` - Submit an adoption interest request for a pet
- `POST /api/pets` - Create a new pet fundraising card
- `POST /api/uploads` - Upload JPEG/PNG/WebP image (max 20 MB, compressed server-side to max 1600 px)
- `POST /api/donations` - Create a donation and atomically update pet/global totals
- `GET /api/donations` - Recent public donation feed
- `GET /api/expenses` - List charity expenses (`category`, `pet_id`)
- `POST /api/expenses` - Add an expense entry to the transparency ledger
- `GET /api/summary` - Live fundraising totals and expense breakdown by category
- `GET /api/reports/export.csv` - Download UTF-8 CSV financial report
- `/api/admin/*` - Protected admin API (auth, overview, pets/expenses/donations/adoption-requests management). Full contract: [ADMIN_SPEC.md](ADMIN_SPEC.md) ([RU](ADMIN_SPEC_RU.md)).

## Verification Scenario

1. Start backend and frontend using the Quick Start commands above.
2. Open `http://localhost:5173` and verify seeded pets and live totals load.
3. Add a new pet with a photo and fundraising goal.
4. Submit a donation for the new pet and confirm its progress bar, donation feed, and global totals update immediately.
5. Open the Transparency Report page, inspect collected vs. spent funds, and add an expense entry.
6. Hard-refresh the browser page, stop the backend (`Ctrl+C`), start it again (`go run ./cmd/server`), and reload the page.
7. Confirm the newly created pet, donation, expense, and uploaded photo remain intact.

## Limitations and Roadmap

- Payment flow is simulated for hackathon demo purposes; no real bank card data is collected or processed.
- User authentication and verified shelter roles are out of scope for the MVP.
- Planned next steps: ERIP / payment gateway integration, shelter moderation & verification, automated receipt checks, and Telegram notifications when goals close.

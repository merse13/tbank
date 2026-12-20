# Admin Backend Specification — Dai Lapu (`backend/`)

> **Status:** Implemented and covered by integration tests (`backend/internal/admin_test.go`)  
> **Scope:** `/api/admin/*` endpoints, SQLite-backed bearer sessions, additive migrations for `adoption_requests`

---

## 1. Purpose

The public MVP allows visitors to browse pets, submit donations, create expenses/pets, and send adoption interest requests (`POST /api/pets/{id}/adopt`). Without an admin backend, shelter staff cannot:

- read adoption requests (applicant contacts are intentionally hidden from public `GET /api/pets/{id}`),
- track adoption request workflow (`new` -> `in_review` -> `approved` / `rejected`) with internal notes,
- edit pet cards, toggle urgency, or manually close/reopen fundraisers,
- delete erroneous/test pets, expenses, or donations while keeping SQL totals and statuses consistent.

All existing public endpoints remain unchanged for full backward compatibility with the current frontend.

---

## 2. Configuration (Environment Variables)

| Env Var | Default | Description |
| --- | --- | --- |
| `ADMIN_USERNAME` | `admin` | Admin login username |
| `ADMIN_PASSWORD` | `""` (disabled) | Admin password. **No default password is hardcoded.** If empty, all `/api/admin/*` routes return `503 ADMIN_DISABLED` and a warning is logged at startup. |
| `ADMIN_SESSION_TTL` | `24h` | Session lifetime (`time.ParseDuration` format, e.g. `12h`, `24h`, `168h`) |

Example `.env`:
```env
ADMIN_USERNAME=admin
ADMIN_PASSWORD=change-me-to-a-strong-password
ADMIN_SESSION_TTL=24h
```

---

## 3. Authentication & Session Persistence

- **Zero external dependencies:** uses Go stdlib `crypto/rand`, `crypto/sha256`, and `crypto/subtle`.
- **Constant-time credential check:** compares SHA-256 digests of username and password with `subtle.ConstantTimeCompare`.
- **Opaque bearer tokens:** `POST /api/admin/login` returns a 32-byte random hex token. Only `SHA-256(token)` is persisted in SQLite (`admin_sessions`).
- **Survives server restarts:** because sessions live in SQLite, restarting the backend does not log out active admins.
- **Revocation & cleanup:** `POST /api/admin/logout` deletes the session row. Expired sessions are purged on login and lazily on access.
- **Authorization header:** all protected endpoints require `Authorization: Bearer <token>`.
- **CORS:** updated to allow methods `GET, POST, PATCH, DELETE, OPTIONS` and headers `Content-Type, Accept, Authorization`.

---

## 4. Database Schema & Additive Migrations

Migrations run automatically on startup in `backend/internal/db/db.go` and are safe for **both** fresh and pre-existing `./data/daylapu.db` files.

### New table: `admin_sessions`
```sql
CREATE TABLE IF NOT EXISTS admin_sessions (
    token_hash TEXT PRIMARY KEY,
    username TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL
);
```

### Added columns on `adoption_requests`
| Column | Type | Default | Constraint |
| --- | --- | --- | --- |
| `status` | `TEXT NOT NULL` | `'new'` | `CHECK(status IN ('new', 'in_review', 'approved', 'rejected'))` |
| `admin_note` | `TEXT NOT NULL` | `''` | max 500 runes (validated in service) |
| `updated_at` | `TEXT NOT NULL` | `''` | backfilled with `created_at` for legacy rows |

### Indexes
- `idx_adoption_requests_status` on `adoption_requests(status)`
- `idx_adoption_requests_pet_id` on `adoption_requests(pet_id)`
- `idx_admin_sessions_expires_at` on `admin_sessions(expires_at)`

---

## 5. Error Contract

Same uniform JSON error format as the public API:
```json
{
  "error": {
    "code": "UNAUTHORIZED",
    "message": "Invalid or expired admin token"
  }
}
```

Additional error codes introduced for the admin API:

| HTTP Status | Code | Meaning |
| --- | --- | --- |
| `401` | `UNAUTHORIZED` | Invalid credentials, missing header, or invalid/expired bearer token |
| `409` | `CONFLICT` | Deleting a pet that has linked donations or adoption requests |
| `503` | `ADMIN_DISABLED` | `ADMIN_PASSWORD` is not configured in environment |

Existing codes (`VALIDATION_ERROR` 400, `NOT_FOUND` 404, `PAYLOAD_TOO_LARGE` 413, `INTERNAL_ERROR` 500) apply identically.

---

## 6. API Endpoints Reference

All endpoints except `POST /api/admin/login` require `Authorization: Bearer <token>`.

### 6.1 Auth

#### `POST /api/admin/login` (public)
Request:
```json
{
  "username": "admin",
  "password": "change-me-to-a-strong-password"
}
```
Response `200`:
```json
{
  "token": "64-hex-char-opaque-token",
  "username": "admin",
  "expires_at": "2026-12-21T10:00:00Z"
}
```

#### `GET /api/admin/me`
Response `200`:
```json
{
  "username": "admin",
  "expires_at": "2026-12-21T10:00:00Z"
}
```

#### `POST /api/admin/logout`
Revokes the active session token.
Response `200`:
```json
{
  "status": "ok"
}
```

---

### 6.2 Dashboard Overview

#### `GET /api/admin/overview`
Response `200`:
```json
{
  "summary": {
    "total_collected": 1250,
    "total_spent": 840,
    "balance": 410,
    "donations_count": 34,
    "pets_total": 8,
    "pets_closed": 3,
    "expenses_by_category": [
      { "category": "medical", "amount": 520 },
      { "category": "food", "amount": 220 }
    ]
  },
  "pets_open": 5,
  "pets_urgent_open": 2,
  "expenses_count": 6,
  "adoption_requests_total": 4,
  "adoption_requests_by_status": {
    "new": 2,
    "in_review": 1,
    "approved": 1,
    "rejected": 0
  }
}
```

---

### 6.3 Pets Management

#### `GET /api/admin/pets`
Query params: `species` (`cat|dog|other`), `status` (`open|closed`), `urgent` (`true|false`), `q` (Cyrillic-safe case-insensitive search in `name`, `description`, `shelter_name`).

Response `200`:
```json
{
  "items": [
    {
      "id": 1,
      "name": "Барсик",
      "species": "cat",
      "age": "2 года",
      "shelter_name": "Добрый Дом",
      "description": "...",
      "photo_url": "/uploads/seed-barsik.jpg",
      "goal_amount": 350,
      "collected_amount": 200,
      "status": "open",
      "is_urgent": true,
      "created_at": "2026-12-10T10:00:00Z",
      "donations_count": 4,
      "expenses_total": 120,
      "adoption_requests_count": 2,
      "adoption_new_count": 1
    }
  ],
  "total": 1
}
```

#### `POST /api/admin/pets`
Same request/response contract and validation as public `POST /api/pets`.
Response `201`: `{ "pet": Pet }`.

#### `PATCH /api/admin/pets/{id}`
Partial update — send only fields to change (at least one required).
Allowed fields: `name`, `species`, `age`, `shelter_name`, `description`, `photo_url`, `goal_amount`, `is_urgent`, `status` (`open|closed`).
- All provided fields use the same validation rules as `POST /api/pets` (including species-aware age limits when `age` or `species` changes).
- Changing `goal_amount` does **not** implicitly change `status`; pass `status` explicitly to manually close or reopen.

Request example:
```json
{
  "is_urgent": false,
  "goal_amount": 400,
  "status": "closed"
}
```
Response `200`: `{ "pet": Pet }`.

#### `DELETE /api/admin/pets/{id}`
- If linked `donations` or `adoption_requests` exist -> `409 CONFLICT` (close the fundraiser instead to preserve audit integrity).
- Linked `expenses` are **preserved** with `pet_id = NULL` (`ON DELETE SET NULL`).

Response `200`:
```json
{
  "deleted_id": 9,
  "summary": { ... }
}
```

---

### 6.4 Adoption Requests Queue

#### `GET /api/admin/adoption-requests`
Query params:
- `status`: `new|in_review|approved|rejected`
- `pet_id`: positive integer
- `q`: Cyrillic-safe case-insensitive search in `applicant_name`, `contact`, `message`, `admin_note`, `pet_name`

Sorted by workflow priority (`new` -> `in_review` -> `approved` -> `rejected`), then newest first (`created_at DESC`).

Response `200`:
```json
{
  "items": [
    {
      "id": 1,
      "pet_id": 1,
      "pet_name": "Барсик",
      "applicant_name": "Мария",
      "contact": "@maria_minsk",
      "message": "Есть опыт с кошками, готова приехать на знакомство.",
      "status": "new",
      "admin_note": "",
      "created_at": "2026-12-20T10:15:00Z",
      "updated_at": "2026-12-20T10:15:00Z"
    }
  ],
  "total": 1
}
```

#### `PATCH /api/admin/adoption-requests/{id}`
Partial update — at least one of `status` or `admin_note` is required.
- `status`: `new|in_review|approved|rejected`
- `admin_note`: string, max 500 runes (empty string clears note)

Request example:
```json
{
  "status": "approved",
  "admin_note": "Созвонились, встреча в субботу в 14:00"
}
```
Response `200`: `{ "request": AdoptionRequestWithPet }`.

#### `DELETE /api/admin/adoption-requests/{id}`
Deletes an adoption request (e.g. spam or test entry).
Response `200`: `{ "deleted_id": 1 }`.

---

### 6.5 Expenses Management

#### `GET /api/admin/expenses`
Query params: `category`, `pet_id`.
Response `200`: `{ "items": [ExpenseWithPet], "total": number }`.

#### `POST /api/admin/expenses`
Same request/response contract as public `POST /api/expenses`.
Response `201`: `{ "expense": ExpenseWithPet, "summary": Summary }`.

#### `PATCH /api/admin/expenses/{id}`
Partial update — at least one field is required.
Allowed fields: `pet_id` (nullable!), `category`, `title`, `amount`, `receipt_url` (empty string clears receipt), `spent_at` (`YYYY-MM-DD`).
- **Omit `pet_id`** to keep the existing link unchanged.
- **Pass `"pet_id": null`** to unlink the expense from any pet (general shelter expense).
- **Pass `"pet_id": 2`** to reassign (validated that pet `2` exists, `404 NOT_FOUND` otherwise).

Response `200`: `{ "expense": ExpenseWithPet, "summary": Summary }`.

#### `DELETE /api/admin/expenses/{id}`
Deletes the expense inside a transaction and returns the recalculated global summary.
Response `200`: `{ "deleted_id": 7, "summary": Summary }`.

---

### 6.6 Donations Management

#### `GET /api/admin/donations`
Query params:
- `pet_id`: optional positive integer
- `limit`: default `50`, range `1..500`
- `offset`: default `0`, `>= 0`

Response `200`:
```json
{
  "items": [DonationWithPet],
  "total": 34,
  "offset": 0
}
```

#### `DELETE /api/admin/donations/{id}`
Atomic transaction:
1. Looks up donation (`404 NOT_FOUND` if missing).
2. Deletes the donation row.
3. Decrements `pets.collected_amount = MAX(0, collected_amount - amount)`.
4. If the pet's status was `'closed'` and `collected_amount - amount < goal_amount`, automatically reopens it to `'open'`.
5. Returns updated `pet` and recalculated `summary`.

Response `200`:
```json
{
  "deleted_id": 19,
  "pet": { ... },
  "summary": { ... }
}
```

---

## 7. Quick `curl` Smoke Flow

```bash
# 1. Login and grab token
TOKEN=$(curl -sS -X POST http://localhost:8080/api/admin/login \
  -H "Content-Type: application/json" \
  -d '{"username":"admin","password":"change-me-to-a-strong-password"}' \
  | node -e "const d = JSON.parse(require('fs').readFileSync(0,'utf8')); console.log(d.token ?? '');")

# 2. Check session and overview
curl -sS http://localhost:8080/api/admin/me -H "Authorization: Bearer $TOKEN"
curl -sS http://localhost:8080/api/admin/overview -H "Authorization: Bearer $TOKEN"

# 3. View adoption requests queue
curl -sS "http://localhost:8080/api/admin/adoption-requests?status=new" \
  -H "Authorization: Bearer $TOKEN"

# 4. Approve an adoption request
curl -sS -X PATCH http://localhost:8080/api/admin/adoption-requests/1 \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"status":"approved","admin_note":"Confirmed meeting"}'

# 5. Update a pet
curl -sS -X PATCH http://localhost:8080/api/admin/pets/1 \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"is_urgent":false}'

# 6. Logout
curl -sS -X POST http://localhost:8080/api/admin/logout \
  -H "Authorization: Bearer $TOKEN"
```

---

## 8. Frontend Integration Notes

- Store the token in `localStorage` (or `sessionStorage`) and send `Authorization: Bearer <token>` on `/api/admin/*` requests.
- On `401 UNAUTHORIZED` from any `/api/admin/*` route, clear the stored token and redirect to the admin login screen.
- On `503 ADMIN_DISABLED`, show a clear message instructing the operator to set `ADMIN_PASSWORD` in `.env` and restart the backend.
- Photo and receipt uploads in the admin UI can reuse the existing `POST /api/uploads` endpoint (`multipart/form-data`, field `file`), then pass the returned `url` to `PATCH /api/admin/pets/{id}` or `POST`/`PATCH /api/admin/expenses`.
- Note on `PATCH /api/admin/expenses/{id}`: omit `pet_id` when not changed; send `pet_id: null` explicitly when clearing the link to a pet.

---

## 9. Security Notes & Production Roadmap

- **Current MVP scope:**
  - Single admin account from environment variables (`ADMIN_USERNAME`, `ADMIN_PASSWORD`).
  - Existing public write endpoints (`POST /api/pets`, `POST /api/expenses`, `POST /api/uploads`) remain open so the hackathon demo frontend keeps working without requiring login.
  - No rate limiting on `/api/admin/login` yet.
- **Recommended next steps before production:**
  - Move `POST /api/pets`, `POST /api/expenses`, and `POST /api/uploads` behind admin/shelter auth (or moderation queue).
  - Add per-IP rate limiting / brute-force lockout on `/api/admin/login`.
  - Support multi-user RBAC (`superadmin`, `shelter_admin`, `moderator`) with bcrypt/argon2 password hashes in DB.
  - Add an immutable `audit_log` table recording who changed or deleted pets, expenses, donations, and adoption requests.
  - Serve strictly over HTTPS so bearer tokens cannot be intercepted in transit.

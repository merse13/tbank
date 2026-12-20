# Fixes & Image Compression Spec — Dai Lapu (`FIXES_SPEC.md`)

> **Status:** Ready for implementation (split cleanly into independent Backend & Frontend tracks)  
> **Baseline commits:** `e9bbb99` (backend) + `7ed8603` (frontend)  
> **Goal:** Close all critical hackathon rubric gaps before the demo, add server-side photo compression for large uploads (>5 MB), and fix mobile/state/UX bugs without breaking the frozen REST API contract.

---

## 0. Priority Summary

| Priority | Track | Item | Why |
| --- | --- | --- | --- |
| **P0** | Frontend | F1. "Забрать в семью" (`POST /api/pets/{id}/adopt`) + `adoption_requests_count` | Mandatory Core MVP feature from hackathon brief (45 pts at risk). |
| **P0** | Backend | B1. Server-side image compressor (`POST /api/uploads` up to `20 MB`) | Requested by team; real phone photos often exceed 5 MB. |
| **P0** | Frontend | F2. Fix `375px` horizontal overflow in tabs (`ReportsPage`, `PetDetailPage`) | Mobile UX criterion (15 pts). |
| **P0** | Frontend | F3. Fix `loading` / `error` state bugs (`CatalogPage`, `ReportsPage`) | Prevent silent summary failure, stuck error banners, and empty-state flashes. |
| **P0** | Docs/BE | B2. Align Go version (`go.mod` vs `README.md`) | Avoid clean-machine launch penalty (`-3..-5`). |
| **P1** | Frontend | F4. Sync upload limit (`20 MB`), reset `<input type="file">`, receipt preview/`onError` | Matches B1 + fixes stuck file picker UX. |
| **P1** | Frontend | F5. `DonateModal` & `AddExpenseModal` UX fixes (`noValidate`, close guard, `formatBYN`) | Prevents confusing UX during demo. |
| **P1** | Frontend | F6. CSV export error handling, TS type fix, mobile disclaimer, copy/error localization | Clean transparency & honest demo disclosure. |
| **P2** | Frontend | F7. Optional cleanup (remove Vite template assets, favicon, offline fallback, toast timer) | Nice-to-have polish if time remains. |

---

## 1. Backend Track (`backend/**`)

### B1. Server-Side Image Compressor (`POST /api/uploads`)

**Problem:** Real smartphone photos are frequently `6–15 MB` and currently fail with `413 PAYLOAD_TOO_LARGE` at `maxUploadFileBytes = 5 << 20` ([upload.go](backend/internal/handler/upload.go#L19)).

**Design Constraints:**
- **Pure Go, zero CGO, zero external binaries** (no `libvips`, `ffmpeg`, or `ImageMagick`).
- Add only one official dependency: `golang.org/x/image` (`golang.org/x/image/webp` for decoding WebP, `golang.org/x/image/draw` for `BiLinear` / `CatmullRom` downscaling).
- Keep the response backwards-compatible (`"url": "/uploads/<uuid>.<ext>"`). Optional additive metadata fields are allowed and safely ignored by older clients.

#### 1.1 Limits & Safety Guards
Update constants in `backend/internal/handler/upload.go`:
```go
const (
    maxUploadFileBytes    = 20 << 20 // 20 MB raw input
    maxUploadRequestBytes = maxUploadFileBytes + (1 << 20)
    sniffHeaderBytes      = 512

    maxDecodedDimension   = 12000      // px per side (decompression bomb guard)
    maxDecodedPixels      = 60_000_000 // 60 MP total
    maxOutputDimension    = 1600       // resize longest side down to <= 1600 px
    jpegQualityPrimary    = 82
    jpegQualityFallback   = 72
    recompressTargetBytes = 2 << 20    // if JPEG > 2 MB after q=82, retry at q=72
    passthroughMaxBytes   = 300 << 10  // skip re-encode for already small JPEG/PNG
    webpPassthroughBytes  = 1500 << 10 // keep WebP untouched if <= 1.5 MB and <= 1600 px
)
```

> **Memory tip:** Do **not** buffer a 20 MB upload fully in RAM when avoidable. Stream the multipart file into a temp file inside `uploadDir` (or `os.CreateTemp`), enforce `io.LimitReader(..., maxUploadFileBytes+1)` (return `413 PAYLOAD_TOO_LARGE` and remove temp file if exceeded), then inspect magic bytes, config, and decode from the temp file. Always `defer os.Remove(tempPath)` so failed requests leave zero orphan files.

#### 1.2 Processing Pipeline (New helper: `backend/internal/handler/image_compress.go`)
1. **Sniff MIME type** on the first 512 bytes using `http.DetectContentType`.
   - Allow only `image/jpeg`, `image/png`, `image/webp`. Anything else → `415 UNSUPPORTED_MEDIA_TYPE`.
2. **Read EXIF orientation for JPEG** before decoding pixels (tiny pure-Go APP1 parser checking tag `0x0112`, values `1..8`, handling `3` = 180°, `6` = 90° CW, `8` = 270° CW, and optional mirrors `2/4/5/7`). Without this, many iPhone/Android portrait photos get saved rotated sideways once re-encoded without EXIF metadata.
   - If EXIF parsing fails or is absent, default to orientation `1` (do not fail the upload).
3. **Check dimensions before full decode** via `image.DecodeConfig`:
   - If `DecodeConfig` fails → `400 VALIDATION_ERROR` (`"Invalid or corrupted image file"`).
   - If `cfg.Width <= 0 || cfg.Height <= 0 || cfg.Width > maxDecodedDimension || cfg.Height > maxDecodedDimension || int64(cfg.Width)*int64(cfg.Height) > maxDecodedPixels` → `400 VALIDATION_ERROR` (`"Image dimensions are too large"`).
4. **Fast-path passthrough** (saves CPU and preserves quality/animation):
   - `image/jpeg`: if `rawSize <= passthroughMaxBytes && max(w, h) <= maxOutputDimension && orientation == 1`, move/copy temp file as `<uuid>.jpg`.
   - `image/png`: if `rawSize <= passthroughMaxBytes && max(w, h) <= maxOutputDimension`, move/copy as `<uuid>.png`.
   - `image/webp`: if `rawSize <= webpPassthroughBytes && max(w, h) <= maxOutputDimension`, move/copy as `<uuid>.webp`.
5. **Decode full image:**
   - Use standard `image/jpeg`, `image/png`, and `_ "golang.org/x/image/webp"` (imported explicitly in `image_compress.go`).
   - If `image.Decode` fails → `400 VALIDATION_ERROR` (`"Invalid or corrupted image file"`).
6. **Apply EXIF orientation** (JPEG only, if orientation != 1).
7. **Resize down (never upscale):**
   - If `max(w, h) > maxOutputDimension`, compute proportional `(newW, newH)` where `max(newW, newH) == maxOutputDimension` (minimum `1px`).
   - Use `draw.BiLinear.Scale` (fast, crisp, low CPU) or `draw.CatmullRom.Scale` (slightly sharper, still fast on a single upload). Note: target canvas is `image.NewRGBA` (or `image.NewNRGBA` for transparent PNG).
8. **Choose output format & encode:**
   - **JPEG input:** encode `.jpg` with `jpeg.Options{Quality: 82}`. If output size `> recompressTargetBytes`, re-encode once with `Quality: 72`.
   - **PNG input:**
     - Check `hasTransparency(img)` (scan alpha channel; short-circuit on the first pixel with `a < 0xffff`).
     - If transparent: encode `.png` with `png.Encoder{CompressionLevel: png.BestCompression}`.
     - If opaque: flatten (already opaque) and encode `.jpg` (`Quality: 82`, fallback `72`) — shrinks large PNG screenshots/photos by 5–10×.
   - **WebP input (that exceeded passthrough):** stdlib has no WebP encoder, so composite onto solid white background (`#FFFFFF`) if transparent and encode `.jpg` (`Quality: 82`, fallback `72`).
9. **Save atomically:**
   - Write output to `<uuid>.<ext>` using `os.O_CREATE|os.O_WRONLY|os.O_EXCL` (`0o644`), close cleanly, check close error, remove partial file on any error.
   - Remove the temporary raw upload file.
10. **JSON Response (`201 Created`):**
    ```json
    {
      "url": "/uploads/<uuid>.jpg",
      "original_bytes": 8421504,
      "compressed_bytes": 248912,
      "width": 1200,
      "height": 1600
    }
    ```
    - `url` remains the primary contract field.

#### 1.3 Backend Tests to Add (`backend/internal/app_test.go`)
- Large valid PNG/JPEG (e.g. `2400x1800` or > `5 MB` synthetic noisy image) returns `201`, saved file is resized to `<= 1600px` on longest side, and `compressed_bytes < original_bytes` (or valid smaller JPEG).
- Upload `> 20 MB` returns `413 PAYLOAD_TOO_LARGE` and leaves no stray temp files in `uploadDir`.
- Non-image bytes still return `415 UNSUPPORTED_MEDIA_TYPE`.
- Corrupt image bytes with valid JPEG header return `400 VALIDATION_ERROR` (not `500`).
- Decompression bomb header (if tested via unit test with mocked/crafted PNG IHDR `20000x20000`) returns `400 VALIDATION_ERROR` without allocating gigabytes of RAM.
- JPEG with EXIF orientation `6` (90° CW) produces swapped output dimensions (`width < height` for a landscape pixel buffer).
- Small WebP (`<= 1.5 MB`, `<= 1600px`) is kept as `.webp`.

> **Also update docs:** update `5 MB` → `20 MB` in [README.md](README.md#L71) and [AGENTS.md](AGENTS.md) if referencing the upload cap.

---

### B2. Align Go Version (`backend/go.mod` vs `README.md`)

**Problem:** [backend/go.mod](backend/go.mod#L3) declares `go 1.26.0`, whereas [README.md](README.md#L22) and [BACKEND_SPEC.md](BACKEND_SPEC.md#L23) promise `Go 1.22+`. On machines with Go `1.22–1.25`, `go run` either downloads Go `1.26.0` or fails offline.

**Fix (pick one):**
- **Preferred (fastest & zero dependency breakage):** update `README.md` (`Prerequisites` and `Tech Stack`) to state `Go 1.26+` (matching `go.mod` and `modernc.org/sqlite v1.64.0`), **or**
- **If team requires Go 1.22–1.25:** verify whether `modernc.org/sqlite v1.64.0` compiles with a lower `go` directive (or pin an older `modernc.org/sqlite` compatible with `go 1.22`/`1.24`), then re-run `go mod tidy && go test ./...`.

---

### B3. Verify Backend After Changes
```bash
cd backend
go mod tidy
go vet ./...
go test -v -count=1 ./...
go build ./cmd/server
```
Also run a quick `curl` upload of a real `6–10 MB` smartphone JPEG and inspect dimensions and output file size in `./uploads/`.

---

## 2. Frontend Track (`frontend/**`)

### F1. [P0] Mandatory MVP: "Забрать в семью" (`POST /api/pets/{id}/adopt`)

**Contract (already implemented in `backend/internal/handler/adoption.go`):**
- `GET /api/pets/{id}` returns:
  ```json
  {
    "pet": { ... },
    "donations": [ ... ],
    "expenses": [ ... ],
    "adoption_requests_count": 2
  }
  ```
- `POST /api/pets/{id}/adopt`:
  - Request:
    ```json
    {
      "applicant_name": "Мария",
      "contact": "@maria_minsk",
      "message": "Есть опыт с кошками, готова приехать на знакомство."
    }
    ```
  - Server validation: `applicant_name` `1..60` chars (required), `contact` `3..120` chars (required), `message` `0..300` chars (optional). Allowed for **both `open` and `closed`** fundraising pets.
  - Response `201`:
    ```json
    {
      "request": { "id": 1, "pet_id": 1, "applicant_name": "Мария", "contact": "@maria_minsk", "message": "...", "created_at": "..." },
      "adoption_requests_count": 3
    }
    ```

**How to implement (matching existing FSD structure):**
1. **`frontend/src/entities/pet/api/petApi.ts`**
   - Add `adoption_requests_count: number` to `PetDetailResponse`.
   - Default it to `data.adoption_requests_count ?? 0` inside `getPetById`.
2. **Create `frontend/src/features/adopt-pet/`:**
   - `api/adoptApi.ts`:
     - Types: `CreateAdoptionInput` (`applicant_name`, `contact`, `message`), `AdoptionRequest`, `AdoptPetResponse` (`request`, `adoption_requests_count`).
     - Function: `submitAdoptionRequest(petId: number, input: CreateAdoptionInput): Promise<AdoptPetResponse>` calling `POST /api/pets/${petId}/adopt`.
   - `ui/AdoptModal.tsx` (follow `DonateModal.tsx` styling & keyboard rules):
     - Form with `noValidate`:
       - «Ваше имя» (`applicant_name`, required, `1..60` chars, `maxLength={60}`).
       - «Как с вами связаться» (`contact`, required, `3..120` chars, `maxLength={120}`, placeholder: `Телефон, email или @telegram`).
       - «Комментарий для приюта» (`message`, optional, `maxLength={300}`, textarea).
     - Client-side validation matching backend rune lengths (trim before checking).
     - Short privacy note: «Контакты передаются только приюту и не публикуются в открытом профиле питомца.»
     - Disable backdrop/Escape close while `submitting === true`.
     - Success screen: confirmation text («Заявка отправлена! Приют свяжется с вами.»), button «Вернуться к питомцу».
   - `index.ts`: export `AdoptModal` and types.
3. **`frontend/src/pages/pet-detail/ui/PetDetailPage.tsx`:**
   - Add state: `adoptionCount` (initialized from `data.adoption_requests_count`) and `adoptOpen`.
   - Show the **«Забрать в семью»** secondary button (with `Home` or `PawPrint` icon from `lucide-react`) for **both `open` and `closed`** pets!
     - When `open`: stacked or side-by-side (`flex flex-col sm:flex-row gap-2.5`) with primary yellow «Поддержать питомца» and secondary outlined «Забрать в семью».
     - When `closed`: keep the green «Нужная сумма собрана» banner and place **«Забрать в семью»** directly below it.
   - Show subtle live counter when `adoptionCount > 0` (e.g. `Заявок на знакомство: {adoptionCount}`).
   - On `AdoptModal` `onSuccess`: update `setAdoptionCount(res.adoption_requests_count)` and call `showToast(...)`.
   - Reset `adoptOpen`, `donateOpen`, `activeTab`, `receiptPreview` when `petId` changes.

---

### F2. [P0] Fix Mobile (`375px`) Horizontal Overflow in Tabs

**Affected files:**
- [ReportsPage.tsx](frontend/src/pages/reports/ui/ReportsPage.tsx#L141-L172): `inline-flex` without `flex-wrap` overflows ~405px on a 343px inner mobile width.
- [PetDetailPage.tsx](frontend/src/pages/pet-detail/ui/PetDetailPage.tsx#L204-L235): same pattern, borderline (~325px).

**Fix:**
- Change tablist container to:
  ```tsx
  className="grid w-full grid-cols-2 gap-1 rounded-xl bg-[#ECEAE4] p-1 sm:inline-flex sm:w-auto"
  ```
- Shorten button padding on mobile (`px-2.5 text-xs sm:px-4 sm:text-sm`) and/or shorten label on mobile (`<span className="sm:hidden">Расходы</span><span className="hidden sm:inline">Реестр расходов</span>` and `Пожертвования` / `Последние пожертвования`), so neither tab overflows or wraps awkwardly at `375px`.
- Add matching `id`, `aria-controls`, and `role="tabpanel"` on the content container for basic accessibility.

---

### F3. [P0] Fix `loading` / `error` & Race Condition Bugs

1. **`CatalogPage.tsx`** ([CatalogPage.tsx](frontend/src/pages/catalog/ui/CatalogPage.tsx#L43-L76)):
   - Stop silently swallowing `/api/summary` errors in `loadSummary`: expose a separate `summaryError` state (or inline subtle retry alert) instead of letting `FinancialSummary` vanish silently.
   - Add request cancellation (`AbortController` or a `requestId` ref counter) to `loadPets` so a slower earlier filter response cannot overwrite newer filter results.
2. **`ReportsPage.tsx`** ([ReportsPage.tsx](frontend/src/pages/reports/ui/ReportsPage.tsx#L43-L88,L138,L181-L191)):
   - Reset `setError(null)` at the start of `loadExpenses`.
   - Guard `loadExpenses` with `AbortController` / `requestId` ref when switching category quickly.
   - Pass `loading={loadingMain}` to `ExpenseBreakdown` (render a simple skeleton while loading instead of flashing «Пока нет данных о расходах по категориям»).
   - Render a skeleton on the `donations` tab while `loadingMain === true` instead of flashing `EmptyState`.
   - Add a subtle note next to the donations tab or caption that it displays up to the last 20 entries (`getDonations(20)`).
   - Keep `expenses` sorted correctly on optimistic insert (`spent_at DESC, created_at DESC, id DESC`) in [ReportsPage.tsx](frontend/src/pages/reports/ui/ReportsPage.tsx#L201-L203) — simplest and always exact: re-call `void loadExpenses()` or sort after prepending.

---

### F4. [P1] Sync 20 MB Upload Limit & File Picker Fixes

Once Backend B1 lands:
1. **`PhotoUploader.tsx`** ([PhotoUploader.tsx](frontend/src/features/upload-photo/ui/PhotoUploader.tsx#L22-L47,L65,L128-L136)):
   - Update client limit from `5 * 1024 * 1024` → `20 * 1024 * 1024` and message to `'Размер файла не должен превышать 20 МБ.'`.
   - Add short helper text under the upload button: `До 20 МБ · фото сжимается автоматически`.
   - Always reset `e.target.value = ''` in `finally` (and before returning on validation error) so re-selecting the same file after an error triggers `onChange`.
   - Add `onError` handler on the preview `<img>` (show fallback placeholder box/text instead of a broken image icon).
   - Add `aria-pressed={value === preset.url}` on preset photo buttons.
2. **`AddExpenseModal.tsx`** ([AddExpenseModal.tsx](frontend/src/features/add-expense/ui/AddExpenseModal.tsx#L62-L83,L275-L302)):
   - Update client limit from `5 * 1024 * 1024` → `20 * 1024 * 1024` and message to `'Размер файла чека не должен превышать 20 МБ.'`.
   - Always reset `e.target.value = ''` so re-selecting the same file works.
   - Show a small thumbnail preview of `receiptUrl` and a «Удалить чек» button (`setReceiptUrl('')`).

---

### F5. [P1] `DonateModal` & `AddExpenseModal` UX Fixes

1. **`DonateModal.tsx`:**
   - Add `noValidate` on `<form>` (so custom Russian errors show instead of native browser tooltips).
   - Block closing via backdrop click or `Escape` while `submitting === true`.
   - Format the submit button amount with `formatBYN(parsedAmount)` when valid integer > 0; otherwise show plain `'Поддержать'`.
   - Accept optional `successActionLabel?: string` prop (default `'Закрыть'` when opened from `CatalogPage`, `'Вернуться к питомцу'` when opened from `PetDetailPage`).
   - Validate `purpose.trim().length <= 80` in JS and enforce `maxLength={80}`.
   - Consider tightening preset button text padding on `375px` so `30 BYN · Прививка` breathes cleanly.
2. **`AddExpenseModal.tsx`:**
   - Add `noValidate` on `<form>`.
   - Block closing via backdrop click or `Escape` while `submitting === true || uploading === true`.
3. **`AddPetPage.tsx`:**
   - Add `maxLength` attributes matching backend rules (`name`: 80, `age`: 40, `shelter_name`: 80, `description`: 2000, `photo_url`: 500).
   - Tighten client-side `photo_url` validation to match backend `validateMediaURL`: reject leading `/\`, reject control chars, require host for `http://`/`https://`, max `500` chars.

---

### F6. [P1] CSV Error Handling, Types, Mobile Disclaimer & Copy

1. **CSV export button** ([ReportsPage.tsx](frontend/src/pages/reports/ui/ReportsPage.tsx#L107-L114)):
   - Replace raw `<a href={getExportCsvUrl()} download>` with a `<button>` handler that calls `fetch(getExportCsvUrl())`, checks `res.ok` (parses JSON error and shows toast/banner on failure), then downloads via `URL.createObjectURL(blob)` + temporary `<a>` + `URL.revokeObjectURL`.
2. **Type fix** ([types.ts](frontend/src/entities/expense/model/types.ts#L19-L21)):
   - Change `pet_name?: string` → `pet_name: string | null` to match backend JSON.
3. **Copy & error localization:**
   - [types.ts](frontend/src/entities/pet/model/types.ts#L40): change `other: 'Другие'` → `other: 'Другое'` (reads naturally as `Другое · 10 месяцев`).
   - [httpClient.ts](frontend/src/shared/api/httpClient.ts#L22-L28): replace `'Проверьте, что backend запущен.'` with `'Сервер временно недоступен. Попробуйте обновить страницу позже.'`. Map known English backend error messages (e.g. `"Fundraiser is already closed"`, `"Pet not found"`, `"File exceeds 20 MB limit"`) to clean Russian strings so raw English never flashes in the UI.
4. **Mobile simulation disclaimer** ([AppShell.tsx](frontend/src/widgets/app-shell/ui/AppShell.tsx#L60)):
   - Remove `hidden sm:block` (or show a compact one-line footer above the bottom nav on mobile) so honest payment simulation disclosure is visible on phones outside `DonateModal` too.
5. **`PetDetailPage.tsx` error state** ([PetDetailPage.tsx](frontend/src/pages/pet-detail/ui/PetDetailPage.tsx#L49-L53,L94-L110)):
   - Hide the «Повторить загрузку» button when `petId` is syntactically invalid or backend returned `404`.
6. **`ReceiptLightbox.tsx`:**
   - Add `onError` fallback message if a receipt image fails to load.
7. **`PetCard.tsx`:**
   - Sync `imgSrc` when `pet.photo_url` prop changes (or key `<img>` by `pet.photo_url`).

---

### F7. [P2] Optional Cleanup & Offline Hardening

Only after P0 and P1 pass E2E:
- Remove unused Vite template files: `frontend/src/assets/hero.png`, `frontend/src/assets/react.svg`, `frontend/src/assets/vite.svg`, `frontend/public/icons.svg`, replace `frontend/public/favicon.svg` with a clean paw icon and link `<link rel="icon" type="image/svg+xml" href="/favicon.svg" />` in `frontend/index.html`.
- Offline hardening: replace external `images.unsplash.com` URLs in `frontend/src/entities/pet/model/photos.ts` with local seed assets (`/uploads/seed-*.jpg`) or bundled local images so preset/fallback photos work even if venue Wi-Fi drops.
- Clear `setTimeout` timers on unmount in `ToastProvider.tsx`.
- Lock `document.body.style.overflow = 'hidden'` while modals/lightbox are open.

---

## 3. End-to-End Verification Checklist (Before Jury Demo)

1. Run backend checks: `go vet ./...`, `go test -v -count=1 ./...`, `go build ./cmd/server`.
2. Run frontend checks: `npm run lint`, `npm run build` (includes `tsc -b`).
3. Start both servers (`backend` on `:8080`, `frontend` on `:5173`) and verify in browser:
   - **Desktop & Mobile (`375px`):** zero horizontal overflow on Catalog, Pet Detail (tabs), Add Pet, and Reports (tabs & ledger).
   - **Upload > 5 MB photo (e.g. `8–12 MB` JPEG):** succeeds (`201`), displays properly, and file on disk in `./uploads/` is compressed (`<= 1600px`, much smaller than input).
   - **Add Pet flow:** create pet with uploaded photo → appears in catalog.
   - **Adoption flow ("Забрать в семью"):** submit request on both an `open` and a `closed` pet → `adoption_requests_count` increments, contacts are NOT visible anywhere in public page/network response.
   - **Donation flow:** donate → progress bar & global totals update immediately; donating to goal auto-closes pet; further donation is blocked cleanly.
   - **Transparency flow:** add expense with receipt photo → view receipt lightbox → category breakdown updates → download CSV (opens cleanly in Cyrillic).
   - **Persistence check:** hard-refresh (`F5`), stop backend (`Ctrl+C`), restart backend, reload (`F5`) → new pet, uploaded compressed photo, adoption count, donation, and expense all persist intact.

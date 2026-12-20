# Спецификация админ-бэкенда — Dai Lapu (`backend/`)

> **Статус:** реализовано и покрыто интеграционными тестами (`backend/internal/admin_test.go`)  
> **Область:** эндпоинты `/api/admin/*`, сессии в SQLite, безопасные аддитивные миграции `adoption_requests`

---

## 1. Зачем нужен админ-бэкенд

В публичном MVP пользователи могут смотреть питомцев, жертвовать, создавать карточки/расходы и оставлять заявки на усыновление (`POST /api/pets/{id}/adopt`). Без админ-бэкенда невозможно:

- просматривать заявки на усыновление (контакты заявителей намеренно скрыты в публичном `GET /api/pets/{id}`);
- вести статусы заявок (`new` -> `in_review` -> `approved` / `rejected`) и оставлять внутренние заметки;
- редактировать карточки питомцев, менять срочность и вручную закрывать/открывать сборы;
- удалять ошибочные/тестовые записи о питомцах, расходах и пожертвованиях с пересчётом итогов.

Все существующие публичные эндпоинты сохранены без изменений для полной обратной совместимости с текущим фронтендом.

---

## 2. Переменные окружения

| Переменная | По умолчанию | Описание |
| --- | --- | --- |
| `ADMIN_USERNAME` | `admin` | Логин администратора |
| `ADMIN_PASSWORD` | `""` (выключено) | Пароль администратора. **Пароль не зашит в коде.** Если не задан, все `/api/admin/*` возвращают `503 ADMIN_DISABLED`, а при старте логируется предупреждение. |
| `ADMIN_SESSION_TTL` | `24h` | Время жизни сессии (формат Go `time.ParseDuration`, например `12h`, `24h`, `168h`) |

Пример `.env`:
```env
ADMIN_USERNAME=admin
ADMIN_PASSWORD=change-me-to-a-strong-password
ADMIN_SESSION_TTL=24h
```

---

## 3. Аутентификация и хранение сессий

- **Без лишних зависимостей:** только стандартная библиотека Go (`crypto/rand`, `crypto/sha256`, `crypto/subtle`).
- **Защита от timing-атак:** логин и пароль проверяются через `subtle.ConstantTimeCompare` по SHA-256 хэшам.
- **Bearer-токены:** `POST /api/admin/login` выдаёт случайный 32-байтовый hex-токен. В SQLite (`admin_sessions`) сохраняется только `SHA-256(token)`.
- **Переживает перезапуск бэкенда:** сессии лежат в SQLite, поэтому рестарт сервера не разлогинивает администратора.
- **Выход и очистка:** `POST /api/admin/logout` удаляет запись сессии. Просроченные сессии чистятся при логине и при обращении.
- **Заголовок:** на все защищённые роуты передаётся `Authorization: Bearer <token>`.
- **CORS:** разрешены методы `GET, POST, PATCH, DELETE, OPTIONS` и заголовки `Content-Type, Accept, Authorization`.

---

## 4. Изменения схемы БД и миграции

Миграции запускаются автоматически при старте (`backend/internal/db/db.go`) и безопасны как для новой БД, так и для уже существующей `./data/daylapu.db`.

### Новая таблица `admin_sessions`
```sql
CREATE TABLE IF NOT EXISTS admin_sessions (
    token_hash TEXT PRIMARY KEY,
    username TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL
);
```

### Новые колонки в `adoption_requests`
| Колонка | Тип | По умолчанию | Ограничение |
| --- | --- | --- | --- |
| `status` | `TEXT NOT NULL` | `'new'` | `CHECK(status IN ('new', 'in_review', 'approved', 'rejected'))` |
| `admin_note` | `TEXT NOT NULL` | `''` | до 500 символов (проверяется сервисом) |
| `updated_at` | `TEXT NOT NULL` | `''` | для старых записей заполняется из `created_at` |

### Индексы
- `idx_adoption_requests_status`
- `idx_adoption_requests_pet_id`
- `idx_admin_sessions_expires_at`

---

## 5. Коды ошибок

Формат ошибок единый с публичным API:
```json
{
  "error": {
    "code": "UNAUTHORIZED",
    "message": "Invalid or expired admin token"
  }
}
```

Новые коды для админки:

| HTTP | Code | Когда возвращается |
| --- | --- | --- |
| `401` | `UNAUTHORIZED` | Неверный логин/пароль, нет заголовка `Authorization`, токен недействителен или истёк |
| `409` | `CONFLICT` | Попытка удалить питомца, у которого есть пожертвования или заявки на усыновление |
| `503` | `ADMIN_DISABLED` | Не задана переменная окружения `ADMIN_PASSWORD` |

---

## 6. Справочник эндпоинтов

Все маршруты, кроме `POST /api/admin/login`, требуют заголовок `Authorization: Bearer <token>`.

### Авторизация
- `POST /api/admin/login` (публичный) — вход `{ "username", "password" }` -> `200 { "token", "username", "expires_at" }`
- `GET /api/admin/me` — информация о текущей сессии -> `200 { "username", "expires_at" }`
- `POST /api/admin/logout` — отзыв токена -> `200 { "status": "ok" }`

### Дашборд
- `GET /api/admin/overview` — возвращает публичный `summary` плюс:
  - `pets_open`, `pets_urgent_open`
  - `expenses_count`
  - `adoption_requests_total`
  - `adoption_requests_by_status`: `{ "new", "in_review", "approved", "rejected" }`

### Питомцы
- `GET /api/admin/pets` — фильтры `species`, `status`, `urgent`, `q`. Каждый питомец дополнен счётчиками: `donations_count`, `expenses_total`, `adoption_requests_count`, `adoption_new_count`.
- `POST /api/admin/pets` — создание карточки (та же валидация, что и в `POST /api/pets`). -> `201 { "pet" }`
- `PATCH /api/admin/pets/{id}` — частичное обновление любых полей: `name`, `species`, `age`, `shelter_name`, `description`, `photo_url`, `goal_amount`, `is_urgent`, `status` (`open|closed`). Пустой JSON отклоняется с `400`. Изменение `goal_amount` не меняет `status` неявно — статус меняется только если передать его явно. -> `200 { "pet" }`
- `DELETE /api/admin/pets/{id}` — если есть связанные `donations` или `adoption_requests`, вернёт `409 CONFLICT` (вместо удаления лучше закрыть сбор). Связанные `expenses` сохраняются с `pet_id = NULL` (`ON DELETE SET NULL`). -> `200 { "deleted_id", "summary" }`

### Заявки на усыновление
- `GET /api/admin/adoption-requests` — фильтры `status` (`new|in_review|approved|rejected`), `pet_id`, `q` (поиск без учёта регистра, включая кириллицу, по `applicant_name`, `contact`, `message`, `admin_note`, `pet_name`). Сортировка: `new` -> `in_review` -> `approved` -> `rejected`, затем новые сверху. -> `200 { "items", "total" }`
- `PATCH /api/admin/adoption-requests/{id}` — частичное обновление `status` и/или `admin_note` (до 500 символов). -> `200 { "request" }`
- `DELETE /api/admin/adoption-requests/{id}` — удаление заявки (спам/тест). -> `200 { "deleted_id" }`

### Расходы
- `GET /api/admin/expenses` — фильтры `category`, `pet_id`. -> `200 { "items", "total" }`
- `POST /api/admin/expenses` — создание расхода. -> `201 { "expense", "summary" }`
- `PATCH /api/admin/expenses/{id}` — частичное обновление: `pet_id`, `category`, `title`, `amount`, `receipt_url` (пустая строка очищает чек), `spent_at`.
  - Если **не передавать** `pet_id` — привязка к питомцу не меняется.
  - Если передать `"pet_id": null` — расход отвязывается от питомца (общий расход приюта).
  - Если передать число — проверяется существование питомца.
  -> `200 { "expense", "summary" }`
- `DELETE /api/admin/expenses/{id}` — удаление расхода в транзакции с пересчётом `summary`. -> `200 { "deleted_id", "summary" }`

### Пожертвования
- `GET /api/admin/donations` — параметры `pet_id`, `limit` (по умолчанию `50`, макс. `500`), `offset` (по умолчанию `0`). -> `200 { "items", "total", "offset" }`
- `DELETE /api/admin/donations/{id}` — атомарная транзакция: удаляет запись, уменьшает `pets.collected_amount = MAX(0, collected_amount - amount)`, если сбор был закрыт и сумма стала меньше цели — автоматически открывает его (`status = 'open'`), возвращает обновлённых `pet` и `summary`. -> `200 { "deleted_id", "pet", "summary" }`

---

## 7. Пример проверки через `curl`

```bash
# 1. Вход
TOKEN=$(curl -sS -X POST http://localhost:8080/api/admin/login \
  -H "Content-Type: application/json" \
  -d '{"username":"admin","password":"change-me-to-a-strong-password"}' \
  | node -e "const d = JSON.parse(require('fs').readFileSync(0,'utf8')); console.log(d.token ?? '');")

# 2. Общая сводка
curl -sS http://localhost:8080/api/admin/overview -H "Authorization: Bearer $TOKEN"

# 3. Новые заявки на усыновление
curl -sS "http://localhost:8080/api/admin/adoption-requests?status=new" \
  -H "Authorization: Bearer $TOKEN"

# 4. Одобрить заявку
curl -sS -X PATCH http://localhost:8080/api/admin/adoption-requests/1 \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"status":"approved","admin_note":"Созвонились, встреча в субботу"}'

# 5. Выйти
curl -sS -X POST http://localhost:8080/api/admin/logout \
  -H "Authorization: Bearer $TOKEN"
```

---

## 8. Подсказки для фронтенд-админки

- Сохранять токен в `localStorage`/`sessionStorage` и подставлять `Authorization: Bearer <token>` для всех запросов `/api/admin/*`.
- При ответе `401` — сбрасывать токен и отправлять на экран входа.
- При ответе `503 ADMIN_DISABLED` — показывать понятное сообщение, что нужно задать `ADMIN_PASSWORD` в `.env` и перезапустить бэкенд.
- Для загрузки фото питомца и чеков переиспользовать существующий `POST /api/uploads`.

---

## 9. Безопасность и дальнейшие шаги

- Сейчас оставлен один админ-аккаунт из env-переменных; публичные `POST /api/pets`, `POST /api/expenses`, `POST /api/uploads` оставлены открытыми ради обратной совместимости с текущим MVP-фронтендом.
- Перед продакшеном стоит:
  - закрыть `POST /api/pets`, `POST /api/expenses`, `POST /api/uploads` авторизацией или модерацией;
  - добавить rate limiting на `/api/admin/login`;
  - перейти на пользователей в БД с ролями (`superadmin`, `shelter_admin`, `moderator`) и хэшами `argon2id`/`bcrypt`;
  - добавить таблицу `audit_log` для журнала действий админов;
  - работать строго по HTTPS.

Полная англоязычная версия: [ADMIN_SPEC.md](ADMIN_SPEC.md).

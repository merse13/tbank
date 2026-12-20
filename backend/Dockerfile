# syntax=docker/dockerfile:1

FROM golang:1.26-alpine AS builder

WORKDIR /src

COPY go.mod go.sum ./
RUN go mod download

COPY cmd ./cmd
COPY internal ./internal

RUN CGO_ENABLED=0 GOOS=linux go build -trimpath -ldflags="-s -w" -o /out/server ./cmd/server

FROM alpine:3.21

RUN apk add --no-cache ca-certificates \
    && addgroup -S app \
    && adduser -S -G app -h /app app \
    && mkdir -p /app/data /app/uploads /app/seed_assets \
    && chown -R app:app /app

WORKDIR /app

COPY --from=builder --chown=app:app /out/server /app/server
COPY --chown=app:app seed_assets /app/seed_assets

ENV PORT=8080 \
    DB_PATH=/app/data/daylapu.db \
    UPLOAD_DIR=/app/uploads \
    SEED_ASSETS_DIR=/app/seed_assets \
    CORS_ORIGINS=http://localhost,http://localhost:5173

USER app

EXPOSE 8080

HEALTHCHECK --interval=10s --timeout=3s --start-period=5s --retries=3 \
    CMD wget -qO- http://127.0.0.1:${PORT}/api/health > /dev/null || exit 1

CMD ["/app/server"]

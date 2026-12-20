package config

import (
	"log/slog"
	"os"
	"strings"
	"time"

	"github.com/joho/godotenv"
)

const (
	defaultPort            = "8080"
	defaultDBPath          = "./data/daylapu.db"
	defaultUploadDir       = "./uploads"
	defaultCORSOrigins     = "http://localhost:5173"
	defaultSeedAssetsDir   = "./seed_assets"
	defaultAdminUsername   = "admin"
	defaultAdminSessionTTL = 24 * time.Hour
)

// Config holds runtime settings for the backend server.
type Config struct {
	Port            string
	DBPath          string
	UploadDir       string
	CORSOrigins     []string
	SeedAssetsDir   string
	AdminUsername   string
	AdminPassword   string
	AdminSessionTTL time.Duration
}

// Load reads optional .env files (./.env, then ../.env) and populates Config with safe defaults.
func Load() Config {
	loadDotEnv()

	return Config{
		Port:            getEnvOrDefault("PORT", defaultPort),
		DBPath:          getEnvOrDefault("DB_PATH", defaultDBPath),
		UploadDir:       getEnvOrDefault("UPLOAD_DIR", defaultUploadDir),
		CORSOrigins:     parseCORSOrigins(getEnvOrDefault("CORS_ORIGINS", defaultCORSOrigins)),
		SeedAssetsDir:   getEnvOrDefault("SEED_ASSETS_DIR", defaultSeedAssetsDir),
		AdminUsername:   getEnvOrDefault("ADMIN_USERNAME", defaultAdminUsername),
		AdminPassword:   os.Getenv("ADMIN_PASSWORD"),
		AdminSessionTTL: parseDurationOrDefault("ADMIN_SESSION_TTL", defaultAdminSessionTTL),
	}
}

func loadDotEnv() {
	if _, err := os.Stat("./.env"); err == nil {
		_ = godotenv.Load("./.env")
		return
	}
	if _, err := os.Stat("../.env"); err == nil {
		_ = godotenv.Load("../.env")
	}
}

func getEnvOrDefault(key, fallback string) string {
	val := strings.TrimSpace(os.Getenv(key))
	if val == "" {
		return fallback
	}
	return val
}

func parseCORSOrigins(raw string) []string {
	parts := strings.Split(raw, ",")
	origins := make([]string, 0, len(parts))
	for _, part := range parts {
		trimmed := strings.TrimSpace(part)
		if trimmed != "" {
			origins = append(origins, trimmed)
		}
	}
	return origins
}

func parseDurationOrDefault(key string, fallback time.Duration) time.Duration {
	raw := strings.TrimSpace(os.Getenv(key))
	if raw == "" {
		return fallback
	}
	d, err := time.ParseDuration(raw)
	if err != nil || d <= 0 {
		slog.Warn("invalid duration env var; using default", "key", key, "value", raw, "default", fallback.String())
		return fallback
	}
	return d
}

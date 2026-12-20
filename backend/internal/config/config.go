package config

import (
	"os"
	"strings"

	"github.com/joho/godotenv"
)

const (
	defaultPort          = "8080"
	defaultDBPath        = "./data/daylapu.db"
	defaultUploadDir     = "./uploads"
	defaultCORSOrigins   = "http://localhost:5173"
	defaultSeedAssetsDir = "./seed_assets"
)

// Config holds runtime settings for the backend server.
type Config struct {
	Port          string
	DBPath        string
	UploadDir     string
	CORSOrigins   []string
	SeedAssetsDir string
}

// Load reads optional .env files (./.env, then ../.env) and populates Config with safe defaults.
func Load() Config {
	loadDotEnv()

	return Config{
		Port:          getEnvOrDefault("PORT", defaultPort),
		DBPath:        getEnvOrDefault("DB_PATH", defaultDBPath),
		UploadDir:     getEnvOrDefault("UPLOAD_DIR", defaultUploadDir),
		CORSOrigins:   parseCORSOrigins(getEnvOrDefault("CORS_ORIGINS", defaultCORSOrigins)),
		SeedAssetsDir: getEnvOrDefault("SEED_ASSETS_DIR", defaultSeedAssetsDir),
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

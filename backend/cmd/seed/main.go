package main

import (
	"context"
	"flag"
	"log/slog"
	"os"
	"time"

	"github.com/merse13/tbank/backend/internal/config"
	"github.com/merse13/tbank/backend/internal/db"
)

func main() {
	reset := flag.Bool("reset", false, "clear existing records and re-seed fresh demo data")
	flag.Parse()

	cfg := config.Load()

	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	sqlDB, err := db.Open(ctx, db.OpenOptions{
		DBPath:        cfg.DBPath,
		UploadDir:     cfg.UploadDir,
		SeedAssetsDir: cfg.SeedAssetsDir,
		SkipSeed:      true,
	})
	if err != nil {
		slog.Error("failed to open database", "db_path", cfg.DBPath, "error", err)
		os.Exit(1)
	}
	defer func() {
		if err := sqlDB.Close(); err != nil {
			slog.Error("failed to close database", "error", err)
		}
	}()

	res, err := db.Seed(ctx, sqlDB, db.SeedOptions{
		SeedAssetsDir:           cfg.SeedAssetsDir,
		UploadDir:               cfg.UploadDir,
		Reset:                   *reset,
		IncludeAdoptionRequests: true,
	})
	if err != nil {
		slog.Error("failed to seed database", "error", err)
		os.Exit(1)
	}

	if !res.Seeded {
		slog.Info(
			"database already contains data; skipped seeding (use -reset to overwrite with demo data)",
			"db_path", cfg.DBPath,
			"pets", res.Pets,
			"donations", res.Donations,
			"expenses", res.Expenses,
			"adoption_requests", res.AdoptionRequests,
		)
		return
	}

	slog.Info(
		"database seeded successfully",
		"db_path", cfg.DBPath,
		"reset", *reset,
		"pets", res.Pets,
		"donations", res.Donations,
		"expenses", res.Expenses,
		"adoption_requests", res.AdoptionRequests,
	)
}

package main

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/merse13/tbank/backend/internal/config"
	"github.com/merse13/tbank/backend/internal/db"
	"github.com/merse13/tbank/backend/internal/handler"
)

func main() {
	cfg := config.Load()

	initCtx, cancelInit := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancelInit()

	sqlDB, err := db.Open(initCtx, db.OpenOptions{
		DBPath:        cfg.DBPath,
		UploadDir:     cfg.UploadDir,
		SeedAssetsDir: cfg.SeedAssetsDir,
	})
	if err != nil {
		slog.Error("failed to initialize database", "error", err)
		os.Exit(1)
	}
	defer func() {
		if err := sqlDB.Close(); err != nil {
			slog.Error("failed to close database", "error", err)
		}
	}()

	if cfg.AdminPassword == "" {
		slog.Warn("admin API is disabled because ADMIN_PASSWORD is not set")
	}

	httpHandler := handler.NewHandler(handler.Dependencies{
		DB:              sqlDB,
		UploadDir:       cfg.UploadDir,
		CORSOrigins:     cfg.CORSOrigins,
		AdminUsername:   cfg.AdminUsername,
		AdminPassword:   cfg.AdminPassword,
		AdminSessionTTL: cfg.AdminSessionTTL,
	})

	srv := &http.Server{
		Addr:              ":" + cfg.Port,
		Handler:           httpHandler,
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       15 * time.Second,
		WriteTimeout:      30 * time.Second,
		IdleTimeout:       60 * time.Second,
	}

	errCh := make(chan error, 1)
	go func() {
		slog.Info("starting backend server", "addr", srv.Addr, "db_path", cfg.DBPath, "upload_dir", cfg.UploadDir)
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			errCh <- err
		}
	}()

	sigCh := make(chan os.Signal, 1)
	signal.Notify(sigCh, syscall.SIGINT, syscall.SIGTERM)

	select {
	case err := <-errCh:
		slog.Error("http server failed", "error", err)
		os.Exit(1)
	case sig := <-sigCh:
		slog.Info("shutting down backend server", "signal", sig.String())
	}

	shutdownCtx, cancelShutdown := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancelShutdown()
	if err := srv.Shutdown(shutdownCtx); err != nil {
		slog.Error("graceful shutdown failed", "error", err)
		os.Exit(1)
	}
}

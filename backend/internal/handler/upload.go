package handler

import (
	"errors"
	"io"
	"log/slog"
	"net/http"
	"os"
	"path/filepath"
	"strings"

	"github.com/merse13/tbank/backend/internal/model"
)

const (
	maxUploadFileBytes      = 20 << 20 // 20 MB raw input
	maxUploadRequestBytes   = maxUploadFileBytes + (1 << 20)
	maxMultipartMemoryBytes = 4 << 20
	sniffHeaderBytes        = 512
)

type uploadHandler struct {
	uploadDir string
}

func (h *uploadHandler) upload(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, maxUploadRequestBytes)
	if err := r.ParseMultipartForm(maxMultipartMemoryBytes); err != nil {
		var maxBytesErr *http.MaxBytesError
		if errors.As(err, &maxBytesErr) {
			writeError(w, http.StatusRequestEntityTooLarge, model.ErrCodePayloadTooLarge, "File exceeds 20 MB limit")
			return
		}
		writeError(w, http.StatusBadRequest, model.ErrCodeValidation, "Invalid multipart/form-data payload")
		return
	}
	defer func() {
		if r.MultipartForm != nil {
			_ = r.MultipartForm.RemoveAll()
		}
	}()

	file, _, err := r.FormFile("file")
	if err != nil {
		writeError(w, http.StatusBadRequest, model.ErrCodeValidation, "Multipart field 'file' is required")
		return
	}
	defer func() { _ = file.Close() }()

	tempFile, err := os.CreateTemp(h.uploadDir, ".upload-*")
	if err != nil {
		slog.Error("failed creating temp upload file", "error", err)
		writeError(w, http.StatusInternalServerError, model.ErrCodeInternal, "Failed to save uploaded file")
		return
	}
	tempPath := tempFile.Name()
	defer func() { _ = os.Remove(tempPath) }()

	written, copyErr := io.Copy(tempFile, io.LimitReader(file, maxUploadFileBytes+1))
	closeErr := tempFile.Close()
	if copyErr != nil || closeErr != nil {
		var maxBytesErr *http.MaxBytesError
		if errors.As(copyErr, &maxBytesErr) {
			writeError(w, http.StatusRequestEntityTooLarge, model.ErrCodePayloadTooLarge, "File exceeds 20 MB limit")
			return
		}
		slog.Error("failed buffering upload file", "write_error", copyErr, "close_error", closeErr)
		writeError(w, http.StatusInternalServerError, model.ErrCodeInternal, "Failed to save uploaded file")
		return
	}
	if written == 0 {
		writeError(w, http.StatusBadRequest, model.ErrCodeValidation, "Uploaded file is empty")
		return
	}
	if written > maxUploadFileBytes {
		writeError(w, http.StatusRequestEntityTooLarge, model.ErrCodePayloadTooLarge, "File exceeds 20 MB limit")
		return
	}

	result, err := processAndSaveImage(tempPath, h.uploadDir, written)
	if err != nil {
		switch {
		case errors.Is(err, errUnsupportedMedia):
			writeError(
				w,
				http.StatusUnsupportedMediaType,
				model.ErrCodeUnsupportedMediaType,
				"Only JPEG, PNG, and WebP images are allowed",
			)
		case errors.Is(err, errInvalidImage):
			writeError(w, http.StatusBadRequest, model.ErrCodeValidation, "Invalid or corrupted image file")
		case errors.Is(err, errImageTooLarge):
			writeError(w, http.StatusBadRequest, model.ErrCodeValidation, "Image dimensions are too large")
		default:
			slog.Error("failed processing uploaded image", "error", err)
			writeError(w, http.StatusInternalServerError, model.ErrCodeInternal, "Failed to process uploaded image")
		}
		return
	}

	writeJSON(w, http.StatusCreated, map[string]any{
		"url":              "/uploads/" + result.Filename,
		"original_bytes":   result.OriginalBytes,
		"compressed_bytes": result.CompressedBytes,
		"width":            result.Width,
		"height":           result.Height,
	})
}

func (h *uploadHandler) serve(w http.ResponseWriter, r *http.Request) {
	filename := r.PathValue("filename")
	if !isSafeFilename(filename) {
		writeError(w, http.StatusBadRequest, model.ErrCodeValidation, "Invalid filename")
		return
	}

	cleanDir := filepath.Clean(h.uploadDir)
	targetPath := filepath.Join(cleanDir, filename)
	rel, err := filepath.Rel(cleanDir, targetPath)
	if err != nil || strings.HasPrefix(rel, "..") || filepath.Dir(rel) != "." {
		writeError(w, http.StatusNotFound, model.ErrCodeNotFound, "File not found")
		return
	}

	info, err := os.Stat(targetPath)
	if err != nil || info.IsDir() {
		writeError(w, http.StatusNotFound, model.ErrCodeNotFound, "File not found")
		return
	}

	w.Header().Set("X-Content-Type-Options", "nosniff")
	http.ServeFile(w, r, targetPath)
}

func allowedImageExtension(mimeType string) (string, bool) {
	switch mimeType {
	case "image/jpeg":
		return ".jpg", true
	case "image/png":
		return ".png", true
	case "image/webp":
		return ".webp", true
	default:
		return "", false
	}
}

func isSafeFilename(name string) bool {
	if name == "" || name == "." || name == ".." || strings.HasPrefix(name, ".") {
		return false
	}
	if strings.ContainsAny(name, `/\`) || strings.Contains(name, "\x00") || strings.Contains(name, "..") {
		return false
	}
	return filepath.Clean(name) == name
}

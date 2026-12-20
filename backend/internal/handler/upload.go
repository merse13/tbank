package handler

import (
	"bytes"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"os"
	"path/filepath"
	"strings"

	"github.com/google/uuid"

	"github.com/merse13/tbank/backend/internal/model"
)

const (
	maxUploadFileBytes    = 5 << 20 // 5 MB
	maxUploadRequestBytes = maxUploadFileBytes + (1 << 20)
	sniffHeaderBytes      = 512
)

type uploadHandler struct {
	uploadDir string
}

func (h *uploadHandler) upload(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, maxUploadRequestBytes)
	if err := r.ParseMultipartForm(maxUploadFileBytes); err != nil {
		var maxBytesErr *http.MaxBytesError
		if errors.As(err, &maxBytesErr) {
			writeError(w, http.StatusRequestEntityTooLarge, model.ErrCodePayloadTooLarge, "File exceeds 5 MB limit")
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

	header := make([]byte, sniffHeaderBytes)
	n, err := io.ReadFull(file, header)
	if err != nil && !errors.Is(err, io.EOF) && !errors.Is(err, io.ErrUnexpectedEOF) {
		slog.Error("failed reading upload header", "error", err)
		writeError(w, http.StatusInternalServerError, model.ErrCodeInternal, "Failed to read uploaded file")
		return
	}
	header = header[:n]
	if n == 0 {
		writeError(w, http.StatusBadRequest, model.ErrCodeValidation, "Uploaded file is empty")
		return
	}

	mimeType := http.DetectContentType(header)
	ext, ok := allowedImageExtension(mimeType)
	if !ok {
		writeError(
			w,
			http.StatusUnsupportedMediaType,
			model.ErrCodeUnsupportedMediaType,
			"Only JPEG, PNG, and WebP images are allowed",
		)
		return
	}

	filename := uuid.NewString() + ext
	dstPath := filepath.Join(h.uploadDir, filename)

	dst, err := os.OpenFile(dstPath, os.O_CREATE|os.O_WRONLY|os.O_EXCL, 0o644)
	if err != nil {
		slog.Error("failed creating upload file", "error", err)
		writeError(w, http.StatusInternalServerError, model.ErrCodeInternal, "Failed to save uploaded file")
		return
	}

	combined := io.MultiReader(bytes.NewReader(header), file)
	written, err := io.Copy(dst, io.LimitReader(combined, maxUploadFileBytes+1))
	closeErr := dst.Close()
	if err != nil || closeErr != nil {
		_ = os.Remove(dstPath)
		slog.Error("failed writing upload file", "write_error", err, "close_error", closeErr)
		writeError(w, http.StatusInternalServerError, model.ErrCodeInternal, "Failed to save uploaded file")
		return
	}
	if written > maxUploadFileBytes {
		_ = os.Remove(dstPath)
		writeError(w, http.StatusRequestEntityTooLarge, model.ErrCodePayloadTooLarge, "File exceeds 5 MB limit")
		return
	}

	writeJSON(w, http.StatusCreated, map[string]string{
		"url": "/uploads/" + filename,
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
	if name == "" || name == "." || name == ".." {
		return false
	}
	if strings.ContainsAny(name, `/\`) || strings.Contains(name, "\x00") || strings.Contains(name, "..") {
		return false
	}
	return filepath.Clean(name) == name
}

package handler

import (
	"encoding/binary"
	"errors"
	"fmt"
	"image"
	"image/color"
	"image/jpeg"
	"image/png"
	"io"
	"net/http"
	"os"
	"path/filepath"

	"github.com/google/uuid"
	"golang.org/x/image/draw"
	_ "golang.org/x/image/webp"
)

const (
	maxDecodedDimension   = 12000      // px per side (decompression bomb guard)
	maxDecodedPixels      = 60_000_000 // 60 MP total
	maxOutputDimension    = 1600       // resize longest side down to <= 1600 px
	jpegQualityPrimary    = 82
	jpegQualityFallback   = 72
	recompressTargetBytes = 2 << 20    // if JPEG > 2 MB after q=82, retry at q=72
	passthroughMaxBytes   = 300 << 10  // skip re-encode for already small JPEG/PNG
	webpPassthroughBytes  = 1500 << 10 // keep WebP untouched if <= 1.5 MB and <= 1600 px
	maxJPEGAPP1Bytes      = 64 << 10
)

var (
	errUnsupportedMedia = errors.New("only JPEG, PNG, and WebP images are allowed")
	errInvalidImage     = errors.New("invalid or corrupted image file")
	errImageTooLarge    = errors.New("image dimensions are too large")
)

type processedImage struct {
	Filename        string
	OriginalBytes   int64
	CompressedBytes int64
	Width           int
	Height          int
}

func processAndSaveImage(tempPath, uploadDir string, rawSize int64) (processedImage, error) {
	f, err := os.Open(tempPath)
	if err != nil {
		return processedImage{}, fmt.Errorf("open temp upload: %w", err)
	}
	defer func() { _ = f.Close() }()

	mimeType, err := sniffImageMIME(f)
	if err != nil {
		return processedImage{}, err
	}
	ext, ok := allowedImageExtension(mimeType)
	if !ok {
		return processedImage{}, errUnsupportedMedia
	}

	orientation := 1
	if mimeType == "image/jpeg" {
		orientation = readJPEGEXIFOrientation(f)
	}

	cfg, err := validateImageConfig(f)
	if err != nil {
		return processedImage{}, err
	}

	// Decode even small files so truncated images never reach the public gallery.
	if _, err := f.Seek(0, io.SeekStart); err != nil {
		return processedImage{}, fmt.Errorf("seek temp upload: %w", err)
	}
	img, _, err := image.Decode(f)
	if err != nil {
		return processedImage{}, errInvalidImage
	}

	if shouldPassthrough(mimeType, rawSize, cfg, orientation) {
		filename := uuid.NewString() + ext
		dstPath := filepath.Join(uploadDir, filename)
		if err := copyFileExclusive(tempPath, dstPath); err != nil {
			return processedImage{}, err
		}
		return processedImage{
			Filename:        filename,
			OriginalBytes:   rawSize,
			CompressedBytes: rawSize,
			Width:           cfg.Width,
			Height:          cfg.Height,
		}, nil
	}

	outExt := ".jpg"
	preserveAlpha := false
	switch mimeType {
	case "image/png":
		if hasTransparency(img) {
			outExt = ".png"
			preserveAlpha = true
		}
	case "image/webp":
		if hasTransparency(img) {
			img = flattenOntoWhite(img)
		}
	}

	img = resizeDownIfNeeded(img, preserveAlpha)
	// Rotate after downscaling so large phone JPEGs use far less RAM and CPU.
	if mimeType == "image/jpeg" && orientation != 1 {
		img = applyEXIFOrientation(img, orientation)
	}
	bounds := img.Bounds()

	filename := uuid.NewString() + outExt
	dstPath := filepath.Join(uploadDir, filename)

	var written int64
	if outExt == ".png" {
		written, err = encodePNGToFile(dstPath, img)
	} else {
		written, err = encodeJPEGToFile(dstPath, img, uploadDir)
	}
	if err != nil {
		return processedImage{}, err
	}

	return processedImage{
		Filename:        filename,
		OriginalBytes:   rawSize,
		CompressedBytes: written,
		Width:           bounds.Dx(),
		Height:          bounds.Dy(),
	}, nil
}

func sniffImageMIME(r io.ReadSeeker) (string, error) {
	if _, err := r.Seek(0, io.SeekStart); err != nil {
		return "", fmt.Errorf("seek for mime sniff: %w", err)
	}
	header := make([]byte, sniffHeaderBytes)
	n, err := io.ReadFull(r, header)
	if err != nil && !errors.Is(err, io.EOF) && !errors.Is(err, io.ErrUnexpectedEOF) {
		return "", fmt.Errorf("read upload header: %w", err)
	}
	if n == 0 {
		return "", errInvalidImage
	}
	return http.DetectContentType(header[:n]), nil
}

func validateImageConfig(r io.ReadSeeker) (image.Config, error) {
	if _, err := r.Seek(0, io.SeekStart); err != nil {
		return image.Config{}, fmt.Errorf("seek for image config: %w", err)
	}
	cfg, _, err := image.DecodeConfig(r)
	if err != nil {
		return image.Config{}, errInvalidImage
	}
	tooWide := cfg.Width <= 0 || cfg.Width > maxDecodedDimension
	tooTall := cfg.Height <= 0 || cfg.Height > maxDecodedDimension
	tooManyPixels := int64(cfg.Width)*int64(cfg.Height) > maxDecodedPixels
	if tooWide || tooTall || tooManyPixels {
		return image.Config{}, errImageTooLarge
	}
	return cfg, nil
}

func shouldPassthrough(mimeType string, rawSize int64, cfg image.Config, orientation int) bool {
	longest := max(cfg.Width, cfg.Height)
	if longest > maxOutputDimension {
		return false
	}
	switch mimeType {
	case "image/jpeg":
		return rawSize <= passthroughMaxBytes && orientation == 1
	case "image/png":
		return rawSize <= passthroughMaxBytes
	case "image/webp":
		return rawSize <= webpPassthroughBytes
	default:
		return false
	}
}

func resizeDownIfNeeded(src image.Image, preserveAlpha bool) image.Image {
	b := src.Bounds()
	w, h := b.Dx(), b.Dy()
	longest := max(w, h)
	if longest <= maxOutputDimension {
		return src
	}

	var newW, newH int
	if w >= h {
		newW = maxOutputDimension
		newH = max(1, (h*maxOutputDimension+w/2)/w)
	} else {
		newH = maxOutputDimension
		newW = max(1, (w*maxOutputDimension+h/2)/h)
	}

	dstRect := image.Rect(0, 0, newW, newH)
	var dst draw.Image
	if preserveAlpha {
		dst = image.NewNRGBA(dstRect)
	} else {
		dst = image.NewRGBA(dstRect)
	}
	draw.BiLinear.Scale(dst, dstRect, src, b, draw.Src, nil)
	return dst
}

func hasTransparency(img image.Image) bool {
	if o, ok := img.(interface{ Opaque() bool }); ok {
		return !o.Opaque()
	}
	b := img.Bounds()
	for y := b.Min.Y; y < b.Max.Y; y++ {
		for x := b.Min.X; x < b.Max.X; x++ {
			if _, _, _, a := img.At(x, y).RGBA(); a < 0xffff {
				return true
			}
		}
	}
	return false
}

func flattenOntoWhite(src image.Image) *image.RGBA {
	b := src.Bounds()
	dstRect := image.Rect(0, 0, b.Dx(), b.Dy())
	dst := image.NewRGBA(dstRect)
	draw.Draw(dst, dstRect, &image.Uniform{C: color.White}, image.Point{}, draw.Src)
	draw.Draw(dst, dstRect, src, b.Min, draw.Over)
	return dst
}

func applyEXIFOrientation(src image.Image, orientation int) image.Image {
	b := src.Bounds()
	w, h := b.Dx(), b.Dy()

	var dst *image.NRGBA
	switch orientation {
	case 2, 3, 4:
		dst = image.NewNRGBA(image.Rect(0, 0, w, h))
	case 5, 6, 7, 8:
		dst = image.NewNRGBA(image.Rect(0, 0, h, w))
	default:
		return src
	}

	for y := range h {
		for x := range w {
			c := src.At(b.Min.X+x, b.Min.Y+y)
			switch orientation {
			case 2:
				dst.Set(w-1-x, y, c)
			case 3:
				dst.Set(w-1-x, h-1-y, c)
			case 4:
				dst.Set(x, h-1-y, c)
			case 5:
				dst.Set(y, x, c)
			case 6:
				dst.Set(h-1-y, x, c)
			case 7:
				dst.Set(h-1-y, w-1-x, c)
			case 8:
				dst.Set(y, w-1-x, c)
			}
		}
	}
	return dst
}

// readJPEGEXIFOrientation scans JPEG APP1 segments for TIFF tag 0x0112 (Orientation).
// It returns 1 on missing or malformed EXIF data and always rewinds r to offset 0.
func readJPEGEXIFOrientation(r io.ReadSeeker) int {
	defer func() { _, _ = r.Seek(0, io.SeekStart) }()

	if _, err := r.Seek(0, io.SeekStart); err != nil {
		return 1
	}

	var soi [2]byte
	if _, err := io.ReadFull(r, soi[:]); err != nil || soi[0] != 0xFF || soi[1] != 0xD8 {
		return 1
	}

	var buf [1]byte
	var lenBuf [2]byte
	for {
		// Advance to marker prefix 0xFF.
		if _, err := io.ReadFull(r, buf[:]); err != nil || buf[0] != 0xFF {
			return 1
		}
		// Skip optional 0xFF fill bytes.
		for buf[0] == 0xFF {
			if _, err := io.ReadFull(r, buf[:]); err != nil {
				return 1
			}
		}

		marker := buf[0]
		// Stop at Start of Scan (0xDA) or End of Image (0xD9).
		if marker == 0xDA || marker == 0xD9 {
			return 1
		}
		// Standalone markers without a length field.
		if marker == 0x00 || marker == 0x01 || (marker >= 0xD0 && marker <= 0xD7) {
			continue
		}

		if _, err := io.ReadFull(r, lenBuf[:]); err != nil {
			return 1
		}
		segLen := int(binary.BigEndian.Uint16(lenBuf[:]))
		if segLen < 2 {
			return 1
		}
		payloadLen := segLen - 2

		if marker == 0xE1 && payloadLen > 14 && payloadLen <= maxJPEGAPP1Bytes {
			payload := make([]byte, payloadLen)
			if _, err := io.ReadFull(r, payload); err != nil {
				return 1
			}
			if orientation, ok := parseEXIFOrientationPayload(payload); ok {
				return orientation
			}
			continue
		}

		if _, err := r.Seek(int64(payloadLen), io.SeekCurrent); err != nil {
			return 1
		}
	}
}

func parseEXIFOrientationPayload(payload []byte) (int, bool) {
	const exifPrefix = "Exif\x00\x00"
	if len(payload) < len(exifPrefix)+8 || string(payload[:len(exifPrefix)]) != exifPrefix {
		return 1, false
	}
	tiff := payload[len(exifPrefix):]

	var bo binary.ByteOrder
	switch string(tiff[:2]) {
	case "II":
		bo = binary.LittleEndian
	case "MM":
		bo = binary.BigEndian
	default:
		return 1, false
	}

	if bo.Uint16(tiff[2:4]) != 0x002A {
		return 1, false
	}
	ifdOffset := int(bo.Uint32(tiff[4:8]))
	if ifdOffset < 8 || ifdOffset+2 > len(tiff) {
		return 1, false
	}

	entryCount := int(bo.Uint16(tiff[ifdOffset : ifdOffset+2]))
	entriesStart := ifdOffset + 2
	for i := range entryCount {
		off := entriesStart + i*12
		if off+12 > len(tiff) {
			return 1, false
		}
		tag := bo.Uint16(tiff[off : off+2])
		if tag != 0x0112 {
			continue
		}
		fieldType := bo.Uint16(tiff[off+2 : off+4])
		count := bo.Uint32(tiff[off+4 : off+8])
		if fieldType != 3 || count != 1 {
			return 1, false
		}
		val := int(bo.Uint16(tiff[off+8 : off+10]))
		if val >= 1 && val <= 8 {
			return val, true
		}
		return 1, false
	}
	return 1, false
}

func copyFileExclusive(srcPath, dstPath string) error {
	src, err := os.Open(srcPath)
	if err != nil {
		return fmt.Errorf("open source file: %w", err)
	}
	defer func() { _ = src.Close() }()

	dst, err := os.OpenFile(dstPath, os.O_CREATE|os.O_WRONLY|os.O_EXCL, 0o644)
	if err != nil {
		return fmt.Errorf("create output file: %w", err)
	}
	_, copyErr := io.Copy(dst, src)
	closeErr := dst.Close()
	if copyErr != nil || closeErr != nil {
		_ = os.Remove(dstPath)
		return fmt.Errorf("copy output file (write=%v, close=%v)", copyErr, closeErr)
	}
	return nil
}

func encodePNGToFile(dstPath string, img image.Image) (int64, error) {
	dst, err := os.OpenFile(dstPath, os.O_CREATE|os.O_WRONLY|os.O_EXCL, 0o644)
	if err != nil {
		return 0, fmt.Errorf("create png output: %w", err)
	}
	enc := png.Encoder{CompressionLevel: png.BestCompression}
	encodeErr := enc.Encode(dst, img)
	closeErr := dst.Close()
	if encodeErr != nil || closeErr != nil {
		_ = os.Remove(dstPath)
		return 0, fmt.Errorf("encode png (encode=%v, close=%v)", encodeErr, closeErr)
	}
	info, err := os.Stat(dstPath)
	if err != nil {
		_ = os.Remove(dstPath)
		return 0, fmt.Errorf("stat png output: %w", err)
	}
	return info.Size(), nil
}

func encodeJPEGToFile(dstPath string, img image.Image, uploadDir string) (int64, error) {
	primarySize, err := writeJPEG(dstPath, img, jpegQualityPrimary, true)
	if err != nil {
		return 0, err
	}
	if primarySize <= recompressTargetBytes {
		return primarySize, nil
	}

	fallbackFile, err := os.CreateTemp(uploadDir, ".recompress-*.jpg")
	if err != nil {
		return primarySize, nil
	}
	fallbackPath := fallbackFile.Name()
	_ = fallbackFile.Close()
	defer func() { _ = os.Remove(fallbackPath) }()

	fallbackSize, err := writeJPEG(fallbackPath, img, jpegQualityFallback, false)
	if err != nil || fallbackSize >= primarySize {
		return primarySize, nil
	}
	if err := os.Chmod(fallbackPath, 0o644); err != nil {
		return primarySize, nil
	}
	if err := os.Rename(fallbackPath, dstPath); err != nil {
		return primarySize, nil
	}
	return fallbackSize, nil
}

func writeJPEG(dstPath string, img image.Image, quality int, exclusive bool) (int64, error) {
	flags := os.O_CREATE | os.O_WRONLY | os.O_TRUNC
	if exclusive {
		flags = os.O_CREATE | os.O_WRONLY | os.O_EXCL
	}
	dst, err := os.OpenFile(dstPath, flags, 0o644)
	if err != nil {
		return 0, fmt.Errorf("create jpeg output: %w", err)
	}
	encodeErr := jpeg.Encode(dst, img, &jpeg.Options{Quality: quality})
	closeErr := dst.Close()
	if encodeErr != nil || closeErr != nil {
		_ = os.Remove(dstPath)
		return 0, fmt.Errorf("encode jpeg (encode=%v, close=%v)", encodeErr, closeErr)
	}
	info, err := os.Stat(dstPath)
	if err != nil {
		_ = os.Remove(dstPath)
		return 0, fmt.Errorf("stat jpeg output: %w", err)
	}
	return info.Size(), nil
}

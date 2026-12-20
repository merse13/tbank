import { useState, type ChangeEvent } from 'react'
import { ImagePlus, Loader2 } from 'lucide-react'
import { ApiError, uploadImage } from '@/shared/api'

interface PhotoUploaderProps {
  value: string
  fallbackUrl?: string
  onChange: (url: string) => void
  onUploadingChange?: (uploading: boolean) => void
  error?: string
}

export function PhotoUploader({
  value,
  fallbackUrl,
  onChange,
  onUploadingChange,
  error,
}: PhotoUploaderProps) {
  const [uploading, setUploading] = useState(false)
  const [uploadError, setUploadError] = useState<string | null>(null)

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    setUploadError(null)
    if (file.size > 5 * 1024 * 1024) {
      setUploadError('Размер файла не должен превышать 5 МБ.')
      return
    }

    setUploading(true)
    onUploadingChange?.(true)
    try {
      const { url } = await uploadImage(file)
      onChange(url)
    } catch (err) {
      setUploadError(
        err instanceof ApiError
          ? err.message
          : 'Не удалось загрузить фото. Попробуйте вставить ссылку или оставьте поле пустым.',
      )
    } finally {
      setUploading(false)
      onUploadingChange?.(false)
    }
  }

  const previewUrl = value.trim() || fallbackUrl || ''

  return (
    <div className="space-y-3.5">
      <span className="block text-sm font-medium text-[#141517]">
        Фотография питомца
      </span>

      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
        <label className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-[#141517] bg-white px-4 text-sm font-medium text-[#141517] transition-colors hover:bg-[#F7F6F2]">
          {uploading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Загружаем...
            </>
          ) : (
            <>
              <ImagePlus className="h-4 w-4" aria-hidden="true" />
              Загрузить файл (JPG, PNG, WebP)
            </>
          )}
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={handleFileChange}
            disabled={uploading}
            className="sr-only"
          />
        </label>
        <span className="text-xs text-[#5C6066]">До 5 МБ · сохраняется на сервере</span>
      </div>

      {uploadError && <p className="text-xs text-[#C81E1E]">{uploadError}</p>}

      {previewUrl && (
        <div className="space-y-1.5">
          <div className="overflow-hidden rounded-xl border border-[#E6E3DC] bg-[#F7F6F2]">
            <img
              src={previewUrl}
              alt={value.trim() ? 'Предпросмотр фото питомца' : 'Фото по умолчанию для выбранного вида'}
              className="max-h-60 w-full object-cover"
            />
          </div>
          {!value.trim() && (
            <p className="text-xs text-[#5C6066]">
              Фото выбрано автоматически по виду питомца. Загрузите файл, чтобы заменить.
            </p>
          )}
        </div>
      )}

      {error && <p className="text-xs text-[#C81E1E]">{error}</p>}
    </div>
  )
}

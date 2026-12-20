import { useState, type ChangeEvent } from 'react'
import { ImagePlus, Loader2 } from 'lucide-react'
import { ApiError, uploadImage } from '@/shared/api'
import { PRESET_PHOTOS } from '@/entities/pet'

interface PhotoUploaderProps {
  value: string
  onChange: (url: string) => void
  onUploadingChange?: (uploading: boolean) => void
  error?: string
}

export function PhotoUploader({
  value,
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
          : 'Не удалось загрузить фото. Можно выбрать готовое фото ниже или вставить ссылку.',
      )
    } finally {
      setUploading(false)
      onUploadingChange?.(false)
    }
  }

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

      <div>
        <label
          htmlFor="pet-photo-url"
          className="block text-xs font-medium text-[#5C6066]"
        >
          Или укажите ссылку на фото
        </label>
        <input
          id="pet-photo-url"
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="/uploads/... или https://..."
          className="mt-1 min-h-[42px] w-full rounded-xl border border-[#D4D0C7] bg-white px-3.5 text-sm text-[#141517] focus:border-[#141517] focus:outline-none"
        />
      </div>

      <div>
        <span className="block text-xs font-medium text-[#5C6066]">
          Быстрый выбор фото для демо
        </span>
        <div className="mt-2 grid grid-cols-4 gap-2">
          {PRESET_PHOTOS.map((preset) => {
            const selected = value === preset.url
            return (
              <button
                key={preset.url}
                type="button"
                onClick={() => onChange(preset.url)}
                className={`overflow-hidden rounded-xl border-2 transition-all ${
                  selected
                    ? 'border-[#141517] ring-2 ring-[#FFDD2D]'
                    : 'border-transparent opacity-85 hover:opacity-100'
                }`}
                title={preset.label}
              >
                <img
                  src={preset.url}
                  alt={preset.label}
                  className="aspect-square w-full object-cover"
                />
              </button>
            )
          })}
        </div>
      </div>

      {value && (
        <div className="overflow-hidden rounded-xl border border-[#E6E3DC] bg-[#F7F6F2]">
          <img
            src={value}
            alt="Предпросмотр фото питомца"
            className="max-h-60 w-full object-cover"
          />
        </div>
      )}

      {error && <p className="text-xs text-[#C81E1E]">{error}</p>}
    </div>
  )
}

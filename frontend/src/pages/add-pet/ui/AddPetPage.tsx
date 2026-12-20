import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft, Loader2 } from 'lucide-react'
import { ApiError } from '@/shared/api'
import { useToast } from '@/shared/lib'
import { createPet, FALLBACK_PHOTOS, type Species } from '@/entities/pet'
import { PhotoUploader } from '@/features/upload-photo'

interface FieldErrors {
  name?: string
  age?: string
  shelter_name?: string
  description?: string
  goal_amount?: string
  photo_url?: string
}

export function AddPetPage() {
  const navigate = useNavigate()
  const { showToast } = useToast()

  const [name, setName] = useState('')
  const [species, setSpecies] = useState<Species>('cat')
  const [age, setAge] = useState('')
  const [shelterName, setShelterName] = useState('')
  const [description, setDescription] = useState('')
  const [goalAmount, setGoalAmount] = useState('300')
  const [isUrgent, setIsUrgent] = useState(false)
  const [photoUrl, setPhotoUrl] = useState('')

  const [uploading, setUploading] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({})

  const validate = (): FieldErrors => {
    const errs: FieldErrors = {}
    if (name.trim().length < 2 || name.trim().length > 80) {
      errs.name = 'Укажите кличку от 2 до 80 символов.'
    }
    if (age.trim().length < 1 || age.trim().length > 40) {
      errs.age = 'Укажите возраст (например: «2 года» или «6 месяцев»).'
    }
    if (shelterName.trim().length < 2 || shelterName.trim().length > 80) {
      errs.shelter_name = 'Укажите название приюта от 2 до 80 символов.'
    }
    if (description.trim().length < 10 || description.trim().length > 2000) {
      errs.description = 'Опишите историю и цель сбора (минимум 10 символов).'
    }
    const goal = Number(goalAmount)
    if (!Number.isInteger(goal) || goal < 10 || goal > 1000000) {
      errs.goal_amount =
        'Цель сбора должна быть целым числом от 10 до 1 000 000 BYN.'
    }
    const trimmedPhoto = photoUrl.trim()
    if (trimmedPhoto) {
      const isSafeRelative =
        trimmedPhoto.startsWith('/') && !trimmedPhoto.startsWith('//')
      const isSafeHttp =
        trimmedPhoto.startsWith('http://') || trimmedPhoto.startsWith('https://')
      if (!(isSafeRelative || isSafeHttp)) {
        errs.photo_url = 'Укажите корректную ссылку на изображение (/uploads/... или https://...).'
      }
    }
    return errs
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setFormError(null)
    const errs = validate()
    setFieldErrors(errs)
    if (Object.keys(errs).length > 0) return

    setSubmitting(true)
    try {
      const { pet } = await createPet({
        name: name.trim(),
        species,
        age: age.trim(),
        shelter_name: shelterName.trim(),
        description: description.trim(),
        photo_url: photoUrl.trim() || FALLBACK_PHOTOS[species],
        goal_amount: Number(goalAmount),
        is_urgent: isUrgent,
      })
      showToast(`Питомец «${pet.name}» добавлен в каталог!`)
      navigate(`/pets/${pet.id}`)
    } catch (err) {
      setFormError(
        err instanceof ApiError
          ? err.message
          : 'Не удалось создать карточку питомца. Попробуйте ещё раз.',
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <Link
        to="/"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-[#5C6066] transition-colors hover:text-[#141517]"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Вернуться в каталог
      </Link>

      <div>
        <h1 className="ts-title text-2xl font-semibold tracking-[-0.025em] text-[#141517] sm:text-3xl">
          Добавить питомца
        </h1>
        <p className="mt-1.5 text-sm text-[#5C6066]">
          Карточка сразу появится в каталоге и станет доступна для адресного
          сбора средств.
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        noValidate
        className="space-y-5 rounded-2xl border border-[#E6E3DC] bg-white p-5 sm:p-7"
      >
        <div className="border-b border-[#ECEAE4] pb-5">
          <PhotoUploader
            value={photoUrl}
            fallbackUrl={FALLBACK_PHOTOS[species]}
            onChange={(url) => {
              setPhotoUrl(url)
              setFieldErrors((prev) => ({ ...prev, photo_url: undefined }))
            }}
            onUploadingChange={setUploading}
            error={fieldErrors.photo_url}
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="pet-name"
              className="block text-sm font-medium text-[#141517]"
            >
              Кличка
            </label>
            <input
              id="pet-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Например: Барсик"
              className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[#D4D0C7] bg-white px-3.5 text-sm text-[#141517] focus:border-[#141517] focus:outline-none"
            />
            {fieldErrors.name && (
              <p className="mt-1 text-xs text-[#C81E1E]">{fieldErrors.name}</p>
            )}
          </div>

          <div>
            <label
              htmlFor="pet-species"
              className="block text-sm font-medium text-[#141517]"
            >
              Вид
            </label>
            <select
              id="pet-species"
              value={species}
              onChange={(e) => setSpecies(e.target.value as Species)}
              className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[#D4D0C7] bg-white px-3.5 text-sm text-[#141517] focus:border-[#141517] focus:outline-none"
            >
              <option value="cat">Кот</option>
              <option value="dog">Собака</option>
              <option value="other">Другие</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="pet-age"
              className="block text-sm font-medium text-[#141517]"
            >
              Возраст
            </label>
            <input
              id="pet-age"
              type="text"
              value={age}
              onChange={(e) => setAge(e.target.value)}
              placeholder="Например: 2 года"
              className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[#D4D0C7] bg-white px-3.5 text-sm text-[#141517] focus:border-[#141517] focus:outline-none"
            />
            {fieldErrors.age && (
              <p className="mt-1 text-xs text-[#C81E1E]">{fieldErrors.age}</p>
            )}
          </div>

          <div>
            <label
              htmlFor="pet-shelter"
              className="block text-sm font-medium text-[#141517]"
            >
              Приют или куратор
            </label>
            <input
              id="pet-shelter"
              type="text"
              value={shelterName}
              onChange={(e) => setShelterName(e.target.value)}
              placeholder="Например: Добрый Дом"
              className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[#D4D0C7] bg-white px-3.5 text-sm text-[#141517] focus:border-[#141517] focus:outline-none"
            />
            {fieldErrors.shelter_name && (
              <p className="mt-1 text-xs text-[#C81E1E]">
                {fieldErrors.shelter_name}
              </p>
            )}
          </div>
        </div>

        <div>
          <label
            htmlFor="pet-description"
            className="block text-sm font-medium text-[#141517]"
          >
            История и на что нужен сбор
          </label>
          <textarea
            id="pet-description"
            rows={4}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Расскажите о состоянии питомца, назначенном лечении или нужном корме..."
            className="mt-1.5 w-full rounded-xl border border-[#D4D0C7] bg-white p-3.5 text-sm text-[#141517] focus:border-[#141517] focus:outline-none"
          />
          {fieldErrors.description && (
            <p className="mt-1 text-xs text-[#C81E1E]">
              {fieldErrors.description}
            </p>
          )}
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:items-end">
          <div>
            <label
              htmlFor="pet-goal"
              className="block text-sm font-medium text-[#141517]"
            >
              Цель сбора, BYN
            </label>
            <input
              id="pet-goal"
              type="number"
              min={10}
              max={1000000}
              step={1}
              value={goalAmount}
              onChange={(e) => setGoalAmount(e.target.value)}
              className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[#D4D0C7] bg-white px-3.5 text-base font-semibold text-[#141517] tabular-nums focus:border-[#141517] focus:outline-none"
            />
            {fieldErrors.goal_amount && (
              <p className="mt-1 text-xs text-[#C81E1E]">
                {fieldErrors.goal_amount}
              </p>
            )}
          </div>

          <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-xl border border-[#E6E3DC] bg-[#F7F6F2] px-4 text-sm font-medium text-[#141517] select-none">
            <input
              type="checkbox"
              checked={isUrgent}
              onChange={(e) => setIsUrgent(e.target.checked)}
              className="h-4 w-4 accent-[#C81E1E]"
            />
            Срочный сбор (показывать выше)
          </label>
        </div>

        {formError && (
          <p
            role="alert"
            className="rounded-xl bg-[#F8ECEC] px-4 py-3 text-sm font-medium text-[#7A1D1D]"
          >
            {formError}
          </p>
        )}

        <div className="flex flex-col-reverse gap-3 border-t border-[#F0EFEA] pt-4 sm:flex-row sm:justify-end">
          <Link
            to="/"
            className="inline-flex min-h-[46px] items-center justify-center rounded-xl border border-[#D4D0C7] px-5 text-sm font-medium text-[#141517] transition-colors hover:bg-[#F7F6F2]"
          >
            Отмена
          </Link>
          <button
            type="submit"
            disabled={submitting || uploading}
            className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-[#FFDD2D] px-6 text-sm font-semibold text-[#141517] transition-colors hover:bg-[#F5CF1B] disabled:opacity-60"
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            Опубликовать карточку
          </button>
        </div>
      </form>
    </div>
  )
}

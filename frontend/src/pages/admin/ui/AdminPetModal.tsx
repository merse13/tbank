import { useEffect, useState, type FormEvent } from 'react'
import { Loader2, X } from 'lucide-react'
import { ApiError } from '@/shared/api'
import { Select } from '@/shared/ui'
import {
  FALLBACK_PHOTOS,
  type Pet,
  type PetStatus,
  type Species,
} from '@/entities/pet'
import {
  createAdminPet,
  updateAdminPet,
  type AdminPetItem,
  type UpdatePetInput,
} from '@/entities/admin'
import { PhotoUploader } from '@/features/upload-photo'

interface AdminPetModalProps {
  open: boolean
  token: string
  pet: AdminPetItem | null
  onClose: () => void
  onUnauthorized: () => void
  onSuccess: (pet: Pet, mode: 'create' | 'edit') => void
}

interface FieldErrors {
  name?: string
  age?: string
  shelter_name?: string
  description?: string
  goal_amount?: string
  photo_url?: string
}

export function AdminPetModal({
  open,
  token,
  pet,
  onClose,
  onUnauthorized,
  onSuccess,
}: AdminPetModalProps) {
  const isEdit = pet !== null

  const [name, setName] = useState('')
  const [species, setSpecies] = useState<Species>('cat')
  const [age, setAge] = useState('')
  const [shelterName, setShelterName] = useState('')
  const [description, setDescription] = useState('')
  const [photoUrl, setPhotoUrl] = useState('')
  const [goalAmount, setGoalAmount] = useState('300')
  const [status, setStatus] = useState<PetStatus>('open')
  const [isUrgent, setIsUrgent] = useState(false)

  const [uploading, setUploading] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({})

  useEffect(() => {
    if (!open) return
    setFormError(null)
    setFieldErrors({})
    if (pet) {
      setName(pet.name)
      setSpecies(pet.species)
      setAge(pet.age)
      setShelterName(pet.shelter_name)
      setDescription(pet.description)
      setPhotoUrl(pet.photo_url)
      setGoalAmount(String(pet.goal_amount))
      setStatus(pet.status)
      setIsUrgent(pet.is_urgent)
    } else {
      setName('')
      setSpecies('cat')
      setAge('')
      setShelterName('')
      setDescription('')
      setPhotoUrl('')
      setGoalAmount('300')
      setStatus('open')
      setIsUrgent(false)
    }
  }, [open, pet])

  useEffect(() => {
    if (!open) return
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) onClose()
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [open, submitting, onClose])

  if (!open) return null

  const validate = (): FieldErrors => {
    const errs: FieldErrors = {}
    const trimmedName = name.trim()
    const trimmedAge = age.trim()
    const trimmedShelter = shelterName.trim()
    const trimmedDesc = description.trim()
    const trimmedPhoto = photoUrl.trim()

    if (trimmedName.length < 2 || trimmedName.length > 80) {
      errs.name = 'Укажите кличку от 2 до 80 символов.'
    }
    if (trimmedAge.length < 1 || trimmedAge.length > 40) {
      errs.age = 'Укажите возраст (например: «2 года» или «6 месяцев»).'
    }
    if (trimmedShelter.length < 2 || trimmedShelter.length > 80) {
      errs.shelter_name = 'Укажите название приюта от 2 до 80 символов.'
    }
    if (trimmedDesc.length < 10 || trimmedDesc.length > 2000) {
      errs.description = 'Опишите историю и цель сбора (от 10 до 2000 символов).'
    }
    const goal = Number(goalAmount)
    if (!Number.isInteger(goal) || goal < 10 || goal > 1000000) {
      errs.goal_amount =
        'Цель сбора должна быть целым числом от 10 до 1 000 000 BYN.'
    }
    if (trimmedPhoto) {
      const isSafeRelative =
        trimmedPhoto.startsWith('/') && !trimmedPhoto.startsWith('//')
      const isSafeHttp =
        trimmedPhoto.startsWith('http://') || trimmedPhoto.startsWith('https://')
      if (!(isSafeRelative || isSafeHttp)) {
        errs.photo_url = 'Укажите ссылку /uploads/... или https://...'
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

    const resolvedPhoto = photoUrl.trim() || FALLBACK_PHOTOS[species]
    const goal = Number(goalAmount)

    setSubmitting(true)
    try {
      if (!isEdit) {
        const { pet: created } = await createAdminPet(token, {
          name: name.trim(),
          species,
          age: age.trim(),
          shelter_name: shelterName.trim(),
          description: description.trim(),
          photo_url: resolvedPhoto,
          goal_amount: goal,
          is_urgent: isUrgent,
        })
        onSuccess(created, 'create')
        onClose()
        return
      }

      const patch: UpdatePetInput = {}
      if (name.trim() !== pet.name) patch.name = name.trim()
      if (species !== pet.species) patch.species = species
      if (age.trim() !== pet.age) patch.age = age.trim()
      if (shelterName.trim() !== pet.shelter_name) {
        patch.shelter_name = shelterName.trim()
      }
      if (description.trim() !== pet.description) {
        patch.description = description.trim()
      }
      if (resolvedPhoto !== pet.photo_url) patch.photo_url = resolvedPhoto
      if (goal !== pet.goal_amount) patch.goal_amount = goal
      if (isUrgent !== pet.is_urgent) patch.is_urgent = isUrgent
      if (status !== pet.status) patch.status = status

      if (Object.keys(patch).length === 0) {
        onClose()
        return
      }

      const { pet: updated } = await updateAdminPet(token, pet.id, patch)
      onSuccess(updated, 'edit')
      onClose()
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized()
        return
      }
      setFormError(
        err instanceof ApiError
          ? err.message
          : 'Не удалось сохранить карточку питомца.',
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#141517]/55 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-pet-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose()
      }}
    >
      <div className="max-h-[92vh] w-full overflow-y-auto rounded-t-3xl border border-[#E6E3DC] bg-white p-5 shadow-2xl sm:max-w-2xl sm:rounded-2xl sm:p-6">
        <div className="flex items-start justify-between gap-3 border-b border-[#F0EFEA] pb-4">
          <div>
            <h2
              id="admin-pet-modal-title"
              className="text-xl font-semibold tracking-[-0.02em] text-[#141517]"
            >
              {isEdit ? `Редактировать «${pet.name}»` : 'Новый питомец'}
            </h2>
            <p className="mt-1 text-sm text-[#5C6066]">
              {isEdit
                ? 'Изменение цели не меняет статус автоматически — переключите его вручную при необходимости.'
                : 'Карточка сразу появится в публичном каталоге.'}
            </p>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="Закрыть окно"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-[#5C6066] transition-colors hover:bg-[#F3F2EE] hover:text-[#141517]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="mt-5 space-y-4">
          <div className="border-b border-[#F0EFEA] pb-4">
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
                htmlFor="admin-pet-name"
                className="block text-sm font-medium text-[#141517]"
              >
                Кличка
              </label>
              <input
                id="admin-pet-name"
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
                htmlFor="admin-pet-species"
                className="block text-sm font-medium text-[#141517]"
              >
                Вид
              </label>
              <Select<Species>
                id="admin-pet-species"
                ariaLabel="Вид"
                value={species}
                onChange={setSpecies}
                className="mt-1.5"
                options={[
                  { value: 'cat', label: 'Кот' },
                  { value: 'dog', label: 'Собака' },
                  { value: 'other', label: 'Другие' },
                ]}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="admin-pet-age"
                className="block text-sm font-medium text-[#141517]"
              >
                Возраст
              </label>
              <input
                id="admin-pet-age"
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
                htmlFor="admin-pet-shelter"
                className="block text-sm font-medium text-[#141517]"
              >
                Приют или куратор
              </label>
              <input
                id="admin-pet-shelter"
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
              htmlFor="admin-pet-description"
              className="block text-sm font-medium text-[#141517]"
            >
              История и цель сбора
            </label>
            <textarea
              id="admin-pet-description"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Расскажите о состоянии питомца и необходимой помощи..."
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
                htmlFor="admin-pet-goal"
                className="block text-sm font-medium text-[#141517]"
              >
                Цель сбора, BYN
              </label>
              <input
                id="admin-pet-goal"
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

            {isEdit && (
              <div>
                <label
                  htmlFor="admin-pet-status"
                  className="block text-sm font-medium text-[#141517]"
                >
                  Статус сбора
                </label>
                <Select<PetStatus>
                  id="admin-pet-status"
                  ariaLabel="Статус сбора"
                  value={status}
                  onChange={setStatus}
                  className="mt-1.5"
                  options={[
                    { value: 'open', label: 'Открыт' },
                    { value: 'closed', label: 'Закрыт' },
                  ]}
                />
              </div>
            )}
          </div>

          <label className="inline-flex min-h-[44px] w-full cursor-pointer items-center gap-2.5 rounded-xl border border-[#E6E3DC] bg-[#F7F6F2] px-4 text-sm font-medium text-[#141517] select-none">
            <input
              type="checkbox"
              checked={isUrgent}
              onChange={(e) => setIsUrgent(e.target.checked)}
              className="h-4 w-4 accent-[#C81E1E]"
            />
            Срочный сбор (показывать выше в каталоге)
          </label>

          {formError && (
            <p
              role="alert"
              className="rounded-xl bg-[#F8ECEC] px-3.5 py-2.5 text-sm font-medium text-[#7A1D1D]"
            >
              {formError}
            </p>
          )}

          <div className="flex flex-col-reverse gap-2.5 border-t border-[#F0EFEA] pt-4 sm:flex-row sm:justify-end">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="inline-flex min-h-[46px] items-center justify-center rounded-xl border border-[#D4D0C7] bg-white px-5 text-sm font-medium text-[#141517] transition-colors hover:bg-[#F7F6F2]"
            >
              Отмена
            </button>
            <button
              type="submit"
              disabled={submitting || uploading}
              className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-[#FFDD2D] px-6 text-sm font-semibold text-[#141517] transition-colors hover:bg-[#F5CF1B] disabled:opacity-60"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              {isEdit ? 'Сохранить изменения' : 'Создать карточку'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

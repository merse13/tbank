import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Loader2, X } from 'lucide-react'
import { ApiError } from '@/shared/api'
import { formatDateTime } from '@/shared/lib'
import { Select } from '@/shared/ui'
import {
  ADOPTION_STATUSES,
  ADOPTION_STATUS_LABELS,
  updateAdminAdoptionRequest,
  type AdoptionRequestWithPet,
  type AdoptionStatus,
  type UpdateAdoptionInput,
} from '@/entities/admin'

interface AdminAdoptionModalProps {
  open: boolean
  token: string
  item: AdoptionRequestWithPet | null
  onClose: () => void
  onUnauthorized: () => void
  onSuccess: (updated: AdoptionRequestWithPet) => void
}

export function AdminAdoptionModal({
  open,
  token,
  item,
  onClose,
  onUnauthorized,
  onSuccess,
}: AdminAdoptionModalProps) {
  const [status, setStatus] = useState<AdoptionStatus>('new')
  const [adminNote, setAdminNote] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open || !item) return
    setStatus(item.status)
    setAdminNote(item.admin_note)
    setError(null)
  }, [open, item])

  useEffect(() => {
    if (!open) return
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) onClose()
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [open, submitting, onClose])

  if (!open || !item) return null

  const noteLen = Array.from(adminNote).length

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)

    if (noteLen > 500) {
      setError('Заметка должна быть не длиннее 500 символов.')
      return
    }

    const payload: UpdateAdoptionInput = {}
    if (status !== item.status) payload.status = status
    if (adminNote !== item.admin_note) payload.admin_note = adminNote

    if (Object.keys(payload).length === 0) {
      onClose()
      return
    }

    setSubmitting(true)
    try {
      const { request } = await updateAdminAdoptionRequest(token, item.id, payload)
      onSuccess(request)
      onClose()
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized()
        return
      }
      setError(
        err instanceof ApiError
          ? err.message
          : 'Не удалось обновить заявку. Попробуйте ещё раз.',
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
      aria-labelledby="admin-adoption-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose()
      }}
    >
      <div className="max-h-[92vh] w-full overflow-y-auto rounded-t-3xl border border-[#E6E3DC] bg-white p-5 shadow-2xl sm:max-w-lg sm:rounded-2xl sm:p-6">
        <div className="flex items-start justify-between gap-3 border-b border-[#F0EFEA] pb-4">
          <div className="min-w-0">
            <h2
              id="admin-adoption-title"
              className="text-xl font-semibold tracking-[-0.02em] text-[#141517]"
            >
              Заявка #{item.id}
            </h2>
            <p className="mt-1 text-sm text-[#5C6066]">
              Питомец:{' '}
              <Link
                to={`/pets/${item.pet_id}`}
                target="_blank"
                rel="noreferrer"
                className="font-medium text-[#141517] underline decoration-[#D4D0C7] underline-offset-4 hover:decoration-[#141517]"
              >
                {item.pet_name}
              </Link>{' '}
              · {formatDateTime(item.created_at)}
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

        <div className="mt-4 space-y-2 rounded-xl bg-[#F7F6F2] p-4 text-sm">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <span className="font-semibold text-[#141517]">
              {item.applicant_name}
            </span>
            <span className="rounded-md bg-white px-2.5 py-1 text-xs font-medium text-[#141517] border border-[#E6E3DC]">
              {item.contact}
            </span>
          </div>
          {item.message ? (
            <p className="leading-relaxed text-[#3F434A] whitespace-pre-wrap">
              {item.message}
            </p>
          ) : (
            <p className="text-xs text-[#5C6066]">Сообщение не указано.</p>
          )}
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label
              htmlFor="adoption-status"
              className="block text-sm font-medium text-[#141517]"
            >
              Статус заявки
            </label>
            <Select<AdoptionStatus>
              id="adoption-status"
              ariaLabel="Статус заявки"
              value={status}
              onChange={setStatus}
              className="mt-1.5"
              options={ADOPTION_STATUSES.map((s) => ({
                value: s,
                label: ADOPTION_STATUS_LABELS[s],
              }))}
            />
          </div>

          <div>
            <div className="flex items-baseline justify-between gap-2">
              <label
                htmlFor="adoption-note"
                className="block text-sm font-medium text-[#141517]"
              >
                Внутренняя заметка администратора
              </label>
              <span
                className={`text-xs tabular-nums ${
                  noteLen > 500 ? 'text-[#C81E1E]' : 'text-[#5C6066]'
                }`}
              >
                {noteLen}/500
              </span>
            </div>
            <textarea
              id="adoption-note"
              rows={4}
              value={adminNote}
              onChange={(e) => setAdminNote(e.target.value)}
              placeholder="Например: созвонились, знакомство в субботу в 14:00..."
              className="mt-1.5 w-full rounded-xl border border-[#D4D0C7] bg-white p-3.5 text-sm text-[#141517] focus:border-[#141517] focus:outline-none"
            />
            <p className="mt-1 text-xs text-[#5C6066]">
              Оставьте поле пустым, чтобы очистить заметку. Посетители сайта её не видят.
            </p>
          </div>

          {error && (
            <p
              role="alert"
              className="rounded-xl bg-[#F8ECEC] px-3.5 py-2.5 text-sm font-medium text-[#7A1D1D]"
            >
              {error}
            </p>
          )}

          <div className="flex flex-col-reverse gap-2.5 pt-1 sm:flex-row sm:justify-end">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-[#D4D0C7] bg-white px-4 text-sm font-medium text-[#141517] transition-colors hover:bg-[#F7F6F2]"
            >
              Отмена
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#FFDD2D] px-5 text-sm font-semibold text-[#141517] transition-colors hover:bg-[#F5CF1B] disabled:opacity-60"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              Сохранить изменения
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

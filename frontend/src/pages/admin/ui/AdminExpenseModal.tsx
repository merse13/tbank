import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react'
import { CheckCircle2, ImagePlus, Loader2, Trash2, X } from 'lucide-react'
import { ApiError, uploadImage } from '@/shared/api'
import { todayISO } from '@/shared/lib'
import { Select } from '@/shared/ui'
import {
  CATEGORY_LABELS,
  type ExpenseCategory,
  type ExpenseWithPet,
} from '@/entities/expense'
import type { Summary } from '@/entities/summary'
import {
  createAdminExpense,
  updateAdminExpense,
  type AdminPetItem,
  type UpdateExpenseInput,
} from '@/entities/admin'

interface AdminExpenseModalProps {
  open: boolean
  token: string
  expense: ExpenseWithPet | null
  pets: AdminPetItem[]
  onClose: () => void
  onUnauthorized: () => void
  onSuccess: (
    result: { expense: ExpenseWithPet; summary: Summary },
    mode: 'create' | 'edit',
  ) => void
}

const CATEGORIES: ExpenseCategory[] = [
  'medical',
  'food',
  'shelter',
  'sterilization',
  'other',
]

export function AdminExpenseModal({
  open,
  token,
  expense,
  pets,
  onClose,
  onUnauthorized,
  onSuccess,
}: AdminExpenseModalProps) {
  const isEdit = expense !== null

  const [category, setCategory] = useState<ExpenseCategory>('medical')
  const [petId, setPetId] = useState('')
  const [title, setTitle] = useState('')
  const [amount, setAmount] = useState('')
  const [spentAt, setSpentAt] = useState(todayISO())
  const [receiptUrl, setReceiptUrl] = useState('')
  const [uploading, setUploading] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setError(null)
    if (expense) {
      setCategory(expense.category)
      setPetId(expense.pet_id ? String(expense.pet_id) : '')
      setTitle(expense.title)
      setAmount(String(expense.amount))
      setSpentAt(expense.spent_at)
      setReceiptUrl(expense.receipt_url)
    } else {
      setCategory('medical')
      setPetId('')
      setTitle('')
      setAmount('')
      setSpentAt(todayISO())
      setReceiptUrl('')
    }
  }, [open, expense])

  useEffect(() => {
    if (!open) return
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) onClose()
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [open, submitting, onClose])

  if (!open) return null

  const handleReceiptUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setError(null)
    if (file.size > 20 * 1024 * 1024) {
      setError('Размер файла чека не должен превышать 20 МБ.')
      e.target.value = ''
      return
    }
    setUploading(true)
    try {
      const { url } = await uploadImage(file)
      setReceiptUrl(url)
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Не удалось загрузить изображение чека.',
      )
    } finally {
      e.target.value = ''
      setUploading(false)
    }
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)

    const trimmedTitle = title.trim()
    if (trimmedTitle.length < 3 || trimmedTitle.length > 150) {
      setError('Укажите описание расхода от 3 до 150 символов.')
      return
    }

    const parsedAmount = Number(amount)
    if (
      !Number.isInteger(parsedAmount) ||
      parsedAmount < 1 ||
      parsedAmount > 1000000
    ) {
      setError('Сумма расхода должна быть целым числом от 1 до 1 000 000 BYN.')
      return
    }

    if (!/^\d{4}-\d{2}-\d{2}$/.test(spentAt)) {
      setError('Укажите корректную дату расхода.')
      return
    }

    const nextPetId = petId ? Number(petId) : null
    const nextReceipt = receiptUrl.trim()

    setSubmitting(true)
    try {
      if (!isEdit) {
        const result = await createAdminExpense(token, {
          pet_id: nextPetId,
          category,
          title: trimmedTitle,
          amount: parsedAmount,
          receipt_url: nextReceipt,
          spent_at: spentAt,
        })
        onSuccess(result, 'create')
        onClose()
        return
      }

      const patch: UpdateExpenseInput = {}
      // Only send pet_id when changed; explicit null unlinks from pet per ADMIN_SPEC.
      if (nextPetId !== expense.pet_id) patch.pet_id = nextPetId
      if (category !== expense.category) patch.category = category
      if (trimmedTitle !== expense.title) patch.title = trimmedTitle
      if (parsedAmount !== expense.amount) patch.amount = parsedAmount
      if (nextReceipt !== expense.receipt_url) patch.receipt_url = nextReceipt
      if (spentAt !== expense.spent_at) patch.spent_at = spentAt

      if (Object.keys(patch).length === 0) {
        onClose()
        return
      }

      const result = await updateAdminExpense(token, expense.id, patch)
      onSuccess(result, 'edit')
      onClose()
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized()
        return
      }
      setError(
        err instanceof ApiError
          ? err.message
          : 'Не удалось сохранить расход. Попробуйте ещё раз.',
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
      aria-labelledby="admin-expense-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose()
      }}
    >
      <div className="max-h-[92vh] w-full overflow-y-auto rounded-t-3xl border border-[#E6E3DC] bg-white p-5 shadow-2xl sm:max-w-lg sm:rounded-2xl sm:p-6">
        <div className="flex items-start justify-between gap-3 border-b border-[#F0EFEA] pb-4">
          <div>
            <h2
              id="admin-expense-title"
              className="text-xl font-semibold tracking-[-0.02em] text-[#141517]"
            >
              {isEdit ? `Редактировать расход #${expense.id}` : 'Новый расход'}
            </h2>
            <p className="mt-1 text-sm text-[#5C6066]">
              Итоговые суммы и остаток фонда пересчитываются автоматически.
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

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="admin-expense-category"
                className="block text-sm font-medium text-[#141517]"
              >
                Категория
              </label>
              <Select<ExpenseCategory>
                id="admin-expense-category"
                ariaLabel="Категория"
                value={category}
                onChange={setCategory}
                className="mt-1.5"
                options={CATEGORIES.map((cat) => ({
                  value: cat,
                  label: CATEGORY_LABELS[cat],
                }))}
              />
            </div>

            <div>
              <label
                htmlFor="admin-expense-pet"
                className="block text-sm font-medium text-[#141517]"
              >
                Питомец
              </label>
              <Select
                id="admin-expense-pet"
                ariaLabel="Питомец"
                value={petId}
                onChange={setPetId}
                className="mt-1.5"
                options={[
                  { value: '', label: 'Общий расход приюта' },
                  ...pets.map((p) => ({
                    value: String(p.id),
                    label: `${p.name} (${p.shelter_name})`,
                  })),
                ]}
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="admin-expense-title-input"
              className="block text-sm font-medium text-[#141517]"
            >
              Назначение расхода
            </label>
            <input
              id="admin-expense-title-input"
              type="text"
              required
              maxLength={150}
              placeholder="Например: Осмотр в ветклинике и анализ крови"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[#D4D0C7] bg-white px-3.5 text-sm text-[#141517] focus:border-[#141517] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="admin-expense-amount"
                className="block text-sm font-medium text-[#141517]"
              >
                Сумма, BYN
              </label>
              <input
                id="admin-expense-amount"
                type="number"
                required
                min={1}
                max={1000000}
                step={1}
                placeholder="120"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[#D4D0C7] bg-white px-3.5 text-base font-semibold text-[#141517] tabular-nums focus:border-[#141517] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="admin-expense-date"
                className="block text-sm font-medium text-[#141517]"
              >
                Дата расхода
              </label>
              <input
                id="admin-expense-date"
                type="date"
                required
                value={spentAt}
                onChange={(e) => setSpentAt(e.target.value)}
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[#D4D0C7] bg-white px-3.5 text-sm text-[#141517] focus:border-[#141517] focus:outline-none"
              />
            </div>
          </div>

          <div className="space-y-2">
            <span className="block text-sm font-medium text-[#141517]">
              Фото чека (необязательно)
            </span>
            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex min-h-[42px] cursor-pointer items-center gap-2 rounded-xl border border-[#D4D0C7] bg-white px-3.5 text-sm font-medium text-[#141517] transition-colors hover:bg-[#F7F6F2]">
                {uploading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Загружаем...
                  </>
                ) : (
                  <>
                    <ImagePlus className="h-4 w-4" aria-hidden="true" />
                    {receiptUrl ? 'Заменить чек' : 'Прикрепить чек'}
                  </>
                )}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleReceiptUpload}
                  disabled={uploading}
                  className="sr-only"
                />
              </label>
              {receiptUrl && (
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#15803D]">
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    Чек прикреплён
                  </span>
                  <button
                    type="button"
                    onClick={() => setReceiptUrl('')}
                    className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-[#B42318] transition-colors hover:bg-[#FDECEC]"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Убрать
                  </button>
                </div>
              )}
            </div>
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
              {isEdit ? 'Сохранить изменения' : 'Сохранить расход'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

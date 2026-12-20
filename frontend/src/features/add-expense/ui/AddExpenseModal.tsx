import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react'
import { CheckCircle2, ImagePlus, Loader2, X } from 'lucide-react'
import { ApiError, uploadImage } from '@/shared/api'
import { todayISO } from '@/shared/lib'
import { CATEGORY_LABELS, type ExpenseCategory } from '@/entities/expense'
import type { Pet } from '@/entities/pet'
import { createExpense, type CreateExpenseResult } from '../api/addExpenseApi'

interface AddExpenseModalProps {
  open: boolean
  pets: Pet[]
  onClose: () => void
  onSuccess: (result: CreateExpenseResult) => void
}

const CATEGORIES: ExpenseCategory[] = [
  'medical',
  'food',
  'shelter',
  'sterilization',
  'other',
]

export function AddExpenseModal({
  open,
  pets,
  onClose,
  onSuccess,
}: AddExpenseModalProps) {
  const [category, setCategory] = useState<ExpenseCategory>('medical')
  const [petId, setPetId] = useState<string>('')
  const [title, setTitle] = useState<string>('')
  const [amount, setAmount] = useState<string>('')
  const [spentAt, setSpentAt] = useState<string>(todayISO())
  const [receiptUrl, setReceiptUrl] = useState<string>('')
  const [uploading, setUploading] = useState<boolean>(false)
  const [submitting, setSubmitting] = useState<boolean>(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setCategory('medical')
    setPetId('')
    setTitle('')
    setAmount('')
    setSpentAt(todayISO())
    setReceiptUrl('')
    setError(null)
  }, [open])

  useEffect(() => {
    if (!open) return
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [open, onClose])

  if (!open) return null

  const handleReceiptUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setError(null)
    if (file.size > 5 * 1024 * 1024) {
      setError('Размер файла чека не должен превышать 5 МБ.')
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

    setSubmitting(true)
    try {
      const result = await createExpense({
        pet_id: petId ? Number(petId) : null,
        category,
        title: trimmedTitle,
        amount: parsedAmount,
        receipt_url: receiptUrl.trim(),
        spent_at: spentAt,
      })
      onSuccess(result)
      onClose()
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Не удалось добавить расход. Попробуйте ещё раз.',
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
      aria-labelledby="add-expense-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="max-h-[92vh] w-full overflow-y-auto rounded-t-3xl border border-[#E6E3DC] bg-white p-5 shadow-2xl sm:max-w-lg sm:rounded-2xl sm:p-6">
        <div className="flex items-start justify-between gap-3 border-b border-[#F0EFEA] pb-4">
          <div>
            <h2
              id="add-expense-title"
              className="text-xl font-semibold tracking-[-0.02em] text-[#141517]"
            >
              Добавить расход в отчёт
            </h2>
            <p className="mt-1 text-sm text-[#5C6066]">
              Запись сразу обновит общую сумму расходов и остаток фонда.
            </p>
          </div>
          <button
            type="button"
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
                htmlFor="expense-category"
                className="block text-sm font-medium text-[#141517]"
              >
                Категория
              </label>
              <select
                id="expense-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[#D4D0C7] bg-white px-3.5 text-sm text-[#141517] focus:border-[#141517] focus:outline-none"
              >
                {CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {CATEGORY_LABELS[cat]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="expense-pet"
                className="block text-sm font-medium text-[#141517]"
              >
                Питомец (необязательно)
              </label>
              <select
                id="expense-pet"
                value={petId}
                onChange={(e) => setPetId(e.target.value)}
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[#D4D0C7] bg-white px-3.5 text-sm text-[#141517] focus:border-[#141517] focus:outline-none"
              >
                <option value="">Общий расход приюта</option>
                {pets.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.shelter_name})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label
              htmlFor="expense-title"
              className="block text-sm font-medium text-[#141517]"
            >
              Назначение расхода
            </label>
            <input
              id="expense-title"
              type="text"
              required
              maxLength={150}
              placeholder="Например: Осмотр в ветклинике и анализ крови"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[#D4D0C7] px-3.5 text-sm text-[#141517] focus:border-[#141517] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="expense-amount"
                className="block text-sm font-medium text-[#141517]"
              >
                Сумма, BYN
              </label>
              <input
                id="expense-amount"
                type="number"
                required
                min={1}
                max={1000000}
                step={1}
                placeholder="120"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[#D4D0C7] px-3.5 text-base font-semibold text-[#141517] tabular-nums focus:border-[#141517] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="expense-date"
                className="block text-sm font-medium text-[#141517]"
              >
                Дата расхода
              </label>
              <input
                id="expense-date"
                type="date"
                required
                value={spentAt}
                onChange={(e) => setSpentAt(e.target.value)}
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[#D4D0C7] px-3.5 text-sm text-[#141517] focus:border-[#141517] focus:outline-none"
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
                    Прикрепить чек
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
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#15803D]">
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  Чек прикреплён
                </span>
              )}
            </div>
          </div>

          {error && (
            <p
              role="alert"
              className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-sm text-[#991B1B]"
            >
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting || uploading}
            className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#FFDD2D] px-5 text-sm font-semibold text-[#141517] transition-colors hover:bg-[#F5CF1B] disabled:opacity-60"
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            Сохранить расход
          </button>
        </form>
      </div>
    </div>
  )
}

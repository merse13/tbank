import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Receipt } from 'lucide-react'
import { formatBYN, formatDate } from '@/shared/lib'
import { EmptyState, ReceiptLightbox } from '@/shared/ui'
import {
  CATEGORY_LABELS,
  type ExpenseCategory,
  type ExpenseWithPet,
} from '@/entities/expense'

interface ExpenseLedgerProps {
  expenses: ExpenseWithPet[]
  selectedCategory: ExpenseCategory | ''
  onCategoryChange: (cat: ExpenseCategory | '') => void
  loading: boolean
}

const CATEGORY_FILTERS: { value: ExpenseCategory | ''; label: string }[] = [
  { value: '', label: 'Все' },
  { value: 'medical', label: 'Лечение' },
  { value: 'food', label: 'Корм' },
  { value: 'shelter', label: 'Передержка' },
  { value: 'sterilization', label: 'Стерилизация' },
  { value: 'other', label: 'Другое' },
]

export function ExpenseLedger({
  expenses,
  selectedCategory,
  onCategoryChange,
  loading,
}: ExpenseLedgerProps) {
  const [receiptUrl, setReceiptUrl] = useState<string | null>(null)

  const filteredTotal = expenses.reduce((sum, item) => sum + item.amount, 0)

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="group"
          aria-label="Фильтр расходов по категориям"
          className="no-scrollbar flex max-w-full flex-nowrap gap-1 overflow-x-auto rounded-xl bg-[#ECEAE4] p-1"
        >
          {CATEGORY_FILTERS.map((cat) => {
            const active = selectedCategory === cat.value
            return (
              <button
                key={cat.label}
                type="button"
                onClick={() => onCategoryChange(cat.value)}
                className={`min-h-[36px] shrink-0 whitespace-nowrap rounded-lg px-3.5 text-sm font-medium transition-colors ${
                  active
                    ? 'bg-white text-[#141517] shadow-xs'
                    : 'text-[#5C6066] hover:text-[#141517]'
                }`}
              >
                {cat.label}
              </button>
            )
          })}
        </div>

        {!loading && expenses.length > 0 && (
          <p className="text-xs text-[#5C6066] tabular-nums">
            По выборке:{' '}
            <strong className="font-semibold text-[#141517]">
              {formatBYN(filteredTotal)}
            </strong>
          </p>
        )}
      </div>

      {loading ? (
        <div className="space-y-2 rounded-2xl border border-[#E6E3DC] bg-white p-4 animate-pulse">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div key={idx} className="h-14 rounded-xl bg-[#F3F2EE]" />
          ))}
        </div>
      ) : expenses.length === 0 ? (
        <EmptyState
          title="Расходов в этой категории пока нет"
          description="Выберите другую категорию или добавьте новую запись о расходе."
        />
      ) : (
        <ul className="divide-y divide-[#ECEAE4] overflow-hidden rounded-2xl border border-[#E6E3DC] bg-white">
          {expenses.map((item) => (
            <li
              key={item.id}
              className="flex flex-col justify-between gap-3 px-4 py-4 transition-colors hover:bg-[#FAF9F6] sm:flex-row sm:items-center sm:px-5"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="rounded-md bg-[#F3F2EE] px-2 py-0.5 text-xs font-medium text-[#3F434A]">
                    {CATEGORY_LABELS[item.category]}
                  </span>
                  <span className="text-xs text-[#5C6066]">
                    {formatDate(item.spent_at)}
                  </span>
                  {item.pet_id && item.pet_name && (
                    <>
                      <span className="text-xs text-[#9CA3AF]" aria-hidden="true">
                        ·
                      </span>
                      <Link
                        to={`/pets/${item.pet_id}`}
                        className="text-xs font-medium text-[#141517] underline decoration-[#D4D0C7] underline-offset-4 hover:decoration-[#141517]"
                      >
                        {item.pet_name}
                      </Link>
                    </>
                  )}
                </div>
                <p className="text-sm font-medium text-[#141517] sm:text-[15px]">
                  {item.title}
                </p>
              </div>

              <div className="flex items-center justify-between gap-3 sm:justify-end">
                {item.receipt_url && (
                  <button
                    type="button"
                    onClick={() => setReceiptUrl(item.receipt_url)}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#E6E3DC] bg-white px-3 text-xs font-medium text-[#141517] transition-colors hover:bg-[#F7F6F2]"
                  >
                    <Receipt className="h-3.5 w-3.5" aria-hidden="true" />
                    Чек
                  </button>
                )}
                <span className="shrink-0 text-base font-semibold text-[#141517] tabular-nums">
                  −{formatBYN(item.amount)}
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}

      <ReceiptLightbox url={receiptUrl} onClose={() => setReceiptUrl(null)} />
    </div>
  )
}

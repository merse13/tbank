import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Pencil, Plus, Receipt, Search, Trash2, X } from 'lucide-react'
import { ApiError } from '@/shared/api'
import { formatBYN, formatDate, useToast } from '@/shared/lib'
import {
  EmptyState,
  ErrorBanner,
  ReceiptLightbox,
  Select,
} from '@/shared/ui'
import {
  CATEGORY_LABELS,
  type ExpenseCategory,
  type ExpenseWithPet,
} from '@/entities/expense'
import {
  deleteAdminExpense,
  getAdminExpenses,
  type AdminPetItem,
} from '@/entities/admin'
import { AdminConfirmModal } from './AdminConfirmModal'

interface AdminExpensesTabProps {
  token: string
  pets: AdminPetItem[]
  refreshKey: number
  onCreateExpense: () => void
  onEditExpense: (expense: ExpenseWithPet) => void
  onDataChanged: () => void
  onUnauthorized: () => void
}

export function AdminExpensesTab({
  token,
  refreshKey,
  onCreateExpense,
  onEditExpense,
  onDataChanged,
  onUnauthorized,
}: AdminExpensesTabProps) {
  const { showToast } = useToast()

  const [categoryFilter, setCategoryFilter] = useState<ExpenseCategory | ''>('')
  const [searchInput, setSearchInput] = useState('')

  const [items, setItems] = useState<ExpenseWithPet[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [receiptUrl, setReceiptUrl] = useState<string | null>(null)

  const [deletingItem, setDeletingItem] = useState<ExpenseWithPet | null>(null)
  const [deletingLoading, setDeletingLoading] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  const loadExpenses = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const data = await getAdminExpenses(token, categoryFilter, null)
      setItems(data.items)
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized()
        return
      }
      setError(
        err instanceof ApiError
          ? err.message
          : 'Не удалось загрузить список расходов.',
      )
    } finally {
      setLoading(false)
    }
  }, [token, categoryFilter, onUnauthorized])

  useEffect(() => {
    void loadExpenses()
  }, [loadExpenses, refreshKey])

  const handleConfirmDelete = async () => {
    if (!deletingItem) return
    setDeletingLoading(true)
    setDeleteError(null)
    try {
      await deleteAdminExpense(token, deletingItem.id)
      setItems((prev) => prev.filter((it) => it.id !== deletingItem.id))
      showToast(`Расход #${deletingItem.id} удалён, сводка пересчитана`)
      setDeletingItem(null)
      onDataChanged()
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized()
        return
      }
      setDeleteError(
        err instanceof ApiError ? err.message : 'Не удалось удалить расход.',
      )
    } finally {
      setDeletingLoading(false)
    }
  }

  const normalizedSearch = searchInput.trim().toLowerCase()
  const visibleItems = normalizedSearch
    ? items.filter(
        (item) =>
          item.title.toLowerCase().includes(normalizedSearch) ||
          (item.pet_name ?? '').toLowerCase().includes(normalizedSearch),
      )
    : items

  const filteredTotal = visibleItems.reduce((sum, item) => sum + item.amount, 0)

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 rounded-2xl border border-[#E6E3DC] bg-white p-4">
        <div className="flex flex-nowrap items-center gap-2">
          <div className="relative min-w-0 flex-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#787C82]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Поиск по питомцу или расходу..."
              aria-label="Поиск по питомцу или расходу"
              className="min-h-[42px] w-full rounded-xl border border-[#D4D0C7] bg-white pr-9 pl-10 text-sm text-[#141517] focus:border-[#141517] focus:outline-none"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => setSearchInput('')}
                aria-label="Очистить поиск"
                className="absolute top-1/2 right-2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-[#5C6066] hover:bg-[#F3F2EE]"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={onCreateExpense}
            aria-label="Добавить расход"
            title="Добавить расход"
            className="inline-flex h-[42px] w-[42px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#FFDD2D] text-sm font-semibold text-[#141517] transition-colors hover:bg-[#F5CF1B] sm:w-auto sm:px-4"
          >
            <Plus className="h-4 w-4 stroke-[2.25]" aria-hidden="true" />
            <span className="hidden sm:inline">Добавить расход</span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          <Select<ExpenseCategory | ''>
            ariaLabel="Фильтр по категории"
            placeholder="Категория"
            value={categoryFilter}
            onChange={setCategoryFilter}
            className="min-w-0 flex-1 sm:w-52 sm:flex-none"
            buttonClassName="!min-h-[40px] !text-sm font-medium"
            options={[
              { value: 'medical', label: CATEGORY_LABELS.medical },
              { value: 'food', label: CATEGORY_LABELS.food },
              { value: 'shelter', label: CATEGORY_LABELS.shelter },
              { value: 'sterilization', label: CATEGORY_LABELS.sterilization },
              { value: 'other', label: CATEGORY_LABELS.other },
            ]}
          />
          {categoryFilter && (
            <button
              type="button"
              onClick={() => setCategoryFilter('')}
              aria-label="Сбросить категорию"
              title="Сбросить категорию"
              className="flex h-[40px] w-[40px] shrink-0 items-center justify-center rounded-xl text-[#5C6066] transition-colors hover:bg-[#ECEAE4] hover:text-[#141517]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {error && <ErrorBanner message={error} onRetry={loadExpenses} />}

      {loading ? (
        <div className="space-y-2 rounded-2xl border border-[#E6E3DC] bg-white p-4 animate-pulse">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div key={idx} className="h-14 rounded-xl bg-[#F3F2EE]" />
          ))}
        </div>
      ) : visibleItems.length === 0 ? (
        <EmptyState
          title="Расходов пока нет"
          description="Попробуйте изменить фильтр или добавьте новую запись в реестр."
        />
      ) : (
        <div className="space-y-3">
          <p className="text-right text-xs text-[#5C6066] tabular-nums">
            Записей: <strong className="font-semibold text-[#141517]">{visibleItems.length}</strong>{' '}
            · По выборке:{' '}
            <strong className="font-semibold text-[#141517]">
              {formatBYN(filteredTotal)}
            </strong>
          </p>

          <ul className="divide-y divide-[#ECEAE4] overflow-hidden rounded-2xl border border-[#E6E3DC] bg-white">
            {visibleItems.map((item) => (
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
                    <span className="text-xs text-[#9CA3AF]" aria-hidden="true">
                      ·
                    </span>
                    {item.pet_id && item.pet_name ? (
                      <Link
                        to={`/pets/${item.pet_id}`}
                        className="text-xs font-medium text-[#141517] underline decoration-[#D4D0C7] underline-offset-4 hover:decoration-[#141517]"
                      >
                        {item.pet_name}
                      </Link>
                    ) : (
                      <span className="text-xs text-[#5C6066]">
                        Общий расход приюта
                      </span>
                    )}
                  </div>
                  <p className="text-sm font-medium text-[#141517] sm:text-[15px]">
                    {item.title}
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2.5 sm:justify-end">
                  <span className="shrink-0 text-base font-semibold text-[#141517] tabular-nums">
                    −{formatBYN(item.amount)}
                  </span>

                  <div className="flex items-center gap-1.5">
                    {item.receipt_url && (
                      <button
                        type="button"
                        onClick={() => setReceiptUrl(item.receipt_url)}
                        className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#E6E3DC] bg-white px-2.5 text-xs font-medium text-[#141517] transition-colors hover:bg-[#F7F6F2]"
                      >
                        <Receipt className="h-3.5 w-3.5" aria-hidden="true" />
                        Чек
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onEditExpense(item)}
                      aria-label={`Редактировать расход «${item.title}»`}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[#E6E3DC] bg-white text-[#141517] transition-colors hover:bg-[#F3F2EE]"
                    >
                      <Pencil className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDeleteError(null)
                        setDeletingItem(item)
                      }}
                      aria-label={`Удалить расход «${item.title}»`}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[#E6E3DC] bg-white text-[#5C6066] transition-colors hover:border-[#F5C2C0] hover:bg-[#FDECEC] hover:text-[#B42318]"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      <ReceiptLightbox url={receiptUrl} onClose={() => setReceiptUrl(null)} />

      <AdminConfirmModal
        open={deletingItem !== null}
        title="Удалить расход?"
        description={
          deletingItem
            ? `Запись «${deletingItem.title}» на сумму ${formatBYN(deletingItem.amount)} будет удалена. Остаток фонда пересчитается автоматически.`
            : ''
        }
        confirmLabel="Удалить расход"
        loading={deletingLoading}
        error={deleteError}
        onClose={() => setDeletingItem(null)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  )
}

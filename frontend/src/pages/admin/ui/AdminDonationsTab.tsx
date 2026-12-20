import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronLeft, ChevronRight, Trash2 } from 'lucide-react'
import { ApiError } from '@/shared/api'
import { formatBYN, formatDateTime, useToast } from '@/shared/lib'
import { EmptyState, ErrorBanner, Select } from '@/shared/ui'
import type { DonationWithPet } from '@/entities/donation'
import {
  deleteAdminDonation,
  getAdminDonations,
  type AdminPetItem,
} from '@/entities/admin'
import { AdminConfirmModal } from './AdminConfirmModal'

interface AdminDonationsTabProps {
  token: string
  pets: AdminPetItem[]
  onDataChanged: () => void
  onUnauthorized: () => void
}

const PAGE_SIZE = 20

export function AdminDonationsTab({
  token,
  pets,
  onDataChanged,
  onUnauthorized,
}: AdminDonationsTabProps) {
  const { showToast } = useToast()

  const [petIdFilter, setPetIdFilter] = useState('')
  const [offset, setOffset] = useState(0)

  const [items, setItems] = useState<DonationWithPet[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [deletingItem, setDeletingItem] = useState<DonationWithPet | null>(null)
  const [deletingLoading, setDeletingLoading] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  const loadDonations = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const data = await getAdminDonations(token, {
        pet_id: petIdFilter ? Number(petIdFilter) : null,
        limit: PAGE_SIZE,
        offset,
      })
      setItems(data.items)
      setTotal(data.total)
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized()
        return
      }
      setError(
        err instanceof ApiError
          ? err.message
          : 'Не удалось загрузить пожертвования.',
      )
    } finally {
      setLoading(false)
    }
  }, [token, petIdFilter, offset, onUnauthorized])

  useEffect(() => {
    void loadDonations()
  }, [loadDonations])

  const handleConfirmDelete = async () => {
    if (!deletingItem) return
    setDeletingLoading(true)
    setDeleteError(null)
    try {
      const result = await deleteAdminDonation(token, deletingItem.id)
      showToast(
        `Пожертвование #${deletingItem.id} удалено. Собрано для «${result.pet.name}»: ${formatBYN(result.pet.collected_amount)}`,
      )
      setDeletingItem(null)
      if (items.length === 1 && offset > 0) {
        setOffset((prev) => Math.max(0, prev - PAGE_SIZE))
      } else {
        await loadDonations()
      }
      onDataChanged()
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized()
        return
      }
      setDeleteError(
        err instanceof ApiError
          ? err.message
          : 'Не удалось удалить пожертвование.',
      )
    } finally {
      setDeletingLoading(false)
    }
  }

  const fromIdx = total === 0 ? 0 : offset + 1
  const toIdx = Math.min(total, offset + items.length)
  const hasPrev = offset > 0
  const hasNext = offset + PAGE_SIZE < total

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 rounded-2xl border border-[#E6E3DC] bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
        <Select
          ariaLabel="Фильтр по питомцу"
          value={petIdFilter}
          onChange={(next) => {
            setPetIdFilter(next)
            setOffset(0)
          }}
          className="sm:w-64"
          options={[
            { value: '', label: 'Все питомцы' },
            ...pets.map((p) => ({
              value: String(p.id),
              label: p.name,
            })),
          ]}
        />

        <p className="text-xs text-[#5C6066] tabular-nums">
          {total > 0
            ? `Показаны ${fromIdx}–${toIdx} из ${total}`
            : 'Записей: 0'}
        </p>
      </div>

      {error && <ErrorBanner message={error} onRetry={loadDonations} />}

      {loading ? (
        <div className="space-y-2 rounded-2xl border border-[#E6E3DC] bg-white p-4 animate-pulse">
          {Array.from({ length: 5 }).map((_, idx) => (
            <div key={idx} className="h-14 rounded-xl bg-[#F3F2EE]" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          title="Пожертвований не найдено"
          description="Выберите другого питомца или сбросьте фильтр."
        />
      ) : (
        <div className="space-y-3">
          <ul className="divide-y divide-[#ECEAE4] overflow-hidden rounded-2xl border border-[#E6E3DC] bg-white">
            {items.map((item) => (
              <li
                key={item.id}
                className="flex flex-col justify-between gap-3 px-4 py-4 transition-colors hover:bg-[#FAF9F6] sm:flex-row sm:items-center sm:px-5"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="text-sm font-semibold text-[#141517]">
                      {item.donor_name}
                    </span>
                    {item.is_anonymous && (
                      <span className="rounded-md bg-[#F3F2EE] px-2 py-0.5 text-[11px] font-medium text-[#5C6066]">
                        Анонимно
                      </span>
                    )}
                    <span className="text-xs text-[#9CA3AF]" aria-hidden="true">
                      ·
                    </span>
                    <Link
                      to={`/pets/${item.pet_id}`}
                      className="text-xs font-medium text-[#141517] underline decoration-[#D4D0C7] underline-offset-4 hover:decoration-[#141517]"
                    >
                      {item.pet_name}
                    </Link>
                    <span className="text-xs text-[#9CA3AF]" aria-hidden="true">
                      ·
                    </span>
                    <span className="text-xs text-[#5C6066]">
                      {formatDateTime(item.created_at)}
                    </span>
                  </div>

                  {(item.purpose || item.message) && (
                    <p className="text-xs leading-relaxed text-[#5C6066]">
                      {item.purpose && (
                        <span className="font-medium text-[#3F434A]">
                          {item.purpose}
                        </span>
                      )}
                      {item.purpose && item.message ? ' — ' : ''}
                      {item.message}
                    </p>
                  )}
                </div>

                <div className="flex items-center justify-between gap-3 sm:justify-end">
                  <span className="shrink-0 text-base font-semibold text-[#15803D] tabular-nums">
                    +{formatBYN(item.amount)}
                  </span>

                  <button
                    type="button"
                    onClick={() => {
                      setDeleteError(null)
                      setDeletingItem(item)
                    }}
                    aria-label={`Удалить пожертвование #${item.id}`}
                    className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[#E6E3DC] bg-white text-[#5C6066] transition-colors hover:border-[#F5C2C0] hover:bg-[#FDECEC] hover:text-[#B42318]"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </li>
            ))}
          </ul>

          {total > PAGE_SIZE && (
            <div className="flex items-center justify-between gap-3 pt-1">
              <button
                type="button"
                disabled={!hasPrev}
                onClick={() => setOffset((prev) => Math.max(0, prev - PAGE_SIZE))}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#D4D0C7] bg-white px-3.5 text-sm font-medium text-[#141517] transition-colors hover:bg-[#F7F6F2] disabled:opacity-45"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                Назад
              </button>
              <span className="text-xs text-[#5C6066] tabular-nums">
                {fromIdx}–{toIdx} из {total}
              </span>
              <button
                type="button"
                disabled={!hasNext}
                onClick={() => setOffset((prev) => prev + PAGE_SIZE)}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#D4D0C7] bg-white px-3.5 text-sm font-medium text-[#141517] transition-colors hover:bg-[#F7F6F2] disabled:opacity-45"
              >
                Вперёд
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
      )}

      <AdminConfirmModal
        open={deletingItem !== null}
        title={`Удалить пожертвование #${deletingItem?.id ?? ''}?`}
        description={
          deletingItem
            ? `Сумма ${formatBYN(deletingItem.amount)} будет вычтена из сбора для «${deletingItem.pet_name}». Если сбор был закрыт и после пересчёта сумма окажется ниже цели, он автоматически откроется снова.`
            : ''
        }
        confirmLabel="Удалить пожертвование"
        loading={deletingLoading}
        error={deleteError}
        onClose={() => setDeletingItem(null)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  )
}

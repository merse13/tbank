import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Check, Copy, Pencil, Search, Trash2, X } from 'lucide-react'
import { ApiError } from '@/shared/api'
import { formatDateTime, useToast } from '@/shared/lib'
import { EmptyState, ErrorBanner, Select } from '@/shared/ui'
import {
  ADOPTION_STATUSES,
  ADOPTION_STATUS_LABELS,
  ADOPTION_STATUS_STYLES,
  deleteAdminAdoptionRequest,
  getAdminAdoptionRequests,
  updateAdminAdoptionRequest,
  type AdminPetItem,
  type AdoptionRequestWithPet,
  type AdoptionStatus,
} from '@/entities/admin'
import { AdminAdoptionModal } from './AdminAdoptionModal'
import { AdminConfirmModal } from './AdminConfirmModal'

interface AdminAdoptionsTabProps {
  token: string
  pets: AdminPetItem[]
  statusFilter: AdoptionStatus | ''
  petIdFilter: string
  onStatusFilterChange: (status: AdoptionStatus | '') => void
  onPetIdFilterChange: (petId: string) => void
  onDataChanged: () => void
  onUnauthorized: () => void
}

export function AdminAdoptionsTab({
  token,
  pets,
  statusFilter,
  petIdFilter,
  onStatusFilterChange,
  onPetIdFilterChange,
  onDataChanged,
  onUnauthorized,
}: AdminAdoptionsTabProps) {
  const { showToast } = useToast()
  const [searchInput, setSearchInput] = useState('')
  const [searchQuery, setSearchQuery] = useState('')

  const [items, setItems] = useState<AdoptionRequestWithPet[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [updatingId, setUpdatingId] = useState<number | null>(null)
  const [copiedId, setCopiedId] = useState<number | null>(null)

  const [editingItem, setEditingItem] = useState<AdoptionRequestWithPet | null>(null)
  const [deletingItem, setDeletingItem] = useState<AdoptionRequestWithPet | null>(null)
  const [deletingLoading, setDeletingLoading] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  useEffect(() => {
    const timer = window.setTimeout(() => setSearchQuery(searchInput.trim()), 250)
    return () => window.clearTimeout(timer)
  }, [searchInput])

  const loadItems = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const data = await getAdminAdoptionRequests(token, {
        status: statusFilter,
        pet_id: petIdFilter ? Number(petIdFilter) : null,
        q: searchQuery,
      })
      setItems(data.items)
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized()
        return
      }
      setError(
        err instanceof ApiError
          ? err.message
          : 'Не удалось загрузить заявки на усыновление.',
      )
    } finally {
      setLoading(false)
    }
  }, [token, statusFilter, petIdFilter, searchQuery, onUnauthorized])

  useEffect(() => {
    void loadItems()
  }, [loadItems])

  const handleQuickStatus = async (
    item: AdoptionRequestWithPet,
    nextStatus: AdoptionStatus,
  ) => {
    if (nextStatus === item.status) return
    setUpdatingId(item.id)
    try {
      const { request } = await updateAdminAdoptionRequest(token, item.id, {
        status: nextStatus,
      })
      setItems((prev) => prev.map((it) => (it.id === request.id ? request : it)))
      showToast(
        `Статус заявки #${request.id}: «${ADOPTION_STATUS_LABELS[request.status]}»`,
      )
      onDataChanged()
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized()
        return
      }
      showToast(
        err instanceof ApiError ? err.message : 'Не удалось изменить статус.',
        'error',
      )
    } finally {
      setUpdatingId(null)
    }
  }

  const handleCopyContact = async (item: AdoptionRequestWithPet) => {
    try {
      await navigator.clipboard.writeText(item.contact)
      setCopiedId(item.id)
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === item.id ? null : prev))
      }, 2000)
    } catch {
      showToast('Не удалось скопировать контакт в буфер обмена.', 'error')
    }
  }

  const handleConfirmDelete = async () => {
    if (!deletingItem) return
    setDeletingLoading(true)
    setDeleteError(null)
    try {
      await deleteAdminAdoptionRequest(token, deletingItem.id)
      setItems((prev) => prev.filter((it) => it.id !== deletingItem.id))
      showToast(`Заявка #${deletingItem.id} удалена`)
      setDeletingItem(null)
      onDataChanged()
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized()
        return
      }
      setDeleteError(
        err instanceof ApiError ? err.message : 'Не удалось удалить заявку.',
      )
    } finally {
      setDeletingLoading(false)
    }
  }

  const hasFilters = Boolean(statusFilter || petIdFilter || searchInput.trim())

  return (
    <div className="space-y-4">
      <div className="space-y-3 rounded-2xl border border-[#E6E3DC] bg-white p-4">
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
              placeholder="Поиск по имени, контакту, заметке или питомцу..."
              className="min-h-[44px] w-full rounded-xl border border-[#D4D0C7] bg-white pr-9 pl-10 text-sm text-[#141517] focus:border-[#141517] focus:outline-none"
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

          <div className="flex shrink-0 items-center gap-1.5">
            <Select<AdoptionStatus | ''>
              id="adoption-status-filter"
              ariaLabel="Фильтр по статусу заявки"
              placeholder="Фильтр"
              value={statusFilter}
              onChange={onStatusFilterChange}
              menuAlign="right"
              compactOnMobile
              className={`w-[44px] sm:w-auto sm:min-w-[160px] ${
                statusFilter ? 'hidden sm:block' : ''
              }`}
              buttonClassName="min-h-[44px] justify-center px-0 font-medium sm:justify-between sm:px-3.5"
              options={ADOPTION_STATUSES.map((status) => ({
                value: status,
                label: ADOPTION_STATUS_LABELS[status],
              }))}
            />
            {statusFilter && (
              <button
                type="button"
                onClick={() => onStatusFilterChange('')}
                aria-label="Сбросить фильтр статуса"
                title="Сбросить фильтр статуса"
                className="flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-xl border border-[#141517] bg-white text-[#141517] transition-colors hover:bg-[#F3F2EE] sm:border-transparent sm:bg-transparent sm:text-[#5C6066] sm:hover:bg-[#ECEAE4] sm:hover:text-[#141517]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        <Select
          ariaLabel="Фильтр по питомцу"
          value={petIdFilter}
          onChange={onPetIdFilterChange}
          className="w-full sm:w-64"
          options={[
            { value: '', label: 'Все питомцы' },
            ...pets.map((p) => ({
              value: String(p.id),
              label: p.name,
            })),
          ]}
        />
      </div>

      {error && <ErrorBanner message={error} onRetry={loadItems} />}

      {loading ? (
        <div className="space-y-3">
          {Array.from({ length: 3 }).map((_, idx) => (
            <div
              key={idx}
              className="h-32 rounded-2xl border border-[#E6E3DC] bg-white p-5 animate-pulse"
            >
              <div className="h-4 w-48 rounded bg-[#ECEAE4]" />
              <div className="mt-3 h-3 w-full max-w-md rounded bg-[#F3F2EE]" />
              <div className="mt-4 h-9 w-40 rounded-xl bg-[#ECEAE4]" />
            </div>
          ))}
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          title="Заявок не найдено"
          description={
            hasFilters
              ? 'По выбранным фильтрам заявок нет. Попробуйте сбросить ограничения.'
              : 'Когда посетители нажмут «Забрать в семью» на странице питомца, заявки появятся здесь.'
          }
          action={
            hasFilters ? (
              <button
                type="button"
                onClick={() => {
                  onStatusFilterChange('')
                  onPetIdFilterChange('')
                  setSearchInput('')
                }}
                className="min-h-[42px] rounded-xl border border-[#D4D0C7] bg-white px-4 text-sm font-medium text-[#141517] hover:bg-[#F7F6F2]"
              >
                Сбросить фильтры
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-3">
          <p className="text-right text-xs text-[#5C6066] tabular-nums">
            Найдено: <strong className="font-semibold text-[#141517]">{items.length}</strong>
          </p>

          <ul className="space-y-3">
            {items.map((item) => {
              const style = ADOPTION_STATUS_STYLES[item.status]
              const isBusy = updatingId === item.id
              return (
                <li
                  key={item.id}
                  className="rounded-2xl border border-[#E6E3DC] bg-white p-4 sm:p-5"
                >
                  <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-start">
                    <div className="min-w-0 flex-1 space-y-2.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex items-center rounded-md px-2.5 py-1 text-xs font-semibold leading-none ${style.badge}`}
                        >
                          {ADOPTION_STATUS_LABELS[item.status]}
                        </span>
                        <span className="text-xs font-medium text-[#5C6066] tabular-nums">
                          #{item.id}
                        </span>
                        <span className="text-xs text-[#9CA3AF]" aria-hidden="true">
                          ·
                        </span>
                        <Link
                          to={`/pets/${item.pet_id}`}
                          className="text-xs font-semibold text-[#141517] underline decoration-[#D4D0C7] underline-offset-4 hover:decoration-[#141517]"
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

                      <div className="flex flex-wrap items-center gap-2.5">
                        <p className="text-base font-semibold text-[#141517]">
                          {item.applicant_name}
                        </p>
                        <button
                          type="button"
                          onClick={() => handleCopyContact(item)}
                          title="Скопировать контакт"
                          className="inline-flex min-h-[30px] items-center gap-1.5 rounded-lg border border-[#E6E3DC] bg-[#F7F6F2] px-2.5 text-xs font-medium text-[#141517] transition-colors hover:bg-[#ECEAE4]"
                        >
                          <span>{item.contact}</span>
                          {copiedId === item.id ? (
                            <Check
                              className="h-3.5 w-3.5 text-[#15803D]"
                              aria-hidden="true"
                            />
                          ) : (
                            <Copy
                              className="h-3.5 w-3.5 text-[#5C6066]"
                              aria-hidden="true"
                            />
                          )}
                        </button>
                      </div>

                      {item.message && (
                        <p className="text-sm leading-relaxed text-[#3F434A] whitespace-pre-wrap">
                          {item.message}
                        </p>
                      )}

                      {item.admin_note && (
                        <div className="rounded-xl border border-[#ECEAE4] bg-[#FAF9F6] px-3.5 py-2.5 text-xs leading-relaxed text-[#3F434A]">
                          <span className="font-semibold text-[#141517]">
                            Заметка:{' '}
                          </span>
                          <span className="whitespace-pre-wrap">{item.admin_note}</span>
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 lg:w-auto lg:shrink-0">
                      <div className={`w-36 ${isBusy ? 'pointer-events-none opacity-60' : ''}`}>
                        <Select<AdoptionStatus>
                          ariaLabel={`Статус заявки #${item.id}`}
                          value={item.status}
                          onChange={(next) => handleQuickStatus(item, next)}
                          buttonClassName="!min-h-[40px] !text-xs font-medium"
                          menuAlign="right"
                          options={ADOPTION_STATUSES.map((s) => ({
                            value: s,
                            label: ADOPTION_STATUS_LABELS[s],
                          }))}
                        />
                      </div>

                      <button
                        type="button"
                        onClick={() => setEditingItem(item)}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#D4D0C7] bg-white px-3 text-xs font-medium text-[#141517] transition-colors hover:bg-[#F7F6F2]"
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        Заметка
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setDeleteError(null)
                          setDeletingItem(item)
                        }}
                        aria-label={`Удалить заявку #${item.id}`}
                        className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[#E6E3DC] bg-white text-[#5C6066] transition-colors hover:border-[#F5C2C0] hover:bg-[#FDECEC] hover:text-[#B42318]"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </li>
              )
            })}
          </ul>
        </div>
      )}

      <AdminAdoptionModal
        open={editingItem !== null}
        token={token}
        item={editingItem}
        onClose={() => setEditingItem(null)}
        onUnauthorized={onUnauthorized}
        onSuccess={(updated) => {
          setItems((prev) =>
            prev.map((it) => (it.id === updated.id ? updated : it)),
          )
          showToast(`Заявка #${updated.id} обновлена`)
          onDataChanged()
        }}
      />

      <AdminConfirmModal
        open={deletingItem !== null}
        title={`Удалить заявку #${deletingItem?.id ?? ''}?`}
        description={
          deletingItem
            ? `Заявка от «${deletingItem.applicant_name}» (${deletingItem.pet_name}) будет удалена без возможности восстановления.`
            : ''
        }
        confirmLabel="Удалить заявку"
        loading={deletingLoading}
        error={deleteError}
        onClose={() => setDeletingItem(null)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  )
}

import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  CheckCircle2,
  Flame,
  HeartHandshake,
  Lock,
  Pencil,
  Plus,
  Search,
  Trash2,
  Unlock,
  X,
} from 'lucide-react'
import { ApiError } from '@/shared/api'
import { formatBYN, useToast } from '@/shared/lib'
import {
  EmptyState,
  ErrorBanner,
  ProgressBar,
  Select,
  StatusBadge,
} from '@/shared/ui'
import { SPECIES_LABELS, type PetStatus, type Species } from '@/entities/pet'
import {
  deleteAdminPet,
  updateAdminPet,
  type AdminPetItem,
} from '@/entities/admin'
import { AdminConfirmModal } from './AdminConfirmModal'

interface AdminPetsTabProps {
  token: string
  pets: AdminPetItem[]
  loading: boolean
  error: string | null
  onRetry: () => void
  onCreatePet: () => void
  onEditPet: (pet: AdminPetItem) => void
  onOpenPetAdoptions: (petId: number) => void
  onDataChanged: () => void
  onUnauthorized: () => void
}

export function AdminPetsTab({
  token,
  pets,
  loading,
  error,
  onRetry,
  onCreatePet,
  onEditPet,
  onOpenPetAdoptions,
  onDataChanged,
  onUnauthorized,
}: AdminPetsTabProps) {
  const { showToast } = useToast()

  const [searchInput, setSearchInput] = useState('')
  const [searchQuery, setSearchQuery] = useState('')
  const [speciesFilter, setSpeciesFilter] = useState<Species | ''>('')
  const [statusFilter, setStatusFilter] = useState<PetStatus | ''>('')
  const [urgentOnly, setUrgentOnly] = useState(false)

  const [busyId, setBusyId] = useState<number | null>(null)
  const [deletingPet, setDeletingPet] = useState<AdminPetItem | null>(null)
  const [deletingLoading, setDeletingLoading] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  useEffect(() => {
    const timer = window.setTimeout(
      () => setSearchQuery(searchInput.trim().toLocaleLowerCase('ru-RU')),
      200,
    )
    return () => window.clearTimeout(timer)
  }, [searchInput])

  const filteredPets = pets.filter((pet) => {
    if (speciesFilter && pet.species !== speciesFilter) return false
    if (statusFilter && pet.status !== statusFilter) return false
    if (urgentOnly && !pet.is_urgent) return false
    if (searchQuery) {
      const hay = `${pet.name} ${pet.shelter_name} ${pet.description}`.toLocaleLowerCase('ru-RU')
      if (!hay.includes(searchQuery)) return false
    }
    return true
  })

  const handleToggleUrgent = async (pet: AdminPetItem) => {
    setBusyId(pet.id)
    try {
      await updateAdminPet(token, pet.id, { is_urgent: !pet.is_urgent })
      showToast(
        !pet.is_urgent
          ? `«${pet.name}» отмечен как срочный сбор`
          : `Срочность для «${pet.name}» снята`,
      )
      onDataChanged()
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized()
        return
      }
      showToast(
        err instanceof ApiError ? err.message : 'Не удалось обновить карточку.',
        'error',
      )
    } finally {
      setBusyId(null)
    }
  }

  const handleToggleStatus = async (pet: AdminPetItem) => {
    const nextStatus: PetStatus = pet.status === 'open' ? 'closed' : 'open'
    setBusyId(pet.id)
    try {
      await updateAdminPet(token, pet.id, { status: nextStatus })
      showToast(
        nextStatus === 'closed'
          ? `Сбор для «${pet.name}» закрыт`
          : `Сбор для «${pet.name}» снова открыт`,
      )
      onDataChanged()
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized()
        return
      }
      showToast(
        err instanceof ApiError ? err.message : 'Не удалось обновить статус.',
        'error',
      )
    } finally {
      setBusyId(null)
    }
  }

  const handleConfirmDelete = async () => {
    if (!deletingPet) return
    setDeletingLoading(true)
    setDeleteError(null)
    try {
      await deleteAdminPet(token, deletingPet.id)
      showToast(`Карточка «${deletingPet.name}» удалена`)
      setDeletingPet(null)
      onDataChanged()
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized()
        return
      }
      if (err instanceof ApiError && err.code === 'CONFLICT') {
        setDeleteError(
          'Нельзя удалить питомца со связанными пожертвованиями или заявками — закройте сбор вместо удаления.',
        )
      } else {
        setDeleteError(
          err instanceof ApiError ? err.message : 'Не удалось удалить питомца.',
        )
      }
    } finally {
      setDeletingLoading(false)
    }
  }

  const hasFilters = Boolean(
    speciesFilter || statusFilter || urgentOnly || searchInput.trim(),
  )

  const deleteBlocked =
    deletingPet !== null &&
    (deletingPet.donations_count > 0 || deletingPet.adoption_requests_count > 0)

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
              placeholder="Поиск по кличке, приюту или описанию..."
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

          <button
            type="button"
            onClick={onCreatePet}
            aria-label="Добавить питомца"
            title="Добавить питомца"
            className="inline-flex h-[44px] w-[44px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#FFDD2D] text-sm font-semibold text-[#141517] transition-colors hover:bg-[#F5CF1B] sm:w-auto sm:px-4"
          >
            <Plus className="h-4 w-4 stroke-[2.25]" aria-hidden="true" />
            <span className="hidden sm:inline">Добавить питомца</span>
          </button>
        </div>

        <div className="flex flex-nowrap items-center gap-2">
          <Select<Species | ''>
            ariaLabel="Фильтр по виду"
            value={speciesFilter}
            onChange={setSpeciesFilter}
            className="min-w-0 flex-1 sm:w-36 sm:flex-none"
            buttonClassName="!min-h-[40px] !px-2.5 !text-xs font-medium whitespace-nowrap sm:!px-3.5"
            options={[
              { value: '', label: 'Виды' },
              { value: 'cat', label: 'Коты' },
              { value: 'dog', label: 'Собаки' },
              { value: 'other', label: 'Другие' },
            ]}
          />

          <Select<PetStatus | ''>
            ariaLabel="Фильтр по статусу"
            value={statusFilter}
            onChange={setStatusFilter}
            menuAlign="right"
            className="min-w-0 flex-1 sm:w-40 sm:flex-none"
            buttonClassName="!min-h-[40px] !px-2.5 !text-xs font-medium whitespace-nowrap sm:!px-3.5"
            options={[
              { value: '', label: 'Статус' },
              { value: 'open', label: 'Открытые' },
              { value: 'closed', label: 'Закрытые' },
            ]}
          />

          <button
            type="button"
            aria-pressed={urgentOnly}
            aria-label="Только срочные"
            title="Только срочные"
            onClick={() => setUrgentOnly((prev) => !prev)}
            className={`inline-flex h-[40px] w-[40px] shrink-0 items-center justify-center gap-1.5 rounded-xl border text-xs font-medium transition-colors sm:w-auto sm:px-3.5 ${
              urgentOnly
                ? 'border-[#C81E1E] bg-[#FDECEC] text-[#B42318]'
                : 'border-[#D4D0C7] bg-white text-[#141517] hover:bg-[#F7F6F2]'
            }`}
          >
            <Flame className="h-4 w-4 shrink-0 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
            <span className="hidden whitespace-nowrap sm:inline">Только срочные</span>
          </button>

          {hasFilters && (
            <button
              type="button"
              onClick={() => {
                setSpeciesFilter('')
                setStatusFilter('')
                setUrgentOnly(false)
                setSearchInput('')
              }}
              aria-label="Сбросить фильтры"
              title="Сбросить фильтры"
              className="hidden text-xs font-medium text-[#5C6066] underline decoration-[#D4D0C7] underline-offset-4 hover:text-[#141517] sm:ml-auto sm:inline"
            >
              Сбросить
            </button>
          )}
        </div>

        {hasFilters && (
          <div className="flex justify-end sm:hidden">
            <button
              type="button"
              onClick={() => {
                setSpeciesFilter('')
                setStatusFilter('')
                setUrgentOnly(false)
                setSearchInput('')
              }}
              className="text-xs font-medium text-[#5C6066] underline decoration-[#D4D0C7] underline-offset-4 hover:text-[#141517]"
            >
              Сбросить фильтры
            </button>
          </div>
        )}
      </div>

      {error && <ErrorBanner message={error} onRetry={onRetry} />}

      {loading ? (
        <div className="space-y-3">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div
              key={idx}
              className="h-24 rounded-2xl border border-[#E6E3DC] bg-white p-4 animate-pulse"
            />
          ))}
        </div>
      ) : filteredPets.length === 0 ? (
        <EmptyState
          title="Питомцы не найдены"
          description={
            hasFilters
              ? 'Попробуйте изменить параметры поиска или сбросить фильтры.'
              : 'Добавьте первого питомца, чтобы открыть сбор средств.'
          }
        />
      ) : (
        <div className="space-y-3">
          <p className="text-right text-xs text-[#5C6066] tabular-nums">
            Показано:{' '}
            <strong className="font-semibold text-[#141517]">
              {filteredPets.length}
            </strong>{' '}
            из {pets.length}
          </p>

          <ul className="divide-y divide-[#ECEAE4] overflow-hidden rounded-2xl border border-[#E6E3DC] bg-white">
            {filteredPets.map((pet) => {
              const isBusy = busyId === pet.id
              return (
                <li
                  key={pet.id}
                  className={`flex flex-col gap-4 p-4 transition-colors hover:bg-[#FAF9F6] lg:flex-row lg:items-center lg:gap-5 sm:p-5 ${
                    isBusy ? 'opacity-60' : ''
                  }`}
                >
                  <div className="flex min-w-0 flex-1 items-start gap-3.5">
                    <Link
                      to={`/pets/${pet.id}`}
                      className="h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-[#E6E3DC] bg-[#F3F2EE] sm:h-[72px] sm:w-[72px]"
                    >
                      <img
                        src={pet.photo_url}
                        alt={pet.name}
                        className="h-full w-full object-cover"
                      />
                    </Link>

                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          to={`/pets/${pet.id}`}
                          className="text-base font-semibold text-[#141517] hover:underline"
                        >
                          {pet.name}
                        </Link>
                        <StatusBadge
                          variant={pet.status === 'closed' ? 'closed' : 'open'}
                          label={pet.status === 'closed' ? 'Закрыт' : 'Открыт'}
                        />
                        {pet.is_urgent && (
                          <StatusBadge variant="urgent" label="Срочно" />
                        )}
                      </div>

                      <p className="text-xs text-[#5C6066]">
                        {SPECIES_LABELS[pet.species]} · {pet.age} · {pet.shelter_name}
                      </p>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#5C6066] tabular-nums">
                        <span>Донатов: {pet.donations_count}</span>
                        <span>Расходы: {formatBYN(pet.expenses_total)}</span>
                        <button
                          type="button"
                          onClick={() => onOpenPetAdoptions(pet.id)}
                          className="inline-flex items-center gap-1 font-medium text-[#141517] underline decoration-[#D4D0C7] underline-offset-4 hover:decoration-[#141517]"
                        >
                          <HeartHandshake className="h-3.5 w-3.5" aria-hidden="true" />
                          Заявок: {pet.adoption_requests_count}
                          {pet.adoption_new_count > 0 && (
                            <span className="ml-0.5 rounded-full bg-[#FFF5CC] px-1.5 py-0.5 text-[11px] font-semibold text-[#7A5400]">
                              +{pet.adoption_new_count}
                            </span>
                          )}
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="w-full lg:w-56 lg:shrink-0">
                    <ProgressBar
                      collected={pet.collected_amount}
                      goal={pet.goal_amount}
                      isClosed={pet.status === 'closed'}
                      isUrgent={pet.is_urgent}
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-2 lg:shrink-0 lg:justify-end">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleToggleUrgent(pet)}
                      title={pet.is_urgent ? 'Снять срочность' : 'Отметить срочным'}
                      className={`inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition-colors ${
                        pet.is_urgent
                          ? 'border-[#F5C2C0] bg-[#FDECEC] text-[#B42318] hover:bg-[#FADADA]'
                          : 'border-[#E6E3DC] bg-white text-[#5C6066] hover:bg-[#F3F2EE] hover:text-[#141517]'
                      }`}
                    >
                      <Flame className="h-3.5 w-3.5" aria-hidden="true" />
                      <span className="sm:hidden lg:inline">
                        {pet.is_urgent ? 'Снять' : 'Срочно'}
                      </span>
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleToggleStatus(pet)}
                      title={pet.status === 'open' ? 'Закрыть сбор' : 'Открыть сбор'}
                      className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#E6E3DC] bg-white px-3 text-xs font-medium text-[#141517] transition-colors hover:bg-[#F3F2EE]"
                    >
                      {pet.status === 'open' ? (
                        <>
                          <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Закрыть</span>
                        </>
                      ) : (
                        <>
                          <Unlock className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Открыть</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => onEditPet(pet)}
                      aria-label={`Редактировать «${pet.name}»`}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[#E6E3DC] bg-white text-[#141517] transition-colors hover:bg-[#F3F2EE]"
                    >
                      <Pencil className="h-4 w-4" aria-hidden="true" />
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setDeleteError(null)
                        setDeletingPet(pet)
                      }}
                      aria-label={`Удалить «${pet.name}»`}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[#E6E3DC] bg-white text-[#5C6066] transition-colors hover:border-[#F5C2C0] hover:bg-[#FDECEC] hover:text-[#B42318]"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </li>
              )
            })}
          </ul>
        </div>
      )}

      <AdminConfirmModal
        open={deletingPet !== null}
        title={
          deleteBlocked
            ? `Удаление «${deletingPet?.name ?? ''}» заблокировано`
            : `Удалить «${deletingPet?.name ?? ''}»?`
        }
        description={
          deletingPet && deleteBlocked ? (
            <div className="space-y-2">
              <p>
                У питомца уже есть связанные записи (пожертвований:{' '}
                <strong>{deletingPet.donations_count}</strong>, заявок:{' '}
                <strong>{deletingPet.adoption_requests_count}</strong>). Для
                сохранения честности истории сервер запрещает удаление.
              </p>
              <p className="inline-flex items-center gap-1.5 text-xs font-medium text-[#15803D]">
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                Используйте кнопку «Закрыть», чтобы убрать сбор из активных.
              </p>
            </div>
          ) : (
            <p>
              Карточка питомца будет удалена. Связанные расходы сохранятся в
              общем реестре без привязки к питомцу.
            </p>
          )
        }
        confirmLabel={deleteBlocked ? 'Недоступно' : 'Удалить питомца'}
        confirmDisabled={deleteBlocked}
        loading={deletingLoading}
        error={deleteError}
        onClose={() => setDeletingPet(null)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  )
}

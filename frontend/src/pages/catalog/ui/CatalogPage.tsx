import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpRight, Heart } from 'lucide-react'
import { ApiError } from '@/shared/api'
import { useToast } from '@/shared/lib'
import { EmptyState, ErrorBanner, PetCardSkeleton } from '@/shared/ui'
import {
  getPets,
  PetCard,
  type Pet,
  type PetStatus,
  type Species,
} from '@/entities/pet'
import { getSummary, type Summary } from '@/entities/summary'
import { DonateModal } from '@/features/donate-to-pet'
import { FinancialSummary } from '@/widgets/financial-summary'
import { PetCatalogFilters } from '@/widgets/pet-catalog-filters'

export function CatalogPage() {
  const { showToast } = useToast()

  const [pets, setPets] = useState<Pet[]>([])
  const [total, setTotal] = useState<number>(0)
  const [summary, setSummary] = useState<Summary | null>(null)

  const [species, setSpecies] = useState<Species | ''>('')
  const [status, setStatus] = useState<PetStatus | ''>('')
  const [urgentOnly, setUrgentOnly] = useState<boolean>(false)
  const [searchInput, setSearchInput] = useState<string>('')
  const [debouncedQ, setDebouncedQ] = useState<string>('')

  const [loadingPets, setLoadingPets] = useState<boolean>(true)
  const [loadingSummary, setLoadingSummary] = useState<boolean>(true)
  const [error, setError] = useState<string | null>(null)

  const [donateTarget, setDonateTarget] = useState<Pet | null>(null)

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQ(searchInput), 250)
    return () => window.clearTimeout(timer)
  }, [searchInput])

  const loadSummary = useCallback(async () => {
    setLoadingSummary(true)
    try {
      const data = await getSummary()
      setSummary(data)
    } catch {
      // Handled gracefully alongside pet error if server is down
    } finally {
      setLoadingSummary(false)
    }
  }, [])

  const loadPets = useCallback(async () => {
    setLoadingPets(true)
    setError(null)
    try {
      const data = await getPets({
        species,
        status,
        urgent: urgentOnly,
        q: debouncedQ,
      })
      setPets(data.items)
      setTotal(data.total)
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Не удалось загрузить каталог питомцев.',
      )
    } finally {
      setLoadingPets(false)
    }
  }, [species, status, urgentOnly, debouncedQ])

  useEffect(() => {
    void loadSummary()
  }, [loadSummary])

  useEffect(() => {
    void loadPets()
  }, [loadPets])

  const hasFilters = Boolean(
    species || status || urgentOnly || searchInput.trim(),
  )

  const resetFilters = () => {
    setSpecies('')
    setStatus('')
    setUrgentOnly(false)
    setSearchInput('')
    setDebouncedQ('')
  }

  const handleDonateSuccess = ({
    pet: updatedPet,
    summary: updatedSummary,
  }: {
    pet: Pet
    summary: Summary
  }) => {
    setSummary(updatedSummary)
    setPets((prev) =>
      prev.map((item) => (item.id === updatedPet.id ? updatedPet : item)),
    )
    showToast(
      updatedPet.status === 'closed'
        ? `Сбор для ${updatedPet.name} закрыт! Спасибо за поддержку.`
        : `Пожертвование для ${updatedPet.name} учтено.`,
    )
  }

  return (
    <div className="space-y-7">
      <section className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div className="max-w-2xl">
          <h1 className="ts-title text-2xl font-semibold tracking-[-0.025em] text-[#141517] sm:text-[34px] sm:leading-[1.15]">
            Адресная помощь питомцам приютов
          </h1>
          <p className="mt-2.5 text-sm leading-relaxed text-[#5C6066] sm:text-base">
            Выбирайте питомца, помогайте на лечение или корм и проверяйте каждый
            расход с чеками в открытом отчёте.
          </p>
        </div>

        <Link
          to="/reports"
          className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-xl border border-[#D4D0C7] bg-white px-4 py-2 text-sm font-medium text-[#141517] transition-colors hover:bg-[#FAF9F6]"
        >
          <span>Отчёты и чеки</span>
          <ArrowUpRight className="h-4 w-4 text-[#5C6066]" aria-hidden="true" />
        </Link>
      </section>

      <FinancialSummary summary={summary} loading={loadingSummary} />

      <PetCatalogFilters
        species={species}
        status={status}
        urgentOnly={urgentOnly}
        searchInput={searchInput}
        total={total}
        loading={loadingPets}
        hasFilters={hasFilters}
        onSpeciesChange={setSpecies}
        onStatusChange={setStatus}
        onUrgentChange={setUrgentOnly}
        onSearchChange={setSearchInput}
        onReset={resetFilters}
      />

      {error && (
        <ErrorBanner
          message={error}
          onRetry={() => {
            void loadPets()
            void loadSummary()
          }}
        />
      )}

      {loadingPets ? (
        <section
          aria-label="Загрузка каталога"
          className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3"
        >
          {Array.from({ length: 6 }).map((_, idx) => (
            <PetCardSkeleton key={idx} />
          ))}
        </section>
      ) : error && pets.length === 0 ? null : pets.length === 0 ? (
        <EmptyState
          title="Питомцы не найдены"
          description={
            hasFilters
              ? 'Попробуйте изменить параметры поиска или сбросить фильтры.'
              : 'В каталоге пока нет карточек. Добавьте первого питомца из приюта.'
          }
          action={
            hasFilters ? (
              <button
                type="button"
                onClick={resetFilters}
                className="min-h-[44px] rounded-xl bg-[#FFDD2D] px-5 py-2.5 text-sm font-semibold text-[#141517] transition-colors hover:bg-[#F5CF1B]"
              >
                Сбросить фильтры
              </button>
            ) : (
              <Link
                to="/add-pet"
                className="inline-flex min-h-[44px] items-center rounded-xl bg-[#FFDD2D] px-5 py-2.5 text-sm font-semibold text-[#141517] transition-colors hover:bg-[#F5CF1B]"
              >
                Добавить питомца
              </Link>
            )
          }
        />
      ) : (
        <section
          aria-label="Каталог питомцев"
          className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3"
        >
          {pets.map((pet) => (
            <PetCard
              key={pet.id}
              pet={pet}
              actionSlot={
                pet.status === 'open' ? (
                  <button
                    type="button"
                    onClick={() => setDonateTarget(pet)}
                    className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#FFDD2D] px-4 py-2.5 text-sm font-semibold text-[#141517] transition-colors hover:bg-[#F5CF1B]"
                  >
                    <Heart className="h-4 w-4" aria-hidden="true" />
                    Помочь
                  </button>
                ) : null
              }
            />
          ))}
        </section>
      )}

      <DonateModal
        pet={donateTarget}
        closeLabel="Вернуться в каталог"
        onClose={() => setDonateTarget(null)}
        onSuccess={handleDonateSuccess}
      />
    </div>
  )
}

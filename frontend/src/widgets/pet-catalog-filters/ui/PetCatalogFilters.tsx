import { Search, SlidersHorizontal, X } from 'lucide-react'
import { Select } from '@/shared/ui'
import type { PetStatus, Species } from '@/entities/pet'

interface PetCatalogFiltersProps {
  species: Species | ''
  status: PetStatus | ''
  urgentOnly: boolean
  searchInput: string
  total: number
  loading: boolean
  hasFilters: boolean
  onSpeciesChange: (value: Species | '') => void
  onStatusChange: (value: PetStatus | '') => void
  onUrgentChange: (value: boolean) => void
  onSearchChange: (value: string) => void
  onReset: () => void
}

const SPECIES_OPTIONS: { value: Species; label: string }[] = [
  { value: 'cat', label: 'Коты' },
  { value: 'dog', label: 'Собаки' },
  { value: 'other', label: 'Другие' },
]

const STATUS_OPTIONS: { value: PetStatus | ''; label: string }[] = [
  { value: '', label: 'Все сборы' },
  { value: 'open', label: 'Открытые' },
  { value: 'closed', label: 'Закрытые' },
]

export function PetCatalogFilters({
  species,
  status,
  urgentOnly,
  searchInput,
  total,
  loading,
  hasFilters,
  onSpeciesChange,
  onStatusChange,
  onUrgentChange,
  onSearchChange,
  onReset,
}: PetCatalogFiltersProps) {
  return (
    <section
      aria-label="Фильтры каталога"
      className="space-y-3 rounded-2xl border border-[#E6E3DC] bg-white p-4"
    >
      <div className="flex flex-nowrap items-center gap-2">
        <div className="relative min-w-0 flex-1">
          <Search
            className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#5C6066]"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchInput}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Поиск по кличке, приюту или истории..."
            aria-label="Поиск питомцев"
            className="min-h-[44px] w-full rounded-xl border border-[#D4D0C7] bg-white pr-9 pl-10 text-sm text-[#141517] placeholder:text-[#787C82] focus:border-[#141517] focus:outline-none"
          />
          {searchInput && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              aria-label="Очистить поиск"
              className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-lg p-1 text-[#5C6066] hover:bg-[#F3F2EE]"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <Select<Species | ''>
            id="pet-species-filter"
            ariaLabel="Вид животного"
            placeholder="Фильтр"
            value={species}
            onChange={onSpeciesChange}
            options={SPECIES_OPTIONS}
            menuAlign="right"
            compactOnMobile
            className={`w-[44px] sm:w-auto sm:min-w-[150px] ${
              species ? 'hidden sm:block' : ''
            }`}
            buttonClassName="min-h-[44px] justify-center px-0 font-medium sm:justify-between sm:px-3.5"
          />
          {species && (
            <button
              type="button"
              onClick={() => onSpeciesChange('')}
              aria-label="Сбросить фильтр вида"
              title="Сбросить фильтр вида"
              className="flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-xl border border-[#141517] bg-white text-[#141517] transition-colors hover:bg-[#F3F2EE] sm:border-transparent sm:bg-transparent sm:text-[#5C6066] sm:hover:bg-[#ECEAE4] sm:hover:text-[#141517]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#F0EFEA] pt-3">
        <div className="grid w-full min-w-0 grid-cols-2 items-center gap-2 sm:flex sm:w-auto sm:flex-nowrap">
          <Select<PetStatus | ''>
            ariaLabel="Статус сбора"
            value={status}
            onChange={onStatusChange}
            options={STATUS_OPTIONS}
            className="min-w-0 sm:min-w-[156px]"
            buttonClassName="min-h-[42px] px-2.5 text-[13px] font-medium whitespace-nowrap sm:px-3.5 sm:text-sm"
          />

          <label className="inline-flex min-h-[42px] min-w-0 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-[#D4D0C7] bg-white px-2.5 text-[13px] font-medium text-[#141517] select-none transition-colors hover:bg-[#F7F6F2] sm:justify-start sm:px-3.5 sm:text-sm">
            <input
              type="checkbox"
              checked={urgentOnly}
              onChange={(e) => onUrgentChange(e.target.checked)}
              className="h-4 w-4 shrink-0 accent-[#C81E1E]"
            />
            <span className="sm:hidden">Срочные</span>
            <span className="hidden sm:inline">Только срочные</span>
          </label>
        </div>

        <div className="flex items-center gap-3 text-xs text-[#5C6066]">
          {!loading && (
            <span className="inline-flex items-center gap-1.5 tabular-nums">
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
              Найдено: <strong className="font-semibold text-[#141517]">{total}</strong>
            </span>
          )}
          {hasFilters && (
            <button
              type="button"
              onClick={onReset}
              className="font-medium text-[#141517] underline decoration-[#D4D0C7] underline-offset-4 hover:decoration-[#141517]"
            >
              Сбросить
            </button>
          )}
        </div>
      </div>
    </section>
  )
}

import { Search, SlidersHorizontal, X } from 'lucide-react'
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

const SPECIES_OPTIONS: { value: Species | ''; label: string }[] = [
  { value: '', label: 'Все' },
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
      <div className="flex flex-col gap-3 md:flex-row md:items-center">
        <div className="relative flex-1">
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

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Статус сбора"
            value={status}
            onChange={(e) => onStatusChange(e.target.value as PetStatus | '')}
            className="min-h-[44px] rounded-xl border border-[#D4D0C7] bg-white px-3.5 text-sm font-medium text-[#141517] focus:border-[#141517] focus:outline-none"
          >
            {STATUS_OPTIONS.map((opt) => (
              <option key={opt.label} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl border border-[#D4D0C7] bg-white px-3.5 text-sm font-medium text-[#141517] select-none transition-colors hover:bg-[#F7F6F2]">
            <input
              type="checkbox"
              checked={urgentOnly}
              onChange={(e) => onUrgentChange(e.target.checked)}
              className="h-4 w-4 accent-[#C81E1E]"
            />
            Только срочные
          </label>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#F0EFEA] pt-3">
        <div
          role="group"
          aria-label="Вид животного"
          className="inline-flex flex-wrap gap-1 rounded-xl bg-[#F3F2EE] p-1"
        >
          {SPECIES_OPTIONS.map((opt) => {
            const active = species === opt.value
            return (
              <button
                key={opt.label}
                type="button"
                onClick={() => onSpeciesChange(opt.value)}
                className={`min-h-[36px] rounded-lg px-3.5 text-sm font-medium transition-colors ${
                  active
                    ? 'bg-white text-[#141517] shadow-xs'
                    : 'text-[#5C6066] hover:text-[#141517]'
                }`}
              >
                {opt.label}
              </button>
            )
          })}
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

import { useCallback, useEffect, useState } from 'react'
import { Download, Plus, X } from 'lucide-react'
import { ApiError } from '@/shared/api'
import { useToast } from '@/shared/lib'
import { EmptyState, ErrorBanner, Select } from '@/shared/ui'
import { getPets, type Pet } from '@/entities/pet'
import {
  DonationRow,
  getDonations,
  type DonationWithPet,
} from '@/entities/donation'
import {
  getExpenses,
  type ExpenseCategory,
  type ExpenseWithPet,
} from '@/entities/expense'
import { getExportCsvUrl, getSummary, type Summary } from '@/entities/summary'
import { AddExpenseModal } from '@/features/add-expense'
import { FinancialSummary } from '@/widgets/financial-summary'
import { ExpenseBreakdown } from '@/widgets/expense-breakdown'
import { ExpenseLedger } from '@/widgets/expense-ledger'

const EXPENSE_CATEGORY_FILTERS: { value: ExpenseCategory; label: string }[] = [
  { value: 'medical', label: 'Лечение' },
  { value: 'food', label: 'Корм' },
  { value: 'shelter', label: 'Передержка' },
  { value: 'sterilization', label: 'Стерилизация' },
  { value: 'other', label: 'Другое' },
]

export function ReportsPage() {
  const { showToast } = useToast()

  const [summary, setSummary] = useState<Summary | null>(null)
  const [expenses, setExpenses] = useState<ExpenseWithPet[]>([])
  const [donations, setDonations] = useState<DonationWithPet[]>([])
  const [pets, setPets] = useState<Pet[]>([])

  const [selectedCategory, setSelectedCategory] = useState<
    ExpenseCategory | ''
  >('')
  const [activeSection, setActiveSection] = useState<'expenses' | 'donations'>(
    'expenses',
  )
  const [addExpenseOpen, setAddExpenseOpen] = useState<boolean>(false)

  const [loadingMain, setLoadingMain] = useState<boolean>(true)
  const [loadingExpenses, setLoadingExpenses] = useState<boolean>(true)
  const [error, setError] = useState<string | null>(null)

  const loadOverview = useCallback(async () => {
    setLoadingMain(true)
    setError(null)
    try {
      const [summaryData, donationsData, petsData] = await Promise.all([
        getSummary(),
        getDonations(20),
        getPets(),
      ])
      setSummary(summaryData)
      setDonations(donationsData.items)
      setPets(petsData.items)
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Не удалось загрузить финансовый отчёт.',
      )
    } finally {
      setLoadingMain(false)
    }
  }, [])

  const loadExpenses = useCallback(async () => {
    setLoadingExpenses(true)
    try {
      const data = await getExpenses(selectedCategory)
      setExpenses(data.items)
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Не удалось загрузить реестр расходов.',
      )
    } finally {
      setLoadingExpenses(false)
    }
  }, [selectedCategory])

  useEffect(() => {
    void loadOverview()
  }, [loadOverview])

  useEffect(() => {
    void loadExpenses()
  }, [loadExpenses])

  const totalSpent = summary?.total_spent ?? 0
  const breakdown = summary?.expenses_by_category ?? []

  return (
    <div className="space-y-7">
      <section className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div className="max-w-2xl">
          <h1 className="ts-title text-2xl font-semibold tracking-[-0.025em] text-[#141517] sm:text-[34px] sm:leading-[1.15]">
            Отчёты и прозрачность
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-[#5C6066] sm:text-base">
            Все поступления, расходы и остаток считаются напрямую из базы данных
            в реальном времени.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <a
            href={getExportCsvUrl()}
            download="daylapu-report.csv"
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-[#D4D0C7] bg-white px-4 text-sm font-medium text-[#141517] transition-colors hover:bg-[#FAF9F6]"
          >
            <Download className="h-4 w-4 text-[#5C6066]" aria-hidden="true" />
            Экспорт CSV
          </a>
          <button
            type="button"
            onClick={() => setAddExpenseOpen(true)}
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[#FFDD2D] px-4 text-sm font-semibold text-[#141517] transition-colors hover:bg-[#F5CF1B]"
          >
            <Plus className="h-4 w-4 stroke-[2.25]" aria-hidden="true" />
            Добавить расход
          </button>
        </div>
      </section>

      {error && (
        <ErrorBanner
          message={error}
          onRetry={() => {
            void loadOverview()
            void loadExpenses()
          }}
        />
      )}

      <FinancialSummary summary={summary} loading={loadingMain} />

      <ExpenseBreakdown breakdown={breakdown} totalSpent={totalSpent} />

      <section className="space-y-4">
        <div className="flex flex-nowrap items-center justify-between gap-2">
          <div
            role="tablist"
            aria-label="Реестры операций"
            className="inline-flex shrink-0 rounded-xl bg-[#ECEAE4] p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeSection === 'expenses'}
              onClick={() => setActiveSection('expenses')}
              className={`min-h-[38px] whitespace-nowrap rounded-lg px-2.5 text-[13px] font-medium transition-colors sm:px-4 sm:text-sm ${
                activeSection === 'expenses'
                  ? 'bg-white text-[#141517] shadow-xs'
                  : 'text-[#5C6066] hover:text-[#141517]'
              }`}
            >
              Расходы ({expenses.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeSection === 'donations'}
              onClick={() => setActiveSection('donations')}
              className={`min-h-[38px] whitespace-nowrap rounded-lg px-2.5 text-[13px] font-medium transition-colors sm:px-4 sm:text-sm ${
                activeSection === 'donations'
                  ? 'bg-white text-[#141517] shadow-xs'
                  : 'text-[#5C6066] hover:text-[#141517]'
              }`}
            >
              <span className="sm:hidden">Донаты</span>
              <span className="hidden sm:inline">Пожертвования</span> (
              {donations.length})
            </button>
          </div>

          {activeSection === 'expenses' && (
            <div className="flex shrink-0 items-center justify-end gap-1.5">
              <Select<ExpenseCategory | ''>
                id="expense-category-filter"
                ariaLabel="Фильтр расходов по категориям"
                placeholder="Фильтр"
                value={selectedCategory}
                onChange={setSelectedCategory}
                options={EXPENSE_CATEGORY_FILTERS}
                menuAlign="right"
                compactOnMobile
                className={`w-[42px] sm:w-auto sm:min-w-[172px] ${
                  selectedCategory ? 'hidden sm:block' : ''
                }`}
                buttonClassName="min-h-[42px] justify-center px-0 font-medium sm:justify-between sm:px-3.5"
              />
              {selectedCategory && (
                <button
                  type="button"
                  onClick={() => setSelectedCategory('')}
                  aria-label="Сбросить фильтр"
                  title="Сбросить фильтр"
                  className="flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-xl border border-[#141517] bg-white text-[#141517] transition-colors hover:bg-[#F3F2EE] sm:border-transparent sm:bg-transparent sm:text-[#5C6066] sm:hover:bg-[#ECEAE4] sm:hover:text-[#141517]"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
            </div>
          )}
        </div>

        {activeSection === 'expenses' ? (
          <ExpenseLedger
            expenses={expenses}
            loading={loadingExpenses}
          />
        ) : donations.length === 0 ? (
          <EmptyState
            title="Пожертвований пока нет"
            description="Новые переводы появятся здесь сразу после отправки."
          />
        ) : (
          <ul className="divide-y divide-[#ECEAE4] overflow-hidden rounded-2xl border border-[#E6E3DC] bg-white">
            {donations.map((d) => (
              <DonationRow key={d.id} donation={d} petName={d.pet_name} />
            ))}
          </ul>
        )}
      </section>

      <AddExpenseModal
        open={addExpenseOpen}
        pets={pets}
        onClose={() => setAddExpenseOpen(false)}
        onSuccess={({ expense, summary: updatedSummary }) => {
          setSummary(updatedSummary)
          if (!selectedCategory || selectedCategory === expense.category) {
            setExpenses((prev) => [expense, ...prev])
          } else {
            void loadExpenses()
          }
          showToast(`Расход «${expense.title}» добавлен в отчёт.`)
        }}
      />
    </div>
  )
}

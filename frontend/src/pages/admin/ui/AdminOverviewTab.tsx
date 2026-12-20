import {
  ArrowRight,
  Download,
  HeartHandshake,
  PawPrint,
  Plus,
  ReceiptText,
} from 'lucide-react'
import { getExportCsvUrl } from '@/entities/summary'
import { ErrorBanner } from '@/shared/ui'
import { FinancialSummary } from '@/widgets/financial-summary'
import { ExpenseBreakdown } from '@/widgets/expense-breakdown'
import {
  ADOPTION_STATUSES,
  ADOPTION_STATUS_LABELS,
  ADOPTION_STATUS_STYLES,
  type AdminOverview,
  type AdoptionStatus,
} from '@/entities/admin'

interface AdminOverviewTabProps {
  overview: AdminOverview | null
  loading: boolean
  error: string | null
  onRetry: () => void
  onNavigateAdoptions: (status?: AdoptionStatus) => void
  onNavigatePets: () => void
  onNavigateExpenses: () => void
  onAddPet: () => void
  onAddExpense: () => void
}

export function AdminOverviewTab({
  overview,
  loading,
  error,
  onRetry,
  onNavigateAdoptions,
  onNavigatePets,
  onNavigateExpenses,
  onAddPet,
  onAddExpense,
}: AdminOverviewTabProps) {
  return (
    <div className="space-y-6">
      {error && <ErrorBanner message={error} onRetry={onRetry} />}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold tracking-[-0.02em] text-[#141517]">
            Операционная сводка
          </h2>
          <p className="mt-0.5 text-sm text-[#5C6066]">
            Живые показатели из SQLite: финансы, сборы и очередь заявок.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onAddPet}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#FFDD2D] px-3.5 text-sm font-semibold text-[#141517] transition-colors hover:bg-[#F5CF1B]"
          >
            <Plus className="h-4 w-4 stroke-[2.25]" aria-hidden="true" />
            Питомец
          </button>
          <button
            type="button"
            onClick={onAddExpense}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#D4D0C7] bg-white px-3.5 text-sm font-medium text-[#141517] transition-colors hover:bg-[#F7F6F2]"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Расход
          </button>
          <a
            href={getExportCsvUrl()}
            download="daylapu-report.csv"
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#D4D0C7] bg-white px-3.5 text-sm font-medium text-[#141517] transition-colors hover:bg-[#F7F6F2]"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            CSV
          </a>
        </div>
      </div>

      <FinancialSummary summary={overview?.summary ?? null} loading={loading} />

      {overview && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <button
            type="button"
            onClick={onNavigatePets}
            className="group flex flex-col justify-between rounded-2xl border border-[#E6E3DC] bg-white p-5 text-left transition-colors hover:border-[#141517]/30"
          >
            <div className="flex items-start justify-between gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#F3F2EE] text-[#141517]">
                <PawPrint className="h-5 w-5" aria-hidden="true" />
              </span>
              <ArrowRight
                className="h-4 w-4 text-[#9CA3AF] transition-transform group-hover:translate-x-0.5 group-hover:text-[#141517]"
                aria-hidden="true"
              />
            </div>
            <div className="mt-4">
              <p className="text-xs font-medium text-[#5C6066]">Открытые сборы</p>
              <p className="mt-1 text-2xl font-semibold tracking-[-0.02em] text-[#141517] tabular-nums">
                {overview.pets_open}
              </p>
              <p className="mt-1 text-xs text-[#5C6066] tabular-nums">
                Срочных открытых:{' '}
                <strong
                  className={
                    overview.pets_urgent_open > 0
                      ? 'font-semibold text-[#C81E1E]'
                      : 'font-medium text-[#141517]'
                  }
                >
                  {overview.pets_urgent_open}
                </strong>
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigateAdoptions(overview.adoption_requests_by_status.new > 0 ? 'new' : undefined)}
            className="group flex flex-col justify-between rounded-2xl border border-[#E6E3DC] bg-white p-5 text-left transition-colors hover:border-[#141517]/30"
          >
            <div className="flex items-start justify-between gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#FFF5CC] text-[#7A5400]">
                <HeartHandshake className="h-5 w-5" aria-hidden="true" />
              </span>
              <ArrowRight
                className="h-4 w-4 text-[#9CA3AF] transition-transform group-hover:translate-x-0.5 group-hover:text-[#141517]"
                aria-hidden="true"
              />
            </div>
            <div className="mt-4">
              <p className="text-xs font-medium text-[#5C6066]">
                Заявки на усыновление
              </p>
              <p className="mt-1 text-2xl font-semibold tracking-[-0.02em] text-[#141517] tabular-nums">
                {overview.adoption_requests_total}
              </p>
              <p className="mt-1 text-xs text-[#5C6066] tabular-nums">
                Новых ожидают разбора:{' '}
                <strong
                  className={
                    overview.adoption_requests_by_status.new > 0
                      ? 'font-semibold text-[#B45309]'
                      : 'font-medium text-[#141517]'
                  }
                >
                  {overview.adoption_requests_by_status.new}
                </strong>
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={onNavigateExpenses}
            className="group flex flex-col justify-between rounded-2xl border border-[#E6E3DC] bg-white p-5 text-left transition-colors hover:border-[#141517]/30"
          >
            <div className="flex items-start justify-between gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#F3F2EE] text-[#141517]">
                <ReceiptText className="h-5 w-5" aria-hidden="true" />
              </span>
              <ArrowRight
                className="h-4 w-4 text-[#9CA3AF] transition-transform group-hover:translate-x-0.5 group-hover:text-[#141517]"
                aria-hidden="true"
              />
            </div>
            <div className="mt-4">
              <p className="text-xs font-medium text-[#5C6066]">
                Записей в реестре расходов
              </p>
              <p className="mt-1 text-2xl font-semibold tracking-[-0.02em] text-[#141517] tabular-nums">
                {overview.expenses_count}
              </p>
              <p className="mt-1 text-xs text-[#5C6066]">
                Редактирование сумм, чеков и привязок
              </p>
            </div>
          </button>
        </div>
      )}

      {overview && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <section
            aria-label="Очередь заявок по статусам"
            className="rounded-2xl border border-[#E6E3DC] bg-white p-5 sm:p-6"
          >
            <div className="flex items-baseline justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-lg font-semibold tracking-[-0.015em] text-[#141517]">
                  Воронка заявок
                </h3>
                <p className="mt-0.5 text-xs text-[#5C6066]">
                  Нажмите на статус, чтобы сразу открыть нужную выборку
                </p>
              </div>
              <span className="shrink-0 whitespace-nowrap text-sm font-semibold text-[#141517] tabular-nums">
                Всего: {overview.adoption_requests_total}
              </span>
            </div>

            <div className="mt-5 grid grid-cols-2 gap-3">
              {ADOPTION_STATUSES.map((status) => {
                const count = overview.adoption_requests_by_status[status]
                const style = ADOPTION_STATUS_STYLES[status]
                return (
                  <button
                    key={status}
                    type="button"
                    onClick={() => onNavigateAdoptions(status)}
                    className="flex flex-col items-start rounded-xl border border-[#E6E3DC] bg-[#FAF9F6] p-4 text-left transition-colors hover:border-[#141517]/30 hover:bg-white"
                  >
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-xs font-medium ${style.badge}`}
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${style.dot}`}
                        aria-hidden="true"
                      />
                      {ADOPTION_STATUS_LABELS[status]}
                    </span>
                    <span className="mt-3 text-2xl font-semibold tracking-[-0.02em] text-[#141517] tabular-nums">
                      {count}
                    </span>
                  </button>
                )
              })}
            </div>
          </section>

          <ExpenseBreakdown
            breakdown={overview.summary.expenses_by_category}
            totalSpent={overview.summary.total_spent}
          />
        </div>
      )}
    </div>
  )
}

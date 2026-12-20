import { formatBYN } from '@/shared/lib'
import { CATEGORY_COLORS, CATEGORY_LABELS } from '@/entities/expense'
import type { CategoryBreakdown } from '@/entities/summary'

interface ExpenseBreakdownProps {
  breakdown: CategoryBreakdown[]
  totalSpent: number
}

export function ExpenseBreakdown({
  breakdown,
  totalSpent,
}: ExpenseBreakdownProps) {
  return (
    <section
      aria-label="Структура расходов по категориям"
      className="rounded-2xl border border-[#E6E3DC] bg-white p-5 sm:p-6"
    >
      <div className="flex items-baseline justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold tracking-[-0.015em] text-[#141517]">
            Структура расходов
          </h2>
          <p className="mt-0.5 text-xs text-[#5C6066]">
            Доли рассчитываются автоматически от суммы всех внесённых расходов
          </p>
        </div>
        <span className="shrink-0 whitespace-nowrap text-sm font-semibold text-[#141517] tabular-nums">
          Итого: {formatBYN(totalSpent)}
        </span>
      </div>

      {breakdown.length === 0 || totalSpent <= 0 ? (
        <p className="mt-4 text-sm text-[#5C6066]">
          Пока нет данных о расходах по категориям.
        </p>
      ) : (
        <div className="mt-5 space-y-5">
          <div
            className="flex h-3 w-full overflow-hidden rounded-full bg-[#ECEAE4]"
            aria-hidden="true"
          >
            {breakdown.map((item) => {
              const share = (item.amount / totalSpent) * 100
              if (share <= 0) return null
              return (
                <div
                  key={item.category}
                  style={{
                    width: `${share}%`,
                    backgroundColor: CATEGORY_COLORS[item.category],
                  }}
                  className="h-full border-r border-white/60 last:border-r-0"
                  title={`${CATEGORY_LABELS[item.category]}: ${formatBYN(item.amount)}`}
                />
              )
            })}
          </div>

          <ul className="divide-y divide-[#F0EFEA]">
            {breakdown.map((item) => {
              const share =
                totalSpent > 0
                  ? Math.round((item.amount / totalSpent) * 100)
                  : 0
              return (
                <li
                  key={item.category}
                  className="flex items-center justify-between gap-2.5 py-2.5 text-sm first:pt-0 last:pb-0 tabular-nums sm:gap-4"
                >
                  <span className="flex min-w-0 items-center gap-2.5 font-medium text-[#141517]">
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: CATEGORY_COLORS[item.category] }}
                      aria-hidden="true"
                    />
                    <span className="truncate">{CATEGORY_LABELS[item.category]}</span>
                  </span>
                  <span className="flex shrink-0 items-baseline gap-2 whitespace-nowrap sm:gap-3">
                    <strong className="font-semibold text-[#141517]">
                      {formatBYN(item.amount)}
                    </strong>
                    <span className="w-9 text-right text-xs text-[#5C6066] sm:w-10">
                      {share}%
                    </span>
                  </span>
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </section>
  )
}

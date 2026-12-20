import { formatBYN, pluralize } from '@/shared/lib'
import type { Summary } from '@/entities/summary'

interface FinancialSummaryProps {
  summary: Summary | null
  loading: boolean
}

export function FinancialSummary({ summary, loading }: FinancialSummaryProps) {
  if (loading && !summary) {
    return (
      <section
        aria-label="Финансовые показатели фонда"
        className="grid grid-cols-2 divide-y divide-[#ECEAE4] overflow-hidden rounded-2xl border border-[#E6E3DC] bg-white animate-pulse lg:grid-cols-4 lg:divide-x lg:divide-y-0"
      >
        {Array.from({ length: 4 }).map((_, idx) => (
          <div key={idx} className="p-4 sm:p-5">
            <div className="h-3.5 w-24 rounded bg-[#ECEAE4]" />
            <div className="mt-3 h-7 w-32 rounded bg-[#ECEAE4]" />
            <div className="mt-2 h-3 w-28 rounded bg-[#F3F2EE]" />
          </div>
        ))}
      </section>
    )
  }

  if (!summary) return null

  const donationsLabel = pluralize(
    summary.donations_count,
    'пожертвование',
    'пожертвования',
    'пожертвований',
  )

  const metrics = [
    {
      label: 'Собрано всего',
      value: formatBYN(summary.total_collected),
      sub: `${summary.donations_count} ${donationsLabel}`,
      tone: 'text-[#141517]',
    },
    {
      label: 'Потрачено на помощь',
      value: formatBYN(summary.total_spent),
      sub: 'Подтверждено в реестре',
      tone: 'text-[#141517]',
    },
    {
      label: 'Остаток в фонде',
      value: formatBYN(summary.balance),
      sub: 'Доступно для приютов',
      tone: summary.balance >= 0 ? 'text-[#15803D]' : 'text-[#C81E1E]',
    },
    {
      label: 'Сборов закрыто',
      value: `${summary.pets_closed} из ${summary.pets_total}`,
      sub: 'Питомцев на платформе',
      tone: 'text-[#141517]',
    },
  ]

  return (
    <section
      aria-label="Финансовые показатели фонда"
      className="overflow-hidden rounded-2xl border border-[#E6E3DC] bg-white"
    >
      <dl className="grid grid-cols-2 lg:grid-cols-4">
        {metrics.map((metric, idx) => (
          <div
            key={metric.label}
            className={`p-4 sm:px-6 sm:py-5 ${
              idx >= 2 ? 'border-t border-[#ECEAE4] lg:border-t-0' : ''
            } ${idx % 2 === 1 ? 'border-l border-[#ECEAE4]' : ''} ${
              idx > 0 ? 'lg:border-l lg:border-[#ECEAE4]' : ''
            }`}
          >
            <dt className="text-xs font-medium text-[#5C6066] sm:text-[13px]">
              {metric.label}
            </dt>
            <dd
              className={`mt-1.5 text-xl font-semibold tracking-[-0.02em] tabular-nums sm:text-2xl ${metric.tone}`}
            >
              {metric.value}
            </dd>
            <p className="mt-1 text-xs text-[#5C6066]">{metric.sub}</p>
          </div>
        ))}
      </dl>
    </section>
  )
}

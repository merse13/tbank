import { calcProgress, formatBYN } from '@/shared/lib'

interface ProgressBarProps {
  collected: number
  goal: number
  isClosed?: boolean
  isUrgent?: boolean
  size?: 'sm' | 'md'
  showRemaining?: boolean
}

export function ProgressBar({
  collected,
  goal,
  isClosed = false,
  isUrgent = false,
  size = 'sm',
  showRemaining = false,
}: ProgressBarProps) {
  const percent = calcProgress(collected, goal)
  const remaining = Math.max(0, goal - collected)
  const heightClass = size === 'md' ? 'h-2.5' : 'h-1.5'

  const barColor =
    isClosed || percent >= 70
      ? 'bg-[#16A34A]'
      : percent >= 35
        ? 'bg-[#F59E0B]'
        : isUrgent
          ? 'bg-[#EF4444]'
          : 'bg-[#141517]'

  const percentColor =
    isClosed || percent >= 70
      ? 'text-[#15803D]'
      : percent >= 35
        ? 'text-[#B45309]'
        : isUrgent
          ? 'text-[#C81E1E]'
          : 'text-[#5C6066]'

  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between gap-2 text-sm tabular-nums">
        <div className="min-w-0">
          <span className="font-semibold text-[#141517]">
            {formatBYN(collected)}
          </span>
          <span className="text-[#5C6066]"> / {formatBYN(goal)}</span>
        </div>
        <span className={`shrink-0 text-xs font-semibold ${percentColor}`}>
          {percent}%
        </span>
      </div>

      <div
        className={`w-full overflow-hidden rounded-full bg-[#ECEAE4] ${heightClass}`}
        role="progressbar"
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div
          className={`h-full rounded-full transition-[width] duration-300 ${barColor}`}
          style={{ width: `${percent}%` }}
        />
      </div>

      {showRemaining && (
        <p className="text-xs text-[#5C6066] tabular-nums">
          {isClosed || remaining === 0
            ? 'Цель сбора достигнута'
            : `Осталось собрать ${formatBYN(remaining)}`}
        </p>
      )}
    </div>
  )
}

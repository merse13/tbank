import { AlertTriangle, RotateCcw } from 'lucide-react'
import type { ReactNode } from 'react'

export function ErrorBanner({
  message,
  onRetry,
  retryLabel = 'Повторить загрузку',
}: {
  message: string
  onRetry?: () => void
  retryLabel?: string
}) {
  return (
    <div
      role="alert"
      className="flex flex-col gap-3 rounded-2xl border border-[#FECACA] bg-[#FEF2F2] p-4 text-sm text-[#991B1B] sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="flex items-start gap-2.5">
        <AlertTriangle
          className="mt-0.5 h-5 w-5 shrink-0 text-[#C81E1E]"
          aria-hidden="true"
        />
        <p className="leading-snug">{message}</p>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1.5 rounded-xl border border-[#FCA5A5] bg-white px-4 py-2 text-sm font-medium text-[#991B1B] transition-colors hover:bg-[#FEF2F2]"
        >
          <RotateCcw className="h-4 w-4" aria-hidden="true" />
          {retryLabel}
        </button>
      )}
    </div>
  )
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string
  description: string
  action?: ReactNode
}) {
  return (
    <div className="rounded-2xl border border-[#E6E3DC] bg-white px-6 py-12 text-center">
      <h3 className="text-base font-semibold text-[#141517] sm:text-lg">
        {title}
      </h3>
      <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-[#5C6066]">
        {description}
      </p>
      {action && <div className="mt-5 flex justify-center">{action}</div>}
    </div>
  )
}

export function PetCardSkeleton() {
  return (
    <div className="overflow-hidden rounded-2xl border border-[#E6E3DC] bg-white animate-pulse">
      <div className="aspect-[4/3] w-full bg-[#ECEAE4]" />
      <div className="space-y-3 p-5">
        <div className="h-5 w-2/3 rounded bg-[#ECEAE4]" />
        <div className="h-3.5 w-1/2 rounded bg-[#F3F2EE]" />
        <div className="h-9 w-full rounded bg-[#F3F2EE]" />
        <div className="h-1.5 w-full rounded-full bg-[#ECEAE4]" />
        <div className="h-11 w-full rounded-xl bg-[#ECEAE4]" />
      </div>
    </div>
  )
}

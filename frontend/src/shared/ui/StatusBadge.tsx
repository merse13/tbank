interface StatusBadgeProps {
  variant: 'urgent' | 'closed' | 'open' | 'neutral'
  label: string
}

const STYLES: Record<StatusBadgeProps['variant'], string> = {
  urgent: 'bg-[#FEF2F2] text-[#B91C1C] ring-1 ring-inset ring-[#FECACA]',
  closed: 'bg-[#F0FDF4] text-[#15803D] ring-1 ring-inset ring-[#BBF7D0]',
  open: 'bg-[#F3F2EE] text-[#141517] ring-1 ring-inset ring-[#E6E3DC]',
  neutral: 'bg-white/95 text-[#141517] ring-1 ring-inset ring-[#E6E3DC]',
}

export function StatusBadge({ variant, label }: StatusBadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium leading-none ${STYLES[variant]}`}
    >
      {variant === 'urgent' && (
        <span className="h-1.5 w-1.5 rounded-full bg-[#C81E1E]" aria-hidden="true" />
      )}
      {variant === 'closed' && (
        <span className="h-1.5 w-1.5 rounded-full bg-[#15803D]" aria-hidden="true" />
      )}
      {label}
    </span>
  )
}

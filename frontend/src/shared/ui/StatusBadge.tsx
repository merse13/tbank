interface StatusBadgeProps {
  variant: 'urgent' | 'closed' | 'open' | 'neutral'
  label: string
}

const STYLES: Record<StatusBadgeProps['variant'], string> = {
  urgent: 'bg-[#FDECEC] text-[#B42318]',
  closed: 'bg-[#EAF6EE] text-[#15803D]',
  open: 'bg-[#F3F2EE] text-[#141517]',
  neutral: 'bg-white/95 text-[#141517]',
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

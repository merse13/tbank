interface StatusBadgeProps {
  variant: 'urgent' | 'closed' | 'open' | 'neutral'
  label: string
}

const STYLES: Record<StatusBadgeProps['variant'], string> = {
  urgent: 'bg-[#EF4444] text-white',
  closed: 'bg-[#EAF6EE] text-[#15803D]',
  open: 'bg-[#F3F2EE] text-[#141517]',
  neutral: 'bg-white/95 text-[#141517]',
}

export function StatusBadge({ variant, label }: StatusBadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs leading-none ${
        variant === 'urgent' ? 'font-semibold' : 'font-medium'
      } ${STYLES[variant]}`}
    >
      {variant === 'closed' && (
        <span className="h-1.5 w-1.5 rounded-full bg-[#15803D]" aria-hidden="true" />
      )}
      {label}
    </span>
  )
}

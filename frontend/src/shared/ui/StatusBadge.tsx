interface StatusBadgeProps {
  variant: 'urgent' | 'closed' | 'open' | 'neutral'
  label: string
}

const STYLES: Record<StatusBadgeProps['variant'], string> = {
  urgent: 'bg-[#EF4444] text-white',
  closed: 'bg-[#16A34A] text-white',
  open: 'bg-[#F3F2EE] text-[#141517]',
  neutral: 'bg-white/95 text-[#141517]',
}

export function StatusBadge({ variant, label }: StatusBadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs leading-none ${
        variant === 'urgent' || variant === 'closed'
          ? 'font-semibold'
          : 'font-medium'
      } ${STYLES[variant]}`}
    >
      {label}
    </span>
  )
}

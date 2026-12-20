const numberFmt = new Intl.NumberFormat('ru-BY')

export const CURRENCY =
  ((import.meta.env.VITE_CURRENCY as string | undefined) || 'BYN').trim() || 'BYN'

export function formatBYN(amount: number): string {
  return `${numberFmt.format(Math.round(amount))} ${CURRENCY}`
}

export function formatDate(iso: string): string {
  if (!iso) return ''
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return new Intl.DateTimeFormat('ru-RU', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date)
}

export function formatDateTime(iso: string): string {
  if (!iso) return ''
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return new Intl.DateTimeFormat('ru-RU', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date)
}

export function calcProgress(collected: number, goal: number): number {
  if (goal <= 0) return 0
  return Math.min(100, Math.round((collected / goal) * 100))
}

export function todayISO(): string {
  const now = new Date()
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function pluralize(
  count: number,
  one: string,
  few: string,
  many: string,
): string {
  const mod10 = count % 10
  const mod100 = count % 100
  if (mod10 === 1 && mod100 !== 11) return one
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few
  return many
}

export function formatAge(age: string): string {
  const trimmed = age.trim()
  if (!trimmed) return ''
  if (/^\d+$/.test(trimmed)) {
    const n = Number(trimmed)
    return `${n} ${pluralize(n, 'год', 'года', 'лет')}`
  }
  if (/^\d+[.,]\d+$/.test(trimmed)) {
    return `${trimmed} года`
  }
  return trimmed
}

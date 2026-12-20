export type ExpenseCategory =
  | 'food'
  | 'medical'
  | 'shelter'
  | 'sterilization'
  | 'other'

export interface Expense {
  id: number
  pet_id: number | null
  category: ExpenseCategory
  title: string
  amount: number
  receipt_url: string
  spent_at: string
  created_at: string
}

export interface ExpenseWithPet extends Expense {
  pet_name?: string
}

export interface CreateExpenseInput {
  pet_id: number | null
  category: ExpenseCategory
  title: string
  amount: number
  receipt_url: string
  spent_at: string
}

export const CATEGORY_LABELS: Record<ExpenseCategory, string> = {
  medical: 'Лечение',
  food: 'Корм',
  shelter: 'Передержка',
  sterilization: 'Стерилизация',
  other: 'Другое',
}

export const CATEGORY_COLORS: Record<ExpenseCategory, string> = {
  medical: '#141517',
  food: '#15803D',
  shelter: '#B45309',
  sterilization: '#1D4ED8',
  other: '#6B7280',
}

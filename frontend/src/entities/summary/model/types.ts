import type { ExpenseCategory } from '@/entities/expense'

export interface CategoryBreakdown {
  category: ExpenseCategory
  amount: number
}

export interface Summary {
  total_collected: number
  total_spent: number
  balance: number
  donations_count: number
  pets_total: number
  pets_closed: number
  expenses_by_category: CategoryBreakdown[]
}

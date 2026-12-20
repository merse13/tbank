import { request } from '@/shared/api'
import type { CreateExpenseInput, ExpenseWithPet } from '@/entities/expense'
import type { Summary } from '@/entities/summary'

export interface CreateExpenseResult {
  expense: ExpenseWithPet
  summary: Summary
}

export async function createExpense(
  input: CreateExpenseInput,
): Promise<CreateExpenseResult> {
  return request<CreateExpenseResult>('/api/expenses', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  })
}

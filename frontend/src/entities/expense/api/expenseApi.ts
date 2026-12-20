import { request } from '@/shared/api'
import type { ExpenseCategory, ExpenseWithPet } from '../model/types'

export async function getExpenses(
  category?: ExpenseCategory | '',
  petId?: number,
): Promise<{ items: ExpenseWithPet[] }> {
  const params = new URLSearchParams()
  if (category) params.set('category', category)
  if (petId) params.set('pet_id', String(petId))
  const query = params.toString()
  const data = await request<{ items?: ExpenseWithPet[] }>(
    `/api/expenses${query ? `?${query}` : ''}`,
  )
  return { items: data.items ?? [] }
}

import { request } from '@/shared/api'
import type { DonationWithPet } from '../model/types'

export async function getDonations(
  limit = 20,
  petId?: number,
): Promise<{ items: DonationWithPet[] }> {
  const params = new URLSearchParams({ limit: String(limit) })
  if (petId) params.set('pet_id', String(petId))
  const data = await request<{ items?: DonationWithPet[] }>(
    `/api/donations?${params.toString()}`,
  )
  return { items: data.items ?? [] }
}

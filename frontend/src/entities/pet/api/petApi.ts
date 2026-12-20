import { request } from '@/shared/api'
import type { Donation } from '@/entities/donation'
import type { Expense } from '@/entities/expense'
import type { CreatePetInput, Pet, PetFilters } from '../model/types'

export interface PetDetailResponse {
  pet: Pet
  donations: Donation[]
  expenses: Expense[]
  adoption_requests_count: number
}

export async function getPets(
  filters: PetFilters = {},
): Promise<{ items: Pet[]; total: number }> {
  const params = new URLSearchParams()
  if (filters.species) params.set('species', filters.species)
  if (filters.status) params.set('status', filters.status)
  if (filters.urgent) params.set('urgent', 'true')
  if (filters.q?.trim()) params.set('q', filters.q.trim())

  const query = params.toString()
  const data = await request<{ items?: Pet[]; total?: number }>(
    `/api/pets${query ? `?${query}` : ''}`,
  )
  return {
    items: data.items ?? [],
    total: data.total ?? 0,
  }
}

export async function getPetById(id: number): Promise<PetDetailResponse> {
  const data = await request<PetDetailResponse>(`/api/pets/${id}`)
  return {
    pet: data.pet,
    donations: data.donations ?? [],
    expenses: data.expenses ?? [],
    adoption_requests_count: data.adoption_requests_count ?? 0,
  }
}

export function requestAdoption(
  petId: number,
  input: { applicant_name: string; contact: string; message: string },
) {
  return request<{ adoption_requests_count: number }>(`/api/pets/${petId}/adopt`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  })
}

export async function createPet(input: CreatePetInput): Promise<{ pet: Pet }> {
  return request<{ pet: Pet }>('/api/pets', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  })
}

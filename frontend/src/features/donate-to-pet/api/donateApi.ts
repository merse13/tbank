import { request } from '@/shared/api'
import type { CreateDonationInput, Donation } from '@/entities/donation'
import type { Pet } from '@/entities/pet'
import type { Summary } from '@/entities/summary'

export interface CreateDonationResult {
  donation: Donation
  pet: Pet
  summary: Summary
}

export async function createDonation(
  input: CreateDonationInput,
): Promise<CreateDonationResult> {
  return request<CreateDonationResult>('/api/donations', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  })
}

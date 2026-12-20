import { ApiError, request } from '@/shared/api'
import type { CreateExpenseInput, ExpenseCategory, ExpenseWithPet } from '@/entities/expense'
import type { CreatePetInput, Pet, PetFilters } from '@/entities/pet'
import type { Summary } from '@/entities/summary'
import type {
  AdminDonationsResponse,
  AdminExpensesResponse,
  AdminLoginInput,
  AdminLoginResponse,
  AdminOverview,
  AdminPetItem,
  AdminSession,
  AdoptionFilters,
  AdoptionRequestWithPet,
  DeleteDonationResponse,
  DeleteExpenseResponse,
  DeletePetResponse,
  UpdateAdoptionInput,
  UpdateExpenseInput,
  UpdatePetInput,
} from '../model/types'

const TOKEN_STORAGE_KEY = 'daylapu_admin_token'

export function getAdminToken(): string | null {
  try {
    return window.localStorage.getItem(TOKEN_STORAGE_KEY)
  } catch {
    return null
  }
}

export function setAdminToken(token: string): void {
  try {
    window.localStorage.setItem(TOKEN_STORAGE_KEY, token)
  } catch {
    // Ignore storage quota/privacy mode failures; session stays active in memory.
  }
}

export function clearAdminToken(): void {
  try {
    window.localStorage.removeItem(TOKEN_STORAGE_KEY)
  } catch {
    // Ignore storage errors on cleanup.
  }
}

async function adminRequest<T>(
  path: string,
  token: string,
  init?: RequestInit,
): Promise<T> {
  const headers = new Headers(init?.headers)
  headers.set('Authorization', `Bearer ${token}`)
  try {
    return await request<T>(path, { ...init, headers })
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) {
      clearAdminToken()
    }
    throw err
  }
}

export function adminLogin(input: AdminLoginInput): Promise<AdminLoginResponse> {
  return request<AdminLoginResponse>('/api/admin/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  })
}

export function adminMe(token: string): Promise<AdminSession> {
  return adminRequest<AdminSession>('/api/admin/me', token)
}

export function adminLogout(token: string): Promise<{ status: string }> {
  return adminRequest<{ status: string }>('/api/admin/logout', token, {
    method: 'POST',
  })
}

export function getAdminOverview(token: string): Promise<AdminOverview> {
  return adminRequest<AdminOverview>('/api/admin/overview', token)
}

export function getAdminPets(
  token: string,
  filters?: PetFilters,
): Promise<{ items: AdminPetItem[]; total: number }> {
  const params = new URLSearchParams()
  if (filters?.species) params.set('species', filters.species)
  if (filters?.status) params.set('status', filters.status)
  if (filters?.urgent) params.set('urgent', 'true')
  if (filters?.q?.trim()) params.set('q', filters.q.trim())
  const query = params.toString()
  return adminRequest<{ items: AdminPetItem[]; total: number }>(
    query ? `/api/admin/pets?${query}` : '/api/admin/pets',
    token,
  )
}

export function createAdminPet(
  token: string,
  input: CreatePetInput,
): Promise<{ pet: Pet }> {
  return adminRequest<{ pet: Pet }>('/api/admin/pets', token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  })
}

export function updateAdminPet(
  token: string,
  id: number,
  input: UpdatePetInput,
): Promise<{ pet: Pet }> {
  return adminRequest<{ pet: Pet }>(`/api/admin/pets/${id}`, token, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  })
}

export function deleteAdminPet(
  token: string,
  id: number,
): Promise<DeletePetResponse> {
  return adminRequest<DeletePetResponse>(`/api/admin/pets/${id}`, token, {
    method: 'DELETE',
  })
}

export function getAdminAdoptionRequests(
  token: string,
  filters?: AdoptionFilters,
): Promise<{ items: AdoptionRequestWithPet[]; total: number }> {
  const params = new URLSearchParams()
  if (filters?.status) params.set('status', filters.status)
  if (filters?.pet_id) params.set('pet_id', String(filters.pet_id))
  if (filters?.q?.trim()) params.set('q', filters.q.trim())
  const query = params.toString()
  return adminRequest<{ items: AdoptionRequestWithPet[]; total: number }>(
    query
      ? `/api/admin/adoption-requests?${query}`
      : '/api/admin/adoption-requests',
    token,
  )
}

export function updateAdminAdoptionRequest(
  token: string,
  id: number,
  input: UpdateAdoptionInput,
): Promise<{ request: AdoptionRequestWithPet }> {
  return adminRequest<{ request: AdoptionRequestWithPet }>(
    `/api/admin/adoption-requests/${id}`,
    token,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    },
  )
}

export function deleteAdminAdoptionRequest(
  token: string,
  id: number,
): Promise<{ deleted_id: number }> {
  return adminRequest<{ deleted_id: number }>(
    `/api/admin/adoption-requests/${id}`,
    token,
    {
      method: 'DELETE',
    },
  )
}

export function getAdminExpenses(
  token: string,
  category?: ExpenseCategory | '',
  petId?: number | null,
): Promise<AdminExpensesResponse> {
  const params = new URLSearchParams()
  if (category) params.set('category', category)
  if (petId) params.set('pet_id', String(petId))
  const query = params.toString()
  return adminRequest<AdminExpensesResponse>(
    query ? `/api/admin/expenses?${query}` : '/api/admin/expenses',
    token,
  )
}

export function createAdminExpense(
  token: string,
  input: CreateExpenseInput,
): Promise<{ expense: ExpenseWithPet; summary: Summary }> {
  return adminRequest<{ expense: ExpenseWithPet; summary: Summary }>(
    '/api/admin/expenses',
    token,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    },
  )
}

export function updateAdminExpense(
  token: string,
  id: number,
  input: UpdateExpenseInput,
): Promise<{ expense: ExpenseWithPet; summary: Summary }> {
  return adminRequest<{ expense: ExpenseWithPet; summary: Summary }>(
    `/api/admin/expenses/${id}`,
    token,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    },
  )
}

export function deleteAdminExpense(
  token: string,
  id: number,
): Promise<DeleteExpenseResponse> {
  return adminRequest<DeleteExpenseResponse>(
    `/api/admin/expenses/${id}`,
    token,
    {
      method: 'DELETE',
    },
  )
}

export function getAdminDonations(
  token: string,
  options?: {
    pet_id?: number | null
    q?: string
    limit?: number
    offset?: number
  },
): Promise<AdminDonationsResponse> {
  const params = new URLSearchParams()
  if (options?.pet_id) params.set('pet_id', String(options.pet_id))
  if (options?.q?.trim()) params.set('q', options.q.trim())
  if (options?.limit) params.set('limit', String(options.limit))
  if (typeof options?.offset === 'number' && options.offset >= 0) {
    params.set('offset', String(options.offset))
  }
  const query = params.toString()
  return adminRequest<AdminDonationsResponse>(
    query ? `/api/admin/donations?${query}` : '/api/admin/donations',
    token,
  )
}

export function deleteAdminDonation(
  token: string,
  id: number,
): Promise<DeleteDonationResponse> {
  return adminRequest<DeleteDonationResponse>(
    `/api/admin/donations/${id}`,
    token,
    {
      method: 'DELETE',
    },
  )
}

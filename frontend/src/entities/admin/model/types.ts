import type { DonationWithPet } from '@/entities/donation'
import type { ExpenseCategory, ExpenseWithPet } from '@/entities/expense'
import type { Pet, PetStatus, Species } from '@/entities/pet'
import type { Summary } from '@/entities/summary'

export type AdoptionStatus = 'new' | 'in_review' | 'approved' | 'rejected'

export interface AdminSession {
  username: string
  expires_at: string
}

export interface AdminLoginInput {
  username: string
  password: string
}

export interface AdminLoginResponse {
  token: string
  username: string
  expires_at: string
}

export interface AdoptionStatusCounts {
  new: number
  in_review: number
  approved: number
  rejected: number
}

export interface AdminOverview {
  summary: Summary
  pets_open: number
  pets_urgent_open: number
  expenses_count: number
  adoption_requests_total: number
  adoption_requests_by_status: AdoptionStatusCounts
}

export interface AdminPetItem extends Pet {
  donations_count: number
  expenses_total: number
  adoption_requests_count: number
  adoption_new_count: number
}

export interface UpdatePetInput {
  name?: string
  species?: Species
  age?: string
  shelter_name?: string
  description?: string
  photo_url?: string
  goal_amount?: number
  is_urgent?: boolean
  status?: PetStatus
}

export interface AdoptionRequestWithPet {
  id: number
  pet_id: number
  pet_name: string
  applicant_name: string
  contact: string
  message: string
  status: AdoptionStatus
  admin_note: string
  created_at: string
  updated_at: string
}

export interface AdoptionFilters {
  status?: AdoptionStatus | ''
  pet_id?: number | null
  q?: string
}

export interface UpdateAdoptionInput {
  status?: AdoptionStatus
  admin_note?: string
}

export interface UpdateExpenseInput {
  pet_id?: number | null
  category?: ExpenseCategory
  title?: string
  amount?: number
  receipt_url?: string
  spent_at?: string
}

export interface AdminExpensesResponse {
  items: ExpenseWithPet[]
  total: number
}

export interface AdminDonationsResponse {
  items: DonationWithPet[]
  total: number
  offset: number
}

export interface DeletePetResponse {
  deleted_id: number
  summary: Summary
}

export interface DeleteExpenseResponse {
  deleted_id: number
  summary: Summary
}

export interface DeleteDonationResponse {
  deleted_id: number
  pet: Pet
  summary: Summary
}

export const ADOPTION_STATUSES: AdoptionStatus[] = [
  'new',
  'in_review',
  'approved',
  'rejected',
]

export const ADOPTION_STATUS_LABELS: Record<AdoptionStatus, string> = {
  new: 'Новая',
  in_review: 'В работе',
  approved: 'Одобрена',
  rejected: 'Отклонена',
}

export const ADOPTION_STATUS_STYLES: Record<
  AdoptionStatus,
  { badge: string; dot: string }
> = {
  new: {
    badge: 'bg-[#FFF5CC] text-[#7A5400]',
    dot: 'bg-[#D97706]',
  },
  in_review: {
    badge: 'bg-[#EAF1FD] text-[#1D4ED8]',
    dot: 'bg-[#1D4ED8]',
  },
  approved: {
    badge: 'bg-[#EAF6EE] text-[#15803D]',
    dot: 'bg-[#15803D]',
  },
  rejected: {
    badge: 'bg-[#F3F2EE] text-[#5C6066]',
    dot: 'bg-[#6B7280]',
  },
}

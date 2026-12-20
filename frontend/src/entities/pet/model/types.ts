export type Species = 'cat' | 'dog' | 'other'
export type PetStatus = 'open' | 'closed'

export interface Pet {
  id: number
  name: string
  species: Species
  age: string
  shelter_name: string
  description: string
  photo_url: string
  goal_amount: number
  collected_amount: number
  status: PetStatus
  is_urgent: boolean
  created_at: string
}

export interface CreatePetInput {
  name: string
  species: Species
  age: string
  shelter_name: string
  description: string
  photo_url: string
  goal_amount: number
  is_urgent: boolean
}

export interface PetFilters {
  species?: Species | ''
  status?: PetStatus | ''
  urgent?: boolean
  q?: string
}

export const SPECIES_LABELS: Record<Species, string> = {
  cat: 'Кот',
  dog: 'Собака',
  other: 'Другие',
}

export interface Donation {
  id: number
  pet_id: number
  donor_name: string
  is_anonymous: boolean
  amount: number
  purpose: string
  message: string
  created_at: string
}

export interface DonationWithPet extends Donation {
  pet_name: string
}

export interface CreateDonationInput {
  pet_id: number
  donor_name: string
  is_anonymous: boolean
  amount: number
  purpose: string
  message: string
}

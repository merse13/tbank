import type { Species } from './types'

export const FALLBACK_PHOTOS: Record<Species, string> = {
  cat: 'https://images.unsplash.com/photo-1514888286974-6c03e2ca1dba?auto=format&fit=crop&w=900&q=80',
  dog: 'https://images.unsplash.com/photo-1543466835-00a7907e9de1?auto=format&fit=crop&w=900&q=80',
  other:
    'https://images.unsplash.com/photo-1585110396000-c9ffd4e4b308?auto=format&fit=crop&w=900&q=80',
}

export const PRESET_PHOTOS: { label: string; species: Species; url: string }[] =
  [
    {
      label: 'Рыжий кот',
      species: 'cat',
      url: 'https://images.unsplash.com/photo-1574158622682-e40e69881006?auto=format&fit=crop&w=900&q=80',
    },
    {
      label: 'Щенок',
      species: 'dog',
      url: 'https://images.unsplash.com/photo-1587300003388-59208cc962cb?auto=format&fit=crop&w=900&q=80',
    },
    {
      label: 'Серый кот',
      species: 'cat',
      url: 'https://images.unsplash.com/photo-1519052537078-e6302a4968d4?auto=format&fit=crop&w=900&q=80',
    },
    {
      label: 'Собака из приюта',
      species: 'dog',
      url: 'https://images.unsplash.com/photo-1548199973-03cce0bbc87b?auto=format&fit=crop&w=900&q=80',
    },
  ]

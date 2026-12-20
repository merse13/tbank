import type { Species } from './types'

export const FALLBACK_PHOTOS: Record<Species, string> = {
  cat: '/placeholders/cat.png',
  dog: '/placeholders/dog.png',
  other: '/placeholders/other.png',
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

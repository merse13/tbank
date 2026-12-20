import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { MapPin } from 'lucide-react'
import { formatAge } from '@/shared/lib'
import { ProgressBar, StatusBadge } from '@/shared/ui'
import { FALLBACK_PHOTOS } from '../model/photos'
import { SPECIES_LABELS, type Pet } from '../model/types'

interface PetCardProps {
  pet: Pet
  actionSlot?: ReactNode
}

export function PetCard({ pet, actionSlot }: PetCardProps) {
  const [imgSrc, setImgSrc] = useState(
    pet.photo_url || FALLBACK_PHOTOS[pet.species],
  )
  const isClosed = pet.status === 'closed'

  return (
    <article className="group flex flex-col overflow-hidden rounded-2xl border border-[#E6E3DC] bg-white transition-[border-color,box-shadow] duration-200 hover:border-[#D4D0C7] hover:shadow-[0_6px_20px_rgba(20,21,23,0.06)]">
      <Link
        to={`/pets/${pet.id}`}
        className="relative block aspect-[4/3] w-full overflow-hidden bg-[#ECEAE4]"
      >
        <img
          src={imgSrc}
          alt={`${pet.name} — ${SPECIES_LABELS[pet.species]}, ${formatAge(pet.age)}`}
          loading="lazy"
          onError={() => setImgSrc(FALLBACK_PHOTOS[pet.species])}
          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
        />
        {(isClosed || pet.is_urgent) && (
          <div className="absolute top-3 left-3">
            {isClosed ? (
              <StatusBadge variant="closed" label="Сбор закрыт" />
            ) : (
              <StatusBadge variant="urgent" label="Срочно" />
            )}
          </div>
        )}
      </Link>

      <div className="flex min-w-0 flex-1 flex-col p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
          <Link
            to={`/pets/${pet.id}`}
            className="min-w-0 max-w-full text-lg font-semibold leading-snug tracking-[-0.01em] text-[#141517] [overflow-wrap:anywhere] hover:underline hover:decoration-[#141517] hover:underline-offset-4"
          >
            {pet.name}
          </Link>
          <span
            title={`${SPECIES_LABELS[pet.species]} · ${formatAge(pet.age)}`}
            className="min-w-0 max-w-full truncate text-xs text-[#5C6066]"
          >
            {SPECIES_LABELS[pet.species]} · {formatAge(pet.age)}
          </span>
        </div>

        <p className="mt-1 flex items-center gap-1.5 text-xs text-[#5C6066]">
          <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="truncate">{pet.shelter_name}</span>
        </p>

        <p className="mt-3 line-clamp-2 flex-1 text-sm leading-relaxed text-[#3F434A] [overflow-wrap:anywhere]">
          {pet.description}
        </p>

        <div className="mt-4 pt-3 border-t border-[#F0EFEA]">
          <ProgressBar
            collected={pet.collected_amount}
            goal={pet.goal_amount}
            isClosed={isClosed}
            isUrgent={pet.is_urgent}
          />
        </div>

        <div className="mt-4 flex items-center gap-2">
          {actionSlot}
          <Link
            to={`/pets/${pet.id}`}
            className={`inline-flex min-h-[44px] items-center justify-center rounded-xl border border-[#E6E3DC] px-3.5 py-2.5 text-sm font-medium text-[#141517] transition-colors hover:bg-[#F7F6F2] ${
              actionSlot ? '' : 'flex-1'
            }`}
          >
            {isClosed ? 'История и отчёт' : 'Подробнее'}
          </Link>
        </div>
      </div>
    </article>
  )
}

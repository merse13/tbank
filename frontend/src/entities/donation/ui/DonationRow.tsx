import { Link } from 'react-router-dom'
import { formatBYN, formatDateTime } from '@/shared/lib'
import type { Donation } from '../model/types'

interface DonationRowProps {
  donation: Donation
  petName?: string
}

export function DonationRow({ donation, petName }: DonationRowProps) {
  return (
    <li className="flex flex-col justify-between gap-2 px-4 py-3.5 transition-colors hover:bg-[#FAF9F6] sm:flex-row sm:items-center sm:px-5">
      <div className="min-w-0 space-y-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-medium text-[#141517]">
            {donation.is_anonymous ? 'Аноним' : donation.donor_name}
          </span>
          {petName && (
            <>
              <span className="text-xs text-[#9CA3AF]" aria-hidden="true">
                ·
              </span>
              <Link
                to={`/pets/${donation.pet_id}`}
                className="text-sm font-medium text-[#141517] underline decoration-[#D6D3CB] underline-offset-4 hover:decoration-[#141517]"
              >
                {petName}
              </Link>
            </>
          )}
          {donation.purpose && (
            <span className="rounded-md bg-[#F3F2EE] px-2 py-0.5 text-xs text-[#4B5056]">
              {donation.purpose}
            </span>
          )}
          <span className="text-xs text-[#5C6066]">
            {formatDateTime(donation.created_at)}
          </span>
        </div>
        {donation.message && (
          <p className="text-sm leading-relaxed text-[#4B5056]">
            {donation.message}
          </p>
        )}
      </div>

      <span className="shrink-0 text-base font-semibold text-[#15803D] tabular-nums">
        +{formatBYN(donation.amount)}
      </span>
    </li>
  )
}

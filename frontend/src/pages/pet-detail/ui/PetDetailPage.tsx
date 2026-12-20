import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Heart,
  MapPin,
  Receipt,
} from 'lucide-react'
import { ApiError } from '@/shared/api'
import { formatAge, formatBYN, formatDate, useToast } from '@/shared/lib'
import {
  EmptyState,
  ErrorBanner,
  ProgressBar,
  ReceiptLightbox,
  StatusBadge,
} from '@/shared/ui'
import {
  FALLBACK_PHOTOS,
  getPetById,
  SPECIES_LABELS,
  type Pet,
} from '@/entities/pet'
import { DonationRow, type Donation } from '@/entities/donation'
import { CATEGORY_LABELS, type Expense } from '@/entities/expense'
import { DonateModal } from '@/features/donate-to-pet'
import { AdoptionForm } from './AdoptionForm'

export function PetDetailPage() {
  const { id } = useParams()
  const { showToast } = useToast()

  const [pet, setPet] = useState<Pet | null>(null)
  const [requestCount, setRequestCount] = useState(0)
  const [donations, setDonations] = useState<Donation[]>([])
  const [expenses, setExpenses] = useState<Expense[]>([])
  const [loading, setLoading] = useState<boolean>(true)
  const [error, setError] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<'donations' | 'expenses'>(
    'donations',
  )
  const [donateOpen, setDonateOpen] = useState<boolean>(false)
  const [receiptPreview, setReceiptPreview] = useState<string | null>(null)
  const [imgSrc, setImgSrc] = useState<string>('')

  const petId = Number(id)

  const loadDetail = useCallback(async () => {
    if (!Number.isInteger(petId) || petId <= 0) {
      setError('Некорректный идентификатор питомца.')
      setLoading(false)
      return
    }
    setLoading(true)
    setError(null)
    try {
      const data = await getPetById(petId)
      setPet(data.pet)
      setRequestCount(data.adoption_requests_count)
      setDonations(data.donations)
      setExpenses(data.expenses)
      setImgSrc(data.pet.photo_url || FALLBACK_PHOTOS[data.pet.species])
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Не удалось загрузить страницу питомца.',
      )
    } finally {
      setLoading(false)
    }
  }, [petId])

  useEffect(() => {
    void loadDetail()
  }, [loadDetail])

  if (loading) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-5 w-36 rounded bg-[#ECEAE4]" />
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="aspect-[4/3] rounded-2xl bg-[#ECEAE4] lg:col-span-6" />
          <div className="space-y-4 rounded-2xl border border-[#E6E3DC] bg-white p-6 lg:col-span-6">
            <div className="h-7 w-1/2 rounded bg-[#ECEAE4]" />
            <div className="h-4 w-1/3 rounded bg-[#F3F2EE]" />
            <div className="h-24 w-full rounded bg-[#F3F2EE]" />
            <div className="h-12 w-full rounded-xl bg-[#ECEAE4]" />
          </div>
        </div>
      </div>
    )
  }

  if (error || !pet) {
    return (
      <div className="space-y-4">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[#5C6066] hover:text-[#141517]"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Вернуться в каталог
        </Link>
        <ErrorBanner
          message={error || 'Питомец не найден.'}
          onRetry={loadDetail}
        />
      </div>
    )
  }

  const isClosed = pet.status === 'closed'
  const totalPetExpenses = expenses.reduce((sum, item) => sum + item.amount, 0)

  return (
    <div className="space-y-8">
      <Link
        to="/"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-[#5C6066] transition-colors hover:text-[#141517]"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Вернуться в каталог
      </Link>

      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="overflow-hidden rounded-2xl border border-[#E6E3DC] bg-[#ECEAE4] lg:col-span-6">
          <img
            src={imgSrc}
            alt={pet.name}
            onError={() => setImgSrc(FALLBACK_PHOTOS[pet.species])}
            className="h-full max-h-[460px] w-full object-cover"
          />
        </div>

        <div className="flex min-w-0 flex-col justify-between overflow-hidden rounded-2xl border border-[#E6E3DC] bg-white p-5 sm:p-7 lg:col-span-6">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              {isClosed ? (
                <StatusBadge variant="closed" label="Сбор закрыт" />
              ) : pet.is_urgent ? (
                <StatusBadge variant="urgent" label="Срочный сбор" />
              ) : (
                <StatusBadge variant="open" label="Сбор открыт" />
              )}
              <span className="text-xs font-medium text-[#5C6066]">
                {SPECIES_LABELS[pet.species]} · {formatAge(pet.age)}
              </span>
            </div>

            <h1 className="ts-title mt-3 text-2xl font-semibold tracking-[-0.025em] text-[#141517] [overflow-wrap:anywhere] sm:text-3xl">
              {pet.name}
            </h1>

            <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 text-sm text-[#5C6066]">
              <span className="inline-flex min-w-0 items-center gap-1.5 [overflow-wrap:anywhere]">
                <MapPin className="h-4 w-4" aria-hidden="true" />
                Приют «{pet.shelter_name}»
              </span>
              <span className="inline-flex min-w-0 items-center gap-1.5 [overflow-wrap:anywhere]">
                <Calendar className="h-4 w-4" aria-hidden="true" />
                Добавлен {formatDate(pet.created_at)}
              </span>
            </div>

            <p className="mt-5 whitespace-pre-line text-sm leading-relaxed text-[#3F434A] [overflow-wrap:anywhere] sm:text-[15px]">
              {pet.description}
            </p>
          </div>

          <div className="mt-6 space-y-4 border-t border-[#ECEAE4] pt-5">
            <ProgressBar
              collected={pet.collected_amount}
              goal={pet.goal_amount}
              isClosed={isClosed}
              isUrgent={pet.is_urgent}
              size="md"
              showRemaining
            />

            {isClosed ? (
              <div className="flex items-center gap-2.5 rounded-xl bg-[#EAF6EE] px-4 py-3 text-sm font-medium text-[#15803D]">
                <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />
                <span>
                  Нужная сумма собрана. Ниже можно посмотреть пожертвования и расходы.
                </span>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setDonateOpen(true)}
                className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#FFDD2D] px-5 py-3 text-base font-semibold text-[#141517] transition-colors hover:bg-[#F5CF1B]"
              >
                <Heart className="h-5 w-5" aria-hidden="true" />
                Поддержать питомца
              </button>
            )}
            <AdoptionForm key={pet.id} petId={pet.id} count={requestCount} onSent={setRequestCount} />
          </div>
        </div>
      </section>

      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            role="tablist"
            aria-label="История пожертвований и расходов"
            className="inline-flex rounded-xl bg-[#ECEAE4] p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'donations'}
              onClick={() => setActiveTab('donations')}
              className={`min-h-[38px] rounded-lg px-4 text-sm font-medium transition-colors ${
                activeTab === 'donations'
                  ? 'bg-white text-[#141517] shadow-xs'
                  : 'text-[#5C6066] hover:text-[#141517]'
              }`}
            >
              Пожертвования ({donations.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'expenses'}
              onClick={() => setActiveTab('expenses')}
              className={`min-h-[38px] rounded-lg px-4 text-sm font-medium transition-colors ${
                activeTab === 'expenses'
                  ? 'bg-white text-[#141517] shadow-xs'
                  : 'text-[#5C6066] hover:text-[#141517]'
              }`}
            >
              Расходы ({expenses.length})
            </button>
          </div>

          {activeTab === 'expenses' && expenses.length > 0 && (
            <p className="text-xs text-[#5C6066] tabular-nums">
              Потрачено на питомца:{' '}
              <strong className="font-semibold text-[#141517]">
                {formatBYN(totalPetExpenses)}
              </strong>
            </p>
          )}
        </div>

        {activeTab === 'donations' ? (
          donations.length === 0 ? (
            <EmptyState
              title="Пока нет пожертвований"
              description="Станьте первым, кто поддержит этого питомца."
            />
          ) : (
            <ul className="divide-y divide-[#ECEAE4] overflow-hidden rounded-2xl border border-[#E6E3DC] bg-white">
              {donations.map((d) => (
                <DonationRow key={d.id} donation={d} />
              ))}
            </ul>
          )
        ) : expenses.length === 0 ? (
          <EmptyState
            title="Расходы по питомцу ещё не добавлены"
            description="Расходы на питомца появятся здесь и в общем отчёте."
          />
        ) : (
          <ul className="divide-y divide-[#ECEAE4] overflow-hidden rounded-2xl border border-[#E6E3DC] bg-white">
            {expenses.map((exp) => (
              <li
                key={exp.id}
                className="flex flex-col justify-between gap-3 px-4 py-4 transition-colors hover:bg-[#FAF9F6] sm:flex-row sm:items-center sm:px-5"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-md bg-[#F3F2EE] px-2 py-0.5 text-xs font-medium text-[#3F434A]">
                      {CATEGORY_LABELS[exp.category]}
                    </span>
                    <span className="text-xs text-[#5C6066]">
                      {formatDate(exp.spent_at)}
                    </span>
                  </div>
                  <p className="font-medium text-[#141517]">{exp.title}</p>
                </div>
                <div className="flex items-center justify-between gap-3 sm:justify-end">
                  {exp.receipt_url && (
                    <button
                      type="button"
                      onClick={() => setReceiptPreview(exp.receipt_url)}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#E6E3DC] bg-white px-3 text-xs font-medium text-[#141517] transition-colors hover:bg-[#F7F6F2]"
                    >
                      <Receipt className="h-3.5 w-3.5" aria-hidden="true" />
                      Чек
                    </button>
                  )}
                  <span className="text-base font-semibold text-[#141517] tabular-nums">
                    −{formatBYN(exp.amount)}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <DonateModal
        pet={donateOpen ? pet : null}
        closeLabel="Вернуться к питомцу"
        onClose={() => setDonateOpen(false)}
        onSuccess={({ donation, pet: updatedPet }) => {
          setPet(updatedPet)
          setDonations((prev) => [donation, ...prev])
          showToast(
            updatedPet.status === 'closed'
              ? `Сбор для ${updatedPet.name} закрыт!`
              : `Спасибо! Пожертвование на ${formatBYN(donation.amount)} учтено.`,
          )
        }}
      />

      <ReceiptLightbox
        url={receiptPreview}
        onClose={() => setReceiptPreview(null)}
      />
    </div>
  )
}

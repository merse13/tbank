import { useEffect, useState, type FormEvent } from 'react'
import { CheckCircle2, Heart, Info, Loader2, PartyPopper, X } from 'lucide-react'
import { ApiError } from '@/shared/api'
import { CURRENCY, formatBYN } from '@/shared/lib'
import type { Pet } from '@/entities/pet'
import { createDonation, type CreateDonationResult } from '../api/donateApi'

interface DonateModalProps {
  pet: Pet | null
  closeLabel?: string
  onClose: () => void
  onSuccess: (result: CreateDonationResult) => void
}

const PRESETS = [
  { amount: 5, purpose: 'Корм', caption: 'На 2 дня питания' },
  { amount: 15, purpose: 'Лекарства', caption: 'Базовые препараты' },
  { amount: 30, purpose: 'Прививка', caption: 'Вакцинация и осмотр' },
  { amount: 50, purpose: 'Лечение', caption: 'Помощь в ветклинике' },
]

export function DonateModal({
  pet,
  closeLabel = 'Закрыть',
  onClose,
  onSuccess,
}: DonateModalProps) {
  const [amount, setAmount] = useState<string>('15')
  const [purpose, setPurpose] = useState<string>('Лекарства')
  const [donorName, setDonorName] = useState<string>('')
  const [isAnonymous, setIsAnonymous] = useState<boolean>(false)
  const [message, setMessage] = useState<string>('')
  const [submitting, setSubmitting] = useState<boolean>(false)
  const [error, setError] = useState<string | null>(null)
  const [completed, setCompleted] = useState<{
    amount: number
    justClosed: boolean
    petName: string
  } | null>(null)

  const petId = pet?.id ?? null

  useEffect(() => {
    if (petId === null) return
    setAmount('15')
    setPurpose('Лекарства')
    setDonorName('')
    setIsAnonymous(false)
    setMessage('')
    setError(null)
    setCompleted(null)
  }, [petId])

  useEffect(() => {
    if (!pet) return
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [pet, onClose])

  if (!pet) return null

  const remaining = Math.max(0, pet.goal_amount - pet.collected_amount)

  const handlePreset = (presetAmount: number, presetPurpose: string) => {
    setAmount(String(presetAmount))
    setPurpose(presetPurpose)
    setError(null)
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)

    const parsedAmount = Number(amount)
    if (
      !Number.isInteger(parsedAmount) ||
      parsedAmount < 1 ||
      parsedAmount > 100000
    ) {
      setError(`Укажите целую сумму от 1 до 100 000 ${CURRENCY}.`)
      return
    }

    const trimmedName = donorName.trim()
    if (!isAnonymous && trimmedName.length < 1) {
      setError('Введите ваше имя или отметьте «Помочь анонимно».')
      return
    }
    if (!isAnonymous && trimmedName.length > 60) {
      setError('Имя не должно превышать 60 символов.')
      return
    }
    if (message.trim().length > 300) {
      setError('Пожелание не должно превышать 300 символов.')
      return
    }

    const wasOpen = pet.status === 'open'
    setSubmitting(true)
    try {
      const result = await createDonation({
        pet_id: pet.id,
        donor_name: isAnonymous ? 'Аноним' : trimmedName,
        is_anonymous: isAnonymous,
        amount: parsedAmount,
        purpose: purpose.trim(),
        message: message.trim(),
      })
      onSuccess(result)
      setCompleted({
        amount: result.donation.amount,
        justClosed: wasOpen && result.pet.status === 'closed',
        petName: result.pet.name,
      })
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message)
      } else {
        setError('Не удалось отправить пожертвование. Попробуйте снова.')
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#141517]/55 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="donate-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="max-h-[92vh] w-full overflow-y-auto rounded-t-3xl border border-[#E6E3DC] bg-white p-5 shadow-2xl sm:max-w-lg sm:rounded-2xl sm:p-6">
        <div className="flex items-start justify-between gap-3 border-b border-[#F0EFEA] pb-4">
          <div className="min-w-0">
            <h2
              id="donate-modal-title"
              className="text-xl font-semibold tracking-[-0.02em] text-[#141517]"
            >
              {completed ? 'Пожертвование учтено' : `Помочь питомцу: ${pet.name}`}
            </h2>
            {!completed && (
              <p className="mt-1 text-sm text-[#5C6066] tabular-nums">
                Приют «{pet.shelter_name}» · собрано{' '}
                <span className="font-medium text-[#141517]">
                  {formatBYN(pet.collected_amount)}
                </span>{' '}
                из {formatBYN(pet.goal_amount)}
                {remaining > 0 ? ` (осталось ${formatBYN(remaining)})` : ''}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть окно"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-[#5C6066] transition-colors hover:bg-[#F3F2EE] hover:text-[#141517]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {completed ? (
          <div className="mt-6 space-y-5 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#EAF6EE] text-[#15803D]">
              {completed.justClosed ? (
                <PartyPopper className="h-7 w-7" />
              ) : (
                <CheckCircle2 className="h-7 w-7" />
              )}
            </div>
            <div className="space-y-1.5">
              <p className="text-lg font-semibold text-[#141517] tabular-nums">
                Перевод на {formatBYN(completed.amount)} записан
              </p>
              <p className="text-sm leading-relaxed text-[#5C6066]">
                {completed.justClosed
                  ? `Сбор для ${completed.petName} полностью закрыт. Статус карточки и итоги фонда обновились автоматически.`
                  : `Прогресс сбора для ${completed.petName} и общий баланс фонда обновлены.`}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="inline-flex min-h-[46px] w-full items-center justify-center rounded-xl bg-[#FFDD2D] px-5 py-2.5 text-sm font-semibold text-[#141517] transition-colors hover:bg-[#F5CF1B]"
            >
              {closeLabel}
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <div>
              <span className="block text-sm font-medium text-[#141517]">
                Быстрый выбор суммы
              </span>
              <div className="mt-2 grid grid-cols-2 gap-2">
                {PRESETS.map((preset) => {
                  const active =
                    Number(amount) === preset.amount &&
                    purpose === preset.purpose
                  return (
                    <button
                      key={preset.amount}
                      type="button"
                      onClick={() => handlePreset(preset.amount, preset.purpose)}
                      className={`min-h-[56px] rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
                        active
                          ? 'border-[#141517] bg-[#141517] text-white'
                          : 'border-[#E6E3DC] bg-white text-[#141517] hover:border-[#C9C5BB] hover:bg-[#FAF9F6]'
                      }`}
                    >
                      <span className="block text-sm font-semibold tabular-nums">
                        {preset.amount} {CURRENCY} · {preset.purpose}
                      </span>
                      <span
                        className={`mt-0.5 block text-xs ${
                          active ? 'text-[#D4D4D8]' : 'text-[#5C6066]'
                        }`}
                      >
                        {preset.caption}
                      </span>
                    </button>
                  )
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="donate-amount"
                  className="block text-sm font-medium text-[#141517]"
                >
                  Сумма, {CURRENCY}
                </label>
                <input
                  id="donate-amount"
                  type="number"
                  min={1}
                  max={100000}
                  step={1}
                  required
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[#D4D0C7] bg-white px-3.5 text-base font-semibold text-[#141517] tabular-nums focus:border-[#141517] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="donate-purpose"
                  className="block text-sm font-medium text-[#141517]"
                >
                  Назначение
                </label>
                <input
                  id="donate-purpose"
                  type="text"
                  maxLength={80}
                  placeholder="Например: Корм и лекарства"
                  value={purpose}
                  onChange={(e) => setPurpose(e.target.value)}
                  className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[#D4D0C7] bg-white px-3.5 text-sm text-[#141517] focus:border-[#141517] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="donate-name"
                className="block text-sm font-medium text-[#141517]"
              >
                Ваше имя
              </label>
              <input
                id="donate-name"
                type="text"
                maxLength={60}
                disabled={isAnonymous}
                placeholder={isAnonymous ? 'Аноним' : 'Например: Алексей'}
                value={isAnonymous ? '' : donorName}
                onChange={(e) => setDonorName(e.target.value)}
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[#D4D0C7] bg-white px-3.5 text-sm text-[#141517] disabled:bg-[#F3F2EE] disabled:text-[#5C6066] focus:border-[#141517] focus:outline-none"
              />
              <label className="mt-2.5 inline-flex items-center gap-2.5 text-sm text-[#3F434A] select-none">
                <input
                  type="checkbox"
                  checked={isAnonymous}
                  onChange={(e) => setIsAnonymous(e.target.checked)}
                  className="h-4 w-4"
                />
                Помочь анонимно
              </label>
            </div>

            <div>
              <label
                htmlFor="donate-message"
                className="block text-sm font-medium text-[#141517]"
              >
                Пожелание питомцу (необязательно)
              </label>
              <textarea
                id="donate-message"
                rows={2}
                maxLength={300}
                placeholder="Выздоравливай скорее!"
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                className="mt-1.5 w-full resize-none rounded-xl border border-[#D4D0C7] bg-white p-3 text-sm text-[#141517] focus:border-[#141517] focus:outline-none"
              />
            </div>

            {error && (
              <p
                role="alert"
                className="rounded-xl bg-[#F8ECEC] px-3.5 py-2.5 text-sm font-medium text-[#7A1D1D]"
              >
                {error}
              </p>
            )}

            <div className="flex items-start gap-2.5 rounded-xl bg-[#F7F6F2] px-3.5 py-2.5 text-xs leading-relaxed text-[#5C6066]">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#5C6066]" aria-hidden="true" />
              <span>
                Демо-режим: списание с карты не выполняется. Запись сохраняется
                в базе данных и сразу обновляет прогресс и отчёты.
              </span>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#FFDD2D] px-5 py-3 text-sm font-semibold text-[#141517] transition-colors hover:bg-[#F5CF1B] disabled:opacity-60"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Отправляем...
                </>
              ) : (
                <>
                  <Heart className="h-4 w-4" aria-hidden="true" />
                  Поддержать на {amount ? `${amount} ${CURRENCY}` : 'выбранную сумму'}
                </>
              )}
            </button>
          </form>
        )}
      </div>
    </div>
  )
}

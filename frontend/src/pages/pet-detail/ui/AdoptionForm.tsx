import { useState, type FormEvent } from 'react'
import { ApiError } from '@/shared/api'
import { requestAdoption } from '@/entities/pet'

interface Props {
  petId: number
  count: number
  onSent: (count: number) => void
}

const field = 'mt-1 block w-full rounded-xl border border-[#D4D0C7] p-3 text-base'

export function AdoptionForm({ petId, count, onSent }: Props) {
  const [state, setState] = useState<'idle' | 'sending' | 'sent'>('idle')
  const [error, setError] = useState('')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (state !== 'idle') return
    const data = new FormData(event.currentTarget)
    const name = String(data.get('name')).trim()
    const contact = String(data.get('contact')).trim()
    if (!name || Array.from(contact).length < 3) {
      setError('Укажите имя и контакт длиной от трёх символов.')
      return
    }
    setError('')
    setState('sending')
    try {
      const result = await requestAdoption(petId, {
        applicant_name: name,
        contact,
        message: String(data.get('message')).trim(),
      })
      onSent(result.adoption_requests_count)
      setState('sent')
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Не удалось отправить заявку. Проверьте соединение и попробуйте ещё раз.',
      )
      setState('idle')
    }
  }

  return (
    <details className="rounded-xl border border-[#D4D0C7] p-3 text-sm">
      <summary className="cursor-pointer text-center text-base font-semibold">
        Забрать в семью
      </summary>
      <p className="mt-3 text-[#5C6066]">Заявок на знакомство — {count}</p>
      {state === 'sent' ? (
        <p role="status" className="mt-3 font-medium text-[#15803D]">Заявка на знакомство сохранена.</p>
      ) : (
        <form onSubmit={submit} className="mt-3">
          <fieldset disabled={state === 'sending'} className="min-w-0 space-y-3">
            <p>Контакты увидит администратор. В публичной карточке видно только число заявок.</p>
            <label className="block">Ваше имя
              <input className={field} name="name" autoComplete="name" required maxLength={60} />
            </label>
            <label className="block">Телефон, почта или Telegram
              <input className={field} name="contact" required minLength={3} maxLength={120} />
            </label>
            <label className="block">Сообщение (необязательно)
              <textarea className={field} name="message" rows={3} maxLength={300} />
            </label>
            {error && <p role="alert" className="text-red-800">{error}</p>}
            <button type="submit" className="w-full rounded-xl bg-[#FFDD2D] p-3 font-semibold disabled:opacity-60">
              {state === 'sending' ? 'Отправляем…' : 'Отправить заявку'}
            </button>
          </fieldset>
        </form>
      )}
    </details>
  )
}

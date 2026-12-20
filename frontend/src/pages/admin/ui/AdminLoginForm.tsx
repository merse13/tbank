import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, ArrowLeft, Eye, EyeOff, Loader2, Lock } from 'lucide-react'
import { ApiError } from '@/shared/api'
import { adminLogin, type AdminLoginResponse } from '@/entities/admin'

interface AdminLoginFormProps {
  initialNotice?: string | null
  onSuccess: (response: AdminLoginResponse) => void
}

export function AdminLoginForm({
  initialNotice,
  onSuccess,
}: AdminLoginFormProps) {
  const [username, setUsername] = useState('admin')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [disabledCode, setDisabledCode] = useState(false)

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    setDisabledCode(false)

    const trimmedUser = username.trim()
    if (!trimmedUser || !password) {
      setError('Введите логин и пароль администратора.')
      return
    }

    setSubmitting(true)
    try {
      const response = await adminLogin({ username: trimmedUser, password })
      onSuccess(response)
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.code === 'ADMIN_DISABLED' || err.status === 503) {
          setDisabledCode(true)
          setError(
            'Админ-панель отключена на сервере: не задан ADMIN_PASSWORD.',
          )
        } else if (err.status === 401) {
          setError('Неверный логин или пароль. Проверьте данные и попробуйте снова.')
        } else if (err.status === 429) {
          setError('Слишком много попыток входа. Попробуйте снова через минуту.')
        } else {
          setError(err.message)
        }
      } else {
        setError('Сервер недоступен. Проверьте, что backend запущен.')
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#F7F6F2] px-4 py-10 text-[#141517]">
      <div className="w-full max-w-md space-y-5">
        <div className="flex items-center justify-between">
          <Link
            to="/"
            className="group inline-flex items-center gap-2.5 text-base font-semibold tracking-[-0.02em] text-[#141517]"
          >
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#FFDD2D] p-1 transition-transform duration-200 group-hover:scale-105">
              <img
                src="/logo-mark.svg"
                alt=""
                aria-hidden="true"
                className="h-full w-full object-contain"
              />
            </span>
            <span>Дай лапу</span>
          </Link>

          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-[#5C6066] transition-colors hover:text-[#141517]"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            На сайт
          </Link>
        </div>

        <div className="rounded-2xl border border-[#E6E3DC] bg-white p-6 shadow-[0_8px_28px_rgba(20,21,23,0.04)] sm:p-7">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#F3F2EE] text-[#141517]">
              <Lock className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h1 className="ts-title text-xl font-semibold tracking-[-0.02em] text-[#141517] sm:text-2xl">
                Вход в админ-панель
              </h1>
              <p className="mt-1 text-sm text-[#5C6066]">
                Управление заявками на усыновление, карточками питомцев,
                расходами и пожертвованиями.
              </p>
            </div>
          </div>

          {initialNotice && !error && (
            <p
              role="status"
              className="mt-5 rounded-xl bg-[#FFF5CC] px-3.5 py-2.5 text-sm font-medium text-[#7A5400]"
            >
              {initialNotice}
            </p>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label
                htmlFor="admin-username"
                className="block text-sm font-medium text-[#141517]"
              >
                Логин
              </label>
              <input
                id="admin-username"
                name="username"
                type="text"
                autoComplete="username"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="admin"
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[#D4D0C7] bg-white px-3.5 text-sm text-[#141517] focus:border-[#141517] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="admin-password"
                className="block text-sm font-medium text-[#141517]"
              >
                Пароль
              </label>
              <div className="relative mt-1.5">
                <input
                  id="admin-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Введите пароль администратора"
                  className="min-h-[44px] w-full rounded-xl border border-[#D4D0C7] bg-white pr-11 pl-3.5 text-sm text-[#141517] focus:border-[#141517] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Скрыть пароль' : 'Показать пароль'}
                  className="absolute top-1/2 right-1.5 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-[#5C6066] transition-colors hover:bg-[#F3F2EE] hover:text-[#141517]"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-xl bg-[#F8ECEC] px-3.5 py-3 text-sm text-[#7A1D1D]"
              >
                <div className="flex items-start gap-2">
                  <AlertTriangle
                    className="mt-0.5 h-4 w-4 shrink-0 text-[#B42318]"
                    aria-hidden="true"
                  />
                  <div className="space-y-1">
                    <p className="font-medium leading-snug">{error}</p>
                    {disabledCode && (
                      <p className="text-xs leading-relaxed text-[#7A1D1D]/90">
                        Задайте переменную окружения{' '}
                        <code className="rounded bg-white/80 px-1 py-0.5 font-mono text-[11px]">
                          ADMIN_PASSWORD
                        </code>{' '}
                        в <code className="rounded bg-white/80 px-1 py-0.5 font-mono text-[11px]">.env</code>{' '}
                        и перезапустите backend.
                      </p>
                    )}
                  </div>
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#FFDD2D] px-5 text-sm font-semibold text-[#141517] transition-colors hover:bg-[#F5CF1B] disabled:opacity-60"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              Войти
            </button>
          </form>
        </div>

        <p className="text-center text-xs text-[#5C6066]">
          Сессия сохраняется на сервере и не сбрасывается после перезапуска.
        </p>
      </div>
    </div>
  )
}

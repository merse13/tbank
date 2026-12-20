import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  ArrowLeft,
  HeartHandshake,
  LayoutDashboard,
  Loader2,
  LogOut,
  PawPrint,
  ReceiptText,
  RefreshCw,
  ShieldCheck,
  Wallet,
} from 'lucide-react'
import { ApiError } from '@/shared/api'
import { useToast } from '@/shared/lib'
import { ErrorBanner } from '@/shared/ui'
import type { ExpenseWithPet } from '@/entities/expense'
import {
  adminLogout,
  adminMe,
  clearAdminToken,
  getAdminOverview,
  getAdminPets,
  getAdminToken,
  setAdminToken,
  type AdminLoginResponse,
  type AdminOverview,
  type AdminPetItem,
  type AdminSession,
  type AdoptionStatus,
} from '@/entities/admin'
import { AdminLoginForm } from './AdminLoginForm'
import { AdminOverviewTab } from './AdminOverviewTab'
import { AdminAdoptionsTab } from './AdminAdoptionsTab'
import { AdminPetsTab } from './AdminPetsTab'
import { AdminExpensesTab } from './AdminExpensesTab'
import { AdminDonationsTab } from './AdminDonationsTab'
import { AdminPetModal } from './AdminPetModal'
import { AdminExpenseModal } from './AdminExpenseModal'

type AdminTab = 'overview' | 'adoptions' | 'pets' | 'expenses' | 'donations'

const VALID_TABS: AdminTab[] = [
  'overview',
  'adoptions',
  'pets',
  'expenses',
  'donations',
]

function parseTab(raw: string | null): AdminTab {
  if (raw && VALID_TABS.includes(raw as AdminTab)) {
    return raw as AdminTab
  }
  return 'overview'
}

export function AdminPage() {
  const { showToast } = useToast()
  const [searchParams, setSearchParams] = useSearchParams()
  const activeTab = parseTab(searchParams.get('tab'))

  const [token, setToken] = useState<string | null>(() => getAdminToken())
  const [session, setSession] = useState<AdminSession | null>(null)
  const [checkingAuth, setCheckingAuth] = useState<boolean>(() =>
    Boolean(getAdminToken()),
  )
  const [authNotice, setAuthNotice] = useState<string | null>(null)
  const [authCheckError, setAuthCheckError] = useState<string | null>(null)

  const [overview, setOverview] = useState<AdminOverview | null>(null)
  const [overviewLoading, setOverviewLoading] = useState(false)
  const [overviewError, setOverviewError] = useState<string | null>(null)

  const [pets, setPets] = useState<AdminPetItem[]>([])
  const [petsLoading, setPetsLoading] = useState(false)
  const [petsError, setPetsError] = useState<string | null>(null)

  const [adoptionStatusFilter, setAdoptionStatusFilter] = useState<
    AdoptionStatus | ''
  >('')
  const [adoptionPetIdFilter, setAdoptionPetIdFilter] = useState('')

  const [expensesRefreshKey, setExpensesRefreshKey] = useState(0)

  const [petModalOpen, setPetModalOpen] = useState(false)
  const [editingPet, setEditingPet] = useState<AdminPetItem | null>(null)

  const [expenseModalOpen, setExpenseModalOpen] = useState(false)
  const [editingExpense, setEditingExpense] = useState<ExpenseWithPet | null>(null)

  const [loggingOut, setLoggingOut] = useState(false)

  const setActiveTab = useCallback(
    (tab: AdminTab) => {
      const next = new URLSearchParams(searchParams)
      if (tab === 'overview') {
        next.delete('tab')
      } else {
        next.set('tab', tab)
      }
      setSearchParams(next, { replace: true })
    },
    [searchParams, setSearchParams],
  )

  const handleUnauthorized = useCallback(
    (notice = 'Сессия истекла. Пожалуйста, войдите снова.') => {
      clearAdminToken()
      setToken(null)
      setSession(null)
      setOverview(null)
      setPets([])
      setAuthNotice(notice)
    },
    [],
  )

  const verifySession = useCallback(
    async (currentToken: string) => {
      setCheckingAuth(true)
      setAuthCheckError(null)
      try {
        const me = await adminMe(currentToken)
        setSession(me)
        setAuthNotice(null)
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          handleUnauthorized()
        } else if (err instanceof ApiError && err.status === 503) {
          clearAdminToken()
          setToken(null)
          setSession(null)
          setAuthNotice(
            'Админ-панель отключена на сервере: задайте ADMIN_PASSWORD в .env и перезапустите backend.',
          )
        } else {
          setAuthCheckError(
            err instanceof ApiError
              ? err.message
              : 'Не удалось проверить сессию. Проверьте, что backend запущен.',
          )
        }
      } finally {
        setCheckingAuth(false)
      }
    },
    [handleUnauthorized],
  )

  useEffect(() => {
    if (token && !session) {
      void verifySession(token)
    }
  }, [token, session, verifySession])

  const loadOverview = useCallback(async () => {
    if (!token) return
    setOverviewLoading(true)
    setOverviewError(null)
    try {
      const data = await getAdminOverview(token)
      setOverview(data)
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        handleUnauthorized()
        return
      }
      setOverviewError(
        err instanceof ApiError
          ? err.message
          : 'Не удалось загрузить операционную сводку.',
      )
    } finally {
      setOverviewLoading(false)
    }
  }, [token, handleUnauthorized])

  const loadPets = useCallback(async () => {
    if (!token) return
    setPetsLoading(true)
    setPetsError(null)
    try {
      const data = await getAdminPets(token)
      setPets(data.items)
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        handleUnauthorized()
        return
      }
      setPetsError(
        err instanceof ApiError
          ? err.message
          : 'Не удалось загрузить список питомцев.',
      )
    } finally {
      setPetsLoading(false)
    }
  }, [token, handleUnauthorized])

  useEffect(() => {
    if (!token || !session) return
    void loadOverview()
    void loadPets()
  }, [token, session, loadOverview, loadPets])

  const handleDataChanged = useCallback(() => {
    void loadOverview()
    void loadPets()
  }, [loadOverview, loadPets])

  const handleLoginSuccess = (response: AdminLoginResponse) => {
    setAdminToken(response.token)
    setToken(response.token)
    setSession({ username: response.username, expires_at: response.expires_at })
    setAuthNotice(null)
    setAuthCheckError(null)
    showToast(`Добро пожаловать, ${response.username}`)
  }

  const handleLogout = async () => {
    if (!token) return
    setLoggingOut(true)
    try {
      await adminLogout(token)
    } catch {
      // Clear local session regardless of network failure on logout.
    } finally {
      clearAdminToken()
      setToken(null)
      setSession(null)
      setOverview(null)
      setPets([])
      setLoggingOut(false)
      setAuthNotice(null)
    }
  }

  const handleNavigateAdoptions = (status?: AdoptionStatus) => {
    setAdoptionStatusFilter(status ?? '')
    setAdoptionPetIdFilter('')
    setActiveTab('adoptions')
  }

  const handleOpenPetAdoptions = (petId: number) => {
    setAdoptionStatusFilter('')
    setAdoptionPetIdFilter(String(petId))
    setActiveTab('adoptions')
  }

  const openCreatePet = () => {
    setEditingPet(null)
    setPetModalOpen(true)
  }

  const openEditPet = (pet: AdminPetItem) => {
    setEditingPet(pet)
    setPetModalOpen(true)
  }

  const openCreateExpense = () => {
    setEditingExpense(null)
    setExpenseModalOpen(true)
  }

  const openEditExpense = (expense: ExpenseWithPet) => {
    setEditingExpense(expense)
    setExpenseModalOpen(true)
  }

  if (checkingAuth) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F7F6F2] px-4 text-[#141517]">
        <div className="flex items-center gap-2.5 rounded-2xl border border-[#E6E3DC] bg-white px-5 py-4 text-sm font-medium text-[#5C6066]">
          <Loader2 className="h-4 w-4 animate-spin text-[#141517]" />
          Проверяем сессию администратора...
        </div>
      </div>
    )
  }

  if (token && authCheckError && !session) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#F7F6F2] px-4">
        <div className="w-full max-w-md space-y-4">
          <ErrorBanner
            message={authCheckError}
            onRetry={() => void verifySession(token)}
          />
          <div className="flex justify-center gap-3">
            <button
              type="button"
              onClick={() => handleUnauthorized()}
              className="min-h-[42px] rounded-xl border border-[#D4D0C7] bg-white px-4 text-sm font-medium text-[#141517] hover:bg-[#F7F6F2]"
            >
              Выйти на экран входа
            </button>
          </div>
        </div>
      </div>
    )
  }

  if (!token || !session) {
    return (
      <AdminLoginForm
        initialNotice={authNotice}
        onSuccess={handleLoginSuccess}
      />
    )
  }

  const newAdoptionsCount = overview?.adoption_requests_by_status.new ?? 0

  const tabs: {
    id: AdminTab
    label: string
    mobileLabel?: string
    icon: ReactNode
    badge?: number
  }[] = [
    {
      id: 'overview',
      label: 'Обзор',
      icon: <LayoutDashboard className="h-4 w-4" aria-hidden="true" />,
    },
    {
      id: 'adoptions',
      label: 'Заявки',
      icon: <HeartHandshake className="h-4 w-4" aria-hidden="true" />,
      badge: newAdoptionsCount > 0 ? newAdoptionsCount : undefined,
    },
    {
      id: 'pets',
      label: 'Питомцы',
      icon: <PawPrint className="h-4 w-4" aria-hidden="true" />,
    },
    {
      id: 'expenses',
      label: 'Расходы',
      icon: <ReceiptText className="h-4 w-4" aria-hidden="true" />,
    },
    {
      id: 'donations',
      label: 'Пожертвования',
      mobileLabel: 'Донаты',
      icon: <Wallet className="h-4 w-4" aria-hidden="true" />,
    },
  ]

  return (
    <div className="flex min-h-screen flex-col bg-[#F7F6F2] text-[#141517]">
      <header className="sticky top-0 z-30 border-b border-[#E6E3DC] bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex min-h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <Link
              to="/admin"
              className="group flex shrink-0 items-center gap-2.5 text-base font-semibold tracking-[-0.02em] text-[#141517]"
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#FFDD2D] p-1 transition-transform duration-200 group-hover:scale-105">
                <img
                  src="/logo-mark.svg"
                  alt=""
                  aria-hidden="true"
                  className="h-full w-full object-contain"
                />
              </span>
              <span className="hidden sm:inline">Дай лапу</span>
            </Link>
            <span className="inline-flex items-center gap-1 rounded-md bg-[#F3F2EE] px-2 py-1 text-xs font-medium text-[#141517]">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Админ
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleDataChanged}
              disabled={overviewLoading || petsLoading}
              aria-label="Обновить данные"
              title="Обновить данные"
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[#E6E3DC] bg-white text-[#5C6066] transition-colors hover:bg-[#F7F6F2] hover:text-[#141517] disabled:opacity-50"
            >
              <RefreshCw
                className={`h-4 w-4 ${
                  overviewLoading || petsLoading ? 'animate-spin' : ''
                }`}
                aria-hidden="true"
              />
            </button>

            <Link
              to="/"
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-[#E6E3DC] bg-white px-3 text-xs font-medium text-[#141517] transition-colors hover:bg-[#F7F6F2] sm:text-sm"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">На сайт</span>
            </Link>

            <span className="hidden rounded-xl bg-[#F7F6F2] px-3 py-1.5 text-xs font-medium text-[#5C6066] md:inline">
              {session.username}
            </span>

            <button
              type="button"
              disabled={loggingOut}
              aria-label="Выйти"
              onClick={handleLogout}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-[#E6E3DC] bg-white px-3 text-xs font-medium text-[#141517] transition-colors hover:border-[#F5C2C0] hover:bg-[#FDECEC] hover:text-[#B42318] sm:text-sm"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Выйти</span>
            </button>
          </div>
        </div>

        <nav
          aria-label="Разделы админ-панели"
          className="border-t border-[#F0EFEA] bg-white"
        >
          <div className="mx-auto grid max-w-6xl grid-cols-5 px-1 sm:flex sm:items-center sm:gap-5 sm:px-6">
            {tabs.map((tab) => {
              const isActive = activeTab === tab.id
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`relative flex min-w-0 flex-col items-center justify-center gap-0.5 py-2 text-[11px] font-medium transition-colors sm:h-12 sm:shrink-0 sm:flex-row sm:gap-1.5 sm:px-1 sm:py-0 sm:text-sm ${
                    isActive
                      ? 'text-[#141517] after:absolute after:right-1 after:bottom-0 after:left-1 after:h-[2px] after:bg-[#141517] sm:after:right-0 sm:after:left-0'
                      : 'text-[#5C6066] hover:text-[#141517]'
                  }`}
                >
                  <span className="relative flex items-center justify-center">
                    {tab.icon}
                    {typeof tab.badge === 'number' && (
                      <span className="absolute -top-1.5 -right-2.5 rounded-full bg-[#FFDD2D] px-1 py-0.5 text-[9px] font-semibold leading-none text-[#141517] tabular-nums sm:hidden">
                        {tab.badge}
                      </span>
                    )}
                  </span>
                  <span className="truncate max-w-full">
                    {tab.mobileLabel ? (
                      <>
                        <span className="sm:hidden">{tab.mobileLabel}</span>
                        <span className="hidden sm:inline">{tab.label}</span>
                      </>
                    ) : (
                      tab.label
                    )}
                  </span>
                  {typeof tab.badge === 'number' && (
                    <span className="ml-0.5 hidden rounded-full bg-[#FFDD2D] px-1.5 py-0.5 text-[11px] font-semibold leading-none text-[#141517] tabular-nums sm:inline">
                      {tab.badge}
                    </span>
                  )}
                </button>
              )
            })}
          </div>
        </nav>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 sm:py-8">
        {activeTab === 'overview' && (
          <AdminOverviewTab
            overview={overview}
            loading={overviewLoading}
            error={overviewError}
            onRetry={loadOverview}
            onNavigateAdoptions={handleNavigateAdoptions}
            onNavigatePets={() => setActiveTab('pets')}
            onNavigateExpenses={() => setActiveTab('expenses')}
            onAddPet={openCreatePet}
            onAddExpense={openCreateExpense}
          />
        )}

        {activeTab === 'adoptions' && (
          <AdminAdoptionsTab
            token={token}
            pets={pets}
            statusFilter={adoptionStatusFilter}
            petIdFilter={adoptionPetIdFilter}
            onStatusFilterChange={setAdoptionStatusFilter}
            onPetIdFilterChange={setAdoptionPetIdFilter}
            onDataChanged={handleDataChanged}
            onUnauthorized={handleUnauthorized}
          />
        )}

        {activeTab === 'pets' && (
          <AdminPetsTab
            token={token}
            pets={pets}
            loading={petsLoading}
            error={petsError}
            onRetry={loadPets}
            onCreatePet={openCreatePet}
            onEditPet={openEditPet}
            onOpenPetAdoptions={handleOpenPetAdoptions}
            onDataChanged={handleDataChanged}
            onUnauthorized={handleUnauthorized}
          />
        )}

        {activeTab === 'expenses' && (
          <AdminExpensesTab
            token={token}
            pets={pets}
            refreshKey={expensesRefreshKey}
            onCreateExpense={openCreateExpense}
            onEditExpense={openEditExpense}
            onDataChanged={handleDataChanged}
            onUnauthorized={handleUnauthorized}
          />
        )}

        {activeTab === 'donations' && (
          <AdminDonationsTab
            token={token}
            pets={pets}
            onDataChanged={handleDataChanged}
            onUnauthorized={handleUnauthorized}
          />
        )}
      </main>

      <AdminPetModal
        open={petModalOpen}
        token={token}
        pet={editingPet}
        onClose={() => setPetModalOpen(false)}
        onUnauthorized={handleUnauthorized}
        onSuccess={(pet, mode) => {
          showToast(
            mode === 'create'
              ? `Питомец «${pet.name}» добавлен`
              : `Карточка «${pet.name}» обновлена`,
          )
          handleDataChanged()
        }}
      />

      <AdminExpenseModal
        open={expenseModalOpen}
        token={token}
        expense={editingExpense}
        pets={pets}
        onClose={() => setExpenseModalOpen(false)}
        onUnauthorized={handleUnauthorized}
        onSuccess={(result, mode) => {
          showToast(
            mode === 'create'
              ? `Расход #${result.expense.id} добавлен`
              : `Расход #${result.expense.id} обновлён`,
          )
          setExpensesRefreshKey((prev) => prev + 1)
          handleDataChanged()
        }}
      />
    </div>
  )
}

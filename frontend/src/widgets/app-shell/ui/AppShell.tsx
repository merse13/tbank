import { Link, NavLink, Outlet } from 'react-router-dom'
import { FileBarChart2, PawPrint, Plus } from 'lucide-react'

const navLinkClass = ({ isActive }: { isActive: boolean }) =>
  `relative inline-flex h-16 items-center px-1 text-[15px] font-medium transition-colors ${
    isActive
      ? 'text-[#141517] after:absolute after:right-0 after:bottom-0 after:left-0 after:h-[2px] after:bg-[#141517]'
      : 'text-[#5C6066] hover:text-[#141517]'
  }`

const mobileNavClass = ({ isActive }: { isActive: boolean }) =>
  `flex flex-1 flex-col items-center justify-center gap-1 py-2.5 text-[11px] font-medium transition-colors ${
    isActive ? 'text-[#141517]' : 'text-[#5C6066]'
  }`

export function AppShell() {
  return (
    <div className="flex min-h-screen flex-col bg-[#F7F6F2] text-[#141517]">
      <header className="sticky top-0 z-30 border-b border-[#E6E3DC] bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex min-h-16 max-w-6xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-2 sm:px-6 sm:py-0">
          <div className="flex min-w-0 items-center gap-8">
            <Link
              to="/"
              className="group flex shrink-0 items-center gap-2.5 text-lg font-semibold tracking-[-0.02em] text-[#141517]"
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#FFDD2D] p-1 transition-transform duration-200 group-hover:scale-105">
                <img
                  src="/logo.svg"
                  alt=""
                  aria-hidden="true"
                  className="h-full w-full object-contain"
                />
              </span>
              <span>Дай лапу</span>
            </Link>

            <nav
              aria-label="Основная навигация"
              className="hidden items-center gap-6 sm:flex"
            >
              <NavLink to="/" end className={navLinkClass}>
                Каталог питомцев
              </NavLink>
              <NavLink to="/reports" className={navLinkClass}>
                Отчёты и чеки
              </NavLink>
            </nav>
          </div>

          <Link
            to="/add-pet"
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#FFDD2D] px-3.5 py-2 text-sm font-semibold text-[#141517] transition-colors hover:bg-[#F5CF1B] sm:px-4"
          >
            <Plus className="h-4 w-4 stroke-[2.25]" aria-hidden="true" />
            <span className="hidden sm:inline">Добавить питомца</span>
            <span className="sm:hidden">Питомец</span>
          </Link>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 pt-6 pb-24 sm:px-6 sm:pt-9 sm:pb-14">
        <Outlet />
      </main>

      <footer className="hidden border-t border-[#E6E3DC] bg-white sm:block">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-2 px-6 py-5 text-xs text-[#5C6066] sm:flex-row sm:items-center">
          <p>
            Дай лапу · Демо-версия платформы прозрачной помощи приютам.
            Оплата симулируется, реальное списание средств не производится.
          </p>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <Link
              to="/reports"
              className="font-medium text-[#141517] underline decoration-[#D4D0C7] underline-offset-4 hover:decoration-[#141517]"
            >
              Открытый финансовый отчёт
            </Link>
            <Link
              to="/admin"
              className="font-medium text-[#5C6066] underline decoration-[#D4D0C7] underline-offset-4 hover:text-[#141517] hover:decoration-[#141517]"
            >
              Админ-панель
            </Link>
          </div>
        </div>
      </footer>

      <nav
        aria-label="Мобильная навигация"
        className="fixed right-0 bottom-0 left-0 z-30 flex border-t border-[#E6E3DC] bg-white/95 backdrop-blur-md pb-[env(safe-area-inset-bottom)] sm:hidden"
      >
        <NavLink to="/" end className={mobileNavClass}>
          <PawPrint className="h-5 w-5" aria-hidden="true" />
          <span>Каталог</span>
        </NavLink>
        <NavLink to="/reports" className={mobileNavClass}>
          <FileBarChart2 className="h-5 w-5" aria-hidden="true" />
          <span>Отчёты</span>
        </NavLink>
        <NavLink to="/add-pet" className={mobileNavClass}>
          <Plus className="h-5 w-5" aria-hidden="true" />
          <span>Добавить</span>
        </NavLink>
      </nav>
    </div>
  )
}

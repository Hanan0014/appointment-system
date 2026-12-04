import { CalendarDays, HeartPulse, LogOut, MessageSquare, Stethoscope, Users } from 'lucide-react'
import { NavLink, Outlet } from 'react-router'
import { useAuth } from '../auth'
import Avatar from './Avatar'
import { ToastProvider } from './Toast'

const links = [
  { to: '/', label: 'Appointments', icon: CalendarDays },
  { to: '/doctors', label: 'Doctors', icon: Stethoscope },
  { to: '/patients', label: 'Patients', icon: Users },
  { to: '/messages', label: 'Messages', icon: MessageSquare },
]

export default function Layout() {
  const { session, logout } = useAuth()
  return (
    <ToastProvider>
      <a
        href="#main"
        className="sr-only z-50 bg-focus px-4 py-2 font-semibold text-ink focus:not-sr-only focus:absolute focus:left-2 focus:top-2"
      >
        Skip to main content
      </a>
      <header className="bg-brand text-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-8 gap-y-2 px-4 py-3">
          <span className="flex items-center gap-2 text-lg font-bold">
            <HeartPulse aria-hidden className="size-6" />
            Clinic Appointments
          </span>
          <nav aria-label="Main" className="order-last flex w-full gap-1 overflow-x-auto sm:order-none sm:w-auto">
            {links.map(({ to, label, icon: Icon }) => (
              <NavLink
                key={to}
                to={to}
                end={to === '/'} // a doctor's own page still highlights Doctors
                className={({ isActive }) =>
                  `flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold ${
                    isActive ? 'bg-white text-brand-dark' : 'text-white hover:bg-white/15'
                  }`
                }
              >
                <Icon aria-hidden className="size-4" />
                {label}
              </NavLink>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-3 text-sm">
            <Avatar name={session?.name ?? ''} size="sm" />
            <span className="hidden font-medium sm:inline">{session?.name}</span>
            <button
              type="button"
              onClick={logout}
              className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/40 px-3 py-1.5 font-semibold hover:bg-white/15"
            >
              <LogOut aria-hidden className="size-4" />
              Sign out
            </button>
          </div>
        </div>
      </header>
      <main id="main" className="mx-auto max-w-7xl px-4 py-6 sm:py-8">
        <Outlet />
      </main>
    </ToastProvider>
  )
}

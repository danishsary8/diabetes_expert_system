import { NavLink } from 'react-router-dom'
import { FileText, GraduationCap, HeartPulse, House, Stethoscope } from 'lucide-react'
import { useLanguage } from '@/contexts/LanguageContext'
import { cn } from '@/lib/utils'

/*
 * App-style tab bar for patients on phones and tablets (hidden from lg up,
 * where the sidebar is visible). Its height is exposed as --bottom-nav-h in
 * styles/app.css so floating elements and page padding can clear it.
 */
const TABS = [
  { to: '/dashboard', key: 'home', fallback: 'Home', icon: House },
  { to: '/diagnosis', key: 'check', fallback: 'Check', icon: Stethoscope },
  { to: '/care-plan', key: 'care', fallback: 'Care plan', icon: HeartPulse },
  { to: '/my-results', key: 'results', fallback: 'Results', icon: FileText },
  { to: '/guide', key: 'guide', fallback: 'Guide', icon: GraduationCap },
]

export function PatientBottomNav() {
  const { t } = useLanguage()

  return (
    <nav
      aria-label={t('navShort.label', 'Main')}
      className="patient-bottom-nav fixed inset-x-0 bottom-0 z-[60] border-t border-slate-200/80 bg-white/95 backdrop-blur-md lg:hidden dark:border-night-border dark:bg-night-surface/95"
    >
      <ul className="mx-auto grid max-w-xl grid-cols-5">
        {TABS.map(({ to, key, fallback, icon: Icon }) => (
          <li key={to}>
            <NavLink
              to={to}
              className={({ isActive }) =>
                cn(
                  'group flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary-500',
                  isActive ? 'text-primary-700 dark:text-primary-300' : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                )
              }
            >
              {({ isActive }) => (
                <>
                  <span
                    className={cn(
                      'flex h-8 w-14 items-center justify-center rounded-full transition-colors',
                      isActive ? 'bg-primary-100 dark:bg-primary-900/60' : 'group-hover:bg-slate-100 dark:group-hover:bg-night-elevated'
                    )}
                  >
                    <Icon className="h-5 w-5" strokeWidth={isActive ? 2.4 : 2} aria-hidden="true" />
                  </span>
                  <span className="max-w-full truncate px-1 leading-none">{t(`navShort.${key}`, fallback)}</span>
                </>
              )}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  )
}

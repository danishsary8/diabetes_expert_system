// Small display pieces of the result page: evidence gauge, lab indicator
// card and section frame.
import { StatusBadge } from '@/components/ui'
import { getGaugeColor, toReadableLabel } from './result-helpers'

export function EvidenceRangeGauge({ score = 0, level = 'low' }) {
  const safeScore = Math.max(0, Math.min(100, Number(score) || 0))
  const gaugeColor = getGaugeColor(safeScore)
  const arcPath = 'M 10 66 A 54 54 0 0 1 118 66'

  return (
    <div className="w-full shrink-0 sm:w-[150px]">
      <svg viewBox="0 0 128 80" className="h-[80px] w-[128px]">
        <path
          d={arcPath}
          pathLength="100"
          fill="none"
          strokeWidth="10"
          strokeLinecap="round"
          className="stroke-slate-200 dark:stroke-slate-700"
        />
        <path
          d={arcPath}
          pathLength="100"
          fill="none"
          strokeWidth="10"
          strokeLinecap="round"
          className={`${gaugeColor.light} dark:${gaugeColor.dark}`}
          strokeDasharray={`${safeScore} 100`}
        />
      </svg>
      <div className="-mt-8 text-center mr-4">
        <p className="text-xl font-extrabold leading-none text-slate-900 dark:text-slate-100">{safeScore} / 100</p>
        <p className="mt-1 text-xs font-bold uppercase tracking-wide text-slate-500">{toReadableLabel(level)}</p>
      </div>
    </div>
  )
}

export function LabIndicatorCard({ title, valueLabel, status, subtitle, pointerPercent, ticks, icon: Icon }) {
  const markerPercent = pointerPercent == null
    ? null
    : Math.max(1.5, Math.min(98.5, Number(pointerPercent)))
  return (
    <div className="min-w-0 rounded-xl border border-slate-200/80 bg-white p-4 dark:border-slate-800/80 dark:bg-night-surface/50">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex items-center gap-2">
          {Icon && <Icon className="h-4 w-4 text-slate-600 dark:text-slate-400" />}
          <p className="break-words text-sm font-semibold leading-snug text-slate-900 dark:text-slate-100">{title}</p>
        </div>
        <StatusBadge tone={status.tone} size="sm">{status.label}</StatusBadge>
      </div>

      <p className="mt-2.5 break-words text-2xl font-bold leading-none text-slate-900 dark:text-slate-100">{valueLabel}</p>

      <div className="mt-4">
        <div className="relative h-2 rounded-full bg-slate-200 dark:bg-slate-700">
          <div className="absolute inset-0 overflow-hidden rounded-full">
            <div className="h-full w-1/3 bg-emerald-500" />
            <div className="absolute left-1/3 top-0 h-full w-1/3 bg-amber-400" />
            <div className="absolute right-0 top-0 h-full w-1/3 bg-red-500" />
          </div>
          {markerPercent != null ? (
            <span
              className="pointer-events-none absolute -top-4 -translate-x-1/2 text-base leading-none text-red-600 drop-shadow-xs dark:text-red-400"
              style={{ left: `${markerPercent}%` }}
            >
              ▼
            </span>
          ) : null}
        </div>

        <div className="mt-1.5 grid grid-cols-3 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
          {ticks.map((tick) => (
            <span key={tick} className="text-center">{tick}</span>
          ))}
        </div>
      </div>

      <p className="mt-2.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">{subtitle}</p>
    </div>
  )
}

export const SECTION_TONES = {
  cyan: 'from-cyan-500 to-teal-500 shadow-cyan-500/30',
  emerald: 'from-emerald-500 to-teal-600 shadow-emerald-500/30',
  sky: 'from-sky-500 to-indigo-500 shadow-sky-500/30',
  rose: 'from-rose-500 to-orange-400 shadow-rose-500/30',
  amber: 'from-amber-400 to-orange-500 shadow-orange-500/30',
  indigo: 'from-indigo-500 to-violet-500 shadow-indigo-500/30',
  slate: 'from-slate-500 to-slate-700 shadow-slate-500/30',
}

export function SurfaceSection({ title, subtitle, children, icon: Icon, action, className = '', tone = 'cyan' }) {
  return (
    <section className={`space-y-2.5 ${className}`}>
      {title && (
        <div className="flex flex-wrap items-center justify-between gap-2.5 px-1">
          <div className="flex items-center gap-2.5">
            {Icon && (
              <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br text-white shadow-md ${SECTION_TONES[tone] || SECTION_TONES.cyan}`}>
                <Icon className="h-4.5 w-4.5" />
              </div>
            )}
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white sm:text-lg">
                {title}
              </h3>
              {subtitle && (
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 sm:text-sm">
                  {subtitle}
                </p>
              )}
            </div>
          </div>
          {action && <div>{action}</div>}
        </div>
      )}
      <div className="patient-card overflow-hidden p-5 sm:p-6">
        {children}
      </div>
    </section>
  )
}

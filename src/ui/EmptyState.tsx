import type { ReactNode } from 'react'

interface EmptyStateProps {
  title: string
  description?: string
  icon?: ReactNode
  action?: ReactNode
  className?: string
  /** compact = panel-sized; default fills available area */
  compact?: boolean
}

export function EmptyState({
  title,
  description,
  icon,
  action,
  className = '',
  compact = false,
}: EmptyStateProps) {
  return (
    <div
      className={
        `nacs-empty ${compact ? 'min-h-[5rem] py-5' : 'min-h-[8rem] py-10'} ${className}`
      }
      role="status"
      aria-live="polite"
    >
      {icon ? (
        <div className="text-[#5e6673] text-[1.35rem] opacity-90 leading-none" aria-hidden>
          {icon}
        </div>
      ) : (
        <div
          className="w-9 h-9 rounded-xl border border-white/[0.06] bg-white/[0.02] flex items-center justify-center text-[#5e6673] text-sm"
          aria-hidden
        >
          ···
        </div>
      )}
      <div className="text-[12px] text-[#eaecef] font-semibold tracking-tight">{title}</div>
      {description ? (
        <p className="text-[11px] text-[#848e9c] max-w-[17rem] leading-relaxed">{description}</p>
      ) : null}
      {action ? <div className="mt-1.5 flex flex-wrap items-center justify-center gap-2">{action}</div> : null}
    </div>
  )
}

import type { ReactNode } from 'react'

interface TooltipProps {
  tip: string
  children: ReactNode
  className?: string
}

/** CSS tooltip — hover / focus. Prefer native title for dense tables. */
export function Tooltip({ tip, children, className = '' }: TooltipProps) {
  return (
    <span className={`nacs-tooltip inline-flex ${className}`} data-tip={tip}>
      {children}
    </span>
  )
}

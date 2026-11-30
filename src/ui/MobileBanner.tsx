import { useState } from 'react'
import { useMobileLayout } from '@/layout/useMobileLayout'

const DISMISS = 'tt-mobile-banner:v1'

export function MobileBanner() {
  const mobile = useMobileLayout()
  const [hidden, setHidden] = useState(() => {
    try {
      return sessionStorage.getItem(DISMISS) === '1'
    } catch {
      return false
    }
  })

  if (!mobile || hidden) return null

  return (
    <div
      className="shrink-0 z-50 border-b border-[#f0b90b]/40 bg-[#1a1508] px-3 py-2 flex items-start gap-2 text-[11px] text-[#eaecef]"
      role="status"
    >
      <span className="text-[#f0b90b] font-semibold shrink-0">Desktop-first</span>
      <p className="flex-1 leading-snug text-[#848e9c]">
        Il desk multi-panel è pensato per monitor desktop. Su telefono restano accesso, piani e lettura
        limitata — non l’esperienza completa di trading.
      </p>
      <button
        type="button"
        className="shrink-0 text-[#f0b90b] font-medium underline"
        onClick={() => {
          try {
            sessionStorage.setItem(DISMISS, '1')
          } catch {
            /* */
          }
          setHidden(true)
        }}
      >
        Continua
      </button>
    </div>
  )
}

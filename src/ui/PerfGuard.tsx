/** Soft notice when the desk has many panels — no developer hard-cap jargon. */

import { useLayoutStore } from '@/stores/layoutStore'
import { useLocale } from '@/i18n'
import { MAX_CHART_PANELS, MAX_WIDGETS, SOFT_PANEL_WARN } from '@/ui/deskLimits'

export { MAX_CHART_PANELS, MAX_WIDGETS } from '@/ui/deskLimits'

export function PerfGuard() {
  const n = useLayoutStore((s) => s.panels.length + s.widgets.length)
  const { t } = useLocale()
  if (n < SOFT_PANEL_WARN) return null
  const heavy = n >= Math.floor((MAX_WIDGETS + MAX_CHART_PANELS) * 0.85)
  return (
    <div
      className="fixed top-12 left-1/2 -translate-x-1/2 z-[46] max-w-md px-3 py-1.5 rounded-lg border border-[#f0b90b]/40 bg-[#1a1508]/95 text-[11px] text-[#f0b90b] shadow-lg backdrop-blur-sm"
      role="status"
    >
      {t('perf.panelWarn')}
      {heavy
        ? ' — chiudi i pannelli non usati per mantenere il desk reattivo.'
        : ` (${n} aperti)`}
    </div>
  )
}

/**
 * Finestra distaccata multi-schermo: chart singolo o widget.
 */

import { useEffect } from 'react'
import type { DetachConfig } from '@/layout/detachPanel'
import { ChartPanel } from '@/charts/ChartPanel'
import { renderWidget } from '@/layout/PanelGrid'
import { ErrorBoundary } from '@/ui/ErrorBoundary'
import { WidgetChartLinkShell } from '@/hooks/ChartLinkContext'
import { useMarketStore } from '@/stores/marketStore'
import type { ChartPanelConfig } from '@/types'

export function DetachedSurface({ config }: { config: DetachConfig }) {
  useEffect(() => {
    document.title =
      config.type === 'chart'
        ? `${config.symbol} · NACS`
        : `${config.title} · NACS`
  }, [config])

  if (config.type === 'chart') {
    return <DetachedChart config={config} />
  }

  return (
    <div className="h-full w-full flex flex-col bg-[var(--nacs-bg,#0b0e11)] text-[var(--nacs-text,#eaecef)]">
      <div className="shrink-0 px-3 py-2 border-b border-[var(--nacs-border,#1e2329)] text-[12px] font-semibold tracking-wide">
        {config.title}
        <span className="ml-2 text-[10px] text-[#848e9c] font-normal">multi-schermo</span>
      </div>
      <div className="flex-1 min-h-0">
        <ErrorBoundary name={`detach-${config.kind}`}>
          <WidgetChartLinkShell>{renderWidget(config.kind)}</WidgetChartLinkShell>
        </ErrorBoundary>
      </div>
    </div>
  )
}

function DetachedChart({
  config,
}: {
  config: Extract<DetachConfig, { type: 'chart' }>
}) {
  const setSymbol = useMarketStore((s) => s.setSymbol)
  const setInterval = useMarketStore((s) => s.setInterval)
  const loadHistorical = useMarketStore((s) => s.loadHistorical)
  const startLive = useMarketStore((s) => s.startLive)

  useEffect(() => {
    setSymbol(config.symbol)
    setInterval(config.interval)
    void loadHistorical()
    startLive()
  }, [config.symbol, config.interval, config.exchange, setSymbol, setInterval, loadHistorical, startLive])

  const panel: ChartPanelConfig = {
    id: 'detach-chart',
    symbol: config.symbol,
    interval: config.interval,
    exchange: config.exchange,
    syncGroup: null,
  }

  return (
    <div className="h-full w-full bg-[var(--nacs-bg,#0b0e11)]">
      <ChartPanel config={panel} />
    </div>
  )
}

/** Panel grid – charts + widgets */
import { useMemo } from 'react'
import { Responsive, WidthProvider } from 'react-grid-layout'
import { useLayoutStore, WIDGET_META } from '@/stores/layoutStore'
import { ChartPanel } from '@/charts/ChartPanel'
import { OrderBookWidget } from '@/ui/OrderBookWidget'
import { VirtualizedTape } from '@/ui/VirtualizedTape'
import { ExecutionBar } from '@/trading'
import { AlertPanel } from '@/alerts'
import { JournalPanel } from '@/journal'
import { BloombergTerminal } from '@/ui/BloombergTerminal'
import { WatchlistPanel } from '@/ui/WatchlistPanel'
import { AiAnalysisPanel } from '@/ui/AiAnalysisPanel'
import { WalletPanel } from '@/wallet/WalletPanel'
import { BotsPanel } from '@/bots/BotsPanel'
import { AdminPanel } from '@/auth/AdminPanel'
import { PlansPanel } from '@/billing/PlansPanel'
import { LiquidityPanel } from '@/ui/liquidity/LiquidityPanel'
import { BacktestPanel } from '@/bots/backtest/BacktestPanel'
import { LiveKeysPanel } from '@/live/LiveKeysPanel'
import { PluginIndicatorPanel } from '@/plugins/PluginIndicatorPanel'
import { MicrostructurePanel } from '@/analysis/microstructure/MicrostructurePanel'
import { Viz3DPanel } from '@/analysis/viz3d'
import { QuantLabPanel } from '@/panels/quantlab/QuantLabPanel'
import { BattlefieldPanel } from '@/panels/battlefield/BattlefieldPanel'
import { OrderBlockPanel } from '@/panels/orderblock/OrderBlockPanel'
import { OrderflowHeatmapPanel } from '@/panels/orderflow'
import { NewsPanel } from '@/panels/news'
import { CalendarPanel } from '@/panels/calendar'
import { LiveTvPanel } from '@/panels/livetv'
import { LearnPanel } from '@/panels/learn'
import { OpsHealthPanel } from '@/panels/ops'
import { OnchainPanel } from '@/panels/onchain'
import { OpsScannerPanel } from '@/panels/opscanner'
import { DrawToolsPanel } from '@/panels/tools'
import {
  DeepPrintPanel,
  VolumeProfilePanel,
  DomPanel,
  FootprintPanel,
  ClusterChartPanel,
  TpoChartPanel,
  GammaPanel,
  CvdPanel,
  AbsorptionPanel,
  ImbalancePanel,
  DeepTradesPanel,
  OfiPanel,
  CyclesViewPanel,
  IcebergPanel,
} from '@/panels/instruments'
import { FuturesMetricsPanel } from '@/ui/FuturesMetricsPanel'
import { LargeTradesWidget } from '@/ui/OrderBookWidget'
import { getRegisteredPanel } from '@/panels'
import type { WidgetKind } from '@/types'
import { WidgetChartLinkShell } from '@/hooks/ChartLinkContext'
import { ErrorBoundary } from '@/ui/ErrorBoundary'
import { detachWidgetPanel } from '@/layout/detachPanel'
import 'react-grid-layout/css/styles.css'
import 'react-resizable/css/styles.css'

const ResponsiveGrid = WidthProvider(Responsive)

export function renderWidget(kind: WidgetKind) {
  switch (kind) {
    case 'paper':
      return <ExecutionBar />
    case 'book':
      return <OrderBookWidget />
    case 'tape':
      return <VirtualizedTape />
    case 'alerts':
      return <AlertPanel />
    case 'journal':
      return <JournalPanel />
    case 'terminal':
      return <BloombergTerminal />
    case 'watchlist':
      return <WatchlistPanel />
    case 'ai':
      return <AiAnalysisPanel />
    case 'wallet':
      return <WalletPanel />
    case 'bots':
      return <BotsPanel />
    case 'admin':
      return <AdminPanel />
    case 'plans':
      return <PlansPanel />
    case 'liquidity':
      return <LiquidityPanel />
    case 'backtest':
      return <BacktestPanel />
    case 'livekeys':
      return <LiveKeysPanel />
    case 'plugins':
      return <PluginIndicatorPanel />
    case 'micro':
      return <MicrostructurePanel />
    case 'viz3d':
      return <Viz3DPanel />
    case 'news':
      return <NewsPanel />
    case 'calendar':
      return <CalendarPanel />
    case 'livetv':
      return <LiveTvPanel />
    case 'learn':
      return <LearnPanel />
    case 'ops':
      return <OpsHealthPanel />
    case 'onchain':
      return <OnchainPanel />
    case 'quantlab':
      return <QuantLabPanel />
    case 'battlefield':
      return <BattlefieldPanel />
    case 'orderblock':
      return <OrderBlockPanel />
    case 'draw':
      return <DrawToolsPanel />
    case 'orderflow':
      return <OrderflowHeatmapPanel />
    case 'cycles':
      return <CyclesViewPanel />
    case 'deepprint':
      return <DeepPrintPanel />
    case 'volprofile':
      return <VolumeProfilePanel />
    case 'domladder':
      return <DomPanel />
    case 'footprint':
      return <FootprintPanel />
    case 'cluster':
      return <ClusterChartPanel />
    case 'tpo':
      return <TpoChartPanel />
    case 'gex':
      return <GammaPanel />
    case 'cvd':
      return <CvdPanel />
    case 'absorption':
      return <AbsorptionPanel />
    case 'imbalance':
      return <ImbalancePanel />
    case 'deeptrades':
      return <DeepTradesPanel />
    case 'ofi':
      return <OfiPanel />
    case 'iceberg':
      return <IcebergPanel />
    case 'opscanner':
      return <OpsScannerPanel />
    case 'large':
      return <LargeTradesWidget />
    case 'futures':
      return <FuturesMetricsPanel />
    default: {
      const reg = getRegisteredPanel(kind)
      if (reg) return reg()
      return (
        <div className="p-3 text-[11px] text-[#848e9c]">Pannello non disponibile: {kind}</div>
      )
    }
  }
}

export function PanelGrid({ width }: { width?: number }) {
  const panels = useLayoutStore((s) => s.panels)
  const widgets = useLayoutStore((s) => s.widgets)
  const layout = useLayoutStore((s) => s.layout)
  const removeWidget = useLayoutStore((s) => s.removeWidget)
  const setLayout = useLayoutStore((s) => s.setLayout)

  const layouts = useMemo(
    () => ({ lg: layout, md: layout, sm: layout, xs: layout, xxs: layout }),
    [layout]
  )

  return (
    <div className="h-full w-full flex flex-col min-h-0">
      <ResponsiveGrid
        className="layout"
        layouts={layouts}
        breakpoints={{ lg: 1200, md: 996, sm: 768, xs: 480, xxs: 0 }}
        cols={{ lg: 12, md: 12, sm: 6, xs: 4, xxs: 2 }}
        rowHeight={24}
        width={width || 1200}
        onLayoutChange={(l) => setLayout(l)}
        draggableHandle=".panel-drag-handle"
        isResizable
        useCSSTransforms
        compactType="vertical"
        preventCollision={false}
        resizeHandles={['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw']}
      >
        {panels.map((p) => (
          <div
            key={p.id}
            data-panel-id={p.id}
            className="nacs-widget-shell overflow-visible"
          >
            <ChartPanel config={p} />
          </div>
        ))}
        {widgets.map((w) => (
          <div
            key={w.id}
            data-panel-id={w.id}
            className="nacs-widget-shell overflow-visible flex flex-col"
          >
            <div className="panel-drag-handle nacs-widget-title cursor-move select-none min-h-[34px] gap-1">
              <span className="truncate font-semibold tracking-wide text-[#c8d0dc] flex-1">{w.title}</span>
              <button
                type="button"
                className="shrink-0 flex items-center justify-center w-7 h-7 rounded-lg border border-white/10 bg-white/[0.03] text-[#848e9c] text-[11px] font-bold leading-none hover:bg-[#f0b90b]/15 hover:border-[#f0b90b]/40 hover:text-[#f0b90b]"
                title="Apri su altro schermo"
                aria-label="Multi schermo"
                onClick={(e) => {
                  e.stopPropagation()
                  detachWidgetPanel(w.kind, w.title || w.kind)
                }}
                onMouseDown={(e) => e.stopPropagation()}
                onTouchStart={(e) => e.stopPropagation()}
              >
                ⧉
              </button>
              <button
                type="button"
                className="shrink-0 flex items-center justify-center w-7 h-7 rounded-lg border border-white/10 bg-white/[0.03] text-[#f2556d] text-sm font-bold leading-none hover:bg-[#f2556d]/15 hover:border-[#f2556d]/40 active:scale-95"
                title="Chiudi pannello"
                aria-label="Chiudi pannello"
                onClick={(e) => {
                  e.stopPropagation()
                  removeWidget(w.id)
                }}
                onMouseDown={(e) => e.stopPropagation()}
                onTouchStart={(e) => e.stopPropagation()}
              >
                ×
              </button>
            </div>
            <div className="flex-1 min-h-0 overflow-hidden flex flex-col">
              <ErrorBoundary name={w.kind}>
                <WidgetChartLinkShell>{renderWidget(w.kind)}</WidgetChartLinkShell>
              </ErrorBoundary>
            </div>
          </div>
        ))}
      </ResponsiveGrid>
    </div>
  )
}

void WIDGET_META

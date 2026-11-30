import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { Layout } from 'react-grid-layout'
import type { Interval, WidgetKind } from '@/types'
import { DEFAULT_SYMBOL, DEFAULT_INTERVAL } from '@/data/symbols'

export type ChartPanelConfig = {
  id: string
  symbol: string
  interval: Interval
  exchange?: string
}

export type WidgetConfig = {
  id: string
  kind: WidgetKind
  title: string
}

export const WIDGET_META: Record<
  WidgetKind,
  { title: string; minW: number; minH: number; defaultW: number; defaultH: number }
> = {
  paper: { title: 'Paper / Execution', minW: 3, minH: 6, defaultW: 4, defaultH: 10 },
  book: { title: 'Order Book', minW: 2, minH: 6, defaultW: 3, defaultH: 12 },
  tape: { title: 'Time & Sales', minW: 2, minH: 6, defaultW: 3, defaultH: 12 },
  alerts: { title: 'Alerts', minW: 2, minH: 4, defaultW: 3, defaultH: 8 },
  journal: { title: 'Journal', minW: 3, minH: 6, defaultW: 4, defaultH: 10 },
  terminal: { title: 'Terminal', minW: 3, minH: 6, defaultW: 5, defaultH: 12 },
  watchlist: { title: 'Watchlist', minW: 2, minH: 6, defaultW: 3, defaultH: 12 },
  ai: { title: 'AI Analysis', minW: 3, minH: 6, defaultW: 4, defaultH: 10 },
  wallet: { title: 'Wallet', minW: 2, minH: 5, defaultW: 3, defaultH: 9 },
  bots: { title: 'Bots', minW: 3, minH: 6, defaultW: 4, defaultH: 10 },
  admin: { title: 'Admin', minW: 3, minH: 8, defaultW: 5, defaultH: 14 },
  plans: { title: 'Piani e account', minW: 3, minH: 8, defaultW: 5, defaultH: 14 },
  liquidity: { title: 'Liquidity', minW: 3, minH: 6, defaultW: 4, defaultH: 10 },
  backtest: { title: 'Backtest', minW: 3, minH: 6, defaultW: 5, defaultH: 12 },
  livekeys: { title: 'Live Keys', minW: 3, minH: 6, defaultW: 4, defaultH: 10 },
  plugins: { title: 'Plugins', minW: 2, minH: 5, defaultW: 3, defaultH: 8 },
  micro: { title: 'Microstructure', minW: 3, minH: 6, defaultW: 4, defaultH: 10 },
  viz3d: { title: '3D Viz', minW: 3, minH: 6, defaultW: 5, defaultH: 12 },
  quantlab: { title: 'Quant Lab', minW: 3, minH: 6, defaultW: 5, defaultH: 12 },
  battlefield: { title: 'Battlefield', minW: 3, minH: 6, defaultW: 5, defaultH: 12 },
  news: { title: 'News', minW: 2, minH: 6, defaultW: 3, defaultH: 10 },
  calendar: { title: 'Calendar', minW: 2, minH: 5, defaultW: 3, defaultH: 9 },
  livetv: { title: 'Live TV', minW: 3, minH: 6, defaultW: 4, defaultH: 10 },
  learn: { title: 'Learn', minW: 3, minH: 6, defaultW: 4, defaultH: 10 },
  ops: { title: 'Ops Health', minW: 2, minH: 5, defaultW: 3, defaultH: 8 },
  opscanner: { title: 'Ops Scanner', minW: 3, minH: 6, defaultW: 4, defaultH: 10 },
  onchain: { title: 'On-chain', minW: 3, minH: 6, defaultW: 4, defaultH: 10 },
  draw: { title: 'Draw Tools', minW: 2, minH: 5, defaultW: 3, defaultH: 8 },
  deepprint: { title: 'Deep Print', minW: 3, minH: 6, defaultW: 4, defaultH: 10 },
  volprofile: { title: 'Volume Profile', minW: 3, minH: 6, defaultW: 4, defaultH: 10 },
  domladder: { title: 'DOM Ladder', minW: 2, minH: 8, defaultW: 3, defaultH: 14 },
  footprint: { title: 'Footprint', minW: 3, minH: 6, defaultW: 5, defaultH: 12 },
  cluster: { title: 'Cluster', minW: 3, minH: 6, defaultW: 5, defaultH: 12 },
  tpo: { title: 'TPO', minW: 3, minH: 6, defaultW: 5, defaultH: 12 },
  gex: { title: 'GEX / Gamma', minW: 3, minH: 6, defaultW: 4, defaultH: 10 },
  cvd: { title: 'CVD', minW: 2, minH: 5, defaultW: 3, defaultH: 9 },
  absorption: { title: 'Absorption', minW: 2, minH: 5, defaultW: 3, defaultH: 9 },
  imbalance: { title: 'Imbalance', minW: 2, minH: 5, defaultW: 3, defaultH: 9 },
  deeptrades: { title: 'Deep Trades', minW: 2, minH: 6, defaultW: 3, defaultH: 10 },
  ofi: { title: 'OFI', minW: 2, minH: 5, defaultW: 3, defaultH: 9 },
  cycles: { title: 'Cycles', minW: 3, minH: 6, defaultW: 4, defaultH: 10 },
  iceberg: { title: 'Iceberg', minW: 2, minH: 5, defaultW: 3, defaultH: 9 },
  futures: { title: 'Futures Metrics', minW: 2, minH: 5, defaultW: 3, defaultH: 9 },
  large: { title: 'Large Trades', minW: 2, minH: 6, defaultW: 3, defaultH: 10 },
  orderblock: { title: 'Order Block', minW: 3, minH: 8, defaultW: 5, defaultH: 14 },
}

type LayoutState = {
  panels: ChartPanelConfig[]
  widgets: WidgetConfig[]
  layout: Layout[]
  primaryPanelId: string
  addChart: (symbol?: string, interval?: Interval) => void
  removePanel: (id: string) => void
  updatePanel: (id: string, patch: Partial<ChartPanelConfig>) => void
  addWidget: (kind: WidgetKind) => void
  removeWidget: (id: string) => void
  setLayout: (layout: Layout[]) => void
  setPrimaryPanelId: (id: string) => void
}

function uid(prefix: string) {
  return `${prefix}-${Math.random().toString(36).slice(2, 9)}`
}

const defaultPanel: ChartPanelConfig = {
  id: 'chart-main',
  symbol: DEFAULT_SYMBOL,
  interval: DEFAULT_INTERVAL,
}

const defaultLayout: Layout[] = [
  { i: 'chart-main', x: 0, y: 0, w: 8, h: 16, minW: 4, minH: 8 },
]

export const useLayoutStore = create<LayoutState>()(
  persist(
    (set, get) => ({
      panels: [defaultPanel],
      widgets: [],
      layout: defaultLayout,
      primaryPanelId: 'chart-main',

      addChart: (symbol = DEFAULT_SYMBOL, interval = DEFAULT_INTERVAL) => {
        const id = uid('chart')
        const { panels, layout } = get()
        const maxY = layout.reduce((m, l) => Math.max(m, l.y + l.h), 0)
        set({
          panels: [...panels, { id, symbol, interval }],
          layout: [
            ...layout,
            { i: id, x: 0, y: maxY, w: 6, h: 12, minW: 4, minH: 8 },
          ],
        })
      },

      removePanel: (id) => {
        const { panels, layout, primaryPanelId } = get()
        if (panels.length <= 1) return
        const next = panels.filter((p) => p.id !== id)
        set({
          panels: next,
          layout: layout.filter((l) => l.i !== id),
          primaryPanelId: primaryPanelId === id ? next[0].id : primaryPanelId,
        })
      },

      updatePanel: (id, patch) => {
        set({
          panels: get().panels.map((p) => (p.id === id ? { ...p, ...patch } : p)),
        })
      },

      addWidget: (kind) => {
        const meta = WIDGET_META[kind]
        if (!meta) return
        const id = uid(kind)
        const { widgets, layout } = get()
        const maxY = layout.reduce((m, l) => Math.max(m, l.y + l.h), 0)
        set({
          widgets: [...widgets, { id, kind, title: meta.title }],
          layout: [
            ...layout,
            {
              i: id,
              x: 0,
              y: maxY,
              w: meta.defaultW,
              h: meta.defaultH,
              minW: meta.minW,
              minH: meta.minH,
            },
          ],
        })
      },

      removeWidget: (id) => {
        set({
          widgets: get().widgets.filter((w) => w.id !== id),
          layout: get().layout.filter((l) => l.i !== id),
        })
      },

      setLayout: (layout) => set({ layout }),
      setPrimaryPanelId: (id) => set({ primaryPanelId: id }),
    }),
    { name: 'nacs-layout-v1' }
  )
)

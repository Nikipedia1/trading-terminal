/**
 * Tipi per public/orderflow-heatmap.js (UMD locale, zero dipendenze).
 * Non modificare il .js: solo questa API pubblica.
 */

export type HeatmapStatusState =
  | 'connecting'
  | 'live'
  | 'down'
  | 'error'
  | 'demo'

export interface HeatmapTrade {
  price: number
  qty: number
  side: 'buy' | 'sell'
  time?: number
}

export interface HeatmapBook {
  bids: Map<number, number>
  asks: Map<number, number>
}

export interface HeatmapEmit {
  trade: (t: HeatmapTrade) => void
  status: (state: HeatmapStatusState, detail?: string) => void
}

export interface HeatmapProviderHandle {
  book: () => HeatmapBook | null
  close: () => void
  backfill?: (slotMs: number, sample: (t: number) => void) => void
}

export type HeatmapProvider = (
  symbol: string,
  emit: HeatmapEmit
) => HeatmapProviderHandle

export interface HeatmapStatus {
  state: HeatmapStatusState
  detail?: string
  symbol: string
  /** true solo se feed live e book affidabile */
  live: boolean
  isDemo?: boolean
  mid?: number
  last?: number | null
  bid?: number
  ask?: number
}

export interface HeatmapPriceDetail extends HeatmapStatus {
  price: number
  /** live=false se pausa, storico, demo o feed non aggiornato — NON usare per ordini */
  live: boolean
}

export interface HeatmapAlert {
  type?: string
  text?: string
  demo?: boolean
  price?: number
}

export interface HeatmapInstance {
  setSymbol: (symbol: string) => void
  setOptions: (partial: Record<string, unknown>) => void
  getOptions: () => Record<string, unknown>
  getStatus: () => HeatmapStatus
  pause: (on?: boolean) => void
  center: () => void
  reconnect: () => void
  preset?: (name: string) => void
  destroy: () => void
}

export interface HeatmapCreateOptions {
  symbol?: string
  symbols?: string[]
  market?: 'spot' | 'futures' | string
  /** Produzione: sempre 'never' */
  demo?: 'never' | 'fallback' | 'always'
  fallbackMs?: number
  provider?: HeatmapProvider
  persistKey?: string
  theme?: 'bookmap' | 'inferno' | 'chiaro' | 'daltonici' | string
  maxFps?: number
  data?: Partial<{
    slotMs: number
    historyMinutes: number
    levels: number
    tickSize: number
  }>
  view?: Partial<{
    columnMs: number
    group: number
    rowHeight: number
    colWidth: number
    rangePct: number
    contrast: number
    percentile: number
    gamma: number
    followPrice: boolean
    rightGapPct: number
  }>
  bubbles?: Partial<{
    show: boolean
    minRatio: number
    size: number
    maxRadius: number
    style: 'sphere' | 'flat' | 'ring'
    labels?: boolean
  }>
  panels?: Partial<{
    toolbar: boolean
    quickControls: boolean
    dom: boolean
    domWidth: number
    volume: boolean
    volumeHeight: number
    cvd: boolean
    bidAsk: boolean
    lastPrice: boolean
    timeGrid: boolean
    crosshair: boolean
    profile: boolean
    tape: boolean
    tools: boolean
    volumeMode: string
    axisWidth: number
  }>
  analysis?: Partial<{
    walls: boolean
    wallMult: number
    wallMinSec: number
    icebergs: boolean
    absorption: boolean
    vwap: boolean
  }>
  alerts?: Partial<{
    enabled: boolean
    sound: boolean
    bigTrade: boolean
    imbalance: boolean
    walls: boolean
    levels: boolean
  }>
  colors?: Record<string, string | string[]>
  font?: { family?: string; size?: number }
  locale?: string
  timeZone?: string
  labels?: Record<string, string>
  onPrice?: (d: HeatmapPriceDetail) => void
  onStatus?: (s: HeatmapStatus) => void
  onTrade?: (t: HeatmapTrade) => void
  onAlert?: (a: HeatmapAlert) => void
}

export interface OrderflowHeatmapApi {
  create: (el: HTMLElement, options?: HeatmapCreateOptions) => HeatmapInstance
  multi?: (el: HTMLElement, options?: HeatmapCreateOptions) => unknown
  providers: {
    binance: (opts?: Record<string, unknown>) => HeatmapProvider
    binanceFutures?: (opts?: Record<string, unknown>) => HeatmapProvider
    demo?: (opts?: Record<string, unknown>) => HeatmapProvider
  }
  themes?: Record<string, unknown>
  defaults?: Record<string, unknown>
  presets?: {
    base?: Record<string, unknown>
    completo?: Record<string, unknown>
    [k: string]: Record<string, unknown> | undefined
  }
  util?: {
    validate?: (c: unknown) => unknown
    inferTick?: (book: HeatmapBook) => number
    nice?: (v: number) => number
  }
}

declare const OrderflowHeatmap: OrderflowHeatmapApi
export default OrderflowHeatmap

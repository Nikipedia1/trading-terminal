/**
 * Order Flow Heatmap — local UMD (public/orderflow-heatmap.js) + React shell.
 * WidgetKind: orderflow
 */

import { useEffect, useRef, useCallback, useState, useMemo } from 'react'
import type {
  HeatmapInstance,
  HeatmapPriceDetail,
  HeatmapStatus,
  OrderflowHeatmapApi,
} from '@/lib/orderflow-heatmap'
import { loadOrderflowHeatmap } from '@/lib/loadOrderflowHeatmap'
import { useChartLink } from '@/hooks/useChartLink'
import { ChartLinkBar } from '@/ui/ChartLinkBar'

const MIN_HEIGHT = 480
const PERSIST_KEY = 'nacs-orderflow-heatmap-v4'

type OptBag = {
  theme: string
  market: 'spot' | 'futures'
  view: {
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
  }
  bubbles: {
    show: boolean
    style: string
    minRatio: number
    size: number
    maxRadius: number
    labels: boolean
  }
  panels: {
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
  }
  analysis: {
    walls: boolean
    wallMult: number
    wallMinSec: number
    icebergs: boolean
    absorption: boolean
    vwap: boolean
  }
  alerts: {
    enabled: boolean
    sound: boolean
    bigTrade: boolean
    imbalance: boolean
    walls: boolean
    levels: boolean
  }
}

const DEFAULT_UI: OptBag = {
  theme: 'bookmap',
  market: 'spot',
  view: {
    columnMs: 1000,
    group: 0,
    rowHeight: 5,
    colWidth: 4,
    rangePct: 0.3,
    contrast: 1,
    percentile: 97,
    gamma: 0.65,
    followPrice: true,
    rightGapPct: 7,
  },
  bubbles: {
    show: true,
    style: 'sphere',
    minRatio: 0.04,
    size: 15,
    maxRadius: 26,
    labels: true,
  },
  panels: {
    toolbar: true,
    quickControls: true,
    dom: true,
    domWidth: 110,
    volume: true,
    volumeHeight: 64,
    cvd: true,
    bidAsk: true,
    lastPrice: true,
    timeGrid: true,
    crosshair: true,
    profile: true,
    tape: true,
    tools: true,
    volumeMode: 'delta',
  },
  analysis: {
    walls: true,
    wallMult: 8,
    wallMinSec: 4,
    icebergs: true,
    absorption: true,
    vwap: true,
  },
  alerts: {
    enabled: true,
    sound: false,
    bigTrade: true,
    imbalance: true,
    walls: true,
    levels: true,
  },
}

function pickProvider(OFH: OrderflowHeatmapApi, market: 'spot' | 'futures') {
  const opts = { limit: 5000, staleMs: 10000 }
  if (market === 'futures' && typeof OFH.providers.binanceFutures === 'function') {
    return OFH.providers.binanceFutures(opts)
  }
  return OFH.providers.binance(opts)
}

function marketFromExchange(exchange?: string): 'spot' | 'futures' {
  const e = (exchange || '').toLowerCase()
  if (e.includes('futures') || e.includes('usdm')) return 'futures'
  return 'spot'
}

function Toggle({
  label,
  checked,
  onChange,
}: {
  label: string
  checked: boolean
  onChange: (v: boolean) => void
}) {
  return (
    <label className="flex items-center justify-between gap-2 py-0.5 cursor-pointer">
      <span className="text-[#cfd8dc]">{label}</span>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="accent-[#26a69a]"
      />
    </label>
  )
}

function Range({
  label,
  value,
  min,
  max,
  step,
  onChange,
}: {
  label: string
  value: number
  min: number
  max: number
  step: number
  onChange: (v: number) => void
}) {
  return (
    <label className="block py-0.5">
      <div className="flex justify-between text-[#90a4ae]">
        <span>{label}</span>
        <span className="text-[#eceff1]">{value}</span>
      </div>
      <input
        type="range"
        className="w-full accent-[#26a69a]"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(+e.target.value)}
      />
    </label>
  )
}

export function OrderflowHeatmapPanel() {
  const link = useChartLink('follow')
  const symbol = (link.symbol || 'BTCUSDT').toUpperCase().replace(/[^A-Z0-9]/g, '')
  const autoMarket = marketFromExchange(link.exchange)

  const hostRef = useRef<HTMLDivElement | null>(null)
  const apiRef = useRef<HeatmapInstance | null>(null)
  const ofhRef = useRef<OrderflowHeatmapApi | null>(null)
  const optsRef = useRef<OptBag>(DEFAULT_UI)

  const [status, setStatus] = useState<HeatmapStatus | null>(null)
  const [lastClick, setLastClick] = useState('')
  const [loadError, setLoadError] = useState<string | null>(null)
  const [lastAlert, setLastAlert] = useState('')
  const [cfgOpen, setCfgOpen] = useState(false)
  const [opts, setOpts] = useState<OptBag>(() => ({
    ...DEFAULT_UI,
    market: autoMarket,
  }))
  const [bootKey, setBootKey] = useState(0)

  optsRef.current = opts

  // Keep market in sync with ChartLink exchange when user hasn't forced it via UI
  useEffect(() => {
    setOpts((p) => (p.market === autoMarket ? p : { ...p, market: autoMarket }))
  }, [autoMarket])

  const onPrice = useCallback((d: HeatmapPriceDetail) => {
    if (!d.live) {
      setLastClick(`${d.price} · non live — ignorato`)
      return
    }
    const st = apiRef.current?.getStatus?.()
    if (st && !st.live) {
      setLastClick(`${d.price} · getStatus().live=false`)
      return
    }
    setLastClick(`${d.symbol} @ ${d.price} · LIVE`)
    window.dispatchEvent(
      new CustomEvent('nacs:orderflow-price', {
        detail: { ...d, live: true, source: 'orderflow-heatmap' },
      })
    )
  }, [])

  const onStatus = useCallback((s: HeatmapStatus) => {
    setStatus(s)
  }, [])

  const applyOpts = useCallback((partial: Record<string, unknown>) => {
    try {
      apiRef.current?.setOptions?.(partial)
    } catch {
      /* */
    }
  }, [])

  const patchOpts = useCallback(
    (patch: Partial<OptBag> | ((prev: OptBag) => OptBag)) => {
      setOpts((prev) => {
        const next = typeof patch === 'function' ? patch(prev) : { ...prev, ...patch }
        applyOpts(next as unknown as Record<string, unknown>)
        return next
      })
    },
    [applyOpts]
  )

  // Boot / reboot instance when symbol or market changes (provider must switch)
  useEffect(() => {
    const host = hostRef.current
    if (!host) return

    let cancelled = false
    let instance: HeatmapInstance | null = null

    setLoadError(null)

    loadOrderflowHeatmap()
      .then((OFH) => {
        if (cancelled || !hostRef.current) return
        ofhRef.current = OFH
        hostRef.current.innerHTML = ''

        const ui = optsRef.current
        const full = OFH.presets?.completo ?? {}

        instance = OFH.create(hostRef.current, {
          symbol,
          demo: 'never',
          market: ui.market,
          persistKey: PERSIST_KEY,
          theme: ui.theme,
          maxFps: 24,
          locale: 'it-IT',
          ...full,
          ...ui,
          provider: pickProvider(OFH, ui.market),
          onPrice,
          onStatus,
          onAlert: (a) => {
            if (a?.demo) return
            setLastAlert(`${a?.type ?? 'alert'}: ${a?.text ?? ''}`)
          },
        })
        apiRef.current = instance
        setLoadError(null)

        try {
          const g = instance.getOptions?.() as Partial<OptBag> | undefined
          if (g) {
            setOpts((prev) => ({
              ...prev,
              ...g,
              view: { ...prev.view, ...(g.view || {}) },
              bubbles: { ...prev.bubbles, ...(g.bubbles || {}) },
              panels: { ...prev.panels, ...(g.panels || {}) },
              analysis: { ...prev.analysis, ...(g.analysis || {}) },
              alerts: { ...prev.alerts, ...(g.alerts || {}) },
              market: ui.market,
            }))
          }
        } catch {
          /* */
        }

        try {
          instance.center?.()
        } catch {
          /* */
        }
      })
      .catch((e: Error) => {
        if (!cancelled) setLoadError(e.message || 'load failed')
      })

    return () => {
      cancelled = true
      try {
        instance?.destroy()
        apiRef.current?.destroy()
      } catch {
        /* */
      }
      apiRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [symbol, opts.market, bootKey, onPrice, onStatus])

  // Lightweight symbol nudge if instance already exists for same market (redundant safety)
  useEffect(() => {
    try {
      apiRef.current?.setSymbol?.(symbol)
    } catch {
      /* */
    }
  }, [symbol])

  const preset = (name: 'base' | 'completo') => {
    try {
      apiRef.current?.preset?.(name)
      if (name === 'completo') setOpts((p) => ({ ...DEFAULT_UI, market: p.market, theme: p.theme }))
      else
        setOpts((p) => ({
          ...p,
          analysis: { ...p.analysis, walls: false, icebergs: false, absorption: false, vwap: false },
          panels: { ...p.panels, profile: false, tape: false, tools: false, volumeMode: 'volume' },
          bubbles: { ...p.bubbles, labels: false },
          alerts: { ...p.alerts, enabled: false },
        }))
    } catch {
      /* */
    }
  }

  const liveLabel = useMemo(() => {
    if (!status) return '—'
    return status.state + (status.detail ? ` · ${status.detail}` : '')
  }, [status])

  return (
    <div className="h-full min-h-0 flex flex-col bg-[#1b2124] text-[11px] relative">
      <ChartLinkBar
        dense
        mode={link.mode}
        setMode={link.setMode}
        panels={link.panels}
        linkedPanelId={link.linkedPanelId}
        setLinkedPanelId={link.setLinkedPanelId}
        symbol={link.symbol}
        interval={link.interval}
        exchange={link.exchange}
        customSymbol={link.customSymbol}
        setCustomSymbol={link.setCustomSymbol}
        customInterval={link.customInterval}
        setCustomInterval={link.setCustomInterval}
        customExchange={link.customExchange}
        setCustomExchange={link.setCustomExchange}
        applyToChart={link.applyToChart}
        makePrimary={link.makePrimary}
        isPrimary={link.isPrimary}
      />

      <div className="flex flex-wrap items-center gap-1.5 px-2 py-1 border-b border-[#37474f] shrink-0">
        <button
          type="button"
          className="px-2 py-0.5 rounded border border-[#546e7a] text-[10px] text-[#eceff1] hover:bg-[#263238]"
          onClick={() => setCfgOpen((v) => !v)}
        >
          {cfgOpen ? 'Chiudi impostazioni' : '⚙ Personalizza'}
        </button>
        <button
          type="button"
          className="px-2 py-0.5 rounded border border-[#37474f] text-[10px] text-[#90a4ae]"
          onClick={() => preset('completo')}
        >
          Preset completo
        </button>
        <button
          type="button"
          className="px-2 py-0.5 rounded border border-[#37474f] text-[10px] text-[#90a4ae]"
          onClick={() => preset('base')}
        >
          Preset base
        </button>
        <button
          type="button"
          className="px-2 py-0.5 rounded border border-[#37474f] text-[10px] text-[#90a4ae]"
          onClick={() => apiRef.current?.center?.()}
        >
          Centra
        </button>
        <button
          type="button"
          className="px-2 py-0.5 rounded border border-[#37474f] text-[10px] text-[#90a4ae]"
          onClick={() => apiRef.current?.reconnect?.()}
        >
          Riconnetti
        </button>
        <button
          type="button"
          className="px-2 py-0.5 rounded border border-[#37474f] text-[10px] text-[#90a4ae]"
          onClick={() => setBootKey((k) => k + 1)}
          title="Distruggi e ricrea istanza heatmap"
        >
          Reset
        </button>

        <select
          className="ml-auto bg-[#263238] border border-[#546e7a] rounded px-1 py-0.5 text-[10px] text-[#eceff1]"
          value={opts.theme}
          onChange={(e) => patchOpts({ theme: e.target.value })}
        >
          <option value="bookmap">Tema bookmap</option>
          <option value="inferno">Tema inferno</option>
          <option value="chiaro">Tema chiaro</option>
          <option value="daltonici">Tema daltonici</option>
        </select>
        <select
          className="bg-[#263238] border border-[#546e7a] rounded px-1 py-0.5 text-[10px] text-[#eceff1]"
          value={opts.market}
          onChange={(e) => {
            const market = e.target.value as 'spot' | 'futures'
            setOpts((p) => ({ ...p, market }))
            // market change triggers full reboot via effect deps
          }}
        >
          <option value="spot">Spot</option>
          <option value="futures">Futures</option>
        </select>
      </div>

      {cfgOpen && (
        <div className="absolute right-0 top-20 bottom-8 z-20 w-[min(320px,100%)] overflow-y-auto bg-[#1b2124]/97 border-l border-[#455a64] p-3 text-[10px] shadow-xl backdrop-blur-sm">
          <p className="text-[#90a4ae] uppercase tracking-wider mb-2">Vista</p>
          <Range
            label="Colonna ms"
            value={opts.view.columnMs}
            min={500}
            max={60000}
            step={500}
            onChange={(v) => patchOpts((p) => ({ ...p, view: { ...p.view, columnMs: v } }))}
          />
          <Range
            label="Aggregazione"
            value={opts.view.group}
            min={0}
            max={200}
            step={1}
            onChange={(v) => patchOpts((p) => ({ ...p, view: { ...p.view, group: v } }))}
          />
          <Range
            label="Altezza riga"
            value={opts.view.rowHeight}
            min={2}
            max={28}
            step={1}
            onChange={(v) => patchOpts((p) => ({ ...p, view: { ...p.view, rowHeight: v } }))}
          />
          <Range
            label="Larghezza colonna"
            value={opts.view.colWidth}
            min={1}
            max={24}
            step={1}
            onChange={(v) => patchOpts((p) => ({ ...p, view: { ...p.view, colWidth: v } }))}
          />
          <Range
            label="Escursione %"
            value={opts.view.rangePct}
            min={0.05}
            max={3}
            step={0.05}
            onChange={(v) => patchOpts((p) => ({ ...p, view: { ...p.view, rangePct: v } }))}
          />
          <Range
            label="Contrasto"
            value={opts.view.contrast}
            min={0.3}
            max={3}
            step={0.1}
            onChange={(v) => patchOpts((p) => ({ ...p, view: { ...p.view, contrast: v } }))}
          />
          <Toggle
            label="Segui prezzo"
            checked={opts.view.followPrice}
            onChange={(v) => patchOpts((p) => ({ ...p, view: { ...p.view, followPrice: v } }))}
          />

          <p className="text-[#90a4ae] uppercase tracking-wider mt-3 mb-2">Bolle / pannelli</p>
          <Toggle
            label="Bolle"
            checked={opts.bubbles.show}
            onChange={(v) => patchOpts((p) => ({ ...p, bubbles: { ...p.bubbles, show: v } }))}
          />
          <Toggle
            label="DOM"
            checked={opts.panels.dom}
            onChange={(v) => patchOpts((p) => ({ ...p, panels: { ...p.panels, dom: v } }))}
          />
          <Toggle
            label="Volume / CVD"
            checked={opts.panels.volume}
            onChange={(v) =>
              patchOpts((p) => ({
                ...p,
                panels: { ...p.panels, volume: v, cvd: v },
              }))
            }
          />
          <Toggle
            label="Profile"
            checked={opts.panels.profile}
            onChange={(v) => patchOpts((p) => ({ ...p, panels: { ...p.panels, profile: v } }))}
          />
          <Toggle
            label="Tape"
            checked={opts.panels.tape}
            onChange={(v) => patchOpts((p) => ({ ...p, panels: { ...p.panels, tape: v } }))}
          />

          <p className="text-[#90a4ae] uppercase tracking-wider mt-3 mb-2">Analisi</p>
          <Toggle
            label="Muri"
            checked={opts.analysis.walls}
            onChange={(v) => patchOpts((p) => ({ ...p, analysis: { ...p.analysis, walls: v } }))}
          />
          <Toggle
            label="Iceberg"
            checked={opts.analysis.icebergs}
            onChange={(v) => patchOpts((p) => ({ ...p, analysis: { ...p.analysis, icebergs: v } }))}
          />
          <Toggle
            label="Assorbimento"
            checked={opts.analysis.absorption}
            onChange={(v) => patchOpts((p) => ({ ...p, analysis: { ...p.analysis, absorption: v } }))}
          />
          <Toggle
            label="VWAP"
            checked={opts.analysis.vwap}
            onChange={(v) => patchOpts((p) => ({ ...p, analysis: { ...p.analysis, vwap: v } }))}
          />

          <p className="text-[#90a4ae] uppercase tracking-wider mt-3 mb-2">Avvisi</p>
          <Toggle
            label="Avvisi"
            checked={opts.alerts.enabled}
            onChange={(v) => patchOpts((p) => ({ ...p, alerts: { ...p.alerts, enabled: v } }))}
          />
          <p className="text-[#546e7a] mt-3 text-[9px]">
            Modulo locale /orderflow-heatmap.js · demo:never · provider Binance{' '}
            {opts.market === 'futures' ? 'Futures' : 'Spot'}
          </p>
        </div>
      )}

      {loadError && (
        <div className="px-2 py-1 text-[10px] text-[#f6465d] border-b border-[#2b3139]">
          Heatmap: {loadError}
        </div>
      )}

      <div
        ref={hostRef}
        className="flex-1 min-h-0 w-full relative"
        style={{ minHeight: MIN_HEIGHT }}
        data-orderflow-heatmap
      />

      <div className="flex flex-wrap items-center gap-2 px-2 py-1 border-t border-[#37474f] text-[10px] text-[#90a4ae] shrink-0">
        <span>
          {symbol} · {opts.market}{' '}
          <b
            className={
              status?.live
                ? 'text-[#0ecb81]'
                : status?.state === 'demo'
                  ? 'text-[#f0b90b]'
                  : 'text-[#f6465d]'
            }
          >
            {liveLabel}
          </b>
        </span>
        {lastAlert ? (
          <span className="text-[#f0b90b] truncate max-w-[30%]" title={lastAlert}>
            ⚠ {lastAlert}
          </span>
        ) : null}
        {lastClick ? (
          <span className="ml-auto text-[#eaecef] truncate max-w-[40%]" title={lastClick}>
            {lastClick}
          </span>
        ) : (
          <span className="ml-auto opacity-50">Click prezzo solo se LIVE</span>
        )}
      </div>
    </div>
  )
}

export default OrderflowHeatmapPanel

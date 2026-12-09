/**
 * Footprint Chart — live trades + insight + chart-like price scale controls.
 * WidgetKind: footprint
 */

import { useEffect, useRef, useState, useCallback } from 'react'
import { useChartLink } from '@/hooks/useChartLink'
import { ChartLinkBar } from '@/ui/ChartLinkBar'
import { subscribeTradeFeed } from '@/data/shared/tradeFeed'
import type { ExchangeId } from '@/types'

const MIN_HEIGHT = 480

type Level = { price: number; bid: number; ask: number; vol: number; delta: number }

type CandleInsight = {
  o: number
  h: number
  l: number
  c: number
  vol: number
  delta: number
  deltaPct: number
  poc: number | null
  topBid: Level | null
  topAsk: Level | null
  buyImb: number
  sellImb: number
  story: string
}

type FpEl = HTMLElement & {
  config?: (o: Record<string, unknown>) => void
  pushTrade?: (t: { ts?: number; price: number; size: number; side: string }) => void
  setLive?: (v: boolean) => void
  getCandles?: () => Array<{
    o: number
    h: number
    l: number
    c: number
    vol: number
    delta: number
    v: Record<string, { b: number; a: number }>
  }>
}

function loadFootprintScript(): Promise<void> {
  if (typeof customElements !== 'undefined' && customElements.get('footprint-panel')) {
    return Promise.resolve()
  }
  return new Promise((resolve, reject) => {
    let settled = false
    const finish = () => {
      if (settled) return
      if (customElements.get('footprint-panel')) {
        settled = true
        cleanup()
        resolve()
      }
    }
    const fail = (msg: string) => {
      if (settled) return
      settled = true
      cleanup()
      reject(new Error(msg))
    }
    const onReady = () => finish()
    const onErr = (ev: Event) => {
      const d = (ev as CustomEvent).detail
      fail(typeof d === 'string' ? d : 'footprint load failed')
    }
    const cleanup = () => {
      document.removeEventListener('footprint-panel-ready', onReady)
      document.removeEventListener('footprint-panel-error', onErr)
    }
    document.addEventListener('footprint-panel-ready', onReady)
    document.addEventListener('footprint-panel-error', onErr)

    const existing = document.querySelector<HTMLScriptElement>('script[data-footprint-panel]')
    if (!existing) {
      const s = document.createElement('script')
      s.src = '/footprint-panel.js?v=scale1'
      s.async = true
      s.dataset.footprintPanel = '1'
      s.onload = () => {
        // Full UMD defines sync; bootstrap may load async from CDN
        window.setTimeout(() => {
          if (customElements.get('footprint-panel')) finish()
        }, 80)
      }
      s.onerror = () => fail('Failed to load /footprint-panel.js')
      document.head.appendChild(s)
    } else if (customElements.get('footprint-panel')) {
      finish()
    }

    window.setTimeout(() => {
      if (!settled) {
        if (customElements.get('footprint-panel')) finish()
        else fail('Timeout loading footprint-panel')
      }
    }, 20000)
  })
}

function guessTick(symbol: string, lastPrice?: number): string {
  const s = symbol.toUpperCase()
  if (lastPrice != null && lastPrice > 0) {
    if (lastPrice >= 10000) return '1'
    if (lastPrice >= 1000) return '0.1'
    if (lastPrice >= 100) return '0.01'
    if (lastPrice >= 1) return '0.001'
    if (lastPrice >= 0.1) return '0.0001'
    return '0.00001'
  }
  if (s.includes('BTC')) return '1'
  if (s.includes('ETH')) return '0.1'
  if (s.includes('BNB') || s.includes('SOL')) return '0.01'
  if (s.includes('XRP') || s.includes('DOGE') || s.includes('ADA')) return '0.0001'
  return '0.01'
}

function resolveExchange(raw: string | undefined): ExchangeId {
  const e = (raw || 'binance').toLowerCase()
  if (e.includes('futures') || e === 'binance_futures' || e === 'usdm') return 'binance_futures'
  if (e.includes('bybit')) return 'bybit'
  if (e.includes('okx')) return 'okx'
  if (e.includes('kucoin')) return 'kucoin'
  return 'binance'
}

function shadowClick(el: HTMLElement, id: string, times = 1) {
  const root = el.shadowRoot
  if (!root) return
  const btn = root.querySelector(id) as HTMLButtonElement | null
  if (!btn) return
  for (let i = 0; i < times; i++) btn.click()
}

/** Zoom scala prezzi (come price scale del chart). */
function priceZoomIn(el: HTMLElement) {
  shadowClick(el, '#rIn', 2)
}
function priceZoomOut(el: HTMLElement) {
  shadowClick(el, '#rOut', 2)
}
function fitView(el: HTMLElement) {
  shadowClick(el, '#fit', 1)
  shadowClick(el, '#last', 1)
}
function ensureCellNumbers(el: HTMLElement) {
  shadowClick(el, '#zIn', 2)
  priceZoomIn(el)
  fitView(el)
}

function analyzeCandle(
  c: {
    o: number
    h: number
    l: number
    c: number
    vol: number
    delta: number
    v: Record<string, { b: number; a: number }>
  },
  tick: number,
  imbRatio = 3
): CandleInsight {
  const levels: Level[] = []
  let poc: number | null = null
  let pocVol = -1
  let buyImb = 0
  let sellImb = 0
  const keys = Object.keys(c.v || {})
    .map(Number)
    .filter((k) => Number.isFinite(k))
    .sort((a, b) => a - b)
  for (const k of keys) {
    const lv = c.v[String(k)] ?? (c.v as Record<number, { b: number; a: number }>)[k]
    if (!lv) continue
    const bid = lv.b || 0
    const ask = lv.a || 0
    const vol = bid + ask
    const price = k * tick
    levels.push({ price, bid, ask, vol, delta: ask - bid })
    if (vol > pocVol) {
      pocVol = vol
      poc = price
    }
    const below = c.v[String(k - 1)]
    const above = c.v[String(k + 1)]
    if (below && ask >= imbRatio * Math.max(below.b, 1) && ask >= 2) buyImb++
    if (above && bid >= imbRatio * Math.max(above.a, 1) && bid >= 2) sellImb++
  }
  const topBid = [...levels].sort((a, b) => b.bid - a.bid)[0] || null
  const topAsk = [...levels].sort((a, b) => b.ask - a.ask)[0] || null
  const deltaPct = c.vol ? (c.delta / c.vol) * 100 : 0
  let story = 'In formazione…'
  if (c.vol > 0) {
    if (buyImb >= 3 && sellImb < 2 && c.delta > 0) {
      story = `Pressione acquirenti: ${buyImb} imbalance ▲ — delta +${Math.round(c.delta)}`
    } else if (sellImb >= 3 && buyImb < 2 && c.delta < 0) {
      story = `Pressione venditori: ${sellImb} imbalance ▼ — delta ${Math.round(c.delta)}`
    } else if (Math.abs(deltaPct) >= 25) {
      story =
        deltaPct > 0
          ? `Candela aggressiva al rialzo (Δ ${deltaPct.toFixed(0)}%)`
          : `Candela aggressiva al ribasso (Δ ${deltaPct.toFixed(0)}%)`
    } else if (poc != null) {
      story = `Battaglia sul POC ${poc} · Δ ${c.delta >= 0 ? '+' : ''}${Math.round(c.delta)}`
    } else {
      story = `Vol ${Math.round(c.vol)} · Δ ${c.delta >= 0 ? '+' : ''}${Math.round(c.delta)}`
    }
  }
  return {
    o: c.o,
    h: c.h,
    l: c.l,
    c: c.c,
    vol: c.vol,
    delta: c.delta,
    deltaPct,
    poc,
    topBid,
    topAsk,
    buyImb,
    sellImb,
    story,
  }
}

export function FootprintPanel() {
  const link = useChartLink('follow')
  const symbol = (link.symbol || 'BTCUSDT').toUpperCase().replace(/[^A-Z0-9]/g, '')
  const exchange = resolveExchange(link.exchange)

  const wrapRef = useRef<HTMLDivElement | null>(null)
  const elRef = useRef<FpEl | null>(null)
  const lastPriceRef = useRef<number | undefined>(undefined)
  const tickRef = useRef(guessTick(symbol))
  const tradeCountRef = useRef(0)

  const [ready, setReady] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [simulate, setSimulate] = useState(false)
  const [feedStatus, setFeedStatus] = useState('—')
  const [tradeCount, setTradeCount] = useState(0)
  const [lastPx, setLastPx] = useState<number | null>(null)
  const [insight, setInsight] = useState<CandleInsight | null>(null)
  const [hoverLevel, setHoverLevel] = useState<string | null>(null)
  const [showHelp, setShowHelp] = useState(false)

  const tf =
    link.interval === '1m' ? '1' : link.interval === '15m' || link.interval === '30m' ? '15' : '5'

  const refreshInsight = useCallback(() => {
    const el = elRef.current
    if (!el?.getCandles) return
    try {
      const candles = el.getCandles()
      if (!candles?.length) return
      setInsight(analyzeCandle(candles[candles.length - 1], +tickRef.current || 1))
    } catch {
      /* */
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    loadFootprintScript()
      .then(() => {
        if (!cancelled) {
          setReady(true)
          setError(null)
        }
      })
      .catch((e: Error) => {
        if (!cancelled) setError(e.message || 'load failed')
      })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    const wrap = wrapRef.current
    if (!wrap || !ready) return
    wrap.innerHTML = ''
    const el = document.createElement('footprint-panel') as FpEl
    tickRef.current = guessTick(symbol, lastPriceRef.current)
    el.setAttribute('symbol', symbol)
    el.setAttribute('tick', tickRef.current)
    el.setAttribute('timeframe', tf)
    el.setAttribute('theme', 'dark')
    el.setAttribute('simulate', simulate ? 'true' : 'false')
    el.style.height = '100%'
    el.style.width = '100%'
    el.style.display = 'block'
    wrap.appendChild(el)
    elRef.current = el

    const onHover = (ev: Event) => {
      const d = (ev as CustomEvent).detail as {
        row?: { price: number; bid: number; ask: number }
      }
      if (d?.row) {
        const { price, bid, ask } = d.row
        const delta = ask - bid
        setHoverLevel(
          `${price} · bid ${Math.round(bid)} · ask ${Math.round(ask)} · Δ ${delta >= 0 ? '+' : ''}${Math.round(delta)}`
        )
      } else setHoverLevel(null)
    }
    el.addEventListener('fp-hover', onHover)
    el.addEventListener('fp-candle', refreshInsight)

    const t1 = window.setTimeout(() => {
      ensureCellNumbers(el)
      fitView(el)
    }, 250)
    const t2 = window.setTimeout(() => fitView(el), 900)
    const iv = window.setInterval(refreshInsight, 1500)

    return () => {
      window.clearTimeout(t1)
      window.clearTimeout(t2)
      window.clearInterval(iv)
      el.removeEventListener('fp-hover', onHover)
      el.removeEventListener('fp-candle', refreshInsight)
      try {
        wrap.innerHTML = ''
      } catch {
        /* */
      }
      elRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready])

  useEffect(() => {
    const el = elRef.current
    if (!el) return
    tickRef.current = guessTick(symbol, lastPriceRef.current)
    try {
      el.setAttribute('symbol', symbol)
      el.setAttribute('tick', tickRef.current)
      el.setAttribute('timeframe', tf)
      el.setAttribute('simulate', simulate ? 'true' : 'false')
      el.config?.({ symbol, tick: +tickRef.current, timeframe: +tf, simulate })
      window.setTimeout(() => {
        fitView(el)
        refreshInsight()
      }, 250)
    } catch {
      /* */
    }
  }, [symbol, tf, simulate, ready, refreshInsight])

  useEffect(() => {
    if (!ready || simulate) {
      setFeedStatus(simulate ? 'demo' : '—')
      return
    }
    tradeCountRef.current = 0
    setTradeCount(0)
    setFeedStatus('connecting')
    const sub = subscribeTradeFeed(exchange, symbol, {
      onTrade: (t) => {
        const fp = elRef.current
        if (!fp?.pushTrade) return
        lastPriceRef.current = t.price
        setLastPx(t.price)
        const nextTick = guessTick(symbol, t.price)
        if (nextTick !== tickRef.current) {
          tickRef.current = nextTick
          try {
            fp.config?.({ tick: +nextTick, symbol, simulate: false })
            fp.setAttribute('tick', nextTick)
          } catch {
            /* */
          }
        }
        fp.pushTrade({ ts: t.time, price: t.price, size: t.qty, side: t.aggressor })
        tradeCountRef.current += 1
        setTradeCount(tradeCountRef.current)
        if (tradeCountRef.current % 12 === 0) shadowClick(fp, '#last', 1)
      },
      onStatus: (s) => setFeedStatus(s.status + (s.detail ? ` · ${s.detail}` : '')),
      onError: (e) => setFeedStatus('error · ' + (e.error?.message || 'feed')),
    })
    return () => sub.unsubscribe()
  }, [ready, simulate, symbol, exchange])

  const liveOk = !simulate && feedStatus.startsWith('connected')
  const el = () => elRef.current

  return (
    <div className="h-full min-h-0 flex flex-col bg-[#12171d] text-[11px]">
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

      {insight && (
        <div className="px-2 py-1.5 border-b border-[#232b35] bg-[#0d1117] shrink-0">
          <div className="text-[11px] text-[#e6e9ee] font-medium leading-snug">{insight.story}</div>
          <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[10px] text-[#7d8795]">
            <span>
              O <b className="text-[#cbd2dc]">{insight.o}</b>
            </span>
            <span>
              H <b className="text-[#2ecc83]">{insight.h}</b>
            </span>
            <span>
              L <b className="text-[#ff5d73]">{insight.l}</b>
            </span>
            <span>
              C{' '}
              <b className={insight.c >= insight.o ? 'text-[#2ecc83]' : 'text-[#ff5d73]'}>{insight.c}</b>
            </span>
            <span>
              Δ{' '}
              <b className={insight.delta >= 0 ? 'text-[#2ecc83]' : 'text-[#ff5d73]'}>
                {insight.delta >= 0 ? '+' : ''}
                {Math.round(insight.delta)} ({insight.deltaPct.toFixed(0)}%)
              </b>
            </span>
            {insight.poc != null && (
              <span>
                POC <b className="text-[#e6b422]">{insight.poc}</b>
              </span>
            )}
            <span>
              Imb <span className="text-[#2ecc83]">▲{insight.buyImb}</span>{' '}
              <span className="text-[#ff5d73]">▼{insight.sellImb}</span>
            </span>
          </div>
          {hoverLevel && (
            <div className="mt-1 text-[10px] text-[#90caf9]">Livello: {hoverLevel}</div>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-1.5 px-2 py-1 border-b border-[#232b35] text-[10px] text-[#7d8795] shrink-0">
        <span>
          {symbol}
          {lastPx != null ? <b className="text-[#e6e9ee] ml-1">{lastPx.toLocaleString('en-US')}</b> : null}
        </span>
        <span className={liveOk ? 'text-[#2ecc83]' : simulate ? 'text-[#e6b422]' : 'text-[#7d8795]'}>
          {simulate ? 'SIMULATO' : feedStatus}
          {!simulate && tradeCount > 0 ? ` · ${tradeCount}` : ''}
        </span>

        <span className="w-px h-3 bg-[#232b35] mx-0.5" />

        {/* Scala prezzi — stesso concetto del chart */}
        <span className="text-[9px] uppercase tracking-wide text-[#5e6673]">Scala</span>
        <button
          type="button"
          className="px-1.5 py-0.5 rounded border border-[#3d4654] text-[#eaecef]"
          title="Zoom scala prezzi (come sulla price scale del chart)"
          onClick={() => el() && priceZoomIn(el()!)}
        >
          Price +
        </button>
        <button
          type="button"
          className="px-1.5 py-0.5 rounded border border-[#3d4654] text-[#eaecef]"
          title="Riduci zoom scala prezzi — vedi più livelli"
          onClick={() => el() && priceZoomOut(el()!)}
        >
          Price −
        </button>
        <button
          type="button"
          className="px-1.5 py-0.5 rounded border border-[#2ecc83]/35 text-[#2ecc83]"
          title="Auto-scala: high-low della candela in vista"
          onClick={() => el() && fitView(el()!)}
        >
          Auto fit
        </button>

        <span className="w-px h-3 bg-[#232b35] mx-0.5" />

        <button
          type="button"
          className="px-1.5 py-0.5 rounded border border-[#232b35]"
          title="Colonne più larghe"
          onClick={() => el() && shadowClick(el()!, '#zIn', 1)}
        >
          ↔+
        </button>
        <button
          type="button"
          className="px-1.5 py-0.5 rounded border border-[#232b35]"
          title="Colonne più strette"
          onClick={() => el() && shadowClick(el()!, '#zOut', 1)}
        >
          ↔−
        </button>
        <button
          type="button"
          className="px-1.5 py-0.5 rounded border border-[#232b35]"
          title="Ultima candela"
          onClick={() => el() && shadowClick(el()!, '#last', 1)}
        >
          ›|
        </button>
        <button
          type="button"
          className="px-1.5 py-0.5 rounded border border-[#232b35]"
          onClick={() => setShowHelp((v) => !v)}
        >
          ?
        </button>

        <button
          type="button"
          className={`ml-auto px-2 py-0.5 rounded border text-[10px] ${
            simulate ? 'border-[#e6b422]/40 text-[#e6b422]' : 'border-[#2ecc83]/40 text-[#2ecc83]'
          }`}
          onClick={() => setSimulate((v) => !v)}
        >
          {simulate ? '→ LIVE' : '→ SIM'}
        </button>
      </div>

      {showHelp && (
        <div className="px-2 py-1.5 text-[10px] text-[#9aa4b2] border-b border-[#232b35] bg-[#0b0e11] leading-relaxed shrink-0">
          <b className="text-[#e6e9ee]">Scala prezzi (come sul chart)</b>: <b>Price + / −</b> zoomano
          l’asse verticale; <b>Auto fit</b> adatta high–low. Nel grafico: trascina su/giù per pan del
          prezzo; rotella + Shift = zoom prezzo. <b>↔</b> = larghezza colonne (numeri nelle celle).
        </div>
      )}

      {error && (
        <div className="px-2 py-1 text-[10px] text-[#ff5d73] border-b border-[#232b35]">
          Footprint: {error}
        </div>
      )}

      <div
        ref={wrapRef}
        className="flex-1 min-h-0 relative"
        style={{ minHeight: MIN_HEIGHT }}
        data-footprint-host
      >
        {!ready && !error && (
          <div className="h-full flex items-center justify-center text-[#7d8795] text-[11px]">
            Caricamento footprint…
          </div>
        )}
      </div>
    </div>
  )
}

export default FootprintPanel

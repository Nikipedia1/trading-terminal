/**
 * Footprint Chart — live trades + real-time candle insight + view controls.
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
        resolve()
      }
    }
    const fail = (msg: string) => {
      if (settled) return
      settled = true
      reject(new Error(msg))
    }
    const existing = document.querySelector<HTMLScriptElement>('script[data-footprint-panel]')
    if (existing) {
      existing.addEventListener('load', () => finish())
      existing.addEventListener('error', () => fail('Failed to load footprint-panel.js'))
      if (customElements.get('footprint-panel')) finish()
      return
    }
    const s = document.createElement('script')
    s.src = '/footprint-panel.js?v=live3'
    s.async = true
    s.dataset.footprintPanel = '1'
    s.onload = () => {
      if (customElements.get('footprint-panel')) finish()
      else fail('footprint-panel custom element missing after script load')
    }
    s.onerror = () => fail('Failed to load /footprint-panel.js')
    document.head.appendChild(s)
    window.setTimeout(() => {
      if (!settled) {
        if (customElements.get('footprint-panel')) finish()
        else fail('Timeout loading footprint-panel')
      }
    }, 12000)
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

function fitView(el: HTMLElement) {
  shadowClick(el, '#fit', 1)
  shadowClick(el, '#last', 1)
}

function ensureCellNumbers(el: HTMLElement) {
  shadowClick(el, '#zIn', 2)
  shadowClick(el, '#rIn', 3)
  fitView(el)
}

/** Interpret last candle levels for the HUD. */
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
    .sort((a, b) => a - b)

  for (let i = 0; i < keys.length; i++) {
    const k = keys[i]
    const lv = c.v[String(k)] || c.v[k as unknown as string]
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
    } else if (poc != null && topAsk && topBid) {
      if (topAsk.price > topBid.price && c.c >= c.o) {
        story = `Assorbimento sul bid vicino a ${topBid.price} · POC ${poc}`
      } else if (topBid.price < topAsk.price && c.c < c.o) {
        story = `Offerta attiva sull'ask vicino a ${topAsk.price} · POC ${poc}`
      } else {
        story = `Battaglia sul POC ${poc} · Δ ${c.delta >= 0 ? '+' : ''}${Math.round(c.delta)}`
      }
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
      const last = candles[candles.length - 1]
      const tick = +tickRef.current || 1
      setInsight(analyzeCandle(last, tick))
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
        candle?: { c: number; delta: number; vol: number }
        row?: { price: number; bid: number; ask: number }
      }
      if (d?.row) {
        const { price, bid, ask } = d.row
        const delta = ask - bid
        setHoverLevel(
          `${price} · bid ${Math.round(bid)} · ask ${Math.round(ask)} · Δ ${delta >= 0 ? '+' : ''}${Math.round(delta)}`
        )
      } else {
        setHoverLevel(null)
      }
    }
    const onCandle = () => refreshInsight()
    el.addEventListener('fp-hover', onHover)
    el.addEventListener('fp-candle', onCandle)

    const t1 = window.setTimeout(() => {
      ensureCellNumbers(el)
      fitView(el)
    }, 200)
    const t2 = window.setTimeout(() => fitView(el), 800)
    const iv = window.setInterval(refreshInsight, 1500)

    return () => {
      window.clearTimeout(t1)
      window.clearTimeout(t2)
      window.clearInterval(iv)
      el.removeEventListener('fp-hover', onHover)
      el.removeEventListener('fp-candle', onCandle)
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
      el.config?.({
        symbol,
        tick: +tickRef.current,
        timeframe: +tf,
        simulate,
      })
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
    setTradeCount(0)
    setFeedStatus('connecting')

    const sub = subscribeTradeFeed(exchange, symbol, {
      onTrade: (t) => {
        const el = elRef.current
        if (!el?.pushTrade) return
        lastPriceRef.current = t.price
        setLastPx(t.price)
        const nextTick = guessTick(symbol, t.price)
        if (nextTick !== tickRef.current) {
          tickRef.current = nextTick
          try {
            el.config?.({ tick: +nextTick, symbol, simulate: false })
            el.setAttribute('tick', nextTick)
          } catch {
            /* */
          }
        }
        el.pushTrade({
          ts: t.time,
          price: t.price,
          size: t.qty,
          side: t.aggressor,
        })
        setTradeCount((n) => n + 1)
        if (tradeCount % 8 === 0) {
          // keep last candle in view without fighting user scroll every tick
          shadowClick(el, '#last', 1)
        }
      },
      onStatus: (s) => setFeedStatus(s.status + (s.detail ? ` · ${s.detail}` : '')),
      onError: (e) => setFeedStatus('error · ' + (e.error?.message || 'feed')),
    })
    return () => sub.unsubscribe()
  }, [ready, simulate, symbol, exchange, tradeCount])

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

      {/* Live insight — cosa succede sulla candela */}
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
              <b className={insight.c >= insight.o ? 'text-[#2ecc83]' : 'text-[#ff5d73]'}>
                {insight.c}
              </b>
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
            {insight.topAsk && (
              <span title="Livello con più volume ask (aggressori buy)">
                Max ask @{insight.topAsk.price} ({Math.round(insight.topAsk.ask)})
              </span>
            )}
            {insight.topBid && (
              <span title="Livello con più volume bid (aggressori sell)">
                Max bid @{insight.topBid.price} ({Math.round(insight.topBid.bid)})
              </span>
            )}
          </div>
          {hoverLevel && (
            <div className="mt-1 text-[10px] text-[#90caf9]">Livello sotto cursore: {hoverLevel}</div>
          )}
        </div>
      )}

      {/* Controls: fit candle + zoom axis area */}
      <div className="flex flex-wrap items-center gap-1.5 px-2 py-1 border-b border-[#232b35] text-[10px] text-[#7d8795] shrink-0">
        <span>
          {symbol}
          {lastPx != null ? <b className="text-[#e6e9ee] ml-1">{lastPx.toLocaleString('en-US')}</b> : null}
        </span>
        <span
          className={liveOk ? 'text-[#2ecc83]' : simulate ? 'text-[#e6b422]' : 'text-[#7d8795]'}
        >
          {simulate ? 'SIMULATO' : feedStatus}
          {!simulate && tradeCount > 0 ? ` · ${tradeCount}` : ''}
        </span>

        <span className="w-px h-3 bg-[#232b35] mx-0.5" />

        <button
          type="button"
          className="px-1.5 py-0.5 rounded border border-[#2ecc83]/35 text-[#2ecc83]"
          title="Adatta la vista alla candela intera (high-low visibili)"
          onClick={() => el() && fitView(el()!)}
        >
          Fit candela
        </button>
        <button
          type="button"
          className="px-1.5 py-0.5 rounded border border-[#232b35]"
          title="Righe più alte — candela e numeri più leggibili"
          onClick={() => el() && shadowClick(el()!, '#rIn', 2)}
        >
          ↕+
        </button>
        <button
          type="button"
          className="px-1.5 py-0.5 rounded border border-[#232b35]"
          title="Righe più basse — più livelli in vista"
          onClick={() => el() && shadowClick(el()!, '#rOut', 2)}
        >
          ↕−
        </button>
        <button
          type="button"
          className="px-1.5 py-0.5 rounded border border-[#232b35]"
          title="Colonne più larghe (celle + numeri)"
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
          title="Vai all'ultima candela (destra)"
          onClick={() => el() && shadowClick(el()!, '#last', 1)}
        >
          ›|
        </button>
        <button
          type="button"
          className="px-1.5 py-0.5 rounded border border-[#232b35]"
          title="Mostra/nascondi legenda"
          onClick={() => setShowHelp((v) => !v)}
        >
          ?
        </button>

        <button
          type="button"
          className={`ml-auto px-2 py-0.5 rounded border text-[10px] ${
            simulate
              ? 'border-[#e6b422]/40 text-[#e6b422]'
              : 'border-[#2ecc83]/40 text-[#2ecc83]'
          }`}
          onClick={() => setSimulate((v) => !v)}
        >
          {simulate ? '→ LIVE' : '→ SIM'}
        </button>
      </div>

      {showHelp && (
        <div className="px-2 py-1.5 text-[10px] text-[#9aa4b2] border-b border-[#232b35] bg-[#0b0e11] leading-relaxed shrink-0">
          <b className="text-[#e6e9ee]">Come leggere</b>: celle <span className="text-[#2ecc83]">verdi</span>{' '}=
          volume ask (buyer aggressor) · <span className="text-[#ff5d73]">rosse</span> = volume bid
          (seller aggressor). Bordo evidenziato = <b>imbalance</b> (≥3× livello vicino). Aureola{' '}
          <span className="text-[#e6b422]">oro</span> = <b>POC</b> (max volume della candela). Barra
          sotto: Δ, VOL, CΔ. Se la candela è tagliata: <b>Fit candela</b> o <b>↕+</b> (più spazio
          verticale; l’asse prezzi a destra resta fisso nel canvas).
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

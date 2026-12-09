/**
 * Footprint Chart — live trades for the ChartLink symbol.
 * WidgetKind: footprint
 * Script: public/footprint-panel.js
 *
 * Default: LIVE via subscribeTradeFeed (real price/qty/aggressor).
 * Optional SIMULATO for offline demo.
 */

import { useEffect, useRef, useState } from 'react'
import { useChartLink } from '@/hooks/useChartLink'
import { ChartLinkBar } from '@/ui/ChartLinkBar'
import { subscribeTradeFeed } from '@/data/shared/tradeFeed'
import type { ExchangeId } from '@/types'

const MIN_HEIGHT = 420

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
    s.src = '/footprint-panel.js?v=live1'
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

/** Tick size from symbol + live price (so cells align to real levels). */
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
  if (e.includes('futures') || e === 'binanceusdm' || e === 'usdm') return 'binanceusdm' as ExchangeId
  if (e.includes('bybit')) return 'bybit' as ExchangeId
  if (e.includes('okx')) return 'okx' as ExchangeId
  return 'binance' as ExchangeId
}

function ensureCellNumbers(el: HTMLElement) {
  const root = el.shadowRoot
  if (!root) return
  const click = (id: string, times: number) => {
    const btn = root.querySelector(id) as HTMLButtonElement | null
    if (!btn) return
    for (let i = 0; i < times; i++) btn.click()
  }
  click('#zIn', 2)
  click('#rIn', 3)
  click('#fit', 1)
}

type FpEl = HTMLElement & {
  config?: (o: Record<string, unknown>) => void
  pushTrade?: (t: { ts?: number; price: number; size: number; side: string }) => void
  setLive?: (v: boolean) => void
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
  const [simulate, setSimulate] = useState(false) // LIVE by default
  const [feedStatus, setFeedStatus] = useState('—')
  const [tradeCount, setTradeCount] = useState(0)
  const [lastPx, setLastPx] = useState<number | null>(null)

  const tf =
    link.interval === '1m' ? '1' : link.interval === '15m' || link.interval === '30m' ? '15' : '5'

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

  // Mount custom element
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

    const t1 = window.setTimeout(() => ensureCellNumbers(el), 150)
    const t2 = window.setTimeout(() => ensureCellNumbers(el), 700)

    return () => {
      window.clearTimeout(t1)
      window.clearTimeout(t2)
      try {
        wrap.innerHTML = ''
      } catch {
        /* */
      }
      elRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready])

  // Sync symbol / timeframe / simulate mode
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
      window.setTimeout(() => ensureCellNumbers(el), 200)
    } catch {
      /* */
    }
  }, [symbol, tf, simulate, ready])

  // LIVE trade feed → pushTrade with real price / size / aggressor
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

        // Adjust tick once we know real price scale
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
          side: t.aggressor, // buy = hit ask, sell = hit bid
        })
        setTradeCount((n) => n + 1)
      },
      onStatus: (s) => {
        setFeedStatus(s.status + (s.detail ? ` · ${s.detail}` : ''))
      },
      onError: (e) => {
        setFeedStatus('error · ' + (e.error?.message || 'feed'))
      },
    })

    return () => {
      sub.unsubscribe()
    }
  }, [ready, simulate, symbol, exchange])

  const liveOk = !simulate && feedStatus.startsWith('connected')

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

      <div className="flex flex-wrap items-center gap-2 px-2 py-1 border-b border-[#232b35] text-[10px] text-[#7d8795] shrink-0">
        <span>
          {symbol}
          {lastPx != null ? (
            <b className="text-[#e6e9ee] ml-1">{lastPx.toLocaleString('en-US')}</b>
          ) : null}
        </span>
        <span className="opacity-70">tick {tickRef.current}</span>
        <span
          className={
            liveOk ? 'text-[#2ecc83]' : simulate ? 'text-[#e6b422]' : 'text-[#7d8795]'
          }
        >
          {simulate ? 'SIMULATO' : feedStatus}
          {!simulate && tradeCount > 0 ? ` · ${tradeCount} trade` : ''}
        </span>
        <button
          type="button"
          className="px-2 py-0.5 rounded border border-[#232b35] text-[10px] text-[#cbd2dc]"
          title="Ingrandisci celle per vedere i numeri"
          onClick={() => elRef.current && ensureCellNumbers(elRef.current)}
        >
          ↕ Numeri+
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
          {simulate ? 'Passa a LIVE' : 'Passa a SIMULATO'}
        </button>
      </div>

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

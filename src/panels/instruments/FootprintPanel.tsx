/**
 * Footprint Chart — web component <footprint-panel> (Shadow DOM, zero deps).
 * WidgetKind: footprint
 * Script: public/footprint-panel.js (+ optional parts under public/footprint-panel.parts/)
 */

import { useEffect, useRef, useState } from 'react'
import { useChartLink } from '@/hooks/useChartLink'
import { ChartLinkBar } from '@/ui/ChartLinkBar'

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
      fail(typeof d === 'string' ? d : 'footprint assemble failed')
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
      s.src = '/footprint-panel.js?v=asm1'
      s.async = true
      s.dataset.footprintPanel = '1'
      s.onload = () => {
        // Full single-file UMD: define is sync. Assembler: waits for ready event.
        window.setTimeout(() => {
          if (customElements.get('footprint-panel')) finish()
        }, 50)
      }
      s.onerror = () => fail('Failed to load /footprint-panel.js')
      document.head.appendChild(s)
    } else {
      if (customElements.get('footprint-panel')) finish()
    }

    window.setTimeout(() => {
      if (!settled) {
        if (customElements.get('footprint-panel')) finish()
        else
          fail(
            'Timeout footprint — carica public/footprint-panel.js completo (~33KB) o i 4 pezzi in footprint-panel.parts/'
          )
      }
    }, 15000)
  })
}

function guessTick(symbol: string): string {
  const s = symbol.toUpperCase()
  if (s.includes('BTC')) return '1'
  if (s.includes('ETH')) return '0.1'
  if (s.includes('SOL')) return '0.01'
  if (s.includes('XRP') || s.includes('DOGE')) return '0.0001'
  return '0.01'
}

type FpEl = HTMLElement & {
  config?: (o: Record<string, unknown>) => void
  pushTrade?: (t: { ts?: number; price: number; size: number; side: string }) => void
  setLive?: (v: boolean) => void
}

export function FootprintPanel() {
  const link = useChartLink('follow')
  const symbol = (link.symbol || 'BTCUSDT').toUpperCase()
  const wrapRef = useRef<HTMLDivElement | null>(null)
  const elRef = useRef<FpEl | null>(null)
  const [ready, setReady] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [simulate, setSimulate] = useState(true)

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

  useEffect(() => {
    const wrap = wrapRef.current
    if (!wrap || !ready) return

    wrap.innerHTML = ''
    const el = document.createElement('footprint-panel') as FpEl
    el.setAttribute('symbol', symbol)
    el.setAttribute('tick', guessTick(symbol))
    el.setAttribute('timeframe', tf)
    el.setAttribute('theme', 'dark')
    el.setAttribute('simulate', simulate ? 'true' : 'false')
    el.style.height = '100%'
    el.style.width = '100%'
    el.style.display = 'block'
    wrap.appendChild(el)
    elRef.current = el

    return () => {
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
    try {
      el.setAttribute('symbol', symbol)
      el.setAttribute('tick', guessTick(symbol))
      el.setAttribute('timeframe', tf)
      el.setAttribute('simulate', simulate ? 'true' : 'false')
      el.config?.({
        symbol,
        tick: guessTick(symbol),
        timeframe: +tf,
        simulate,
      })
    } catch {
      /* */
    }
  }, [symbol, tf, simulate, ready])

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

      <div className="flex items-center gap-2 px-2 py-1 border-b border-[#232b35] text-[10px] text-[#7d8795] shrink-0">
        <span>Footprint · bid×ask · delta · POC · imbalance</span>
        <button
          type="button"
          className={`ml-auto px-2 py-0.5 rounded border text-[10px] ${
            simulate
              ? 'border-[#e6b422]/40 text-[#e6b422]'
              : 'border-[#2ecc83]/40 text-[#2ecc83]'
          }`}
          onClick={() => setSimulate((v) => !v)}
          title="Simulato = dati demo. Live = attende feed (pushTrade)"
        >
          {simulate ? 'SIMULATO' : 'LIVE feed'}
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

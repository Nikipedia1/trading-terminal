/**
 * Order Flow Heatmap — liquidità order book (modulo Claude UMD).
 * WidgetKind: orderflow
 * Script: public/orderflow-heatmap.js → window.OrderflowHeatmap
 */

import { useEffect, useRef, useState } from 'react'
import { useChartLink } from '@/hooks/useChartLink'
import { ChartLinkBar } from '@/ui/ChartLinkBar'

const MIN_HEIGHT = 420

type HeatmapHandle = {
  setSymbol: (sym: string) => void
  destroy: () => void
}

type OrderflowHeatmapApi = {
  create: (
    el: HTMLElement,
    opts?: {
      symbol?: string
      rest?: string
      stream?: string
      onPrice?: (price: number, symbol: string, isDemo: boolean) => void
    }
  ) => HeatmapHandle
}

declare global {
  interface Window {
    OrderflowHeatmap?: OrderflowHeatmapApi
  }
}

function loadHeatmapApi(): Promise<OrderflowHeatmapApi> {
  if (window.OrderflowHeatmap?.create) return Promise.resolve(window.OrderflowHeatmap)
  return new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>('script[data-orderflow-heatmap]')
    if (existing) {
      existing.addEventListener('load', () => {
        if (window.OrderflowHeatmap?.create) resolve(window.OrderflowHeatmap)
        else reject(new Error('OrderflowHeatmap global missing after load'))
      })
      existing.addEventListener('error', () => reject(new Error('Failed to load orderflow-heatmap.js')))
      return
    }
    const s = document.createElement('script')
    s.src = '/orderflow-heatmap.js'
    s.async = true
    s.dataset.orderflowHeatmap = '1'
    s.onload = () => {
      if (window.OrderflowHeatmap?.create) resolve(window.OrderflowHeatmap)
      else reject(new Error('OrderflowHeatmap global missing'))
    }
    s.onerror = () => reject(new Error('Failed to load /orderflow-heatmap.js'))
    document.head.appendChild(s)
  })
}

export function OrderflowHeatmapPanel() {
  const link = useChartLink('follow')
  const symbol = (link.symbol || 'BTCUSDT').toUpperCase().replace(/[^A-Z0-9]/g, '')

  const hostRef = useRef<HTMLDivElement | null>(null)
  const apiRef = useRef<HeatmapHandle | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [lastClick, setLastClick] = useState('')

  useEffect(() => {
    const el = hostRef.current
    if (!el) return
    let cancelled = false
    let instance: HeatmapHandle | null = null

    loadHeatmapApi()
      .then((OFH) => {
        if (cancelled || !hostRef.current) return
        hostRef.current.innerHTML = ''
        instance = OFH.create(hostRef.current, {
          symbol,
          onPrice: (price, sym, isDemo) => {
            if (isDemo) {
              setLastClick(`${sym} @ ${price} · DEMO — ignorato`)
              return
            }
            setLastClick(`${sym} @ ${price} · LIVE (riferimento, nessun ordine inviato)`)
            window.dispatchEvent(
              new CustomEvent('nacs:orderflow-price', {
                detail: { symbol: sym, price, live: true, demo: false, source: 'orderflow-heatmap' },
              })
            )
          },
        })
        apiRef.current = instance
        setLoadError(null)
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
  }, [])

  useEffect(() => {
    const api = apiRef.current
    if (!api || !symbol) return
    try {
      api.setSymbol(symbol)
    } catch {
      /* */
    }
  }, [symbol])

  return (
    <div className="h-full min-h-0 flex flex-col bg-[#161b1e] text-[11px]">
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
        <span>Binance spot · book depth + aggTrade</span>
        {lastClick ? (
          <span className="ml-auto text-[#eaecef] truncate max-w-[55%]" title={lastClick}>
            Click: {lastClick}
          </span>
        ) : (
          <span className="ml-auto opacity-50">Click prezzo solo se LIVE — nessun ordine automatico</span>
        )}
      </div>
    </div>
  )
}

export default OrderflowHeatmapPanel

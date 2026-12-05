/**
 * Order Flow Heatmap — liquidità order book (modulo orderflow-heatmap.js invariato).
 * WidgetKind: orderflow
 *
 * demo: never | destroy on unmount | click prezzo solo se live (nessun ordine auto)
 * Script UMD da public/orderflow-heatmap.js → window.OrderflowHeatmap
 */

import { useEffect, useRef, useCallback, useState } from 'react'
import type {
  HeatmapInstance,
  HeatmapPriceDetail,
  HeatmapStatus,
  OrderflowHeatmapApi,
} from '@/lib/orderflow-heatmap'
import { useChartLink } from '@/hooks/useChartLink'
import { ChartLinkBar } from '@/ui/ChartLinkBar'

const MIN_HEIGHT = 420

declare global {
  interface Window {
    OrderflowHeatmap?: OrderflowHeatmapApi
  }
}

function loadHeatmapApi(): Promise<OrderflowHeatmapApi> {
  if (window.OrderflowHeatmap) return Promise.resolve(window.OrderflowHeatmap)
  return new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>('script[data-orderflow-heatmap]')
    if (existing) {
      existing.addEventListener('load', () => {
        if (window.OrderflowHeatmap) resolve(window.OrderflowHeatmap)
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
      if (window.OrderflowHeatmap) resolve(window.OrderflowHeatmap)
      else reject(new Error('OrderflowHeatmap global missing'))
    }
    s.onerror = () => reject(new Error('Failed to load /orderflow-heatmap.js'))
    document.head.appendChild(s)
  })
}

export function OrderflowHeatmapPanel() {
  const link = useChartLink('follow')
  const symbol = (link.symbol || 'BTCUSDT').toUpperCase().replace(/[^A-Z0-9._-]/g, '')

  const hostRef = useRef<HTMLDivElement | null>(null)
  const apiRef = useRef<HeatmapInstance | null>(null)
  const [status, setStatus] = useState<HeatmapStatus | null>(null)
  const [lastClick, setLastClick] = useState('')
  const [loadError, setLoadError] = useState<string | null>(null)

  const onPrice = useCallback((d: HeatmapPriceDetail) => {
    if (!d.live) {
      setLastClick(`${d.price} · non live — ignorato per ordini`)
      return
    }
    const st = apiRef.current?.getStatus()
    if (!st?.live) {
      setLastClick(`${d.price} · getStatus().live=false — ignorato`)
      return
    }
    setLastClick(`${d.symbol} @ ${d.price} · LIVE (riferimento, nessun ordine inviato)`)
    window.dispatchEvent(
      new CustomEvent('nacs:orderflow-price', {
        detail: { ...d, live: true, source: 'orderflow-heatmap' },
      })
    )
  }, [])

  const onStatus = useCallback((s: HeatmapStatus) => {
    setStatus(s)
  }, [])

  useEffect(() => {
    const el = hostRef.current
    if (!el) return
    let cancelled = false
    let instance: HeatmapInstance | null = null

    loadHeatmapApi()
      .then((OFH) => {
        if (cancelled || !hostRef.current) return
        instance = OFH.create(hostRef.current, {
          symbol,
          demo: 'never',
          persistKey: 'nacs-orderflow-heatmap-v1',
          theme: 'bookmap',
          maxFps: 20,
          locale: 'it-IT',
          panels: {
            toolbar: true,
            dom: true,
            volume: true,
            cvd: true,
            bidAsk: true,
            lastPrice: true,
            timeGrid: true,
            crosshair: true,
          },
          provider: OFH.providers.binance({
            limit: 5000,
            staleMs: 10000,
          }),
          onPrice,
          onStatus,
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
    <div className="h-full min-h-0 flex flex-col bg-[#0b0e11] text-[11px]">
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

      <div className="flex flex-wrap items-center gap-2 px-2 py-1 border-t border-[#2b3139] text-[10px] text-[#848e9c] shrink-0">
        <span>
          Stato:{' '}
          <b
            className={
              status?.live
                ? 'text-[#0ecb81]'
                : status?.state === 'demo'
                  ? 'text-[#f0b90b]'
                  : 'text-[#f6465d]'
            }
          >
            {status?.state ?? '—'}
          </b>
          {status?.detail ? ` · ${status.detail}` : ''}
        </span>
        <span className="opacity-70">Binance spot · demo=never</span>
        {lastClick ? (
          <span className="ml-auto text-[#eaecef] truncate max-w-[55%]" title={lastClick}>
            Click: {lastClick}
          </span>
        ) : (
          <span className="ml-auto opacity-50">
            Click prezzo solo se LIVE — nessun ordine automatico
          </span>
        )}
      </div>
    </div>
  )
}

export default OrderflowHeatmapPanel

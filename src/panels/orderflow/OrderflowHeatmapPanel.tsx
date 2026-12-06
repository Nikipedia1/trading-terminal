/**
 * Order Flow Heatmap — deepchart (walls, iceberg, absorption, VWAP, profile, tape, alerts).
 * WidgetKind: orderflow
 * Requires full public/orderflow-heatmap.js (~70KB UMD from zip).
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

const MIN_HEIGHT = 480

declare global {
  interface Window {
    OrderflowHeatmap?: OrderflowHeatmapApi
  }
}

function loadHeatmapApi(): Promise<OrderflowHeatmapApi> {
  if (window.OrderflowHeatmap?.create) return Promise.resolve(window.OrderflowHeatmap)

  return new Promise((resolve, reject) => {
    let settled = false
    const finish = () => {
      if (settled) return
      if (window.OrderflowHeatmap?.create) {
        settled = true
        cleanup()
        resolve(window.OrderflowHeatmap)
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
      fail(typeof d === 'string' ? d : 'Failed to assemble orderflow-heatmap')
    }
    const cleanup = () => {
      document.removeEventListener('orderflow-heatmap-ready', onReady)
      document.removeEventListener('orderflow-heatmap-error', onErr)
    }
    document.addEventListener('orderflow-heatmap-ready', onReady)
    document.addEventListener('orderflow-heatmap-error', onErr)

    const existing = document.querySelector<HTMLScriptElement>('script[data-orderflow-heatmap]')
    if (!existing) {
      const s = document.createElement('script')
      s.src = '/orderflow-heatmap.js?v=deepchart'
      s.async = true
      s.dataset.orderflowHeatmap = '1'
      s.onload = () => {
        // Full UMD: available immediately. Bootstrap: waits for ready event.
        if (window.OrderflowHeatmap?.create) finish()
        else window.setTimeout(() => {
          if (window.OrderflowHeatmap?.create) finish()
        }, 80)
      }
      s.onerror = () => fail('Failed to load /orderflow-heatmap.js')
      document.head.appendChild(s)
    }

    window.setTimeout(() => {
      if (!settled) {
        if (window.OrderflowHeatmap?.create) finish()
        else fail('Timeout loading OrderflowHeatmap — install full module in public/')
      }
    }, 15000)
  })
}

export function OrderflowHeatmapPanel() {
  const link = useChartLink('follow')
  const symbol = (link.symbol || 'BTCUSDT').toUpperCase().replace(/[^A-Z0-9]/g, '')

  const hostRef = useRef<HTMLDivElement | null>(null)
  const apiRef = useRef<HeatmapInstance | null>(null)
  const [status, setStatus] = useState<HeatmapStatus | null>(null)
  const [lastClick, setLastClick] = useState('')
  const [loadError, setLoadError] = useState<string | null>(null)
  const [lastAlert, setLastAlert] = useState('')

  const onPrice = useCallback((d: HeatmapPriceDetail) => {
    if (!d.live) {
      setLastClick(`${d.price} · non live — ignorato per ordini`)
      return
    }
    const st = apiRef.current?.getStatus?.()
    if (st && !st.live) {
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
        hostRef.current.innerHTML = ''

        const full =
          (OFH as OrderflowHeatmapApi & { presets?: { completo?: Record<string, unknown> } }).presets
            ?.completo ?? {}

        instance = OFH.create(hostRef.current, {
          symbol,
          demo: 'never',
          market: 'spot',
          persistKey: 'nacs-orderflow-heatmap-v2',
          theme: 'bookmap',
          maxFps: 24,
          locale: 'it-IT',
          ...full,
          provider: OFH.providers.binance({
            limit: 5000,
            staleMs: 10000,
          }),
          onPrice,
          onStatus,
          onAlert: (a: { type?: string; text?: string; demo?: boolean }) => {
            if (a?.demo) return
            setLastAlert(`${a?.type ?? 'alert'}: ${a?.text ?? ''}`)
          },
        } as Parameters<OrderflowHeatmapApi['create']>[1])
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
    <div className="h-full min-h-0 flex flex-col bg-[#1b2124] text-[11px]">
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
          <div className="opacity-80 mt-0.5">
            Copia <code>orderflow-heatmap.js</code> dallo zip in{' '}
            <code>public/orderflow-heatmap.js</code> e fai push.
          </div>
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
        <span className="opacity-70">Deep · walls · iceberg · absorption · VWAP · profile</span>
        {lastAlert ? (
          <span className="text-[#f0b90b] truncate max-w-[30%]" title={lastAlert}>
            ⚠ {lastAlert}
          </span>
        ) : null}
        {lastClick ? (
          <span className="ml-auto text-[#eaecef] truncate max-w-[40%]" title={lastClick}>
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

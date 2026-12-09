/**
 * Load public/orderflow-heatmap.js once (local static asset only — no CDN).
 */

import type { OrderflowHeatmapApi } from '@/lib/orderflow-heatmap'

declare global {
  interface Window {
    OrderflowHeatmap?: OrderflowHeatmapApi
  }
}

const SCRIPT_SRC = '/orderflow-heatmap.js?v=local70k'
const SCRIPT_ATTR = 'data-orderflow-heatmap'

let loadPromise: Promise<OrderflowHeatmapApi> | null = null

function isValidApi(api: unknown): api is OrderflowHeatmapApi {
  if (!api || typeof api !== 'object') return false
  const a = api as OrderflowHeatmapApi
  return (
    typeof a.create === 'function' &&
    !!a.providers &&
    typeof a.providers.binance === 'function'
  )
}

/**
 * Resolves with window.OrderflowHeatmap after the local UMD script loads.
 * Cached; concurrent callers share one request.
 */
export function loadOrderflowHeatmap(): Promise<OrderflowHeatmapApi> {
  if (isValidApi(window.OrderflowHeatmap)) {
    return Promise.resolve(window.OrderflowHeatmap)
  }
  if (loadPromise) return loadPromise

  loadPromise = new Promise<OrderflowHeatmapApi>((resolve, reject) => {
    let settled = false

    const finish = () => {
      if (settled) return
      if (isValidApi(window.OrderflowHeatmap)) {
        settled = true
        resolve(window.OrderflowHeatmap)
        return
      }
    }

    const fail = (msg: string) => {
      if (settled) return
      settled = true
      loadPromise = null
      reject(new Error(msg))
    }

    const existing = document.querySelector<HTMLScriptElement>(`script[${SCRIPT_ATTR}]`)
    if (existing) {
      existing.addEventListener('load', () => finish())
      existing.addEventListener('error', () =>
        fail('Failed to load /orderflow-heatmap.js (script error)')
      )
      // already loaded before this call
      finish()
      window.setTimeout(() => {
        if (!settled) {
          if (isValidApi(window.OrderflowHeatmap)) finish()
          else fail('Timeout: OrderflowHeatmap global missing after existing script')
        }
      }, 8000)
      return
    }

    const s = document.createElement('script')
    s.src = SCRIPT_SRC
    s.async = true
    s.dataset.orderflowHeatmap = '1'
    s.onload = () => {
      if (isValidApi(window.OrderflowHeatmap)) finish()
      else fail('OrderflowHeatmap API incomplete after script load')
    }
    s.onerror = () =>
      fail(
        'Cannot load /orderflow-heatmap.js — ensure public/orderflow-heatmap.js is deployed (~70KB)'
      )
    document.head.appendChild(s)

    window.setTimeout(() => {
      if (!settled) {
        if (isValidApi(window.OrderflowHeatmap)) finish()
        else fail('Timeout loading OrderflowHeatmap (12s)')
      }
    }, 12000)
  })

  return loadPromise
}

export function peekOrderflowHeatmap(): OrderflowHeatmapApi | null {
  return isValidApi(window.OrderflowHeatmap) ? window.OrderflowHeatmap : null
}

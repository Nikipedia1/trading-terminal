/**
 * Multi-monitor: apri chart o widget in una nuova finestra.
 * Config in sessionStorage; URL opaco (chiave k).
 */

import type { ExchangeId, Interval, WidgetKind } from '@/types'

const SS_PREFIX = 'tt-detach:'

export interface DetachChartConfig {
  type: 'chart'
  symbol: string
  interval: Interval
  exchange: ExchangeId
}

export interface DetachWidgetConfig {
  type: 'widget'
  kind: WidgetKind
  title: string
}

export type DetachConfig = DetachChartConfig | DetachWidgetConfig

function randomKey(): string {
  const b = new Uint8Array(12)
  crypto.getRandomValues(b)
  return [...b].map((x) => x.toString(16).padStart(2, '0')).join('')
}

function openDetached(cfg: DetachConfig): Window | null {
  const key = randomKey()
  try {
    sessionStorage.setItem(SS_PREFIX + key, JSON.stringify(cfg))
  } catch {
    /* */
  }
  const q = new URLSearchParams({ detach: '1', k: key })
  const url = `${window.location.origin}${window.location.pathname}?${q.toString()}`
  const name =
    cfg.type === 'chart'
      ? `tt-chart-${cfg.symbol}`
      : `tt-widget-${cfg.kind}-${key.slice(0, 6)}`
  return window.open(url, name, 'popup=yes,width=1100,height=720')
}

export function detachChartPanel(opts: {
  symbol: string
  interval: Interval
  exchange: ExchangeId
}): Window | null {
  return openDetached({
    type: 'chart',
    symbol: opts.symbol,
    interval: opts.interval,
    exchange: opts.exchange,
  })
}

export function detachWidgetPanel(kind: WidgetKind, title: string): Window | null {
  return openDetached({ type: 'widget', kind, title })
}

export function readDetachConfig(): DetachConfig | null {
  const q = new URLSearchParams(window.location.search)
  if (q.get('detach') !== '1') return null
  const key = q.get('k')
  if (key) {
    try {
      const raw = sessionStorage.getItem(SS_PREFIX + key)
      if (raw) {
        const cfg = JSON.parse(raw) as DetachConfig
        if (cfg?.type === 'widget' && cfg.kind) return cfg
        if (cfg?.type === 'chart' && cfg.symbol) return cfg
        const leg = cfg as unknown as {
          symbol?: string
          interval?: Interval
          exchange?: ExchangeId
        }
        if (leg.symbol && leg.interval && leg.exchange) {
          return {
            type: 'chart',
            symbol: leg.symbol,
            interval: leg.interval,
            exchange: leg.exchange,
          }
        }
      }
    } catch {
      /* */
    }
  }
  const symbol = (q.get('symbol') || '').toUpperCase().replace(/[^A-Z0-9]/g, '')
  if (!symbol) return null
  return {
    type: 'chart',
    symbol,
    interval: (q.get('interval') || '1m') as Interval,
    exchange: (q.get('exchange') || 'binance') as ExchangeId,
  }
}

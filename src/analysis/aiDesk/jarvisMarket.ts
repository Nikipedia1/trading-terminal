/**
 * Fetch dati pubblici per JARVIS: Binance, news, web search, read_url.
 */

import type { Candle } from '@/types'

const BINANCE = 'https://data-api.binance.vision'

function normalizeCrypto(symbol: string): string | null {
  const s = symbol.toUpperCase().replace(/[/_\-]/g, '')
  if (!/^[A-Z0-9]{4,20}$/.test(s)) return null
  const quotes = ['USDT', 'USDC', 'USD', 'BTC', 'ETH', 'EUR', 'BUSD']
  if (!quotes.some((q) => s.endsWith(q) && s.length > q.length)) {
    if (['BTC', 'ETH', 'SOL', 'BNB', 'XRP', 'DOGE', 'ADA', 'AVAX', 'LINK', 'DOT'].includes(s)) {
      return s + 'USDT'
    }
    return null
  }
  return s
}

export async function fetchBinancePrice(symbol: string): Promise<{
  symbol: string
  price: number
  source: string
} | null> {
  const pair = normalizeCrypto(symbol)
  if (!pair) return null
  try {
    const r = await fetch(`${BINANCE}/api/v3/ticker/price?symbol=${encodeURIComponent(pair)}`)
    if (!r.ok) return null
    const d = (await r.json()) as { price?: string }
    const price = Number(d.price)
    if (!Number.isFinite(price)) return null
    return { symbol: pair, price, source: 'binance-public' }
  } catch {
    return null
  }
}

export async function fetchBinanceTicker(symbol: string): Promise<{
  symbol: string
  lastPrice: number
  priceChangePercent: number
  highPrice: number
  lowPrice: number
  volume: number
  source: string
} | null> {
  const pair = normalizeCrypto(symbol)
  if (!pair) return null
  try {
    const r = await fetch(
      `${BINANCE}/api/v3/ticker/24hr?symbol=${encodeURIComponent(pair)}`
    )
    if (!r.ok) return null
    const d = (await r.json()) as Record<string, string>
    const lastPrice = Number(d.lastPrice)
    if (!Number.isFinite(lastPrice)) return null
    return {
      symbol: pair,
      lastPrice,
      priceChangePercent: Number(d.priceChangePercent) || 0,
      highPrice: Number(d.highPrice) || lastPrice,
      lowPrice: Number(d.lowPrice) || lastPrice,
      volume: Number(d.volume) || 0,
      source: 'binance-public',
    }
  } catch {
    return null
  }
}

const ITV_MAP: Record<string, string> = {
  '1m': '1m',
  '3m': '3m',
  '5m': '5m',
  '15m': '15m',
  '30m': '30m',
  '1h': '1h',
  '2h': '2h',
  '4h': '4h',
  '6h': '6h',
  '12h': '12h',
  '1d': '1d',
  '1w': '1w',
}

export async function fetchBinanceCandles(
  symbol: string,
  interval = '1h',
  limit = 120
): Promise<{ symbol: string; interval: string; candles: Candle[]; source: string } | null> {
  const pair = normalizeCrypto(symbol)
  if (!pair) return null
  const itv = ITV_MAP[interval] || '1h'
  const lim = Math.max(20, Math.min(limit, 500))
  try {
    const u = `${BINANCE}/api/v3/klines?symbol=${encodeURIComponent(pair)}&interval=${itv}&limit=${lim}`
    const r = await fetch(u)
    if (!r.ok) return null
    const rows = (await r.json()) as (string | number)[][]
    const candles: Candle[] = rows.map((row) => ({
      time: Number(row[0]),
      open: Number(row[1]),
      high: Number(row[2]),
      low: Number(row[3]),
      close: Number(row[4]),
      volume: Number(row[5]),
    }))
    return { symbol: pair, interval: itv, candles, source: 'binance-public' }
  } catch {
    return null
  }
}

export interface NewsHit {
  title: string
  source: string
  url: string
  publishedAt?: string
}

export async function fetchTerminalNews(q?: string, limit = 6): Promise<NewsHit[]> {
  try {
    const r = await fetch('/api/news', { headers: { Accept: 'application/json' } })
    if (!r.ok) return []
    const d = (await r.json()) as {
      items?: { title: string; source: string; url: string; publishedAt?: string }[]
    }
    let items = d.items || []
    if (q) {
      const parts = q.toLowerCase().split(/\s+/).filter(Boolean)
      items = items.filter((it) =>
        parts.some((p) => (it.title || '').toLowerCase().includes(p))
      )
    }
    return items.slice(0, limit).map((it) => ({
      title: it.title,
      source: it.source,
      url: it.url,
      publishedAt: it.publishedAt,
    }))
  } catch {
    return []
  }
}

export interface WebSearchHit {
  title?: string
  url?: string
  content?: string
  date?: string
}

export interface WebSearchResult {
  engine?: string
  answer?: string
  results: WebSearchHit[]
  error?: string
}

export async function fetchWebSearch(
  query: string,
  topic: 'general' | 'news' | 'finance' = 'general',
  maxResults = 5
): Promise<WebSearchResult> {
  try {
    const r = await fetch('/api/jarvis/search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ query, topic, max_results: maxResults }),
    })
    const d = (await r.json()) as WebSearchResult & {
      engines?: WebSearchResult[]
      error?: string
    }
    if (!r.ok) {
      return { results: [], error: d.error || `HTTP ${r.status}` }
    }
    if (d.engines?.length) {
      const first = d.engines[0]!
      return {
        engine: 'multi',
        answer: first.answer,
        results: d.engines.flatMap((e) => e.results || []).slice(0, maxResults),
      }
    }
    return {
      engine: d.engine,
      answer: d.answer,
      results: d.results || [],
    }
  } catch (e) {
    return {
      results: [],
      error: e instanceof Error ? e.message : 'ricerca non disponibile',
    }
  }
}

export async function fetchPageText(
  url: string
): Promise<{ url: string; text: string } | { error: string }> {
  try {
    const r = await fetch('/api/jarvis/fetch-url', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ url }),
    })
    const d = (await r.json()) as { url?: string; text?: string; error?: string }
    if (!r.ok || d.error) return { error: d.error || `HTTP ${r.status}` }
    return { url: d.url || url, text: d.text || '' }
  } catch (e) {
    return { error: e instanceof Error ? e.message : 'fetch fallito' }
  }
}

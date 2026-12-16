/**
 * Strumenti JARVIS completi: desk live + Binance public + news terminal.
 */

import type { Candle, OrderBook, Trade, Ticker } from '@/types'
import { analyzeCandles, type TaReport } from './taEngine'
import { analyzeSmc, type SmcReport } from './smcEngine'
import { analyzeLiquidity, type LiquidityReport } from './liquidityEngine'
import { jarvisMemory } from './jarvisMemory'
import {
  fetchBinanceCandles,
  fetchBinancePrice,
  fetchBinanceTicker,
  fetchTerminalNews,
} from './jarvisMarket'

export interface MarketCtx {
  symbol: string
  interval: string
  candles: Candle[]
  orderBook: OrderBook | null
  trades: Trade[]
  ticker: Ticker | null
}

export interface ToolResult {
  ok: boolean
  data: unknown
}

function parseNumber(t: string): number | null {
  let s = t.trim().replace(/\s/g, '')
  if (!s) return null
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) {
    s = s.replace(/\./g, '').replace(',', '.')
  } else if (s.includes(',') && !s.includes('.')) {
    s = s.replace(',', '.')
  } else {
    s = s.replace(/,/g, '')
  }
  const n = Number(s)
  return Number.isFinite(n) ? n : null
}

function sameSym(a: string, b: string) {
  return a.toUpperCase().replace(/[/_\-]/g, '') === b.toUpperCase().replace(/[/_\-]/g, '')
}

export async function toolGetPrice(ctx: MarketCtx, symbol?: string): Promise<ToolResult> {
  const sym = (symbol || ctx.symbol).toUpperCase()
  if (sameSym(sym, ctx.symbol) && ctx.ticker?.lastPrice != null) {
    return {
      ok: true,
      data: {
        symbol: ctx.symbol,
        price: ctx.ticker.lastPrice,
        change24h_pct: ctx.ticker.priceChangePercent,
        high: ctx.ticker.highPrice,
        low: ctx.ticker.lowPrice,
        source: 'desk-ticker',
      },
    }
  }
  if (sameSym(sym, ctx.symbol) && ctx.candles.length) {
    const c = ctx.candles[ctx.candles.length - 1]!
    return {
      ok: true,
      data: { symbol: ctx.symbol, price: c.close, source: 'desk-candle' },
    }
  }
  const remote =
    (await fetchBinanceTicker(sym)) ||
    (await fetchBinancePrice(sym).then((p) =>
      p
        ? {
            symbol: p.symbol,
            lastPrice: p.price,
            priceChangePercent: 0,
            highPrice: p.price,
            lowPrice: p.price,
            volume: 0,
            source: p.source,
          }
        : null
    ))
  if (remote) {
    return {
      ok: true,
      data: {
        symbol: remote.symbol,
        price: remote.lastPrice,
        change24h_pct: remote.priceChangePercent,
        high: remote.highPrice,
        low: remote.lowPrice,
        source: remote.source,
      },
    }
  }
  return {
    ok: false,
    data: {
      error: `Prezzo non disponibile per ${sym}. Usa un simbolo crypto (es. BTCUSDT) o selezionalo sul desk.`,
    },
  }
}

export async function toolAnalyze(
  ctx: MarketCtx,
  symbol?: string,
  interval?: string
): Promise<ToolResult> {
  const sym = (symbol || ctx.symbol).toUpperCase()
  const itv = interval || ctx.interval
  let candles = ctx.candles
  let source = 'desk'
  let useSym = ctx.symbol

  if (!sameSym(sym, ctx.symbol) || candles.length < 30) {
    const remote = await fetchBinanceCandles(sym, itv, 150)
    if (remote && remote.candles.length >= 30) {
      candles = remote.candles
      source = remote.source
      useSym = remote.symbol
    }
  }

  if (candles.length < 20) {
    return {
      ok: false,
      data: {
        error:
          'Candele insufficienti. Attendi il feed del desk oppure usa un simbolo crypto (BTCUSDT).',
      },
    }
  }

  const ta = analyzeCandles(candles, useSym, itv)
  const smc = analyzeSmc(candles)
  const liq = sameSym(sym, ctx.symbol)
    ? analyzeLiquidity(
        candles,
        ctx.orderBook,
        ctx.trades,
        ctx.ticker?.highPrice ?? null,
        ctx.ticker?.lowPrice ?? null,
        ctx.ticker?.lastPrice ?? null
      )
    : null

  return {
    ok: true,
    data: {
      symbol: useSym,
      interval: itv,
      source,
      bias: ta.bias,
      technical_summary: ta.summary,
      smc_summary: smc.summary,
      liquidity_summary: liq?.summary ?? ['Liquidità book: solo sul simbolo desk attivo'],
    },
  }
}

export function toolPositionSize(
  entry: number,
  stop: number,
  riskPct = 1,
  accountSize?: number
): ToolResult {
  if (!Number.isFinite(entry) || !Number.isFinite(stop) || entry === stop) {
    return { ok: false, data: { error: 'entry/stop non validi' } }
  }
  let acct = accountSize
  if (acct == null) {
    const facts = jarvisMemory.snapshot().facts
    const fact = facts['capitale'] || facts['capital'] || facts['account']
    if (fact) {
      const m = fact.match(/\d[\d.,]*/)
      if (m) acct = parseNumber(m[0]) ?? undefined
    }
  }
  if (acct == null || !Number.isFinite(acct)) {
    return {
      ok: false,
      data: {
        error: "Capitale sconosciuto. Scrivi: ricorda capitale 25000 EUR",
      },
    }
  }
  const riskAmt = acct * (riskPct / 100)
  const qty = riskAmt / Math.abs(entry - stop)
  return {
    ok: true,
    data: {
      quantity: Math.round(qty * 1e6) / 1e6,
      position_value: Math.round(qty * entry * 100) / 100,
      risk_amount: Math.round(riskAmt * 100) / 100,
      risk_pct: riskPct,
      account_size: acct,
      side: stop < entry ? 'long' : 'short',
      warning: qty * entry > acct ? 'Valore posizione > capitale (serve leva o meno rischio)' : null,
    },
  }
}

export async function toolMarketBriefing(ctx: MarketCtx): Promise<ToolResult> {
  const wl = jarvisMemory.snapshot().watchlist
  const symbols = (wl.length ? wl : [ctx.symbol]).slice(0, 8)
  const items = []
  for (const sym of symbols) {
    if (sameSym(sym, ctx.symbol) && ctx.candles.length >= 2) {
      const ta = analyzeCandles(ctx.candles, ctx.symbol, ctx.interval)
      const last = ctx.candles[ctx.candles.length - 1]!
      items.push({
        symbol: ctx.symbol,
        price: ctx.ticker?.lastPrice ?? last.close,
        change24h_pct: ctx.ticker?.priceChangePercent,
        bias: ta.bias,
        summary: ta.summary.slice(0, 2),
        source: 'desk',
      })
      continue
    }
    const t = await fetchBinanceTicker(sym)
    if (t) {
      items.push({
        symbol: t.symbol,
        price: t.lastPrice,
        change24h_pct: t.priceChangePercent,
        source: t.source,
      })
    } else {
      items.push({ symbol: sym, note: 'dato non disponibile' })
    }
  }
  return { ok: true, data: { briefing: items } }
}

export async function toolNews(query?: string): Promise<ToolResult> {
  const items = await fetchTerminalNews(query, 8)
  if (!items.length) {
    return {
      ok: false,
      data: { error: 'Nessuna notizia (feed offline o filtro troppo stretto).' },
    }
  }
  return { ok: true, data: { news: items } }
}

export type BuiltReports = {
  ta: TaReport | null
  smc: SmcReport | null
  liq: LiquidityReport | null
}

export function buildReports(ctx: MarketCtx): BuiltReports {
  if (ctx.candles.length < 8) return { ta: null, smc: null, liq: null }
  const ta = analyzeCandles(ctx.candles, ctx.symbol, ctx.interval)
  const smc = analyzeSmc(ctx.candles)
  const liq = analyzeLiquidity(
    ctx.candles,
    ctx.orderBook,
    ctx.trades,
    ctx.ticker?.highPrice ?? null,
    ctx.ticker?.lowPrice ?? null,
    ctx.ticker?.lastPrice ?? null
  )
  return { ta, smc, liq }
}

export { parseNumber }

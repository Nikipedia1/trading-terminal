/**
 * Strumenti operativi dell'agente Labs (stile JARVIS).
 */

import type { Candle, OrderBook, Trade, Ticker } from '@/types'
import { analyzeCandles, type TaReport } from './taEngine'
import { analyzeSmc, type SmcReport } from './smcEngine'
import { analyzeLiquidity, type LiquidityReport } from './liquidityEngine'
import { jarvisMemory } from './jarvisMemory'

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
  note?: string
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

export function toolGetPrice(ctx: MarketCtx, symbol?: string): ToolResult {
  const sym = (symbol || ctx.symbol).toUpperCase()
  if (sym === ctx.symbol.toUpperCase() && ctx.ticker?.lastPrice != null) {
    return {
      ok: true,
      data: {
        symbol: sym,
        price: ctx.ticker.lastPrice,
        source: 'desk-ticker',
        change24h: ctx.ticker.priceChangePercent,
      },
    }
  }
  if (sym === ctx.symbol.toUpperCase() && ctx.candles.length) {
    const c = ctx.candles[ctx.candles.length - 1]!
    return {
      ok: true,
      data: { symbol: sym, price: c.close, source: 'desk-candle' },
    }
  }
  return {
    ok: false,
    data: {
      error: `Prezzo non in desk per ${sym}. Imposta il simbolo sul terminale.`,
    },
  }
}

export function toolAnalyze(ctx: MarketCtx): ToolResult {
  if (ctx.candles.length < 30) {
    return {
      ok: false,
      data: { error: 'Servono almeno ~30 candele sul desk.' },
    }
  }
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
  return {
    ok: true,
    data: {
      symbol: ctx.symbol,
      interval: ctx.interval,
      technical: ta,
      smc: { summary: smc.summary },
      liquidity: { summary: liq.summary },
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
    const fact = facts['capitale'] || facts['capital']
    if (fact) {
      const m = fact.match(/\d[\d.,]*/)
      if (m) acct = parseNumber(m[0]) ?? undefined
    }
  }
  if (acct == null || !Number.isFinite(acct)) {
    return {
      ok: false,
      data: {
        error: "Capitale sconosciuto. Dimmi «ricorda capitale 25000 EUR».",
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
      side: stop < entry ? 'long' : 'short',
      warning: qty * entry > acct ? 'Valore posizione > capitale' : null,
    },
  }
}

export function toolMarketBriefing(ctx: MarketCtx): ToolResult {
  const wl = jarvisMemory.snapshot().watchlist
  const symbols = wl.length ? wl.slice(0, 8) : [ctx.symbol]
  const items = symbols.map((sym) => {
    if (sym.toUpperCase() === ctx.symbol.toUpperCase() && ctx.candles.length >= 2) {
      const ta = analyzeCandles(ctx.candles, ctx.symbol, ctx.interval)
      const last = ctx.candles[ctx.candles.length - 1]!
      const prev = ctx.candles[ctx.candles.length - 2]!
      const chg = prev.close ? ((last.close / prev.close - 1) * 100).toFixed(2) : '—'
      return {
        symbol: sym,
        price: last.close,
        change_last_bar_pct: chg,
        bias: ta.bias,
        summary: ta.summary?.slice?.(0, 3) || [],
      }
    }
    return {
      symbol: sym,
      note: 'Fuori dal desk attivo — seleziona il simbolo per dati live',
    }
  })
  return { ok: true, data: { briefing: items, source: 'desk + memoria' } }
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

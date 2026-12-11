/**
 * Strategy Backtester — Vela/LuxAlgo-style:
 * Trade · Analyze · Build · Backtest with performance strip + report tabs.
 * Real candles only (ChartLink / panel market).
 */

import { useMemo, useState, useCallback } from 'react'
import { useChartLink } from '@/hooks/useChartLink'
import { ChartLinkBar } from '@/ui/ChartLinkBar'
import { usePanelMarket } from '@/hooks/usePanelMarket'
import { runBacktest, makeBacktestBot } from './runBacktest'
import type { BotKind } from '../types'
import { BOT_KIND_META } from '../types'
import type { ExchangeId, Interval } from '@/types'

const KINDS = Object.keys(BOT_KIND_META) as BotKind[]

type Tab = 'performance' | 'analysis' | 'log'

function resolveExchange(raw?: string): ExchangeId {
  const e = (raw || 'binance').toLowerCase()
  if (e.includes('futures')) return 'binance_futures'
  if (e.includes('bybit')) return 'bybit'
  if (e.includes('okx')) return 'okx'
  if (e.includes('kucoin')) return 'kucoin'
  return 'binance'
}

function fmtMoney(n: number) {
  const sign = n >= 0 ? '+' : ''
  return sign + n.toFixed(2)
}

function fmtPct(n: number) {
  return n.toFixed(2) + '%'
}

function fmtTime(t: number) {
  const ms = t > 1e12 ? t : t * 1000
  return new Date(ms).toLocaleString(undefined, {
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function EquitySpark({ equity }: { equity: { t: number; equity: number }[] }) {
  if (equity.length < 2) return null
  const vals = equity.map((e) => e.equity)
  const min = Math.min(...vals)
  const max = Math.max(...vals)
  const span = Math.max(max - min, 1e-9)
  const w = 320
  const h = 72
  const pts = equity
    .map((e, i) => {
      const x = (i / (equity.length - 1)) * w
      const y = h - ((e.equity - min) / span) * (h - 4) - 2
      return `${x.toFixed(1)},${y.toFixed(1)}`
    })
    .join(' ')
  const last = vals[vals.length - 1]!
  const up = last >= vals[0]!
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-[72px]" preserveAspectRatio="none">
      <polyline
        fill="none"
        stroke={up ? '#0ecb81' : '#f6465d'}
        strokeWidth="1.5"
        points={pts}
      />
    </svg>
  )
}

function PnLBars({ trades }: { trades: { pnl?: number }[] }) {
  const pnls = trades.map((t) => t.pnl ?? 0).filter((n) => n !== 0)
  if (!pnls.length) return null
  const max = Math.max(...pnls.map(Math.abs), 1)
  return (
    <div className="space-y-0.5">
      <div className="text-[9px] text-[#5e6673] uppercase">P&L per trade</div>
      <div className="flex items-end gap-px h-16">
        {pnls.slice(-80).map((n, i) => (
          <div
            key={i}
            className="flex-1 min-w-[2px] rounded-t"
            style={{
              height: `${Math.max(4, (Math.abs(n) / max) * 100)}%`,
              background: n >= 0 ? '#0ecb81' : '#f6465d',
              opacity: 0.85,
            }}
            title={fmtMoney(n)}
          />
        ))}
      </div>
    </div>
  )
}

export function BacktestPanel() {
  const link = useChartLink('follow')
  const symbol = (link.symbol || 'BTCUSDT').toUpperCase()
  const interval = (link.interval || '15m') as Interval
  const exchange = resolveExchange(link.exchange)
  const { candles, status } = usePanelMarket(symbol, interval, exchange)

  const [kind, setKind] = useState<BotKind>('ema_cross')
  const [tab, setTab] = useState<Tab>('performance')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<ReturnType<typeof runBacktest> | null>(null)
  const [error, setError] = useState<string | null>(null)

  const canRun = candles.length >= 30

  const run = useCallback(() => {
    if (!canRun) return
    setBusy(true)
    setError(null)
    try {
      const bot = makeBacktestBot(kind, symbol)
      const r = runBacktest({
        bot,
        candles: candles.map((c) => ({
          open: c.open,
          high: c.high,
          low: c.low,
          close: c.close,
          volume: c.volume,
          time: c.time,
        })),
      })
      setResult(r)
      setTab('performance')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'backtest failed')
      setResult(null)
    } finally {
      setBusy(false)
    }
  }, [canRun, kind, symbol, candles])

  const metrics = useMemo(() => {
    if (!result) return null
    const { stats, trades } = result
    const closed = trades.filter((t) => t.pnl != null)
    const wins = closed.filter((t) => (t.pnl ?? 0) > 0)
    const losses = closed.filter((t) => (t.pnl ?? 0) < 0)
    const grossWin = wins.reduce((s, t) => s + (t.pnl ?? 0), 0)
    const grossLoss = Math.abs(losses.reduce((s, t) => s + (t.pnl ?? 0), 0))
    const pf = grossLoss > 0 ? grossWin / grossLoss : grossWin > 0 ? Infinity : 0
    const winRate = closed.length ? (wins.length / closed.length) * 100 : 0
    const avgWin = wins.length ? grossWin / wins.length : 0
    const avgLoss = losses.length ? -grossLoss / losses.length : 0
    return {
      net: stats.realizedPnl,
      trades: closed.length,
      winRate,
      wins: wins.length,
      losses: losses.length,
      maxDd: stats.maxDrawdownPct,
      pf,
      avgWin,
      avgLoss,
      finalEquity: stats.finalEquity,
      closed,
    }
  }, [result])

  return (
    <div className="h-full min-h-0 flex flex-col text-[11px] text-[#eaecef] bg-[#0b0e11]">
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

      <div className="px-2 py-1.5 border-b border-[#1e2329] flex flex-wrap items-center gap-2 shrink-0">
        <span className="font-semibold text-[#f0b90b]">Strategy Lab</span>
        <span className="text-[#5e6673]">Trade · Analyze · Build · Backtest</span>
        <select
          className="ml-auto bg-[#12161c] border border-[#2b3139] rounded px-1.5 py-1 text-[11px]"
          value={kind}
          onChange={(e) => setKind(e.target.value as BotKind)}
        >
          {KINDS.map((k) => (
            <option key={k} value={k}>
              {BOT_KIND_META[k].label}
            </option>
          ))}
        </select>
        <button
          type="button"
          disabled={!canRun || busy}
          onClick={run}
          className="px-3 py-1 rounded bg-[#f0b90b] text-[#0b0e11] font-semibold disabled:opacity-40"
        >
          {busy ? 'Running…' : 'Run backtest'}
        </button>
      </div>

      <div className="px-2 py-1 text-[10px] text-[#848e9c] border-b border-[#1e2329] shrink-0">
        {symbol} · {interval} · {exchange} · {candles.length} bars · feed {status}
        {!canRun && candles.length > 0 && <span className="text-[#f0b90b]"> · min 30 barre</span>}
      </div>

      {error && (
        <div className="px-2 py-1 text-[10px] text-[#f6465d] border-b border-[#1e2329]">{error}</div>
      )}

      {metrics && (
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-1 px-2 py-2 border-b border-[#1e2329] bg-[#0d1117] shrink-0">
          <div>
            <div className="text-[9px] text-[#5e6673] uppercase">Net profit</div>
            <div className={`text-[13px] font-semibold ${metrics.net >= 0 ? 'text-[#0ecb81]' : 'text-[#f6465d]'}`}>
              {fmtMoney(metrics.net)}
            </div>
          </div>
          <div>
            <div className="text-[9px] text-[#5e6673] uppercase">Trades</div>
            <div className="text-[13px] font-semibold">{metrics.trades}</div>
          </div>
          <div>
            <div className="text-[9px] text-[#5e6673] uppercase">Win rate</div>
            <div className="text-[13px] font-semibold">
              {fmtPct(metrics.winRate)}{' '}
              <span className="text-[10px] text-[#5e6673]">
                {metrics.wins}|{metrics.losses}
              </span>
            </div>
          </div>
          <div>
            <div className="text-[9px] text-[#5e6673] uppercase">Max DD</div>
            <div className="text-[13px] font-semibold text-[#f6465d]">{fmtPct(metrics.maxDd)}</div>
          </div>
          <div>
            <div className="text-[9px] text-[#5e6673] uppercase">Profit factor</div>
            <div className="text-[13px] font-semibold">
              {metrics.pf === Infinity ? '∞' : metrics.pf.toFixed(2)}
            </div>
          </div>
        </div>
      )}

      {result && (
        <div className="flex gap-1 px-2 pt-1 border-b border-[#1e2329] shrink-0">
          {(
            [
              ['performance', 'Performance'],
              ['analysis', 'Trades analysis'],
              ['log', 'Trades log'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={`px-2 py-1 rounded-t text-[10px] ${
                tab === id ? 'bg-[#1e2329] text-[#eaecef]' : 'text-[#5e6673] hover:text-[#eaecef]'
              }`}
              onClick={() => setTab(id)}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      <div className="flex-1 min-h-0 overflow-auto p-2">
        {!result && (
          <div className="h-full flex flex-col items-center justify-center text-center text-[#5e6673] gap-2 px-4">
            <div className="text-[#eaecef] text-[12px] font-medium">Build & backtest</div>
            <p className="text-[10px] max-w-sm leading-relaxed">
              Scegli una strategia (EMA cross, RSI, breakout, …), collega il simbolo dal chart e premi{' '}
              <b className="text-[#f0b90b]">Run backtest</b>. Report: equity, win rate, drawdown, log
              trade — stile strategy tester (Vela).
            </p>
          </div>
        )}

        {result && tab === 'performance' && metrics && (
          <div className="space-y-3">
            <div className="rounded border border-[#1e2329] bg-[#0d1117] p-2">
              <div className="text-[9px] text-[#5e6673] mb-1 uppercase">Equity curve</div>
              <EquitySpark equity={result.equity} />
            </div>
            <div className="grid grid-cols-2 gap-2 text-[10px]">
              <div className="rounded border border-[#1e2329] p-2">
                <div className="text-[#5e6673]">Final equity</div>
                <div className="text-[12px] font-semibold">{metrics.finalEquity.toFixed(2)}</div>
              </div>
              <div className="rounded border border-[#1e2329] p-2">
                <div className="text-[#5e6673]">Avg win / loss</div>
                <div className="text-[12px]">
                  <span className="text-[#0ecb81]">{fmtMoney(metrics.avgWin)}</span>
                  {' / '}
                  <span className="text-[#f6465d]">{fmtMoney(metrics.avgLoss)}</span>
                </div>
              </div>
              <div className="rounded border border-[#1e2329] p-2 col-span-2">
                <div className="text-[#5e6673]">Strategy</div>
                <div className="text-[12px]">{BOT_KIND_META[kind].label} · {symbol}</div>
              </div>
            </div>
          </div>
        )}

        {result && tab === 'analysis' && metrics && (
          <div className="space-y-3">
            <div className="rounded border border-[#1e2329] p-3 flex items-center gap-4">
              <div
                className="w-16 h-16 rounded-full border-4 flex items-center justify-center text-[12px] font-bold"
                style={{ borderColor: metrics.winRate >= 50 ? '#0ecb81' : '#f6465d' }}
              >
                {fmtPct(metrics.winRate)}
              </div>
              <div className="text-[10px] space-y-1">
                <div>
                  Winning <b className="text-[#0ecb81]">{metrics.wins}</b>
                </div>
                <div>
                  Losing <b className="text-[#f6465d]">{metrics.losses}</b>
                </div>
                <div className="text-[#5e6673]">Closed {metrics.trades}</div>
              </div>
            </div>
            <div className="text-[10px] text-[#848e9c]">
              Media win {fmtMoney(metrics.avgWin)}, media loss {fmtMoney(metrics.avgLoss)}. Profit
              factor {metrics.pf === Infinity ? '∞' : metrics.pf.toFixed(2)}.
            </div>
            <PnLBars trades={metrics.closed} />
          </div>
        )}

        {result && tab === 'log' && (
          <div className="overflow-auto">
            <table className="w-full text-[10px]">
              <thead className="text-[#5e6673] sticky top-0 bg-[#0b0e11]">
                <tr>
                  <th className="text-left py-1">#</th>
                  <th className="text-left">Time</th>
                  <th className="text-left">Side</th>
                  <th className="text-right">Price</th>
                  <th className="text-right">Qty</th>
                  <th className="text-right">P&L</th>
                  <th className="text-left pl-2">Reason</th>
                </tr>
              </thead>
              <tbody>
                {result.trades.map((t, i) => (
                  <tr key={i} className="border-t border-[#1e2329]">
                    <td className="py-0.5 text-[#5e6673]">{i + 1}</td>
                    <td>{fmtTime(t.time)}</td>
                    <td className={t.side === 'long' ? 'text-[#0ecb81]' : 'text-[#f6465d]'}>{t.side}</td>
                    <td className="text-right font-mono">{t.price.toFixed(4)}</td>
                    <td className="text-right font-mono">{t.qty}</td>
                    <td
                      className={`text-right font-mono ${
                        t.pnl == null
                          ? 'text-[#5e6673]'
                          : t.pnl >= 0
                            ? 'text-[#0ecb81]'
                            : 'text-[#f6465d]'
                      }`}
                    >
                      {t.pnl == null ? '—' : fmtMoney(t.pnl)}
                    </td>
                    <td className="pl-2 text-[#848e9c]">{t.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}

export default BacktestPanel

/**
 * Native Footprint panel — aggressor ticks only via tradeBuffer + footprint compute.
 * No external script / CDN / Shadow DOM web component.
 * WidgetKind: footprint
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useChartLink } from '@/hooks/useChartLink'
import { ChartLinkBar } from '@/ui/ChartLinkBar'
import { usePanelMarket } from '@/hooks/usePanelMarket'
import { retainTradeBuffer, queryTradesInRange } from '@/analysis/deepPrint'
import { intervalToSeconds, inferTickSize } from '@/analysis/deepPrint/interval'
import {
  buildFootprintCells,
  buildFootprintBars,
  type FootprintBar,
  type FootprintCell,
} from '@/analysis/footprint'
import type { ExchangeId, Interval } from '@/types'

type Mode = 'bidask' | 'delta' | 'volume'

function fmtPx(p: number) {
  if (!Number.isFinite(p)) return '—'
  if (p >= 1000) return p.toFixed(1)
  if (p >= 1) return p.toFixed(2)
  if (p >= 0.01) return p.toFixed(4)
  return p.toFixed(6)
}

function fmtQty(q: number) {
  if (!Number.isFinite(q) || q <= 0) return ''
  if (q >= 100) return q.toFixed(1)
  if (q >= 1) return q.toFixed(2)
  return q.toFixed(3)
}

function fmtTime(sec: number) {
  const d = new Date(sec * 1000)
  return d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
}

function resolveExchange(raw: string | undefined): ExchangeId {
  const e = (raw || 'binance').toLowerCase()
  if (e.includes('futures') || e === 'binance_futures' || e === 'usdm') return 'binance_futures'
  if (e.includes('bybit')) return 'bybit'
  if (e.includes('okx')) return 'okx'
  if (e.includes('kucoin')) return 'kucoin'
  return 'binance'
}

function cellStyle(
  mode: Mode,
  cell: FootprintCell,
  maxVol: number,
  maxAbsDelta: number,
  isPoc: boolean,
  imbBuy: boolean,
  imbSell: boolean
): React.CSSProperties {
  const tot = cell.buyQty + cell.sellQty
  let bg = 'rgba(30,35,41,0.5)'
  if (mode === 'delta') {
    const a = Math.min(1, Math.abs(cell.delta) / Math.max(maxAbsDelta, 1e-9))
    bg =
      cell.delta > 0
        ? `rgba(14,203,129,${0.12 + a * 0.55})`
        : cell.delta < 0
          ? `rgba(246,70,93,${0.12 + a * 0.55})`
          : 'transparent'
  } else if (mode === 'volume') {
    const a = Math.min(1, tot / Math.max(maxVol, 1e-9))
    bg = `rgba(240,185,11,${0.08 + a * 0.5})`
  } else {
    const a = Math.min(1, tot / Math.max(maxVol, 1e-9))
    bg = `rgba(30,35,41,${0.35 + a * 0.45})`
  }
  return {
    background: bg,
    outline: isPoc ? '1.5px solid #e6b422' : imbBuy || imbSell ? '1px solid rgba(255,255,255,0.35)' : undefined,
    boxShadow: imbBuy
      ? 'inset 2px 0 0 #2ecc83'
      : imbSell
        ? 'inset -2px 0 0 #ff5d73'
        : undefined,
  }
}

function analyzeLast(
  bars: FootprintBar[],
  cells: FootprintCell[],
  candle?: { open: number; high: number; low: number; close: number }
) {
  if (!bars.length) return null
  const b = bars[bars.length - 1]!
  const list = cells.filter((c) => c.timeSec === b.timeSec)
  const vol = b.buyQty + b.sellQty
  const deltaPct = vol ? (b.delta / vol) * 100 : 0
  let buyImb = 0
  let sellImb = 0
  const byPrice = new Map(list.map((c) => [c.price, c]))
  const prices = [...byPrice.keys()].sort((a, x) => a - x)
  for (const p of prices) {
    const c = byPrice.get(p)!
    const below = byPrice.get(prices[prices.indexOf(p) - 1]!)
    const above = byPrice.get(prices[prices.indexOf(p) + 1]!)
    if (below && c.buyQty >= 3 * Math.max(below.sellQty, 0.0001) && c.buyQty >= 0.01) buyImb++
    if (above && c.sellQty >= 3 * Math.max(above.buyQty, 0.0001) && c.sellQty >= 0.01) sellImb++
  }
  let story = 'In formazione…'
  if (vol > 0) {
    if (buyImb >= 2 && b.delta > 0) story = `Pressione buy: ${buyImb} imbalance ▲ · Δ +${fmtQty(b.delta)}`
    else if (sellImb >= 2 && b.delta < 0)
      story = `Pressione sell: ${sellImb} imbalance ▼ · Δ ${fmtQty(b.delta)}`
    else if (Math.abs(deltaPct) >= 25)
      story =
        deltaPct > 0
          ? `Candela aggressiva al rialzo (Δ ${deltaPct.toFixed(0)}%)`
          : `Candela aggressiva al ribasso (Δ ${deltaPct.toFixed(0)}%)`
    else story = `POC ${fmtPx(b.poc)} · Δ ${b.delta >= 0 ? '+' : ''}${fmtQty(b.delta)}`
  }
  return {
    story,
    o: candle?.open,
    h: candle?.high,
    l: candle?.low,
    c: candle?.close,
    delta: b.delta,
    deltaPct,
    poc: b.poc,
    buyImb,
    sellImb,
    vol,
  }
}

export function FootprintPanel() {
  const link = useChartLink('follow')
  const symbol = (link.symbol || 'BTCUSDT').toUpperCase().replace(/[^A-Z0-9]/g, '')
  const exchange = resolveExchange(link.exchange)
  const interval = (link.interval || '1m') as Interval

  const { candles } = usePanelMarket(symbol, interval, exchange)
  const sec = intervalToSeconds(interval)

  const [cells, setCells] = useState<FootprintCell[]>([])
  const [bars, setBars] = useState<FootprintBar[]>([])
  const [mode, setMode] = useState<Mode>('bidask')
  const [maxCandles, setMaxCandles] = useState(16)
  const [rowH, setRowH] = useState(22) // price scale zoom (px per level)
  const [colW, setColW] = useState(88)
  const [axisW, setAxisW] = useState(72)
  const [hover, setHover] = useState<string | null>(null)
  const [showHelp, setShowHelp] = useState(false)
  const [tickHint, setTickHint] = useState(0)

  const scrollRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    return retainTradeBuffer(exchange, symbol)
  }, [exchange, symbol])

  useEffect(() => {
    if (candles.length < 1) {
      setCells([])
      setBars([])
      return
    }
    const slice = candles.slice(-maxCandles)
    const times = slice.map((c) => c.time)
    const t0 = times[0]!
    const t1 = times[times.length - 1]! + sec

    const tick = () => {
      const trades = queryTradesInRange(exchange, symbol, t0, t1)
      if (trades.length) {
        const mid = trades.reduce((s, t) => s + t.price, 0) / trades.length
        setTickHint(inferTickSize(mid))
      }
      const next = buildFootprintCells(trades, times, interval)
      setCells(next)
      setBars(buildFootprintBars(next))
    }
    tick()
    const id = window.setInterval(tick, 600)
    return () => window.clearInterval(id)
  }, [candles, exchange, symbol, interval, sec, maxCandles])

  const { priceLevels, timeCols, cellMap, maxVol, maxAbsDelta, barByTime, imb } = useMemo(() => {
    const times = [...new Set(cells.map((c) => c.timeSec))].sort((a, b) => a - b)
    const prices = [...new Set(cells.map((c) => c.price))].sort((a, b) => b - a)
    const map = new Map<string, FootprintCell>()
    let mv = 0
    let md = 0
    for (const c of cells) {
      map.set(`${c.timeSec}|${c.price}`, c)
      const tot = c.buyQty + c.sellQty
      if (tot > mv) mv = tot
      const ad = Math.abs(c.delta)
      if (ad > md) md = ad
    }
    const bb = new Map<number, FootprintBar>()
    for (const b of bars) bb.set(b.timeSec, b)

    // simple imbalance flags per cell
    const imbMap = new Map<string, { buy: boolean; sell: boolean }>()
    for (const t of times) {
      const col = prices
        .map((p) => map.get(`${t}|${p}`))
        .filter(Boolean) as FootprintCell[]
      const byP = new Map(col.map((c) => [c.price, c]))
      const sorted = [...byP.keys()].sort((a, b) => a - b)
      for (let i = 0; i < sorted.length; i++) {
        const p = sorted[i]!
        const c = byP.get(p)!
        const below = i > 0 ? byP.get(sorted[i - 1]!) : undefined
        const above = i < sorted.length - 1 ? byP.get(sorted[i + 1]!) : undefined
        const buy = !!(below && c.buyQty >= 3 * Math.max(below.sellQty, 1e-9) && c.buyQty > 0)
        const sell = !!(above && c.sellQty >= 3 * Math.max(above.buyQty, 1e-9) && c.sellQty > 0)
        imbMap.set(`${t}|${p}`, { buy, sell })
      }
    }

    return {
      priceLevels: prices,
      timeCols: times,
      cellMap: map,
      maxVol: mv || 1,
      maxAbsDelta: md || 1,
      barByTime: bb,
      imb: imbMap,
    }
  }, [cells, bars])

  const lastCandle = candles.length ? candles[candles.length - 1] : undefined
  const insight = useMemo(
    () =>
      analyzeLast(
        bars,
        cells,
        lastCandle
          ? {
              open: lastCandle.open,
              high: lastCandle.high,
              low: lastCandle.low,
              close: lastCandle.close,
            }
          : undefined
      ),
    [bars, cells, lastCandle]
  )

  const scrollToEnd = useCallback(() => {
    const el = scrollRef.current
    if (!el) return
    el.scrollLeft = el.scrollWidth
  }, [])

  useEffect(() => {
    scrollToEnd()
  }, [timeCols.length, scrollToEnd])

  const priceZoomIn = () => setRowH((h) => Math.min(40, h + 3))
  const priceZoomOut = () => setRowH((h) => Math.max(12, h - 3))
  const autoFit = () => {
    if (!priceLevels.length) return
    const host = scrollRef.current?.clientHeight ?? 360
    const usable = Math.max(120, host - 40)
    const next = Math.floor(usable / Math.max(priceLevels.length, 1))
    setRowH(Math.max(12, Math.min(36, next)))
    scrollToEnd()
  }

  return (
    <div className="h-full min-h-0 flex flex-col bg-[#12171d] text-[11px] text-[#cfd5df]">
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

      {insight && (
        <div className="px-2 py-1.5 border-b border-[#232b35] bg-[#0d1117] shrink-0">
          <div className="text-[11px] text-[#e6e9ee] font-medium">{insight.story}</div>
          <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[10px] text-[#7d8795]">
            {insight.c != null && (
              <span>
                C{' '}
                <b className={insight.c >= (insight.o ?? insight.c) ? 'text-[#2ecc83]' : 'text-[#ff5d73]'}>
                  {fmtPx(insight.c)}
                </b>
              </span>
            )}
            <span>
              Δ{' '}
              <b className={insight.delta >= 0 ? 'text-[#2ecc83]' : 'text-[#ff5d73]'}>
                {insight.delta >= 0 ? '+' : ''}
                {fmtQty(insight.delta)} ({insight.deltaPct.toFixed(0)}%)
              </b>
            </span>
            <span>
              POC <b className="text-[#e6b422]">{fmtPx(insight.poc)}</b>
            </span>
            <span>
              Imb <span className="text-[#2ecc83]">▲{insight.buyImb}</span>{' '}
              <span className="text-[#ff5d73]">▼{insight.sellImb}</span>
            </span>
            <span className="opacity-70">tick {tickHint || '—'}</span>
          </div>
          {hover && <div className="mt-1 text-[10px] text-[#90caf9]">{hover}</div>}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-1.5 px-2 py-1 border-b border-[#232b35] text-[10px] shrink-0">
        <span className="text-[#e6e9ee] font-medium">{symbol}</span>
        <span className="text-[#7d8795]">{interval}</span>

        <span className="w-px h-3 bg-[#232b35]" />

        {(['bidask', 'delta', 'volume'] as Mode[]).map((m) => (
          <button
            key={m}
            type="button"
            className={`px-1.5 py-0.5 rounded border ${
              mode === m ? 'border-[#2ecc83]/50 text-[#2ecc83]' : 'border-[#232b35] text-[#7d8795]'
            }`}
            onClick={() => setMode(m)}
          >
            {m === 'bidask' ? 'Bid×Ask' : m === 'delta' ? 'Delta' : 'Vol'}
          </button>
        ))}

        <span className="w-px h-3 bg-[#232b35]" />
        <span className="text-[9px] uppercase text-[#5e6673]">Scala</span>
        <button
          type="button"
          className="px-1.5 py-0.5 rounded border border-[#3d4654]"
          title="Zoom scala prezzi"
          onClick={priceZoomIn}
        >
          Price +
        </button>
        <button
          type="button"
          className="px-1.5 py-0.5 rounded border border-[#3d4654]"
          title="Zoom out scala prezzi"
          onClick={priceZoomOut}
        >
          Price −
        </button>
        <button
          type="button"
          className="px-1.5 py-0.5 rounded border border-[#2ecc83]/35 text-[#2ecc83]"
          onClick={autoFit}
        >
          Auto fit
        </button>
        <button
          type="button"
          className="px-1.5 py-0.5 rounded border border-[#232b35]"
          title="Asse prezzi più largo"
          onClick={() => setAxisW((w) => Math.min(140, w + 12))}
        >
          Axis +
        </button>
        <button
          type="button"
          className="px-1.5 py-0.5 rounded border border-[#232b35]"
          title="Asse prezzi più stretto"
          onClick={() => setAxisW((w) => Math.max(48, w - 12))}
        >
          Axis −
        </button>
        <button
          type="button"
          className="px-1.5 py-0.5 rounded border border-[#232b35]"
          onClick={() => setColW((w) => Math.min(140, w + 10))}
        >
          ↔+
        </button>
        <button
          type="button"
          className="px-1.5 py-0.5 rounded border border-[#232b35]"
          onClick={() => setColW((w) => Math.max(52, w - 10))}
        >
          ↔−
        </button>

        <label className="flex items-center gap-1 text-[#7d8795] ml-1">
          bars
          <select
            className="bg-[#1b2128] border border-[#232b35] rounded px-1 py-0.5"
            value={maxCandles}
            onChange={(e) => setMaxCandles(+e.target.value)}
          >
            {[8, 12, 16, 24, 32].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>

        <button
          type="button"
          className="px-1.5 py-0.5 rounded border border-[#232b35] ml-auto"
          onClick={() => setShowHelp((v) => !v)}
        >
          ?
        </button>
      </div>

      {showHelp && (
        <div className="px-2 py-1.5 text-[10px] text-[#9aa4b2] border-b border-[#232b35] bg-[#0b0e11] leading-relaxed shrink-0">
          <b className="text-[#e6e9ee]">Native footprint</b>: celle da trade aggressor reali (stesso
          buffer del tape). <span className="text-[#2ecc83]">Verde</span> = buy qty ·{' '}
          <span className="text-[#ff5d73]">rosso</span> = sell qty · aureola oro = POC. Price +/− e
          Axis +/− regolano la scala come sul chart. Nessun script esterno.
        </div>
      )}

      <div ref={scrollRef} className="flex-1 min-h-0 overflow-auto relative">
        {priceLevels.length === 0 ? (
          <div className="h-full flex items-center justify-center text-[#7d8795] text-[11px] px-4 text-center">
            In attesa di trade aggressor su {symbol}…
            <br />
            <span className="text-[10px] opacity-70">
              Serve stream live (apri anche Tape/Chart sullo stesso simbolo).
            </span>
          </div>
        ) : (
          <div className="inline-flex min-w-full">
            {/* matrix */}
            <div>
              <div className="flex sticky top-0 z-10 bg-[#12171d] border-b border-[#232b35]">
                {timeCols.map((t) => (
                  <div
                    key={t}
                    className="text-center text-[9px] text-[#7d8795] border-r border-[#1c222b] py-0.5"
                    style={{ width: colW }}
                  >
                    {fmtTime(t)}
                  </div>
                ))}
              </div>
              {priceLevels.map((p) => (
                <div key={p} className="flex" style={{ height: rowH }}>
                  {timeCols.map((t) => {
                    const cell = cellMap.get(`${t}|${p}`)
                    const bar = barByTime.get(t)
                    const isPoc = !!(bar && Math.abs(bar.poc - p) < 1e-12)
                    const flags = imb.get(`${t}|${p}`)
                    if (!cell) {
                      return (
                        <div
                          key={t}
                          style={{ width: colW, height: rowH }}
                          className="border-r border-b border-[#1a1f27]"
                        />
                      )
                    }
                    return (
                      <div
                        key={t}
                        style={{
                          width: colW,
                          height: rowH,
                          ...cellStyle(
                            mode,
                            cell,
                            maxVol,
                            maxAbsDelta,
                            isPoc,
                            !!flags?.buy,
                            !!flags?.sell
                          ),
                        }}
                        className="border-r border-b border-[#1a1f27] flex items-center justify-center gap-0.5 text-[9px] font-mono cursor-default"
                        onMouseEnter={() =>
                          setHover(
                            `${fmtPx(p)} · bid ${fmtQty(cell.sellQty)} · ask ${fmtQty(cell.buyQty)} · Δ ${cell.delta >= 0 ? '+' : ''}${fmtQty(cell.delta)}`
                          )
                        }
                        onMouseLeave={() => setHover(null)}
                      >
                        {mode === 'bidask' ? (
                          <>
                            <span className="text-[#ff5d73]">{fmtQty(cell.sellQty)}</span>
                            <span className="text-[#3d4654]">×</span>
                            <span className="text-[#2ecc83]">{fmtQty(cell.buyQty)}</span>
                          </>
                        ) : mode === 'delta' ? (
                          <span className={cell.delta >= 0 ? 'text-[#2ecc83]' : 'text-[#ff5d73]'}>
                            {cell.delta >= 0 ? '+' : ''}
                            {fmtQty(cell.delta)}
                          </span>
                        ) : (
                          <span className="text-[#e6e9ee]">{fmtQty(cell.buyQty + cell.sellQty)}</span>
                        )}
                      </div>
                    )
                  })}
                </div>
              ))}
              {/* footer delta per colonna */}
              <div className="flex border-t border-[#232b35] sticky bottom-0 bg-[#0d1117]">
                {timeCols.map((t) => {
                  const b = barByTime.get(t)
                  const d = b?.delta ?? 0
                  return (
                    <div
                      key={t}
                      style={{ width: colW }}
                      className="text-center text-[9px] font-mono py-0.5 border-r border-[#1c222b]"
                    >
                      <span className={d >= 0 ? 'text-[#2ecc83]' : 'text-[#ff5d73]'}>
                        {d >= 0 ? '+' : ''}
                        {fmtQty(d)}
                      </span>
                    </div>
                  )
                })}
              </div>
            </div>

            {/* price axis — adjustable width */}
            <div
              className="sticky right-0 z-20 border-l border-[#374151] bg-[#0d1117]/95"
              style={{ width: axisW }}
            >
              <div className="h-[18px] border-b border-[#232b35]" />
              {priceLevels.map((p) => (
                <div
                  key={p}
                  className="flex items-center justify-end pr-1.5 font-mono text-[10px] text-[#9aa4b2] border-b border-[#1a1f27]"
                  style={{ height: rowH }}
                >
                  {fmtPx(p)}
                </div>
              ))}
              <div className="text-[9px] text-[#5e6673] text-center py-0.5">Δ</div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

export default FootprintPanel

/**
 * Paper trading ticket – positions, ticket, exports-friendly tabs.
 * Restored compact implementation (full KuCoin-style UI can be re-expanded).
 */

import { useMemo, useState } from 'react'
import { useMarketStore } from '@/stores/marketStore'
import {
  usePaperStore,
  positionUnrealizedPnl,
  MAX_LEVERAGE,
  MIN_LEVERAGE,
} from './paperStore'
import type { PaperSide } from './types'
import { EmptyState } from '@/ui/EmptyState'
import { ClientReports } from '@/ui/ClientReports'

type BottomTab = 'positions' | 'orders' | 'fills' | 'reports'

function fmt(n: number, d = 2): string {
  if (!Number.isFinite(n)) return '—'
  return n.toLocaleString(undefined, { minimumFractionDigits: d, maximumFractionDigits: d })
}

export function PaperTradingPanel() {
  const symbol = useMarketStore((s) => s.symbol)
  const lastPrice = useMarketStore((s) => s.lastPrice)
  const positions = usePaperStore((s) => s.positions)
  const fills = usePaperStore((s) => s.fills)
  const openOrders = usePaperStore((s) => s.openOrders)
  const account = usePaperStore((s) => s.account)
  const placeMarket = usePaperStore((s) => s.placeMarket)
  const closePosition = usePaperStore((s) => s.closePosition)
  const cancelOrder = usePaperStore((s) => s.cancelOrder)

  const [side, setSide] = useState<PaperSide>('long')
  const [qty, setQty] = useState(0.001)
  const [leverage, setLeverage] = useState(5)
  const [tab, setTab] = useState<BottomTab>('positions')
  const [msg, setMsg] = useState<string | null>(null)

  const upnl = useMemo(
    () => positions.reduce((s, p) => s + positionUnrealizedPnl(p), 0),
    [positions]
  )

  const onSubmit = () => {
    setMsg(null)
    try {
      const r = placeMarket({
        symbol: symbol.toUpperCase(),
        side,
        qty,
        leverage: Math.min(MAX_LEVERAGE, Math.max(MIN_LEVERAGE, leverage)),
        price: lastPrice || 0,
      })
      if (r && typeof r === 'object' && 'error' in r && (r as { error?: string }).error) {
        setMsg(String((r as { error?: string }).error))
      } else {
        setMsg('Ordine paper inviato')
      }
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Errore')
    }
  }

  return (
    <div className="h-full flex flex-col bg-[#0b0e11] text-[12px] text-[#eaecef]">
      <div className="px-3 py-2 border-b border-[#2b3139] flex flex-wrap items-center gap-2 shrink-0">
        <span className="font-semibold text-[#f0b90b]">Paper</span>
        <span className="font-mono text-[#848e9c]">{symbol}</span>
        <span className="ml-auto font-mono tabular-nums text-[11px]">
          bal {fmt(account.balance)} · uPnL{' '}
          <span className={upnl >= 0 ? 'text-[#0ecb81]' : 'text-[#f6465d]'}>{fmt(upnl)}</span>
        </span>
      </div>

      <div className="px-3 py-2 border-b border-[#2b3139] space-y-2 shrink-0">
        <div className="flex gap-1">
          <button
            type="button"
            className={
              'flex-1 py-1.5 rounded-lg text-[11px] font-semibold ' +
              (side === 'long' ? 'bg-[#0ecb81]/20 text-[#0ecb81]' : 'bg-[#1e2329] text-[#848e9c]')
            }
            onClick={() => setSide('long')}
          >
            Long
          </button>
          <button
            type="button"
            className={
              'flex-1 py-1.5 rounded-lg text-[11px] font-semibold ' +
              (side === 'short' ? 'bg-[#f6465d]/20 text-[#f6465d]' : 'bg-[#1e2329] text-[#848e9c]')
            }
            onClick={() => setSide('short')}
          >
            Short
          </button>
        </div>
        <div className="flex gap-2 items-center">
          <label className="text-[#848e9c] text-[11px] flex items-center gap-1">
            Qty
            <input
              type="number"
              step="any"
              className="w-24 bg-[#12161c] border border-[#2b3139] rounded px-1.5 py-1 font-mono"
              value={qty}
              onChange={(e) => setQty(Number(e.target.value) || 0)}
            />
          </label>
          <label className="text-[#848e9c] text-[11px] flex items-center gap-1">
            Lev
            <input
              type="number"
              min={MIN_LEVERAGE}
              max={MAX_LEVERAGE}
              className="w-14 bg-[#12161c] border border-[#2b3139] rounded px-1.5 py-1 font-mono"
              value={leverage}
              onChange={(e) => setLeverage(Number(e.target.value) || 1)}
            />
          </label>
          <button
            type="button"
            className="ml-auto px-3 py-1.5 rounded-lg bg-[#f0b90b] text-[#0b0e11] text-[11px] font-semibold"
            onClick={onSubmit}
          >
            Market {side === 'long' ? 'Buy' : 'Sell'}
          </button>
        </div>
        {msg && <p className="text-[10px] text-[#848e9c]">{msg}</p>}
      </div>

      <div className="flex border-b border-[#2b3139] text-[10px] shrink-0">
        {(
          [
            ['positions', 'Positions'],
            ['orders', 'Orders'],
            ['fills', 'Fills'],
            ['reports', 'Reports'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            className={
              'px-3 py-1.5 ' +
              (tab === id ? 'text-[#f0b90b] border-b-2 border-[#f0b90b]' : 'text-[#848e9c]')
            }
            onClick={() => setTab(id)}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto p-2">
        {tab === 'positions' &&
          (positions.length === 0 ? (
            <EmptyState
              compact
              title="Nessuna posizione aperta"
              description="Apri una posizione market paper per vedere size, entry e PnL."
            />
          ) : (
            positions.map((p) => {
              const u = positionUnrealizedPnl(p)
              return (
                <div
                  key={p.id}
                  className="flex items-center justify-between gap-2 px-2 py-1.5 border-b border-[#1e2329] font-mono text-[11px]"
                >
                  <span>
                    <span className={p.side === 'long' ? 'text-[#0ecb81]' : 'text-[#f6465d]'}>
                      {p.side}
                    </span>{' '}
                    {p.symbol} {fmtQty(p.qty)} @ {fmt(p.entryPrice)}
                  </span>
                  <span className="flex items-center gap-2">
                    <span className={u >= 0 ? 'text-[#0ecb81]' : 'text-[#f6465d]'}>{fmt(u)}</span>
                    <button
                      type="button"
                      className="text-[#f6465d] underline text-[10px]"
                      onClick={() => closePosition(p.id, lastPrice || p.entryPrice)}
                    >
                      Close
                    </button>
                  </span>
                </div>
              )
            })
          ))}

        {tab === 'orders' &&
          (openOrders.length === 0 ? (
            <EmptyState
              compact
              title="Nessun ordine aperto"
              description="Limit e stop aperti restano qui fino a fill o cancel."
            />
          ) : (
            openOrders.map((o) => (
              <div
                key={o.id}
                className="flex justify-between px-2 py-1 border-b border-[#1e2329] font-mono text-[11px]"
              >
                <span>
                  {o.side} {o.type} {o.symbol} {fmtQty(o.qty)}
                </span>
                <button
                  type="button"
                  className="text-[#f6465d] underline text-[10px]"
                  onClick={() => cancelOrder(o.id)}
                >
                  Cancel
                </button>
              </div>
            ))
          ))}

        {tab === 'fills' &&
          (fills.length === 0 ? (
            <EmptyState
              compact
              title="Nessun fill"
              description="I fill paper con fee e realized PnL compaiono qui."
            />
          ) : (
            fills.slice(0, 50).map((f) => (
              <div
                key={f.id}
                className="px-2 py-1 border-b border-[#1e2329] font-mono text-[10px] text-[#848e9c]"
              >
                {new Date(f.ts).toLocaleTimeString()} {f.action} {f.side} {f.symbol}{' '}
                {fmtQty(f.qty)} @ {fmt(f.price)}
              </div>
            ))
          ))}

        {tab === 'reports' && <ClientReports />}
      </div>
    </div>
  )
}

function fmtQty(n: number): string {
  if (!Number.isFinite(n)) return '—'
  if (n >= 1) return n.toFixed(4)
  return n.toFixed(6)
}

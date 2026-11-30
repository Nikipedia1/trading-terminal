/**
 * Status bar: compact SLA for traders; full feed diagnostics behind Advanced.
 * Trust / legal strip always visible underneath.
 */

import { useEffect, useMemo, useState } from 'react'
import { useLayoutStore } from '@/stores/layoutStore'
import {
  getFeedHealth,
  subscribeFeedHealth,
  type FeedHealthSnapshot,
} from '@/data/shared'
import { evaluateSla } from '@/data/market/feedPolicy'
import { useMarketStore } from '@/stores/marketStore'
import { DeskTrustBar } from '@/compliance'

const ADV_KEY = 'nacs-feed-advanced'

function ageLabel(ms: number | null): string {
  if (ms == null) return '—'
  if (ms < 1000) return `${ms}ms`
  return `${(ms / 1000).toFixed(1)}s`
}

function readAdvanced(): boolean {
  try {
    return localStorage.getItem(ADV_KEY) === '1'
  } catch {
    return false
  }
}

export function FeedHealthHud() {
  const primaryPanelId = useLayoutStore((s) => s.primaryPanelId)
  const panels = useLayoutStore((s) => s.panels)
  const primary = panels.find((p) => p.id === primaryPanelId) ?? panels[0]
  const exchange = primary?.exchange ?? 'binance'
  const symbol = primary?.symbol ?? 'BTCUSDT'
  const streamDropped = useMarketStore((s) => s.streamDropped)
  const historyMeta = useMarketStore((s) => s.historyMeta)

  const [h, setH] = useState<FeedHealthSnapshot>(() => getFeedHealth(exchange, symbol))
  const [showErrors, setShowErrors] = useState(false)
  const [advanced, setAdvanced] = useState(readAdvanced)

  useEffect(() => {
    setH(getFeedHealth(exchange, symbol))
    return subscribeFeedHealth((snap) => {
      if (snap.exchange === exchange && snap.symbol === symbol.toUpperCase()) {
        setH(snap)
      }
    })
  }, [exchange, symbol])

  useEffect(() => {
    const id = window.setInterval(() => {
      setH(getFeedHealth(exchange, symbol))
    }, 1000)
    return () => window.clearInterval(id)
  }, [exchange, symbol])

  const sla = useMemo(
    () =>
      evaluateSla({
        bookAgeMs: h.bookAgeMs,
        tickAgeMs: h.tickAgeMs,
        latencyP99: h.latencyP99,
        gapsRecent: h.gaps,
      }),
    [h.bookAgeMs, h.tickAgeMs, h.latencyP99, h.gaps]
  )

  const p50 = h.latencyP50 != null ? `${Math.round(h.latencyP50)}ms` : '—'
  const p99 = h.latencyP99 != null ? `${Math.round(h.latencyP99)}ms` : '—'
  const errN = h.errorQueue?.length ?? 0

  const slaClass =
    sla.level === 'crit'
      ? 'text-[#f6465d] font-semibold'
      : sla.level === 'warn'
        ? 'text-[#f0b90b] font-medium'
        : 'text-[#0ecb81]'

  const statusLabel = h.bookStale
    ? 'Book ritardato'
    : h.tickStale
      ? 'Tick ritardato'
      : h.status === 'connected'
        ? 'Connesso'
        : h.status === 'connecting'
          ? 'Connessione…'
          : h.status

  const statusClass =
    h.bookStale || h.tickStale
      ? 'text-[#f6465d] font-semibold'
      : h.status === 'connected'
        ? 'text-[#0ecb81]'
        : 'text-[#f0b90b]'

  const toggleAdvanced = () => {
    setAdvanced((v) => {
      const next = !v
      try {
        localStorage.setItem(ADV_KEY, next ? '1' : '0')
      } catch {
        /* */
      }
      return next
    })
  }

  return (
    <div className="fixed bottom-0 left-0 right-0 z-[40] border-t border-[#1e2329] bg-[#0b0e11]/95 backdrop-blur-sm">
      <div className="px-3 py-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#848e9c]">
        <span className="text-[#eaecef] font-medium tabular-nums">
          {symbol}
          <span className="text-[#5e6673] font-normal"> · {exchange}</span>
        </span>

        <span className={slaClass} title={sla.reasons.join(', ') || 'SLA ok'}>
          {sla.level === 'ok' ? 'SLA ok' : `SLA ${sla.level}`}
        </span>

        <span className={statusClass}>{statusLabel}</span>

        {!advanced && sla.level !== 'ok' && sla.reasons[0] && (
          <span className="text-[#5e6673] truncate max-w-[12rem]" title={sla.reasons.join(', ')}>
            {sla.reasons[0]}
          </span>
        )}

        <button
          type="button"
          className={
            'ml-auto px-2 py-0.5 rounded-md border text-[10px] font-medium transition-colors ' +
            (advanced
              ? 'border-[#f0b90b]/40 text-[#f0b90b] bg-[#f0b90b]/10'
              : 'border-[#2b3139] text-[#5e6673] hover:text-[#848e9c]')
          }
          onClick={toggleAdvanced}
          title="Metriche feed dettagliate (per analisi tecnica)"
        >
          {advanced ? 'Advanced · on' : 'Advanced'}
        </button>
      </div>

      {advanced && (
        <div className="px-3 pb-1.5 flex flex-wrap items-center gap-x-4 gap-y-0.5 text-[10px] font-mono text-[#848e9c] border-t border-[#1e2329]/80">
          <span>
            lag p50 <span className="text-[#eaecef]">{p50}</span>
            {' · p99 '}
            <span className="text-[#eaecef]">{p99}</span>
          </span>
          <span>
            tick{' '}
            <span className={h.tickStale ? 'text-[#f6465d]' : 'text-[#eaecef]'}>
              {ageLabel(h.tickAgeMs)}
            </span>
            {' · book '}
            <span className={h.bookStale ? 'text-[#f6465d]' : 'text-[#eaecef]'}>
              {ageLabel(h.bookAgeMs)}
            </span>
          </span>
          <span>
            gaps <span className={h.gaps > 0 ? 'text-[#f0b90b]' : 'text-[#eaecef]'}>{h.gaps}</span>
            {' · resync '}
            <span className="text-[#eaecef]">{h.resyncs}</span>
            {' · reconn '}
            <span className="text-[#eaecef]">{h.reconnects}</span>
          </span>
          {(streamDropped?.trades || streamDropped?.book) && (
            <span className="text-[#f0b90b]">
              drop t{streamDropped?.trades ?? 0}/b{streamDropped?.book ?? 0}
            </span>
          )}
          {historyMeta?.fallbackUsed && (
            <span className="text-[#f0b90b]">hist · {historyMeta.exchangeUsed}</span>
          )}
          <button
            type="button"
            className={`px-1 rounded ${errN > 0 ? 'text-[#f6465d]' : 'text-[#5e6673]'} hover:underline`}
            onClick={() => setShowErrors((v) => !v)}
          >
            err {errN}
          </button>
          <span className="text-[#5e6673]">Dettaglio anche in + Panel → Ops</span>
        </div>
      )}

      {showErrors && advanced && errN > 0 && (
        <div className="absolute bottom-full left-0 right-0 max-h-32 overflow-y-auto bg-[#12161c] border border-[#2b3139] p-2 text-[10px]">
          {h.errorQueue.map((e, i) => (
            <div key={`${e.ts}-${i}`} className="text-[#f6465d] font-mono">
              {new Date(e.ts).toLocaleTimeString()} [{e.code}] {e.message}
            </div>
          ))}
        </div>
      )}

      <DeskTrustBar />
    </div>
  )
}

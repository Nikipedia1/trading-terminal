/**
 * Execution bar with clear hierarchy: mode · size · tools · PnL · arm.
 */

import { useState } from 'react'
import { useExecutionStore } from '@/trading/execution/executionStore'
import {
  vaultStore,
  vaultUnlock,
  vaultDelete,
  listVaultMeta,
  setSessionCredentials,
  type LiveVenue,
} from '@/trading/credentials/vault'
import { LIVE_NOTES } from '@/trading/live/binanceSigned'
import { auditList, auditExportJson, auditClear } from '@/trading/audit/auditLog'
import { useRiskStore } from '@/trading/risk'
import { reconcileVenue } from '@/trading/reconcile'
import { useOmsStore } from '@/trading/oms'
import {
  exportPaperFillsCsv,
  exportOmsOrdersCsv,
  exportAuditCsv,
  summarizePnl,
} from '@/trading/export'
import { usePaperStore } from '@/trading/paper'

function Divider() {
  return <span className="hidden sm:inline w-px h-4 bg-[#2b3139] shrink-0" aria-hidden />
}

export function ExecutionBar() {
  const mode = useExecutionStore((s) => s.mode)
  const liveRiskAccepted = useExecutionStore((s) => s.liveRiskAccepted)
  const hotkeysEnabled = useExecutionStore((s) => s.hotkeysEnabled)
  const defaultQty = useExecutionStore((s) => s.defaultQty)
  const armLive = useExecutionStore((s) => s.armLive)
  const disarmLive = useExecutionStore((s) => s.disarmLive)
  const acceptLiveRisk = useExecutionStore((s) => s.acceptLiveRisk)
  const setHotkeysEnabled = useExecutionStore((s) => s.setHotkeysEnabled)
  const setDefaultQty = useExecutionStore((s) => s.setDefaultQty)

  const limits = useRiskStore((s) => s.limits)
  const consecutiveRejects = useRiskStore((s) => s.consecutiveRejects)
  const dailyRealizedPnl = useRiskStore((s) => s.dailyRealizedPnl)
  const setLimits = useRiskStore((s) => s.setLimits)
  const setKillSwitch = useRiskStore((s) => s.setKillSwitch)
  const resetCircuit = useRiskStore((s) => s.resetCircuit)

  const omsOrders = useOmsStore((s) => s.orders)
  const fills = usePaperStore((s) => s.fills)

  const [showVault, setShowVault] = useState(false)
  const [showAudit, setShowAudit] = useState(false)
  const [showRisk, setShowRisk] = useState(false)
  const [showExport, setShowExport] = useState(false)
  const [venue, setVenue] = useState<LiveVenue>('binance_futures')
  const [apiKey, setApiKey] = useState('')
  const [apiSecret, setApiSecret] = useState('')
  const [pass, setPass] = useState('')
  const [msg, setMsg] = useState<string | null>(null)
  const [reconciling, setReconciling] = useState(false)

  const meta = listVaultMeta()
  const pnlSum = summarizePnl(fills)

  const saveVault = async () => {
    const r = await vaultStore(venue, apiKey, apiSecret, pass)
    setMsg(r.ok ? 'Vault salvato (cifrato)' : r.error)
    if (r.ok) {
      setApiKey('')
      setApiSecret('')
    }
  }

  const unlock = async () => {
    const r = await vaultUnlock(venue, pass)
    if (!r.ok) {
      setMsg(r.error)
      return
    }
    setSessionCredentials(venue, r.apiKey, r.apiSecret)
    setMsg('Sessione sbloccata — arma live per operare')
    setApiKey('')
    setApiSecret('')
  }

  const runReconcile = async () => {
    setReconciling(true)
    setMsg(null)
    try {
      const r = await reconcileVenue(venue)
      if (!r.ok) {
        setMsg(`Riconciliazione fallita: ${r.error}`)
      } else {
        setMsg(
          `OK: ${r.positions.length} posizioni, ${r.balances.length} saldi` +
            (r.desyncNotes.length ? ` · ${r.desyncNotes.join('; ')}` : '')
        )
      }
    } finally {
      setReconciling(false)
    }
  }

  const toolBtn =
    'px-2 py-1 rounded-md border border-[#2b3139] text-[11px] text-[#848e9c] hover:text-[#eaecef] hover:border-[#3a424d] transition-colors'

  return (
    <div className="border-b border-[#1e2329] bg-[#0b0e11]">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 px-3 py-1.5">
        {/* 1. Mode */}
        <span
          className={
            'px-2.5 py-1 rounded-md text-[11px] font-bold tracking-wide ' +
            (mode === 'paper'
              ? 'bg-[#f0b90b]/15 text-[#f0b90b] border border-[#f0b90b]/35'
              : 'bg-[#f6465d]/20 text-[#f6465d] border border-[#f6465d]/40')
          }
        >
          {mode === 'paper' ? 'PAPER' : 'LIVE'}
        </span>

        {limits.killSwitch && (
          <span className="px-2 py-1 rounded-md bg-[#f6465d]/25 text-[#f6465d] text-[11px] font-bold border border-[#f6465d]/40">
            KILL
          </span>
        )}

        <Divider />

        {/* 2. Size & hotkeys */}
        <label className="flex items-center gap-1.5 text-[11px] text-[#848e9c]">
          <span className="text-[#5e6673] uppercase tracking-wide text-[9px] font-semibold">Qty</span>
          <input
            type="number"
            step="any"
            className="w-[4.5rem] bg-[#12161c] border border-[#2b3139] rounded-md px-1.5 py-1 text-[12px] text-[#eaecef] font-mono"
            value={defaultQty}
            onChange={(e) => setDefaultQty(Number(e.target.value) || 0.001)}
          />
        </label>

        <label className="flex items-center gap-1.5 text-[11px] text-[#848e9c] select-none cursor-pointer">
          <input
            type="checkbox"
            className="accent-[#f0b90b]"
            checked={hotkeysEnabled}
            onChange={(e) => setHotkeysEnabled(e.target.checked)}
          />
          <span>
            Hotkeys <span className="text-[#5e6673]">B/S · Shift · Esc</span>
          </span>
        </label>

        <Divider />

        {/* 3. Secondary tools */}
        <div className="flex flex-wrap items-center gap-1">
          <button type="button" className={toolBtn} onClick={() => setShowRisk((v) => !v)}>
            Risk
          </button>
          <button type="button" className={toolBtn} onClick={() => setShowVault((v) => !v)}>
            Chiavi
          </button>
          <button type="button" className={toolBtn} onClick={() => setShowExport((v) => !v)}>
            Export
          </button>
          <button type="button" className={toolBtn} onClick={() => setShowAudit((v) => !v)}>
            Audit
          </button>
          <button
            type="button"
            disabled={reconciling}
            className={toolBtn + ' disabled:opacity-50'}
            onClick={() => void runReconcile()}
            title="Sincronizza posizioni e saldi dall’exchange"
          >
            {reconciling ? '…' : 'Riconcilia'}
          </button>
        </div>

        {/* 4. PnL + arm */}
        <div className="flex items-center gap-2 ml-auto">
          <span
            className={
              'text-[11px] font-mono tabular-nums ' +
              (dailyRealizedPnl >= 0 ? 'text-[#0ecb81]' : 'text-[#f6465d]')
            }
            title="PnL realizzato oggi"
          >
            Giorno {dailyRealizedPnl >= 0 ? '+' : ''}
            {dailyRealizedPnl.toFixed(2)}
          </span>

          {mode === 'paper' ? (
            <button
              type="button"
              className="px-2.5 py-1 rounded-md border border-[#f6465d]/45 text-[#f6465d] text-[11px] font-semibold hover:bg-[#f6465d]/10"
              onClick={() => {
                if (!liveRiskAccepted) {
                  const ok = window.confirm(
                    'RISCHIO LIVE\n\n' +
                      'Gli ordini reali possono generare perdite. Usa chiavi senza prelievo.\n' +
                      'Paper e live sono separati. Continuare?'
                  )
                  if (!ok) return
                  acceptLiveRisk()
                }
                armLive()
              }}
            >
              Arma live
            </button>
          ) : (
            <button
              type="button"
              className="px-2.5 py-1 rounded-md bg-[#f6465d]/20 text-[#f6465d] text-[11px] font-semibold border border-[#f6465d]/40"
              onClick={() => disarmLive()}
            >
              Disarma live
            </button>
          )}
        </div>
      </div>

      {showRisk && (
        <div className="px-3 pb-2 border-t border-[#1e2329] space-y-1.5 text-[11px]">
          <div className="text-[#848e9c] pt-1.5">
            Risk · rifiuti consecutivi {consecutiveRejects}/{limits.maxConsecutiveRejects}
            {limits.killSwitch ? ' · BLOCCATO' : ''}
          </div>
          <div className="flex flex-wrap gap-2 items-center">
            <label className="flex items-center gap-1 text-[#848e9c]">
              lev max
              <input
                type="number"
                className="w-14 bg-[#12161c] border border-[#2b3139] rounded px-1 py-0.5"
                value={limits.maxLeverage}
                onChange={(e) => setLimits({ maxLeverage: Number(e.target.value) || 1 })}
              />
            </label>
            <label className="flex items-center gap-1 text-[#848e9c]">
              nozionale max
              <input
                type="number"
                className="w-20 bg-[#12161c] border border-[#2b3139] rounded px-1 py-0.5"
                value={limits.maxOrderNotional}
                onChange={(e) => setLimits({ maxOrderNotional: Number(e.target.value) || 0 })}
              />
            </label>
            <label className="flex items-center gap-1 text-[#848e9c]">
              pos. max
              <input
                type="number"
                className="w-12 bg-[#12161c] border border-[#2b3139] rounded px-1 py-0.5"
                value={limits.maxOpenPositions}
                onChange={(e) => setLimits({ maxOpenPositions: Number(e.target.value) || 1 })}
              />
            </label>
            <label className="flex items-center gap-1 text-[#848e9c]">
              perdita max giorno
              <input
                type="number"
                className="w-16 bg-[#12161c] border border-[#2b3139] rounded px-1 py-0.5"
                value={limits.maxDailyLoss}
                onChange={(e) => setLimits({ maxDailyLoss: Number(e.target.value) || 0 })}
              />
            </label>
            <button
              type="button"
              className={`px-2 py-0.5 rounded font-semibold ${
                limits.killSwitch
                  ? 'bg-[#0ecb81]/20 text-[#0ecb81]'
                  : 'bg-[#f6465d]/20 text-[#f6465d]'
              }`}
              onClick={() => setKillSwitch(!limits.killSwitch)}
            >
              {limits.killSwitch ? 'Sblocca kill-switch' : 'Attiva kill-switch'}
            </button>
            <button
              type="button"
              className="px-2 py-0.5 rounded border border-[#2b3139] text-[#eaecef]"
              onClick={() => resetCircuit()}
            >
              Reset circuit
            </button>
          </div>
        </div>
      )}

      {showExport && (
        <div className="px-3 pb-2 border-t border-[#1e2329] space-y-1 text-[11px]">
          <div className="text-[#848e9c] pt-1.5">
            Paper fills {pnlSum.fills} · realized {pnlSum.realizedPnl.toFixed(2)} · fees{' '}
            {pnlSum.fees.toFixed(2)} · net {pnlSum.net.toFixed(2)} · OMS {omsOrders.length}
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="px-2 py-0.5 rounded bg-[#0ecb81]/15 text-[#0ecb81]"
              onClick={() => exportPaperFillsCsv(fills)}
            >
              Paper CSV
            </button>
            <button
              type="button"
              className="px-2 py-0.5 rounded bg-[#0ecb81]/15 text-[#0ecb81]"
              onClick={() => exportOmsOrdersCsv(omsOrders)}
            >
              OMS CSV
            </button>
            <button
              type="button"
              className="px-2 py-0.5 rounded bg-[#0ecb81]/15 text-[#0ecb81]"
              onClick={() => exportAuditCsv()}
            >
              Audit CSV
            </button>
          </div>
        </div>
      )}

      {showVault && (
        <div className="px-3 pb-2 border-t border-[#1e2329] space-y-1.5 text-[11px]">
          <div className="text-[#5e6673] pt-1.5">{LIVE_NOTES.join(' · ')}</div>
          <div className="flex flex-wrap gap-2 items-center">
            <select
              className="bg-[#12161c] border border-[#2b3139] rounded px-1 py-0.5"
              value={venue}
              onChange={(e) => setVenue(e.target.value as LiveVenue)}
            >
              <option value="binance_futures">Binance Futures</option>
              <option value="binance_spot">Binance Spot</option>
            </select>
            <input
              className="bg-[#12161c] border border-[#2b3139] rounded px-1 py-0.5 w-36"
              placeholder="API Key"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              autoComplete="off"
            />
            <input
              className="bg-[#12161c] border border-[#2b3139] rounded px-1 py-0.5 w-36"
              placeholder="API Secret"
              type="password"
              value={apiSecret}
              onChange={(e) => setApiSecret(e.target.value)}
              autoComplete="off"
            />
            <input
              className="bg-[#12161c] border border-[#2b3139] rounded px-1 py-0.5 w-28"
              placeholder="Passphrase"
              type="password"
              value={pass}
              onChange={(e) => setPass(e.target.value)}
              autoComplete="off"
            />
            <button
              type="button"
              className="px-2 py-0.5 rounded bg-[#1e2329] text-[#eaecef]"
              onClick={() => void saveVault()}
            >
              Cifra e salva
            </button>
            <button
              type="button"
              className="px-2 py-0.5 rounded bg-[#0ecb81]/20 text-[#0ecb81]"
              onClick={() => void unlock()}
            >
              Sblocca sessione
            </button>
            <button
              type="button"
              className="px-2 py-0.5 rounded text-[#f6465d]"
              onClick={() => {
                vaultDelete(venue)
                setMsg('Voce vault eliminata')
              }}
            >
              Elimina
            </button>
          </div>
          {meta.length > 0 && (
            <div className="text-[#848e9c]">
              Salvate: {meta.map((m) => `${m.venue} (${m.keyHint})`).join(' · ')}
            </div>
          )}
          {msg && <div className="text-[#f0b90b]">{msg}</div>}
        </div>
      )}

      {showAudit && (
        <div className="px-3 pb-2 border-t border-[#1e2329] max-h-40 overflow-auto text-[11px]">
          <div className="flex gap-2 mb-1 pt-1.5">
            <button
              type="button"
              className="text-[#0ecb81]"
              onClick={() => {
                const blob = new Blob([auditExportJson()], { type: 'application/json' })
                const a = document.createElement('a')
                a.href = URL.createObjectURL(blob)
                a.download = `tt-audit-${Date.now()}.json`
                a.click()
              }}
            >
              Export JSON
            </button>
            <button type="button" className="text-[#f6465d]" onClick={() => auditClear()}>
              Svuota
            </button>
          </div>
          <ul className="font-mono space-y-0.5 text-[#848e9c]">
            {auditList(40).map((e) => (
              <li key={e.id}>
                {new Date(e.ts).toLocaleTimeString()} [{e.mode}] {e.action}{' '}
                {e.symbol ?? ''} — {e.detail}
                {!e.ok && <span className="text-[#f6465d]"> FAIL</span>}
              </li>
            ))}
          </ul>
        </div>
      )}

      {msg && !showVault && <div className="px-3 pb-1.5 text-[11px] text-[#f0b90b]">{msg}</div>}
    </div>
  )
}

/**
 * Client-ready exports: paper fills, OMS orders, audit JSON/CSV.
 */

import { useMemo } from 'react'
import { useOmsStore } from '@/trading/oms'
import { usePaperStore } from '@/trading/paper'
import {
  exportPaperFillsCsv,
  exportOmsOrdersCsv,
  exportAuditCsv,
  summarizePnl,
} from '@/trading/export'
import { auditExportJson, auditList } from '@/trading/audit/auditLog'
import { BRAND } from '@/brand'

export function ClientReports() {
  const fills = usePaperStore((s) => s.fills)
  const orders = useOmsStore((s) => s.orders)
  const pnl = useMemo(() => summarizePnl(fills), [fills])
  const recent = auditList(8)

  const downloadAuditJson = () => {
    const blob = new Blob([auditExportJson()], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `nacs-audit-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
  }

  return (
    <div className="rounded-xl border border-[#2b3139] bg-[#0d1117] p-3 space-y-3 text-[12px] text-[#eaecef]">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-[13px] font-semibold text-[#f0b90b]">Report e audit</h3>
        <span className="text-[10px] text-[#5e6673] font-mono">{BRAND.versionLabel}</span>
      </div>
      <p className="text-[11px] text-[#848e9c] leading-relaxed">
        Esportazioni per record keeping. Non sostituiscono gli estratti dell’exchange.
      </p>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] font-mono tabular-nums">
        <div className="rounded-lg border border-[#2b3139] p-2">
          <div className="text-[#5e6673] text-[9px] uppercase">Fills</div>
          <div>{pnl.fills}</div>
        </div>
        <div className="rounded-lg border border-[#2b3139] p-2">
          <div className="text-[#5e6673] text-[9px] uppercase">Realized</div>
          <div className={pnl.realizedPnl >= 0 ? 'text-[#0ecb81]' : 'text-[#f6465d]'}>
            {pnl.realizedPnl.toFixed(2)}
          </div>
        </div>
        <div className="rounded-lg border border-[#2b3139] p-2">
          <div className="text-[#5e6673] text-[9px] uppercase">Fees</div>
          <div>{pnl.fees.toFixed(2)}</div>
        </div>
        <div className="rounded-lg border border-[#2b3139] p-2">
          <div className="text-[#5e6673] text-[9px] uppercase">OMS</div>
          <div>{orders.length}</div>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className="nacs-btn nacs-btn-ghost px-2.5 py-1.5 text-[11px]"
          onClick={() => exportPaperFillsCsv(fills)}
        >
          Paper fills CSV
        </button>
        <button
          type="button"
          className="nacs-btn nacs-btn-ghost px-2.5 py-1.5 text-[11px]"
          onClick={() => exportOmsOrdersCsv(orders)}
        >
          OMS orders CSV
        </button>
        <button
          type="button"
          className="nacs-btn nacs-btn-ghost px-2.5 py-1.5 text-[11px]"
          onClick={() => exportAuditCsv()}
        >
          Audit CSV
        </button>
        <button
          type="button"
          className="nacs-btn nacs-btn-ghost px-2.5 py-1.5 text-[11px]"
          onClick={downloadAuditJson}
        >
          Audit JSON
        </button>
      </div>

      <div>
        <div className="text-[10px] uppercase tracking-wide text-[#5e6673] mb-1">Ultimi eventi</div>
        {recent.length === 0 ? (
          <p className="text-[11px] text-[#5e6673]">Nessun evento in audit ancora.</p>
        ) : (
          <ul className="space-y-0.5 font-mono text-[10px] text-[#848e9c] max-h-28 overflow-y-auto">
            {recent.map((e) => (
              <li key={e.id}>
                {new Date(e.ts).toLocaleTimeString()} [{e.mode}] {e.action}{' '}
                {e.symbol ?? ''} — {e.detail}
                {!e.ok && <span className="text-[#f6465d]"> FAIL</span>}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}

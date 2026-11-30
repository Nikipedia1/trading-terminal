import { PLAN_ORDER, PLANS } from './plans'
import { usePlanStore } from './planStore'
import { BRAND } from '@/brand'
import { TelegramLinkCard } from '@/auth'

/**
 * Account & plans — commercial UI only (no env vars / webhook debug).
 */
export function PlansPanel() {
  const planId = usePlanStore((s) => s.planId)
  const setPlan = usePlanStore((s) => s.setPlan)
  const checkout = (import.meta as { env?: Record<string, string> }).env?.VITE_STRIPE_CHECKOUT_URL?.trim()

  return (
    <div className="h-full overflow-y-auto p-4 text-[12px] text-[#eaecef] bg-[#0b0e11]">
      <h2 className="text-[15px] font-semibold text-[#f0b90b] mb-1 tracking-tight">Piani e account</h2>
      <p className="text-[#848e9c] mb-4 leading-relaxed text-[11px] max-w-[52rem]">
        Free include desk in paper e dati di mercato pubblici. Pro e Team sbloccano percorsi di esecuzione live
        quando colleghi le chiavi exchange. Il piano attivo sul client è indicato sotto; l’upgrade commerciale
        si richiede al team.
      </p>

      <section className="mb-5">
        <h3 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#5e6673] mb-2">
          Notifiche di sicurezza
        </h3>
        <TelegramLinkCard />
      </section>

      <section>
        <h3 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#5e6673] mb-2">
          Piani disponibili
        </h3>
        <div className="grid gap-3 sm:grid-cols-3">
          {PLAN_ORDER.map((id) => {
            const p = PLANS[id]
            const active = planId === id
            return (
              <div
                key={id}
                className={
                  'rounded-xl border p-3.5 flex flex-col gap-2 ' +
                  (active
                    ? 'border-[#f0b90b]/70 bg-[#1a1508] shadow-[0_0_24px_rgba(240,185,11,0.08)]'
                    : 'border-[#2b3139] bg-[#0d1117]')
                }
              >
                <div className="flex justify-between items-baseline gap-2">
                  <span className="font-semibold text-[13px]">{p.name}</span>
                  <span className="text-[#f0b90b] font-semibold text-[12px]">{p.priceLabel}</span>
                </div>
                <p className="text-[#848e9c] text-[11px] leading-snug">{p.blurb}</p>
                <ul className="text-[11px] text-[#c8cdd3] space-y-1 flex-1">
                  {p.features.map((f) => (
                    <li key={f} className="flex gap-1.5">
                      <span className="text-[#0ecb81] font-bold shrink-0">✓</span>
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>
                <button
                  type="button"
                  className={
                    'w-full py-2 rounded-lg text-[12px] font-semibold transition ' +
                    (active
                      ? 'bg-[#0ecb81]/15 text-[#0ecb81] border border-[#0ecb81]/30'
                      : 'bg-[#f0b90b] text-[#0b0e11] hover:bg-[#fcd535]')
                  }
                  onClick={() => setPlan(id)}
                >
                  {active ? 'Piano attivo' : `Seleziona ${p.name}`}
                </button>
              </div>
            )
          })}
        </div>
      </section>

      <div className="mt-5 flex flex-wrap gap-2 text-[11px]">
        {checkout ? (
          <a
            href={checkout}
            target="_blank"
            rel="noreferrer"
            className="px-3 py-1.5 rounded-lg border border-[#f0b90b]/50 text-[#f0b90b] font-semibold hover:bg-[#f0b90b]/10"
          >
            Vai al pagamento
          </a>
        ) : (
          <a
            href={`mailto:${BRAND.supportEmail}?subject=NACS%20Lab%20Pro%2FTeam`}
            className="px-3 py-1.5 rounded-lg border border-[#f0b90b]/40 text-[#f0b90b] font-semibold hover:bg-[#f0b90b]/10"
          >
            Richiedi Pro / Team
          </a>
        )}
        {BRAND.pricingUrl && BRAND.pricingUrl !== '#' && (
          <a
            href={BRAND.pricingUrl}
            className="px-3 py-1.5 rounded-lg border border-[#2b3139] text-[#848e9c] hover:text-[#eaecef]"
          >
            Dettaglio prezzi
          </a>
        )}
      </div>

      <p className="mt-4 text-[10px] text-[#5e6673] leading-relaxed max-w-[40rem]">{BRAND.legalNote}</p>
    </div>
  )
}

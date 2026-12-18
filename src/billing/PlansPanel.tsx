/**
 * Professional subscription desk: current plan, comparison, checkout, usage, invoices.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  PLAN_ORDER,
  PLANS,
  PLAN_COMPARE_ROWS,
  priceForCycle,
  type PlanId,
  type BillingCycle,
} from './plans'
import { usePlanStore } from './planStore'
import { TelegramLinkCard } from '@/auth'
import { useAuthStore } from '@/auth/authStore'

type Provider = 'stripe' | 'paypal' | 'crypto'

interface ProvidersState {
  stripe: boolean
  paypal: boolean
  crypto: boolean
}

const PROVIDER_META: Record<Provider, { label: string; hint: string }> = {
  paypal: { label: 'PayPal', hint: 'Carta o saldo PayPal' },
  stripe: { label: 'Carta', hint: 'Visa / Mastercard (Stripe)' },
  crypto: { label: 'Crypto', hint: 'USDT / BTC via NOWPayments' },
}

function formatDate(ts: number | null): string {
  if (!ts) return '—'
  try {
    return new Date(ts).toLocaleDateString(undefined, {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    })
  } catch {
    return '—'
  }
}

function formatMoney(cents: number, currency = 'EUR'): string {
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency,
      maximumFractionDigits: 0,
    }).format(cents / 100)
  } catch {
    return `€${(cents / 100).toFixed(0)}`
  }
}

export function PlansPanel() {
  const planId = usePlanStore((s) => s.planId)
  const setPlan = usePlanStore((s) => s.setPlan)
  const sub = usePlanStore((s) => s.sub)
  const invoices = usePlanStore((s) => s.invoices)
  const setCycle = usePlanStore((s) => s.setCycle)
  const setCancelAtPeriodEnd = usePlanStore((s) => s.setCancelAtPeriodEnd)
  const markPaidUpgrade = usePlanStore((s) => s.markPaidUpgrade)
  const statusLabel = usePlanStore((s) => s.statusLabel)
  const authStatus = useAuthStore((s) => s.status)
  const refreshMe = useAuthStore((s) => s.refreshMe)
  const user = useAuthStore((s) => s.user)
  const serverPlan = user?.planId as PlanId | undefined

  const [providers, setProviders] = useState<ProvidersState | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(null)
  const [cycle, setCycleUi] = useState<BillingCycle>(sub.cycle || 'monthly')
  const [selectedPay, setSelectedPay] = useState<Provider | null>(null)
  const [checkoutPlan, setCheckoutPlan] = useState<Exclude<PlanId, 'free'> | null>(null)
  const [coupon, setCoupon] = useState('')
  const [tab, setTab] = useState<'plans' | 'usage' | 'invoices'>('plans')

  useEffect(() => {
    if (serverPlan && (serverPlan === 'free' || serverPlan === 'pro' || serverPlan === 'team')) {
      setPlan(serverPlan)
    }
  }, [serverPlan, setPlan])

  useEffect(() => {
    setCycleUi(sub.cycle || 'monthly')
  }, [sub.cycle])

  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        const res = await fetch('/api/billing/providers', { credentials: 'include' })
        const data = await res.json().catch(() => ({}))
        if (!cancelled && res.ok && data.providers) {
          setProviders(data.providers as ProvidersState)
        } else if (!cancelled) {
          setProviders({ stripe: false, paypal: false, crypto: false })
        }
      } catch {
        if (!cancelled) setProviders({ stripe: false, paypal: false, crypto: false })
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (authStatus !== 'authenticated') return
    const q = new URLSearchParams(window.location.search)
    const billing = q.get('billing')
    const token = q.get('token')
    const planFromUrl = q.get('plan')

    if (billing === 'cancel') {
      setInfo('Pagamento annullato. Nessun addebito.')
      const url = new URL(window.location.href)
      url.searchParams.delete('billing')
      window.history.replaceState({}, '', url.pathname + url.search)
      return
    }

    if (billing !== 'success' && !token) return

    let cancelled = false
    void (async () => {
      setInfo('Pagamento ricevuto. Conferma in corso…')
      try {
        if (token) {
          const res = await fetch('/api/billing/confirm', {
            method: 'POST',
            credentials: 'include',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              provider: 'paypal',
              orderId: token,
              planId: planFromUrl || undefined,
            }),
          })
          const data = await res.json().catch(() => ({}))
          if (!res.ok) {
            if (!cancelled) setError(String(data.error || 'Conferma fallita'))
          } else if (data.planId) {
            const pid = data.planId as PlanId
            if (pid === 'pro' || pid === 'team') {
              markPaidUpgrade(pid, 'paypal', PLANS[pid].priceCents)
            } else {
              setPlan(pid)
            }
            await refreshMe()
            if (!cancelled) setInfo(`Piano aggiornato: ${String(data.planId).toUpperCase()}`)
          }
        }
      } catch (e) {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : 'Errore conferma')
          setInfo(null)
        }
      } finally {
        const url = new URL(window.location.href)
        url.searchParams.delete('billing')
        url.searchParams.delete('plan')
        url.searchParams.delete('token')
        url.searchParams.delete('PayerID')
        window.history.replaceState({}, '', url.pathname + url.search)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [authStatus, refreshMe, setPlan, markPaidUpgrade])

  const availableProviders = useMemo(() => {
    if (!providers) return [] as Provider[]
    return (['paypal', 'stripe', 'crypto'] as Provider[]).filter((p) => providers[p])
  }, [providers])

  useEffect(() => {
    if (availableProviders.length && !selectedPay) {
      setSelectedPay(availableProviders[0]!)
    }
  }, [availableProviders, selectedPay])

  const startCheckout = useCallback(
    async (target: Exclude<PlanId, 'free'>, provider: Provider) => {
      if (authStatus !== 'authenticated') {
        setError('Accedi per acquistare un piano.')
        return
      }
      setBusy(`${target}:${provider}`)
      setError(null)
      setInfo(null)
      try {
        const res = await fetch('/api/billing/checkout', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            planId: target,
            provider,
            cycle,
            coupon: coupon.trim() || undefined,
          }),
        })
        const data = await res.json().catch(() => ({}))
        if (!res.ok) {
          setError(String(data.error || 'Checkout non disponibile'))
          return
        }
        if (data.url) {
          window.location.href = data.url as string
          return
        }
        setError('URL di pagamento mancante')
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Errore di rete')
      } finally {
        setBusy(null)
      }
    },
    [authStatus, cycle, coupon]
  )

  const current = PLANS[planId]
  const ent = current.entitlements

  const onCycleChange = (c: BillingCycle) => {
    setCycleUi(c)
    setCycle(c)
  }

  return (
    <div className="h-full overflow-y-auto text-[12px] text-[#eaecef] bg-transparent">
      <div className="p-4 sm:p-5 max-w-5xl mx-auto space-y-5">
        <header className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 justify-between">
            <h2 className="text-[16px] font-semibold tracking-tight text-[#eaecef]">Abbonamento</h2>
            <span className="text-[10px] px-2 py-0.5 rounded-full border border-[#E879F9]/35 bg-[#E879F9]/10 text-[#E879F9] font-medium">
              {statusLabel()}
            </span>
          </div>
          <p className="text-[#848e9c] leading-relaxed text-[11px] max-w-2xl">
            Gestisci piano, metodi di pagamento e limiti. Free include desk paper; Pro e Team
            sbloccano live, cloud e quote AI superiori.
          </p>
        </header>

        {error && (
          <p className="text-[11px] text-[#f6465d] border border-[#f6465d]/25 rounded-xl px-3 py-2 bg-[#f6465d]/5">
            {error}
          </p>
        )}
        {info && (
          <p className="text-[11px] text-[#0ecb81] border border-[#0ecb81]/25 rounded-xl px-3 py-2 bg-[#0ecb81]/5">
            {info}
          </p>
        )}

        <section className="rounded-2xl border border-[#E879F9]/25 bg-gradient-to-br from-[#1a0f18]/90 to-[#0d1117]/95 p-4 sm:p-5 shadow-[0_0_40px_rgba(232,121,249,0.06)]">
          <div className="flex flex-wrap gap-4 justify-between items-start">
            <div className="space-y-1 min-w-[12rem]">
              <div className="text-[10px] uppercase tracking-[0.12em] text-[#848e9c]">Piano attuale</div>
              <div className="text-[22px] font-semibold text-[#eaecef] tracking-tight">
                {current.name}
                <span className="ml-2 text-[12px] font-medium text-[#E879F9]">
                  {planId === 'free' ? '€0' : priceForCycle(current, cycle).perMonthLabel}
                </span>
              </div>
              <div className="text-[11px] text-[#848e9c] space-x-2">
                <span>{user?.email || 'Sessione locale'}</span>
                {sub.currentPeriodEnd && planId !== 'free' && (
                  <span>· rinnovo {formatDate(sub.currentPeriodEnd)}</span>
                )}
                {sub.lastPaymentMethod && <span>· {sub.lastPaymentMethod}</span>}
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {planId !== 'free' && !sub.cancelAtPeriodEnd && (
                <button
                  type="button"
                  className="text-[11px] px-3 py-1.5 rounded-lg border border-[#2b3139] text-[#848e9c] hover:text-[#eaecef] hover:border-[#E879F9]/40"
                  onClick={() => {
                    setCancelAtPeriodEnd(true)
                    setInfo('Rinnovo disattivato. Restate attivi fino a fine periodo.')
                  }}
                >
                  Annulla rinnovo
                </button>
              )}
              {planId !== 'free' && sub.cancelAtPeriodEnd && (
                <button
                  type="button"
                  className="text-[11px] px-3 py-1.5 rounded-lg border border-[#0ecb81]/40 text-[#0ecb81] hover:bg-[#0ecb81]/10"
                  onClick={() => {
                    setCancelAtPeriodEnd(false)
                    setInfo('Rinnovo riattivato.')
                  }}
                >
                  Riattiva rinnovo
                </button>
              )}
              {planId === 'free' && (
                <button
                  type="button"
                  className="text-[11px] px-3 py-1.5 rounded-lg bg-[#E879F9] text-[#0b0e11] font-semibold hover:bg-[#F0ABFC]"
                  onClick={() => {
                    setTab('plans')
                    setCheckoutPlan('pro')
                  }}
                >
                  Passa a Pro
                </button>
              )}
            </div>
          </div>
          {sub.cancelAtPeriodEnd && planId !== 'free' && (
            <p className="mt-3 text-[11px] text-[#f0b90b] border border-[#f0b90b]/25 rounded-lg px-3 py-2 bg-[#f0b90b]/5">
              Abbonamento attivo fino al {formatDate(sub.currentPeriodEnd)}. Non verrà rinnovato.
            </p>
          )}
        </section>

        <div className="flex gap-1 p-1 rounded-xl bg-[#0b0e11]/80 border border-[#1e2329] w-fit">
          {(
            [
              ['plans', 'Piani'],
              ['usage', 'Utilizzo'],
              ['invoices', 'Fatture'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={
                'px-3 py-1.5 rounded-lg text-[11px] font-semibold transition-colors ' +
                (tab === id
                  ? 'bg-[#1e2329] text-[#E879F9]'
                  : 'text-[#5e6673] hover:text-[#848e9c]')
              }
            >
              {label}
            </button>
          ))}
        </div>

        {tab === 'plans' && (
          <>
            <div className="flex flex-wrap items-center gap-3 justify-between">
              <div className="flex items-center gap-1 p-1 rounded-lg border border-[#1e2329] bg-[#0b0e11]">
                {(['monthly', 'annual'] as BillingCycle[]).map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => onCycleChange(c)}
                    className={
                      'px-3 py-1 rounded-md text-[11px] font-semibold ' +
                      (cycle === c
                        ? 'bg-[#E879F9]/15 text-[#E879F9]'
                        : 'text-[#5e6673] hover:text-[#848e9c]')
                    }
                  >
                    {c === 'monthly' ? 'Mensile' : 'Annuale'}
                    {c === 'annual' && <span className="ml-1 text-[9px] text-[#0ecb81]">−20%</span>}
                  </button>
                ))}
              </div>
              <label className="flex items-center gap-2 text-[11px] text-[#848e9c]">
                <span className="shrink-0">Coupon</span>
                <input
                  value={coupon}
                  onChange={(e) => setCoupon(e.target.value.toUpperCase())}
                  placeholder="CODICE"
                  className="w-28 bg-[#0b0e11] border border-[#2b3139] rounded-lg px-2 py-1 text-[11px] text-[#eaecef] outline-none focus:border-[#E879F9]"
                />
              </label>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              {PLAN_ORDER.map((id) => {
                const p = PLANS[id]
                const active = planId === id
                const pricing = priceForCycle(p, cycle)
                const isCheckout = checkoutPlan === id
                return (
                  <div
                    key={id}
                    className={
                      'rounded-2xl border p-4 flex flex-col gap-3 relative overflow-hidden ' +
                      (active
                        ? 'border-[#E879F9]/60 bg-[#1a0f18]/80 shadow-[0_0_28px_rgba(232,121,249,0.1)]'
                        : p.highlighted
                          ? 'border-[#E879F9]/25 bg-[#0d1117]'
                          : 'border-[#2b3139] bg-[#0d1117]/90')
                    }
                  >
                    {p.highlighted && (
                      <span className="absolute top-3 right-3 text-[9px] font-bold uppercase tracking-wider text-[#0b0e11] bg-[#E879F9] px-1.5 py-0.5 rounded">
                        Popolare
                      </span>
                    )}
                    <div>
                      <div className="font-semibold text-[14px]">{p.name}</div>
                      <div className="mt-1 flex items-baseline gap-1.5">
                        <span className="text-[18px] font-semibold text-[#E879F9]">{pricing.label}</span>
                        {cycle === 'annual' && pricing.savePercent && (
                          <span className="text-[10px] text-[#0ecb81]">risparmi {pricing.savePercent}%</span>
                        )}
                      </div>
                      {cycle === 'annual' && p.priceCents > 0 && (
                        <div className="text-[10px] text-[#5e6673]">equiv. {pricing.perMonthLabel}</div>
                      )}
                      <p className="mt-2 text-[#848e9c] text-[11px] leading-snug">{p.blurb}</p>
                    </div>
                    <ul className="text-[11px] text-[#c8cdd3] space-y-1 flex-1">
                      {p.features.map((f) => (
                        <li key={f} className="flex gap-1.5">
                          <span className="text-[#E879F9] font-bold shrink-0">✓</span>
                          <span>{f}</span>
                        </li>
                      ))}
                    </ul>

                    {id === 'free' ? (
                      <button
                        type="button"
                        className={
                          'w-full py-2.5 rounded-xl text-[12px] font-semibold ' +
                          (active
                            ? 'bg-[#0ecb81]/15 text-[#0ecb81] border border-[#0ecb81]/30'
                            : 'bg-[#1e2329] text-[#848e9c]')
                        }
                        disabled={active}
                      >
                        {active ? 'Piano attivo' : 'Incluso'}
                      </button>
                    ) : active ? (
                      <div className="w-full py-2.5 rounded-xl text-[12px] font-semibold text-center bg-[#0ecb81]/15 text-[#0ecb81] border border-[#0ecb81]/30">
                        Piano attivo
                      </div>
                    ) : (
                      <button
                        type="button"
                        className="w-full py-2.5 rounded-xl text-[12px] font-semibold bg-[#E879F9] text-[#0b0e11] hover:bg-[#F0ABFC]"
                        onClick={() =>
                          setCheckoutPlan((c) => (c === id ? null : (id as Exclude<PlanId, 'free'>)))
                        }
                      >
                        {isCheckout ? 'Chiudi pagamento' : `Passa a ${p.name}`}
                      </button>
                    )}

                    {isCheckout && id !== 'free' && (
                      <div className="space-y-2 pt-1 border-t border-[#1e2329]">
                        <div className="text-[10px] uppercase tracking-wider text-[#5e6673]">
                          Metodo di pagamento
                        </div>
                        {availableProviders.length === 0 && providers && (
                          <p className="text-[11px] text-[#f0b90b]">
                            Nessun provider attivo. Configura PayPal / Stripe / crypto nei secret.
                          </p>
                        )}
                        {!providers && (
                          <p className="text-[11px] text-[#5e6673]">Caricamento metodi…</p>
                        )}
                        <div className="grid gap-1.5">
                          {availableProviders.map((prov) => (
                            <button
                              key={prov}
                              type="button"
                              disabled={!!busy}
                              onClick={() => {
                                setSelectedPay(prov)
                                void startCheckout(id as Exclude<PlanId, 'free'>, prov)
                              }}
                              className={
                                'flex items-center justify-between px-3 py-2 rounded-xl border text-left transition-colors ' +
                                (selectedPay === prov
                                  ? 'border-[#E879F9]/50 bg-[#E879F9]/10'
                                  : 'border-[#2b3139] hover:border-[#E879F9]/30')
                              }
                            >
                              <span>
                                <span className="block text-[12px] font-semibold text-[#eaecef]">
                                  {PROVIDER_META[prov].label}
                                </span>
                                <span className="text-[10px] text-[#5e6673]">{PROVIDER_META[prov].hint}</span>
                              </span>
                              <span className="text-[10px] text-[#E879F9] font-medium">
                                {busy === `${id}:${prov}` ? '…' : 'Paga'}
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>

            <section className="rounded-2xl border border-[#1e2329] bg-[#0d1117]/80 overflow-hidden">
              <div className="px-4 py-3 border-b border-[#1e2329] text-[11px] font-semibold uppercase tracking-[0.08em] text-[#5e6673]">
                Confronto funzionalità
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-[11px]">
                  <thead>
                    <tr className="text-[#848e9c] border-b border-[#1e2329]">
                      <th className="text-left font-medium px-4 py-2">Feature</th>
                      {PLAN_ORDER.map((id) => (
                        <th key={id} className="text-center font-medium px-2 py-2">
                          {PLANS[id].name}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {PLAN_COMPARE_ROWS.map((row) => (
                      <tr key={row.key} className="border-b border-[#1e2329]/80">
                        <td className="px-4 py-2 text-[#c8cdd3]">{row.label}</td>
                        {(['free', 'pro', 'team'] as const).map((col) => {
                          const v = row[col]
                          return (
                            <td key={col} className="text-center px-2 py-2">
                              {typeof v === 'boolean' ? (
                                v ? (
                                  <span className="text-[#E879F9]">✓</span>
                                ) : (
                                  <span className="text-[#5e6673]">—</span>
                                )
                              ) : (
                                <span className="text-[#eaecef] tabular-nums">{v}</span>
                              )}
                            </td>
                          )
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="space-y-2">
              <h3 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#5e6673]">
                Notifiche di sicurezza
              </h3>
              <TelegramLinkCard />
            </section>

            <p className="text-[10px] text-[#5e6673] leading-relaxed border-t border-[#1e2329] pt-3">
              I piani a pagamento si rinnovano automaticamente alla scadenza del periodo, salvo
              disdetta. Puoi annullare il rinnovo in qualsiasi momento: l&apos;accesso resta attivo
              fino a fine periodo. Il trading comporta rischio di perdita del capitale. Prezzi IVA
              esclusa ove applicabile.
            </p>
          </>
        )}

        {tab === 'usage' && (
          <section className="rounded-2xl border border-[#1e2329] bg-[#0d1117]/80 p-4 space-y-4">
            <h3 className="text-[13px] font-semibold text-[#eaecef]">Utilizzo piano {current.name}</h3>
            <div className="grid sm:grid-cols-2 gap-3">
              {(
                [
                  ['AI / ora', `${ent.aiAnalyzePerHour}`, 'Limite analisi JARVIS'],
                  ['Pannelli max', `${ent.maxPanels}`, 'Widget + chart sul desk'],
                  ['Storico', `${ent.historyDays}g`, 'Profondità dati storici'],
                  ['Alert', `${ent.alerts}`, 'Regole attive consentite'],
                  ['Seat', `${ent.teamSeats}`, 'Utenti team'],
                  [
                    'Live trading',
                    ent.liveTrading ? 'Sì' : 'No',
                    ent.liveTrading ? 'Abilitato' : 'Solo paper su Free',
                  ],
                ] as const
              ).map(([title, value, hint]) => (
                <div
                  key={title}
                  className="rounded-xl border border-[#2b3139] bg-[#0b0e11]/80 px-3 py-2.5"
                >
                  <div className="text-[10px] uppercase tracking-wider text-[#5e6673]">{title}</div>
                  <div className="text-[16px] font-semibold text-[#E879F9] tabular-nums mt-0.5">{value}</div>
                  <div className="text-[10px] text-[#848e9c] mt-0.5">{hint}</div>
                </div>
              ))}
            </div>
            {!ent.liveTrading && (
              <div className="rounded-xl border border-[#E879F9]/25 bg-[#E879F9]/5 px-3 py-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-[12px] font-semibold text-[#eaecef]">Sblocca live trading</div>
                  <div className="text-[11px] text-[#848e9c]">
                    Passa a Pro per chiavi live, risk gates e workspace cloud.
                  </div>
                </div>
                <button
                  type="button"
                  className="text-[11px] px-3 py-1.5 rounded-lg bg-[#E879F9] text-[#0b0e11] font-semibold"
                  onClick={() => {
                    setTab('plans')
                    setCheckoutPlan('pro')
                  }}
                >
                  Vedi Pro
                </button>
              </div>
            )}
          </section>
        )}

        {tab === 'invoices' && (
          <section className="rounded-2xl border border-[#1e2329] bg-[#0d1117]/80 overflow-hidden">
            <div className="px-4 py-3 border-b border-[#1e2329] flex justify-between items-center">
              <span className="text-[13px] font-semibold">Storico pagamenti</span>
              <span className="text-[10px] text-[#5e6673]">{invoices.length} record</span>
            </div>
            {invoices.length === 0 ? (
              <div className="px-4 py-10 text-center text-[12px] text-[#5e6673]">
                Nessuna ricevuta ancora.
                <br />
                <span className="text-[11px]">
                  I pagamenti completati (PayPal / crypto / manuale admin) compaiono qui.
                </span>
              </div>
            ) : (
              <ul className="divide-y divide-[#1e2329]">
                {invoices.map((inv) => (
                  <li
                    key={inv.id}
                    className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-[11px]"
                  >
                    <div>
                      <div className="text-[#eaecef] font-medium">{inv.label}</div>
                      <div className="text-[#5e6673]">
                        {formatDate(inv.date)} · {inv.method} · {inv.planId}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="tabular-nums font-semibold text-[#eaecef]">
                        {formatMoney(inv.amountCents, inv.currency)}
                      </div>
                      <div
                        className={
                          inv.status === 'paid'
                            ? 'text-[#0ecb81]'
                            : inv.status === 'failed'
                              ? 'text-[#f6465d]'
                              : 'text-[#f0b90b]'
                        }
                      >
                        {inv.status}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
      </div>
    </div>
  )
}

export function PlanFeatureGate({
  title = 'Funzione Pro',
  description = 'Questa funzione è inclusa nei piani Pro e Team.',
  onClose,
}: {
  title?: string
  description?: string
  onClose?: () => void
}) {
  return (
    <div className="rounded-2xl border border-[#E879F9]/30 bg-[#0d1117] p-4 max-w-sm shadow-xl">
      <div className="text-[13px] font-semibold text-[#eaecef]">{title}</div>
      <p className="mt-1 text-[11px] text-[#848e9c] leading-relaxed">{description}</p>
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          className="flex-1 py-2 rounded-xl bg-[#E879F9] text-[#0b0e11] text-[12px] font-bold"
          onClick={() => {
            onClose?.()
            try {
              window.dispatchEvent(new CustomEvent('nacs-open-plans'))
            } catch {
              /* */
            }
          }}
        >
          Vedi piani
        </button>
        {onClose && (
          <button
            type="button"
            className="px-3 py-2 rounded-xl border border-[#2b3139] text-[12px] text-[#848e9c]"
            onClick={onClose}
          >
            Chiudi
          </button>
        )}
      </div>
    </div>
  )
}

import { useCallback, useEffect, useState } from 'react'
import { PLAN_ORDER, PLANS, type PlanId } from './plans'
import { usePlanStore } from './planStore'
import { BRAND } from '@/brand'
import { TelegramLinkCard } from '@/auth'
import { useAuthStore } from '@/auth/authStore'

type Provider = 'stripe' | 'paypal' | 'crypto'

interface ProvidersState {
  stripe: boolean
  paypal: boolean
  crypto: boolean
}

export function PlansPanel() {
  const planId = usePlanStore((s) => s.planId)
  const setPlan = usePlanStore((s) => s.setPlan)
  const authStatus = useAuthStore((s) => s.status)
  const refreshMe = useAuthStore((s) => s.refreshMe)
  const serverPlan = useAuthStore((s) => s.user?.planId as PlanId | undefined)

  const [providers, setProviders] = useState<ProvidersState | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(null)

  useEffect(() => {
    if (serverPlan && (serverPlan === 'free' || serverPlan === 'pro' || serverPlan === 'team')) {
      setPlan(serverPlan)
    }
  }, [serverPlan, setPlan])

  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        const res = await fetch('/api/billing/providers', { credentials: 'include' })
        const data = await res.json().catch(() => ({}))
        if (!cancelled && res.ok && data.providers) {
          setProviders(data.providers as ProvidersState)
        }
      } catch {
        /* */
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  // PayPal return: ?billing=success&plan=pro&token=ORDER_ID&PayerID=...
  useEffect(() => {
    if (authStatus !== 'authenticated') return

    const q = new URLSearchParams(window.location.search)
    const billing = q.get('billing')
    const token = q.get('token') // PayPal order id
    const planFromUrl = q.get('plan')

    if (billing === 'cancel') {
      setInfo('Pagamento annullato.')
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
            if (!cancelled) {
              setError(String(data.error || 'Conferma pagamento non riuscita'))
              setInfo(null)
            }
          } else if (data.planId) {
            setPlan(data.planId as PlanId)
            if (!cancelled) setInfo(`Piano aggiornato: ${String(data.planId).toUpperCase()}`)
          }
        }
        await refreshMe?.()
        if (!cancelled && !token) setInfo('Sessione aggiornata.')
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
  }, [authStatus, refreshMe, setPlan])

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
          body: JSON.stringify({ planId: target, provider }),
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
    [authStatus]
  )

  const anyProvider =
    providers && (providers.stripe || providers.paypal || providers.crypto)

  return (
    <div className="h-full overflow-y-auto p-4 text-[12px] text-[#eaecef] bg-[#0b0e11]">
      <h2 className="text-[15px] font-semibold text-[#f0b90b] mb-1 tracking-tight">Piani e account</h2>
      <p className="text-[#848e9c] mb-4 leading-relaxed text-[11px] max-w-[52rem]">
        Free include desk in paper e dati pubblici. Pro e Team sbloccano live execution e workspace cloud.
        Pagamento sicuro con carta (Stripe), PayPal o crypto.
      </p>

      {error && (
        <p className="mb-3 text-[11px] text-[#f6465d] border border-[#f6465d]/25 rounded-lg px-3 py-2">{error}</p>
      )}
      {info && (
        <p className="mb-3 text-[11px] text-[#0ecb81] border border-[#0ecb81]/25 rounded-lg px-3 py-2">{info}</p>
      )}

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

                {id === 'free' ? (
                  <button
                    type="button"
                    className={
                      'w-full py-2 rounded-lg text-[12px] font-semibold ' +
                      (active
                        ? 'bg-[#0ecb81]/15 text-[#0ecb81] border border-[#0ecb81]/30'
                        : 'bg-[#1e2329] text-[#848e9c]')
                    }
                    onClick={() => setPlan('free')}
                  >
                    {active ? 'Piano attivo' : 'Resta su Free'}
                  </button>
                ) : active ? (
                  <div className="w-full py-2 rounded-lg text-[12px] font-semibold text-center bg-[#0ecb81]/15 text-[#0ecb81] border border-[#0ecb81]/30">
                    Piano attivo
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {providers === null && (
                      <p className="text-[10px] text-[#5e6673] text-center">Caricamento metodi…</p>
                    )}
                    {providers && !anyProvider && (
                      <a
                        href={`mailto:${BRAND.supportEmail}?subject=NACS%20Lab%20${id}`}
                        className="block w-full py-2 rounded-lg text-[12px] font-semibold text-center border border-[#f0b90b]/40 text-[#f0b90b]"
                      >
                        Richiedi upgrade
                      </a>
                    )}
                    {providers?.stripe && (
                      <button
                        type="button"
                        disabled={!!busy}
                        className="w-full py-2 rounded-lg text-[12px] font-semibold bg-[#f0b90b] text-[#0b0e11] hover:bg-[#fcd535] disabled:opacity-50"
                        onClick={() => void startCheckout(id, 'stripe')}
                      >
                        {busy === `${id}:stripe` ? '…' : 'Paga con carta (Stripe)'}
                      </button>
                    )}
                    {providers?.paypal && (
                      <button
                        type="button"
                        disabled={!!busy}
                        className="w-full py-2 rounded-lg text-[12px] font-semibold bg-[#0070ba] text-white hover:bg-[#005ea6] disabled:opacity-50"
                        onClick={() => void startCheckout(id, 'paypal')}
                      >
                        {busy === `${id}:paypal` ? '…' : 'Paga con PayPal'}
                      </button>
                    )}
                    {providers?.crypto && (
                      <button
                        type="button"
                        disabled={!!busy}
                        className="w-full py-2 rounded-lg text-[12px] font-semibold border border-[#2b3139] text-[#eaecef] hover:border-[#f0b90b]/40 disabled:opacity-50"
                        onClick={() => void startCheckout(id, 'crypto')}
                      >
                        {busy === `${id}:crypto` ? '…' : 'Paga in crypto'}
                      </button>
                    )}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </section>

      <p className="mt-4 text-[10px] text-[#5e6673] leading-relaxed max-w-[40rem]">
        {BRAND.legalNote} I pagamenti sono elaborati dai provider (Stripe, PayPal, NOWPayments). NACS Lab non
        memorizza dati carta.
      </p>
    </div>
  )
}

/**
 * Billing helpers – plan upgrades after successful payment webhooks.
 */

import {
  type Env as AuthEnv,
  type PlanId,
  type UserRecord,
  getUserByEmail,
  getUserById,
  saveUser,
  VALID_PLANS,
} from '../auth/_shared'

export interface BillingEnv extends AuthEnv {
  /** Stripe secret key sk_… */
  STRIPE_SECRET_KEY?: string
  /** Webhook signing secret whsec_… */
  STRIPE_WEBHOOK_SECRET?: string
  /** Optional Price IDs – if set, used instead of ad-hoc price_data */
  STRIPE_PRICE_PRO?: string
  STRIPE_PRICE_TEAM?: string

  /** PayPal REST – live or sandbox client id/secret */
  PAYPAL_CLIENT_ID?: string
  PAYPAL_CLIENT_SECRET?: string
  /** "sandbox" | "live" (default live if unset but keys present → try live) */
  PAYPAL_MODE?: string
  PAYPAL_WEBHOOK_ID?: string

  /** NOWPayments – crypto invoices */
  NOWPAYMENTS_API_KEY?: string
  NOWPAYMENTS_IPN_SECRET?: string

  /** Public site origin override (e.g. https://trading-terminal-019.pages.dev) */
  PUBLIC_APP_URL?: string
}

export type PayProvider = 'stripe' | 'paypal' | 'crypto'

/** Catalog amounts in EUR cents (monthly). */
export const PLAN_PRICE_CENTS: Record<Exclude<PlanId, 'free'>, number> = {
  pro: 4900,
  team: 14900,
}

export const PLAN_PRICE_LABEL: Record<Exclude<PlanId, 'free'>, string> = {
  pro: '€49 / mese',
  team: '€149 / mese',
}

export function isPaidPlan(id: string): id is Exclude<PlanId, 'free'> {
  return id === 'pro' || id === 'team'
}

export function appOrigin(env: BillingEnv, request: Request): string {
  const fromEnv = env.PUBLIC_APP_URL?.trim().replace(/\/$/, '')
  if (fromEnv) return fromEnv
  return new URL(request.url).origin
}

export function providersAvailable(env: BillingEnv): {
  stripe: boolean
  paypal: boolean
  crypto: boolean
} {
  return {
    stripe: Boolean(env.STRIPE_SECRET_KEY?.trim()),
    paypal: Boolean(env.PAYPAL_CLIENT_ID?.trim() && env.PAYPAL_CLIENT_SECRET?.trim()),
    crypto: Boolean(env.NOWPAYMENTS_API_KEY?.trim()),
  }
}

export async function applyPlanUpgrade(
  kv: KVNamespace,
  opts: {
    userId?: string
    email?: string
    planId: PlanId
    note: string
  }
): Promise<UserRecord | null> {
  if (!VALID_PLANS.includes(opts.planId)) return null
  let user: UserRecord | null = null
  if (opts.userId) user = await getUserById(kv, opts.userId)
  if (!user && opts.email) user = await getUserByEmail(kv, opts.email.toLowerCase().trim())
  if (!user) return null

  const next: UserRecord = {
    ...user,
    planId: opts.planId,
    planNote: opts.note.slice(0, 240),
    planUpdatedAt: Date.now(),
    updatedAt: Date.now(),
    // paid plans map to premium product level by default
    level: opts.planId === 'free' ? user.level || 'base' : 'premium',
  }
  await saveUser(kv, next)
  return next
}

export function paypalBase(env: BillingEnv): string {
  const mode = (env.PAYPAL_MODE || 'live').toLowerCase()
  return mode === 'sandbox'
    ? 'https://api-m.sandbox.paypal.com'
    : 'https://api-m.paypal.com'
}

export async function paypalAccessToken(env: BillingEnv): Promise<string | null> {
  const id = env.PAYPAL_CLIENT_ID?.trim()
  const secret = env.PAYPAL_CLIENT_SECRET?.trim()
  if (!id || !secret) return null
  const auth = btoa(`${id}:${secret}`)
  const res = await fetch(`${paypalBase(env)}/v1/oauth2/token`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${auth}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: 'grant_type=client_credentials',
  })
  if (!res.ok) return null
  const data = (await res.json()) as { access_token?: string }
  return data.access_token || null
}

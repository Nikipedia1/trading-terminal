/**
 * Create a hosted checkout for Pro / Team.
 * Body: { planId: 'pro'|'team', provider: 'stripe'|'paypal'|'crypto' }
 */

import {
  cors,
  json,
  bad,
  requireUser,
  readJsonBody,
  checkRateLimit,
  clientIp,
  type Env,
} from '../auth/_shared'
import {
  type BillingEnv,
  type PayProvider,
  isPaidPlan,
  PLAN_PRICE_CENTS,
  PLAN_PRICE_LABEL,
  appOrigin,
  providersAvailable,
  paypalAccessToken,
  paypalBase,
} from './_shared'

export const onRequestOptions: PagesFunction<Env> = async (ctx) =>
  new Response(null, { status: 204, headers: cors(ctx.request) })

export const onRequestPost: PagesFunction<BillingEnv> = async (ctx) => {
  const auth = await requireUser(ctx.env, ctx.request)
  if (auth instanceof Response) return auth

  const rl = await checkRateLimit(
    ctx.env.WORKSPACE_KV,
    `billing:checkout:${auth.user.id}:${clientIp(ctx.request)}`,
    8,
    600
  )
  if (!rl.ok) {
    return bad(`rate limit – retry in ${rl.retryAfterSec}s`, 429, ctx.request)
  }

  const body = await readJsonBody<{ planId?: string; provider?: string }>(ctx.request)
  if (!body.ok) return body.response

  const planId = body.data.planId
  const provider = (body.data.provider || 'stripe') as PayProvider
  if (!isPaidPlan(planId || '')) {
    return bad('planId must be pro or team', 400, ctx.request)
  }
  if (!['stripe', 'paypal', 'crypto'].includes(provider)) {
    return bad('provider must be stripe | paypal | crypto', 400, ctx.request)
  }

  const avail = providersAvailable(ctx.env)
  if (provider === 'stripe' && !avail.stripe) {
    return bad('Stripe non configurato', 503, ctx.request)
  }
  if (provider === 'paypal' && !avail.paypal) {
    return bad('PayPal non configurato', 503, ctx.request)
  }
  if (provider === 'crypto' && !avail.crypto) {
    return bad('Crypto (NOWPayments) non configurato', 503, ctx.request)
  }

  const origin = appOrigin(ctx.env, ctx.request)
  const amount = PLAN_PRICE_CENTS[planId]
  const label = PLAN_PRICE_LABEL[planId]
  const successUrl = `${origin}/?billing=success&plan=${planId}`
  const cancelUrl = `${origin}/?billing=cancel`
  const meta = {
    userId: auth.user.id,
    email: auth.user.email,
    planId,
  }

  try {
    if (provider === 'stripe') {
      return await checkoutStripe(ctx.env, ctx.request, {
        planId,
        amount,
        label,
        successUrl,
        cancelUrl,
        meta,
      })
    }
    if (provider === 'paypal') {
      return await checkoutPaypal(ctx.env, ctx.request, {
        planId,
        amount,
        label,
        successUrl,
        cancelUrl,
        meta,
      })
    }
    return await checkoutCrypto(ctx.env, ctx.request, {
      planId,
      amount,
      label,
      successUrl,
      meta,
    })
  } catch (e) {
    return bad(e instanceof Error ? e.message : 'checkout failed', 502, ctx.request)
  }
}

async function checkoutStripe(
  env: BillingEnv,
  request: Request,
  p: {
    planId: 'pro' | 'team'
    amount: number
    label: string
    successUrl: string
    cancelUrl: string
    meta: { userId: string; email: string; planId: string }
  }
) {
  const key = env.STRIPE_SECRET_KEY!.trim()
  const params = new URLSearchParams()
  params.set('mode', 'payment')
  params.set('success_url', p.successUrl)
  params.set('cancel_url', p.cancelUrl)
  params.set('client_reference_id', p.meta.userId)
  params.set('customer_email', p.meta.email)
  params.set('metadata[userId]', p.meta.userId)
  params.set('metadata[email]', p.meta.email)
  params.set('metadata[planId]', p.meta.planId)

  const priceId =
    p.planId === 'pro' ? env.STRIPE_PRICE_PRO?.trim() : env.STRIPE_PRICE_TEAM?.trim()

  if (priceId) {
    params.set('line_items[0][price]', priceId)
    params.set('line_items[0][quantity]', '1')
  } else {
    params.set('line_items[0][price_data][currency]', 'eur')
    params.set('line_items[0][price_data][unit_amount]', String(p.amount))
    params.set('line_items[0][price_data][product_data][name]', `NACS Lab ${p.planId.toUpperCase()}`)
    params.set(
      'line_items[0][price_data][product_data][description]',
      `Abbonamento ${p.label}`
    )
    params.set('line_items[0][quantity]', '1')
  }

  const res = await fetch('https://api.stripe.com/v1/checkout/sessions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: params.toString(),
  })
  const data = (await res.json()) as { id?: string; url?: string; error?: { message?: string } }
  if (!res.ok || !data.url) {
    return bad(data.error?.message || 'Stripe session failed', 502, request)
  }
  return json({ provider: 'stripe', url: data.url, sessionId: data.id }, 200, request)
}

async function checkoutPaypal(
  env: BillingEnv,
  request: Request,
  p: {
    planId: 'pro' | 'team'
    amount: number
    label: string
    successUrl: string
    cancelUrl: string
    meta: { userId: string; email: string; planId: string }
  }
) {
  const token = await paypalAccessToken(env)
  if (!token) return bad('PayPal auth failed', 502, request)

  const value = (p.amount / 100).toFixed(2)
  const res = await fetch(`${paypalBase(env)}/v2/checkout/orders`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      intent: 'CAPTURE',
      purchase_units: [
        {
          reference_id: `${p.meta.userId}:${p.planId}`,
          description: `NACS Lab ${p.planId.toUpperCase()} – ${p.label}`,
          custom_id: JSON.stringify(p.meta),
          amount: {
            currency_code: 'EUR',
            value,
          },
        },
      ],
      application_context: {
        brand_name: 'NACS Lab Terminal',
        user_action: 'PAY_NOW',
        return_url: p.successUrl,
        cancel_url: p.cancelUrl,
      },
    }),
  })
  const data = (await res.json()) as {
    id?: string
    links?: { rel: string; href: string }[]
    message?: string
  }
  if (!res.ok) {
    return bad(data.message || 'PayPal order failed', 502, request)
  }
  const approve = data.links?.find((l) => l.rel === 'approve')?.href
  if (!approve) return bad('PayPal approve link missing', 502, request)
  return json({ provider: 'paypal', url: approve, orderId: data.id }, 200, request)
}

async function checkoutCrypto(
  env: BillingEnv,
  request: Request,
  p: {
    planId: 'pro' | 'team'
    amount: number
    label: string
    successUrl: string
    meta: { userId: string; email: string; planId: string }
  }
) {
  const apiKey = env.NOWPAYMENTS_API_KEY!.trim()
  const priceAmount = p.amount / 100
  const origin = appOrigin(env, request)
  const ipn = `${origin}/api/billing/webhook/crypto`

  const res = await fetch('https://api.nowpayments.io/v1/invoice',
    {
      method: 'POST',
      headers: {
        'x-api-key': apiKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        price_amount: priceAmount,
        price_currency: 'eur',
        order_id: `${p.meta.userId}:${p.planId}:${Date.now()}`,
        order_description: `NACS Lab ${p.planId.toUpperCase()} – ${p.label}`,
        ipn_callback_url: ipn,
        success_url: p.successUrl,
        cancel_url: `${origin}/?billing=cancel`,
        is_fixed_rate: true,
        is_fee_paid_by_user: true,
      }),
    }
  )
  const data = (await res.json()) as {
    id?: string
    invoice_url?: string
    message?: string
  }
  if (!res.ok || !data.invoice_url) {
    return bad(data.message || 'NOWPayments invoice failed', 502, request)
  }
  // store mapping for IPN
  await env.WORKSPACE_KV.put(
    `billing:nowp:${data.id}`,
    JSON.stringify(p.meta),
    { expirationTtl: 60 * 60 * 48 }
  )
  return json(
    { provider: 'crypto', url: data.invoice_url, invoiceId: data.id },
    200,
    request
  )
}

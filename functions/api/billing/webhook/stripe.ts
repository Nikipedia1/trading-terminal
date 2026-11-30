/**
 * Stripe webhook – verifies signature, upgrades user on checkout.session.completed.
 */

import { bad, json, type Env } from '../../auth/_shared'
import { applyPlanUpgrade, isPaidPlan, type BillingEnv } from '../_shared'

export const onRequestPost: PagesFunction<BillingEnv> = async (ctx) => {
  const secret = ctx.env.STRIPE_WEBHOOK_SECRET?.trim()
  const key = ctx.env.STRIPE_SECRET_KEY?.trim()
  if (!secret || !key) return bad('Stripe webhook not configured', 503, ctx.request)
  if (!ctx.env.WORKSPACE_KV) return bad('KV not configured', 503, ctx.request)

  const raw = await ctx.request.text()
  const sig = ctx.request.headers.get('stripe-signature') || ''
  const ok = await verifyStripeSignature(raw, sig, secret)
  if (!ok) return bad('invalid signature', 400, ctx.request)

  let event: {
    type?: string
    data?: {
      object?: {
        metadata?: { userId?: string; email?: string; planId?: string }
        client_reference_id?: string
        customer_email?: string
        id?: string
      }
    }
  }
  try {
    event = JSON.parse(raw)
  } catch {
    return bad('invalid json', 400, ctx.request)
  }

  if (event.type === 'checkout.session.completed') {
    const obj = event.data?.object
    const planId = obj?.metadata?.planId
    const userId = obj?.metadata?.userId || obj?.client_reference_id
    const email = obj?.metadata?.email || obj?.customer_email
    if (planId && isPaidPlan(planId)) {
      await applyPlanUpgrade(ctx.env.WORKSPACE_KV, {
        userId: userId || undefined,
        email: email || undefined,
        planId,
        note: `stripe:${obj?.id || 'session'}`,
      })
    }
  }

  return json({ received: true }, 200, ctx.request)
}

async function verifyStripeSignature(
  payload: string,
  header: string,
  secret: string
): Promise<boolean> {
  // Stripe-Signature: t=timestamp,v1=signature
  const parts = Object.fromEntries(
    header.split(',').map((p) => {
      const [k, v] = p.trim().split('=')
      return [k, v]
    })
  )
  const t = parts['t']
  const v1 = parts['v1']
  if (!t || !v1) return false
  const age = Math.abs(Date.now() / 1000 - Number(t))
  if (age > 300) return false

  const enc = new TextEncoder()
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  )
  const signed = await crypto.subtle.sign('HMAC', key, enc.encode(`${t}.${payload}`))
  const hex = [...new Uint8Array(signed)].map((b) => b.toString(16).padStart(2, '0')).join('')
  if (hex.length !== v1.length) return false
  let diff = 0
  for (let i = 0; i < hex.length; i++) diff |= hex.charCodeAt(i) ^ v1.charCodeAt(i)
  return diff === 0
}

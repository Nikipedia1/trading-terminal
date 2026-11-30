/**
 * NOWPayments IPN – HMAC-SHA512 of sorted JSON with IPN secret.
 */

import { bad, json, type Env } from '../../auth/_shared'
import { applyPlanUpgrade, isPaidPlan, type BillingEnv, type PlanId } from '../_shared'

export const onRequestPost: PagesFunction<BillingEnv> = async (ctx) => {
  const secret = ctx.env.NOWPAYMENTS_IPN_SECRET?.trim()
  if (!secret) return bad('crypto IPN not configured', 503, ctx.request)
  if (!ctx.env.WORKSPACE_KV) return bad('KV not configured', 503, ctx.request)

  const raw = await ctx.request.text()
  let payload: Record<string, unknown>
  try {
    payload = JSON.parse(raw)
  } catch {
    return bad('invalid json', 400, ctx.request)
  }

  const sig = ctx.request.headers.get('x-nowpayments-sig') || ''
  const valid = await verifyNowpSig(payload, sig, secret)
  if (!valid) return bad('invalid signature', 400, ctx.request)

  const status = String(payload.payment_status || payload.status || '').toLowerCase()
  if (!['finished', 'confirmed', 'sending'].includes(status) && status !== 'finished') {
    // only upgrade on finished / confirmed
    if (status !== 'finished' && status !== 'confirmed') {
      return json({ received: true, pending: status }, 200, ctx.request)
    }
  }

  const invoiceId = String(payload.invoice_id || payload.id || '')
  const orderId = String(payload.order_id || '')

  let meta: { userId?: string; email?: string; planId?: string } | null = null
  if (invoiceId) {
    const stored = await ctx.env.WORKSPACE_KV.get(`billing:nowp:${invoiceId}`)
    if (stored) {
      try {
        meta = JSON.parse(stored)
      } catch {
        meta = null
      }
    }
  }
  if (!meta && orderId.includes(':')) {
    const [userId, planId] = orderId.split(':')
    meta = { userId, planId }
  }

  if (meta?.planId && isPaidPlan(meta.planId)) {
    await applyPlanUpgrade(ctx.env.WORKSPACE_KV, {
      userId: meta.userId,
      email: meta.email,
      planId: meta.planId as PlanId,
      note: `nowpayments:${String(payload.payment_id || invoiceId)}`,
    })
  }

  return json({ received: true }, 200, ctx.request)
}

async function verifyNowpSig(
  payload: Record<string, unknown>,
  sig: string,
  secret: string
): Promise<boolean> {
  if (!sig) return false
  const sorted = sortKeys(payload)
  const enc = new TextEncoder()
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-512' },
    false,
    ['sign']
  )
  const signed = await crypto.subtle.sign('HMAC', key, enc.encode(JSON.stringify(sorted)))
  const hex = [...new Uint8Array(signed)].map((b) => b.toString(16).padStart(2, '0')).join('')
  if (hex.length !== sig.length) return false
  let diff = 0
  for (let i = 0; i < hex.length; i++) diff |= hex.charCodeAt(i) ^ sig.charCodeAt(i)
  return diff === 0
}

function sortKeys(obj: unknown): unknown {
  if (Array.isArray(obj)) return obj.map(sortKeys)
  if (obj && typeof obj === 'object') {
    const o = obj as Record<string, unknown>
    const out: Record<string, unknown> = {}
    for (const k of Object.keys(o).sort()) out[k] = sortKeys(o[k])
    return out
  }
  return obj
}

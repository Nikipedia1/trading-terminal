/**
 * PayPal:
 * - POST webhook events (PAYMENT.CAPTURE.COMPLETED)
 * - Also supports client callback capture via ?orderId= on success (optional)
 */

import { bad, json, readJsonBody, type Env } from '../../auth/_shared'
import {
  applyPlanUpgrade,
  isPaidPlan,
  paypalAccessToken,
  paypalBase,
  type BillingEnv,
  type PlanId,
} from '../_shared'

export const onRequestOptions: PagesFunction<Env> = async (ctx) =>
  new Response(null, { status: 204, headers: { 'Access-Control-Allow-Origin': '*' } })

export const onRequestPost: PagesFunction<BillingEnv> = async (ctx) => {
  if (!ctx.env.WORKSPACE_KV) return bad('KV not configured', 503, ctx.request)

  const body = await readJsonBody<Record<string, unknown>>(ctx.request, 64_000)
  if (!body.ok) return body.response

  const event = body.data
  const eventType = String(event.event_type || event.eventType || '')

  // Webhook: capture completed
  if (eventType.includes('CAPTURE') || eventType.includes('CHECKOUT.ORDER.APPROVED')) {
    const resource = (event.resource || {}) as Record<string, unknown>
    const custom =
      (resource.custom_id as string) ||
      ((resource.purchase_units as { custom_id?: string }[])?.[0]?.custom_id as string) ||
      ''
    let meta: { userId?: string; email?: string; planId?: string } = {}
    try {
      meta = JSON.parse(custom)
    } catch {
      // reference_id form userId:planId
      const ref =
        (resource.invoice_id as string) ||
        ((resource.purchase_units as { reference_id?: string }[])?.[0]?.reference_id as string) ||
        ''
      const [userId, planId] = ref.split(':')
      meta = { userId, planId }
    }
    if (meta.planId && isPaidPlan(meta.planId)) {
      await applyPlanUpgrade(ctx.env.WORKSPACE_KV, {
        userId: meta.userId,
        email: meta.email,
        planId: meta.planId as PlanId,
        note: `paypal:${String(resource.id || event.id || 'event')}`,
      })
    }
    return json({ received: true }, 200, ctx.request)
  }

  // Optional: client asks to capture order after return
  const orderId = String(event.orderId || '')
  if (orderId) {
    const token = await paypalAccessToken(ctx.env)
    if (!token) return bad('PayPal auth failed', 502, ctx.request)
    const cap = await fetch(`${paypalBase(ctx.env)}/v2/checkout/orders/${orderId}/capture`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
    })
    const data = (await cap.json()) as {
      status?: string
      id?: string
      purchase_units?: {
        reference_id?: string
        custom_id?: string
        payments?: { captures?: { id?: string; status?: string }[] }
      }[]
    }
    if (!cap.ok) return bad('capture failed', 502, ctx.request)
    const unit = data.purchase_units?.[0]
    let meta: { userId?: string; email?: string; planId?: string } = {}
    try {
      meta = JSON.parse(unit?.custom_id || '{}')
    } catch {
      const [userId, planId] = (unit?.reference_id || '').split(':')
      meta = { userId, planId }
    }
    if (meta.planId && isPaidPlan(meta.planId)) {
      await applyPlanUpgrade(ctx.env.WORKSPACE_KV, {
        userId: meta.userId,
        email: meta.email,
        planId: meta.planId as PlanId,
        note: `paypal-capture:${data.id}`,
      })
    }
    return json({ ok: true, status: data.status }, 200, ctx.request)
  }

  return json({ received: true, ignored: true }, 200, ctx.request)
}

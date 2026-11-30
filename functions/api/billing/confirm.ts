/**
 * After PayPal return (URL has token=ORDER_ID), client calls this to capture + upgrade.
 * Body: { provider: 'paypal', orderId: string }
 */

import {
  cors,
  json,
  bad,
  requireUser,
  readJsonBody,
  type Env,
} from '../auth/_shared'
import {
  applyPlanUpgrade,
  isPaidPlan,
  paypalAccessToken,
  paypalBase,
  type BillingEnv,
  type PlanId,
} from './_shared'

export const onRequestOptions: PagesFunction<Env> = async (ctx) =>
  new Response(null, { status: 204, headers: cors(ctx.request) })

export const onRequestPost: PagesFunction<BillingEnv> = async (ctx) => {
  const auth = await requireUser(ctx.env, ctx.request)
  if (auth instanceof Response) return auth
  if (!ctx.env.WORKSPACE_KV) return bad('KV not configured', 503, ctx.request)

  const body = await readJsonBody<{ provider?: string; orderId?: string; planId?: string }>(
    ctx.request
  )
  if (!body.ok) return body.response

  const provider = body.data.provider || 'paypal'
  const orderId = String(body.data.orderId || '').trim()
  if (provider !== 'paypal') return bad('only paypal confirm supported here', 400, ctx.request)
  if (!orderId || orderId.length < 8) return bad('orderId required', 400, ctx.request)

  const token = await paypalAccessToken(ctx.env)
  if (!token) return bad('PayPal auth failed', 502, ctx.request)

  // 1) Get order details first (may already be approved)
  const getRes = await fetch(`${paypalBase(ctx.env)}/v2/checkout/orders/${orderId}`, {
    headers: { Authorization: `Bearer ${token}` },
  })
  const order = (await getRes.json()) as {
    status?: string
    id?: string
    purchase_units?: {
      reference_id?: string
      custom_id?: string
    }[]
  }
  if (!getRes.ok) {
    return bad('order not found', 502, ctx.request)
  }

  let status = order.status || ''
  // 2) Capture if not yet completed
  if (status === 'APPROVED' || status === 'CREATED') {
    const cap = await fetch(`${paypalBase(ctx.env)}/v2/checkout/orders/${orderId}/capture`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
    })
    const capData = (await cap.json()) as { status?: string; id?: string; message?: string }
    if (!cap.ok && status !== 'COMPLETED') {
      // might already be captured
      if (!String(capData.message || '').toLowerCase().includes('already')) {
        return bad(capData.message || 'capture failed', 502, ctx.request)
      }
    } else {
      status = capData.status || status
    }
  }

  const unit = order.purchase_units?.[0]
  let meta: { userId?: string; email?: string; planId?: string } = {}
  try {
    meta = JSON.parse(unit?.custom_id || '{}')
  } catch {
    const [userId, planId] = (unit?.reference_id || '').split(':')
    meta = { userId, planId }
  }

  // Prefer logged-in user; plan from order meta or body
  const planId = (meta.planId || body.data.planId || '') as string
  if (!isPaidPlan(planId)) {
    return bad('plan not found on order', 400, ctx.request)
  }

  // Security: only upgrade the authenticated user (or matching userId)
  if (meta.userId && meta.userId !== auth.user.id) {
    return bad('order belongs to another user', 403, ctx.request)
  }

  const upgraded = await applyPlanUpgrade(ctx.env.WORKSPACE_KV, {
    userId: auth.user.id,
    email: auth.user.email,
    planId: planId as PlanId,
    note: `paypal-confirm:${orderId}`,
  })

  if (!upgraded) return bad('upgrade failed', 500, ctx.request)

  return json(
    {
      ok: true,
      status,
      planId: upgraded.planId,
      user: { id: upgraded.id, email: upgraded.email, planId: upgraded.planId },
    },
    200,
    ctx.request
  )
}

import { cors, json, type Env } from '../auth/_shared'
import { providersAvailable, PLAN_PRICE_LABEL, type BillingEnv } from './_shared'

export const onRequestOptions: PagesFunction<Env> = async (ctx) =>
  new Response(null, { status: 204, headers: cors(ctx.request) })

export const onRequestGet: PagesFunction<BillingEnv> = async (ctx) => {
  const p = providersAvailable(ctx.env)
  return json(
    {
      providers: p,
      prices: PLAN_PRICE_LABEL,
      currency: 'EUR',
    },
    200,
    ctx.request
  )
}

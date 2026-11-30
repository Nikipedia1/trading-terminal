import {
  type Env,
  bad,
  cors,
  json,
  normalizeEmail,
  verifyPassword,
  getUserByEmail,
  createSession,
  sessionCookie,
  publicUser,
  checkRateLimit,
  clientIp,
  readJsonBody,
  type UserRecord,
} from './_shared'
import {
  isAuthLocked,
  recordAuthFailure,
  clearAuthFailures,
} from './lockout'

export const onRequestOptions: PagesFunction<Env> = async (ctx) =>
  new Response(null, { status: 204, headers: cors(ctx.request) })

export const onRequestPost: PagesFunction<Env> = async (ctx) => {
  const { env, request } = ctx
  if (!env.WORKSPACE_KV) return bad('KV not configured', 503, request)

  const ip = clientIp(request)

  const rl = await checkRateLimit(env.WORKSPACE_KV, `login:ip:${ip}`, 30, 300)
  if (!rl.ok) {
    return bad(`rate limit exceeded – retry in ${rl.retryAfterSec}s`, 429, request)
  }

  const bodyRes = await readJsonBody<{ email?: string; password?: string }>(request)
  if (!bodyRes.ok) return bodyRes.response
  const body = bodyRes.data

  const email = normalizeEmail(String(body.email || ''))
  if (!email) return bad('invalid credentials', 401, request)

  const lockEmail = await isAuthLocked(env.WORKSPACE_KV, `email:${email}`)
  if (lockEmail.locked) {
    return bad(`account temporarily locked – retry in ${lockEmail.retryAfterSec}s`, 429, request)
  }
  const lockIp = await isAuthLocked(env.WORKSPACE_KV, `ip:${ip}`)
  if (lockIp.locked) {
    return bad(`too many attempts – retry in ${lockIp.retryAfterSec}s`, 429, request)
  }

  const rlEmail = await checkRateLimit(env.WORKSPACE_KV, `login:email:${email}`, 12, 300)
  if (!rlEmail.ok) {
    return bad(`rate limit exceeded – retry in ${rlEmail.retryAfterSec}s`, 429, request)
  }

  if (typeof body.password !== 'string' || body.password.length < 8 || body.password.length > 128) {
    await recordAuthFailure(env.WORKSPACE_KV, `ip:${ip}`)
    await recordAuthFailure(env.WORKSPACE_KV, `email:${email}`)
    return bad('invalid credentials', 401, request)
  }

  const user = (await getUserByEmail(env.WORKSPACE_KV, email)) as
    | (UserRecord & { totpEnabled?: boolean })
    | null

  if (!user || user.disabled) {
    await recordAuthFailure(env.WORKSPACE_KV, `ip:${ip}`)
    await recordAuthFailure(env.WORKSPACE_KV, `email:${email}`)
    return bad('invalid credentials', 401, request)
  }

  const ok = await verifyPassword(body.password, user.salt, user.passwordHash)
  if (!ok) {
    const fe = await recordAuthFailure(env.WORKSPACE_KV, `email:${email}`, {
      lockAfter: 8,
      lockSec: 900,
      windowSec: 900,
    })
    await recordAuthFailure(env.WORKSPACE_KV, `ip:${ip}`, {
      lockAfter: 25,
      lockSec: 600,
      windowSec: 600,
    })
    if (fe.locked) {
      return bad(`account temporarily locked – retry in ${fe.retryAfterSec}s`, 429, request)
    }
    return bad('invalid credentials', 401, request)
  }

  await clearAuthFailures(env.WORKSPACE_KV, `email:${email}`)
  await clearAuthFailures(env.WORKSPACE_KV, `ip:${ip}`)

  if (user.totpEnabled) {
    return bad('2FA required – use /api/auth/totp login', 401, request)
  }

  const token = await createSession(env.WORKSPACE_KV, user)
  try {
    const idxKey = `auth:sessions:user:${user.id}`
    const raw = await env.WORKSPACE_KV.get(idxKey)
    const list = raw ? (JSON.parse(raw) as { token: string; createdAt: number }[]) : []
    list.push({ token, createdAt: Date.now() })
    await env.WORKSPACE_KV.put(idxKey, JSON.stringify(list.slice(-20)))
  } catch {
    /* */
  }
  return json(
    { user: publicUser(user) },
    200,
    request,
    { 'Set-Cookie': sessionCookie(token, request) }
  )
}

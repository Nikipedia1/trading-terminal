/**
 * Telegram bot webhook – account linking via /start CODE.
 * TELEGRAM_WEBHOOK_SECRET is mandatory.
 */

import {
  type Env,
  bad,
  cors,
  json,
  getUserById,
  saveUser,
  sendTelegramMessage,
} from '../auth/_shared'

interface TgEnv extends Env {
  TELEGRAM_BOT_TOKEN?: string
  TELEGRAM_WEBHOOK_SECRET?: string
}

interface TgUpdate {
  update_id?: number
  message?: {
    message_id?: number
    text?: string
    chat?: { id?: number; type?: string }
    from?: { id?: number; username?: string }
  }
}

function linkKey(code: string) {
  return `auth:tg_link:${code}`
}

function extractStartPayload(text: string): string | null {
  const t = text.trim()
  const m = t.match(/^\/start(?:@\w+)?(?:\s+(\S+))?$/i)
  if (!m) return null
  return m[1] ? m[1].trim() : ''
}

export const onRequestOptions: PagesFunction<TgEnv> = async (ctx) =>
  new Response(null, { status: 204, headers: cors(ctx.request, undefined, ctx.env) })

export const onRequestGet: PagesFunction<TgEnv> = async (ctx) =>
  json({ ok: true, service: 'telegram-webhook' }, 200, ctx.request)

export const onRequestPost: PagesFunction<TgEnv> = async (ctx) => {
  const { env, request } = ctx
  if (!env.WORKSPACE_KV) return bad('KV not configured', 503, request)
  if (!env.TELEGRAM_BOT_TOKEN) return bad('bot token missing', 503, request)

  const secret = env.TELEGRAM_WEBHOOK_SECRET?.trim()
  if (!secret) {
    return bad('TELEGRAM_WEBHOOK_SECRET required', 503, request)
  }
  const hdr = request.headers.get('X-Telegram-Bot-Api-Secret-Token') || ''
  if (hdr !== secret) return bad('unauthorized', 401, request)

  let update: TgUpdate
  try {
    update = (await request.json()) as TgUpdate
  } catch {
    return bad('invalid json', 400, request)
  }

  const msg = update.message
  const chatId = msg?.chat?.id
  const text = msg?.text || ''
  if (chatId == null) {
    return json({ ok: true, ignored: true }, 200, ctx.request)
  }

  const chatIdStr = String(chatId)
  const startPayload = extractStartPayload(text)

  if (startPayload === '') {
    await sendTelegramMessage(
      env,
      chatIdStr,
      'NACS Lab Terminal\n\nPer collegare l account:\n1. Accedi al terminal\n2. Genera il link Telegram\n3. Apri il link o invia:\n   /start CODICE\n\nPoi riceverai gli OTP di reset password qui.'
    )
    return json({ ok: true, help: true }, 200, ctx.request)
  }

  if (startPayload) {
    const raw = await env.WORKSPACE_KV.get(linkKey(startPayload))
    if (!raw) {
      await sendTelegramMessage(
        env,
        chatIdStr,
        'Codice non valido o scaduto (15 min). Generane uno nuovo dal terminal e riprova.'
      )
      return json({ ok: true, invalid: true }, 200, ctx.request)
    }
    let payload: { userId: string; email?: string }
    try {
      payload = JSON.parse(raw) as { userId: string; email?: string }
    } catch {
      return json({ ok: true, invalid: true }, 200, ctx.request)
    }
    const user = await getUserById(env.WORKSPACE_KV, payload.userId)
    if (!user) {
      await sendTelegramMessage(env, chatIdStr, 'Account non trovato. Richiedi un nuovo codice.')
      return json({ ok: true, missing: true }, 200, ctx.request)
    }
    user.telegramChatId = chatIdStr
    user.updatedAt = Date.now()
    if (msg?.from?.username) {
      user.telegramUsername = String(msg.from.username).slice(0, 64)
    }
    await saveUser(env.WORKSPACE_KV, user)
    await env.WORKSPACE_KV.delete(linkKey(startPayload))
    await sendTelegramMessage(
      env,
      chatIdStr,
      `Collegato a ${user.email}.\nRiceverai qui gli OTP di sicurezza.`
    )
    return json({ ok: true, linked: true }, 200, ctx.request)
  }

  return json({ ok: true, ignored: true }, 200, ctx.request)
}

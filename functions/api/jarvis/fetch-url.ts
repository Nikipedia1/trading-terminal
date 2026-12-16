/**
 * POST /api/jarvis/fetch-url
 * Body: { url: string }
 * Legge testo pubblico; blocca host privati / non-http(s).
 */

import { cors, type Env } from '../auth/_shared'

export const onRequestOptions: PagesFunction<Env> = async (context) =>
  new Response(null, { status: 204, headers: cors(context.request) })

export const onRequestPost: PagesFunction<Env> = async (context) => {
  const headers = {
    ...cors(context.request),
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  }

  let body: { url?: string }
  try {
    body = (await context.request.json()) as typeof body
  } catch {
    return new Response(JSON.stringify({ error: 'JSON non valido' }), {
      status: 400,
      headers,
    })
  }

  const url = (body.url || '').trim()
  if (!url || url.length > 2000) {
    return new Response(JSON.stringify({ error: 'url richiesta' }), {
      status: 400,
      headers,
    })
  }

  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return new Response(JSON.stringify({ error: 'URL non valido' }), {
      status: 400,
      headers,
    })
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return new Response(JSON.stringify({ error: 'solo http/https' }), {
      status: 400,
      headers,
    })
  }

  const host = parsed.hostname.toLowerCase()
  if (
    host === 'localhost' ||
    host.endsWith('.local') ||
    host === '0.0.0.0' ||
    /^127\./.test(host) ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
    host === '[::1]'
  ) {
    return new Response(JSON.stringify({ error: 'host non consentito' }), {
      status: 403,
      headers,
    })
  }

  try {
    const r = await fetch(parsed.toString(), {
      headers: { 'User-Agent': 'NACS-JARVIS/1.0' },
      redirect: 'follow',
    })
    if (!r.ok) {
      return new Response(JSON.stringify({ error: `HTTP ${r.status}` }), {
        status: 502,
        headers,
      })
    }
    const ct = r.headers.get('content-type') || ''
    if (ct.includes('application/pdf') || ct.includes('image/')) {
      return new Response(JSON.stringify({ error: 'tipo contenuto non supportato' }), {
        status: 415,
        headers,
      })
    }
    const raw = (await r.text()).slice(0, 1_500_000)
    const stripped = raw
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
    const text = stripped.slice(0, 6000)
    return new Response(
      JSON.stringify({
        url: parsed.toString(),
        text,
        truncated: stripped.length > 6000,
      }),
      { status: 200, headers }
    )
  } catch (e) {
    return new Response(
      JSON.stringify({
        error: e instanceof Error ? e.message.slice(0, 150) : 'fetch fallito',
      }),
      { status: 502, headers }
    )
  }
}

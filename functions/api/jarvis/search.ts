/**
 * POST /api/jarvis/search
 * Body: { query, topic?: general|news|finance, max_results?: number }
 * Secrets: SERPER_API_KEY and/or TAVILY_API_KEY
 */

import { cors, type Env } from '../auth/_shared'

interface JarvisEnv extends Env {
  SERPER_API_KEY?: string
  TAVILY_API_KEY?: string
}

export const onRequestOptions: PagesFunction<JarvisEnv> = async (context) =>
  new Response(null, { status: 204, headers: cors(context.request) })

export const onRequestPost: PagesFunction<JarvisEnv> = async (context) => {
  const headers = {
    ...cors(context.request),
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  }

  let body: {
    query?: string
    topic?: string
    max_results?: number
    engine?: string
  }
  try {
    body = (await context.request.json()) as typeof body
  } catch {
    return new Response(JSON.stringify({ error: 'JSON non valido' }), {
      status: 400,
      headers,
    })
  }

  const query = (body.query || '').trim().slice(0, 300)
  if (!query || query.length < 2) {
    return new Response(JSON.stringify({ error: 'query richiesta' }), {
      status: 400,
      headers,
    })
  }

  const topic =
    body.topic === 'news' || body.topic === 'finance' || body.topic === 'general'
      ? body.topic
      : 'general'
  const n = Math.max(1, Math.min(Number(body.max_results) || 5, 8))
  const engine = (body.engine || 'auto').toLowerCase()

  const serper = context.env.SERPER_API_KEY
  const tavily = context.env.TAVILY_API_KEY

  if (!serper && !tavily) {
    return new Response(
      JSON.stringify({
        error:
          'Nessun motore configurato. Imposta SERPER_API_KEY e/o TAVILY_API_KEY nei secret Cloudflare Pages.',
      }),
      { status: 503, headers }
    )
  }

  const order =
    engine === 'google'
      ? (['google'] as const)
      : engine === 'tavily'
        ? (['tavily'] as const)
        : engine === 'both'
          ? (['google', 'tavily'] as const)
          : (['google', 'tavily'] as const)

  const errors: Record<string, string> = {}
  const results: unknown[] = []

  for (const name of order) {
    if (name === 'google' && !serper) {
      errors.google = 'SERPER_API_KEY mancante'
      continue
    }
    if (name === 'tavily' && !tavily) {
      errors.tavily = 'TAVILY_API_KEY mancante'
      continue
    }
    try {
      if (name === 'google') {
        results.push(await searchSerper(serper!, query, topic, n))
      } else {
        results.push(await searchTavily(tavily!, query, topic, n))
      }
      if (engine !== 'both') break
    } catch (e) {
      errors[name] = e instanceof Error ? e.message.slice(0, 150) : 'errore'
    }
  }

  if (!results.length) {
    return new Response(JSON.stringify({ error: 'ricerca fallita', details: errors }), {
      status: 502,
      headers,
    })
  }

  if (results.length === 1) {
    return new Response(JSON.stringify(results[0]), { status: 200, headers })
  }
  return new Response(JSON.stringify({ engines: results }), { status: 200, headers })
}

async function searchSerper(
  key: string,
  query: string,
  topic: string,
  n: number
) {
  const path = topic === 'news' ? 'news' : 'search'
  const r = await fetch(`https://google.serper.dev/${path}`, {
    method: 'POST',
    headers: {
      'X-API-KEY': key,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ q: query, num: n }),
  })
  const d = (await r.json()) as {
    organic?: { title?: string; link?: string; snippet?: string; date?: string }[]
    news?: { title?: string; link?: string; snippet?: string; date?: string }[]
    answerBox?: { answer?: string; snippet?: string }
    message?: string
  }
  if (!r.ok) throw new Error(d.message || `serper ${r.status}`)
  const rows = (topic === 'news' ? d.news : d.organic) || []
  const out: {
    engine: string
    answer?: string
    results: { title?: string; url?: string; content?: string; date?: string }[]
  } = {
    engine: 'google',
    results: rows.slice(0, n).map((x) => ({
      title: x.title,
      url: x.link,
      content: (x.snippet || '').slice(0, 700),
      date: x.date,
    })),
  }
  const box = d.answerBox
  if (box?.answer || box?.snippet) out.answer = box.answer || box.snippet
  return out
}

async function searchTavily(key: string, query: string, topic: string, n: number) {
  const r = await fetch('https://api.tavily.com/search', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      query,
      topic: topic === 'finance' ? 'finance' : topic === 'news' ? 'news' : 'general',
      max_results: n,
      include_answer: true,
    }),
  })
  const d = (await r.json()) as {
    answer?: string
    results?: { title?: string; url?: string; content?: string }[]
    detail?: string
  }
  if (!r.ok) throw new Error(d.detail || `tavily ${r.status}`)
  return {
    engine: 'tavily',
    answer: d.answer,
    results: (d.results || []).slice(0, n).map((x) => ({
      title: x.title,
      url: x.url,
      content: (x.content || '').slice(0, 700),
    })),
  }
}

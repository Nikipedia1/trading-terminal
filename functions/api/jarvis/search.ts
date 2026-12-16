/**
 * POST /api/jarvis/search
 * Body: { query, topic?: general|news|finance, max_results?: number }
 *
 * Motori:
 * 1) Gratuiti sempre: DuckDuckGo Instant Answer + Wikipedia (nessuna chiave)
 * 2) Opzionali a pagamento: SERPER_API_KEY, TAVILY_API_KEY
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

  const errors: Record<string, string> = {}
  const results: Array<{
    engine: string
    answer?: string
    results: { title?: string; url?: string; content?: string; date?: string }[]
  }> = []

  const wantPaid =
    engine === 'google' || engine === 'tavily' || engine === 'both' || engine === 'paid'
  const wantFree = engine === 'auto' || engine === 'free' || engine === 'duckduckgo' || engine === 'wikipedia'

  // 1) Motori gratuiti (sempre in auto)
  if (wantFree || engine === 'auto') {
    try {
      const free = await searchFree(query, n)
      if (free.results.length || free.answer) results.push(free)
      else errors.free = 'nessun risultato free'
    } catch (e) {
      errors.free = e instanceof Error ? e.message.slice(0, 150) : 'errore free'
    }
  }

  // 2) Paid se richiesti o se free vuoto
  const needPaid =
    wantPaid ||
    (engine === 'auto' && !results.length) ||
    (engine === 'auto' && results[0] && results[0].results.length < 2)

  if (needPaid) {
    const order =
      engine === 'google'
        ? (['google'] as const)
        : engine === 'tavily'
          ? (['tavily'] as const)
          : (['google', 'tavily'] as const)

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
        if (name === 'google') results.push(await searchSerper(serper!, query, topic, n))
        else results.push(await searchTavily(tavily!, query, topic, n))
        if (engine !== 'both' && engine !== 'auto') break
        if (engine === 'auto' && results.some((r) => r.engine !== 'free')) break
      } catch (e) {
        errors[name] = e instanceof Error ? e.message.slice(0, 150) : 'errore'
      }
    }
  }

  if (!results.length) {
    return new Response(
      JSON.stringify({
        error:
          'Nessun risultato. I motori free non hanno risposto; opzionale: SERPER_API_KEY / TAVILY_API_KEY.',
        details: errors,
      }),
      { status: 502, headers }
    )
  }

  // Preferisci free se ha contenuto; altrimenti primo paid
  const primary =
    results.find((r) => r.engine === 'free' && (r.answer || r.results.length)) || results[0]!

  // Merge URL unici da tutti i motori
  const seen = new Set<string>()
  const merged: { title?: string; url?: string; content?: string; date?: string }[] = []
  for (const block of results) {
    for (const item of block.results || []) {
      const key = (item.url || item.title || '').toLowerCase()
      if (!key || seen.has(key)) continue
      seen.add(key)
      merged.push(item)
      if (merged.length >= n) break
    }
    if (merged.length >= n) break
  }

  return new Response(
    JSON.stringify({
      engine: results.map((r) => r.engine).join('+'),
      answer: primary.answer,
      results: merged.length ? merged : primary.results,
      free: true,
      engines: results,
    }),
    { status: 200, headers }
  )
}

async function searchFree(query: string, n: number) {
  const out: {
    engine: string
    answer?: string
    results: { title?: string; url?: string; content?: string }[]
  } = { engine: 'free', results: [] }

  // DuckDuckGo Instant Answer (no key)
  try {
    const u =
      'https://api.duckduckgo.com/?' +
      new URLSearchParams({
        q: query,
        format: 'json',
        no_html: '1',
        skip_disambig: '1',
      }).toString()
    const r = await fetch(u, {
      headers: { Accept: 'application/json', 'User-Agent': 'NACS-JARVIS/1.0' },
    })
    if (r.ok) {
      const d = (await r.json()) as {
        AbstractText?: string
        AbstractURL?: string
        AbstractSource?: string
        Heading?: string
        Answer?: string
        Definition?: string
        DefinitionURL?: string
        RelatedTopics?: Array<
          | { Text?: string; FirstURL?: string }
          | { Topics?: { Text?: string; FirstURL?: string }[] }
        >
        Results?: { Text?: string; FirstURL?: string }[]
      }
      const answer =
        d.AbstractText || d.Answer || d.Definition || undefined
      if (answer) out.answer = answer.slice(0, 900)
      if (d.AbstractText && d.AbstractURL) {
        out.results.push({
          title: d.Heading || d.AbstractSource || 'DuckDuckGo',
          url: d.AbstractURL,
          content: d.AbstractText.slice(0, 700),
        })
      }
      if (d.Definition && d.DefinitionURL) {
        out.results.push({
          title: 'Definition',
          url: d.DefinitionURL,
          content: d.Definition.slice(0, 700),
        })
      }
      const topics: { Text?: string; FirstURL?: string }[] = []
      for (const rt of d.RelatedTopics || []) {
        if ('Topics' in rt && Array.isArray(rt.Topics)) topics.push(...rt.Topics)
        else if ('Text' in rt) topics.push(rt)
      }
      for (const t of topics) {
        if (out.results.length >= n) break
        if (!t.Text) continue
        out.results.push({
          title: t.Text.split(' - ')[0]?.slice(0, 120),
          url: t.FirstURL,
          content: t.Text.slice(0, 700),
        })
      }
      for (const t of d.Results || []) {
        if (out.results.length >= n) break
        out.results.push({
          title: t.Text?.split(' - ')[0]?.slice(0, 120),
          url: t.FirstURL,
          content: t.Text?.slice(0, 700),
        })
      }
    }
  } catch {
    /* ignore */
  }

  // Wikipedia OpenSearch + summary (no key)
  try {
    const osUrl =
      'https://en.wikipedia.org/w/api.php?' +
      new URLSearchParams({
        action: 'opensearch',
        search: query,
        limit: String(Math.min(n, 5)),
        namespace: '0',
        format: 'json',
        origin: '*',
      }).toString()
    const os = await fetch(osUrl, {
      headers: { 'User-Agent': 'NACS-JARVIS/1.0 (trading-terminal)' },
    })
    if (os.ok) {
      const data = (await os.json()) as [string, string[], string[], string[]]
      const titles = data[1] || []
      const descs = data[2] || []
      const links = data[3] || []
      for (let i = 0; i < titles.length && out.results.length < n + 3; i++) {
        out.results.push({
          title: titles[i],
          url: links[i],
          content: descs[i] || titles[i],
        })
      }
      // First page extract as answer if missing
      if (!out.answer && titles[0]) {
        const sumUrl =
          'https://en.wikipedia.org/api/rest_v1/page/summary/' +
          encodeURIComponent(titles[0]!)
        const sum = await fetch(sumUrl, {
          headers: { 'User-Agent': 'NACS-JARVIS/1.0 (trading-terminal)' },
        })
        if (sum.ok) {
          const s = (await sum.json()) as { extract?: string }
          if (s.extract) out.answer = s.extract.slice(0, 900)
        }
      }
    }
  } catch {
    /* ignore */
  }

  // Dedup by URL
  const seen = new Set<string>()
  out.results = out.results.filter((r) => {
    const k = (r.url || r.title || '').toLowerCase()
    if (!k || seen.has(k)) return false
    seen.add(k)
    return true
  }).slice(0, n)

  return out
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

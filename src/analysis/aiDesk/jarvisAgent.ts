/**
 * JARVIS · NACS Labs — agente completo sul desk.
 */

import type { WidgetKind } from '@/types'
import { WIDGET_META } from '@/stores/layoutStore'
import { answerMessage, type AiMode } from './chatEngine'
import { callAiChat, loadAiSettings, type AiApiSettings } from './aiApi'
import { resolvePanelIntent } from './panelIntent'
import { jarvisMemory } from './jarvisMemory'
import {
  type MarketCtx,
  buildReports,
  toolGetPrice,
  toolAnalyze,
  toolPositionSize,
  toolMarketBriefing,
  toolNews,
} from './jarvisTools'
import { fetchWebSearch, fetchPageText } from './jarvisMarket'

export interface JarvisMessage {
  role: 'user' | 'ai' | 'sys' | 'agent'
  text: string
}

export interface JarvisRunInput {
  text: string
  mode: AiMode
  ctx: MarketCtx
  api?: AiApiSettings
  ensurePanel: (kind: WidgetKind) => void
}

export interface JarvisRunResult {
  messages: JarvisMessage[]
  opened: WidgetKind[]
}

const HELP = `
**Comandi JARVIS**
· analizza [SIMBOLO] — TA + SMC (+ liquidità se desk)
· prezzo [SIMBOLO] — quotazione desk o Binance
· briefing — watchlist / simbolo attivo
· notizie [topic] — feed RSS del terminale
· cerca <query> — ricerca web (Serper/Tavily)
· leggi <url> — testo di una pagina pubblica
· size entry X stop Y [risk Z] — position size
· ricorda chiave valore · dimentica chiave
· watchlist / aggiungi|togli watchlist SIMBOLO
· alert SIMBOLO above|below PREZZO · check alert · lista avvisi
· apri <pannello> — orderbook, livetv, news, …
· Microfono in basso: chat vocale (browser)
`.trim()

function parseRemember(text: string): { key: string; value: string } | null {
  const m =
    text.match(/\bricorda(?:mi)?\s+([\wàèéìòù_\-]+)\s+(.+)/i) ||
    text.match(/\bremember\s+([\w_\-]+)\s+(.+)/i)
  if (!m) return null
  return { key: m[1]!.trim(), value: m[2]!.trim() }
}

function parseForget(text: string): string | null {
  const m = text.match(/\b(?:dimentica|forget)\s+([\wàèéìòù_\-]+)/i)
  return m ? m[1]!.trim() : null
}

function parseWatch(text: string): { action: 'add' | 'remove' | 'list'; symbol?: string } | null {
  if (/\bwatchlist\b/i.test(text) && /\b(mostra|list|elenca|vedi)\b/i.test(text)) {
    return { action: 'list' }
  }
  if (/^\s*watchlist\s*$/i.test(text)) return { action: 'list' }
  const add = text.match(/\b(?:aggiungi|add)\s+(?:alla\s+)?watchlist\s+([A-Za-z0-9/\-_]+)/i)
  if (add) return { action: 'add', symbol: add[1] }
  const rm = text.match(/\b(?:togli|rimuovi|remove)\s+(?:dalla\s+)?watchlist\s+([A-Za-z0-9/\-_]+)/i)
  if (rm) return { action: 'remove', symbol: rm[1] }
  return null
}

function parseAlert(text: string): { symbol: string; condition: 'above' | 'below'; price: number } | null {
  const m = text.match(
    /\b(?:alert|avviso)\s+([A-Za-z0-9/\-_]+)\s+(above|below|sopra|sotto)\s+([\d.,]+)/i
  )
  if (!m) return null
  const raw = m[3]!.replace(/\./g, '').replace(',', '.')
  const price = Number(raw) || Number(m[3])
  if (!Number.isFinite(price)) return null
  const cond = /above|sopra/i.test(m[2]!) ? 'above' : 'below'
  return { symbol: m[1]!, condition: cond, price }
}

function parseSize(text: string): { entry: number; stop: number; risk?: number } | null {
  const m = text.match(
    /\b(?:size|posizione|position)\s+(?:entry\s*)?([\d.,]+)\s+(?:stop\s*)?([\d.,]+)(?:\s+(?:risk|rischio)\s*([\d.,]+))?/i
  )
  if (!m) return null
  const entry = Number(m[1]!.replace(',', '.'))
  const stop = Number(m[2]!.replace(',', '.'))
  const risk = m[3] ? Number(m[3]!.replace(',', '.')) : undefined
  if (!Number.isFinite(entry) || !Number.isFinite(stop)) return null
  return { entry, stop, risk }
}

function extractSymbol(text: string, fallback: string): string {
  const m = text.match(/\b([A-Z]{2,10}(?:USDT|USDC|USD|BTC|ETH)?)\b/)
  if (m) return m[1]!
  const m2 = text.match(/\b([A-Za-z]{2,10}\/[A-Za-z]{2,10})\b/)
  if (m2) return m2[1]!
  return fallback
}

export async function runJarvisAgent(input: JarvisRunInput): Promise<JarvisRunResult> {
  const { text, mode, ctx, ensurePanel } = input
  const q = text.trim()
  const out: JarvisMessage[] = []
  const opened: WidgetKind[] = []
  if (!q) return { messages: out, opened }

  if (/^\s*(help|aiuto|comandi|\?)\s*$/i.test(q)) {
    out.push({ role: 'agent', text: HELP })
    return { messages: out, opened }
  }

  const intent = resolvePanelIntent(q)
  if (intent.kinds.length) {
    for (const k of intent.kinds) {
      ensurePanel(k)
      opened.push(k)
    }
    out.push({
      role: 'agent',
      text:
        intent.note ||
        `Apro ${intent.kinds.map((k) => WIDGET_META[k]?.title || k).join(', ')}`,
    })
  }

  const rem = parseRemember(q)
  if (rem) {
    const r = jarvisMemory.remember(rem.key, rem.value)
    out.push({ role: 'agent', text: `Memorizzato **${r.saved}**: ${rem.value}` })
    return { messages: out, opened }
  }
  const forg = parseForget(q)
  if (forg) {
    const r = jarvisMemory.forget(forg)
    out.push({
      role: 'agent',
      text: r.forgotten ? `Dimenticato **${forg}**.` : `Nessuna voce «${forg}» in memoria.`,
    })
    return { messages: out, opened }
  }
  if (/\b(memoria|memory)\b/i.test(q) && /\b(mostra|show|lista)\b/i.test(q)) {
    out.push({ role: 'agent', text: `**Memoria**\n${jarvisMemory.summary()}` })
    return { messages: out, opened }
  }

  const wl = parseWatch(q)
  if (wl) {
    const r = jarvisMemory.watch(wl.action, wl.symbol)
    out.push({
      role: 'agent',
      text:
        wl.action === 'list'
          ? r.watchlist.length
            ? `Watchlist: **${r.watchlist.join(', ')}**`
            : 'Watchlist vuota. Es: aggiungi alla watchlist ETHUSDT'
          : `Watchlist: **${r.watchlist.join(', ') || '(vuota)'}**`,
    })
    return { messages: out, opened }
  }

  const al = parseAlert(q)
  if (al) {
    const r = jarvisMemory.addAlert(al.symbol, al.condition, al.price)
    out.push({
      role: 'agent',
      text: `Avviso **#${r.alert_id}**: ${al.symbol} ${al.condition} ${al.price}. Controllo automatico attivo sul desk.`,
    })
    return { messages: out, opened }
  }
  if (/\b(lista\s*avvisi|list\s*alerts?)\b/i.test(q)) {
    const list = jarvisMemory.listAlerts()
    out.push({
      role: 'agent',
      text: list.length
        ? list.map((a) => `#${a.id} ${a.symbol} ${a.condition} ${a.price}`).join('\n')
        : 'Nessun avviso attivo.',
    })
    return { messages: out, opened }
  }
  if (/\b(check\s*alert|controlla\s*avvisi)\b/i.test(q)) {
    const hits = await checkAlertsAsync(ctx)
    out.push({
      role: 'agent',
      text: hits.length ? hits.join('\n') : 'Nessun avviso colpito.',
    })
    return { messages: out, opened }
  }

  const sz = parseSize(q)
  if (sz) {
    const r = toolPositionSize(sz.entry, sz.stop, sz.risk ?? 1)
    if (!r.ok) {
      out.push({ role: 'sys', text: String((r.data as { error?: string }).error || 'errore') })
    } else {
      const d = r.data as {
        quantity: number
        position_value: number
        risk_amount: number
        side: string
        warning: string | null
        account_size: number
      }
      out.push({
        role: 'ai',
        text: [
          `**Position size** (${d.side}) · conto ${d.account_size}`,
          `Qty **${d.quantity}** · nozionale ~${d.position_value}`,
          `Rischio ~${d.risk_amount}`,
          d.warning ? `⚠️ ${d.warning}` : '',
        ]
          .filter(Boolean)
          .join('\n'),
      })
    }
    return { messages: out, opened }
  }

  // Ricerca web
  if (/\b(cerca\s+sul\s+web|web\s*search|search\s+web)\b/i.test(q) || /^\s*cerca\s+/i.test(q)) {
    const query = q
      .replace(/^\s*cerca\s+(sul\s+web\s+)?/i, '')
      .replace(/\b(web\s*search|search\s+web)\b/i, '')
      .trim()
    if (query.length < 2) {
      out.push({ role: 'sys', text: 'Specifica cosa cercare. Es: cerca Fed rate decision' })
      return { messages: out, opened }
    }
    const topic = /\b(news|notiz)/i.test(q)
      ? 'news'
      : /\b(finance|mercati|stock|crypto)\b/i.test(q)
        ? 'finance'
        : 'general'
    const r = await fetchWebSearch(query, topic, 5)
    if (r.error && !r.results.length) {
      out.push({
        role: 'sys',
        text: r.error.includes('Nessun motore')
          ? 'Ricerca web non configurata: aggiungi SERPER_API_KEY o TAVILY_API_KEY nei secret Cloudflare.'
          : r.error,
      })
      return { messages: out, opened }
    }
    const lines = (r.results || []).map(
      (x, i) =>
        `${i + 1}. **${x.title || '—'}**\n   ${(x.content || '').slice(0, 180)}\n   ${x.url || ''}`
    )
    out.push({
      role: 'ai',
      text: [
        r.answer ? `**Sintesi:** ${r.answer}` : '',
        `**Web** (${r.engine || 'search'})`,
        ...lines,
      ]
        .filter(Boolean)
        .join('\n'),
    })
    return { messages: out, opened }
  }

  // Leggi URL
  {
    const um =
      q.match(/\b(?:leggi|read)\s+(https?:\/\/\S+)/i) ||
      q.match(/\b(https?:\/\/\S+)\b/)
    if (um && /\b(leggi|read|apri\s+pagina)\b/i.test(q)) {
      const url = um[1]!.replace(/[.,;)]+$/, '')
      const page = await fetchPageText(url)
      if ('error' in page) {
        out.push({ role: 'sys', text: page.error })
      } else {
        out.push({
          role: 'ai',
          text: `**Pagina** ${page.url}\n${page.text.slice(0, 1500)}${page.text.length > 1500 ? '…' : ''}`,
        })
      }
      return { messages: out, opened }
    }
  }

  // News RSS
  if (/\b(notiz|news|headline)\b/i.test(q)) {
    const topic = q
      .replace(/\b(notiz[ie]?|news|headline|mostra|cerca)\b/gi, '')
      .trim()
    const r = await toolNews(topic || undefined)
    if (!r.ok) {
      out.push({ role: 'sys', text: String((r.data as { error?: string }).error) })
    } else {
      const news = (r.data as { news: { title: string; source: string; url: string }[] }).news
      out.push({
        role: 'ai',
        text:
          '**News**\n' +
          news.map((n, i) => `${i + 1}. ${n.title} _(${n.source})_`).join('\n'),
      })
    }
    if (!/\banalizz/i.test(q)) return { messages: out, opened }
  }

  if (/\b(briefing|panoramica|riepilogo\s*mercato)\b/i.test(q)) {
    const r = await toolMarketBriefing(ctx)
    const d = r.data as {
      briefing: {
        symbol: string
        price?: number
        change24h_pct?: number
        bias?: string
        note?: string
      }[]
    }
    const lines = d.briefing.map((b) => {
      if (b.note) return `· **${b.symbol}** — ${b.note}`
      const ch =
        b.change24h_pct != null ? ` (${b.change24h_pct >= 0 ? '+' : ''}${b.change24h_pct}%)` : ''
      return `· **${b.symbol}** ${b.price}${ch}${b.bias ? ` · ${b.bias}` : ''}`
    })
    out.push({ role: 'ai', text: `**Market briefing**\n${lines.join('\n')}` })
    return { messages: out, opened }
  }

  if (/\b(prezzo|price|quotazione|quote)\b/i.test(q)) {
    const sym = extractSymbol(q, ctx.symbol)
    const r = await toolGetPrice(ctx, sym)
    if (r.ok) {
      const d = r.data as {
        symbol: string
        price: number
        change24h_pct?: number
        source: string
      }
      const ch =
        d.change24h_pct != null
          ? ` · 24h ${d.change24h_pct >= 0 ? '+' : ''}${d.change24h_pct}%`
          : ''
      out.push({
        role: 'ai',
        text: `**${d.symbol}** → **${d.price}**${ch} _(${d.source})_`,
      })
    } else {
      out.push({ role: 'sys', text: String((r.data as { error?: string }).error) })
    }
    if (!/\b(analizz|bias|setup|rischio)\b/i.test(q)) {
      return { messages: out, opened }
    }
  }

  const wantsResearch =
    /\b(analizza|bias|support|resist|fvg|ob\b|risk|rischio|long|short|setup|scalp|swing|ricerca|research|perch|why|come|tecnico|smc)\b/i.test(
      q
    ) || intent.kinds.length === 0

  if (!wantsResearch && intent.kinds.length) {
    return { messages: out, opened }
  }

  if (/\banalizz/i.test(q) || (wantsResearch && intent.kinds.length === 0)) {
    const sym = extractSymbol(q, ctx.symbol)
    const full = await toolAnalyze(ctx, sym)
    if (full.ok) {
      const d = full.data as {
        symbol: string
        interval: string
        source: string
        bias: string
        technical_summary: string[]
        smc_summary: string[]
        liquidity_summary: string[]
      }
      out.push({
        role: 'ai',
        text: [
          `**Research · ${d.symbol}** ${d.interval} _(${d.source})_`,
          `Bias **${d.bias}**`,
          ...(d.technical_summary || []),
          '',
          '— Structure / SMC —',
          ...(d.smc_summary || []),
          '',
          '— Liquidity —',
          ...(d.liquidity_summary || []),
        ].join('\n'),
      })
      return { messages: out, opened }
    }
    if (/\banalizz/i.test(q)) {
      out.push({ role: 'sys', text: String((full.data as { error?: string }).error) })
      return { messages: out, opened }
    }
  }

  const reports = buildReports(ctx)
  const api = input.api ?? (typeof window !== 'undefined' ? loadAiSettings() : ({} as AiApiSettings))
  try {
    if (api && (api as { provider?: string }).provider && (api as { provider?: string }).provider !== 'local') {
      const { text: reply } = await callAiChat(
        `Sei JARVIS sul terminale NACS. Memoria:\n${jarvisMemory.summary()}\n\nUtente: ${q}`,
        api,
        mode,
        reports.ta,
        reports.smc,
        reports.liq
      )
      out.push({ role: 'ai', text: reply })
      return { messages: out, opened }
    }
  } catch {
    /* local */
  }

  const { text: reply } = answerMessage(q, reports.ta, mode, reports.smc, reports.liq)
  out.push({ role: 'ai', text: reply })
  return { messages: out, opened }
}

async function checkAlertsAsync(ctx: MarketCtx): Promise<string[]> {
  return jarvisMemory.checkAlerts((sym) => {
    if (
      ctx.ticker &&
      ctx.symbol.toUpperCase().replace(/[/_\-]/g, '') ===
        sym.toUpperCase().replace(/[/_\-]/g, '')
    ) {
      return ctx.ticker.lastPrice
    }
    return null
  })
}

export async function pollJarvisAlerts(
  deskSymbol: string,
  deskPrice: number | null
): Promise<string[]> {
  const alerts = jarvisMemory.listAlerts()
  if (!alerts.length) return []
  const hits: string[] = []
  for (const a of [...alerts]) {
    let p: number | null = null
    if (
      deskPrice != null &&
      deskSymbol.toUpperCase().replace(/[/_\-]/g, '') ===
        a.symbol.toUpperCase().replace(/[/_\-]/g, '')
    ) {
      p = deskPrice
    } else {
      const r = await toolGetPrice(
        {
          symbol: deskSymbol,
          interval: '1h',
          candles: [],
          orderBook: null,
          trades: [],
          ticker: null,
        },
        a.symbol
      )
      if (r.ok) p = (r.data as { price: number }).price
    }
    if (p == null) continue
    const ok = a.condition === 'above' ? p >= a.price : p <= a.price
    if (ok) {
      jarvisMemory.deleteAlert(a.id)
      hits.push(`🔔 AVVISO #${a.id}: ${a.symbol} ${a.condition} ${a.price} (ora ${p})`)
    }
  }
  return hits
}

export function jarvisWelcome(symbol: string, interval: string): string {
  return [
    '**JARVIS · NACS Labs** online.',
    `Desk: **${symbol}** · ${interval}.`,
    'Scrivi **help** · usa il **microfono** · es. *cerca Fed rates* · *analizza*.',
  ].join(' ')
}

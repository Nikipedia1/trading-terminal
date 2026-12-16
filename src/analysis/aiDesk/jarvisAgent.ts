/**
 * NACS Labs Agent (JARVIS-inspired) — ciclo di ragionamento sul desk.
 * - Dati sempre dal terminale live (niente numeri inventati)
 * - Memoria / watchlist / avvisi locali
 * - Apertura pannelli via intent
 * - LLM esterno opzionale (aiApi); altrimenti motore locale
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
} from './jarvisTools'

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

const SYSTEM_HINT = `Sei JARVIS, assistente AI del terminale NACS Labs.
Regole: usa solo dati del desk/strumenti; non inventare prezzi o notizie;
analisi = supporto decisionale, non consulenza finanziaria; sii sintetico e operativo.`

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
  if (/\b(watchlist|lista\s*titoli)\b/i.test(text) && /\b(mostra|list|elenca)\b/i.test(text)) {
    return { action: 'list' }
  }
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
  const price = Number(String(m[3]).replace(/\./g, '').replace(',', '.')) || Number(m[3])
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

/** Esegue un turno dell'agente Labs. */
export async function runJarvisAgent(input: JarvisRunInput): Promise<JarvisRunResult> {
  const { text, mode, ctx, ensurePanel } = input
  const q = text.trim()
  const out: JarvisMessage[] = []
  const opened: WidgetKind[] = []
  if (!q) return { messages: out, opened }

  // 1) Intent pannelli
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

  // 2) Memoria / watchlist / alert / size (tool diretti)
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
  const wl = parseWatch(q)
  if (wl) {
    const r = jarvisMemory.watch(wl.action, wl.symbol)
    out.push({
      role: 'agent',
      text:
        wl.action === 'list'
          ? r.watchlist.length
            ? `Watchlist: ${r.watchlist.join(', ')}`
            : 'Watchlist vuota.'
          : `Watchlist aggiornata: ${r.watchlist.join(', ') || '(vuota)'}`,
    })
    return { messages: out, opened }
  }
  const al = parseAlert(q)
  if (al) {
    const r = jarvisMemory.addAlert(al.symbol, al.condition, al.price)
    out.push({
      role: 'agent',
      text: `Avviso #${r.alert_id}: ${al.symbol} ${al.condition} ${al.price}. Controllato quando chiedi «check alert» o al prezzo desk.`,
    })
    return { messages: out, opened }
  }
  if (/\b(check\s*alert|controlla\s*avvisi|lista\s*avvisi)\b/i.test(q)) {
    if (/lista|list/i.test(q)) {
      const list = jarvisMemory.listAlerts()
      out.push({
        role: 'agent',
        text: list.length
          ? list.map((a) => `#${a.id} ${a.symbol} ${a.condition} ${a.price}`).join('\n')
          : 'Nessun avviso attivo.',
      })
      return { messages: out, opened }
    }
    const hits = jarvisMemory.checkAlerts((sym) => {
      const p = toolGetPrice(ctx, sym)
      if (p.ok && typeof (p.data as { price?: number }).price === 'number') {
        return (p.data as { price: number }).price
      }
      return null
    })
    out.push({
      role: 'agent',
      text: hits.length ? hits.join('\n') : 'Nessun avviso colpito al prezzo desk attuale.',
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
      }
      out.push({
        role: 'ai',
        text: [
          `**Position size** (${d.side})`,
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

  // 3) Briefing / prezzo / analisi esplicita
  if (/\b(briefing|panoramica|riepilogo\s*mercato)\b/i.test(q)) {
    const r = toolMarketBriefing(ctx)
    const d = r.data as { briefing: { symbol: string; price?: number; bias?: string; note?: string; summary?: string[] }[] }
    const lines = d.briefing.map((b) => {
      if (b.note) return `· **${b.symbol}** — ${b.note}`
      return `· **${b.symbol}** ${b.price} · bias ${b.bias || '—'}\n  ${(b.summary || []).join('; ')}`
    })
    out.push({ role: 'ai', text: `**Market briefing**\n${lines.join('\n')}` })
    return { messages: out, opened }
  }

  if (/\b(prezzo|price|quotazione)\b/i.test(q) && !/\banalizz/i.test(q)) {
    const r = toolGetPrice(ctx)
    if (r.ok) {
      const d = r.data as { symbol: string; price: number; source: string }
      out.push({
        role: 'ai',
        text: `**${d.symbol}** → **${d.price}** (${d.source})`,
      })
    } else {
      out.push({ role: 'sys', text: String((r.data as { error?: string }).error) })
    }
    // se solo prezzo e già aperti pannelli, stop
    if (!/\b(analizz|bias|setup|rischio)\b/i.test(q) && intent.kinds.length) {
      return { messages: out, opened }
    }
    if (!/\b(analizz|bias|setup|rischio|perch|come|support|resist)\b/i.test(q)) {
      return { messages: out, opened }
    }
  }

  // Solo apertura pannello, senza ricerca
  const wantsResearch =
    /\b(analizza|bias|support|resist|fvg|ob\b|risk|rischio|long|short|setup|scalp|swing|ricerca|research|perch|why|come|tecnico|smc)\b/i.test(
      q
    ) || intent.kinds.length === 0

  if (!wantsResearch && intent.kinds.length) {
    return { messages: out, opened }
  }

  // 4) Report live
  const reports = buildReports(ctx)
  if (/\banalizz/i.test(q) && reports.ta && reports.smc && reports.liq) {
    const full = toolAnalyze(ctx)
    if (full.ok) {
      out.push({
        role: 'ai',
        text: [
          `**Research · ${ctx.symbol}** ${ctx.interval}`,
          `Bias **${reports.ta.bias}**`,
          ...(reports.ta.summary || []),
          '',
          '— Structure / SMC —',
          ...(reports.smc.summary || []),
          '',
          '— Liquidity —',
          ...(reports.liq.summary || []),
          '',
          `_Memoria:_ ${jarvisMemory.summary().split('\n')[0] || '—'}`,
        ].join('\n'),
      })
      return { messages: out, opened }
    }
  }

  // 5) LLM esterno se configurato
  const api = input.api ?? (typeof window !== 'undefined' ? loadAiSettings() : ({} as AiApiSettings))
  try {
    if (api && (api as { provider?: string }).provider && (api as { provider?: string }).provider !== 'local') {
      const { text: reply } = await callAiChat(
        `${SYSTEM_HINT}\nMemoria utente:\n${jarvisMemory.summary()}\n\nUtente: ${q}`,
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
    /* fallback locale */
  }

  // 6) Motore locale
  const { text: reply } = answerMessage(q, reports.ta, mode, reports.smc, reports.liq)
  out.push({ role: 'ai', text: reply })
  return { messages: out, opened }
}

export function jarvisWelcome(symbol: string, interval: string): string {
  const mem = jarvisMemory.summary()
  return [
    '**JARVIS · NACS Labs** online.',
    `Contesto desk: **${symbol}** · ${interval}.`,
    mem !== '(vuota)' ? `Memoria attiva.` : 'Memoria vuota — es. «ricorda capitale 25000 EUR».',
    'Prova: *analizza*, *prezzo*, *briefing*, *size entry 100 stop 95 risk 1*, *alert BTCUSDT above 100000*, *apri orderbook*.',
  ].join(' ')
}

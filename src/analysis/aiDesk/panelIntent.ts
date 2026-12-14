/**
 * Map natural language → terminal panels to open autonomously.
 */

import type { WidgetKind } from '@/types'

export interface PanelIntent {
  kinds: WidgetKind[]
  note: string
}

const RULES: { re: RegExp; kinds: WidgetKind[]; note: string }[] = [
  { re: /\b(order\s*book|book|depth|profondit|ladder)\b/i, kinds: ['book', 'domladder'], note: 'Order book / DOM' },
  { re: /\b(tape|time\s*&\s*sales|timesales|scambi)\b/i, kinds: ['tape'], note: 'Tape' },
  { re: /\b(order\s*block|ob\b|smc)\b/i, kinds: ['orderblock'], note: 'Order Block' },
  { re: /\b(footprint|cluster)\b/i, kinds: ['footprint', 'cluster'], note: 'Footprint / Cluster' },
  { re: /\b(volume\s*profile|vol\s*profile|tpo)\b/i, kinds: ['volprofile', 'tpo'], note: 'Volume profile' },
  { re: /\b(cvd|delta|ofi|vpin)\b/i, kinds: ['cvd', 'ofi'], note: 'CVD / OFI' },
  { re: /\b(liquidit|imbalance|absorption|iceberg)\b/i, kinds: ['liquidity', 'imbalance', 'absorption', 'iceberg'], note: 'Liquidity flow' },
  { re: /\b(gamma|gex)\b/i, kinds: ['gex'], note: 'Gamma / GEX' },
  { re: /\b(news|notizie|calendar|calendario|macro)\b/i, kinds: ['news', 'calendar'], note: 'News / Calendar' },
  { re: /\b(on.?chain|whale|exchange\s*flow)\b/i, kinds: ['onchain'], note: 'On-chain' },
  { re: /\b(backtest|strateg|bot|quant)\b/i, kinds: ['backtest', 'bots', 'quantlab'], note: 'Bots / Quant' },
  { re: /\b(paper|trade|execution|position|ordini)\b/i, kinds: ['paper'], note: 'Paper trading' },
  { re: /\b(wallet|saldo|balance)\b/i, kinds: ['wallet'], note: 'Wallet' },
  { re: /\b(alert|allarm)\b/i, kinds: ['alerts'], note: 'Alerts' },
  { re: /\b(journal|diario)\b/i, kinds: ['journal'], note: 'Journal' },
  { re: /\b(watchlist|lista)\b/i, kinds: ['watchlist'], note: 'Watchlist' },
  { re: /\b(ops|health|status|feed)\b/i, kinds: ['ops'], note: 'Ops health' },
  { re: /\b(piano|piani|billing|abbonament|upgrade|pro)\b/i, kinds: ['plans'], note: 'Piani' },
  { re: /\b(learn|impar|glossary|corso)\b/i, kinds: ['learn'], note: 'Learn' },
  { re: /\b(live\s*tv|youtube|stream)\b/i, kinds: ['livetv'], note: 'Live TV' },
  { re: /\b(microstructure|micro)\b/i, kinds: ['micro'], note: 'Microstructure' },
  { re: /\b(battlefield|battle)\b/i, kinds: ['battlefield'], note: 'Battlefield' },
  { re: /\b(orderflow|heatmap)\b/i, kinds: ['orderflow'], note: 'Orderflow' },
  { re: /\b(cycle|ciclo|fld)\b/i, kinds: ['cycles'], note: 'Cycles' },
  { re: /\b(deep\s*trade|large\s*trade)\b/i, kinds: ['deeptrades', 'large'], note: 'Large / deep trades' },
  { re: /\b(chiavi|api\s*key|live\s*key)\b/i, kinds: ['livekeys'], note: 'Live keys' },
  { re: /\b(draw|disegn|tool)\b/i, kinds: ['draw'], note: 'Draw tools' },
  { re: /\b(3d|viz)\b/i, kinds: ['viz3d'], note: '3D' },
  { re: /\b(scanner|scan)\b/i, kinds: ['opscanner'], note: 'Scanner' },
  { re: /\b(futures|funding|oi)\b/i, kinds: ['futures'], note: 'Futures metrics' },
  { re: /\b(ai\s*desk|analisi\s*ai)\b/i, kinds: ['ai'], note: 'AI Analysis' },
]

/** Detect panels the agent should open for this query. */
export function resolvePanelIntent(userText: string): PanelIntent {
  const q = userText.trim()
  if (!q) return { kinds: [], note: '' }

  const found = new Map<WidgetKind, string>()
  for (const rule of RULES) {
    if (rule.re.test(q)) {
      for (const k of rule.kinds) {
        if (!found.has(k)) found.set(k, rule.note)
      }
    }
  }

  // "apri X" / "show X" / "open X" without matching rule → try title-ish tokens
  if (found.size === 0 && /\b(apri|mostra|open|show|porta|lancia)\b/i.test(q)) {
    const lower = q.toLowerCase()
    const hints: [RegExp, WidgetKind][] = [
      [/book/, 'book'],
      [/tape/, 'tape'],
      [/paper/, 'paper'],
      [/plan/, 'plans'],
      [/news/, 'news'],
      [/wallet/, 'wallet'],
    ]
    for (const [re, kind] of hints) {
      if (re.test(lower)) found.set(kind, kind)
    }
  }

  const kinds = [...found.keys()].slice(0, 4)
  const note = kinds.length
    ? `Apro: ${[...new Set(found.values())].slice(0, 3).join(', ')}`
    : ''
  return { kinds, note }
}

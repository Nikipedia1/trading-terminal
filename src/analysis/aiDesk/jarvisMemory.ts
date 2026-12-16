/**
 * Memoria locale stile JARVIS — facts, watchlist, avvisi.
 * Solo localStorage del browser; nessuna sincronizzazione server.
 */

const KEY = 'nacs-jarvis-memory-v1'

export interface JarvisAlert {
  id: number
  symbol: string
  condition: 'above' | 'below'
  price: number
}

export interface JarvisMemoryData {
  facts: Record<string, string>
  watchlist: string[]
  alerts: JarvisAlert[]
  nextAlertId: number
}

const EMPTY: JarvisMemoryData = {
  facts: {},
  watchlist: [],
  alerts: [],
  nextAlertId: 1,
}

function load(): JarvisMemoryData {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return { ...EMPTY, facts: {}, watchlist: [], alerts: [] }
    const d = JSON.parse(raw) as Partial<JarvisMemoryData>
    return {
      facts: d.facts && typeof d.facts === 'object' ? d.facts : {},
      watchlist: Array.isArray(d.watchlist) ? d.watchlist.map(String) : [],
      alerts: Array.isArray(d.alerts) ? (d.alerts as JarvisAlert[]) : [],
      nextAlertId: typeof d.nextAlertId === 'number' ? d.nextAlertId : 1,
    }
  } catch {
    return { ...EMPTY, facts: {}, watchlist: [], alerts: [] }
  }
}

function save(d: JarvisMemoryData) {
  try {
    localStorage.setItem(KEY, JSON.stringify(d))
  } catch {
    /* quota */
  }
}

export const jarvisMemory = {
  snapshot(): JarvisMemoryData {
    return load()
  },

  summary(): string {
    const d = load()
    const lines: string[] = []
    for (const [k, v] of Object.entries(d.facts)) lines.push(`- ${k}: ${v}`)
    if (d.watchlist.length) lines.push(`- watchlist: ${d.watchlist.join(', ')}`)
    if (d.alerts.length) {
      lines.push(
        `- avvisi: ${d.alerts.map((a) => `#${a.id} ${a.symbol} ${a.condition} ${a.price}`).join('; ')}`
      )
    }
    return lines.join('\n') || '(vuota)'
  },

  remember(key: string, value: string) {
    const d = load()
    d.facts[key.trim().slice(0, 60)] = String(value).slice(0, 300)
    save(d)
    return { saved: key.trim().slice(0, 60) }
  },

  forget(key: string) {
    const d = load()
    const found = key in d.facts
    delete d.facts[key]
    save(d)
    return { forgotten: found }
  },

  watch(action: 'add' | 'remove' | 'list', symbol?: string) {
    const d = load()
    if (action === 'list') return { watchlist: [...d.watchlist] }
    const s = (symbol || '').toUpperCase().trim()
    if (action === 'add' && s && !d.watchlist.includes(s)) {
      d.watchlist.push(s)
      save(d)
    } else if (action === 'remove' && s) {
      d.watchlist = d.watchlist.filter((x) => x !== s)
      save(d)
    }
    return { watchlist: [...d.watchlist] }
  },

  addAlert(symbol: string, condition: 'above' | 'below', price: number) {
    const d = load()
    const id = d.nextAlertId++
    d.alerts.push({ id, symbol: symbol.toUpperCase(), condition, price })
    save(d)
    return { alert_id: id }
  },

  listAlerts() {
    return load().alerts
  },

  deleteAlert(id: number) {
    const d = load()
    const n = d.alerts.length
    d.alerts = d.alerts.filter((a) => a.id !== id)
    save(d)
    return { deleted: d.alerts.length < n }
  },

  /** Controlla avvisi vs prezzo; rimuove quelli colpiti e restituisce messaggi. */
  checkAlerts(getPrice: (symbol: string) => number | null): string[] {
    const d = load()
    const hit: string[] = []
    const keep: JarvisAlert[] = []
    for (const a of d.alerts) {
      const p = getPrice(a.symbol)
      if (p == null || !Number.isFinite(p)) {
        keep.push(a)
        continue
      }
      const ok =
        a.condition === 'above' ? p >= a.price : p <= a.price
      if (ok) {
        hit.push(`🔔 AVVISO #${a.id}: ${a.symbol} ${a.condition} ${a.price} (ora ${p})`)
      } else {
        keep.push(a)
      }
    }
    if (hit.length) {
      d.alerts = keep
      save(d)
    }
    return hit
  },
}

/**
 * Terminale TV — multi-tile (1–9), catalogo esteso, embed in-panel.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { LiveTvChannel, LiveTvConfigFile, TileContent } from './types'

const CONFIG_URL = '/config/live-tv-channels.json'
const LS_KEY = 'nacs-livetv-yt-key'
const LS_N = 'nacs-livetv-tiles'
const LS_HUNT = 'nacs-livetv-hunt'
const LS_TOPICS = 'nacs-livetv-topics'
const LS_EVERY = 'nacs-livetv-every'
const LS_STEP = 'nacs-livetv-step'
const LS_QUOTA = 'nacs-livetv-quota'
const LOCAL_BRIDGE = 'http://127.0.0.1:8765'

const DEFAULT_TOPICS = [
  'trading live Nasdaq futures',
  'analisi mercati oggi',
  'S&P 500 live trading',
  'analisi DAX FTSE MIB',
  'Fed BCE ultime notizie',
  'order flow live',
]

const BUILTIN: LiveTvChannel[] = [
  { id: 'bloomberg', name: 'Bloomberg TV', channelId: 'UCIALMKvObZNtJ6AmdCLP7Lg', group: 'Mercati', key: 'bloomberg' },
  { id: 'cnbc', name: 'CNBC', channelId: 'UCvJJ_dzjViJCoI5-nFxaaQ', group: 'Mercati', key: 'cnbc' },
  { id: 'yahoo', name: 'Yahoo Finance', channelId: 'UCEAZeUIeJs0IjQiqTCdVSIg', group: 'Mercati', key: 'yahoo' },
  { id: 'sky', name: 'Sky TG24', channelId: 'UCz6E3lF72mb6uoJ-mOlNo2A', group: 'News', key: 'sky' },
  { id: 'skynews', name: 'Sky News', channelId: 'UCoMdktPbSTixAyN-l0bp7A', group: 'News', key: 'skynews' },
  { id: 'france24', name: 'France 24', channelId: 'UCQfwfsi5VrQ8yKZ-UWmAEFg', group: 'News', key: 'france24' },
  { id: 'dw', name: 'DW News', channelId: 'UCknLrEdhRCp1aegoMqRaCZg', group: 'News', key: 'dw' },
  { id: 'euronews', name: 'Euronews', channelId: 'UCSrZ3UV4jOidv8ppoVuvW9Q', group: 'News', key: 'euronews' },
  { id: 'aljazeera', name: 'Al Jazeera', channelId: 'UCNye-wNBqNL5ZzHSJj3l8Bg', group: 'News', key: 'aljazeera' },
  { id: 'bbc', name: 'BBC News', channelId: 'UC16niRr50-MSBwiO3YDb3RA', group: 'News', key: 'bbc' },
  { id: 'tradingview', name: 'TradingView', channelId: 'UCfO5LgwstbAiNkF3hq2O-ow', group: 'Trading', key: 'tradingview' },
  { id: 'tradertv', name: 'TraderTV Live', find: 'TraderTV Live stream', group: 'Trading', key: 'tradertv' },
  { id: 'warrior', name: 'Warrior Trading', find: 'Warrior Trading live', group: 'Trading', key: 'warrior' },
  { id: 'bearbull', name: 'Bear Bull Traders', find: 'Bear Bull Traders live', group: 'Trading', key: 'bearbull' },
  { id: 'ross', name: 'Ross Cameron', find: 'Ross Cameron live trading', group: 'Trading', key: 'ross' },
  { id: 'italiano', name: 'Trading italiano', find: 'trading live italiano', group: 'Trading', key: 'italiano' },
]

type SearchHit = { vid: string; n: string; by: string; live: boolean }

function ytSearchUrl(q: string, live: boolean) {
  return (
    'https://www.youtube.com/results?search_query=' +
    encodeURIComponent(q) +
    (live ? '&sp=EgJAAQ%253D%253D' : '')
  )
}

function openExternal(ch: LiveTvChannel) {
  if (ch.ext) {
    window.open(ch.ext, '_blank', 'noopener')
    return
  }
  if (ch.twitch) {
    window.open(`https://www.twitch.tv/${encodeURIComponent(ch.twitch)}`, '_blank', 'noopener')
    return
  }
  if (ch.videoId?.trim()) {
    window.open(
      `https://www.youtube.com/watch?v=${encodeURIComponent(ch.videoId.trim())}`,
      '_blank',
      'noopener'
    )
    return
  }
  if (ch.channelId?.trim()) {
    window.open(
      `https://www.youtube.com/channel/${encodeURIComponent(ch.channelId.trim())}/live`,
      '_blank',
      'noopener'
    )
    return
  }
  if (ch.find) {
    window.open(ytSearchUrl(ch.find, true), '_blank', 'noopener')
  }
}

function buildEmbedSrc(ch: LiveTvChannel, muted: boolean): string | null {
  const base = 'https://www.youtube-nocookie.com/embed'
  const o = new URLSearchParams({
    autoplay: '1',
    mute: muted ? '1' : '0',
    playsinline: '1',
    rel: '0',
    modestbranding: '1',
    controls: '1',
  })
  if (ch.twitch) {
    const parent =
      typeof window !== 'undefined' ? window.location.hostname : 'localhost'
    return `https://player.twitch.tv/?channel=${encodeURIComponent(ch.twitch)}&parent=${encodeURIComponent(parent)}&muted=${muted ? 'true' : 'false'}`
  }
  if (ch.videoId?.trim()) {
    return `${base}/${encodeURIComponent(ch.videoId.trim())}?${o}`
  }
  if (ch.channelId?.trim()) {
    o.set('channel', ch.channelId.trim())
    return `${base}/live_stream?${o}`
  }
  return null
}

function readLs<T>(k: string, d: T): T {
  try {
    const raw = localStorage.getItem(k)
    if (raw == null) return d
    return JSON.parse(raw) as T
  } catch {
    return d
  }
}

function writeLs(k: string, v: unknown) {
  try {
    localStorage.setItem(k, JSON.stringify(v))
  } catch {
    /* */
  }
}

function quotaState(): { d: string; n: number } {
  const d = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Los_Angeles',
  }).format(new Date())
  const q = readLs<{ d?: string; n?: number }>(LS_QUOTA, {})
  return q.d === d ? { d, n: q.n || 0 } : { d, n: 0 }
}

function bumpQuota() {
  const q = quotaState()
  const next = { d: q.d, n: q.n + 1 }
  writeLs(LS_QUOTA, next)
  return next
}

async function ytSearch(
  apiKey: string,
  query: string,
  live: boolean
): Promise<SearchHit[]> {
  const used = quotaState()
  if (used.n >= 95) throw new Error('limite giornaliero ricerche raggiunto')
  bumpQuota()
  const u = new URL('https://www.googleapis.com/youtube/v3/search')
  u.search = new URLSearchParams({
    part: 'snippet',
    type: 'video',
    maxResults: '10',
    q: query,
    key: apiKey,
    relevanceLanguage: 'it',
    ...(live ? { eventType: 'live' } : {}),
  }).toString()
  if (!live) {
    u.searchParams.set(
      'publishedAfter',
      new Date(Date.now() - 3 * 864e5).toISOString()
    )
  }
  const r = await fetch(u)
  const d = (await r.json()) as {
    items?: {
      id: { videoId: string }
      snippet: {
        title: string
        channelTitle: string
        liveBroadcastContent: string
      }
    }[]
    error?: { message?: string }
  }
  if (!r.ok) throw new Error(d.error?.message || String(r.status))
  return (
    d.items?.map((x) => ({
      vid: x.id.videoId,
      n: x.snippet.title,
      by: x.snippet.channelTitle,
      live: x.snippet.liveBroadcastContent === 'live',
    })) ?? []
  )
}

async function bridgeCmd(payload: Record<string, string>) {
  try {
    await fetch(`${LOCAL_BRIDGE}/cmd`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Terminale': '1',
      },
      body: JSON.stringify(payload),
    })
    return true
  } catch {
    return false
  }
}

export function LiveTvPanel() {
  const [channels, setChannels] = useState<LiveTvChannel[]>(BUILTIN)
  const [n, setN] = useState(() => {
    try {
      const v = Number(localStorage.getItem(LS_N))
      if (Number.isFinite(v) && v >= 1 && v <= 12) return Math.floor(v)
    } catch {
      /* */
    }
    return 4
  })
  const [tiles, setTiles] = useState<TileContent[]>(() => Array.from({ length: 12 }, () => null))
  const [sel, setSel] = useState(0)
  const [muted, setMuted] = useState(true)
  const [cmd, setCmd] = useState('')
  const [q, setQ] = useState('')
  const [onlyLive, setOnlyLive] = useState(true)
  const [apiKey, setApiKey] = useState(() => {
    try {
      return localStorage.getItem(LS_KEY) || ''
    } catch {
      return ''
    }
  })
  const [keyDraft, setKeyDraft] = useState('')
  const [results, setResults] = useState<SearchHit[]>([])
  const [feed, setFeed] = useState<SearchHit[]>([])
  const [status, setStatus] = useState('Terminale TV · video in embed')
  const [bridgeOk, setBridgeOk] = useState(false)

  const [hunting, setHunting] = useState(() => readLs(LS_HUNT, false))
  const [topicsText, setTopicsText] = useState(() =>
    readLs<string[]>(LS_TOPICS, DEFAULT_TOPICS).join('\n')
  )
  const [everyMin, setEveryMin] = useState(() => {
    const v = readLs(LS_EVERY, 15)
    return Math.max(10, Math.min(240, Number(v) || 15))
  })
  const [symbolBias, setSymbolBias] = useState('')

  const stepRef = useRef(readLs(LS_STEP, 0))
  const nextAtRef = useRef(0)
  const busyRef = useRef(false)
  const tilesRef = useRef(tiles)
  const nRef = useRef(n)
  const apiKeyRef = useRef(apiKey)
  const huntingRef = useRef(hunting)
  const everyRef = useRef(everyMin)
  const topicsRef = useRef(topicsText)
  const symbolRef = useRef(symbolBias)

  tilesRef.current = tiles
  nRef.current = n
  apiKeyRef.current = apiKey
  huntingRef.current = hunting
  everyRef.current = everyMin
  topicsRef.current = topicsText
  symbolRef.current = symbolBias

  useEffect(() => {
    const ac = new AbortController()
    void (async () => {
      try {
        const res = await fetch(CONFIG_URL, {
          signal: ac.signal,
          headers: { Accept: 'application/json' },
          cache: 'no-cache',
        })
        if (!res.ok) return
        const data = (await res.json()) as LiveTvConfigFile
        const list = Array.isArray(data.channels)
          ? data.channels.filter((c) => c?.id && c?.name)
          : []
        if (list.length) {
          setChannels((prev) => {
            const ids = new Set(list.map((c) => c.id))
            return [...list, ...prev.filter((p) => !ids.has(p.id))]
          })
          const def = data.defaultChannelId
          const first = def ? list.find((c) => c.id === def) : list[0]
          if (first) {
            setTiles((t) => {
              const next = [...t]
              if (!next[0]) next[0] = first
              return next
            })
          }
        }
      } catch {
        /* */
      }
    })()
    return () => ac.abort()
  }, [])

  useEffect(() => {
    try {
      localStorage.setItem(LS_N, String(n))
    } catch {
      /* */
    }
    setTiles((prev) => {
      const next = [...prev]
      while (next.length < Math.max(n, 12)) next.push(null)
      return next
    })
  }, [n])

  useEffect(() => {
    writeLs(LS_HUNT, hunting)
  }, [hunting])

  useEffect(() => {
    writeLs(LS_EVERY, everyMin)
  }, [everyMin])

  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        await fetch(`${LOCAL_BRIDGE}/`, { method: 'GET', mode: 'no-cors' })
        if (!cancelled) setBridgeOk(true)
      } catch {
        if (!cancelled) setBridgeOk(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  const groups = useMemo(() => {
    const m = new Map<string, LiveTvChannel[]>()
    for (const c of channels) {
      const g = c.group || 'Canali'
      if (!m.has(g)) m.set(g, [])
      m.get(g)!.push(c)
    }
    return [...m.entries()]
  }, [channels])

  const play = useCallback(
    async (ch: LiveTvChannel, slot = sel) => {
      if (ch.videoId || ch.channelId || ch.twitch) {
        setTiles((prev) => {
          const next = [...prev]
          next[slot] = ch
          return next
        })
        setStatus(`▶ ${ch.name} · riquadro ${slot + 1}`)
        return
      }

      if (ch.find) {
        setQ(ch.find)
        const key = apiKeyRef.current.trim()
        if (!key) {
          setStatus(`API key per aprire «${ch.name}» nel terminale`)
          return
        }
        setStatus(`Cerco live: ${ch.find}…`)
        try {
          const list = await ytSearch(key, ch.find, true)
          setResults(list)
          setFeed((prev) => {
            const seen = new Set(prev.map((v) => v.vid))
            return list.filter((v) => !seen.has(v.vid)).concat(prev).slice(0, 12)
          })
          const hit = list.find((x) => x.live) || list[0]
          if (hit) {
            setTiles((prev) => {
              const next = [...prev]
              next[slot] = {
                id: hit.vid,
                name: hit.n,
                videoId: hit.vid,
                group: ch.group,
              }
              return next
            })
            setStatus(`▶ ${hit.n.slice(0, 48)}`)
          } else {
            setStatus('Nessuna diretta — prova un altro canale')
          }
        } catch (e) {
          setStatus(e instanceof Error ? e.message : 'Ricerca fallita')
        }
        return
      }

      if (ch.ext) setStatus('Usa Apri ↗ per link esterni')
    },
    [sel]
  )

  const runHunt = useCallback(async () => {
    if (!huntingRef.current || busyRef.current) return
    const key = apiKeyRef.current.trim()
    if (!key) {
      setStatus('Auto: inserisci YouTube API key')
      return
    }
    if (Date.now() < nextAtRef.current) return
    if (quotaState().n >= 80) {
      setStatus('Auto: limite 80 ricerche/giorno')
      return
    }

    busyRef.current = true
    nextAtRef.current = Date.now() + everyRef.current * 60_000

    const topics = topicsRef.current
      .split('\n')
      .map((x) => x.trim())
      .filter(Boolean)
    const list = topics.length ? topics : DEFAULT_TOPICS
    const step = stepRef.current
    const live = step % 2 === 0
    const bias = symbolRef.current.trim()
    const topic = bias
      ? `${bias} trading`
      : list[Math.floor(step / 2) % list.length]!
    stepRef.current = step + 1
    writeLs(LS_STEP, stepRef.current)

    setStatus(`Auto: ${topic}${live ? ' · LIVE' : ''}…`)
    try {
      const found = await ytSearch(key, topic, live)
      setFeed((prev) => {
        const seen = new Set(prev.map((v) => v.vid))
        return found.filter((v) => !seen.has(v.vid)).concat(prev).slice(0, 12)
      })
      setResults(found)

      const liveHit = found.find((x) => x.live)
      const slot = Math.max(0, nRef.current - 1)
      if (liveHit) {
        const already = tilesRef.current.some((t) => t?.videoId === liveHit.vid)
        if (!already) {
          setTiles((t) => {
            const next = [...t]
            next[slot] = {
              id: liveHit.vid,
              name: liveHit.n,
              videoId: liveHit.vid,
            }
            return next
          })
          setStatus(`Auto ▶ ${liveHit.n.slice(0, 40)}`)
        } else {
          setStatus(`Auto: ${found.length} hit`)
        }
      } else {
        setStatus(
          found.length
            ? `Auto: ${found.length} risultati (clic a destra per embed)`
            : `Auto: nessun risultato · ${topic}`
        )
      }
    } catch (e) {
      setStatus(e instanceof Error ? `Auto: ${e.message}` : 'Auto fallita')
    } finally {
      busyRef.current = false
    }
  }, [])

  useEffect(() => {
    if (!hunting) return
    void runHunt()
    const id = window.setInterval(() => void runHunt(), 5000)
    return () => window.clearInterval(id)
  }, [hunting, runHunt])

  const runCommand = useCallback(
    async (text: string) => {
      const s = text.trim()
      if (!s) return
      const low = s.toLowerCase()
      void bridgeCmd({ cmd: s })

      if (low.startsWith('symbol ') || low.startsWith('simbolo ')) {
        const sym = s.replace(/^(symbol|simbolo)\s+/i, '').trim()
        setSymbolBias(sym)
        nextAtRef.current = 0
        setStatus(`Bias: ${sym}`)
        void runHunt()
        return
      }

      const byKey = channels.find(
        (c) => c.key === low || c.name.toLowerCase() === low || c.id === low
      )
      if (byKey) {
        void play(byKey)
        return
      }
      const live = /^live\s+/i.test(s)
      const q2 = s.replace(/^(live|video)\s+/i, '')
      setQ(q2)
      const key = apiKeyRef.current.trim()
      if (!key) {
        setStatus('API key richiesta per video nel terminale')
        return
      }
      setStatus(live ? `Dirette: ${q2}` : `Video: ${q2}`)
      try {
        const list = await ytSearch(key, live ? q2 + ' trading' : q2, live)
        setResults(list)
        setFeed((prev) => {
          const seen = new Set(prev.map((v) => v.vid))
          return list.filter((v) => !seen.has(v.vid)).concat(prev).slice(0, 12)
        })
        const hit = list.find((x) => x.live) || list[0]
        if (hit) {
          void play({ id: hit.vid, name: hit.n, videoId: hit.vid }, sel)
        } else {
          setStatus('Nessun risultato embeddabile')
        }
      } catch (e) {
        setStatus(e instanceof Error ? e.message : 'Ricerca fallita')
      }
    },
    [channels, play, runHunt, sel]
  )

  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      const d = e.data as { symbol?: string; cmd?: string } | null
      if (!d || typeof d !== 'object') return
      if (typeof d.symbol === 'string' && d.symbol.trim()) {
        setSymbolBias(d.symbol.trim().slice(0, 40))
        nextAtRef.current = 0
        void runHunt()
      }
      if (typeof d.cmd === 'string') void runCommand(d.cmd)
    }
    window.addEventListener('message', onMsg)
    return () => window.removeEventListener('message', onMsg)
  }, [runHunt, runCommand])

  const searchApi = useCallback(async () => {
    const query = q.trim()
    if (!query) return
    if (!apiKey) {
      setStatus('Inserisci YouTube API key per embed nel terminale')
      return
    }
    setStatus('Cerco…')
    try {
      const list = await ytSearch(apiKey, query, onlyLive)
      setResults(list)
      setFeed((prev) => {
        const seen = new Set(prev.map((v) => v.vid))
        return list.filter((v) => !seen.has(v.vid)).concat(prev).slice(0, 12)
      })
      setStatus(list.length ? `${list.length} risultati · clic per embed` : 'Nessun risultato')
      if (list[0]) {
        void play({ id: list[0].vid, name: list[0].n, videoId: list[0].vid }, sel)
      }
    } catch (e) {
      setStatus(e instanceof Error ? e.message : 'Ricerca fallita')
    }
  }, [q, apiKey, onlyLive, play, sel])

  const saveKey = () => {
    const k = keyDraft.trim()
    setApiKey(k)
    try {
      localStorage.setItem(LS_KEY, k)
    } catch {
      /* */
    }
    setStatus(k ? 'API key salvata' : 'API key rimossa')
    nextAtRef.current = 0
  }

  const saveTopics = () => {
    const list = topicsText
      .split('\n')
      .map((x) => x.trim())
      .filter(Boolean)
    writeLs(LS_TOPICS, list.length ? list : DEFAULT_TOPICS)
    setStatus(`Topics salvati (${list.length || DEFAULT_TOPICS.length})`)
    nextAtRef.current = 0
  }

  const gridStyle = useMemo(() => {
    if (n <= 1) return { gridTemplateColumns: '1fr', gridTemplateRows: '1fr' }
    if (n === 2) return { gridTemplateColumns: '1fr 1fr', gridTemplateRows: '1fr' }
    if (n === 3) return { gridTemplateColumns: '1fr 1fr 1fr', gridTemplateRows: '1fr' }
    if (n === 4) return { gridTemplateColumns: '1fr 1fr', gridTemplateRows: '1fr 1fr' }
    if (n === 6) return { gridTemplateColumns: '1fr 1fr 1fr', gridTemplateRows: '1fr 1fr' }
    return { gridTemplateColumns: '1fr 1fr 1fr', gridTemplateRows: '1fr 1fr 1fr' }
  }, [n])

  const quota = quotaState()

  return (
    <div className="flex flex-col h-full min-h-0 bg-[#090c10] text-[#d6dee8] text-[11px]">
      <div className="flex flex-wrap items-center gap-1.5 px-2 py-1.5 border-b border-[#222b36] shrink-0">
        <span className="text-[#ffb000] font-bold tracking-[0.12em] text-[10px]">TERMINALE TV</span>
        <input
          value={cmd}
          onChange={(e) => setCmd(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              void runCommand(cmd)
              setCmd('')
            }
          }}
          placeholder="bloomberg · live nasdaq · warrior"
          className="flex-1 min-w-[80px] bg-[#11161d] border border-[#222b36] rounded px-2 py-1 font-mono text-[11px] outline-none focus:border-[#ffb000]"
        />
        {[1, 2, 3, 4, 6, 9].map((v) => (
          <button
            key={v}
            type="button"
            onClick={() => setN(v)}
            className={`px-2 py-0.5 rounded border ${
              n === v ? 'border-[#ffb000] text-[#ffb000]' : 'border-[#222b36] text-[#7d8b9c]'
            }`}
            title={`${v} riquadri`}
          >
            {v}
          </button>
        ))}
        <button
          type="button"
          onClick={() => setMuted((m) => !m)}
          className="px-2 py-0.5 rounded border border-[#222b36] text-[#7d8b9c]"
        >
          {muted ? 'Mute' : 'Audio'}
        </button>
        <button
          type="button"
          onClick={() => {
            setHunting((h) => !h)
            nextAtRef.current = 0
          }}
          className={`px-2 py-0.5 rounded border font-semibold ${
            hunting
              ? 'border-[#0ecb81]/60 text-[#0ecb81] bg-[#0ecb81]/10'
              : 'border-[#222b36] text-[#7d8b9c]'
          }`}
        >
          Auto {hunting ? 'ON' : 'OFF'}
        </button>
        <span className="text-[9px] text-[#7d8b9c] ml-auto truncate max-w-[12rem]" title={status}>
          {bridgeOk ? '●' : '○'} {status}
        </span>
      </div>

      <div className="flex-1 min-h-0 flex">
        <aside className="w-[128px] shrink-0 overflow-y-auto border-r border-[#222b36] bg-[#11161d] p-1.5">
          {groups.map(([g, list]) => (
            <div key={g} className="mb-2">
              <div className="text-[9px] uppercase tracking-wider text-[#7d8b9c] mb-1">{g}</div>
              {list.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => void play(c)}
                  className="block w-full text-left px-1.5 py-1 rounded text-[10px] hover:bg-[#1a222d] truncate"
                >
                  {c.name}
                </button>
              ))}
            </div>
          ))}
        </aside>

        <div className="flex-1 min-w-0 min-h-0 grid gap-0.5 p-0.5 bg-black" style={gridStyle}>
          {Array.from({ length: n }, (_, i) => {
            const ch = tiles[i]
            const src = ch ? buildEmbedSrc(ch, muted) : null
            return (
              <div
                key={i}
                onClick={() => setSel(i)}
                className={`relative flex flex-col min-h-0 border ${
                  sel === i ? 'border-[#ffb000]' : 'border-[#222b36]'
                }`}
              >
                <div className="flex items-center gap-1 px-1.5 py-0.5 bg-[#11161d] text-[10px] shrink-0">
                  <span className="text-[#7d8b9c]">{i + 1}</span>
                  <span className="truncate flex-1">{ch?.name ?? 'libero'}</span>
                  {ch && (
                    <button
                      type="button"
                      className="text-[#ff4d4f] px-1"
                      onClick={(e) => {
                        e.stopPropagation()
                        setTiles((t) => {
                          const n2 = [...t]
                          n2[i] = null
                          return n2
                        })
                      }}
                    >
                      ×
                    </button>
                  )}
                </div>
                <div className="flex-1 min-h-0 relative bg-black">
                  {src ? (
                    <>
                      <iframe
                        key={`${i}-${ch?.id}-${muted}`}
                        title={ch?.name ?? `t${i}`}
                        src={src}
                        className="absolute inset-0 w-full h-full border-0 bg-black"
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen"
                        allowFullScreen
                        referrerPolicy="strict-origin-when-cross-origin"
                      />
                      {ch && (
                        <button
                          type="button"
                          className="absolute bottom-1 right-1 z-10 text-[9px] px-1.5 py-0.5 rounded bg-black/80 border border-[#333] text-[#ffb000]"
                          title="Solo se embed vuoto"
                          onClick={(e) => {
                            e.stopPropagation()
                            openExternal(ch)
                          }}
                        >
                          Apri ↗
                        </button>
                      )}
                    </>
                  ) : (
                    <button
                      type="button"
                      className="absolute inset-0 flex items-center justify-center text-[#7d8b9c] text-[10px]"
                      onClick={() => setSel(i)}
                    >
                      Vuoto
                    </button>
                  )}
                </div>
              </div>
            )
          })}
        </div>

        <aside className="w-[168px] shrink-0 overflow-y-auto border-l border-[#222b36] bg-[#11161d] p-1.5 flex flex-col gap-1.5">
          <div className="text-[9px] uppercase tracking-wider text-[#7d8b9c]">Ricerca</div>
          <p className="text-[9px] text-[#7d8b9c]">
            Quota {quota.n}/80 · {everyMin} min
          </p>
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void searchApi()
            }}
            className="w-full bg-[#090c10] border border-[#222b36] rounded px-1.5 py-1 text-[10px]"
            placeholder="cerca e apri qui…"
          />
          <div className="flex gap-1">
            <button
              type="button"
              onClick={() => void searchApi()}
              className="flex-1 border border-[#222b36] rounded py-0.5 hover:border-[#ffb000]"
            >
              Cerca
            </button>
            <button
              type="button"
              onClick={() => setOnlyLive((v) => !v)}
              className={`px-1.5 rounded border ${
                onlyLive ? 'border-[#ff4d4f] text-[#ff4d4f]' : 'border-[#222b36]'
              }`}
            >
              LIVE
            </button>
          </div>

          <div className="flex flex-col gap-0.5 max-h-36 overflow-y-auto">
            {(feed.length ? feed : results).map((v) => (
              <button
                key={v.vid}
                type="button"
                onClick={() => void play({ id: v.vid, name: v.n, videoId: v.vid }, sel)}
                className="text-left text-[9px] px-1 py-0.5 rounded hover:bg-[#1a222d] truncate"
                title={v.n}
              >
                {v.live ? '● ' : ''}
                {v.n}
              </button>
            ))}
          </div>

          <div className="text-[9px] uppercase tracking-wider text-[#7d8b9c] mt-1">Auto</div>
          <textarea
            value={topicsText}
            onChange={(e) => setTopicsText(e.target.value)}
            rows={3}
            className="w-full bg-[#090c10] border border-[#222b36] rounded px-1.5 py-1 text-[10px] font-mono"
          />
          <div className="flex gap-1">
            <button type="button" onClick={saveTopics} className="flex-1 border border-[#222b36] rounded py-0.5">
              Topics
            </button>
            <button
              type="button"
              onClick={() => {
                nextAtRef.current = 0
                void runHunt()
              }}
              className="flex-1 border border-[#222b36] rounded py-0.5 text-[#0ecb81]"
            >
              Ora
            </button>
          </div>

          <div className="mt-auto border-t border-[#222b36] pt-1.5">
            <div className="text-[9px] text-[#7d8b9c] mb-0.5">YouTube API key</div>
            <input
              type="password"
              value={keyDraft || apiKey}
              onChange={(e) => setKeyDraft(e.target.value)}
              className="w-full bg-[#090c10] border border-[#222b36] rounded px-1.5 py-1 text-[10px] mb-1"
              placeholder="per ricerca + trading live"
            />
            <button type="button" onClick={saveKey} className="w-full border border-[#222b36] rounded py-0.5">
              Salva key
            </button>
          </div>
        </aside>
      </div>
    </div>
  )
}

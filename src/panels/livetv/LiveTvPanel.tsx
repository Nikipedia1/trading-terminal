/**
 * Terminale TV — multi-tile live desk (YouTube / Twitch).
 * Inspired by local Terminale TV panel; runs inside the trading terminal.
 * Optional bridge: POST to http://127.0.0.1:8765/cmd when local avvia.py is running.
 */

import { useCallback, useEffect, useMemo, useState } from 'react'
import type { LiveTvChannel, LiveTvConfigFile, TileContent } from './types'

const CONFIG_URL = '/config/live-tv-channels.json'
const LS_KEY = 'nacs-livetv-yt-key'
const LS_N = 'nacs-livetv-tiles'
const LOCAL_BRIDGE = 'http://127.0.0.1:8765'

const BUILTIN: LiveTvChannel[] = [
  {
    id: 'bloomberg',
    name: 'Bloomberg TV',
    channelId: 'UCIALMKvObZNtJ6AmdCLP7Lg',
    group: 'Mercati',
    key: 'bloomberg',
  },
  {
    id: 'yahoo',
    name: 'Yahoo Finance',
    channelId: 'UCEAZeUIeJs0IjQiqTCdVSIg',
    group: 'Mercati',
    key: 'yahoo',
  },
  {
    id: 'sky',
    name: 'Sky TG24',
    channelId: 'UCz6E3lF72mb6uoJ-mOlNo2A',
    group: 'News',
    key: 'sky',
  },
  {
    id: 'tradertv',
    name: 'TraderTV Live',
    find: 'TraderTV Live',
    group: 'Trading',
    key: 'tradertv',
  },
  {
    id: 'warrior',
    name: 'Warrior Trading',
    find: 'Warrior Trading live',
    group: 'Trading',
    key: 'warrior',
  },
]

function buildEmbedSrc(ch: LiveTvChannel, muted: boolean): string | null {
  const o = `autoplay=1&mute=${muted ? 1 : 0}&playsinline=1&rel=0`
  if (ch.twitch) {
    const parent =
      typeof window !== 'undefined' ? window.location.hostname : 'localhost'
    return `https://player.twitch.tv/?channel=${encodeURIComponent(ch.twitch)}&parent=${parent}&muted=${muted}`
  }
  if (ch.videoId?.trim()) {
    return `https://www.youtube.com/embed/${encodeURIComponent(ch.videoId.trim())}?${o}`
  }
  if (ch.channelId?.trim()) {
    return `https://www.youtube.com/embed/live_stream?channel=${encodeURIComponent(ch.channelId.trim())}&${o}`
  }
  return null
}

function parseUrl(url: string): Partial<LiveTvChannel> | null {
  let m: RegExpMatchArray | null
  if ((m = url.match(/(?:youtu\.be\/|[?&]v=|\/live\/|\/embed\/|\/shorts\/)([\w-]{11})/))) {
    return { videoId: m[1] }
  }
  if ((m = url.match(/(UC[\w-]{22})/))) return { channelId: m[1] }
  if ((m = url.match(/twitch\.tv\/(\w+)/i))) return { twitch: m[1] }
  return null
}

function ytSearchUrl(q: string, live: boolean) {
  return (
    'https://www.youtube.com/results?search_query=' +
    encodeURIComponent(q) +
    (live ? '&sp=EgJAAQ%253D%253D' : '')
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
      return v === 1 || v === 2 || v === 4 ? v : 2
    } catch {
      return 2
    }
  })
  const [tiles, setTiles] = useState<TileContent[]>(() => [null, null, null, null])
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
  const [results, setResults] = useState<
    { vid: string; n: string; by: string; live: boolean }[]
  >([])
  const [status, setStatus] = useState('Terminale TV pronto')
  const [bridgeOk, setBridgeOk] = useState(false)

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
        /* keep builtin */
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
  }, [n])

  // Probe local Terminale TV bridge
  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        const r = await fetch(`${LOCAL_BRIDGE}/`, { method: 'GET', mode: 'no-cors' })
        void r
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

  const play = useCallback((ch: LiveTvChannel, slot = sel) => {
    if (ch.ext) {
      window.open(ch.ext, '_blank', 'noopener')
      return
    }
    if (ch.find && !ch.channelId && !ch.videoId && !ch.twitch) {
      setQ(ch.find)
      setStatus(`Cerca live: ${ch.find}`)
      window.open(ytSearchUrl(ch.find, true), '_blank', 'noopener')
      return
    }
    setTiles((prev) => {
      const next = [...prev]
      next[slot] = ch
      return next
    })
    setStatus(`▶ ${ch.name} · riquadro ${slot + 1}`)
  }, [sel])

  const runCommand = useCallback(
    async (text: string) => {
      const s = text.trim()
      if (!s) return
      const low = s.toLowerCase()

      // Forward to local avvia.py if present
      void bridgeCmd(
        low.startsWith('live ') || low.startsWith('video ')
          ? { cmd: s }
          : { cmd: s }
      )

      const byKey = channels.find(
        (c) => c.key === low || c.name.toLowerCase() === low || c.id === low
      )
      if (byKey) {
        play(byKey)
        return
      }
      const live = /^live\s+/i.test(s)
      const q2 = s.replace(/^(live|video)\s+/i, '')
      setQ(q2)
      setStatus(live ? `Dirette: ${q2}` : `Video: ${q2}`)
      window.open(ytSearchUrl(live ? q2 + ' trading' : q2, live), '_blank', 'noopener')
    },
    [channels, play]
  )

  const searchApi = useCallback(async () => {
    const query = q.trim()
    if (!query) return
    if (!apiKey) {
      window.open(ytSearchUrl(query, onlyLive), '_blank', 'noopener')
      setStatus('Senza API key → YouTube in nuova scheda')
      return
    }
    setStatus('Cerco…')
    try {
      const u = new URL('https://www.googleapis.com/youtube/v3/search')
      u.search = new URLSearchParams({
        part: 'snippet',
        type: 'video',
        maxResults: '8',
        q: query,
        key: apiKey,
        relevanceLanguage: 'it',
        ...(onlyLive ? { eventType: 'live' } : {}),
      }).toString()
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
      const list =
        d.items?.map((x) => ({
          vid: x.id.videoId,
          n: x.snippet.title,
          by: x.snippet.channelTitle,
          live: x.snippet.liveBroadcastContent === 'live',
        })) ?? []
      setResults(list)
      setStatus(list.length ? `${list.length} risultati` : 'Nessun risultato')
      if (list[0] && onlyLive) {
        play(
          {
            id: list[0].vid,
            name: list[0].n,
            videoId: list[0].vid,
          },
          sel
        )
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
  }

  const gridStyle = useMemo(() => {
    if (n === 1) return { gridTemplateColumns: '1fr', gridTemplateRows: '1fr' }
    if (n === 2) return { gridTemplateColumns: '1fr 1fr', gridTemplateRows: '1fr' }
    return { gridTemplateColumns: '1fr 1fr', gridTemplateRows: '1fr 1fr' }
  }, [n])

  return (
    <div className="flex flex-col h-full min-h-0 bg-[#090c10] text-[#d6dee8] text-[11px]">
      {/* Header */}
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
          placeholder="sky · bloomberg · live nasdaq · /"
          className="flex-1 min-w-[120px] bg-[#11161d] border border-[#222b36] rounded px-2 py-1 font-mono text-[11px] text-[#d6dee8] outline-none focus:border-[#ffb000]"
          aria-label="Comando TV"
        />
        {[1, 2, 4].map((v) => (
          <button
            key={v}
            type="button"
            onClick={() => setN(v)}
            className={`px-2 py-0.5 rounded border ${
              n === v
                ? 'border-[#ffb000] text-[#ffb000]'
                : 'border-[#222b36] text-[#7d8b9c]'
            }`}
          >
            {v}
          </button>
        ))}
        <button
          type="button"
          onClick={() => setMuted((m) => !m)}
          className="px-2 py-0.5 rounded border border-[#222b36] text-[#7d8b9c] hover:text-[#ffb000]"
        >
          {muted ? 'Mute' : 'Audio'}
        </button>
        <span className="text-[9px] text-[#7d8b9c] ml-auto truncate max-w-[10rem]" title={status}>
          {bridgeOk ? '● bridge' : '○'} {status}
        </span>
      </div>

      <div className="flex-1 min-h-0 flex">
        {/* Channels */}
        <aside className="w-[132px] shrink-0 overflow-y-auto border-r border-[#222b36] bg-[#11161d] p-1.5">
          {groups.map(([g, list]) => (
            <div key={g} className="mb-2">
              <div className="text-[9px] uppercase tracking-wider text-[#7d8b9c] mb-1 px-0.5">{g}</div>
              {list.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => play(c)}
                  className="block w-full text-left px-1.5 py-1 rounded text-[10px] text-[#d6dee8] hover:bg-[#1a222d] truncate"
                  title={c.name}
                >
                  {c.name}
                </button>
              ))}
            </div>
          ))}
        </aside>

        {/* Grid */}
        <div className="flex-1 min-w-0 min-h-0 grid gap-0.5 p-0.5 bg-[#000]" style={gridStyle}>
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
                    <iframe
                      key={`${i}-${ch?.id}-${muted}`}
                      title={ch?.name ?? `tile-${i}`}
                      src={src}
                      className="absolute inset-0 w-full h-full border-0"
                      allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
                      allowFullScreen
                      referrerPolicy="strict-origin-when-cross-origin"
                    />
                  ) : (
                    <button
                      type="button"
                      className="absolute inset-0 flex items-center justify-center text-[#7d8b9c] text-[10px] px-2 text-center"
                      onClick={() => setSel(i)}
                    >
                      Seleziona riquadro, poi un canale
                    </button>
                  )}
                </div>
              </div>
            )
          })}
        </div>

        {/* Search side */}
        <aside className="w-[150px] shrink-0 overflow-y-auto border-l border-[#222b36] bg-[#11161d] p-1.5 flex flex-col gap-1.5">
          <div className="text-[9px] uppercase tracking-wider text-[#7d8b9c]">Ricerca</div>
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void searchApi()
            }}
            placeholder="analisi DAX…"
            className="w-full bg-[#090c10] border border-[#222b36] rounded px-1.5 py-1 text-[10px]"
          />
          <div className="flex gap-1">
            <button
              type="button"
              onClick={() => void searchApi()}
              className="flex-1 border border-[#222b36] rounded py-0.5 hover:border-[#ffb000] hover:text-[#ffb000]"
            >
              Cerca
            </button>
            <button
              type="button"
              onClick={() => setOnlyLive((v) => !v)}
              className={`px-1.5 rounded border ${
                onlyLive ? 'border-[#ff4d4f] text-[#ff4d4f]' : 'border-[#222b36] text-[#7d8b9c]'
              }`}
            >
              LIVE
            </button>
          </div>
          <div className="flex flex-col gap-0.5 max-h-28 overflow-y-auto">
            {results.map((v) => (
              <button
                key={v.vid}
                type="button"
                onClick={() =>
                  play({ id: v.vid, name: v.n, videoId: v.vid }, sel)
                }
                className="text-left text-[9px] px-1 py-0.5 rounded hover:bg-[#1a222d] truncate"
                title={v.n}
              >
                {v.live ? '● ' : ''}{v.n}
              </button>
            ))}
          </div>
          <div className="mt-auto border-t border-[#222b36] pt-1.5">
            <div className="text-[9px] text-[#7d8b9c] mb-0.5">YouTube API key</div>
            <input
              type="password"
              value={keyDraft || apiKey}
              onChange={(e) => setKeyDraft(e.target.value)}
              placeholder="opzionale"
              className="w-full bg-[#090c10] border border-[#222b36] rounded px-1.5 py-1 text-[10px] mb-1"
            />
            <button
              type="button"
              onClick={saveKey}
              className="w-full border border-[#222b36] rounded py-0.5 hover:border-[#ffb000]"
            >
              Salva
            </button>
            <p className="text-[8px] text-[#7d8b9c] mt-1 leading-snug">
              Bridge locale: avvia.py su :8765 · invia simboli/cmd al pannello desktop.
            </p>
          </div>
        </aside>
      </div>
    </div>
  )
}

/**
 * JARVIS · NACS Labs — left rail (voce + ricerca web free + orb 3D).
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useChatRailStore } from '@/stores/chatRailStore'
import { useMarketStore } from '@/stores/marketStore'
import { useLayoutStore, WIDGET_META } from '@/stores/layoutStore'
import {
  AI_MODES,
  type AiMode,
} from '@/analysis/aiDesk/chatEngine'
import {
  loadAiSettings,
  type AiApiSettings,
} from '@/analysis/aiDesk/aiApi'
import {
  runJarvisAgent,
  jarvisWelcome,
  pollJarvisAlerts,
} from '@/analysis/aiDesk/jarvisAgent'
import {
  createRecognizer,
  speakText,
  stopSpeaking,
  speechSupported,
  ensureMicPermission,
  sttPlatformHint,
} from '@/analysis/aiDesk/jarvisVoice'
import { JarvisOrb3D, type OrbState } from '@/ui/JarvisOrb3D'
import { JarvisScene3D, JarvisSceneToolbar, type JarvisSceneMode } from '@/ui/JarvisScene3D'
import type { WidgetKind } from '@/types'

interface Msg {
  id: number
  role: 'user' | 'ai' | 'sys' | 'agent'
  text: string
}

let seq = 0

function focusDeskPanel(id: string) {
  const el =
    document.querySelector(`[data-panel-id="${id}"]`) ||
    document.getElementById(id)
  if (el && 'scrollIntoView' in el) {
    ;(el as HTMLElement).scrollIntoView({
      behavior: 'smooth',
      block: 'nearest',
      inline: 'nearest',
    })
    ;(el as HTMLElement).classList.add('ring-1', 'ring-[#E879F9]/70')
    window.setTimeout(() => {
      ;(el as HTMLElement).classList.remove('ring-1', 'ring-[#E879F9]/70')
    }, 1400)
  }
}

export function TradingChatRail() {
  const open = useChatRailStore((s) => s.open)
  const width = useChatRailStore((s) => s.width)
  const setOpen = useChatRailStore((s) => s.setOpen)
  const setWidth = useChatRailStore((s) => s.setWidth)
  const toggle = useChatRailStore((s) => s.toggle)

  const symbol = useMarketStore((s) => s.symbol)
  const interval = useMarketStore((s) => s.interval)
  const candles = useMarketStore((s) => s.candles)
  const orderBook = useMarketStore((s) => s.orderBook)
  const trades = useMarketStore((s) => s.trades)
  const ticker = useMarketStore((s) => s.ticker)

  const panels = useLayoutStore((s) => s.panels)
  const widgets = useLayoutStore((s) => s.widgets)
  const primaryPanelId = useLayoutStore((s) => s.primaryPanelId)
  const setPrimaryPanel = useLayoutStore((s) => s.setPrimaryPanel)
  const addWidget = useLayoutStore((s) => s.addWidget)

  const [mode, setMode] = useState<AiMode>('smc')
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [listening, setListening] = useState(false)
  const [sceneMode, setSceneMode] = useState<JarvisSceneMode>('orb')
  const [showScene, setShowScene] = useState(true)
  const [voiceOut, setVoiceOut] = useState(true)
  const [voiceErr, setVoiceErr] = useState<string | null>(null)
  const voiceCap = useMemo(() => speechSupported(), [])
  const recRef = useRef<ReturnType<typeof createRecognizer>>(null)
  const [panelMenu, setPanelMenu] = useState<'open' | 'add' | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [msgs, setMsgs] = useState<Msg[]>(() => [
    { id: ++seq, role: 'agent', text: 'JARVIS · NACS Labs in avvio…' },
  ])
  const [api] = useState<AiApiSettings>(() =>
    typeof window !== 'undefined' ? loadAiSettings() : ({} as AiApiSettings)
  )

  const scrollRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const dragRef = useRef<{ startX: number; startW: number } | null>(null)

  const openItems = useMemo(() => {
    const charts = panels.map((p) => ({
      id: p.id,
      label: `Chart ${p.symbol} · ${p.interval}`,
      kind: 'chart' as const,
    }))
    const w = widgets.map((x) => ({
      id: x.id,
      label: x.title || WIDGET_META[x.kind]?.title || x.kind,
      kind: x.kind as string,
    }))
    return [...charts, ...w]
  }, [panels, widgets])

  const catalog = useMemo(() => {
    const openKinds = new Set(widgets.map((w) => w.kind))
    return (Object.keys(WIDGET_META) as WidgetKind[])
      .map((kind) => ({
        kind,
        title: WIDGET_META[kind].title,
        alreadyOpen: openKinds.has(kind),
      }))
      .sort((a, b) => a.title.localeCompare(b.title))
  }, [widgets])

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight })
  }, [msgs, open])

  useEffect(() => {
    if (open) window.setTimeout(() => inputRef.current?.focus(), 80)
  }, [open])

  useEffect(() => {
    setMsgs((m) => {
      if (m.length === 1 && m[0]?.role === 'agent') {
        return [{ id: m[0].id, role: 'agent', text: jarvisWelcome(symbol, interval) }]
      }
      return m
    })
  }, [symbol, interval])

  useEffect(() => {
    if (!open) return
    let alive = true
    const tick = async () => {
      try {
        const price = ticker?.lastPrice ?? null
        const hits = await pollJarvisAlerts(symbol, price)
        if (!alive || !hits.length) return
        setMsgs((m) => [
          ...m,
          ...hits.map((text) => ({ id: ++seq, role: 'agent' as const, text })),
        ])
      } catch {
        /* */
      }
    }
    void tick()
    const id = window.setInterval(() => void tick(), 45_000)
    return () => {
      alive = false
      window.clearInterval(id)
    }
  }, [open, symbol, ticker?.lastPrice])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.shiftKey && (e.key === 'L' || e.key === 'l')) {
        e.preventDefault()
        toggle()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [toggle])

  const push = useCallback((role: Msg['role'], text: string) => {
    setMsgs((m) => [...m, { id: ++seq, role, text }])
  }, [])

  const ensurePanel = useCallback(
    (kind: WidgetKind) => {
      const existing = useLayoutStore.getState().widgets.find((w) => w.kind === kind)
      if (existing) {
        setSelectedId(existing.id)
        focusDeskPanel(existing.id)
        return existing.id
      }
      addWidget(kind)
      window.setTimeout(() => {
        const just = useLayoutStore.getState().widgets.find((w) => w.kind === kind)
        if (just) {
          setSelectedId(just.id)
          focusDeskPanel(just.id)
        }
      }, 60)
      return null
    },
    [addWidget]
  )

  const selectOpenPanel = useCallback(
    (id: string, label: string, isChart: boolean) => {
      setSelectedId(id)
      if (isChart) setPrimaryPanel(id)
      focusDeskPanel(id)
      push('agent', `Focus → ${label}`)
    },
    [setPrimaryPanel, push]
  )

  const openCatalogPanel = useCallback(
    (kind: WidgetKind, title: string) => {
      ensurePanel(kind)
      push('agent', `Pannello → ${title}`)
    },
    [ensurePanel, push]
  )

  const send = useCallback(
    async (raw: string) => {
      const text = raw.trim()
      if (!text || busy) return
      setInput('')
      push('user', text)
      setBusy(true)
      try {
        const result = await runJarvisAgent({
          text,
          mode,
          ctx: { symbol, interval, candles, orderBook, trades, ticker },
          api,
          ensurePanel: (kind) => {
            ensurePanel(kind)
          },
        })
        for (const m of result.messages) push(m.role, m.text)
        if (voiceOut) {
          const spoken = [...result.messages]
            .reverse()
            .find((m) => m.role === 'ai' || m.role === 'agent')
          if (spoken) speakText(spoken.text)
        }
      } catch (e) {
        push('sys', e instanceof Error ? e.message : 'errore agent')
      } finally {
        setBusy(false)
        window.setTimeout(() => inputRef.current?.focus(), 40)
      }
    },
    [busy, candles, symbol, interval, orderBook, trades, ticker, mode, api, push, ensurePanel, voiceOut]
  )

  const stopRecognizer = useCallback(() => {
    const rec = recRef.current
    if (!rec) return
    try {
      rec.onresult = null
      rec.onerror = null
      rec.onend = null
      rec.stop()
    } catch {
      try {
        rec.abort()
      } catch {
        /* */
      }
    }
    recRef.current = null
    setListening(false)
  }, [])

  const toggleListen = useCallback(async () => {
    setVoiceErr(null)
    const platformHint = sttPlatformHint()
    if (platformHint && !voiceCap.stt) {
      setVoiceErr(platformHint)
      push('sys', platformHint)
      return
    }
    if (!voiceCap.stt) {
      const msg =
        platformHint ||
        'Riconoscimento vocale non supportato qui. Usa Chrome su Android (HTTPS) oppure un PC.'
      setVoiceErr(msg)
      push('sys', msg)
      return
    }
    if (listening || recRef.current) {
      stopRecognizer()
      return
    }

    // Chrome mobile: senza getUserMedia il prompt permesso spesso non appare
    const mic = await ensureMicPermission()
    if (!mic.ok) {
      const msg = mic.error || 'Permesso microfono mancante.'
      setVoiceErr(msg)
      push('sys', msg)
      return
    }

    const rec = createRecognizer('it-IT')
    if (!rec) {
      const msg = platformHint || 'Impossibile creare il riconoscimento vocale.'
      setVoiceErr(msg)
      push('sys', msg)
      return
    }
    recRef.current = rec
    setListening(true)
    rec.interimResults = true
    rec.continuous = false
    rec.onresult = (ev) => {
      let text = ''
      let finalText = ''
      for (let i = 0; i < ev.results.length; i++) {
        const row = ev.results[i]
        if (!row || !row[0]) continue
        const piece = row[0].transcript
        text += piece
        if ((row as { isFinal?: boolean }).isFinal) finalText += piece
      }
      setInput(text.trim())
      if (finalText.trim()) {
        stopRecognizer()
        void send(finalText.trim())
      }
    }
    rec.onerror = (ev) => {
      const code = ev?.error || 'error'
      const map: Record<string, string> = {
        'not-allowed':
          'Microfono bloccato. Chrome → 🔒 barra indirizzi → Autorizzazioni → Microfono → Consentire.',
        'service-not-allowed': 'Servizio vocale non consentito su questa pagina.',
        'no-speech': 'Nessuna voce rilevata — riprova.',
        'audio-capture': 'Nessun microfono disponibile.',
        network: 'Errore di rete del riconoscimento vocale.',
        aborted: '',
      }
      const msg = map[code] ?? `Errore vocale: ${code}`
      if (msg) {
        setVoiceErr(msg)
        push('sys', msg)
      }
      stopRecognizer()
    }
    rec.onend = () => {
      if (recRef.current === rec) {
        recRef.current = null
        setListening(false)
      }
    }
    try {
      rec.start()
    } catch {
      setVoiceErr('Impossibile avviare il microfono.')
      stopRecognizer()
    }
  }, [voiceCap.stt, listening, push, send, stopRecognizer])

  useEffect(() => {
    return () => {
      stopRecognizer()
      stopSpeaking()
    }
  }, [stopRecognizer])

  const onResizeStart = (e: React.MouseEvent) => {
    e.preventDefault()
    dragRef.current = { startX: e.clientX, startW: width }
    const onMove = (ev: MouseEvent) => {
      if (!dragRef.current) return
      const dx = ev.clientX - dragRef.current.startX
      setWidth(dragRef.current.startW + dx)
    }
    const onUp = () => {
      dragRef.current = null
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="fixed left-0 top-1/2 -translate-y-1/2 z-[80] flex flex-col items-center gap-1 rounded-r-xl border border-l-0 border-[#E879F9]/35 bg-[#0b0e11]/95 px-1.5 py-4 text-[#eaecef] shadow-[0_0_24px_rgba(232,121,249,0.12)] hover:bg-[#12161c] hover:text-[#E879F9]"
        title="JARVIS Labs (Ctrl+Shift+L)"
      >
        <JarvisOrb3D size={28} state="idle" />
        <span className="text-[9px] tracking-[0.2em] text-[#848e9c]" style={{ writingMode: 'vertical-rl' }}>
          AGENT
        </span>
      </button>
    )
  }

  return (
    <aside
      className="h-full min-h-0 max-h-full shrink-0 flex flex-col border-r border-[#1e2329] bg-gradient-to-b from-[#0c1016] via-[#0b0e11] to-[#0a0c10] relative z-[40] overflow-hidden"
      style={{ width, height: '100%', maxHeight: '100%' }}
      data-testid="trading-chat-rail"
      data-tour="trading-chat-rail"
    >
      <div
        onMouseDown={onResizeStart}
        className="absolute right-0 top-0 bottom-0 w-1 cursor-col-resize hover:bg-[#E879F9]/40 z-10"
        title="Ridimensiona"
      />

      <header className="flex items-center gap-2.5 px-3 py-2.5 border-b border-[#1e2329]/80 shrink-0 bg-[#0b0e11]">
        <JarvisOrb3D
          size={40}
          state={(listening ? 'listening' : busy ? 'thinking' : 'idle') as OrbState}
        />
        <div className="min-w-0 flex-1">
          <div className="text-[12px] font-semibold tracking-tight text-[#eaecef]">
            JARVIS <span className="text-[#E879F9]">Labs</span>
          </div>
          <div className="text-[10px] text-[#5e6673] truncate font-mono">
            {symbol} · {interval}
            {busy ? ' · thinking' : listening ? ' · listening' : ' · ready'}
          </div>
        </div>
        <button
          type="button"
          className="text-[11px] px-2 py-0.5 rounded-md border border-[#2b3139] text-[#848e9c] hover:text-[#eaecef] hover:border-[#E879F9]/40"
          onClick={() => setOpen(false)}
          title="Chiudi (Ctrl+Shift+L)"
        >
          ✕
        </button>
      </header>

      <div className="border-b border-[#1e2329]/80 shrink-0">
        <div className="flex items-center justify-between px-2 pt-1">
          <JarvisSceneToolbar mode={sceneMode} onMode={setSceneMode} />
          <button type="button" className="text-[10px] text-[#848e9c] px-1" onClick={() => setShowScene((v) => !v)}>
            {showScene ? 'Nascondi 3D' : 'Mostra 3D'}
          </button>
        </div>
        {showScene && (
          <div className="px-2 pb-2">
            <JarvisScene3D
              mode={sceneMode}
              height={140}
              state={listening ? 'listening' : busy ? 'thinking' : 'idle'}
            />
          </div>
        )}
      </div>

      <div className="border-b border-[#1e2329]/80 shrink-0">
        <div className="flex gap-1 px-2 pt-1.5 pb-1">
          <button
            type="button"
            onClick={() => setPanelMenu((v) => (v === 'open' ? null : 'open'))}
            className={`text-[10px] px-2 py-0.5 rounded-md border ${
              panelMenu === 'open'
                ? 'border-[#E879F9]/50 text-[#E879F9] bg-[#E879F9]/10'
                : 'border-[#2b3139]/80 text-[#848e9c]'
            }`}
          >
            Desk · {openItems.length}
          </button>
          <button
            type="button"
            onClick={() => setPanelMenu((v) => (v === 'add' ? null : 'add'))}
            className={`text-[10px] px-2 py-0.5 rounded-md border ${
              panelMenu === 'add'
                ? 'border-[#E879F9]/50 text-[#E879F9] bg-[#E879F9]/10'
                : 'border-[#2b3139]/80 text-[#848e9c]'
            }`}
          >
            Catalogo
          </button>
        </div>

        {panelMenu === 'open' && (
          <div className="max-h-28 overflow-y-auto px-2 pb-1.5 space-y-0.5">
            {openItems.map((item) => {
              const isChart = item.kind === 'chart'
              const active = selectedId === item.id || (isChart && primaryPanelId === item.id)
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => selectOpenPanel(item.id, item.label, isChart)}
                  className={`w-full text-left text-[11px] px-2 py-1 rounded-md border truncate ${
                    active
                      ? 'border-[#E879F9]/45 bg-[#1a0f18] text-[#E879F9]'
                      : 'border-transparent text-[#c8d0dc] hover:bg-[#12161c]'
                  }`}
                >
                  {item.label}
                </button>
              )
            })}
          </div>
        )}

        {panelMenu === 'add' && (
          <div className="max-h-28 overflow-y-auto px-2 pb-1.5 space-y-0.5">
            {catalog.map((c) => (
              <button
                key={c.kind}
                type="button"
                onClick={() => openCatalogPanel(c.kind, c.title)}
                className="w-full text-left text-[11px] px-2 py-1 rounded-md text-[#c8d0dc] hover:bg-[#12161c] flex items-center gap-2"
              >
                <span className="truncate flex-1">{c.title}</span>
                <span className="text-[9px] text-[#5e6673]">{c.alreadyOpen ? 'open' : '+'}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="flex gap-1 px-2 py-1.5 border-b border-[#1e2329]/80 overflow-x-auto shrink-0">
        {AI_MODES.map((m) => (
          <button
            key={m.id}
            type="button"
            title={m.hint}
            onClick={() => setMode(m.id)}
            className={`text-[10px] px-1.5 py-0.5 rounded-md whitespace-nowrap border ${
              mode === m.id
                ? 'border-[#E879F9]/45 text-[#E879F9] bg-[#E879F9]/10'
                : 'border-transparent text-[#5e6673] hover:text-[#eaecef]'
            }`}
          >
            {m.label}
          </button>
        ))}
      </div>

      <div className="flex-1 min-h-0 relative overflow-hidden">
        <div
          ref={scrollRef}
          className="absolute inset-0 overflow-y-auto px-3 pt-3 pb-[110px] space-y-2.5"
        >
          {msgs.map((m) => (
            <div
              key={m.id}
              className={`text-[12px] leading-relaxed max-w-[96%] ${
                m.role === 'user'
                  ? 'ml-auto bg-[#1a1f27] text-[#eaecef] rounded-2xl rounded-br-md px-3 py-2 border border-[#2b3139]/60'
                  : m.role === 'sys'
                    ? 'text-[#5e6673] text-[11px]'
                    : m.role === 'agent'
                      ? 'mr-auto text-[11px] text-[#E879F9]/90 border border-[#E879F9]/20 bg-[#E879F9]/[0.06] rounded-xl px-2.5 py-1.5'
                      : 'mr-auto bg-[#0e1218] border border-[#1e2329] text-[#cfd5df] rounded-2xl rounded-bl-md px-3 py-2 whitespace-pre-wrap'
              }`}
            >
              {m.role === 'ai' && (
                <div className="text-[9px] uppercase tracking-[0.14em] text-[#E879F9]/80 mb-1">Research</div>
              )}
              {m.text.split('**').map((chunk, i) =>
                i % 2 === 1 ? (
                  <strong key={i} className="text-[#eaecef]">{chunk}</strong>
                ) : (
                  <span key={i}>{chunk}</span>
                )
              )}
            </div>
          ))}
          {busy && (
            <div className="text-[11px] text-[#848e9c] flex items-center gap-2">
              <span className="inline-block h-1.5 w-1.5 rounded-full bg-[#E879F9] animate-pulse" />
              JARVIS · elaboro…
            </div>
          )}
        </div>

        <div
          className="absolute left-0 right-0 z-50 border-t-2 border-[#E879F9]/45 bg-[#0b0e11]/98 backdrop-blur-md pt-2 pb-2 px-2 shadow-[0_-12px_32px_rgba(0,0,0,0.55)]"
          style={{ bottom: 'max(2.75rem, env(safe-area-inset-bottom, 0px) + 2.5rem)' }}
          data-testid="labs-composer"
          data-tour="labs-composer"
        >
          {voiceErr && (
            <div className="mb-1.5 text-[10px] text-[#f6465d] leading-snug px-0.5">{voiceErr}</div>
          )}
          {!voiceCap.stt && (
            <div className="mb-1.5 text-[10px] text-[#848e9c] leading-snug px-0.5">
              Voce: richiede Chrome/Edge + HTTPS (o localhost) e permesso microfono.
            </div>
          )}
          <form
            className="flex gap-2 items-center"
            onSubmit={(e) => {
              e.preventDefault()
              void send(input)
            }}
          >
            <button
              type="button"
              title={
                voiceCap.stt
                  ? listening
                    ? 'Stop ascolto'
                    : 'Parla (microfono)'
                  : 'Voce non supportata'
              }
              onClick={() => void toggleListen()}
              className={`h-12 w-12 rounded-xl border shrink-0 text-[16px] ${
                listening
                  ? 'border-[#E879F9] bg-[#E879F9]/20 text-[#E879F9] animate-pulse'
                  : 'border-[#2b3139] text-[#848e9c] hover:border-[#E879F9]/50'
              }`}
            >
              {listening ? '■' : '🎤'}
            </button>
            <input
              ref={inputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="help · cerca Fed · analizza · parla…"
              aria-label="Messaggio JARVIS"
              className="flex-1 min-w-0 h-12 bg-[#12161c] border border-[#E879F9]/40 rounded-xl px-3 text-[14px] text-[#eaecef] outline-none focus:border-[#E879F9] placeholder:text-[#848e9c]"
              disabled={busy}
              autoComplete="off"
            />
            <button
              type="button"
              title={voiceOut ? 'Disattiva lettura risposte' : 'Attiva lettura risposte'}
              onClick={() => {
                if (voiceOut) stopSpeaking()
                setVoiceOut((v) => !v)
              }}
              className={`h-12 px-2 rounded-xl border shrink-0 text-[12px] font-semibold ${
                voiceOut
                  ? 'border-[#E879F9]/50 text-[#E879F9]'
                  : 'border-[#2b3139] text-[#5e6673]'
              }`}
            >
              TTS
            </button>
            <button
              type="submit"
              disabled={busy || !input.trim()}
              className="h-12 px-4 rounded-xl bg-[#E879F9] text-[#0b0e11] text-[14px] font-bold disabled:opacity-40 hover:bg-[#F0ABFC] shrink-0"
            >
              Run
            </button>
          </form>
        </div>
      </div>
    </aside>
  )
}

export function TradingChatToggleButton() {
  const open = useChatRailStore((s) => s.open)
  const toggle = useChatRailStore((s) => s.toggle)
  return (
    <button
      type="button"
      onClick={toggle}
      className={`text-xxs px-2 py-0.5 rounded border font-semibold tracking-wide ${
        open
          ? 'border-[#E879F9]/50 text-[#E879F9] bg-[#E879F9]/10'
          : 'border-terminal-border text-terminal-muted'
      }`}
      title="JARVIS Labs (Ctrl+Shift+L)"
    >
      JARVIS
    </button>
  )
}

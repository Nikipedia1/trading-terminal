/**
 * Left trading chat — ChatGPT-style drawer, open/close manuale, ridimensionabile.
 * Analisi locale TA/SMC + opzionale API AI se configurata nell’AI Desk.
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import { useChatRailStore } from '@/stores/chatRailStore'
import { useMarketStore } from '@/stores/marketStore'
import { analyzeCandles } from '@/analysis/aiDesk/taEngine'
import { analyzeSmc } from '@/analysis/aiDesk/smcEngine'
import { analyzeLiquidity } from '@/analysis/aiDesk/liquidityEngine'
import {
  AI_MODES,
  answerMessage,
  type AiMode,
} from '@/analysis/aiDesk/chatEngine'
import {
  callAiChat,
  loadAiSettings,
  type AiApiSettings,
} from '@/analysis/aiDesk/aiApi'

interface Msg {
  id: number
  role: 'user' | 'ai' | 'sys'
  text: string
}

let seq = 0

const QUICK = [
  'Bias',
  'Supporti/resistenze',
  'Order block',
  'FVG',
  'Long o short?',
  'Rischio',
  'Scalp setup',
  'Analizza',
]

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

  const [mode, setMode] = useState<AiMode>('smc')
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [msgs, setMsgs] = useState<Msg[]>(() => [
    {
      id: ++seq,
      role: 'sys',
      text: 'Trading Chat · chiedi bias, livelli, FVG, rischio. Usa i chip rapidi o scrivi liberi.',
    },
  ])
  const [api] = useState<AiApiSettings>(() =>
    typeof window !== 'undefined' ? loadAiSettings() : ({} as AiApiSettings)
  )

  const scrollRef = useRef<HTMLDivElement>(null)
  const dragRef = useRef<{ startX: number; startW: number } | null>(null)

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight })
  }, [msgs, open])

  // Hotkey: Ctrl+Shift+L toggle rail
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

  const send = useCallback(
    async (raw: string) => {
      const text = raw.trim()
      if (!text || busy) return
      setInput('')
      push('user', text)
      setBusy(true)
      try {
        const r =
          candles.length >= 8
            ? analyzeCandles(candles, symbol, interval)
            : null
        const s =
          r && candles.length >= 8
            ? analyzeSmc(candles, symbol, interval, orderBook, trades)
            : null
        const l =
          r && candles.length >= 8
            ? analyzeLiquidity(candles, orderBook, trades, ticker)
            : null

        if (text.toLowerCase() === 'analizza' && r && s && l) {
          push(
            'ai',
            [
              `**${r.symbol}** ${r.interval} · bias **${r.bias}**`,
              ...r.summary,
              '',
              '— SMC —',
              ...s.summary,
              '',
              '— Liquidity —',
              ...l.summary,
            ].join('\n')
          )
          return
        }

        // Prefer external API if configured; else local engine
        try {
          if (api && (api as { provider?: string }).provider && (api as { provider?: string }).provider !== 'local') {
            const { text: reply } = await callAiChat(text, api, mode, r, s, l)
            push('ai', reply)
            return
          }
        } catch {
          /* fall through local */
        }

        const { text: reply } = answerMessage(text, r, mode, s, l)
        push('ai', reply)
      } catch (e) {
        push('sys', e instanceof Error ? e.message : 'errore chat')
      } finally {
        setBusy(false)
      }
    },
    [busy, candles, symbol, interval, orderBook, trades, ticker, mode, api, push]
  )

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

  // Edge tab when closed
  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="fixed left-0 top-1/2 -translate-y-1/2 z-[80] flex flex-col items-center gap-1 rounded-r-lg border border-l-0 border-[#2b3139] bg-[#0b0e11]/95 px-1.5 py-3 text-[#eaecef] shadow-lg hover:bg-[#1e2329] hover:text-[#f0b90b]"
        title="Apri Trading Chat (Ctrl+Shift+L)"
      >
        <span className="text-[14px]">💬</span>
        <span
          className="text-[9px] tracking-widest text-[#848e9c]"
          style={{ writingMode: 'vertical-rl' }}
        >
          CHAT
        </span>
      </button>
    )
  }

  return (
    <aside
      className="h-full shrink-0 flex flex-col border-r border-[#2b3139] bg-[#0b0e11] relative z-[40]"
      style={{ width }}
      data-tour="trading-chat-rail"
    >
      {/* resize handle */}
      <div
        onMouseDown={onResizeStart}
        className="absolute right-0 top-0 bottom-0 w-1 cursor-col-resize hover:bg-[#f0b90b]/40 z-10"
        title="Trascina per ridimensionare"
      />

      <header className="flex items-center gap-2 px-3 py-2 border-b border-[#1e2329] shrink-0">
        <span className="text-[12px] font-semibold text-[#eaecef]">Trading Chat</span>
        <span className="text-[10px] text-[#5e6673] truncate">
          {symbol} · {interval}
        </span>
        <button
          type="button"
          className="ml-auto text-[11px] px-2 py-0.5 rounded border border-[#2b3139] text-[#848e9c] hover:text-[#eaecef] hover:border-[#f0b90b]/40"
          onClick={() => setOpen(false)}
          title="Chiudi (Ctrl+Shift+L)"
        >
          ✕
        </button>
      </header>

      <div className="flex gap-1 px-2 py-1.5 border-b border-[#1e2329] overflow-x-auto shrink-0">
        {AI_MODES.map((m) => (
          <button
            key={m.id}
            type="button"
            title={m.hint}
            onClick={() => setMode(m.id)}
            className={`text-[10px] px-1.5 py-0.5 rounded whitespace-nowrap border ${
              mode === m.id
                ? 'border-[#f0b90b]/50 text-[#f0b90b] bg-[#f0b90b]/10'
                : 'border-transparent text-[#5e6673] hover:text-[#eaecef]'
            }`}
          >
            {m.label}
          </button>
        ))}
      </div>

      <div ref={scrollRef} className="flex-1 min-h-0 overflow-y-auto px-3 py-2 space-y-3">
        {msgs.map((m) => (
          <div
            key={m.id}
            className={`text-[12px] leading-relaxed max-w-[95%] ${
              m.role === 'user'
                ? 'ml-auto bg-[#1e2329] text-[#eaecef] rounded-2xl rounded-br-md px-3 py-2'
                : m.role === 'sys'
                  ? 'text-[#5e6673] text-[11px]'
                  : 'mr-auto bg-[#12161c] border border-[#1e2329] text-[#cfd5df] rounded-2xl rounded-bl-md px-3 py-2 whitespace-pre-wrap'
            }`}
          >
            {m.text.split('**').map((chunk, i) =>
              i % 2 === 1 ? (
                <strong key={i} className="text-[#eaecef]">
                  {chunk}
                </strong>
              ) : (
                <span key={i}>{chunk}</span>
              )
            )}
          </div>
        ))}
        {busy && <div className="text-[11px] text-[#5e6673]">Analizzo…</div>}
      </div>

      <div className="px-2 pb-1 flex flex-wrap gap-1 shrink-0">
        {QUICK.map((q) => (
          <button
            key={q}
            type="button"
            disabled={busy}
            onClick={() => void send(q)}
            className="text-[10px] px-2 py-0.5 rounded-full border border-[#2b3139] text-[#848e9c] hover:border-[#f0b90b]/40 hover:text-[#f0b90b] disabled:opacity-40"
          >
            {q}
          </button>
        ))}
      </div>

      <form
        className="p-2 border-t border-[#1e2329] flex gap-2 shrink-0"
        onSubmit={(e) => {
          e.preventDefault()
          void send(input)
        }}
      >
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Chiedi sul mercato…"
          className="flex-1 bg-[#12161c] border border-[#2b3139] rounded-xl px-3 py-2 text-[12px] text-[#eaecef] outline-none focus:border-[#f0b90b]/40"
          disabled={busy}
        />
        <button
          type="submit"
          disabled={busy || !input.trim()}
          className="px-3 py-2 rounded-xl bg-[#f0b90b] text-[#0b0e11] text-[12px] font-semibold disabled:opacity-40"
        >
          Invia
        </button>
      </form>
    </aside>
  )
}

/** Header button to toggle the rail */
export function TradingChatToggleButton() {
  const open = useChatRailStore((s) => s.open)
  const toggle = useChatRailStore((s) => s.toggle)
  return (
    <button
      type="button"
      onClick={toggle}
      className={`text-xxs px-2 py-0.5 rounded border font-medium ${
        open
          ? 'border-[#f0b90b]/50 text-[#f0b90b] bg-[#f0b90b]/10'
          : 'border-terminal-border text-terminal-muted'
      }`}
      title="Trading Chat (Ctrl+Shift+L)"
    >
      Chat
    </button>
  )
}

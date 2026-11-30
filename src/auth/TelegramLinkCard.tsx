/**
 * Telegram link for OTP — product UI for users; admin tools behind disclosure.
 */

import { useCallback, useEffect, useState } from 'react'
import { useAuthStore } from './authStore'

function apiError(data: { error?: string }, res: Response): string {
  const raw = (data?.error || res.statusText || 'errore').toString()
  if (res.status === 401 || /unauthorized/i.test(raw)) {
    return 'Sessione scaduta. Esci e accedi di nuovo su questo stesso indirizzo, poi riprova.'
  }
  if (res.status === 403 || /csrf/i.test(raw)) {
    return 'Sessione non valida. Ricarica la pagina e riprova.'
  }
  if (res.status === 503 && /TELEGRAM/i.test(raw)) {
    return 'Servizio Telegram non configurato. Contatta l’amministratore.'
  }
  // Never surface raw secret names to end users
  if (/TOKEN|SECRET|CLOUDFLARE|WEBHOOK/i.test(raw) && !/webhook impostato|webhook attivo/i.test(raw)) {
    return 'Operazione non disponibile al momento. Riprova più tardi o contatta il supporto.'
  }
  return raw
}

export function TelegramLinkCard() {
  const status = useAuthStore((s) => s.status)
  const role = useAuthStore((s) => s.user?.role)
  const isAdmin = role === 'admin'
  const [linked, setLinked] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [deepLink, setDeepLink] = useState<string | null>(null)
  const [code, setCode] = useState<string | null>(null)
  const [setupOk, setSetupOk] = useState(false)
  const [adminOpen, setAdminOpen] = useState(false)

  const refresh = useCallback(async () => {
    if (status !== 'authenticated') return
    try {
      const res = await fetch('/api/auth/telegram-link', { credentials: 'include' })
      const data = await res.json().catch(() => ({}))
      if (res.ok) {
        setLinked(Boolean(data.linked))
        setError(null)
        if (data.linked) {
          setDeepLink(null)
          setCode(null)
        }
      } else if (res.status === 401) {
        setError(apiError(data, res))
      }
    } catch {
      /* */
    }
  }, [status])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const generate = async () => {
    setBusy(true)
    setError(null)
    setDeepLink(null)
    setCode(null)
    try {
      const res = await fetch('/api/auth/telegram-link', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        setError(apiError(data, res))
        return
      }
      setCode(data.code || null)
      setDeepLink(data.deepLink || null)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Errore di rete')
    } finally {
      setBusy(false)
    }
  }

  const unlink = async () => {
    setBusy(true)
    setError(null)
    try {
      const res = await fetch('/api/auth/telegram-link', {
        method: 'DELETE',
        credentials: 'include',
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        setError(apiError(data, res))
        return
      }
      setLinked(false)
      setDeepLink(null)
      setCode(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Errore di rete')
    } finally {
      setBusy(false)
    }
  }

  const registerWebhook = async () => {
    setBusy(true)
    setError(null)
    setSetupOk(false)
    try {
      const res = await fetch('/api/telegram/setup-webhook', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        setError(apiError(data, res))
        return
      }
      setSetupOk(true)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Errore di rete')
    } finally {
      setBusy(false)
    }
  }

  if (status !== 'authenticated') return null

  return (
    <div className="rounded-xl border border-[#2b3139] bg-[#0d1117] p-3.5 space-y-2.5 text-[12px] text-[#eaecef]">
      <div className="flex items-center gap-2 flex-wrap">
        <span className="font-semibold text-[#eaecef]">Telegram</span>
        {linked ? (
          <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#0ecb81]/15 text-[#0ecb81] font-medium">
            Collegato
          </span>
        ) : (
          <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#1e2329] text-[#848e9c] font-medium">
            Non collegato
          </span>
        )}
      </div>

      <p className="text-[11px] text-[#848e9c] leading-relaxed">
        {linked
          ? 'I codici OTP per il reset password vengono inviati in chat Telegram.'
          : 'Collega Telegram una sola volta: riceverai i codici OTP di sicurezza in chat, senza copiare ID.'}
      </p>

      {error && (
        <p className="text-[11px] text-[#f6465d] border border-[#f6465d]/25 rounded-lg px-2.5 py-1.5">{error}</p>
      )}

      {code && !linked && (
        <div className="rounded-lg border border-[#229ED9]/25 bg-[#0b1520] px-3 py-2 space-y-2">
          <p className="text-[11px] text-[#848e9c]">
            Link valido 15 minuti. Apri Telegram e premi <span className="text-[#eaecef]">Start</span> sul bot.
          </p>
          {deepLink ? (
            <a
              href={deepLink}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center px-3 py-1.5 rounded-lg bg-[#229ED9] text-[#0b0e11] font-semibold text-[11px]"
            >
              Apri Telegram e collega
            </a>
          ) : (
            <p className="text-[11px] font-mono text-[#eaecef]">/start {code}</p>
          )}
          <button
            type="button"
            className="block text-[10px] text-[#848e9c] underline"
            onClick={() => void refresh()}
          >
            Ho premuto Start — aggiorna stato
          </button>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {!linked && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void generate()}
            className="px-3 py-1.5 rounded-lg bg-[#229ED9]/15 text-[#229ED9] border border-[#229ED9]/35 text-[11px] font-semibold disabled:opacity-50"
          >
            {busy ? '…' : 'Collega Telegram'}
          </button>
        )}
        {linked && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void unlink()}
            className="px-3 py-1.5 rounded-lg border border-[#2b3139] text-[11px] text-[#848e9c] hover:text-[#eaecef]"
          >
            Scollega
          </button>
        )}
        <button
          type="button"
          className="px-3 py-1.5 rounded-lg border border-[#2b3139] text-[11px] text-[#5e6673] hover:text-[#848e9c]"
          onClick={() => void refresh()}
        >
          Aggiorna
        </button>
      </div>

      {isAdmin && (
        <div className="pt-1 border-t border-[#1e2329]">
          <button
            type="button"
            className="text-[10px] text-[#5e6673] hover:text-[#848e9c]"
            onClick={() => setAdminOpen((v) => !v)}
          >
            {adminOpen ? '▾' : '▸'} Strumenti amministratore
          </button>
          {adminOpen && (
            <div className="mt-2 space-y-2">
              <p className="text-[10px] text-[#5e6673] leading-relaxed">
                Configura il bot lato server, poi registra il webhook una sola volta.
              </p>
              {setupOk && (
                <p className="text-[11px] text-[#0ecb81] border border-[#0ecb81]/25 rounded-lg px-2.5 py-1.5">
                  Webhook attivo
                </p>
              )}
              <button
                type="button"
                disabled={busy}
                onClick={() => void registerWebhook()}
                className="px-3 py-1.5 rounded-lg border border-[#f0b90b]/35 text-[#f0b90b] text-[11px] font-semibold disabled:opacity-50"
              >
                Registra webhook
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

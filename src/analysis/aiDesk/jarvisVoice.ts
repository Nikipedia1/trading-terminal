/**
 * Voce browser per JARVIS — Web Speech API (STT + TTS).
 * Su mobile Chrome il prompt microfono compare solo dopo getUserMedia (user gesture).
 */

export function cleanForSpeech(text: string, maxChars = 500): string {
  let t = text
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/https?:\/\S+/g, '')
    .replace(/[*_`#>|]+/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  if (t.length > maxChars) t = t.slice(0, maxChars).replace(/\s+\S*$/, '') + '…'
  return t
}

export function canSpeak(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window
}

export function speakText(text: string, lang = 'it-IT'): void {
  if (!canSpeak()) return
  const u = new SpeechSynthesisUtterance(cleanForSpeech(text))
  u.lang = lang
  u.rate = 1
  try {
    window.speechSynthesis.cancel()
    window.speechSynthesis.speak(u)
  } catch {
    /* */
  }
}

export function stopSpeaking(): void {
  try {
    window.speechSynthesis?.cancel()
  } catch {
    /* */
  }
}

export type SpeechRec = {
  start: () => void
  stop: () => void
  abort: () => void
  lang: string
  continuous: boolean
  interimResults: boolean
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null
  onerror: ((ev: { error: string }) => void) | null
  onend: (() => void) | null
}

export interface SpeechRecognitionEventLike {
  results: {
    [i: number]: { [j: number]: { transcript: string }; isFinal?: boolean }
    length: number
  }
}

export function createRecognizer(lang = 'it-IT'): SpeechRec | null {
  if (typeof window === 'undefined') return null
  const W = window as unknown as {
    SpeechRecognition?: new () => SpeechRec
    webkitSpeechRecognition?: new () => SpeechRec
  }
  const Ctor = W.SpeechRecognition || W.webkitSpeechRecognition
  if (!Ctor) return null
  const rec = new Ctor()
  rec.lang = lang
  rec.continuous = false
  rec.interimResults = true
  return rec
}

export function speechSupported(): { stt: boolean; tts: boolean } {
  return {
    stt: !!createRecognizer(),
    tts: canSpeak(),
  }
}

/** Stream tenuto vivo solo per mantenere il permesso mic su alcuni browser mobile. */
let heldMicStream: MediaStream | null = null

export function releaseMicStream(): void {
  if (!heldMicStream) return
  try {
    heldMicStream.getTracks().forEach((t) => t.stop())
  } catch {
    /* */
  }
  heldMicStream = null
}

/**
 * Forza il dialog permesso microfono (necessario su Chrome Android).
 * Va chiamato dentro un gestore di click/tap.
 */
export async function ensureMicPermission(): Promise<{ ok: boolean; error?: string }> {
  if (typeof navigator === 'undefined') {
    return { ok: false, error: 'navigator non disponibile' }
  }
  if (!window.isSecureContext) {
    return {
      ok: false,
      error: 'Microfono solo su HTTPS (o localhost).',
    }
  }
  if (!navigator.mediaDevices?.getUserMedia) {
    // Alcuni browser espongono STT senza mediaDevices — proseguiamo
    return { ok: true }
  }
  try {
    // Rilascia stream precedente se presente
    releaseMicStream()
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
      },
      video: false,
    })
    // Tieni un track “vivo” solo un istante: su alcuni device basta aver chiesto
    // il permesso; tenere il mic aperto può interferire con SpeechRecognition.
    heldMicStream = stream
    // Chiudi subito le track audio: il permesso resta granted
    releaseMicStream()
    return { ok: true }
  } catch (e) {
    const name = e instanceof DOMException ? e.name : ''
    if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
      return {
        ok: false,
        error:
          'Microfono negato. Su Chrome: tocco 🔒 nella barra indirizzi → Autorizzazioni → Microfono → Consentire, poi riprova.',
      }
    }
    if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
      return { ok: false, error: 'Nessun microfono trovato sul dispositivo.' }
    }
    if (name === 'NotReadableError') {
      return {
        ok: false,
        error: 'Microfono occupato da un’altra app. Chiudila e riprova.',
      }
    }
    return {
      ok: false,
      error: e instanceof Error ? e.message : 'Impossibile accedere al microfono',
    }
  }
}

export function isLikelyMobile(): boolean {
  if (typeof navigator === 'undefined') return false
  return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent)
}

/** iOS (anche Chrome iOS = WebKit) non supporta SpeechRecognition in modo affidabile. */
export function sttPlatformHint(): string | null {
  if (typeof navigator === 'undefined') return null
  const ua = navigator.userAgent
  const isIOS = /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  if (isIOS) {
    return 'Su iPhone/iPad il riconoscimento vocale web non è supportato in modo affidabile (anche in Chrome). Usa la tastiera oppure un PC/Android.'
  }
  if (/Android/i.test(ua) && !createRecognizer()) {
    return 'Questo browser Android non espone Speech Recognition. Prova Chrome aggiornato.'
  }
  return null
}

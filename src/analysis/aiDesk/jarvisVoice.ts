/**
 * Voce browser per JARVIS — Web Speech API (STT + TTS).
 * Nessuna dipendenza nativa; richiede permesso microfono.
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
  results: { [i: number]: { [j: number]: { transcript: string }; isFinal?: boolean }; length: number }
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

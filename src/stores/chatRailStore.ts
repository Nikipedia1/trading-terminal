/** Left trading chat rail — ChatGPT-style open/close + width */

import { create } from 'zustand'

const LS_OPEN = 'nacs-chat-rail-open'
const LS_WIDTH = 'nacs-chat-rail-width'

function readOpen(): boolean {
  try {
    return localStorage.getItem(LS_OPEN) === '1'
  } catch {
    return false
  }
}

function readWidth(): number {
  try {
    const n = Number(localStorage.getItem(LS_WIDTH))
    if (Number.isFinite(n) && n >= 280 && n <= 560) return n
  } catch {
    /* */
  }
  return 360
}

interface ChatRailState {
  open: boolean
  width: number
  setOpen: (v: boolean) => void
  toggle: () => void
  setWidth: (w: number) => void
}

export const useChatRailStore = create<ChatRailState>((set, get) => ({
  open: typeof window !== 'undefined' ? readOpen() : false,
  width: typeof window !== 'undefined' ? readWidth() : 360,
  setOpen: (v) => {
    try {
      localStorage.setItem(LS_OPEN, v ? '1' : '0')
    } catch {
      /* */
    }
    set({ open: v })
  },
  toggle: () => get().setOpen(!get().open),
  setWidth: (w) => {
    const clamped = Math.max(280, Math.min(560, Math.round(w)))
    try {
      localStorage.setItem(LS_WIDTH, String(clamped))
    } catch {
      /* */
    }
    set({ width: clamped })
  },
}))

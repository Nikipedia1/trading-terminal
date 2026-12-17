/**
 * Temi desk globali — stessi colori su tutti i pannelli via CSS variables.
 */

import { create } from 'zustand'
import { VIZ3D_THEMES, type Viz3DThemeId } from '@/analysis/viz3d/themes'

export type DeskThemeId = Viz3DThemeId

export const DESK_THEME_IDS = Object.keys(VIZ3D_THEMES) as DeskThemeId[]

export const DESK_THEME_LABELS: Record<DeskThemeId, string> = {
  desk: 'Desk',
  neon: 'Neon',
  mono: 'Mono',
  aurora: 'Aurora',
  magma: 'Magma',
  ocean: 'Ocean',
  matrix: 'Matrix',
  gold: 'Gold',
  ice: 'Ice',
  cyber: 'Cyber',
  fuchsia: 'Fuchsia',
}

const LS_KEY = 'nacs-desk-theme'

function loadTheme(): DeskThemeId {
  try {
    const t = localStorage.getItem(LS_KEY) as DeskThemeId | null
    if (t && t in VIZ3D_THEMES) return t
  } catch {
    /* */
  }
  return 'desk'
}

/** Applica variabili CSS usate da shell, chart e widget. */
export function applyDeskTheme(id: DeskThemeId) {
  const t = VIZ3D_THEMES[id] ?? VIZ3D_THEMES.desk
  const root = document.documentElement
  root.dataset.deskTheme = id
  root.style.setProperty('--nacs-void', t.bg)
  root.style.setProperty('--nacs-bg', t.bg)
  root.style.setProperty('--nacs-panel', t.face.replace(/[\d.]+\)$/, '1)') === t.face ? t.bg : '#0e131a')
  // face is rgba — use solid-ish panel from bg
  root.style.setProperty('--nacs-elevated', t.bg)
  root.style.setProperty('--nacs-border', t.grid)
  root.style.setProperty('--nacs-text', '#f0f3f8')
  root.style.setProperty('--nacs-secondary', t.label)
  root.style.setProperty('--nacs-muted', t.label)
  root.style.setProperty('--nacs-gold', t.accent)
  root.style.setProperty('--nacs-gold-bright', t.accent)
  root.style.setProperty('--nacs-green', t.buy)
  root.style.setProperty('--nacs-red', t.sell)
  root.style.setProperty('--nacs-cyan', t.accent)
  root.style.setProperty('--bg', t.bg)
  root.style.setProperty('--panel', t.face)
  root.style.setProperty('--border', t.grid)
  root.style.setProperty('--text', '#f0f3f8')
  root.style.setProperty('--muted', t.label)
  root.style.setProperty('--green', t.buy)
  root.style.setProperty('--red', t.sell)
  root.style.setProperty('--yellow', t.accent)
  root.style.setProperty('--desk-buy', t.buy)
  root.style.setProperty('--desk-sell', t.sell)
  root.style.setProperty('--desk-accent', t.accent)
  root.style.setProperty('--desk-grid', t.grid)
  root.style.setProperty('--desk-face', t.face)
  try {
    localStorage.setItem(LS_KEY, id)
  } catch {
    /* */
  }
}

interface ThemeState {
  themeId: DeskThemeId
  setTheme: (id: DeskThemeId) => void
}

export const useThemeStore = create<ThemeState>((set) => ({
  themeId: typeof window !== 'undefined' ? loadTheme() : 'desk',
  setTheme: (id) => {
    applyDeskTheme(id)
    set({ themeId: id })
  },
}))

/** Call once on boot. */
export function initDeskTheme() {
  if (typeof window === 'undefined') return
  applyDeskTheme(loadTheme())
}

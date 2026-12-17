import { DESK_THEME_IDS, DESK_THEME_LABELS, useThemeStore, type DeskThemeId } from '@/stores/themeStore'

export function ThemeSwitcher() {
  const themeId = useThemeStore((s) => s.themeId)
  const setTheme = useThemeStore((s) => s.setTheme)

  return (
    <label className="flex items-center gap-1 text-[10px] text-[#848e9c]">
      <span className="hidden sm:inline">Tema</span>
      <select
        value={themeId}
        onChange={(e) => setTheme(e.target.value as DeskThemeId)}
        className="bg-[#12161c] border border-[#2b3139] rounded-md px-1.5 py-0.5 text-[11px] text-[#eaecef] outline-none focus:border-[#f0b90b]/50 max-w-[7.5rem]"
        title="Tema colore condiviso da tutti i pannelli"
      >
        {DESK_THEME_IDS.map((id) => (
          <option key={id} value={id}>
            {DESK_THEME_LABELS[id] || id}
          </option>
        ))}
      </select>
    </label>
  )
}

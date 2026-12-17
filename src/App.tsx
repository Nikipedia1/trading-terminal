import { useEffect, useState, useRef, useMemo } from 'react'
import { useMarketStore } from '@/stores/marketStore'
import { useLayoutStore } from '@/stores/layoutStore'
import { useUiDensityStore } from '@/stores/uiDensityStore'
import { PanelGrid } from '@/layout/PanelGrid'
import { ExecutionBar, useExecutionHotkeys } from '@/trading'
import { SYMBOL_PRESETS, ALL_INTERVALS } from '@/data/symbols'
import type { Interval } from '@/types'
import { WorkspaceMenu, loadWorkspace, applyWorkspace } from '@/workspace'
import { ArchiveMenu } from '@/ui/ArchiveMenu'
import { FeedHealthHud } from '@/ui/FeedHealthHud'
import { useGlobalHotkeys, HotkeyHelpOverlay } from '@/ui/hotkeyMap'
import { startAlertEngine } from '@/alerts'
import { SymbolBadge } from '@/ui/SymbolBadge'
import { formatSymbolOption } from '@/data/symbolMeta'
import { LoginScreen, useAuthStore } from '@/auth'
import { usePaperWalletSync } from '@/trading/paper'
import { OnboardingTour } from '@/ui/OnboardingTour'
import { OnboardingChecklist } from '@/ui/OnboardingChecklist'
import { MobileBanner } from '@/ui/MobileBanner'
import { PerfGuard } from '@/ui/PerfGuard'
import { LocaleSwitcher } from '@/ui/LocaleSwitcher'
import { ErrorBoundary } from '@/ui/ErrorBoundary'
import { FEATURES } from '@/lib/features'
import { useSessionModeStore } from '@/stores/sessionModeStore'
import { useCloudLayoutSync } from '@/workspace/useCloudLayoutSync'
import { useMobileLayout } from '@/layout/useMobileLayout'
import { BrandLogo, SplashLoader, BootSequence, BRAND, OrbitTerrainBackground } from '@/brand'
import { usePlanStore } from '@/billing/planStore'
import { DeskAddControls } from '@/ui/DeskAddControls'
import { TradingChatRail, TradingChatToggleButton } from '@/ui/TradingChatRail'
import { ThemeSwitcher } from '@/ui/ThemeSwitcher'
import { readDetachConfig } from '@/layout/detachPanel'
import { DetachedSurface } from '@/layout/DetachedSurface'
import { LandingPage } from '@/landing/LandingPage'
import { CredentialsGate } from '@/landing/CredentialsGate'

function StatusBadge() {
  const status = useMarketStore((s) => s.status)
  const colors: Record<string, string> = {
    connecting: 'bg-terminal-yellow/20 text-terminal-yellow',
    reconnecting: 'bg-terminal-yellow/20 text-terminal-yellow',
    connected: 'bg-terminal-green/20 text-terminal-green',
    disconnected: 'bg-terminal-muted/20 text-terminal-muted',
    error: 'bg-terminal-red/20 text-terminal-red',
  }
  return (
    <span className={`px-2 py-0.5 rounded text-xxs font-medium ${colors[status] || ''}`}>
      {status.toUpperCase()}
    </span>
  )
}

function normalizeSymbol(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '')
}

function Controls() {
  const marketSymbol = useMarketStore((s) => s.symbol)
  const marketInterval = useMarketStore((s) => s.interval)
  const setSymbol = useMarketStore((s) => s.setSymbol)
  const setIntervalStore = useMarketStore((s) => s.setInterval)
  const loadHistorical = useMarketStore((s) => s.loadHistorical)
  const startLive = useMarketStore((s) => s.startLive)
  const stopLive = useMarketStore((s) => s.stopLive)
  const status = useMarketStore((s) => s.status)
  const primaryPanelId = useLayoutStore((s) => s.primaryPanelId)
  const panels = useLayoutStore((s) => s.panels)
  const updatePanel = useLayoutStore((s) => s.updateChartPanel)
  const primary = panels.find((p) => p.id === primaryPanelId) ?? panels[0]
  const symbol = primary?.symbol ?? marketSymbol
  const interval = primary?.interval ?? marketInterval
  const [symbolDraft, setSymbolDraft] = useState(symbol)
  useEffect(() => {
    setSymbolDraft(symbol)
  }, [symbol])
  const applySymbol = (raw: string) => {
    const v = normalizeSymbol(raw)
    if (!v || v === symbol) {
      setSymbolDraft(symbol)
      return
    }
    setSymbol(v)
    updatePanel(primaryPanelId, { symbol: v })
  }
  const applyInterval = (v: Interval) => {
    if (v === interval) return
    setIntervalStore(v)
    updatePanel(primaryPanelId, { interval: v })
  }
  return (
    <div className="flex flex-wrap items-center gap-2 px-4 py-2 border-b border-terminal-border bg-terminal-panel/80 backdrop-blur-sm density-compact">
      <SymbolBadge symbol={symbolDraft || symbol} size="sm" className="shrink-0" />
      <input
        className="bg-terminal-bg border border-[#E879F9]/40 rounded px-2 py-1 text-sm w-32 font-mono-nums font-semibold text-[#eaecef]"
        value={symbolDraft}
        list="top-symbol-presets"
        placeholder="BTCUSDT"
        onChange={(e) => setSymbolDraft(normalizeSymbol(e.target.value))}
        onBlur={() => applySymbol(symbolDraft)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur()
        }}
      />
      <datalist id="top-symbol-presets">
        {SYMBOL_PRESETS.map((p) => (
          <option key={p.symbol} value={p.symbol}>
            {formatSymbolOption(p.symbol)} - {p.group}
          </option>
        ))}
      </datalist>
      <select
        className="bg-terminal-bg border border-terminal-border rounded px-2 py-1 text-sm"
        value={interval}
        onChange={(e) => applyInterval(e.target.value as Interval)}
      >
        {ALL_INTERVALS.map((i) => (
          <option key={i} value={i}>
            {i}
          </option>
        ))}
      </select>
      <button
        onClick={() => loadHistorical()}
        className="px-3 py-1 bg-terminal-blue/20 text-terminal-blue rounded text-sm"
      >
        Carica storico
      </button>
      {status === 'connected' || status === 'connecting' || status === 'reconnecting' ? (
        <button
          onClick={stopLive}
          className="px-3 py-1 bg-terminal-red/20 text-terminal-red rounded text-sm"
        >
          Stop live
        </button>
      ) : (
        <button
          onClick={startLive}
          className="px-3 py-1 bg-terminal-green/20 text-terminal-green rounded text-sm"
        >
          Start live
        </button>
      )}
      <StatusBadge />
    </div>
  )
}

function ChartArea() {
  const containerRef = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ width: 800, height: 600 })
  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const ro = new ResizeObserver((entries) => {
      const cr = entries[0]?.contentRect
      if (!cr) return
      setSize({ width: Math.max(1, cr.width), height: Math.max(1, cr.height) })
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return (
    <div ref={containerRef} className="flex-1 min-h-0 w-full">
      <PanelGrid width={size.width} />
    </div>
  )
}

function TerminalApp() {
  usePaperWalletSync()
  useCloudLayoutSync()
  const mobile = useMobileLayout()
  const loadHistorical = useMarketStore((s) => s.loadHistorical)
  const startLive = useMarketStore((s) => s.startLive)
  const density = useUiDensityStore((s) => s.mode)
  const toggleDensity = useUiDensityStore((s) => s.toggle)
  const { helpOpen, setHelpOpen } = useGlobalHotkeys()
  useExecutionHotkeys()
  useEffect(() => {
    startAlertEngine()
  }, [])
  useEffect(() => {
    void loadWorkspace()
      .then((res) => {
        if (res.ok) applyWorkspace(res.doc)
      })
      .finally(() => {
        loadHistorical().then(() => startLive())
      })
  }, [])
  return (
    <div
      className={
        mobile
          ? 'nacs-desk relative h-full flex flex-col pb-7 tt-mobile-shell'
          : 'nacs-desk relative h-full flex flex-col pb-7'
      }
    >
      {/* Cinematic fuchsia terrain under the whole desk */}
      <div className="pointer-events-none absolute inset-0 z-0 overflow-hidden" aria-hidden>
        <OrbitTerrainBackground intensity="strong" opacity={0.72} />
        <div
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(180deg, rgba(5,6,10,0.55) 0%, rgba(5,6,10,0.35) 40%, rgba(5,6,10,0.7) 100%)',
          }}
        />
      </div>

      <header className="relative z-10 nacs-app-header flex items-stretch justify-between gap-3 pr-3 density-compact min-h-[56px] bg-terminal-panel/70 backdrop-blur-md">
        <div className="nacs-header-brand flex items-center pl-1 pr-2 self-stretch">
          <BrandLogo size="sm" showWordmark={false} fullLogo />
        </div>
        <div className="flex items-center gap-2 sm:gap-3 py-2 ml-auto">
          <LocaleSwitcher />
          <button
            type="button"
            className="text-xxs px-2 py-0.5 rounded border border-terminal-border text-terminal-muted"
            onClick={toggleDensity}
          >
            {density === 'scalp' ? 'SCALP' : 'RESEARCH'}
          </button>
          <button
            type="button"
            className="text-xxs px-2 py-0.5 rounded border border-terminal-border text-terminal-muted"
            onClick={() => setHelpOpen(true)}
          >
            ?
          </button>
          <ThemeSwitcher />
          <TradingChatToggleButton />
          <DeskAddControls />
          <ArchiveMenu />
          <WorkspaceMenu />
          <AuthControls />
          <span className="hidden sm:inline text-xxs text-terminal-muted">
            Desk · {BRAND.versionLabel}
          </span>
        </div>
      </header>
      <MobileBanner />
      <div className="relative z-10 flex-1 min-h-0 flex flex-row overflow-hidden">
        <TradingChatRail />
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          <Controls />
          <div className="density-chrome" data-tour="execution-bar">
            <ExecutionBar />
          </div>
          <div
            className="flex-1 bg-transparent overflow-auto min-h-0 flex flex-col"
            data-tour="chart-area"
          >
            <ChartArea />
          </div>
        </div>
      </div>
      <FeedHealthHud />
      <HotkeyHelpOverlay open={helpOpen} onClose={() => setHelpOpen(false)} />
      <OnboardingTour />
      <OnboardingChecklist />
      <PerfGuard />
    </div>
  )
}

function LandingEntry() {
  const setMode = useSessionModeStore((s) => s.setMode)
  const [gateOpen, setGateOpen] = useState(false)
  const [guestEntered, setGuestEntered] = useState(false)

  useEffect(() => {
    if (guestEntered) setMode('guest-readonly')
  }, [guestEntered, setMode])

  if (guestEntered) {
    return (
      <ErrorBoundary name="terminal-guest">
        <TerminalApp />
      </ErrorBoundary>
    )
  }

  return (
    <>
      <LandingPage
        brandName={BRAND.name}
        onRequestAccess={() => setGateOpen(true)}
        onGuest={FEATURES.allowGuest ? () => setGuestEntered(true) : undefined}
      />
      <CredentialsGate
        open={gateOpen}
        onClose={() => setGateOpen(false)}
        LoginScreen={LoginScreen}
        brandName={BRAND.name}
        onSuccess={() => {
          setGateOpen(false)
          setGuestEntered(true)
        }}
      />
    </>
  )
}

function AuthControls() {
  const status = useAuthStore((s) => s.status)
  const user = useAuthStore((s) => s.user)
  const logout = useAuthStore((s) => s.logout)
  const [open, setOpen] = useState(false)

  if (status === 'authenticated' && user) {
    return (
      <div className="relative">
        <button
          type="button"
          className="text-[11px] px-2.5 py-1 rounded border border-terminal-border text-terminal-muted hover:text-terminal-text"
          onClick={() => setOpen((v) => !v)}
        >
          {user.email.split('@')[0]}
        </button>
        {open && (
          <>
            <div className="fixed inset-0 z-[60]" onClick={() => setOpen(false)} />
            <div className="absolute right-0 top-full mt-1 z-[70] min-w-[160px] rounded-md border border-[#2b3139] bg-[#0b0e11] shadow-xl py-1">
              <div className="px-3 py-1.5 text-[10px] text-[#5e6673] border-b border-[#1e2329] truncate">
                {user.email}
              </div>
              <button
                type="button"
                className="block w-full text-left text-[12px] px-3 py-2 text-[#f6465d] hover:bg-[#1e2329]"
                onClick={() => {
                  setOpen(false)
                  void logout()
                }}
              >
                Esci
              </button>
            </div>
          </>
        )}
      </div>
    )
  }

  return (
    <button
      type="button"
      className="text-[11px] px-2.5 py-1 rounded border border-[#E879F9]/50 bg-[#E879F9]/10 text-[#E879F9] hover:bg-[#E879F9]/20 font-medium"
      onClick={() => {
        try {
          sessionStorage.removeItem('nacs-boot-done')
        } catch {
          /* ignore */
        }
        window.location.reload()
      }}
      title="Apri accesso"
    >
      Accedi
    </button>
  )
}

export default function App() {
  const detachCfg = useMemo(() => {
    try {
      return readDetachConfig()
    } catch {
      return null
    }
  }, [])
  const status = useAuthStore((s) => s.status)
  const refreshMe = useAuthStore((s) => s.refreshMe)
  const planId = usePlanStore((s) => s.planId)
  const [bootDone, setBootDone] = useState(() => {
    try {
      return sessionStorage.getItem('nacs-boot-done') === '1'
    } catch {
      return false
    }
  })
  useEffect(() => {
    void refreshMe()
  }, [refreshMe])
  if (!bootDone) {
    return (
      <BootSequence
        planId={planId}
        sessionMode={
          status === 'authenticated'
            ? 'authenticated'
            : status === 'unknown'
              ? 'checking'
              : 'guest'
        }
        onComplete={() => {
          try {
            sessionStorage.setItem('nacs-boot-done', '1')
          } catch {
            /* ignore */
          }
          setBootDone(true)
        }}
      />
    )
  }
  if (status === 'unknown') return <SplashLoader label="Verifica sessione..." />
  if (status !== 'authenticated') {
    return (
      <ErrorBoundary name="landing">
        <LandingEntry />
      </ErrorBoundary>
    )
  }
  if (detachCfg) {
    return (
      <ErrorBoundary name="detached">
        <DetachedSurface config={detachCfg} />
      </ErrorBoundary>
    )
  }
  return (
    <ErrorBoundary name="terminal">
      <TerminalApp />
    </ErrorBoundary>
  )
}

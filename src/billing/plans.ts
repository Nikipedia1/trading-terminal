export type PlanId = 'free' | 'pro' | 'team'

export type BillingCycle = 'monthly' | 'annual'

export type SubscriptionStatus =
  | 'active'
  | 'trialing'
  | 'past_due'
  | 'canceled'
  | 'expired'
  | 'none'

export interface PlanEntitlements {
  paperTrading: boolean
  liveTrading: boolean
  aiAnalyzePerHour: number
  cloudWorkspace: boolean
  teamSeats: number
  prioritySupport: boolean
  opsPanel: boolean
  maxPanels: number
  historyDays: number
  alerts: number
}

export interface PlanDefinition {
  id: PlanId
  name: string
  priceLabel: string
  priceCents: number
  /** Annual total cents (billed yearly); monthly equivalent shown in UI */
  annualPriceCents: number
  blurb: string
  features: string[]
  entitlements: PlanEntitlements
  highlighted?: boolean
}

export const PLANS: Record<PlanId, PlanDefinition> = {
  free: {
    id: 'free',
    name: 'Free',
    priceLabel: '€0',
    priceCents: 0,
    annualPriceCents: 0,
    blurb: 'Desk paper, dati pubblici, analisi base.',
    features: [
      'Desk paper trading',
      'Chart multi-panel',
      'Dati pubblici (spot)',
      'JARVIS AI (quota base)',
      'Telegram OTP opzionale',
    ],
    entitlements: {
      paperTrading: true,
      liveTrading: false,
      aiAnalyzePerHour: 5,
      cloudWorkspace: false,
      teamSeats: 1,
      prioritySupport: false,
      opsPanel: false,
      maxPanels: 6,
      historyDays: 30,
      alerts: 10,
    },
  },
  pro: {
    id: 'pro',
    name: 'Pro',
    priceLabel: '€49 / mese',
    priceCents: 4900,
    annualPriceCents: 47000,
    blurb: 'Live keys, quota AI superiore, workspace cloud.',
    highlighted: true,
    features: [
      'Tutto di Free',
      'Live trading UI + risk gates',
      'API key cifrate (vault browser)',
      'Workspace cloud (KV)',
      'Quota AI più alta',
      'Storico esteso + più alert',
    ],
    entitlements: {
      paperTrading: true,
      liveTrading: true,
      aiAnalyzePerHour: 30,
      cloudWorkspace: true,
      teamSeats: 1,
      prioritySupport: true,
      opsPanel: true,
      maxPanels: 24,
      historyDays: 365,
      alerts: 100,
    },
  },
  team: {
    id: 'team',
    name: 'Team',
    priceLabel: '€149 / mese',
    priceCents: 14900,
    annualPriceCents: 143000,
    blurb: 'Desk condivisi, ruoli, supporto prioritario.',
    features: [
      'Tutto di Pro',
      'Fino a 10 seat (RBAC)',
      'Template layout condivisi',
      'Supporto prioritario',
      'Ops & audit',
      'Quota AI team',
    ],
    entitlements: {
      paperTrading: true,
      liveTrading: true,
      aiAnalyzePerHour: 60,
      cloudWorkspace: true,
      teamSeats: 10,
      prioritySupport: true,
      opsPanel: true,
      maxPanels: 48,
      historyDays: 730,
      alerts: 500,
    },
  },
}

export const PLAN_ORDER: PlanId[] = ['free', 'pro', 'team']

export const PLAN_COMPARE_ROWS: {
  key: string
  label: string
  free: string | boolean
  pro: string | boolean
  team: string | boolean
}[] = [
  { key: 'paper', label: 'Paper trading', free: true, pro: true, team: true },
  { key: 'live', label: 'Live trading UI', free: false, pro: true, team: true },
  { key: 'ai', label: 'Analisi AI / ora', free: '5', pro: '30', team: '60' },
  { key: 'panels', label: 'Pannelli max', free: '6', pro: '24', team: '48' },
  { key: 'history', label: 'Storico (giorni)', free: '30', pro: '365', team: '730' },
  { key: 'alerts', label: 'Alert attivi', free: '10', pro: '100', team: '500' },
  { key: 'cloud', label: 'Workspace cloud', free: false, pro: true, team: true },
  { key: 'vault', label: 'Vault API keys', free: false, pro: true, team: true },
  { key: 'ops', label: 'Ops & audit', free: false, pro: true, team: true },
  { key: 'seats', label: 'Seat team', free: '1', pro: '1', team: '10' },
  { key: 'support', label: 'Supporto prioritario', free: false, pro: true, team: true },
]

export function priceForCycle(
  plan: PlanDefinition,
  cycle: BillingCycle
): {
  label: string
  cents: number
  perMonthLabel: string
  savePercent: number | null
} {
  if (plan.priceCents === 0) {
    return { label: '€0', cents: 0, perMonthLabel: '€0', savePercent: null }
  }
  if (cycle === 'monthly') {
    return {
      label: plan.priceLabel,
      cents: plan.priceCents,
      perMonthLabel: `€${(plan.priceCents / 100).toFixed(0)}`,
      savePercent: null,
    }
  }
  const perMonth = plan.annualPriceCents / 12 / 100
  const monthly = plan.priceCents / 100
  const save = Math.round((1 - perMonth / monthly) * 100)
  return {
    label: `€${(plan.annualPriceCents / 100).toFixed(0)} / anno`,
    cents: plan.annualPriceCents,
    perMonthLabel: `€${perMonth.toFixed(0)}/mese`,
    savePercent: save > 0 ? save : null,
  }
}

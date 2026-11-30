/**
 * Commercial plans – entitlement matrix + public prices (EUR / mese).
 */

export type PlanId = 'free' | 'pro' | 'team'

export interface PlanDefinition {
  id: PlanId
  name: string
  priceLabel: string
  /** EUR cents monthly – used by checkout API catalog */
  priceCents: number
  blurb: string
  features: string[]
  entitlements: {
    paperTrading: boolean
    liveTrading: boolean
    aiAnalyzePerHour: number
    cloudWorkspace: boolean
    teamSeats: number
    prioritySupport: boolean
    opsPanel: boolean
  }
}

export const PLANS: Record<PlanId, PlanDefinition> = {
  free: {
    id: 'free',
    name: 'Free',
    priceLabel: '€0',
    priceCents: 0,
    blurb: 'Desk paper, dati di mercato pubblici, Learn & News.',
    features: [
      'Solo paper trading',
      'Chart + order book + news',
      'Learn academy',
      'AI analyze (quota limitata)',
      'Export workspace locale',
    ],
    entitlements: {
      paperTrading: true,
      liveTrading: false,
      aiAnalyzePerHour: 5,
      cloudWorkspace: false,
      teamSeats: 1,
      prioritySupport: false,
      opsPanel: true,
    },
  },
  pro: {
    id: 'pro',
    name: 'Pro',
    priceLabel: '€49 / mese',
    priceCents: 4900,
    blurb: 'Live keys, quota AI superiore, workspace cloud.',
    features: [
      'Tutto di Free',
      'Live trading UI + risk gates',
      'API key cifrate (vault browser)',
      'Workspace cloud (KV)',
      'Quota AI più alta',
    ],
    entitlements: {
      paperTrading: true,
      liveTrading: true,
      aiAnalyzePerHour: 30,
      cloudWorkspace: true,
      teamSeats: 1,
      prioritySupport: true,
      opsPanel: true,
    },
  },
  team: {
    id: 'team',
    name: 'Team',
    priceLabel: '€149 / mese',
    priceCents: 14900,
    blurb: 'Desk condivisi, ruoli, supporto prioritario.',
    features: [
      'Tutto di Pro',
      'Più seat (RBAC)',
      'Template layout condivisi',
      'Supporto prioritario',
      'Ops & audit',
    ],
    entitlements: {
      paperTrading: true,
      liveTrading: true,
      aiAnalyzePerHour: 60,
      cloudWorkspace: true,
      teamSeats: 10,
      prioritySupport: true,
      opsPanel: true,
    },
  },
}

export const PLAN_ORDER: PlanId[] = ['free', 'pro', 'team']

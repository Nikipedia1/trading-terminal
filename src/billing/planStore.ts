import { create } from 'zustand'
import {
  PLANS,
  type PlanId,
  type BillingCycle,
  type SubscriptionStatus,
} from './plans'

const STORAGE = 'tt-plan:v1'
const SUB_STORAGE = 'tt-sub:v1'
const INV_STORAGE = 'tt-invoices:v1'

export interface InvoiceRecord {
  id: string
  date: number
  planId: PlanId
  amountCents: number
  currency: string
  method: 'paypal' | 'stripe' | 'crypto' | 'manual' | 'other'
  status: 'paid' | 'refunded' | 'failed'
  label: string
}

export interface SubscriptionMeta {
  status: SubscriptionStatus
  cycle: BillingCycle
  cancelAtPeriodEnd: boolean
  currentPeriodEnd: number | null
  trialEndsAt: number | null
  lastPaymentMethod: InvoiceRecord['method'] | null
}

function loadPlan(): PlanId {
  try {
    const raw = localStorage.getItem(STORAGE)
    if (raw === 'pro' || raw === 'team' || raw === 'free') return raw
  } catch {
    /* */
  }
  return 'free'
}

function defaultSub(planId: PlanId): SubscriptionMeta {
  if (planId === 'free') {
    return {
      status: 'none',
      cycle: 'monthly',
      cancelAtPeriodEnd: false,
      currentPeriodEnd: null,
      trialEndsAt: null,
      lastPaymentMethod: null,
    }
  }
  const end = Date.now() + 30 * 24 * 60 * 60 * 1000
  return {
    status: 'active',
    cycle: 'monthly',
    cancelAtPeriodEnd: false,
    currentPeriodEnd: end,
    trialEndsAt: null,
    lastPaymentMethod: null,
  }
}

function loadSub(planId: PlanId): SubscriptionMeta {
  try {
    const raw = localStorage.getItem(SUB_STORAGE)
    if (raw) {
      const parsed = JSON.parse(raw) as SubscriptionMeta
      if (parsed && typeof parsed === 'object') return { ...defaultSub(planId), ...parsed }
    }
  } catch {
    /* */
  }
  return defaultSub(planId)
}

function loadInvoices(): InvoiceRecord[] {
  try {
    const raw = localStorage.getItem(INV_STORAGE)
    if (raw) {
      const list = JSON.parse(raw) as InvoiceRecord[]
      if (Array.isArray(list)) return list.slice(0, 50)
    }
  } catch {
    /* */
  }
  return []
}

interface PlanState {
  planId: PlanId
  sub: SubscriptionMeta
  invoices: InvoiceRecord[]
  setPlan: (id: PlanId) => void
  setCycle: (c: BillingCycle) => void
  setCancelAtPeriodEnd: (v: boolean) => void
  recordInvoice: (
    inv: Omit<InvoiceRecord, 'id' | 'date'> & { id?: string; date?: number }
  ) => void
  markPaidUpgrade: (
    id: Exclude<PlanId, 'free'>,
    method: InvoiceRecord['method'],
    amountCents: number
  ) => void
  canLiveTrade: () => boolean
  aiQuotaHour: () => number
  statusLabel: () => string
}

function persistSub(sub: SubscriptionMeta) {
  try {
    localStorage.setItem(SUB_STORAGE, JSON.stringify(sub))
  } catch {
    /* */
  }
}

export const usePlanStore = create<PlanState>((set, get) => {
  const initialPlan = typeof window !== 'undefined' ? loadPlan() : 'free'
  return {
    planId: initialPlan,
    sub: typeof window !== 'undefined' ? loadSub(initialPlan) : defaultSub('free'),
    invoices: typeof window !== 'undefined' ? loadInvoices() : [],

    setPlan: (id) => {
      try {
        localStorage.setItem(STORAGE, id)
      } catch {
        /* */
      }
      const sub =
        id === 'free'
          ? defaultSub('free')
          : {
              ...get().sub,
              status: 'active' as const,
              cancelAtPeriodEnd: false,
              currentPeriodEnd:
                get().sub.currentPeriodEnd && get().sub.currentPeriodEnd! > Date.now()
                  ? get().sub.currentPeriodEnd
                  : Date.now() + 30 * 24 * 60 * 60 * 1000,
            }
      persistSub(sub)
      set({ planId: id, sub })
    },

    setCycle: (c) => {
      const sub = { ...get().sub, cycle: c }
      persistSub(sub)
      set({ sub })
    },

    setCancelAtPeriodEnd: (v) => {
      if (get().planId === 'free') return
      const sub = {
        ...get().sub,
        cancelAtPeriodEnd: v,
        status: v ? ('canceled' as const) : ('active' as const),
      }
      persistSub(sub)
      set({ sub })
    },

    recordInvoice: (inv) => {
      const row: InvoiceRecord = {
        id: inv.id || `inv_${Date.now()}`,
        date: inv.date || Date.now(),
        planId: inv.planId,
        amountCents: inv.amountCents,
        currency: inv.currency || 'EUR',
        method: inv.method,
        status: inv.status,
        label: inv.label,
      }
      const invoices = [row, ...get().invoices].slice(0, 50)
      try {
        localStorage.setItem(INV_STORAGE, JSON.stringify(invoices))
      } catch {
        /* */
      }
      set({ invoices })
    },

    markPaidUpgrade: (id, method, amountCents) => {
      get().setPlan(id)
      const sub = {
        ...get().sub,
        status: 'active' as const,
        cancelAtPeriodEnd: false,
        lastPaymentMethod: method,
        currentPeriodEnd: Date.now() + 30 * 24 * 60 * 60 * 1000,
      }
      persistSub(sub)
      get().recordInvoice({
        planId: id,
        amountCents,
        currency: 'EUR',
        method,
        status: 'paid',
        label: `Upgrade ${id.toUpperCase()}`,
      })
      set({ sub })
    },

    canLiveTrade: () => PLANS[get().planId].entitlements.liveTrading,
    aiQuotaHour: () => PLANS[get().planId].entitlements.aiAnalyzePerHour,

    statusLabel: () => {
      const { planId, sub } = get()
      if (planId === 'free') return 'Free'
      if (sub.cancelAtPeriodEnd) return 'Attivo · annulla a fine periodo'
      if (sub.status === 'trialing') return 'Prova'
      if (sub.status === 'past_due') return 'Pagamento in ritardo'
      if (sub.status === 'expired') return 'Scaduto'
      if (sub.status === 'canceled') return 'Cancellato a fine periodo'
      return 'Attivo'
    },
  }
})

export function getPlanDefinition(id?: PlanId) {
  return PLANS[id ?? usePlanStore.getState().planId]
}

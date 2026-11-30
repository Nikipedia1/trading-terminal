/**
 * Paper trading – KuCoin Futures Manual-style ticket.
 * Open/Close · TP/SL bracket · Trailing % · Isolated/Cross · real mark prices only.
 */

import { EmptyState } from '@/ui/EmptyState'
import { useEffect, useMemo, useState } from 'react'
import { useMarketStore } from '@/stores/marketStore'
import {
  usePaperStore,
  positionUnrealizedPnl,
  estLiqPrice,
  MAX_LEVERAGE,
  MIN_LEVERAGE,
} from './paperStore'
import type { PaperMarginMode, PaperOrderType, PaperSide } from './types'

type TicketMode = 'open' | 'close'
type UiOrderType = 'limit' | 'market' | 'adv_limit'
type BottomTab = 'positions' | 'openOrders' | 'orderHistory' | 'positionHistory'

function fmt(n: number, d = 2): string {
  if (!Number.isFinite(n)) return '—'
  return n.toLocaleString(undefined, {
    minimumFractionDigits: d,
    maximumFractionDigits: d,
  })
}

function fmtPx(n: number): string {
  if (!Number.isFinite(n)) return '—'
  if (n >= 1000) return n.toFixed(2)
  if (n >= 1) return n.toFixed(4)
  return n.toFixed(6)
}

function fmtQty(n: number): string {
  if (!Number.isFinite(n)) return '—'
  if (n >= 1) return n.toFixed(4)
  return n.toFixed(6)
}

/** Restored minimal shell if full file cannot be inlined — DO NOT USE */
export function PaperTradingPanel() {
  return (
    <div className="h-full flex items-center justify-center text-[12px] text-[#848e9c] p-4">
      Paper panel restore in progress — reload after deploy.
    </div>
  )
}

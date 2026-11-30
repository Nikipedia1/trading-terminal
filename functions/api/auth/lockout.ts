/** Progressive lockout + session invalidation (anti brute-force). */

import { sessionKey } from './_shared'

export async function recordAuthFailure(
  kv: KVNamespace,
  key: string,
  opts?: { windowSec?: number; lockAfter?: number; lockSec?: number }
): Promise<{ locked: boolean; retryAfterSec: number; failures: number }> {
  const windowSec = opts?.windowSec ?? 900
  const lockAfter = opts?.lockAfter ?? 8
  const lockSec = opts?.lockSec ?? 900
  const k = `auth:fail:${key}`
  const raw = await kv.get(k)
  const now = Date.now()
  let failures: number[] = []
  try {
    failures = raw ? (JSON.parse(raw) as number[]) : []
  } catch {
    failures = []
  }
  const cutoff = now - windowSec * 1000
  failures = failures.filter((t) => t > cutoff)
  failures.push(now)
  await kv.put(k, JSON.stringify(failures), { expirationTtl: windowSec + lockSec })
  if (failures.length >= lockAfter) {
    await kv.put(`auth:lock:${key}`, String(now + lockSec * 1000), {
      expirationTtl: lockSec + 60,
    })
    return { locked: true, retryAfterSec: lockSec, failures: failures.length }
  }
  return { locked: false, retryAfterSec: 0, failures: failures.length }
}

export async function clearAuthFailures(kv: KVNamespace, key: string): Promise<void> {
  await kv.delete(`auth:fail:${key}`)
  await kv.delete(`auth:lock:${key}`)
}

export async function isAuthLocked(
  kv: KVNamespace,
  key: string
): Promise<{ locked: boolean; retryAfterSec: number }> {
  const raw = await kv.get(`auth:lock:${key}`)
  if (!raw) return { locked: false, retryAfterSec: 0 }
  const until = Number(raw)
  const now = Date.now()
  if (!Number.isFinite(until) || until <= now) {
    await kv.delete(`auth:lock:${key}`)
    return { locked: false, retryAfterSec: 0 }
  }
  return { locked: true, retryAfterSec: Math.ceil((until - now) / 1000) }
}

export async function destroyAllUserSessions(
  kv: KVNamespace,
  userId: string
): Promise<number> {
  const idxKey = `auth:sessions:user:${userId}`
  const raw = await kv.get(idxKey)
  let n = 0
  try {
    const list = raw ? (JSON.parse(raw) as { token: string }[]) : []
    for (const row of list) {
      if (row?.token) {
        await kv.delete(sessionKey(row.token))
        n++
      }
    }
  } catch {
    /* */
  }
  await kv.delete(idxKey)
  return n
}

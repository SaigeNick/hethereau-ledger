import { FEATURED } from './bannerInfo'
import { resolveAll } from './dictionary'
import { characterCopies } from './profileInfo'
import { computeStats } from './stats'
import { normalizeRegion } from './regions'
import type { Profile } from './types'

/**
 * Anonymous community stats. Only numbers leave the browser: total pulls on the
 * limited board, the pity of each S and, if set, the server region. The key is a hash of the first pull's
 * internal ID, so re-sending replaces the old entry instead of adding a new one.
 */
const OPT_OUT = 'hethereau-ledger.statsOptOut'
const SENT = 'hethereau-ledger.statsSent'
const MIN_PULLS = 10

export interface Totals {
  players: number
  pulls: number
  sCount: number
  hist: number[]
  avgs: number[]
  /** Players who sent what they own; missing on old cached aggregates. */
  ownPlayers?: number
  /** own[characterId][awakening] = how many players have that character at that level. */
  own?: Record<string, number[]>
}
export interface Aggregate extends Totals {
  /** Per server region (EU, AM, AS, SEA); missing on old cached aggregates. */
  regions?: Record<string, Totals>
  updatedAt: number
}

export function statsOptedOut() {
  try {
    return localStorage.getItem(OPT_OUT) === '1'
  } catch {
    return true
  }
}
export function setStatsOptOut(v: boolean) {
  try {
    if (v) localStorage.setItem(OPT_OUT, '1')
    else localStorage.removeItem(OPT_OUT)
  } catch {
    /* ignore */
  }
}

async function sha256(text: string) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

const keyOf = (seed: string) => sha256('hl-stats-v1:' + seed)

/**
 * Deletes the numbers already sent for these profiles. Never throws.
 * The key comes from the history itself, so a profile that `keep` still holds
 * (a copy of the same account) keeps its entry on the server.
 */
export async function withdraw(profiles: Profile[], keep: Profile[] = []) {
  const kept = new Set<string>()
  for (const p of keep) {
    const sum = summarize(p)
    if (sum) kept.add(sum.seed)
  }
  const sent: Record<string, string> = (() => {
    try {
      return JSON.parse(localStorage.getItem(SENT) ?? '{}')
    } catch {
      return {}
    }
  })()
  for (const p of profiles) {
    try {
      const sum = summarize(p)
      if (!sum || kept.has(sum.seed)) continue
      const key = await keyOf(sum.seed)
      const res = await fetch('/api/stats?key=' + key, { method: 'DELETE' })
      if (res.ok) delete sent[key]
    } catch {
      /* offline: the entry expires on its own after 180 days */
    }
  }
  try {
    localStorage.setItem(SENT, JSON.stringify(sent))
  } catch {
    /* ignore */
  }
}

/**
 * Limited S characters this profile owns, with their Awakening level (copies − 1, up to 6).
 * Limited means featured on a limited banner: the known list plus any S pulled there (no 50/50).
 */
export function limitedOwned(profile: Profile): Record<string, number> {
  const limited = new Set(Object.values(FEATURED))
  for (const r of resolveAll(profile.records.Lottery_LimitedCharacter)) if (r.rank === 'S' && r.rewardType === 'character') limited.add(r.rewardId)
  const out: Record<string, number> = {}
  for (const c of characterCopies(profile)) if (limited.has(c.id) && c.total > 0) out[c.id] = Math.min(6, c.total - 1)
  return out
}

/** What would be sent for this profile, or null when there is nothing worth sending. */
export function summarize(profile: Profile) {
  if (profile.name === 'Demo' || profile.gameUid === 'demo') return null
  const recs = profile.records.Lottery_LimitedCharacter.filter((r) => !r.manual && r.kind !== 'manual')
  if (!recs.length) return null
  const s = computeStats('Lottery_LimitedCharacter', resolveAll(recs))
  if (s.totalPulls < MIN_PULLS) return null
  const first = [...recs].sort((a, b) => (a.time < b.time ? -1 : a.time > b.time ? 1 : 0))[0]
  return { seed: first.uid, pulls: s.totalPulls, pities: s.sDrops.map((d) => d.pity).slice(-200), region: normalizeRegion(profile.region), own: limitedOwned(profile) }
}

/**
 * The server copy can disappear without this browser knowing: it expires, or
 * another device deletes a copy of the same account. So numbers are re-sent
 * every few days even when nothing changed (one small write each time).
 */
const REFRESH_MS = 3 * 86_400_000

/** Sends this profile's numbers if they changed or were last sent a while ago. Never throws. */
export async function contribute(profile: Profile) {
  try {
    if (statsOptedOut()) return
    const sum = summarize(profile)
    if (!sum) return
    const key = await keyOf(sum.seed)
    const ownSig = Object.entries(sum.own)
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([id, lv]) => `${id}.${lv}`)
      .join(',')
    const sig = `${key}:${sum.pulls}:${sum.pities.join(',')}:${sum.region ?? ''}:${ownSig}`
    const sent: Record<string, string> = JSON.parse(localStorage.getItem(SENT) ?? '{}')
    const [lastSig, lastAt] = (sent[key] ?? '').split('@')
    if (lastSig === sig && Date.now() - Number(lastAt || 0) < REFRESH_MS) return
    const res = await fetch('/api/stats', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ key, pulls: sum.pulls, pities: sum.pities, region: sum.region, own: sum.own }),
    })
    if (res.ok) {
      sent[key] = `${sig}@${Date.now()}`
      localStorage.setItem(SENT, JSON.stringify(sent))
    }
  } catch {
    /* offline or blocked: try again next visit */
  }
}

export async function fetchAggregate(): Promise<Aggregate | null> {
  try {
    const res = await fetch('/api/stats')
    if (!res.ok) return null
    const a = (await res.json()) as Aggregate
    return Array.isArray(a?.hist) && Array.isArray(a?.avgs) ? a : null
  } catch {
    return null
  }
}

/** Share of players whose average S pity is higher (worse) than `avg`, 0..1. */
export function luckierThan(avgs: number[], avg: number) {
  if (!avgs.length) return null
  let lo = 0
  let hi = avgs.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (avgs[mid] <= avg) lo = mid + 1
    else hi = mid
  }
  return (avgs.length - lo) / avgs.length
}

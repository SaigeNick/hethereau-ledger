import { slotKey, type ParsedExport } from './importer'
import type { Profile, StoreState } from './types'

/**
 * Catches history from another game account before it lands in the open profile.
 *
 * The command sends no game UID, and an exporter file only carries one, so a
 * profile without a UID used to take any file it was given. Two accounts never
 * pull in the same second, so if the profile already has pulls in the time span
 * of the new ones and not a single one of them lines up, it is someone else.
 */

/** Rows of the profile inside the new rows' time span needed before we judge. */
const MIN_OVERLAP = 3

/** Profile the import would land in, mirroring importParsed's choice. */
export function importTarget(state: StoreState, parsed: Pick<ParsedExport, 'gameUid'>): { profile: Profile | null; auto: boolean } {
  const active = state.profiles.find((p) => p.id === state.activeId) ?? state.profiles[0]
  if (parsed.gameUid) {
    const owner = state.profiles.find((p) => p.gameUid === parsed.gameUid)
    if (owner) return { profile: owner, auto: true }
    // A known other account: importParsed already gives it its own profile.
    if (active.gameUid) return { profile: null, auto: true }
  }
  return { profile: active, auto: false }
}

/** True when the new rows and the profile's history cover the same time but share no pull. */
export function historyClashes(profile: Profile, parsed: Pick<ParsedExport, 'pool' | 'records'>): boolean {
  const incoming = parsed.records.filter((r) => !r.manual)
  if (!incoming.length) return false
  const keys = incoming.map(slotKey)
  const times = keys.map((k) => k.split('|')[1]).sort()
  const from = times[0]
  const to = times[times.length - 1]
  const mine = (profile.records[parsed.pool] ?? []).filter((r) => !r.manual).map(slotKey)
  const inSpan = mine.filter((k) => {
    const t = k.split('|')[1]
    return t >= from && t <= to
  })
  if (inSpan.length < MIN_OVERLAP) return false
  const have = new Set(inSpan)
  return !keys.some((k) => have.has(k))
}

/** True when this import should be confirmed before it goes into the open profile. */
export function needsConfirm(state: StoreState, parsed: ParsedExport): boolean {
  const { profile, auto } = importTarget(state, parsed)
  if (auto || !profile) return false
  return historyClashes(profile, parsed)
}

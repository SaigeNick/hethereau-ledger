import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { accountMatch, mergeRecords, normalizePools, type ParsedExport } from './importer'
import { emptyRecords, POOL_IDS, type ArcGoal, type MaterialGoal, type PoolId, type Profile, type PullRecord, type SharedSnapshot, type StoreState } from './types'

const KEY = 'hethereau-ledger.v1'
let askedPersist = false

export function newId(len = 8) {
  const a = new Uint8Array(len)
  crypto.getRandomValues(a)
  return Array.from(a, (b) => 'abcdefghijkmnpqrstuvwxyz23456789'[b % 32]).join('')
}

function newProfile(name: string): Profile {
  return { id: newId(), name, records: emptyRecords(), updatedAt: new Date().toISOString() }
}

/** Repairs data saved before the time fix: exporter and sync copies of one pull become one row. */
export function normalizeState(s: StoreState): StoreState {
  return { ...s, profiles: s.profiles.map((p) => ({ ...p, records: normalizePools({ ...emptyRecords(), ...p.records }) })) }
}

function load(): StoreState {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) {
      const s = JSON.parse(raw)
      if (isStoreState(s) && s.profiles.length) return normalizeState(s)
    }
  } catch {
    /* storage can be blocked; start fresh */
  }
  const p = newProfile('')
  return { version: 1, activeId: p.id, profiles: [p] }
}

export interface ImportOutcome {
  pool: PoolId
  added: number
  duplicates: number
  profileId: string
  createdProfile: boolean
}

interface StoreApi {
  state: StoreState
  active: Profile
  saveFailed: boolean
  importParsed: (parsed: ParsedExport) => ImportOutcome
  addManual: (pool: PoolId, rows: PullRecord[]) => void
  removeRecord: (pool: PoolId, uid: string) => void
  clearPool: (pool: PoolId) => void
  updateProfile: (id: string, patch: Partial<Profile>) => void
  addProfile: (name: string) => void
  switchProfile: (id: string) => void
  deleteProfile: (id: string) => void
  replaceAll: (s: StoreState) => void
  /** Saves a shared profile on this device, or refreshes the copy made earlier. */
  adoptShare: (shareId: string, snap: SharedSnapshot) => string
  /** Marks achievements done or not on the active profile. */
  setAchievements: (ids: string[], done: boolean) => void
  /** Sets the hand correction for a character's copies (added on top of what history shows). */
  setCharacterManual: (id: string, manual: number) => void
  /** Marks an event skin owned or not; undefined goes back to automatic. */
  setSkin: (id: string, owned: boolean | undefined) => void
  /** Adds or replaces the planner goal for a character. */
  setMaterialGoal: (goal: MaterialGoal) => void
  removeMaterialGoal: (char: string) => void
  /** Adds or replaces the planner goal for an Arc. */
  setArcGoal: (goal: ArcGoal) => void
  removeArcGoal: (arc: string) => void
  /** How many of an item the player has; 0 clears it. */
  setMaterialHave: (item: string, count: number) => void
}

const Ctx = createContext<StoreApi | null>(null)

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<StoreState>(load)
  const ref = useRef(state)
  const [saveFailed, setSaveFailed] = useState(false)

  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(state))
      setSaveFailed(false)
      // Ask the browser not to evict this site's storage once there is history worth keeping.
      if (!askedPersist && state.profiles.some((p) => POOL_IDS.some((id) => p.records[id].length)) && navigator.storage?.persist) {
        askedPersist = true
        navigator.storage.persisted?.().then((done) => done || navigator.storage.persist()).catch(() => {})
      }
    } catch {
      setSaveFailed(true)
    }
  }, [state])

  const api = useMemo<StoreApi>(() => {
    const commit = (next: StoreState) => {
      ref.current = next
      setState(next)
    }
    const cur = () => ref.current
    const activeOf = (s: StoreState) => s.profiles.find((p) => p.id === s.activeId) ?? s.profiles[0]
    const bury = (s: StoreState, profiles: string[], records: string[]): StoreState['tombstones'] => {
      const t = s.tombstones ?? { profiles: [], records: [] }
      return { profiles: [...t.profiles, ...profiles].slice(-500), records: [...t.records, ...records].slice(-20000) }
    }
    const patch = (id: string, fn: (p: Profile) => Profile) => {
      const s = cur()
      commit({ ...s, profiles: s.profiles.map((p) => (p.id === id ? { ...fn(p), updatedAt: new Date().toISOString() } : p)) })
    }

    return {
      state,
      active: activeOf(state),
      saveFailed,
      importParsed(parsed) {
        const s = cur()
        let profiles = s.profiles
        let target = activeOf(s)
        let created = false
        if (parsed.gameUid) {
          const incoming = { [parsed.pool]: parsed.records }
          const owner =
            profiles.find((p) => p.gameUid === parsed.gameUid) ??
            // A profile filled by the command has no UID yet: find it by its pulls.
            (accountMatch(target.records, incoming) === 'different'
              ? profiles.find((p) => !p.gameUid && accountMatch(p.records, incoming) === 'same')
              : undefined)
          if (owner) target = owner
          else if (target.gameUid || accountMatch(target.records, incoming) === 'different') {
            // A different game account: give it its own profile.
            target = { ...newProfile(''), gameUid: parsed.gameUid }
            profiles = [...profiles, target]
            created = true
          }
        }
        const merged = mergeRecords(target.records[parsed.pool], parsed.records)
        const updated: Profile = {
          ...target,
          gameUid: target.gameUid ?? parsed.gameUid,
          region: parsed.region ?? target.region,
          records: { ...target.records, [parsed.pool]: merged.records },
          updatedAt: new Date().toISOString(),
        }
        commit({ ...s, activeId: updated.id, profiles: profiles.map((p) => (p.id === updated.id ? updated : p)) })
        return { pool: parsed.pool, added: merged.added, duplicates: merged.duplicates, profileId: updated.id, createdProfile: created }
      },
      addManual: (pool, rows) =>
        patch(activeOf(cur()).id, (p) => ({ ...p, records: { ...p.records, [pool]: mergeRecords(p.records[pool], rows).records } })),
      removeRecord(pool, uid) {
        commit({ ...cur(), tombstones: bury(cur(), [], [uid]) })
        patch(activeOf(cur()).id, (p) => ({ ...p, records: { ...p.records, [pool]: p.records[pool].filter((r) => r.uid !== uid) } }))
      },
      clearPool(pool) {
        const s = cur()
        commit({ ...s, tombstones: bury(s, [], activeOf(s).records[pool].map((r) => r.uid)) })
        patch(activeOf(cur()).id, (p) => ({ ...p, records: { ...p.records, [pool]: [] } }))
      },
      updateProfile: (id, fields) => patch(id, (p) => ({ ...p, ...fields })),
      addProfile(name) {
        const s = cur()
        const p = newProfile(name)
        commit({ ...s, activeId: p.id, profiles: [...s.profiles, p] })
      },
      switchProfile: (id) => commit({ ...cur(), activeId: id }),
      deleteProfile(id) {
        const s = cur()
        const rest = s.profiles.filter((p) => p.id !== id)
        const profiles = rest.length ? rest : [newProfile('')]
        commit({ ...s, tombstones: bury(s, [id], []), profiles, activeId: profiles.some((p) => p.id === s.activeId) ? s.activeId : profiles[0].id })
      },
      replaceAll: (s) => commit(normalizeState(s)),
      setCharacterManual(id, manual) {
        patch(activeOf(cur()).id, (p) => {
          const chars = { ...(p.collection?.chars ?? {}) }
          if (manual === 0) delete chars[id]
          else chars[id] = manual
          return { ...p, collection: { ...p.collection, chars } }
        })
      },
      setMaterialGoal(goal) {
        patch(activeOf(cur()).id, (p) => {
          const goals = [...(p.materials?.goals ?? [])]
          const i = goals.findIndex((g) => g.char === goal.char)
          if (i < 0) goals.push(goal)
          else goals[i] = goal
          return { ...p, materials: { ...p.materials, goals } }
        })
      },
      removeMaterialGoal(char) {
        patch(activeOf(cur()).id, (p) => ({ ...p, materials: { ...p.materials, goals: (p.materials?.goals ?? []).filter((g) => g.char !== char) } }))
      },
      setArcGoal(goal) {
        patch(activeOf(cur()).id, (p) => {
          const arcGoals = [...(p.materials?.arcGoals ?? [])]
          const i = arcGoals.findIndex((g) => g.arc === goal.arc)
          if (i < 0) arcGoals.push(goal)
          else arcGoals[i] = goal
          return { ...p, materials: { ...p.materials, arcGoals } }
        })
      },
      removeArcGoal(arc) {
        patch(activeOf(cur()).id, (p) => ({ ...p, materials: { ...p.materials, arcGoals: (p.materials?.arcGoals ?? []).filter((g) => g.arc !== arc) } }))
      },
      setMaterialHave(item, count) {
        patch(activeOf(cur()).id, (p) => {
          const have = { ...(p.materials?.have ?? {}) }
          if (count > 0) have[item] = Math.floor(count)
          else delete have[item]
          return { ...p, materials: { ...p.materials, have } }
        })
      },
      setSkin(id, owned) {
        patch(activeOf(cur()).id, (p) => {
          const skins = { ...(p.collection?.skins ?? {}) }
          if (owned === undefined) delete skins[id]
          else skins[id] = owned
          return { ...p, collection: { ...p.collection, skins } }
        })
      },
      setAchievements(ids, done) {
        patch(activeOf(cur()).id, (p) => {
          const set = new Set(p.achievements ?? [])
          for (const id of ids) {
            if (done) set.add(id)
            else set.delete(id)
          }
          return { ...p, achievements: [...set] }
        })
      },
      adoptShare(shareId, snap) {
        const s = cur()
        const existing = s.profiles.find((p) => p.source === shareId)
        const records = normalizePools({ ...emptyRecords(), ...snap.records })
        const now = new Date().toISOString()
        if (existing) {
          const updated = { ...existing, name: snap.name || existing.name, region: snap.region, records, updatedAt: now }
          commit({ ...s, activeId: existing.id, profiles: s.profiles.map((p) => (p.id === existing.id ? updated : p)) })
          return existing.id
        }
        const p: Profile = { ...newProfile(snap.name), region: snap.region, records, source: shareId, updatedAt: now }
        // Replace the untouched starter profile instead of keeping an empty one around.
        const keep = s.profiles.filter((x) => x.name || x.gameUid || POOL_IDS.some((id) => x.records[id].length))
        commit({ ...s, activeId: p.id, profiles: [...keep, p] })
        return p.id
      },
    }
  }, [state, saveFailed])

  return <Ctx.Provider value={api}>{children}</Ctx.Provider>
}

export function useStore() {
  const v = useContext(Ctx)
  if (!v) throw new Error('StoreProvider missing')
  return v
}

export function isStoreState(x: any): x is StoreState {
  return !!x && x.version === 1 && Array.isArray(x.profiles) && typeof x.activeId === 'string'
}

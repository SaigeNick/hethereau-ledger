import { describe, expect, it } from 'vitest'
import { importTarget, needsConfirm } from './importGuard'
import { emptyRecords, type Profile, type PullRecord, type StoreState } from './types'

const pool = 'Lottery_LimitedCharacter' as const

/** A ten-pull at `time`, rows ordered like the game: ord 0 is the newest. */
function tenPull(time: string, uid: (ord: number) => string): PullRecord[] {
  return Array.from({ length: 10 }, (_, ord) => ({
    uid: uid(ord), pool, time, ord, kind: 'dice', rewardType: 'item', rewardId: 'dice_ticket_02', name: 'x', rank: 'B' as const,
  }))
}
/** Command rows carry .NET ticks (UTC) in their uid, like the real decoder writes them. */
const ticks = (time: string) => BigInt(Date.parse(time.replace(' ', 'T') + 'Z')) * 10_000n + 621_355_968_000_000_000n
const fromCommand = (time: string) => tenPull(time, (o) => `${pool}:${ticks(time)}:${o}`)
const fromExporter = (time: string) => tenPull(time, (o) => `hash-${time}-${o}`)

function profile(id: string, records: PullRecord[], gameUid?: string): Profile {
  return { id, name: id, gameUid, records: { ...emptyRecords(), [pool]: records }, updatedAt: '' }
}
function state(active: Profile, ...rest: Profile[]): StoreState {
  return { version: 1, activeId: active.id, profiles: [active, ...rest] }
}

// Sol's history, imported with the command: no game UID at all.
const sol = profile('sol', [...fromCommand('2026-11-10 20:00:00'), ...fromCommand('2026-11-20 21:30:00')])

describe('import guard', () => {
  it('asks before another account\'s file lands in a profile without a UID', () => {
    const danylo = { pool, gameUid: '215200527350', records: [...fromExporter('2026-11-12 18:00:00'), ...fromExporter('2026-11-25 19:00:00')], warnings: [] }
    expect(needsConfirm(state(sol), danylo)).toBe(true)
  })

  it('lets the same account\'s file through even though the command sent no UID', () => {
    const own = { pool, gameUid: '700000000001', records: [...fromExporter('2026-11-20 21:30:00'), ...fromExporter('2026-11-26 10:00:00')], warnings: [] }
    expect(needsConfirm(state(sol), own)).toBe(false)
  })

  it('lets newer pulls through when they do not overlap the history', () => {
    const later = { pool, records: fromCommand('2026-11-27 12:00:00'), warnings: [] }
    expect(needsConfirm(state(sol), later)).toBe(false)
  })

  it('never asks for an empty profile', () => {
    const fresh = profile('new', [])
    expect(needsConfirm(state(fresh), { pool, records: fromCommand('2026-11-10 20:00:00'), warnings: [] })).toBe(false)
  })

  it('asks when a UID-less command run clashes with a profile that has a UID', () => {
    const mine = profile('me', fromExporter('2026-11-12 18:00:00'), '215200527350')
    const solsRun = { pool, records: [...fromCommand('2026-11-10 20:00:00'), ...fromCommand('2026-11-20 21:30:00')], warnings: [] }
    expect(needsConfirm(state(mine), solsRun)).toBe(true)
  })

  it('leaves files with a known UID to the automatic routing', () => {
    const mine = profile('me', fromExporter('2026-11-12 18:00:00'), '215200527350')
    const file = { pool, gameUid: '215200527350', records: fromExporter('2026-11-12 18:00:00'), warnings: [] }
    expect(importTarget(state(sol, mine), file)).toMatchObject({ auto: true, profile: { id: 'me' } })
    expect(needsConfirm(state(sol, mine), file)).toBe(false)
  })
})

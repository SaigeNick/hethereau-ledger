import { describe, expect, it } from 'vitest'
import { accountMatch } from './importer'
import type { PullRecord } from './types'

const rec = (time: string, ord = 0): PullRecord => ({
  uid: Math.random().toString(36),
  pool: 'Lottery_LimitedCharacter',
  time,
  ord,
  kind: 'dice',
  rewardType: 'item',
  rewardId: 'x',
  name: 'x',
  rank: 'B',
})
const day = (d: number, s = 0) => `2026-06-${String(d).padStart(2, '0')} 10:00:${String(s).padStart(2, '0')}`
const pool = (rows: PullRecord[]) => ({ Lottery_LimitedCharacter: rows })

describe('accountMatch', () => {
  const mine = Array.from({ length: 10 }, (_, i) => rec(day(i + 1)))

  it('sees the same account when the new pulls repeat saved ones', () => {
    const next = [...mine.slice(5).map((r) => rec(r.time)), rec(day(20))]
    expect(accountMatch(pool(mine), pool(next))).toBe('same')
  })

  it('sees another account when nothing lines up over the same days', () => {
    const hers = Array.from({ length: 10 }, (_, i) => rec(day(i + 1, 30)))
    expect(accountMatch(pool(mine), pool(hers))).toBe('different')
  })

  it('survives a pull that happened to share a second', () => {
    const hers = Array.from({ length: 10 }, (_, i) => rec(day(i + 1, i === 3 ? 0 : 30)))
    expect(accountMatch(pool(mine), pool(hers))).toBe('different')
  })

  it('cannot tell from an empty profile or pulls after the saved history', () => {
    expect(accountMatch(pool([]), pool(mine))).toBe('unknown')
    expect(accountMatch(pool(mine), pool([rec(day(25)), rec(day(26))]))).toBe('unknown')
  })
})

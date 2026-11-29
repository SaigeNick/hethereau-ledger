import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { contribute, limitedOwned, withdraw } from './globalStats'
import { emptyRecords, type Profile, type PullRecord } from './types'

const store = new Map<string, string>()
const calls: { method: string; url: string }[] = []

beforeEach(() => {
  store.clear()
  calls.length = 0
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  })
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    calls.push({ method: init?.method ?? 'GET', url })
    return new Response(null, { status: 204 })
  })
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

function profile(id: string, firstUid: string): Profile {
  const recs: PullRecord[] = []
  for (let i = 0; i < 12; i++) {
    recs.push({
      uid: i === 0 ? firstUid : `${firstUid}-${i}`,
      pool: 'Lottery_LimitedCharacter',
      time: `2026-06-10 10:00:${String(10 + i)}`,
      ord: 0,
      kind: 'dice',
      rewardType: 'item',
      rewardId: 'x',
      name: 'x',
      rank: 'B',
    })
  }
  return { id, name: id, records: { ...emptyRecords(), Lottery_LimitedCharacter: recs }, updatedAt: '' }
}

describe('community stats', () => {
  it('re-sends unchanged numbers after a few days, so a lost server copy comes back', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-11-01T10:00:00Z'))
    const p = profile('a', 'first')
    await contribute(p)
    await contribute(p)
    expect(calls.filter((c) => c.method === 'POST')).toHaveLength(1)
    vi.setSystemTime(new Date('2026-11-05T10:00:00Z'))
    await contribute(p)
    expect(calls.filter((c) => c.method === 'POST')).toHaveLength(2)
  })

  it('re-sends entries saved by the old format (no time stamp)', async () => {
    const p = profile('a', 'first')
    await contribute(p)
    const sent = JSON.parse(store.get('hethereau-ledger.statsSent')!)
    for (const k of Object.keys(sent)) sent[k] = sent[k].split('@')[0]
    store.set('hethereau-ledger.statsSent', JSON.stringify(sent))
    await contribute(p)
    expect(calls.filter((c) => c.method === 'POST')).toHaveLength(2)
  })

  it('keeps the server entry when another profile holds the same account', async () => {
    await withdraw([profile('copy', 'same')], [profile('main', 'same')])
    expect(calls.filter((c) => c.method === 'DELETE')).toHaveLength(0)
    await withdraw([profile('copy', 'same')], [profile('other', 'different')])
    expect(calls.filter((c) => c.method === 'DELETE')).toHaveLength(1)
  })
  it('sends owned limited characters with their Awakening level', async () => {
    const p = profile('a', 'first')
    const elyms = (t: string) => ({ ...p.records.Lottery_LimitedCharacter[0], uid: t, time: t, rewardType: 'character', rewardId: '1090', name: '1090', rank: 'S' as const })
    p.records.Lottery_LimitedCharacter.push(elyms('2026-06-11 10:00:00'), elyms('2026-06-12 10:00:00'))
    expect(limitedOwned(p)).toEqual({ '1090': 1 })
    let body: any = null
    vi.stubGlobal('fetch', async (_url: string, init?: RequestInit) => {
      if (init?.method === 'POST') body = JSON.parse(String(init.body))
      return new Response(null, { status: 204 })
    })
    await contribute(p)
    expect(body.own).toEqual({ '1090': 1 })
  })
})

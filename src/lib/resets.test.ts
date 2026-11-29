import { describe, expect, it } from 'vitest'
import { guessRegion, nextDaily, nextWeekly } from './resets'

describe('resets', () => {
  it('EU daily reset is 04:00 UTC (05:00 in Slovakia in winter)', () => {
    expect(new Date(nextDaily('EU', Date.UTC(2026, 10, 29, 3, 59))).toISOString()).toBe('2026-11-29T04:00:00.000Z')
    expect(new Date(nextDaily('EU', Date.UTC(2026, 10, 29, 4, 0))).toISOString()).toBe('2026-11-30T04:00:00.000Z')
  })

  it('Asia resets at 05:00 UTC+8 and America at 05:00 UTC-5', () => {
    expect(new Date(nextDaily('AS', Date.UTC(2026, 10, 29, 12))).toISOString()).toBe('2026-11-29T21:00:00.000Z')
    expect(new Date(nextDaily('AM', Date.UTC(2026, 10, 29, 12))).toISOString()).toBe('2026-11-30T10:00:00.000Z')
  })

  it('weekly reset lands on Monday server time', () => {
    // Sunday 29 Nov 2026 → Monday 30 Nov.
    expect(new Date(nextWeekly('EU', Date.UTC(2026, 10, 29, 12))).toISOString()).toBe('2026-11-30T04:00:00.000Z')
    // Monday after the reset → next Monday.
    expect(new Date(nextWeekly('EU', Date.UTC(2026, 10, 30, 5))).toISOString()).toBe('2026-12-07T04:00:00.000Z')
    // Asia: Monday 05:00 UTC+8 is Sunday 21:00 UTC.
    expect(new Date(nextWeekly('AS', Date.UTC(2026, 10, 29, 12))).toISOString()).toBe('2026-11-29T21:00:00.000Z')
  })

  it('guesses the server from the time zone', () => {
    expect(guessRegion('Europe/Bratislava')).toBe('EU')
    expect(guessRegion('America/New_York')).toBe('AM')
    expect(guessRegion('Asia/Manila')).toBe('SEA')
    expect(guessRegion('Asia/Tokyo')).toBe('AS')
  })
})

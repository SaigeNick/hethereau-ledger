import type { Region } from './regions'

/**
 * Daily reset is 05:00 server time, the weekly one 05:00 on Monday.
 * Server clocks: Europe UTC+1 (reset at 05:00 in Central Europe in winter,
 * confirmed by an EU player), America UTC-5, Asia and Southeast Asia UTC+8.
 */
export const SERVER_UTC_OFFSET: Record<Region, number> = { EU: 1, AM: -5, AS: 8, SEA: 8 }
const RESET_HOUR = 5
const DAY = 86_400_000

/** The next daily reset after `now`, as a timestamp. */
export function nextDaily(region: Region, now = Date.now()) {
  const off = SERVER_UTC_OFFSET[region] * 3_600_000
  const local = new Date(now + off)
  let at = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate(), RESET_HOUR)
  if (at <= now + off) at += DAY
  return at - off
}

/** The next weekly reset (Monday 05:00 server time) after `now`. */
export function nextWeekly(region: Region, now = Date.now()) {
  const off = SERVER_UTC_OFFSET[region] * 3_600_000
  let at = nextDaily(region, now)
  while (new Date(at + off).getUTCDay() !== 1) at += DAY
  return at
}

/** A first guess at the server from the browser's time zone, for people who haven't picked one. */
export function guessRegion(timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone ?? ''): Region {
  if (timeZone.startsWith('America/')) return 'AM'
  if (/^Asia\/(Bangkok|Jakarta|Ho_Chi_Minh|Saigon|Kuala_Lumpur|Singapore|Manila|Makassar|Pontianak|Jayapura|Phnom_Penh|Vientiane|Yangon|Brunei|Kuching|Dili)$/.test(timeZone)) return 'SEA'
  if (timeZone.startsWith('Asia/') || timeZone.startsWith('Australia/') || timeZone.startsWith('Pacific/')) return 'AS'
  return 'EU'
}

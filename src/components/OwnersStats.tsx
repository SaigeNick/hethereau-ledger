import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { FEATURED } from '../lib/bannerInfo'
import { lookup } from '../lib/dictionary'
import { contribute, fetchAggregate, limitedOwned, type Aggregate, type Totals } from '../lib/globalStats'
import { useI18n } from '../lib/i18n'
import { normalizeRegion, REGION_NAMES, REGIONS, type Region } from '../lib/regions'
import type { Profile } from '../lib/types'
import { Portrait } from './Portrait'

/** Same floor as the luck card: fewer players would make single people recognisable. */
const MIN_PLAYERS = 10

const TEXT = {
  uk: {
    lead: 'Скільки гравців мають кожного лімітованого S-персонажа і з яким Пробудженням. Рахуються лише ті, хто бере участь у загальній статистиці.',
    have: (p: number) => `є в ${p}% гравців`,
    deeper: (p: number) => `${p}% власників мають Пробудження 1+`,
    you: (l: number) => `У вас: Пробудження ${l}`,
    youNot: 'У вас ще немає',
    few: (n: number) => `Поки замало даних: ${n} з ${MIN_PLAYERS} гравців. Щойно набереться більше, тут з’явиться статистика.`,
    loading: 'Завантажую статистику…',
    failed: 'Не вдалося завантажити статистику. Спробуйте пізніше.',
    all: 'Усі',
    regionAria: 'Регіон',
    players: (n: number) => `Гравців у вибірці: ${n}`,
    foot: 'Анонімно: на сервер ідуть лише числа.',
    more: 'Докладніше',
  },
  en: {
    lead: 'How many players own each limited S-Class character, and at what Awakening. Only players who take part in community stats are counted.',
    have: (p: number) => `owned by ${p}% of players`,
    deeper: (p: number) => `${p}% of owners have Awakening 1+`,
    you: (l: number) => `You: Awakening ${l}`,
    youNot: 'You don’t have them yet',
    few: (n: number) => `Not enough data yet: ${n} of ${MIN_PLAYERS} players. The numbers show up once more people join.`,
    loading: 'Loading stats…',
    failed: 'Couldn’t load the stats. Please try again later.',
    all: 'All',
    regionAria: 'Region',
    players: (n: number) => `Players counted: ${n}`,
    foot: 'Anonymous: only numbers are sent.',
    more: 'Details',
  },
}

export function OwnersStats({ profile }: { profile: Profile }) {
  const { lang } = useI18n()
  const x = TEXT[lang]
  const [agg, setAgg] = useState<Aggregate | null | 'failed'>(null)
  const [picked, setPicked] = useState<Region | 'all' | null>(null)
  const mine = useMemo(() => limitedOwned(profile), [profile])

  useEffect(() => {
    let alive = true
    contribute(profile).finally(() => fetchAggregate().then((a) => alive && setAgg(a ?? 'failed')))
    return () => {
      alive = false
    }
  }, [profile])

  if (agg === null) return <p className="muted">{x.loading}</p>
  if (agg === 'failed') return <p className="muted">{x.failed}</p>

  const region = normalizeRegion(profile.region)
  const own = region && (agg.regions?.[region]?.ownPlayers ?? 0) >= MIN_PLAYERS ? region : 'all'
  const sel = picked ?? own
  const data: Totals | undefined = sel === 'all' ? agg : agg.regions?.[sel]
  const players = data?.ownPlayers ?? 0
  const counts = data?.own ?? {}

  // Newest banners first: the featured list is in release order.
  const ids = [...new Set([...Object.values(FEATURED).reverse(), ...Object.keys(counts)])].filter((id) => lookup(id))
  const rows = ids.map((id) => {
    const levels = counts[id] ?? Array(7).fill(0)
    const owners = levels.reduce((a, b) => a + b, 0)
    const deeper = levels.slice(1).reduce((a, b) => a + b, 0)
    return { id, name: lookup(id)!.name, owners, deeper, share: players ? owners / players : 0 }
  })

  return (
    <section className="owners" aria-label={x.lead}>
      <div className="owners-top">
        <p className="muted">{x.lead}</p>
        <div className="seg seg--sm" role="radiogroup" aria-label={x.regionAria}>
          {(['all', ...REGIONS] as const).map((r) => (
            <button key={r} type="button" role="radio" aria-checked={sel === r} className={sel === r ? 'is-on' : ''} onClick={() => setPicked(r)} title={r === 'all' ? undefined : REGION_NAMES[lang][r]}>
              {r === 'all' ? x.all : r}
            </button>
          ))}
        </div>
      </div>

      {players < MIN_PLAYERS ? (
        <p className="owners-few">{x.few(players)}</p>
      ) : (
        <ul className="owners-list">
          {rows.map((r) => {
            const pct = Math.round(r.share * 100)
            const level = mine[r.id]
            return (
              <li key={r.id} className={level !== undefined ? 'is-mine' : ''}>
                <Portrait id={r.id} name={r.name} rank="S" size={40} />
                <div className="owners-body">
                  <div className="owners-line">
                    <strong>{r.name}</strong>
                    <span>{x.have(pct)}</span>
                  </div>
                  <div className="owners-bar" role="img" aria-label={x.have(pct)}>
                    <i style={{ width: `${pct}%` }} />
                  </div>
                  <div className="owners-line muted small">
                    <span>{r.owners ? x.deeper(Math.round((r.deeper / r.owners) * 100)) : ' '}</span>
                    <span>{level !== undefined ? x.you(level) : x.youNot}</span>
                  </div>
                </div>
              </li>
            )
          })}
        </ul>
      )}

      <p className="muted small owners-foot">
        {players >= MIN_PLAYERS && `${x.players(players)}. `}
        {x.foot} <Link to="/privacy">{x.more}</Link>
      </p>
    </section>
  )
}

import { useEffect, useMemo, useState } from 'react'
import { useI18n } from '../lib/i18n'
import { decodePackets, looksLikeSync, unpackSync } from '../lib/nteDecoder'
import { useStore } from '../lib/store'
import { encodeTargets, newestTargets } from '../lib/syncHint'
import { achievementsFromFrames, completedSiteIds } from '../lib/achievementsImport'
import { accountMatch } from '../lib/importer'
import { emptyRecords, POOL_IDS, type PoolId, type Profile, type PullRecord } from '../lib/types'

import { ImportResults, type ResultLine as Line } from './ImportResults'

/** One command, scroll the history in the game, paste here. */
export function SyncImport() {
  const { t, fmtDate, lang } = useI18n()
  const fmtDateTime = (time: string) =>
    new Date(time.replace(' ', 'T') + 'Z').toLocaleString(lang === 'uk' ? 'uk-UA' : 'en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' })
  const { importParsed, active, state, setAchievements, switchProfile, addProfile } = useStore()
  const [pending, setPending] = useState<{
    frames: Uint8Array[]
    incoming: Partial<Record<PoolId, PullRecord[]>>
    other?: Profile
  } | null>(null)
  const [text, setText] = useState('')
  const [lines, setLines] = useState<Line[]>([])
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  const [copyBlocked, setCopyBlocked] = useState(false)
  const host = location.host
  const short = `irm https://${host}/s | iex`
  // The newest saved pull of each banner rides along, so the script can say where to stop.
  const targets = useMemo(() => newestTargets(active.records), [active.records])
  const command = targets.length ? `irm https://${host}/s?k=${encodeTargets(targets)} | iex` : short
  const newest = useMemo(
    () =>
      POOL_IDS.flatMap((pool) => {
        const last = active.records[pool].filter((r) => !r.manual).reduce<string>((m, r) => (r.time > m ? r.time : m), '')
        return last ? [{ pool, last }] : []
      }),
    [active.records],
  )

  async function run(value: string) {
    if (!looksLikeSync(value)) {
      setLines([{ ok: false, text: t('sync.notCode') }])
      return
    }
    setBusy(true)
    setPending(null)
    try {
      const frames = await unpackSync(value)
      const incoming = decodePackets(frames)
      // The command can't tell whose game it saw, so check the pulls against this profile first.
      if (accountMatch(active.records, incoming) === 'different') {
        const other = state.profiles.find((p) => p.id !== active.id && accountMatch(p.records, incoming) === 'same')
        setLines([])
        setPending({ frames, incoming, other })
        return
      }
      await apply(frames, incoming, active)
    } catch {
      setLines([{ ok: false, text: t('sync.broken') }])
    } finally {
      setBusy(false)
    }
  }

  /** Saves the decoded pulls (and achievements) into the active profile; `base` is that profile before the import. */
  async function apply(frames: Uint8Array[], recordsByPool: Partial<Record<PoolId, PullRecord[]>>, base: Profile) {
    const out: Line[] = []
    for (const pool of POOL_IDS) {
      const records = recordsByPool[pool]
      if (!records?.length) continue
      // If this sync starts after the newest pull already on the site, some
      // history pages in between were not opened.
      const before = base.records[pool]
      const prevNewest = before.reduce((m, r) => (r.time > m ? r.time : m), '')
      const oldestNew = records.reduce((m, r) => (r.time < m ? r.time : m), records[0].time)
      const res = importParsed({ pool, records, warnings: [] })
      out.push({ ok: true, added: res.added, text: t('import.result', { pool: t(`pool.${pool}` as never), added: res.added, dup: res.duplicates }) })
      if (before.length && prevNewest && oldestNew > prevNewest) {
        out.push({ ok: false, text: t('sync.gap', { pool: t(`pool.${pool}` as never), date: fmtDate(prevNewest.replace(' ', 'T')) }) })
      }
    }
    // Achievements, when the command saw the login.
    const found = achievementsFromFrames(frames)
    if (found.length) {
      const had = new Set(base.achievements ?? [])
      const ids = await completedSiteIds(found)
      const fresh = ids.filter((id) => !had.has(id)).length
      if (ids.length) setAchievements(ids, true)
      out.push({ ok: true, added: fresh, text: t('sync.achDone', { added: fresh, total: new Set([...had, ...ids]).size }) })
    }
    setLines(out.length ? out : [{ ok: false, text: t('sync.empty') }])
    if (out.length) setText('')
  }

  /** The person's answer to "these pulls look like another account". */
  async function resolve(choice: 'other' | 'new' | 'here') {
    if (!pending) return
    const { frames, incoming, other } = pending
    setPending(null)
    setBusy(true)
    try {
      let base: Profile = active
      if (choice === 'other' && other) {
        switchProfile(other.id)
        base = other
      } else if (choice === 'new') {
        addProfile('')
        base = { ...active, id: '', name: '', records: emptyRecords(), achievements: [] }
      }
      await apply(frames, incoming, base)
      if (choice === 'new') setLines((l) => [{ ok: true, text: t('import.newProfile') }, ...l])
    } finally {
      setBusy(false)
    }
  }

  // Ctrl+V anywhere on the page works, not only in the box.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const v = e.clipboardData?.getData('text') ?? ''
      if (looksLikeSync(v) && !(e.target instanceof HTMLTextAreaElement)) {
        e.preventDefault()
        run(v)
      }
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  })

  return (
    <section className="sync">
      <h2>{t('sync.title')}</h2>
      <p className="muted">{t('sync.lead')}</p>
      <ol className="steps">
        <li>{t('sync.step1')}</li>
        <li>
          {t('sync.step2')}
          <div className="cmd">
            <code>{command}</code>
            <button
              className="btn btn--ghost"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(command)
                  setCopied(true)
                  setCopyBlocked(false)
                  setTimeout(() => setCopied(false), 1500)
                } catch {
                  // Browsers that guard against fake "paste this command" pages refuse here.
                  setCopyBlocked(true)
                }
              }}
            >
              {copied ? t('profile.shareCopied') : t('profile.shareCopy')}
            </button>
          </div>
          {copyBlocked && <p className="bad small">{t('sync.copyBlocked')}</p>}
          <div className="block-note">
            <p className="small">{t('sync.blockNote')}</p>
            <p className="small">
              <a href="https://github.com/SaigeNick/hethereau-ledger/blob/main/public/sync.ps1" target="_blank" rel="noopener noreferrer">
                {t('sync.viewCode')}
              </a>
              {' · '}
              <a href="#/safety">{t('sync.whyLink')}</a>
            </p>
          </div>
          {newest.length > 0 && (
            <div className="since">
              <p className="muted small">{t('sync.since')}</p>
              <div className="since-list">
                {newest.map(({ pool, last }) => (
                  <div key={pool} className="since-row">
                    <span>{t(`pool.${pool}` as never)}</span>
                    <span className="muted">{fmtDateTime(last)}</span>
                  </div>
                ))}
              </div>
              <p className="muted small">{t('sync.sinceShort', { cmd: short })}</p>
            </div>
          )}
          <p className="muted small">
            {t('sync.altLead')}{' '}
            <a href={`${import.meta.env.BASE_URL}hethereau-sync.cmd`} download>
              {t('sync.altLink')}
            </a>
          </p>
        </li>
        <li>
          {t('sync.stepAch')}{' '}
          <a href="#/faq">{t('sync.fwLink')}</a>
        </li>
        <li>{t('sync.step3')}</li>
        <li>{t('sync.step4')}</li>
      </ol>
      <label className="paste">
        <span className="muted">{t('sync.pasteLabel')}</span>
        <textarea
          rows={3}
          value={text}
          placeholder="HL1:…"
          onChange={(e) => setText(e.target.value)}
          onPaste={(e) => {
            const v = e.clipboardData.getData('text')
            if (looksLikeSync(v)) {
              e.preventDefault()
              run(v)
            }
          }}
        />
      </label>
      <div className="actions">
        <button className="btn" disabled={busy || !text.trim()} onClick={() => run(text)}>
          {t('sync.import')}
        </button>
      </div>
      {pending && (
        <div className="mismatch" role="alert">
          <p>
            {pending.other
              ? t('sync.mismatchOther', { name: pending.other.name || t('profile.unnamed') })
              : t('sync.mismatch', { name: active.name || t('profile.unnamed') })}
          </p>
          <div className="mismatch-actions">
            {pending.other && (
              <button className="btn" disabled={busy} onClick={() => resolve('other')}>
                {t('sync.toOther', { name: pending.other.name || t('profile.unnamed') })}
              </button>
            )}
            <button className={pending.other ? 'btn btn--ghost' : 'btn'} disabled={busy} onClick={() => resolve('new')}>
              {t('sync.toNew')}
            </button>
            <button className="btn btn--ghost" disabled={busy} onClick={() => resolve('here')}>
              {t('sync.toHere', { name: active.name || t('profile.unnamed') })}
            </button>
          </div>
        </div>
      )}
      <ImportResults lines={lines} />
      <p className="note muted">{t('sync.safety')}</p>
    </section>
  )
}

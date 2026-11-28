import { useEffect, useRef, useState } from 'react'
import { useI18n } from '../lib/i18n'
import type { ParsedExport } from '../lib/importer'
import { needsConfirm } from '../lib/importGuard'
import { useStore, type ImportOutcome } from '../lib/store'

type Choice = 'new' | 'here' | 'cancel'

export interface GuardedResult {
  parsed: ParsedExport
  /** null when the person chose not to import it. */
  res: ImportOutcome | null
}

/**
 * Imports a batch, but first asks when part of it looks like another game
 * account: "Create a new profile?". One question per batch.
 *
 * oneAccount: the whole batch is one account (a command run), so if any pool
 * looks foreign, all of it moves together.
 */
export function useImportGuard() {
  const { t } = useI18n()
  const store = useStore()
  const [asking, setAsking] = useState<string | null>(null)
  const resolver = useRef<((c: Choice) => void) | null>(null)
  const dialog = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const d = dialog.current
    if (!d) return
    if (asking !== null && !d.open) d.showModal?.()
    if (asking === null && d.open) d.close()
  }, [asking])

  function answer(c: Choice) {
    const r = resolver.current
    resolver.current = null
    setAsking(null)
    r?.(c)
  }

  const ask = (name: string) =>
    new Promise<Choice>((resolve) => {
      resolver.current = resolve
      setAsking(name)
    })

  async function importBatch(batch: ParsedExport[], oneAccount = false): Promise<GuardedResult[]> {
    const { state, active } = store
    const keyOf = (p: ParsedExport) => (oneAccount ? '*' : (p.gameUid ?? ''))
    const flaggedKeys = new Set(batch.filter((p) => needsConfirm(state, p)).map(keyOf))
    const flagged = (p: ParsedExport) => flaggedKeys.has(keyOf(p))
    const choice: Choice | null = flaggedKeys.size ? await ask(active.name || t('profile.unnamed')) : null

    const results = new Map<ParsedExport, ImportOutcome | null>()
    for (const p of batch) if (!flagged(p)) results.set(p, store.importParsed(p))
    const newIds = new Map<string, string>()
    for (const p of batch) {
      if (!flagged(p)) continue
      if (choice === 'cancel') {
        results.set(p, null)
      } else if (choice === 'here') {
        results.set(p, store.importParsed(p, { into: active.id }))
      } else {
        const res = store.importParsed(p, { into: newIds.get(keyOf(p)) ?? 'new' })
        newIds.set(keyOf(p), res.profileId)
        results.set(p, res)
      }
    }
    return batch.map((parsed) => ({ parsed, res: results.get(parsed) ?? null }))
  }

  const name = asking ?? ''
  const element = (
    <dialog ref={dialog} className="modal" aria-labelledby="guard-title" aria-describedby="guard-lead" onClose={() => resolver.current && answer('cancel')}>
      {asking !== null && (
        <div className="modal-body">
          <h2 id="guard-title">{t('guard.title')}</h2>
          <p id="guard-lead" className="muted">
            {t('guard.lead', { name })}
          </p>
          <div className="modal-actions">
            <button type="button" className="btn btn--ghost" onClick={() => answer('cancel')}>
              {t('guard.cancel')}
            </button>
            <button type="button" className="btn btn--ghost" onClick={() => answer('here')}>
              {t('guard.here', { name })}
            </button>
            <button type="button" className="btn" autoFocus onClick={() => answer('new')}>
              {t('guard.new')}
            </button>
          </div>
        </div>
      )}
    </dialog>
  )

  return { importBatch, dialog: element }
}

import { Fragment, useMemo, useRef, useState } from 'react'
import { Portrait } from '../components/Portrait'
import { lookup } from '../lib/dictionary'
import { useI18n } from '../lib/i18n'
import {
  abilityKind,
  allocate,
  ARC_EXP,
  arcCaps,
  arcIconUrl,
  arcInfo,
  arcsFor,
  arcStageFor,
  ARCS,
  caps,
  effectiveTarget,
  EXP,
  EXP_BOOKS,
  expFromBooks,
  GROUP_ORDER,
  groupOf,
  isExp,
  iconUrl,
  itemInfo,
  MAX_ABILITY,
  MAX_LEVEL,
  newGoal,
  PLANNABLE,
  sortItems,
  stageFor,
  totalCost,
  type Goal,
  type Group,
} from '../lib/materials'
import { characterCopies } from '../lib/profileInfo'
import { useStore } from '../lib/store'
import type { Rank } from '../lib/types'

const TEXT = {
  uk: {
    title: 'Матеріали',
    lead: 'Додайте персонажів, яких хочете прокачати, і виберіть цілі. Сайт порахує, скільки матеріалів треба, і відніме те, що вже є в інвентарі. Кількості беруться прямо з ігрових таблиць.',
    add: 'Додати персонажа',
    pick: 'Кого прокачуємо?',
    owned: 'Є в колекції',
    others: 'Інші персонажі',
    edit: 'Змінити',
    remove: 'Прибрати',
    back: 'Інший персонаж',
    level: 'Рівень',
    now: 'Зараз',
    goal: 'Мета',
    ascended: 'Уже піднесено (ліміт піднято)',
    abilities: 'Бойові навички',
    kinds: { basic: 'Звичайна атака', skill: 'Навичка', ultimate: 'Ультимейт', qte: 'Підтримка (QTE)' },
    allMax: 'Усе на максимум',
    save: 'Зберегти',
    cancel: 'Скасувати',
    lv: (a: number, b: number) => (a === b ? `Рів. ${a}` : `Рів. ${a} → ${b}`),
    ab: (a: string, b: string) => (a === b ? `Навички ${a}` : `Навички ${a} → ${b}`),
    raised: (lv: number) => `Навички потребують піднесення: рахую рівень до ${lv}`,
    empty: 'Поки нікого не додано. Почніть із персонажа, якого зараз прокачуєте.',
    need: 'Потрібно',
    have: 'Є',
    left: 'Лишилося',
    needOf: (n: string) => `треба ${n}`,
    item: 'Матеріал',
    toCollect: 'Що зібрати',
    viewAria: 'Вигляд',
    tiles: 'Плитки',
    list: 'Список',
    groupAria: 'Групувати',
    byType: 'За типом',
    byChar: 'За персонажем',
    onlyLeft: 'Лише те, чого бракує',
    all: 'Усе',
    done: 'Усе зібрано! 🎉',
    charDone: 'Готово',
    ready: (p: number) => `зібрано ${p}%`,
    shareNote: 'Інвентар ділиться по черзі: спершу все йде першому персонажу в списку, залишок — наступному. Кількість, яка у вас є, вводьте у вигляді «За типом».',
    groups: { base: 'Монети й досвід', boss: 'Матеріали з босів', monster: 'Матеріали з аномалій', book: 'Книги навичок', arc: 'Матеріали для арків', weekly: 'Щотижневі боси', other: 'Інше' } as Record<Group, string>,
    expFor: { [EXP]: 'для рівнів персонажа', [ARC_EXP]: 'для рівнів арків' } as Record<string, string>,
    inBooks: (book: string) => `рахуємо в ${book}; менші книги теж зараховуються`,
    expAmount: (n: string) => `${n} досвіду`,
    guideHint: 'Вкажіть, скільки маєте: сайт сам перерахує їх у Elite Hunter Guide і Chaotic Dye.',
    booksTitle: 'Книги досвіду в інвентарі',
    arc: 'Арк',
    noArc: 'Без арку',
    pickArc: 'Вибрати арк',
    changeArc: 'Інший арк',
    removeArc: 'Прибрати арк',
    arcPick: 'Який арк прокачуємо?',
    fits: 'Підходять цьому персонажу',
    otherArcs: 'Інші арки',
    arcLine: (name: string, a: number, b: number) => (a === b ? `${name}, рів. ${a}` : `${name}, рів. ${a} → ${b}`),
    haveLabel: (name: string) => `Скільки є: ${name}`,
    note: 'Монети за рівні персонажа рахуються приблизно: 1 Beetle Coin за 4 одиниці досвіду. Монети за рівні арків поки не рахуються. Назви матеріалів англійські, як у грі.',
  },
  en: {
    title: 'Materials',
    lead: 'Add the characters you want to build and set your goals. The site counts the materials you need and subtracts what’s already in your inventory. Numbers come straight from the game’s own tables.',
    add: 'Add a character',
    pick: 'Who are we building?',
    owned: 'In your collection',
    others: 'Other characters',
    edit: 'Edit',
    remove: 'Remove',
    back: 'Pick someone else',
    level: 'Level',
    now: 'Now',
    goal: 'Goal',
    ascended: 'Already ascended (cap raised)',
    abilities: 'Combat abilities',
    kinds: { basic: 'Basic Attack', skill: 'Skill', ultimate: 'Ultimate', qte: 'Support (QTE)' },
    allMax: 'Max everything',
    save: 'Save',
    cancel: 'Cancel',
    lv: (a: number, b: number) => (a === b ? `Lv. ${a}` : `Lv. ${a} → ${b}`),
    ab: (a: string, b: string) => (a === b ? `Abilities ${a}` : `Abilities ${a} → ${b}`),
    raised: (lv: number) => `The abilities need a higher ascension: counting levels up to ${lv}`,
    empty: 'Nobody here yet. Start with the character you’re building right now.',
    need: 'Need',
    have: 'Have',
    left: 'Left',
    needOf: (n: string) => `need ${n}`,
    item: 'Material',
    toCollect: 'What to collect',
    viewAria: 'View',
    tiles: 'Tiles',
    list: 'List',
    groupAria: 'Group by',
    byType: 'By type',
    byChar: 'By character',
    onlyLeft: 'Only what’s missing',
    all: 'All',
    done: 'You have everything! 🎉',
    charDone: 'Ready',
    ready: (p: number) => `${p}% collected`,
    shareNote: 'The inventory is shared in order: the first character in the list gets everything first, the rest goes to the next one. Enter what you have in the “By type” view.',
    groups: { base: 'Coins and EXP', boss: 'Boss materials', monster: 'Anomaly drops', book: 'Skill books', arc: 'Arc materials', weekly: 'Weekly bosses', other: 'Other' } as Record<Group, string>,
    expFor: { [EXP]: 'for character levels', [ARC_EXP]: 'for Arc levels' } as Record<string, string>,
    inBooks: (book: string) => `counted in ${book}; smaller books count too`,
    expAmount: (n: string) => `${n} EXP`,
    guideHint: 'Enter how many you have: the site converts them into Elite Hunter Guides and Chaotic Dyes.',
    booksTitle: 'EXP books in your inventory',
    arc: 'Arc',
    noArc: 'No Arc',
    pickArc: 'Pick an Arc',
    changeArc: 'Another Arc',
    removeArc: 'Remove Arc',
    arcPick: 'Which Arc are we levelling?',
    fits: 'Suits this character',
    otherArcs: 'Other Arcs',
    arcLine: (name: string, a: number, b: number) => (a === b ? `${name}, Lv. ${a}` : `${name}, Lv. ${a} → ${b}`),
    haveLabel: (name: string) => `How many you have: ${name}`,
    note: 'Coins for character levels are approximate: 1 Beetle Coin per 4 EXP. Coins for Arc levels aren’t counted yet.',
  },
}
type X = (typeof TEXT)['uk']

const PREFS = 'hethereau-ledger.matView'
type Prefs = { view: 'tiles' | 'list'; by: 'type' | 'char' }
function loadPrefs(): Prefs {
  try {
    const p = JSON.parse(localStorage.getItem(PREFS) ?? '{}')
    return { view: p.view === 'list' ? 'list' : 'tiles', by: p.by === 'char' ? 'char' : 'type' }
  } catch {
    return { view: 'tiles', by: 'type' }
  }
}

function Seg<T extends string | boolean>({ value, options, onChange, label }: { value: T; options: [T, string][]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="seg seg--sm" role="radiogroup" aria-label={label}>
      {options.map(([v, text]) => (
        <button key={String(v)} type="button" role="radio" aria-checked={value === v} className={value === v ? 'is-on' : ''} onClick={() => onChange(v)}>
          {text}
        </button>
      ))}
    </div>
  )
}

/** The game's item picture on a rarity-coloured square. */
function MatIcon({ id, size = 48 }: { id: string; size?: number }) {
  const src = iconUrl(id)
  return (
    <span className={`mat-icon q${itemInfo(id).quality}`} style={{ width: size, height: size }} aria-hidden="true">
      {src && <img src={src} alt="" width={size} height={size} loading="lazy" />}
    </span>
  )
}

export function MaterialsPage() {
  const { lang, fmtNum } = useI18n()
  const x = TEXT[lang]
  const { active, setMaterialGoal, removeMaterialGoal, setMaterialHave } = useStore()
  const goals = useMemo(() => active.materials?.goals ?? [], [active.materials?.goals])
  const have = useMemo(() => active.materials?.have ?? {}, [active.materials?.have])
  const [draft, setDraft] = useState<Goal | null>(null)
  const [picking, setPicking] = useState(false)
  const [onlyLeft, setOnlyLeft] = useState(false)
  const [prefs, setPrefs] = useState(loadPrefs)
  const dialog = useRef<HTMLDialogElement>(null)

  const savePrefs = (p: Partial<Prefs>) => {
    const next = { ...prefs, ...p }
    setPrefs(next)
    try {
      localStorage.setItem(PREFS, JSON.stringify(next))
    } catch {
      /* private mode: the choice just isn't remembered */
    }
  }

  const owned = useMemo(() => new Set(characterCopies(active).filter((c) => c.total > 0).map((c) => c.id)), [active])
  const need = useMemo(() => totalCost(goals), [goals])
  const perGoal = useMemo(() => allocate(goals, have), [goals, have])
  const nameOf = (id: string) => lookup(id)?.name ?? id
  const rankOf = (id: string): Rank => lookup(id)?.rank ?? 'S'
  const isNew = !!draft && !goals.some((g) => g.char === draft.char)

  function openPicker() {
    setDraft(null)
    setPicking(true)
    dialog.current?.showModal()
  }
  function openEditor(goal: Goal) {
    setDraft(goal)
    setPicking(false)
    dialog.current?.showModal()
  }
  const close = () => dialog.current?.close()

  const haveOf = (id: string) => (isExp(id) ? expFromBooks(id, have) : (have[id] ?? 0))
  const leftOf = (id: string) => Math.max(0, (need.get(id) ?? 0) - haveOf(id))
  const ids = sortItems([...need.keys()]).filter((id) => !onlyLeft || leftOf(id) > 0)
  const allDone = need.size > 0 && [...need.keys()].every((id) => leftOf(id) === 0)
  const nameOfItem = (id: string) => itemInfo(id).name
  /** EXP is shown as a count of the biggest EXP book (Elite Hunter Guide, Chaotic Dye). */
  const books = (id: string, n: number) => (isExp(id) ? Math.ceil(n / EXP_BOOKS[id][0].exp) : n)

  const haveInput = (id: string, name: string) => (
    <input
      type="number"
      inputMode="numeric"
      min={0}
      className="mat-input"
      aria-label={x.haveLabel(name)}
      value={have[id] ?? ''}
      placeholder="0"
      onChange={(e) => setMaterialHave(id, Number(e.target.value))}
    />
  )

  // Millions read better as "9.9M" on a small tile; the exact number is in the tooltip.
  const compact = new Intl.NumberFormat(lang === 'uk' ? 'uk-UA' : 'en-GB', { notation: 'compact', maximumFractionDigits: 2 })
  const short = (n: number) => (n >= 1_000_000 ? compact.format(n) : fmtNum(n))

  /** One material as a tile. With `entry` (per-character view) need/left come from it and there's no input. */
  const tile = (id: string, entry?: [number, number]) => {
    const name = nameOfItem(id)
    const [n, left] = entry ?? [need.get(id) ?? 0, leftOf(id)]
    const exp = isExp(id)
    return (
      <li key={id} className={'mat-tile' + (left === 0 ? ' is-done' : '') + (exp ? ' mat-tile--exp' : '')}>
        <MatIcon id={id} />
        <span className="mat-tile-title">
          <span className="mat-tile-name">{name}</span>
          {exp && <small className="muted">{x.expFor[id]}</small>}
        </span>
        <span className="mat-tile-left" title={left ? (exp ? x.expAmount(fmtNum(left)) : fmtNum(left)) : undefined}>
          {left === 0 ? '✓' : short(books(id, left))}
        </span>
        <span className="mat-tile-need muted" title={exp ? x.expAmount(fmtNum(n)) : fmtNum(n)}>
          {x.needOf(short(books(id, n)))}
        </span>
        {!entry &&
          (exp ? (
            <span className="mat-tile-have muted">
              {x.have}: {fmtNum(Math.floor(haveOf(id) / EXP_BOOKS[id][0].exp))}
            </span>
          ) : (
            <label className="mat-tile-have">
              <span className="muted">{x.have}</span>
              {haveInput(id, name)}
            </label>
          ))}
      </li>
    )
  }

  /** Inputs for every EXP book of the kinds in use, so smaller books count too. */
  const guideTiles = () =>
    [EXP, ARC_EXP].filter((k) => need.has(k)).flatMap((k) => EXP_BOOKS[k]).map((g) => {
      const name = itemInfo(g.id).name
      return (
        <li key={g.id} className="mat-tile mat-tile--guide">
          <MatIcon id={g.id} />
          <span className="mat-tile-name">{name}</span>
          <span className="mat-tile-need muted">{fmtNum(g.exp)} EXP</span>
          <label className="mat-tile-have">
            <span className="muted">{x.have}</span>
            {haveInput(g.id, name)}
          </label>
        </li>
      )
    })

  return (
    <article className="materials">
      <h1>{x.title}</h1>
      <p className="lead">{x.lead}</p>

      <ul className="goal-list">
        {goals.map((g) => {
          const t = effectiveTarget(g)
          const from = g.abilities.map((a) => a[0]).join('·')
          const to = g.abilities.map((a) => a[1]).join('·')
          return (
            <li key={g.char} className="goal-card">
              <Portrait id={g.char} name={nameOf(g.char)} rank={rankOf(g.char)} size={56} />
              <div className="goal-body">
                <strong>{nameOf(g.char)}</strong>
                <span>{x.lv(g.level, t.level)}</span>
                <span>{x.ab(from, to)}</span>
                {g.arc && arcInfo(g.arc.id) && <span>{x.arcLine(arcInfo(g.arc.id).name, g.arc.level, Math.max(g.arc.level, g.arc.target))}</span>}
                {t.raised && <span className="muted small">{x.raised(t.level)}</span>}
              </div>
              <div className="goal-actions">
                <button type="button" className="btn btn--ghost btn--sm" onClick={() => openEditor(g)}>
                  {x.edit}
                </button>
                <button type="button" className="btn btn--ghost btn--sm" onClick={() => removeMaterialGoal(g.char)}>
                  {x.remove}
                </button>
              </div>
            </li>
          )
        })}
        <li>
          <button type="button" className="goal-add" onClick={openPicker}>
            <span aria-hidden="true">+</span> {x.add}
          </button>
        </li>
      </ul>

      {goals.length === 0 ? (
        <p className="muted">{x.empty}</p>
      ) : (
        <section className="mat-section" aria-labelledby="mat-title">
          <div className="mat-head">
            <h2 id="mat-title">{x.toCollect}</h2>
            <div className="mat-controls">
              <Seg
                label={x.viewAria}
                value={prefs.view}
                options={[
                  ['tiles', x.tiles],
                  ['list', x.list],
                ]}
                onChange={(view) => savePrefs({ view })}
              />
              {prefs.view === 'tiles' && (
                <Seg
                  label={x.groupAria}
                  value={prefs.by}
                  options={[
                    ['type', x.byType],
                    ['char', x.byChar],
                  ]}
                  onChange={(by) => savePrefs({ by })}
                />
              )}
              <Seg
                label={x.onlyLeft}
                value={onlyLeft}
                options={[
                  [false, x.all],
                  [true, x.onlyLeft],
                ]}
                onChange={setOnlyLeft}
              />
            </div>
          </div>
          {allDone && <p className="mat-done">{x.done}</p>}

          {prefs.view === 'tiles' &&
            prefs.by === 'type' &&
            GROUP_ORDER.map((group) => {
              const inGroup = ids.filter((id) => groupOf(id) === group)
              const withGuides = group === 'base' && (need.has(EXP) || need.has(ARC_EXP)) && !onlyLeft
              if (!inGroup.length && !withGuides) return null
              return (
                <div key={group} className="mat-group-block">
                  <h3 className="mat-group-title">{x.groups[group]}</h3>
                  <ul className="mat-tiles">{inGroup.map((id) => tile(id))}</ul>
                  {withGuides && (
                    <>
                      <h4 className="mat-sub-title">{x.booksTitle}</h4>
                      <p className="muted small">{x.guideHint}</p>
                      <ul className="mat-tiles">{guideTiles()}</ul>
                    </>
                  )}
                </div>
              )
            })}

          {prefs.view === 'tiles' && prefs.by === 'char' && (
            <>
              <p className="muted small">{x.shareNote}</p>
              {goals.map((g, i) => {
                const entries = perGoal[i]
                const list = sortItems([...entries.keys()]).filter((id) => !onlyLeft || entries.get(id)![1] > 0)
                const missing = [...entries.values()].filter(([, l]) => l > 0).length
                const pct = entries.size ? Math.round(((entries.size - missing) / entries.size) * 100) : 100
                return (
                  <div key={g.char} className="mat-group-block">
                    <div className="mat-char-head">
                      <Portrait id={g.char} name={nameOf(g.char)} rank={rankOf(g.char)} size={40} />
                      <h3>{nameOf(g.char)}</h3>
                      <span className={missing ? 'muted' : 'mat-char-ready'}>{missing ? x.ready(pct) : x.charDone}</span>
                    </div>
                    <ul className="mat-tiles">{list.map((id) => tile(id, entries.get(id)))}</ul>
                  </div>
                )
              })}
            </>
          )}

          {prefs.view === 'list' && <MatTable ids={ids} need={need} leftOf={leftOf} haveOf={haveOf} haveInput={haveInput} nameOfItem={nameOfItem} x={x} />}

          <p className="muted small mat-note">{x.note}</p>
        </section>
      )}

      <dialog ref={dialog} className="modal modal--wide" aria-labelledby="goal-title" onClose={() => setDraft(null)} onClick={(e) => e.target === e.currentTarget && close()}>
        {picking && !draft ? (
          <div className="modal-body">
            <h2 id="goal-title">{x.pick}</h2>
            {[
              { label: x.owned, ids: PLANNABLE.filter((id) => owned.has(id) || id === '1046') },
              { label: x.others, ids: PLANNABLE.filter((id) => !owned.has(id) && id !== '1046') },
            ].map(
              (part) =>
                part.ids.length > 0 && (
                  <div key={part.label}>
                    <p className="muted small">{part.label}</p>
                    <div className="pick-grid">
                      {part.ids.map((id) => (
                        <button key={id} type="button" className="pick" disabled={goals.some((g) => g.char === id)} onClick={() => setDraft(newGoal(id))}>
                          <Portrait id={id} name={nameOf(id)} rank={rankOf(id)} size={48} />
                          <span>{nameOf(id)}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                ),
            )}
            <div className="modal-actions">
              <button type="button" className="btn btn--ghost" onClick={close}>
                {x.cancel}
              </button>
            </div>
          </div>
        ) : (
          draft && (
            <GoalEditor
              goal={draft}
              onChange={setDraft}
              onSave={() => {
                setMaterialGoal(draft)
                close()
              }}
              // A fresh pick goes back to the picker; editing an existing goal just closes.
              onBack={isNew ? () => setDraft(null) : undefined}
              onCancel={close}
              name={nameOf(draft.char)}
              rank={rankOf(draft.char)}
              x={x}
            />
          )
        )}
      </dialog>
    </article>
  )
}

function MatTable({
  ids,
  need,
  leftOf,
  haveOf,
  haveInput,
  nameOfItem,
  x,
}: {
  ids: string[]
  need: Map<string, number>
  leftOf: (id: string) => number
  haveOf: (id: string) => number
  haveInput: (id: string, name: string) => React.ReactNode
  nameOfItem: (id: string) => string
  x: X
}) {
  const { fmtNum } = useI18n()
  const books = (id: string, n: number) => (isExp(id) ? Math.ceil(n / EXP_BOOKS[id][0].exp) : n)
  return (
    <table className="mat-table">
      <thead>
        <tr>
          <th scope="col">{x.item}</th>
          <th scope="col">{x.need}</th>
          <th scope="col">{x.have}</th>
          <th scope="col">{x.left}</th>
        </tr>
      </thead>
      <tbody>
        {ids.map((id, i) => {
          const group = groupOf(id)
          const head = i === 0 || groupOf(ids[i - 1]) !== group
          const left = leftOf(id)
          const name = nameOfItem(id)
          const exp = isExp(id)
          return (
            <Fragment key={id}>
              {head && (
                <tr className="mat-group">
                  <th colSpan={4} scope="rowgroup">
                    {x.groups[group]}
                  </th>
                </tr>
              )}
              <tr className={left === 0 ? 'is-done' : ''}>
                <th scope="row">
                  <span className="mat-row-name">
                    <MatIcon id={id} size={32} />
                    <span>
                      {name}
                      {exp && <span className="muted small"> · {x.expFor[id]}</span>}
                    </span>
                  </span>
                </th>
                <td data-label={x.need} title={exp ? x.expAmount(fmtNum(need.get(id) ?? 0)) : undefined}>
                  {fmtNum(books(id, need.get(id) ?? 0))}
                </td>
                <td data-label={x.have}>{exp ? <span className="muted">{fmtNum(Math.floor(haveOf(id) / EXP_BOOKS[id][0].exp))}</span> : haveInput(id, name)}</td>
                <td className="mat-left" data-label={x.left} title={exp && left ? x.expAmount(fmtNum(left)) : undefined}>
                  {left === 0 ? '✓' : fmtNum(books(id, left))}
                </td>
              </tr>
              {exp &&
                EXP_BOOKS[id].map((g) => (
                  <tr key={g.id} className="mat-sub">
                    <th scope="row">
                      <span className="mat-row-name">
                        <MatIcon id={g.id} size={28} />
                        {itemInfo(g.id).name} <span className="muted small">({fmtNum(g.exp)} EXP)</span>
                      </span>
                    </th>
                    <td className="muted mat-sub-need">—</td>
                    <td data-label={x.have}>{haveInput(g.id, itemInfo(g.id).name)}</td>
                    <td className="mat-sub-left" />
                  </tr>
                ))}
            </Fragment>
          )
        })}
      </tbody>
    </table>
  )
}

function GoalEditor({
  goal,
  onChange,
  onSave,
  onBack,
  onCancel,
  name,
  rank,
  x,
}: {
  goal: Goal
  onChange: (g: Goal) => void
  onSave: () => void
  onBack?: () => void
  onCancel: () => void
  name: string
  rank: Rank
  x: X
}) {
  const c = caps(goal.char)
  const atCap = c.slice(0, -1).includes(goal.level)
  const t = effectiveTarget(goal)
  const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(n) || lo))
  const setLevel = (level: number) => {
    level = clamp(level, 1, MAX_LEVEL)
    onChange({ ...goal, level, stage: stageFor(goal.char, level), target: Math.max(goal.target, level) })
  }
  const setAbility = (i: number, which: 0 | 1, v: number) => {
    const abilities = goal.abilities.map((a) => [...a] as [number, number])
    abilities[i][which] = v
    if (abilities[i][1] < abilities[i][0]) abilities[i][which ? 0 : 1] = v
    onChange({ ...goal, abilities })
  }
  const levels = Array.from({ length: MAX_ABILITY }, (_, i) => i + 1)
  const [pickingArc, setPickingArc] = useState(false)
  const arc = goal.arc && arcInfo(goal.arc.id) ? goal.arc : undefined
  const arcAtCap = !!arc && arcCaps(arc.id).slice(0, -1).includes(arc.level)
  const setArc = (patch: Partial<NonNullable<Goal['arc']>>) => {
    if (!arc) return
    const next = { ...arc, ...patch }
    next.level = clamp(next.level, 1, MAX_LEVEL)
    next.target = clamp(next.target, next.level, MAX_LEVEL)
    if (patch.level !== undefined) next.stage = arcStageFor(arc.id, next.level)
    onChange({ ...goal, arc: next })
  }

  if (pickingArc) {
    const fits = arcsFor(goal.char)
    const rest = ARCS.filter((id) => !fits.includes(id))
    return (
      <div className="modal-body">
        <button type="button" className="link-back" onClick={() => setPickingArc(false)}>
          ← {name}
        </button>
        <h2 id="goal-title">{x.arcPick}</h2>
        {[
          { label: x.fits, ids: fits },
          { label: x.otherArcs, ids: rest },
        ].map(
          (part) =>
            part.ids.length > 0 && (
              <div key={part.label}>
                <p className="muted small">{part.label}</p>
                <div className="pick-grid">
                  {part.ids.map((id) => {
                    const a = arcInfo(id)
                    const src = arcIconUrl(id)
                    return (
                      <button
                        key={id}
                        type="button"
                        className={'pick pick--arc rank-' + a.rank.toLowerCase()}
                        aria-pressed={goal.arc?.id === id}
                        onClick={() => {
                          onChange({ ...goal, arc: { id, level: 1, stage: 0, target: MAX_LEVEL } })
                          setPickingArc(false)
                        }}
                      >
                        <span className="pick-arc-icon">{src && <img src={src} alt="" width={56} height={56} loading="lazy" />}</span>
                        <span>{a.name}</span>
                      </button>
                    )
                  })}
                </div>
              </div>
            ),
        )}
      </div>
    )
  }

  return (
    <form
      className="modal-body goal-editor"
      onSubmit={(e) => {
        e.preventDefault()
        onSave()
      }}
    >
      {onBack && (
        <button type="button" className="link-back" onClick={onBack}>
          ← {x.back}
        </button>
      )}
      <div className="modal-head">
        <Portrait id={goal.char} name={name} rank={rank} size={56} />
        <div>
          <h2 id="goal-title">{name}</h2>
        </div>
      </div>

      <fieldset>
        <legend>{x.level}</legend>
        <div className="goal-row">
          <label>
            <span className="muted small">{x.now}</span>
            <input type="number" min={1} max={MAX_LEVEL} value={goal.level} onChange={(e) => setLevel(Number(e.target.value))} />
          </label>
          <span aria-hidden="true">→</span>
          <label>
            <span className="muted small">{x.goal}</span>
            <input type="number" min={goal.level} max={MAX_LEVEL} value={goal.target} onChange={(e) => onChange({ ...goal, target: clamp(Number(e.target.value), goal.level, MAX_LEVEL) })} />
          </label>
        </div>
        {atCap && (
          <label className="check">
            <input type="checkbox" checked={goal.stage > stageFor(goal.char, goal.level)} onChange={(e) => onChange({ ...goal, stage: stageFor(goal.char, goal.level) + (e.target.checked ? 1 : 0) })} />
            {x.ascended}
          </label>
        )}
      </fieldset>

      <fieldset>
        <legend>{x.abilities}</legend>
        {goal.abilities.map(([from, to], i) => {
          const kind = x.kinds[abilityKind(goal.char, i)]
          return (
            <div className="goal-row goal-ability" key={i}>
              <span className="goal-ability-name">{kind}</span>
              <select aria-label={`${kind}: ${x.now}`} value={from} onChange={(e) => setAbility(i, 0, Number(e.target.value))}>
                {levels.map((l) => (
                  <option key={l}>{l}</option>
                ))}
              </select>
              <span aria-hidden="true">→</span>
              <select aria-label={`${kind}: ${x.goal}`} value={to} onChange={(e) => setAbility(i, 1, Number(e.target.value))}>
                {levels.map((l) => (
                  <option key={l}>{l}</option>
                ))}
              </select>
            </div>
          )
        })}
      </fieldset>

      <fieldset>
        <legend>{x.arc}</legend>
        {arc ? (
          <>
            <div className="goal-arc">
              <span className={'pick-arc-icon rank-' + arcInfo(arc.id).rank.toLowerCase()}>{arcIconUrl(arc.id) && <img src={arcIconUrl(arc.id)!} alt="" width={44} height={44} />}</span>
              <strong>{arcInfo(arc.id).name}</strong>
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => setPickingArc(true)}>
                {x.changeArc}
              </button>
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => onChange({ ...goal, arc: undefined })}>
                {x.removeArc}
              </button>
            </div>
            <div className="goal-row">
              <label>
                <span className="muted small">{x.now}</span>
                <input type="number" min={1} max={MAX_LEVEL} value={arc.level} onChange={(e) => setArc({ level: Number(e.target.value) })} />
              </label>
              <span aria-hidden="true">→</span>
              <label>
                <span className="muted small">{x.goal}</span>
                <input type="number" min={arc.level} max={MAX_LEVEL} value={arc.target} onChange={(e) => setArc({ target: Number(e.target.value) })} />
              </label>
            </div>
            {arcAtCap && (
              <label className="check">
                <input type="checkbox" checked={arc.stage > arcStageFor(arc.id, arc.level)} onChange={(e) => setArc({ stage: arcStageFor(arc.id, arc.level) + (e.target.checked ? 1 : 0) })} />
                {x.ascended}
              </label>
            )}
          </>
        ) : (
          <button type="button" className="goal-add goal-add--sm" onClick={() => setPickingArc(true)}>
            <span aria-hidden="true">+</span> {x.pickArc}
          </button>
        )}
      </fieldset>

      {t.raised && <p className="muted small">{x.raised(t.level)}</p>}

      <div className="modal-actions">
        <button type="button" className="btn btn--ghost" onClick={() => onChange({ ...goal, target: MAX_LEVEL, abilities: goal.abilities.map(([f]) => [f, MAX_ABILITY] as [number, number]), arc: goal.arc && { ...goal.arc, target: MAX_LEVEL } })}>
          {x.allMax}
        </button>
        <span className="spacer" />
        <button type="button" className="btn btn--ghost" onClick={onBack ?? onCancel}>
          {x.cancel}
        </button>
        <button type="submit" className="btn">
          {x.save}
        </button>
      </div>
    </form>
  )
}

import { Fragment, useMemo, useRef, useState } from 'react'
import { Portrait } from '../components/Portrait'
import { lookup } from '../lib/dictionary'
import type { Rank } from '../lib/types'
import { useI18n } from '../lib/i18n'
import {
  abilityKind,
  caps,
  effectiveTarget,
  EXP,
  EXP_ITEMS,
  expFromGuides,
  groupOf,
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
    item: 'Матеріал',
    toCollect: 'Що зібрати',
    onlyLeft: 'Лише те, чого бракує',
    all: 'Усе',
    done: 'Усе зібрано! 🎉',
    groups: { base: 'Монети й досвід', boss: 'Матеріали з босів', monster: 'Матеріали з аномалій', book: 'Книги навичок', weekly: 'Щотижневі боси', other: 'Інше' } as Record<Group, string>,
    expName: 'Досвід персонажа',
    expLeft: (n: string) => `≈ ${n} Elite Hunter Guide`,
    haveLabel: (name: string) => `Скільки є: ${name}`,
    note: 'Монети за рівні персонажа рахуються приблизно: 1 Beetle Coin за 4 одиниці досвіду. Арки поки не враховуються. Назви матеріалів англійські, як у грі.',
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
    item: 'Material',
    toCollect: 'What to collect',
    onlyLeft: 'Only what’s missing',
    all: 'All',
    done: 'You have everything! 🎉',
    groups: { base: 'Coins and EXP', boss: 'Boss materials', monster: 'Anomaly drops', book: 'Skill books', weekly: 'Weekly bosses', other: 'Other' } as Record<Group, string>,
    expName: 'Character EXP',
    expLeft: (n: string) => `≈ ${n} Elite Hunter Guide`,
    haveLabel: (name: string) => `How many you have: ${name}`,
    note: 'Coins for character levels are approximate: 1 Beetle Coin per 4 EXP. Arcs aren’t counted yet.',
  },
}

const QUALITY_CLASS = ['', 'q1', 'q2', 'q3', 'q4', 'q5']

export function MaterialsPage() {
  const { lang, fmtNum } = useI18n()
  const x = TEXT[lang]
  const { active, setMaterialGoal, removeMaterialGoal, setMaterialHave } = useStore()
  const goals = active.materials?.goals ?? []
  const have = active.materials?.have ?? {}
  const [draft, setDraft] = useState<Goal | null>(null)
  const [picking, setPicking] = useState(false)
  const [onlyLeft, setOnlyLeft] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)

  const owned = useMemo(() => new Set(characterCopies(active).filter((c) => c.total > 0).map((c) => c.id)), [active])
  const need = useMemo(() => totalCost(goals), [goals])
  const nameOf = (id: string) => lookup(id)?.name ?? id
  const rankOf = (id: string) => lookup(id)?.rank ?? 'S'

  function open(goal: Goal | null) {
    setDraft(goal)
    setPicking(!goal)
    dialog.current?.showModal()
  }
  function close() {
    dialog.current?.close()
  }

  const rows = sortItems([...need.keys()])
  const guideExp = expFromGuides(have)
  const leftOf = (id: string) => Math.max(0, (need.get(id) ?? 0) - (id === EXP ? guideExp : (have[id] ?? 0)))
  const shown = rows.filter((id) => !onlyLeft || leftOf(id) > 0)
  const allDone = rows.length > 0 && rows.every((id) => leftOf(id) === 0)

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
                {t.raised && <span className="muted small">{x.raised(t.level)}</span>}
              </div>
              <div className="goal-actions">
                <button type="button" className="btn btn--ghost btn--sm" onClick={() => open(g)}>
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
          <button type="button" className="goal-add" onClick={() => open(null)}>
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
            <div className="seg seg--sm" role="radiogroup">
              {([false, true] as const).map((v) => (
                <button key={String(v)} type="button" role="radio" aria-checked={onlyLeft === v} className={onlyLeft === v ? 'is-on' : ''} onClick={() => setOnlyLeft(v)}>
                  {v ? x.onlyLeft : x.all}
                </button>
              ))}
            </div>
          </div>
          {allDone && <p className="mat-done">{x.done}</p>}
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
              {shown.map((id, i) => {
                const group = groupOf(id)
                const head = i === 0 || groupOf(shown[i - 1]) !== group
                const info = itemInfo(id)
                const left = leftOf(id)
                const name = id === EXP ? x.expName : info.name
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
                        <span className={'mat-dot ' + QUALITY_CLASS[info.quality]} aria-hidden="true" />
                        {name}
                      </th>
                      <td data-label={x.need}>{fmtNum(need.get(id) ?? 0)}</td>
                      <td data-label={x.have}>
                        {id === EXP ? (
                          <span className="muted">{fmtNum(guideExp)}</span>
                        ) : (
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
                        )}
                      </td>
                      <td className="mat-left" data-label={x.left}>
                        {left === 0 ? '✓' : fmtNum(left)}
                        {id === EXP && left > 0 && <span className="muted small"> {x.expLeft(fmtNum(Math.ceil(left / EXP_ITEMS[0].exp)))}</span>}
                      </td>
                    </tr>
                    {id === EXP &&
                      EXP_ITEMS.map((g) => (
                        <tr key={g.id} className="mat-sub">
                          <th scope="row">
                            <span className={'mat-dot ' + QUALITY_CLASS[itemInfo(g.id).quality]} aria-hidden="true" />
                            {itemInfo(g.id).name} <span className="muted small">({fmtNum(g.exp)} EXP)</span>
                          </th>
                          <td className="muted mat-sub-need">—</td>
                          <td data-label={x.have}>
                            <input
                              type="number"
                              inputMode="numeric"
                              min={0}
                              className="mat-input"
                              aria-label={x.haveLabel(itemInfo(g.id).name)}
                              value={have[g.id] ?? ''}
                              placeholder="0"
                              onChange={(e) => setMaterialHave(g.id, Number(e.target.value))}
                            />
                          </td>
                          <td className="mat-sub-left" />
                        </tr>
                      ))}
                  </Fragment>
                )
              })}
            </tbody>
          </table>
          <p className="muted small mat-note">{x.note}</p>
        </section>
      )}

      <dialog ref={dialog} className="modal modal--wide" aria-labelledby="goal-title" onClose={() => setDraft(null)} onClick={(e) => e.target === e.currentTarget && close()}>
        {picking ? (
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
                      {part.ids.map((id) => {
                        const taken = goals.some((g) => g.char === id)
                        return (
                          <button
                            key={id}
                            type="button"
                            className="pick"
                            disabled={taken}
                            onClick={() => {
                              setDraft(newGoal(id))
                              setPicking(false)
                            }}
                          >
                            <Portrait id={id} name={nameOf(id)} rank={rankOf(id)} size={48} />
                            <span>{nameOf(id)}</span>
                          </button>
                        )
                      })}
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
              onCancel={close}
              name={nameOf(draft.char)}
              rank={rankOf(draft.char)}
            />
          )
        )}
      </dialog>
    </article>
  )
}

function GoalEditor({ goal, onChange, onSave, onCancel, name, rank }: { goal: Goal; onChange: (g: Goal) => void; onSave: () => void; onCancel: () => void; name: string; rank: Rank }) {
  const { lang } = useI18n()
  const x = TEXT[lang]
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

  return (
    <form
      className="modal-body goal-editor"
      onSubmit={(e) => {
        e.preventDefault()
        onSave()
      }}
    >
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
            <input
              type="checkbox"
              checked={goal.stage > stageFor(goal.char, goal.level)}
              onChange={(e) => onChange({ ...goal, stage: stageFor(goal.char, goal.level) + (e.target.checked ? 1 : 0) })}
            />
            {x.ascended}
          </label>
        )}
      </fieldset>

      <fieldset>
        <legend>{x.abilities}</legend>
        {goal.abilities.map(([from, to], i) => (
          <div className="goal-row goal-ability" key={i}>
            <span className="goal-ability-name">{x.kinds[abilityKind(goal.char, i)]}</span>
            <select aria-label={`${x.kinds[abilityKind(goal.char, i)]}: ${x.now}`} value={from} onChange={(e) => setAbility(i, 0, Number(e.target.value))}>
              {levels.map((l) => (
                <option key={l}>{l}</option>
              ))}
            </select>
            <span aria-hidden="true">→</span>
            <select aria-label={`${x.kinds[abilityKind(goal.char, i)]}: ${x.goal}`} value={to} onChange={(e) => setAbility(i, 1, Number(e.target.value))}>
              {levels.map((l) => (
                <option key={l}>{l}</option>
              ))}
            </select>
          </div>
        ))}
      </fieldset>

      {t.raised && <p className="muted small">{x.raised(t.level)}</p>}

      <div className="modal-actions">
        <button type="button" className="btn btn--ghost" onClick={() => onChange({ ...goal, target: MAX_LEVEL, abilities: goal.abilities.map(([f]) => [f, MAX_ABILITY] as [number, number]) })}>
          {x.allMax}
        </button>
        <span className="spacer" />
        <button type="button" className="btn btn--ghost" onClick={onCancel}>
          {x.cancel}
        </button>
        <button type="submit" className="btn">
          {x.save}
        </button>
      </div>
    </form>
  )
}


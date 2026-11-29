import data from '../data/materials.json'
import type { ArcGoal, MaterialGoal } from './types'

/**
 * Character upgrade costs, straight from the game's tables (see
 * scripts/update-materials.mjs): ascension (breakthrough) stages, the four
 * combat abilities, and the level EXP curve.
 */
type Cost = [item: string, count: number][]
export interface ItemData {
  name: string
  quality: number
  icon?: boolean
  /** Where the game says it comes from; `shop` marks exchanges and shops. */
  src?: { name: string; shop: boolean; img?: string }[]
  /** Open-world anomalies that drop it, with their bestiary portrait. */
  mobs?: { name: string; img?: string }[]
  desc?: string
}
interface ArcData {
  name: string
  rank: 'S' | 'A' | 'B'
  /** Which character group can use it (matches CharData.group). */
  group: string
  curve: string
  asc: { stage: number; cap: number; cost: Cost }[]
  icon?: boolean
}
interface CharData {
  group: string
  /** asc[s]: breakthrough to stage s, raising the level cap to `cap`. asc[0] is the starting cap. */
  asc: { stage: number; cap: number; cost: Cost }[]
  /** levels[i]: going from ability level i+1 to i+2, and the ascension stage it needs. */
  abilities: { key: string; levels: { stage: number; cost: Cost }[] }[]
}
interface Data {
  items: Record<string, ItemData>
  exp: number[]
  expItems: Record<string, number>
  chars: Record<string, CharData>
  arcs: Record<string, ArcData>
  arcExp: Record<string, number[]>
  arcExpItems: Record<string, number>
}
const D = data as unknown as Data

export const MAX_LEVEL = 80
export const MAX_ABILITY = 10
export const MAX_STAGE = 6
/** Level-up costs one Beetle Coin per 4 EXP (matches the in-game totals). */
const EXP_PER_COIN = 4
export const EXP = 'exp'
export const ARC_EXP = 'arcexp'
export const GOLD = 'gold'

export function plannable(id: string) {
  return id in D.chars
}
export const PLANNABLE = Object.keys(D.chars)

export function itemInfo(id: string): ItemData {
  if (id === EXP) return D.items.CharacterUpMaterial_lv3
  if (id === ARC_EXP) return D.items.WeaponUpMaterial_lv3
  return D.items[id] ?? { name: id, quality: 1 }
}

/** The item's picture; EXP shows the top EXP book it is counted in. */
export function iconUrl(id: string) {
  const file = id === EXP ? 'characterupmaterial_lv3' : id === ARC_EXP ? 'weaponupmaterial_lv3' : id.toLowerCase()
  return itemInfo(id).icon ? `${import.meta.env.BASE_URL}mat-icons/${file}.webp` : null
}

/* ---------------- Arcs ---------------- */

export const ARCS = Object.keys(D.arcs)
export function arcInfo(id: string) {
  return D.arcs[id]
}
export function arcIconUrl(id: string) {
  return D.arcs[id]?.icon ? `${import.meta.env.BASE_URL}mat-icons/${id.toLowerCase()}.webp` : null
}
/** Arcs this character can equip, best rank first. */
export function arcsFor(char: string) {
  const group = D.chars[char]?.group
  return ARCS.filter((id) => D.arcs[id].group === group)
}
/** Characters that can equip this Arc. */
export function charsForArc(id: string) {
  const group = D.arcs[id]?.group
  return Object.keys(D.chars).filter((c) => D.chars[c].group === group)
}
export function arcCaps(id: string) {
  return D.arcs[id]?.asc.map((s) => s.cap) ?? [20, 30, 40, 50, 60, 70, 80]
}
export function arcStageFor(id: string, level: number) {
  const c = arcCaps(id)
  const i = c.findIndex((cap) => cap >= level)
  return i < 0 ? c.length - 1 : i
}

/** The level cap at each ascension stage: [20, 30, …, 80]. */
export function caps(char: string): number[] {
  return D.chars[char]?.asc.map((s) => s.cap) ?? [20, 30, 40, 50, 60, 70, 80]
}

/** The lowest ascension stage that allows this level. */
export function stageFor(char: string, level: number) {
  const c = caps(char)
  const i = c.findIndex((cap) => cap >= level)
  return i < 0 ? c.length - 1 : i
}

/** The ascension stage an ability level needs (1 needs nothing). */
export function abilityStage(char: string, ability: number, level: number) {
  if (level <= 1) return 0
  return D.chars[char]?.abilities[ability]?.levels[level - 2]?.stage ?? 0
}

export type Goal = MaterialGoal

export function newGoal(char: string): Goal {
  return { char, level: 1, stage: 0, target: MAX_LEVEL, abilities: [0, 1, 2, 3].map(() => [1, MAX_ABILITY] as [number, number]) }
}

/** What the goal really needs once ability requirements are counted: the stage and level to reach. */
export function effectiveTarget(g: Goal) {
  const c = caps(g.char)
  let stage = Math.max(g.stage, stageFor(g.char, Math.max(g.target, g.level)))
  g.abilities.forEach(([, to], i) => (stage = Math.max(stage, abilityStage(g.char, i, to))))
  // Ascending to stage s means first reaching the previous cap.
  const level = Math.max(g.target, g.level, stage > 0 ? c[stage - 1] : 1)
  return { stage, level, raised: stage > stageFor(g.char, g.target) || level > g.target }
}

function add(into: Map<string, number>, cost: Cost) {
  for (const [id, n] of cost) into.set(id, (into.get(id) ?? 0) + n)
}

/** Everything one goal costs, as item → count. EXP is counted as its own entry. */
export function goalCost(g: Goal): Map<string, number> {
  const out = new Map<string, number>()
  const c = D.chars[g.char]
  if (!c) return out
  const { stage, level } = effectiveTarget(g)
  let exp = 0
  for (let lv = Math.max(1, g.level); lv < level; lv++) exp += D.exp[lv] ?? 0
  if (exp) {
    out.set(EXP, exp)
    out.set(GOLD, Math.round(exp / EXP_PER_COIN))
  }
  for (let s = g.stage + 1; s <= stage; s++) add(out, c.asc[s]?.cost ?? [])
  g.abilities.forEach(([from, to], i) => {
    for (let lv = from; lv < to; lv++) add(out, c.abilities[i]?.levels[lv - 1]?.cost ?? [])
  })
  return out
}

export function newArcGoal(arc: string): ArcGoal {
  return { arc, level: 1, stage: 0, target: MAX_LEVEL }
}

/** Everything levelling and ascending one Arc costs. Arc EXP is its own entry. */
export function arcGoalCost(g: ArcGoal): Map<string, number> {
  const out = new Map<string, number>()
  const arc = D.arcs[g.arc]
  if (!arc) return out
  const caps = arc.asc.map((s) => s.cap)
  const stage = Math.max(g.stage, arcStageFor(g.arc, Math.max(g.target, g.level)))
  const curve = D.arcExp[arc.curve] ?? []
  // Ascending to a stage means first reaching the previous cap.
  const to = Math.max(g.target, stage > 0 ? caps[stage - 1] : 1)
  let exp = 0
  for (let lv = Math.max(1, g.level); lv < to; lv++) exp += curve[lv] ?? 0
  if (exp) out.set(ARC_EXP, exp)
  for (let s = g.stage + 1; s <= stage; s++) add(out, arc.asc[s]?.cost ?? [])
  return out
}

/** One planner entry: a character or an Arc. */
export type AnyGoal = { kind: 'char'; goal: Goal } | { kind: 'arc'; goal: ArcGoal }
export const costOf = (g: AnyGoal) => (g.kind === 'char' ? goalCost(g.goal) : arcGoalCost(g.goal))

export function totalCost(goals: Goal[], arcGoals: ArcGoal[] = []): Map<string, number> {
  const out = new Map<string, number>()
  const all = [...goals.map(goalCost), ...arcGoals.map(arcGoalCost)]
  for (const cost of all) for (const [id, n] of cost) out.set(id, (out.get(id) ?? 0) + n)
  return out
}

/** The books each kind of EXP is collected in, biggest first. */
export const EXP_BOOKS: Record<string, { id: string; exp: number }[]> = {
  [EXP]: Object.entries(D.expItems)
    .sort((a, b) => b[1] - a[1])
    .map(([id, exp]) => ({ id, exp })),
  [ARC_EXP]: Object.entries(D.arcExpItems)
    .sort((a, b) => b[1] - a[1])
    .map(([id, exp]) => ({ id, exp })),
}
export const EXP_ITEMS = EXP_BOOKS[EXP]
export const isExp = (id: string) => id === EXP || id === ARC_EXP

/** EXP the books in the inventory are worth. */
export function expFromBooks(kind: string, have: Record<string, number>) {
  return (EXP_BOOKS[kind] ?? []).reduce((sum, b) => sum + (have[b.id] ?? 0) * b.exp, 0)
}
export const expFromGuides = (have: Record<string, number>) => expFromBooks(EXP, have)

export type Group = 'base' | 'boss' | 'monster' | 'book' | 'arc' | 'weekly' | 'other'
export function groupOf(id: string): Group {
  if (id === GOLD || isExp(id)) return 'base'
  if (id.startsWith('WeaponBreakMaterial')) return 'arc'
  if (id.startsWith('Worldboss_material')) return 'boss'
  if (id.startsWith('OrdinaryMonMaterial')) return 'monster'
  if (id.startsWith('SkillUpMaterial')) return 'book'
  if (id.startsWith('weeklycloneboss')) return 'weekly'
  return 'other'
}
export const GROUP_ORDER: Group[] = ['base', 'boss', 'monster', 'book', 'arc', 'weekly', 'other']

const BASE_ORDER = [EXP, ARC_EXP, GOLD]
const rankInBase = (id: string) => (BASE_ORDER.includes(id) ? BASE_ORDER.indexOf(id) : BASE_ORDER.length)

/** Stable display order: by group, then material family, then tier. */
export function sortItems(ids: string[]) {
  return [...ids].sort((a, b) => GROUP_ORDER.indexOf(groupOf(a)) - GROUP_ORDER.indexOf(groupOf(b)) || (rankInBase(a) - rankInBase(b) || a.localeCompare(b)))
}

/** Ability kind from the game's key: basic attack, skill, ultimate, support (QTE). */
export function abilityKind(char: string, i: number): 'basic' | 'skill' | 'ultimate' | 'qte' {
  const key = D.chars[char]?.abilities[i]?.key ?? ''
  if (/Melee|Normal|Attack/i.test(key)) return 'basic'
  if (/Ultra|Ultimate/i.test(key)) return 'ultimate'
  if (/QTE|Support/i.test(key)) return 'qte'
  return (['basic', 'skill', 'ultimate', 'qte'] as const)[i] ?? 'skill'
}

/**
 * Splits the inventory between goals in order: the first character gets
 * first claim on every item. Returns, per goal, item → [need, left].
 */
export function allocate(goals: AnyGoal[] | Goal[], have: Record<string, number>): Map<string, [number, number]>[] {
  const pool = new Map<string, number>()
  const avail = (id: string) => pool.get(id) ?? (isExp(id) ? expFromBooks(id, have) : (have[id] ?? 0))
  return goals.map((g) => {
    const out = new Map<string, [number, number]>()
    const cost = 'kind' in g ? costOf(g) : goalCost(g)
    for (const [id, need] of cost) {
      const a = avail(id)
      const used = Math.min(a, need)
      pool.set(id, a - used)
      out.set(id, [need, need - used])
    }
    return out
  })
}

/** The one source worth a line on a tile: the anomalies, else the first activity, else a shop. */
export function mainSource(id: string): { text: string; faces: string[] } | null {
  const it = itemInfo(id)
  if (it.mobs?.length) {
    const names = it.mobs.map((m) => m.name)
    return { text: names.length > 2 ? `${names.slice(0, 2).join(', ')} +${names.length - 2}` : names.join(', '), faces: it.mobs.flatMap((m) => (m.img ? [m.img] : [])) }
  }
  const s = it.src?.find((x) => !x.shop) ?? it.src?.[0]
  return s ? { text: s.name, faces: s.img ? [s.img] : [] } : null
}

/** A bestiary portrait (anomaly or boss) shipped with the site. */
export const portraitUrl = (key: string) => `${import.meta.env.BASE_URL}mat-icons/${key}.webp`

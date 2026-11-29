import { describe, expect, it } from 'vitest'
import { ARC_EXP, EXP, GOLD, allocate, arcGoalCost, arcInfo, arcsFor, newArcGoal, effectiveTarget, goalCost, newGoal, stageFor, totalCost } from './materials'

const IROI = '1075'

describe('materials planner', () => {
  it('matches the in-game totals for a full Iroi build (Lv.1 → 80, four abilities 1 → 10)', () => {
    const cost = goalCost(newGoal(IROI))
    // Ascension 525,000 + abilities 1,748,000 + levelling.
    expect(cost.get('Worldboss_material_03')).toBe(86)
    expect(cost.get('OrdinaryMonMaterial_02_lv1')).toBe(17 + 40)
    expect(cost.get('SkillUpMaterial_02_lv3')).toBe(64)
    expect(cost.get('weeklycloneboss_a01_01')).toBe(32)
    expect(cost.get(GOLD)! - Math.round(cost.get(EXP)! / 4)).toBe(525_000 + 1_748_000)
  })

  it('counts levelling 1 → 20 like the game (100,790 EXP, 25,198 coins)', () => {
    const g = { ...newGoal(IROI), target: 20, abilities: [0, 1, 2, 3].map(() => [1, 1] as [number, number]) }
    const cost = goalCost(g)
    expect(cost.get(EXP)).toBe(100_790)
    expect(cost.get(GOLD)).toBe(25_198)
    expect(cost.size).toBe(2)
  })

  it('knows a level at a cap can be before or after the ascension', () => {
    expect(stageFor(IROI, 40)).toBe(2)
    expect(stageFor(IROI, 41)).toBe(3)
    const before = goalCost({ ...newGoal(IROI), level: 40, stage: 2, target: 50, abilities: [] })
    const after = goalCost({ ...newGoal(IROI), level: 40, stage: 3, target: 50, abilities: [] })
    expect(before.get('Worldboss_material_03')).toBe(8)
    expect(after.get('Worldboss_material_03')).toBeUndefined()
  })

  it('raises the level and ascension when a target ability needs it', () => {
    const g = { ...newGoal(IROI), target: 20, abilities: [[1, 10], [1, 1], [1, 1], [1, 1]] as [number, number][] }
    const t = effectiveTarget(g)
    expect(t.stage).toBe(6)
    expect(t.level).toBe(70)
    expect(t.raised).toBe(true)
  })

  it('adds goals together', () => {
    const one = goalCost(newGoal(IROI)).get(GOLD)!
    expect(totalCost([newGoal(IROI), newGoal(IROI)]).get(GOLD)).toBe(one * 2)
  })
})

describe('sharing the inventory between goals', () => {
  it('gives the first goal first claim', () => {
    const [a, b] = [newGoal('1075'), newGoal('1075')]
    const res = allocate([a, b], { Worldboss_material_03: 100 })
    expect(res[0].get('Worldboss_material_03')).toEqual([86, 0])
    expect(res[1].get('Worldboss_material_03')).toEqual([86, 72])
  })
})

describe('arcs', () => {
  it('counts an S-Class Arc ascension like the game (420,000 coins, 14/18/18)', () => {
    const cost = arcGoalCost(newArcGoal('fork_elyms'))
    expect(cost.get('WeaponBreakMaterial_02_lv1')).toBe(14)
    expect(cost.get('WeaponBreakMaterial_02_lv3')).toBe(18)
    expect(cost.get(GOLD)).toBe(420_000)
    expect(cost.get(ARC_EXP)).toBeGreaterThan(0)
  })

  it('offers the arcs a character can equip', () => {
    expect(arcsFor('1090')).toContain('fork_elyms')
    expect(totalCost([], [newArcGoal('fork_elyms')]).get(GOLD)).toBe(420_000)
    expect(arcsFor('1090').every((id) => arcInfo(id).group === arcInfo('fork_elyms').group)).toBe(true)
  })
})

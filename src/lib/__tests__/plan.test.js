import { describe, it, expect } from 'vitest'
import { buildPlan, planProgress, challengeGame, logGame, CHALLENGES, defaultPlanSettings, dayPlan } from '../plan.js'
import { replayGame, withInput, toPayload, resultOf } from '../model.js'

const finish = g => ({ ...g, finishedAt: '2026-12-23T20:00:00Z', result: resultOf(g, replayGame(g)), summary: replayGame(g).summary })
const D = (m, n) => ({ m, n })

describe('Schematraining', () => {
  const plan = buildPlan('2026-12-23', '2027-01-14')

  it('elke dag tot het toernooi, met warmgooien + 3 challenges', () => {
    expect(plan).toHaveLength(23)
    expect(plan[0].day).toBe('2026-12-23')
    expect(plan.at(-1)).toMatchObject({ day: '2027-01-14', phase: 'event' })
    for (const d of plan.slice(0, -2)) { expect(d.items[0].id).toBe('warmup'); expect(d.items).toHaveLength(4) }
    expect(plan[0].items.some(i => i.id === 'bobs')).toBe(true) // nulmeting
    const phases = Object.fromEntries(plan.map(d => [d.day, d.phase]))
    expect(phases['2026-12-31']).toBe('base')
    expect(phases['2027-01-01']).toBe('build')
    expect(phases['2027-01-08']).toBe('match')
    expect(phases['2027-01-12']).toBe('taper')
    // keys uniek
    const keys = plan.flatMap(d => d.items.map(i => i.key))
    expect(new Set(keys).size).toBe(keys.length)
  })

  it('elke challenge start een geldig spel met het schema-label', () => {
    for (const id of Object.keys(CHALLENGES)) {
      const g = challengeGame({ id, key: `2026-12-23:1:${id}` }, '2026-12-23')
      expect(g.config.plan).toEqual({ day: '2026-12-23', item: `2026-12-23:1:${id}`, id })
      expect(() => replayGame(g)).not.toThrow()
    }
  })

  it('D16-route: D16 → D8 → D4 en het aantal pijlen telt', () => {
    let g = challengeGame({ id: 'd16route', key: 'k' }, '2026-12-23')
    expect(g.config.targets).toEqual([16, 8, 4])
    g = withInput(g, { mode: 'darts', darts: [D(1, 16), D(2, 16), D(1, 8)] })
    g = withInput(g, { mode: 'darts', darts: [D(2, 8), D(0, 0), D(2, 4)] })
    const v = replayGame(g)
    expect(v.finished).toBe(true)
    expect(CHALLENGES.d16route.measure(finish(g))).toBe(6)
  })

  it('voortgang: gespeelde en afgevinkte challenges, doel en reeks', () => {
    const d0 = plan[0]
    const warm = d0.items[0]
    let g = challengeGame(warm, d0.day)
    for (let i = 0; i < 7; i++) g = withInput(g, { mode: 'total', score: 60 })
    const games = [finish(g)]
    for (const it of d0.items.slice(1)) games.push(toPayload(logGame(it, d0.day, null)).game)
    const p = planProgress(plan, games)
    expect(p.days[0].done).toBe(true)
    expect(p.days[0].items[0].best.value).toBe(60)
    expect(p.days[0].items[0].best.label).toBe('60.0 gem.')
    expect(p.days[1].done).toBe(false)
  })

  it('afvinken met uitslag', () => {
    const it = plan[1].items.find(i => i.id === 'score10')
    const g = toPayload(logGame(it, plan[1].day, 52)).game
    expect(g.kind).toBe('plan_log')
    const p = planProgress(plan, [g])
    const item = p.days[1].items.find(i => i.id === 'score10')
    expect(item).toMatchObject({ done: true, goalMet: true })
  })

  it('standaard tot 14 januari', () => {
    expect(defaultPlanSettings(new Date(2026, 11, 23))).toEqual({ start: '2026-12-23', event: '2027-01-14' })
    expect(defaultPlanSettings(new Date(2027, 0, 3)).event).toBe('2027-01-14')
    expect(dayPlan('2027-01-15', '2027-01-14')).toBeNull()
  })
})

import { describe, it, expect } from 'vitest'
import { newGame, withInput, toPayload } from '../model.js'
import { buildStats, profileSummary, doublesProgress, bobsSurvived } from '../statsAgg.js'

const T = (m, n) => ({ m, n })
const asData = games => {
  const ps = games.map(g => ({ g, p: toPayload(g) }))
  return { games: ps.map(x => x.p.game), turns: ps.flatMap(x => x.p.turns.map(t => ({ ...t, gameId: x.g.id }))) }
}
function x01(inputs, extra = {}) {
  let g = newGame({ kind: 'x01', mode: 'solo', config: { startScore: 101, legs: 1, doubleOut: true, starter: 'me', entry: 'darts' }, ...extra })
  for (const i of inputs) g = withInput(g, i)
  g.finishedAt = new Date().toISOString()
  return g
}

describe('statistieken', () => {
  const g1 = x01([
    { mode: 'darts', darts: [T(3, 20), T(1, 1), T(0, 0)] },   // 61 → 40 (op D20)
    { mode: 'darts', darts: [T(1, 20), T(0, 0), T(2, 10)] },  // D20 mis (S20 → 20, op D10), mis, D10 raak
  ])
  const g2 = x01([
    { mode: 'total', score: 60 },                              // 101 → 41
    { mode: 'total', score: 41, dartsAtFinish: 2, dartsAtDouble: 1 },
  ])
  const st = buildStats(asData([g1, g2]), { kind: 'x01' })

  it('telt uitgooi-% per kans en dubbel-% per dart apart', () => {
    // Kansen = beurten die begonnen op een uitgooibare rest: 101, 40 (g1) en 101, 41 (g2) → 4 kansen, 2 uit
    expect(st.checkout.chances).toBe(4)
    expect(st.checkout.turnPct).toBe(50)
    // Darts op de dubbel: g1 → mis op 40, S20 op 40, mis op 20, D10 raak = 4; g2 → 1 (opgegeven). Raak: 2
    expect(st.checkout.doubleDarts).toBe(5)
    expect(st.checkout.doubleHits).toBe(2)
  })
  it('dubbelkaart per dubbel', () => {
    expect(st.stats.doubles['20']).toEqual({ attempted: 2, hit: 0 })   // mis op 40 + S20 op 40
    expect(st.stats.doubles['10']).toEqual({ attempted: 2, hit: 1 })
  })
  it('legs, records en verdeling', () => {
    expect(st.legs.won).toBe(2)
    expect(st.legs.best).toBe(5)       // g2: 3 + 2 darts
    expect(st.records.bestAvg).toBeTruthy()
    expect(st.perGame.length).toBe(2)
    expect(st.dartStats.total).toBe(6)
    expect(st.countExact(60)).toBe(1)
  })
  it('extra details: uitgooi per aantal darts, rest na 9, per beurt', () => {
    expect(st.extra.byDarts.find(b => b.n === 3).count).toBe(1)
    expect(st.extra.byDarts.find(b => b.n === 2).count).toBe(1)
    expect(st.extra.dartsPerCheckout).toBe(2.5)
    expect(st.extra.visit[0].avg).toBe(60.5)
  })
  it('profiel-samenvatting', () => {
    const p = profileSummary(asData([g1, g2]))
    expect(p.games).toBe(2)
    expect(p.avg3).toBeGreaterThan(0)
  })
  it('periode-filter', () => {
    const old = x01([{ mode: 'total', score: 60 }])
    old.startedAt = '2020-01-01T00:00:00.000Z'
    const s = buildStats(asData([old, g1]), { kind: 'x01', period: '30' })
    expect(s.overview.games).toBe(1)
  })
})

import { dartBreakdown } from '../statsAgg.js'
describe('waar gingen de darts heen', () => {
  const g = x01([
    { mode: 'darts', darts: [T(3, 20), T(1, 1), T(0, 0)] },   // 101 → 40 (op D20)
    { mode: 'darts', darts: [T(1, 20), T(0, 0), T(2, 10)] },
  ])
  const data = asData([g])
  const a = dartBreakdown(data.turns.filter(t => t.side === 'me'))
  it('dubbel-darts: raak, binnen, buiten', () => {
    // mis op 40 (D20), S20 op 40 (binnen), mis op 20 (D10), D10 raak
    expect(a.doubleAim.attempted).toBe(4)
    expect(a.doubleAim.hit).toBe(1)
    expect(a.doubleAim.inside).toBe(1)
    expect(a.doubleAim.outside).toBe(2)
    const d20 = a.doubleAim.list.find(o => o.target === 20)
    expect(d20.attempted).toBe(2)
    expect(Object.fromEntries(d20.landed)).toEqual({ S20: 1, Mis: 1 })
  })
  it('heatmap-tellingen', () => {
    expect(a.total).toBe(6)
    expect(a.counts['3-20']).toBe(1)
    expect(a.counts['2-10']).toBe(1)
    expect(a.miss).toBe(2)
  })
})

describe('inzicht: hold/break en druk', () => {
  const me = { id: 'me', name: 'Ik', type: 'me' }, anna = { id: 'Anna', name: 'Anna', type: 'guest' }
  let g = newGame({ kind: 'x01', players: [me, anna], config: { startScore: 101, legs: 2, starter: 0 } })
  const play = list => { for (const i of list) g = withInput(g, i) }
  // Leg 1 (ik begin): ik 60, Anna 61 (rest 40 → op een uitgooi), ik 41 uit → hold
  play([{ mode: 'total', score: 60 }, { mode: 'total', score: 61 }, { mode: 'total', score: 41, dartsAtFinish: 2, dartsAtDouble: 1 }])
  // Leg 2 (Anna begint): Anna 60, ik 20, Anna 41 uit → geen break; ik bleef op 81
  play([{ mode: 'total', score: 60 }, { mode: 'total', score: 20 }, { mode: 'total', score: 41, dartsAtFinish: 2, dartsAtDouble: 1 }])
  g.finishedAt = new Date().toISOString()
  const st = buildStats(asData([g]), { kind: 'x01' })
  it('hold en break', () => {
    expect(st.insight.holdBreak).toMatchObject({ held: 1, holdLegs: 1, broke: 0, breakLegs: 1 })
  })
  it('druk: beurt terwijl de tegenstander op een uitgooi stond', () => {
    // Onder druk: mijn 41 (Anna op 40) en mijn 20 (Anna op 41). Anders: mijn 60.
    expect(st.insight.pressure.n).toBe(2)
    expect(st.insight.pressure.outChances).toBe(2)
    expect(st.insight.leftOn).toMatchObject({ n: 1, avg: 81 })
  })
})

describe("dubbels: Bob's 27 naast X01", () => {
  const bobs = (playOn, hits, at) => {
    let g = newGame({ kind: 'bobs27', mode: 'solo', config: { starter: 'me', playOn } })
    for (const h of hits) g = withInput(g, { hits: h })
    g.startedAt = at; g.finishedAt = at
    return g
  }
  it('dubbels gehaald telt gelijk voor officieel en doorspelen', () => {
    expect(bobsSurvived({ rounds: 5, busted: true })).toBe(4)
    expect(bobsSurvived({ rounds: 21, playOn: true, wouldBustAt: 7 })).toBe(6)
    expect(bobsSurvived({ rounds: 21, playOn: true, wouldBustAt: 25 })).toBe(20)
    expect(bobsSurvived({ rounds: 21, playOn: true, wouldBustAt: null })).toBe(21)
  })
  it('begin tegenover nu en per week', () => {
    const games = [
      ...Array.from({ length: 5 }, (_, i) => bobs(true, Array(21).fill(0), `2026-12-0${i + 1}T10:00:00.000Z`)),
      ...Array.from({ length: 5 }, (_, i) => bobs(true, Array(21).fill(1), `2026-12-1${i + 4}T10:00:00.000Z`)),
    ]
    const dp = doublesProgress(asData(games))
    expect(dp.bobs.first).toBe(0)
    expect(dp.bobs.last).toBeCloseTo(100 / 3)
    expect(dp.weeks.map(w => w.key)).toEqual(['2026-11-30', '2026-12-14'])
    expect(dp.weeks[0].survived).toBe(4) // alles mis: 27−2−4−6−8−10 → af bij D5, dus 4 dubbels gehaald
    expect(dp.x01.games).toBe(0)
  })
})

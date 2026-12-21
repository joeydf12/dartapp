import { describe, it, expect } from 'vitest'
import { newGame, withInput, toPayload, replayGame } from '../model.js'
import { botX01Turn } from '../bot.js'
import { doublesOverview, hundredStats, missKind, HUNDRED_COUNT } from '../deepStats.js'

const asData = games => {
  const ps = games.map(g => toPayload(g))
  return { games: ps.map(p => p.game), turns: ps.flatMap(p => p.turns.map(t => ({ ...t, gameId: p.game.id }))) }
}
let seed = 11
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
// Een solo X01-spel van 2 legs, per pijl, gegooid door de bot op het opgegeven niveau.
export function simX01(level, at) {
  let g = newGame({ kind: 'x01', mode: 'solo', config: { startScore: 501, legs: 2, doubleOut: true, starter: 'me', entry: 'darts' } })
  for (let i = 0; i < 400; i++) {
    const v = replayGame(g)
    if (v.finished) break
    g = withInput(g, botX01Turn(v.raw.remaining[0], level, { out: 'double' }, rnd))
  }
  g.startedAt = at; g.finishedAt = at
  return g
}
const bobs = (hits, at, playOn = true) => {
  let g = newGame({ kind: 'bobs27', mode: 'solo', config: { starter: 'me', playOn } })
  for (const h of hits) g = withInput(g, { hits: h })
  g.startedAt = g.finishedAt = at
  return g
}

describe('hoe een dubbel gemist wordt', () => {
  it('binnen, buiten, buurgetal, andere dubbel, ver weg', () => {
    expect(missKind({ m: 2, n: 16, doubleHit: true }, 16)).toBe('raak')
    expect(missKind({ m: 1, n: 16 }, 16)).toBe('binnen')
    expect(missKind({ m: 0, n: 0 }, 16)).toBe('buiten')
    expect(missKind({ m: 1, n: 8 }, 16)).toBe('naast')   // 8 ligt naast 16
    expect(missKind({ m: 1, n: 5 }, 20)).toBe('naast')   // 5 en 20: rand van de lijst
    expect(missKind({ m: 2, n: 8 }, 16)).toBe('andere dubbel')
    expect(missKind({ m: 1, n: 3 }, 16)).toBe('ver weg')
    expect(missKind({ m: 1, n: 25 }, 25)).toBe('binnen')
  })
})

describe('dubbelspagina', () => {
  const games = [simX01(3, '2026-12-01T18:00:00Z'), simX01(3, '2026-12-08T18:00:00Z'), bobs(Array(21).fill(1), '2026-12-09T18:00:00Z')]
  const data = asData(games)
  it('telt wedstrijd en training samen en apart', () => {
    const all = doublesOverview(data, { now: Date.parse('2026-12-16T12:00:00Z') })
    const m = doublesOverview(data, { source: 'match' }), t = doublesOverview(data, { source: 'training' })
    expect(t.totals.attempted).toBe(63); expect(t.totals.hit).toBe(21)
    expect(m.totals.attempted).toBeGreaterThan(0)
    expect(m.totals.hit).toBe(4) // 2 spellen × 2 legs
    expect(all.totals.attempted).toBe(m.totals.attempted + 63)
    expect(all.list.find(d => d.target === 5).training).toEqual({ attempted: 3, hit: 1 })
    expect(all.sources).toMatchObject({ x01: 2, bobs27: 1 })
    expect(all.byOrder[0].attempted).toBeGreaterThan(0)
    expect(sumObj(all.miss.totals)).toBe(all.miss.sum)
  })
  it('periode filtert op datum', () => {
    expect(doublesOverview(data, { period: '1' }).empty).toBe(true)
  })
})
const sumObj = o => Object.values(o).reduce((a, b) => a + b, 0)

describe('100 cijfers', () => {
  it('heeft precies 100 cijfers en vergelijkt de laatste 5 spellen', () => {
    expect(HUNDRED_COUNT).toBe(100)
    const games = [...Array.from({ length: 5 }, (_, i) => simX01(2, `2026-11-0${i + 1}T18:00:00Z`)), ...Array.from({ length: 5 }, (_, i) => simX01(9, `2026-12-0${i + 1}T18:00:00Z`))]
    const hs = hundredStats(asData(games))
    expect(hs.items.length).toBe(100)
    expect(new Set(hs.items.map(x => x.key)).size).toBe(100)
    expect(hs.hasRecent).toBe(true)
    const avg = hs.items.find(x => x.key === 'avg')
    expect(avg.recent).toBeGreaterThan(avg.all)        // laatste 5 op een hoger niveau
    expect(hs.up.some(x => x.key === 'avg' || x.key === 'ppd' || x.key === 'first9')).toBe(true)
    expect(hs.items.find(x => x.key === 'legs').all).toBe(20)
    // Geen enkel getal mag NaN of oneindig zijn.
    for (const it of hs.items) for (const v of [it.all, it.recent]) if (typeof v === 'number') expect(Number.isFinite(v)).toBe(true)
  })
  it('werkt ook met weinig of geen data', () => {
    const hs = hundredStats({ games: [], turns: [] })
    expect(hs.x01Games).toBe(0)
    expect(hs.items.length).toBe(100)
    expect(hundredStats(asData([simX01(5, '2026-12-01T18:00:00Z')])).hasRecent).toBe(false)
  })
})

describe('bevestigde pijlen (schatting bij een totaal)', () => {
  it('tellen mee voor de vakken, niet voor pijl 1/2/3', () => {
    const S = n => ({ m: 1, n, points: n }), T = n => ({ m: 3, n, points: 3 * n })
    const data = {
      games: [{ id: 'g', kind: 'x01', mode: 'solo', config: { startScore: 501, out: 'double' }, startedAt: '2026-12-20T18:00:00Z', result: 'solo' }],
      turns: [
        { id: 'a', gameId: 'g', seq: 1, legNumber: 1, side: 'me', mode: 'darts', score: 100, remainingBefore: 501, remainingAfter: 401, dartsThrown: 3, darts: [T(20), S(20), S(20)] },
        { id: 'b', gameId: 'g', seq: 2, legNumber: 1, side: 'me', mode: 'total', score: 44, remainingBefore: 401, remainingAfter: 357, dartsThrown: 3,
          input: { score: 44, guess: [{ m: 1, n: 12 }, { m: 1, n: 20 }, { m: 1, n: 12 }], guessPick: 'own' } },
      ],
    }
    const v = Object.fromEntries(hundredStats(data).items.map(x => [x.key, x.all]))
    expect(v.dartsKnown).toBe(6)
    expect(v.in20).toBeCloseTo(400 / 6)          // 3 echt + 1 bevestigd van 6
    expect(v.t20d1).toBe(100)                    // alleen de echte beurt
    expect(v.d1).toBe(180)
    expect(v.d2).toBe(60)                        // bevestigde S20 als "pijl 2" telt niet mee
  })
})

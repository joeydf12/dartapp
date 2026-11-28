import { describe, it, expect } from 'vitest'
import { botX01Turn, LEVEL_AVG, steerLevel } from '../bot.js'
import { evalDarts } from '../darts/x01rules.js'
import { computePlayerStats } from '../darts/stats.js'
import { gameStats, engineTurn } from '../statsAgg.js'
import { defaultDouble } from '../../pages/play/x01pads.jsx'

// Vaste random-generator zodat de test altijd hetzelfde loopt.
const seeded = seed => () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296 }

function playLeg(level, rnd) {
  let rem = 501, points = 0, darts = 0
  for (let i = 0; i < 300 && rem > 0; i++) {
    const r = evalDarts(rem, botX01Turn(rem, level, { out: 'double' }, rnd, { points, darts }).darts, { out: 'double' })
    points += r.score; darts += r.dartsThrown; rem = r.remainingAfter
  }
  return (points / darts) * 3
}

describe('dartbot blijft dicht bij zijn niveau', () => {
  for (const level of [1, 5, 10]) {
    it(`niveau ${level}: gemiddelde en spreiding per leg`, () => {
      const rnd = seeded(level * 7 + 1)
      const legs = Array.from({ length: 300 }, () => playLeg(level, rnd)).sort((a, b) => a - b)
      const mean = legs.reduce((a, b) => a + b, 0) / legs.length
      expect(Math.abs(mean - LEVEL_AVG[level - 1])).toBeLessThan(3)
      // 80% van de legs binnen ±9 van het niveau (voorheen tot ±20)
      expect(legs[30]).toBeGreaterThan(LEVEL_AVG[level - 1] - 9)
      expect(legs[270]).toBeLessThan(LEVEL_AVG[level - 1] + 9)
    })
  }
  it('stuurt bij: voorlopen maakt zwakker, achterlopen sterker', () => {
    expect(steerLevel(1, { points: 60, darts: 3 })).toBeLessThan(1)
    expect(steerLevel(1, { points: 0, darts: 9 })).toBeGreaterThan(1)
    expect(steerLevel(5, null)).toBe(5)
  })
})

describe('dubbels bij totaalinvoer', () => {
  const t = (o) => ({ playerId: 'me', matchId: 'g', legNumber: 1, mode: 'total', isBust: false, isCheckout: false, dartsThrown: 3, ...o })
  it('gekozen dubbel telt per doel; zonder keuze de dubbel waar je op stond', () => {
    const s = computePlayerStats([
      t({ score: 0, remainingBefore: 32, dartsAtDouble: 3 }),                       // 3 mis op D16
      t({ score: 32, remainingBefore: 32, dartsAtDouble: 2, dartsThrown: 2, isCheckout: true, doubleTarget: 8 }), // uit op D8
    ]).get('me')
    expect(s.doubles['16']).toEqual({ attempted: 3, hit: 0 })
    expect(s.doubles['8']).toEqual({ attempted: 2, hit: 1 })
    expect(s.mostMissedDouble.target).toBe(16)
  })
  it('standaard dubbel: waar je op staat, anders het einde van de route', () => {
    expect(defaultDouble(32, { score: 0 })).toBe(16)
    expect(defaultDouble(50, { score: 0 })).toBe(25)
    expect(defaultDouble(57, { score: 57, dartsAtFinish: 2 })).toBe(20) // 17, D20
  })
})

describe('gameStats (één spel)', () => {
  it('telt banden, busts, dubbels en legs', () => {
    const turns = [
      { legNumber: 1, mode: 'total', score: 45, dartsThrown: 3, remainingBefore: 101, isBust: false, isCheckout: false, input: {} },
      { legNumber: 1, mode: 'total', score: 0, dartsThrown: 3, remainingBefore: 56, isBust: true, isCheckout: false, input: { dartsAtDouble: 1 } },
      { legNumber: 1, mode: 'total', score: 56, dartsThrown: 2, remainingBefore: 56, isBust: false, isCheckout: true, input: { dartsAtDouble: 1, doubleTarget: 20 } },
    ]
    const s = gameStats(turns)
    expect(s.bands[10]).toBe(2); expect(s.bands[40]).toBe(2); expect(s.bands[60]).toBe(0)
    expect(s.busts).toBe(1)
    expect(s.legsWon).toBe(1); expect(s.bestLeg).toBe(8)
    expect(s.doubleList.find(d => d.target === 20)).toMatchObject({ attempted: 1, hit: 1 })
    expect(engineTurn(turns[2], 'p').doubleTarget).toBe(20)
  })
})

import { levelForAvgExact, avgForLevel, botLevelOf } from '../bot.js'
import { comparePeriods, milestones } from '../statsAgg.js'

describe('bot met eigen gemiddelde', () => {
  it('niveau en gemiddelde zijn elkaars omgekeerde', () => {
    for (const a of [22, 30, 37, 45, 58, 73, 97]) expect(avgForLevel(levelForAvgExact(a))).toBeCloseTo(a, 5)
    expect(botLevelOf({ botLevel: 7 })).toBe(7)
    expect(botLevelOf({ botLevel: 7, botAvg: 40 })).toBeCloseTo(4, 5)
  })
  it('gooit rond het gekozen gemiddelde', () => {
    const rnd = seeded(99)
    const lvl = levelForAvgExact(37)
    const legs = Array.from({ length: 200 }, () => playLeg(lvl, rnd))
    const mean = legs.reduce((a, b) => a + b, 0) / legs.length
    expect(Math.abs(mean - 37)).toBeLessThan(3)
  })
})

describe('voortgang: periodes en mijlpalen', () => {
  const day = 864e5, now = Date.parse('2026-11-28T12:00:00Z')
  const game = (daysAgo, o) => ({ at: new Date(now - daysAgo * day).toISOString(), points: 300, darts: 30, chances: 2, checkouts: 1, doubleDarts: 4, doubleHits: 1, s100: 1, s180: 0, busts: 0, first9: 40, legDarts: 30, avg3: 30, highest: 100, highOut: 40, bestLeg: 30, bands: { 140: 0 }, ...o })
  it('vergelijkt de laatste 30 dagen met de 30 daarvoor', () => {
    const list = [game(40, { points: 300, darts: 30 }), game(5, { points: 400, darts: 30 })]
    const c = comparePeriods(list, 30, now)
    expect(c.cur.games).toBe(1); expect(c.prev.games).toBe(1)
    expect(c.cur.avg3).toBeCloseTo(40); expect(c.prev.avg3).toBeCloseTo(30)
  })
  it('mijlpalen krijgen de datum van het eerste spel waarin het lukte', () => {
    const list = [game(10, { highest: 60 }), game(5, { highest: 140, avg3: 41, bestLeg: 24 })]
    const m = milestones(list)
    const at = id => m.all.find(x => x.id === id).at
    expect(at('t60')).toBe(list[0].at)
    expect(at('t140')).toBe(list[1].at)
    expect(at('t180')).toBeNull()
    expect(at('avg40')).toBe(list[1].at)
    expect(at('leg24')).toBe(list[1].at)
    expect(m.next.find(x => x.group === 'Beurt').id).toBe('t180')
  })
})

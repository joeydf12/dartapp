import { describe, it, expect } from 'vitest'
import { aimModel, scoreTable, estimatedStats } from '../estimate.js'

const turn = (darts, extra = {}) => ({ side: 'me', mode: 'darts', remainingBefore: 501, darts, score: darts.reduce((a, d) => a + d.m * d.n, 0), dartsThrown: 3, gameId: 'g', ...extra })
const S = n => ({ m: 1, n }), T = n => ({ m: 3, n })

describe('pijlen schatten uit een totaal', () => {
  const table = scoreTable(aimModel([]))
  it('kiest de waarschijnlijkste drie pijlen', () => {
    expect(table[45].label).toBe('20 · 20 · 5'.replace(/\d+/g, x => `S${x}`))
    expect(table[26].darts.map(d => d.n).sort((a, b) => a - b)).toEqual([1, 5, 20])
    expect(table[60].label).toBe('S20 · S20 · S20')
    expect(table[100].darts.filter(d => d.m === 3 && d.n === 20).length).toBe(1)
    expect(table[180].label).toBe('T20 · T20 · T20')
    expect(table[180].certainty).toBeCloseTo(1)
    expect(table[179]).toBeNull()   // niet te gooien
  })
  it('zekerheid en verwachte aantallen kloppen', () => {
    expect(table[45].certainty).toBeGreaterThan(table[60].certainty)
    expect(table[180].expected.t20).toBeCloseTo(3)
    expect(table[60].expected.t20).toBeGreaterThan(0)   // T20 + twee missers telt een beetje mee
    expect(table[60].expected.t20).toBeLessThan(1)
  })
  it('leert van je eigen pijlen', () => {
    // Iemand die bijna altijd in de 19 en de 1 belandt: 39 wordt dan 19 · 19 · 1.
    const own = Array.from({ length: 100 }, () => turn([S(19), S(19), S(1)]))
    const t = scoreTable(aimModel(own))
    expect(t[39].label).toBe('S19 · S19 · S1')
  })
  it('telt alleen totaal-beurten in de scorefase en houdt echte cijfers apart', () => {
    const data = {
      games: [{ id: 'g', kind: 'x01' }],
      turns: [
        turn([S(20), S(20), S(5)]), turn([T(20), S(20), S(1)]),
        { side: 'me', mode: 'total', remainingBefore: 501, score: 45, dartsThrown: 3, gameId: 'g' },
        { side: 'me', mode: 'total', remainingBefore: 120, score: 45, dartsThrown: 3, gameId: 'g' },   // geen scorefase
        { side: 'me', mode: 'total', remainingBefore: 300, score: 0, isBust: true, dartsThrown: 3, gameId: 'g' },
      ],
    }
    const es = estimatedStats(data)
    expect(es.estimated.turns).toBe(1)
    expect(es.real.turns).toBe(2)
    expect(es.real.t20).toBeCloseTo(100 / 6)
    expect(es.check.exact).toBe(100)
    expect(es.top[0]).toMatchObject({ score: 45, n: 1 })
  })
})

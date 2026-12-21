import { describe, it, expect } from 'vitest'
import { aimModel, scoreTable, estimatedStats, shouldAskDarts, TO19, OUTCOMES, knownDarts, guessMemory } from '../estimate.js'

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
        { side: 'me', mode: 'total', remainingBefore: 90, score: 45, dartsThrown: 3, gameId: 'g' },   // 100 of lager: niet schatten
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
  it('geeft 6 voorstellen per score, de eerste is de waarschijnlijkste', () => {
    const t = scoreTable(aimModel([]))
    expect(t[45].options.length).toBe(6)
    expect(t[45].options[0].label).toBe(t[45].label)
    expect(t[45].options[0].chance).toBeGreaterThan(t[45].options[1].chance)
    expect(new Set(t[45].options.map(o => o.label)).size).toBe(6)
    for (const o of t[45].options) expect(o.darts.reduce((a, d) => a + d.m * d.n, 0)).toBe(45)
  })
  it('blijft leren van bevestigde totaal-beurten', () => {
    // Steeds bevestigd dat 39 = 19 · 19 · 1: dan wordt dat het eerste voorstel.
    const conf = Array.from({ length: 60 }, () => ({ side: 'me', mode: 'total', remainingBefore: 400, score: 39, dartsThrown: 3, gameId: 'g', input: { guess: [S(19), S(19), S(1)], guessPick: 'own' } }))
    expect(scoreTable(aimModel([]))[39].label).not.toBe('S19 · S19 · S1')
    expect(scoreTable(aimModel(conf))[39].label).toBe('S19 · S19 · S1')
    const es = estimatedStats({ games: [{ id: 'g', kind: 'x01' }], turns: conf })
    expect(es.confirm).toMatchObject({ n: 60, own: 60, first: 0 })
    expect(es.estimated.confirmed).toBe(60)
    expect(es.estimated.t20).toBe(0)
  })
  it('vraagt alleen boven de 100, bij een gewone totaal-beurt', () => {
    const t = { mode: 'total', remainingBefore: 301, score: 45, dartsThrown: 3 }
    expect(shouldAskDarts(t)).toBe(true)
    expect(shouldAskDarts({ ...t, remainingBefore: 100 })).toBe(false)
    expect(shouldAskDarts({ ...t, remainingBefore: 101 })).toBe(true)
    expect(shouldAskDarts({ ...t, isBust: true })).toBe(false)
    expect(shouldAskDarts({ ...t, mode: 'darts' })).toBe(false)
    expect(shouldAskDarts({ ...t, input: { guessSkipped: true } })).toBe(false)
    expect(shouldAskDarts({ ...t, input: { guess: [S(20), S(20), S(5)] } })).toBe(false)
  })
  it('herkent beurten op de 19 met jouw spreiding', () => {
    // Op de 20 vaak in de 5 (links); op de 19 is links de 7.
    const lab = i => `${OUTCOMES[i].m}-${OUTCOMES[i].n}`
    const at = (m, n) => OUTCOMES.findIndex(d => d.m === m && d.n === n)
    expect(lab(TO19[at(1, 20)])).toBe('1-19')
    expect(lab(TO19[at(1, 5)])).toBe('1-7')
    expect(lab(TO19[at(1, 1)])).toBe('1-3')
    expect(lab(TO19[at(3, 12)])).toBe('3-16')
    expect(TO19.every((j, i) => TO19[j] === i)).toBe(true)
    const own = [
      ...Array.from({ length: 80 }, () => turn([S(20), S(20), S(5)])),
      ...Array.from({ length: 20 }, () => turn([S(19), S(19), S(7)])),
    ]
    const m = aimModel(own)
    expect(m.w19).toBeGreaterThan(0.1)
    expect(scoreTable(m)[45].label).toBe('S20 · S20 · S5')
    expect(scoreTable(m)[45].options.some(o => o.label === 'S19 · S19 · S7')).toBe(true)
    expect(aimModel([]).w19).toBe(0)
  })
  it('bekende pijlen: per pijl of bevestigd, verder niets', () => {
    expect(knownDarts(turn([S(20), S(12), S(1)])).length).toBe(3)
    expect(knownDarts({ mode: 'total', input: { guess: [S(20), S(12), S(1)] } }).length).toBe(3)
    expect(knownDarts({ mode: 'total', input: {} })).toEqual([])
  })
  it('leert van "Klopt niet": afgewezen minder snel, correcties zwaarder', () => {
    const tot = (score, input) => ({ side: 'me', mode: 'total', remainingBefore: 400, score, dartsThrown: 3, gameId: 'g', input })
    // 44: eerst 20 · 20 · 4. Twee keer afgewezen: dan niet meer als eerste voorstel, maar wel nog te kiezen.
    const base = scoreTable(aimModel([]))[44]
    expect(base.label).toBe('S20 · S20 · S4')
    const rej = Array.from({ length: 2 }, () => tot(44, { guessSkipped: true, guessRejected: base.darts }))
    const t1 = scoreTable(aimModel(rej), guessMemory(rej))[44]
    expect(t1.label).not.toBe(base.label)
    expect(t1.options.some(o => o.label === base.label)).toBe(true)
    // Twee keer zelf 20 · 12 · 12 ingevuld bij 44 (en 20 · 20 · 4 afgewezen): dat wordt het eerste voorstel.
    const own = Array.from({ length: 2 }, () => tot(44, { guess: [S(20), S(12), S(12)], guessPick: 'own', guessRejected: base.darts }))
    expect(scoreTable(aimModel(own), guessMemory(own))[44].label).toBe('S20 · S12 · S12')
    // Een correctie telt zwaarder dan "Klopt".
    const m = guessMemory([tot(33, { guess: [S(20), S(12), S(1)], guessPick: 'own' }), tot(33, { guess: [S(20), S(5), S(8)], guessPick: 'first' })])
    expect(m[33]['1-1|1-12|1-20'].c).toBeGreaterThan(m[33]['1-20|1-5|1-8'].c)
  })
})

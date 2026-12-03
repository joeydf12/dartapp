import { describe, it, expect } from 'vitest'
import { replayFrames, legSummary, segmentTable, turnsWithSegment } from '../replay.js'

const D = (m, n) => ({ m, n, points: m === 0 ? 0 : n === 25 ? (m === 2 ? 50 : 25) : n * m })
const turns = [
  { seq: 1, legNumber: 1, input: { p: 0 }, score: 100, dartsThrown: 3, remainingBefore: 301, remainingAfter: 201, darts: [D(3, 20), D(1, 20), D(1, 20)] },
  { seq: 2, legNumber: 1, input: { p: 1 }, score: 60, dartsThrown: 3, remainingBefore: 301, remainingAfter: 241, darts: null },
  { seq: 3, legNumber: 1, input: { p: 0 }, score: 201, dartsThrown: 3, remainingBefore: 201, remainingAfter: 201, isBust: true, darts: [D(3, 20), D(0, 0), D(1, 5)] },
  { seq: 5, legNumber: 2, input: { p: 1 }, score: 45, dartsThrown: 3, remainingBefore: 301, remainingAfter: 256, darts: null },
]
turns[2].score = 0
turns.push({ seq: 4, legNumber: 1, input: { p: 1 }, score: 241, dartsThrown: 3, remainingBefore: 241, remainingAfter: 0, isCheckout: true, darts: null })
turns.sort((a, b) => a.seq - b.seq)

describe('replay', () => {
  it('stand na elke beurt, legs tellen en rest resetten per leg', () => {
    const fr = replayFrames(turns, 2, 301)
    expect(fr[0].rest).toEqual([201, 301])
    expect(fr[3].legsWon).toEqual([0, 1])
    expect(fr[4].leg).toBe(2)
    expect(fr[4].rest).toEqual([301, 256])
    expect(fr[4].legTurn).toBe(1)
  })
  it('per leg de cijfers', () => {
    const ls = legSummary(turns, 2)
    expect(ls[0].winner).toBe(1)
    expect(ls[0].per[0].darts).toBe(6)
    expect(ls[0].per[0].avg).toBe(50)
    expect(ls[0].per[0].busts).toBe(1)
    expect(ls[0].per[1].out).toBe(241)
    expect(ls[1].per[0]).toBe(null)
  })
  it('meest geraakte vakken en per nummer', () => {
    const s = segmentTable(turns)
    expect(s.total).toBe(6)
    expect(s.top[0]).toMatchObject({ name: 'T20', count: 2 })
    expect(s.numbers[0]).toMatchObject({ n: 20, s: 2, t: 2, total: 4, points: 160 })
    expect(turnsWithSegment(turns, '3-20').map(t => t.seq)).toEqual([1, 3])
    expect(turnsWithSegment(turns, 'mis').map(t => t.seq)).toEqual([3])
  })
})

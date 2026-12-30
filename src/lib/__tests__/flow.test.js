import { describe, it, expect } from 'vitest'
import { sessionFlow, doubleMisses } from '../flow.js'
import { aiContext } from '../aiContext.js'
import { computePlayerStats, isMissBust } from '../darts/stats.js'

const T = (gameId, seq, o) => ({ id: `${gameId}-${seq}`, gameId, seq, side: 'me', legNumber: 1, dartsThrown: 3, isBust: false, isCheckout: false, remainingBefore: 501, score: 45, mode: 'total', ...o })

describe('bust telt als mis', () => {
  it('bust op een kleine rest bij totaalinvoer = drie pijlen mis op de dubbel', () => {
    const turns = [T('g', 1, { remainingBefore: 32, score: 0, isBust: true }), T('g', 2, { remainingBefore: 32, score: 32, isCheckout: true, dartsAtDouble: 1 })]
    const s = computePlayerStats(turns.map(t => ({ ...t, playerId: 'me' }))).get('me')
    expect(s.busts).toBe(0)
    expect(s.missBusts).toBe(1)
    expect(s.doublesAttempted).toBe(4)
    expect(s.doublesHit).toBe(1)
    expect(s.doubles['16']).toEqual({ attempted: 4, hit: 1 })
  })
  it('per pijl of op een hoge rest blijft een bust een bust', () => {
    expect(isMissBust(T('g', 1, { remainingBefore: 32, isBust: true, mode: 'darts' }))).toBe(false)
    expect(isMissBust(T('g', 1, { remainingBefore: 90, isBust: true }))).toBe(false)
  })
})

describe('verloop en dubbelmissers', () => {
  const games = [1, 2, 3].map(i => ({ id: `x${i}`, kind: 'score_training', startedAt: `2026-12-2${i}T18:00:00Z` }))
  const turns = games.flatMap(g => Array.from({ length: 24 }, (_, i) => T(g.id, i + 1, { remainingBefore: null, score: i < 12 ? 60 : 40 })))
  it('ziet dat de tweede helft slechter is', () => {
    const f = sessionFlow({ games, turns })
    expect(f.scoring.long).toBe(3)
    expect(f.scoring.drop).toBe(3)
    expect(f.verdict.kind).toBe('down')
    expect(f.scoring.blocks[0].avg).toBe(60)
  })
  it('D16-route: missers per dubbel uit de volgorde', () => {
    const g = { id: 'd', kind: 'doubles', startedAt: '2026-12-28T20:00:00Z', config: { targets: [16, 8, 4] } }
    const darts = [[0, 0], [2, 16], [2, 8], [1, 4], [1, 4], [1, 13], [0, 0], [1, 18], [1, 4], [2, 4]]
    const ts = [0, 3, 6, 9].map((s, i) => T('d', i + 1, { remainingBefore: null, darts: darts.slice(s, s + 3).map(([m, n]) => ({ m, n })) }))
    const dm = doubleMisses({ games: [g], turns: ts })
    const d4 = dm.find(o => o.target === 4)
    expect(d4).toMatchObject({ n: 7, hit: 1, inside: 3, outside: 1, left: 1, right: 1 })
  })
  it('samenvatting voor de AI bevat geen account-gegevens', () => {
    const ctx = aiContext({ games, turns, user: { username: 'iemand@example.com' } }, { plan: { event: '2027-01-14' } }, '2026-12-28')
    const txt = JSON.stringify(ctx)
    expect(txt).not.toContain('example.com')
    expect(ctx.toernooi).toBe('2027-01-14')
    expect(ctx.spellenLaatste14dagen.length).toBe(3)
  })
})

import { describe, it, expect, afterEach } from 'vitest'
import { bustNeighbours, checkoutRoute } from '../darts/checkouts.js'
import { x01Summary, warmedUp, dayReport, setupStats, notesOf, noteGame, weekReport } from '../coach.js'
import { newGame, setCurrentSetup, toPayload } from '../model.js'
import { buildPlan, planProgress } from '../plan.js'

const T = (gameId, seq, legNumber, score, rb, extra = {}) => ({ gameId, seq, legNumber, side: 'me', score, remainingBefore: rb, remainingAfter: rb - score, dartsThrown: 3, isBust: false, isCheckout: false, mode: 'total', input: {}, ...extra })

describe('trainer-hulpjes', () => {
  afterEach(() => setCurrentSetup(null))

  it('bust-waarschuwing bij kleine rest', () => {
    const r = checkoutRoute(7)
    expect(r[0].m).toBe(1)
    expect(bustNeighbours(7, r[0]).length).toBe(2)
    expect(bustNeighbours(41, checkoutRoute(41)[0])).toEqual([])
    expect(bustNeighbours(7, { m: 2, n: 3 })).toEqual([])
  })

  it('X01-samenvatting: gemiddelde, first 9 per leg, lage beurten', () => {
    const turns = [T('g', 1, 1, 60, 501), T('g', 2, 1, 21, 441), T('g', 3, 1, 45, 420), T('g', 4, 1, 100, 375), T('g', 5, 2, 30, 501)]
    const s = x01Summary([{ id: 'g', kind: 'x01' }], turns)
    expect(s.avg3).toBe(51.2)
    expect(s.first9).toBe(39) // (60+21+45+30)/12*3
    expect(s.low).toBe(1)
    expect(s.s100).toBe(1)
  })

  it('warmgegooid en dagrapport', () => {
    const day = '2026-12-27'
    const games = [{ id: 'w', kind: 'score_training', config: { rounds: 7 }, startedAt: `${day}T10:00:00`, finishedAt: `${day}T10:05:00` }]
    expect(warmedUp(games, day)).toBe(true)
    expect(warmedUp(games, '2026-12-28')).toBe(false)
    const data = { games: [...games, { id: 'g', kind: 'x01', mode: 'pvp', opponentName: 'Tim', result: 'won', summary: { legs: [3, 1] }, startedAt: `${day}T11:00:00`, finishedAt: `${day}T11:30:00` }], turns: [T('g', 1, 1, 60, 501)] }
    const rep = dayReport(data, day)
    expect(rep.warmedUp).toBe(true)
    expect(rep.matches[0]).toMatchObject({ opp: 'Tim', result: 'won' })
    expect(rep.x01.avg3).toBe(60)
    expect(weekReport(data, '2026-12-28').now.days).toBe(1)
  })

  it('uitrusting gaat mee met elk nieuw spel', () => {
    setCurrentSetup('lange shaft')
    const g = newGame({ kind: 'score_training', players: [{ id: 'me', name: 'Ik', type: 'me' }], config: {} })
    expect(g.config.setup).toBe('lange shaft')
    const st = setupStats({ games: [{ ...g, startedAt: '2026-12-27T10:00:00', finishedAt: 'x', summary: { avgMe: 44 } }], turns: [] })
    expect(st[0]).toMatchObject({ name: 'lange shaft', scoreAvg: 44 })
  })

  it('notities per dag', () => {
    const n = toPayload(noteGame('2026-12-27', 4, 'lange shaft beter')).game
    expect(notesOf([n], '2026-12-27')[0].config).toMatchObject({ feel: 4, note: 'lange shaft beter' })
  })

  it('een gewone wedstrijd telt voor de wedstrijd-challenge van die dag', () => {
    const plan = buildPlan('2027-01-01', '2027-01-14')
    const d = plan.find(x => x.day === '2027-01-08')
    const g = { id: 'm', kind: 'x01', mode: 'pvp', opponentName: 'Tim', result: 'won', summary: { legs: [3, 1] }, config: {}, startedAt: '2027-01-08T18:00:00', finishedAt: '2027-01-08T18:40:00' }
    const p = planProgress(plan, [], [g])
    const day = p.days.find(x => x.day === d.day)
    expect(day.items.find(i => i.id === 'match')).toMatchObject({ done: true, viaMatch: true })
    expect(day.items.find(i => i.id === 'match').best.label).toBe('W 3-1 vs Tim')
    expect(day.items.find(i => i.id === 'matchCold').done).toBe(false)
  })
})

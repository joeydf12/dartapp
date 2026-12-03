// Eén potje terugkijken: beurt voor beurt de stand, per leg de cijfers, en
// welke vakken je het meest raakte. Werkt op de beurten zoals ze in de
// geschiedenis staan (data.turns van één spel).
import { dartName } from './statsAgg.js'

export const playerIdx = t => t.input?.p ?? (t.side === 'me' ? 0 : 1)
const sum = (a, f) => a.reduce((x, y) => x + f(y), 0)
const avg3 = (pts, darts) => (darts ? (pts / darts) * 3 : null)
const val = d => d.points ?? (d.m === 0 ? 0 : d.n === 25 ? (d.m === 2 ? 50 : 25) : d.n * d.m)

// Elke beurt met de stand ná die beurt: rest per speler en gewonnen legs.
// start = beginscore (X01) of null.
export function replayFrames(turns, nPlayers, start = null) {
  const ordered = [...turns].sort((a, b) => a.seq - b.seq)
  const legsWon = Array(nPlayers).fill(0)
  let leg = null, rest = Array(nPlayers).fill(start), legTurn = 0
  return ordered.map(t => {
    if (t.legNumber !== leg) { leg = t.legNumber; rest = Array(nPlayers).fill(start); legTurn = 0 }
    const p = playerIdx(t)
    legTurn++
    rest = rest.slice()
    rest[p] = t.remainingAfter ?? (rest[p] == null ? null : rest[p] - (t.isBust ? 0 : t.score))
    if (t.isCheckout) legsWon[p]++
    return { t, p, leg: t.legNumber, legTurn, rest, legsWon: legsWon.slice() }
  })
}

// Per leg en per speler: darts, gemiddelde, first 9, hoogste beurt, uitgooi.
export function legSummary(turns, nPlayers) {
  const legs = [...new Set(turns.map(t => t.legNumber))].sort((a, b) => a - b)
  return legs.map(l => {
    const lt = turns.filter(t => t.legNumber === l).sort((a, b) => a.seq - b.seq)
    const win = lt.find(t => t.isCheckout)
    const per = Array.from({ length: nPlayers }, (_, p) => {
      const own = lt.filter(t => playerIdx(t) === p)
      if (!own.length) return null
      const darts = sum(own, t => t.dartsThrown), pts = sum(own, t => (t.isBust ? 0 : t.score))
      const f9 = own.slice(0, 3)
      return {
        turns: own.length, darts, avg: avg3(pts, darts),
        first9: avg3(sum(f9, t => (t.isBust ? 0 : t.score)), sum(f9, t => t.dartsThrown)),
        high: Math.max(0, ...own.map(t => (t.isBust ? 0 : t.score))),
        busts: own.filter(t => t.isBust).length,
        out: own.find(t => t.isCheckout)?.score ?? null,
      }
    })
    return { leg: l, winner: win ? playerIdx(win) : null, per }
  })
}

// Welke vakken het meest geraakt, en per nummer hoe vaak single/dubbel/treble.
export function segmentTable(turns) {
  const darts = turns.flatMap(t => (Array.isArray(t.darts) ? t.darts : []))
  if (!darts.length) return null
  const seg = {}, num = {}
  for (const d of darts) {
    const k = d.m === 0 ? 'mis' : `${d.m}-${d.n}`
    seg[k] ||= { key: k, name: dartName(d), count: 0, points: 0 }
    seg[k].count++; seg[k].points += val(d)
    if (d.m > 0) {
      const o = num[d.n] ||= { n: d.n, s: 0, d: 0, t: 0, total: 0, points: 0 }
      o[['', 's', 'd', 't'][d.m]]++; o.total++; o.points += val(d)
    }
  }
  return {
    total: darts.length,
    top: Object.values(seg).sort((a, b) => b.count - a.count || b.points - a.points),
    numbers: Object.values(num).sort((a, b) => b.total - a.total || b.points - a.points),
  }
}

// Beurten waarin een bepaald vak ('m-n' of 'mis') geraakt werd.
export const turnsWithSegment = (turns, key) =>
  turns.filter(t => t.darts?.some(d => (d.m === 0 ? 'mis' : `${d.m}-${d.n}`) === key))

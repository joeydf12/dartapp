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

// ── Hoe gooide je je scores ─────────────────────────────────────────────────
// Per score (bijv. 140): hoe vaak, met welke darts (volgorde maakt niet uit),
// en in welk vak de darts zaten (20, 1, 5, 19 …). Plus wat weetjes.
// Alleen beurten van 3 darts die per dart zijn ingevoerd en geen bust waren.
const ORDER_KEY = d => (d.m === 0 ? 0 : d.m * 100 + d.n)
export function scoreRecipes(turns) {
  const full = turns.filter(t => !t.isBust && Array.isArray(t.darts) && t.darts.length === 3)
  if (!full.length) return null
  const by = {}
  for (const t of full) {
    const sc = t.darts.reduce((a, d) => a + val(d), 0)
    const o = by[sc] ||= { score: sc, count: 0, combos: {}, sectors: {}, darts: 0 }
    o.count++
    const combo = [...t.darts].sort((a, b) => ORDER_KEY(b) - ORDER_KEY(a)).map(dartName).join(' ')
    o.combos[combo] = (o.combos[combo] || 0) + 1
    for (const d of t.darts) { const k = d.m === 0 ? 'mis' : d.n === 25 ? 'bull' : String(d.n); o.sectors[k] = (o.sectors[k] || 0) + 1; o.darts++ }
  }
  const list = Object.values(by).map(o => ({
    ...o,
    combos: Object.entries(o.combos).sort((a, b) => b[1] - a[1]).map(([c, n]) => ({ combo: c, n })),
    sectors: Object.entries(o.sectors).sort((a, b) => b[1] - a[1]).map(([s, n]) => ({ sector: s, n })),
  }))
  const allCombos = {}
  for (const o of list) for (const c of o.combos) allCombos[c.combo] = (allCombos[c.combo] || 0) + c.n
  const fav = Object.entries(allCombos).sort((a, b) => b[1] - a[1])[0]
  const in20 = d => d.m > 0 && d.n === 20
  const sec = d => (d.m === 0 ? 'mis' : d.n)
  const facts = {
    turns: full.length,
    mostScore: [...list].sort((a, b) => b.count - a.count || b.score - a.score)[0],
    favCombo: fav ? { combo: fav[0], n: fav[1] } : null,
    all20: full.filter(t => t.darts.every(in20)).length,
    t20twice: full.filter(t => t.darts.filter(d => d.m === 3 && d.n === 20).length >= 2).length,
    classic26: full.filter(t => { const k = t.darts.map(d => (d.m === 1 ? d.n : -1)).sort((a, b) => a - b).join(); return k === '1,5,20' }).length,
    wide: full.filter(t => t.darts.some(d => d.m > 0 && d.n === 1) && t.darts.some(d => d.m > 0 && d.n === 5)).length,
    sameSeg: full.filter(t => t.darts[0].m > 0 && t.darts.every(d => d.m === t.darts[0].m && d.n === t.darts[0].n)).length,
    oneSector: full.filter(t => new Set(t.darts.map(sec)).size === 1 && t.darts[0].m > 0).length,
  }
  return { list: list.sort((a, b) => b.score - a.score), facts }
}

// Verloop binnen een sessie en waar je de dubbel mist.
// - sessionFlow: word je beter of slechter naarmate een sessie langer duurt?
// - doubleMisses: per dubbel waar je pijlen landen als je mist (binnen, buiten, ernaast).
import { isMissBust } from './darts/stats.js'

const RING = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5]
const r1 = x => (x == null ? null : Math.round(x * 10) / 10)
const mean = a => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null)
const DOUBLE_KINDS = new Set(['doubles', 'bobs27'])
const BLOCK = 10 // beurten per blok bij scoren
const DBLOCK = 15 // pijlen per blok bij dubbels

function byGame(data, since) {
  const games = (data?.games || []).filter(g => g.kind !== 'plan_log' && (!since || g.startedAt >= since))
  const turns = new Map()
  for (const t of data?.turns || []) if (t.side === 'me') (turns.get(t.gameId) || turns.set(t.gameId, []).get(t.gameId)).push(t)
  for (const l of turns.values()) l.sort((a, b) => a.seq - b.seq)
  return games.map(g => ({ g, turns: turns.get(g.id) || [] })).filter(x => x.turns.length)
}

// Scoorbeurten: Score Training alles, X01 alleen met rest boven 170.
const scoringTurns = (g, turns) => turns.filter(t => !t.isBust && t.dartsThrown === 3 &&
  (g.kind === 'score_training' || (t.remainingBefore != null && t.remainingBefore > 170)))

export function sessionFlow(data, { since } = {}) {
  const sessions = byGame(data, since)
  // Scoren: gemiddelde per blok van 10 scoorbeurten, over alle sessies samen.
  const sc = sessions.filter(x => x.g.kind === 'x01' || x.g.kind === 'score_training').map(x => ({ ...x, st: scoringTurns(x.g, x.turns) })).filter(x => x.st.length >= 6)
  const blocks = []
  for (const x of sc) x.st.forEach((t, i) => { const b = Math.floor(i / BLOCK); (blocks[b] ||= []).push(t.score) })
  const perGame = sc.map(x => {
    const h = Math.floor(x.st.length / 2)
    const a = mean(x.st.slice(0, h).map(t => t.score)), b = mean(x.st.slice(h).map(t => t.score))
    return { id: x.g.id, at: x.g.startedAt, kind: x.g.kind, turns: x.st.length, first: r1(a), second: r1(b), diff: r1(b - a) }
  })
  const long = perGame.filter(p => p.turns >= 20)
  const drop = long.filter(p => p.diff <= -4).length, rise = long.filter(p => p.diff >= 4).length
  const scoring = {
    blocks: blocks.map((l, i) => ({ from: i * BLOCK + 1, to: (i + 1) * BLOCK, avg: r1(mean(l)), n: l.length })).filter(b => b.n >= 10),
    perGame, long: long.length, drop, rise,
    avgDiff: r1(mean(long.map(p => p.diff))),
  }

  // Dubbels: raak-% per blok van 15 pijlen (alleen per-dart sessies).
  const dbl = sessions.filter(x => DOUBLE_KINDS.has(x.g.kind))
  const dBlocks = []
  const dPer = []
  for (const x of dbl) {
    const ds = x.turns.flatMap(t => (Array.isArray(t.darts) ? t.darts : []))
    if (ds.length < 12) continue
    ds.forEach((d, i) => { const b = Math.floor(i / DBLOCK); const o = (dBlocks[b] ||= { hit: 0, n: 0 }); o.n++; if (d.m === 2) o.hit++ })
    const h = Math.floor(ds.length / 2)
    const pct = l => (l.length ? (l.filter(d => d.m === 2).length / l.length) * 100 : null)
    dPer.push({ id: x.g.id, at: x.g.startedAt, kind: x.g.kind, darts: ds.length, first: r1(pct(ds.slice(0, h))), second: r1(pct(ds.slice(h))) })
  }
  const doubles = { blocks: dBlocks.map((o, i) => ({ from: i * DBLOCK + 1, to: (i + 1) * DBLOCK, pct: r1((o.hit / o.n) * 100), n: o.n })).filter(b => b.n >= 15), perGame: dPer }

  return { scoring, doubles, verdict: flowVerdict(scoring) }
}

function flowVerdict(s) {
  if (s.long < 3) return { kind: 'unknown', text: 'Nog te weinig lange sessies (20+ scoorbeurten) om iets over je verloop te zeggen.' }
  const share = s.drop / s.long
  if (share >= 0.5 && s.avgDiff <= -2) return { kind: 'down', text: `In ${s.drop} van je ${s.long} lange sessies scoor je in de tweede helft duidelijk lager (gemiddeld ${s.avgDiff} per beurt). Concentratie of vermoeidheid speelt mee: neem pauzes en houd sessies korter en scherper.` }
  if (s.rise / s.long >= 0.5 && s.avgDiff >= 2) return { kind: 'up', text: `Je komt juist op gang: in ${s.rise} van je ${s.long} lange sessies is de tweede helft beter (+${s.avgDiff}). Je warm-up is te kort.` }
  return { kind: 'flat', text: `Geen vast patroon: ${s.drop}× slechter, ${s.rise}× beter in de tweede helft, gemiddeld ${s.avgDiff >= 0 ? '+' : ''}${s.avgDiff}. Het verschil zit per dag, niet in de lengte van je sessie.` }
}

// ── Waar mis je de dubbel ──────────────────────────────────────────────────
// Bekende doelen: dubbeltraining (doel volgt uit de volgorde) en per-dart X01 (doubleTarget per pijl).
export function doubleMisses(data, { since } = {}) {
  const per = {}
  const add = (target, d) => {
    if (!target || target === 25) return
    const o = (per[target] ||= { target, n: 0, hit: 0, inside: 0, treble: 0, outside: 0, left: 0, right: 0, other: 0, nb: {} })
    o.n++
    if (d.m === 2 && d.n === target) { o.hit++; return }
    if (d.n === target && d.m === 1) { o.inside++; return }
    if (d.n === target && d.m === 3) { o.treble++; return }
    if (d.m === 0) { o.outside++; return }
    const i = RING.indexOf(target)
    const cw = RING[(i + 1) % 20], ccw = RING[(i + 19) % 20]
    if (d.n === cw || d.n === ccw) { o.nb[d.n] = (o.nb[d.n] || 0) + 1; if (d.n === cw) o.right++; else o.left++; return }
    o.other++
  }
  for (const { g, turns } of byGame(data, since)) {
    if (g.kind === 'doubles') {
      const targets = g.config?.targets || g.config?.customTargets || [...Array.from({ length: 20 }, (_, i) => i + 1), 25]
      let idx = 0
      for (const t of turns) for (const d of t.darts || []) {
        const target = targets[idx]
        if (target == null) break
        add(target, d)
        if (d.m === 2 && d.n === target) idx++
      }
    } else if (g.kind === 'x01') {
      for (const t of turns) for (const d of t.darts || []) if (d.doubleTarget) add(d.doubleTarget, d)
    }
  }
  const list = Object.values(per).filter(o => o.n >= 6).sort((a, b) => b.n - a.n).map(o => {
    const miss = o.n - o.hit
    const nb = Object.entries(o.nb).sort((a, b) => b[1] - a[1]).map(([n, c]) => ({ n: Number(n), c }))
    const top = [['binnen (single)', o.inside], ['buiten het bord', o.outside], [`naast (${nb.map(x => x.n).join('/')})`, o.left + o.right], ['in de treble', o.treble], ['verder weg', o.other]].sort((a, b) => b[1] - a[1])[0]
    return { ...o, miss, pct: r1((o.hit / o.n) * 100), nbList: nb, main: miss ? { label: top[0], share: Math.round((top[1] / miss) * 100) } : null }
  })
  return list
}

// Busts die als mis zijn geteld (voor uitleg in de app).
export const missBustCount = data => (data?.turns || []).filter(t => t.side === 'me' && isMissBust(t)).length

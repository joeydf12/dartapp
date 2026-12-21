// ── Diepere analyse: dubbelspagina en "100 cijfers" ─────────────────────────
// Alles komt uit de opgeslagen spellen en beurten (data.games, data.turns).
//  • doublesOverview: elke dubbel met pogingen en raak, uit wedstrijden (X01)
//    én training (Bob's 27, Doubles Training, Around the Clock op dubbels),
//    plus hoe je mist, welke rest je laat staan en hoe het per week gaat.
//  • hundredStats: 100 cijfers over je spel, telkens alles tegenover je
//    laatste 5 spellen, en wat daarin nu opvalt (beter / slechter).
import { computePlayerStats } from './darts/stats.js'
import { isOnDouble, doubleTarget } from './darts/rules.js'
import { engineTurn, outModeOf, bobsSurvived } from './statsAgg.js'
import { knownDarts } from './estimate.js'

const sum = (arr, f = x => x) => arr.reduce((a, x) => a + (f(x) || 0), 0)
const mean = arr => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : null)
const pct = (a, b) => (b ? (a / b) * 100 : null)
const avg3 = (pts, darts) => (darts ? (pts / darts) * 3 : null)
const byDate = (a, b) => (a.startedAt || '').localeCompare(b.startedAt || '')
const DAY = 864e5
export const BOARD = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5]
export const dLabel = n => (Number(n) === 25 ? 'Bull' : `D${n}`)
const TARGETS = [...Array.from({ length: 20 }, (_, i) => i + 1), 25]

const weekKey = iso => {
  const d = new Date(iso); d.setHours(12, 0, 0, 0)
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7))
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const sinceOf = period => (period && period !== 'all' ? Date.now() - Number(period) * DAY : null)
const inPeriod = (g, since) => !since || new Date(g.startedAt).getTime() >= since

// Hoe een pijl op dubbel t gemist is.
export function missKind(d, t) {
  if (d.doubleHit || (d.m === 2 && d.n === t)) return 'raak'
  if (d.m === 0) return 'buiten'
  if (d.n === t) return 'binnen' // single of triple van hetzelfde getal: aan de binnenkant
  if (t === 25) return d.n === 25 ? 'binnen' : 'naast'
  if (d.m === 2) return 'andere dubbel'
  const i = BOARD.indexOf(t), j = BOARD.indexOf(d.n)
  if (i >= 0 && j >= 0 && (Math.abs(i - j) === 1 || Math.abs(i - j) === 19)) return 'naast'
  return 'ver weg'
}
export const MISS_KINDS = ['binnen', 'buiten', 'naast', 'andere dubbel', 'ver weg']

function turnsByGame(data) {
  const m = new Map()
  for (const t of data?.turns || []) {
    if (t.side !== 'me') continue
    if (!m.has(t.gameId)) m.set(t.gameId, [])
    m.get(t.gameId).push(t)
  }
  for (const ts of m.values()) ts.sort((a, b) => a.seq - b.seq)
  return m
}

// ── Dubbels ─────────────────────────────────────────────────────────────────
export function doublesOverview(data, { source = 'all', period = 'all', now = Date.now() } = {}) {
  const since = sinceOf(period)
  const tbg = turnsByGame(data)
  const games = (data?.games || []).filter(g => inPeriod(g, since)).sort(byDate)
  const recentFrom = now - 30 * DAY
  const per = Object.fromEntries(TARGETS.map(t => [t, { target: t, attempted: 0, hit: 0, match: { attempted: 0, hit: 0 }, training: { attempted: 0, hit: 0 }, recent: { attempted: 0, hit: 0 }, before: { attempted: 0, hit: 0 }, miss: {}, leftOn: 0, startVisits: 0, startOut: 0 }]))
  const weeks = new Map()
  const add = (t, a, h, kind, at) => {
    const o = per[t]; if (!o || !a) return
    o.attempted += a; o.hit += h; o[kind].attempted += a; o[kind].hit += h
    const r = new Date(at).getTime() >= recentFrom ? o.recent : o.before
    r.attempted += a; r.hit += h
    const w = weeks.get(weekKey(at)) || weeks.set(weekKey(at), { key: weekKey(at), match: { attempted: 0, hit: 0 }, training: { attempted: 0, hit: 0 } }).get(weekKey(at))
    w[kind].attempted += a; w[kind].hit += h
  }
  const useMatch = source !== 'training', useTraining = source !== 'match'
  const missTotals = Object.fromEntries(MISS_KINDS.map(k => [k, 0]))
  const byOrder = [0, 1, 2].map(() => ({ attempted: 0, hit: 0 }))
  let perDartTotal = 0
  const sources = { x01: 0, bobs27: 0, doubles: 0, around_clock: 0 }

  for (const g of games) {
    const ts = tbg.get(g.id) || []
    if (g.kind === 'x01' && useMatch && outModeOf(g) === 'double') {
      const s = computePlayerStats(ts.map(t => engineTurn(t, 'me', g.id))).get('me')
      if (!s) continue
      let n = 0
      for (const [k, o] of Object.entries(s.doubles)) { add(Number(k), o.attempted, o.hit, 'match', g.startedAt); n += o.attempted }
      if (n) sources.x01++
      for (const t of ts) {
        // Welke dubbel laat je jezelf staan, en hoe vaak gooi je die in de volgende beurt uit?
        if (!t.isBust && !t.isCheckout && isOnDouble(t.remainingAfter)) per[doubleTarget(t.remainingAfter)].leftOn++
        if (isOnDouble(t.remainingBefore)) { const o = per[doubleTarget(t.remainingBefore)]; o.startVisits++; if (t.isCheckout) o.startOut++ }
        if (t.mode !== 'darts' || !Array.isArray(t.darts)) continue
        let k = 0
        for (const d of t.darts) {
          if (d.doubleTarget == null) continue
          perDartTotal++
          const mk = missKind(d, d.doubleTarget)
          if (k < 3) { byOrder[k].attempted++; if (mk === 'raak') byOrder[k].hit++ }
          k++
          if (mk === 'raak') continue
          missTotals[mk]++
          const o = per[d.doubleTarget]; if (o) o.miss[mk] = (o.miss[mk] || 0) + 1
        }
      }
    }
    if (!useTraining || !g.finishedAt && g.kind !== 'bobs27') continue
    if (g.kind === 'bobs27') {
      let n = 0
      for (const t of ts) {
        const target = t.seq <= 20 ? t.seq : 25
        const hits = t.input?.hits ?? (t.darts || []).filter(d => d.m === 2).length
        add(target, 3, hits, 'training', g.startedAt); n++
      }
      if (n) sources.bobs27++
    } else if (g.kind === 'doubles' || (g.kind === 'around_clock' && g.config?.need === 'double')) {
      const pt = g.summary?.perTarget || {}
      let n = 0
      for (const [k, o] of Object.entries(pt)) { add(Number(k), o.attempted || 0, o.hit || 0, 'training', g.startedAt); n += o.attempted || 0 }
      if (n) sources[g.kind]++
    }
  }

  const list = TARGETS.map(t => {
    const o = per[t]
    const missed = o.attempted - o.hit
    return {
      ...o, missed, pct: pct(o.hit, o.attempted), matchPct: pct(o.match.hit, o.match.attempted), trainingPct: pct(o.training.hit, o.training.attempted),
      recentPct: pct(o.recent.hit, o.recent.attempted), beforePct: pct(o.before.hit, o.before.attempted),
      dartsPerHit: o.hit ? o.attempted / o.hit : null, startPct: pct(o.startOut, o.startVisits),
      mainMiss: Object.entries(o.miss).sort((a, b) => b[1] - a[1])[0]?.[0] || null,
    }
  })
  const tried = list.filter(d => d.attempted > 0)
  const MIN = 6
  const ranked = tried.filter(d => d.attempted >= MIN).sort((a, b) => b.pct - a.pct || b.attempted - a.attempted)
  const attempted = sum(tried, d => d.attempted), hit = sum(tried, d => d.hit)
  const matchA = sum(tried, d => d.match.attempted), matchH = sum(tried, d => d.match.hit)
  const trA = sum(tried, d => d.training.attempted), trH = sum(tried, d => d.training.hit)
  const missSum = sum(Object.values(missTotals))
  const leaves = list.filter(d => d.leftOn > 0).sort((a, b) => b.leftOn - a.leftOn)
  const weekList = [...weeks.values()].sort((a, b) => a.key.localeCompare(b.key)).map(w => ({
    key: w.key, matchPct: pct(w.match.hit, w.match.attempted), matchDarts: w.match.attempted,
    trainingPct: pct(w.training.hit, w.training.attempted), trainingDarts: w.training.attempted,
    pct: pct(w.match.hit + w.training.hit, w.match.attempted + w.training.attempted),
  }))

  // Adviezen uit je eigen dubbels.
  const tips = []
  if (missSum >= 10) {
    const out = missTotals.buiten / missSum, inn = missTotals.binnen / missSum
    if (out > 0.45) tips.push(`${Math.round(out * 100)}% van je missers valt buiten de dubbel. Richt op de binnenste helft van de dubbel: mis je dan, dan blijf je in de single en kun je het opnieuw proberen.`)
    else if (inn > 0.45) tips.push(`${Math.round(inn * 100)}% van je missers valt in de single (te kort). Je mag iets verder richting de draad mikken.`)
    const side = (missTotals.naast + missTotals['ver weg']) / missSum
    if (side > 0.35) tips.push(`${Math.round(side * 100)}% van je missers gaat naar een ander getal: je richting zwalkt. Werk aan een rechte arm en dezelfde loslaat (Doubles Training helpt).`)
  }
  const low = list.filter(d => d.target <= 2 && d.attempted >= 8)
  if (low.length && sum(low, d => d.attempted) > attempted * 0.25) tips.push(`Je gooit veel op D1 en D2 (${sum(low, d => d.attempted)} pijlen). Op zo'n lage rest is een bust snel gebeurd: laat liever D16, D20 of D8 staan.`)
  if (ranked.length >= 2) {
    const best = ranked[0], worst = ranked[ranked.length - 1]
    if (best.pct - worst.pct >= 10) tips.push(`Je beste dubbel is ${dLabel(best.target)} (${Math.round(best.pct)}%), je zwakste ${dLabel(worst.target)} (${Math.round(worst.pct)}%). Kies routes die op ${dLabel(best.target)} uitkomen en train ${dLabel(worst.target)} apart.`)
  }
  if (byOrder[0].attempted >= 10 && byOrder[1].attempted >= 10) {
    const a = pct(byOrder[0].hit, byOrder[0].attempted), b = pct(byOrder[1].hit + byOrder[2].hit, byOrder[1].attempted + byOrder[2].attempted)
    if (b - a >= 5) tips.push(`Je eerste pijl op een dubbel raakt ${Math.round(a)}%, je volgende pijlen ${Math.round(b)}%. Neem voor de eerste pijl rustig de tijd: dezelfde routine als de rest.`)
    else if (a - b >= 5) tips.push(`Je eerste pijl op een dubbel (${Math.round(a)}%) is beter dan je vervolgpijlen (${Math.round(b)}%). Na een misser stel je te veel bij: blijf bij je worp.`)
  }
  if (trA >= 30 && matchA >= 30 && pct(trH, trA) - pct(matchH, matchA) >= 7) tips.push(`In training raak je ${Math.round(pct(trH, trA))}%, in wedstrijden ${Math.round(pct(matchH, matchA))}%. De techniek is er, de druk nog niet: speel vaker tegen een sterkere bot.`)

  return {
    list, tried, ranked, best: ranked.slice(0, 3), worst: ranked.slice(-3).reverse(), minAttempts: MIN,
    totals: { attempted, hit, pct: pct(hit, attempted), dartsPerHit: hit ? attempted / hit : null, match: { attempted: matchA, hit: matchH, pct: pct(matchH, matchA) }, training: { attempted: trA, hit: trH, pct: pct(trH, trA) }, different: tried.filter(d => d.hit > 0).length },
    miss: { totals: missTotals, sum: missSum, perDartTotal }, byOrder: byOrder.map(o => ({ ...o, pct: pct(o.hit, o.attempted) })),
    leaves, weeks: weekList, tips, sources, empty: attempted === 0,
  }
}

// ── 100 cijfers ─────────────────────────────────────────────────────────────
// Elk cijfer: { group, label, all, recent, f (format), better (1 = hoger is beter, −1 = lager, 0 = neutraal), hint }.
export const FMT = {
  avg: v => (v == null || Number.isNaN(v) ? '–' : v.toFixed(1)),
  pct: v => (v == null || Number.isNaN(v) ? '–' : `${Math.round(v)}%`),
  int: v => (v == null || Number.isNaN(v) ? '–' : Math.round(v).toLocaleString('nl-NL')),
  n1: v => (v == null || Number.isNaN(v) ? '–' : v.toFixed(1)),
  text: v => (v == null || v === '' ? '–' : String(v)),
}

function legsOf(games, tbg) {
  const legs = []
  for (const g of games) {
    const ts = tbg.get(g.id) || []
    const m = new Map()
    for (const t of ts) { if (!m.has(t.legNumber)) m.set(t.legNumber, []); m.get(t.legNumber).push(t) }
    for (const lt of m.values()) legs.push({ game: g, turns: lt, darts: sum(lt, t => t.dartsThrown), won: lt.some(t => t.isCheckout) })
  }
  return legs
}
const dartsUntil = (lt, test) => { let n = 0; for (const t of lt) { if (test(t.remainingBefore)) return n; n += t.dartsThrown } return null }

function x01Metrics(games, tbg) {
  const turns = games.flatMap(g => tbg.get(g.id) || [])
  const s = computePlayerStats(turns.map(t => engineTurn(t, 'me', t.gameId))).get('me')
  const legs = legsOf(games, tbg)
  const won = legs.filter(l => l.won)
  const ok = turns.filter(t => !t.isBust)
  const scoring = turns.filter(t => t.remainingBefore == null || t.remainingBefore > 170)
  const phase = (lo, hi) => { const ts = turns.filter(t => t.remainingBefore != null && t.remainingBefore >= lo && t.remainingBefore <= hi); return avg3(sum(ts, t => t.score), sum(ts, t => t.dartsThrown)) }
  const nth = i => { const ts = legs.map(l => l.turns[i]).filter(Boolean); return ts.length ? sum(ts, t => t.score) / ts.length : null }
  const f9 = legs.flatMap(l => l.turns.slice(0, 3)), after9 = legs.flatMap(l => l.turns.slice(3).filter(t => t.remainingBefore == null || t.remainingBefore > 40))
  const scores = ok.filter(t => !t.isCheckout).map(t => t.score).sort((a, b) => a - b)
  const sd = scores.length > 1 ? Math.sqrt(sum(scores, x => (x - mean(scores)) ** 2) / (scores.length - 1)) : null
  const rate = f => pct(scoring.filter(f).length, scoring.length)
  const exact = {}; for (const t of ok) exact[t.score] = (exact[t.score] || 0) + 1
  const most = Object.entries(exact).filter(([v]) => Number(v) > 0).sort((a, b) => b[1] - a[1])[0]

  // Per pijl, in de scorefase. Vakken tellen (20, T20, 12 …) mag met alle bekende pijlen:
  // echt per pijl ingevoerd én bevestigd bij een totaal. Pijl 1/2/3 en alles wat van de
  // volgorde afhangt alleen uit echte per-pijl beurten: bij een bevestiging is de volgorde onbekend.
  const dartTurns = scoring.filter(t => t.mode === 'darts' && Array.isArray(t.darts))
  const D = dartTurns.flatMap(t => t.darts.map((d, i) => ({ ...d, i })))
  const knownTurns = scoring.filter(t => knownDarts(t).length)
  const U = knownTurns.flatMap(t => knownDarts(t).map(d => ({ ...d, points: d.points ?? d.m * d.n })))
  const dr = f => pct(U.filter(f).length, U.length)
  const di = i => { const ds = D.filter(d => d.i === i); return ds.length ? (sum(ds, d => d.points ?? 0) / ds.length) * 3 : null }
  const t20i = i => { const ds = D.filter(d => d.i === i); return pct(ds.filter(d => d.m === 3 && d.n === 20).length, ds.length) }
  const dIdx = [0, 1, 2].map(di), bestIdx = dIdx.every(v => v == null) ? null : dIdx.indexOf(Math.max(...dIdx.filter(v => v != null)))
  const left = U.filter(d => d.n === 5 || d.n === 12).length, right = U.filter(d => d.n === 1 || d.n === 18).length

  // Uitgooien.
  const chance = t => t.remainingBefore != null && t.remainingBefore <= 170
  const range = (lo, hi) => { const c = turns.filter(t => chance(t) && t.remainingBefore >= lo && t.remainingBefore <= hi); return pct(c.filter(t => t.isCheckout).length, c.length) }
  const outs = turns.filter(t => t.isCheckout)
  const dd = turns.filter(t => t.mode === 'darts' && Array.isArray(t.darts)).flatMap(t => t.darts.filter(d => d.doubleTarget != null).map((d, k) => ({ ...d, k })))
  const ord = k => { const ds = k === 0 ? dd.filter(d => d.k === 0) : dd.filter(d => d.k > 0); return pct(ds.filter(d => d.doubleHit).length, ds.length) }
  const missed = dd.filter(d => !d.doubleHit), mk = k => pct(missed.filter(d => missKind(d, d.doubleTarget) === k).length, missed.length)
  const zone = legs.map(l => l.turns.filter(t => t.remainingBefore != null && t.remainingBefore <= 40))
  const zoneLegs = won.map(l => l.turns.filter(t => t.remainingBefore != null && t.remainingBefore <= 40)).filter(z => z.length)
  const busts = turns.filter(t => t.isBust)
  const dbl = s?.doubles || {}
  const dPct = t => pct(dbl[t]?.hit || 0, dbl[t]?.attempted || 0)
  const rankedD = Object.entries(dbl).filter(([, o]) => o.attempted >= 5).map(([k, o]) => ({ k, p: (o.hit / o.attempted) * 100, a: o.attempted })).sort((a, b) => b.p - a.p)
  const mostD = Object.entries(dbl).sort((a, b) => b[1].attempted - a[1].attempted)[0]
  const after9rest = legs.map(l => l.turns.slice(0, 3)).filter(ts => ts.length === 3 && !ts.some(t => t.isCheckout)).map(ts => ts[2].remainingAfter).filter(Number.isFinite)
  const per = games.map(g => { const ts = tbg.get(g.id) || []; return { g, avg: avg3(sum(ts, t => t.score), sum(ts, t => t.dartsThrown)) } }).filter(x => x.avg != null)
  const fin = games.filter(g => g.result === 'won' || g.result === 'lost')
  const winP = list => pct(list.filter(g => g.result === 'won').length, list.length)
  const avgOf = list => { const ts = list.flatMap(g => tbg.get(g.id) || []); return avg3(sum(ts, t => t.score), sum(ts, t => t.dartsThrown)) }
  let streak = 0, run = 0
  for (const g of fin) { run = g.result === 'won' ? run + 1 : 0; streak = Math.max(streak, run) }
  const zoneFirst = zone.filter(z => z.length)
  const darts = sum(turns, t => t.dartsThrown)

  return {
    avg: avg3(s?.points || 0, s?.darts || 0), ppd: s?.darts ? s.points / s.darts : null, first9: avg3(sum(f9, t => t.score), sum(f9, t => t.dartsThrown)),
    after9: avg3(sum(after9, t => t.score), sum(after9, t => t.dartsThrown)), phase1: phase(171, 1001), phase2: phase(101, 170), phase3: phase(41, 100),
    v1: nth(0), v2: nth(1), v3: nth(2), v4: nth(3), high: s?.highestTurn ?? null, low: s?.lowestTurn ?? null,
    median: scores.length ? scores[Math.floor(scores.length / 2)] : null, sd,
    p60: rate(t => !t.isBust && t.score >= 60), p100: rate(t => !t.isBust && t.score >= 100), p140: rate(t => !t.isBust && t.score >= 140),
    n180: s?.scores180 ?? 0, n100: s?.scores100Plus ?? 0, n140: s?.scores140Plus ?? 0, n60: s?.scores60Plus ?? 0,
    u26: rate(t => t.score < 26), u41: rate(t => t.score < 41), s26: rate(t => t.score === 26), s45: rate(t => t.score >= 41 && t.score <= 59),
    mostScore: most ? `${most[0]} (${most[1]}×)` : null,
    // per pijl
    in20: dr(d => d.n === 20 && d.m > 0), t20: dr(d => d.n === 20 && d.m === 3), s20: dr(d => d.n === 20 && d.m === 1), t19: dr(d => d.n === 19 && d.m === 3),
    trebles: dr(d => d.m === 3), nb: dr(d => d.n === 1 || d.n === 5), far: dr(d => d.m > 0 && ![20, 1, 5, 12, 18].includes(d.n)), miss: dr(d => d.m === 0),
    leftPct: pct(left, left + right), d1: dIdx[0], d2: dIdx[1], d3: dIdx[2], t20d1: t20i(0), t20d2: t20i(1), t20d3: t20i(2),
    bestDart: bestIdx == null ? null : `pijl ${bestIdx + 1}`, anyT20: pct(knownTurns.filter(t => knownDarts(t).some(d => d.m === 3 && d.n === 20)).length, knownTurns.length),
    twoT20: pct(knownTurns.filter(t => knownDarts(t).filter(d => d.m === 3 && d.n === 20).length >= 2).length, knownTurns.length),
    bulls: U.filter(d => d.n === 25).length, dartsKnown: U.length,
    // uitgooien
    dblPct: pct(s?.doublesHit || 0, s?.doublesAttempted || 0), coPct: pct(outs.length, turns.filter(chance).length), dartsPerOut: outs.length ? (s?.doublesAttempted || 0) / outs.length : null,
    r1: range(2, 40), r2: range(41, 80), r3: range(81, 120), r4: range(121, 170),
    highOut: outs.length ? Math.max(...outs.map(t => t.score)) : null, avgOut: mean(outs.map(t => t.score)), outs: outs.length,
    firstDbl: ord(0), laterDbl: ord(1), zoneDarts: mean(zoneLegs.map(z => sum(z, t => t.dartsThrown))), zoneVisits: mean(zoneLegs.map(z => z.length)),
    zoneOne: pct(zoneFirst.filter(z => z[0].isCheckout).length, zoneFirst.length),
    busts: busts.length, bustPct: pct(busts.length, turns.length), bustsPerLeg: legs.length ? busts.length / legs.length : null,
    bustLow: pct(busts.filter(t => t.remainingBefore <= 4).length, busts.length), rest9: mean(after9rest),
    // dubbels
    bestD: rankedD[0] ? `${dLabel(rankedD[0].k)} · ${Math.round(rankedD[0].p)}%` : null, worstD: rankedD.length > 1 ? `${dLabel(rankedD.at(-1).k)} · ${Math.round(rankedD.at(-1).p)}%` : null,
    mostD: mostD ? `${dLabel(mostD[0])} (${mostD[1].attempted}×)` : null,
    D20: dPct(20), D16: dPct(16), D10: dPct(10), D8: dPct(8), D4: dPct(4), D2: dPct(2), D1: dPct(1), D25: dPct(25),
    mIn: mk('binnen'), mOut: mk('buiten'), mSide: pct(missed.filter(d => ['naast', 'ver weg', 'andere dubbel'].includes(missKind(d, d.doubleTarget))).length, missed.length),
    dDiff: Object.values(dbl).filter(o => o.hit > 0).length,
    // legs
    legs: legs.length, legsWon: won.length, legWinPct: pct(won.length, legs.length), legDarts: mean(won.map(l => l.darts)),
    bestLeg: won.length ? Math.min(...won.map(l => l.darts)) : null, worstLeg: won.length ? Math.max(...won.map(l => l.darts)) : null,
    to170: mean(legs.map(l => dartsUntil(l.turns, r => r != null && r <= 170)).filter(x => x != null)),
    to100: mean(legs.map(l => dartsUntil(l.turns, r => r != null && r <= 100)).filter(x => x != null)),
    to40: mean(legs.map(l => dartsUntil(l.turns, r => r != null && r <= 40)).filter(x => x != null)),
    legs30: won.filter(l => l.darts <= 30).length, legs45: won.filter(l => l.darts > 45).length,
    // wedstrijden
    games: games.length, gWon: fin.filter(g => g.result === 'won').length, gLost: fin.filter(g => g.result === 'lost').length, winPct: winP(fin),
    winBot: winP(fin.filter(g => g.mode === 'bot')), winPvp: winP(fin.filter(g => g.mode === 'pvp')),
    avgBot: avgOf(games.filter(g => g.mode === 'bot')), avgPvp: avgOf(games.filter(g => g.mode === 'pvp')), avgSolo: avgOf(games.filter(g => g.mode === 'solo')),
    bestGame: per.length ? Math.max(...per.map(x => x.avg)) : null, worstGame: per.length ? Math.min(...per.map(x => x.avg)) : null,
    games40: per.filter(x => x.avg >= 40).length, streak,
    darts,
    // Hoeveel waarnemingen er achter een percentage zitten (te weinig = niet opvallend).
    _n: {
      ...Object.fromEntries([20, 16, 10, 8, 4, 2, 1, 25].map(t => [`D${t}`, dbl[t]?.attempted || 0])),
      r1: turns.filter(t => chance(t) && t.remainingBefore <= 40).length, r2: turns.filter(t => chance(t) && t.remainingBefore > 40 && t.remainingBefore <= 80).length,
      r3: turns.filter(t => chance(t) && t.remainingBefore > 80 && t.remainingBefore <= 120).length, r4: turns.filter(t => chance(t) && t.remainingBefore > 120).length,
      bustLow: busts.length, firstDbl: dd.filter(d => d.k === 0).length, laterDbl: dd.filter(d => d.k > 0).length,
      mIn: missed.length, mOut: missed.length, mSide: missed.length, winBot: fin.filter(g => g.mode === 'bot').length, winPvp: fin.filter(g => g.mode === 'pvp').length,
      zoneOne: zoneFirst.length, dblPct: s?.doublesAttempted || 0, coPct: turns.filter(chance).length, avgPvp: games.filter(g => g.mode === 'pvp').length * 3, avgBot: games.filter(g => g.mode === 'bot').length * 3,
    },
  }
}

function trainingMetrics(byKind, tbg) {
  const bobs = (byKind.bobs27 || []).filter(g => g.finishedAt && g.summary?.rounds)
  const bh = sum(bobs, g => g.summary.hits || 0), bd = sum(bobs, g => g.summary.rounds * 3)
  const surv = bobs.map(g => bobsSurvived(g.summary)).filter(x => x != null)
  const dt = (byKind.doubles || []).filter(g => g.finishedAt)
  const dtA = sum(dt, g => sum(Object.values(g.summary?.perTarget || {}), o => o.attempted)), dtH = sum(dt, g => sum(Object.values(g.summary?.perTarget || {}), o => o.hit))
  const st = byKind.score_training || []
  const stT = st.flatMap(g => tbg.get(g.id) || [])
  const co = [...(byKind.checkout121 || []), ...(byKind.checkout170 || []), ...(byKind.catch40 || []), ...(byKind.random_checkout || [])]
  const coList = co.flatMap(g => g.summary?.list || [])
  const clock = (byKind.around_clock || []).filter(g => g.finishedAt && g.summary?.dartsMe)
  return {
    bobsGames: bobs.length, bobsPct: pct(bh, bd), bobsSurv: mean(surv), bobsBest: bobs.length ? Math.max(...bobs.map(g => g.summary.finalScore)) : null,
    dtPct: pct(dtH, dtA), dtDarts: dt.length ? dtA / dt.length : null,
    stAvg: avg3(sum(stT, t => t.score), sum(stT, t => t.dartsThrown)),
    coTrainPct: pct(coList.filter(x => x[1]).length, coList.length), clockDarts: mean(clock.map(g => g.summary.dartsMe)),
    sessions: Object.entries(byKind).filter(([k]) => k !== 'x01').reduce((a, [, l]) => a + l.length, 0),
  }
}

function volumeMetrics(games, tbg, now) {
  const all = games.flatMap(g => tbg.get(g.id) || [])
  const days = new Set(games.map(g => (g.startedAt || '').slice(0, 10)))
  const recent = games.filter(g => new Date(g.startedAt).getTime() >= now - 7 * DAY).flatMap(g => tbg.get(g.id) || [])
  const darts = sum(all, t => t.dartsThrown)
  return { totalDarts: darts, week: sum(recent, t => t.dartsThrown), days: days.size, perDay: days.size ? darts / days.size : null }
}

// [key, groep, label, format, beter, uitleg?]
const DEFS = [
  // Scoren (1–25)
  ['avg', 'Scoren', 'Gemiddelde (3 pijlen)', 'avg', 1], ['ppd', 'Scoren', 'Punten per pijl', 'n1', 1], ['first9', 'Scoren', 'First 9 gemiddelde', 'avg', 1],
  ['after9', 'Scoren', 'Gemiddelde na de first 9 (tot 40)', 'avg', 1], ['phase1', 'Scoren', 'Gemiddelde in de scorefase (>170)', 'avg', 1], ['phase2', 'Scoren', 'Gemiddelde op 101–170', 'avg', 1],
  ['phase3', 'Scoren', 'Gemiddelde op 41–100', 'avg', 1], ['v1', 'Scoren', '1e beurt van een leg', 'n1', 1], ['v2', 'Scoren', '2e beurt van een leg', 'n1', 1],
  ['v3', 'Scoren', '3e beurt van een leg', 'n1', 1], ['v4', 'Scoren', '4e beurt van een leg', 'n1', 1], ['high', 'Scoren', 'Hoogste beurt', 'int', 1],
  ['low', 'Scoren', 'Laagste beurt (zonder bust/uitgooi)', 'int', 0], ['median', 'Scoren', 'Mediaan van je beurten', 'int', 1], ['sd', 'Scoren', 'Spreiding van je beurten', 'n1', -1, 'Lager = constanter.'],
  ['p60', 'Scoren', 'Beurten van 60+ (scorefase)', 'pct', 1], ['p100', 'Scoren', 'Beurten van 100+ (scorefase)', 'pct', 1], ['p140', 'Scoren', 'Beurten van 140+ (scorefase)', 'pct', 1],
  ['n60', 'Scoren', 'Aantal 60+', 'int', 0], ['n100', 'Scoren', 'Aantal 100+', 'int', 0], ['n140', 'Scoren', 'Aantal 140+', 'int', 0], ['n180', 'Scoren', "Aantal 180's", 'int', 0],
  ['u41', 'Scoren', 'Beurten onder 41 (scorefase)', 'pct', -1], ['u26', 'Scoren', 'Beurten onder 26 (scorefase)', 'pct', -1], ['s26', 'Scoren', 'Precies 26 (20-1-5)', 'pct', -1],
  // Per pijl (26–45)
  ['in20', 'Per pijl', 'Pijlen in de 20 (scorefase)', 'pct', 1], ['t20', 'Per pijl', 'Pijlen in T20', 'pct', 1], ['s20', 'Per pijl', 'Pijlen in single 20', 'pct', 0],
  ['t19', 'Per pijl', 'Pijlen in T19', 'pct', 0], ['trebles', 'Per pijl', 'Triples (alle getallen)', 'pct', 1], ['nb', 'Per pijl', 'Pijlen in de 1 of 5', 'pct', -1],
  ['far', 'Per pijl', 'Pijlen ver van de 20', 'pct', -1, 'Alles behalve 20, 1, 5, 12 en 18.'], ['miss', 'Per pijl', 'Pijlen naast het bord', 'pct', -1],
  ['leftPct', 'Per pijl', 'Missers naar links (5/12)', 'pct', 0, '50% = geen voorkeur links of rechts.'], ['d1', 'Per pijl', 'Pijl 1 (×3)', 'avg', 1], ['d2', 'Per pijl', 'Pijl 2 (×3)', 'avg', 1],
  ['d3', 'Per pijl', 'Pijl 3 (×3)', 'avg', 1], ['t20d1', 'Per pijl', 'T20 met pijl 1', 'pct', 1], ['t20d2', 'Per pijl', 'T20 met pijl 2', 'pct', 1], ['t20d3', 'Per pijl', 'T20 met pijl 3', 'pct', 1],
  ['bestDart', 'Per pijl', 'Je sterkste pijl', 'text', 0], ['anyT20', 'Per pijl', 'Beurten met minstens één T20', 'pct', 1], ['twoT20', 'Per pijl', 'Beurten met twee of meer T20', 'pct', 1],
  ['bulls', 'Per pijl', 'Bulls geraakt (scorefase)', 'int', 0], ['dartsKnown', 'Per pijl', 'Pijlen bekend (per pijl of bevestigd)', 'int', 0, 'Pijl 1/2/3 telt alleen echte per-pijl beurten: bij een bevestigde schatting is de volgorde onbekend.'],
  // Uitgooien (46–65)
  ['dblPct', 'Uitgooien', 'Dubbel-% per pijl', 'pct', 1], ['coPct', 'Uitgooien', 'Uitgooi-% per kans', 'pct', 1], ['dartsPerOut', 'Uitgooien', 'Pijlen op de dubbel per uitgooi', 'n1', -1],
  ['r1', 'Uitgooien', 'Uitgooi-% vanaf 2–40', 'pct', 1], ['r2', 'Uitgooien', 'Uitgooi-% vanaf 41–80', 'pct', 1], ['r3', 'Uitgooien', 'Uitgooi-% vanaf 81–120', 'pct', 1],
  ['r4', 'Uitgooien', 'Uitgooi-% vanaf 121–170', 'pct', 1], ['highOut', 'Uitgooien', 'Hoogste uitgooi', 'int', 1], ['avgOut', 'Uitgooien', 'Gemiddelde uitgooi', 'n1', 1],
  ['outs', 'Uitgooien', 'Aantal uitgooien', 'int', 0], ['firstDbl', 'Uitgooien', 'Eerste pijl op de dubbel raak', 'pct', 1], ['laterDbl', 'Uitgooien', 'Vervolgpijl op de dubbel raak', 'pct', 1],
  ['zoneDarts', 'Uitgooien', 'Pijlen in de finish (≤40) per leg', 'n1', -1], ['zoneVisits', 'Uitgooien', 'Beurten in de finish per leg', 'n1', -1], ['zoneOne', 'Uitgooien', 'In één beurt uit vanaf ≤40', 'pct', 1],
  ['busts', 'Uitgooien', 'Aantal busts', 'int', 0], ['bustPct', 'Uitgooien', 'Busts per beurt', 'pct', -1], ['bustsPerLeg', 'Uitgooien', 'Busts per leg', 'n1', -1],
  ['bustLow', 'Uitgooien', 'Busts op rest 2 of 4', 'pct', -1], ['rest9', 'Uitgooien', 'Rest na 9 pijlen', 'int', -1],
  // Dubbels (66–80)
  ['bestD', 'Dubbels', 'Beste dubbel (min. 5 pijlen)', 'text', 0], ['worstD', 'Dubbels', 'Zwakste dubbel (min. 5 pijlen)', 'text', 0], ['mostD', 'Dubbels', 'Vaakst gegooide dubbel', 'text', 0],
  ['D20', 'Dubbels', 'D20 raak', 'pct', 1], ['D16', 'Dubbels', 'D16 raak', 'pct', 1], ['D10', 'Dubbels', 'D10 raak', 'pct', 1], ['D8', 'Dubbels', 'D8 raak', 'pct', 1],
  ['D4', 'Dubbels', 'D4 raak', 'pct', 1], ['D2', 'Dubbels', 'D2 raak', 'pct', 1], ['D1', 'Dubbels', 'D1 raak', 'pct', 1], ['D25', 'Dubbels', 'Bull raak', 'pct', 1],
  ['mIn', 'Dubbels', 'Missers binnen (in de single)', 'pct', 0], ['mOut', 'Dubbels', 'Missers buiten de dubbel', 'pct', -1], ['mSide', 'Dubbels', 'Missers naar een ander getal', 'pct', -1],
  ['dDiff', 'Dubbels', 'Verschillende dubbels geraakt', 'int', 0],
  // Legs (81–90)
  ['legs', 'Legs', 'Legs gespeeld', 'int', 0], ['legsWon', 'Legs', 'Legs gewonnen', 'int', 0], ['legWinPct', 'Legs', 'Legs gewonnen %', 'pct', 1],
  ['legDarts', 'Legs', 'Pijlen per gewonnen leg', 'n1', -1], ['bestLeg', 'Legs', 'Beste leg (pijlen)', 'int', -1], ['worstLeg', 'Legs', 'Slechtste gewonnen leg', 'int', -1],
  ['to170', 'Legs', 'Pijlen tot onder 171', 'n1', -1], ['to100', 'Legs', 'Pijlen tot onder 101', 'n1', -1], ['to40', 'Legs', 'Pijlen tot de finish (≤40)', 'n1', -1], ['legs30', 'Legs', 'Legs in 30 pijlen of minder', 'int', 0],
  // Wedstrijden (91–95)
  ['winPct', 'Wedstrijden', 'Wedstrijden gewonnen %', 'pct', 1], ['winBot', 'Wedstrijden', 'Gewonnen tegen de bot', 'pct', 1], ['winPvp', 'Wedstrijden', 'Gewonnen tegen mensen', 'pct', 1],
  ['avgBot', 'Wedstrijden', 'Gemiddelde tegen de bot', 'avg', 1], ['avgPvp', 'Wedstrijden', 'Gemiddelde tegen mensen', 'avg', 1],
  // Training en volhouden (96–100)
  ['bobsPct', 'Training', "Bob's 27 raak", 'pct', 1], ['bobsSurv', 'Training', "Bob's 27 dubbels gehaald", 'n1', 1], ['dtPct', 'Training', 'Doubles Training raak', 'pct', 1],
  ['totalDarts', 'Training', 'Pijlen gegooid (alle spellen)', 'int', 0], ['week', 'Training', 'Pijlen deze week (7 dagen)', 'int', 0],
]
export const HUNDRED_COUNT = DEFS.length

// Hoe groot een verschil moet zijn om op te vallen, per soort cijfer.
const scale = (f, v) => (f === 'pct' ? 6 : f === 'avg' ? Math.max(1.5, Math.abs(v) * 0.06) : Math.max(0.5, Math.abs(v) * 0.15))
// Kerncijfers wegen zwaarder mee in "wat valt op".
const WEIGHT = { avg: 1.6, first9: 1.3, phase1: 1.2, dblPct: 1.6, coPct: 1.4, legDarts: 1.4, p100: 1.1, bustPct: 1.1, zoneDarts: 1.2, high: 0.5, bestLeg: 0.6, worstLeg: 0.5, highOut: 0.5 }
const MIN_N = 8

export function hundredStats(data, { recentN = 5, now = Date.now() } = {}) {
  const tbg = turnsByGame(data)
  const games = (data?.games || []).slice().sort(byDate)
  const x01 = games.filter(g => g.kind === 'x01' && (tbg.get(g.id) || []).length)
  const byKind = {}
  for (const g of games) if (g.kind !== 'x01') (byKind[g.kind] ||= []).push(g)
  const lastOf = Object.fromEntries(Object.entries(byKind).map(([k, l]) => [k, l.slice(-recentN)]))
  const all = { ...x01Metrics(x01, tbg), ...trainingMetrics(byKind, tbg), ...volumeMetrics(games, tbg, now) }
  const recent = { ...x01Metrics(x01.slice(-recentN), tbg), ...trainingMetrics(lastOf, tbg), ...volumeMetrics(games, tbg, now) }
  const items = DEFS.map(([key, group, label, f, better, hint], i) => {
    const a = all[key], r = recent[key]
    let diff = null, score = 0
    const n = recent._n?.[key]
    if (better !== 0 && typeof a === 'number' && typeof r === 'number' && Number.isFinite(a) && Number.isFinite(r) && x01.length > recentN && (n == null || n >= MIN_N)) {
      diff = r - a
      score = ((diff * better) / scale(f, a)) * (WEIGHT[key] ?? 1)
    }
    return { n: i + 1, key, group, label, f, better, hint, all: a, recent: r, diff, score }
  })
  const enough = items.filter(x => Math.abs(x.score) >= 1)
  return {
    items, groups: [...new Set(items.map(x => x.group))], recentN, x01Games: x01.length, hasRecent: x01.length > recentN,
    up: enough.filter(x => x.score > 0).sort((a, b) => b.score - a.score).slice(0, 5),
    down: enough.filter(x => x.score < 0).sort((a, b) => a.score - b.score).slice(0, 5),
  }
}

// ── Pijlen schatten uit een totaalscore ─────────────────────────────────────
// Als je per beurt alleen het totaal invult, weet de app niet waar elke pijl
// landde. Hier schatten we dat: in de scorefase mik je op de 20, en uit je
// eigen per-pijl beurten weten we waar jouw pijlen dan landen (hoe vaak single
// 20, 5, 1, T20 …). Voor elke score zoeken we de drie pijlen die samen die
// score geven en het waarschijnlijkst zijn.
//
// De schattingen blijven gescheiden van je echte per-pijl cijfers. Voor de
// cijfers gebruiken we de verwachte aantallen (gewogen over alle mogelijke
// combinaties), voor de weergave de waarschijnlijkste combinatie.
import { dartLabel } from './darts/rules.js'

// Alle mogelijke uitkomsten van één pijl.
export const OUTCOMES = [{ m: 0, n: 0 }]
for (let n = 1; n <= 20; n++) for (let m = 1; m <= 3; m++) OUTCOMES.push({ m, n })
OUTCOMES.push({ m: 1, n: 25 }, { m: 2, n: 25 })
const key = d => `${d.m}-${d.n}`
const val = d => d.m * d.n

// Standaard als er (nog) geen per-pijl data is: een speler die op T20 mikt,
// rond de 40 gemiddeld.
const PRIOR = { '1-20': 0.36, '3-20': 0.06, '2-20': 0.01, '1-1': 0.15, '1-5': 0.15, '3-1': 0.015, '3-5': 0.015, '2-1': 0.005, '2-5': 0.005,
  '1-12': 0.035, '1-18': 0.035, '1-9': 0.01, '1-4': 0.01, '3-12': 0.005, '3-18': 0.005, '0-0': 0.02, '1-25': 0.005 }

const scoringTurn = t => t.remainingBefore == null || t.remainingBefore > 170

// Waar landen jouw pijlen als je op de 20 mikt? Uit je eigen per-pijl beurten in de scorefase.
export function aimModel(turns, priorWeight = 40) {
  const counts = {}
  let n = 0
  for (const t of turns) {
    if (t.side && t.side !== 'me') continue
    if (t.mode !== 'darts' || !Array.isArray(t.darts) || !scoringTurn(t)) continue
    for (const d of t.darts) { counts[key(d)] = (counts[key(d)] || 0) + 1; n++ }
  }
  // Je eigen data, aangevuld met de standaard (telt als priorWeight pijlen), en een
  // heel klein beetje kans op alles zodat elke score te verklaren is.
  const tiny = 0.0005
  const raw = OUTCOMES.map(d => (counts[key(d)] || 0) + priorWeight * (PRIOR[key(d)] || 0) + tiny * (n + priorWeight))
  const total = raw.reduce((a, b) => a + b, 0)
  return { p: raw.map(x => x / total), darts: n, own: n >= 60 }
}

// Voor elke totaalscore (0–180): de waarschijnlijkste drie pijlen, hoe zeker dat is,
// en de verwachte aantallen per soort pijl.
export function scoreTable(model) {
  const P = model.p, N = OUTCOMES.length
  const best = Array(181).fill(null), total = Array(181).fill(0)
  const exp = Array.from({ length: 181 }, () => ({ t20: 0, in20: 0, nb: 0, trebles: 0, miss: 0, far: 0, anyT20: 0 }))
  for (let i = 0; i < N; i++) for (let j = i; j < N; j++) for (let k = j; k < N; k++) {
    const a = OUTCOMES[i], b = OUTCOMES[j], c = OUTCOMES[k]
    const s = val(a) + val(b) + val(c)
    // Kans op deze drie (in willekeurige volgorde): product × aantal volgordes.
    const perms = i === j && j === k ? 1 : i === j || j === k ? 3 : 6
    const pr = P[i] * P[j] * P[k] * perms
    total[s] += pr
    if (!best[s] || pr > best[s].pr) best[s] = { pr, darts: [a, b, c] }
    const e = exp[s], ds = [a, b, c]
    for (const d of ds) {
      if (d.n === 20 && d.m === 3) e.t20 += pr
      if (d.n === 20 && d.m > 0) e.in20 += pr
      if ((d.n === 1 || d.n === 5) && d.m > 0) e.nb += pr
      if (d.m === 3) e.trebles += pr
      if (d.m === 0) e.miss += pr
      if (d.m > 0 && ![20, 1, 5, 12, 18].includes(d.n)) e.far += pr
    }
    if (ds.some(d => d.n === 20 && d.m === 3)) e.anyT20 += pr
  }
  return best.map((b, s) => {
    if (!b || !total[s]) return null
    const e = exp[s]
    const darts = [...b.darts].sort((x, y) => val(y) - val(x))
    return {
      score: s, darts, label: darts.map(dartLabel).join(' · '), certainty: b.pr / total[s],
      expected: Object.fromEntries(Object.entries(e).map(([k, v]) => [k, v / total[s]])),
    }
  })
}

const sameDarts = (a, b) => {
  const k = ds => ds.map(key).sort().join('|')
  return k(a) === k(b)
}

// Alles voor de analyse: geschatte cijfers uit je totaal-beurten, en hoe goed de
// schatting klopt op je echte per-pijl beurten.
export function estimatedStats(data) {
  const turns = (data?.turns || []).filter(t => t.side === 'me')
  const x01 = new Set((data?.games || []).filter(g => g.kind === 'x01').map(g => g.id))
  const own = turns.filter(t => x01.has(t.gameId))
  const model = aimModel(own)
  const table = scoreTable(model)
  const usable = t => !t.isBust && !t.isCheckout && t.dartsThrown === 3 && scoringTurn(t) && t.score >= 0 && t.score <= 180 && table[t.score]
  const totalTurns = own.filter(t => t.mode !== 'darts' && usable(t))
  const dartTurns = own.filter(t => t.mode === 'darts' && Array.isArray(t.darts) && t.darts.length === 3 && usable(t))

  const agg = list => {
    if (!list.length) return null
    const n = list.length, darts = n * 3
    const s = k => list.reduce((a, t) => a + table[t.score].expected[k], 0)
    return {
      turns: n, darts, t20: (s('t20') / darts) * 100, in20: (s('in20') / darts) * 100, nb: (s('nb') / darts) * 100,
      trebles: (s('trebles') / darts) * 100, miss: (s('miss') / darts) * 100, far: (s('far') / darts) * 100,
      anyT20: (s('anyT20') / n) * 100, certainty: (list.reduce((a, t) => a + table[t.score].certainty, 0) / n) * 100,
    }
  }
  // Echte cijfers van je per-pijl beurten, om naast de schatting te leggen.
  const real = dartTurns.length ? (() => {
    const D = dartTurns.flatMap(t => t.darts), n = D.length
    const r = f => (D.filter(f).length / n) * 100
    return {
      turns: dartTurns.length, darts: n, t20: r(d => d.n === 20 && d.m === 3), in20: r(d => d.n === 20 && d.m > 0), nb: r(d => (d.n === 1 || d.n === 5) && d.m > 0),
      trebles: r(d => d.m === 3), miss: r(d => d.m === 0), far: r(d => d.m > 0 && ![20, 1, 5, 12, 18].includes(d.n)),
      anyT20: (dartTurns.filter(t => t.darts.some(d => d.n === 20 && d.m === 3)).length / dartTurns.length) * 100,
    }
  })() : null
  // Proef: doe alsof je per-pijl beurten alleen als totaal waren ingevuld.
  const check = dartTurns.length ? {
    turns: dartTurns.length,
    exact: (dartTurns.filter(t => sameDarts(table[t.score].darts, t.darts)).length / dartTurns.length) * 100,
    estimate: agg(dartTurns),
  } : null
  // Je meest gegooide totaalscores, met de waarschijnlijke pijlen.
  const freq = {}
  for (const t of totalTurns) freq[t.score] = (freq[t.score] || 0) + 1
  const top = Object.entries(freq).sort((a, b) => b[1] - a[1] || b[0] - a[0]).slice(0, 12).map(([s, n]) => ({ ...table[Number(s)], n }))
  return { model: { darts: model.darts, own: model.own }, estimated: agg(totalTurns), real, check, top, table, skipped: own.filter(t => t.mode !== 'darts').length - totalTurns.length }
}

// Voor één beurt (bijv. in de geschiedenis): de waarschijnlijke pijlen bij een totaal.
export function guessDarts(score, table) {
  return score >= 0 && score <= 180 ? table[score] : null
}

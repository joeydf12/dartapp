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
//
// Niet elke beurt is op de 20: soms wijk je uit naar de 19 (bijv. als de T20
// geblokkeerd is). Daarom rekent het model met twee soorten beurten: op de 20,
// of op de 19 met dezelfde spreiding (zelfde kant op voor jou als werper). Hoe
// vaak je naar de 19 gaat, leert het uit je eigen pijlen.
//
// Volgorde: bij een geschatte of bevestigde beurt weet de app WELKE drie pijlen
// het waren, niet in welke volgorde. Zulke pijlen tellen dus mee voor "waar landen
// je pijlen" (vakken, T20, 12 …), maar nooit voor pijl 1/2/3 of reeksen.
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

// Schatten (en ernaar vragen) doen we alleen als je boven de 100 staat: daar mik je op de 20.
export const ESTIMATE_ABOVE = 100
const scoringTurn = t => t.remainingBefore == null || t.remainingBefore > ESTIMATE_ABOVE
// Pijlen die je zelf bevestigde of invulde bij een totaal-beurt. Let op: zonder volgorde.
export const confirmedDarts = t => (Array.isArray(t.input?.guess) && t.input.guess.length === 3 ? t.input.guess : null)

// Bord, met de klok mee vanaf de 20. Op de 19 (onderaan) is jouw links en rechts
// gespiegeld ten opzichte van de 20: een pijl die op de 20 in de 5 valt, valt op de 19 in de 7.
const RING = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5]
const IDX = Object.fromEntries(OUTCOMES.map((d, i) => [key(d), i]))
const mirror19 = n => RING[(((11 - RING.indexOf(n)) % 20) + 20) % 20]
// TO19[i]: de uitkomst op de 19 die hoort bij uitkomst i op de 20 (en andersom: het is zijn eigen omgekeerde).
export const TO19 = OUTCOMES.map(d => (d.n >= 1 && d.n <= 20 ? IDX[key({ m: d.m, n: mirror19(d.n) })] : IDX[key(d)]))
const AIM19_PRIOR = 0.05, AIM19_WEIGHT = 20   // vooraf: 1 op 20 beurten op de 19, telt als 20 beurten

// Waar landen jouw pijlen als je op de 20 mikt, en hoe vaak mik je op de 19?
// Uit je eigen per-pijl beurten in de scorefase en je bevestigde totaal-beurten.
// Hoe zwaar een bekende beurt telt. Een "Klopt" op het eerste voorstel bevestigt vooral wat
// de app al dacht (en is soms een snelle tik); een correctie zegt juist iets nieuws.
// Getest op echte beurten: correcties ×3 en "Klopt" ×0,5 maakt het eerste voorstel bij
// lastige scores vaker goed, zonder dat het elders slechter wordt.
export const WEIGHTS = { darts: 1, first: 0.5, corrected: 3 }
const turnWeight = (t, w) => (t.mode === 'darts' ? w.darts : t.input?.guessPick === 'first' ? w.first : w.corrected)

export function aimModel(turns, priorWeight = 40, weights = WEIGHTS) {
  const rows = []
  for (const t of turns) {
    if (t.side && t.side !== 'me') continue
    if (!scoringTurn(t)) continue
    // Echte per-pijl beurten én totaal-beurten waarvan jij de pijlen bevestigde: zo blijft de app leren.
    const ds = t.mode === 'darts' && Array.isArray(t.darts) ? t.darts : confirmedDarts(t)
    if (!ds) continue
    const r = ds.map(d => IDX[key(d)]).filter(i => i != null)
    const wt = turnWeight(t, weights)
    if (r.length && wt > 0) rows.push(Object.assign(r, { wt }))
  }
  const n = rows.reduce((a, r) => a + r.length * r.wt, 0)
  // Je eigen data, aangevuld met de standaard (telt als priorWeight pijlen), en een
  // heel klein beetje kans op alles zodat elke score te verklaren is.
  const tiny = 0.0005
  const prior = OUTCOMES.map(d => priorWeight * (PRIOR[key(d)] || 0) + tiny * (n + priorWeight))
  const norm = raw => { const tot = raw.reduce((a, b) => a + b, 0); return raw.map(x => x / tot) }
  let p = norm(prior), w19 = rows.length ? AIM19_PRIOR : 0
  // EM: per beurt de kans dat hij op de 19 was, daarmee de spreiding en w19 opnieuw schatten.
  for (let it = 0; it < (rows.length ? 25 : 1); it++) {
    const c = prior.slice()
    let g19 = 0
    for (const r of rows) {
      let a = 1 - w19, b = w19
      for (const i of r) { a *= p[i]; b *= p[TO19[i]] }
      const g = a + b > 0 ? b / (a + b) : 0
      g19 += g * r.wt
      for (const i of r) { c[i] += (1 - g) * r.wt; c[TO19[i]] += g * r.wt }
    }
    p = norm(c)
    if (rows.length) w19 = (g19 + AIM19_PRIOR * AIM19_WEIGHT) / (rows.reduce((a, r) => a + r.wt, 0) + AIM19_WEIGHT)
  }
  return { p, w19, darts: n, own: n >= 60 }
}

// ── Geheugen per score ────────────────────────────────────────────────────────
// Naast de spreiding onthoudt de app per totaalscore wat het écht was en wat je
// afwees: "bij 33 was het vaak 20 · 12 · 1, en 20 · 5 · 8 klopte niet". Een
// bevestiging maakt die combinatie bij die score waarschijnlijker, een afwijzing
// minder waarschijnlijk (maar nooit onmogelijk: je kunt het ooit wél gooien).
export const MEMORY = { boost: 0.3, reject: 0.5 }
const comboKey = ds => ds.map(key).sort().join('|')
export function guessMemory(turns, weights = WEIGHTS) {
  const mem = {}
  for (const t of turns) {
    if (t.side && t.side !== 'me') continue
    if (!scoringTurn(t) || t.isBust || t.isCheckout || t.dartsThrown !== 3) continue
    const e = (mem[t.score] ||= {})
    const ds = t.mode === 'darts' && Array.isArray(t.darts) && t.darts.length === 3 ? t.darts : confirmedDarts(t)
    if (ds) (e[comboKey(ds)] ||= { c: 0, r: 0 }).c += turnWeight(t, weights)
    const rej = Array.isArray(t.input?.guessRejected) && t.input.guessRejected.length === 3 ? t.input.guessRejected : null
    if (rej && (!ds || comboKey(rej) !== comboKey(ds))) (e[comboKey(rej)] ||= { c: 0, r: 0 }).r++
  }
  return mem
}

// Voor elke totaalscore (0–180): de waarschijnlijkste drie pijlen, hoe zeker dat is,
// en de verwachte aantallen per soort pijl.
export const OPTIONS = 6   // eerste voorstel + 5 andere mogelijkheden
export function scoreTable(model, memory = null) {
  const P = model.p, N = OUTCOMES.length, w = model.w19 || 0
  const best = Array(181).fill(null), total = Array(181).fill(0)
  const top = Array.from({ length: 181 }, () => [])   // de OPTIONS waarschijnlijkste combinaties
  const exp = Array.from({ length: 181 }, () => ({ t20: 0, in20: 0, nb: 0, trebles: 0, miss: 0, far: 0, anyT20: 0 }))
  for (let i = 0; i < N; i++) for (let j = i; j < N; j++) for (let k = j; k < N; k++) {
    const a = OUTCOMES[i], b = OUTCOMES[j], c = OUTCOMES[k]
    const s = val(a) + val(b) + val(c)
    // Kans op deze drie (in willekeurige volgorde): product × aantal volgordes.
    const perms = i === j && j === k ? 1 : i === j || j === k ? 3 : 6
    let pr = ((1 - w) * P[i] * P[j] * P[k] + (w ? w * P[TO19[i]] * P[TO19[j]] * P[TO19[k]] : 0)) * perms
    const ms = memory?.[s]
    if (ms) { const e = ms[comboKey([a, b, c])]; if (e) pr *= (1 + MEMORY.boost * e.c) * Math.pow(MEMORY.reject, e.r) }
    total[s] += pr
    if (!best[s] || pr > best[s].pr) best[s] = { pr, darts: [a, b, c] }
    const tl = top[s]
    if (tl.length < OPTIONS || pr > tl[tl.length - 1].pr) { tl.push({ pr, darts: [a, b, c] }); tl.sort((x, y) => y.pr - x.pr); if (tl.length > OPTIONS) tl.pop() }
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
    const options = top[s].map(o => { const ds = [...o.darts].sort((x, y) => val(y) - val(x)); return { darts: ds, label: ds.map(dartLabel).join(' · '), chance: o.pr / total[s] } })
    return {
      score: s, darts, label: darts.map(dartLabel).join(' · '), certainty: b.pr / total[s], options,
      expected: Object.fromEntries(Object.entries(e).map(([k, v]) => [k, v / total[s]])),
    }
  })
}

// Alle pijlen van een beurt waarvan bekend is waar ze landden: echt per pijl ingevoerd,
// of bevestigd bij een totaal. Alleen voor tellingen per vak; de volgorde zegt niets.
export const knownDarts = t => (t.mode === 'darts' && Array.isArray(t.darts) ? t.darts : confirmedDarts(t)) || []

const sameDarts = (a, b) => {
  const k = ds => ds.map(key).sort().join('|')
  return k(a) === k(b)
}

// Alles voor de analyse: geschatte cijfers uit je totaal-beurten, en hoe goed de
// schatting klopt op je echte per-pijl beurten.
export function estimatedStats(data) {
  const turns = (data?.turns || []).filter(t => t.side === 'me')
  // X01 en Score Training: in beide mik je bij het scoren op de 20.
  const x01 = new Set((data?.games || []).filter(g => g.kind === 'x01' || g.kind === 'score_training').map(g => g.id))
  const own = turns.filter(t => x01.has(t.gameId))
  const model = aimModel(own)
  const table = scoreTable(model, guessMemory(own))
  const usable = t => !t.isBust && !t.isCheckout && t.dartsThrown === 3 && scoringTurn(t) && t.score >= 0 && t.score <= 180 && table[t.score]
  const totalTurns = own.filter(t => t.mode !== 'darts' && usable(t))
  const dartTurns = own.filter(t => t.mode === 'darts' && Array.isArray(t.darts) && t.darts.length === 3 && usable(t))

  // Bevestigde pijlen tellen precies mee, de rest naar kans.
  const known = ds => ({
    t20: ds.filter(d => d.n === 20 && d.m === 3).length, in20: ds.filter(d => d.n === 20 && d.m > 0).length,
    nb: ds.filter(d => (d.n === 1 || d.n === 5) && d.m > 0).length, trebles: ds.filter(d => d.m === 3).length,
    miss: ds.filter(d => d.m === 0).length, far: ds.filter(d => d.m > 0 && ![20, 1, 5, 12, 18].includes(d.n)).length,
    anyT20: ds.some(d => d.n === 20 && d.m === 3) ? 1 : 0,
  })
  const agg = (list, useConfirmed = true) => {
    if (!list.length) return null
    const n = list.length, darts = n * 3
    const ex = t => (useConfirmed && confirmedDarts(t) ? known(confirmedDarts(t)) : table[t.score].expected)
    const s = k => list.reduce((a, t) => a + ex(t)[k], 0)
    return {
      turns: n, darts, t20: (s('t20') / darts) * 100, in20: (s('in20') / darts) * 100, nb: (s('nb') / darts) * 100,
      trebles: (s('trebles') / darts) * 100, miss: (s('miss') / darts) * 100, far: (s('far') / darts) * 100,
      anyT20: (s('anyT20') / n) * 100, certainty: (list.reduce((a, t) => a + (useConfirmed && confirmedDarts(t) ? 1 : table[t.score].certainty), 0) / n) * 100,
      confirmed: useConfirmed ? list.filter(t => confirmedDarts(t)).length : 0,
    }
  }
  // Hoe vaak klopte het eerste voorstel als je antwoordde?
  const answered = totalTurns.filter(t => confirmedDarts(t))
  const picks = { first: 0, alt: 0, own: 0 }
  for (const t of answered) picks[t.input.guessPick || 'own']++
  const confirm = answered.length ? { n: answered.length, ...picks, firstPct: (picks.first / answered.length) * 100 } : null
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
    estimate: agg(dartTurns, false),
  } : null
  // Je meest gegooide totaalscores, met de waarschijnlijke pijlen.
  const freq = {}
  for (const t of totalTurns) freq[t.score] = (freq[t.score] || 0) + 1
  const top = Object.entries(freq).sort((a, b) => b[1] - a[1] || b[0] - a[0]).slice(0, 12).map(([s, n]) => ({ ...table[Number(s)], n }))
  return { model: { darts: model.darts, own: model.own, w19: model.w19 }, estimated: agg(totalTurns), confirm, real, check, top, table, skipped: own.filter(t => t.mode !== 'darts').length - totalTurns.length }
}

// Voor één beurt (bijv. in de geschiedenis): de waarschijnlijke pijlen bij een totaal.
export function guessDarts(score, table) {
  return score >= 0 && score <= 180 ? table[score] : null
}

// Voorstellen tijdens het spel: de tabel wordt bewaard zolang je data hetzelfde blijft.
let cache = { data: null, extra: 0, table: null }
export function suggestionTable(data, extraTurns = []) {
  if (cache.table && cache.data === data && cache.extra === extraTurns.length) return cache.table
  // X01 en Score Training: in beide mik je bij het scoren op de 20.
  const x01 = new Set((data?.games || []).filter(g => g.kind === 'x01' || g.kind === 'score_training').map(g => g.id))
  const turns = [...(data?.turns || []).filter(t => t.side === 'me' && x01.has(t.gameId)), ...extraTurns]
  cache = { data, extra: extraTurns.length, table: scoreTable(aimModel(turns), guessMemory(turns)) }
  return cache.table
}
// Mag de app bij deze beurt vragen welke pijlen het waren?
export const shouldAskTraining = t => !!t && t.mode !== 'darts' && Number.isInteger(t.score) && t.score >= 0 && t.score <= 180 && !t.input?.guess && !t.input?.guessSkipped
export const shouldAskDarts = t => !!t && t.mode !== 'darts' && !t.isBust && !t.isCheckout && t.dartsThrown === 3 &&
  t.remainingBefore != null && t.remainingBefore > ESTIMATE_ABOVE && t.score >= 0 && t.score <= 180 && !t.input?.guess && !t.input?.guessSkipped

// ── Waar landen je pijlen als je op de 20 mikt (Score Training, warmgooien) ──
// Werkt op beurten met bekende pijlen: per dart ingevoerd of bevestigd bij het voorspellen.
// Per pijl 1/2/3 alleen bij per-dart invoer (bij bevestigen weet je de volgorde niet).
export function scoringBreakdown(turns) {
  const known = turns.map(t => ({ t, ds: knownDarts(t) })).filter(x => x.ds.length === 3)
  const ds = known.flatMap(x => x.ds)
  if (!ds.length) return null
  const n = ds.length, c = f => ds.filter(f).length
  const pctOf = k => Math.round((k / n) * 1000) / 10
  const ordered = known.filter(x => x.t.mode === 'darts')
  const pos = [0, 1, 2].map(i => {
    const p = ordered.map(x => x.ds[i]).filter(Boolean)
    return p.length ? Math.round((p.reduce((a, d) => a + d.m * d.n, 0) / p.length) * 10) / 10 : null
  })
  return {
    darts: n, turns: known.length,
    in20: pctOf(c(d => d.n === 20)), t20: pctOf(c(d => d.n === 20 && d.m === 3)),
    one: pctOf(c(d => d.n === 1)), five: pctOf(c(d => d.n === 5)), twelve: pctOf(c(d => d.n === 12)), eighteen: pctOf(c(d => d.n === 18)),
    trebles: pctOf(c(d => d.m === 3)), miss: pctOf(c(d => d.m === 0)),
    left: c(d => [5, 12, 9].includes(d.n)), right: c(d => [1, 18, 4].includes(d.n)),
    perDart: ordered.length ? pos : null, orderedTurns: ordered.length,
  }
}

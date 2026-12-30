// ── Statistieken uit de opgeslagen data ──────────────────────────────────────
// Alles wordt hier uit de ruwe beurten en darts berekend, met dezelfde
// telregels als de competitie (darts/stats.js). Niets wordt apart bijgehouden.
//
// Twee soorten uitgooi-percentage (zoals de grote dart-apps):
//  • dubbel-% per dart: geraakte dubbels / darts gegooid terwijl je op een dubbel stond
//  • uitgooi-% per kans: uitgegooide beurten / beurten die begonnen op een uitgooibare rest
import { computePlayerStats, SCORE_BANDS, isMissBust } from './darts/stats.js'
import { canCheckout, isOnDouble } from './darts/rules.js'
import { knownDarts, confirmedDarts, scoringBreakdown } from './estimate.js'
import { CRICKET_NUMBERS } from './games/cricket.js'
import { scoreRecipes } from './replay.js'

const pct = (a, b) => (b ? (a / b) * 100 : null)
const sum = (arr, f) => arr.reduce((a, x) => a + f(x), 0)
const mean = arr => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : null)
const avg3 = (pts, darts) => (darts ? (pts / darts) * 3 : null)

export const PERIODS = [
  { value: 'all', label: 'Alles' }, { value: '7', label: '7 dagen' }, { value: '30', label: '30 dagen' },
  { value: '90', label: '3 mnd' }, { value: '365', label: 'Jaar' },
]

export const outModeOf = g => g.config?.out || (g.config?.doubleOut === false ? 'straight' : 'double')
export function filterGames(data, { kind = 'x01', mode = 'all', period = 'all', startScore = 'all', out = 'all' } = {}) {
  const since = period === 'all' ? null : Date.now() - Number(period) * 864e5
  return (data?.games || []).filter(g =>
    g.kind === kind && (mode === 'all' || g.mode === mode) &&
    (!since || new Date(g.startedAt).getTime() >= since) &&
    (kind !== 'x01' || startScore === 'all' || g.config?.startScore === Number(startScore)) &&
    (kind !== 'x01' || out === 'all' || outModeOf(g) === out))
}

function overviewOf(games) {
  const finished = games.filter(g => g.finishedAt)
  const won = finished.filter(g => g.result === 'won').length
  const lost = finished.filter(g => g.result === 'lost').length
  // Reeksen (alleen spellen met een tegenstander), op volgorde van datum.
  const duels = finished.filter(g => g.result === 'won' || g.result === 'lost').sort((a, b) => a.startedAt.localeCompare(b.startedAt))
  let best = 0, run = 0
  for (const g of duels) { run = g.result === 'won' ? run + 1 : 0; best = Math.max(best, run) }
  let current = 0
  for (let i = duels.length - 1; i >= 0 && duels[i].result === duels[duels.length - 1].result; i--) current++
  return {
    games: games.length, finished: finished.length, won, lost, winPct: pct(won, won + lost),
    solo: finished.filter(g => g.result === 'solo').length,
    bestStreak: best, streak: duels.length ? { kind: duels[duels.length - 1].result, n: current } : null,
    form: duels.slice(-10).map(g => g.result),
  }
}

function opponents(finished) {
  const out = {}
  for (const g of finished.filter(g => g.result === 'won' || g.result === 'lost')) {
    const name = g.mode === 'bot' ? (/^Bot ±/.test(g.opponentName || '') ? g.opponentName : `Bot niveau ${g.botLevel}`) : (g.opponentName || 'Tegenstander')
    const o = out[name] ||= { name, won: 0, lost: 0, bot: g.mode === 'bot', level: g.botLevel || 0 }
    g.result === 'won' ? o.won++ : o.lost++
  }
  return Object.values(out).sort((a, b) => (a.bot - b.bot) || (a.level - b.level) || (b.won + b.lost - a.won - a.lost))
}

export function buildStats(data, filter = {}) {
  const kind = filter.kind || 'x01'
  const games = filterGames(data, { ...filter, kind }).sort((a, b) => a.startedAt.localeCompare(b.startedAt))
  const ids = new Set(games.map(g => g.id))
  const turns = (data?.turns || []).filter(t => ids.has(t.gameId))
  const mine = turns.filter(t => t.side === 'me')
  const finished = games.filter(g => g.finishedAt)
  const base = { kind, overview: overviewOf(games), games, opponents: opponents(finished), empty: mine.length === 0 }
  if (kind === 'cricket') return { ...base, cricket: cricketStats(games, mine) }
  if (kind === 'around_clock' || kind === 'doubles') return { ...base, clock: clockStats(games, mine) }
  if (kind === 'bobs27') return { ...base, bobs: bobsStats(games, mine) }
  if (kind === 'singles' || kind === 'shanghai') return { ...base, rounds: roundsStats(games, mine, kind) }
  if (kind === 'score_training') return { ...base, score: scoreStats(games, mine) }
  if (['checkout121', 'checkout170', 'catch40', 'random_checkout'].includes(kind)) return { ...base, empty: !games.some(g => g.summary?.list?.length), co: checkoutStats(games) }
  if (kind === 'halve_it') return { ...base, halve: halveStats(games, mine) }
  if (kind === 'killer') return { ...base, empty: !games.length, killer: { games: games.length } }
  const x = x01Stats(games, mine)
  return { ...base, ...x, insight: x.stats ? x01Insights(games, turns, x) : null }
}

// ── X01 ─────────────────────────────────────────────────────────────────────
const validDouble = v => (Number.isInteger(v) && ((v >= 1 && v <= 20) || v === 25) ? v : undefined)
// Een opgeslagen of afgespeelde beurt in de vorm van computePlayerStats.
export function engineTurn(t, playerId, matchId) {
  return {
    playerId, matchId, legNumber: t.legNumber, score: t.score, dartsThrown: t.dartsThrown,
    isBust: t.isBust, isCheckout: t.isCheckout, remainingBefore: t.remainingBefore, mode: t.mode,
    darts: t.mode === 'darts' ? (t.darts || []) : undefined,
    dartsAtDouble: t.mode === 'darts' ? undefined : (t.dartsAtDouble ?? t.input?.dartsAtDouble ?? null),
    doubleTarget: t.mode === 'darts' ? undefined : validDouble(t.input?.doubleTarget),
  }
}

// Alle cijfers van één speler in één spel (live tijdens het spel, en in de geschiedenis).
// turns: beurten van die speler, in volgorde.
export function gameStats(turns, out = 'double') {
  const s = computePlayerStats(turns.map(t => engineTurn(t, 'p', 'g'))).get('p')
  if (!s) return null
  const legs = [...new Set(turns.map(t => t.legNumber))]
  const legDarts = legs.map(l => turns.filter(t => t.legNumber === l)).filter(ts => ts.some(t => t.isCheckout)).map(ts => sum(ts, t => t.dartsThrown))
  const chances = turns.filter(t => t.remainingBefore != null && t.remainingBefore <= 170 && canCheckout(t.remainingBefore, out === 'double')).length
  const missed = Object.entries(s.doubles).map(([d, o]) => ({ target: Number(d), missed: o.attempted - o.hit, ...o })).filter(x => x.attempted > 0).sort((a, b) => b.missed - a.missed || b.attempted - a.attempted)
  return {
    ...s, ppd: s.darts ? s.points / s.darts : null,
    chances, outPct: pct(s.checkouts, chances), dartPct: pct(s.doublesHit, s.doublesAttempted),
    bestLeg: legDarts.length ? Math.min(...legDarts) : null, avgLeg: mean(legDarts), legsWon: legDarts.length,
    doubleList: missed,
  }
}

const botLabel = g => (/^Bot ±/.test(g.opponentName || '') ? g.opponentName.replace(/^Bot/, 'bot') : `bot ${g.botLevel}`)
const monthKey = iso => iso.slice(0, 7)

// Cijfers over een groep spellen (uit perGame), gewogen over de beurten.
function summarize(list) {
  const points = sum(list, p => p.points), darts = sum(list, p => p.darts)
  const chances = sum(list, p => p.chances), outs = sum(list, p => p.checkouts)
  const dd = sum(list, p => p.doubleDarts), dh = sum(list, p => p.doubleHits)
  return {
    games: list.length, avg3: avg3(points, darts), first9: mean(list.map(p => p.first9).filter(x => x != null)),
    outPct: pct(outs, chances), dartPct: pct(dh, dd), legDarts: mean(list.map(p => p.legDarts).filter(x => x != null)),
    s100PerGame: list.length ? sum(list, p => p.s100) / list.length : null, bustsPerGame: list.length ? sum(list, p => p.busts) / list.length : null,
  }
}

// Laatste N dagen tegenover de N dagen daarvoor (zoals "vergelijk periodes").
export function comparePeriods(perGame, days, now = Date.now()) {
  const t = p => new Date(p.at).getTime()
  const cur = perGame.filter(p => t(p) > now - days * 864e5)
  const prev = perGame.filter(p => t(p) <= now - days * 864e5 && t(p) > now - 2 * days * 864e5)
  return { days, cur: summarize(cur), prev: summarize(prev) }
}

// Mijlpalen: wat je al gehaald hebt (met datum) en wat de volgende stap is.
const MILESTONES = [
  ...[60, 100, 140].map(v => ({ id: `t${v}`, group: 'Beurt', label: `Eerste ${v}+`, test: p => p.highest >= v })),
  { id: 't180', group: 'Beurt', label: 'Eerste 180', test: p => p.s180 > 0 },
  ...[50, 80, 100, 121, 150].map(v => ({ id: `co${v}`, group: 'Uitgooi', label: `Uitgooi van ${v}+`, test: p => (p.highOut ?? 0) >= v })),
  { id: 'co170', group: 'Uitgooi', label: '170 uitgegooid', test: p => p.highOut === 170 },
  ...[30, 24, 21, 18, 15, 12].map(v => ({ id: `leg${v}`, group: 'Leg', label: `Leg in ${v} darts of minder`, test: p => p.bestLeg != null && p.bestLeg <= v })),
  { id: 'leg9', group: 'Leg', label: '9-darter', test: p => p.bestLeg === 9 },
  ...[30, 40, 50, 60, 70, 80, 90, 100].map(v => ({ id: `avg${v}`, group: 'Gemiddelde', label: `Spel met ${v}+ gemiddelde`, test: p => (p.avg3 ?? 0) >= v })),
  { id: 'd50', group: 'Dubbels', label: 'Spel met 50% op de dubbel', test: p => p.doubleDarts >= 4 && p.dartPct >= 50 },
]
const COUNT_MILESTONES = [
  ...[1000, 5000, 10000, 25000, 50000, 100000].map(v => ({ id: `darts${v}`, group: 'Volhouden', label: `${v.toLocaleString('nl-NL')} darts gegooid`, key: 'darts', v })),
  ...[10, 50, 100, 250, 500].map(v => ({ id: `games${v}`, group: 'Volhouden', label: `${v} X01-spellen`, key: 'games', v })),
]
export function milestones(perGame) {
  const got = new Map()
  let darts = 0, games = 0
  for (const p of perGame) {
    for (const m of MILESTONES) if (!got.has(m.id) && m.test(p)) got.set(m.id, p.at)
    darts += p.darts; games++
    for (const m of COUNT_MILESTONES) if (!got.has(m.id) && (m.key === 'darts' ? darts : games) >= m.v) got.set(m.id, p.at)
  }
  const all = [...MILESTONES, ...COUNT_MILESTONES].map(m => ({ id: m.id, group: m.group, label: m.label, at: got.get(m.id) || null }))
  // Volgende doel per groep: het eerste dat nog niet gehaald is.
  const next = [...new Set(all.map(m => m.group))].map(gr => all.find(m => m.group === gr && !m.at)).filter(Boolean)
  return { all, done: all.filter(m => m.at).sort((a, b) => b.at.localeCompare(a.at)), next, total: all.length }
}

// Jaaroverzicht (X01) voor één jaar.
function yearReview(perGame, mine, year) {
  const list = perGame.filter(p => p.at.startsWith(String(year)))
  if (!list.length) return null
  const ids = new Set(list.map(p => p.id))
  const turns = mine.filter(t => ids.has(t.gameId))
  const exact = {}
  for (const t of turns) if (!t.isBust && t.score > 0) exact[t.score] = (exact[t.score] || 0) + 1
  const fav = Object.entries(exact).sort((a, b) => b[1] - a[1])[0]
  const best = list.reduce((b, p) => (p.avg3 != null && (!b || p.avg3 > b.avg3) ? p : b), null)
  const bestLegs = list.map(p => p.bestLeg).filter(x => x != null)
  return {
    year, ...summarize(list), darts: sum(list, p => p.darts), turns: turns.length,
    won: list.filter(p => p.result === 'won').length, lost: list.filter(p => p.result === 'lost').length,
    s180: sum(list, p => p.s180), s100: sum(list, p => p.s100), s140: sum(list, p => p.bands?.[140] ?? 0),
    highOut: Math.max(0, ...list.map(p => p.highOut ?? 0)) || null, bestLeg: bestLegs.length ? Math.min(...bestLegs) : null,
    bestGame: best, favScore: fav ? { score: Number(fav[0]), n: fav[1] } : null,
    activeMonths: new Set(list.map(p => p.at.slice(0, 7))).size,
  }
}
export const monthLabel = key => new Date(`${key}-01T12:00:00`).toLocaleDateString('nl-NL', { month: 'short', year: 'numeric' })

function x01Stats(games, mine) {
  const gameById = new Map(games.map(g => [g.id, g]))
  const dOut = t => { const g = gameById.get(t.gameId); return g ? outModeOf(g) === 'double' : true }
  const asEngine = mine.map(t => engineTurn(t, 'me', t.gameId))
  const s = computePlayerStats(asEngine).get('me') || null
  if (!s) return { stats: null }

  // Uitgooikansen: beurten die begonnen op een rest die in één beurt uit kon.
  const chance = t => t.remainingBefore != null && t.remainingBefore <= 170 && canCheckout(t.remainingBefore, dOut(t))
  const chances = mine.filter(chance)
  const RANGES = [[2, 40, '2–40'], [41, 80, '41–80'], [81, 120, '81–120'], [121, 170, '121–170']]
  const byRange = RANGES.map(([lo, hi, label]) => {
    const c = chances.filter(t => t.remainingBefore >= lo && t.remainingBefore <= hi)
    return { label, chances: c.length, hit: c.filter(t => t.isCheckout).length, pct: pct(c.filter(t => t.isCheckout).length, c.length) }
  })
  const checkoutsList = {}
  for (const t of mine.filter(t => t.isCheckout)) checkoutsList[t.score] = (checkoutsList[t.score] || 0) + 1
  const topCheckouts = Object.entries(checkoutsList).map(([v, n]) => ({ value: Number(v), n })).sort((a, b) => b.value - a.value).slice(0, 12)

  // Darts op de dubbel per dart, ook uit totaalinvoer (dan is de dubbel zelf onbekend).
  const doubleDarts = s.doublesAttempted, doubleHits = s.doublesHit

  // Legs
  const legs = new Map()
  for (const t of mine) {
    const k = `${t.gameId}|${t.legNumber}`
    const o = legs.get(k) || { gameId: t.gameId, darts: 0, won: false, turns: [] }
    o.darts += t.dartsThrown; o.turns.push(t); if (t.isCheckout) o.won = true
    legs.set(k, o)
  }
  const wonLegs = [...legs.values()].filter(l => l.won)
  const legDarts = wonLegs.map(l => l.darts)
  const legDist = {}
  for (const d of legDarts) { const k = d <= 12 ? '≤12' : d <= 15 ? '13–15' : d <= 18 ? '16–18' : d <= 21 ? '19–21' : d <= 24 ? '22–24' : d <= 30 ? '25–30' : '31+'; legDist[k] = (legDist[k] || 0) + 1 }

  // Per spel (trend + records)
  const perGame = games.map(g => {
    const own = mine.filter(t => t.gameId === g.id)
    if (!own.length) return null
    const pts = sum(own, t => t.score), dts = sum(own, t => t.dartsThrown)
    const legsOf = [...legs.values()].filter(l => l.gameId === g.id)
    const f9 = legsOf.flatMap(l => l.turns.slice(0, 3))
    const c = own.filter(chance)
    const gs = computePlayerStats(own.map(t => engineTurn(t, 'me', g.id))).get('me')
    const won = legsOf.filter(l => l.won)
    return {
      id: g.id, at: g.startedAt, avg3: avg3(pts, dts), first9: avg3(sum(f9, t => t.score), sum(f9, t => t.dartsThrown)),
      darts: dts, turns: own.length, points: pts, s180: own.filter(t => !t.isBust && t.score === 180).length, s100: own.filter(t => !t.isBust && t.score >= 100).length,
      checkoutPct: pct(own.filter(t => t.isCheckout).length, c.length), highest: Math.max(0, ...own.filter(t => !t.isBust).map(t => t.score)),
      chances: c.length, checkouts: own.filter(t => t.isCheckout).length, busts: gs.busts, bands: gs.bands,
      doubleDarts: gs.doublesAttempted, doubleHits: gs.doublesHit, dartPct: pct(gs.doublesHit, gs.doublesAttempted),
      legsWon: won.length, legDarts: mean(won.map(l => l.darts)), bestLeg: won.length ? Math.min(...won.map(l => l.darts)) : null,
      highOut: Math.max(0, ...own.filter(t => t.isCheckout).map(t => t.score)) || null,
      label: g.mode === 'bot' ? botLabel(g) : g.mode === 'pvp' ? g.opponentName : 'solo', result: g.result,
    }
  }).filter(Boolean)

  // Voortgang per maand: alles gewogen over de beurten in die maand.
  const months = new Map()
  for (const p of perGame) {
    const k = monthKey(p.at)
    const m = months.get(k) || { key: k, games: 0, won: 0, lost: 0, points: 0, darts: 0, turns: 0, chances: 0, checkouts: 0, doubleDarts: 0, doubleHits: 0, busts: 0, s100: 0, s180: 0, legDarts: [], f9: [], bands: Object.fromEntries(SCORE_BANDS.map(b => [b, 0])) }
    m.games++; if (p.result === 'won') m.won++; if (p.result === 'lost') m.lost++
    m.points += p.points; m.darts += p.darts; m.turns += p.turns; m.chances += p.chances; m.checkouts += p.checkouts
    m.doubleDarts += p.doubleDarts; m.doubleHits += p.doubleHits; m.busts += p.busts; m.s100 += p.s100; m.s180 += p.s180
    if (p.legDarts != null) m.legDarts.push(p.legDarts)
    if (p.first9 != null) m.f9.push(p.first9)
    for (const b of SCORE_BANDS) m.bands[b] += p.bands[b]
    months.set(k, m)
  }
  // Uitgooi per rest: hoe vaak stond je op die rest, en hoe vaak gooide je hem uit.
  const perRest = {}
  for (const t of chances) { const o = perRest[t.remainingBefore] ||= { rest: t.remainingBefore, chances: 0, hit: 0 }; o.chances++; if (t.isCheckout) o.hit++ }
  const restList = Object.values(perRest).map(o => ({ ...o, pct: pct(o.hit, o.chances) }))
  const years = [...new Set(perGame.map(p => p.at.slice(0, 4)))].sort().reverse()

  const progress = [...months.values()].map(m => ({
    ...m, label: monthLabel(m.key), avg3: avg3(m.points, m.darts), first9: mean(m.f9), legDarts: mean(m.legDarts),
    outPct: pct(m.checkouts, m.chances), dartPct: pct(m.doubleHits, m.doubleDarts), winPct: pct(m.won, m.won + m.lost),
    s100PerGame: m.games ? m.s100 / m.games : null,
  }))
  const best = (arr, f) => arr.reduce((b, x) => (f(x) != null && (b == null || f(x) > f(b)) ? x : b), null)
  const records = {
    bestAvg: best(perGame, x => x.avg3), bestFirst9: best(perGame, x => x.first9),
    most180: best(perGame.filter(x => x.s180 > 0), x => x.s180), bestLeg: legDarts.length ? Math.min(...legDarts) : null,
  }
  const ranked = [...perGame].filter(x => x.avg3 != null).sort((a, b) => b.avg3 - a.avg3)
  const recent = perGame.slice(-10)
  const form = { recentAvg: mean(recent.map(x => x.avg3)), allAvg: s.avg3, n: recent.length }

  // Hoe vaak welke score
  const exact = {}
  for (const t of mine) if (!t.isBust) exact[t.score] = (exact[t.score] || 0) + 1
  const buckets = Array.from({ length: 19 }, (_, i) => ({ from: i * 10, to: i === 18 ? 180 : i * 10 + 9, count: 0 }))
  for (const [sc, n] of Object.entries(exact)) buckets[Math.min(18, Math.floor(Number(sc) / 10))].count += n
  const topScores = Object.entries(exact).map(([v, n]) => ({ value: Number(v), n })).sort((a, b) => b.n - a.n || b.value - a.value).slice(0, 10)

  // Losse darts: per dart ingevoerd, plus pijlen die je bevestigde bij een totaal. Alleen
  // tellingen per vak; de volgorde van bevestigde pijlen is onbekend en wordt hier niet gebruikt.
  const darts = mine.flatMap(t => knownDarts(t).map(d => ({ ...d, rem: d.remainingBefore ?? t.remainingBefore })))
  const confirmedN = mine.filter(t => t.mode !== 'darts' && confirmedDarts(t)).length * 3
  let dartStats = null
  if (darts.length) {
    const seg = {}
    for (const d of darts) if (d.m > 0) { const o = seg[d.n] ||= { n: d.n, s: 0, d: 0, t: 0, total: 0 }; o[['', 's', 'd', 't'][d.m]]++; o.total++ }
    // Scoorfase: rest > 170, dan mik je bijna altijd op T20 (of T19).
    const scoring = darts.filter(d => d.rem == null || d.rem > 170)
    const in20 = scoring.filter(d => d.n === 20 && d.m > 0).length
    const nb20 = scoring.filter(d => (d.n === 1 || d.n === 5) && d.m > 0).length
    dartStats = {
      total: darts.length, confirmed: confirmedN, miss: darts.filter(d => d.m === 0).length, singles: darts.filter(d => d.m === 1).length,
      doubles: darts.filter(d => d.m === 2).length, trebles: darts.filter(d => d.m === 3).length,
      t20: darts.filter(d => d.m === 3 && d.n === 20).length, t19: darts.filter(d => d.m === 3 && d.n === 19).length,
      bulls: darts.filter(d => d.n === 25 && d.m === 2).length, outerBulls: darts.filter(d => d.n === 25 && d.m === 1).length,
      segments: Object.values(seg).sort((a, b) => b.total - a.total),
      scoring: { darts: scoring.length, in20, t20: scoring.filter(d => d.n === 20 && d.m === 3).length, neighbours: nb20 },
    }
  }

  // Extra details
  const outs = mine.filter(t => t.isCheckout)
  const byDarts = [1, 2, 3].map(n => ({ n, count: outs.filter(t => t.dartsThrown === n).length }))
  // Rest na 9 darts (alleen legs waarin je 3 volle beurten gooide zonder uit te gooien)
  const after9 = [...legs.values()].map(l => l.turns.slice(0, 3)).filter(ts => ts.length === 3 && !ts.some(t => t.isCheckout)).map(ts => ts[2].remainingAfter).filter(Number.isFinite)
  // Gemiddelde per beurt in de leg (1e, 2e, … beurt)
  const visit = Array.from({ length: 8 }, (_, i) => {
    const ts = [...legs.values()].map(l => l.turns[i]).filter(Boolean)
    return { n: i + 1, avg: ts.length ? sum(ts, t => t.score) / ts.length : null, count: ts.length }
  }).filter(v => v.count > 0)
  // Per startscore
  const perStart = [...new Set(games.map(g => g.config?.startScore))].sort((a, b) => a - b).map(ss => {
    const ids = new Set(games.filter(g => g.config?.startScore === ss).map(g => g.id))
    const ts = mine.filter(t => ids.has(t.gameId))
    const ld = [...legs.values()].filter(l => ids.has(l.gameId) && l.won).map(l => l.darts)
    return { start: ss, games: ids.size, avg: avg3(sum(ts, t => t.score), sum(ts, t => t.dartsThrown)), legDarts: mean(ld) }
  })

  return {
    stats: s, bust: s.busts, missBust: s.missBusts, bustPct: pct(s.busts, s.turns), ppd: s.darts ? s.points / s.darts : null,
    top25: ranked.slice(0, 25), bottom25: ranked.slice(-25).reverse(),
    extra: { byDarts, dartsPerCheckout: outs.length ? doubleDarts / outs.length : null, after9: mean(after9), after9n: after9.length, visit, perStart },
    checkout: { doubleDarts, doubleHits, dartPct: pct(doubleHits, doubleDarts), chances: chances.length, turnPct: pct(s.checkouts, chances.length), byRange, top: topCheckouts },
    legs: { won: wonLegs.length, played: legs.size, avgDarts: mean(legDarts), best: records.bestLeg, worst: legDarts.length ? Math.max(...legDarts) : null, dist: legDist },
    perGame, records, form, exact, buckets, topScores, dartStats, aim: dartStats ? dartBreakdown(mine) : null, recipes: dartStats ? scoreRecipes(mine) : null, bands: SCORE_BANDS, progress,
    restList, years, review: y => yearReview(perGame, mine, y), compare: days => comparePeriods(perGame, days), milestones: milestones(perGame),
    doubleList: Object.entries(s.doubles).map(([d, o]) => ({ target: Number(d), ...o, missed: o.attempted - o.hit, pct: pct(o.hit, o.attempted) })).sort((a, b) => b.attempted - a.attempted),
    countExact: n => exact[n] || 0,
  }
}

// ── Andere spellen ──────────────────────────────────────────────────────────
function cricketStats(games, mine) {
  const numsOf = new Map(games.map(g => [g.id, g.config?.numbers || CRICKET_NUMBERS]))
  const marksOf = t => sum(t.darts || [], d => (d.m > 0 && (numsOf.get(t.gameId) || CRICKET_NUMBERS).includes(d.n) ? (d.n === 25 ? Math.min(d.m, 2) : d.m) : 0))
  const perGame = games.map(g => {
    const own = mine.filter(t => t.gameId === g.id)
    if (!own.length) return null
    return { at: g.startedAt, mpr: sum(own, marksOf) / own.length, rounds: own.length, result: g.result }
  }).filter(Boolean)
  const rounds = mine.length, marks = sum(mine, marksOf)
  const dist = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => ({ n, count: mine.filter(t => marksOf(t) === n).length }))
  return {
    rounds, marks, mpr: rounds ? marks / rounds : null, points: sum(mine, t => t.score),
    bestMpr: perGame.length ? Math.max(...perGame.map(x => x.mpr)) : null,
    fastestSolo: (() => { const s = games.filter(g => g.mode === 'solo' && g.finishedAt).map(g => mine.filter(t => t.gameId === g.id).length).filter(Boolean); return s.length ? Math.min(...s) : null })(),
    perGame, dist,
    bulls: sum(mine, t => (t.darts || []).filter(d => d.n === 25 && d.m > 0).length),
  }
}

function clockStats(games, mine) {
  const done = games.filter(g => g.mode === 'solo' && g.finishedAt && g.summary?.progressMe >= (g.summary?.total || 21))
  const perTarget = {}
  for (const g of games) for (const [t, o] of Object.entries(g.summary?.perTarget || {})) { const x = perTarget[t] ||= { attempted: 0, hit: 0 }; x.attempted += o.attempted; x.hit += o.hit }
  const dartsPerGame = done.map(g => g.summary.dartsMe).filter(Number.isFinite)
  const all = mine.flatMap(t => t.darts || [])
  return {
    done: done.length, best: dartsPerGame.length ? Math.min(...dartsPerGame) : null, avg: mean(dartsPerGame),
    hitPct: pct(all.filter(d => d.points > 0).length, all.length), darts: all.length,
    perGame: done.map(g => ({ at: g.startedAt, darts: g.summary.dartsMe })), perTarget,
  }
}

function roundsStats(games, mine, kind) {
  const fin = games.filter(g => g.finishedAt)
  const scores = fin.map(g => { const own = mine.filter(t => t.gameId === g.id); return { at: g.startedAt, score: sum(own, t => t.score), rounds: own.length } }).filter(x => x.rounds)
  const darts = mine.flatMap(t => t.darts || [])
  const hits = darts.filter(d => d.points > 0)
  return {
    games: scores.length, best: scores.length ? Math.max(...scores.map(x => x.score)) : null, avg: mean(scores.map(x => x.score)),
    hitPct: pct(hits.length, darts.length), trebles: hits.filter(d => d.m === 3).length, doubles: hits.filter(d => d.m === 2).length, darts: darts.length,
    perGame: scores, wins: kind === 'shanghai' ? fin.filter(g => g.result === 'won').length : null,
  }
}

function scoreStats(games, mine) {
  const perGame = games.map(g => { const own = mine.filter(t => t.gameId === g.id); const d = sum(own, t => t.dartsThrown); return own.length ? { at: g.startedAt, avg: d ? (sum(own, t => t.score) / d) * 3 : null } : null }).filter(Boolean)
  const d = sum(mine, t => t.dartsThrown)
  return {
    turns: mine.length, avg: d ? (sum(mine, t => t.score) / d) * 3 : null, best: perGame.length ? Math.max(...perGame.map(x => x.avg ?? 0)) : null,
    high: mine.length ? Math.max(...mine.map(t => t.score)) : null, s100: mine.filter(t => t.score >= 100).length, s140: mine.filter(t => t.score >= 140).length, s180: mine.filter(t => t.score === 180).length, perGame,
    where: scoringBreakdown(mine),
  }
}

function checkoutStats(games) {
  const all = games.flatMap(g => (g.summary?.list || []).map(([target, ok, darts]) => ({ target, ok: !!ok, darts, at: g.startedAt })))
  const per = {}
  for (const a of all) { const o = per[a.target] ||= { attempted: 0, hit: 0 }; o.attempted++; if (a.ok) o.hit++ }
  const RANGES = [[2, 40], [41, 80], [81, 120], [121, 170]]
  const byRange = RANGES.map(([lo, hi]) => { const r = all.filter(a => a.target >= lo && a.target <= hi); const h = r.filter(a => a.ok).length; return { label: lo + '–' + hi, n: r.length, hit: h, pct: pct(h, r.length) } }).filter(r => r.n)
  const perGame = games.filter(g => g.summary?.attempts).map(g => ({ at: g.startedAt, pct: g.summary.pct != null ? g.summary.pct * 100 : null }))
  const ok = all.filter(a => a.ok)
  return {
    attempts: all.length, successes: ok.length, pct: pct(ok.length, all.length), avgDarts: mean(ok.map(a => a.darts)),
    highest: Math.max(0, ...games.map(g => g.summary?.highest || 0)) || null, bestPoints: Math.max(0, ...games.map(g => g.summary?.points || 0)) || null,
    per, byRange, perGame,
    hardest: Object.entries(per).filter(([, o]) => o.attempted >= 2).map(([t, o]) => ({ t: Number(t), ...o, pct: o.hit / o.attempted })).sort((a, b) => a.pct - b.pct).slice(0, 8),
  }
}

function halveStats(games, mine) {
  const fin = games.filter(g => g.finishedAt)
  const scores = fin.map(g => { const own = mine.filter(t => t.gameId === g.id); return own.length ? { at: g.startedAt, score: g.summary?.scoreMe ?? null } : null }).filter(x => x && x.score != null)
  return { games: fin.length, best: scores.length ? Math.max(...scores.map(x => x.score)) : null, avg: mean(scores.map(x => x.score)), okPct: pct(mine.filter(t => t.score > 0).length, mine.length), perGame: scores }
}

// ── Spelsoorten vergelijken ─────────────────────────────────────────────────
export function compareKinds(data, kinds) {
  return Object.entries(kinds).map(([kind, meta]) => {
    const games = (data?.games || []).filter(g => g.kind === kind)
    if (!games.length) return null
    const fin = games.filter(g => g.finishedAt)
    const won = fin.filter(g => g.result === 'won').length, lost = fin.filter(g => g.result === 'lost').length
    const last = games.reduce((a, g) => (g.startedAt > a ? g.startedAt : a), '')
    return { kind, label: meta.short || meta.label, games: games.length, winPct: pct(won, won + lost), last }
  }).filter(Boolean).sort((a, b) => b.games - a.games)
}

// Heatmap: hoe vaak elk vak geraakt is (per dart ingevoerd of bevestigd bij een totaal).
export function heatCounts(data, kind = 'all', period = 'all') {
  const since = period === 'all' ? null : Date.now() - Number(period) * 864e5
  const ids = new Set((data?.games || []).filter(g => (kind === 'all' || g.kind === kind) && (!since || new Date(g.startedAt).getTime() >= since)).map(g => g.id))
  const counts = {}
  let total = 0, miss = 0
  for (const t of data?.turns || []) {
    if (t.side !== 'me' || !ids.has(t.gameId)) continue
    for (const d of knownDarts(t)) { total++; if (d.m === 0) { miss++; continue } const k = d.m + '-' + d.n; counts[k] = (counts[k] || 0) + 1 }
  }
  return { counts, total, miss }
}

// Hoeveel dubbels je officieel (zonder onder 0 te komen) overleefde: 0–21. 21 = uitgespeeld.
export function bobsSurvived(summary) {
  if (!summary?.rounds) return null
  if (summary.busted) return summary.rounds - 1
  if (summary.wouldBustAt != null) return (summary.wouldBustAt === 25 ? 21 : summary.wouldBustAt) - 1
  return summary.rounds
}

function bobsStats(games, mine) {
  const fin = games.filter(g => g.finishedAt)
  const modeStats = list => {
    const sc = list.map(g => g.summary?.finalScore).filter(Number.isFinite)
    const hits = sum(list, g => g.summary?.hits || 0), darts = sum(list, g => (g.summary?.rounds || 0) * 3)
    const surv = list.map(g => bobsSurvived(g.summary)).filter(x => x != null)
    return { games: list.length, best: sc.length ? Math.max(...sc) : null, avg: mean(sc), hitPct: pct(hits, darts), avgSurvived: mean(surv), bestSurvived: surv.length ? Math.max(...surv) : null }
  }
  const scores = fin.map(g => g.summary?.finalScore).filter(Number.isFinite)
  // Per dubbel: 3 darts per ronde, input.hits geraakt.
  const per = {}
  for (const t of mine) {
    const k = t.seq <= 20 ? t.seq : 25 // ronde 1..20 = D1..D20, ronde 21 = bull
    const o = per[k] ||= { attempted: 0, hit: 0 }
    o.attempted += 3; o.hit += t.input?.hits ?? (t.darts || []).filter(d => d.m === 2).length
  }
  return {
    games: scores.length, best: scores.length ? Math.max(...scores) : null, avg: mean(scores),
    // Uitgespeeld = alle dubbels gegooid zonder (officieel) onder 0 te komen.
    completed: fin.filter(g => !g.summary?.busted && g.summary?.wouldBustAt == null).length,
    playOnGames: fin.filter(g => g.summary?.playOn).length,
    official: modeStats(fin.filter(g => !g.summary?.playOn)), playOn: modeStats(fin.filter(g => g.summary?.playOn)),
    hitPct: pct(sum(Object.values(per), o => o.hit), sum(Object.values(per), o => o.attempted)),
    doubles: per, perGame: fin.map(g => ({ at: g.startedAt, score: g.summary?.finalScore, playOn: !!g.summary?.playOn, survived: bobsSurvived(g.summary), hitPct: g.summary?.rounds ? (100 * (g.summary.hits || 0)) / (g.summary.rounds * 3) : null })).filter(x => Number.isFinite(x.score)),
  }
}

// ── Dubbels: training (Bob's 27) naast wedstrijd (X01) ────────────────────
// Per week: raak-% in Bob's 27 en dubbel-% per dart in X01, plus begin tegenover nu.
const weekKey = iso => {
  const d = new Date(iso); d.setHours(12, 0, 0, 0)
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7)) // maandag
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
export function doublesProgress(data, n = 5) {
  const bobs = (data?.games || []).filter(g => g.kind === 'bobs27' && g.finishedAt && g.summary?.rounds)
    .sort((a, b) => a.startedAt.localeCompare(b.startedAt))
    .map(g => ({ at: g.startedAt, hits: g.summary.hits || 0, darts: g.summary.rounds * 3, survived: bobsSurvived(g.summary), playOn: !!g.summary.playOn }))
  const x01 = (buildStats(data, { kind: 'x01', out: 'double' }).perGame || []).filter(p => p.doubleDarts > 0)
    .map(p => ({ at: p.at, hits: p.doubleHits, darts: p.doubleDarts }))
  const rate = list => pct(sum(list, x => x.hits), sum(list, x => x.darts))
  const span = list => ({ first: rate(list.slice(0, n)), last: list.length > n ? rate(list.slice(-n)) : null, all: rate(list), games: list.length })
  const weeks = new Map()
  const row = k => weeks.get(k) || weeks.set(k, { key: k, bobs: [], x01: [] }).get(k)
  for (const b of bobs) row(weekKey(b.at)).bobs.push(b)
  for (const x of x01) row(weekKey(x.at)).x01.push(x)
  const list = [...weeks.values()].sort((a, b) => a.key.localeCompare(b.key)).map(w => ({
    key: w.key, bobsGames: w.bobs.length, bobsPct: rate(w.bobs), survived: mean(w.bobs.map(b => b.survived).filter(x => x != null)),
    x01Games: w.x01.length, x01Pct: rate(w.x01), x01Darts: sum(w.x01, x => x.darts),
  }))
  return { bobs: span(bobs), x01: span(x01), weeks: list, n, empty: !bobs.length && !x01.length }
}

// ── Samenvatting voor de profielkop (alle spellen) ─────────────────────────
export function profileSummary(data) {
  const x = buildStats(data, { kind: 'x01' })
  const all = data?.games || []
  const fin = all.filter(g => g.finishedAt)
  const won = fin.filter(g => g.result === 'won').length, lost = fin.filter(g => g.result === 'lost').length
  return {
    games: all.length, darts: sum(data?.turns?.filter(t => t.side === 'me') || [], t => t.dartsThrown),
    winPct: pct(won, won + lost), avg3: x.stats?.avg3 ?? null, first9: x.stats?.first9Avg ?? null,
    checkoutPct: x.checkout?.turnPct ?? null, doublePct: x.checkout?.dartPct ?? null, s180: x.stats?.scores180 ?? 0,
    highestCheckout: x.stats?.highestCheckout ?? null, bestLeg: x.legs?.best ?? null,
    trend: (x.perGame || []).slice(-20).map(p => ({ at: p.at, y: p.avg3 })),
    form: x.form,
  }
}

export { isOnDouble }
export const fmt = (n, d = 1) => (n == null || Number.isNaN(n) ? '–' : Number(n).toFixed(d))
export const fmtPct = n => (n == null || Number.isNaN(n) ? '–' : `${Number(n).toFixed(0)}%`)

// ── Waar gingen je darts heen (per dart ingevoerd) ──────────────────────────
// Werkt op beurten van één speler (één spel of alle spellen). Alleen beurten
// waarvan de losse darts bekend zijn tellen mee.
//  • counts: per vak ('m-n') → aantal, voor de heatmap
//  • scoring: darts terwijl de rest > 170 was (je mikt dan bijna altijd T20/T19)
//  • doubleAim: elke dart terwijl je op een dubbel stond, en waar hij landde:
//    raak, binnen (single van hetzelfde nummer), buiten (mis/buiten het bord),
//    ernaast (ander nummer). Per dubbel en in totaal.
//  • byPos: gemiddelde punten van de 1e, 2e en 3e dart in een scoorbeurt
const NEIGHBOURS = (() => {
  const o = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5]
  return Object.fromEntries(o.map((n, i) => [n, [o[(i + 19) % 20], o[(i + 1) % 20]]]))
})()
export const neighboursOf = n => NEIGHBOURS[n] || []

export function dartBreakdown(turns) {
  const withDarts = turns.filter(t => Array.isArray(t.darts) && t.darts.length)
  const darts = withDarts.flatMap(t => {
    let rem = t.remainingBefore ?? null
    return t.darts.map((d, i) => {
      const r = d.remainingBefore ?? rem
      rem = r == null ? null : r - (d.points ?? dartValue(d))
      return { ...d, pos: i, rem: r }
    })
  })
  if (!darts.length) return null
  const counts = {}
  for (const d of darts) if (d.m > 0) { const k = `${d.m}-${d.n}`; counts[k] = (counts[k] || 0) + 1 }
  const count = f => darts.filter(f).length

  // Scoren: rest boven 170 (alleen X01; andere spellen hebben geen rest).
  const scoring = darts.filter(d => d.rem != null && d.rem > 170)
  const area = n => {
    const [a, b] = neighboursOf(n)
    const inN = scoring.filter(d => d.n === n && d.m > 0).length
    return { n, in: inN, t: scoring.filter(d => d.n === n && d.m === 3).length, s: scoring.filter(d => d.n === n && d.m === 1).length, left: scoring.filter(d => d.n === a && d.m > 0).length, right: scoring.filter(d => d.n === b && d.m > 0).length, nb: [a, b] }
  }

  // Op de dubbel.
  const aim = { attempted: 0, hit: 0, inside: 0, outside: 0, wide: 0, per: {} }
  for (const d of darts) {
    if (d.doubleTarget == null) continue
    const tg = d.doubleTarget
    const o = aim.per[tg] ||= { target: tg, attempted: 0, hit: 0, inside: 0, outside: 0, wide: 0, landed: {} }
    aim.attempted++; o.attempted++
    const where = d.doubleHit ? 'hit' : d.m === 0 ? 'outside' : d.n === tg && d.m !== 2 ? 'inside' : 'wide'
    aim[where]++; o[where]++
    if (!d.doubleHit) { const l = d.m === 0 ? 'Mis' : dartName(d); o.landed[l] = (o.landed[l] || 0) + 1 }
  }
  const perDouble = Object.values(aim.per).map(o => ({ ...o, pct: pct(o.hit, o.attempted), landed: Object.entries(o.landed).sort((a, b) => b[1] - a[1]) })).sort((a, b) => b.attempted - a.attempted)

  // 1e/2e/3e dart in een gewone scoorbeurt (rest > 170 aan het begin).
  const byPos = [0, 1, 2].map(i => {
    const ds = withDarts.filter(t => !t.isBust && t.remainingBefore != null && t.remainingBefore > 170 && t.darts[i]).map(t => t.darts[i])
    return { pos: i + 1, n: ds.length, avg: ds.length ? sum(ds, d => d.points ?? dartValue(d)) / ds.length : null }
  })

  return {
    total: darts.length, turns: withDarts.length, counts,
    miss: count(d => d.m === 0), singles: count(d => d.m === 1), doubles: count(d => d.m === 2), trebles: count(d => d.m === 3),
    bulls: count(d => d.n === 25 && d.m === 2), outerBulls: count(d => d.n === 25 && d.m === 1),
    scoring: { darts: scoring.length, a20: area(20), a19: area(19), trebles: scoring.filter(d => d.m === 3).length },
    doubleAim: { ...aim, per: undefined, list: perDouble },
    byPos,
  }
}
const dartValue = d => (d.m === 0 ? 0 : d.n === 25 ? (d.m === 2 ? 50 : 25) : d.n * d.m)
export const dartName = d => (d.m === 0 ? 'Mis' : d.n === 25 ? (d.m === 2 ? 'Bull' : '25') : `${['', 'S', 'D', 'T'][d.m]}${d.n}`)

// ── Inzicht: hold/break, druk, constantheid, opwarmen, tips ─────────────────
// Gebruikt ook de beurten van de tegenstander(s) in dezelfde legs.
const std = arr => { if (arr.length < 2) return null; const m = mean(arr); return Math.sqrt(arr.reduce((a, x) => a + (x - m) ** 2, 0) / (arr.length - 1)) }
const PARTS = [['Ochtend', 6, 12], ['Middag', 12, 18], ['Avond', 18, 24], ['Nacht', 0, 6]]
export function x01Insights(games, turns, x) {
  const gameById = new Map(games.map(g => [g.id, g]))
  const legs = new Map()
  for (const t of turns) {
    const k = `${t.gameId}|${t.legNumber}`
    if (!legs.has(k)) legs.set(k, [])
    legs.get(k).push(t)
  }
  // Hold/break: wie begon de leg, en wie gooide hem uit.
  const hb = { held: 0, holdLegs: 0, broke: 0, breakLegs: 0 }
  // Druk: jouw beurten terwijl een tegenstander op een uitgooi stond, tegenover de rest.
  const pressure = { pts: 0, darts: 0, n: 0, outChances: 0, outs: 0 }
  const calm = { pts: 0, darts: 0, n: 0, outChances: 0, outs: 0 }
  const leftOn = [] // jouw rest toen een tegenstander de leg uitgooide
  for (const [k, list] of legs) {
    const g = gameById.get(list[0].gameId)
    const dOut = !g || outModeOf(g) === 'double'
    const ordered = [...list].sort((a, b) => a.seq - b.seq)
    const hasOpp = ordered.some(t => t.side !== 'me')
    const winner = ordered.find(t => t.isCheckout)
    if (hasOpp && winner) {
      const iStarted = ordered[0].side === 'me'
      if (iStarted) { hb.holdLegs++; if (winner.side === 'me') hb.held++ } else { hb.breakLegs++; if (winner.side === 'me') hb.broke++ }
      if (winner.side !== 'me') { const mineL = ordered.filter(t => t.side === 'me'); const last = mineL[mineL.length - 1]; if (last && last.remainingAfter != null) leftOn.push(last.remainingAfter) }
    }
    if (!hasOpp) continue
    const oppRest = new Map() // speler → rest
    for (const t of ordered) {
      const who = t.side === 'me' ? 'me' : `${t.side}|${t.input?.p ?? ''}`
      if (who === 'me') {
        const onFinish = [...oppRest.values()].some(r => r != null && r <= 170 && canCheckout(r, dOut))
        const b = onFinish ? pressure : calm
        b.pts += t.score; b.darts += t.dartsThrown; b.n++
        if (t.remainingBefore != null && t.remainingBefore <= 170 && canCheckout(t.remainingBefore, dOut)) { b.outChances++; if (t.isCheckout) b.outs++ }
      } else oppRest.set(who, t.remainingAfter)
    }
  }
  const mine = turns.filter(t => t.side === 'me')
  // Constantheid: alleen scoorbeurten (rest > 170 aan het begin), geen busts.
  const scoring = mine.filter(t => !t.isBust && t.remainingBefore != null && t.remainingBefore > 170 && t.dartsThrown === 3).map(t => t.score)
  const gameAvgs = x.perGame.map(p => p.avg3).filter(v => v != null)
  // Rest achterlaten: beurten die op ≤ 170 begonnen en niet uitgingen → bleef je op een dubbel staan?
  const setups = mine.filter(t => !t.isCheckout && !t.isBust && t.remainingBefore != null && t.remainingBefore <= 170 && t.remainingAfter != null && t.remainingAfter > 0)
  const goodLeave = setups.filter(t => isOnDouble(t.remainingAfter)).length
  // Busts per rest
  const bustRest = {}
  for (const t of mine.filter(t => t.isBust && !isMissBust(t) && t.remainingBefore != null)) bustRest[t.remainingBefore] = (bustRest[t.remainingBefore] || 0) + 1
  // Opwarmen: eerste spel van de dag tegenover de spellen daarna.
  const byDay = new Map()
  for (const p of x.perGame) { const d = new Date(p.at).toDateString(); if (!byDay.has(d)) byDay.set(d, []); byDay.get(d).push(p) }
  const firstOfDay = [], later = []
  for (const list of byDay.values()) list.forEach((p, i) => (i === 0 ? firstOfDay : later).push(p))
  const wavg = list => avg3(sum(list, p => p.points), sum(list, p => p.darts))
  const parts = PARTS.map(([label, a, b]) => { const l = x.perGame.filter(p => { const h = new Date(p.at).getHours(); return h >= a && h < b }); return { label, games: l.length, avg: wavg(l) } }).filter(p => p.games)
  const res = {
    holdBreak: hb.holdLegs + hb.breakLegs ? { ...hb, holdPct: pct(hb.held, hb.holdLegs), breakPct: pct(hb.broke, hb.breakLegs) } : null,
    pressure: pressure.n ? { avg: avg3(pressure.pts, pressure.darts), n: pressure.n, outPct: pct(pressure.outs, pressure.outChances), outChances: pressure.outChances, calmAvg: avg3(calm.pts, calm.darts), calmOutPct: pct(calm.outs, calm.outChances) } : null,
    leftOn: leftOn.length ? { avg: mean(leftOn), n: leftOn.length, onFinish: leftOn.filter(r => r <= 170).length } : null,
    consistency: scoring.length >= 5 ? { visits: scoring.length, sd: std(scoring), low: pct(scoring.filter(v => v < 40).length, scoring.length), ok: pct(scoring.filter(v => v >= 60).length, scoring.length), gameSd: std(gameAvgs) } : null,
    setup: setups.length ? { n: setups.length, good: goodLeave, pct: pct(goodLeave, setups.length) } : null,
    bustRest: Object.entries(bustRest).map(([r, n]) => ({ rest: Number(r), n })).sort((a, b) => b.n - a.n).slice(0, 8),
    warmup: firstOfDay.length >= 2 && later.length >= 2 ? { first: wavg(firstOfDay), later: wavg(later), days: firstOfDay.length } : null,
    parts,
  }
  res.tips = coachTips(x, res)
  return res
}

// Concrete tips uit je eigen cijfers (alleen als er genoeg data is).
export function coachTips(x, ins) {
  const tips = []
  const a = x.aim
  if (a?.byPos?.every(p => p.n >= 15)) {
    const [d1, , d3] = a.byPos.map(p => p.avg)
    if (d1 - d3 >= 3) tips.push(`Je 3e dart scoort gemiddeld ${fmt(d1 - d3)} punten minder dan je 1e. Neem na twee darts even de tijd en houd je ritme vast.`)
  }
  if (a?.scoring?.darts >= 30) {
    const z = a.scoring.a20
    if (z.left + z.right > 0 && Math.max(z.left, z.right) >= 2 * Math.max(1, Math.min(z.left, z.right)) && Math.max(z.left, z.right) >= 8)
      tips.push(`Als je mist bij de 20 is het vooral naar de ${z.left > z.right ? z.nb[0] : z.nb[1]} (${Math.max(z.left, z.right)}× tegen ${Math.min(z.left, z.right)}×). Je trekt dus naar één kant weg: let op je elleboog en follow-through.`)
  }
  for (const d of a?.doubleAim?.list || []) {
    if (d.attempted < 8) continue
    const miss = d.attempted - d.hit
    if (miss < 5) continue
    const lbl = d.target === 25 ? 'de bull' : `D${d.target}`
    if (d.inside / miss >= 0.55) tips.push(`Op ${lbl} gaat ${fmtPct((d.inside / miss) * 100)} van je missers binnen (in de single). Mik daar iets hoger, richting de draad.`)
    else if (d.outside / miss >= 0.55) tips.push(`Op ${lbl} gaat ${fmtPct((d.outside / miss) * 100)} van je missers buiten het bord. Mik daar iets meer naar binnen.`)
    if (tips.length >= 4) break
  }
  if (ins.setup?.n >= 15 && ins.setup.pct < 50) tips.push(`Als je niet uitgooit laat je maar in ${fmtPct(ins.setup.pct)} van de beurten een dubbel achter. Speel je laatste dart op een rest als 32, 40 of 16.`)
  if (ins.pressure?.n >= 15 && ins.pressure.calmAvg - ins.pressure.avg >= 5) tips.push(`Als je tegenstander op een uitgooi staat zakt je gemiddelde van ${fmt(ins.pressure.calmAvg)} naar ${fmt(ins.pressure.avg)}. Train scoren onder druk, bijvoorbeeld tegen een sterkere bot.`)
  if (ins.warmup && ins.warmup.later - ins.warmup.first >= 4) tips.push(`Je eerste spel van de dag is gemiddeld ${fmt(ins.warmup.later - ins.warmup.first)} punten lager. Gooi eerst 5 minuten in om warm te worden.`)
  if (ins.holdBreak?.holdLegs >= 8 && ins.holdBreak.holdPct < 50) tips.push(`Je wint maar ${fmtPct(ins.holdBreak.holdPct)} van de legs die je zelf begint. Daar valt de meeste winst te halen.`)
  const busts = ins.bustRest?.[0]
  if (busts && busts.n >= 4) tips.push(`Je bust het vaakst vanaf ${busts.rest} (${busts.n}×). Kies daar een vaste, veilige route.`)
  return tips
}

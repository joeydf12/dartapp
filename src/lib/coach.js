// ── Trainer-hulpjes: dag- en weekrapport, uitrusting, warmgooien, notities ───
// Alles volgt uit je eigen spellen (data.games + data.turns); niets apart bijhouden.
import { gameStats } from './statsAgg.js'
import { dayKey, addDays } from './plan.js'
import { newGame } from './model.js'

const sum = (xs, f) => xs.reduce((a, x) => a + (f(x) || 0), 0)
const r1 = v => (v == null || Number.isNaN(v) ? null : Math.round(v * 10) / 10)
export const dayOf = g => (g?.startedAt ? dayKey(g.startedAt) : null)

// ── X01-cijfers over een groep spellen ──────────────────────────────────────
// Neemt alleen jouw beurten. Per spel gameStats (zelfde rekenwijze als de rest van de app).
export function x01Summary(games, turns) {
  const ids = new Set(games.filter(g => g.kind === 'x01').map(g => g.id))
  if (!ids.size) return null
  const byGame = new Map()
  for (const t of turns) if (ids.has(t.gameId) && t.side === 'me') { if (!byGame.has(t.gameId)) byGame.set(t.gameId, []); byGame.get(t.gameId).push(t) }
  const per = [...byGame.values()].map(ts => {
    const sorted = ts.slice().sort((a, b) => a.seq - b.seq)
    const s = gameStats(sorted)
    // First 9 per leg: de eerste 3 beurten van elke leg.
    const legs = new Map()
    for (const t of sorted) { const k = t.legNumber ?? 1; if (!legs.has(k)) legs.set(k, []); legs.get(k).push(t) }
    const f9 = [...legs.values()].map(l => l.slice(0, 3)).filter(l => l.length)
    const low = sorted.filter(t => !t.isBust && t.remainingBefore > 100 && t.score < 30).length
    const scoring = sorted.filter(t => t.remainingBefore > 100).length
    return { s, f9p: sum(f9.flat(), t => (t.isBust ? 0 : t.score)), f9d: sum(f9.flat(), t => t.dartsThrown), low, scoring }
  }).filter(x => x.s)
  if (!per.length) return null
  const points = sum(per, x => x.s.points), darts = sum(per, x => x.s.darts)
  const dd = sum(per, x => x.s.doublesAttempted), dh = sum(per, x => x.s.doublesHit)
  return {
    games: per.length, darts, points,
    avg3: darts ? r1((points / darts) * 3) : null,
    first9: sum(per, x => x.f9d) ? r1((sum(per, x => x.f9p) / sum(per, x => x.f9d)) * 3) : null,
    doubleDarts: dd, doubleHits: dh, doublePct: dd ? r1((dh / dd) * 100) : null,
    busts: sum(per, x => x.s.busts), s100: sum(per, x => x.s.scores100Plus),
    low: sum(per, x => x.low), scoringTurns: sum(per, x => x.scoring),
  }
}

// Dubbels uit trainingen (Doubles Training en Bob's 27): raak / pijlen.
export function trainingDoubles(games) {
  let hits = 0, darts = 0
  for (const g of games) {
    if (!g.finishedAt) continue
    if (g.kind === 'doubles' && g.summary?.dartsMe) { hits += g.summary.hitsMe ?? 0; darts += g.summary.dartsMe }
    if (g.kind === 'bobs27' && g.summary?.rounds) { hits += g.summary.hits ?? 0; darts += g.summary.rounds * 3 }
  }
  return darts ? { hits, darts, pct: r1((hits / darts) * 100) } : null
}

// Totaal geworpen pijlen (alle spellen, alleen jij).
export function dartsThrown(games, turns) {
  const ids = new Set(games.map(g => g.id))
  return sum(turns.filter(t => ids.has(t.gameId) && t.side === 'me'), t => t.dartsThrown ?? 3)
}

// ── Dagrapport ──────────────────────────────────────────────────────────────
export function dayReport(data, day) {
  const games = (data?.games || []).filter(g => dayOf(g) === day && g.kind !== 'plan_log')
  const turns = data?.turns || []
  if (!games.length) return null
  const x = x01Summary(games, turns)
  const dbl = trainingDoubles(games)
  return {
    day, games: games.length, darts: dartsThrown(games, turns),
    x01: x, training: dbl,
    matches: games.filter(g => g.kind === 'x01' && g.mode !== 'solo').map(g => ({ id: g.id, opp: g.opponentName, result: g.result, legs: g.summary?.legs, finished: !!g.finishedAt })),
    warmedUp: warmedUp(games, day),
  }
}

// Vergelijking met je normale niveau (laatste 30 dagen vóór die dag).
export function baselineBefore(data, day, days = 30) {
  const from = addDays(day, -days)
  const games = (data?.games || []).filter(g => { const d = dayOf(g); return d && d < day && d >= from })
  return { x01: x01Summary(games, data?.turns || []), training: trainingDoubles(games) }
}

// ── Week: laatste 7 dagen tegenover de 7 daarvoor ───────────────────────────
export function weekReport(data, today = dayKey(new Date())) {
  const span = (from, to) => {
    const games = (data?.games || []).filter(g => { const d = dayOf(g); return d && d > from && d <= to && g.kind !== 'plan_log' })
    const days = new Set(games.map(dayOf))
    return { games: games.length, days: days.size, darts: dartsThrown(games, data?.turns || []), x01: x01Summary(games, data?.turns || []), training: trainingDoubles(games) }
  }
  return { now: span(addDays(today, -7), today), before: span(addDays(today, -14), addDays(today, -7)) }
}

// ── Warmgooien ──────────────────────────────────────────────────────────────
// Telt als warmgegooid: een Score Training (of de warm-up uit het schema) die die dag af is.
export function warmedUp(games, day) {
  return games.some(g => dayOf(g) === day && g.finishedAt && (g.config?.plan?.id === 'warmup' || g.config?.warmup || (g.kind === 'score_training' && (g.config?.rounds ?? 10) <= 10)))
}
export function warmupGame(day, returnTo = '/new') {
  return newGame({ kind: 'score_training', players: [{ id: 'me', name: 'Ik', type: 'me' }], config: { rounds: 7, warmup: true, returnTo, starter: 0, entry: 'total', plan: { day, item: `${day}:0:warmup`, id: 'warmup' } } })
}

// ── Uitrusting (setup) ──────────────────────────────────────────────────────
// Elk spel krijgt config.setup mee (zie model.js). Hier: cijfers per setup.
export function setupStats(data) {
  const games = (data?.games || []).filter(g => g.kind !== 'plan_log')
  const groups = new Map()
  for (const g of games) { const k = g.config?.setup || ''; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(g) }
  return [...groups.entries()].map(([name, gs]) => {
    const st = gs.filter(g => g.kind === 'score_training' && g.finishedAt && g.summary?.avgMe != null)
    return {
      name: name || 'Zonder setup', named: !!name, games: gs.length,
      first: gs.map(dayOf).sort()[0], last: gs.map(dayOf).sort().at(-1),
      x01: x01Summary(gs, data?.turns || []), training: trainingDoubles(gs),
      scoreAvg: st.length ? r1(st.reduce((a, g) => a + g.summary.avgMe, 0) / st.length) : null, scoreN: st.length,
    }
  }).sort((a, b) => (b.last || '').localeCompare(a.last || ''))
}

// ── Notities en gevoel per dag (plan_log met id 'note') ─────────────────────
export function noteGame(day, feel, note) {
  const g = newGame({ kind: 'plan_log', players: [{ id: 'me', name: 'Ik', type: 'me' }], config: { plan: { day, item: `${day}:note`, id: 'note' }, feel, note } })
  return { ...g, finishedAt: new Date().toISOString() }
}
export function notesOf(games, day) {
  return games.filter(g => g.kind === 'plan_log' && g.config?.plan?.id === 'note' && (!day || g.config.plan.day === day))
    .sort((a, b) => (a.startedAt || '').localeCompare(b.startedAt || ''))
}
export const FEELS = [
  { v: 1, icon: '😣', label: 'slecht' }, { v: 2, icon: '😕', label: 'matig' }, { v: 3, icon: '😐', label: 'oké' },
  { v: 4, icon: '🙂', label: 'goed' }, { v: 5, icon: '😄', label: 'top' },
]

// ── Toernooidag ─────────────────────────────────────────────────────────────
export const CHECKLIST = [
  { id: 'darts', text: 'Pijlen, plus reserve-shafts en -flights (dezelfde als in je training)' },
  { id: 'sleep', text: 'Goed geslapen, op tijd gegeten, water mee' },
  { id: 'arrive', text: 'Ruim op tijd aanwezig, eerst rustig rondkijken' },
  { id: 'warm', text: '15 min inwerpen: 5 min T20, 5 min D16/D8/D20, 5 min finishes 40–60' },
  { id: 'routes', text: 'Routes in je hoofd: 32 → 16 → 8 → 4, oneven rest eerst naar 32/16' },
  { id: 'routine', text: 'Elke pijl je routine: voeten, adem, richten, gooien, arm blijft wijzen' },
  { id: 'reset', text: 'Slechte beurt? Adem uit, stap terug, volgende beurt is nieuw' },
  { id: 'between', text: 'Tussen partijen af en toe 9 pijlen gooien om warm te blijven' },
]
export const ROUTINE = [
  'Zelfde voetpositie, gewicht iets naar voren.',
  'Eén rustige uitademing.',
  'Kijk naar één punt in het vak (niet "de T20", maar het gaatje ernaast).',
  'Arm omhoog, korte pauze, gooien.',
  'Arm blijft wijzen tot de pijl in het bord zit; laat hem niet te vroeg los.',
]

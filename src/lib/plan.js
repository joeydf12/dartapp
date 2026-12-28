// ── Schematraining ────────────────────────────────────────────────────────────
// Een dagschema richting een toernooi: elke dag warmgooien + 3 challenges.
// Elke challenge is een gewoon spel in de app (Score Training, Doubles Training,
// Bob's 27, Random Checkout …) met config.plan = { day, item }. Zo wordt alles
// vanzelf opgeslagen en gesynchroniseerd, en volgt "gedaan" + het resultaat uit
// je eigen spellen. Iets buiten de app gedaan? Dan leg je het vast als 'plan_log'.
//
// Opbouw (zie de onderbouwing in het gesprek / README):
//  • elke dag dezelfde start (warmgooien 21 pijlen) — vaste routine, en meteen
//    een meting van je "koude start", je zwakke punt;
//  • veel dubbels en uitgooien (daar verlies je je legs), afgewisseld in plaats
//    van één ding per dag (gevarieerd oefenen houdt beter vast);
//  • wekelijks dezelfde meting (Bob's 27) om voortgang te zien;
//  • laatste week wedstrijdvorm, daarna minder volume (taper), toernooidag alleen inwerpen.
import { newGame } from './model.js'
import { botAvgName, levelForAverage } from './bot.js'
import { buildStats } from './statsAgg.js'

const DAY = 864e5
export const dayKey = d => {
  const x = d instanceof Date ? d : new Date(d)
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`
}
const parseDay = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d, 12) }
export const addDays = (k, n) => dayKey(new Date(parseDay(k).getTime() + n * DAY))
export const daysBetween = (a, b) => Math.round((parseDay(b) - parseDay(a)) / DAY)
const pct = x => (x == null ? null : x * 100)

// ── Challenges ───────────────────────────────────────────────────────────────
// measure(game) → getal (of null als het spel niet af is). better: 'high' | 'low'.
const bot = avg => ({ id: 'bot', name: botAvgName(avg), type: 'bot', botLevel: Math.max(1, levelForAverage(avg)), botAvg: avg })

export const CHALLENGES = {
  warmup: {
    prior: x => (x.f9 != null ? x.f9 - 5 : null),
    title: 'Warmgooien', icon: '🔥', short: '21 pijlen op de 20',
    how: '7 rondes rustig op de T20. Elke pijl dezelfde routine: voeten, adem, richten, gooien, arm blijft wijzen.',
    kind: 'score_training', config: { rounds: 7 }, same: c => c.rounds === 7, unit: 'gem.', better: 'high', fmt: 1,
    measure: g => g.summary?.avgMe ?? null,
  },
  score10: {
    prior: x => x.f9,
    title: '10 rondes zo hoog mogelijk', icon: '💯', short: '30 pijlen scoren',
    how: 'Score Training, 10 rondes. Gooit je eerste pijl de T20 dicht? Mik met de rest op het vrije stuk T20, niet links eromheen (de 12).',
    kind: 'score_training', config: { rounds: 10 }, same: c => c.rounds === 10 || c.rounds === 20, unit: 'gem.', better: 'high', fmt: 1, goal: 50,
    measure: g => g.summary?.avgMe ?? null,
  },
  score33: {
    prior: x => (x.f9 != null ? x.f9 - 2 : null),
    title: '100 pijlen scoren', icon: '💯', short: '33 rondes',
    how: 'Score Training, 33 rondes (≈100 pijlen). Lang volhouden: blijft je gemiddelde staan in de laatste rondes?',
    kind: 'score_training', config: { rounds: 33 }, same: c => c.rounds === 33, unit: 'gem.', better: 'high', fmt: 1, goal: 48,
    measure: g => g.summary?.avgMe ?? null,
  },
  d16route: {
    prior: x => (x.p ? 3 / x.p : null),
    title: 'D16-route', icon: '✌️', short: 'D16 → D8 → D4',
    how: 'Blijf op de dubbel tot je hem raakt: D16, dan D8, dan D4. Dat is precies je route als je D16 mist. Zo weinig mogelijk pijlen.',
    kind: 'doubles', config: { customTargets: [16, 8, 4] }, unit: 'pijlen', better: 'low', fmt: 0, goal: 30,
    measure: g => (g.finishedAt ? g.summary?.dartsMe ?? null : null),
  },
  dbl5: {
    prior: x => (x.p ? 5 / x.p : null),
    title: 'Wedstrijddubbels', icon: '✌️', short: 'D20 · D16 · D10 · D8 · D4',
    how: 'De dubbels waar je in een wedstrijd het vaakst op staat. Blijf op elke dubbel tot hij raak is.',
    kind: 'doubles', config: { customTargets: [20, 16, 10, 8, 4] }, unit: 'pijlen', better: 'low', fmt: 0, goal: 50,
    measure: g => (g.finishedAt ? g.summary?.dartsMe ?? null : null),
  },
  bobs: {
    prior: x => (x.p ? x.p * 100 : null),
    title: "Bob's 27 (meting)", icon: '📏', short: 'alle dubbels, doorspelen',
    how: "Je wekelijkse meting: Bob's 27 met doorspelen. Telt: welk deel van je pijlen de dubbel raakt.",
    kind: 'bobs27', config: { playOn: true }, same: c => c.playOn === true, unit: '% raak', better: 'high', fmt: 1, goal: 12,
    measure: g => (g.finishedAt && g.summary?.rounds ? pct(g.summary.hits / (g.summary.rounds * 3)) : null),
  },
  rc2_60: {
    prior: x => (x.p ? 100 * (1 - (1 - x.p) ** 1.5) : null),
    title: 'Uitgooien 2–60', icon: '🎲', short: '15 finishes, 3 pijlen elk',
    how: 'Random Checkout 2–60. Eerst kijken: welke single zet je op D16 of D8? Oneven rest = nooit naar D1/D2.',
    kind: 'random_checkout', config: { ranges: ['2-60'], attempts: 15, visits: 1 }, unit: '% uit', better: 'high', fmt: 0, goal: 20,
    measure: g => (g.finishedAt ? pct(g.summary?.pct) : null),
  },
  rc41_80: {
    prior: x => (x.p ? 100 * (1 - (1 - x.p) ** 3) : null),
    title: 'Uitgooien 41–80', icon: '🎲', short: '10 finishes, 6 pijlen elk',
    how: 'Random Checkout 41–80, 2 beurten per finish. Eerst een single, dan de dubbel (bijv. 52 = 20 · D16, 70 = T10 · D20).',
    kind: 'random_checkout', config: { ranges: ['41-80'], attempts: 10, visits: 2 }, unit: '% uit', better: 'high', fmt: 0, goal: 30,
    measure: g => (g.finishedAt ? pct(g.summary?.pct) : null),
  },
  rc2_40: {
    prior: x => (x.p ? 100 * (1 - (1 - x.p) ** 2) : null),
    title: 'Laatste pijlen 2–40', icon: '🎯', short: '10 finishes, 3 pijlen elk',
    how: 'Random Checkout 2–40. Elke pijl telt: rustig, zelfde worp, niet bijsturen na een misser.',
    kind: 'random_checkout', config: { ranges: ['2-40'], attempts: 10, visits: 1 }, unit: '% uit', better: 'high', fmt: 0, goal: 30,
    measure: g => (g.finishedAt ? pct(g.summary?.pct) : null),
  },
  catch40: {
    prior: x => (x.p ? 40 * 2 * (1 - (1 - x.p) ** 2.5) : null),
    title: 'Catch 40', icon: '🎣', short: '61–100 in 6 pijlen',
    how: 'Alle finishes van 61 t/m 100, 6 pijlen per finish. Binnen 3 pijlen = 3 punten, 4–6 = 2.',
    kind: 'catch40', config: {}, unit: 'punten', better: 'high', fmt: 0, goal: 25,
    measure: g => (g.finishedAt ? g.summary?.points ?? null : null),
  },
  c121: {
    prior: () => 121,
    title: '121 Checkout', icon: '🪜', short: '10 pogingen, 9 pijlen',
    how: 'Gooi 121 uit in 9 pijlen. Gelukt: volgende is 122. Mis: terug naar 121. Hoe hoog kom je?',
    kind: 'checkout121', config: { attempts: 10 }, unit: 'hoogste', better: 'high', fmt: 0, goal: 122,
    measure: g => (g.finishedAt ? g.summary?.highest ?? 0 : null),
  },
  match: {
    title: 'Wedstrijd: first to 3', icon: '⚔️', short: '501 tegen bot ±38',
    how: 'Speel het als een toernooipartij: 501, dubbel uit, first to 3 legs tegen een bot van ±38. Geen pijl weggeven.',
    kind: 'x01', players: () => [{ id: 'me', name: 'Ik', type: 'me' }, bot(38)],
    config: { startScore: 501, legs: 3, sets: 1, format: 'firstto', legsShown: 3, setsShown: 1, in: 'straight', out: 'double', doubleOut: true, entry: 'total', starter: 0 },
    unit: '', better: 'high', fmt: 0,
    measure: g => (g.finishedAt ? (g.result === 'won' ? 1 : 0) : null),
    label: g => (g.summary?.legs ? `${g.result === 'won' ? 'W' : 'V'} ${g.summary.legs.join('-')}` : null),
  },
  matchCold: {
    title: 'Koude start: 1 leg', icon: '🧊', short: '501 tegen bot ±38',
    how: 'Eén leg 501 meteen na het warmgooien, zoals je eerste leg op het toernooi. Let op je first 9.',
    kind: 'x01', players: () => [{ id: 'me', name: 'Ik', type: 'me' }, bot(38)],
    config: { startScore: 501, legs: 1, sets: 1, format: 'firstto', legsShown: 1, setsShown: 1, in: 'straight', out: 'double', doubleOut: true, entry: 'total', starter: 0 },
    unit: '', better: 'high', fmt: 0,
    measure: g => (g.finishedAt ? (g.result === 'won' ? 1 : 0) : null),
    label: g => (g.finishedAt ? (g.result === 'won' ? 'gewonnen' : 'verloren') : null),
  },
  tourneyWarm: {
    prior: () => null,
    title: 'Toernooi-inwerpen', icon: '🏆', short: '15 min vóór je eerste partij',
    how: '5 min rustig op de T20, 5 min op D16/D8/D20, 5 min een paar finishes van 40–60. Niet forceren. Tussen partijen door af en toe een paar pijlen.',
    kind: 'random_checkout', config: { ranges: ['40-60'], attempts: 5, visits: 1 }, unit: '% uit', better: 'high', fmt: 0,
    measure: g => (g.finishedAt ? pct(g.summary?.pct) : null),
  },
}

// ── Dagen ────────────────────────────────────────────────────────────────────
// Fases tellen terug vanaf de toernooidag, zodat het schema met elke datum werkt.
// t = dagen tot het toernooi.
const ROTA_BASE = [['d16route', 'rc2_60', 'score10'], ['score10', 'd16route', 'rc2_60'], ['d16route', 'rc2_40', 'score10'], ['dbl5', 'rc2_60', 'score10']]
const ROTA_BUILD = [['d16route', 'catch40', 'score10'], ['dbl5', 'rc41_80', 'rc2_40'], ['d16route', 'c121', 'score33'], ['dbl5', 'catch40', 'rc2_60']]
const ROTA_MATCH = [['matchCold', 'd16route', 'match'], ['matchCold', 'rc2_60', 'match']]

export const PHASES = {
  base: { name: 'Basis', tip: 'Dubbels en uitgooien, elke dag een beetje scoren. Rustig opbouwen, kwaliteit boven hoeveelheid.' },
  build: { name: 'Opbouw', tip: 'Meer finishes van 41–100 en langere sessies. Je meet nog steeds elke week je dubbels.' },
  match: { name: 'Wedstrijdvorm', tip: 'Speel zoals op het toernooi: first to 3, elke pijl telt. Speel ook tegen Tim als het kan.' },
  taper: { name: 'Fris worden', tip: 'Minder pijlen, zelfde routine. Je arm moet fris zijn op de toernooidag.' },
  event: { name: 'Toernooi', tip: 'Alleen inwerpen. Gooi zoals je getraind hebt: zelfde routine, single 20 als het scoren stroef gaat.' },
}

// De derde challenge van een basis- of opbouwdag is "flex": die kiest de trainer
// op basis van je zwakste punt (zie trainerFocus). Is hij al gespeeld, dan blijft
// hij wat hij was (played: key → id), zodat je resultaten bij de dag blijven horen.
export const FLEX = {
  doubles: { base: ['dbl5', 'd16route'], build: ['dbl5', 'd16route'] },
  finishing: { base: ['rc2_60', 'rc2_40'], build: ['rc41_80', 'catch40', 'rc2_60'] },
  scoring: { base: ['score10'], build: ['score33', 'score10'] },
  start: { base: ['matchCold'], build: ['matchCold'] },
}
const item = (day, i, id, key) => ({ key: key || `${day}:${i}:${id}`, id, ...CHALLENGES[id] })

export function dayPlan(day, event, { focus = [], played = {} } = {}) {
  const t = daysBetween(day, event)
  if (t < 0) return null
  let phase, items
  if (t === 0) { phase = 'event'; items = ['tourneyWarm'] }
  else if (t === 1) { phase = 'taper'; items = ['d16route', 'rc2_40'] }
  else if (t === 2) { phase = 'taper'; items = ['bobs', 'd16route', 'rc2_60'] }
  else if (t <= 6) { phase = 'match'; items = ROTA_MATCH[t % 2] }
  else if (t <= 13) { phase = 'build'; items = ROTA_BUILD[t % 4] }
  else { phase = 'base'; items = ROTA_BASE[t % 4] }
  if (phase === 'event') return { day, t, phase, items: items.map((id, i) => item(day, i, id)) }
  const list = ['warmup', ...items].map((id, i) => item(day, i, id))
  // Elke 7 dagen terug vanaf het toernooi: de vaste meting (Bob's 27).
  if (t > 2 && t % 7 === 2 && !items.includes('bobs')) list[3] = item(day, 3, 'bobs')
  else if (phase === 'base' || phase === 'build') {
    const key = `${day}:3:flex`
    let id = played[key]
    if (!id) {
      // Meestal je zwakste punt, elke derde dag het op één na zwakste.
      const area = focus.length ? focus[t % 3 === 0 && focus[1] ? 1 : 0] : null
      const taken = new Set(list.slice(0, 3).map(x => x.id))
      id = (area && FLEX[area]?.[phase]?.find(x => !taken.has(x))) || items[2]
    }
    list[3] = { ...item(day, 3, id, key), flex: true }
  }
  return { day, t, phase, items: list }
}

export function buildPlan(start, event, opts = {}) {
  const n = daysBetween(start, event)
  const days = Array.from({ length: Math.max(0, n + 1) }, (_, i) => dayPlan(addDays(start, i), event, opts))
  // Dag 1: nulmeting met Bob's 27, zodat je straks ziet hoeveel je bent vooruitgegaan.
  const first = days[0]
  if (first && first.phase !== 'event' && !first.items.some(i => i.id === 'bobs')) {
    days[0] = { ...first, items: [...first.items.slice(0, -1), item(first.day, first.items.length - 1, 'bobs')] }
  }
  return days
}

// Welke challenge-id's zijn per flex-plek al gespeeld (uit je spellen).
export function playedFlex(games = []) {
  const out = {}
  for (const g of games) { const pl = g.config?.plan; if (pl?.item?.endsWith(':flex') && pl.id) out[pl.item] = pl.id }
  return out
}

// Standaard: vandaag tot 14 januari (dit jaar of volgend jaar).
export function defaultPlanSettings(now = new Date()) {
  const y = now.getMonth() === 0 && now.getDate() <= 14 ? now.getFullYear() : now.getFullYear() + 1
  return { start: dayKey(now), event: `${y}-01-14` }
}

// ── Spel starten vanuit het schema ──────────────────────────────────────────
export function challengeGame(item, day, prefs = {}) {
  const c = CHALLENGES[item.id]
  const players = c.players ? c.players() : [{ id: 'me', name: 'Ik', type: 'me' }]
  // Trainingen: standaard alle pijlen invullen. Score Training met voorspellen (of per dart),
  // uitgooien per dart, zodat je ziet waar je de dubbel mist.
  const CO = ['random_checkout', 'catch40', 'checkout121', 'checkout170']
  const entry = c.kind === 'x01' ? (prefs.entry || 'total')
    : c.kind === 'score_training' ? (prefs.scoreEntry || 'total')
      : CO.includes(c.kind) ? (prefs.coEntry || 'darts') : (c.config.entry || 'total')
  return newGame({ kind: c.kind, players, config: { starter: 0, ...c.config, entry, plan: { day, item: item.key, id: item.id } } })
}

// Handmatig afvinken (buiten de app gedaan): een klein 'plan_log'-spel zonder beurten.
export function logGame(item, day, value = null, note = '') {
  const g = newGame({ kind: 'plan_log', players: [{ id: 'me', name: 'Ik', type: 'me' }], config: { plan: { day, item: item.key, id: item.id }, value, note } })
  return { ...g, finishedAt: new Date().toISOString() }
}

// ── Voortgang uit je spellen ────────────────────────────────────────────────
const fmtVal = (c, v) => (v == null ? null : c.unit ? `${v.toFixed(c.fmt)} ${c.unit}` : String(v))
export function resultOf(c, g) {
  if (g.kind === 'plan_log') return { done: true, value: g.config?.value ?? null, label: g.config?.value != null ? fmtVal(c, Number(g.config.value)) : 'afgevinkt', manual: true }
  const v = c.measure(g)
  if (v == null) return { done: false, value: null, label: g.finishedAt ? null : 'bezig' }
  return { done: true, value: v, label: c.label ? c.label(g) : fmtVal(c, v) }
}

export function planProgress(plan, games = [], all = games, base = null) {
  const byItem = new Map()
  for (const g of games) {
    const k = g.config?.plan?.item
    if (!k) continue
    if (!byItem.has(k)) byItem.set(k, [])
    byItem.get(k).push(g)
  }
  const days = plan.map(d => {
    const items = d.items.map(it => {
      const gs = (byItem.get(it.key) || []).slice().sort((a, b) => (a.startedAt || '').localeCompare(b.startedAt || ''))
      const res = gs.map(g => ({ game: g, ...resultOf(it, g) }))
      const done = res.filter(r => r.done)
      const best = done.filter(r => r.value != null).sort((a, b) => (it.better === 'low' ? a.value - b.value : b.value - a.value))[0] || null
      // Doel op jouw niveau van vóór die dag (blijft dus staan als je beter wordt).
      const lvl = levelOf(it.id, all, d.day, base)
      const goal = lvl.goal
      const goalMet = goal != null && best?.value != null ? (it.better === 'low' ? best.value <= goal : best.value >= goal) : null
      const pr = best?.value != null && lvl.best != null && (it.better === 'low' ? best.value < lvl.best : best.value > lvl.best)
      return { ...it, tries: res, done: done.length > 0, best, last: done[done.length - 1] || null, level: lvl, goal, goalMet, pr, running: res.some(r => !r.done && !r.game.finishedAt) }
    })
    // Een gewone wedstrijd (bijv. tegen Tim) op die dag telt ook voor de wedstrijd-challenges.
    const free = all.filter(g => g.kind === 'x01' && g.mode !== 'solo' && !g.config?.plan && g.startedAt && dayKey(g.startedAt) === d.day)
      .sort((a, b) => a.startedAt.localeCompare(b.startedAt))
    const used = new Set()
    const long = g => Math.max(0, ...(g.summary?.legs || [])) >= 3
    for (const it of [...items].sort((a, b) => (a.id === 'match' ? -1 : b.id === 'match' ? 1 : 0))) {
      if (it.done || (it.id !== 'match' && it.id !== 'matchCold')) continue
      const g = free.find(x => !used.has(x.id) && x.finishedAt && (it.id !== 'match' || long(x)))
      if (!g) continue
      used.add(g.id)
      const label = `${g.result === 'won' ? 'W' : g.result === 'lost' ? 'V' : ''} ${(g.summary?.legs || []).join('-')}${g.opponentName ? ` vs ${g.opponentName}` : ''}`.trim()
      Object.assign(it, { done: true, viaMatch: true, best: { game: g, done: true, value: g.result === 'won' ? 1 : 0, label }, last: null })
    }
    const extra = all.filter(g => g.startedAt && dayKey(g.startedAt) === d.day && !g.config?.plan && g.kind !== 'plan_log' && !used.has(g.id))
    return { ...d, items, extra, done: items.every(i => i.done), count: items.filter(i => i.done).length }
  })
  // Reeks: aaneengesloten volledig gedane dagen tot en met vandaag (of gisteren als vandaag nog bezig is).
  const today = dayKey(new Date())
  let streak = 0
  for (let i = days.findIndex(d => d.day === today); i >= 0; i--) {
    if (days[i].done) streak++
    else if (days[i].day !== today) break
  }
  return { days, streak, doneDays: days.filter(d => d.done).length }
}

// Per challenge-soort alle uitkomsten op datum: voor de lijntjes "zo ga je vooruit".
export function challengeTrend(progress, id) {
  return progress.days.flatMap(d => d.items.filter(i => i.id === id && i.best?.value != null).map(i => ({ day: d.day, value: i.best.value })))
}

// ── Jouw niveau per challenge (uit al je spellen, ook buiten het schema) ────
const STEP = { 'gem.': 2, '% raak': 2, '% uit': 5, punten: 2, hoogste: 1 }
const median = xs => { const a = [...xs].sort((x, y) => x - y); const m = a.length >> 1; return a.length ? (a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2) : null }
const sameList = (a, b) => Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((x, i) => x === b[i])

export function matchesChallenge(id, g) {
  const c = CHALLENGES[id]
  if (!c || g.kind !== c.kind || !g.finishedAt) return false
  const cfg = g.config || {}
  if (c.same) return c.same(cfg)
  if (c.kind === 'doubles') return sameList(cfg.targets, c.config.customTargets)
  if (c.kind === 'random_checkout') return sameList(cfg.ranges, c.config.ranges) && (cfg.visits || 1) === c.config.visits
  if (c.kind === 'x01') return !!cfg.plan && cfg.plan.id === id
  return true
}

export function challengeHistory(id, games = [], before = null) {
  const c = CHALLENGES[id]
  return games
    .filter(g => matchesChallenge(id, g) && (!before || dayKey(g.startedAt) < before))
    .sort((a, b) => a.startedAt.localeCompare(b.startedAt))
    .map(g => ({ at: g.startedAt, day: dayKey(g.startedAt), value: g.kind === 'plan_log' ? null : c.measure(g) }))
    .filter(x => x.value != null)
}

// level = mediaan van je laatste 5; doel = net iets beter dan dat (haalbaar, maar je moet ervoor werken).
export function levelOf(id, games = [], before = null, base = null) {
  const c = CHALLENGES[id]
  const h = challengeHistory(id, games, before).map(x => x.value)
  if (!c || c.kind === 'x01') return { n: h.length, level: null, best: null, first: null, goal: null }
  const level = median(h.slice(-5))
  const best = h.length ? (c.better === 'low' ? Math.min(...h) : Math.max(...h)) : null
  const r = v => Number(v.toFixed(c.fmt))
  let goal = c.goal ?? null
  // Nog geen 3 keer gespeeld: inschatting uit je X01 (dubbel-% en first 9).
  const guess = h.length < 3 && base && c.prior ? c.prior(base) : null
  if (guess != null && Number.isFinite(guess)) {
    goal = c.better === 'low' ? Math.max(c.config.customTargets?.length || 1, Math.round(guess * 0.9)) : r(guess + (STEP[c.unit] ?? 1))
  }
  if (h.length >= 3) {
    goal = c.better === 'low' ? Math.max(c.config.customTargets?.length || 1, Math.round(level - Math.max(2, level * 0.1))) : r(level + (STEP[c.unit] ?? 1))
    if (c.unit?.startsWith('%')) goal = Math.min(goal, 100)
  }
  return { n: h.length, level, best, first: h[0] ?? null, goal, guess: guess != null && Number.isFinite(guess) ? r(guess) : null }
}

// ── Trainer: waar zit je grootste winst? ────────────────────────────────────
// Kijkt naar je X01 van de laatste 30 dagen (of alles als dat te weinig is) en je
// challenge-niveaus. Geeft de gebieden op volgorde (zwakste eerst) met uitleg.
export function trainerFocus(data) {
  const games = data?.games || []
  let x = buildStats(data, { kind: 'x01', period: '30' })
  if (!x.stats || (x.games?.length ?? 0) < 5) x = buildStats(data, { kind: 'x01' })
  const avg = x.stats?.avg3 ?? null, f9 = x.stats?.first9Avg ?? null, dbl = x.checkout?.dartPct ?? null
  const warm = levelOf('warmup', games).level, s10 = levelOf('score10', games).level
  const bobs = levelOf('bobs', games).level, fin = levelOf('rc2_60', games).level
  const dblRate = [dbl, bobs].filter(v => v != null)
  const dr = dblRate.length ? dblRate.reduce((a, b) => a + b, 0) / dblRate.length : null
  const clamp = v => Math.max(0, Math.min(1, v))
  const areas = []
  // Doel-waarden: wat je op jouw niveau (±35 gemiddeld) moet halen om legs dicht te maken.
  if (dr != null) areas.push({ area: 'doubles', w: clamp((14 - dr) / 14) * 1.2, label: 'Dubbels', why: `${dr.toFixed(1)}% van je pijlen op de dubbel is raak (doel 14%).` })
  if (fin != null) areas.push({ area: 'finishing', w: clamp((35 - fin) / 35), label: 'Uitgooien', why: `${fin.toFixed(0)}% van je finishes 2–60 gaat uit (doel 35%).` })
  else if (x.checkout?.turnPct != null) areas.push({ area: 'finishing', w: clamp((30 - x.checkout.turnPct) / 30) * 0.8, label: 'Uitgooien', why: `${x.checkout.turnPct.toFixed(0)}% van je beurten op een finish gaat uit (doel 30%).` })
  const sc = s10 ?? f9
  if (sc != null) areas.push({ area: 'scoring', w: clamp((50 - sc) / 50), label: 'Scoren', why: `${s10 != null ? 'Score Training' : 'First 9'}: ${sc.toFixed(1)} (doel 50).` })
  const cold = warm != null && s10 != null ? s10 - warm : f9 != null && avg != null ? (avg + 6) - f9 : null
  if (cold != null) areas.push({ area: 'start', w: clamp(cold / 10), label: 'Koude start', why: warm != null && s10 != null ? `Je warmgooien (${warm.toFixed(1)}) ligt ${cold.toFixed(1)} onder je Score Training (${s10.toFixed(1)}).` : `Je first 9 (${f9.toFixed(1)}) ligt maar ${(f9 - avg).toFixed(1)} boven je gemiddelde (${avg.toFixed(1)}).` })
  areas.sort((a, b) => b.w - a.w)
  return { areas, order: areas.filter(a => a.w > 0.05).map(a => a.area), x01: { avg, first9: f9, doublePct: dbl }, base: { p: dbl != null && dbl > 0 ? dbl / 100 : null, f9, avg } }
}

// Zinnen voor de trainerskaart: per challenge niveau, trend en wat je nu moet doen.
export function levelRows(data, plan, base = null) {
  const games = data?.games || []
  const ids = [...new Set(plan.flatMap(d => d.items.map(i => i.id)))].filter(id => CHALLENGES[id].kind !== 'x01' && id !== 'tourneyWarm')
  return ids.map(id => {
    const c = CHALLENGES[id], l = levelOf(id, games, null, base), h = challengeHistory(id, games)
    const start = plan[0] ? levelOf(id, games, plan[0].day) : null
    const fmt = v => (v == null ? '–' : v.toFixed(c.fmt))
    const delta = start?.level != null && l.level != null && l.n > start.n ? l.level - start.level : null
    const up = delta == null ? null : c.better === 'low' ? delta < 0 : delta > 0
    return { id, title: c.title, icon: c.icon, unit: c.unit, better: c.better, guess: l.guess == null ? null : fmt(l.guess), n: l.n, level: fmt(l.level), best: fmt(l.best), goal: l.goal == null ? '–' : fmt(l.goal), start: fmt(start?.level), delta, up, points: h.map(x => ({ at: x.day, y: x.value })) }
  })
}

// Ongeveer hoeveel minuten een challenge kost (voor de dagplanning).
export const MINUTES = { warmup: 4, score10: 6, score33: 18, d16route: 6, dbl5: 10, bobs: 8, rc2_60: 6, rc41_80: 8, rc2_40: 4, catch40: 20, c121: 15, match: 25, matchCold: 8, tourneyWarm: 15 }
export const dayMinutes = d => d.items.reduce((a, i) => a + (MINUTES[i.id] || 5), 0)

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
    title: 'Warmgooien', icon: '🔥', short: '21 pijlen op de 20',
    how: '7 rondes rustig op de T20. Elke pijl dezelfde routine: voeten, adem, richten, gooien, arm blijft wijzen.',
    kind: 'score_training', config: { rounds: 7 }, unit: 'gem.', better: 'high', fmt: 1,
    measure: g => g.summary?.avgMe ?? null,
  },
  score10: {
    title: '10 rondes zo hoog mogelijk', icon: '💯', short: '30 pijlen scoren',
    how: 'Score Training, 10 rondes. Gooit je eerste pijl de T20 dicht? Mik met de rest op het vrije stuk T20, niet links eromheen (de 12).',
    kind: 'score_training', config: { rounds: 10 }, unit: 'gem.', better: 'high', fmt: 1, goal: 50,
    measure: g => g.summary?.avgMe ?? null,
  },
  score33: {
    title: '100 pijlen scoren', icon: '💯', short: '33 rondes',
    how: 'Score Training, 33 rondes (≈100 pijlen). Lang volhouden: blijft je gemiddelde staan in de laatste rondes?',
    kind: 'score_training', config: { rounds: 33 }, unit: 'gem.', better: 'high', fmt: 1, goal: 48,
    measure: g => g.summary?.avgMe ?? null,
  },
  d16route: {
    title: 'D16-route', icon: '✌️', short: 'D16 → D8 → D4',
    how: 'Blijf op de dubbel tot je hem raakt: D16, dan D8, dan D4. Dat is precies je route als je D16 mist. Zo weinig mogelijk pijlen.',
    kind: 'doubles', config: { customTargets: [16, 8, 4] }, unit: 'pijlen', better: 'low', fmt: 0, goal: 30,
    measure: g => (g.finishedAt ? g.summary?.dartsMe ?? null : null),
  },
  dbl5: {
    title: 'Wedstrijddubbels', icon: '✌️', short: 'D20 · D16 · D10 · D8 · D4',
    how: 'De dubbels waar je in een wedstrijd het vaakst op staat. Blijf op elke dubbel tot hij raak is.',
    kind: 'doubles', config: { customTargets: [20, 16, 10, 8, 4] }, unit: 'pijlen', better: 'low', fmt: 0, goal: 50,
    measure: g => (g.finishedAt ? g.summary?.dartsMe ?? null : null),
  },
  bobs: {
    title: "Bob's 27 (meting)", icon: '📏', short: 'alle dubbels, doorspelen',
    how: "Je wekelijkse meting: Bob's 27 met doorspelen. Telt: welk deel van je pijlen de dubbel raakt.",
    kind: 'bobs27', config: { playOn: true }, unit: '% raak', better: 'high', fmt: 1, goal: 12,
    measure: g => (g.finishedAt && g.summary?.rounds ? pct(g.summary.hits / (g.summary.rounds * 3)) : null),
  },
  rc2_60: {
    title: 'Uitgooien 2–60', icon: '🎲', short: '15 finishes, 3 pijlen elk',
    how: 'Random Checkout 2–60. Eerst kijken: welke single zet je op D16 of D8? Oneven rest = nooit naar D1/D2.',
    kind: 'random_checkout', config: { ranges: ['2-60'], attempts: 15, visits: 1 }, unit: '% uit', better: 'high', fmt: 0, goal: 20,
    measure: g => (g.finishedAt ? pct(g.summary?.pct) : null),
  },
  rc41_80: {
    title: 'Uitgooien 41–80', icon: '🎲', short: '10 finishes, 6 pijlen elk',
    how: 'Random Checkout 41–80, 2 beurten per finish. Eerst een single, dan de dubbel (bijv. 52 = 20 · D16, 70 = T10 · D20).',
    kind: 'random_checkout', config: { ranges: ['41-80'], attempts: 10, visits: 2 }, unit: '% uit', better: 'high', fmt: 0, goal: 30,
    measure: g => (g.finishedAt ? pct(g.summary?.pct) : null),
  },
  rc2_40: {
    title: 'Laatste pijlen 2–40', icon: '🎯', short: '10 finishes, 3 pijlen elk',
    how: 'Random Checkout 2–40. Elke pijl telt: rustig, zelfde worp, niet bijsturen na een misser.',
    kind: 'random_checkout', config: { ranges: ['2-40'], attempts: 10, visits: 1 }, unit: '% uit', better: 'high', fmt: 0, goal: 30,
    measure: g => (g.finishedAt ? pct(g.summary?.pct) : null),
  },
  catch40: {
    title: 'Catch 40', icon: '🎣', short: '61–100 in 6 pijlen',
    how: 'Alle finishes van 61 t/m 100, 6 pijlen per finish. Binnen 3 pijlen = 3 punten, 4–6 = 2.',
    kind: 'catch40', config: {}, unit: 'punten', better: 'high', fmt: 0, goal: 25,
    measure: g => (g.finishedAt ? g.summary?.points ?? null : null),
  },
  c121: {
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

export function dayPlan(day, event) {
  const t = daysBetween(day, event)
  if (t < 0) return null
  let phase, items
  if (t === 0) { phase = 'event'; items = ['tourneyWarm'] }
  else if (t === 1) { phase = 'taper'; items = ['d16route', 'rc2_40'] }
  else if (t === 2) { phase = 'taper'; items = ['bobs', 'd16route', 'rc2_60'] }
  else if (t <= 6) { phase = 'match'; items = ROTA_MATCH[t % 2] }
  else if (t <= 13) { phase = 'build'; items = ROTA_BUILD[t % 4] }
  else { phase = 'base'; items = ROTA_BASE[t % 4] }
  // Elke 7 dagen terug vanaf het toernooi: de vaste meting (Bob's 27).
  if (t > 2 && t % 7 === 2 && !items.includes('bobs')) items = [items[0], items[1], 'bobs']
  const list = phase === 'event' ? items : ['warmup', ...items]
  return { day, t, phase, items: list.map((id, i) => ({ key: `${day}:${i}:${id}`, id, ...CHALLENGES[id] })) }
}

export function buildPlan(start, event) {
  const n = daysBetween(start, event)
  const days = Array.from({ length: Math.max(0, n + 1) }, (_, i) => dayPlan(addDays(start, i), event))
  // Dag 1: nulmeting met Bob's 27, zodat je straks ziet hoeveel je bent vooruitgegaan.
  const first = days[0]
  if (first && first.phase !== 'event' && !first.items.some(i => i.id === 'bobs')) {
    const ids = first.items.map(i => i.id)
    ids[ids.length - 1] = 'bobs'
    days[0] = { ...first, items: ids.map((id, i) => ({ key: `${first.day}:${i}:${id}`, id, ...CHALLENGES[id] })) }
  }
  return days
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
  const entry = c.kind === 'x01' || c.kind === 'score_training' ? (prefs.entry || c.config.entry || 'total') : (c.config.entry || 'total')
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

export function planProgress(plan, games = []) {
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
      const goalMet = it.goal != null && best?.value != null ? (it.better === 'low' ? best.value <= it.goal : best.value >= it.goal) : null
      return { ...it, tries: res, done: done.length > 0, best, last: done[done.length - 1] || null, goalMet, running: res.some(r => !r.done && !r.game.finishedAt) }
    })
    return { ...d, items, done: items.every(i => i.done), count: items.filter(i => i.done).length }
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

// Compacte samenvatting van je spel voor de AI-coach. Geen naam, e-mail of
// account: alleen cijfers, datums, soorten spellen en je eigen notities.
import { x01Summary, notesOf } from './coach.js'
import { sessionFlow, doubleMisses } from './flow.js'
import { scoringBreakdown } from './estimate.js'
import { dayKey, addDays } from './plan.js'
import { isMissBust } from './darts/stats.js'

const r1 = x => (x == null || Number.isNaN(x) ? null : Math.round(x * 10) / 10)

function gameRow(g, turns) {
  const mine = turns.filter(t => t.gameId === g.id && t.side === 'me')
  const row = { dag: dayKey(g.startedAt), tijd: (g.startedAt || '').slice(11, 16), soort: g.kind, klaar: !!g.finishedAt, uitslag: g.result || null }
  if (g.config?.plan?.id) row.schema = g.config.plan.id
  if (g.config?.setup) row.setup = g.config.setup
  if (g.kind === 'x01') {
    const s = x01Summary([g], turns)
    if (s) Object.assign(row, { start: g.config?.startScore, tegen: g.opponentName ? 'tegenstander' : g.botLevel ? `bot ${g.botLevel}` : 'solo', gem: s.avg3, first9: s.first9, dubbelPijlen: s.doubleDarts, dubbelRaak: s.doubleHits, busts: s.busts, misAlsBust: mine.filter(isMissBust).length, onder30: s.low, scoorbeurten: s.scoringTurns, '100+': s.s100 })
    // Verloop van de uitgooi: rest en score per beurt onder de 100.
    const fin = mine.filter(t => t.remainingBefore != null && t.remainingBefore <= 100).slice(0, 60)
    if (fin.length) row.uitgooiBeurten = fin.map(t => `${t.remainingBefore}:${t.isBust ? 'B' : t.score}${t.isCheckout ? '✓' : ''}`).join(' ')
  } else if (g.kind === 'score_training') {
    const pts = mine.reduce((a, t) => a + t.score, 0), d = mine.reduce((a, t) => a + t.dartsThrown, 0)
    row.gem = d ? r1((pts / d) * 3) : null
    row.beurten = mine.map(t => t.score).join(' ')
  } else {
    const s = g.summary || {}
    for (const k of ['pct', 'hitPct', 'successes', 'attempts', 'points', 'avgDarts', 'highest', 'dartsMe', 'score', 'rounds']) if (s[k] != null) row[k] = typeof s[k] === 'number' ? r1(s[k] < 1 && s[k] > 0 && /pct/i.test(k) ? s[k] * 100 : s[k]) : s[k]
    const ds = mine.flatMap(t => (t.darts || []).map(x => (x.m === 0 ? 'mis' : `${['', 'S', 'D', 'T'][x.m]}${x.n}`)))
    if (ds.length && ds.length <= 150) row.pijlen = ds.join(' ')
  }
  return row
}

export function aiContext(data, prefs = {}, today = dayKey(new Date())) {
  const games = (data?.games || []).filter(g => g.kind !== 'plan_log')
  const turns = data?.turns || []
  const from14 = addDays(today, -13), from60 = addDays(today, -59)
  const recent = games.filter(g => dayKey(g.startedAt) >= from14).sort((a, b) => (a.startedAt || '').localeCompare(b.startedAt || ''))
  const older = games.filter(g => dayKey(g.startedAt) < from14 && dayKey(g.startedAt) >= from60)
  const flow = sessionFlow(data)
  const scoreTurns = turns.filter(t => t.side === 'me' && games.some(g => g.id === t.gameId && g.kind === 'score_training'))
  return {
    vandaag: today,
    toernooi: prefs.plan?.event || null,
    favorieteDubbel: prefs.favDouble || 16,
    huidigeSetup: prefs.setup || null,
    afspraak: 'Bust bij totaalinvoer op rest ≤ 50 betekent: drie pijlen mis (zo vult de speler het in). Telt als mis, niet als echte bust.',
    x01: {
      laatste14dagen: x01Summary(recent, turns),
      dag15tot60: x01Summary(older, turns),
      alles: x01Summary(games, turns),
    },
    verloopInSessie: { oordeel: flow.verdict.text, scorenPerBlok10: flow.scoring.blocks, dubbelsPerBlok15: flow.doubles.blocks, langeSessies: flow.scoring.perGame.slice(-10) },
    dubbelMissers: doubleMisses(data).slice(0, 6).map(o => ({ dubbel: o.target, pijlen: o.n, raakPct: o.pct, binnen: o.inside, buiten: o.outside, naast: o.nbList, hoofdmisser: o.main })),
    scoreTrainingPijlen: scoringBreakdown(scoreTurns),
    spellenLaatste14dagen: recent.map(g => gameRow(g, turns)),
    notities: notesOf(data?.games || []).slice(-10).map(n => ({ dag: n.config?.plan?.day, gevoel: n.config?.feel, notitie: n.config?.note })),
  }
}

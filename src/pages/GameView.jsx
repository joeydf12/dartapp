// Eén potje terugkijken (#/history/<id>):
//  • Terugkijken: beurt voor beurt, met de darts als stippen op het bord
//  • Bord: heatmap / alle stippen, tik een vak → in welke beurten je daar zat
//  • Cijfers: alle statistieken, per leg, en het verloop van je scores
//  • Beurten: ronde voor ronde naast elkaar
import React, { useEffect, useMemo, useState } from 'react'
import { KINDS, playersOf } from '../lib/model.js'
import { useData } from '../lib/data.js'
import { Screen, Card, Chips, Tabs, dateNl, timeNl, go } from '../components/ui.jsx'
import Dartboard from '../components/Dartboard.jsx'
import GameStats from '../components/GameStats.jsx'
import DartAnalysis from '../components/DartAnalysis.jsx'
import { LineChart } from '../components/charts.jsx'
import { gameStats, outModeOf, dartBreakdown, dartName } from '../lib/statsAgg.js'
import { playerIdx, replayFrames, legSummary, segmentTable, turnsWithSegment, scoreRecipes } from '../lib/replay.js'
import ScoreRecipes from '../components/ScoreRecipes.jsx'

export const PLAYER_COLORS = ['#facc15', '#38bdf8', '#f472b6', '#a3e635', '#fb923c', '#c084fc']
const f1 = v => (v == null ? '–' : v.toFixed(1))
const segKey = d => (d.m === 0 ? 'mis' : `${d.m}-${d.n}`)
const dartCls = d => `ts ${d.doubleHit ? 'out' : d.doubleTarget != null ? 'dbl-try' : d.m === 3 ? 'high' : ''}`
const toMarks = (darts, color, extra = {}) => (darts || []).map((d, i) => ({ m: d.m, n: d.n, aim: d.doubleTarget ?? undefined, label: i + 1, color, ...extra }))

export default function GameView({ id, user }) {
  const { data, err, reload } = useData()
  const g = data?.games.find(x => x.id === id)
  const turns = useMemo(() => (data?.turns || []).filter(t => t.gameId === id).sort((a, b) => a.seq - b.seq), [data, id])
  const [tab, setTab] = useState('replay')

  if (!data) return <Screen title="Potje" back="/history">{err ? <div className="err">{err} <button className="btn ghost small" onClick={reload}>Opnieuw</button></div> : <div className="skeleton" aria-label="Laden" />}</Screen>
  if (!g) return <Screen title="Potje" back="/history"><Card><div className="empty">Dit potje bestaat niet (meer).<button className="btn ghost small" onClick={() => go('/history')}>Naar geschiedenis</button></div></Card></Screen>

  const players = playersOf(g)
  const names = players.map(p => (p.type === 'me' ? user?.displayName || 'Ik' : p.name))
  const meIdx = Math.max(0, players.findIndex(p => p.type === 'me'))
  const hasDarts = turns.some(t => t.darts?.length)
  const tabs = [
    { value: 'replay', label: 'Terugkijken' },
    ...(hasDarts ? [{ value: 'board', label: 'Bord' }] : []),
    { value: 'stats', label: 'Cijfers' },
    { value: 'turns', label: 'Beurten' },
  ]
  const result = !g.finishedAt ? 'bezig' : g.result === 'won' ? 'gewonnen' : g.result === 'lost' ? 'verloren' : g.result === 'draw' ? 'gelijk' : 'klaar'

  return (
    <Screen title={`${KINDS[g.kind]?.icon || ''} ${KINDS[g.kind]?.short || g.kind}`} back="/history">
      <div className="gv-head">
        <span className="muted small">{dateNl(g.startedAt)} {timeNl(g.startedAt)}{g.opponentName ? ` · vs ${g.opponentName}` : ''}</span>
        <span className={`tag ${g.result === 'won' ? 'won' : g.result === 'lost' ? 'lost' : ''}`}>{result}</span>
      </div>
      {!turns.length ? <Card><div className="empty">Geen beurten opgeslagen.</div></Card> : <>
        <Tabs tabs={tabs} value={tab} onChange={setTab} />
        {!hasDarts && tab === 'replay' && <div className="muted small gv-note">In dit potje is per beurt alleen het totaal ingevoerd. Kies tijdens het spelen <b>per dart</b> of <b>bord</b> om je darts op het bord terug te zien.</div>}
        {tab === 'replay' && <Replay g={g} turns={turns} names={names} hasDarts={hasDarts} />}
        {tab === 'board' && <BoardTab turns={turns} names={names} meIdx={meIdx} />}
        {tab === 'stats' && <StatsTab g={g} turns={turns} names={names} meIdx={meIdx} />}
        {tab === 'turns' && <TurnsTab g={g} turns={turns} names={names} />}
      </>}
    </Screen>
  )
}

// ── Terugkijken: beurt voor beurt ───────────────────────────────────────────
function Replay({ g, turns, names, hasDarts }) {
  const n = names.length
  const x01 = g.kind === 'x01'
  const frames = useMemo(() => replayFrames(turns, n, x01 ? g.config?.startScore ?? null : null), [turns, n, x01, g])
  const [i, setI] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [trail, setTrail] = useState(true)
  const fr = frames[Math.min(i, frames.length - 1)]

  useEffect(() => {
    if (!playing) return
    if (i >= frames.length - 1) { setPlaying(false); return }
    const h = setTimeout(() => setI(x => x + 1), 1500)
    return () => clearTimeout(h)
  }, [playing, i, frames.length])

  const legStart = l => frames.findIndex(x => x.leg === l)
  const legs = [...new Set(frames.map(x => x.leg))]
  const li = legs.indexOf(fr.leg)
  const earlier = trail ? frames.slice(legStart(fr.leg), i).flatMap(x => toMarks(x.t.darts, PLAYER_COLORS[x.p % 6], { faded: true })) : []
  const marks = [...earlier, ...toMarks(fr.t.darts, PLAYER_COLORS[fr.p % 6])]
  const legTurns = frames.map((x, k) => ({ ...x, k })).filter(x => x.leg === fr.leg)
  const t = fr.t

  return (
    <Card className="replay">
      <div className="rp-score">
        {names.map((nm, p) => (
          <div key={p} className={`rp-player ${p === fr.p ? 'on' : ''}`} style={{ '--pc': PLAYER_COLORS[p % 6] }}>
            <span className="rp-dot" /><span className="rp-name">{nm}</span>
            {legs.length > 1 && <span className="muted small">legs {fr.legsWon[p]}</span>}
            {x01 && <b>{fr.rest[p] ?? '–'}</b>}
          </div>
        ))}
      </div>

      <div className="board-wrap rp-board"><Dartboard marks={marks} size={340} /></div>

      <div className="rp-caption" aria-live="polite">
        <div className="muted small">{legs.length > 1 ? `Leg ${fr.leg} · ` : ''}beurt {fr.legTurn}{x01 && t.remainingBefore != null ? ` · stond op ${t.remainingBefore}` : ''}</div>
        <div className="rp-turn">
          <span className="rp-dot" style={{ '--pc': PLAYER_COLORS[fr.p % 6] }} /><b>{names[fr.p]}</b>
          <span className="turn-darts">{t.darts?.length ? t.darts.map((d, k) => <span key={k} className={dartCls(d)}>{dartName(d)}</span>) : <span className="muted small">{hasDarts ? 'alleen totaal' : ''}</span>}</span>
          <b className={`rp-total ${t.isBust ? 'warn' : t.isCheckout ? 'good' : ''}`}>{t.isBust ? 'bust' : t.isCheckout ? `uit ${t.score}` : t.score}</b>
        </div>
      </div>

      <input type="range" className="rp-slider" min={0} max={frames.length - 1} value={i} onChange={e => { setPlaying(false); setI(Number(e.target.value)) }} aria-label="Beurt" />
      <div className="rp-controls">
        <button className="btn ghost" disabled={li <= 0 && i === legStart(fr.leg)} onClick={() => { setPlaying(false); setI(i > legStart(fr.leg) ? legStart(fr.leg) : legStart(legs[li - 1])) }} aria-label="Vorige leg">⏮</button>
        <button className="btn ghost" disabled={i === 0} onClick={() => { setPlaying(false); setI(i - 1) }} aria-label="Vorige beurt">◀</button>
        <button className="btn primary" onClick={() => { if (i >= frames.length - 1) setI(0); setPlaying(p => !p) }} aria-label={playing ? 'Pauze' : 'Afspelen'}>{playing ? '⏸' : '▶'}</button>
        <button className="btn ghost" disabled={i >= frames.length - 1} onClick={() => { setPlaying(false); setI(i + 1) }} aria-label="Volgende beurt">▶</button>
        <button className="btn ghost" disabled={li >= legs.length - 1} onClick={() => { setPlaying(false); setI(legStart(legs[li + 1])) }} aria-label="Volgende leg">⏭</button>
      </div>
      {hasDarts && <label className="rp-trail small"><input type="checkbox" checked={trail} onChange={e => setTrail(e.target.checked)} /> Eerdere darts van deze leg vaag tonen</label>}

      <div className="gs-sub">{legs.length > 1 ? `Leg ${fr.leg}` : 'Alle beurten'} · tik om erheen te gaan</div>
      <div className="turn-list">
        {legTurns.map(x => (
          <button key={x.k} className={`turn-line pick ${x.k === i ? 'on' : ''}`} onClick={() => { setPlaying(false); setI(x.k) }}>
            <span className="small"><span className="rp-dot" style={{ '--pc': PLAYER_COLORS[x.p % 6] }} /> {x01 ? x.t.remainingBefore ?? '' : x.legTurn}</span>
            <span className="turn-darts">{x.t.darts?.length ? x.t.darts.map((d, k) => <span key={k} className={dartCls(d)}>{dartName(d)}</span>) : <span className="muted small">totaal</span>}</span>
            <b className={x.t.isBust ? 'warn' : x.t.isCheckout ? 'good' : ''}>{x.t.isBust ? 'bust' : x.t.score}</b>
          </button>
        ))}
      </div>
    </Card>
  )
}

// ── Bord: waar landden de darts in dit potje ────────────────────────────────
function BoardTab({ turns, names, meIdx }) {
  const withDarts = names.map((_, i) => turns.some(t => playerIdx(t) === i && t.darts?.length))
  const [p, setP] = useState(withDarts[meIdx] ? meIdx : Math.max(0, withDarts.findIndex(Boolean)))
  const legs = [...new Set(turns.map(t => t.legNumber))].sort((a, b) => a - b)
  const [leg, setLeg] = useState('all')
  const [view, setView] = useState('heat')
  const [sel, setSel] = useState(null)
  const own = useMemo(() => turns.filter(t => playerIdx(t) === p && (leg === 'all' || t.legNumber === leg)), [turns, p, leg])
  const a = useMemo(() => dartBreakdown(own), [own])
  const seg = useMemo(() => segmentTable(own), [own])
  const selTurns = sel ? turnsWithSegment(own, sel) : []
  const selName = sel && seg?.top.find(s => s.key === sel)?.name
  const color = PLAYER_COLORS[p % 6]
  const pOpts = names.map((nm, i) => ({ value: i, label: nm })).filter((_, i) => withDarts[i])
  const pick = ({ m, n }) => { const k = m === 0 ? 'mis' : `${m}-${n}`; setSel(s => (s === k ? null : k)) }

  return (
    <>
      <Card>
        {pOpts.length > 1 && <Chips small value={p} onChange={v => { setP(v); setSel(null) }} options={pOpts} label="Speler" />}
        {legs.length > 1 && <Chips small value={leg} onChange={v => { setLeg(v); setSel(null) }} options={[{ value: 'all', label: 'Hele potje' }, ...legs.map(l => ({ value: l, label: `Leg ${l}` }))]} label="Leg" />}
        <div className="seg-toggle" style={{ margin: '6px 0' }}>
          <button className={view === 'heat' ? 'on' : ''} onClick={() => setView('heat')}>Heatmap</button>
          <button className={view === 'dots' ? 'on' : ''} onClick={() => setView('dots')}>Elke dart</button>
        </div>
        {!a ? <div className="muted small">Geen losse darts voor deze keuze.</div> : <>
          <div className="board-wrap">
            {view === 'heat'
              ? <Dartboard counts={a.counts} selected={sel === 'mis' ? null : sel} onHit={pick} size={340} />
              : <Dartboard marks={own.flatMap(t => toMarks(t.darts, color, { label: null }))} selected={sel === 'mis' ? null : sel} size={340} />}
          </div>
          <div className="muted small center">{view === 'heat' ? 'Lichter = vaker geraakt · tik een vak om die beurten te zien' : `${a.total} darts als stip in het vak waar ze landden`}</div>
          {sel && (
            <div className="sel-box">
              <div className="gs-sub">{selName || sel} · {selTurns.length} beurt{selTurns.length === 1 ? '' : 'en'} <button className="btn ghost small" onClick={() => setSel(null)}>✕</button></div>
              <div className="turn-list">
                {selTurns.map(t => (
                  <div key={t.seq} className="turn-line">
                    <span className="muted small">{legs.length > 1 ? `L${t.legNumber} · ` : ''}{t.remainingBefore ?? ''}</span>
                    <span className="turn-darts">{t.darts.map((d, k) => <span key={k} className={`${dartCls(d)} ${segKey(d) === sel ? 'sel' : ''}`}>{dartName(d)}</span>)}</span>
                    <b className={t.isBust ? 'warn' : t.isCheckout ? 'good' : ''}>{t.isBust ? 'bust' : t.score}</b>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>}
      </Card>

      {seg && (
        <Card title="Meest geraakt">
          <div className="seg-top">
            {seg.top.slice(0, 12).map(s => (
              <button key={s.key} className={`seg-chip ${sel === s.key ? 'on' : ''}`} onClick={() => setSel(x => (x === s.key ? null : s.key))}>
                <b>{s.name}</b><span>{s.count}×</span><small>{Math.round((s.count / seg.total) * 100)}%</small>
              </button>
            ))}
          </div>
          <div className="gs-sub">Per nummer (single / dubbel / treble)</div>
          <div className="table-scroll">
            <table className="vs num-table">
              <thead><tr><th>Nr</th><th>S</th><th>D</th><th>T</th><th>Totaal</th><th>Punten</th></tr></thead>
              <tbody>{seg.numbers.map(o => (
                <tr key={o.n}><th>{o.n === 25 ? 'Bull' : o.n}</th><td>{o.s || ''}</td><td>{o.d || ''}</td><td className={o.t ? 'better' : ''}>{o.t || ''}</td><td>{o.total}</td><td>{o.points}</td></tr>
              ))}</tbody>
            </table>
          </div>
        </Card>
      )}

      {a && <Card title="Analyse"><DartAnalysis a={a} compact noBoard /></Card>}
    </>
  )
}

// ── Cijfers ─────────────────────────────────────────────────────────────────
function StatsTab({ g, turns, names, meIdx }) {
  const n = names.length
  const x01 = g.kind === 'x01'
  const st = useMemo(() => (x01 ? names.map((_, i) => gameStats(turns.filter(t => playerIdx(t) === i), outModeOf(g))) : null), [turns, g])
  const legs = useMemo(() => legSummary(turns, n), [turns, n])
  const [p, setP] = useState(meIdx)
  const own = turns.filter(t => playerIdx(t) === p)
  const points = own.map((t, k) => ({ y: t.isBust ? 0 : t.score, label: `${legs.length > 1 ? `leg ${t.legNumber} · ` : ''}beurt ${k + 1}${t.isBust ? ' · bust' : ''}` }))
  const mine = turns.filter(t => playerIdx(t) === meIdx)
  const items = [['beurten', mine.length], ['darts', mine.reduce((a, t) => a + t.dartsThrown, 0)], ['punten', mine.reduce((a, t) => a + t.score, 0)], ['hoogste', Math.max(0, ...mine.map(t => (t.isBust ? 0 : t.score))) || '–']]
  const avg = own.length ? own.reduce((a, t) => a + (t.isBust ? 0 : t.score), 0) / own.length : null
  const recipes = useMemo(() => scoreRecipes(turns.filter(t => playerIdx(t) === p)), [turns, p])

  return (
    <>
      <Card title="Statistieken">
        {x01 ? <GameStats st={st} names={names} /> : <div className="detail">{items.map(([k, v]) => <div key={k}><b>{v}</b><span>{k}</span></div>)}</div>}
      </Card>
      {x01 && legs.length > 0 && (
        <Card title="Per leg">
          <div className="table-scroll">
            <table className="vs leg-table">
              <thead><tr><th>Leg</th>{n > 1 && <th>Winnaar</th>}<th>Darts</th><th>Gem.</th><th>First 9</th><th>Hoogste</th><th>Uit</th></tr></thead>
              <tbody>{legs.map(l => {
                const s = l.per[p] || l.per.find(Boolean)
                return (
                  <tr key={l.leg}>
                    <th>{l.leg}</th>
                    {n > 1 && <td>{l.winner == null ? '–' : <span className="rp-who"><span className="rp-dot" style={{ '--pc': PLAYER_COLORS[l.winner % 6] }} />{names[l.winner]}</span>}</td>}
                    <td>{s?.darts ?? '–'}</td><td>{f1(s?.avg)}</td><td>{f1(s?.first9)}</td><td>{s?.high || '–'}</td>
                    <td className={s?.out ? 'better' : ''}>{s?.out ?? '–'}</td>
                  </tr>
                )
              })}</tbody>
            </table>
          </div>
          {n > 1 && <div className="muted small" style={{ marginTop: 6 }}>Cijfers van {names[p]}.</div>}
        </Card>
      )}
      {own.length > 1 && (
        <Card title={`Score per beurt${n > 1 ? ` · ${names[p]}` : ''}`}>
          {n > 1 && <Chips small value={p} onChange={setP} options={names.map((nm, i) => ({ value: i, label: nm }))} label="Speler" />}
          <LineChart points={points} label="Score per beurt" digits={0} refLine={avg} refLabel="gemiddeld per beurt" />
        </Card>
      )}
      {recipes && (
        <Card title={`Hoe gooide je je scores${n > 1 ? ` · ${names[p]}` : ''}`}>
          {n > 1 && <Chips small value={p} onChange={setP} options={names.map((nm, i) => ({ value: i, label: nm }))} label="Speler" />}
          <ScoreRecipes key={p} r={recipes} />
        </Card>
      )}
    </>
  )
}

// ── Beurten: ronde voor ronde ───────────────────────────────────────────────
function TurnsTab({ g, turns, names }) {
  const legs = [...new Set(turns.map(t => t.legNumber))].sort((a, b) => a - b)
  return <Card>{legs.map(l => <LegReview key={l} leg={l} turns={turns.filter(t => t.legNumber === l)} names={names} showLeg={legs.length > 1 || g.kind === 'x01'} />)}</Card>
}

function LegReview({ leg, turns, names, showLeg }) {
  const n = names.length
  const rounds = []
  for (const t of turns) {
    const p = playerIdx(t)
    let r = rounds.find(x => !x[p])
    if (!r) { r = Array(n).fill(null); rounds.push(r) }
    r[p] = t
  }
  const winner = turns.find(t => t.isCheckout)
  return (
    <div className="review">
      {showLeg && <div className="review-head">Leg {leg}{winner ? ` · ${names[playerIdx(winner)]} uit met ${winner.score}` : ''}</div>}
      <div className="table-scroll">
        <table className="vs review-table">
          <thead><tr><th>#</th>{names.map((nm, i) => <th key={i}>{nm}</th>)}</tr></thead>
          <tbody>{rounds.map((r, i) => (
            <tr key={i}><th>{i + 1}</th>{r.map((t, p) => <td key={p}>{t ? <><b className={t.isBust ? 'warn' : t.isCheckout ? 'good' : ''}>{t.isBust ? 'bust' : t.score}</b>{t.remainingAfter != null && <span className="muted small"> {t.remainingAfter}</span>}{t.darts?.length ? <span className="rv-darts">{t.darts.map(dartName).join(' ')}</span> : null}</> : ''}</td>)}</tr>
          ))}</tbody>
        </table>
      </div>
    </div>
  )
}

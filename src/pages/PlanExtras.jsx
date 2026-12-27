// Extra kaarten voor de Schematraining: dagrapport, week, notities, uitrusting, toernooidag.
import React, { useMemo, useState } from 'react'
import { Card, go } from '../components/ui.jsx'
import { loadPrefs, savePrefs, enqueue } from '../lib/store.js'
import { toPayload, setCurrentSetup, KINDS } from '../lib/model.js'
import { dayReport, baselineBefore, weekReport, setupStats, noteGame, notesOf, FEELS, CHECKLIST, ROUTINE } from '../lib/coach.js'

const f1 = v => (v == null ? '–' : Number(v).toFixed(1))
const diff = (a, b, better = 'high', unit = '') => {
  if (a == null || b == null) return null
  const d = a - b
  if (Math.abs(d) < 0.05) return <span className="muted"> (=)</span>
  const good = better === 'high' ? d > 0 : d < 0
  return <span className={good ? 'up' : 'down'}> ({d > 0 ? '+' : ''}{d.toFixed(1)}{unit})</span>
}

// ── Dagrapport ──────────────────────────────────────────────────────────────
export function DayReport({ data, day, extra = [] }) {
  const rep = useMemo(() => dayReport(data, day), [data, day])
  const base = useMemo(() => (rep ? baselineBefore(data, day) : null), [data, day, rep])
  if (!rep) return null
  const x = rep.x01, b = base?.x01
  const lines = []
  if (x) {
    if (b?.first9 != null && x.first9 != null && x.first9 < b.first9 - 5) lines.push('Je eerste beurten bleven duidelijk achter. Begin morgen met 2× warmgooien en neem je eerste pijl extra rustig.')
    if (x.busts >= 3) lines.push(`${x.busts} keer bust: kijk bij een kleine rest naar de route en de waarschuwing in beeld (welke buren bust zijn).`)
    if (x.scoringTurns && x.low / x.scoringTurns > 0.3) lines.push(`${x.low} van je ${x.scoringTurns} scoorbeurten onder de 30. Dat is spreiding: zelfde worp, arm blijft wijzen, niet bijsturen.`)
    if (x.doublePct != null && b?.doublePct != null && x.doublePct > b.doublePct + 3) lines.push('Op de dubbel ging het beter dan normaal 👍')
  }
  if (!rep.warmedUp && rep.matches.length) lines.push('Je speelde een wedstrijd zonder eerst warm te gooien.')
  return (
    <Card title="Dagrapport" right={<span className="muted small">{rep.darts} pijlen · {rep.games} spel{rep.games === 1 ? '' : 'len'}</span>}>
      {rep.matches.length > 0 && (
        <div className="small" style={{ marginBottom: 8 }}>
          {rep.matches.map(m => <div key={m.id}>⚔️ {m.opp || 'wedstrijd'}: {(m.legs || []).join('-')} {m.finished ? (m.result === 'won' ? '✅ gewonnen' : m.result === 'lost' ? '❌ verloren' : '') : '(niet afgemaakt)'}</div>)}
        </div>
      )}
      {x && (
        <table className="lvl-table">
          <thead><tr><th></th><th>vandaag</th><th>normaal*</th></tr></thead>
          <tbody>
            <tr><td>Gemiddelde</td><td>{f1(x.avg3)}{diff(x.avg3, b?.avg3)}</td><td>{f1(b?.avg3)}</td></tr>
            <tr><td>First 9</td><td>{f1(x.first9)}{diff(x.first9, b?.first9)}</td><td>{f1(b?.first9)}</td></tr>
            <tr><td>Dubbel-% (per pijl)</td><td>{x.doubleDarts ? `${f1(x.doublePct)}% (${x.doubleHits}/${x.doubleDarts})` : '–'}</td><td>{b?.doublePct != null ? `${f1(b.doublePct)}%` : '–'}</td></tr>
            <tr><td>100+ / bust</td><td>{x.s100} / {x.busts}</td><td></td></tr>
            <tr><td>Scoorbeurten &lt;30</td><td>{x.low} van {x.scoringTurns}</td><td></td></tr>
          </tbody>
        </table>
      )}
      {rep.training && <div className="small" style={{ marginTop: 8 }}>🎯 Dubbels in training: {rep.training.hits}/{rep.training.darts} = <b>{f1(rep.training.pct)}%</b>{base?.training ? <span className="muted"> (normaal {f1(base.training.pct)}%)</span> : null}</div>}
      {extra.length > 0 && <div className="muted small" style={{ marginTop: 8 }}>Ook gespeeld (buiten het schema): {extra.map(g => KINDS[g.kind]?.short || g.kind).join(', ')}</div>}
      {lines.length > 0 && <div style={{ marginTop: 8 }}>{lines.map((l, i) => <div key={i} className="small" style={{ marginBottom: 4 }}>• {l}</div>)}</div>}
      {x && <div className="muted small" style={{ marginTop: 6 }}>*normaal = je X01 van de 30 dagen ervoor.</div>}
    </Card>
  )
}

// ── Week ────────────────────────────────────────────────────────────────────
export function WeekReport({ data }) {
  const w = useMemo(() => weekReport(data), [data])
  const n = w.now, p = w.before
  if (!n.games && !p.games) return null
  const row = (label, a, b, better = 'high', unit = '') => <tr><td>{label}</td><td>{a == null ? '–' : `${f1(a)}${unit}`}{diff(a, b, better)}</td><td>{b == null ? '–' : `${f1(b)}${unit}`}</td></tr>
  return (
    <Card title="Deze week" right={<span className="muted small">laatste 7 dagen</span>}>
      <table className="lvl-table">
        <thead><tr><th></th><th>7 dagen</th><th>week ervoor</th></tr></thead>
        <tbody>
          <tr><td>Dagen gegooid</td><td>{n.days}/7</td><td>{p.days}/7</td></tr>
          <tr><td>Pijlen</td><td>{n.darts}</td><td>{p.darts}</td></tr>
          {row('Gemiddelde (X01)', n.x01?.avg3, p.x01?.avg3)}
          {row('First 9', n.x01?.first9, p.x01?.first9)}
          {row('Dubbel-% wedstrijd', n.x01?.doublePct, p.x01?.doublePct, 'high', '%')}
          {row('Dubbel-% training', n.training?.pct, p.training?.pct, 'high', '%')}
        </tbody>
      </table>
      {n.days < 5 && <div className="small" style={{ marginTop: 8 }}>💡 {n.days} van de 7 dagen gegooid. Elke dag 20 minuten werkt beter dan twee keer per week een uur.</div>}
    </Card>
  )
}

// ── Notitie + gevoel ────────────────────────────────────────────────────────
export function NoteBox({ day, games, onSaved }) {
  const notes = notesOf(games, day)
  const [feel, setFeel] = useState(null)
  const [text, setText] = useState('')
  const save = () => {
    if (!feel && !text.trim()) return
    const p = toPayload(noteGame(day, feel, text.trim()))
    enqueue(p.game, p.turns)
    onSaved?.(p.game); setFeel(null); setText('')
  }
  return (
    <div className="notebox">
      <div className="muted small" style={{ marginBottom: 6 }}>Hoe ging het? (gevoel, setup, wat viel op)</div>
      {notes.map(n => <div key={n.id} className="small" style={{ marginBottom: 4 }}>{FEELS.find(f => f.v === n.config.feel)?.icon || '📝'} {n.config.note || FEELS.find(f => f.v === n.config.feel)?.label}</div>)}
      <div className="chips small" role="group" aria-label="Gevoel">
        {FEELS.map(f => <button key={f.v} type="button" className={`chip ${feel === f.v ? 'on' : ''}`} aria-pressed={feel === f.v} onClick={() => setFeel(feel === f.v ? null : f.v)} title={f.label}>{f.icon}</button>)}
      </div>
      <div className="row" style={{ marginTop: 6 }}>
        <input type="text" value={text} onChange={e => setText(e.target.value)} placeholder="bijv. pijlen te vroeg los, lange shaft beter" />
        <button className="btn" onClick={save} disabled={!feel && !text.trim()}>Bewaar</button>
      </div>
    </div>
  )
}

// ── Uitrusting ──────────────────────────────────────────────────────────────
export function SetupPicker({ compact = false }) {
  const [p, setP] = useState(loadPrefs)
  const [text, setText] = useState('')
  const list = p.setups || []
  const choose = name => {
    const nm = (name || '').trim()
    const setups = nm ? [nm, ...list.filter(x => x !== nm)].slice(0, 8) : list
    savePrefs({ setup: nm || null, setups, setupSince: nm && nm !== p.setup ? new Date().toISOString() : p.setupSince })
    setCurrentSetup(nm || null); setP(loadPrefs()); setText('')
  }
  return (
    <div className="setup-picker">
      {!compact && <div className="muted small" style={{ marginBottom: 6 }}>Welke pijlen/shaft/flight gooi je nu? Elk nieuw spel onthoudt dat, zodat je setups eerlijk kunt vergelijken.</div>}
      <div className="small" style={{ marginBottom: 6 }}>Nu: <b>{p.setup || 'niet ingesteld'}</b></div>
      {list.length > 0 && (
        <div className="chips small" role="group" aria-label="Eerdere setups">
          {list.map(s => <button key={s} type="button" className={`chip ${p.setup === s ? 'on' : ''}`} aria-pressed={p.setup === s} onClick={() => choose(s)}>{s}</button>)}
          {p.setup && <button type="button" className="chip" onClick={() => choose('')}>geen</button>}
        </div>
      )}
      <div className="row" style={{ marginTop: 6 }}>
        <input type="text" value={text} onChange={e => setText(e.target.value)} placeholder="bijv. 22g, medium shaft, standaard flight" />
        <button className="btn" onClick={() => choose(text)} disabled={!text.trim()}>Gebruik</button>
      </div>
    </div>
  )
}

export function SetupCompare({ data }) {
  const rows = useMemo(() => setupStats(data), [data])
  const named = rows.filter(r => r.named)
  return (
    <Card title="Uitrusting">
      <SetupPicker />
      {named.length > 0 && (
        <table className="lvl-table" style={{ marginTop: 10 }}>
          <thead><tr><th></th><th>spellen</th><th>gem.</th><th>F9</th><th>dubbel</th><th>score tr.</th></tr></thead>
          <tbody>
            {rows.map(r => (
              <tr key={r.name}>
                <td>{r.name}</td><td>{r.games}</td><td>{f1(r.x01?.avg3)}</td><td>{f1(r.x01?.first9)}</td>
                <td>{r.training?.pct != null ? `${f1(r.training.pct)}%` : r.x01?.doublePct != null ? `${f1(r.x01.doublePct)}%` : '–'}</td>
                <td>{f1(r.scoreAvg)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {named.length > 0 && <div className="muted small" style={{ marginTop: 6 }}>Vergelijk pas na een paar dagen met een setup: één dag zegt weinig. Wissel liever niet meer vlak voor het toernooi.</div>}
    </Card>
  )
}

// ── Toernooidag ─────────────────────────────────────────────────────────────
export function TourneyCard({ day }) {
  const key = `check:${day}`
  const [done, setDone] = useState(() => loadPrefs()[key] || [])
  const toggle = id => { const next = done.includes(id) ? done.filter(x => x !== id) : [...done, id]; savePrefs({ [key]: next }); setDone(next) }
  return (
    <Card title="Toernooidag-checklist" className="highlight" right={<span className="muted small">{done.length}/{CHECKLIST.length}</span>}>
      {CHECKLIST.map(c => (
        <button key={c.id} type="button" className="check-row" onClick={() => toggle(c.id)} aria-pressed={done.includes(c.id)}>
          <span aria-hidden="true">{done.includes(c.id) ? '✅' : '⬜'}</span><span>{c.text}</span>
        </button>
      ))}
    </Card>
  )
}

export function RoutineCard() {
  return (
    <Card title="Jouw routine per pijl">
      <ol className="small" style={{ margin: 0, paddingLeft: 18 }}>{ROUTINE.map((r, i) => <li key={i} style={{ marginBottom: 4 }}>{r}</li>)}</ol>
      <button className="btn ghost small" style={{ marginTop: 8 }} onClick={() => go('/new')}>Oefenen in een spel ›</button>
    </Card>
  )
}

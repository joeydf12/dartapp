// "Hoe gooide je je scores": per score (bijv. 140) hoe vaak, met welke darts
// en in welk vak ze zaten, plus weetjes. r = scoreRecipes(...) uit lib/replay.js
import React, { useState } from 'react'
import { Stat, Chips } from './ui.jsx'
import { HBars } from './charts.jsx'

const pc = (a, b) => (b ? `${Math.round((a / b) * 100)}%` : '–')
const secLabel = s => (s === 'mis' ? 'mis' : s === 'bull' ? 'bull / 25' : `in de ${s}`)

export function ScoreFacts({ f }) {
  return (
    <div className="stats-grid">
      {f.favCombo?.n > 1 && <Stat label="je vaakste beurt" value={<span className="combo">{f.favCombo.combo}</span>} sub={`${f.favCombo.n}×`} />}
      {f.mostScore?.count > 1 && <Stat label="meest gegooide score" value={f.mostScore.score} sub={`${f.mostScore.count}×`} />}
      <Stat label="alle 3 in de 20" value={f.all20} sub={pc(f.all20, f.turns)} />
      <Stat label="2× of 3× T20" value={f.t20twice} sub={pc(f.t20twice, f.turns)} />
      <Stat label="klassieke 26 (20·1·5)" value={f.classic26} />
      <Stat label="1 én 5 in één beurt" value={f.wide} />
      <Stat label="3× hetzelfde vak" value={f.sameSeg} />
      <Stat label="beurten bekeken" value={f.turns} />
    </div>
  )
}

export default function ScoreRecipes({ r }) {
  const [all, setAll] = useState(false)
  const shown = r ? r.list.filter(o => all || o.score >= 60) : []
  const def = shown.find(o => o.score === 140) || [...shown].sort((a, b) => b.count - a.count)[0]
  const [pick, setPick] = useState(def?.score ?? null)
  if (!r) return <div className="muted small">Nog geen beurten van 3 losse darts. Kies bij een spel <b>per dart</b> of <b>bord</b> invoeren.</div>
  const o = r.list.find(x => x.score === pick) || def
  return (
    <div className="recipes">
      <ScoreFacts f={r.facts} />
      <div className="gs-sub">Hoe gooide je… · tik een score</div>
      <div className="score-pills">
        {shown.map(x => (
          <button key={x.score} className={`score-pill ${o?.score === x.score ? 'on' : ''} ${x.score >= 100 ? 'high' : ''}`} onClick={() => setPick(x.score)}>
            <b>{x.score}</b><span>{x.count}×</span>
          </button>
        ))}
        {!shown.length && <span className="muted small">Nog geen scores van 60+.</span>}
      </div>
      <Chips small value={all} onChange={setAll} options={[{ value: false, label: '60 en hoger' }, { value: true, label: 'Alle scores' }]} label="Welke scores" />
      {o && (
        <div className="recipe">
          <div className="recipe-head"><b>{o.score}</b> gegooid <b>{o.count}×</b></div>
          <div className="gs-sub">Met deze darts</div>
          <div className="combo-list">
            {o.combos.slice(0, 8).map(c => (
              <div key={c.combo} className="combo-row"><span className="turn-darts">{c.combo.split(' ').map((d, i) => <span key={i} className={`ts ${d.startsWith('T') ? 'high' : ''}`}>{d}</span>)}</span><b>{c.n}×</b></div>
            ))}
          </div>
          <div className="gs-sub">Waar zaten de darts</div>
          <HBars max={o.darts} rows={o.sectors.map(s => ({ label: secLabel(s.sector), value: s.n, text: `${s.n} · ${pc(s.n, o.darts)}` }))} />
        </div>
      )}
    </div>
  )
}

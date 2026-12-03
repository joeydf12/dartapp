// Waar gingen je darts heen: heatmap op het bord, scoren rond T20/T19,
// waar je dubbel-darts landden en de 1e/2e/3e dart. Gebruikt in de
// geschiedenis (één spel) en bij Statistieken → Per dart (alle spellen).
// a = dartBreakdown(...) uit lib/statsAgg.js
import React from 'react'
import Dartboard from './Dartboard.jsx'
import { Stat } from './ui.jsx'
import { HBars } from './charts.jsx'

const pc = (a, b) => (b ? `${Math.round((a / b) * 100)}%` : '–')
const dLabel = n => (Number(n) === 25 ? 'Bull' : `D${n}`)

export function AimArea({ x, total }) {
  if (!x.in && !x.left && !x.right) return null
  return (
    <div className="aim-area">
      <div className="aim-row">
        <span className="aim-side"><b>{x.left}</b><small>{x.nb[0]}</small></span>
        <span className="aim-mid"><b>{x.in}</b><small>in de {x.n} · {pc(x.in, total)}</small><em>T{x.n} {x.t}× · S{x.n} {x.s}×</em></span>
        <span className="aim-side"><b>{x.right}</b><small>{x.nb[1]}</small></span>
      </div>
    </div>
  )
}

export function DoubleAim({ aim, compact }) {
  if (!aim.attempted) return <div className="muted small">Geen darts op een dubbel gegooid.</div>
  const rows = [['Raak', aim.hit, 'good'], ['Binnen (single)', aim.inside], ['Buiten / mis', aim.outside], ['Ander nummer', aim.wide]]
  return (
    <>
      <HBars max={aim.attempted} rows={rows.map(([l, v]) => ({ label: l, value: v, text: `${v} · ${pc(v, aim.attempted)}` }))} />
      <div className="dbl-aim">
        {aim.list.slice(0, compact ? 8 : 21).map(o => (
          <div key={o.target} className="dbl-aim-row">
            <b className={o.hit ? 'good' : ''}>{dLabel(o.target)}</b>
            <span className="muted small">{o.hit}/{o.attempted}</span>
            <span className="small dbl-landed">{o.landed.length ? o.landed.map(([l, n]) => <span key={l} className="ts">{l}{n > 1 ? ` ${n}×` : ''}</span>) : <span className="muted">alles raak</span>}</span>
          </div>
        ))}
      </div>
    </>
  )
}

export default function DartAnalysis({ a, compact, noBoard }) {
  if (!a) return <div className="muted small">Geen losse darts bekend. Kies <b>per dart</b> of <b>bord</b> invoeren om te zien waar je darts landen.</div>
  const sc = a.scoring
  return (
    <div className="dart-analysis">
      {!noBoard && <>
      <div className="board-wrap"><Dartboard counts={a.counts} size={compact ? 280 : 340} /></div>
      <div className="muted small center">Lichter = vaker geraakt · tik/hover een vak voor het aantal</div>
      </>}
      <div className="stats-grid four" style={{ marginTop: 10 }}>
        <Stat label="darts" value={a.total} />
        <Stat label="mis" value={pc(a.miss, a.total)} sub={`${a.miss}×`} />
        <Stat label="treble" value={pc(a.trebles, a.total)} sub={`${a.trebles}×`} />
        <Stat label="bull / 25" value={`${a.bulls} / ${a.outerBulls}`} />
      </div>

      {sc.darts > 0 && (
        <>
          <div className="gs-sub">Scoren (rest boven 170) · {sc.darts} darts</div>
          <AimArea x={sc.a20} total={sc.darts} />
          {sc.a19.in + sc.a19.left + sc.a19.right >= Math.max(3, sc.darts * 0.15) && <AimArea x={sc.a19} total={sc.darts} />}
          <div className="detail" style={{ paddingBottom: 0 }}>
            {a.byPos.map(p => <div key={p.pos}><b>{p.avg == null ? '–' : p.avg.toFixed(1)}</b><span>{p.pos}e dart gem.</span></div>)}
          </div>
        </>
      )}

      {a.doubleAim.attempted > 0 && <>
      <div className="gs-sub">Op de dubbel: waar landden je darts · {a.doubleAim.hit}/{a.doubleAim.attempted} raak ({pc(a.doubleAim.hit, a.doubleAim.attempted)})</div>
      <DoubleAim aim={a.doubleAim} compact={compact} />
      <div className="muted small" style={{ marginTop: 6 }}>Binnen = single van hetzelfde nummer (te laag), buiten = naast het bord of mis, ander nummer = links/rechts weggetrokken.</div>
      </>}
    </div>
  )
}

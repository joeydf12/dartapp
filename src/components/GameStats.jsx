// Alle cijfers van één X01-spel: tijdens het spel (📊), op het eindscherm en in
// de geschiedenis. st = gameStats(...) per speler (zie lib/statsAgg.js).
import React from 'react'
import { bandLabel } from '../lib/darts/stats.js'

const f = (v, d = 1) => (v == null || Number.isNaN(v) ? '–' : typeof v === 'number' ? v.toFixed(d) : v)
const p0 = v => (v == null ? '–' : `${Math.round(v)}%`)
const dLabel = n => (n === 25 ? 'Bull' : `D${n}`)
export const MATCH_BANDS = [20, 40, 60, 80, 100, 140, 180]

// [label, waarde, vergelijkwaarde (hoger = beter) of null]
const ROWS = [
  ['Gemiddelde', s => f(s.avg3), s => s.avg3 ?? 0],
  ['First 9', s => f(s.first9Avg), s => s.first9Avg ?? 0],
  ['PPD', s => f(s.ppd, 2), s => s.ppd ?? 0],
  ['Uitgooi-% per kans', s => (s.outPct == null ? '–' : `${p0(s.outPct)} (${s.checkouts}/${s.chances})`), s => s.outPct ?? 0],
  ['Dubbel-% per dart', s => (s.dartPct == null ? '–' : `${p0(s.dartPct)} (${s.doublesHit}/${s.doublesAttempted})`), s => s.dartPct ?? 0],
  ['Beste leg', s => (s.bestLeg ? `${s.bestLeg} dts` : '–'), s => -(s.bestLeg ?? 999)],
  ['Gem. darts per leg', s => f(s.avgLeg, 1), s => -(s.avgLeg ?? 999)],
  ['Hoogste uitgooi', s => s.highestCheckout ?? '–', s => s.highestCheckout ?? 0],
  ['Hoogste beurt', s => s.highestTurn ?? '–', s => s.highestTurn ?? 0],
  ['Busts', s => s.busts, s => -s.busts],
  ['Darts', s => s.darts, null],
]

function Doubles({ s }) {
  if (!s.doubleList.length) return <span className="muted">–</span>
  return (
    <span className="dbl-list">
      {s.doubleList.map(d => (
        <span key={d.target} className={`dbl ${d.hit ? 'hit' : ''}`} title={`${dLabel(d.target)}: ${d.hit} raak van ${d.attempted}`}>
          {dLabel(d.target)} <b>{d.hit}/{d.attempted}</b>
        </span>
      ))}
    </span>
  )
}

export default function GameStats({ st, names, header }) {
  const list = st.filter(Boolean)
  if (!list.length) return <div className="muted small">Nog geen beurten.</div>
  if (st.length === 1) {
    const s = st[0]
    return (
      <div className="gstats">
        {header}
        <div className="detail">{ROWS.slice(0, 9).map(([k, v]) => <div key={k}><b>{v(s)}</b><span>{k.toLowerCase()}</span></div>)}</div>
        <div className="gs-sub">Hoe vaak minstens</div>
        <div className="bandrow">{MATCH_BANDS.map(b => <div key={b}><b>{s.bands[b]}</b><span>{bandLabel(b)}</span></div>)}</div>
        <div className="gs-sub">Dubbels (raak / gegooid) · {s.busts} bust{s.busts === 1 ? '' : 's'}</div>
        <Doubles s={s} />
      </div>
    )
  }
  const best = (cmp) => {
    const vals = st.map(s => (s ? cmp(s) : -Infinity))
    const top = Math.max(...vals)
    return vals.map(v => v === top && vals.filter(x => x === top).length === 1)
  }
  return (
    <div className="gstats">
      {header}
      <div className="table-scroll">
        <table className="vs">
          <thead><tr><th></th>{names.map((nm, i) => <th key={i}>{nm}</th>)}</tr></thead>
          <tbody>
            {ROWS.map(([k, v, cmp]) => {
              const b = cmp ? best(cmp) : []
              return <tr key={k}><th>{k}</th>{st.map((s, i) => <td key={i} className={b[i] ? 'better' : ''}>{s ? v(s) : '–'}</td>)}</tr>
            })}
            <tr className="sep"><th colSpan={names.length + 1}>Hoe vaak minstens</th></tr>
            {MATCH_BANDS.map(band => {
              const b = best(s => s.bands[band])
              return <tr key={band}><th>{bandLabel(band)}</th>{st.map((s, i) => <td key={i} className={b[i] ? 'better' : ''}>{s ? s.bands[band] : '–'}</td>)}</tr>
            })}
            <tr className="sep"><th colSpan={names.length + 1}>Dubbels (raak / gegooid)</th></tr>
            <tr><th></th>{st.map((s, i) => <td key={i} className="dbl-cell">{s ? <Doubles s={s} /> : '–'}</td>)}</tr>
          </tbody>
        </table>
      </div>
    </div>
  )
}

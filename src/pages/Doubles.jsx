// Dubbels (#/doubles): elke dubbel met pogingen en raak, uit wedstrijden én training.
import React, { useMemo, useState } from 'react'
import { useData } from '../lib/data.js'
import { doublesOverview, dLabel, MISS_KINDS } from '../lib/deepStats.js'
import { PERIODS, fmtPct, fmt } from '../lib/statsAgg.js'
import { Screen, Card, Stat, Chips, go } from '../components/ui.jsx'
import { DoubleBoard, HBars, LineChart } from '../components/charts.jsx'

const SOURCES = [{ value: 'all', label: 'Alles' }, { value: 'match', label: 'Wedstrijd (X01)' }, { value: 'training', label: 'Training' }]
const SORTS = [{ value: 'num', label: 'D1 → Bull' }, { value: 'attempted', label: 'Meeste pogingen' }, { value: 'pct', label: 'Beste %' }, { value: 'missed', label: 'Meeste gemist' }]
const MISS_TEXT = { binnen: 'binnen (single)', buiten: 'buiten de dubbel', naast: 'buurgetal', 'andere dubbel': 'andere dubbel', 'ver weg': 'ver weg' }

export default function Doubles() {
  const { data, err, loading, reload } = useData()
  const [source, setSource] = useState('all')
  const [period, setPeriod] = useState('all')
  const [sort, setSort] = useState('num')
  const [pick, setPick] = useState(null)
  const ov = useMemo(() => (data ? doublesOverview(data, { source, period }) : null), [data, source, period])

  const rows = useMemo(() => {
    if (!ov) return []
    const l = ov.list.filter(d => d.attempted > 0)
    if (sort === 'attempted') return [...l].sort((a, b) => b.attempted - a.attempted)
    if (sort === 'pct') return [...l].sort((a, b) => (b.pct ?? -1) - (a.pct ?? -1) || b.attempted - a.attempted)
    if (sort === 'missed') return [...l].sort((a, b) => b.missed - a.missed)
    return l
  }, [ov, sort])
  const sel = pick != null && ov ? ov.list.find(d => d.target === pick) : null

  return (
    <Screen title="Dubbels" back="/stats" nav right={<button className="btn ghost icon" onClick={reload} aria-label="Verversen" disabled={loading}>{loading ? '…' : '↻'}</button>}>
      {err && <div className={data ? 'banner' : 'err'}>{err}</div>}
      {!data && !err && <div className="skeleton" aria-label="Laden" />}
      {data && (
        <div className="filters">
          <Chips small label="Bron" value={source} onChange={setSource} options={SOURCES} />
          <Chips small label="Periode" value={period} onChange={setPeriod} options={PERIODS} />
        </div>
      )}
      {ov && ov.empty && (
        <Card><div className="empty">🎯<div>Nog geen pijlen op een dubbel met deze filters.</div>
          <button className="btn primary" style={{ marginTop: 12 }} onClick={() => go('/new')}>Train je dubbels</button></div></Card>
      )}
      {ov && !ov.empty && (
        <>
          <Card title="Totaal">
            <div className="stats-grid">
              <Stat accent label="raak" value={fmtPct(ov.totals.pct)} sub={`${ov.totals.hit} van ${ov.totals.attempted}`} />
              <Stat label="pijlen per raak" value={fmt(ov.totals.dartsPerHit, 1)} />
              <Stat label="dubbels ooit geraakt" value={`${ov.totals.different} / 21`} />
            </div>
            {source === 'all' && (ov.totals.match.attempted > 0 || ov.totals.training.attempted > 0) && (
              <div className="stats-grid two" style={{ marginTop: 10 }}>
                <Stat label="in wedstrijden" value={fmtPct(ov.totals.match.pct)} sub={`${ov.totals.match.hit}/${ov.totals.match.attempted}`} />
                <Stat label="in training" value={fmtPct(ov.totals.training.pct)} sub={`${ov.totals.training.hit}/${ov.totals.training.attempted}`} />
              </div>
            )}
            <div className="muted small" style={{ marginTop: 8 }}>
              Uit {[ov.sources.x01 && `${ov.sources.x01} X01-spellen`, ov.sources.bobs27 && `${ov.sources.bobs27}× Bob's 27`, ov.sources.doubles && `${ov.sources.doubles}× Doubles Training`, ov.sources.around_clock && `${ov.sources.around_clock}× Around the Clock (dubbels)`].filter(Boolean).join(', ')}.
            </div>
          </Card>

          {ov.tips.length > 0 && (
            <Card title="Wat je dubbels laten zien">
              {ov.tips.map((t, i) => <div key={i} className="tipline">{t}</div>)}
            </Card>
          )}

          <Card title="Dubbelkaart" right={<span className="muted small">tik voor details</span>}>
            <DoubleBoard doubles={Object.fromEntries(ov.list.filter(d => d.attempted).map(d => [d.target, d]))} onPick={setPick} />
            {sel && <DoubleDetail d={sel} />}
          </Card>

          {ov.ranked.length > 0 && (
            <Card title={`Sterkst en zwakst (min. ${ov.minAttempts} pijlen)`}>
              <div className="stats-grid two">
                <div>{ov.best.map(d => <div key={d.target} className="row between small"><b>{dLabel(d.target)}</b><span>{fmtPct(d.pct)} · {d.hit}/{d.attempted}</span></div>)}<div className="muted small">sterkst</div></div>
                <div>{ov.worst.map(d => <div key={d.target} className="row between small"><b>{dLabel(d.target)}</b><span>{fmtPct(d.pct)} · {d.hit}/{d.attempted}</span></div>)}<div className="muted small">zwakst</div></div>
              </div>
            </Card>
          )}

          <Card title="Alle dubbels: pogingen en raak">
            <Chips small value={sort} onChange={setSort} options={SORTS} />
            <table style={{ marginTop: 8 }}>
              <thead><tr><th>Dubbel</th><th className="n">Pijlen</th><th className="n">Raak</th><th className="n">%</th><th className="n">30 dgn</th></tr></thead>
              <tbody>
                {rows.map(d => (
                  <tr key={d.target} onClick={() => setPick(d.target)} style={{ cursor: 'pointer' }}>
                    <td><b>{dLabel(d.target)}</b></td>
                    <td className="n">{d.attempted}</td>
                    <td className="n">{d.hit}</td>
                    <td className="n">{fmtPct(d.pct)}</td>
                    <td className="n">{d.recent.attempted ? <>{fmtPct(d.recentPct)} <Trend now={d.recentPct} before={d.beforePct} /></> : '–'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="muted small" style={{ marginTop: 8 }}>"30 dgn" = je raak-% in de laatste 30 dagen, met een pijl als dat beter of slechter is dan daarvoor.</div>
          </Card>

          {ov.miss.sum > 0 && (
            <Card title="Hoe je de dubbel mist">
              <HBars max={100} rows={MISS_KINDS.filter(k => ov.miss.totals[k]).map(k => ({ label: MISS_TEXT[k], value: (ov.miss.totals[k] / ov.miss.sum) * 100, text: `${fmtPct((ov.miss.totals[k] / ov.miss.sum) * 100)} · ${ov.miss.totals[k]}×` }))} />
              <div className="muted small" style={{ marginTop: 8 }}>Alleen uit X01-beurten die je per pijl invoerde ({ov.miss.perDartTotal} pijlen op een dubbel).</div>
            </Card>
          )}

          {ov.byOrder[0].attempted > 0 && (
            <Card title="Eerste, tweede en derde poging">
              <HBars max={100} rows={ov.byOrder.filter(o => o.attempted).map((o, i) => ({ label: `${i + 1}e pijl`, value: o.pct ?? 0, text: `${fmtPct(o.pct)} · ${o.hit}/${o.attempted}` }))} />
              <div className="muted small" style={{ marginTop: 8 }}>Hoeveelste pijl op een dubbel binnen dezelfde beurt.</div>
            </Card>
          )}

          {ov.leaves.length > 0 && (
            <Card title="Welke dubbel laat je jezelf staan?">
              <table>
                <thead><tr><th>Rest</th><th className="n">Laten staan</th><th className="n">Uit in die beurt</th></tr></thead>
                <tbody>
                  {ov.leaves.slice(0, 10).map(d => (
                    <tr key={d.target}><td><b>{d.target === 25 ? 50 : d.target * 2}</b> <span className="muted small">({dLabel(d.target)})</span></td><td className="n">{d.leftOn}×</td><td className="n">{d.startVisits ? `${fmtPct(d.startPct)} · ${d.startOut}/${d.startVisits}` : '–'}</td></tr>
                  ))}
                </tbody>
              </table>
              <div className="muted small" style={{ marginTop: 8 }}>Een goede rest is er een die je vaak in één beurt uitgooit, en waarbij je na een misser in de single nog een dubbel overhoudt (32, 40, 16).</div>
            </Card>
          )}

          {ov.weeks.length >= 2 && (
            <Card title="Raak-% per week">
              <LineChart label="raak-% (alle dubbels)" unit="%" digits={0} points={ov.weeks.filter(w => w.pct != null).map(w => ({ y: w.pct, at: w.key + 'T12:00:00' }))} refLine={ov.totals.pct} />
              <table style={{ marginTop: 10 }}>
                <thead><tr><th>Week van</th><th className="n">Wedstrijd</th><th className="n">Training</th></tr></thead>
                <tbody>
                  {ov.weeks.slice(-10).reverse().map(w => (
                    <tr key={w.key}>
                      <td>{new Date(w.key + 'T12:00:00').toLocaleDateString('nl-NL', { day: 'numeric', month: 'short' })}</td>
                      <td className="n">{w.matchDarts ? `${fmtPct(w.matchPct)} · ${w.matchDarts}` : '–'}</td>
                      <td className="n">{w.trainingDarts ? `${fmtPct(w.trainingPct)} · ${w.trainingDarts}` : '–'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          )}
        </>
      )}
    </Screen>
  )
}

function Trend({ now, before }) {
  if (now == null || before == null || Math.abs(now - before) < 3) return null
  return <span className={`delta ${now > before ? 'up' : 'down'}`} style={{ whiteSpace: 'nowrap' }}>{now > before ? '▲' : '▼'}</span>
}

function DoubleDetail({ d }) {
  const misses = Object.entries(d.miss).sort((a, b) => b[1] - a[1])
  return (
    <div className="tipline" style={{ marginTop: 10 }}>
      <b>{dLabel(d.target)}</b>: {d.attempted ? `${d.hit} raak van ${d.attempted} pijlen (${fmtPct(d.pct)})` : 'nog niet op gegooid'}
      {d.match.attempted > 0 && <div>Wedstrijd: {d.match.hit}/{d.match.attempted} ({fmtPct(d.matchPct)})</div>}
      {d.training.attempted > 0 && <div>Training: {d.training.hit}/{d.training.attempted} ({fmtPct(d.trainingPct)})</div>}
      {d.recent.attempted > 0 && <div>Laatste 30 dagen: {fmtPct(d.recentPct)}{d.before.attempted ? ` (daarvoor ${fmtPct(d.beforePct)})` : ''}</div>}
      {misses.length > 0 && <div>Gemist: {misses.map(([k, n]) => `${MISS_TEXT[k]} ${n}×`).join(', ')}</div>}
      {d.startVisits > 0 && <div>Beurten begonnen op {d.target === 25 ? 50 : d.target * 2}: {d.startOut} van {d.startVisits} uitgegooid</div>}
    </div>
  )
}

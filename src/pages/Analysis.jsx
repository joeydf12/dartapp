// Analyse (#/analysis): 100 cijfers over je spel, alles tegenover je laatste
// spellen, en bovenaan wat er nu opvalt (beter en slechter dan je gemiddelde).
import React, { useMemo, useState } from 'react'
import { useData } from '../lib/data.js'
import { hundredStats, FMT } from '../lib/deepStats.js'
import { Screen, Card, Chips, go } from '../components/ui.jsx'

const show = it => v => FMT[it.f](v)

export default function Analysis() {
  const { data, err, loading, reload } = useData()
  const [group, setGroup] = useState('all')
  const [onlyChanged, setOnlyChanged] = useState(false)
  const hs = useMemo(() => (data ? hundredStats(data) : null), [data])
  const items = useMemo(() => (hs ? hs.items.filter(x => (group === 'all' || x.group === group) && (!onlyChanged || Math.abs(x.score) >= 1)) : []), [hs, group, onlyChanged])

  return (
    <Screen title="Analyse · 100 cijfers" back="/stats" nav right={<button className="btn ghost icon" onClick={reload} aria-label="Verversen" disabled={loading}>{loading ? '…' : '↻'}</button>}>
      {err && <div className={data ? 'banner' : 'err'}>{err}</div>}
      {!data && !err && <div className="skeleton" aria-label="Laden" />}
      {hs && hs.x01Games === 0 && (
        <Card><div className="empty">📊<div>Speel eerst een paar X01-potjes.</div><button className="btn primary" style={{ marginTop: 12 }} onClick={() => go('/new')}>Speel een spel</button></div></Card>
      )}
      {hs && hs.x01Games > 0 && (
        <>
          <Card title={`Wat valt op in je laatste ${hs.recentN} spellen`}>
            {!hs.hasRecent ? (
              <div className="muted small">Na {hs.recentN + 1} X01-spellen vergelijkt de app je laatste {hs.recentN} spellen met al je spellen. Je hebt er nu {hs.x01Games}.</div>
            ) : !hs.up.length && !hs.down.length ? (
              <div className="muted small">Je laatste {hs.recentN} spellen liggen op je normale niveau: geen grote uitschieters.</div>
            ) : (
              <>
                {hs.up.length > 0 && <div className="muted small" style={{ marginBottom: 4 }}>✅ Beter dan normaal</div>}
                {hs.up.map(it => <Change key={it.key} it={it} />)}
                {hs.down.length > 0 && <div className="muted small" style={{ margin: '10px 0 4px' }}>⚠️ Aandachtspunten</div>}
                {hs.down.map(it => <Change key={it.key} it={it} />)}
              </>
            )}
          </Card>

          <Card title="Alle 100 cijfers">
            <Chips small value={group} onChange={setGroup} options={[{ value: 'all', label: 'Alles' }, ...hs.groups.map(g => ({ value: g, label: g }))]} />
            {hs.hasRecent && (
              <label className="row small" style={{ marginTop: 8 }}>
                <input type="checkbox" checked={onlyChanged} onChange={e => setOnlyChanged(e.target.checked)} /> Alleen wat duidelijk veranderd is
              </label>
            )}
            <table style={{ marginTop: 8 }}>
              <thead><tr><th>#</th><th>Cijfer</th><th className="n">Alles</th><th className="n">Laatste {hs.recentN}</th></tr></thead>
              <tbody>
                {items.map((it, i) => (
                  <React.Fragment key={it.key}>
                    {(i === 0 || items[i - 1].group !== it.group) && group === 'all' && (
                      <tr><td colSpan={4} className="muted small" style={{ paddingTop: 12 }}><b>{it.group}</b></td></tr>
                    )}
                    <tr>
                      <td className="muted small">{it.n}</td>
                      <td>{it.label}{it.hint && <div className="muted small">{it.hint}</div>}</td>
                      <td className="n">{show(it)(it.all)}</td>
                      <td className="n" style={{ whiteSpace: 'nowrap' }}>{hs.hasRecent ? show(it)(it.recent) : '–'} <Arrow it={it} /></td>
                    </tr>
                  </React.Fragment>
                ))}
              </tbody>
            </table>
            {!items.length && <div className="muted small" style={{ marginTop: 8 }}>Niets dat duidelijk veranderd is.</div>}
            <details className="explain">
              <summary>Hoe lees ik dit?</summary>
              <p><b>Alles</b> = over al je spellen. <b>Laatste {hs.recentN}</b> = je laatste {hs.recentN} X01-spellen (training: je laatste {hs.recentN} potjes van dat spel).</p>
              <p>Een groene pijl betekent: duidelijk beter dan normaal, rood: duidelijk slechter. Bij cijfers waar lager beter is (busts, spreiding, pijlen per leg) telt dat ook zo mee.</p>
              <p>Cijfers "per pijl" en hoe je dubbels mist komen alleen uit beurten die je per pijl invoerde.</p>
            </details>
          </Card>
        </>
      )}
    </Screen>
  )
}

function Arrow({ it }) {
  if (Math.abs(it.score) < 1) return null
  const good = it.score > 0
  const up = it.diff > 0
  return <span className={`delta ${good ? 'up' : 'down'}`}>{up ? '▲' : '▼'}</span>
}

function Change({ it }) {
  const f = show(it)
  return (
    <div className="row between" style={{ padding: '4px 0' }}>
      <span>{it.label}</span>
      <span style={{ whiteSpace: 'nowrap' }}><span className="muted small">{f(it.all)} →</span> <b>{f(it.recent)}</b> <Arrow it={it} /></span>
    </div>
  )
}

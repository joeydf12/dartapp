// Analyse (#/analysis): 100 cijfers over je spel, alles tegenover je laatste
// spellen, en bovenaan wat er nu opvalt (beter en slechter dan je gemiddelde).
import React, { useMemo, useState } from 'react'
import { useData } from '../lib/data.js'
import { hundredStats, FMT } from '../lib/deepStats.js'
import { estimatedStats } from '../lib/estimate.js'
import { Screen, Card, Chips, go } from '../components/ui.jsx'
import { CoachCard, FlowCard } from '../components/CoachCard.jsx'

const show = it => v => FMT[it.f](v)

export default function Analysis() {
  const { data, err, loading, reload } = useData()
  const [group, setGroup] = useState('all')
  const [onlyChanged, setOnlyChanged] = useState(false)
  const hs = useMemo(() => (data ? hundredStats(data) : null), [data])
  const es = useMemo(() => (data ? estimatedStats(data) : null), [data])
  const items = useMemo(() => (hs ? hs.items.filter(x => (group === 'all' || x.group === group) && (!onlyChanged || Math.abs(x.score) >= 1)) : []), [hs, group, onlyChanged])

  return (
    <Screen title="Analyse · 100 cijfers" back="/stats" nav right={<button className="btn ghost icon" onClick={reload} aria-label="Verversen" disabled={loading}>{loading ? '…' : '↻'}</button>}>
      {err && <div className={data ? 'banner' : 'err'}>{err}</div>}
      {!data && !err && <div className="skeleton" aria-label="Laden" />}
      {hs && hs.x01Games === 0 && (
        <Card><div className="empty">📊<div>Speel eerst een paar X01-potjes.</div><button className="btn primary" style={{ marginTop: 12 }} onClick={() => go('/new')}>Speel een spel</button></div></Card>
      )}
      {data && <CoachCard data={data} />}
      {data && <FlowCard data={data} />}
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

          {es && <Estimated es={es} />}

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

const pc = v => (v == null ? '–' : `${Math.round(v)}%`)
const ROWS = [['in20', 'Pijlen in de 20'], ['t20', 'Pijlen in T20'], ['nb', 'Pijlen in de 1 of 5'], ['trebles', 'Triples'], ['far', 'Ver van de 20'], ['miss', 'Naast het bord'], ['anyT20', 'Beurten met een T20']]

// Geschat uit beurten die je als totaal invulde, los van je echte per-pijl cijfers.
function Estimated({ es }) {
  const [q, setQ] = useState('')
  const n = Number(q)
  const look = q !== '' && Number.isInteger(n) && n >= 0 && n <= 180 ? es.table[n] : null
  const e = es.estimated, r = es.real
  return (
    <Card title="Pijlen geschat uit je totaalscores">
      {e ? (
        <>
          <div className="muted small" style={{ marginBottom: 8 }}>
            {e.turns} beurten die je als totaal invulde (boven de 100){e.confirmed ? `, waarvan je er ${e.confirmed} zelf bevestigde` : ''}. Gemiddeld {pc(e.certainty)} zeker. Dit staat los van je echte per-pijl cijfers.
          </div>
          <table>
            <thead><tr><th>Cijfer</th><th className="n">Geschat</th>{r && <th className="n">Echt (per pijl)</th>}</tr></thead>
            <tbody>{ROWS.map(([k, l]) => <tr key={k}><td>{l}</td><td className="n">{pc(e[k])}</td>{r && <td className="n">{pc(r[k])}</td>}</tr>)}</tbody>
          </table>
        </>
      ) : (
        <div className="muted small">Vul je een beurt in als totaal, dan schat de app hier welke pijlen je gooide. Nu vul je alles per pijl in.</div>
      )}

      {es.top.length > 0 && (
        <>
          <div className="muted small" style={{ margin: '12px 0 4px' }}>Je meest gegooide totaalscores</div>
          <table>
            <thead><tr><th>Score</th><th>Waarschijnlijk</th><th className="n">Zeker</th></tr></thead>
            <tbody>{es.top.map(t => <tr key={t.score}><td><b>{t.score}</b> <span className="muted small">{t.n}×</span></td><td>{t.label}</td><td className="n">{pc(t.certainty * 100)}</td></tr>)}</tbody>
          </table>
        </>
      )}

      <label className="field" style={{ marginTop: 12, display: 'block' }}>
        <span className="muted small">Probeer een score</span>
        <input type="number" inputMode="numeric" min={0} max={180} value={q} onChange={ev => setQ(ev.target.value)} placeholder="bijv. 45" aria-label="Score om te schatten" style={{ width: '100%' }} />
      </label>
      {look && <div className="tipline"><b>{look.score}</b> is bij jou waarschijnlijk <b>{look.label}</b> ({pc(look.certainty * 100)} zeker).</div>}
      {q !== '' && !look && <div className="tipline">Die score kun je niet met drie pijlen gooien.</div>}

      {es.confirm && (
        <div className="tipline">
          Je bevestigde {es.confirm.n} beurten: het eerste voorstel klopte <b>{pc(es.confirm.firstPct)}</b> van de keren
          ({es.confirm.first}× klopt, {es.confirm.alt}× een andere mogelijkheid, {es.confirm.own}× zelf ingevuld). Elke bevestiging maakt de schatting beter.
        </div>
      )}
      {es.check && (
        <div className="tipline">
          Proef op je {es.check.turns} per-pijl beurten: de schatting raadt de precieze drie pijlen in <b>{pc(es.check.exact)}</b> van de beurten.
          Over veel beurten samen ligt hij dicht bij de echte cijfers (T20 geschat {pc(es.check.estimate.t20)}, echt {pc(r?.t20)}).
        </div>
      )}
      <details className="explain">
        <summary>Hoe wordt dit geschat?</summary>
        <p>Zolang je boven de 100 staat, gaat de app ervan uit dat je op de 20 mikt. Uit {es.model.own ? `je eigen ${es.model.darts} pijlen (per pijl ingevoerd of door jou bevestigd)` : 'een standaardspeler (je hebt nog weinig per-pijl data)'} weet de app hoe vaak jij dan in de 20, 1, 5, T20 enzovoort landt.</p>
        <p>Voor elke score zoekt hij alle combinaties van drie pijlen die samen die score geven, en kiest de waarschijnlijkste. 45 wordt zo 20 · 20 · 5. De cijfers in de tabel tellen alle mogelijke combinaties naar hun kans mee, dus een twijfelgeval als 60 (20 · 20 · 20 of T20 met twee missers) telt eerlijk half-half.</p>
        <p>Busts, uitgooibeurten en beurten op 100 of lager worden niet geschat: daar mik je niet op de 20.</p><p>Na een totaalscore boven de 100 vraagt de app "Heb je dit gegooid?". Wat je bevestigt of zelf invult, telt als echte pijlen mee en leert de app hoe jij gooit. Uitzetten kan bij Instellingen.</p>
      </details>
    </Card>
  )
}

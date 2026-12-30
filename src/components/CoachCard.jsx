// AI-coach en verloop-analyse.
import React, { useMemo, useState } from 'react'
import { Card } from './ui.jsx'
import { askCoach } from '../lib/api.js'
import { aiContext } from '../lib/aiContext.js'
import { sessionFlow, doubleMisses } from '../lib/flow.js'
import { loadPrefs } from '../lib/store.js'
import { dateNl } from './ui.jsx'

const KEY = 'dartapp.coach'
const loadLast = () => { try { return JSON.parse(localStorage.getItem(KEY)) } catch { return null } }

// Eenvoudige opmaak: kopjes (#, **…**), opsommingen (-, •) en alinea's.
function Rich({ text }) {
  const lines = text.split('\n')
  const out = []
  let list = []
  const flush = () => { if (list.length) { out.push(<ul key={`u${out.length}`}>{list.map((l, i) => <li key={i}>{inline(l)}</li>)}</ul>); list = [] } }
  for (const raw of lines) {
    const l = raw.trim()
    if (!l) { flush(); continue }
    const h = l.match(/^#{1,4}\s+(.*)$/) || l.match(/^\*\*([^*]+)\*\*:?$/)
    if (h) { flush(); out.push(<h4 key={`h${out.length}`}>{h[1]}</h4>); continue }
    const li = l.match(/^(?:[-•*]|\d+[.)])\s+(.*)$/)
    if (li) { list.push(li[1]); continue }
    flush(); out.push(<p key={`p${out.length}`}>{inline(l)}</p>)
  }
  flush()
  return <div className="coach-text">{out}</div>
}
const inline = s => s.split(/(\*\*[^*]+\*\*)/).map((part, i) => (part.startsWith('**') && part.endsWith('**') ? <b key={i}>{part.slice(2, -2)}</b> : part))

export function CoachCard({ data }) {
  const [last, setLast] = useState(loadLast)
  const [q, setQ] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const ask = async question => {
    setBusy(true); setErr('')
    try {
      const out = await askCoach(aiContext(data, loadPrefs()), question)
      const v = { at: new Date().toISOString(), question, text: out.text, used: out.used, limit: out.limit }
      localStorage.setItem(KEY, JSON.stringify(v)); setLast(v); setQ('')
    } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }
  return (
    <Card title="🤖 AI-coach">
      <div className="muted small">De coach leest je cijfers (geen naam of account) en schrijft een kritische analyse met een trainingsplan. Duurt ongeveer een halve minuut.</div>
      <div className="row" style={{ gap: 8, marginTop: 10 }}>
        <button className="btn primary" style={{ flex: 1 }} onClick={() => ask('')} disabled={busy || !data}>{busy ? 'De coach denkt na…' : 'Analyseer mijn spel'}</button>
      </div>
      <div className="row" style={{ gap: 8, marginTop: 8 }}>
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="Of stel een vraag, bijv. waarom bust ik zo vaak?" maxLength={500} style={{ flex: 1 }} onKeyDown={e => { if (e.key === 'Enter' && q.trim() && !busy) ask(q.trim()) }} />
        <button className="btn" onClick={() => ask(q.trim())} disabled={busy || !q.trim() || !data}>Vraag</button>
      </div>
      {err && <div className="err small" style={{ marginTop: 8 }}>{err}</div>}
      {last && (
        <div className="coach-answer">
          <div className="muted small">{dateNl(last.at)}{last.question ? ` · "${last.question}"` : ''}{last.used ? ` · ${last.used}/${last.limit} vandaag` : ''}</div>
          <Rich text={last.text} />
        </div>
      )}
    </Card>
  )
}

// Word je slechter naarmate een sessie langer duurt? En waar mis je de dubbel?
export function FlowCard({ data }) {
  const f = useMemo(() => (data ? sessionFlow(data) : null), [data])
  const dm = useMemo(() => (data ? doubleMisses(data) : []), [data])
  if (!f) return null
  const max = Math.max(1, ...f.scoring.blocks.map(b => b.avg || 0))
  return (
    <>
      <Card title="Verloop in een sessie">
        <div className={`small ${f.verdict.kind === 'down' ? 'warn' : f.verdict.kind === 'up' ? 'good' : ''}`}>{f.verdict.text}</div>
        {f.scoring.blocks.length > 1 && (
          <div className="flow-bars" aria-label="Scoorgemiddelde per blok van 10 beurten">
            {f.scoring.blocks.map(b => (
              <div key={b.from} className="flow-bar"><span style={{ height: `${Math.round(((b.avg || 0) / max) * 100)}%` }} /><b>{b.avg}</b><i>{b.from}–{b.to}</i></div>
            ))}
          </div>
        )}
        <div className="muted small">Gemiddelde score per blok van 10 scoorbeurten (X01 boven 170 en Score Training), over al je sessies.</div>
        {f.scoring.perGame.filter(p => p.turns >= 20).slice(-6).reverse().map(p => (
          <div key={p.id} className="row between small"><span>{dateNl(p.at)} · {p.kind === 'x01' ? 'X01' : 'Score Training'} · {p.turns} beurten</span><span>{p.first} → <b className={p.diff <= -4 ? 'down' : p.diff >= 4 ? 'up' : ''}>{p.second}</b></span></div>
        ))}
        {f.doubles.blocks.length > 1 && (
          <div className="muted small" style={{ marginTop: 8 }}>Dubbels per 15 pijlen: {f.doubles.blocks.map(b => `${b.pct}%`).join(' → ')}. Let op: later in een sessie mik je vaak op een kleinere dubbel (bij de D16-route op de 4).</div>
        )}
      </Card>
      {dm.length > 0 && (
        <Card title="Waar mis je de dubbel">
          <div className="muted small">Uit je per-pijl invoer (dubbeltraining en X01 per pijl).</div>
          {dm.map(o => (
            <div key={o.target} className="dm-row">
              <div className="row between"><b>D{o.target}</b><span className="small">{o.hit}/{o.n} raak ({o.pct}%)</span></div>
              <div className="muted small">mis: {o.inside} binnen · {o.outside} buiten · {o.left + o.right} ernaast{o.nbList.length ? ` (${o.nbList.map(x => `${x.n}: ${x.c}`).join(', ')})` : ''}{o.other ? ` · ${o.other} verder weg` : ''}</div>
              {o.main && o.main.share >= 45 && <div className="small">Meestal {o.main.label} ({o.main.share}% van je missers).</div>}
            </div>
          ))}
        </Card>
      )}
    </>
  )
}

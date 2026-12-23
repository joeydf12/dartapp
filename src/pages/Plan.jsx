// ── Schematraining ────────────────────────────────────────────────────────────
// Elke dag: warmgooien + 3 challenges. Een challenge start een gewoon spel met
// een label (config.plan); als het spel af is, staat de dag hier afgevinkt met je
// resultaat. Buiten de app gegooid? Dan vink je hem met de hand af.
import React, { useMemo, useState } from 'react'
import { useData } from '../lib/data.js'
import { loadActive, saveActive, loadPrefs, savePrefs, enqueue, outboxGames } from '../lib/store.js'
import { toPayload } from '../lib/model.js'
import { buildPlan, planProgress, challengeGame, logGame, challengeTrend, defaultPlanSettings, dayKey, daysBetween, PHASES, CHALLENGES } from '../lib/plan.js'
import { Screen, Card, go } from '../components/ui.jsx'
import { LineChart } from '../components/charts.jsx'

const DOW = ['zo', 'ma', 'di', 'wo', 'do', 'vr', 'za']
const dayLabel = k => { const [y, m, d] = k.split('-').map(Number); const x = new Date(y, m - 1, d); return { dow: DOW[x.getDay()], d, m } }
const longDay = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString('nl-NL', { weekday: 'long', day: 'numeric', month: 'long' }) }

function settings() {
  const p = loadPrefs()
  if (p.plan?.start && p.plan?.event) return p.plan
  const s = defaultPlanSettings()
  savePrefs({ plan: s })
  return s
}

// Korte trainerszin op basis van wat je tot nu toe hebt gedaan.
export function coachNote(progress, today) {
  const t = progress.days.find(d => d.day === today)
  const notes = []
  const warm = challengeTrend(progress, 'warmup').map(x => x.value)
  const d16 = challengeTrend(progress, 'd16route').map(x => x.value)
  const bobs = challengeTrend(progress, 'bobs').map(x => x.value)
  if (warm.length >= 3) {
    const last3 = warm.slice(-3).reduce((a, b) => a + b, 0) / 3
    notes.push(last3 < 40 ? `Je warmgooien zit op ${last3.toFixed(1)} gemiddeld. Je koude start is je zwakke plek: neem bij het warmgooien de tijd, en houd elke pijl dezelfde routine.` : `Je warmgooien zit op ${last3.toFixed(1)} gemiddeld. Goed, je begint niet meer koud.`)
  }
  if (d16.length >= 2) {
    const a = d16[0], b = d16[d16.length - 1]
    notes.push(b < a ? `D16-route: van ${a} naar ${b} pijlen. Dat gaat de goede kant op.` : `D16-route: ${b} pijlen (eerste keer ${a}). Rustig blijven, en na een misser niet bijsturen.`)
  }
  if (bobs.length >= 2) notes.push(`Bob's 27: ${bobs[0].toFixed(1)}% → ${bobs[bobs.length - 1].toFixed(1)}% van je pijlen raak op de dubbel.`)
  if (progress.streak >= 3) notes.push(`${progress.streak} dagen op rij. Zo bouw je het op.`)
  if (t && !t.done && t.count > 0) notes.push(`Nog ${t.items.length - t.count} te gaan vandaag.`)
  return notes
}

export default function Plan() {
  const [cfg, setCfg] = useState(settings)
  const { data, loading } = useData()
  const [logged, setLogged] = useState([])
  const today = dayKey(new Date())
  const plan = useMemo(() => buildPlan(cfg.start, cfg.event), [cfg])
  const [sel, setSel] = useState(() => (plan.some(d => d.day === today) ? today : plan[0]?.day))
  const [open, setOpen] = useState(null) // uitgeklapte challenge
  const [manual, setManual] = useState(null) // { key, value }
  const [confirm, setConfirm] = useState(null)
  const [edit, setEdit] = useState(false)

  const games = useMemo(() => {
    const seen = new Map()
    const add = g => { if (g?.config?.plan) seen.set(g.id, g) }
    ;(data?.games || []).forEach(add)
    outboxGames().forEach(add)
    logged.forEach(add)
    const act = loadActive()
    if (act?.config?.plan && !seen.has(act.id)) seen.set(act.id, act)
    return [...seen.values()]
  }, [data, logged])
  const progress = useMemo(() => planProgress(plan, games), [plan, games])
  const day = progress.days.find(d => d.day === sel) || progress.days[0]
  const toGo = daysBetween(today, cfg.event)
  const notes = coachNote(progress, today)

  const start = item => {
    const act = loadActive()
    if (act && !act.finishedAt && act.inputs?.length && confirm !== item.key) { setConfirm(item.key); return }
    saveActive(challengeGame(item, day.day, loadPrefs()))
    go('/play')
  }
  const tick = (item, value) => {
    const g = logGame(item, day.day, value === '' || value == null ? null : Number(String(value).replace(',', '.')))
    const p = toPayload(g)
    enqueue(p.game, p.turns)
    setLogged(l => [...l, { ...p.game }])
    setManual(null)
  }
  const saveCfg = next => { savePrefs({ plan: next }); setCfg(next) }

  if (!day) {
    return (
      <Screen title="Schematraining" back="/" nav>
        <Card><div className="empty">🏁<div>Het schema is afgelopen. Stel een nieuwe toernooidatum in.</div></div>
          <button className="btn block" style={{ marginTop: 10 }} onClick={() => saveCfg(defaultPlanSettings())}>Nieuw schema vanaf vandaag</button>
        </Card>
      </Screen>
    )
  }

  const phase = PHASES[day.phase]
  return (
    <Screen title="Schematraining" back="/" nav right={<button className="btn ghost icon" onClick={() => setEdit(e => !e)} aria-label="Schema instellen">⚙️</button>}>
      {edit && (
        <Card title="Schema">
          <label className="field"><span>Toernooidag</span><input type="date" value={cfg.event} onChange={e => e.target.value && saveCfg({ ...cfg, event: e.target.value })} /></label>
          <label className="field"><span>Begonnen op</span><input type="date" value={cfg.start} onChange={e => e.target.value && saveCfg({ ...cfg, start: e.target.value })} /></label>
          <div className="muted small">Je resultaten blijven bewaard; ze horen bij de dag waarop je ze gooide.</div>
        </Card>
      )}

      <div className="stats-grid three plan-head">
        <div className="stat accent"><b>{toGo > 0 ? toGo : toGo === 0 ? '🏆' : '–'}</b><span>{toGo > 0 ? 'dagen tot toernooi' : toGo === 0 ? 'vandaag!' : 'voorbij'}</span></div>
        <div className="stat"><b>{progress.streak}</b><span>dagen op rij</span></div>
        <div className="stat"><b>{progress.doneDays}/{progress.days.length}</b><span>dagen klaar</span></div>
      </div>

      <div className="plan-days" role="tablist" aria-label="Dagen">
        {progress.days.map(d => {
          const l = dayLabel(d.day)
          const past = d.day < today
          return (
            <button key={d.day} role="tab" aria-selected={d.day === sel}
              className={`plan-day ${d.day === sel ? 'on' : ''} ${d.done ? 'done' : past && d.count < d.items.length ? 'missed' : ''} ${d.day === today ? 'today' : ''} ph-${d.phase}`}
              onClick={() => { setSel(d.day); setOpen(null) }}>
              <span className="dow">{l.dow}</span><b>{l.d}</b><span className="mark">{d.done ? '✓' : d.count ? `${d.count}/${d.items.length}` : d.phase === 'event' ? '🏆' : '·'}</span>
            </button>
          )
        })}
      </div>

      <Card title={`${longDay(day.day)} · ${phase.name}`} className={day.day === today ? 'highlight' : ''}>
        <div className="muted small" style={{ marginBottom: 10 }}>{phase.tip}</div>
        {day.items.map(it => {
          const c = CHALLENGES[it.id]
          const isOpen = open === it.key
          return (
            <div key={it.key} className={`plan-item ${it.done ? 'done' : ''}`}>
              <button className="plan-item-head" onClick={() => setOpen(isOpen ? null : it.key)} aria-expanded={isOpen}>
                <span className="check" aria-hidden="true">{it.done ? '✅' : it.running ? '⏳' : '⬜'}</span>
                <span className="plan-item-text"><b>{c.icon} {c.title}</b><span className="muted small">{c.short}{c.goal != null ? ` · doel ${c.better === 'low' ? '≤' : '≥'} ${c.goal}${c.unit && c.unit !== 'hoogste' ? ` ${c.unit}` : ''}` : ''}</span></span>
                <span className="plan-item-res">{it.best?.label || (it.running ? 'bezig' : '')}{it.goalMet ? ' 🎯' : ''}</span>
              </button>
              {isOpen && (
                <div className="plan-item-body">
                  <div className="small">{c.how}</div>
                  {it.tries.filter(r => r.done).length > 1 && <div className="muted small" style={{ marginTop: 6 }}>Pogingen: {it.tries.filter(r => r.done).map(r => r.label).join(' · ')}</div>}
                  {confirm === it.key && <div className="warnbox small" style={{ marginTop: 8 }}>Je hebt nog een lopend spel. Nog een keer tikken start de challenge en vervangt dat spel.</div>}
                  <div className="grid2" style={{ marginTop: 10 }}>
                    <button className="btn primary" onClick={() => start(it)}>{it.done ? '↻ Nog een keer' : '▶ Start'}</button>
                    {manual?.key === it.key
                      ? <button className="btn" onClick={() => tick(it, manual.value)}>✓ Opslaan</button>
                      : <button className="btn" onClick={() => setManual({ key: it.key, value: '' })}>Afvinken</button>}
                  </div>
                  {manual?.key === it.key && (
                    <label className="field" style={{ marginTop: 8 }}>
                      <span>Buiten de app gegooid? Uitslag ({c.unit || 'gewonnen = 1'}), mag leeg</span>
                      <input inputMode="decimal" value={manual.value} onChange={e => setManual({ ...manual, value: e.target.value })} placeholder="bijv. 45" />
                    </label>
                  )}
                </div>
              )}
            </div>
          )
        })}
        {loading && !data && <div className="muted small">Resultaten laden…</div>}
      </Card>

      {notes.length > 0 && (
        <Card title="Trainer">
          {notes.map((n, i) => <div key={i} className="small" style={{ marginBottom: 6 }}>• {n}</div>)}
        </Card>
      )}

      <Progress progress={progress} />

      <Card title="Waarom dit schema">
        <div className="small">
          <p>Elke dag eerst <b>21 pijlen warmgooien</b>: altijd dezelfde start, en meteen een meting van je koude start (in wedstrijden is je eerste beurt je zwakste).</p>
          <p>Veel <b>dubbels en uitgooien</b> (D16 → D8 → D4), afgewisseld met scoren: daar verlies je je legs. Afwisselen houdt beter vast dan één ding een hele sessie herhalen.</p>
          <p>Elke week <b>Bob's 27</b> als vaste meting. De laatste week speel je wedstrijden zoals op het toernooi, de laatste twee dagen gooi je minder zodat je fris bent.</p>
          <p className="muted">Kwaliteit boven hoeveelheid: 30–45 minuten geconcentreerd is genoeg. Merk je dat je focus wegzakt, stop dan na de challenge.</p>
        </div>
      </Card>
    </Screen>
  )
}

function Progress({ progress }) {
  const lines = [
    ['warmup', 'Warmgooien (gemiddelde)', 'gem.'],
    ['d16route', 'D16-route (pijlen, lager = beter)', 'pijlen'],
    ['bobs', "Bob's 27 (% raak)", '%'],
    ['rc2_60', 'Uitgooien 2–60 (% uit)', '%'],
  ].map(([id, label, unit]) => ({ id, label, unit, points: challengeTrend(progress, id).map(x => ({ at: x.day, y: x.value })) }))
    .filter(l => l.points.length >= 2)
  if (!lines.length) return null
  return (
    <Card title="Zo ga je vooruit">
      {lines.map(l => <div key={l.id} style={{ marginBottom: 10 }}><LineChart label={l.label} height={100} points={l.points} unit={l.unit === '%' ? '%' : ''} /></div>)}
    </Card>
  )
}

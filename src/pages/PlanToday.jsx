// Kaartje op Home: wat staat er vandaag in je Schematraining.
import React, { useMemo } from 'react'
import { loadPrefs, outboxGames } from '../lib/store.js'
import { buildPlan, planProgress, dayKey, daysBetween, PHASES, trainerFocus, playedFlex } from '../lib/plan.js'
import { Card, go } from '../components/ui.jsx'

export function TodayPlan({ data }) {
  const cfg = loadPrefs().plan
  const today = dayKey(new Date())
  const res = useMemo(() => {
    if (!cfg?.start || !cfg?.event || today > cfg.event) return null
    const all = [...(data?.games || []), ...outboxGames()]
    const games = all.filter(g => g.config?.plan)
    const focus = data ? trainerFocus(data) : null
    const plan = buildPlan(cfg.start, cfg.event, { focus: focus?.order || [], played: playedFlex(games) })
    const p = planProgress(plan, games, all)
    return { day: p.days.find(d => d.day === today), streak: p.streak }
  }, [data, cfg?.start, cfg?.event, today])
  if (!cfg) {
    return <button className="btn block" style={{ marginBottom: 12 }} onClick={() => go('/plan')}>📅 Schematraining starten</button>
  }
  if (!res?.day) return null
  const { day, streak } = res
  const toGo = daysBetween(today, cfg.event)
  return (
    <Card title={`Schema vandaag · ${PHASES[day.phase].name}`} className={day.done ? '' : 'highlight'} right={<span className="muted small">{toGo > 0 ? `nog ${toGo} dagen` : 'toernooi!'}{streak > 1 ? ` · 🔥${streak}` : ''}</span>}>
      <div className="small" style={{ marginBottom: 10 }}>{day.items.map(i => `${i.done ? '✅' : '⬜'} ${i.title}`).join('  ')}</div>
      <button className={`btn block ${day.done ? '' : 'primary'}`} onClick={() => go('/plan')}>{day.done ? 'Vandaag klaar ✓ · bekijk schema' : `Verder met schema (${day.count}/${day.items.length})`}</button>
    </Card>
  )
}

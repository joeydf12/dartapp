// Online X01 tegen een vriend: maak een wedstrijd (je krijgt een code) of doe mee met een code.
// Beide spelers hebben een eigen account in deze app nodig.
import React, { useEffect, useState } from 'react'
import { api } from '../lib/api.js'
import { gameFromMatch, onlineConfig } from '../lib/online.js'
import { loadActive, saveActive } from '../lib/store.js'
import { Screen, Card, Chips, Tabs, go } from '../components/ui.jsx'
import { OUT_LABEL } from '../lib/darts/x01rules.js'

const START = [301, 501, 701].map(v => ({ value: v, label: String(v) }))
const LEGS = [1, 2, 3, 4, 5].map(v => ({ value: v, label: v === 1 ? '1 leg' : `first to ${v}` }))
const OUTS = ['double', 'straight', 'master'].map(v => ({ value: v, label: OUT_LABEL[v] }))

const errText = e => (e?.network ? 'Geen verbinding.' : /function .*does not exist|Could not find the function/i.test(e?.message || '') ? 'Online spelen staat nog niet aan in de database (supabase/004_online.sql).' : e?.message || 'Er ging iets mis.')

export default function Online() {
  const [tab, setTab] = useState('host')
  const [startScore, setStart] = useState(501)
  const [legs, setLegs] = useState(1)
  const [out, setOut] = useState('double')
  const [match, setMatch] = useState(null)
  const [code, setCode] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)

  const begin = m => {
    const act = loadActive()
    if (act && !act.finishedAt && act.inputs?.length && act.config?.online?.id !== m.id && !confirm('Je hebt nog een spel bezig. Dat wordt vervangen. Doorgaan?')) return
    saveActive(act?.config?.online?.id === m.id ? act : gameFromMatch(m))
    go('/play')
  }

  // Host wacht tot de tegenstander meedoet.
  useEffect(() => {
    if (!match || match.status !== 'waiting') return
    const iv = setInterval(async () => {
      try { const m = await api.onlineState(match.id); setMatch(m); if (m.status === 'playing') begin(m) } catch (e) { setErr(errText(e)) }
    }, 2000)
    return () => clearInterval(iv)
  }, [match?.id, match?.status])

  async function create() {
    setBusy(true); setErr('')
    try { setMatch(await api.onlineCreate(onlineConfig({ startScore, legs, out }))) } catch (e) { setErr(errText(e)) } finally { setBusy(false) }
  }
  async function join() {
    if (code.trim().length !== 6) { setErr('Een code heeft 6 tekens.'); return }
    setBusy(true); setErr('')
    try { begin(await api.onlineJoin(code)) } catch (e) { setErr(errText(e)) } finally { setBusy(false) }
  }
  async function cancel() {
    try { await api.onlineLeave(match.id) } catch { /* */ }
    setMatch(null)
  }
  async function share() {
    const text = `Doe mee met mijn dartwedstrijd in Mijn Darts: code ${match.code}`
    try { if (navigator.share) await navigator.share({ text }); else { await navigator.clipboard.writeText(match.code); setCopied(true) } } catch { /* geannuleerd */ }
  }

  return (
    <Screen title="🌐 Online spelen" back="/new">
      <Tabs tabs={[{ value: 'host', label: 'Wedstrijd maken' }, { value: 'join', label: 'Meedoen' }]} value={tab} onChange={t => { setTab(t); setErr('') }} />
      {err && <div className="err">{err}</div>}

      {tab === 'host' && !match && (
        <Card title="X01 online">
          <div className="set-field"><div className="muted small">Startscore</div><Chips value={startScore} onChange={setStart} options={START} label="Startscore" /></div>
          <div className="set-field"><div className="muted small">Legs</div><Chips value={legs} onChange={setLegs} options={LEGS} label="Legs" /></div>
          <div className="set-field"><div className="muted small">Uitgooien</div><Chips value={out} onChange={setOut} options={OUTS} label="Uitgooien" /></div>
          <button className="btn primary block" onClick={create} disabled={busy}>{busy ? 'Bezig…' : 'Maak code'}</button>
          <div className="muted small" style={{ marginTop: 8 }}>Je tegenstander heeft ook een account in deze app nodig. Wie begint wordt geloot.</div>
        </Card>
      )}

      {tab === 'host' && match && (
        <Card title="Deel deze code" className="highlight">
          <div className="online-code" aria-label={`Code ${match.code.split('').join(' ')}`}>{match.code}</div>
          <div className="muted center small">{match.config.startScore} · {match.config.legs > 1 ? `first to ${match.config.legs}` : '1 leg'} · {OUT_LABEL[match.config.out]}</div>
          <div className="hint center" aria-live="polite">⏳ Wachten op je tegenstander…</div>
          <div className="grid2">
            <button className="btn" onClick={share}>📤 {copied ? 'Gekopieerd ✓' : 'Delen'}</button>
            <button className="btn ghost" onClick={cancel}>Annuleren</button>
          </div>
        </Card>
      )}

      {tab === 'join' && (
        <Card title="Code van je tegenstander">
          <input className="code-in" type="text" inputMode="text" autoCapitalize="characters" autoComplete="off" maxLength={6} value={code}
            onChange={e => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))} onKeyDown={e => e.key === 'Enter' && join()} placeholder="ABC123" aria-label="Code" />
          <button className="btn primary block" style={{ marginTop: 10 }} onClick={join} disabled={busy || code.length !== 6}>{busy ? 'Bezig…' : 'Meedoen'}</button>
        </Card>
      )}

      <Card title="Hoe werkt het?">
        <div className="muted small" style={{ lineHeight: 1.5 }}>
          Ieder speelt op zijn eigen telefoon en voert zijn eigen beurten in. Je ziet de score van je tegenstander binnen een paar seconden verschijnen.
          Na afloop staat de wedstrijd met alle statistieken in ieders eigen geschiedenis.
        </div>
      </Card>
    </Screen>
  )
}

// Na een totaalscore boven de 100: "Heb je dit gegooid?" met de waarschijnlijkste
// drie pijlen. Klopt niet → vijf andere mogelijkheden, of zelf invullen. Overslaan mag altijd.
// Wat je bevestigt, gebruikt de app om beter te leren schatten; correcties tellen zwaarder,
// en wat je afwijst stelt hij bij die score minder snel voor.
import React, { useMemo, useState } from 'react'
import { Card } from '../../components/ui.jsx'
import { cachedData } from '../../lib/data.js'
import { suggestionTable } from '../../lib/estimate.js'
import { dartLabel } from '../../lib/darts/rules.js'
import { vibrate } from './x01pads.jsx'

const pts = ds => ds.reduce((a, d) => a + d.m * d.n, 0)
const clean = ds => ds.map(({ m, n }) => ({ m, n }))

export default function GuessPrompt({ turn, extraTurns, onAnswer, onSkip }) {
  const table = useMemo(() => suggestionTable(cachedData(), extraTurns), [extraTurns])
  const row = table[turn.score]
  const [step, setStep] = useState('ask') // ask | alts | own
  if (!row) return null
  const first = row.options[0], alts = row.options.slice(1)
  const pct = c => (c < 0.01 ? '<1%' : `${Math.round(c * 100)}%`)
  // Na "Klopt niet" weet de app dat het eerste voorstel fout was, ook als je daarna overslaat.
  const rejected = step === 'ask' ? null : clean(first.darts)
  const pick = (ds, how) => { vibrate(15); onAnswer(clean(ds), how, how === 'first' ? null : clean(first.darts)) }
  const skipNow = () => onSkip(rejected)
  const skip = <button className="btn ghost block" onClick={skipNow}>Overslaan</button>

  return (
    <Card title={`Je gooide ${turn.score}`} className="ask guess">
      {step === 'ask' && (
        <>
          <div className="muted small">Heb je dit gegooid?</div>
          <div className="guess-main">{first.label}</div>
          <div className="row" style={{ gap: 8 }}>
            <button className="btn primary" style={{ flex: 1 }} onClick={() => pick(first.darts, 'first')}>✓ Klopt</button>
            <button className="btn" style={{ flex: 1 }} onClick={() => setStep('alts')}>✗ Klopt niet</button>
          </div>
          {skip}
        </>
      )}
      {step === 'alts' && (
        <>
          <div className="muted small">Was het een van deze?</div>
          <div className="guess-alts">
            {alts.map(o => (
              <button key={o.label} className="btn" onClick={() => pick(o.darts, 'alt')}>
                {o.label} <span className="muted small">{pct(o.chance)}</span>
              </button>
            ))}
          </div>
          <button className="btn block" onClick={() => setStep('own')}>✏️ Vul zelf in</button>
          <div className="row" style={{ gap: 8 }}>
            <button className="btn ghost" style={{ flex: 1 }} onClick={() => setStep('ask')}>‹ Terug</button>
            <button className="btn ghost" style={{ flex: 1 }} onClick={skipNow}>Overslaan</button>
          </div>
        </>
      )}
      {step === 'own' && <OwnDarts score={turn.score} onDone={ds => pick(ds, 'own')} onBack={() => setStep('alts')} onSkip={skipNow} />}
    </Card>
  )
}

// Zelf de drie pijlen kiezen; ze moeten samen de score geven.
function OwnDarts({ score, onDone, onBack, onSkip }) {
  const [darts, setDarts] = useState([])
  const [mult, setMult] = useState(1)
  const [msg, setMsg] = useState('')
  const add = d => {
    const next = [...darts, d]
    setMult(1)
    if (pts(next) > score) { setMsg(`Dat is al meer dan ${score}.`); vibrate([30, 40, 30]); return }
    if (next.length < 3) { setDarts(next); setMsg(''); return }
    if (pts(next) !== score) { setMsg(`Samen ${pts(next)}, niet ${score}. Probeer opnieuw.`); setDarts([]); vibrate([30, 40, 30]); return }
    onDone(next)
  }
  return (
    <>
      <div className="muted small">Tik je drie pijlen (samen {score}).</div>
      <div className="guess-slots">
        {[0, 1, 2].map(i => <span key={i} className={`slot ${darts[i] ? 'on' : ''}`}>{darts[i] ? dartLabel(darts[i]) : `pijl ${i + 1}`}</span>)}
        <span className="muted small">= {pts(darts)}</span>
      </div>
      {msg && <div className="err small">{msg}</div>}
      <div className="mult">
        {[[1, 'Single'], [2, 'Dubbel'], [3, 'Treble']].map(([m, l]) => <button key={m} className={`key small ${mult === m ? 'on' : ''}`} onClick={() => setMult(m)} aria-pressed={mult === m}>{l}</button>)}
      </div>
      <div className="dartgrid">
        {Array.from({ length: 20 }, (_, i) => i + 1).map(n => <button key={n} className="key" onClick={() => add({ m: mult, n })}>{mult > 1 ? `${mult === 2 ? 'D' : 'T'}${n}` : n}</button>)}
        <button className="key" onClick={() => add({ m: mult === 1 ? 1 : 2, n: 25 })}>{mult === 1 ? '25' : 'Bull'}</button>
        <button className="key miss" style={{ gridColumn: 'span 2' }} onClick={() => add({ m: 0, n: 0 })}>Mis</button>
        <button className="key small" style={{ gridColumn: 'span 2' }} onClick={() => { setDarts(darts.slice(0, -1)); setMsg('') }} disabled={!darts.length}>⌫ pijl</button>
      </div>
      <div className="row" style={{ gap: 8 }}>
        <button className="btn ghost" style={{ flex: 1 }} onClick={onBack}>‹ Terug</button>
        <button className="btn ghost" style={{ flex: 1 }} onClick={onSkip}>Overslaan</button>
      </div>
    </>
  )
}

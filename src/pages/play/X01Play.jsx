// X01 voor 1–6 spelers: scorebord, invoer (totaal / per dart / bord / spraak),
// beurt corrigeren, wedstrijdstats, caller.
// Op een telefoon past alles op één scherm: scorebord, beurten, invoer en knoppen.
import React, { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { doubleTarget } from '../../lib/darts/rules.js'
import { turnRules, canFinish, OUT_LABEL, IN_LABEL } from '../../lib/darts/x01rules.js'
import { Card } from '../../components/ui.jsx'
import GameStats from '../../components/GameStats.jsx'
import { gameStats } from '../../lib/statsAgg.js'
import { savePrefs, loadPrefs } from '../../lib/store.js'
import { playerName } from '../../lib/model.js'
import { ResultCard, dartLabelShort } from './Shared.jsx'
import { say, callX01 } from '../../lib/caller.js'
import { TotalPad, DartPad, FinishInfo, finishInfo, dLabel, vibrate } from './x01pads.jsx'
import GuessPrompt from './GuessPrompt.jsx'
import { shouldAskDarts } from '../../lib/estimate.js'

const avg3 = (turns, p) => {
  const own = turns.filter(t => t.player === p)
  const darts = own.reduce((a, t) => a + t.dartsThrown, 0)
  return darts ? (own.reduce((a, t) => a + t.score, 0) / darts) * 3 : null
}
const tsClass = t => `ts ${t.isBust ? 'bust' : t.isCheckout ? 'out' : t.score >= 100 ? 'high' : ''}`

export default function X01Play({ game, view, apply, undoLast, replace, rematch, err, user, done, setGame, online, remoteTurn, syncing }) {
  const raw = view.raw
  const players = view.players
  const n = players.length
  const solo = n === 1
  const leg = raw.currentLeg
  const current = view.current
  const botTurn = view.currentBot != null
  // Niet zelf aan de beurt: bot gooit, of (online) de tegenstander.
  const waiting = botTurn || !!remoteTurn
  const remNow = current != null ? raw.remaining[current] : 0
  const chosen = game.config.entry || 'total'
  // Bij uitgooien (rest ≤ 100) vanzelf per pijl, zodat je precies ziet waar je de dubbel mist.
  // Alleen voor jezelf; uit te zetten bij Instellingen.
  const finishDarts = chosen === 'total' && loadPrefs().finishDarts !== false && current != null && players[current]?.type === 'me' && raw.out === 'double' && raw.isIn[current] && remNow <= 100
  const entry = finishDarts ? 'darts' : chosen
  const last = view.turns[view.turns.length - 1]
  const legTurns = view.turns.filter(t => t.legNumber === leg.number)
  const [editing, setEditing] = useState(null)
  const [showStats, setShowStats] = useState(false)
  const names = players.map(p => playerName(p, user))
  const rulesFor = (rem, p) => turnRules(rem, { out: raw.out, in: raw.in, isIn: raw.isIn[p] })
  const rules = current != null ? rulesFor(remNow, current) : null

  const setEntry = e => { savePrefs({ entry: e }); setGame({ ...game, config: { ...game.config, entry: e } }) }
  const info = !view.finished && (entry === 'total' || finishDarts) && current != null ? finishInfo(remNow, raw.out, 3, raw.isIn[current]) : null
  const canEdit = t => !online && !!replace && players[t.player]?.type !== 'bot'
  const dartsInLeg = p => legTurns.filter(t => t.player === p).reduce((a, t) => a + t.dartsThrown, 0)

  // Na een totaalscore boven de 100: vragen welke pijlen het waren (kan uit bij Instellingen).
  const [askId, setAskId] = useState(null)
  useEffect(() => {
    const t = view.turns[view.turns.length - 1]
    if (!t || players[t.player]?.type !== 'me') return
    setAskId(loadPrefs().askDarts !== false && replace && !online && shouldAskDarts(t) ? t.id : null)
  }, [view.turns.length])
  const askTurn = askId ? view.turns.find(t => t.id === askId && shouldAskDarts(t)) : null
  const myTurns = view.turns.filter(t => players[t.player]?.type === 'me')
  const answerGuess = extra => {
    const orig = game.inputs.find(i => i.id === askId)
    setAskId(null)
    if (orig) replace(askId, { ...orig, ...extra })
  }

  // Caller + trillen na elke nieuwe beurt.
  const seen = useRef(view.turns.length)
  useEffect(() => {
    if (view.turns.length <= seen.current) { seen.current = view.turns.length; return }
    seen.current = view.turns.length
    const t = view.turns[view.turns.length - 1]
    if (t?.isBust) vibrate([40, 60, 40])
    if (!loadPrefs().sound) return
    const nextRem = current != null ? raw.remaining[current] : null
    say(callX01(t, { gameShot: view.finished, nextRemaining: nextRem, nextOnFinish: raw.out !== 'straight' && nextRem != null && nextRem <= 170 && canFinish(nextRem, raw.out) && !botTurn }))
  }, [view.turns.length])

  const legMsg = last?.isCheckout && !view.finished
    ? `${names[last.player]} gooit ${last.score} uit · leg in ${view.turns.filter(t => t.legNumber === last.legNumber && t.player === last.player).reduce((a, t) => a + t.dartsThrown, 0)} darts`
    : null
  const format = [raw.startScore, raw.setsToWin > 1 ? `first to ${raw.setsToWin} sets (${raw.legsToWin} legs)` : solo ? `${raw.legsToWin} leg${raw.legsToWin > 1 ? 's' : ''}` : `first to ${raw.legsToWin}`, raw.in !== 'straight' ? IN_LABEL[raw.in] : null, OUT_LABEL[raw.out]].filter(Boolean).join(' · ')
  const stats = () => <MatchStats view={view} names={names} />
  // 📊 en invoerwissel staan in de titelbalk (scheelt een regel op kleine schermen).
  const [slot, setSlot] = useState(null)
  useEffect(() => { setSlot(document.getElementById('topbar-slot')) }, [])

  return (
    <>
      <div className="playbar"><span className="muted small">{format}</span></div>
      {slot && !view.finished && !editing && createPortal(
          <span className="row">
            <button className={`btn ghost tiny ${showStats ? 'on' : ''}`} onClick={() => setShowStats(s => !s)} aria-expanded={showStats} aria-label="Stats van dit spel">📊</button>
            <button className="btn ghost tiny" onClick={() => setEntry(chosen === 'total' ? 'darts' : 'total')} aria-label={chosen === 'total' ? 'Invoer per dart' : 'Invoer per totaal'}>
              {chosen === 'total' ? '🎯 Per dart' : '🔢 Totaal'}
            </button>
          </span>, slot)}
      <div className={`board ${solo ? 'solo' : n > 2 ? 'multi' : ''}`}>
        {players.map((pl, p) => {
          const rem = raw.remaining[p]
          const dt = raw.out === 'double' && raw.isIn[p] ? doubleTarget(rem) : null
          const own = legTurns.filter(t => t.player === p)
          return (
            <div key={p} className={`side ${current === p ? 'active' : ''}`}>
              <div className="name">{leg.starter === p && !solo && <span className="starter" title="Begon deze leg">●</span>}{pl.type === 'bot' ? '🤖 ' : ''}{names[p]}</div>
              <div className="rem">{rem}</div>
              {!raw.isIn[p] ? <div className="ondouble warnbg">nog niet in</div>
                : dt && !view.finished ? <div className="ondouble">op {dLabel(dt)}</div>
                : <div className="meta">gem. {avg3(view.turns, p)?.toFixed(1) ?? '–'} · {dartsInLeg(p)} dts</div>}
              {!solo && <div className="legs">{raw.setsToWin > 1 && <><span title="sets">{raw.setsWon[p]}</span><span className="muted small"> s · </span></>}{raw.legsInSet[p]} <span className="muted small">{raw.setsToWin > 1 ? 'l' : `/ ${raw.legsToWin}`}</span></div>}
              {solo && <div className="meta">leg {leg.number} van {raw.legsToWin * raw.setsToWin}</div>}
              {n > 2 && own.length > 0 && <div className="mini-turns">{own.slice(-3).map(t => <span key={t.seq} className={tsClass(t)}>{t.isBust ? 'B' : t.score}</span>)}</div>}
            </div>
          )
        })}
      </div>

      {n <= 2 && <LegTurns turns={legTurns} players={players} onEdit={view.finished ? null : setEditing} canEdit={canEdit} />}
      {legMsg && <div className="ok center small">🎯 {legMsg}</div>}
      {err && <div className="err">{err}</div>}
      {showStats && !view.finished && <Card title="Dit spel" right={<button className="btn ghost tiny" onClick={() => setShowStats(false)} aria-label="Sluiten">✕</button>}>{stats()}</Card>}

      {view.finished ? (
        <ResultCard game={game} view={view} names={names} done={done} undoLast={undoLast} rematch={rematch} extra={stats()} share={shareSummary(view, names, format)} />
      ) : editing ? (
        <Card title={`Beurt corrigeren (was ${editing.isBust ? 'bust' : editing.score})`} className="ask">
          <div className="muted small">{names[editing.player]} · leg {editing.legNumber} · rest vooraf {editing.remainingBefore}. Vul de juiste score in.</div>
          <TotalPad remaining={editing.remainingBefore} rules={rulesFor(editing.remainingBefore, editing.player)} onSubmit={inp => { if (replace(editing.id, inp)) setEditing(null) }} />
          <button className="btn ghost block" onClick={() => setEditing(null)}>Annuleren</button>
        </Card>
      ) : askTurn ? (
        <GuessPrompt key={askTurn.id} turn={askTurn} extraTurns={myTurns}
          onAnswer={(darts, how, rejected) => answerGuess({ guess: darts, guessPick: how, ...(rejected ? { guessRejected: rejected } : {}) })}
          onSkip={rejected => answerGuess({ guessSkipped: true, ...(rejected ? { guessRejected: rejected } : {}) })} />
      ) : (
        <div className="play-input">
          {waiting ? <div className="hint center" aria-live="polite">{botTurn ? `🤖 ${names[current]} gooit…` : `⏳ ${names[current]} is aan de beurt…`}</div> : (
            <>
              {n > 2 && <div className="muted small center">Aan de beurt: <b>{names[current]}</b></div>}
              {info && !(info.kind === 'double' && !info.route?.[1]) && <FinishInfo info={info} />}
              {finishDarts && <div className="muted small center">🎯 Uitgooien: tik je pijlen één voor één (zo zie je later waar je de dubbel mist)</div>}
            </>
          )}
          <div className={`play-pad ${waiting || syncing ? 'overlay' : ''}`}>
            {entry === 'total'
              ? <TotalPad key={view.turns.length} remaining={remNow} rules={rules} onSubmit={apply} disabled={waiting || syncing} />
              : <DartPad key={view.turns.length} remaining={remNow} rules={rules} onSubmit={apply} disabled={waiting || syncing} />}
          </div>
          <div className="actionrow">
            <button className="btn undo" onClick={undoLast} disabled={!game.inputs.length} aria-label="Ongedaan maken: laatste beurt terug">↶ Pijl terug</button>
            {last && (
              <div className="lastturn small">
                <span className="muted">vorige · {names[last.player]}</span>
                <b>{last.isBust ? 'bust' : last.score}{last.darts?.length ? <span className="muted"> ({last.darts.map(dartLabelShort).join(' ')})</span> : null}</b>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  )
}

// Beurten in de huidige leg (1–2 spelers), aantikbaar om te corrigeren.
function LegTurns({ turns, players, onEdit, canEdit }) {
  if (!turns.length) return null
  const keep = players.length === 1 ? 10 : 5
  return (
    <div className={`legturns ${players.length === 1 ? 'solo' : ''}`} aria-label="Beurten deze leg (tik om te corrigeren)">
      {players.map((_, p) => (
        <div key={p} className="legturns-col">
          {turns.filter(t => t.player === p).slice(-keep).map(t => (
            onEdit && canEdit(t)
              ? <button key={t.seq} type="button" className={tsClass(t)} onClick={() => onEdit(t)} aria-label={`Beurt ${t.isBust ? 'bust' : t.score} corrigeren`}>{t.isBust ? 'bust' : t.score}</button>
              : <span key={t.seq} className={tsClass(t)}>{t.isBust ? 'bust' : t.score}</span>
          ))}
        </div>
      ))}
    </div>
  )
}

// Wedstrijdstatistieken (alle spelers), zelfde cijfers als in de geschiedenis.
function MatchStats({ view, names }) {
  const raw = view.raw
  const st = view.players.map((_, p) => gameStats(view.turns.filter(t => t.player === p), raw.out))
  const header = view.players.length > 1
    ? <div className="muted center small">{raw.setsToWin > 1 ? `Sets ${raw.setsWon.join(' – ')} · ` : ''}Legs {raw.legsWonTotal.join(' – ')}</div>
    : null
  return <GameStats st={st} names={names} header={header} />
}

// Korte uitslag als tekst om te delen.
function shareSummary(view, names, format) {
  const raw = view.raw
  const lines = [`🎯 ${format}`]
  if (view.players.length > 1) lines.push(names.map((nm, i) => `${nm} ${raw.setsToWin > 1 ? raw.setsWon[i] : raw.legsWonTotal[i]}`).join(' – ') + (view.winner != null ? ` · ${names[view.winner]} wint` : ''))
  view.players.forEach((_, p) => {
    const s = gameStats(view.turns.filter(t => t.player === p), raw.out)
    if (!s) return
    const bits = [`gem. ${s.avg3.toFixed(1)}`, s.first9Avg != null ? `F9 ${s.first9Avg.toFixed(1)}` : null, s.chances ? `uit ${s.checkouts}/${s.chances}` : null,
      s.highestCheckout ? `hoogste uit ${s.highestCheckout}` : null, s.bestLeg ? `beste leg ${s.bestLeg} dts` : null,
      s.bands[100] ? `100+ ×${s.bands[100]}` : null, s.scores180 ? `180 ×${s.scores180}` : null].filter(Boolean)
    lines.push(`${names[p]}: ${bits.join(' · ')}`)
  })
  return lines.join('\n')
}

// ── Online X01 ──────────────────────────────────────────────────────────────
// Een online wedstrijd is een gedeelde lijst beurten (inputs) op de server
// (supabase/004_online.sql). Elke telefoon maakt er een eigen, gewoon spel van:
// zelfde spelers in dezelfde volgorde (host = speler 1, gast = speler 2), alleen
// "ik" verschilt. Zo werken alle regels, stats en de geschiedenis zoals altijd.
import { newGame, replayGame } from './model.js'

// Spel op deze telefoon voor een wedstrijd van de server.
export function gameFromMatch(match) {
  const me = match.isHost ? 0 : 1
  const host = { id: match.isHost ? 'me' : 'host', name: match.isHost ? 'Ik' : match.hostName || 'Speler 1', type: match.isHost ? 'me' : 'guest' }
  const guest = { id: match.isHost ? 'guest' : 'me', name: match.isHost ? match.guestName || 'Speler 2' : 'Ik', type: match.isHost ? 'guest' : 'me' }
  const g = newGame({ kind: 'x01', players: [host, guest], config: { ...match.config, bullOff: false, online: { id: match.id, code: match.code, me } } })
  return withServer(g, match)
}

// Stand van de server overnemen (beurten, versie, status).
export function withServer(g, match) {
  return { ...g, inputs: Array.isArray(match.inputs) ? match.inputs : [], online: { version: match.version, status: match.status, updatedAt: match.updatedAt } }
}

// Mag ik nu gooien? Alleen als het spel loopt en ik aan de beurt ben.
export function myTurn(g, view) {
  const o = g?.config?.online
  return !!(o && view && !view.finished && view.current === o.me && g.online?.status !== 'cancelled')
}

// Laatste beurt terugnemen mag alleen als die van mij is (de ander heeft nog niet gegooid).
export function canUndoOnline(g) {
  const o = g?.config?.online
  if (!o || !g.inputs.length) return false
  const view = replayGame(g)
  const last = view.turns[view.turns.length - 1]
  return last?.player === o.me
}

// Instellingen die bij het maken van een wedstrijd mee naar de server gaan.
export function onlineConfig({ startScore = 501, legs = 1, sets = 1, out = 'double', inn = 'straight' } = {}) {
  return { startScore, legs, sets, out, in: inn, doubleOut: out === 'double', starter: Math.random() < 0.5 ? 0 : 1 }
}

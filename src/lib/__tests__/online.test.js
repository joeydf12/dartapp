import { describe, it, expect } from 'vitest'
import { gameFromMatch, withServer, myTurn, canUndoOnline, onlineConfig } from '../online.js'
import { replayGame, withInput, toPayload } from '../model.js'

const server = (o = {}) => ({ id: 'm1', code: 'ABC234', config: { ...onlineConfig({ startScore: 101 }), starter: 0 }, inputs: [], version: 1, status: 'playing', hostName: 'Joey', guestName: 'Sam', ...o })

describe('online X01', () => {
  it('host en gast zien dezelfde spelers in dezelfde volgorde, met zichzelf als "ik"', () => {
    const h = gameFromMatch(server({ isHost: true }))
    const g = gameFromMatch(server({ isHost: false }))
    expect(h.config.players.map(p => p.type)).toEqual(['me', 'guest'])
    expect(g.config.players.map(p => p.type)).toEqual(['guest', 'me'])
    expect(g.config.players[0].name).toBe('Joey')
    expect(h.id).not.toBe(g.id) // ieder bewaart een eigen spel
  })

  it('alleen wie aan de beurt is mag gooien; beurten van de server worden overgenomen', () => {
    let h = gameFromMatch(server({ isHost: true }))
    let g = gameFromMatch(server({ isHost: false }))
    expect(myTurn(h, replayGame(h))).toBe(true)
    expect(myTurn(g, replayGame(g))).toBe(false)
    // Host gooit 60; de server geeft versie 2 terug; de gast haalt die op.
    h = withInput(h, { mode: 'total', score: 60 })
    const m2 = server({ inputs: h.inputs, version: 2 })
    h = withServer(h, { ...m2, isHost: true })
    g = withServer(g, { ...m2, isHost: false })
    expect(replayGame(g).raw.remaining).toEqual([41, 101])
    expect(myTurn(g, replayGame(g))).toBe(true)
    expect(myTurn(h, replayGame(h))).toBe(false)
    // Host mag zijn eigen beurt nog terugnemen, de gast niet.
    expect(canUndoOnline(h)).toBe(true)
    expect(canUndoOnline(g)).toBe(false)
  })

  it('na afloop staat het spel bij beide spelers als gewone pvp-wedstrijd', () => {
    let h = gameFromMatch(server({ isHost: true }))
    h = withInput(h, { mode: 'total', score: 60 })
    h = withInput(h, { mode: 'total', score: 0 })
    h = withInput(h, { mode: 'total', score: 41, dartsAtFinish: 3, dartsAtDouble: 1 })
    const g = withServer(gameFromMatch(server({ isHost: false })), server({ inputs: h.inputs, version: 4, isHost: false }))
    const vh = replayGame(h), vg = replayGame(g)
    expect(vh.finished && vg.finished).toBe(true)
    expect(vh.winnerSide).toBe('me')
    expect(vg.winnerSide).toBe('opp')
    expect(toPayload({ ...g, finishedAt: 'x' }).game.result).toBe('lost')
    expect(toPayload(g).game.mode).toBe('pvp')
  })

  it('wie begint wordt geloot (0 of 1)', () => {
    const seen = new Set(Array.from({ length: 50 }, () => onlineConfig().starter))
    expect([...seen].sort()).toEqual([0, 1])
  })
})

// @vitest-environment jsdom
import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, act, cleanup, within } from '@testing-library/react'

vi.mock('../lib/api.js', () => ({
  api: { syncGame: vi.fn().mockResolvedValue({ ok: true }), deleteGame: vi.fn().mockResolvedValue(), getData: vi.fn(),
    onlineCreate: vi.fn(), onlineJoin: vi.fn(), onlineState: vi.fn(), onlineMove: vi.fn(), onlineLeave: vi.fn().mockResolvedValue() },
  getToken: () => 't', getUser: () => ({ displayName: 'Joey', username: 'joey' }), setSession: () => {}, clearSession: () => {},
}))
import { api } from '../lib/api.js'
import Play from '../pages/Play.jsx'
import Stats from '../pages/Stats.jsx'
import Online from '../pages/Online.jsx'
import Doubles from '../pages/Doubles.jsx'
import Analysis from '../pages/Analysis.jsx'
import { newGame, toPayload, withInput } from '../lib/model.js'
import { saveActive, loadActive, savePrefs } from '../lib/store.js'

const user = { displayName: 'Joey', username: 'joey' }
const btn = name => screen.getByRole('button', { name })

beforeEach(() => { localStorage.clear(); localStorage.setItem('dartapp.prefs', JSON.stringify({ askDarts: false, finishDarts: false })); vi.useFakeTimers(); location.hash = '#/play'; vi.clearAllMocks() })
afterEach(() => { cleanup(); vi.useRealTimers() })

const start = (o) => { saveActive(newGame(o)); return render(<Play user={user} />) }
const tick = async ms => { await act(async () => { vi.advanceTimersByTime(ms) }) }

describe('scherm: X01 tegen bot, totaalinvoer', () => {
  it('score invoeren, bot gooit terug, undo haalt beide beurten weg', async () => {
    start({ kind: 'x01', mode: 'bot', botLevel: 8, config: { startScore: 501, legs: 1, doubleOut: true, starter: 'me', entry: 'total' } })
    expect(screen.getAllByText('501').length).toBe(2)
    fireEvent.click(btn('100'))
    expect(screen.getByText('401')).toBeTruthy()
    expect(screen.getByText(/gooit…/)).toBeTruthy()
    await tick(1000)
    expect(loadActive().inputs.length).toBe(2)
    fireEvent.click(btn(/Ongedaan/))
    expect(loadActive().inputs.length).toBe(0)
    expect(api.syncGame).toHaveBeenCalled()
  })
  it('uitgooien vraagt hoeveel darts en hoeveel op de dubbel', async () => {
    start({ kind: 'x01', mode: 'solo', config: { startScore: 101, legs: 1, doubleOut: true, starter: 'me', entry: 'total' } })
    fireEvent.click(btn('60'))
    if (screen.queryByText(/op een dubbel/)) fireEvent.click(btn('0'))
    fireEvent.click(btn('41'))   // 101-60-41 → uit
    expect(screen.getByText(/hoeveel darts\?/)).toBeTruthy()
    fireEvent.click(btn('3'))
    expect(screen.getByText(/op een dubbel/)).toBeTruthy()
  })
  it('onmogelijke score wordt geweigerd', () => {
    start({ kind: 'x01', mode: 'solo', config: { startScore: 501, legs: 1, doubleOut: true, starter: 'me', entry: 'total' } })
    fireEvent.click(btn('1')); fireEvent.click(btn('7')); fireEvent.click(btn('9'))
    fireEvent.click(btn('OK'))
    expect(screen.getByText(/niet te gooien/)).toBeTruthy()
  })
})

describe('scherm: X01 per dart', () => {
  it('treble 20 + single 20 + mis maakt een beurt van 80', () => {
    start({ kind: 'x01', mode: 'solo', config: { startScore: 501, legs: 1, doubleOut: true, starter: 'me', entry: 'darts' } })
    fireEvent.click(btn('Treble')); fireEvent.click(screen.getAllByRole('button', { name: 'T20' })[1])   // raster
    fireEvent.click(screen.getAllByRole('button', { name: '20' })[0])                                       // snel-dart
    fireEvent.click(btn('Mis'))
    expect(screen.getAllByText('421').length).toBeGreaterThan(0)
    const turn = toPayload(loadActive()).turns[0]
    expect(turn.score).toBe(80)
    expect(turn.darts.length).toBe(3)
  })
  it('uitgooiroute is aan te tikken en telt darts op de dubbel', () => {
    start({ kind: 'x01', mode: 'solo', config: { startScore: 40, legs: 1, doubleOut: true, starter: 'me', entry: 'darts' } })
    expect(screen.getByText(/op D20/)).toBeTruthy()
    fireEvent.click(btn('Gooi D20'))
    const t = toPayload(loadActive()).turns[0]
    expect(t.isCheckout).toBe(true)
    expect(t.darts[0].doubleHit).toBe(true)
  })
})

describe('scherm: corrigeren en revanche', () => {
  const x01 = (startScore, extra = {}) => start({ kind: 'x01', mode: 'solo', config: { startScore, legs: 1, doubleOut: true, starter: 'me', entry: 'total', ...extra } })
  it('tik op een eerdere score om die te corrigeren', () => {
    x01(501)
    fireEvent.click(btn('60')); fireEvent.click(btn('100'))
    fireEvent.click(btn('Beurt 60 corrigeren'))
    expect(screen.getByText(/Beurt corrigeren/)).toBeTruthy()
    fireEvent.click(screen.getAllByRole('button', { name: '85' })[0])
    const turns = toPayload(loadActive()).turns
    expect(turns.map(t => t.score)).toEqual([85, 100])
    expect(turns[1].remainingAfter).toBe(316)
  })
  it('correctie die het verloop verandert wordt geweigerd', () => {
    x01(101)
    fireEvent.click(btn('60')); if (screen.queryByText(/op een dubbel/)) fireEvent.click(btn('0'))
    fireEvent.click(btn('26')); if (screen.queryByText(/op een dubbel/)) fireEvent.click(btn('0'))
    fireEvent.click(btn('Beurt 60 corrigeren'))
    fireEvent.click(screen.getAllByRole('button', { name: '1' }).at(-1)); fireEvent.click(screen.getAllByRole('button', { name: '0' }).at(-1)); fireEvent.click(screen.getAllByRole('button', { name: '1' }).at(-1))
    fireEvent.click(btn('OK'))            // 101 = uit → latere beurt past niet meer
    if (screen.queryByText(/hoeveel darts/i)) fireEvent.click(screen.getAllByRole('button', { name: '3' }).at(-1))
    if (screen.queryByText(/op een dubbel/)) fireEvent.click(screen.getAllByRole('button', { name: /^[0-3]$/ })[0])
    expect(screen.getByText(/past niet bij de rest|verandert het verloop/)).toBeTruthy()
    expect(toPayload(loadActive()).turns[0].score).toBe(60)
  })
  it('revanche start hetzelfde spel opnieuw', () => {
    x01(40)
    fireEvent.click(btn('Uit (40)')); fireEvent.click(btn('1'))
    const first = loadActive().id
    fireEvent.click(btn(/Nog een keer/))
    expect(loadActive().id).not.toBe(first)
    expect(loadActive().config.startScore).toBe(40)
    expect(loadActive().inputs.length).toBe(0)
  })
})

describe('scherm: X01 snelscoren', () => {
  const x01 = (startScore, extra = {}) => start({ kind: 'x01', mode: 'solo', config: { startScore, legs: 1, doubleOut: true, starter: 'me', entry: 'total', ...extra } })
  it('Uit-knop gooit de rest uit en vraagt het aantal darts', () => {
    x01(32)
    fireEvent.click(btn('Uit (32)'))
    expect(screen.getByText(/In hoeveel darts/)).toBeTruthy()
    fireEvent.click(btn('1'))   // 1 dart op D16: darts op de dubbel staat dan vast (1)
    const t = toPayload(loadActive()).turns[0]
    expect(t.isCheckout).toBe(true)
    expect(t.dartsThrown).toBe(1)
    expect(t.input.dartsAtDouble).toBe(1)
  })
  it('snelscore die bust zou geven is uitgeschakeld; Bust-knop werkt', () => {
    x01(50)
    expect(screen.queryByRole('button', { name: '60' })).toBeNull()   // vanaf 50 alleen snelscores die kunnen
    fireEvent.click(btn('Bust'))
    if (screen.queryByText(/op een dubbel/)) fireEvent.click(screen.getAllByRole('button', { name: /^[0-3]$/ })[0])
    const t = toPayload(loadActive()).turns[0]
    expect(t.isBust).toBe(true)
    expect(t.remainingAfter).toBe(50)
  })
  it('rest invoeren: 501, rest 401 → 100 gegooid', () => {
    x01(501)
    fireEvent.click(btn(/gegooid/))
    for (const d of '401') { const b = screen.getAllByRole('button', { name: d }); fireEvent.click(b[b.length - 1]) }   // toetsenblok (niet de snelscore 0)
    fireEvent.click(btn('OK'))
    expect(toPayload(loadActive()).turns[0].score).toBe(100)
  })
  it('vraagt darts op de dubbel als je op een dubbel kwam en het niet vaststaat', () => {
    x01(60)
    fireEvent.click(btn('26'))   // 60 → 34: onderweg kan je op 40/… hebben gestaan
    expect(screen.getByText(/op een dubbel/)).toBeTruthy()
  })
})

describe('scherm: andere spellen', () => {
  it('cricket solo: marks komen op het bord', () => {
    start({ kind: 'cricket', mode: 'solo', config: { starter: 'me' } })
    fireEvent.click(btn('Treble')); fireEvent.click(btn('20 (open)')); fireEvent.click(btn('Mis')); fireEvent.click(btn('Mis'))
    expect(screen.getAllByText('⊗').length).toBe(1)
    expect(btn('20 (dicht)')).toBeTruthy()   // solo: 20 is dicht
  })
  it('around the clock tegen bot: raak telt, bot reageert', async () => {
    start({ kind: 'around_clock', mode: 'bot', botLevel: 10, config: { starter: 'me' } })
    fireEvent.click(btn(/Raak 1/)); fireEvent.click(btn(/Raak 2/)); fireEvent.click(screen.getAllByRole('button', { name: 'Mis' })[0])
    expect(screen.getByText(/2\/21 ·/)).toBeTruthy()
    await tick(1000)
    expect(loadActive().inputs.length).toBe(2)
  })
  it("bob's 27: raak en mis", () => {
    start({ kind: 'bobs27', mode: 'solo', config: { starter: 'me' } })
    fireEvent.click(btn('2'))
    expect(screen.getByText('31')).toBeTruthy()  // 27 + 2×2
    fireEvent.click(btn('0'))
    expect(screen.getByText('27')).toBeTruthy()  // − D2 = 4
  })
})

describe('statistieken', () => {
  it('berekent uit opgeslagen data', async () => {
    let g = newGame({ kind: 'x01', mode: 'solo', config: { startScore: 101, legs: 1, doubleOut: true, starter: 'me', entry: 'darts' } })
    const T = (m, n) => ({ m, n })
    g = withInput(g, { mode: 'darts', darts: [T(3, 20), T(1, 1), T(0, 0)] })
    g = withInput(g, { mode: 'darts', darts: [T(0, 0), T(2, 20)] })
    g.finishedAt = new Date().toISOString()
    const p = toPayload(g)
    const data = { games: [p.game], turns: p.turns.map(t => ({ ...t, gameId: g.id })) }
    api.getData.mockResolvedValue(data)
    vi.useRealTimers()
    render(<Stats user={user} />)
    fireEvent.click(await screen.findByRole('tab', { name: 'X01' }))
    expect(await screen.findByText('Uitgooien')).toBeTruthy()
    expect(screen.getAllByText('33%').length).toBeGreaterThan(0)   // 1 van 3 dubbelkansen
    // Nieuwe tabbladen renderen met dezelfde data
    fireEvent.click(screen.getByRole('tab', { name: 'Voortgang' }))
    expect(await screen.findByText('Per maand')).toBeTruthy()
    expect(screen.getByText('Laatste spellen')).toBeTruthy()
    expect(screen.getByText('Vergelijk periodes')).toBeTruthy()
    expect(screen.getByText('Dubbels: training en wedstrijd')).toBeTruthy()
    expect(screen.getByText(/Jaaroverzicht/)).toBeTruthy()
    fireEvent.click(screen.getByRole('tab', { name: 'Records' }))
    expect(screen.getByText(/Mijlpalen/)).toBeTruthy()
    fireEvent.click(screen.getByRole('tab', { name: 'Scoren' }))
    expect(screen.getByText('10+')).toBeTruthy()
    fireEvent.click(screen.getByRole('tab', { name: 'Uitgooien' }))
    expect(screen.getByText('Per dubbel')).toBeTruthy()
    fireEvent.click(screen.getByRole('tab', { name: 'Inzicht' }))
    expect(screen.getByText('Tips uit je eigen cijfers')).toBeTruthy()
    fireEvent.click(screen.getByRole('tab', { name: 'Per dart' }))
    expect(screen.getByText(/Gemiste dubbels: waar landden ze/)).toBeTruthy()
  })
})

describe("statistieken: Bob's 27 officieel en doorspelen", () => {
  it('toont beide spelvormen naast elkaar en de dubbels-voortgang', async () => {
    const play = (playOn, hits) => {
      let g = newGame({ kind: 'bobs27', mode: 'solo', config: { starter: 'me', playOn } })
      for (const h of hits) g = withInput(g, { hits: h })
      g.finishedAt = new Date().toISOString()
      return toPayload(g)
    }
    const ps = [play(false, [0, 0, 0, 0, 0]), play(true, Array.from({ length: 21 }, (_, i) => (i % 3 === 0 ? 1 : 0)))]
    api.getData.mockResolvedValue({ games: ps.map(p => p.game), turns: ps.flatMap(p => p.turns.map(t => ({ ...t, gameId: p.game.id }))) })
    vi.useRealTimers()
    render(<Stats user={user} />)
    fireEvent.click(await screen.findByRole('tab', { name: "Bob's 27" }))
    expect(await screen.findByText('Officieel tegenover doorspelen')).toBeTruthy()
    expect(screen.getByText('Dubbels: training en wedstrijd')).toBeTruthy()
    expect(screen.getByText('Dubbels per week')).toBeTruthy()
    expect(screen.getAllByText('af bij D5').length).toBeGreaterThan(0)   // officieel: 5× mis → af op D5
  })
})

describe('scherm: welke pijlen gooide je (na een totaalscore)', () => {
  const x01 = () => start({ kind: 'x01', mode: 'solo', config: { startScore: 501, legs: 1, doubleOut: true, starter: 'me', entry: 'total' } })
  const lastInput = () => loadActive().inputs.at(-1)
  beforeEach(() => savePrefs({ askDarts: true }))

  it('klopt: de voorgestelde pijlen worden bij de beurt bewaard', () => {
    x01()
    fireEvent.click(btn('45'))
    expect(screen.getByText('Heb je dit gegooid?')).toBeTruthy()
    expect(screen.getByText('S20 · S20 · S5')).toBeTruthy()
    fireEvent.click(btn(/Klopt$/))
    expect(lastInput()).toMatchObject({ score: 45, guessPick: 'first', guess: [{ m: 1, n: 20 }, { m: 1, n: 20 }, { m: 1, n: 5 }] })
    expect(screen.queryByText('Heb je dit gegooid?')).toBeNull()
    expect(screen.getByText('456')).toBeTruthy()
  })
  it('klopt niet: vijf andere mogelijkheden, of zelf invullen', () => {
    x01()
    fireEvent.click(btn('45'))
    fireEvent.click(btn(/Klopt niet/))
    const alts = screen.getByText('Was het een van deze?').parentElement.querySelectorAll('.guess-alts .btn')
    expect(alts.length).toBe(5)
    fireEvent.click(btn(/Vul zelf in/))
    fireEvent.click(btn('Treble')); fireEvent.click(btn('T5'))
    fireEvent.click(btn('15')); fireEvent.click(btn('15'))
    expect(lastInput()).toMatchObject({ guessPick: 'own', guess: [{ m: 3, n: 5 }, { m: 1, n: 15 }, { m: 1, n: 15 }], guessRejected: [{ m: 1, n: 20 }, { m: 1, n: 20 }, { m: 1, n: 5 }] })
  })
  it('klopt niet en dan overslaan: de app onthoudt wat niet klopte', () => {
    x01()
    fireEvent.click(btn('45'))
    fireEvent.click(btn(/Klopt niet/))
    fireEvent.click(screen.getAllByRole('button', { name: 'Overslaan' })[0])
    expect(lastInput()).toMatchObject({ guessSkipped: true, guessRejected: [{ m: 1, n: 20 }, { m: 1, n: 20 }, { m: 1, n: 5 }] })
    expect(lastInput().guess).toBeUndefined()
  })
  it('zelf invullen moet optellen tot de score', () => {
    x01()
    fireEvent.click(btn('45'))
    fireEvent.click(btn(/Klopt niet/)); fireEvent.click(btn(/Vul zelf in/))
    fireEvent.click(btn('20')); fireEvent.click(btn('20')); fireEvent.click(btn('1'))
    expect(screen.getByText(/Samen 41, niet 45/)).toBeTruthy()
    expect(lastInput().guess).toBeUndefined()
  })
  it('overslaan, en niet vragen op 100 of lager', () => {
    start({ kind: 'x01', mode: 'solo', config: { startScore: 101, legs: 1, doubleOut: true, starter: 'me', entry: 'total' } })
    fireEvent.click(btn('45'))                       // 101 → 56: rest vooraf boven de 100, dus vragen
    fireEvent.click(btn('Overslaan'))
    expect(lastInput().guessSkipped).toBe(true)
    fireEvent.click(btn('26'))                       // rest vooraf 56: niet vragen
    expect(screen.queryByText('Heb je dit gegooid?')).toBeNull()
  })
})

describe('schermen: dubbels en analyse', () => {
  const T = (m, n) => ({ m, n })
  const x01 = at => {
    let g = newGame({ kind: 'x01', mode: 'solo', config: { startScore: 101, legs: 1, doubleOut: true, starter: 'me', entry: 'darts' } })
    g = withInput(g, { mode: 'darts', darts: [T(3, 20), T(1, 1), T(0, 0)] })      // 101 → 40
    g = withInput(g, { mode: 'darts', darts: [T(1, 20), T(0, 0), T(2, 10)] })      // S20 → 20, mis, D10 raak
    g.startedAt = g.finishedAt = at
    return toPayload(g)
  }
  const bobs = at => {
    let g = newGame({ kind: 'bobs27', mode: 'solo', config: { starter: 'me', playOn: true } })
    for (let i = 0; i < 21; i++) g = withInput(g, { hits: i % 2 })
    g.startedAt = g.finishedAt = at
    return toPayload(g)
  }
  const load = ps => api.getData.mockResolvedValue({ games: ps.map(p => p.game), turns: ps.flatMap(p => p.turns.map(t => ({ ...t, gameId: p.game.id }))) })

  it('dubbelspagina toont pogingen en raak per dubbel, wedstrijd en training', async () => {
    load([x01(new Date().toISOString()), bobs(new Date().toISOString())])
    vi.useRealTimers()
    render(<Doubles user={user} />)
    expect(await screen.findByText('Alle dubbels: pogingen en raak')).toBeTruthy()
    expect(screen.getByText('in wedstrijden')).toBeTruthy()
    expect(screen.getByText('Hoe je de dubbel mist')).toBeTruthy()
    fireEvent.click(btn('Training'))
    expect((await screen.findAllByText(/1× Bob's 27/)).length).toBeGreaterThan(0)
    expect(screen.queryByText('in wedstrijden')).toBeNull()
  })
  it('analyse toont 100 genummerde cijfers', async () => {
    load(Array.from({ length: 7 }, (_, i) => x01(new Date(Date.now() - (7 - i) * 864e5).toISOString())))
    vi.useRealTimers()
    render(<Analysis user={user} />)
    expect(await screen.findByText('Alle 100 cijfers')).toBeTruthy()
    expect(screen.getByText('Gemiddelde (3 pijlen)')).toBeTruthy()
    expect(screen.getByText('100')).toBeTruthy()
    expect(screen.getByText(/Wat valt op in je laatste 5/)).toBeTruthy()
    fireEvent.click(btn('Dubbels'))
    expect(screen.getByText('D10 raak')).toBeTruthy()
    expect(screen.queryByText('Gemiddelde (3 pijlen)')).toBeNull()
  })
})

describe('scherm: online', () => {
  const match = o => ({ id: 'm1', code: 'ABC234', config: { startScore: 101, legs: 1, sets: 1, out: 'double', in: 'straight', doubleOut: true, starter: 0 }, inputs: [], version: 1, status: 'playing', hostName: 'Joey', guestName: 'Sam', ...o })
  it('meedoen met een code start het spel; je kunt pas gooien als je aan de beurt bent', async () => {
    api.onlineJoin.mockResolvedValue(match({ isHost: false }))
    api.onlineState.mockResolvedValue(match({ isHost: false }))
    render(<Online user={user} />)
    fireEvent.click(screen.getByRole('tab', { name: 'Meedoen' }))
    fireEvent.change(screen.getByLabelText('Code'), { target: { value: 'abc234' } })
    await act(async () => { fireEvent.click(btn('Meedoen')) })
    expect(api.onlineJoin).toHaveBeenCalledWith('ABC234')
    expect(location.hash).toBe('#/play')
    cleanup()
    render(<Play user={user} />)
    expect(screen.getByText(/Joey is aan de beurt/)).toBeTruthy()
    // Host gooit 60: na het ophalen ben ik aan de beurt.
    const host = { id: 'i1', at: 'x', mode: 'total', score: 60, dartsAtDouble: 0 }
    api.onlineState.mockResolvedValue(match({ isHost: false, inputs: [host], version: 2 }))
    await tick(1600)
    expect(screen.queryByText(/is aan de beurt/)).toBeNull()
    api.onlineMove.mockImplementation(async (id, v, inputs) => match({ isHost: false, inputs, version: v + 1 }))
    await act(async () => { fireEvent.click(btn('26')) })
    expect(api.onlineMove).toHaveBeenCalledWith('m1', 2, expect.any(Array), false)
    expect(api.onlineMove.mock.calls[0][2].length).toBe(2)
  })
  it('wedstrijd maken toont de code', async () => {
    api.onlineCreate.mockResolvedValue(match({ isHost: true, status: 'waiting', guestName: null }))
    render(<Online user={user} />)
    await act(async () => { fireEvent.click(btn('Maak code')) })
    expect(screen.getByText('ABC234')).toBeTruthy()
    expect(screen.getByText(/Wachten op je tegenstander/)).toBeTruthy()
  })
})

describe('scherm: pijlen invullen bij trainen', () => {
  const lastInput = () => loadActive().inputs.at(-1)
  beforeEach(() => savePrefs({ askDarts: true }))

  it('Score Training: na elke beurt de pijlen voorspellen en bevestigen', () => {
    start({ kind: 'score_training', mode: 'solo', config: { rounds: 3, starter: 'me' } })
    fireEvent.click(btn('45'))
    expect(screen.getByText('Heb je dit gegooid?')).toBeTruthy()
    fireEvent.click(btn(/Klopt$/))
    expect(lastInput()).toMatchObject({ score: 45, guessPick: 'first' })
    expect(lastInput().guess).toHaveLength(3)
    // Lage score: ook vragen (bij trainen telt elke beurt).
    fireEvent.click(btn('26'))
    expect(screen.getByText('Heb je dit gegooid?')).toBeTruthy()
    fireEvent.click(screen.getAllByRole('button', { name: 'Overslaan' })[0])
    expect(lastInput()).toMatchObject({ guessSkipped: true })
    expect(screen.getByText(/pijlen bekend/)).toBeTruthy()
  })

  it('Score Training per dart', () => {
    start({ kind: 'score_training', mode: 'solo', config: { rounds: 3, starter: 'me', entry: 'darts' } })
    fireEvent.click(screen.getAllByRole('button', { name: 'T20' })[0])
    fireEvent.click(screen.getAllByRole('button', { name: '5' })[0]); fireEvent.click(screen.getAllByRole('button', { name: '1' })[0])
    expect(lastInput()).toMatchObject({ mode: 'darts' })
    expect(screen.queryByText('Heb je dit gegooid?')).toBeNull()
  })

  it('X01: bij uitgooien vanzelf per pijl', () => {
    savePrefs({ askDarts: false, finishDarts: true })
    start({ kind: 'x01', mode: 'solo', config: { startScore: 81, legs: 1, doubleOut: true, starter: 'me', entry: 'total' } })
    expect(screen.getByText(/tik je pijlen één voor één/)).toBeTruthy()
  })
})

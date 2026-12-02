import { describe, it, expect } from 'vitest'
import { homography, applyH, boardHit, calibrate, CALIB_TARGETS, largestBlob, tipOf, createDetector, R } from '../camera.js'

describe('camera: bord-meetkunde', () => {
  it('vakken op millimeters', () => {
    expect(boardHit(0, 0)).toEqual({ m: 2, n: 25 })
    expect(boardHit(10, 0)).toEqual({ m: 1, n: 25 })
    expect(boardHit(0, -103)).toEqual({ m: 3, n: 20 })   // T20
    expect(boardHit(0, -166)).toEqual({ m: 2, n: 20 })   // D20
    expect(boardHit(0, -60)).toEqual({ m: 1, n: 20 })
    expect(boardHit(103, 0)).toEqual({ m: 3, n: 6 })
    expect(boardHit(0, 166)).toEqual({ m: 2, n: 3 })
    expect(boardHit(-166, 0)).toEqual({ m: 2, n: 11 })
    expect(boardHit(0, -175)).toEqual({ m: 0, n: 0 })
    // net rechts van 20 is 1 (18° per vak, grens op 9°)
    const a = (10 * Math.PI) / 180
    expect(boardHit(Math.sin(a) * 60, -Math.cos(a) * 60).n).toBe(1)
    const b = (-10 * Math.PI) / 180
    expect(boardHit(Math.sin(b) * 60, -Math.cos(b) * 60).n).toBe(5)
  })

  it('homografie zet een scheef camerabeeld recht', () => {
    // Bord gezien van schuin onder: punten in beeld (0..1).
    const img = [[0.5, 0.12], [0.86, 0.5], [0.5, 0.82], [0.14, 0.5]]
    const H = homography(img, CALIB_TARGETS.map(t => [t.x, t.y]))
    for (let i = 0; i < 4; i++) {
      const [x, y] = applyH(H, ...img[i])
      expect(x).toBeCloseTo(CALIB_TARGETS[i].x, 6); expect(y).toBeCloseTo(CALIB_TARGETS[i].y, 6)
    }
    const cal = calibrate(img)
    expect(cal.hit(0.5, 0.47).n).toBe(25) // midden van het beeld ≈ bull
  })
})

describe('camera: herkennen', () => {
  const W = 80, H = 60
  const frame = (darts = []) => {
    const g = new Uint8Array(W * H).fill(40)
    for (const [x0, y0, len] of darts) for (let k = 0; k < len; k++) for (let dx = 0; dx < 2; dx++) g[(y0 + k) * W + x0 + dx] = 220
    return g
  }
  it('grootste vlek en de punt (camera onder: flights steken omhoog uit, punt is de onderkant)', () => {
    const g = frame([[30, 20, 10]])
    const mask = g.map(v => (v > 100 ? 1 : 0))
    const blob = largestBlob(mask, W, H)
    expect(blob.length).toBe(20)
    const [x, y] = tipOf(blob, 'below')
    expect(y).toBe(29.5); expect(x).toBeGreaterThanOrEqual(30)
    expect(tipOf(blob, 'above')[1]).toBe(20.5)
    expect(tipOf(blob, [0.2, 1])[1]).toBe(20.5) // richting als vector
  })
  it('een nieuwe dart wordt gemeld zodra het beeld weer stilstaat', () => {
    const d = createDetector({ w: W, h: H, stillFrames: 2 })
    expect(d.frame(frame())).toBeNull()           // referentie
    expect(d.frame(frame([[30, 20, 10]]))).toBeNull() // beweging
    expect(d.frame(frame([[30, 20, 10]]))).toBeNull() // stil 1
    const ev = d.frame(frame([[30, 20, 10]]))         // stil 2 → dart
    expect(ev.event).toBe('dart'); expect(ev.tip[1]).toBe(29.5)
    // Tweede dart ernaast: alleen de nieuwe telt.
    d.frame(frame([[30, 20, 10], [50, 30, 8]])); d.frame(frame([[30, 20, 10], [50, 30, 8]]))
    const ev2 = d.frame(frame([[30, 20, 10], [50, 30, 8]]))
    expect(ev2.event).toBe('dart'); expect(ev2.tip[0]).toBeGreaterThanOrEqual(50)
  })
  it('grote verandering (darts eruit, iemand voor het bord) = opnieuw beginnen', () => {
    const d = createDetector({ w: W, h: H, stillFrames: 1 })
    d.frame(frame())
    const big = new Uint8Array(W * H).fill(200)
    d.frame(big)
    expect(d.frame(big)).toEqual({ event: 'clear' })
  })
  it('maten kloppen met het officiële bord', () => {
    expect(R.doubleOut).toBe(170); expect(R.trebleIn).toBe(99)
  })
})

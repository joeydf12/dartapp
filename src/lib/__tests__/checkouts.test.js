import { describe, it, expect, afterEach } from 'vitest'
import { checkoutHint, checkoutRoute, setFavouriteDouble } from '../darts/checkouts.js'
import { loadPrefs } from '../store.js'

describe('uitgooi-tips met een favoriete dubbel', () => {
  afterEach(() => setFavouriteDouble(null))
  it('kiest D16 als dat met een single-opzet kan', () => {
    setFavouriteDouble(16)
    expect(checkoutHint(48)).toBe('S16 · D16')
    expect(checkoutHint(52)).toBe('S20 · D16')
    expect(checkoutHint(41)).toBe('S9 · D16')
    expect(checkoutHint(80)).toBe('T16 · D16')
    expect(checkoutHint(112)).toBe('T20 · S20 · D16')
    expect(checkoutHint(32)).toBe('D16')
  })
  it('blijft bij korte en veilige routes', () => {
    setFavouriteDouble(16)
    expect(checkoutHint(40)).toBe('D20')            // direct op een dubbel blijft direct
    expect(checkoutHint(56)).toBe('S16 · D20')      // single-opzet gaat vóór een treble naar D16
    expect(checkoutHint(100)).toBe('T20 · D20')
    expect(checkoutHint(170)).toBe('T20 · T20 · Bull')
  })
  it('geen dubbel of bull als opzet als het ook met een treble kan', () => {
    for (const fav of [null, 16]) {
      setFavouriteDouble(fav)
      expect(checkoutHint(64)).not.toMatch(/Bull|^D/)
      for (let r = 2; r <= 170; r++) {
        const rt = checkoutRoute(r)
        if (rt) expect(rt.reduce((a, d) => a + d.m * d.n, 0)).toBe(r)
      }
    }
  })
  it('staat in de app standaard op D16', () => {
    expect(loadPrefs().favDouble).toBe(16)
  })
})

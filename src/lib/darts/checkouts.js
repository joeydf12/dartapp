// ── Uitgooi-hints (170 en lager, dubbel uit) ─────────────────────────────────
// Berekend in plaats van een handgeschreven tabel, zodat elke restscore een
// route heeft. Voorkeur: zo min mogelijk darts; daarna een veilige opzet
// (single vóór treble) en een "fijne" dubbel (D20, D16, D18, ...).

import { dartLabel, isOnDouble } from './rules.js'

const DOUBLE_PREF = [20, 16, 18, 12, 10, 8, 19, 17, 15, 14, 13, 11, 9, 7, 6, 4, 5, 3, 2, 1, 25]
const SETUP_PREF = [
  ...[20, 19, 18, 17, 16, 15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map(n => ({ m: 1, n })),
  { m: 1, n: 25 },
  ...[20, 19, 18, 17, 16, 15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map(n => ({ m: 3, n })),
  { m: 2, n: 25 },
  ...[20, 19, 18, 17, 16, 15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map(n => ({ m: 2, n })),
]
// Eerste dart van een 3-darts finish: zo veel mogelijk scoren.
const FIRST_PREF = [
  ...[20, 19, 18, 17, 16, 15, 14, 13, 12, 11, 10].map(n => ({ m: 3, n })),
  { m: 2, n: 25 }, { m: 1, n: 25 },
  ...[9, 8, 7, 6, 5, 4, 3, 2, 1].map(n => ({ m: 3, n })),
  ...[20, 19, 18, 17, 16, 15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map(n => ({ m: 1, n })),
]

const pts = d => d.m * d.n
const finishDart = r => (r === 50 ? { m: 2, n: 25 } : { m: 2, n: r / 2 })
// Favoriete dubbel (instelling) gaat vóór de standaardvolgorde. In de app staat hij standaard
// op D16 (zie store.js); zonder instelling geldt de gewone volgorde.
let favourite = null
export function setFavouriteDouble(n) { favourite = Number.isInteger(n) ? n : null }
const doubleRank = r => {
  const n = r === 50 ? 25 : r / 2
  if (favourite && n === favourite) return -1
  return DOUBLE_PREF.indexOf(n)
}

function twoDart(rem) {
  return twoDartBest(rem)?.route || null
}
function twoDartBest(rem) {
  let best = null
  for (const [i, d] of SETUP_PREF.entries()) {
    const r = rem - pts(d)
    if (r < 2 || !isOnDouble(r)) continue
    // Single-opzet wint van treble, treble van een dubbel als opzet; uitgooien op de bull pas als
    // het niet anders kan. Binnen een soort telt de dubbel het zwaarst.
    const key = (d.m === 1 ? 0 : d.m === 3 || d.n === 25 ? 1000 : 2000) + (r === 50 ? 1500 : 0) + doubleRank(r) * 50 + i
    if (!best || key < best.key) best = { key, single: d.m === 1, route: [d, finishDart(r)] }
  }
  return best
}

const endsOnFavourite = route => !!favourite && !!route && route[route.length - 1].n === favourite
// Voor een 3-darts finish: kan een andere zware eerste pijl je naar je favoriete dubbel brengen,
// met een single als opzet (of meteen op de dubbel)? Dan liever die route.
const FAV_FIRST = [20, 19, 18, 17, 16].map(n => ({ m: 3, n }))
function favouriteThree(remaining) {
  for (const d of FAV_FIRST) {
    const r = remaining - pts(d)
    if (r < 2) continue
    if (isOnDouble(r) && (r === 50 ? 25 : r / 2) === favourite) return [d, finishDart(r)]
    const two = twoDartBest(r)
    if (two?.single && endsOnFavourite(two.route)) return [d, ...two.route]
  }
  return null
}

export function checkoutRoute(remaining, dartsLeft = 3) {
  if (!Number.isInteger(remaining) || remaining < 2 || remaining > 170) return null
  if (isOnDouble(remaining)) return [finishDart(remaining)]
  if (dartsLeft >= 2) {
    const two = twoDart(remaining)
    if (two) return two
  }
  if (dartsLeft >= 3) {
    const fav = favourite ? favouriteThree(remaining) : null
    if (fav) return fav
    for (const d of FIRST_PREF) {
      const r = remaining - pts(d)
      if (r < 2) continue
      if (isOnDouble(r)) return [d, finishDart(r)]
      const two = twoDart(r)
      if (two) return [d, ...two]
    }
  }
  return null
}

export function checkoutHint(remaining, dartsLeft = 3) {
  const route = checkoutRoute(remaining, dartsLeft)
  return route ? route.map(dartLabel).join(' · ') : null
}

// Welke buren van je eerste (single) pijl laten je bust gaan? Bijv. 7 → S3: de 17 en 19 ernaast = bust.
const BOARD_RING = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5]
export function bustNeighbours(remaining, dart) {
  if (!dart || dart.m !== 1 || dart.n === 25 || remaining > 60) return []
  const i = BOARD_RING.indexOf(dart.n)
  if (i < 0) return []
  return [BOARD_RING[(i + 19) % 20], BOARD_RING[(i + 1) % 20]].filter(n => remaining - n < 2)
}

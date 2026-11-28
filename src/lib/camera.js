// ── Scoren met de camera (beta) ─────────────────────────────────────────────
// Eén telefooncamera voor het bord. Werkwijze:
//  1. Kalibreren: de speler tikt 4 punten aan op het beeld (buitenrand van de
//     dubbel bij 20, 6, 3 en 11). Daaruit volgt een homografie beeld → bord (mm).
//  2. Herkennen: de app houdt een "leeg" referentiebeeld bij. Verandert het beeld
//     en staat het daarna weer stil, dan is er een dart bij gekomen. Het nieuwe
//     stukje (blob) is de dart; de punt ligt aan de kant van het bord, dus de
//     uiterste pixel weg van de camera (zie tipOf).
//  3. De punt gaat via de homografie naar bord-millimeters en daarmee naar een vak.
// Alles hieronder is pure rekenwerk (getest); de camera zelf zit in CameraInput.jsx.

export const BOARD_ORDER = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5]
// Officiële maten (mm, straal vanaf het midden).
export const R = { bull: 6.35, outerBull: 15.9, trebleIn: 99, trebleOut: 107, doubleIn: 162, doubleOut: 170 }
// Kalibratiepunten op het bord: buitenrand dubbel midden van 20, 6, 3, 11 (y omlaag).
export const CALIB_TARGETS = [
  { label: 'dubbel 20 (boven)', x: 0, y: -R.doubleOut },
  { label: 'dubbel 6 (rechts)', x: R.doubleOut, y: 0 },
  { label: 'dubbel 3 (onder)', x: 0, y: R.doubleOut },
  { label: 'dubbel 11 (links)', x: -R.doubleOut, y: 0 },
]

// ── Homografie (4 punten) ────────────────────────────────────────────────────
// src/dst: [[x, y] × 4] → 3×3 matrix (rij voor rij, h33 = 1).
export function homography(src, dst) {
  const A = [], b = []
  for (let i = 0; i < 4; i++) {
    const [x, y] = src[i], [u, v] = dst[i]
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u)
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v)
  }
  const h = solve(A, b)
  return h ? [...h, 1] : null
}
export function applyH(H, x, y) {
  const w = H[6] * x + H[7] * y + H[8]
  return [(H[0] * x + H[1] * y + H[2]) / w, (H[3] * x + H[4] * y + H[5]) / w]
}
// Gauss-eliminatie met pivotering.
function solve(A, b) {
  const n = b.length, M = A.map((r, i) => [...r, b[i]])
  for (let c = 0; c < n; c++) {
    let p = c
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r
    if (Math.abs(M[p][c]) < 1e-12) return null
    ;[M[c], M[p]] = [M[p], M[c]]
    for (let r = 0; r < n; r++) {
      if (r === c) continue
      const f = M[r][c] / M[c][c]
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]
    }
  }
  return M.map((r, i) => r[n] / r[i])
}

// ── Bord-millimeters → dart ──────────────────────────────────────────────────
export function boardHit(x, y) {
  const r = Math.hypot(x, y)
  if (r <= R.bull) return { m: 2, n: 25 }
  if (r <= R.outerBull) return { m: 1, n: 25 }
  if (r > R.doubleOut) return { m: 0, n: 0 }
  const deg = ((Math.atan2(x, -y) * 180) / Math.PI + 360 + 9) % 360 // 0 = midden van 20, met de klok mee
  const n = BOARD_ORDER[Math.floor(deg / 18) % 20]
  const m = r >= R.doubleIn ? 2 : r >= R.trebleIn && r <= R.trebleOut ? 3 : 1
  return { m, n }
}

// Kalibratie (punten in beeld, 0..1) → functie beeldpunt → dart.
export function calibrate(points) {
  if (!points || points.length !== 4) return null
  const H = homography(points, CALIB_TARGETS.map(t => [t.x, t.y]))
  if (!H || H.some(v => !Number.isFinite(v))) return null
  return { H, toBoard: (x, y) => applyH(H, x, y), hit: (x, y) => boardHit(...applyH(H, x, y)) }
}

// ── Beeldverschil ────────────────────────────────────────────────────────────
// Grijswaarden (Uint8 per pixel) uit RGBA.
export function toGray(rgba, out = new Uint8Array(rgba.length / 4)) {
  for (let i = 0, j = 0; j < out.length; i += 4, j++) out[j] = (rgba[i] * 77 + rgba[i + 1] * 150 + rgba[i + 2] * 29) >> 8
  return out
}
// Masker van pixels die meer dan `thr` verschillen; geeft ook het aantal terug.
export function diffMask(a, b, thr = 28, out = new Uint8Array(a.length)) {
  let n = 0
  for (let i = 0; i < a.length; i++) { const d = a[i] > b[i] ? a[i] - b[i] : b[i] - a[i]; if (d > thr) { out[i] = 1; n++ } else out[i] = 0 }
  return { mask: out, count: n }
}
// Grootste samenhangende vlek (4-buren).
export function largestBlob(mask, w, h) {
  const seen = new Uint8Array(mask.length)
  let best = null
  const stack = []
  for (let s = 0; s < mask.length; s++) {
    if (!mask[s] || seen[s]) continue
    const pts = []
    stack.push(s); seen[s] = 1
    while (stack.length) {
      const i = stack.pop(); pts.push(i)
      const x = i % w, y = (i / w) | 0
      if (x > 0 && mask[i - 1] && !seen[i - 1]) { seen[i - 1] = 1; stack.push(i - 1) }
      if (x < w - 1 && mask[i + 1] && !seen[i + 1]) { seen[i + 1] = 1; stack.push(i + 1) }
      if (y > 0 && mask[i - w] && !seen[i - w]) { seen[i - w] = 1; stack.push(i - w) }
      if (y < h - 1 && mask[i + w] && !seen[i + w]) { seen[i + w] = 1; stack.push(i + w) }
    }
    if (!best || pts.length > best.length) best = pts
  }
  return best ? best.map(i => [i % w, (i / w) | 0]) : []
}
// De punt van de dart: de uiterste pixel weg van de camera. Staat de camera onder
// het bord, dan steken de flights naar beneden uit en zit de punt bovenaan de vlek.
// Gemiddelde van de paar uiterste pixels, voor rust.
export function tipOf(pts, cameraAt = 'below') {
  if (!pts.length) return null
  const key = { below: p => p[1], above: p => -p[1], left: p => -p[0], right: p => p[0], front: p => p[1] }[cameraAt] || (p => p[1])
  const sorted = [...pts].sort((a, b) => key(a) - key(b))
  const k = Math.max(1, Math.min(4, Math.round(sorted.length * 0.02)))
  const top = sorted.slice(0, k)
  return [top.reduce((a, p) => a + p[0], 0) / k, top.reduce((a, p) => a + p[1], 0) / k]
}

// ── Toestand: wanneer is er een dart bij gekomen? ────────────────────────────
// Eenvoudige toestandsmachine per frame. Geeft { event, ... } terug:
//   'dart'   → nieuwe dart op positie tip (beeldpixels)
//   'clear'  → bord veranderd en weer stil zonder losse dart (darts eruit gehaald)
//   null     → niets
export function createDetector({ w, h, minFrac = 0.0004, maxDartFrac = 0.03, stillFrames = 3, cameraAt = 'below' } = {}) {
  let ref = null, prev = null, still = 0, moving = false
  const total = w * h
  return {
    get hasRef() { return !!ref },
    setRef(gray) { ref = Uint8Array.from(gray); prev = Uint8Array.from(gray); still = 0; moving = false },
    setCamera(at) { cameraAt = at },
    frame(gray) {
      if (!ref) { this.setRef(gray); return null }
      const motion = diffMask(prev, gray, 22).count / total
      prev = Uint8Array.from(gray)
      if (motion > 0.002) { moving = true; still = 0; return null }
      if (!moving) return null
      if (++still < stillFrames) return null
      moving = false
      const { mask, count } = diffMask(ref, gray)
      const frac = count / total
      if (frac < minFrac) return null // ruis: niets bijgekomen
      if (frac > maxDartFrac) { this.setRef(gray); return { event: 'clear' } }
      const blob = largestBlob(mask, w, h)
      if (blob.length < minFrac * total) return null
      const tip = tipOf(blob, cameraAt)
      this.setRef(gray)
      return { event: 'dart', tip, size: blob.length }
    },
  }
}

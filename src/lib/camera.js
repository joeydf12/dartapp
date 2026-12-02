// ── Scoren met de camera (beta) ─────────────────────────────────────────────
// Eén telefooncamera voor het bord. Werkwijze:
//  1. Kalibreren: de speler tikt 4 punten aan op het beeld (buitenrand van de
//     dubbel bij 20, 6, 3 en 11). Daaruit volgt een homografie beeld → bord (mm).
//  2. Uit de 4 punten volgt ook de stand van de camera (cameraPose): daarmee weet de
//     app in welke richting een dart in beeld uitsteekt, zonder dat je hoeft op te
//     geven waar de camera staat.
//  3. Herkennen: alleen het stuk beeld rond het bord wordt geanalyseerd (boardRoi),
//     op hogere resolutie. De app houdt een "leeg" referentiebeeld bij. Is er een
//     vlek bij gekomen en staat het beeld stil, dan is dat de dart. De punt is het
//     uiteinde van de vlek tegenover de kant waar de flights uitsteken (tipOf).
//  4. De punt gaat via de homografie naar bord-millimeters en daarmee naar een vak.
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
// ar = breedte/hoogte van het camerabeeld (nodig om de camerastand te schatten).
export function calibrate(points, ar = 4 / 3) {
  if (!points || points.length !== 4) return null
  const board = CALIB_TARGETS.map(t => [t.x, t.y])
  const H = homography(points, board)
  const Hb = homography(board, points)
  if (!H || !Hb || [...H, ...Hb].some(v => !Number.isFinite(v))) return null
  const pose = cameraPose(Hb, ar)
  const toBoard = (x, y) => applyH(H, x, y)
  const toImage = (x, y) => applyH(Hb, x, y)
  return {
    H, Hb, pose, toBoard, toImage,
    hit: (x, y) => boardHit(...toBoard(x, y)),
    // Richting (in beeld, 0..1-coördinaten) waarin een dart vanaf bordpunt onder (x,y) uitsteekt.
    dartDir: (x, y) => (pose ? pose.dirAt(...toBoard(x, y)) : null),
    // Rechthoek (0..1) rond het bord inclusief nummerring, voor de analyse.
    roi: (margin = 0.04) => boardRoi(Hb, margin),
  }
}

// Kader rond het bord in beeldcoördinaten (0..1).
export function boardRoi(Hb, margin = 0.04, radius = 215) {
  let x0 = 1, y0 = 1, x1 = 0, y1 = 0
  for (let a = 0; a < 360; a += 10) {
    const t = (a * Math.PI) / 180
    const [x, y] = applyH(Hb, radius * Math.sin(t), -radius * Math.cos(t))
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y)
  }
  x0 = Math.max(0, x0 - margin); y0 = Math.max(0, y0 - margin); x1 = Math.min(1, x1 + margin); y1 = Math.min(1, y1 + margin)
  return x1 > x0 && y1 > y0 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : { x: 0, y: 0, w: 1, h: 1 }
}

// Camerastand uit de homografie bord → beeld (Zhang): brandpuntsafstand, rotatie,
// positie. Hoofdpunt = midden van het beeld, vierkante pixels. Werkt in
// coördinaten in eenheden van de beeldhoogte, midden = (0,0).
export function cameraPose(Hb, ar = 4 / 3, fHint = null) {
  // Beeld (0..1) → gecentreerd: u = (x−½)·ar, v = y−½
  const A = [ar, 0, -ar / 2, 0, 1, -0.5, 0, 0, 1]
  const M = mul3(A, Hb)
  const [h11, h12, h13, h21, h22, h23, h31, h32, h33] = M
  const cands = []
  const d1 = h31 * h32
  if (Math.abs(d1) > 1e-12) cands.push(-(h11 * h12 + h21 * h22) / d1)
  const d2 = h31 * h31 - h32 * h32
  if (Math.abs(d2) > 1e-12) cands.push((h12 * h12 + h22 * h22 - h11 * h11 - h21 * h21) / d2)
  // Gangbare telefooncamera (hoofdlens, geen zoom): brandpunt ≈ 0,8 × de lange zijde.
  // De schatting uit de homografie is bij een camera recht voor het bord onbetrouwbaar,
  // dus alleen gebruiken als hij in een redelijk bereik ligt (zoom: tot ~3×).
  const long = Math.max(ar, 1), prior = 0.8 * long
  const ok = cands.filter(f2 => f2 > (0.55 * long) ** 2 && f2 < (2.6 * long) ** 2).map(Math.sqrt)
  const est = ok.length ? ok.reduce((a, b) => a + b, 0) / ok.length : null
  const f = fHint ?? (est == null ? prior : est)
  const k = v => [v[0] / f, v[1] / f, v[2]]
  let r1 = k([h11, h21, h31]), r2 = k([h12, h22, h32]), t = k([h13, h23, h33])
  let lam = 2 / (Math.hypot(...r1) + Math.hypot(...r2))
  if (t[2] < 0) lam = -lam // bord vóór de camera
  r1 = r1.map(v => v * lam); r2 = r2.map(v => v * lam); t = t.map(v => v * lam)
  const r3 = [r1[1] * r2[2] - r1[2] * r2[1], r1[2] * r2[0] - r1[0] * r2[2], r1[0] * r2[1] - r1[1] * r2[0]]
  // Camerapositie in bordcoördinaten; de dart steekt uit naar de kant van de camera.
  const camZ = -(r3[0] * t[0] + r3[1] * t[1] + r3[2] * t[2])
  const side = camZ >= 0 ? 1 : -1
  const proj = (x, y, z) => {
    const X = r1[0] * x + r2[0] * y + r3[0] * z + t[0], Y = r1[1] * x + r2[1] * y + r3[1] * z + t[1], Z = r1[2] * x + r2[2] * y + r3[2] * z + t[2]
    return [(f * X) / Z / ar + 0.5, (f * Y) / Z + 0.5]
  }
  return {
    f, side, fromGuess: est == null, proj,
    // Beeldrichting (0..1-coördinaten, niet genormeerd) van de dart vanaf bordpunt (x,y).
    dirAt(x, y) {
      const a = proj(x, y, 0), b = proj(x, y, side * 60)
      const d = [b[0] - a[0], b[1] - a[1]]
      return Number.isFinite(d[0]) && Number.isFinite(d[1]) ? d : null
    },
  }
}
function mul3(a, b) {
  const o = new Array(9)
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) o[i * 3 + j] = a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j]
  return o
}

// ── Beeldverschil ────────────────────────────────────────────────────────────
// Grijswaarden (Uint8 per pixel) uit RGBA.
export function toGray(rgba, out = new Uint8Array(rgba.length / 4)) {
  for (let i = 0, j = 0; j < out.length; i += 4, j++) out[j] = (rgba[i] * 77 + rgba[i + 1] * 150 + rgba[i + 2] * 29) >> 8
  return out
}
// Masker van pixels die meer dan `thr` verschillen; geeft ook het aantal terug.
// offset: verschil in gemiddelde helderheid (b − a) dat genegeerd wordt, zodat een
// camera die zelf belichting bijstelt niet het hele beeld als "veranderd" ziet.
export function diffMask(a, b, thr = 28, out = new Uint8Array(a.length), offset = 0) {
  let n = 0
  for (let i = 0; i < a.length; i++) { const d = b[i] - a[i] - offset; if (d > thr || d < -thr) { out[i] = 1; n++ } else out[i] = 0 }
  return { mask: out, count: n }
}
export function meanOf(g) { let s = 0; for (let i = 0; i < g.length; i++) s += g[i]; return g.length ? s / g.length : 0 }
// Grootste samenhangende vlek (8-buren, zodat een schuine dunne dart één vlek blijft).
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
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue
        const nx = x + dx, ny = y + dy
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue
        const j = ny * w + nx
        if (mask[j] && !seen[j]) { seen[j] = 1; stack.push(j) }
      }
    }
    if (!best || pts.length > best.length) best = pts
  }
  return best ? best.map(i => [i % w, (i / w) | 0]) : []
}
// De punt van de dart. dir = richting waarin de dart (van punt naar flights) in
// beeld uitsteekt: een vector [dx, dy], of als terugval de kant waar de camera
// staat ('below' = onder het bord: flights steken in beeld omhoog uit, de punt
// is de onderkant). De punt = gemiddelde van de paar uiterste pixels tegen die
// richting in. Langs de as van de vlek, zodat breedte van de flight niet stoort.
const SIDE_DIR = { below: [0, -1], above: [0, 1], left: [1, 0], right: [-1, 0], front: [0, -1] }
export function tipOf(pts, dir = 'below') {
  if (!pts.length) return null
  let d = Array.isArray(dir) ? dir : SIDE_DIR[dir] || SIDE_DIR.below
  const len = Math.hypot(d[0], d[1]) || 1
  d = [d[0] / len, d[1] / len]
  // Liever de echte as van de vlek (hoofdas), met het teken van d.
  const ax = blobAxis(pts)
  if (ax && ax.elong > 2.5) { const s = ax.v[0] * d[0] + ax.v[1] * d[1]; if (Math.abs(s) > 0.3) d = s > 0 ? ax.v : [-ax.v[0], -ax.v[1]] }
  const key = p => p[0] * d[0] + p[1] * d[1]
  const sorted = [...pts].sort((a, b) => key(a) - key(b))
  const k = Math.max(1, Math.min(3, Math.round(sorted.length * 0.01)))
  const top = sorted.slice(0, k)
  return [top.reduce((a, p) => a + p[0], 0) / k + 0.5, top.reduce((a, p) => a + p[1], 0) / k + 0.5]
}
// Hoofdas van een vlek: eenheidsvector en verhouding lengte/breedte.
export function blobAxis(pts) {
  if (pts.length < 3) return null
  let mx = 0, my = 0
  for (const p of pts) { mx += p[0]; my += p[1] }
  mx /= pts.length; my /= pts.length
  let sxx = 0, syy = 0, sxy = 0
  for (const p of pts) { const dx = p[0] - mx, dy = p[1] - my; sxx += dx * dx; syy += dy * dy; sxy += dx * dy }
  const tr = sxx + syy, det = sxx * syy - sxy * sxy
  const l1 = tr / 2 + Math.sqrt(Math.max(0, (tr * tr) / 4 - det)), l2 = tr / 2 - Math.sqrt(Math.max(0, (tr * tr) / 4 - det))
  const v = Math.abs(sxy) > 1e-9 ? [l1 - syy, sxy] : sxx >= syy ? [1, 0] : [0, 1]
  const n = Math.hypot(v[0], v[1])
  return { v: [v[0] / n, v[1] / n], elong: Math.sqrt(l1 / Math.max(l2, 0.25)), c: [mx, my] }
}

// Absoluut verschil per pixel (met helderheidscorrectie).
export function absDiff(a, b, offset = 0, out = new Uint8Array(a.length)) {
  for (let i = 0; i < a.length; i++) { const d = Math.abs(b[i] - a[i] - offset); out[i] = d > 255 ? 255 : d }
  return out
}
// Volg de dart vanaf de grootste vlek (vaak de flight) in de richting van de punt.
// Stukken van de dart die nauwelijks van de achtergrond verschillen (schacht voor
// een vak met dezelfde kleur) vallen anders weg. Langs een smalle baan rond de as
// worden ook zwakke verschillen (≥ weak) meegeteld, tot er een gat komt.
// diff: absolute verschillen; blob: pixels van de hoofdvlek; d: richting van punt
// naar flights. Geeft de punt [x, y] terug (pixelmidden).
export function traceTip(diff, w, h, blob, d, { weak = 13, gap = 6 } = {}) {
  const ax = blobAxis(blob)
  if (!ax) return tipOf(blob, d)
  let u = d
  const n0 = Math.hypot(u[0], u[1]) || 1
  u = [u[0] / n0, u[1] / n0]
  // Lange smalle vlek en ongeveer dezelfde kant op: dan is de eigen as nauwkeuriger.
  const s = ax.v[0] * u[0] + ax.v[1] * u[1]
  if (ax.elong > 3 && Math.abs(s) > 0.8) u = s > 0 ? ax.v : [-ax.v[0], -ax.v[1]]
  const [cx, cy] = ax.c
  let tEnd = Infinity
  for (const p of blob) { const t = (p[0] + 0.5 - cx) * u[0] + (p[1] + 0.5 - cy) * u[1]; if (t < tEnd) tEnd = t }
  // Loop vanaf het puntuiteinde van de vlek tegen u in, en kijk per stap in een smalle baan.
  const maxLen = Math.hypot(w, h) * 0.5
  let tip = null, miss = 0
  const perp = [-u[1], u[0]]
  for (let t = tEnd + 1; t > tEnd - maxLen; t -= 1) {
    const half = 2 + 0.12 * Math.abs(t - tEnd)
    let sx = 0, sy = 0, sw = 0
    for (let q = -half; q <= half; q += 1) {
      const x = Math.round(cx + u[0] * t + perp[0] * q - 0.5), y = Math.round(cy + u[1] * t + perp[1] * q - 0.5)
      if (x < 0 || y < 0 || x >= w || y >= h) continue
      const v = diff[y * w + x]
      if (v >= weak) { sx += (x + 0.5) * v; sy += (y + 0.5) * v; sw += v }
    }
    if (sw > 0) { tip = [sx / sw, sy / sw]; miss = 0 } else if (++miss > gap) break
  }
  return tip || tipOf(blob, u)
}

// Alle vlekken in het masker (8-buren), grootste eerst.
export function blobs(mask, w, h, min = 2) {
  const seen = new Uint8Array(mask.length), out = [], stack = []
  for (let s0 = 0; s0 < mask.length; s0++) {
    if (!mask[s0] || seen[s0]) continue
    const pts = []
    stack.push(s0); seen[s0] = 1
    while (stack.length) {
      const i = stack.pop(); pts.push([i % w, (i / w) | 0])
      const x = i % w, y = (i / w) | 0
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy
        if ((!dx && !dy) || nx < 0 || ny < 0 || nx >= w || ny >= h) continue
        const j = ny * w + nx
        if (mask[j] && !seen[j]) { seen[j] = 1; stack.push(j) }
      }
    }
    if (pts.length >= min) out.push(pts)
  }
  return out.sort((a, b) => b.length - a.length)
}
// De dart kan in stukken uiteenvallen (delen die op de achtergrond lijken). Voeg
// stukken toe die dicht bij de grootste vlek liggen (binnen ~een dartlengte).
export function dartPixels(list, reach) {
  if (!list.length) return []
  const main = list[0], ax = blobAxis(main)
  if (!ax) return main
  const out = [...main]
  for (const b of list.slice(1)) {
    if (b.length < 3) continue
    const c = blobAxis(b)?.c
    if (c && Math.hypot(c[0] - ax.c[0], c[1] - ax.c[1]) <= reach) out.push(...b)
  }
  return out
}
// Richting van punt naar flights voor deze vlek. Volgorde van vertrouwen:
//  1. de eigen lengte-as van de dart, met de kant bepaald door de breedte (de
//     flight is veel breder dan de punt);
//  2. als de breedte niets zegt: de kant uit de camerastand (hint);
//  3. geen lange vlek: de camerastand, of de opgegeven kant.
export function dartDirection(pts, hint, cameraAt = 'below') {
  const fallback = hint || SIDE_DIR[cameraAt] || SIDE_DIR.below
  const ax = blobAxis(pts)
  if (!ax || ax.elong < 2.2) return fallback
  const v = ax.v, perp = [-v[1], v[0]]
  let tmin = Infinity, tmax = -Infinity
  const ts = pts.map(p => { const t = (p[0] - ax.c[0]) * v[0] + (p[1] - ax.c[1]) * v[1]; if (t < tmin) tmin = t; if (t > tmax) tmax = t; return t })
  const span = tmax - tmin
  if (span < 6) return fallback
  // Breedte (spreiding loodrecht op de as) in het eerste en laatste kwart.
  const width = (lo, hi) => { let a = Infinity, b = -Infinity; pts.forEach((p, i) => { if (ts[i] >= lo && ts[i] <= hi) { const q = (p[0] - ax.c[0]) * perp[0] + (p[1] - ax.c[1]) * perp[1]; if (q < a) a = q; if (q > b) b = q } }); return b >= a ? b - a + 1 : 0 }
  const wLo = width(tmin, tmin + span * 0.25), wHi = width(tmax - span * 0.25, tmax)
  if (wHi >= wLo * 1.5 && wHi - wLo >= 2) return v // flights aan de +v kant
  if (wLo >= wHi * 1.5 && wLo - wHi >= 2) return [-v[0], -v[1]]
  const s = fallback[0] * v[0] + fallback[1] * v[1]
  return s >= 0 ? v : [-v[0], -v[1]]
}

// ── Toestand: wanneer is er een dart bij gekomen? ────────────────────────────
// Toestandsmachine per frame. Geeft { event, ... } terug:
//   'dart'   → nieuwe dart op positie tip (beeldpixels van het analysebeeld)
//   'clear'  → bord veranderd en weer stil zonder losse dart (darts eruit gehaald)
//   null     → niets
// Werkwijze: elk frame wordt vergeleken met het vorige (beweging?) en, zodra het
// een paar frames stilstaat, met het referentiebeeld. Een kleine dart die geen
// "beweging" gaf wordt zo toch gevonden, want de controle tegen de referentie
// gebeurt ook periodiek als het beeld stil is.
// dirAt(px, py) → [dx, dy]: richting van de dart in analysepixels (zie cameraPose);
// zonder dirAt geldt cameraAt.
export function createDetector({ w, h, minFrac = 0.0004, maxDartFrac = 0.05, stillFrames = 3, cameraAt = 'below', dirAt = null, recheck = 12 } = {}) {
  let ref = null, refMean = 0, prev = null, still = 0, moving = false
  const total = w * h
  const motionPx = Math.max(8, Math.round(total * 0.00012))
  const scratch = new Uint8Array(total)
  return {
    get hasRef() { return !!ref },
    setRef(gray) { ref = Uint8Array.from(gray); refMean = meanOf(gray); prev = Uint8Array.from(gray); still = 0; moving = false },
    setCamera(at) { cameraAt = at },
    setDir(fn) { dirAt = fn },
    frame(gray) {
      if (!ref) { this.setRef(gray); return null }
      const m = meanOf(gray)
      const motion = diffMask(prev, gray, 22, scratch).count
      prev = Uint8Array.from(gray)
      if (motion > motionPx) { moving = true; still = 0; return null }
      still++
      // Na beweging: zodra het stil is controleren. Zonder beweging: af en toe.
      if (moving ? still < stillFrames : still % recheck !== 0) return null
      moving = false
      const off = Math.abs(m - refMean) < 25 ? m - refMean : 0 // grote sprong = echte verandering
      const { mask, count } = diffMask(ref, gray, 28, undefined, off)
      const diffAt = () => absDiff(ref, gray, off)
      const frac = count / total
      if (frac < minFrac) { if (Math.abs(m - refMean) > 2) this.setRef(gray); return null } // niets bij; helderheid bijwerken
      if (frac > maxDartFrac) { this.setRef(gray); return { event: 'clear' } }
      const list = blobs(mask, w, h)
      if (!list.length || list[0].length < minFrac * total) return null
      const main = list[0]
      const ext = blobAxis(main)
      const reach = Math.max(12, Math.sqrt(main.length) * 4)
      const dart = dartPixels(list, reach)
      const ax = blobAxis(dart)
      const hint = dirAt && ax ? dirAt(ax.c[0], ax.c[1]) : null
      const dir = dartDirection(dart, hint, cameraAt)
      const tip = traceTip(diffAt(), w, h, dart, dir)
      if (!ext) return null
      this.setRef(gray)
      return { event: 'dart', tip, size: dart.length }
    },
  }
}

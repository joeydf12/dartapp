// Scoren met de camera (beta). Zie lib/camera.js voor de werkwijze.
// De camera en het referentiebeeld leven buiten React (één keer per sessie), zodat
// ze blijven bestaan als het invoerscherm per beurt opnieuw wordt opgebouwd.
import React, { useEffect, useMemo, useRef, useState } from 'react'
import { calibrate, createDetector, toGray, CALIB_TARGETS, R } from '../lib/camera.js'
import { loadPrefs, savePrefs } from '../lib/store.js'

const MAXS = 320 // langste zijde van het analysebeeld rond het bord (≈ 1,5 mm per pixel)
const INTERVAL = 100
const cam = { stream: null, video: null, detector: null, timer: null, stopTimer: null, sink: null, expectClear: false, detected: 0, last: null, calc: null, roi: null, size: null }

async function startCamera() {
  if (cam.stream) return
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('Deze browser geeft geen toegang tot de camera.')
  // Hoge resolutie: alleen het stuk rond het bord wordt geanalyseerd, dus meer pixels = scherper bord.
  cam.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false })
  const v = cam.video || document.createElement('video')
  v.setAttribute('playsinline', ''); v.setAttribute('muted', ''); v.muted = true; v.autoplay = true
  v.srcObject = cam.stream
  cam.video = v
  await v.play().catch(() => {})
}
function stopCamera() {
  clearInterval(cam.timer); cam.timer = null
  cam.stream?.getTracks().forEach(t => t.stop())
  cam.stream = null; cam.detector = null
}

// Nieuwe kalibratie → analysekader rond het bord en een verse detector.
function setCalc(calc) {
  cam.calc = calc
  cam.roi = calc ? calc.roi() : null
  cam.size = null
  cam.detector = null
}

// Analyse-lus: alleen het stuk beeld rond het bord, in grijswaarden, naar de detector.
function runLoop() {
  clearInterval(cam.timer)
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  cam.timer = setInterval(() => {
    const v = cam.video, roi = cam.roi, calc = cam.calc
    if (!v || v.readyState < 2 || !v.videoWidth || !roi || !calc) return
    const sw = roi.w * v.videoWidth, sh = roi.h * v.videoHeight
    const scale = Math.min(1, MAXS / Math.max(sw, sh))
    const w = Math.max(16, Math.round(sw * scale)), h = Math.max(16, Math.round(sh * scale))
    if (!cam.detector || canvas.width !== w || canvas.height !== h) {
      canvas.width = w; canvas.height = h; cam.size = { w, h }
      // Richting waarin een dart in beeld uitsteekt, in analysepixels (uit de camerastand).
      const dirAt = (px, py) => {
        const d = calc.dartDir(roi.x + (px / w) * roi.w, roi.y + (py / h) * roi.h)
        return d && [(d[0] / roi.w) * w, (d[1] / roi.h) * h]
      }
      cam.detector = createDetector({ w, h, dirAt })
    }
    ctx.drawImage(v, roi.x * v.videoWidth, roi.y * v.videoHeight, sw, sh, 0, 0, w, h)
    const gray = toGray(ctx.getImageData(0, 0, w, h).data)
    const ev = cam.detector.frame(gray)
    if (ev) cam.sink?.(ev, w, h)
  }, INTERVAL)
}

// Verhouding breedte/hoogte van het echte camerabeeld (staand op een telefoon ≈ 0,56).
function videoRatio() {
  const v = cam.video
  return v?.videoWidth && v?.videoHeight ? v.videoWidth / v.videoHeight : null
}
function zoomInfo() {
  const t = cam.stream?.getVideoTracks?.()[0]
  const c = t?.getCapabilities?.()
  if (!c?.zoom || !(c.zoom.max > c.zoom.min)) return null
  return { min: c.zoom.min, max: c.zoom.max, step: c.zoom.step || 0.1, value: t.getSettings?.().zoom ?? c.zoom.min }
}

// Lijnen van het bord (ringen en vakgrenzen) in beeldcoördinaten ×100, voor de controle.
function wireframe(calc) {
  const ring = r => Array.from({ length: 73 }, (_, i) => { const a = (i * 5 * Math.PI) / 180; return calc.toImage(r * Math.sin(a), -r * Math.cos(a)) })
  const toPts = list => list.map(([x, y]) => `${(x * 100).toFixed(2)},${(y * 100).toFixed(2)}`).join(' ')
  const rings = [R.outerBull, R.trebleIn, R.trebleOut, R.doubleIn, R.doubleOut].map(r => toPts(ring(r)))
  const spokes = Array.from({ length: 20 }, (_, i) => { const a = ((i * 18 + 9) * Math.PI) / 180; return toPts([calc.toImage(R.outerBull * Math.sin(a), -R.outerBull * Math.cos(a)), calc.toImage(R.doubleOut * Math.sin(a), -R.doubleOut * Math.cos(a))]) })
  return { rings, spokes }
}

export default function CameraInput({ onDart, disabled, dartsSoFar }) {
  const prefs = loadPrefs()
  const [cal, setCal] = useState(prefs.camCalib || null) // { pts: [[x,y]×4] (0..1), ar }
  const [calStep, setCalStep] = useState(null) // 0..3 tikken, 'adjust' = punten verslepen
  const [pts, setPts] = useState([])
  const [drag, setDrag] = useState(null)
  const [on, setOn] = useState(!!cam.stream)
  const [msg, setMsg] = useState('')
  const [last, setLast] = useState(cam.last)
  const [ratio, setRatio] = useState(videoRatio())
  const [big, setBig] = useState(!!prefs.camBig)
  const [zoom, setZoom] = useState(null) // { min, max, step, value } als de camera zoom ondersteunt
  const box = useRef(null)
  const ar = ratio || cal?.ar || 4 / 3
  const calc = useMemo(() => (cal ? calibrate(cal.pts, cal.ar || ar) : null), [cal, ar])
  // Kalibratie hoort bij de stand van de telefoon: gedraaid = opnieuw kalibreren.
  const stale = !!(cal?.ar && ratio && Math.abs(cal.ar - ratio) > 0.02)
  const live = calc && !stale ? calc : null
  const editPts = calStep === 'adjust' ? pts : null
  const editCalc = useMemo(() => (editPts ? calibrate(editPts, ar) : null), [editPts, ar])
  const wire = useMemo(() => (editCalc || live ? wireframe(editCalc || live) : null), [editCalc, live])
  const ref = useRef({}); ref.current = { onDart, disabled, dartsSoFar, calc: live, calStep }

  useEffect(() => { if (cam.calc !== live) setCalc(live) }, [live])

  // Nieuwe beurt na herkende darts: eerst moeten de darts uit het bord.
  useEffect(() => {
    clearTimeout(cam.stopTimer)
    if (dartsSoFar === 0 && cam.detected > 0) { cam.expectClear = true; cam.detected = 0 }
    return () => { cam.stopTimer = setTimeout(stopCamera, 1500) }
  }, [])

  // Video in het kader hangen, en het kader dezelfde verhouding geven als het
  // camerabeeld (anders wordt het beeld uitgerekt en kloppen de tikpunten niet).
  useEffect(() => {
    if (!on || !cam.video) return
    if (box.current && cam.video.parentNode !== box.current) box.current.prepend(cam.video)
    const v = cam.video
    const upd = () => { const r = videoRatio(); if (r) setRatio(r) }
    upd(); setZoom(zoomInfo())
    v.addEventListener('loadedmetadata', upd); v.addEventListener('resize', upd)
    return () => { v.removeEventListener('loadedmetadata', upd); v.removeEventListener('resize', upd) }
  }, [on])

  // Meldingen van de detector.
  useEffect(() => {
    cam.sink = (ev) => {
      const r = ref.current
      if (ev.event === 'clear' || cam.expectClear) {
        cam.expectClear = false; cam.detected = 0
        setMsg('Bord is leeg: gooi maar.'); return
      }
      if (r.disabled || !r.calc || r.calStep != null || !cam.roi || !cam.size) return
      const x = cam.roi.x + (ev.tip[0] / cam.size.w) * cam.roi.w, y = cam.roi.y + (ev.tip[1] / cam.size.h) * cam.roi.h
      const d = r.calc.hit(x, y)
      cam.last = { x, y, d }; setLast(cam.last)
      cam.detected++
      if (r.dartsSoFar + 1 >= 3) cam.expectClear = true
      setMsg('')
      r.onDart(d)
    }
    return () => { cam.sink = null }
  }, [])

  async function turnOn() {
    setMsg('')
    try { await startCamera(); runLoop(); setOn(true); if (!cal) startCal() } catch (e) { setMsg(e.name === 'NotAllowedError' ? 'Geen toestemming voor de camera. Zet die aan in de instellingen van je browser.' : e.message) }
  }
  function startCal() { setPts([]); setCalStep(0); setMsg('') }
  const posOf = e => { const r = box.current.getBoundingClientRect(); return [Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))] }
  function down(e) {
    if (calStep == null) return
    const p = posOf(e)
    if (calStep === 'adjust') {
      // Dichtstbijzijnde punt oppakken (binnen ~8% van het beeld).
      const r = box.current.getBoundingClientRect()
      let best = -1, bd = Infinity
      pts.forEach((q, i) => { const d = Math.hypot((q[0] - p[0]) * r.width, (q[1] - p[1]) * r.height); if (d < bd) { bd = d; best = i } })
      if (bd < Math.max(36, r.width * 0.08)) { setDrag({ i: best, from: p, start: pts[best] }); e.currentTarget.setPointerCapture?.(e.pointerId) }
      return
    }
    const next = [...pts, p]
    if (next.length < 4) { setPts(next); setCalStep(next.length); return }
    if (!calibrate(next, ar)) { setMsg('Die punten kloppen niet; probeer opnieuw.'); setPts([]); setCalStep(0); return }
    setPts(next); setCalStep('adjust')
    setMsg('Liggen de lijnen op het bord? Sleep een punt om bij te stellen.')
  }
  function move(e) {
    if (!drag) return
    const p = posOf(e)
    // Fijn verslepen: de vinger bedekt het punt, dus de beweging telt voor een derde.
    const q = [drag.start[0] + (p[0] - drag.from[0]) / 3, drag.start[1] + (p[1] - drag.from[1]) / 3]
    setPts(pts.map((x, i) => (i === drag.i ? q : x)))
  }
  function up() { setDrag(null) }
  function saveCal() {
    if (!calibrate(pts, ar)) { setMsg('Die punten kloppen niet; probeer opnieuw.'); startCal(); return }
    const c = { pts, ar }
    setCal(c); savePrefs({ camCalib: c }); setCalStep(null); setPts([])
    resetBoard()
    setMsg('Gekalibreerd. Gooi maar.')
  }
  function resetBoard() { cam.expectClear = false; cam.detected = 0; cam.detector = null; setMsg('Bord vastgelegd als leeg.') }
  function toggleBig() { const nb = !big; setBig(nb); savePrefs({ camBig: nb }) }
  async function setZoomTo(value) {
    const t = cam.stream?.getVideoTracks?.()[0]
    setZoom(z => ({ ...z, value }))
    try { await t?.applyConstraints({ advanced: [{ zoom: value }] }) } catch { /* niet ondersteund */ }
    if (cal) setMsg('Zoom veranderd: kalibreer opnieuw.')
  }

  const shown = calStep != null ? pts : cal?.pts || []
  const status = msg || (stale ? 'Telefoon gedraaid: kalibreer opnieuw.' : cam.expectClear ? 'Haal je darts uit het bord…' : disabled ? 'Wachten…' : live ? 'Klaar: gooi een dart' : 'Nog niet gekalibreerd')
  return (
    <div className="camera">
      {!on ? (
        <div className="cam-off">
          <button className="btn primary block" onClick={turnOn}>📷 Camera aanzetten</button>
          <div className="muted small">Beta. Beste plek: <b>schuin onder of naast het bord</b>, dichtbij (40–70 cm), met het hele bord in beeld en egaal licht. Recht ervoor werkt slecht: dan verstopt de flight de punt. Elke herkende dart kun je meteen corrigeren met ⌫.</div>
        </div>
      ) : (
        <>
          <div className={`cam-box ${big || calStep != null ? 'big' : ''} ${calStep != null ? 'calibrating' : ''} ${ratio && ratio < 1 ? 'portrait' : ''}`} ref={box}
            onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} style={{ '--ar': ar }}>
            <svg className="cam-overlay" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
              {wire && (calStep === 'adjust' || calStep == null) && (
                <g className="cam-wire">
                  {wire.rings.map((p, i) => <polyline key={i} points={p} />)}
                  {wire.spokes.map((p, i) => <polyline key={`s${i}`} points={p} />)}
                </g>
              )}
              {/* Het SVG wordt uitgerekt tot de beeldverhouding: ry × ar houdt de stippen rond. */}
              {shown.map((p, i) => { const r = calStep === 'adjust' ? 2.2 : 1.6; return <ellipse key={i} cx={p[0] * 100} cy={p[1] * 100} rx={r} ry={r * ar} className="cal-pt" /> })}
              {last && calStep == null && <ellipse cx={last.x * 100} cy={last.y * 100} rx="2" ry={2 * ar} className="tip-pt" />}
            </svg>
            {typeof calStep === 'number' && <div className="cam-hint">Tik op de buitenrand van <b>{CALIB_TARGETS[calStep].label}</b> ({calStep + 1}/4)</div>}
          </div>
          <div className="cam-bar">
            <span className={`small ${msg ? '' : 'muted'}`}>{status}{last && calStep == null && !msg ? ` · laatste: ${last.d.m === 0 ? 'mis' : ['', 'S', 'D', 'T'][last.d.m] + last.d.n}` : ''}</span>
            <span className="row">
              {calStep === 'adjust' ? (
                <>
                  <button className="btn ghost tiny" onClick={startCal}>Opnieuw</button>
                  <button className="btn primary tiny" onClick={saveCal}>Klopt</button>
                </>
              ) : (
                <>
                  <button className="btn ghost tiny" onClick={toggleBig} title="Camerabeeld groter of kleiner">{big ? '↙ Klein' : '↗ Groot'}</button>
                  <button className="btn ghost tiny" onClick={resetBoard} title="Leg het huidige beeld vast als leeg bord">Bord leeg</button>
                  <button className="btn ghost tiny" onClick={() => (cal && !stale ? (setPts(cal.pts), setCalStep('adjust'), setMsg('Sleep een punt tot de gele lijnen op het bord liggen.')) : startCal())}>Kalibreren</button>
                </>
              )}
            </span>
          </div>
          {zoom && (
            <label className="cam-zoom small">
              <span className="muted">Zoom</span>
              <input type="range" min={zoom.min} max={zoom.max} step={zoom.step} value={zoom.value} onChange={e => setZoomTo(Number(e.target.value))} />
              <span className="muted">{Number(zoom.value).toFixed(1)}×</span>
            </label>
          )}
        </>
      )}
    </div>
  )
}

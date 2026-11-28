// Scoren met de camera (beta). Zie lib/camera.js voor de werkwijze.
// De camera en het referentiebeeld leven buiten React (één keer per sessie), zodat
// ze blijven bestaan als het invoerscherm per beurt opnieuw wordt opgebouwd.
import React, { useEffect, useRef, useState } from 'react'
import { calibrate, createDetector, toGray, CALIB_TARGETS } from '../lib/camera.js'
import { loadPrefs, savePrefs } from '../lib/store.js'

const W = 192 // breedte van het analysebeeld (klein = snel en minder ruis)
const cam = { stream: null, video: null, detector: null, h: 0, timer: null, stopTimer: null, sink: null, expectClear: false, detected: 0, last: null }

async function startCamera() {
  if (cam.stream) return
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('Deze browser geeft geen toegang tot de camera.')
  cam.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false })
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

// Analyse-lus: kleine grijswaardenframes naar de detector.
function runLoop(cameraAt) {
  clearInterval(cam.timer)
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  cam.timer = setInterval(() => {
    const v = cam.video
    if (!v || v.readyState < 2 || !v.videoWidth) return
    const h = Math.round((W * v.videoHeight) / v.videoWidth)
    if (canvas.width !== W || canvas.height !== h) { canvas.width = W; canvas.height = h; cam.h = h; cam.detector = createDetector({ w: W, h, cameraAt }) }
    ctx.drawImage(v, 0, 0, W, h)
    const gray = toGray(ctx.getImageData(0, 0, W, h).data)
    const ev = cam.detector.frame(gray)
    if (ev) cam.sink?.(ev, W, h)
  }, 110)
}

export default function CameraInput({ onDart, disabled, dartsSoFar }) {
  const prefs = loadPrefs()
  const [cal, setCal] = useState(prefs.camCalib || null) // { pts: [[x,y]×4] (0..1), at }
  const [at, setAt] = useState(prefs.camCalib?.at || 'below')
  const [calStep, setCalStep] = useState(null) // 0..3 tijdens kalibreren
  const [pts, setPts] = useState([])
  const [on, setOn] = useState(!!cam.stream)
  const [msg, setMsg] = useState('')
  const [last, setLast] = useState(cam.last)
  const box = useRef(null)
  const calc = cal ? calibrate(cal.pts) : null
  const ref = useRef({}); ref.current = { onDart, disabled, dartsSoFar, calc }

  // Nieuwe beurt na herkende darts: eerst moeten de darts uit het bord.
  useEffect(() => {
    clearTimeout(cam.stopTimer)
    if (dartsSoFar === 0 && cam.detected > 0) { cam.expectClear = true; cam.detected = 0 }
    return () => { cam.stopTimer = setTimeout(stopCamera, 1500) }
  }, [])

  // Video in het kader hangen.
  useEffect(() => {
    if (on && box.current && cam.video && cam.video.parentNode !== box.current) box.current.prepend(cam.video)
  }, [on])

  // Meldingen van de detector.
  useEffect(() => {
    cam.sink = (ev, w, h) => {
      const r = ref.current
      if (ev.event === 'clear' || cam.expectClear) {
        cam.expectClear = false; cam.detected = 0
        setMsg('Bord is leeg: gooi maar.'); return
      }
      if (r.disabled || !r.calc || calStep != null) return
      const x = ev.tip[0] / w, y = ev.tip[1] / h
      const d = r.calc.hit(x, y)
      cam.last = { x, y, d }; setLast(cam.last)
      cam.detected++
      if (r.dartsSoFar + 1 >= 3) cam.expectClear = true
      setMsg('')
      r.onDart(d)
    }
    return () => { cam.sink = null }
  }, [calStep])

  async function turnOn() {
    setMsg('')
    try { await startCamera(); runLoop(at); setOn(true); if (!cal) setCalStep(0) } catch (e) { setMsg(e.name === 'NotAllowedError' ? 'Geen toestemming voor de camera. Zet die aan in de instellingen van Safari.' : e.message) }
  }
  function tap(e) {
    if (calStep == null) return
    const r = box.current.getBoundingClientRect()
    const p = [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]
    const next = [...pts, p]
    if (next.length < 4) { setPts(next); setCalStep(next.length); return }
    const c = { pts: next, at }
    if (!calibrate(next)) { setMsg('Die punten kloppen niet; probeer opnieuw.'); setPts([]); setCalStep(0); return }
    setCal(c); savePrefs({ camCalib: c }); setPts([]); setCalStep(null)
    resetBoard()
    setMsg('Gekalibreerd. Gooi maar.')
  }
  function resetBoard() { cam.expectClear = false; cam.detected = 0; if (cam.detector) cam.detector = createDetector({ w: W, h: cam.h, cameraAt: at }); setMsg('Bord vastgelegd als leeg.') }
  function setSide(s) { setAt(s); if (cal) { const c = { ...cal, at: s }; setCal(c); savePrefs({ camCalib: c }) } cam.detector?.setCamera(s) }

  const shown = calStep != null ? pts : cal?.pts || []
  return (
    <div className="camera">
      {!on ? (
        <div className="cam-off">
          <button className="btn primary block" onClick={turnOn}>📷 Camera aanzetten</button>
          <div className="muted small">Beta. Zet je telefoon op een statief vóór het bord, met het hele bord in beeld en goed licht. Elke herkende dart kun je meteen corrigeren met ⌫.</div>
        </div>
      ) : (
        <>
          <div className="cam-box" ref={box} onClick={tap}>
            <svg className="cam-overlay" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
              {shown.map((p, i) => <circle key={i} cx={p[0] * 100} cy={p[1] * 100} r="1.6" className="cal-pt" />)}
              {last && calStep == null && <circle cx={last.x * 100} cy={last.y * 100} r="2" className="tip-pt" />}
            </svg>
            {calStep != null && <div className="cam-hint">Tik op de buitenrand van <b>{CALIB_TARGETS[calStep].label}</b> ({calStep + 1}/4)</div>}
          </div>
          <div className="cam-bar">
            <span className={`small ${msg ? '' : 'muted'}`}>{msg || (cam.expectClear ? 'Haal je darts uit het bord…' : disabled ? 'Wachten…' : cal ? 'Klaar: gooi een dart' : 'Nog niet gekalibreerd')}</span>
            <span className="row">
              <button className="btn ghost tiny" onClick={resetBoard} title="Leg het huidige beeld vast als leeg bord">Bord leeg</button>
              <button className="btn ghost tiny" onClick={() => { setPts([]); setCalStep(0) }}>Kalibreren</button>
            </span>
          </div>
          {calStep != null && (
            <div className="chips small" role="group" aria-label="Waar staat de camera">
              <span className="muted small">Camera staat</span>
              {[['below', 'onder'], ['above', 'boven'], ['left', 'links'], ['right', 'rechts']].map(([v, l]) => <button key={v} type="button" className={`chip ${at === v ? 'on' : ''}`} onClick={() => setSide(v)}>{l}</button>)}
            </div>
          )}
        </>
      )}
    </div>
  )
}

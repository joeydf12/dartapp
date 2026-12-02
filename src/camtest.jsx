import React, { useState } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import CameraInput from './components/CameraInput.jsx'
window.__darts = []
function T() {
  const [n, setN] = useState(0)
  return <div className="screen" style={{ maxWidth: 420, margin: '0 auto', padding: 16 }}>
    <CameraInput onDart={d => { window.__darts.push(d); setN(x => (x + 1) % 3) }} disabled={false} dartsSoFar={n} />
    <pre id="log">{JSON.stringify(window.__darts)}</pre>
  </div>
}
createRoot(document.getElementById('root')).render(<T />)

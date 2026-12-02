// @vitest-environment jsdom
import React from 'react'
import { describe, it, expect } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { afterEach } from 'vitest'
afterEach(cleanup)
import DartAnalysis from '../components/DartAnalysis.jsx'
import { dartBreakdown } from '../lib/statsAgg.js'

const T = (m, n, remainingBefore, extra = {}) => ({ m, n, points: m === 0 ? 0 : n * m, remainingBefore, doubleTarget: null, doubleHit: null, ...extra })
describe('DartAnalysis', () => {
  it('toont bord, scoren en dubbels', () => {
    const turns = [
      { remainingBefore: 501, score: 81, isBust: false, darts: [T(3, 20, 501), T(1, 1, 441), T(1, 20, 440)] },
      { remainingBefore: 32, score: 0, isBust: false, darts: [T(1, 16, 32, { doubleTarget: 16, doubleHit: false }), T(1, 8, 16, { doubleTarget: 8, doubleHit: false }), T(0, 0, 8, { doubleTarget: 4, doubleHit: false })] },
    ]
    render(<DartAnalysis a={dartBreakdown(turns)} />)
    expect(screen.getByText(/Scoren \(rest boven 170\)/)).toBeTruthy()
    expect(screen.getByText(/0\/3 raak/)).toBeTruthy()
    expect(screen.getByText('D16')).toBeTruthy()
  })
  it('zonder losse darts een uitleg', () => {
    render(<DartAnalysis a={null} />)
    expect(screen.getByText(/Geen losse darts/)).toBeTruthy()
  })
})

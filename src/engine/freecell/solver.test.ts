import { describe, expect, it } from 'vitest'
import { seedRng } from '@/engine/common/rng'
import { applyFreeCell, dealFreeCell } from './rules'
import { solveFreeCell } from './solver'

describe('新接龍：電腦解題（觀賞用）', () => {
  it('找到的走法照規則真的能收完', () => {
    let solved = 0
    for (let k = 1; k <= 8; k++) {
      const [start] = dealFreeCell(seedRng(k * 7919))
      const path = solveFreeCell(start)
      if (!path) continue
      solved++
      let s = start
      for (const a of path) {
        const r = applyFreeCell(s, a)
        expect(r.ok).toBe(true)
        if (r.ok) s = r.state
      }
      expect(s.won).toBe(true)
    }
    expect(solved).toBeGreaterThanOrEqual(7)
  })
})

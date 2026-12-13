import { describe, expect, it } from 'vitest'
import { createZeroCounter } from './devMode'

describe('開發者模式入口', () => {
  it('連續五個 0 才算，中間停太久或按別的鍵就重算', () => {
    const c = createZeroCounter(5, 1000)
    let t = 0
    const press = (k: string, dt = 200) => c(k, (t += dt))
    expect([1, 2, 3, 4].map(() => press('0'))).toEqual([false, false, false, false])
    expect(press('0')).toBe(true)
    // 第三下停太久
    press('0')
    press('0')
    expect(press('0', 1500)).toBe(false)
    press('0')
    press('0')
    press('0')
    expect(press('0')).toBe(true)
    // 中間按了別的鍵
    press('0')
    press('0')
    press('1')
    press('0')
    press('0')
    press('0')
    expect(press('0')).toBe(false)
    expect(press('0')).toBe(true)
  })
})

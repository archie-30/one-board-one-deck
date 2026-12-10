// 丟道具的純邏輯（不碰畫面，方便測試）：放射狀選單的扇形角度、手指方向對到哪一格、冷卻與每局上限、
// 道具解鎖等級檢查、5 格道具怎麼補。
// 角度一律用畫面座標：0° 朝右、90° 朝下（y 往下），角度變大＝順時針。

import { TOSS_ITEMS, type TossItem } from '@/data/tossItems'

export interface Fan {
  /** 扇形中間那個方向（度） */
  center: number
  /** 扇形張開幾度（360＝整圈） */
  sweep: number
}

/** 頭像離畫面邊緣多近就算「貼邊」（px） */
export function fanFor(cx: number, cy: number, vw: number, vh: number, reach: number): Fan {
  const left = cx < reach
  const right = vw - cx < reach
  const top = cy < reach
  const bottom = vh - cy < reach
  if (!left && !right && !top && !bottom) return { center: 90, sweep: 360 }
  // 朝畫面內側打開：右邊的往左下、左邊的往右下、上面的往下、下面的往上
  let x = 0
  let y = 0
  if (right) (x -= 1), (y += 1)
  if (left) (x += 1), (y += 1)
  if (top) y += 1
  if (bottom) y -= 2
  if (x === 0 && y === 0) y = 1
  const center = norm((Math.atan2(y, x) * 180) / Math.PI)
  return { center, sweep: 180 }
}

/** n 格各自的方向：順時針排，順序永遠一樣（肌肉記憶）；整圈時最後一格（查看個人資料）朝正下方 */
export function slotAngles(fan: Fan, n: number): number[] {
  if (fan.sweep >= 360) {
    const step = 360 / n
    return Array.from({ length: n }, (_, i) => norm(90 - (n - 1 - i) * step))
  }
  const step = fan.sweep / n
  const start = fan.center - fan.sweep / 2 + step / 2
  return Array.from({ length: n }, (_, i) => norm(start + i * step))
}

export type Pick = number | 'center' | 'cancel'

/**
 * 手指在 (dx, dy)（相對頭像中心）時指到哪一格：
 *   離中心 inner 以內＝中央；超過 outer＝太遠（取消）；扇形外面（差超過半格）＝取消；其他照角度找最近的一格。
 */
export function pickSlot(dx: number, dy: number, angles: number[], fan: Fan, inner: number, outer: number): Pick {
  const r = Math.hypot(dx, dy)
  if (r < inner) return 'center'
  if (r > outer) return 'cancel'
  const a = norm((Math.atan2(dy, dx) * 180) / Math.PI)
  const half = (fan.sweep >= 360 ? 360 : fan.sweep) / angles.length / 2
  let best = -1
  let bestD = Infinity
  angles.forEach((t, i) => {
    const d = angDiff(a, t)
    if (d < bestD) (bestD = d), (best = i)
  })
  return bestD <= half + 0.001 ? best : 'cancel'
}

/** 冷卻與每局上限 */
export function createTossGate(cooldownMs: number, perMatch: number) {
  let last = -Infinity
  let used = 0
  return {
    check(now: number): 'ok' | 'cooldown' | 'limit' {
      if (used >= perMatch) return 'limit'
      if (now - last < cooldownMs) return 'cooldown'
      return 'ok'
    },
    /** 檢查通過才記一次；回傳有沒有記 */
    use(now: number): boolean {
      if (this.check(now) !== 'ok') return false
      last = now
      used++
      return true
    },
    get used() {
      return used
    },
    reset() {
      last = -Infinity
      used = 0
    },
  }
}
export type TossGate = ReturnType<typeof createTossGate>

/** 解鎖等級檢查：回傳有問題的道具與原因（空陣列＝沒問題） */
export function levelProblems(items: TossItem[], taken: number[]): string[] {
  const out: string[] = []
  const seen = new Map<number, string>()
  const used = new Set(taken)
  for (const it of items) {
    if (it.level < 1 || it.level > 100 || !Number.isInteger(it.level)) out.push(`${it.id}: 等級 ${it.level} 不在 1～100`)
    if (it.level === 1) continue
    if (seen.has(it.level)) out.push(`${it.id}: 跟 ${seen.get(it.level)} 同一級（${it.level}）`)
    if (used.has(it.level)) out.push(`${it.id}: ${it.level} 級已經有別的東西解鎖`)
    seen.set(it.level, it.id)
  }
  return out
}

/** 這個等級解鎖了哪些道具（照清單順序） */
export const unlockedAt = (level: number, items: TossItem[] = TOSS_ITEMS) => items.filter((t) => t.level <= level).map((t) => t.id)

/**
 * 5 格道具：還在、已解鎖的照原位；沒解鎖或不認得的清掉；空格依清單順序補上還沒放的已解鎖道具。
 * 同一個道具不會放兩格。
 */
export function fillSlots(slots: (string | null)[], unlocked: string[], n: number): (string | null)[] {
  const ok = new Set(unlocked)
  const out: (string | null)[] = Array.from({ length: n }, (_, i) => {
    const v = slots[i]
    return v && ok.has(v) ? v : null
  })
  // 重複的只留第一格
  out.forEach((v, i) => {
    if (v && out.indexOf(v) !== i) out[i] = null
  })
  const rest = unlocked.filter((id) => !out.includes(id))
  for (let i = 0; i < n && rest.length; i++) if (!out[i]) out[i] = rest.shift()!
  return out
}

function norm(a: number) {
  return ((a % 360) + 360) % 360
}
function angDiff(a: number, b: number) {
  const d = Math.abs(norm(a) - norm(b))
  return Math.min(d, 360 - d)
}

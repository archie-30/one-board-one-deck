// 牌桌動畫器：每一張牌都是一個獨立的「精靈」，有自己的位置、角度、大小與正反面。
// 要動一張牌時給它一個目標姿勢與時間，它會沿著弧線飛過去、在空中翻面、落地時壓扁一下。
// 每一幀直接改 transform，不經過 Vue，所以 52 張牌一起動也很順。
// 這裡只負責動畫，不懂任何遊戲規則。

import { reducedMotion } from '@/core/motion'
import { shineIn } from '@/ui/art/cardShine'

export interface Pose {
  x: number
  y: number
  /** 角度（度） */
  r: number
  /** 大小倍率 */
  s: number
  /** 0 = 背面，1 = 正面 */
  f: number
  /** 疊放順序 */
  z: number
}

export interface MoveOpts {
  delay?: number
  dur?: number
  /** 飛行時往上拱起的高度（px） */
  arc?: number
  /** 飛行中的疊放順序（通常要在最上面） */
  flightZ?: number
  /** 落地時壓扁一下 */
  land?: boolean
  instant?: boolean
}

interface Sprite {
  el: HTMLElement | null
  cur: Pose
  from: Pose
  to: Pose
  start: number
  dur: number
  arc: number
  flightZ: number
  land: boolean
  active: boolean
  landedAt: number
  shownFace: boolean | null
  /** 停好了（已經換成平面位移） */
  rested?: boolean
  /** 上一次瞬間移動（拖曳）的時間 */
  touchedAt?: number
}

const LAND_MS = 160
/** 瞬間移動（拖曳）後維持自己圖層多久，才換回平面位移 */
const HOT_MS = 300
const easeOut = (t: number) => 1 - Math.pow(1 - t, 3)
const lerp = (a: number, b: number, t: number) => a + (b - a) * t

export class CardStage {
  private sprites = new Map<number, Sprite>()
  private raf = 0
  private get reduced() {
    return reducedMotion()
  }
  /** 有牌落地時呼叫（拿來放音效） */
  onLand: ((id: number) => void) | null = null

  attach(id: number, el: HTMLElement | null) {
    const s = this.sprite(id)
    s.el = el
    s.shownFace = null
    if (el) this.apply(s, performance.now())
  }

  pose(id: number): Pose {
    return { ...this.sprite(id).cur }
  }

  /** 這張牌最後要停的姿勢（飛行中途也回傳終點，不會拿到翻面一半、壓扁一半的樣子） */
  target(id: number): Pose {
    return { ...this.sprite(id).to }
  }

  /** 讓一張牌移到新的姿勢 */
  move(id: number, to: Pose, opts: MoveOpts = {}) {
    const s = this.sprite(id)
    const same = !s.active && Math.abs(s.to.x - to.x) < 0.5 && Math.abs(s.to.y - to.y) < 0.5 && Math.abs(s.to.r - to.r) < 0.5 && s.to.s === to.s && s.to.f === to.f
    if (same) {
      if (s.to.z !== to.z) {
        s.to.z = to.z
        s.cur.z = to.z
        this.apply(s, performance.now())
      }
      return
    }
    if (opts.instant || this.reduced) {
      s.cur = { ...to }
      s.to = { ...to }
      s.active = false
      s.touchedAt = performance.now()
      this.apply(s, s.touchedAt)
      this.kick()
      return
    }
    s.from = { ...s.cur }
    s.to = { ...to }
    s.start = performance.now() + (opts.delay ?? 0)
    s.dur = opts.dur ?? 280
    s.arc = opts.arc ?? 0
    s.flightZ = opts.flightZ ?? Math.max(to.z, s.cur.z)
    s.land = opts.land ?? false
    s.active = true
    // 閃亮牌背：背面朝上飛一段距離（發牌、出牌、收牌）時掃一道光（v1.1.12）
    if ((s.from.f < 0.5 || to.f < 0.5) && Math.hypot(to.x - s.from.x, to.y - s.from.y) > 40) shineIn(s.el, (opts.delay ?? 0) + s.dur * 0.3)
    this.kick()
  }

  /**
   * 換位：pairs 裡每一組 [a, b]＝「b 這張牌接手 a 現在的位置與動作」（瞬間，不播動畫）。
   * 連線對局用：別人的手牌在你的裝置上只是背面，打出來才知道是哪張；那時把那張牌換到他手上原本的位置，看起來就像從他手上飛出來。
   */
  adopt(pairs: readonly (readonly [number, number])[]) {
    const snap = new Map(pairs.map(([a]) => [a, { ...this.sprite(a) }]))
    const now = performance.now()
    for (const [a, b] of pairs) {
      const from = snap.get(a)!
      const s = this.sprite(b)
      Object.assign(s, { cur: { ...from.cur }, from: { ...from.from }, to: { ...from.to }, start: from.start, dur: from.dur, arc: from.arc, flightZ: from.flightZ, land: from.land, active: from.active, landedAt: from.landedAt })
      this.apply(s, now)
    }
    this.kick()
  }

  /**
   * 新一批要飛的牌的疊放基準（0～99，加在 flightZ 上）：上一批還在空中時，這一批就疊在它們上面，
   * 不會從還在飛的牌底下穿過去、落地才突然跳到上面。沒有牌在飛時從 0 重新算。n＝這一批幾張。
   */
  lift(n = 1): number {
    let flying = false
    for (const s of this.sprites.values()) if (s.active) flying = true
    if (!flying) this.seq = 0
    const base = Math.min(this.seq, Math.max(0, 99 - n))
    this.seq = base + n
    return base
  }
  private seq = 0

  destroy() {
    cancelAnimationFrame(this.raf)
    this.raf = 0
  }

  private sprite(id: number): Sprite {
    let s = this.sprites.get(id)
    if (!s) {
      const p: Pose = { x: 0, y: 0, r: 0, s: 1, f: 0, z: 0 }
      s = { el: null, cur: { ...p }, from: { ...p }, to: { ...p }, start: 0, dur: 1, arc: 0, flightZ: 0, land: false, active: false, landedAt: -1e9, shownFace: null }
      this.sprites.set(id, s)
    }
    return s
  }

  private kick() {
    if (!this.raf) this.raf = requestAnimationFrame(this.tick)
  }

  private tick = (now: number) => {
    this.raf = 0
    let busy = false
    for (const [id, s] of this.sprites) {
      if (s.active) {
        busy = true
        const t = Math.min(1, Math.max(0, (now - s.start) / s.dur))
        if (t <= 0) continue
        const p = easeOut(t)
        // 牌直接平順地飛到定位：不往上抬、不放大（看起來才是「放上桌」，不是「拋起來再落下」）。
        // arc 只讓路線稍微往旁邊彎一點（每張牌略有不同），不改變高度感。
        const bend = Math.sin(Math.PI * t) * s.arc * 0.25
        const dx = s.to.x - s.from.x
        const dy = s.to.y - s.from.y
        const len = Math.hypot(dx, dy) || 1
        s.cur = {
          x: lerp(s.from.x, s.to.x, p) + (-dy / len) * bend,
          y: lerp(s.from.y, s.to.y, p) + (dx / len) * bend,
          r: lerp(s.from.r, s.to.r, p),
          s: lerp(s.from.s, s.to.s, p),
          // 翻面發生在飛行中段
          f: lerp(s.from.f, s.to.f, Math.min(1, Math.max(0, (t - 0.2) / 0.55))),
          z: t < 1 ? s.flightZ : s.to.z,
        }
        if (t >= 1) {
          s.active = false
          s.cur = { ...s.to }
          if (s.land) {
            s.landedAt = now
            this.onLand?.(id)
          }
        }
        this.apply(s, now)
      } else if (now - s.landedAt < LAND_MS) {
        busy = true
        this.apply(s, now)
      } else if (now - (s.touchedAt ?? -1e9) < HOT_MS) {
        // 剛被瞬間移過（拖曳中、換版面）：先維持自己的圖層，停一下才換回平面
        busy = true
      } else if (!s.rested) {
        // 落地彈完了：最後套一次，換成平面的位移（不再佔一個圖層）
        this.apply(s, now)
      }
    }
    if (busy) this.kick()
  }

  private apply(s: Sprite, now: number) {
    const el = s.el
    if (!el) return
    const c = s.cur
    const face = c.f > 0.5
    // 翻面：用水平縮放模擬牌轉過來
    const sx = Math.max(0.04, Math.abs(Math.cos(Math.PI * c.f)))
    let sq = 1
    const since = now - s.landedAt
    if (since >= 0 && since < LAND_MS) {
      const k = 1 - since / LAND_MS
      sq = 1 + 0.025 * k * Math.sin((since / LAND_MS) * Math.PI)
    }
    // 省電：在飛、在彈的牌用 translate3d（自己一個圖層，動起來順）；停下來的牌改平面位移，
    // 跟其他牌畫在同一層，手機上不用每一格畫面合成幾十上百個圖層（會發燙）
    const moving = s.active || (since >= 0 && since < LAND_MS) || now - (s.touchedAt ?? -1e9) < HOT_MS
    s.rested = !moving
    el.style.transform = `${moving ? `translate3d(${c.x}px, ${c.y}px, 0)` : `translate(${c.x}px, ${c.y}px)`} rotate(${c.r}deg) scale(${c.s * sx * sq}, ${(c.s * (2 - sq))})`
    el.style.zIndex = String(Math.round(c.z))
    if (s.shownFace !== face) {
      s.shownFace = face
      el.dataset.face = face ? '1' : '0'
    }
  }
}

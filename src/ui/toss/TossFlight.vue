<script setup lang="ts">
// 一次丟道具：從丟的人的頭像直線飛到被丟的人的頭像，邊飛邊轉（每次速度、轉幾圈都不一樣），
// 命中時照道具播效果（番茄壓扁＋汁液噴開＋污漬 2 秒淡掉；友善道具撒花、愛心上飄…）。
// 等級（v1.1.12 使用者要的；v1.1.13 調整）：1 普通＝命中散開（份量少一點）；2 閃亮＝散開＋濺灑（汁液污漬、往外拉長的水花、
//   往下流的汁）；3 炫彩＝再加彗星尾巴的飛行軌跡（彩虹拖尾＋一路灑下閃光）＋命中多一圈光環和亮點。
// 粒子的 class 不要取 ring、shadow 之類跟 Tailwind 撞的名字（v1.1.13 修：`ring` 讓光環外面多一個方框）。
// 每個飛行物、每顆粒子都是獨立的元素，各自用 Web Animations API 動，只動 transform、opacity。
// 減少動態：不飛，直接在對方頭像上顯示命中結果。
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { tossItem } from '@/data/tossItems'
import { landed, type TossFlight } from '@/core/toss'
import { playSound } from '@/core/audio'
import { reducedMotion } from '@/core/motion'
import TossIcon from './TossIcon.vue'

const props = defineProps<{ flight: TossFlight }>()
const box = ref<HTMLElement>()
const flyer = ref<HTMLElement>()
const timers: number[] = []
let alive = true
onBeforeUnmount(() => {
  alive = false
  timers.forEach((t) => window.clearTimeout(t))
})
const later = (fn: () => void, ms: number) => timers.push(window.setTimeout(() => alive && fn(), ms))
const rnd = (a: number, b: number) => a + Math.random() * (b - a)

const item = tossItem(props.flight.item)!
const tier = props.flight.tier ?? 2
const SIZE = 36
const fx = props.flight.from
const tx = props.flight.to
const x0 = fx.left + fx.width / 2
const y0 = fx.top + fx.height / 2
/** 命中區大小（照頭像大小） */
const hitR = Math.max(24, Math.min(tx.width, tx.height) / 2)
// 每次打中的地方都不一樣（v1.1.0 使用者要的：不要每次同一點、同樣的路徑爆開）
const x1 = tx.left + tx.width / 2 + rnd(-0.45, 0.45) * hitR
const y1 = tx.top + tx.height / 2 + rnd(-0.4, 0.4) * hitR
/** 飛過來的方向（汁液多半順著往前噴） */
const dirAng = Math.atan2(y1 - y0, x1 - x0)
/** 這一次整體轉一個隨機角度、噴的力道也不一樣 */
const turn = rnd(0, Math.PI * 2)
const force = rnd(0.75, 1.3)
/** 這一級的份量：普通少一點、炫彩多一點 */
const amt = tier <= 1 ? 0.85 : tier >= 3 ? 1.3 : 1
/** 數量也隨機一點 */
const many = (n: number) => Math.max(2, Math.round(n * amt * rnd(0.7, 1.35)))

/** 汁液的顏色（主色、副色；v1.1.4 使用者要的：每種不一樣，不要一堆紅色） */
const JUICE: Record<string, string[]> = {
  tomato: ['var(--color-red)', '#ffd84a'],
  banana: ['#ffe27a', '#fff6d0'],
  egg: ['#ffb41f', '#fffaf0'],
  watermelon: ['#ff6f86', '#2b8a4a'],
  lemon: ['#e4ef5a', '#fffbd0'],
  cake: ['#8a4b2a', '#fff3e0'],
  strawberry: ['#ff4f86', '#ffd0df'],
  orange: ['#ff9426', '#ffd28a'],
  peach: ['#ffab8a', '#ffe3d4'],
  pie: ['#fff3e0', '#d99a52'],
  goldtomato: ['var(--color-yellow)', '#fff4b0'],
  grapes: ['#8150c4', '#c7a6f0'],
  cherry: ['#b5173b', '#ff6f86'],
  durian: ['#bccf4c', '#f3f0a0'],
  pineapple: ['#ffd23f', '#3a8f4a'],
  kiwi: ['#5fb83a', '#e9f5b0'],
  blueberry: ['#3b55d6', '#a9b6ff'],
  dragonfruit: ['#d6178f', '#fbe8f3'],
  jelly: ['#1fb5c4', '#b6eef3'],
  pudding: ['#b8621b', '#ffe08a'],
}
const PARTY = ['var(--color-red)', 'var(--color-yellow)', 'var(--color-blue)', 'var(--color-green)', 'var(--color-card)']
/** 友善道具閃亮以上多灑的小點顏色 */
const SPRINKLE: Partial<Record<string, string[]>> = {
  hearts: ['var(--color-red)', '#ff9ab5', 'var(--color-card)'],
  stars: ['var(--color-yellow)', 'var(--color-card)'],
  sparkle: ['var(--color-yellow)', 'var(--color-card)'],
  pop: ['var(--color-red)', 'var(--color-card)'],
}

onMounted(() => {
  if (reducedMotion()) {
    if (flyer.value) flyer.value.style.opacity = '0'
    impact(true)
    return
  }
  // 直線點對點飛過去（v0.59.3 使用者要的：不要拋物線），邊飛邊轉一點點
  const dist = Math.hypot(x1 - x0, y1 - y0)
  const dur = Math.max(200, Math.min(380, 140 + dist * 0.28)) * rnd(0.92, 1.08)
  const spin = (Math.random() < 0.5 ? -1 : 1) * rnd(180, 420)
  const frames: Keyframe[] = [
    { transform: `translate3d(${x0 - SIZE / 2}px, ${y0 - SIZE / 2}px, 0) rotate(0deg) scale(.8)`, opacity: 0 },
    { transform: `translate3d(${x0 + (x1 - x0) * 0.08 - SIZE / 2}px, ${y0 + (y1 - y0) * 0.08 - SIZE / 2}px, 0) rotate(${spin * 0.08}deg) scale(1)`, opacity: 1, offset: 0.08 },
    { transform: `translate3d(${x1 - SIZE / 2}px, ${y1 - SIZE / 2}px, 0) rotate(${spin}deg) scale(1.1)`, opacity: 1 },
  ]
  playSound('whoosh')
  const a = flyer.value!.animate(frames, { duration: dur, easing: 'cubic-bezier(.3,.1,.7,1)', fill: 'forwards' })
  a.onfinish = () => alive && impact(false)
  if (tier >= 3) {
    comet(dur)
    trail(dur)
  }
})

const RAINBOW = ['#ff7a7a', '#ffc94a', '#7fd98f', '#7faaff', '#c98bff']
/** 炫彩：跟著飛行物的彩虹彗星尾巴（一條漸層，前端貼著飛行物、後面淡掉；到了之後縮回去） */
function comet(dur: number) {
  if (!box.value) return
  const dist = Math.hypot(x1 - x0, y1 - y0)
  const L = Math.max(40, Math.min(130, dist * 0.55))
  const T = 14
  const el = document.createElement('span')
  el.className = 'tp comet'
  el.style.width = `${L}px`
  el.style.height = `${T}px`
  el.style.transformOrigin = `${L}px ${T / 2}px`
  el.style.background = `linear-gradient(90deg, transparent, ${RAINBOW.join(', ')}, #fffbe6)`
  box.value.appendChild(el)
  const ang = `rotate(${dirAng}rad)`
  const pos = (k: number) => `translate3d(${x0 + (x1 - x0) * k - L}px, ${y0 + (y1 - y0) * k - T / 2}px, 0) ${ang}`
  const fly = el.animate(
    [
      { transform: `${pos(0)} scaleX(0)`, opacity: 0 },
      { transform: `${pos(0.08)} scaleX(.35)`, opacity: 0.95, offset: 0.08 },
      { transform: `${pos(1)} scaleX(1)`, opacity: 0.95 },
    ],
    { duration: dur, easing: 'cubic-bezier(.3,.1,.7,1)', fill: 'forwards' },
  )
  fly.onfinish = () => {
    const out = el.animate([{ transform: `${pos(1)} scaleX(1)`, opacity: 0.95 }, { transform: `${pos(1)} scaleX(0)`, opacity: 0 }], { duration: 260, easing: 'ease-in', fill: 'forwards' })
    out.onfinish = () => el.remove()
  }
}

/** 炫彩：飛的路上一路灑下閃光、小點（每顆各自淡掉） */
function trail(dur: number) {
  const cs = [...RAINBOW, ...(item.kind === 'fruit' ? (JUICE[item.id] ?? []) : ['var(--color-yellow)'])]
  const n = 26
  // 飛的方向的垂直方向（軌跡左右散開一點）
  const nx = -(y1 - y0)
  const ny = x1 - x0
  const nl = Math.hypot(nx, ny) || 1
  for (let i = 1; i < n; i++) {
    const t = i / n
    // 跟飛行的 easing 差不多（前段慢一點）
    const e = t * t * (1.6 - 0.6 * t)
    const side = rnd(-12, 12)
    const px = x0 + (x1 - x0) * e + (nx / nl) * side
    const py = y0 + (y1 - y0) * e + (ny / nl) * side
    const spark = i % 3 === 0
    const sz = spark ? rnd(12, 19) : rnd(5, 9)
    const c = cs[i % cs.length]
    const html = spark ? svgSpark(c) : `<i style="background:${c};border-radius:50%"></i>`
    particle(
      html,
      'trail',
      [
        { transform: at(px - sz / 2, py - sz / 2, 'scale(1) rotate(0deg)'), opacity: 0.95 },
        { transform: at(px - sz / 2 + rnd(-6, 6), py - sz / 2 + rnd(4, 14), `scale(.2) rotate(${rnd(-90, 90)}deg)`), opacity: 0 },
      ],
      { duration: rnd(480, 720), delay: dur * e, easing: 'ease-out' },
      sz,
    )
  }
}

/** 加一個粒子元素並動起來，動完就拿掉 */
function particle(html: string, cls: string, frames: Keyframe[], opts: KeyframeAnimationOptions, size = 10, h = size) {
  if (!box.value) return
  const el = document.createElement('span')
  el.className = `tp ${cls}`
  el.style.width = `${size}px`
  el.style.height = `${h}px`
  el.innerHTML = html
  box.value.appendChild(el)
  const an = el.animate(frames, { fill: 'forwards', ...opts })
  an.onfinish = () => el.remove()
}
const at = (x: number, y: number, extra = '') => `translate3d(${x}px, ${y}px, 0) ${extra}`

/** 噴出去的小粒子：往外飛、受重力往下、變小淡掉 */
function spray(count: number, colors: string[], dist: [number, number], size: [number, number], shape: 'dot' | 'rect' = 'dot', still = false) {
  const n = still ? count : many(count)
  for (let i = 0; i < n; i++) {
    // 一半左右順著飛來的方向往前噴（扇形、寬度隨機），其他往四周亂噴
    const ang = Math.random() < 0.55 ? dirAng + rnd(-1.4, 1.4) : turn + (i / n) * Math.PI * 2 + rnd(-0.9, 0.9)
    const d = rnd(dist[0], dist[1]) * force * rnd(0.7, 1.15)
    const s = rnd(size[0], size[1])
    const dx = Math.cos(ang) * d
    const dy = Math.sin(ang) * d
    const g = rnd(10, 60)
    const rot = rnd(-360, 360)
    const c = colors[i % colors.length]
    const html = shape === 'dot' ? `<i style="background:${c};border-radius:50%"></i>` : `<i style="background:${c};border-radius:1px"></i>`
    const ox = x1 - s / 2
    const oy = y1 - s / 2
    if (still) {
      particle(html, '', [{ transform: at(ox + dx * 0.7, oy + dy * 0.7), opacity: 1 }, { transform: at(ox + dx * 0.7, oy + dy * 0.7), opacity: 0 }], { duration: 900 }, s)
      continue
    }
    particle(
      html,
      '',
      [
        { transform: at(ox, oy, 'scale(1)'), opacity: 1 },
        { transform: at(ox + dx * 0.75, oy + dy * 0.75 - 6, `rotate(${rot * 0.6}deg) scale(1)`), opacity: 1, offset: 0.45 },
        { transform: at(ox + dx, oy + dy + g, `rotate(${rot}deg) scale(.4)`), opacity: 0 },
      ],
      { duration: rnd(420, 860), easing: 'cubic-bezier(.2,.7,.4,1)', delay: rnd(0, 70) },
      s,
    )
  }
}

/** 閃亮以上的濺灑：往外拉長的水花（順著噴出去的方向拉長、甩出去、縮掉） */
function streaks(count: number, colors: string[], still: boolean) {
  if (still) return
  const n = many(count)
  for (let i = 0; i < n; i++) {
    const ang = Math.random() < 0.6 ? dirAng + rnd(-1.1, 1.1) : turn + (i / n) * Math.PI * 2 + rnd(-0.5, 0.5)
    const d = rnd(hitR * 1.1, hitR * 2.4) * force
    const len = rnd(10, 20)
    const th = rnd(3.5, 6)
    const c = colors[i % colors.length]
    const r = `rotate(${ang}rad)`
    const p = (k: number) => at(x1 + Math.cos(ang) * d * k - len / 2, y1 + Math.sin(ang) * d * k - th / 2 + k * k * rnd(4, 18), r)
    particle(
      `<i style="background:${c};border-radius:${th}px"></i>`,
      'streak',
      [
        { transform: `${p(0.15)} scaleX(.3)`, opacity: 1 },
        { transform: `${p(0.6)} scaleX(1.5)`, opacity: 1, offset: 0.35 },
        { transform: `${p(1)} scaleX(.4)`, opacity: 0 },
      ],
      { duration: rnd(380, 620), easing: 'cubic-bezier(.15,.7,.4,1)', delay: rnd(0, 50) },
      len,
      th,
    )
  }
}
/** 閃亮以上：污漬下緣往下流的幾滴汁 */
function drips(n: number, c: string, w: number, still: boolean) {
  if (still) return
  for (let i = 0; i < n; i++) {
    const s = rnd(5, 8)
    const ox = x1 - s / 2 + rnd(-w * 0.32, w * 0.32)
    const oy = y1 - s / 2 + w * rnd(0.18, 0.34)
    const fall = rnd(14, 30)
    particle(
      `<i style="background:${c};border-radius:50% 50% 50% 50% / 60% 60% 40% 40%"></i>`,
      'drip',
      [
        { transform: at(ox, oy, 'scale(.3, .3)'), opacity: 0 },
        { transform: at(ox, oy, 'scale(1, 1)'), opacity: 1, offset: 0.2 },
        { transform: at(ox, oy + fall * 0.5, 'scale(.9, 1.5)'), opacity: 1, offset: 0.6 },
        { transform: at(ox, oy + fall, 'scale(.6, 1.2)'), opacity: 0 },
      ],
      { duration: rnd(1300, 1900), easing: 'ease-in', delay: rnd(250, 600) },
      s,
    )
  }
}

/** 往上飄的小圖（愛心、星星） */
function floatUp(n: number, html: string, still: boolean) {
  for (let i = 0; i < n; i++) {
    const s = rnd(14, 22)
    const ox = x1 - s / 2 + rnd(-hitR * 0.7, hitR * 0.7)
    const oy = y1 - s / 2 + rnd(-6, 10)
    const sway = rnd(-18, 18)
    if (still) {
      particle(html, '', [{ transform: at(ox, oy - 20), opacity: 1 }, { transform: at(ox, oy - 20), opacity: 0 }], { duration: 1200 }, s)
      continue
    }
    particle(
      html,
      '',
      [
        { transform: at(ox, oy, 'scale(.3)'), opacity: 0 },
        { transform: at(ox + sway * 0.4, oy - 22, 'scale(1.1)'), opacity: 1, offset: 0.2 },
        { transform: at(ox - sway * 0.3, oy - 60, 'scale(1)'), opacity: 1, offset: 0.65 },
        { transform: at(ox + sway, oy - rnd(85, 120), 'scale(.8)'), opacity: 0 },
      ],
      { duration: rnd(1100, 1500), easing: 'ease-out', delay: i * rnd(60, 110) },
      s,
    )
  }
}

const SVG_HEART = '<svg viewBox="0 0 40 40" width="100%" height="100%"><path d="M20 33 7 20a7.5 7.5 0 0 1 13-8 7.5 7.5 0 0 1 13 8z" fill="var(--color-red)" stroke="var(--color-ink)" stroke-width="2.6" stroke-linejoin="round"/></svg>'
const svgStar = (c: string) => `<svg viewBox="0 0 40 40" width="100%" height="100%"><path d="M20 5l4.4 9.2 10 1.3-7.3 7 1.8 9.9L20 27.6l-8.9 4.8 1.8-9.9-7.3-7 10-1.3z" fill="${c}" stroke="var(--color-ink)" stroke-width="2.6" stroke-linejoin="round"/></svg>`
const svgSpark = (c: string) => `<svg viewBox="0 0 20 20" width="100%" height="100%"><path d="M10 0l2.4 7.6L20 10l-7.6 2.4L10 20l-2.4-7.6L0 10l7.6-2.4z" fill="${c}"/></svg>`
const svgPetal = (c: string) => `<svg viewBox="0 0 20 20" width="100%" height="100%"><ellipse cx="10" cy="10" rx="5" ry="9" fill="${c}" stroke="var(--color-ink)" stroke-width="1.6"/></svg>`
/** 壓扁的汁液一大片（不規則的圓，邊上凸幾滴） */
const svgSplat = (c: string) =>
  `<svg viewBox="-50 -50 100 100" width="100%" height="100%"><path d="M0-34c10 0 12-10 20-8s2 12 10 16 16-2 16 8-12 6-10 14 10 14 2 18-10-6-16 0-6 16-16 14-4-14-12-14-14 10-20 4 6-12 0-18-16 2-16-8 14-4 12-12-8-14 0-18 12 8 14 0 0-14 4-14z" fill="${c}" stroke="var(--color-ink)" stroke-width="3" stroke-linejoin="round"/><ellipse cx="-10" cy="-10" rx="7" ry="4" fill="var(--color-card)" opacity=".55"/></svg>`

/** 炸開的那一下（v1.2.0 使用者要的：普通也要炸開）：汁液顏色的尖刺爆炸圖形一下子放大、碎掉淡出 */
const svgBurst = (c: string, c2: string) => {
  const pts: string[] = []
  const n = 11
  for (let i = 0; i < n * 2; i++) {
    const a = (i / (n * 2)) * Math.PI * 2 + turn
    const r = i % 2 ? rnd(16, 24) : rnd(36, 48)
    pts.push(`${(Math.cos(a) * r).toFixed(1)},${(Math.sin(a) * r).toFixed(1)}`)
  }
  return `<svg viewBox="-50 -50 100 100" width="100%" height="100%"><polygon points="${pts.join(' ')}" fill="${c}" stroke="var(--color-ink)" stroke-width="3" stroke-linejoin="round"/><circle r="13" fill="${c2}" opacity=".9"/></svg>`
}
function pop(cs: string[], still: boolean) {
  if (still) return
  const w = hitR * 2.1 * force
  particle(
    svgBurst(cs[0], cs[1] ?? 'var(--color-card)'),
    'burst',
    [
      { transform: at(x1 - w / 2, y1 - w / 2, 'scale(.15) rotate(0deg)'), opacity: 1 },
      { transform: at(x1 - w / 2, y1 - w / 2, 'scale(1) rotate(12deg)'), opacity: 1, offset: 0.35 },
      { transform: at(x1 - w / 2, y1 - w / 2, 'scale(1.25) rotate(18deg)'), opacity: 0 },
    ],
    { duration: 300, easing: 'cubic-bezier(.2,.8,.3,1)' },
    w,
  )
}

/** 命中 */
function impact(still: boolean) {
  props.flight.onHit?.()
  const fruit = item.kind === 'fruit'
  playSound(fruit ? 'splat' : 'chime')
  const fl = flyer.value
  if (fl && !still) {
    // 飛行物：水果壓扁變成汁、友善道具彈一下消失
    const base = `translate3d(${x1 - SIZE / 2}px, ${y1 - SIZE / 2}px, 0)`
    fl.animate(
      fruit
        ? [
            { transform: `${base} scale(1.2, .8)`, opacity: 1 },
            { transform: `${base} scale(1.6, .3)`, opacity: 0 },
          ]
        : [
            { transform: `${base} scale(1)`, opacity: 1 },
            { transform: `${base} scale(1.4)`, opacity: 1, offset: 0.4 },
            { transform: `${base} scale(.2)`, opacity: 0 },
          ],
      { duration: fruit ? 140 : 360, easing: 'ease-out', fill: 'forwards' },
    )
  }
  // 炫彩：命中多一圈光環和亮點
  if (tier >= 3 && !still) {
    const r = hitR * 2.2
    particle(
      '<i style="background:transparent;border:2.5px solid var(--color-yellow);border-radius:50%;box-shadow:0 0 0 1.5px var(--color-ink)"></i>',
      'halo',
      [
        { transform: at(x1 - r / 2, y1 - r / 2, 'scale(.2)'), opacity: 1 },
        { transform: at(x1 - r / 2, y1 - r / 2, 'scale(1.25)'), opacity: 0 },
      ],
      { duration: 520, easing: 'cubic-bezier(.2,.7,.3,1)' },
      r,
    )
    for (let i = 0; i < 6; i++) sparkle(i, still)
  }
  // 友善的道具閃亮以上也多一點濺開的小點（顏色照效果）
  if (tier >= 2 && item.kind !== 'fruit') spray(still ? 4 : 7, SPRINKLE[item.fx] ?? PARTY, [hitR * 0.8, hitR * 1.9], [3, 6], 'dot', still)
  let life = 1600
  switch (item.fx) {
    case 'splat':
    case 'golden': {
      const cs = JUICE[item.id] ?? ['var(--color-red)']
      const c = cs[0]
      const w = hitR * rnd(1.1, 1.6) * (tier >= 3 ? 1.15 : 1)
      // 每一級都先「砰」一下炸開
      pop(cs, still)
      if (tier <= 1) {
        // 普通：炸開＋整顆碎成果肉塊、汁滴往四周飛（沒有污漬、水花）
        spray(still ? 3 : 9, [c, ...cs.slice(1)], [hitR * 1.1, hitR * 2.3], [7, 12], 'rect', still)
        spray(still ? 3 : 14, [c, c, ...cs.slice(1)], [hitR * 1.2, hitR * 2.6], [3, 7], 'dot', still)
        life = 1300
        break
      }
      // 污漬（每次轉不同角度、壓扁的方向不同）：先壓扁擴散，停 2 秒，再淡掉
      const rot = `rotate(${rnd(0, 360)}deg)`
      const sx = rnd(0.85, 1.2)
      const sy = rnd(0.75, 1.05)
      particle(
        svgSplat(c),
        'stain',
        still
          ? [{ opacity: 0.9, transform: at(x1 - w / 2, y1 - w / 2) }, { opacity: 0.9, transform: at(x1 - w / 2, y1 - w / 2), offset: 0.8 }, { opacity: 0, transform: at(x1 - w / 2, y1 - w / 2) }]
          : [
              { transform: at(x1 - w / 2, y1 - w / 2, `${rot} scale(.2, .1)`), opacity: 1 },
              { transform: at(x1 - w / 2, y1 - w / 2, `${rot} scale(${sx * 1.25}, ${sy * 0.8})`), opacity: 1, offset: 0.06 },
              { transform: at(x1 - w / 2, y1 - w / 2, `${rot} scale(${sx * 0.95}, ${sy * 1.05})`), opacity: 0.92, offset: 0.12 },
              { transform: at(x1 - w / 2, y1 - w / 2 + 3, `${rot} scale(${sx}, ${sy})`), opacity: 0.85, offset: 0.82 },
              { transform: at(x1 - w / 2, y1 - w / 2 + rnd(4, 12), `${rot} scale(${sx}, ${sy})`), opacity: 0 },
            ],
        { duration: 2600, easing: 'ease-out' },
        w,
      )
      spray(still ? 5 : 10, [c, c, ...cs.slice(1)], [hitR * 0.9, hitR * 2], [4, 9], 'dot', still)
      streaks(7, [c, c, ...cs.slice(1)], still)
      drips(tier >= 3 ? 4 : 3, c, w, still)
      if (item.fx === 'golden') {
        spray(still ? 6 : 14, ['var(--color-yellow)', 'var(--color-card)', 'var(--color-red)'], [hitR * 1.2, hitR * 2.6], [5, 8], 'rect', still)
        for (let i = 0; i < 6; i++) sparkle(i, still)
      }
      life = 2700
      break
    }
    case 'hearts':
      floatUp(still ? 6 : many(6), SVG_HEART, still)
      life = 2100
      break
    case 'stars':
      for (let i = 0, n = many(8); i < n; i++) {
        const s = rnd(10, 20)
        const ang = turn + (i / n) * Math.PI * 2 + rnd(-0.6, 0.6)
        const d = rnd(hitR * 0.9, hitR * 2.3) * force
        const ox = x1 - s / 2
        const oy = y1 - s / 2
        particle(
          svgStar('var(--color-yellow)'),
          '',
          still
            ? [{ transform: at(ox + Math.cos(ang) * d, oy + Math.sin(ang) * d), opacity: 1 }, { transform: at(ox + Math.cos(ang) * d, oy + Math.sin(ang) * d), opacity: 0 }]
            : [
                { transform: at(ox, oy, 'scale(.2)'), opacity: 1 },
                { transform: at(ox + Math.cos(ang) * d, oy + Math.sin(ang) * d, `rotate(${rnd(90, 240)}deg) scale(1)`), opacity: 1, offset: 0.6 },
                { transform: at(ox + Math.cos(ang) * d * 1.1, oy + Math.sin(ang) * d * 1.1 + 8, `rotate(${rnd(240, 360)}deg) scale(.5)`), opacity: 0 },
              ],
          { duration: rnd(700, 950), easing: 'cubic-bezier(.2,.8,.3,1)' },
          s,
        )
      }
      break
    case 'petals':
      for (let i = 0, n = many(12); i < n; i++) {
        const s = rnd(8, 15)
        const ox = x1 - s / 2 + rnd(-hitR * 1.3, hitR * 1.3)
        const oy = y1 - s / 2 - hitR * rnd(0.8, 1.6)
        const c = PARTY[i % 3]
        particle(
          svgPetal(c),
          '',
          still
            ? [{ transform: at(ox, oy + hitR), opacity: 1 }, { transform: at(ox, oy + hitR), opacity: 0 }]
            : [
                { transform: at(ox, oy, `rotate(${rnd(0, 180)}deg)`), opacity: 0 },
                { transform: at(ox + rnd(-10, 10), oy + hitR * 0.8, `rotate(${rnd(180, 360)}deg)`), opacity: 1, offset: 0.35 },
                { transform: at(ox + rnd(-16, 16), oy + hitR * 2.3, `rotate(${rnd(360, 540)}deg)`), opacity: 0 },
              ],
          { duration: rnd(1200, 1700), easing: 'ease-in-out', delay: i * 45 },
          s,
        )
      }
      life = 2400
      break
    case 'confetti':
      spray(still ? 8 : 18, PARTY, [hitR * 1.2, hitR * 2.8], [5, 9], 'rect', still)
      if (item.id === 'fireworks') for (let i = 0; i < 5; i++) sparkle(i, still)
      break
    case 'sparkle':
      for (let i = 0, n = many(7); i < n; i++) sparkle(i, still)
      break
    case 'pop':
      spray(still ? 5 : 9, ['var(--color-red)'], [hitR, hitR * 2], [5, 9], 'rect', still)
      floatUp(tier <= 1 ? 2 : 3, SVG_HEART, still)
      life = 2000
      break
    case 'burst': {
      const cs = JUICE[item.id] ?? ['var(--color-yellow)']
      spray(still ? 4 : 7, [cs[0]], [hitR * 1.2, hitR * 2.4], [10, 14], 'dot', still)
      spray(still ? 3 : 6, cs, [hitR * 0.8, hitR * 1.8], [4, 7], 'dot', still)
      break
    }
  }
  later(() => landed(props.flight.key), life)
}
function sparkle(i: number, still: boolean) {
  const s = rnd(10, 22)
  const ox = x1 - s / 2 + rnd(-hitR * 1.5, hitR * 1.5)
  const oy = y1 - s / 2 + rnd(-hitR * 1.5, hitR * 1.1)
  particle(
    svgSpark(i % 2 ? 'var(--color-yellow)' : 'var(--color-card)'),
    'spark',
    still
      ? [{ transform: at(ox, oy), opacity: 1 }, { transform: at(ox, oy), opacity: 0 }]
      : [
          { transform: at(ox, oy, 'scale(0) rotate(0deg)'), opacity: 1 },
          { transform: at(ox, oy, 'scale(1.1) rotate(45deg)'), opacity: 1, offset: 0.4 },
          { transform: at(ox, oy, 'scale(0) rotate(90deg)'), opacity: 0 },
        ],
    { duration: rnd(550, 800), easing: 'ease-out', delay: i * rnd(50, 90) },
    s,
  )
}
</script>

<template>
  <div ref="box" class="tf">
    <span ref="flyer" class="flyer" :class="{ glow: tier >= 3 }" :style="{ width: `${SIZE}px`, height: `${SIZE}px`, transform: `translate3d(${x0 - SIZE / 2}px, ${y0 - SIZE / 2}px, 0) scale(.7)` }">
      <TossIcon :id="flight.item" />
    </span>
  </div>
</template>

<style scoped>
.tf {
  position: fixed;
  inset: 0;
  pointer-events: none;
}
.flyer {
  position: absolute;
  left: 0;
  top: 0;
  will-change: transform, opacity;
  filter: drop-shadow(2px 3px 0 rgb(20 20 20 / 0.35));
}
.flyer.glow {
  filter: drop-shadow(0 0 5px var(--color-yellow)) drop-shadow(0 0 2px #fff) drop-shadow(2px 3px 0 rgb(20 20 20 / 0.35));
}
.tf :deep(.tp) {
  position: absolute;
  left: 0;
  top: 0;
  will-change: transform, opacity;
}
.tf :deep(.tp > i) {
  display: block;
  width: 100%;
  height: 100%;
  border: 1.2px solid var(--color-ink);
}
.tf :deep(.stain) {
  z-index: -1;
}
.tf :deep(.comet) {
  z-index: -1;
  border-radius: 999px;
}
</style>

<script setup lang="ts">
// 一次丟道具：從丟的人的頭像沿弧線飛到被丟的人的頭像，邊飛邊轉（每次弧度、速度、轉幾圈都不一樣），
// 命中時照道具播效果（番茄壓扁＋汁液噴開＋污漬 2 秒淡掉；友善道具撒花、愛心上飄…）。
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
const SIZE = 36
const fx = props.flight.from
const tx = props.flight.to
const x0 = fx.left + fx.width / 2
const y0 = fx.top + fx.height / 2
const x1 = tx.left + tx.width / 2 + rnd(-5, 5)
const y1 = tx.top + tx.height / 2 + rnd(-5, 5)
/** 命中區大小（照頭像大小） */
const hitR = Math.max(24, Math.min(tx.width, tx.height) / 2)

/** 汁液的顏色 */
const JUICE: Record<string, string> = {
  tomato: 'var(--color-red)',
  banana: 'var(--color-yellow)',
  egg: 'var(--color-yellow)',
  watermelon: 'var(--color-red)',
  lemon: 'var(--color-yellow)',
  cake: 'var(--color-card)',
  goldtomato: 'var(--color-yellow)',
}
const PARTY = ['var(--color-red)', 'var(--color-yellow)', 'var(--color-blue)', 'var(--color-green)', 'var(--color-card)']

onMounted(() => {
  if (reducedMotion()) {
    if (flyer.value) flyer.value.style.opacity = '0'
    impact(true)
    return
  }
  // 弧線：二次貝茲曲線，控制點在中間往上（偶爾往旁邊偏一點）
  const dist = Math.hypot(x1 - x0, y1 - y0)
  const lift = rnd(0.28, 0.5) * dist + rnd(30, 70)
  const cx = (x0 + x1) / 2 + rnd(-0.15, 0.15) * dist
  // 最高點不飛出畫面（曲線最高點約在 (y0 + 2cy + y1) / 4）
  const cy = Math.max(Math.min(y0, y1) - lift, (4 * 24 - y0 - y1) / 2)
  const dur = Math.max(420, Math.min(820, 320 + dist * 0.55)) * rnd(0.9, 1.12)
  const spin = (Math.random() < 0.5 ? -1 : 1) * rnd(320, 760)
  const peak = rnd(1.15, 1.35)
  const N = 18
  const frames: Keyframe[] = []
  for (let i = 0; i <= N; i++) {
    const t = i / N
    const u = 1 - t
    const x = u * u * x0 + 2 * u * t * cx + t * t * x1
    const y = u * u * y0 + 2 * u * t * cy + t * t * y1
    // 拋到最高點時大一點（往鏡頭靠近的感覺），落下時縮回來
    const s = 0.7 + (peak - 0.7) * Math.sin(Math.PI * Math.min(1, t * 1.1)) + (t > 0.9 ? 0.3 * (1 - (1 - t) * 10) : 0)
    frames.push({ transform: `translate3d(${x - SIZE / 2}px, ${y - SIZE / 2}px, 0) rotate(${spin * t}deg) scale(${s.toFixed(3)})`, opacity: t < 0.08 ? t / 0.08 : 1 })
  }
  playSound('whoosh')
  const a = flyer.value!.animate(frames, { duration: dur, easing: 'cubic-bezier(.35,.05,.6,1)', fill: 'forwards' })
  a.onfinish = () => alive && impact(false)
})

/** 加一個粒子元素並動起來，動完就拿掉 */
function particle(html: string, cls: string, frames: Keyframe[], opts: KeyframeAnimationOptions, size = 10) {
  if (!box.value) return
  const el = document.createElement('span')
  el.className = `tp ${cls}`
  el.style.width = el.style.height = `${size}px`
  el.innerHTML = html
  box.value.appendChild(el)
  const an = el.animate(frames, { fill: 'forwards', ...opts })
  an.onfinish = () => el.remove()
}
const at = (x: number, y: number, extra = '') => `translate3d(${x}px, ${y}px, 0) ${extra}`

/** 噴出去的小粒子：往外飛、受重力往下、變小淡掉 */
function spray(n: number, colors: string[], dist: [number, number], size: [number, number], shape: 'dot' | 'rect' = 'dot', still = false) {
  for (let i = 0; i < n; i++) {
    const ang = (i / n) * Math.PI * 2 + rnd(-0.35, 0.35)
    const d = rnd(dist[0], dist[1])
    const s = rnd(size[0], size[1])
    const dx = Math.cos(ang) * d
    const dy = Math.sin(ang) * d
    const g = rnd(18, 42)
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
      { duration: rnd(480, 760), easing: 'cubic-bezier(.2,.7,.4,1)', delay: rnd(0, 40) },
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
  let life = 1600
  switch (item.fx) {
    case 'splat':
    case 'golden': {
      const c = JUICE[item.id] ?? 'var(--color-red)'
      const w = hitR * 1.35
      // 污漬：先壓扁擴散，停 2 秒，再淡掉
      particle(
        svgSplat(c),
        'stain',
        still
          ? [{ opacity: 0.9, transform: at(x1 - w / 2, y1 - w / 2) }, { opacity: 0.9, transform: at(x1 - w / 2, y1 - w / 2), offset: 0.8 }, { opacity: 0, transform: at(x1 - w / 2, y1 - w / 2) }]
          : [
              { transform: at(x1 - w / 2, y1 - w / 2, 'scale(.2, .1)'), opacity: 1 },
              { transform: at(x1 - w / 2, y1 - w / 2, 'scale(1.25, .8)'), opacity: 1, offset: 0.06 },
              { transform: at(x1 - w / 2, y1 - w / 2, 'scale(.95, 1.05)'), opacity: 0.92, offset: 0.12 },
              { transform: at(x1 - w / 2, y1 - w / 2 + 3, 'scale(1)'), opacity: 0.85, offset: 0.82 },
              { transform: at(x1 - w / 2, y1 - w / 2 + 6, 'scale(1)'), opacity: 0 },
            ],
        { duration: 2600, easing: 'ease-out' },
        w,
      )
      spray(still ? 5 : 10, [c], [hitR * 0.9, hitR * 2], [4, 9], 'dot', still)
      if (item.fx === 'golden') {
        spray(still ? 6 : 14, ['var(--color-yellow)', 'var(--color-card)', 'var(--color-red)'], [hitR * 1.2, hitR * 2.6], [5, 8], 'rect', still)
        for (let i = 0; i < 6; i++) sparkle(i, still)
      }
      life = 2700
      break
    }
    case 'hearts':
      floatUp(6, SVG_HEART, still)
      life = 2100
      break
    case 'stars':
      for (let i = 0; i < 8; i++) {
        const s = rnd(12, 18)
        const ang = (i / 8) * Math.PI * 2 + rnd(-0.3, 0.3)
        const d = rnd(hitR * 1.1, hitR * 2)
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
      for (let i = 0; i < 12; i++) {
        const s = rnd(9, 14)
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
      for (let i = 0; i < 7; i++) sparkle(i, still)
      break
    case 'pop':
      spray(still ? 5 : 9, ['var(--color-red)'], [hitR, hitR * 2], [5, 9], 'rect', still)
      floatUp(3, SVG_HEART, still)
      life = 2000
      break
    case 'burst': {
      const c = item.id === 'grapes' ? 'var(--color-blue)' : 'var(--color-yellow)'
      spray(still ? 4 : 7, [c], [hitR * 1.2, hitR * 2.4], [10, 14], 'dot', still)
      break
    }
  }
  later(() => landed(props.flight.key), life)
}
function sparkle(i: number, still: boolean) {
  const s = rnd(12, 20)
  const ox = x1 - s / 2 + rnd(-hitR * 1.3, hitR * 1.3)
  const oy = y1 - s / 2 + rnd(-hitR * 1.3, hitR)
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
    <span ref="flyer" class="flyer" :style="{ width: `${SIZE}px`, height: `${SIZE}px`, transform: `translate3d(${x0 - SIZE / 2}px, ${y0 - SIZE / 2}px, 0) scale(.7)` }">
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
</style>

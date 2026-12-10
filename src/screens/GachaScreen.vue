<script setup lang="ts">
// 轉蛋頁（v1.1.0 使用者要的）：左邊扭蛋機，右邊點數、「抽一次」、收集進度；左下返回旁邊「規則」（i）跳視窗。
// 抽一次的動畫（全部只動 transform、opacity，每一段接著下一段）：
//   把手轉一圈、裡面的扭蛋晃 → 扭蛋從出口掉下來彈兩下 → 背景淡下來、扭蛋飛到畫面中間放大
//   → 抖三下 → 上半殼往上飛走、下半殼往下掉、一圈閃光＋光芒、道具彈出來、彩紙噴開 → 名字、新的／重複 → 「收下／再抽一次」
// 減少動態：直接顯示結果。
import { computed, nextTick, onBeforeUnmount, ref } from 'vue'
import { gacha, pull, type PullResult } from '@/core/gacha'
import { playSound } from '@/core/audio'
import { reducedMotion } from '@/core/motion'
import { GACHA_COST, TOSS_ITEMS } from '@/data/tossItems'
import { S } from '@/data/strings'
import Btn from '@/ui/Btn.vue'
import Dialog from '@/ui/Dialog.vue'
import Page from '@/ui/Page.vue'
import TossIcon from '@/ui/toss/TossIcon.vue'

const T = S.gacha
const owned = computed(() => TOSS_ITEMS.filter((t) => gacha.owned.includes(t.id)).length)
const pulls = computed(() => Math.floor(gacha.points / GACHA_COST))
/** 進度條：這一次還差幾點（滿了就全亮） */
const pips = computed(() => (pulls.value > 0 ? GACHA_COST : gacha.points % GACHA_COST))
const rulesOpen = ref(false)

// 扭蛋機裡的扭蛋（位置固定，顏色交錯）
const CAPS = ['var(--color-red)', 'var(--color-blue)', 'var(--color-yellow)', 'var(--color-green, #3a8f4a)']
const balls = [
  [70, 112, 0, 20], [100, 118, 1, -30], [130, 112, 2, 40], [56, 88, 3, 10], [86, 92, 2, -60],
  [116, 90, 0, 70], [144, 86, 1, -10], [72, 64, 1, 50], [102, 66, 3, -40], [130, 60, 0, 15],
].map(([x, y, c, r]) => ({ x, y, c: CAPS[c], r }))

const knob = ref<SVGGElement>()
const inner = ref<SVGGElement>()
const drop = ref<HTMLElement>()
const cap = ref<HTMLElement>()
const top = ref<HTMLElement>()
const bot = ref<HTMLElement>()
const flash = ref<HTMLElement>()
const rays = ref<HTMLElement>()
const prize = ref<HTMLElement>()
const burst = ref<HTMLElement>()

/** 進行中（按鈕鎖住） */
const busy = ref(false)
/** 揭曉層：null＝沒開；stage 控制文字、按鈕出現 */
const show = ref<{ res: PullResult; color: string; stage: 'fly' | 'open' | 'done'; closing: boolean } | null>(null)
const dropColor = ref(CAPS[0])
const dropOn = ref(false)

let alive = true
const anims: Animation[] = []
onBeforeUnmount(() => {
  alive = false
  anims.forEach((a) => a.cancel())
})
const wait = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms))
function run(el: Element | undefined, frames: Keyframe[], opts: KeyframeAnimationOptions) {
  if (!el) return Promise.resolve()
  const a = el.animate(frames, { fill: 'forwards', ...opts })
  anims.push(a)
  return a.finished.then(() => undefined).catch(() => undefined)
}

async function doPull() {
  if (busy.value) return
  const res = pull()
  if (!res) return
  busy.value = true
  const color = CAPS[Math.floor(Math.random() * CAPS.length)]
  if (reducedMotion()) {
    show.value = { res, color, stage: 'done', closing: false }
    playSound(res.fresh ? 'win' : 'reveal')
    busy.value = false
    return
  }
  // 1. 把手轉一圈、扭蛋晃
  playSound('tick')
  const spin = run(knob.value, [{ transform: 'rotate(0deg)' }, { transform: 'rotate(380deg)', offset: 0.8 }, { transform: 'rotate(360deg)' }], { duration: 820, easing: 'cubic-bezier(.45,0,.25,1)' })
  run(inner.value, [
    { transform: 'translate(0,0) rotate(0deg)' },
    { transform: 'translate(-3px,2px) rotate(-3deg)' },
    { transform: 'translate(4px,-2px) rotate(3deg)' },
    { transform: 'translate(-3px,-1px) rotate(-2deg)' },
    { transform: 'translate(2px,2px) rotate(2deg)' },
    { transform: 'translate(0,0) rotate(0deg)' },
  ], { duration: 820, easing: 'ease-in-out' })
  window.setTimeout(() => alive && playSound('tick'), 280)
  window.setTimeout(() => alive && playSound('tick'), 560)
  await spin
  if (!alive) return
  // 2. 扭蛋從出口掉下來、彈兩下
  dropColor.value = color
  dropOn.value = true
  await nextTick()
  playSound('piece')
  await run(drop.value, [
    { transform: 'translateY(-26px) scale(.8)', opacity: 0 },
    { transform: 'translateY(0) scale(1.08, .9)', opacity: 1, offset: 0.4 },
    { transform: 'translateY(-12px) scale(.96, 1.04)', offset: 0.62 },
    { transform: 'translateY(0) scale(1.04, .95)', offset: 0.8 },
    { transform: 'translateY(-3px) scale(1)', offset: 0.9 },
    { transform: 'translateY(0) scale(1)', opacity: 1 },
  ], { duration: 620, easing: 'ease-out' })
  if (!alive) return
  // 3. 飛到畫面中間放大
  const from = drop.value?.getBoundingClientRect()
  show.value = { res, color, stage: 'fly', closing: false }
  await nextTick()
  dropOn.value = false
  const to = cap.value?.getBoundingClientRect()
  if (from && to) {
    const dx = from.left + from.width / 2 - (to.left + to.width / 2)
    const dy = from.top + from.height / 2 - (to.top + to.height / 2)
    const k = from.width / to.width
    playSound('whoosh')
    await run(cap.value, [
      { transform: `translate(${dx}px, ${dy}px) scale(${k}) rotate(0deg)` },
      { transform: `translate(${dx * 0.35}px, ${dy * 0.35 - 40}px) scale(${(k + 1) / 2}) rotate(-200deg)`, offset: 0.55 },
      { transform: 'translate(0, 0) scale(1.08) rotate(-372deg)', offset: 0.85 },
      { transform: 'translate(0, 0) scale(1) rotate(-360deg)' },
    ], { duration: 720, easing: 'cubic-bezier(.3,.1,.3,1)' })
  }
  if (!alive) return
  // 4. 抖三下（越抖越大）
  await run(cap.value, [
    { transform: 'rotate(0deg) scale(1)' },
    { transform: 'rotate(-6deg) scale(1.02)', offset: 0.12 },
    { transform: 'rotate(6deg) scale(1.02)', offset: 0.24 },
    { transform: 'rotate(0deg) scale(1)', offset: 0.34 },
    { transform: 'rotate(-10deg) scale(1.04)', offset: 0.48 },
    { transform: 'rotate(10deg) scale(1.04)', offset: 0.6 },
    { transform: 'rotate(0deg) scale(1)', offset: 0.7 },
    { transform: 'rotate(-14deg) scale(1.07)', offset: 0.8 },
    { transform: 'rotate(14deg) scale(1.09)', offset: 0.9 },
    { transform: 'rotate(0deg) scale(1.12)' },
  ], { duration: 900, easing: 'ease-in-out' })
  if (!alive) return
  // 5. 打開
  show.value.stage = 'open'
  playSound(res.fresh ? 'win' : 'reveal')
  run(top.value, [{ transform: 'translate(0,0) rotate(0deg)', opacity: 1 }, { transform: 'translate(-34px,-150px) rotate(-40deg)', opacity: 1, offset: 0.6 }, { transform: 'translate(-50px,-190px) rotate(-55deg)', opacity: 0 }], { duration: 620, easing: 'cubic-bezier(.2,.7,.4,1)' })
  run(bot.value, [{ transform: 'translate(0,0) rotate(0deg)', opacity: 1 }, { transform: 'translate(26px,120px) rotate(28deg)', opacity: 0 }], { duration: 560, easing: 'cubic-bezier(.5,0,.8,.6)' })
  run(flash.value, [{ transform: 'scale(.2)', opacity: 0.95 }, { transform: 'scale(2.6)', opacity: 0 }], { duration: 480, easing: 'cubic-bezier(.2,.7,.3,1)' })
  run(rays.value, [{ transform: 'scale(0) rotate(0deg)', opacity: 0 }, { transform: 'scale(1.05) rotate(40deg)', opacity: 1, offset: 0.25 }, { transform: 'scale(1) rotate(120deg)', opacity: 1 }], { duration: 3600, easing: 'cubic-bezier(.2,.6,.4,1)' })
  run(prize.value, [
    { transform: 'translateY(30px) scale(0) rotate(-25deg)', opacity: 0 },
    { transform: 'translateY(-14px) scale(1.25) rotate(8deg)', opacity: 1, offset: 0.55 },
    { transform: 'translateY(4px) scale(.94) rotate(-3deg)', offset: 0.78 },
    { transform: 'translateY(0) scale(1) rotate(0deg)', opacity: 1 },
  ], { duration: 720, easing: 'cubic-bezier(.3,.8,.4,1)' })
  confetti(res.fresh ? 28 : 14)
  await wait(520)
  if (!alive || !show.value) return
  show.value.stage = 'done'
  busy.value = false
}

/** 彩紙：每一片各自飛（方向、距離、轉幾圈、多久都不一樣） */
function confetti(n: number) {
  const box = burst.value
  if (!box) return
  const colors = ['var(--color-red)', 'var(--color-yellow)', 'var(--color-blue)', 'var(--color-green, #3a8f4a)', 'var(--color-card)']
  for (let i = 0; i < n; i++) {
    const el = document.createElement('i')
    const w = 6 + Math.random() * 6
    el.style.cssText = `width:${w}px;height:${w * (0.45 + Math.random() * 0.6)}px;background:${colors[i % colors.length]}`
    box.appendChild(el)
    const ang = (i / n) * Math.PI * 2 + (Math.random() - 0.5) * 0.5
    const d = 110 + Math.random() * 150
    const x = Math.cos(ang) * d
    const y = Math.sin(ang) * d
    const rot = (Math.random() - 0.5) * 900
    const a = el.animate(
      [
        { transform: 'translate(0,0) rotate(0deg) scale(.4)', opacity: 1 },
        { transform: `translate(${x * 0.8}px, ${y * 0.8 - 20}px) rotate(${rot * 0.6}deg) scale(1)`, opacity: 1, offset: 0.45 },
        { transform: `translate(${x}px, ${y + 70}px) rotate(${rot}deg) scale(.8)`, opacity: 0 },
      ],
      { duration: 900 + Math.random() * 600, delay: Math.random() * 60, easing: 'cubic-bezier(.15,.7,.4,1)', fill: 'forwards' },
    )
    anims.push(a)
    a.onfinish = () => el.remove()
  }
}

/** 收下：整層往下沉、淡掉 */
async function closeShow() {
  if (!show.value || show.value.closing) return
  show.value.closing = true
  playSound('tap')
  await wait(reducedMotion() ? 0 : 260)
  if (alive) show.value = null
}
async function again() {
  if (busy.value) return
  await closeShow()
  if (alive) doPull()
}
</script>

<template>
  <Page :title="T.title" label="GACHA" :num="T.pts(gacha.points)">
    <div class="wrap">
      <!-- 扭蛋機 -->
      <div class="stage rise" style="--i: 1">
        <div class="machine obj">
          <svg viewBox="0 0 200 270" aria-hidden="true">
            <rect x="34" y="168" width="140" height="100" rx="8" fill="var(--color-ink)" />
            <!-- 玻璃罩 -->
            <circle cx="104" cy="92" r="80" fill="var(--color-ink)" />
            <circle cx="100" cy="88" r="80" fill="var(--color-card)" stroke="var(--color-ink)" stroke-width="4" />
            <g ref="inner" class="inner">
              <g v-for="(b, i) in balls" :key="i" :transform="`translate(${b.x} ${b.y}) rotate(${b.r})`">
                <path d="M-14 0a14 14 0 0 1 28 0z" :fill="b.c" stroke="var(--color-ink)" stroke-width="2.6" />
                <path d="M-14 0a14 14 0 0 0 28 0z" fill="var(--color-card)" stroke="var(--color-ink)" stroke-width="2.6" />
              </g>
            </g>
            <path d="M48 52a62 62 0 0 1 40-30" fill="none" stroke="var(--color-card)" stroke-width="7" stroke-linecap="round" opacity=".9" />
            <!-- 底座 -->
            <rect x="30" y="164" width="140" height="100" rx="8" fill="var(--color-red)" stroke="var(--color-ink)" stroke-width="4" />
            <rect x="44" y="176" width="112" height="10" rx="3" fill="var(--color-ink)" opacity=".18" />
            <g ref="knob" class="knob">
              <circle cx="100" cy="212" r="22" fill="var(--color-yellow)" stroke="var(--color-ink)" stroke-width="4" />
              <rect x="94" y="192" width="12" height="40" rx="5" fill="var(--color-card)" stroke="var(--color-ink)" stroke-width="3.4" />
            </g>
            <!-- 出口 -->
            <rect x="122" y="236" width="38" height="22" rx="4" fill="var(--color-ink)" />
          </svg>
          <span v-if="dropOn" ref="drop" class="drop">
            <span class="half t" :style="{ background: dropColor }" />
            <span class="half b" />
          </span>
        </div>
      </div>

      <!-- 點數、抽、收集 -->
      <section class="side">
        <div class="pts rise" style="--i: 2">
          <span class="t-label">{{ T.points }}</span>
          <span class="t-slab big">{{ gacha.points }}</span>
          <div class="pips">
            <span v-for="i in GACHA_COST" :key="i" :class="{ on: i <= pips }" />
          </div>
          <span class="t-label sub">{{ pulls > 0 ? T.can(pulls) : T.need(GACHA_COST - pips) }}</span>
        </div>
        <div class="rise" style="--i: 3">
          <Btn size="lg" tone="red" :disabled="pulls < 1 || busy" @click="doPull">{{ T.pull }}<small class="cost">{{ T.cost(GACHA_COST) }}</small></Btn>
        </div>
        <div class="col rise" style="--i: 4">
          <p class="t-label">{{ T.collection }} <b class="t-black">{{ T.count(owned, TOSS_ITEMS.length) }}</b></p>
          <div class="coll">
            <span v-for="t in TOSS_ITEMS" :key="t.id" class="gi" :class="{ have: gacha.owned.includes(t.id) }" :title="gacha.owned.includes(t.id) ? S.toss.items[t.id] : '?'">
              <TossIcon :id="t.id" />
            </span>
          </div>
        </div>
      </section>
    </div>

    <template #foot>
      <Btn icon="info" size="sm" @click="rulesOpen = true">{{ T.rules }}</Btn>
    </template>

    <Teleport to="body">
    <Dialog :open="rulesOpen" wide :title="T.rulesTitle" label="GACHA" tone="ink" close-x @close="rulesOpen = false">
      <ul class="rl">
        <li v-for="(l, i) in T.rulesLines" :key="i">{{ l }}</li>
      </ul>
    </Dialog>
    </Teleport>

    <!-- 揭曉 -->
    <Teleport to="body">
      <div v-if="show" class="gx" :class="{ closing: show.closing, done: show.stage === 'done', }" @click.self="show.stage === 'done' && closeShow()">
        <div class="dim" />
        <div class="center">
          <span ref="rays" class="rays" :style="{ opacity: show.stage === 'fly' ? 0 : undefined }" />
          <span ref="flash" class="flash" />
          <span ref="burst" class="burst" />
          <span ref="prize" class="prize obj" :style="{ opacity: show.stage === 'fly' ? 0 : undefined }"><TossIcon :id="show.res.id" /></span>
          <span v-if="show.stage === 'fly' || show.stage === 'open'" ref="cap" class="cap">
            <span ref="top" class="half t" :style="{ background: show.color }" />
            <span ref="bot" class="half b" />
          </span>
        </div>
        <div class="txt">
          <p class="t-black nm">{{ S.toss.items[show.res.id] }}</p>
          <p class="t-label tag" :class="{ fresh: show.res.fresh }">{{ show.res.fresh ? T.fresh : T.dup(show.res.refund) }}</p>
          <div class="acts">
            <Btn size="sm" @click="closeShow">{{ T.ok }}</Btn>
            <Btn v-if="pulls > 0" size="sm" tone="red" @click="again">{{ T.again }}</Btn>
          </div>
        </div>
      </div>
    </Teleport>
  </Page>
</template>

<style scoped>
.wrap {
  display: flex;
  height: 100%;
  gap: 2rem;
  align-items: stretch;
}
.stage {
  position: relative;
  flex: 1;
  min-width: 0;
}
.machine {
  position: absolute;
  inset: 0;
  margin: auto;
  height: min(100%, 22rem);
  max-width: 100%;
  aspect-ratio: 200 / 270;
}
.machine svg {
  display: block;
  width: 100%;
  height: 100%;
  overflow: visible;
}
.knob {
  transform-box: fill-box;
  transform-origin: center;
}
.inner {
  transform-box: view-box;
  transform-origin: 100px 90px;
}
/* 掉出來的扭蛋（出口位置，照機器大小的比例） */
.drop {
  position: absolute;
  left: 61%;
  top: 80%;
  width: 16%;
  aspect-ratio: 1;
  border-radius: 50%;
  overflow: hidden;
  border: 0.14rem solid var(--color-ink);
  will-change: transform;
}
.half {
  position: absolute;
  left: 0;
  width: 100%;
  height: 50%;
}
.drop .half.t,
.cap .half.t {
  top: 0;
}
.drop .half.b,
.cap .half.b {
  bottom: 0;
  background: var(--color-card);
}
.side {
  display: flex;
  width: min(24rem, 48%);
  flex: none;
  flex-direction: column;
  justify-content: center;
  gap: 1rem;
}
.pts {
  display: grid;
  grid-template-columns: auto 1fr;
  align-items: end;
  column-gap: 0.8rem;
  row-gap: 0.3rem;
}
.pts .t-label:first-child {
  grid-column: 1 / -1;
}
.big {
  font-size: 2.8rem;
  line-height: 1;
}
.pips {
  display: flex;
  gap: 0.3rem;
  padding-bottom: 0.5rem;
}
.pips span {
  height: 0.5rem;
  flex: 1;
  border: 0.12rem solid var(--color-ink);
  background: var(--color-card);
  transition: background-color 0.3s;
}
.pips span.on {
  background: var(--color-yellow);
}
.sub {
  grid-column: 1 / -1;
  color: var(--color-ink-2);
}
.cost {
  margin-left: 0.6rem;
  font-size: 0.75em;
  opacity: 0.8;
}
.col .t-label {
  margin-bottom: 0.4rem;
}
.coll {
  display: grid;
  grid-template-columns: repeat(10, 1fr);
  gap: 0.25rem;
}
.gi {
  aspect-ratio: 1;
  padding: 0.12rem;
  opacity: 0.18;
  filter: grayscale(1) brightness(0.2);
}
.gi.have {
  opacity: 1;
  filter: none;
}
.rl {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  padding-left: 1.1rem;
  list-style: disc;
  font-size: 0.92rem;
}
/* ── 揭曉層 ── */
.gx {
  position: fixed;
  inset: 0;
  z-index: 960;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.4rem;
}
.dim {
  position: absolute;
  inset: 0;
  background: color-mix(in srgb, var(--color-paper) 88%, transparent);
  animation: gx-in 0.3s ease-out both;
  pointer-events: none;
}
@keyframes gx-in {
  from {
    opacity: 0;
  }
}
.center {
  position: relative;
  width: 9rem;
  height: 9rem;
  flex: none;
  pointer-events: none;
}
/* 每一層都疊在正中間（光芒比框大，用負的 inset 往外撐） */
.center > * {
  position: absolute;
  inset: 0;
  margin: auto;
}
.cap {
  position: relative;
  width: 7.5rem;
  height: 7.5rem;
  will-change: transform;
}
.cap .half {
  border: 0.22rem solid var(--color-ink);
  will-change: transform, opacity;
}
.cap .half.t {
  border-radius: 7.5rem 7.5rem 0 0;
  border-bottom-width: 0.12rem;
  box-shadow: inset -0.5rem 0.4rem 0 rgb(255 255 255 / 0.28);
}
.cap .half.b {
  border-radius: 0 0 7.5rem 7.5rem;
  border-top-width: 0.12rem;
}
.flash {
  width: 7rem;
  height: 7rem;
  border-radius: 50%;
  background: var(--color-yellow);
  opacity: 0;
}
.center > .rays {
  inset: -5.5rem;
  border-radius: 50%;
  background: repeating-conic-gradient(color-mix(in srgb, var(--color-yellow) 70%, transparent) 0deg 10deg, transparent 10deg 30deg);
  mask: radial-gradient(circle, #000 25%, transparent 68%);
  opacity: 0;
}
.prize {
  display: block;
  width: 6.5rem;
  height: 6.5rem;
  opacity: 0;
  filter: drop-shadow(0.2rem 0.25rem 0 rgb(20 20 20 / 0.3));
}
.prize :deep(svg) {
  display: block;
  width: 100%;
  height: 100%;
}
.done .prize,
.done .rays {
  opacity: 1;
}
.burst {
  width: 0;
  height: 0;
}
.burst :deep(i) {
  position: absolute;
  left: 0;
  top: 0;
  border: 1.2px solid var(--color-ink);
  will-change: transform, opacity;
}
.txt {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.3rem;
  margin-top: 1.6rem;
  opacity: 0;
  transform: translateY(0.8rem);
  transition:
    opacity 0.3s,
    transform 0.4s var(--ease-back);
  pointer-events: none;
}
.done .txt {
  opacity: 1;
  transform: none;
  pointer-events: auto;
}
.nm {
  font-size: 1.7rem;
}
.tag {
  color: var(--color-ink-2);
}
.tag.fresh {
  background: var(--color-yellow);
  color: var(--on-yellow, var(--color-ink));
  padding: 0.1rem 0.5rem;
}
.acts {
  display: flex;
  gap: 0.7rem;
  margin-top: 0.6rem;
}
.closing {
  transition: opacity 0.26s ease-in;
  opacity: 0;
}
.closing .center,
.closing .txt {
  transition: transform 0.26s ease-in;
  transform: translateY(1.2rem) scale(0.94);
}
@media (prefers-reduced-motion: reduce) {
  .dim {
    animation: none;
  }
  .txt {
    transition: none;
  }
}
@media (max-height: 430px) {
  .center {
    width: 7rem;
    height: 7rem;
  }
  .cap {
    width: 5.6rem;
    height: 5.6rem;
  }
  .prize {
    width: 5rem;
    height: 5rem;
  }
  .center > .rays {
    inset: -4rem;
  }
  .txt {
    margin-top: 0.6rem;
  }
  .nm {
    font-size: 1.4rem;
  }
}
</style>

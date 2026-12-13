<script setup lang="ts">
// 經驗卡（App 層）：每局結束拿到經驗時，畫面上方中間掉下一張小卡（不是全螢幕、不擋點擊）：
//   左邊目前等級 → 右邊經驗條從原本的經驗加上去（數字跟著跳）→ 滿了就「升級！」：等級彈一下換成新的、冒彩色碎片、
//   經驗條歸零再把剩下的加上去 → 這次解鎖的稱號、頭像零件一個個排在卡片下面 → 停一下往上收走。
// 完成每日任務那一局先播領獎動畫（DailyReward），播完才出經驗卡。
// 在對局裡等結算視窗先出來（約 1.1 秒）再掉下來。
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { playSound } from '@/core/audio'
import { reducedMotion } from '@/core/motion'
import { lastGain, levelOf, levelProgress, levelStart, myLook, unlockQueue, xpNeed, type Part, type Unlock } from '@/core/profile'
import { MAX_LEVEL } from '@/data/profile'
import { S } from '@/data/strings'
import { openProfile } from '@/core/nav'
import Avatar from './art/Avatar.vue'
import type { Look } from './art/look'
import DailyReward from './DailyReward.vue'

const T = S.profile
/** 解鎖的東西最多列幾個（再多寫「還有 N 個」） */
const MAX_ITEMS = 4

// 每日任務領獎動畫
const daily = ref<{ xp: number; bonus: number; key: number } | null>(null)
// 經驗卡
type Card = { key: number; xp: number; from: number; items: Unlock[]; pts: number; ptsDaily: number; ptsCheer: number }
const card = ref<Card | null>(null)
/** 卡片上顯示的總經驗（動畫中一路往上加） */
const shown = ref(0)
const level = computed(() => levelOf(shown.value))
/** 這一級要多少經驗（剛好升級、經驗條停在滿格那一下照上一級寫） */
const need = computed(() => xpNeed(fill.value >= 1 ? level.value - 1 : level.value))
/** 剛好升級、經驗條還停在滿格那一下寫 200 / 200（不是 0） */
const into = computed(() => (fill.value >= 1 ? need.value : Math.round(levelProgress(shown.value).into)))
/** 經驗條長度：剛好升級那一刻停在滿格（不是 0） */
const fill = ref(0)
const leveled = ref(0)
/** 轉蛋點數那一行出來了沒 */
const ptsOn = ref(false)
/** 解鎖的東西露出幾個了 */
const revealed = ref(0)
const leaving = ref(false)
/** 升級後經驗條順順地退回 0（只有這一段用 CSS 過渡，其他時候每一格畫面直接設） */
const draining = ref(false)

const timers: number[] = []
let raf = 0
const later = (fn: () => void, ms: number) => timers.push(window.setTimeout(fn, ms))
function clearAll() {
  timers.splice(0).forEach((t) => window.clearTimeout(t))
  cancelAnimationFrame(raf)
}

const items = computed(() => (card.value?.items ?? []).filter((i) => i.kind !== 'level') as Exclude<Unlock, { kind: 'level' }>[])
const visible = computed(() => items.value.slice(0, MAX_ITEMS))
const partName = (a: { part: Part; value: string }) => ({ shape: T.shapes, tone: T.tones, fill: T.fills, acc: T.accs })[a.part][a.value]
const preview = (a: { part: Part; value: string }): Look => ({ ...myLook(), [a.part]: a.value })

/** 經驗條從 a 走到 b（同一級裡），走完叫 done */
function tween(a: number, b: number, ms: number, done: () => void) {
  const t0 = performance.now()
  const step = (now: number) => {
    const k = Math.min(1, (now - t0) / ms)
    // 頭尾都放慢（easeInOutCubic）：起步不會一下衝出去、快到時慢慢停
    const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2
    const v = a + (b - a) * e
    shown.value = v
    const lv = levelOf(a)
    fill.value = lv >= MAX_LEVEL ? 1 : Math.min(1, (v - levelStart(lv)) / xpNeed(lv))
    if (k < 1) raf = requestAnimationFrame(step)
    else done()
  }
  raf = requestAnimationFrame(step)
}

/** 一段一段加：先加到這一級滿，升級，再接著加 */
function run(from: number, to: number) {
  const lv = levelOf(from)
  // 滿級：數字照樣往上跳，經驗條停在滿格、不再升級
  if (lv >= MAX_LEVEL) return tween(from, to, 900, afterBar)
  const lvEnd = levelStart(lv + 1)
  const stop = Math.min(to, lvEnd)
  // 加得多走久一點，但不拖
  const ms = 650 + (1100 * (stop - from)) / xpNeed(lv)
  tween(from, stop, ms, () => {
    if (stop === lvEnd) {
      // 升級：等級彈一下換成新的、冒碎片，經驗條歸零
      shown.value = lvEnd
      leveled.value++
      playSound('correct')
      fill.value = 1
      later(() => {
        // 經驗條順順地退回 0，退完再接著加
        draining.value = true
        fill.value = 0
        later(() => {
          draining.value = false
          if (to > lvEnd) later(() => run(lvEnd, to), 80)
          else afterBar()
        }, 460)
      }, 700)
    } else afterBar()
  })
}

/** 經驗條加完：解鎖的東西一個個排出來，停一下收走 */
function afterBar() {
  // 這局拿到轉蛋點數：先跳出點數那一行，解鎖的東西接在後面
  const p = card.value?.pts ? 1 : 0
  if (p)
    later(() => {
      ptsOn.value = true
      playSound('tap')
    }, 200)
  const n = visible.value.length + (items.value.length > MAX_ITEMS ? 1 : 0)
  for (let i = 0; i < n; i++) later(() => {
    revealed.value = i + 1
    playSound('tap')
  }, 250 + (i + p) * 260)
  later(hide, 250 + (n + p) * 260 + (n ? 2600 : p ? 2200 : 1800))
}

/** 點剛解鎖的東西：卡片收走、打開個人資料那一頁（稱號或頭像分頁） */
function openGot() {
  if (!card.value || leaving.value) return
  playSound('tap')
  const tab = items.value.some((i) => i.kind === 'title') ? 'titles' : 'avatar'
  clearAll()
  hide()
  openProfile(tab)
}

function hide() {
  leaving.value = true
  later(() => {
    card.value = null
    leaving.value = false
  }, 480)
}

function showCard(c: Card) {
  clearAll()
  card.value = c
  leaving.value = false
  leveled.value = 0
  draining.value = false
  revealed.value = 0
  ptsOn.value = false
  shown.value = c.from
  fill.value = levelProgress(c.from).into / levelProgress(c.from).need
  // 解鎖的東西這張卡就會列出來，原本的解鎖佇列不用再跳
  unlockQueue.splice(0)
  if (reducedMotion()) {
    const to = c.from + c.xp
    shown.value = to
    fill.value = levelProgress(to).into / levelProgress(to).need
    leveled.value = levelOf(to) - levelOf(c.from)
    revealed.value = 99
    ptsOn.value = true
    later(hide, 3600)
    return
  }
  // 卡片掉下來站穩了才開始加
  later(() => run(c.from, c.from + c.xp), 640)
}

let waitTimer = 0
watch(
  () => lastGain.key,
  () => {
    window.clearTimeout(waitTimer)
    const c: Card = { key: lastGain.key, xp: lastGain.xp, from: lastGain.from, items: [...lastGain.items], pts: lastGain.pts, ptsDaily: lastGain.ptsDaily, ptsCheer: lastGain.ptsCheer }
    const bonus = lastGain.daily
    waitTimer = window.setTimeout(() => {
      if (bonus) {
        // 先播每日任務領獎，播完才出經驗卡
        daily.value = { xp: c.xp, bonus, key: c.key }
        waitTimer = window.setTimeout(() => {
          daily.value = null
          waitTimer = window.setTimeout(() => showCard(c), 350)
        }, 4200)
      } else showCard(c)
    }, 1100)
  },
)
onBeforeUnmount(() => {
  clearAll()
  window.clearTimeout(waitTimer)
})

/** 升級時冒出來的彩色碎片（位置、角度固定亂一點） */
const BITS = Array.from({ length: 10 }, (_, i) => {
  const a = (i / 10) * Math.PI * 2 + 0.3
  const r = 2.1 + (i % 3) * 0.45
  return { x: Math.cos(a) * r, y: Math.sin(a) * r, rot: i * 47, c: ['var(--color-red)', 'var(--color-blue)', 'var(--color-yellow)', 'var(--color-green)'][i % 4] }
})
</script>

<template>
  <Transition name="xp">
    <DailyReward v-if="daily" :key="'d' + daily.key" :xp="daily.xp" :bonus="daily.bonus" />
  </Transition>
  <Transition name="xc">
    <div v-if="card && !leaving" :key="card.key" class="xc" role="status" aria-live="polite">
      <div class="main">
        <!-- 等級：升級時彈一下換成新的 -->
        <div class="lv" :class="{ up: leveled }">
          <span class="lvl t-label">Lv</span>
          <Transition name="num">
            <span :key="level" class="num t-slab">{{ level }}</span>
          </Transition>
          <span v-for="n in leveled" :key="'b' + n" class="bits" aria-hidden="true">
            <i v-for="(b, i) in BITS" :key="i" :style="{ '--x': b.x + 'rem', '--y': b.y + 'rem', '--r': b.rot + 'deg', background: b.c }" />
          </span>
        </div>
        <div class="right">
          <div class="top">
            <Transition name="stamp" mode="out-in">
              <span v-if="leveled" :key="'up' + leveled" class="stamp t-black">{{ T.unlock.levelUp }}</span>
              <span v-else class="gain t-black">{{ T.gain(card.xp) }}</span>
            </Transition>
            <span class="cnt t-slab">{{ into }}<small> / {{ need }}</small></span>
          </div>
          <div class="bar"><i :style="{ transform: `scaleX(${fill})` }" :class="{ full: fill >= 1, drain: draining }" /></div>
        </div>
      </div>
      <!-- 這局拿到的轉蛋點數（v1.1.12 使用者要的） -->
      <Transition name="got">
        <div v-if="card.pts && ptsOn" class="pts">
          <span class="tag t-label">{{ T.unlock.pts }}</span>
          <span class="coin" aria-hidden="true">P</span>
          <span class="pg t-black">{{ T.unlock.ptsGain(card.pts) }}</span>
          <span v-if="card.ptsDaily" class="pn">{{ T.unlock.ptsDaily(card.ptsDaily) }}</span>
          <span v-if="card.ptsCheer" class="pn">{{ T.unlock.ptsCheer(card.ptsCheer) }}</span>
        </div>
      </Transition>
      <!-- 這次解鎖的東西 -->
      <!-- 點這一塊＝打開個人資料（v1.1.2 使用者要的） -->
      <div v-if="items.length && revealed" class="got" role="button" tabindex="0" @click="openGot">
        <TransitionGroup name="got">
          <template v-for="(it, i) in visible" :key="it.kind === 'title' ? 't' + it.id : 'a' + it.part + it.value">
            <span v-if="i < revealed" class="item">
              <template v-if="it.kind === 'title'">
                <span class="tag t-label">{{ T.unlock.newTitle }}</span>
                <span class="tt t-black">{{ T.titles[it.id].name }}</span>
              </template>
              <template v-else>
                <span class="tag t-label">{{ T.unlock.newAvatar }}</span>
                <span class="oav"><Avatar :look="preview(it)" /></span>
                <span class="pn">{{ T.partName(T.parts[it.part], partName(it)) }}</span>
              </template>
            </span>
          </template>
          <span v-if="items.length > MAX_ITEMS && revealed > visible.length" key="more" class="item more t-label">{{ T.unlock.more(items.length - MAX_ITEMS) }}</span>
        </TransitionGroup>
      </div>
    </div>
  </Transition>
</template>

<style scoped>
/* 轉蛋點數那一行：細線隔開，黃色小硬幣＋「+2 點」，旁邊灰字寫從哪來 */
.pts {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  padding-top: 0.4rem;
  border-top: 1px solid color-mix(in srgb, var(--color-ink) 12%, transparent);
  font-size: 0.72rem;
  white-space: nowrap;
}
.pts .tag {
  color: var(--color-ink-3);
  font-size: 0.55rem;
}
.pts .coin {
  display: grid;
  place-items: center;
  width: 1rem;
  height: 1rem;
  border: 0.1rem solid var(--color-ink);
  border-radius: 50%;
  background: var(--color-yellow);
  color: var(--on-yellow);
  font-family: 'Alfa Slab One', serif;
  font-size: 0.5rem;
  line-height: 1;
}
.pts .pg {
  color: var(--color-red);
}
.pts .pn {
  color: var(--color-ink-3);
  font-size: 0.62rem;
}
.xc {
  position: fixed;
  top: 0.6rem;
  left: 50%;
  z-index: 955;
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  width: min(19rem, calc(100vw - 2rem));
  translate: -50% 0;
  /* 沒有外框（使用者要的）：淡淡的底＋柔和的影子，浮在畫面上看得清楚就好 */
  border-radius: 0.8rem;
  background: color-mix(in srgb, var(--color-card) 97%, transparent);
  box-shadow: 0 0.4rem 1.2rem color-mix(in srgb, var(--color-ink) 10%, transparent);
  padding: 0.45rem 0.85rem 0.5rem 0.6rem;
  will-change: translate, opacity;
  pointer-events: none;
}
.main {
  display: flex;
  align-items: center;
  gap: 0.6rem;
}
/* 等級：黃底方塊 */
.lv {
  position: relative;
  display: flex;
  flex-shrink: 0;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-width: 2.2rem;
  line-height: 1;
}
.lv.up {
  animation: lv-pop 760ms cubic-bezier(0.22, 1, 0.36, 1);
}
@keyframes lv-pop {
  0% {
    scale: 1;
  }
  30% {
    scale: 1.15;
  }
  60% {
    scale: 0.98;
  }
  100% {
    scale: 1;
    rotate: 0deg;
  }
}
.lvl {
  color: var(--color-ink-3);
  font-size: 0.55rem;
}
.num {
  font-size: 1.45rem;
}
.num-enter-active {
  transition:
    opacity 340ms ease,
    translate 520ms cubic-bezier(0.22, 1, 0.36, 1);
}
.num-leave-active {
  position: absolute;
  bottom: 0.3rem;
  transition:
    opacity 260ms ease,
    translate 320ms cubic-bezier(0.4, 0, 1, 1);
}
.num-enter-from {
  opacity: 0;
  translate: 0 0.7rem;
}
.num-leave-to {
  opacity: 0;
  translate: 0 -0.7rem;
}
/* 升級時的彩色碎片 */
.bits {
  position: absolute;
  inset: 50% auto auto 50%;
}
.bits i {
  position: absolute;
  width: 0.26rem;
  height: 0.26rem;
  border-radius: 0.08rem;
  opacity: 0;
  animation: bit 900ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
}
@keyframes bit {
  0% {
    opacity: 1;
    translate: -50% -50%;
    rotate: 0deg;
  }
  60% {
    opacity: 1;
  }
  100% {
    opacity: 0;
    translate: calc(-50% + var(--x)) calc(-50% + var(--y));
    rotate: var(--r);
  }
}
.right {
  display: flex;
  min-width: 0;
  flex: 1;
  flex-direction: column;
  gap: 0.3rem;
}
.top {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.5rem;
}
.gain {
  font-size: 0.95rem;
}
.stamp {
  color: var(--color-red);
  font-size: 0.9rem;
}
.stamp-enter-active {
  animation: stamp-in 520ms cubic-bezier(0.22, 1, 0.36, 1);
}
.stamp-leave-active {
  transition:
    opacity 180ms ease,
    translate 180ms ease;
}
.stamp-leave-to {
  opacity: 0;
  translate: 0 -0.3rem;
}
@keyframes stamp-in {
  from {
    opacity: 0;
    scale: 1.3;
  }
}
.cnt {
  flex-shrink: 0;
  font-size: 0.85rem;
  min-width: 4.6em;
  text-align: right;
  font-variant-numeric: tabular-nums;
}
.cnt small {
  color: var(--color-ink-3);
  font-size: 0.7rem;
}
/* 經驗條 */
.bar {
  position: relative;
  height: 0.3rem;
  overflow: hidden;
  border-radius: 999px;
  background: color-mix(in srgb, var(--color-ink) 10%, transparent);
}
/* 用 scaleX 縮放（不改寬度，不用每格重新排版，比較順） */
.bar i {
  position: absolute;
  inset: 0;
  border-radius: 999px;
  background: var(--color-red);
  transform-origin: left center;
  will-change: transform;
}
.bar i.drain {
  transform-origin: right center;
  transition: transform 440ms cubic-bezier(0.65, 0, 0.35, 1);
}
.bar i.full {
  animation: bar-flash 700ms ease;
}
@keyframes bar-flash {
  0%,
  100% {
    background: var(--color-red);
  }
  30%,
  60% {
    background: var(--color-yellow);
  }
}
/* 解鎖的東西 */
.got {
  pointer-events: auto;
  cursor: pointer;
  display: flex;
  flex-wrap: wrap;
  gap: 0.3rem 0.4rem;
  border-top: 0.06rem solid color-mix(in srgb, var(--color-ink) 12%, transparent);
  padding-top: 0.4rem;
}
.item {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  max-width: 100%;
  font-size: 0.75rem;
}
.tag {
  color: var(--color-ink-3);
  font-size: 0.55rem;
  white-space: nowrap;
}
.tt {
  overflow: hidden;
  font-size: 0.8rem;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.oav {
  display: block;
  width: 1.3rem;
  height: 1.3rem;
  flex-shrink: 0;
}
.oav :deep(svg) {
  width: 100%;
  height: 100%;
}
.pn {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.more {
  color: var(--color-ink-3);
}
.got-enter-active {
  transition:
    opacity 320ms ease,
    translate 460ms cubic-bezier(0.22, 1, 0.36, 1);
}
.got-enter-from {
  opacity: 0;
  translate: 0 0.5rem;
}
/* 卡片掉下來／往上收走 */
.xc-enter-active {
  transition:
    opacity 360ms ease,
    translate 640ms cubic-bezier(0.22, 1, 0.36, 1),
    scale 640ms cubic-bezier(0.22, 1, 0.36, 1);
}
.xc-leave-active {
  transition:
    opacity 380ms ease,
    translate 460ms cubic-bezier(0.55, 0, 0.75, 0.2),
    scale 460ms ease;
}
.xc-enter-from,
.xc-leave-to {
  opacity: 0;
  translate: -50% -1.2rem;
  scale: 0.96;
}
.xp-enter-active {
  transition:
    opacity 220ms ease,
    transform 360ms var(--ease-back);
}
.xp-leave-active {
  transition:
    opacity 200ms ease,
    transform 200ms ease;
}
.xp-enter-from,
.xp-leave-to {
  opacity: 0;
  transform: translateY(-0.6rem);
}
@media (prefers-reduced-motion: reduce) {
  .xc-enter-active,
  .xc-leave-active,
  .xp-enter-active,
  .xp-leave-active,
  .got-enter-active,
  .num-enter-active,
  .num-leave-active {
    transition: none;
  }
  .lv.up,
  .bits i,
  .bar i.full,
  .bar i.drain,
  .stamp-enter-active {
    animation: none;
  }
}
</style>

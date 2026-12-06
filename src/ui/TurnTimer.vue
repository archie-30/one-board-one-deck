<script setup lang="ts">
// 倒數時間條：貼在輪到的那個人那一側的畫面邊緣，慢慢縮短；剩四分之一時變紅、閃動。
// active：現在在計時；paused：暫停（選單打開、結算中）；turnKey 一變就重新開始算。時間到發出 timeout。
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { turnClock } from '@/core/turnClock'

// inline：不貼邊，放在一般排版裡（例如猜拳視窗）
const props = defineProps<{ side: 'left' | 'right' | 'top' | 'bottom'; active: boolean; seconds: number; paused?: boolean; turnKey?: unknown; inline?: boolean }>()
const emit = defineEmits<{ timeout: [] }>()

const left = ref(1)
/** 剛重新開始：長條直接回滿，不播慢慢長回去的過渡 */
const snap = ref(true)
let remain = 0
let last = 0
let timer = 0
let fired = false
/** 每多久更新一次（中間交給 CSS 的 linear 過渡補平順）：省電，不用每一格畫面都改 */
const STEP = 250

function reset() {
  remain = props.seconds * 1000
  fired = false
  left.value = 1
  snap.value = true
  requestAnimationFrame(() => requestAnimationFrame(() => (snap.value = false)))
}
/** 告訴 TurnGlow 現在誰在計時、剩多少（猜拳視窗裡那條 inline 的不算） */
function publish() {
  if (props.inline) return
  turnClock.side = props.active && !fired ? props.side : ''
  turnClock.left = Math.max(0, remain / (props.seconds * 1000))
}
const running = () => props.active && !props.paused && !fired
/** 沒在計時就不排下一次（不會一直在背景跑） */
function schedule() {
  window.clearTimeout(timer)
  timer = 0
  if (!running()) return
  last = performance.now()
  // 下一次更新：剩不到一格就剛好在時間到那一刻。
  // 長條先設成「下一次更新時」的長度，CSS 用同樣的時間（linear）平順地縮過去
  const d = Math.max(16, Math.min(STEP, remain))
  left.value = Math.max(0, (remain - d) / (props.seconds * 1000))
  timer = window.setTimeout(step, d)
}
function step() {
  timer = 0
  if (!running()) return
  // 分頁在背景時計時器會被放慢，回來時不要一次扣一大段
  const now = performance.now()
  remain -= Math.min(STEP * 1.6, now - last)
  last = now
  publish()
  if (remain <= 0) {
    fired = true
    left.value = 0
    publish()
    emit('timeout')
    return
  }
  schedule()
}
watch(
  () => [props.turnKey, props.active, props.side],
  () => (reset(), publish(), schedule()),
)
watch(
  () => props.paused,
  (p) => {
    if (!p) return schedule()
    // 暫停：長條停在目前真正的位置
    window.clearTimeout(timer)
    timer = 0
    left.value = Math.max(0, remain / (props.seconds * 1000))
  },
)
onMounted(() => {
  reset()
  publish()
  schedule()
})
onBeforeUnmount(() => {
  window.clearTimeout(timer)
  if (!props.inline && turnClock.side === props.side) turnClock.side = ''
})

const vertical = computed(() => props.side === 'left' || props.side === 'right')
const low = computed(() => left.value < 0.25)
</script>

<template>
  <div class="turn-timer" :class="[inline ? 'flat' : side, { on: active, low, snap }]" aria-hidden="true">
    <i :style="{ transform: vertical ? `scaleY(${left})` : `scaleX(${left})` }" />
  </div>
</template>

<style scoped>
.turn-timer {
  position: absolute;
  z-index: 30;
  overflow: hidden;
  border: 0.12rem solid var(--color-ink);
  border-radius: 99px;
  background: var(--color-card);
  pointer-events: none;
  opacity: 0;
  transition: opacity 300ms ease;
}
.turn-timer.on {
  opacity: 1;
}
.turn-timer i {
  position: absolute;
  inset: 0;
  border-radius: inherit;
  background: var(--color-yellow);
  transition:
    background-color 300ms ease,
    transform 250ms linear;
  will-change: transform;
}
.snap i {
  transition: background-color 300ms ease;
}
.low i {
  background: var(--color-red);
  animation: blink 0.7s ease-in-out infinite;
}
@keyframes blink {
  50% {
    opacity: 0.45;
  }
}
/* 位置：貼著那一側的邊緣，置中 */
.bottom,
.top {
  left: 30%;
  right: 30%;
  height: 0.5rem;
}
.bottom {
  bottom: 0.3rem;
}
.top {
  top: 0.3rem;
}
.left,
.right {
  top: 25%;
  bottom: 25%;
  width: 0.5rem;
}
.left {
  left: 0.3rem;
}
.right {
  right: 0.3rem;
}
.flat {
  position: relative;
  height: 0.5rem;
  margin-top: 0.6rem;
}
.flat i {
  transform-origin: 0 50%;
}
/* 縮短的方向：橫的從右往左縮，直的從上往下縮 */
.bottom i,
.top i {
  transform-origin: 0 50%;
}
.left i,
.right i {
  transform-origin: 50% 100%;
}
</style>

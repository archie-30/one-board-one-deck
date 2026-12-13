<script setup lang="ts">
// 對手頭像：一個幾何形狀，兩點眼睛。表情靠眼睛與小動作表達：
//   think 眼睛左右看、happy 彈跳＋笑眼、sad 往下沉＋垂眼、smug 半瞇、shock 圓眼＋抖一下
// talk（電腦對手才開）：表情一變，頭旁邊冒出一個顏文字泡泡，停一下就消失（想事情時偶爾才冒）
import { computed, inject, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'
import { TOSS_MOOD } from '@/ui/toss/moodKey'
import { KAOMOJI } from '@/data/kaomoji'
import type { Look, Mood } from './look'
import { accsOf } from '@/core/profile'
import { ACC_SLOT } from '@/data/profile'

const props = withDefaults(defineProps<{ look: Look; mood?: Mood; flip?: boolean; talk?: boolean }>(), { mood: 'idle' })
const id = useId()

// 顏文字泡泡：表情一變就冒一個（想事情時偶爾才冒），停 3 秒。
// 畫在最上層（Teleport 到 body），位置照頭像在螢幕上的位置算：放頭上，頭上沒空間就放頭下，左右不超出螢幕；
// 不加外框，字外圍一圈紙色描邊，蓋在別的東西上面也看得清楚。
const root = ref<SVGSVGElement>()
const bubble = ref<{ text: string; key: number; x: number; y: number; below: boolean } | null>(null)
let bubbleTimer = 0
// 包在 TossTarget 裡時，表情一變就告訴它（電腦照表情決定要不要丟玩家）
const tellMood = inject(TOSS_MOOD, null)
watch(
  () => props.mood,
  (m) => {
    tellMood?.(m)
    if (!props.talk) return
    const pool = KAOMOJI[m as keyof typeof KAOMOJI]
    if (!pool || (m === 'think' && Math.random() > 0.3) || !root.value) return
    const r = root.value.getBoundingClientRect()
    if (!r.width) return
    const below = r.top < 34
    bubble.value = {
      text: pool[Math.floor(Math.random() * pool.length)],
      key: Date.now(),
      x: Math.min(window.innerWidth - 56, Math.max(56, r.left + r.width / 2)),
      y: below ? r.bottom + 2 : r.top - 2,
      below,
    }
    window.clearTimeout(bubbleTimer)
    bubbleTimer = window.setTimeout(() => (bubble.value = null), 3000)
  },
)
onBeforeUnmount(() => window.clearTimeout(bubbleTimer))

// 眨眼（光環也跟著晃一下）：隨機隔幾秒才眨一次，只有眨的那一下在動。
// 省電：以前是一直在跑的 CSS 無限動畫，畫面上每顆頭像每一格畫面都要重畫，手機會發熱。
const blink = ref(false)
const bob = ref(false)
let blinkTimer = 0
function nextBlink() {
  blinkTimer = window.setTimeout(
    () => {
      if (!document.hidden) {
        blink.value = true
        bob.value = true
        window.setTimeout(() => (blink.value = false), 220)
        window.setTimeout(() => (bob.value = false), 2400)
      }
      nextBlink()
    },
    3200 + Math.random() * 3600,
  )
}
onMounted(nextBlink)
onBeforeUnmount(() => window.clearTimeout(blinkTimer))
const TONE: Record<Look['tone'], string> = {
  red: 'var(--color-red)',
  blue: 'var(--color-blue)',
  yellow: 'var(--color-yellow)',
  ink: 'var(--color-ink)',
  card: 'var(--color-card)',
}
const fill = computed(() => TONE[props.look.tone])
const light = computed(() => props.look.tone === 'ink' || props.look.tone === 'blue' || props.look.tone === 'red')
const eye = computed(() => (light.value ? 'var(--color-card)' : 'var(--color-ink)'))

const SHAPES: Record<Look['shape'], string> = {
  circle: 'M30 4a26 26 0 1 1 0 52a26 26 0 1 1 0-52z',
  square: 'M6 6h48v48H6z',
  triangle: 'M30 3 57 55H3z',
  diamond: 'M30 2 58 30 30 58 2 30z',
  half: 'M4 50a26 26 0 0 1 52 0z',
  pill: 'M18 8h24a12 12 0 0 1 12 12v20a12 12 0 0 1-12 12H18A12 12 0 0 1 6 40V20A12 12 0 0 1 18 8z',
  hex: 'M30 3 54 16.5v27L30 57 6 43.5v-27z',
  drop: 'M30 3C40 16 54 28 54 38a24 19 0 0 1-48 0C6 28 20 16 30 3z',
}
// 眼睛的位置跟著形狀走
const EYE_Y: Record<Look['shape'], number> = { circle: 28, square: 27, triangle: 38, diamond: 29, half: 38, pill: 27, hex: 29, drop: 38 }
const ey = computed(() => EYE_Y[props.look.shape])
// 頭頂的高度（帽子、皇冠、蝴蝶結放這裡）
const TOP_Y: Record<Look['shape'], number> = { circle: 4, square: 6, triangle: 5, diamond: 4, half: 24, pill: 8, hex: 4, drop: 5 }
const top = computed(() => TOP_Y[props.look.shape])
// 戴著的飾品（最多兩個，v1.2.9）：照位置排，頭頂的畫在最上面
const ORDER = ['cheek', 'mouth', 'eyes', 'top']
const accs = computed(() => accsOf(props.look).sort((a, b) => ORDER.indexOf(ACC_SLOT[a as keyof typeof ACC_SLOT]) - ORDER.indexOf(ACC_SLOT[b as keyof typeof ACC_SLOT])))
// 耳機的耳罩貼在頭的兩側（照形狀在眼睛那一高度的寬度）
const SIDE_X: Record<Look['shape'], number> = { circle: 4, square: 6, triangle: 13, diamond: 5, half: 7, pill: 6, hex: 6, drop: 6 }
const side = computed(() => SIDE_X[props.look.shape])
/** 耳機的頭帶：從兩邊耳罩往上彎，最高點比頭頂再高一點（不壓在頭的外框上） */
const band = computed(() => {
  const l = side.value
  const r = 60 - l
  const y = ey.value - 6
  const c = (top.value - 4 - 0.25 * y) / 0.75
  return `M${l} ${y}C${l} ${c} ${r} ${c} ${r} ${y}`
})
/** 飾品線條：墨黑的頭用米白，不然看不到 */
const line = computed(() => (props.look.tone === 'ink' ? 'var(--color-card)' : 'var(--color-ink)'))
const shade = computed(() => (light.value ? 'rgb(251 248 241 / .3)' : 'rgb(20 20 20 / .2)'))
</script>

<template>
  <svg ref="root" class="obj avatar" :class="[`m-${mood}`, { flip, blink, bob }]" viewBox="-2 -2 66 66" aria-hidden="true">
    <defs>
      <pattern :id="`dt${id}`" width="5" height="5" patternUnits="userSpaceOnUse"><circle cx="2.5" cy="2.5" r="1.1" :fill="light ? 'rgb(251 248 241 / .4)' : 'rgb(20 20 20 / .25)'" /></pattern>
      <pattern :id="`st${id}`" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="2.2" height="6" :fill="light ? 'rgb(251 248 241 / .3)' : 'rgb(20 20 20 / .2)'" /></pattern>
      <pattern :id="`ck${id}`" width="10" height="10" patternUnits="userSpaceOnUse"><rect width="5" height="5" :fill="shade" /><rect x="5" y="5" width="5" height="5" :fill="shade" /></pattern>
      <pattern :id="`gr${id}`" width="7" height="7" patternUnits="userSpaceOnUse"><path d="M0 0.6h7M0.6 0v7" :stroke="shade" stroke-width="1.2" /></pattern>
      <clipPath :id="`cl${id}`"><path :d="SHAPES[look.shape]" /></clipPath>
    </defs>
    <g class="body">
      <path :d="SHAPES[look.shape]" fill="var(--color-ink)" transform="translate(3 3)" />
      <path :d="SHAPES[look.shape]" :fill="fill" stroke="var(--av-line, var(--color-ink))" stroke-width="2.4" stroke-linejoin="round" />
      <rect v-if="look.fill === 'split'" x="0" y="31" width="60" height="30" :fill="shade" :clip-path="`url(#cl${id})`" />
      <path v-else-if="look.fill !== 'solid'" :d="SHAPES[look.shape]" :fill="`url(#${({ dots: 'dt', stripes: 'st', checker: 'ck', grid: 'gr' } as Record<string, string>)[look.fill]}${id})`" />
      <g class="eyes" :fill="eye" :stroke="eye" stroke-width="2.4" stroke-linecap="round">
        <template v-if="mood === 'happy'">
          <path :d="`M20 ${ey + 2}q3-5 6 0M34 ${ey + 2}q3-5 6 0`" fill="none" />
        </template>
        <template v-else-if="mood === 'sad'">
          <path :d="`M20 ${ey + 1}h6M34 ${ey + 1}h6`" />
          <path :d="`M21 ${ey - 5}l5 2M39 ${ey - 5}l-5 2`" />
        </template>
        <template v-else-if="mood === 'smug'">
          <path :d="`M20 ${ey}h6M34 ${ey}h6`" />
          <circle cx="24" :cy="ey + 2" r="1.4" stroke="none" />
          <circle cx="38" :cy="ey + 2" r="1.4" stroke="none" />
        </template>
        <template v-else-if="mood === 'shock'">
          <circle cx="23" :cy="ey" r="3.6" fill="none" stroke-width="1.8" />
          <circle cx="37" :cy="ey" r="3.6" fill="none" stroke-width="1.8" />
        </template>
        <g v-else class="dots">
          <rect x="21" :y="ey - 4" width="4" height="8" rx="2" stroke="none" />
          <rect x="35" :y="ey - 4" width="4" height="8" rx="2" stroke="none" />
        </g>
      </g>
      <!-- 飾品（玩家頭像才有；最多兩個，v1.2.9）：換的時候只有那一個飾品進場／退場，頭不動 -->
      <TransitionGroup tag="g" name="accfx" class="acc" stroke-linejoin="round" stroke-linecap="round">
        <g v-for="a in accs" :key="a" class="ai">
          <g v-if="a === 'blush'" fill="var(--color-red)" :opacity="look.tone === 'red' ? 0 : 0.5">
            <ellipse cx="17" :cy="ey + 6" rx="3.6" ry="2" />
            <ellipse cx="43" :cy="ey + 6" rx="3.6" ry="2" />
          </g>
          <g v-else-if="a === 'glasses'" fill="none" :stroke="line" stroke-width="1.8">
            <circle cx="23" :cy="ey" r="5.6" />
            <circle cx="37" :cy="ey" r="5.6" />
            <path :d="`M28.6 ${ey}h2.8M17.4 ${ey - 1}l-4-2M42.6 ${ey - 1}l4-2`" />
          </g>
          <g v-else-if="a === 'shades'" fill="var(--color-ink)" :stroke="line" stroke-width="1.4">
            <path :d="`M16 ${ey - 4}h12v4a5 5 0 0 1-12 0zM32 ${ey - 4}h12v4a5 5 0 0 1-12 0z`" />
            <path :d="`M28 ${ey - 3}h4`" fill="none" />
          </g>
          <g v-else-if="a === 'monocle'" fill="none" :stroke="line" stroke-width="1.6">
            <circle cx="37" :cy="ey" r="5.6" />
            <path :d="`M42 ${ey + 3}q4 6 1 12`" stroke-dasharray="1.5 1.5" />
          </g>
          <path v-else-if="a === 'mustache'" :d="`M30 ${ey + 9}c-3-4-8-4-10 0 3-1 6 1 10 1zM30 ${ey + 9}c3-4 8-4 10 0-3-1-6 1-10 1z`" :fill="line" :stroke="line" stroke-width="1" />
          <g v-else-if="a === 'bow'" fill="var(--color-red)" stroke="var(--color-ink)" stroke-width="1.6">
            <path :d="`M40 ${top + 2}l-9-5v10zM40 ${top + 2}l9-5v10z`" />
            <circle cx="40" :cy="top + 2" r="2.2" fill="var(--color-yellow)" />
          </g>
          <g v-else-if="a === 'party'" stroke="var(--color-ink)" stroke-width="1.6">
            <path :d="`M22 ${top + 2}L30 ${top - 16}L38 ${top + 2}z`" fill="var(--color-blue)" />
            <path :d="`M25.5 ${top - 6}l6 3M27.5 ${top - 11}l4 2`" stroke="var(--color-yellow)" stroke-width="2" />
            <circle cx="30" :cy="top - 16" r="2.6" fill="var(--color-yellow)" />
          </g>
          <!-- 耳機（v1.2.9 重畫）：頭帶跟著頭頂的高度彎過去、不壓到頭的外框；耳罩貼在頭的兩側 -->
          <g v-else-if="a === 'headphones'">
            <path :d="band" fill="none" stroke="var(--color-ink)" stroke-width="4.6" />
            <path :d="band" fill="none" stroke="var(--color-red)" stroke-width="2" />
            <g stroke="var(--color-ink)" stroke-width="1.8">
              <rect :x="side - 5" :y="ey - 7" width="9" height="14" rx="3.5" fill="var(--color-red)" />
              <rect :x="56 - side" :y="ey - 7" width="9" height="14" rx="3.5" fill="var(--color-red)" />
              <path :d="`M${side + 4} ${ey - 4}v8M${56 - side} ${ey - 4}v8`" stroke="var(--color-card)" stroke-width="1.6" />
            </g>
          </g>
          <ellipse v-else-if="a === 'halo'" cx="30" :cy="top - 7" rx="12" ry="3.2" fill="none" stroke="var(--color-yellow)" stroke-width="3" class="halo" />
          <path v-else-if="a === 'crown'" :d="`M19 ${top + 3}h22l2-13-7 6-6-9-6 9-7-6z`" fill="var(--color-yellow)" stroke="var(--color-ink)" stroke-width="1.8" />
          <!-- v1.1.12 新加的飾品（轉蛋抽） -->
          <g v-else-if="a === 'cap'" stroke="var(--color-ink)" stroke-width="1.8">
            <path :d="`M15 ${top + 5}a15 12 0 0 1 30 0z`" fill="var(--color-blue)" />
            <path :d="`M40 ${top + 5}h16q-2 4-8 4h-8z`" fill="var(--color-blue)" />
            <circle cx="30" :cy="top - 7" r="1.8" fill="var(--color-yellow)" />
          </g>
          <g v-else-if="a === 'beanie'" stroke="var(--color-ink)" stroke-width="1.8">
            <path :d="`M15 ${top + 4}a15 14 0 0 1 30 0z`" fill="var(--color-red)" />
            <rect x="14" :y="top + 1" width="32" height="6" rx="2" fill="var(--color-card)" />
            <circle cx="30" :cy="top - 11" r="3.6" fill="var(--color-card)" />
          </g>
          <g v-else-if="a === 'tophat'" stroke="var(--color-ink)" stroke-width="1.8">
            <rect x="21" :y="top - 15" width="18" height="17" fill="var(--color-ink)" />
            <rect x="21" :y="top - 5" width="18" height="3.5" fill="var(--color-red)" stroke-width="1.2" />
            <path :d="`M14 ${top + 3}h32v2H14z`" fill="var(--color-ink)" />
          </g>
          <g v-else-if="a === 'catears'" stroke="var(--color-ink)" stroke-width="1.8" :fill="fill">
            <path :d="`M13 ${top + 9}l2-15 11 8z`" />
            <path :d="`M47 ${top + 9}l-2-15-11 8z`" />
            <path :d="`M16 ${top + 5}l1-6 4 3z`" fill="var(--color-red)" stroke="none" opacity=".7" />
            <path :d="`M44 ${top + 5}l-1-6-4 3z`" fill="var(--color-red)" stroke="none" opacity=".7" />
          </g>
          <g v-else-if="a === 'horns'" stroke="var(--color-ink)" stroke-width="1.8" fill="var(--color-red)">
            <path :d="`M17 ${top + 7}q-5-8 1-15 0 7 6 11z`" />
            <path :d="`M43 ${top + 7}q5-8-1-15 0 7-6 11z`" />
          </g>
          <g v-else-if="a === 'flower'" stroke="var(--color-ink)" stroke-width="1.4">
            <g fill="var(--color-card)">
              <circle cx="44" :cy="top - 1" r="3.4" /><circle cx="50" :cy="top + 3" r="3.4" /><circle cx="48" :cy="top + 9" r="3.4" /><circle cx="41" :cy="top + 9" r="3.4" /><circle cx="39" :cy="top + 3" r="3.4" />
            </g>
            <circle cx="44.5" :cy="top + 4.5" r="2.8" fill="var(--color-yellow)" />
          </g>
          <g v-else-if="a === 'sprout'" stroke="var(--color-ink)" stroke-width="1.6">
            <path :d="`M30 ${top + 2}v-9`" fill="none" />
            <path :d="`M30 ${top - 6}q-9-1-10-7 8-1 10 7z`" fill="var(--color-green, #3a8f4a)" />
            <path :d="`M30 ${top - 5}q8-2 9-8-7 0-9 8z`" fill="var(--color-green, #3a8f4a)" />
          </g>
          <g v-else-if="a === 'eyepatch'" stroke="var(--color-ink)" stroke-width="1.6">
            <path :d="`M8 ${ey - 9}L52 ${ey + 4}`" fill="none" />
            <ellipse cx="37" :cy="ey" rx="6" ry="5.4" fill="var(--color-ink)" :stroke="line" />
          </g>
        </g>
      </TransitionGroup>
    </g>
  </svg>
  <Teleport to="body">
    <span v-if="bubble" :key="bubble.key" class="kao-bubble t-black" :class="{ below: bubble.below }" :style="{ left: `${bubble.x}px`, top: `${bubble.y}px` }">{{ bubble.text }}</span>
  </Teleport>
</template>

<style scoped>
.avatar {
  display: block;
  overflow: visible;
}
.bob .halo {
  animation: halo 2.4s ease-in-out;
}
@keyframes halo {
  50% {
    transform: translateY(-1.5px);
  }
}
/* 飾品進場：從小彈出來；退場：縮小淡掉（只有那一個飾品在動） */
.ai {
  transform-box: fill-box;
  transform-origin: center;
}
.accfx-enter-active {
  transition:
    transform 0.34s var(--ease-back),
    opacity 0.2s ease;
}
.accfx-leave-active {
  transition:
    transform 0.18s ease-in,
    opacity 0.18s ease-in;
}
.accfx-enter-from {
  transform: translateY(-4px) scale(0.3);
  opacity: 0;
}
.accfx-leave-to {
  transform: scale(0.5);
  opacity: 0;
}
.flip .eyes {
  transform: scaleX(-1);
  transform-origin: 30px 0;
}
.body,
.eyes,
.dots {
  transform-box: view-box;
}
.body {
  transform-origin: 30px 58px;
}
/* 眨眼（script 裡隨機加 .blink） */
.dots {
  transform-origin: 30px 28px;
}
.blink .dots {
  animation: blink 220ms ease-in-out;
}
@keyframes blink {
  50% {
    transform: scaleY(0.1);
  }
}
/* 思考：眼睛左右看 */
.m-think .dots {
  animation: look 1.6s ease-in-out infinite;
}
@keyframes look {
  0%,
  100% {
    transform: translate(-3px, -2px);
  }
  50% {
    transform: translate(3px, -2px);
  }
}
.m-happy .body {
  animation: hop 0.9s var(--ease-out) infinite;
}
@keyframes hop {
  0%,
  100% {
    transform: none;
  }
  15% {
    transform: scale(1.08, 0.9);
  }
  45% {
    transform: translateY(-10px) scale(0.96, 1.05);
  }
  75% {
    transform: scale(1.04, 0.96);
  }
}
.m-sad .body {
  transform: translateY(3px) rotate(-6deg);
  transition: transform 400ms var(--ease-out);
}
.m-shock .body {
  animation: shiver 0.4s linear 1;
}
@keyframes shiver {
  25% {
    transform: translateX(-3px);
  }
  50% {
    transform: translateX(3px);
  }
  75% {
    transform: translateX(-2px);
  }
}
.kao-bubble {
  position: fixed;
  z-index: 2100;
  translate: -50% -100%;
  white-space: nowrap;
  font-size: 0.82rem;
  line-height: 1.2;
  color: var(--color-ink);
  pointer-events: none;
  /* 沒有外框：字的外圍一圈紙色，壓在牌或棋盤上也讀得到 */
  text-shadow:
    0 0 0.12rem var(--color-paper),
    0.08rem 0 0 var(--color-paper),
    -0.08rem 0 0 var(--color-paper),
    0 0.08rem 0 var(--color-paper),
    0 -0.08rem 0 var(--color-paper);
  animation: kao-in 3s var(--ease-out) both;
}
.kao-bubble.below {
  translate: -50% 0;
}
@keyframes kao-in {
  0% {
    opacity: 0;
    scale: 0.5;
  }
  8%,
  88% {
    opacity: 1;
    scale: 1;
  }
  100% {
    opacity: 0;
  }
}
</style>

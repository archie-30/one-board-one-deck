<script setup lang="ts">
// 海戰棋的海域：n × n 的格子（上面字母、左邊數字），畫船、開火的紀錄（沒打中＝水花小點、打中＝紅色爆點）。
// 對局裡用兩次：中間大大的是對方的海域（點一格先出現準星，再點一次開火）；左邊小小的是自己的船隊（compact）。
// 擺船時也用它：點船選起來、點海面搬過去（畫一艘淡淡的預覽船，放不下變紅）。
import { computed } from 'vue'
import { shipCells, type Mark, type Ship } from '@/engine/battleship/rules'

const props = withDefaults(
  defineProps<{
    size: number
    /** 要畫出來的船（自己的整支船隊，或對方被打沉、已經亮出來的船） */
    ships?: Ship[]
    /** 哪幾艘已經沉了（ships 的編號） */
    dead?: number[]
    /** 這片海域被開火的紀錄 */
    marks?: Mark[]
    interactive?: boolean
    /** 準星（選好、還沒開火的那一格） */
    aim?: number | null
    /** 剛打的那一發（播水花／爆炸） */
    last?: number | null
    /** 教學：亮起來要你點的格子 */
    hints?: number[]
    /** 擺船：選起來的那一艘 */
    picked?: number
    /** 擺船：滑鼠移過去時的預覽船（ok＝放得下） */
    ghost?: { ship: Ship; ok: boolean } | null
    /** 小張的（左邊自己的船隊）：不畫座標 */
    compact?: boolean
  }>(),
  { ships: () => [], dead: () => [], marks: () => [], aim: null, last: null, hints: () => [], picked: -1, ghost: null },
)
const emit = defineEmits<{ pick: [cell: number]; hover: [cell: number | null] }>()

const C = 10
const M = computed(() => (props.compact ? 1.5 : 8))
const W = computed(() => M.value + props.size * C + 1.5)
const cells = computed(() => Array.from({ length: props.size * props.size }, (_, i) => i))
const xOf = (cell: number) => M.value + (cell % props.size) * C
const yOf = (cell: number) => M.value + Math.floor(cell / props.size) * C
const LETTERS = 'ABCDEFGHIJ'

/** 一艘船的外框（圓頭長條，左右／上下兩頭收窄一點） */
function shipBox(ship: Ship) {
  const cs = shipCells(props.size, ship) ?? [ship.at]
  const x = xOf(cs[0])
  const y = yOf(cs[0])
  const w = ship.vert ? C : ship.len * C
  const h = ship.vert ? ship.len * C : C
  return { x: x + 1.3, y: y + 1.3, w: w - 2.6, h: h - 2.6, cells: cs }
}
const boxes = computed(() => props.ships.map((s, i) => ({ ...shipBox(s), i, dead: props.dead.includes(i), vert: s.vert, len: s.len })))
const ghostBox = computed(() => (props.ghost ? { ...shipBox(props.ghost.ship), ok: props.ghost.ok } : null))
/** 船艙的小圓窗（每一格一個） */
const ports = (b: { x: number; y: number; w: number; h: number; vert: boolean; len: number }) =>
  Array.from({ length: b.len }, (_, k) => (b.vert ? { x: b.x + b.w / 2, y: b.y + (k + 0.5) * (b.h / b.len) } : { x: b.x + (k + 0.5) * (b.w / b.len), y: b.y + b.h / 2 }))

function down(cell: number) {
  if (props.interactive) emit('pick', cell)
}
</script>

<template>
  <svg :viewBox="`0 0 ${W + 1.2} ${W + 1.2}`" class="obj grid-sea" :class="{ live: interactive, compact }" @pointerleave="emit('hover', null)">
    <!-- 底：墨黑實心陰影＋海面 -->
    <rect :x="M + 1.2" :y="M + 1.2" :width="size * C" :height="size * C" rx="1.6" class="shadow" />
    <rect :x="M" :y="M" :width="size * C" :height="size * C" rx="1.6" class="sea" />
    <template v-if="!compact">
      <text v-for="c in size" :key="`l${c}`" :x="M + (c - 0.5) * C" :y="M - 2.4" class="lb">{{ LETTERS[c - 1] }}</text>
      <text v-for="r in size" :key="`n${r}`" :x="M - 2.4" :y="M + (r - 0.5) * C + 1.4" class="lb num">{{ r }}</text>
    </template>
    <!-- 格線 -->
    <path :d="Array.from({ length: size - 1 }, (_, k) => `M${M + (k + 1) * C} ${M}v${size * C}M${M} ${M + (k + 1) * C}h${size * C}`).join('')" class="lines" />
    <!-- 教學提示 -->
    <rect v-for="h in hints" :key="`h${h}`" :x="xOf(h) + 0.6" :y="yOf(h) + 0.6" :width="C - 1.2" :height="C - 1.2" rx="1" class="hint" />
    <!-- 船 -->
    <g v-for="b in boxes" :key="`s${b.i}`" class="ship" :class="{ dead: b.dead, picked: picked === b.i }">
      <rect :x="b.x + 0.7" :y="b.y + 0.7" :width="b.w" :height="b.h" :rx="Math.min(b.w, b.h) / 2" class="hull-sh" />
      <rect :x="b.x" :y="b.y" :width="b.w" :height="b.h" :rx="Math.min(b.w, b.h) / 2" class="hull" />
      <circle v-for="(p, k) in ports(b)" :key="k" :cx="p.x" :cy="p.y" r="1.1" class="port" />
    </g>
    <g v-if="ghostBox" class="ghost" :class="{ bad: !ghostBox.ok }">
      <rect :x="ghostBox.x" :y="ghostBox.y" :width="ghostBox.w" :height="ghostBox.h" :rx="Math.min(ghostBox.w, ghostBox.h) / 2" />
    </g>
    <!-- 開火的紀錄 -->
    <template v-for="(m, i) in marks" :key="`m${i}`">
      <g v-if="m === 1" class="miss" :class="{ fresh: last === i }" :transform="`translate(${xOf(i) + C / 2} ${yOf(i) + C / 2})`">
        <circle r="3.6" class="ripple" />
        <circle r="1.25" class="drop" />
      </g>
      <g v-else-if="m === 2" class="hit" :class="{ fresh: last === i }" :transform="`translate(${xOf(i) + C / 2} ${yOf(i) + C / 2})`">
        <circle r="5.2" class="flash" />
        <path d="M0-3.9 1.1-1.5 3.6-2.3 2.1 0 3.6 2.3 1.1 1.5 0 3.9-1.1 1.5-3.6 2.3-2.1 0-3.6-2.3-1.1-1.5Z" class="spark" />
        <circle r="1.3" class="core" />
      </g>
    </template>
    <!-- 準星 -->
    <g v-if="aim !== null && aim >= 0" class="aim" :transform="`translate(${xOf(aim) + C / 2} ${yOf(aim) + C / 2})`">
      <circle r="3.4" />
      <path d="M0-5.2v2.6M0 5.2v-2.6M-5.2 0h2.6M5.2 0h-2.6" />
    </g>
    <!-- 點擊範圍 -->
    <rect
      v-for="i in cells"
      :key="`c${i}`"
      :x="xOf(i)"
      :y="yOf(i)"
      :width="C"
      :height="C"
      class="hit-area"
      @pointerdown="down(i)"
      @pointerenter="interactive && emit('hover', i)"
    />
  </svg>
</template>

<style scoped>
.grid-sea {
  display: block;
  width: 100%;
  height: 100%;
  touch-action: none;
  user-select: none;
}
.shadow {
  fill: var(--color-ink);
}
.sea {
  fill: color-mix(in srgb, var(--color-blue) 13%, var(--color-card));
  stroke: var(--color-ink);
  stroke-width: 0.9;
}
.compact .sea {
  stroke-width: 1.2;
}
.lines {
  fill: none;
  stroke: color-mix(in srgb, var(--color-blue) 38%, transparent);
  stroke-width: 0.35;
}
.lb {
  font: 900 4px var(--font-slab, sans-serif);
  fill: var(--color-ink-2);
  text-anchor: middle;
}
.lb.num {
  font-size: 3.6px;
}
.hint {
  fill: var(--color-yellow);
  opacity: 0.85;
  animation: hint 1.2s ease-in-out infinite alternate;
}
@keyframes hint {
  from {
    opacity: 0.45;
  }
  to {
    opacity: 0.95;
  }
}
.hull-sh {
  fill: var(--color-ink);
}
.hull {
  fill: var(--color-paper-2);
  stroke: var(--color-ink);
  stroke-width: 0.8;
  transition: fill 200ms;
}
.port {
  fill: var(--color-ink-3);
}
.ship.picked .hull {
  fill: var(--color-yellow);
}
.ship.picked {
  animation: lift 220ms var(--ease-back) both;
}
@keyframes lift {
  from {
    transform: translate(0.6px, 0.6px);
  }
}
.ship.dead .hull {
  fill: color-mix(in srgb, var(--color-ink) 62%, var(--color-paper-2));
}
.ship.dead .port {
  fill: var(--color-ink);
}
.ghost rect {
  fill: color-mix(in srgb, var(--color-blue) 30%, transparent);
  stroke: var(--color-blue);
  stroke-width: 0.8;
  stroke-dasharray: 1.6 1.2;
}
.ghost.bad rect {
  fill: color-mix(in srgb, var(--color-red) 25%, transparent);
  stroke: var(--color-red);
}
.miss .ripple {
  fill: none;
  stroke: color-mix(in srgb, var(--color-blue) 55%, transparent);
  stroke-width: 0.5;
}
.miss .drop {
  fill: var(--color-ink-2);
}
.miss.fresh .ripple {
  animation: ripple 700ms var(--ease-out) both;
}
.miss.fresh .drop {
  animation: plop 360ms var(--ease-back) both;
}
@keyframes ripple {
  from {
    transform: scale(0.2);
    stroke-width: 1.6;
    opacity: 0.2;
  }
  40% {
    opacity: 1;
  }
}
@keyframes plop {
  from {
    transform: translateY(-6px) scale(1.4);
    opacity: 0;
  }
}
.hit .flash {
  fill: var(--color-yellow);
  opacity: 0;
}
.hit .spark {
  fill: var(--color-red);
  stroke: var(--color-ink);
  stroke-width: 0.55;
  stroke-linejoin: round;
}
.hit .core {
  fill: var(--color-yellow);
}
.hit.fresh .flash {
  animation: flash 520ms ease-out both;
}
.hit.fresh .spark {
  animation: boom 420ms var(--ease-back) both;
}
@keyframes flash {
  from {
    opacity: 0.9;
    transform: scale(0.3);
  }
  to {
    opacity: 0;
    transform: scale(1.3);
  }
}
@keyframes boom {
  from {
    transform: scale(0.2) rotate(-40deg);
  }
}
.aim {
  pointer-events: none;
  transform-box: fill-box;
  transform-origin: center;
  animation: aim 900ms ease-in-out infinite alternate;
}
.aim circle,
.aim path {
  fill: none;
  stroke: var(--color-red);
  stroke-width: 0.9;
  stroke-linecap: round;
}
@keyframes aim {
  from {
    scale: 1;
  }
  to {
    scale: 0.86;
  }
}
.miss,
.hit,
.ship,
.ghost {
  pointer-events: none;
}
.miss *,
.hit * {
  transform-box: fill-box;
  transform-origin: center;
}
.hit-area {
  fill: transparent;
}
.live .hit-area {
  cursor: pointer;
}
@media (hover: hover) {
  .live .hit-area:hover {
    fill: color-mix(in srgb, var(--color-ink) 7%, transparent);
  }
}
@media (prefers-reduced-motion: reduce) {
  .grid-sea * {
    animation: none !important;
  }
}
</style>

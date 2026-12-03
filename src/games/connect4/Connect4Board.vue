<script setup lang="ts">
// 四子棋棋盤：直立的 7 行 × 6 列，米白板子上一格格圓洞。紅子朱紅、藍子鈷藍。
// 剛下的子從棋盤上面掉下來、落地彈一下；中間有個小點標上一步。連成四顆的那一串亮黃圈。
// 操作：點一行（整行都能點）先出現淡淡的子（落在哪一格）、整行淡淡亮起來，再點同一行（或按「下這裡」）才丟下去；滑鼠移上去也有預覽。
// 純畫面：點了哪一行往外丟，規則由外面決定。
import { computed, ref } from 'vue'
import { COLS, ROWS, landingRow } from '@/engine/connect4/rules'
import { cssColor, useScene3D } from '@/ui/three/useScene'

const props = defineProps<{
  cells: readonly number[]
  interactive?: boolean
  /** 選好、還沒下的那一行（淡淡的子，side：誰的顏色） */
  preview?: { col: number; side: 0 | 1 } | null
  /** 上一步下在哪一格 */
  last?: number | null
  /** 連成四顆的那一串 */
  line?: readonly number[]
  /** 教學：要亮起來的行 */
  hints?: readonly number[]
}>()
const emit = defineEmits<{ pick: [col: number]; hover: [col: number | null] }>()

const C = 10
const R = C * 0.39
/** 上面留一點（掉下來的子從這裡開始） */
const TOP = 1
const cx = (i: number) => (i % COLS) * C + C / 2
const cy = (i: number) => Math.floor(i / COLS) * C + C / 2
const all = Array.from({ length: COLS * ROWS }, (_, i) => i)
const cols = Array.from({ length: COLS }, (_, c) => c)
const box = { x: -2, y: -TOP, w: COLS * C + 4, h: ROWS * C + TOP + 2 }
const onLine = computed(() => new Set(props.line ?? []))
const ghost = computed(() => {
  const p = props.preview
  if (!p) return null
  const r = landingRow(props.cells, p.col)
  return r < 0 ? null : { cell: r * COLS + p.col, side: p.side, col: p.col }
})
/** 掉下來的時間：照落下的距離算 */
const fall = (i: number) => `${Math.round(220 + Math.sqrt(Math.floor(i / COLS) + 1) * 110)}ms`

// ── 3D 視角：一塊平放的板子、一格格圓洞，子是有厚度的圓餅 ──
const svgEl = ref<SVGSVGElement>()
const SIDE = ['#b8340f', '#1c2f9e']
const TOPC = ['var(--color-red)', 'var(--color-blue)']
useScene3D(() => {
  const marks = []
  for (const c of props.hints ?? []) marks.push({ x: c * C + C / 2, y: (ROWS * C) / 2, r: C / 2, w: C * 0.92, h: ROWS * C - 1, kind: 'cell' as const, color: 'var(--color-yellow)', alpha: 0.4, pulse: true })
  for (const i of props.line ?? []) marks.push({ x: cx(i), y: cy(i), r: R * 1.18, kind: 'ring' as const, color: 'var(--color-yellow)', up: R * 0.34 })
  return {
    space: svgEl.value,
    board: {
      rect: [-1.2, -1.2, COLS * C + 2.4, ROWS * C + 2.4] as [number, number, number, number],
      thick: 4,
      grain: 'paper' as const,
      key: 'c4',
      paint: (c: CanvasRenderingContext2D) => {
        c.fillStyle = cssColor('var(--color-card)')
        c.fillRect(-4, -4, COLS * C + 8, ROWS * C + 8)
        c.fillStyle = cssColor('var(--color-paper-2)')
        c.strokeStyle = cssColor('var(--color-ink)')
        c.lineWidth = 0.7
        for (const i of all) {
          c.beginPath()
          c.arc(cx(i), cy(i), R, 0, Math.PI * 2)
          c.fill()
          c.stroke()
        }
      },
    },
    pieces: [
      ...all
        .filter((i) => props.cells[i] >= 0)
        .map((i) => ({ id: `c${i}`, x: cx(i), y: cy(i), r: R, look: { k: 'disc' as const, top: TOPC[props.cells[i]], side: SIDE[props.cells[i]], h: 0.34 } })),
      ...(ghost.value ? [{ id: 'pv', x: cx(ghost.value.cell), y: cy(ghost.value.cell), r: R, ghost: true, look: { k: 'disc' as const, top: TOPC[ghost.value.side], side: SIDE[ghost.value.side], h: 0.34 } }] : []),
    ],
    last: props.last !== null && props.last !== undefined && props.last >= 0 && props.cells[props.last] >= 0 ? [{ x: cx(props.last), y: cy(props.last), r: R, from: [] }] : [],
    marks,
  }
})

function pick(c: number) {
  if (props.interactive && props.cells[c] < 0) emit('pick', c)
}
function hover(c: number | null, e?: PointerEvent) {
  if (e && e.pointerType !== 'mouse') return
  if (props.interactive) emit('hover', c)
}
</script>

<template>
  <svg ref="svgEl" :viewBox="`${box.x} ${box.y} ${box.w} ${box.h}`" class="cb" :class="{ live: interactive }" @pointerleave="hover(null)">
    <!-- 板子：實心陰影＋米白板面 -->
    <rect :x="0.8" :y="0.8" :width="COLS * C" :height="ROWS * C" rx="2.2" class="shadow" />
    <rect x="0" y="0" :width="COLS * C" :height="ROWS * C" rx="2.2" class="panel" />
    <!-- 教學要亮的行 -->
    <rect v-for="c in hints ?? []" :key="`t${c}`" :x="c * C + 0.6" y="0.6" :width="C - 1.2" :height="ROWS * C - 1.2" rx="1.6" class="hint" />
    <rect v-if="ghost" :x="ghost.col * C + 0.6" y="0.6" :width="C - 1.2" :height="ROWS * C - 1.2" rx="1.6" class="lane" :class="ghost.side === 0 ? 'l0' : 'l1'" />
    <!-- 洞 -->
    <circle v-for="i in all" :key="`h${i}`" :cx="cx(i)" :cy="cy(i)" :r="R" class="hole" />
    <!-- 子 -->
    <g v-for="i in all" v-show="cells[i] >= 0" :key="`s${i}-${cells[i]}`" class="stone" :class="{ fresh: last === i, win: onLine.has(i) }" :style="{ '--fall': `${-(Math.floor(i / COLS) * C + C / 2 + TOP)}px`, '--dur': fall(i) }">
      <circle :cx="cx(i) + 0.6" :cy="cy(i) + 0.7" :r="R" class="sh" />
      <circle :cx="cx(i)" :cy="cy(i)" :r="R" :class="cells[i] === 0 ? 's0' : 's1'" class="disc" />
      <circle :cx="cx(i)" :cy="cy(i)" :r="R * 0.62" class="rim" />
      <circle v-if="onLine.has(i)" :cx="cx(i)" :cy="cy(i)" :r="R * 1.2" class="ring" />
      <circle v-if="last === i" :cx="cx(i)" :cy="cy(i)" :r="R * 0.2" class="dot" />
    </g>
    <!-- 預覽：整行淡淡亮起來＋落點淡淡的子 -->
    <template v-if="ghost">
      <circle :cx="cx(ghost.cell)" :cy="cy(ghost.cell)" :r="R" class="ghost" :class="ghost.side === 0 ? 's0' : 's1'" />
    </template>
    <!-- 點擊範圍：整行 -->
    <template v-if="interactive">
      <rect v-for="c in cols" :key="`p${c}`" :x="c * C" :y="-TOP" :width="C" :height="ROWS * C + TOP" class="hit" :class="{ off: cells[c] >= 0 }" @click="pick(c)" @pointerenter="hover(c, $event)" />
    </template>
  </svg>
</template>

<style scoped>
.cb {
  display: block;
  width: 100%;
  height: 100%;
  overflow: visible;
}
.cb.live {
  touch-action: none;
}
.shadow {
  fill: var(--color-ink);
}
.panel {
  fill: var(--color-card);
  stroke: var(--color-ink);
  stroke-width: 0.8;
}
.hole {
  fill: var(--color-paper-2);
  stroke: var(--color-ink);
  stroke-width: 0.6;
}
.hit {
  fill: transparent;
  cursor: pointer;
}
.hit.off {
  cursor: default;
}
.hint {
  fill: color-mix(in srgb, var(--color-yellow) 55%, transparent);
  pointer-events: none;
  animation: breathe 1.4s ease-in-out infinite;
}
.stone {
  pointer-events: none;
}
.sh {
  fill: var(--color-ink);
}
.disc {
  stroke: var(--color-ink);
  stroke-width: 0.8;
}
.rim {
  fill: none;
  stroke: rgb(0 0 0 / 0.22);
  stroke-width: 0.6;
}
.s0 {
  fill: var(--color-red);
}
.s1 {
  fill: var(--color-blue);
}
.dot {
  fill: var(--color-card);
}
.ring {
  fill: none;
  stroke: var(--color-yellow);
  stroke-width: 1.6;
  animation: breathe 1.4s ease-in-out infinite;
}
/* 剛下的子：從棋盤上面掉下來，落地彈一下 */
.stone.fresh {
  animation: fall var(--dur) cubic-bezier(0.5, 0, 0.75, 0.4) both;
}
@keyframes fall {
  0% {
    transform: translateY(var(--fall));
  }
  72% {
    transform: translateY(0);
  }
  84% {
    transform: translateY(-1.6px);
  }
  100% {
    transform: translateY(0);
  }
}
.ghost {
  opacity: 0.4;
  stroke: var(--color-ink);
  stroke-width: 0.6;
  pointer-events: none;
  animation: breathe 1.4s ease-in-out infinite;
}
.lane {
  pointer-events: none;
}
.l0 {
  fill: color-mix(in srgb, var(--color-red) 14%, transparent);
}
.l1 {
  fill: color-mix(in srgb, var(--color-blue) 14%, transparent);
}
@keyframes breathe {
  50% {
    opacity: 0.25;
  }
}
@media (prefers-reduced-motion: reduce) {
  .stone.fresh,
  .ring,
  .hint,
  .ghost {
    animation: none;
  }
}
</style>

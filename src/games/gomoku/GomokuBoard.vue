<script setup lang="ts">
// 棋盤：平面黃色棋盤、黑色格線、實心陰影；棋子、預覽、最後一手、勝利連線、落點擴散圈。
// 只負責畫與回報點了哪一格。座標系：每格 10，邊距 7。
import { flatRect, toFlat } from '@/core/board3d'
import { cssColor, useScene3D } from '@/ui/three/useScene'
import { computed, ref } from 'vue'
import type { Stone as StoneValue } from '@/engine/gomoku/rules'
import Stone from '@/ui/art/Stone.vue'

const props = withDefaults(
  defineProps<{
    board: readonly StoneValue[]
    size?: number
    lastMove?: number
    winLine?: readonly number[]
    preview?: number
    previewColor?: 1 | 2
    highlights?: readonly number[]
    interactive?: boolean
  }>(),
  { size: 15, lastMove: -1, winLine: () => [], preview: -1, previewColor: 1, highlights: () => [], interactive: true },
)
const emit = defineEmits<{ pick: [index: number] }>()

const CELL = 10
const PAD = 7
const total = computed(() => (props.size - 1) * CELL + PAD * 2)
const px = (i: number) => PAD + (i % props.size) * CELL
const py = (i: number) => PAD + Math.floor(i / props.size) * CELL

const stars = computed(() => (props.size === 15 ? [[3, 3], [11, 3], [7, 7], [3, 11], [11, 11]].map(([x, y]) => y * 15 + x) : []))
const stones = computed(() => {
  const out: { index: number; color: StoneValue }[] = []
  props.board.forEach((color, index) => {
    if (color !== 0) out.push({ index, color })
  })
  return out
})
const win = computed(() => {
  if (props.winLine.length < 2) return null
  const a = props.winLine[0]
  const b = props.winLine[props.winLine.length - 1]
  const dx = Math.sign(px(b) - px(a)) * 4
  const dy = Math.sign(py(b) - py(a)) * 4
  return { x1: px(a) - dx, y1: py(a) - dy, x2: px(b) + dx, y2: py(b) + dy, len: Math.hypot(px(b) - px(a), py(b) - py(a)) + 12 }
})

function pointAt(event: MouseEvent): number {
  // 3D 視角時先換回棋盤平放時的位置
  const el = event.currentTarget as SVGElement
  const rect = flatRect(el)
  const pt = toFlat(event.clientX, event.clientY, el)
  const x = Math.round((((pt.x - rect.left) / rect.width) * total.value - PAD) / CELL)
  const y = Math.round((((pt.y - rect.top) / rect.height) * total.value - PAD) / CELL)
  if (x < 0 || y < 0 || x >= props.size || y >= props.size) return -1
  return y * props.size + x
}
function onClick(event: MouseEvent) {
  if (!props.interactive) return
  const i = pointAt(event)
  if (i >= 0) emit('pick', i)
}

// 滑鼠移上去：在游標下的空點先顯示一顆半透明的棋子（預覽），只對滑鼠有效
const hoverAt = ref(-1)
function onMove(event: PointerEvent) {
  hoverAt.value = event.pointerType === 'mouse' && props.interactive ? pointAt(event) : -1
}
// ── 3D 視角：同一個狀態畫成 3D（Board3D 打開 3D 時才會用到） ──
const svgEl = ref<SVGSVGElement>()
useScene3D(() => ({
  space: svgEl.value,
  board: {
    rect: [0.5, 0.5, total.value - 1.6, total.value - 1.6],
    round: 0.6,
    thick: 6,
    grain: 'wood',
    ridges: Array.from({ length: props.size }, (_, i) => [
      { x1: PAD, y1: PAD + i * CELL, x2: total.value - PAD, y2: PAD + i * CELL, w: 0.5, h: 0.35, color: 'var(--color-ink)' },
      { x1: PAD + i * CELL, y1: PAD, x2: PAD + i * CELL, y2: total.value - PAD, w: 0.5, h: 0.35, color: 'var(--color-ink)' },
    ]).flat(),
    paint: (c) => {
      const t = total.value
      c.fillStyle = cssColor('var(--color-yellow)')
      c.fillRect(0, 0, t, t)
      c.strokeStyle = cssColor('var(--color-ink)')
      c.lineWidth = 0.32
      for (let i = 0; i < props.size; i++) {
        c.beginPath()
        c.moveTo(PAD, PAD + i * CELL)
        c.lineTo(t - PAD, PAD + i * CELL)
        c.moveTo(PAD + i * CELL, PAD)
        c.lineTo(PAD + i * CELL, t - PAD)
        c.stroke()
      }
      c.fillStyle = cssColor('var(--color-ink)')
      for (const s of stars.value) c.fillRect(px(s) - 1, py(s) - 1, 2, 2)
    },
  },
  pieces: [
    ...stones.value.map((s) => ({ id: `s${s.index}`, x: px(s.index), y: py(s.index), r: 4.2, look: { k: 'stone' as const, black: s.color === 1 } })),
    ...(props.preview >= 0 && props.board[props.preview] === 0 ? [{ id: 'pv', x: px(props.preview), y: py(props.preview), r: 4.2, ghost: true, look: { k: 'stone' as const, black: props.previewColor === 1 } }] : []),
    ...(ghost.value >= 0 ? [{ id: 'hv', x: px(ghost.value), y: py(ghost.value), r: 4.2, ghost: true, look: { k: 'stone' as const, black: props.previewColor === 1 } }] : []),
  ],
  // 上一步：3D 一定看得到（棋子頂上一個黃色倒三角＋地上一圈）
  last: props.lastMove >= 0 && !win.value ? [{ x: px(props.lastMove), y: py(props.lastMove), r: 4.2 }] : [],
  marks: [
    ...props.highlights.map((h) => ({ x: px(h), y: py(h), r: 4.6, kind: 'ring' as const, color: 'var(--color-blue)', pulse: true })),
    ...(props.preview >= 0 ? [{ x: px(props.preview), y: py(props.preview), r: 5.6, kind: 'ring' as const, color: 'var(--color-red)', pulse: true }] : []),
    ...(props.lastMove >= 0 && !win.value ? [{ x: px(props.lastMove), y: py(props.lastMove), r: 1.1, kind: 'square' as const, color: 'var(--color-red)', up: 3.6 }] : []),
  ],
  lines: win.value ? [{ x1: win.value.x1, y1: win.value.y1, x2: win.value.x2, y2: win.value.y2, w: 1.6, color: 'var(--color-red)', up: 3.7 }] : [],
}))

const ghost = computed(() => {
  const i = hoverAt.value
  return props.interactive && i >= 0 && i !== props.preview && props.board[i] === 0 ? i : -1
})
</script>

<template>
  <svg ref="svgEl" class="obj board" :class="{ interactive }" :viewBox="`0 0 ${total} ${total}`" @click="onClick" @pointermove="onMove" @pointerleave="hoverAt = -1">
    <rect x="2.2" y="2.6" :width="total - 1" :height="total - 1" fill="var(--color-ink)" />
    <rect x="0.5" y="0.5" :width="total - 1.6" :height="total - 1.6" fill="var(--color-yellow)" stroke="var(--color-ink)" stroke-width="0.9" />
    <g stroke="var(--color-ink)" stroke-width="0.32">
      <line v-for="i in size" :key="`h${i}`" :x1="PAD" :x2="total - PAD" :y1="PAD + (i - 1) * CELL" :y2="PAD + (i - 1) * CELL" />
      <line v-for="i in size" :key="`v${i}`" :y1="PAD" :y2="total - PAD" :x1="PAD + (i - 1) * CELL" :x2="PAD + (i - 1) * CELL" />
    </g>
    <rect v-for="s in stars" :key="`s${s}`" :x="px(s) - 1" :y="py(s) - 1" width="2" height="2" fill="var(--color-ink)" />

    <circle v-for="h in highlights" :key="`h${h}`" :cx="px(h)" :cy="py(h)" r="4.6" class="target" />

    <circle v-if="lastMove >= 0" :key="`rip${lastMove}`" :cx="px(lastMove)" :cy="py(lastMove)" r="4.6" class="ripple" />
    <g v-for="s in stones" :key="s.index" class="stone" :class="{ fresh: s.index === lastMove }">
      <Stone :cx="px(s.index)" :cy="py(s.index)" :r="4.2" :black="s.color === 1" />
    </g>
    <rect v-if="lastMove >= 0 && !win" :x="px(lastMove) - 1.1" :y="py(lastMove) - 1.1" width="2.2" height="2.2" fill="var(--color-red)" />

    <circle v-if="ghost >= 0" :key="`g${ghost}`" :cx="px(ghost)" :cy="py(ghost)" :r="4.2" :fill="previewColor === 1 ? 'var(--color-ink)' : 'var(--color-card)'" stroke="var(--color-ink)" stroke-width="0.6" class="ghost" />
    <g v-if="preview >= 0" class="preview">
      <circle :cx="px(preview)" :cy="py(preview)" r="4.2" :fill="previewColor === 1 ? 'var(--color-ink)' : 'var(--color-card)'" stroke="var(--color-ink)" stroke-width="0.8" opacity=".45" />
      <circle :cx="px(preview)" :cy="py(preview)" r="5.6" class="aim" />
    </g>

    <line v-if="win" :key="`w${winLine[0]}`" :x1="win.x1" :y1="win.y1" :x2="win.x2" :y2="win.y2" class="win" :style="{ '--len': win.len }" />
  </svg>
</template>

<style scoped>
.board {
  display: block;
  width: 100%;
  height: 100%;
  overflow: visible;
  touch-action: manipulation;
}
.board.interactive {
  cursor: pointer;
}
.stone {
  transform-box: fill-box;
  transform-origin: center;
}
/* 剛落下的棋子：壓扁一下再彈回來 */
.stone.fresh {
  animation: land 300ms var(--ease-back) both;
}
@keyframes land {
  from {
    transform: scale(1.22, 0.8);
  }
}
/* 落點的圈往外擴散 */
.ripple {
  fill: none;
  stroke: var(--color-ink);
  stroke-width: 0.6;
  transform-box: fill-box;
  transform-origin: center;
  animation: ripple 560ms var(--ease-out) both;
  pointer-events: none;
}
@keyframes ripple {
  from {
    opacity: 0.8;
    transform: scale(0.9);
  }
  to {
    opacity: 0;
    transform: scale(2.3);
  }
}
.target {
  fill: none;
  stroke: var(--color-red);
  stroke-width: 0.9;
  stroke-dasharray: 2 1.6;
  animation: spin 3s linear infinite;
  transform-box: fill-box;
  transform-origin: center;
}
.aim {
  fill: none;
  stroke: var(--color-red);
  stroke-width: 0.8;
  stroke-dasharray: 2 1.6;
  transform-box: fill-box;
  transform-origin: center;
  animation:
    pop 260ms var(--ease-back) both,
    spin 3s linear infinite;
}
@keyframes spin {
  to {
    rotate: 360deg;
  }
}
.win {
  stroke: var(--color-red);
  stroke-width: 2.4;
  stroke-linecap: square;
  stroke-dasharray: var(--len);
  animation: draw 520ms var(--ease-in-out) both;
}
@keyframes draw {
  from {
    stroke-dashoffset: var(--len);
  }
  to {
    stroke-dashoffset: 0;
  }
}
.ghost {
  opacity: 0.28;
  pointer-events: none;
  transform-box: fill-box;
  transform-origin: center;
  animation: ghost-in 160ms var(--ease-out) both;
}
@keyframes ghost-in {
  from {
    opacity: 0;
    transform: scale(0.7);
  }
}
</style>

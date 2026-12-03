<script setup lang="ts">
// 將棋棋盤：9 × 9 格，棋子放在格子裡。棋子是五角形的木片、尖端朝向對方（自己的朝上、對方的朝下），字寫在上面；升變的字是紅的。
// 只負責畫：選起的棋子、能走的位置（圓點）、上一步、被將軍的王、教學提示、滑鼠預覽；點了哪裡回報給上層。
// 走子動畫：上一步走過去的棋子從原位滑過來；打入的棋子從上面落下來。拖曳：按住自己的棋子拖到目標格放開。
import { flatRect, toFlat } from '@/core/board3d'
import { cssColor, useScene3D } from '@/ui/three/useScene'
import { computed, ref, watch } from 'vue'
import { S } from '@/data/strings'
import { isPromoted, kindOf, sideOf } from '@/engine/shogi/rules'

const props = withDefaults(
  defineProps<{
    board: readonly string[]
    /** 玩家拿後手時把棋盤轉 180 度，自己永遠在下面 */
    flip?: boolean
    selected?: number
    targets?: readonly number[]
    /** 上一步（打入的 from 是 -1） */
    lastMove?: { from: number; to: number } | null
    checkSq?: number
    hints?: readonly number[]
    ghost?: number
    interactive?: boolean
    moveKey?: number
    canDrag?: ((index: number) => boolean) | null
    rewind?: { moves: { from: number; to: number }[]; plies: number; key: number } | null
  }>(),
  { canDrag: null, rewind: null, flip: false, selected: -1, targets: () => [], lastMove: null, checkSq: -1, hints: () => [], ghost: -1, interactive: true, moveKey: 0 },
)
const emit = defineEmits<{ pick: [index: number]; hover: [index: number]; grab: [index: number]; drop: [from: number, to: number] }>()

const CELL = 10
const PAD = 4
const W = CELL * 9 + PAD * 2
const H = W
const vr = (i: number) => (props.flip ? 8 - Math.floor(i / 9) : Math.floor(i / 9))
const vc = (i: number) => (props.flip ? 8 - (i % 9) : i % 9)
const px = (i: number) => PAD + vc(i) * CELL + CELL / 2
const py = (i: number) => PAD + vr(i) * CELL + CELL / 2

const pieces = computed(() => props.board.map((p, i) => ({ p, i })).filter((x) => x.p))
/** 棋子尖端朝上（自己這邊的） */
const up = (p: string) => sideOf(p) === (props.flip ? 1 : 0)
const nameOf = (p: string) => (kindOf(p) === 'K' ? S.shogi.names[sideOf(p) === 0 ? 'K' : 'k'] : S.shogi.names[kindOf(p)])
/** 大小：玉最大、步最小 */
const SIZE: Record<string, number> = { K: 1, R: 0.97, B: 0.97, G: 0.93, S: 0.93, N: 0.89, L: 0.87, P: 0.84 }
const sizeOf = (p: string) => SIZE[p[p.length - 1].toUpperCase()]
/** 五角形（尖端朝上，中心在 0,0） */
const PENT = [
  [0, -4.4],
  [3.15, -2.75],
  [3.8, 4.15],
  [-3.8, 4.15],
  [-3.15, -2.75],
]
const pent = (k: number) => PENT.map(([x, y]) => `${x * k},${y * k}`).join(' ')

const lastTo = computed(() => props.lastMove?.to ?? -1)
const dropped = computed(() => !!props.lastMove && props.lastMove.from < 0)
const moveFrom = computed(() => {
  const m = props.lastMove
  if (!m || m.from < 0) return { dx: 0, dy: 0 }
  return { dx: px(m.from) - px(m.to), dy: py(m.from) - py(m.to) }
})

const svgEl = ref<SVGSVGElement>()
function toSvg(e: MouseEvent) {
  const rect = flatRect(svgEl.value!)
  const pt = toFlat(e.clientX, e.clientY, svgEl.value)
  return { x: ((pt.x - rect.left) / rect.width) * W, y: ((pt.y - rect.top) / rect.height) * H }
}
function pointAt(e: MouseEvent): number {
  const p = toSvg(e)
  let c = Math.floor((p.x - PAD) / CELL)
  let r = Math.floor((p.y - PAD) / CELL)
  if (c < 0 || r < 0 || c >= 9 || r >= 9) return -1
  if (props.flip) {
    c = 8 - c
    r = 8 - r
  }
  return r * 9 + c
}
function onClick(e: MouseEvent) {
  if (suppressClick) {
    suppressClick = false
    return
  }
  if (!props.interactive) return
  const i = pointAt(e)
  if (i >= 0) emit('pick', i)
}

// ── 拖曳 ──
const drag = ref<{ from: number; id: number; x0: number; y0: number; dx: number; dy: number; moving: boolean } | null>(null)
let suppressClick = false
let pendingDrop = -1
const noSlideKey = ref(-1)
watch(
  () => props.moveKey,
  (k) => {
    if (pendingDrop >= 0 && lastTo.value === pendingDrop) noSlideKey.value = k
    pendingDrop = -1
  },
)
function onDown(e: PointerEvent) {
  if (!props.interactive || !props.canDrag || (e.pointerType === 'mouse' && e.button !== 0)) return
  const i = pointAt(e)
  if (i < 0 || !props.canDrag(i)) return
  const p = toSvg(e)
  drag.value = { from: i, id: e.pointerId, x0: p.x, y0: p.y, dx: 0, dy: 0, moving: false }
}
function onMove(e: PointerEvent) {
  const d = drag.value
  if (d && e.pointerId === d.id) {
    const p = toSvg(e)
    d.dx = p.x - d.x0
    d.dy = p.y - d.y0
    if (!d.moving && Math.hypot(d.dx, d.dy) > 2.2) {
      d.moving = true
      svgEl.value?.setPointerCapture(e.pointerId)
      emit('grab', d.from)
    }
    if (d.moving) {
      emit('hover', pointAt(e))
      return
    }
  }
  emit('hover', e.pointerType === 'mouse' ? pointAt(e) : -1)
}
function onUp(e: PointerEvent) {
  const d = drag.value
  if (!d || e.pointerId !== d.id) return
  drag.value = null
  if (!d.moving) return
  suppressClick = true
  window.setTimeout(() => (suppressClick = false), 0)
  const to = pointAt(e)
  if (e.pointerType !== 'mouse') emit('hover', -1)
  if (to >= 0 && to !== d.from) {
    pendingDrop = to
    emit('drop', d.from, to)
  }
}
function onCancel() {
  drag.value = null
}
const drawn = computed(() => {
  const f = drag.value?.moving ? drag.value.from : -1
  if (f < 0) return pieces.value
  return [...pieces.value.filter((x) => x.i !== f), ...pieces.value.filter((x) => x.i === f)]
})
/** 悔棋倒帶中（局面還沒再動過） */
const rewinding = computed(() => (props.rewind && props.rewind.plies === props.moveKey ? props.rewind : null))
const rewindFrom = (i: number) => rewinding.value?.moves.find((m) => m.from === i) ?? null
const revived = (i: number) => !!rewinding.value?.moves.some((m) => m.to === i) && !rewindFrom(i)
function pieceKey(i: number) {
  if (rewinding.value && (rewindFrom(i) || revived(i))) return `${i}-r${rewinding.value.key}`
  return i === lastTo.value ? `${i}-${props.moveKey}` : `${i}`
}
function pieceTf(i: number) {
  const d = drag.value
  if (d?.moving && d.from === i) return { transform: `translate(${d.dx}px, ${d.dy}px)` }
  if (rewinding.value) {
    const m = rewindFrom(i)
    return m ? { '--dx': `${px(m.to) - px(i)}px`, '--dy': `${py(m.to) - py(i)}px` } : undefined
  }
  if (i === lastTo.value && props.moveKey !== noSlideKey.value) return { '--dx': `${moveFrom.value.dx}px`, '--dy': `${moveFrom.value.dy}px` }
  return undefined
}
const animClass = (i: number) => {
  if (rewinding.value) return { moved: !!rewindFrom(i), revive: revived(i) }
  if (i !== lastTo.value || props.moveKey === noSlideKey.value || !props.lastMove) return {}
  return dropped.value ? { dropped: true } : { moved: true }
}

/** 星（9 × 9 盤上四個點） */
const STARS = [
  [3, 3],
  [3, 6],
  [6, 3],
  [6, 6],
]
const BOARD_FILL = '#f2c66d'

// ── 3D：木頭棋盤、五角形的駒 ──
useScene3D(() => {
  const marks = []
  const cell = (i: number, w = 9.2) => ({ x: px(i), y: py(i), r: w / 2, w, h: w })
  for (const h of props.hints) marks.push({ ...cell(h, 9.6), kind: 'cell' as const, color: 'var(--color-yellow)', alpha: 0.6, pulse: true })
  if (props.selected >= 0) marks.push({ x: px(props.selected), y: py(props.selected), r: 4.8, kind: 'ring' as const, color: 'var(--color-red)', pulse: true })
  if (props.checkSq >= 0) marks.push({ x: px(props.checkSq), y: py(props.checkSq), r: 4.6, kind: 'fill' as const, color: 'var(--color-red)', alpha: 0.45, pulse: true })
  for (const t of props.targets) marks.push(props.board[t] ? { x: px(t), y: py(t), r: 4.8, kind: 'ring' as const, color: 'var(--color-red)' } : { x: px(t), y: py(t), r: 1.5, kind: 'dot' as const, color: 'var(--color-ink)', alpha: 0.5 })
  if (props.ghost >= 0) marks.push({ x: px(props.ghost), y: py(props.ghost), r: 3.8, kind: 'fill' as const, color: 'var(--color-ink)', alpha: 0.22 })
  const lm = props.lastMove
  const ridges = []
  for (let k = 0; k <= 9; k++) {
    const e = k === 0 || k === 9
    ridges.push({ x1: PAD + k * CELL, y1: PAD, x2: PAD + k * CELL, y2: PAD + 90, w: e ? 0.8 : 0.35, h: e ? 0.5 : 0.22, color: 'var(--color-ink)' })
    ridges.push({ x1: PAD, y1: PAD + k * CELL, x2: PAD + 90, y2: PAD + k * CELL, w: e ? 0.8 : 0.35, h: e ? 0.5 : 0.22, color: 'var(--color-ink)' })
  }
  return {
    space: svgEl.value,
    board: {
      rect: [0.5, 0.5, W - 1.6, H - 1.6] as [number, number, number, number],
      round: 0.6,
      thick: 6,
      grain: 'wood' as const,
      key: `shogi${props.flip}`,
      ridges,
      paint: (c: CanvasRenderingContext2D) => {
        c.fillStyle = BOARD_FILL
        c.fillRect(0, 0, W, H)
        c.strokeStyle = cssColor('var(--color-ink)')
        c.lineWidth = 0.35
        c.beginPath()
        for (let k = 0; k <= 9; k++) {
          c.moveTo(PAD + k * CELL, PAD)
          c.lineTo(PAD + k * CELL, PAD + 90)
          c.moveTo(PAD, PAD + k * CELL)
          c.lineTo(PAD + 90, PAD + k * CELL)
        }
        c.stroke()
        c.fillStyle = cssColor('var(--color-ink)')
        for (const [r, k] of STARS) {
          c.beginPath()
          c.arc(PAD + k * CELL, PAD + r * CELL, 0.8, 0, Math.PI * 2)
          c.fill()
        }
      },
    },
    pieces: pieces.value.map(({ p, i }) => ({
      id: `p${i}`,
      x: px(i),
      y: py(i),
      r: 4.4,
      from: i === lastTo.value && lm && lm.from >= 0 ? `p${lm.from}` : undefined,
      hit: i === lastTo.value,
      look: { k: 'koma' as const, text: nameOf(p), color: isPromoted(p) ? 'var(--color-red)' : 'var(--color-ink)', face: (up(p) ? 1 : -1) as 1 | -1, size: sizeOf(p) },
    })),
    last: lm ? [{ x: px(lm.to), y: py(lm.to), r: 3.4, from: lm.from >= 0 ? [[px(lm.from), py(lm.from)] as [number, number]] : undefined }] : [],
    marks,
  }
})
</script>

<template>
  <svg
    ref="svgEl"
    class="obj board"
    :class="{ interactive, draggable: !!canDrag }"
    :viewBox="`0 0 ${W} ${H}`"
    @click="onClick"
    @pointerdown="onDown"
    @pointermove="onMove"
    @pointerup="onUp"
    @pointercancel="onCancel"
    @pointerleave="!drag?.moving && emit('hover', -1)"
  >
    <rect x="1.7" y="2.1" :width="W - 1" :height="H - 1" fill="var(--color-ink)" />
    <rect x="0.5" y="0.5" :width="W - 1.6" :height="H - 1.6" :fill="BOARD_FILL" stroke="var(--color-ink)" stroke-width="0.9" />
    <g stroke="var(--color-ink)" stroke-width="0.35">
      <line v-for="k in 8" :key="`v${k}`" :x1="PAD + k * CELL" :x2="PAD + k * CELL" :y1="PAD" :y2="PAD + 90" />
      <line v-for="k in 8" :key="`h${k}`" :x1="PAD" :x2="PAD + 90" :y1="PAD + k * CELL" :y2="PAD + k * CELL" />
    </g>
    <rect :x="PAD" :y="PAD" width="90" height="90" fill="none" stroke="var(--color-ink)" stroke-width="0.8" />
    <circle v-for="[r, c] in STARS" :key="`s${r}${c}`" :cx="PAD + c * CELL" :cy="PAD + r * CELL" r="0.8" fill="var(--color-ink)" />

    <!-- 上一步：起點與終點淡淡標出 -->
    <template v-if="lastMove && !rewinding">
      <rect v-for="i in [lastMove.from, lastMove.to].filter((x) => x >= 0)" :key="`lm${i}`" :x="px(i) - 4.6" :y="py(i) - 4.6" width="9.2" height="9.2" class="last" />
    </template>
    <rect v-for="h in hints" :key="`h${h}`" :x="px(h) - 4.7" :y="py(h) - 4.7" width="9.4" height="9.4" class="hint" />
    <rect v-if="selected >= 0" :key="`sel${selected}`" :x="px(selected) - 4.8" :y="py(selected) - 4.8" width="9.6" height="9.6" class="sel" />
    <rect v-if="checkSq >= 0" :x="px(checkSq) - 4.6" :y="py(checkSq) - 4.6" width="9.2" height="9.2" class="check" />

    <!-- 棋子 -->
    <g v-for="{ p, i } in drawn" :key="pieceKey(i)" class="piece" :class="{ ...animClass(i), dragging: drag?.moving && drag.from === i }" :style="pieceTf(i)">
      <g :transform="`translate(${px(i)} ${py(i)})`">
        <g :transform="up(p) ? '' : 'rotate(180)'">
          <polygon :points="pent(sizeOf(p))" fill="var(--color-ink)" :transform="up(p) ? 'translate(0.5 0.6)' : 'translate(-0.5 -0.6)'" />
          <polygon :points="pent(sizeOf(p))" fill="#f1d49a" stroke="var(--color-ink)" stroke-width="0.45" stroke-linejoin="round" />
          <text y="2.3" class="nm" :style="{ fontSize: `${4.6 * sizeOf(p)}px` }" :fill="isPromoted(p) ? 'var(--color-red)' : 'var(--color-ink)'">{{ nameOf(p) }}</text>
        </g>
      </g>
    </g>

    <rect v-if="ghost >= 0" :key="`g${ghost}`" :x="px(ghost) - 3.6" :y="py(ghost) - 3.6" width="7.2" height="7.2" rx="1.5" class="ghost" />

    <!-- 能走的位置：空格是小圓點，能吃子是方框 -->
    <template v-for="t in targets" :key="`t${t}`">
      <rect v-if="board[t]" :x="px(t) - 4.7" :y="py(t) - 4.7" width="9.4" height="9.4" class="ring" />
      <circle v-else-if="t !== ghost" :cx="px(t)" :cy="py(t)" r="1.5" class="dot" />
    </template>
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
.board.draggable {
  touch-action: none;
}
.nm {
  font-weight: 900;
  text-anchor: middle;
  pointer-events: none;
}
.last {
  fill: rgb(255 74 28 / 0.16);
}
.sel {
  fill: none;
  stroke: var(--color-red);
  stroke-width: 0.8;
  transform-box: fill-box;
  transform-origin: center;
  animation:
    sel-in 280ms var(--ease-back) both,
    sel-breathe 1.4s ease-in-out 280ms infinite;
}
@keyframes sel-in {
  from {
    opacity: 0;
    transform: scale(1.45);
  }
}
@keyframes sel-breathe {
  50% {
    transform: scale(1.08);
  }
}
.check {
  fill: rgb(255 74 28 / 0.4);
  stroke: var(--color-red);
  stroke-width: 0.6;
  animation: pulse 1s ease-in-out infinite;
  transform-box: fill-box;
  transform-origin: center;
}
@keyframes pulse {
  50% {
    transform: scale(1.08);
  }
}
.hint {
  fill: rgb(255 194 26 / 0.55);
  stroke: var(--color-ink);
  stroke-width: 0.5;
  stroke-dasharray: 1.6 1.2;
}
.dot {
  fill: var(--color-ink);
  opacity: 0.45;
  pointer-events: none;
}
.ring {
  fill: none;
  stroke: var(--color-red);
  stroke-width: 0.7;
  pointer-events: none;
}
.piece {
  pointer-events: none;
}
.piece.revive {
  transform-box: fill-box;
  transform-origin: center;
  animation: revive 320ms var(--ease-back) 180ms both;
}
@keyframes revive {
  from {
    opacity: 0;
    transform: scale(0.4);
  }
}
.piece.dragging {
  animation: none;
}
.piece.dragging > g {
  transform: scale(1.15);
  transform-box: fill-box;
  transform-origin: center;
}
/* 剛走過來的棋子：從原位滑過來，落地壓扁一下 */
.piece.moved {
  transform-box: fill-box;
  transform-origin: center;
  animation: slide 360ms var(--ease-out) both;
}
@keyframes slide {
  0% {
    transform: translate(var(--dx), var(--dy)) scale(1.18);
  }
  80% {
    transform: translate(0, 0) scale(1.04);
  }
  90% {
    transform: translate(0, 0) scale(1.08, 0.94);
  }
  100% {
    transform: translate(0, 0) scale(1);
  }
}
/* 打入：從上面放大落下來、壓扁一下 */
.piece.dropped {
  transform-box: fill-box;
  transform-origin: center;
  animation: drop-in 380ms var(--ease-out) both;
}
@keyframes drop-in {
  0% {
    opacity: 0;
    transform: translate(-1.5px, -4px) scale(1.5);
  }
  70% {
    opacity: 1;
    transform: none;
  }
  85% {
    transform: scale(1.08, 0.92);
  }
  100% {
    transform: none;
  }
}
.ghost {
  fill: rgb(20 20 20 / 0.24);
  filter: blur(1.2px);
  pointer-events: none;
}
</style>

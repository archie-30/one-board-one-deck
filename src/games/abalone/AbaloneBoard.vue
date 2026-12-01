<script setup lang="ts">
// 角力棋棋盤：米白的六角形板子，61 個淺淺的凹洞，外面一圈溝（被推出去的彈珠滾到溝裡，排在自己那一側）。
// 彈珠：0 號黑、1 號白（黑框＋左上一點反光）。每顆彈珠有自己的編號，移動時滑過去、被推出去時滑進溝裡。
// 選起來的彈珠浮起來＋朱紅框；能走的方向在選起來的那組旁邊出現藍色箭頭，點箭頭（或點旁邊的格子）就走。
// 按住一顆自己的彈珠往某個方向拖放開＝往那個方向走（拖的是選起來的那組裡的一顆就整組走）。
// view＝自己的座位（在下面）；1 號整盤轉半圈。純畫面：點了什麼往外丟，規則由外面決定。
import { flatRect, toFlat } from '@/core/board3d'
import { cssColor, useScene3D } from '@/ui/three/useScene'
import { computed, ref } from 'vue'
import { CELLS, DIRS, MARBLES, ownerOf, QR } from '@/engine/abalone/rules'

const props = defineProps<{
  board: readonly number[]
  /** 每個人被推出去幾顆（溝裡放幾顆；沒給＝0） */
  lost?: readonly [number, number]
  /** 自己的座位（在下面） */
  view?: 0 | 1
  interactive?: boolean
  /** 選起來的格子 */
  selected?: readonly number[]
  /** 選起來的那組能往哪些方向走（引擎的方向） */
  dirs?: readonly number[]
  /** 上一步每顆彈珠 [編號, 從, 到]（到 -1＝被推出去） */
  last?: readonly [number, number, number][] | null
  /** 教學：要亮起來的格子 */
  hints?: readonly number[]
  /** 能不能拖這一格的彈珠 */
  canDrag?: ((c: number) => boolean) | null
}>()
const emit = defineEmits<{ pick: [c: number]; dir: [d: number]; swipe: [c: number, d: number] }>()

const D = 10
const H = (D * Math.sqrt(3)) / 2
const flip = computed(() => props.view === 1)
const qr = (c: number): [number, number] => (flip.value ? [-QR[c][0], -QR[c][1]] : QR[c])
const cx = (c: number) => (qr(c)[0] + qr(c)[1] / 2) * D
const cy = (c: number) => qr(c)[1] * H
/** 引擎的方向 → 畫面上的向量 */
const dv = (d: number): [number, number] => {
  const [dq, dr] = DIRS[flip.value ? (d + 3) % 6 : d]
  return [(dq + dr / 2) * D, dr * H]
}
const cells = Array.from({ length: CELLS }, (_, i) => i)
const MR = 4.2
/** 六角形的頂點（左右是尖的）：離中心 rr */
const hexPts = (rr: number): [number, number][] => Array.from({ length: 6 }, (_, k) => [Math.cos((k * Math.PI) / 3) * rr, Math.sin((k * Math.PI) / 3) * rr])
const pts = (rr: number) => hexPts(rr).map((p) => p.join(',')).join(' ')
/** 板子、溝、裡面的範圍 */
const OUT = 60
const GUT_OUT = 56
const GUT_IN = 47.2
/** 溝裡第 k 顆（被推出去的，排在那個人自己那一側：自己的在左下、對方的在右上） */
function tray(side: number, k: number): [number, number] {
  const r = (GUT_IN + GUT_OUT) / 2
  const A: [number, number] = [-r, 0]
  const B: [number, number] = [-r / 2, r * (Math.sqrt(3) / 2)]
  const t = 0.2 + k * 0.12
  const p: [number, number] = [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t]
  const mine = side === (props.view ?? 0)
  return mine ? p : [-p[0], -p[1]]
}
/** 每顆彈珠在哪（在棋盤上照格子；被推出去的在溝裡） */
const marbles = computed(() => {
  const at = new Map<number, number>()
  props.board.forEach((id, c) => id >= 0 && at.set(id, c))
  const out: { id: number; side: number; x: number; y: number; cell: number; off: boolean }[] = []
  for (let id = 0; id < MARBLES * 2; id++) {
    const c = at.get(id)
    if (c !== undefined) out.push({ id, side: ownerOf(id), x: cx(c), y: cy(c), cell: c, off: false })
  }
  // 溝裡：每個人被推出去幾顆就放幾顆；剛被推出去的排在最後（從格子滑進溝裡），其他照編號
  const justOff = new Set((props.last ?? []).filter(([, , to]) => to < 0).map(([id]) => id))
  for (const side of [0, 1]) {
    const n = props.lost?.[side] ?? 0
    if (!n) continue
    const missing = Array.from({ length: MARBLES }, (_, k) => side * MARBLES + k).filter((id) => !at.has(id))
    const fresh = missing.filter((id) => justOff.has(id))
    const ids = [...missing.filter((id) => !justOff.has(id)).slice(0, Math.max(0, n - fresh.length)), ...fresh].slice(0, n)
    ids.forEach((id, k) => {
      const [x, y] = tray(side, k)
      out.push({ id, side, x, y, cell: -1, off: true })
    })
  }
  return out
})
const sel = computed(() => new Set(props.selected ?? []))
const hset = computed(() => new Set(props.hints ?? []))
/** 上一步動過的彈珠 */
const moved = computed(() => new Set((props.last ?? []).map(([id]) => id)))
/** 選起來的那組的中心 */
const center = computed((): [number, number] | null => {
  const s = props.selected ?? []
  if (!s.length) return null
  return [s.reduce((a, c) => a + cx(c), 0) / s.length, s.reduce((a, c) => a + cy(c), 0) / s.length]
})
/** 方向箭頭：在那組中心往那個方向一格的地方 */
const arrows = computed(() => {
  const c = center.value
  if (!c) return []
  return (props.dirs ?? []).map((d) => {
    const [vx, vy] = dv(d)
    const n = (props.selected ?? []).length
    // 直推（沿著那組的方向）時箭頭放到最前面那顆的前面
    const k = n > 1 && lineAlong(d) ? (n + 1) / 2 : 0.95
    return { d, x: c[0] + vx * k, y: c[1] + vy * k, a: (Math.atan2(vy, vx) * 180) / Math.PI }
  })
})
/** 這個方向是不是沿著選起來那組的線 */
function lineAlong(d: number) {
  const s = props.selected ?? []
  if (s.length < 2) return false
  const [vx, vy] = dv(d)
  const ax = cx(s[1]) - cx(s[0])
  const ay = cy(s[1]) - cy(s[0])
  return Math.abs(ax * vy - ay * vx) < 1
}

// ── 3D 視角：木頭色的六角形板子，61 個凹洞、外圈一道溝；彈珠是會反光的圓珠 ──
const ballColor = (side: number) => (side === 0 ? 'var(--color-ink)' : 'var(--color-card)')
/** 3D 的上一步：走的那一方動過的彈珠（被推的不標） */
function lastShown3d() {
  const m = props.last ?? []
  if (!m.length) return []
  const mover = ownerOf(m[m.length - 1][0])
  return m.filter(([id, , to]) => to >= 0 && ownerOf(id) === mover).map(([, from, to]) => ({ x: cx(to), y: cy(to), r: MR, from: [[cx(from), cy(from)] as [number, number]] }))
}
useScene3D(() => ({
  space: root.value,
  board: {
    outline: hexPts(OUT),
    thick: 5,
    grain: 'wood' as const,
    key: String(flip.value),
    // 溝的兩邊微微凸起
    ridges: [GUT_IN, GUT_OUT].flatMap((rr) => {
      const p = hexPts(rr)
      return p.map((a, k) => {
        const b = p[(k + 1) % 6]
        return { x1: a[0], y1: a[1], x2: b[0], y2: b[1], w: 1, h: 0.8, color: 'var(--color-ink)' }
      })
    }),
    paint: (c: CanvasRenderingContext2D) => {
      c.fillStyle = cssColor('var(--color-card)')
      c.fillRect(-OUT - 2, -OUT - 2, OUT * 2 + 4, OUT * 2 + 4)
      const poly = (rr: number) => {
        c.beginPath()
        hexPts(rr).forEach(([x, y], k) => (k ? c.lineTo(x, y) : c.moveTo(x, y)))
        c.closePath()
      }
      c.fillStyle = '#e6d6b4'
      poly(GUT_OUT)
      c.fill()
      c.fillStyle = cssColor('var(--color-card)')
      poly(GUT_IN)
      c.fill()
      c.fillStyle = '#dccba6'
      for (const i of cells) {
        c.beginPath()
        c.arc(cx(i), cy(i), MR * 0.9, 0, Math.PI * 2)
        c.fill()
      }
    },
  },
  pieces: marbles.value.map((m) => ({
    id: `m${m.id}`,
    x: m.x,
    y: m.y,
    r: m.off ? 3.3 : MR,
    lift: sel.value.has(m.cell) || hset.value.has(m.cell) ? 0.5 : 0,
    look: { k: 'ball' as const, color: ballColor(m.side) },
  })),
  // 上一步：3D 一定看得到（走的那一方動過的彈珠頂上各一個黃色倒三角、起點地上一圈）
  last: lastShown3d(),
  marks: [
    // 選起來的彈珠地上一圈朱紅
    ...(props.selected ?? []).map((c) => ({ x: cx(c), y: cy(c), r: MR + 1, kind: 'ring' as const, color: 'var(--color-red)' })),
    // 能走的方向：大大的藍色箭頭浮在彈珠上面（墨黑外框、不會被彈珠擋住），點箭頭就走
    ...arrows.value.map((a) => ({ x: a.x, y: a.y, r: 4.8, kind: 'arrow' as const, angle: a.a, up: MR * 2.3, color: 'var(--color-blue)', outline: true, hit: true, pulse: true })),
    ...(props.hints ?? []).filter((c) => props.board[c] < 0).map((c) => ({ x: cx(c), y: cy(c), r: MR + 0.6, kind: 'fill' as const, color: 'var(--color-yellow)', alpha: 0.7, pulse: true })),
  ],
}))

// ── 拖曳：按住自己的彈珠往某個方向拖放開（移動 6px 以上才算拖，不然照樣是點） ──
const root = ref<SVGSVGElement>()
const drag = ref<{ cell: number; id: number; x0: number; y0: number; dx: number; dy: number; moved: boolean } | null>(null)
let swallow = false
const unit = () => {
  const r = root.value ? flatRect(root.value) : undefined
  return r && r.width ? (OUT * 2 + 2) / r.width : 1
}
function down(c: number, e: PointerEvent) {
  if (!props.interactive || !props.canDrag?.(c) || (e.pointerType === 'mouse' && e.button !== 0)) return
  const f = toFlat(e.clientX, e.clientY, root.value)
  drag.value = { cell: c, id: e.pointerId, x0: f.x, y0: f.y, dx: 0, dy: 0, moved: false }
}
function move(e: PointerEvent) {
  const d = drag.value
  if (!d || e.pointerId !== d.id) return
  const f = toFlat(e.clientX, e.clientY, root.value)
  const dx = f.x - d.x0
  const dy = f.y - d.y0
  if (!d.moved && Math.hypot(dx, dy) < 6) return
  if (!d.moved) root.value?.setPointerCapture(e.pointerId)
  const u = unit()
  drag.value = { ...d, dx: dx * u, dy: dy * u, moved: true }
}
function up(e: PointerEvent) {
  const d = drag.value
  if (!d || e.pointerId !== d.id) return
  drag.value = null
  if (!d.moved) return
  swallow = true
  window.setTimeout(() => (swallow = false), 0)
  if (Math.hypot(d.dx, d.dy) < D * 0.35) return
  // 拖的方向最接近哪一個
  let best = 0
  let bestDot = -Infinity
  for (let k = 0; k < 6; k++) {
    const [vx, vy] = dv(k)
    const dot = (vx * d.dx + vy * d.dy) / D
    if (dot > bestDot) {
      bestDot = dot
      best = k
    }
  }
  emit('swipe', d.cell, best)
}
/** 拖著的那顆（跟著手指走一點點，最多一格） */
function dragOffset(cell: number) {
  const d = drag.value
  if (!d?.moved || d.cell !== cell) return undefined
  const len = Math.hypot(d.dx, d.dy)
  const k = len > D ? D / len : 1
  return { x: d.dx * k, y: d.dy * k }
}
function pick(c: number) {
  if (props.interactive && !swallow) emit('pick', c)
}
function pickDir(d: number) {
  if (props.interactive && !swallow) emit('dir', d)
}
</script>

<template>
  <svg ref="root" :viewBox="`${-OUT - 1} ${-OUT * 0.88 - 1} ${OUT * 2 + 2} ${OUT * 1.76 + 2}`" class="ab" :class="{ live: interactive }" @pointermove="move" @pointerup="up" @pointercancel="drag = null">
    <!-- 板子（右下實心陰影）、溝、裡面 -->
    <polygon :points="pts(OUT)" transform="translate(1 1.3)" fill="var(--color-ink)" />
    <polygon :points="pts(OUT)" class="plate" />
    <polygon :points="pts(GUT_OUT)" class="gutter" />
    <polygon :points="pts(GUT_IN)" class="inner" />
    <!-- 凹洞 -->
    <circle v-for="c in cells" :key="`h${c}`" :cx="cx(c)" :cy="cy(c)" :r="MR * 0.9" class="hole" :class="{ hint: hset.has(c) && board[c] < 0 }" @click="pick(c)" />
    <!-- 彈珠 -->
    <g
      v-for="m in marbles"
      :key="m.id"
      class="mb"
      :class="{ off: m.off, sel: sel.has(m.cell), hint: hset.has(m.cell), dragging: !!dragOffset(m.cell) }"
      :style="{ transform: `translate(${m.x + (dragOffset(m.cell)?.x ?? 0)}px, ${m.y + (dragOffset(m.cell)?.y ?? 0)}px) scale(${m.off ? 0.78 : 1})` }"
      @click="m.cell >= 0 && pick(m.cell)"
      @pointerdown="m.cell >= 0 && down(m.cell, $event)"
    >
      <circle cx="0.7" cy="0.9" :r="MR" class="shadow" />
      <g class="body">
        <circle :r="MR" class="ball" :class="`s${m.side}`" />
        <circle cx="-1.4" cy="-1.5" r="1.1" class="shine" />
        <rect v-if="moved.has(m.id) && !m.off" x="-0.8" y="-0.8" width="1.6" height="1.6" class="lastmark" />
      </g>
    </g>
    <!-- 方向箭頭 -->
    <g v-for="a in arrows" :key="`a${a.d}`" class="arrow" :style="{ transform: `translate(${a.x}px, ${a.y}px) rotate(${a.a}deg)` }" @click.stop="pickDir(a.d)">
      <circle r="3.6" class="hit" />
      <path d="M -1.6 -2.1 L 2.2 0 L -1.6 2.1 Z" class="tri" />
    </g>
  </svg>
</template>

<style scoped>
.ab {
  display: block;
  width: 100%;
  height: 100%;
  overflow: visible;
}
.ab.live {
  touch-action: none;
}
.plate {
  fill: var(--color-card);
  stroke: var(--color-ink);
  stroke-width: 0.9;
}
.gutter {
  fill: #e6d6b4;
  stroke: var(--color-ink);
  stroke-width: 0.6;
}
.inner {
  fill: var(--color-card);
  stroke: var(--color-ink);
  stroke-width: 0.6;
}
.hole {
  fill: #dccba6;
  transition: fill 200ms;
}
.live .hole {
  cursor: pointer;
}
.hole.hint {
  fill: var(--color-yellow);
  animation: breathe 1.2s ease-in-out infinite;
}
.mb {
  transition: transform 340ms var(--ease-out);
}
.live .mb:not(.off) {
  cursor: pointer;
}
.mb.dragging {
  transition: none;
}
.mb.off {
  transition: transform 620ms var(--ease-out);
}
.shadow {
  fill: var(--color-ink);
  opacity: 0.35;
}
.body {
  transition: transform 220ms var(--ease-back);
}
.sel .body,
.hint .body {
  transform: translate(-0.6px, -1.2px);
}
.ball {
  stroke: var(--color-ink);
  stroke-width: 0.7;
}
.ball.s0 {
  fill: var(--color-ink);
}
.ball.s1 {
  fill: var(--color-card);
}
.sel .ball {
  stroke: var(--color-red);
  stroke-width: 1.2;
}
.hint .ball {
  stroke: var(--color-yellow);
  stroke-width: 1.3;
}
.shine {
  fill: #fff;
  opacity: 0.55;
  pointer-events: none;
}
.lastmark {
  fill: var(--color-yellow);
  pointer-events: none;
}
.arrow {
  cursor: pointer;
}
.arrow .hit {
  fill: color-mix(in srgb, var(--color-blue) 22%, transparent);
  stroke: var(--color-blue);
  stroke-width: 0.5;
  animation: breathe 1.3s ease-in-out infinite;
}
.arrow .tri {
  fill: var(--color-blue);
  pointer-events: none;
}
@keyframes breathe {
  50% {
    opacity: 0.55;
  }
}
@media (prefers-reduced-motion: reduce) {
  .mb,
  .mb.off,
  .body {
    transition: none;
  }
  .arrow .hit,
  .hole.hint {
    animation: none;
  }
}
</style>

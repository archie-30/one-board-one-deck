<script setup lang="ts">
// 步步為營棋盤：9 × 9 米白格子，格子之間留溝放牆（長兩格，顏色照放的人）。棋子：0 號朱紅、1 號鈷藍、2 號亮黃、3 號綠（四人）。
// 自己那一方永遠在下面（view：照自己的座位整盤轉 0／90／180／270 度）；每個人的終點那一排淡淡塗上那個人的顏色。
// 走棋：能走的格子出現圓點，點一下就走（棋子滑過去）。放牆模式：點格子之間的溝，出現牆的預覽；再點同一個地方（或按「放這裡」）才放下去。
// 純畫面：點了什麼往外丟，規則由外面決定。
import { flatCTM, toFlat } from '@/core/board3d'
import { cssColor, useScene3D } from '@/ui/three/useScene'
import { computed, ref } from 'vue'
import { cellAt, colOf, isGoal, N, rowOf, W, type Orient, type Side } from '@/engine/quoridor/rules'

const props = defineProps<{
  pawns: readonly number[]
  h: boolean[]
  v: boolean[]
  /** 每道牆是誰放的（-1／沒給＝亮黃） */
  hBy?: readonly number[]
  vBy?: readonly number[]
  /** 從誰的角度看（這個座位在下面）；沒給＝0 號 */
  view?: Side
  /** 能走的格子 */
  targets?: readonly number[]
  /** 放牆模式（點溝就預覽牆） */
  wallMode?: boolean
  /** 牆的預覽（ok = 放得下去） */
  preview?: { at: number; o: Orient; ok: boolean } | null
  interactive?: boolean
  /** 選好要走到哪、還沒確定：那一格畫一顆淡淡的棋子 */
  ghost?: { cell: number; side: number } | null
  /** 教學：要亮起來的格子、要亮起來的牆 */
  hints?: readonly number[]
  hintWall?: { at: number; o: Orient } | null
  /** 上一步（走棋：從哪格；放牆：哪一道） */
  last?: { type: 'move'; from: number; to: number } | { type: 'wall'; at: number; o: Orient } | null
}>()
const emit = defineEmits<{ pick: [cell: number]; wall: [at: number, o: Orient]; hover: [wall: { at: number; o: Orient } | null] }>()

const S = 10
const svg = ref<SVGSVGElement>()
/** 每個座位的顏色 */
const SIDE_COLORS = ['var(--color-red)', 'var(--color-blue)', 'var(--color-yellow)', 'var(--color-green)']
const colorOf = (side: number) => SIDE_COLORS[side] ?? 'var(--color-yellow)'
/** 整盤順時針轉幾個 90 度（自己的座位轉到下面：1 號在上面轉半圈、2 號在左邊逆轉 90 度＝順轉 3 次、3 號在右邊順轉 1 次） */
const quarter = computed(() => [0, 2, 3, 1][props.view ?? 0])
/** 格子順時針轉一次：(列, 行) → (行, 8 − 列) */
const rotCell = (i: number, q: number) => {
  let r = rowOf(i)
  let c = colOf(i)
  for (let k = 0; k < q; k++) [r, c] = [c, N - 1 - r]
  return cellAt(r, c)
}
/** 牆（交叉點）順時針轉一次：(r, c) → (c, 7 − r)，方向橫直互換 */
const rotWall = (at: number, o: Orient, q: number): { at: number; o: Orient } => {
  let r = Math.floor(at / W)
  let c = at % W
  let oo = o
  for (let k = 0; k < q; k++) {
    ;[r, c] = [c, W - 1 - r]
    oo = oo === 'h' ? 'v' : 'h'
  }
  return { at: r * W + c, o: oo }
}
/** 引擎的格子 → 畫面上的格子；畫面上的格子 → 引擎的 */
const cv = (i: number) => rotCell(i, quarter.value)
const ce = (i: number) => rotCell(i, (4 - quarter.value) % 4)
const cx = (i: number) => colOf(cv(i)) * S + S / 2
const cy = (i: number) => rowOf(cv(i)) * S + S / 2
const cells = Array.from({ length: N * N }, (_, i) => i)
/** 畫面上這一格是誰的終點（-1＝都不是；角落算先找到的那位） */
const goalOf = (i: number) => {
  const e = ce(i)
  for (let s = 0; s < props.pawns.length; s++) if (isGoal(s as Side, e)) return s
  return -1
}
const TONES = ['#ffd4c7', '#c9d0f5', '#fff1b8', '#c5ebd4']
/**
 * 四人時角落那格是兩個人的終點：沿對角線切一半，貼著上下邊的那一半塗那條橫的終點的顏色、貼著左右邊的那一半塗直的。
 * 回傳兩個三角形（畫面座標）；不是角落就 null
 */
function corner(i: number): { h: number; v: number; hp: [number, number][]; vp: [number, number][] } | null {
  const r = rowOf(i)
  const c = colOf(i)
  if ((r !== 0 && r !== N - 1) || (c !== 0 && c !== N - 1)) return null
  const e = ce(i)
  // 同一列旁邊那格也是終點＝這條終點是橫的
  const side = (dc: number) => ce(cellAt(r, c + dc))
  const near = c === 0 ? side(1) : side(-1)
  let h = -1
  let v = -1
  for (let s = 0; s < props.pawns.length; s++) {
    if (!isGoal(s as Side, e)) continue
    if (isGoal(s as Side, near)) h = s
    else v = s
  }
  if (h < 0 || v < 0) return null
  const x0 = c * S + 0.7
  const x1 = (c + 1) * S - 0.7
  const y0 = r * S + 0.7
  const y1 = (r + 1) * S - 0.7
  const yh = r === 0 ? y0 : y1
  const yo = r === 0 ? y1 : y0
  const xv = c === 0 ? x0 : x1
  const xo = c === 0 ? x1 : x0
  return { h, v, hp: [[x0, yh], [x1, yh], [xo, yo]], vp: [[xv, y0], [xv, y1], [xo, yo]] }
}
const corners = computed(() => {
  void quarter.value
  return cells.map((i) => ({ i, k: corner(i) })).filter((x) => x.k) as { i: number; k: NonNullable<ReturnType<typeof corner>> }[]
})

/** 一道牆在畫面上的矩形 */
function wallRect(at: number, eo: Orient) {
  const { at: d, o } = rotWall(at, eo, quarter.value)
  const r = Math.floor(d / W)
  const c = d % W
  if (o === 'h') return { x: c * S + 0.6, y: (r + 1) * S - 0.85, w: 2 * S - 1.2, h: 1.7 }
  return { x: (c + 1) * S - 0.85, y: r * S + 0.6, w: 1.7, h: 2 * S - 1.2 }
}
const walls = computed(() => {
  const out: { key: string; at: number; o: Orient; color: string }[] = []
  props.h.forEach((on, at) => on && out.push({ key: `h${at}`, at, o: 'h', color: colorOf(props.hBy?.[at] ?? -1) }))
  props.v.forEach((on, at) => on && out.push({ key: `v${at}`, at, o: 'v', color: colorOf(props.vBy?.[at] ?? -1) }))
  return out
})
// ── 3D 視角：鈷藍底板上一塊塊米白格子，牆是立起來的黃色長方塊，棋子是高高的圓柱＋圓頭 ──
function wallBar(at: number, o: Orient, id: string, color: string, extra: { ghost?: boolean; bad?: boolean } = {}) {
  const r = wallRect(at, o)
  const t = 1.7
  const ends = o === 'h' ? { x1: r.x + t / 2, y1: r.y + r.h / 2, x2: r.x + r.w - t / 2, y2: r.y + r.h / 2 } : { x1: r.x + r.w / 2, y1: r.y + t / 2, x2: r.x + r.w / 2, y2: r.y + r.h - t / 2 }
  return { id, ...ends, w: t, h: 4.2, color, ...extra }
}
/** 3D 的上一步：走棋＝棋子頂上；放牆＝牆的正中間上面 */
function lastShown3d() {
  const l = props.last
  if (!l) return []
  if (l.type === 'move') return [{ x: cx(l.to), y: cy(l.to), r: 3, from: [[cx(l.from), cy(l.from)] as [number, number]] }]
  const w = wallRect(l.at, l.o)
  return [{ x: w.x + w.w / 2, y: w.y + w.h / 2, r: 3, h: 4.2 }]
}
useScene3D(() => {
  const tone = (i: number) => {
    const g = goalOf(i)
    return g >= 0 ? TONES[g] : cssColor('var(--color-card)')
  }
  const marks = []
  if (props.last?.type === 'move') marks.push({ x: cx(props.last.from), y: cy(props.last.from), r: 4.3, w: S - 1.4, h: S - 1.4, kind: 'cell' as const, color: 'var(--color-yellow)', alpha: 0.4 })
  for (const h of props.hints ?? []) marks.push({ x: cx(h), y: cy(h), r: 4.3, w: S - 1.4, h: S - 1.4, kind: 'cell' as const, color: 'var(--color-yellow)', alpha: 0.6, pulse: true })
  for (const t of props.targets ?? []) marks.push({ x: cx(t), y: cy(t), r: 1.6, kind: 'dot' as const, color: 'var(--color-ink)', alpha: 0.55, pulse: true })
  const bars = walls.value.map((w) => wallBar(w.at, w.o, w.key, w.color))
  if (props.hintWall) bars.push(wallBar(props.hintWall.at, props.hintWall.o, 'hint', 'var(--color-yellow)', { ghost: true }))
  if (props.preview && !walls.value.some((w) => w.at === props.preview!.at && w.o === props.preview!.o)) bars.push(wallBar(props.preview.at, props.preview.o, 'pv', 'var(--color-yellow)', { ghost: true, bad: !props.preview.ok }))
  return {
    space: svg.value,
    board: {
      rect: [-1.2, -1.2, N * S + 2.4, N * S + 2.4] as [number, number, number, number],
      round: 0.8,
      thick: 5,
      side: 'var(--color-ink)',
      grain: 'paper' as const,
      key: `${quarter.value}/${props.pawns.length}`,
      // 格子凸起 0.9：棋子、能走的點、上一步的圈都放在格子上面
      floor: 0.9,
      // 一格一格凸起來的米白格子（牆就卡在格子之間的溝裡）
      ridges: cells.filter((i) => !corners.value.some((x) => x.i === i)).map((i) => ({ x1: colOf(i) * S + 0.7, y1: rowOf(i) * S + S / 2, x2: (colOf(i) + 1) * S - 0.7, y2: rowOf(i) * S + S / 2, w: S - 1.4, h: 0.9, color: tone(i) })),
      // 四人時的角落：兩個三角形各自凸起
      prisms: corners.value.flatMap(({ k }) => [
        { pts: k.hp, h: 0.9, color: TONES[k.h] },
        { pts: k.vp, h: 0.9, color: TONES[k.v] },
      ]),
      paint: (c: CanvasRenderingContext2D) => {
        c.fillStyle = cssColor('var(--color-blue)')
        c.fillRect(-2, -2, N * S + 4, N * S + 4)
        for (const i of cells) {
          c.fillStyle = tone(i)
          const x = colOf(i) * S + 0.7
          const y = rowOf(i) * S + 0.7
          c.beginPath()
          c.roundRect(x, y, S - 1.4, S - 1.4, 0.8)
          c.fill()
        }
        for (const { k } of corners.value) {
          for (const [pts, s] of [[k.hp, k.h], [k.vp, k.v]] as const) {
            c.fillStyle = TONES[s]
            c.beginPath()
            pts.forEach(([x, y], n) => (n ? c.lineTo(x, y) : c.moveTo(x, y)))
            c.fill()
          }
        }
      },
    },
    pieces: [
      ...props.pawns.map((p, side) => ({ id: `p${side}`, x: cx(p), y: cy(p), r: 3, look: { k: 'pawn' as const, color: colorOf(side) } })),
      ...(props.ghost ? [{ id: 'gh', x: cx(props.ghost.cell), y: cy(props.ghost.cell), r: 3, ghost: true, look: { k: 'pawn' as const, color: colorOf(props.ghost.side) } }] : []),
    ],
    bars,
    // 上一步：3D 一定看得到（走過去的棋子或剛放的牆頂上一個黃色倒三角）
    last: lastShown3d(),
    marks,
  }
})
const isLastWall = (at: number, o: Orient) => props.last?.type === 'wall' && props.last.at === at && props.last.o === o

/** 手指／滑鼠的位置 → 最近的那道牆（引擎的編號）；離溝太遠就不算 */
function wallAtPoint(e: PointerEvent | MouseEvent): { at: number; o: Orient } | null {
  const el = svg.value
  const m = el ? flatCTM(el) : null
  if (!el || !m) return null
  // 3D 視角時先換回棋盤平放時的位置
  const f = toFlat(e.clientX, e.clientY, el)
  const p = new DOMPoint(f.x, f.y).matrixTransform(m.inverse())
  const x = p.x / S
  const y = p.y / S
  if (x < 0 || y < 0 || x > N || y > N) return null
  const gy = Math.round(y)
  const gx = Math.round(x)
  const dy = gy >= 1 && gy <= W ? Math.abs(y - gy) : 9
  const dx = gx >= 1 && gx <= W ? Math.abs(x - gx) : 9
  if (Math.min(dx, dy) > 0.42) return null
  const clamp = (n: number) => Math.max(0, Math.min(W - 1, n))
  let d: number
  let o: Orient
  if (dy <= dx) {
    o = 'h'
    d = (gy - 1) * W + clamp(Math.round(x) - 1)
  } else {
    o = 'v'
    d = clamp(Math.round(y) - 1) * W + (gx - 1)
  }
  // 畫面上的牆 → 引擎的牆（轉回去）
  return rotWall(d, o, (4 - quarter.value) % 4)
}
function onClick(e: MouseEvent) {
  if (!props.interactive || !props.wallMode) return
  const w = wallAtPoint(e)
  if (w) emit('wall', w.at, w.o)
}
function onMove(e: PointerEvent) {
  if (e.pointerType !== 'mouse' || !props.interactive || !props.wallMode) return
  emit('hover', wallAtPoint(e))
}
function pickCell(i: number) {
  if (props.interactive && !props.wallMode) emit('pick', i)
}
</script>

<template>
  <svg ref="svg" :viewBox="`-1.2 -1.2 ${N * S + 2.4} ${N * S + 2.4}`" class="obj qb" :class="{ live: interactive, walling: interactive && wallMode }" @click="onClick" @pointermove="onMove" @pointerleave="emit('hover', null)">
    <rect :x="-1.2 + 0.9" :y="-1.2 + 1.1" :width="N * S + 2.4" :height="N * S + 2.4" fill="var(--color-ink)" />
    <rect x="-1.2" y="-1.2" :width="N * S + 2.4" :height="N * S + 2.4" fill="var(--color-blue)" stroke="var(--color-ink)" stroke-width="1" />
    <!-- 格子 -->
    <rect
      v-for="i in cells"
      :key="i"
      :x="colOf(i) * S + 0.7"
      :y="rowOf(i) * S + 0.7"
      :width="S - 1.4"
      :height="S - 1.4"
      rx="0.8"
      class="cell"
      :class="{
        [`g${goalOf(i)}`]: goalOf(i) >= 0,
        hint: hints?.includes(ce(i)),
        from: last?.type === 'move' && cv(last.from) === i,
      }"
      @click="pickCell(ce(i))"
    />
    <!-- 四人時角落那格：沿對角線切一半（兩個人的終點） -->
    <g v-for="{ i, k } in corners" :key="`k${i}`" class="split">
      <polygon :points="k.hp.map((p) => p.join(',')).join(' ')" :class="`g${k.h}`" />
      <polygon :points="k.vp.map((p) => p.join(',')).join(' ')" :class="`g${k.v}`" />
    </g>
    <!-- 牆 -->
    <TransitionGroup name="wall" tag="g">
      <!-- 牆外面墊一圈米白：藍色的牆放在鈷藍的溝裡也看得清楚 -->
      <g v-for="w in walls" :key="w.key" class="wall" :class="{ fresh: isLastWall(w.at, w.o) }">
        <rect v-bind="{ x: wallRect(w.at, w.o).x - 0.55, y: wallRect(w.at, w.o).y - 0.55, width: wallRect(w.at, w.o).w + 1.1, height: wallRect(w.at, w.o).h + 1.1 }" rx="0.9" class="halo" />
        <rect v-bind="{ x: wallRect(w.at, w.o).x, y: wallRect(w.at, w.o).y, width: wallRect(w.at, w.o).w, height: wallRect(w.at, w.o).h }" rx="0.5" class="body" :style="{ fill: w.color }" />
      </g>
    </TransitionGroup>
    <!-- 教學要放的牆 -->
    <rect v-if="hintWall" v-bind="{ x: wallRect(hintWall.at, hintWall.o).x, y: wallRect(hintWall.at, hintWall.o).y, width: wallRect(hintWall.at, hintWall.o).w, height: wallRect(hintWall.at, hintWall.o).h }" rx="0.5" class="wall-hint" />
    <!-- 牆的預覽 -->
    <rect
      v-if="preview"
      v-bind="{ x: wallRect(preview.at, preview.o).x, y: wallRect(preview.at, preview.o).y, width: wallRect(preview.at, preview.o).w, height: wallRect(preview.at, preview.o).h }"
      rx="0.5"
      class="wall-pv"
      :class="{ bad: !preview.ok }"
    />
    <!-- 選好要走到的那一格：淡淡的棋子（再點一次才走） -->
    <g v-if="ghost" class="ghost" :style="{ transform: `translate(${cx(ghost.cell)}px, ${cy(ghost.cell)}px)` }">
      <circle r="3.2" :style="{ fill: colorOf(ghost.side) }" stroke="var(--color-ink)" stroke-width="0.8" />
    </g>
    <!-- 能走的格子 -->
    <circle v-for="t in targets ?? []" :key="`t${t}`" :cx="cx(t)" :cy="cy(t)" r="1.6" class="dot" @click.stop="pickCell(t)" />
    <!-- 棋子 -->
    <g v-for="(p, side) in pawns" :key="`p${side}`" class="pawn" :style="{ transform: `translate(${cx(p)}px, ${cy(p)}px)` }">
      <circle cx="0.5" cy="0.7" r="3.2" fill="var(--color-ink)" />
      <circle r="3.2" :style="{ fill: colorOf(side) }" stroke="var(--color-ink)" stroke-width="0.8" />
      <circle cx="-1" cy="-1.1" r="0.8" fill="var(--color-card)" opacity="0.7" />
    </g>
  </svg>
</template>

<style scoped>
.qb {
  display: block;
  width: 100%;
  height: 100%;
  overflow: visible;
}
.qb.live {
  /* 手指在棋盤上的動作都交給遊戲（放牆要點溝） */
  touch-action: none;
}
.cell {
  fill: var(--color-card);
}
.live:not(.walling) .cell {
  cursor: pointer;
}
.walling {
  cursor: crosshair;
}
/* 終點那一列：塗上要走到那裡的人的顏色（先手朱紅、後手鈷藍） */
.split {
  pointer-events: none;
}
.split polygon {
  stroke: none;
}
.split .g0 {
  fill: color-mix(in srgb, var(--color-card) 80%, var(--color-red));
}
.split .g1 {
  fill: color-mix(in srgb, var(--color-card) 80%, var(--color-blue));
}
.split .g2 {
  fill: color-mix(in srgb, var(--color-card) 72%, var(--color-yellow));
}
.split .g3 {
  fill: color-mix(in srgb, var(--color-card) 80%, var(--color-green));
}
.cell.g0 {
  fill: color-mix(in srgb, var(--color-card) 80%, var(--color-red));
}
.cell.g1 {
  fill: color-mix(in srgb, var(--color-card) 80%, var(--color-blue));
}
.cell.g2 {
  fill: color-mix(in srgb, var(--color-card) 72%, var(--color-yellow));
}
.cell.g3 {
  fill: color-mix(in srgb, var(--color-card) 80%, var(--color-green));
}
.cell.from {
  fill: color-mix(in srgb, var(--color-card) 70%, var(--color-yellow));
}
.cell.hint {
  fill: color-mix(in srgb, var(--color-card) 45%, var(--color-yellow));
  animation: breathe 1.6s ease-in-out infinite;
}
.wall {
  transform-box: fill-box;
  transform-origin: center;
}
.wall .halo {
  fill: var(--color-card);
}
.wall .body {
  fill: var(--color-yellow);
  stroke: var(--color-ink);
  stroke-width: 0.5;
}
.wall.fresh {
  animation: drop 360ms var(--ease-back) both;
}
@keyframes drop {
  from {
    transform: scale(1.35);
    opacity: 0;
  }
}
.wall-leave-active {
  transition:
    transform 260ms var(--ease-out),
    opacity 260ms;
}
.wall-leave-to {
  transform: scale(1.3);
  opacity: 0;
}
.wall-pv {
  fill: rgb(255 210 0 / 0.55);
  stroke: var(--color-ink);
  stroke-width: 0.35;
  stroke-dasharray: 1 0.6;
  pointer-events: none;
}
.wall-pv.bad {
  fill: rgb(230 60 40 / 0.4);
}
.wall-hint {
  fill: rgb(255 210 0 / 0.5);
  stroke: var(--color-ink);
  stroke-width: 0.35;
  pointer-events: none;
  animation: breathe 1.6s ease-in-out infinite;
  transform-box: fill-box;
  transform-origin: center;
}
.dot {
  fill: var(--color-yellow);
  stroke: var(--color-ink);
  stroke-width: 0.4;
  cursor: pointer;
}
.ghost {
  opacity: 0.45;
  pointer-events: none;
  animation: breathe 1.6s ease-in-out infinite;
}
.pawn {
  pointer-events: none;
  transition: transform 300ms var(--ease-out);
}
.p0 {
  fill: var(--color-red);
}
.p1 {
  fill: var(--color-blue);
}
@keyframes breathe {
  50% {
    opacity: 0.6;
  }
}
@media (prefers-reduced-motion: reduce) {
  .pawn {
    transition: none;
  }
  .wall.fresh,
  .cell.hint,
  .wall-hint {
    animation: none;
  }
}
</style>

<script setup lang="ts">
// 軍棋棋盤（橫放）：自己的陣地在左、對方在右；中間一條山界，只有上、中、下三條鐵路接過去。
// 鐵路是粗黑線上一段段米白（像鐵軌），公路是細線；兵站是小方框、行營是圓圈、大本營是雙框。
// 子是方塊：先手朱紅、後手鈷藍，上面一個字（司、軍、師…）；看不到的子只有底色＋一顆小星星。
// 純畫面：點了哪一點往外丟，規則由外面決定。
import { flatRect, toFlat } from '@/core/board3d'
import { cssColor, useScene3D } from '@/ui/three/useScene'
import { computed, ref } from 'vue'
import { S } from '@/data/strings'
import { CAMPS, CELLS, colOf, HQS, RAIL, RAIL_ADJ, ROAD_ADJ, rowOf, UNKNOWN } from '@/engine/junqi/rules'

export interface JunqiFx {
  /** 每一步換一個，動畫才會重播 */
  key: number
  from: number
  to: number
  out: 'move' | 'win' | 'lose' | 'tie'
  /** 攻方、守方長什麼樣子（陣亡的要畫一個淡掉的影子） */
  att: { side: number; rank: number }
  def: { side: number; rank: number } | null
}

const props = defineProps<{
  /** 每一點上的子（-1＝空） */
  board: readonly number[]
  /** 每顆子是什麼（-1＝看不到） */
  rank: readonly number[]
  /** 自己是 1 號（整盤轉過來，讓自己在左邊） */
  flip?: boolean
  interactive?: boolean
  selected?: number
  targets?: readonly number[]
  /** 上一步（動畫） */
  fx?: JunqiFx | null
  /** 教學、佈陣：要亮起來的點 */
  hints?: readonly number[]
  /** 佈陣中：只有自己這半邊能點，對方那半邊淡一點 */
  deploying?: boolean
  /** 佈陣時兩顆子互換（兩顆各自滑到對方的位置） */
  swap?: { a: number; b: number; key: number } | null
  /** 這一點的子能不能拖（沒給就不能拖） */
  canDrag?: ((at: number) => boolean) | null
}>()
const emit = defineEmits<{ pick: [at: number]; grab: [at: number]; drop: [from: number, to: number] }>()
const T = S.junqi
const NAMES = T.short

/** 畫面上第幾欄（左到右 0～11）、第幾列（上到下 0～4） */
const gx = (at: number) => (props.flip ? rowOf(at) : 11 - rowOf(at))
const gy = (at: number) => (props.flip ? 4 - colOf(at) : colOf(at))
const STEP = 10
const GAP = 6
const M = 7
const x = (at: number) => M + gx(at) * STEP + (gx(at) >= 6 ? GAP : 0)
const y = (at: number) => M + gy(at) * STEP
const W = M * 2 + 11 * STEP + GAP
const H = M * 2 + 4 * STEP
const TW = 8.4
const TH = 6.8
/** 子的黑色陰影往右下偏多少（框要把子＋陰影一起框起來，看起來才正） */
const SX = 0.6
const SY = 0.7
/** 框住一顆子（含陰影）的框：往外留 pad */
const frame = (at: number, pad: number) => ({ x: x(at) - TW / 2 - pad, y: y(at) - TH / 2 - pad, width: TW + SX + pad * 2, height: TH + SY + pad * 2 })

const all = Array.from({ length: CELLS }, (_, i) => i)
const sideOf = (id: number) => (id < 25 ? 0 : 1)
/** 線：鐵路（兩點都在鐵路上而且鐵路相連）、公路 */
const rails: [number, number][] = []
const roads: [number, number][] = []
for (let a = 0; a < CELLS; a++) {
  for (const b of RAIL_ADJ[a]) if (a < b) rails.push([a, b])
  for (const b of ROAD_ADJ[a]) if (a < b && !RAIL_ADJ[a].includes(b)) roads.push([a, b])
}
/** 我這半邊（佈陣時亮的那一半）：畫面左半 */
const leftHalf = (at: number) => gx(at) < 6
const tset = computed(() => new Set(props.targets ?? []))
const hset = computed(() => new Set(props.hints ?? []))
/** 剛拖完放開的地方：落到那一點的子從放開的地方滑過去（不先跳回原位） */
let landing: { to: number; px: number; py: number; t: number } | null = null
/** 走過來（或互換）的子：從原位（拖的話從放開的地方）滑過來 */
const slide = (at: number) => {
  let from: [number, number] | null = null
  const f = props.fx
  if (f && f.to === at && f.out !== 'lose' && f.out !== 'tie') from = [x(f.from), y(f.from)]
  const sw = props.swap
  if (sw && (at === sw.a || at === sw.b)) {
    const o = at === sw.a ? sw.b : sw.a
    from = [x(o), y(o)]
  }
  if (!from) return undefined
  if (landing && landing.to === at && Date.now() - landing.t < 900) from = [landing.px, landing.py]
  return { '--dx': `${from[0] - x(at)}px`, '--dy': `${from[1] - y(at)}px` }
}
/** 子的 key：換了位置、互換時換一個，動畫才會重播 */
const pieceKey = (at: number) => `s${at}-${props.board[at]}-${props.fx && props.fx.to === at ? props.fx.key : 0}-${props.swap && (at === props.swap.a || at === props.swap.b) ? props.swap.key : 0}`
const fxFrom = computed(() => (props.fx ? { '--dx': `${x(props.fx.from) - x(props.fx.to)}px`, '--dy': `${y(props.fx.from) - y(props.fx.to)}px` } : undefined))

// ── 3D 視角：板子上畫鐵路、公路、行營、大本營，中間山界；子是有厚度的方塊（頂面寫字，看不到的是一顆星） ──
useScene3D(() => {
  const marks = []
  const cellMark = (at: number, color: string, alpha: number, pulse = false) => ({ x: x(at), y: y(at), r: TW / 2, w: TW + 2, h: TH + 2, kind: 'cell' as const, color, alpha, pulse })
  for (const at of props.hints ?? []) marks.push(cellMark(at, 'var(--color-yellow)', 0.7, true))
  if (props.selected !== undefined && props.selected >= 0) marks.push(cellMark(props.selected, 'var(--color-yellow)', 0.85, true))
  for (const at of props.targets ?? []) marks.push(props.board[at] >= 0 ? cellMark(at, 'var(--color-yellow)', 0.6, true) : { x: x(at), y: y(at), r: 1.7, kind: 'dot' as const, color: 'var(--color-blue)', alpha: 0.6, pulse: true })
  return {
    space: root.value,
    board: {
      rect: [0, 0, W, H] as [number, number, number, number],
      round: 0.8,
      thick: 4,
      grain: 'paper' as const,
      key: String(props.flip),
      ridges: [
        ...rails.map(([a, b]) => ({ x1: x(a), y1: y(a), x2: x(b), y2: y(b), w: 1.5, h: 0.5, color: 'var(--color-ink)' })),
        ...roads.map(([a, b]) => ({ x1: x(a), y1: y(a), x2: x(b), y2: y(b), w: 0.35, h: 0.2, color: 'var(--color-ink)' })),
      ],
      paint: (c: CanvasRenderingContext2D) => {
        const ink = cssColor('var(--color-ink)')
        const card = cssColor('var(--color-card)')
        c.fillStyle = card
        c.fillRect(-1, -1, W + 2, H + 2)
        c.fillStyle = '#fbe9b3'
        c.fillRect(M + 5 * STEP + 1.2, 0.3, STEP + GAP - 2.4, H - 0.6)
        c.fillStyle = 'rgba(20,20,20,0.22)'
        for (const r of [1, 3]) {
          const bx = M + 5.5 * STEP + GAP / 2 - 3.6
          const by = M + r * STEP + 2.2
          c.beginPath()
          c.moveTo(bx, by)
          c.lineTo(bx + 2.3, by - 4)
          c.lineTo(bx + 3.6, by - 2)
          c.lineTo(bx + 4.7, by - 3.6)
          c.lineTo(bx + 7.2, by)
          c.closePath()
          c.fill()
        }
        c.strokeStyle = ink
        c.globalAlpha = 0.55
        c.lineWidth = 0.35
        c.beginPath()
        for (const [a, b] of roads) {
          c.moveTo(x(a), y(a))
          c.lineTo(x(b), y(b))
        }
        c.stroke()
        c.globalAlpha = 1
        c.lineWidth = 1.5
        c.lineCap = 'square'
        c.beginPath()
        for (const [a, b] of rails) {
          c.moveTo(x(a), y(a))
          c.lineTo(x(b), y(b))
        }
        c.stroke()
        c.strokeStyle = card
        c.lineWidth = 0.55
        c.setLineDash([1.4, 1.4])
        c.stroke()
        c.setLineDash([])
        c.lineCap = 'butt'
        for (const at of all) {
          c.strokeStyle = ink
          if (CAMPS.has(at)) {
            c.fillStyle = '#fbe0a0'
            c.lineWidth = 0.45
            c.beginPath()
            c.arc(x(at), y(at), 4.1, 0, Math.PI * 2)
            c.fill()
            c.stroke()
          } else if (HQS.has(at)) {
            c.fillStyle = card
            c.lineWidth = 0.5
            c.beginPath()
            c.roundRect(x(at) - 5, y(at) - 4.2, 10, 8.4, 1.6)
            c.fill()
            c.stroke()
            c.fillStyle = '#ece8df'
            c.lineWidth = 0.3
            c.beginPath()
            c.roundRect(x(at) - 3.9, y(at) - 3.1, 7.8, 6.2, 1)
            c.fill()
            c.stroke()
          } else {
            c.fillStyle = card
            c.lineWidth = 0.4
            c.beginPath()
            c.roundRect(x(at) - 3.4, y(at) - 2.6, 6.8, 5.2, 0.8)
            c.fill()
            c.stroke()
          }
        }
      },
    },
    pieces: all
      .filter((at) => props.board[at] >= 0)
      .map((at) => {
        const id = props.board[at]
        const rk = props.rank[id]
        return {
          id: `j${id}`,
          x: x(at),
          y: y(at),
          r: TW / 2,
          ghost: props.deploying && !leftHalf(at) ? false : undefined,
          look: { k: 'tile' as const, color: sideOf(id) === 0 ? 'var(--color-red)' : 'var(--color-blue)', text: rk !== UNKNOWN ? NAMES[rk] : undefined, star: rk === UNKNOWN, w: 2, d: (TH / TW) * 2 },
        }
      }),
    marks,
  }
})

function pick(at: number) {
  if (props.interactive && !swallow) emit('pick', at)
}

// ── 拖曳：按住自己的子拖到要去的地方放開（移動 6px 以上才算拖，不然照樣是點） ──
const root = ref<SVGSVGElement>()
const drag = ref<{ from: number; id: number; x0: number; y0: number; dx: number; dy: number; moved: boolean } | null>(null)
/** 剛拖完放開：吃掉接著來的那一下 click */
let swallow = false
/** 螢幕上的 1px 是棋盤上的幾個單位 */
const unit = () => {
  const r = (root.value ? flatRect(root.value) : undefined)
  return r && r.width ? W / r.width : 1
}
function down(at: number, e: PointerEvent) {
  if (!props.interactive || !props.canDrag?.(at) || (e.pointerType === 'mouse' && e.button !== 0)) return
  // 3D 視角時用棋盤平放時的位置算
  const f0 = toFlat(e.clientX, e.clientY, root.value)
  drag.value = { from: at, id: e.pointerId, x0: f0.x, y0: f0.y, dx: 0, dy: 0, moved: false }
}
function move(e: PointerEvent) {
  const d = drag.value
  if (!d || e.pointerId !== d.id) return
  const f = toFlat(e.clientX, e.clientY, root.value)
  const dx = f.x - d.x0
  const dy = f.y - d.y0
  if (!d.moved && Math.hypot(dx, dy) < 6) return
  if (!d.moved) {
    root.value?.setPointerCapture(e.pointerId)
    emit('grab', d.from)
  }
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
  // 放開的地方最近的那一點（太遠就不算）
  const px = x(d.from) + d.dx
  const py = y(d.from) + d.dy
  let best = -1
  let bestD = STEP * 0.6
  for (const at of all) {
    const dist = Math.hypot(x(at) - px, y(at) - py)
    if (dist < bestD) {
      bestD = dist
      best = at
    }
  }
  if (best >= 0 && best !== d.from) {
    landing = { to: best, px, py, t: Date.now() }
    emit('drop', d.from, best)
  }
}
/** 拖著的那顆子 */
const dragged = computed(() => (drag.value?.moved ? drag.value : null))
</script>

<template>
  <svg ref="root" :viewBox="`0 0 ${W} ${H}`" class="jb" :class="{ live: interactive, dragok: interactive && !!canDrag, deploying }" @pointermove="move" @pointerup="up" @pointercancel="drag = null">
    <rect x="0.9" y="1.1" :width="W" :height="H" fill="var(--color-ink)" />
    <rect x="0" y="0" :width="W" :height="H" fill="var(--color-card)" stroke="var(--color-ink)" stroke-width="0.6" />
    <!-- 中間的山界 -->
    <rect :x="M + 5 * STEP + 1.2" y="0.3" :width="STEP + GAP - 2.4" :height="H - 0.6" class="front" />
    <g v-for="r in [1, 3]" :key="`mt${r}`" class="mt">
      <path :d="`M ${M + 5.5 * STEP + GAP / 2 - 3.6} ${M + r * STEP + 2.2} l 2.3 -4 l 1.3 2 l 1.1 -1.6 l 2.5 3.6 z`" />
    </g>
    <!-- 公路 -->
    <line v-for="([a, b], k) in roads" :key="`r${k}`" :x1="x(a)" :y1="y(a)" :x2="x(b)" :y2="y(b)" class="road" />
    <!-- 鐵路 -->
    <line v-for="([a, b], k) in rails" :key="`rl${k}`" :x1="x(a)" :y1="y(a)" :x2="x(b)" :y2="y(b)" class="rail" />
    <line v-for="([a, b], k) in rails" :key="`rt${k}`" :x1="x(a)" :y1="y(a)" :x2="x(b)" :y2="y(b)" class="tie" />
    <!-- 點：兵站、行營、大本營 -->
    <template v-for="at in all" :key="`p${at}`">
      <circle v-if="CAMPS.has(at)" :cx="x(at)" :cy="y(at)" r="4.1" class="camp" />
      <g v-else-if="HQS.has(at)">
        <rect :x="x(at) - 5" :y="y(at) - 4.2" width="10" height="8.4" rx="1.6" class="hq" />
        <rect :x="x(at) - 3.9" :y="y(at) - 3.1" width="7.8" height="6.2" rx="1" class="hq2" />
      </g>
      <rect v-else :x="x(at) - 3.4" :y="y(at) - 2.6" width="6.8" height="5.2" rx="0.8" class="post" :class="{ onrail: RAIL.has(at) }" />
    </template>
    <!-- 教學、佈陣提示 -->
    <rect v-for="at in hints ?? []" :key="`h${at}`" v-bind="frame(at, 1)" rx="1.6" class="hint" :class="{ dim: hset.size === 0 }" />
    <!-- 陣亡的影子 -->
    <template v-if="fx && fx.out !== 'move' && fx.out !== 'win'">
      <g :key="`ga${fx.key}`" class="ghost att" :style="fxFrom">
        <rect :x="x(fx.to) - TW / 2" :y="y(fx.to) - TH / 2" :width="TW" :height="TH" rx="1.2" class="tile" :class="`s${fx.att.side}`" />
        <text v-if="fx.att.rank !== UNKNOWN" :x="x(fx.to)" :y="y(fx.to) + 0.2" class="ch">{{ NAMES[fx.att.rank] }}</text>
      </g>
    </template>
    <template v-if="fx && fx.def && (fx.out === 'win' || fx.out === 'tie')">
      <g :key="`gd${fx.key}`" class="ghost def">
        <rect :x="x(fx.to) - TW / 2" :y="y(fx.to) - TH / 2" :width="TW" :height="TH" rx="1.2" class="tile" :class="`s${fx.def.side}`" />
        <text v-if="fx.def.rank !== UNKNOWN" :x="x(fx.to)" :y="y(fx.to) + 0.2" class="ch">{{ NAMES[fx.def.rank] }}</text>
        <path v-else :d="`M ${x(fx.to)} ${y(fx.to) - 1.6} l 0.5 1.1 1.2 0.1 -0.9 0.8 0.3 1.2 -1.1 -0.6 -1.1 0.6 0.3 -1.2 -0.9 -0.8 1.2 -0.1 z`" class="star" />
      </g>
    </template>
    <!-- 子 -->
    <template v-for="at in all" :key="pieceKey(at)">
      <g v-if="board[at] >= 0" class="pc" :class="{ slide: !!slide(at), sel: selected === at, away: deploying && !leftHalf(at), lifted: dragged?.from === at }" :style="slide(at)">
        <rect :x="x(at) - TW / 2 + 0.6" :y="y(at) - TH / 2 + 0.7" :width="TW" :height="TH" rx="1.2" fill="var(--color-ink)" />
        <rect :x="x(at) - TW / 2" :y="y(at) - TH / 2" :width="TW" :height="TH" rx="1.2" class="tile" :class="`s${sideOf(board[at])}`" />
        <text v-if="rank[board[at]] !== UNKNOWN" :x="x(at)" :y="y(at) + 0.2" class="ch">{{ NAMES[rank[board[at]]] }}</text>
        <path v-else :d="`M ${x(at)} ${y(at) - 1.6} l 0.5 1.1 1.2 0.1 -0.9 0.8 0.3 1.2 -1.1 -0.6 -1.1 0.6 0.3 -1.2 -0.9 -0.8 1.2 -0.1 z`" class="star" />
        <rect v-if="selected === at" v-bind="frame(at, 1)" rx="1.8" class="selring" />
      </g>
    </template>
    <!-- 碰子的火花 -->
    <g v-if="fx && fx.out !== 'move'" :key="`b${fx.key}`" class="burst" :style="{ transformOrigin: `${x(fx.to)}px ${y(fx.to)}px` }">
      <path :d="`M ${x(fx.to)} ${y(fx.to) - 6} l 1.4 3.6 3.8 -1 -2.4 3 3.2 2.2 -3.8 0.4 0.2 3.8 -2.4 -3 -2.4 3 0.2 -3.8 -3.8 -0.4 3.2 -2.2 -2.4 -3 3.8 1 z`" />
    </g>
    <!-- 能走到的點 -->
    <template v-for="at in targets ?? []" :key="`t${at}`">
      <rect v-if="board[at] >= 0" v-bind="frame(at, 1.1)" rx="1.8" class="tgt hit" />
      <circle v-else :cx="x(at)" :cy="y(at)" r="1.7" class="tgt" />
    </template>
    <!-- 點擊範圍 -->
    <template v-if="interactive">
      <rect v-for="at in all" :key="`c${at}`" :x="x(at) - STEP / 2" :y="y(at) - STEP / 2" :width="STEP" :height="STEP" class="hitbox" :class="{ on: tset.has(at) }" @click="pick(at)" @pointerdown="(e) => down(at, e)" />
    </template>
    <!-- 拖著的子：跟著手指、稍微放大、浮在最上面 -->
    <g v-if="dragged && board[dragged.from] >= 0" class="pc floating" :style="{ transform: `translate(${dragged.dx}px, ${dragged.dy}px)` }">
      <g :style="{ transformOrigin: `${x(dragged.from)}px ${y(dragged.from)}px`, transform: 'scale(1.18)' }">
        <rect :x="x(dragged.from) - TW / 2 + 0.6" :y="y(dragged.from) - TH / 2 + 0.7" :width="TW" :height="TH" rx="1.2" fill="var(--color-ink)" />
        <rect :x="x(dragged.from) - TW / 2" :y="y(dragged.from) - TH / 2" :width="TW" :height="TH" rx="1.2" class="tile" :class="`s${sideOf(board[dragged.from])}`" />
        <text v-if="rank[board[dragged.from]] !== UNKNOWN" :x="x(dragged.from)" :y="y(dragged.from) + 0.2" class="ch">{{ NAMES[rank[board[dragged.from]]] }}</text>
      </g>
    </g>
  </svg>
</template>

<style scoped>
.jb {
  display: block;
  width: 100%;
  height: 100%;
  overflow: visible;
}
.jb.live {
  touch-action: manipulation;
}
/* 能拖的時候：手指在棋盤上的動作都交給遊戲（手機上 SVG 裡的元素不吃 touch-action，要放在整個 svg 上） */
.jb.dragok {
  touch-action: none;
}
/* 拖起來的子：原位留一個淡淡的影子 */
.pc.lifted {
  opacity: 0.3;
}
.pc.floating {
  pointer-events: none;
}
.front {
  fill: color-mix(in srgb, var(--color-yellow) 26%, var(--color-card));
}
.mt path {
  fill: color-mix(in srgb, var(--color-ink) 22%, transparent);
}
.road {
  stroke: var(--color-ink);
  stroke-width: 0.35;
  opacity: 0.55;
}
.rail {
  stroke: var(--color-ink);
  stroke-width: 1.5;
  stroke-linecap: square;
}
.tie {
  stroke: var(--color-card);
  stroke-width: 0.55;
  stroke-dasharray: 1.4 1.4;
}
.post {
  fill: var(--color-card);
  stroke: var(--color-ink);
  stroke-width: 0.4;
}
.camp {
  fill: color-mix(in srgb, var(--color-yellow) 30%, var(--color-card));
  stroke: var(--color-ink);
  stroke-width: 0.45;
}
.hq {
  fill: var(--color-card);
  stroke: var(--color-ink);
  stroke-width: 0.5;
}
.hq2 {
  fill: color-mix(in srgb, var(--color-ink) 7%, var(--color-card));
  stroke: var(--color-ink);
  stroke-width: 0.3;
}
.hint {
  fill: color-mix(in srgb, var(--color-yellow) 75%, transparent);
  stroke: var(--color-ink);
  stroke-width: 0.4;
  pointer-events: none;
  animation: breathe 1.3s ease-in-out infinite;
}
.pc {
  pointer-events: none;
  transition: opacity 300ms;
}
.pc.away {
  opacity: 0.55;
}
.tile {
  stroke: var(--color-ink);
  stroke-width: 0.45;
}
.tile.s0 {
  fill: var(--color-red);
}
.tile.s1 {
  fill: var(--color-blue);
}
.ch {
  fill: var(--color-paper);
  font-size: 5px;
  font-weight: 900;
  text-anchor: middle;
  dominant-baseline: central;
}
.star {
  fill: var(--color-paper);
  opacity: 0.85;
}
.selring {
  fill: none;
  stroke: var(--color-yellow);
  stroke-width: 0.9;
  animation: breathe 1.1s ease-in-out infinite;
}
.tgt {
  fill: var(--color-blue);
  opacity: 0.6;
  pointer-events: none;
  animation: breathe 1.2s ease-in-out infinite;
}
.tgt.hit {
  fill: none;
  stroke: var(--color-yellow);
  stroke-width: 0.9;
  opacity: 1;
}
.hitbox {
  fill: transparent;
  cursor: pointer;
}
/* 走過來：從原位滑過去 */
.pc.slide {
  animation: slide 420ms var(--ease-out) both;
}
@keyframes slide {
  from {
    transform: translate(var(--dx), var(--dy));
  }
}
/* 陣亡：攻方滑過去再淡掉；守方晚一點淡掉 */
.ghost {
  pointer-events: none;
}
.ghost.att {
  animation: ghostAtt 900ms var(--ease-out) both;
}
@keyframes ghostAtt {
  from {
    transform: translate(var(--dx), var(--dy));
  }
  45% {
    transform: none;
    opacity: 1;
  }
  to {
    transform: translateY(-3px);
    opacity: 0;
  }
}
.ghost.def {
  animation: ghostDef 900ms ease-in both;
}
@keyframes ghostDef {
  0%,
  45% {
    opacity: 1;
  }
  to {
    transform: translateY(-3px);
    opacity: 0;
  }
}
.burst path {
  fill: var(--color-yellow);
  stroke: var(--color-ink);
  stroke-width: 0.4;
}
.burst {
  pointer-events: none;
  opacity: 0;
  animation: burst 700ms 260ms ease-out both;
}
@keyframes burst {
  0% {
    opacity: 0;
    transform: scale(0.4);
  }
  30% {
    opacity: 1;
    transform: scale(1.1);
  }
  to {
    opacity: 0;
    transform: scale(1.3);
  }
}
@keyframes breathe {
  50% {
    opacity: 0.4;
  }
}
@media (prefers-reduced-motion: reduce) {
  .pc.slide,
  .ghost,
  .burst,
  .hint,
  .tgt,
  .selring {
    animation: none;
  }
  .ghost,
  .burst {
    opacity: 0;
  }
}
</style>

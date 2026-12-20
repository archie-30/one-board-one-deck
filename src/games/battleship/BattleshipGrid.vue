<script setup lang="ts">
// 海戰棋的海域：n × n 的格子（上面字母、左邊數字），畫船、開火的紀錄。
// 對局畫面放兩片：自己的（看得到自己的船、對方打在哪）和對方的（只看得到打沉的船）。
// 船照種類畫簡單的俯視圖（航空母艦的甲板、戰艦的砲塔、潛艇…），橫放／直放用旋轉，
// 搬動、轉向、隨機擺放時船會滑過去（transform 過渡，隨機擺放一艘艘錯開）。
// 開火的紀錄：沒打中＝格子變深＋兩道水波；打中＝格子染紅＋燒焦的痕跡和火焰。剛打的那一發播一次水花／爆炸，
// 而且一直框著黃框（上一發打在哪），直到下一發。
// 擺船（drag）：按住船拖到別的位置（drag／drop），沒拖動就是點一下（tap）。
import { computed, onBeforeUnmount, ref } from 'vue'
import type { Mark, Ship } from '@/engine/battleship/rules'

export type ShipKind = 'carrier' | 'battleship' | 'cruiser' | 'sub' | 'destroyer'

const props = withDefaults(
  defineProps<{
    size: number
    /** 要畫出來的船（自己的整支船隊，或對方被打沉、已經亮出來的船） */
    ships?: Ship[]
    /** 每艘船的種類（跟 ships 對齊） */
    kinds?: ShipKind[]
    /** 哪幾艘已經沉了（ships 的編號） */
    dead?: number[]
    /** 這片海域被開火的紀錄 */
    marks?: Mark[]
    interactive?: boolean
    /** 準星（選好、還沒開火的那一格） */
    aim?: number | null
    /** 上一發打在哪（框黃框；剛打的那一發播水花／爆炸） */
    last?: number | null
    /** 教學：亮起來要你點的格子 */
    hints?: number[]
    /** 擺船：選起來的那一艘 */
    picked?: number
    /** 擺船：滑鼠移過去時的預覽船（ok＝放得下） */
    ghost?: { ship: Ship; kind?: ShipKind; ok: boolean } | null
    /** 隨機擺放中：船滑得慢一點、一艘艘錯開 */
    shuffling?: boolean
    /** 擺船：按住可以拖（改送 tap／drag／drop，不送 pick） */
    drag?: boolean
    /** 擺船：正在被拖的那一艘（原本的位置變淡） */
    lifted?: number
    /** 每艘船原本的編號（跟 ships 對齊；沒給＝照順序）：結束後亮出整支船隊時，已經亮出來的船不換位置 */
    ids?: number[]
    /** 擺船、規則「船不能碰在一起」：每艘船旁邊一圈淡淡的顏色（別的船不能放進來） */
    halo?: boolean
  }>(),
  { ships: () => [], kinds: () => [], dead: () => [], marks: () => [], aim: null, last: null, hints: () => [], picked: -1, ghost: null, lifted: -1 },
)
const emit = defineEmits<{
  pick: [cell: number]
  hover: [cell: number | null]
  tap: [cell: number]
  /** 拖動中：手指現在在哪一格（出了海域＝null）、從哪一格按下去 */
  drag: [cell: number | null, from: number]
  drop: [cell: number | null, from: number]
}>()

const C = 10
const M = 8
const W = computed(() => M + props.size * C + 1.5)
const cells = computed(() => Array.from({ length: props.size * props.size }, (_, i) => i))
const xOf = (cell: number) => M + (cell % props.size) * C
const yOf = (cell: number) => M + Math.floor(cell / props.size) * C
const LETTERS = 'ABCDEFGHIJ'

/** 船的位置：船頭那格的左上角；直放的轉 90 度（畫的時候一律橫著畫，船頭朝右） */
const place = (s: Ship) => (s.vert ? `translate(${xOf(s.at) + C}px, ${yOf(s.at)}px) rotate(90deg)` : `translate(${xOf(s.at)}px, ${yOf(s.at)}px) rotate(0deg)`)
const kindOf = (i: number, len: number): ShipKind => props.kinds[i] ?? (len >= 5 ? 'carrier' : len === 4 ? 'battleship' : len === 3 ? 'cruiser' : 'destroyer')

/** 船身的外形（橫著、船頭朝右，長 L） */
function hull(kind: ShipKind, L: number): string {
  if (kind === 'carrier') return `M1 1.4H${L - 3}L${L - 0.8} 5 ${L - 3} 8.6H1Z`
  if (kind === 'sub') return `M2.6 2.6H${L - 3.2}Q${L - 0.8} 2.6 ${L - 0.8} 5 ${L - 0.8} 7.4 ${L - 3.2} 7.4H2.6Q1 7.4 1 5 1 2.6 2.6 2.6Z`
  const t = kind === 'destroyer' ? 2.5 : 1.9
  return `M1.4 ${t}H${L - 4}Q${L - 0.6} 5 ${L - 4} ${10 - t}H1.4Q0.8 5 1.4 ${t}Z`
}
let clipSeq = 0
/** 外圈只畫在海域裡（貼邊的船不會畫到海域外面） */
const clipId = `bs-sea-${++clipSeq}-${Math.random().toString(36).slice(2, 7)}`
const shipList = computed(() => props.ships.map((s, i) => ({ s, i, L: s.len * C, kind: kindOf(i, s.len), dead: props.dead.includes(i) })))

// ── 按住拖動（擺船） ──
const svg = ref<SVGSVGElement>()
let gesture: { id: number; x: number; y: number; cell: number; moved: boolean } | null = null
/** 手指在哪一格；稍微超出海域（一格以內）就算最靠近的那一格，再遠＝null */
function cellAt(x: number, y: number): number | null {
  const m = svg.value?.getScreenCTM()
  if (!m) return null
  const p = new DOMPoint(x, y).matrixTransform(m.inverse())
  const n = props.size
  const c = Math.floor((p.x - M) / C)
  const r = Math.floor((p.y - M) / C)
  if (c < -1 || r < -1 || c > n || r > n) return null
  return Math.min(n - 1, Math.max(0, r)) * n + Math.min(n - 1, Math.max(0, c))
}
function down(cell: number, e: PointerEvent) {
  if (!props.interactive) return
  if (!props.drag) return emit('pick', cell)
  if (gesture) return
  gesture = { id: e.pointerId, x: e.clientX, y: e.clientY, cell, moved: false }
  window.addEventListener('pointermove', onMove)
  window.addEventListener('pointerup', onUp)
  window.addEventListener('pointercancel', onCancel)
}
function stopGesture() {
  window.removeEventListener('pointermove', onMove)
  window.removeEventListener('pointerup', onUp)
  window.removeEventListener('pointercancel', onCancel)
  const g = gesture
  gesture = null
  return g
}
function onMove(e: PointerEvent) {
  const g = gesture
  if (!g || e.pointerId !== g.id) return
  if (!g.moved && Math.hypot(e.clientX - g.x, e.clientY - g.y) < 7) return
  g.moved = true
  emit('drag', cellAt(e.clientX, e.clientY), g.cell)
}
function onUp(e: PointerEvent) {
  if (!gesture || e.pointerId !== gesture.id) return
  const g = stopGesture()!
  if (g.moved) emit('drop', cellAt(e.clientX, e.clientY), g.cell)
  else emit('tap', g.cell)
}
function onCancel(e: PointerEvent) {
  if (!gesture || e.pointerId !== gesture.id) return
  const g = stopGesture()!
  if (g.moved) emit('drop', null, g.cell)
}
onBeforeUnmount(stopGesture)
/** 打中的碎片、沒中的水花：方向固定（每格不同），不用亂數 */
const SHARDS = [0, 1, 2, 3, 4, 5].map((k) => ({ a: k * 60 + 20, d: 5.5 + (k % 3) }))
const DROPS = [0, 1, 2, 3, 4].map((k) => ({ a: -150 + k * 30, d: 3.6 + (k % 2) * 1.2 }))
const vec = (a: number, d: number) => ({ '--dx': `${(Math.cos((a * Math.PI) / 180) * d).toFixed(2)}px`, '--dy': `${(Math.sin((a * Math.PI) / 180) * d).toFixed(2)}px` })
</script>

<template>
  <svg ref="svg" :viewBox="`0 0 ${W + 1.2} ${W + 1.2}`" class="obj grid-sea" :class="{ live: interactive, shuffling, drag: drag && interactive }" @pointerleave="emit('hover', null)">
    <!-- 底：墨黑實心陰影＋海面 -->
    <rect :x="M + 1.2" :y="M + 1.2" :width="size * C" :height="size * C" rx="1.6" class="shadow" />
    <rect :x="M" :y="M" :width="size * C" :height="size * C" rx="1.6" class="sea" />
    <text v-for="c in size" :key="`l${c}`" :x="M + (c - 0.5) * C" :y="M - 2.4" class="lb">{{ LETTERS[c - 1] }}</text>
    <text v-for="r in size" :key="`n${r}`" :x="M - 2.4" :y="M + (r - 0.5) * C + 1.4" class="lb num">{{ r }}</text>
    <!-- 被打過的格子：底色先畫（在船下面） -->
    <template v-for="(m, i) in marks" :key="`b${i}`">
      <rect v-if="m" :x="xOf(i)" :y="yOf(i)" :width="C" :height="C" :class="m === 2 ? 'cell-hit' : 'cell-miss'" />
    </template>
    <!-- 格線 -->
    <path :d="Array.from({ length: size - 1 }, (_, k) => `M${M + (k + 1) * C} ${M}v${size * C}M${M} ${M + (k + 1) * C}h${size * C}`).join('')" class="lines" />
    <!-- 教學提示 -->
    <rect v-for="h in hints" :key="`h${h}`" :x="xOf(h) + 0.6" :y="yOf(h) + 0.6" :width="C - 1.2" :height="C - 1.2" rx="1" class="hint" />
    <!-- 船不能碰在一起：每艘船旁邊一圈淡淡的顏色（跟著船滑過去） -->
    <template v-if="halo">
      <clipPath :id="clipId"><rect :x="M" :y="M" :width="size * C" :height="size * C" rx="1.6" /></clipPath>
      <g :clip-path="`url(#${clipId})`" class="halos">
        <g v-for="b in shipList" :key="`a${ids?.[b.i] ?? b.i}`" class="ship halo" :class="{ lifted: lifted === b.i }" :style="{ transform: place(b.s), '--k': b.i }">
          <rect :x="-C" :y="-C" :width="b.L + 2 * C" :height="3 * C" rx="2.4" />
        </g>
        <g v-if="ghost" class="halo ghost-halo" :class="{ bad: !ghost.ok }" :style="{ transform: place(ghost.ship) }">
          <rect :x="-C" :y="-C" :width="ghost.ship.len * C + 2 * C" :height="3 * C" rx="2.4" />
        </g>
      </g>
    </template>
    <!-- 船 -->
    <g v-for="b in shipList" :key="`s${ids?.[b.i] ?? b.i}`" class="ship" :class="[b.kind, { dead: b.dead, picked: picked === b.i, lifted: lifted === b.i }]" :style="{ transform: place(b.s), '--k': b.i }">
      <g class="body">
        <path :d="hull(b.kind, b.L)" transform="translate(0.8 0.8)" class="hull-sh" />
        <path :d="hull(b.kind, b.L)" class="hull" />
        <!-- 航空母艦：深色飛行甲板＋白色虛線跑道＋右舷的艦島 -->
        <template v-if="b.kind === 'carrier'">
          <rect x="2.4" y="2.8" :width="b.L - 6.6" height="4.4" rx="0.4" class="deck" />
          <path :d="`M3.6 5H${b.L - 5.4}`" class="runway" />
          <rect :x="b.L * 0.58" y="1.4" width="4" height="2" rx="0.5" class="part" />
        </template>
        <!-- 戰艦：前後兩座砲塔＋中間的艦橋和煙囪 -->
        <template v-else-if="b.kind === 'battleship'">
          <path :d="`M${b.L - 9} 5H${b.L - 4.6}M6.4 5H2.2`" class="gun" />
          <circle :cx="b.L - 10" cy="5" r="2" class="part" />
          <circle cx="7.6" cy="5" r="2" class="part" />
          <rect :x="b.L / 2 - 6" y="3.3" width="8.4" height="3.4" rx="0.6" class="part" />
          <circle :cx="b.L / 2 + 4.6" cy="5" r="1.3" class="stack" />
        </template>
        <!-- 巡洋艦：前面一座砲塔、中間艦橋、後面一座小砲塔 -->
        <template v-else-if="b.kind === 'cruiser'">
          <path :d="`M${b.L - 8} 5H${b.L - 4.4}M5.4 5H2.4`" class="gun" />
          <circle :cx="b.L - 8.8" cy="5" r="1.7" class="part" />
          <circle cx="6.4" cy="5" r="1.4" class="part" />
          <rect :x="b.L / 2 - 4.4" y="3.5" width="6.6" height="3" rx="0.6" class="part" />
        </template>
        <!-- 潛艇：中間的指揮塔＋潛望鏡 -->
        <template v-else-if="b.kind === 'sub'">
          <rect :x="b.L / 2 - 3.2" y="3.6" width="6.4" height="2.8" rx="1.4" class="part" />
          <circle :cx="b.L / 2 + 1.4" cy="5" r="0.6" class="dot" />
          <path :d="`M3 5H${b.L / 2 - 4.6}`" class="seam" />
        </template>
        <!-- 驅逐艦：一座砲塔＋紅色煙囪 -->
        <template v-else>
          <path :d="`M${b.L - 7.2} 5H${b.L - 4}`" class="gun" />
          <circle :cx="b.L - 8" cy="5" r="1.5" class="part" />
          <rect x="5.4" y="3.7" width="3.2" height="2.6" rx="0.7" class="stack red" />
        </template>
      </g>
    </g>
    <g v-if="ghost" class="ghost" :class="{ bad: !ghost.ok }" :style="{ transform: place(ghost.ship) }">
      <path :d="hull(ghost.kind ?? kindOf(-1, ghost.ship.len), ghost.ship.len * C)" />
    </g>
    <!-- 開火的紀錄 -->
    <template v-for="(m, i) in marks" :key="`m${i}`">
      <g v-if="m === 1" class="miss" :class="{ fresh: last === i }" :transform="`translate(${xOf(i) + C / 2} ${yOf(i) + C / 2})`">
        <circle v-for="(d, k) in DROPS" :key="k" r="0.65" class="drop" :style="vec(d.a, d.d)" />
        <path d="M-3.2-0.9q0.8-1.1 1.6 0t1.6 0 1.6 0 1.6 0" class="wave1" />
        <path d="M-2.4 1.5q0.8-1.1 1.6 0t1.6 0 1.6 0" class="wave2" />
      </g>
      <g v-else-if="m === 2" class="hit" :class="{ fresh: last === i }" :transform="`translate(${xOf(i) + C / 2} ${yOf(i) + C / 2})`">
        <circle r="4.6" class="wave" />
        <path d="M-3 -0.6 -1.9 -2.6 0.4 -2.2 2.6 -2.9 3.1 -0.4 2.4 2.4 0 3 -2.6 2.7Z" class="scorch" />
        <polygon v-for="(s, k) in SHARDS" :key="k" points="0,-0.7 0.6,0.5 -0.6,0.5" class="shard" :style="vec(s.a, s.d)" />
        <g class="fire">
          <path d="M0-3.8C1.5-2 3.1-0.9 2.7 1.2 2.4 2.9 1.1 3.5 0 3.5-1.1 3.5-2.4 2.9-2.7 1.2-3 -0.6-1.9-1.2-1.5-2.6-0.6-1.6-0.4-2.6 0-3.8Z" class="flame" />
          <path d="M0-1C0.9 0 1.5 0.8 1.3 1.8 1.1 2.6 0.6 2.9 0 2.9-0.6 2.9-1.2 2.6-1.3 1.8-1.4 0.9-0.7 0.4 0-1Z" class="core" />
        </g>
      </g>
    </template>
    <!-- 上一發打在哪：黃框（墨黑外框），一直留到下一發 -->
    <g v-if="last !== null && last >= 0" :key="`last${last}`" class="lastbox" :transform="`translate(${xOf(last) + C / 2} ${yOf(last) + C / 2})`">
      <rect x="-4.55" y="-4.55" width="9.1" height="9.1" rx="1.3" class="lb-out" />
      <rect x="-4.55" y="-4.55" width="9.1" height="9.1" rx="1.3" class="lb-in" />
    </g>
    <!-- 準星（不會晃，換格子時彈一下） -->
    <g v-if="aim !== null && aim >= 0" :key="`aim${aim}`" class="aim" :transform="`translate(${xOf(aim) + C / 2} ${yOf(aim) + C / 2})`">
      <g class="sight">
        <path d="M-4.6-2.4V-4.6H-2.4M2.4-4.6H4.6V-2.4M4.6 2.4V4.6H2.4M-2.4 4.6H-4.6V2.4" class="bracket" />
        <circle r="2.2" />
        <path d="M0-3.4V-1.2M0 1.2V3.4M-3.4 0H-1.2M1.2 0H3.4" />
      </g>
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
      @pointerdown="down(i, $event)"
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
.cell-miss {
  fill: color-mix(in srgb, var(--color-blue) 22%, transparent);
}
.cell-hit {
  fill: color-mix(in srgb, var(--color-red) 26%, transparent);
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
/* ── 船 ── */
.ship {
  transform-box: view-box;
  transform-origin: 0 0;
  transition: transform 260ms var(--ease-out);
}
.shuffling .ship {
  transition: transform 620ms var(--ease-back);
  transition-delay: calc(var(--k) * 70ms);
}
.shuffling .ship .body {
  animation: hop 620ms ease-in-out both;
  animation-delay: calc(var(--k) * 70ms);
}
@keyframes hop {
  40% {
    transform: translate(-0.6px, -0.6px);
  }
}
.hull-sh {
  fill: var(--color-ink);
}
.hull {
  fill: var(--color-paper-2);
  stroke: var(--color-ink);
  stroke-width: 0.7;
  stroke-linejoin: round;
  transition: fill 200ms;
}
.part {
  fill: var(--color-card);
  stroke: var(--color-ink);
  stroke-width: 0.5;
}
.gun {
  fill: none;
  stroke: var(--color-ink);
  stroke-width: 0.9;
  stroke-linecap: round;
}
.deck {
  fill: color-mix(in srgb, var(--color-ink) 55%, var(--color-paper-2));
}
.runway {
  fill: none;
  stroke: var(--color-card);
  stroke-width: 0.5;
  stroke-dasharray: 1.6 1.1;
}
.stack {
  fill: var(--color-ink);
}
.stack.red {
  fill: var(--color-red);
  stroke: var(--color-ink);
  stroke-width: 0.5;
}
.sub .hull {
  fill: color-mix(in srgb, var(--color-blue) 30%, var(--color-ink-3));
}
.sub .part {
  fill: color-mix(in srgb, var(--color-blue) 22%, var(--color-ink-2));
}
.dot {
  fill: var(--color-yellow);
}
.seam {
  fill: none;
  stroke: var(--color-ink);
  stroke-width: 0.35;
  opacity: 0.5;
}
.ship.picked .hull {
  fill: var(--color-yellow);
}
.ship.picked .body {
  transform: translate(-0.5px, -0.5px);
  transition: transform 180ms var(--ease-back);
}
.ship.lifted {
  opacity: 0.35;
}
.ship.dead .hull {
  fill: color-mix(in srgb, var(--color-ink) 58%, var(--color-paper-2));
}
.ship.dead .part,
.ship.dead .deck {
  fill: color-mix(in srgb, var(--color-ink) 70%, var(--color-paper-2));
}
/* 整組一起淡（兩艘船的外圈疊在一起也不會變深） */
.halos {
  opacity: 0.32;
  pointer-events: none;
}
.halo rect {
  fill: var(--color-yellow);
}
.halo.lifted {
  opacity: 0.4;
}
.ghost-halo {
  transform-box: view-box;
  transform-origin: 0 0;
}
.ghost-halo.bad rect {
  fill: var(--color-red);
  opacity: 0.45;
}
.ghost {
  transform-box: view-box;
  transform-origin: 0 0;
}
.ghost path {
  fill: color-mix(in srgb, var(--color-blue) 28%, transparent);
  stroke: var(--color-blue);
  stroke-width: 0.7;
  stroke-dasharray: 1.6 1.2;
}
.ghost.bad path {
  fill: color-mix(in srgb, var(--color-red) 25%, transparent);
  stroke: var(--color-red);
}
/* ── 沒打中：兩道水波（落空的水面） ── */
.miss path {
  fill: none;
  stroke: var(--color-blue);
  stroke-width: 0.75;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.miss .wave2 {
  opacity: 0.6;
}
.miss .drop {
  fill: var(--color-blue);
  opacity: 0;
}
.miss.fresh path {
  animation: swell 520ms var(--ease-out) both;
}
.miss.fresh .wave2 {
  animation-delay: 90ms;
}
.miss.fresh .drop {
  animation: drop 560ms var(--ease-out) both;
}
@keyframes plop {
  from {
    transform: scale(0.2);
  }
}
@keyframes swell {
  from {
    transform: scaleX(0.2);
    opacity: 0;
  }
}
/* ── 上一發：黃框 ── */
.lastbox {
  pointer-events: none;
}
.lastbox rect {
  fill: none;
  transform-box: fill-box;
  transform-origin: center;
  animation: aim-in 260ms var(--ease-back) both;
}
.lb-out {
  stroke: var(--color-ink);
  stroke-width: 1.7;
}
.lb-in {
  stroke: var(--color-yellow);
  stroke-width: 0.85;
}
@keyframes drop {
  0% {
    opacity: 1;
    transform: none;
  }
  100% {
    opacity: 0;
    transform: translate(var(--dx), var(--dy)) scale(0.4);
  }
}
/* ── 打中：燒焦的痕跡＋火焰 ── */
.hit .scorch {
  fill: color-mix(in srgb, var(--color-ink) 72%, transparent);
  stroke: var(--color-ink);
  stroke-width: 0.4;
  stroke-linejoin: round;
}
.hit .flame {
  fill: var(--color-red);
  stroke: var(--color-ink);
  stroke-width: 0.5;
  stroke-linejoin: round;
}
.hit .core {
  fill: var(--color-yellow);
}
.hit .wave {
  fill: none;
  stroke: var(--color-yellow);
  stroke-width: 1;
  opacity: 0;
}
.hit .shard {
  fill: var(--color-ink);
  opacity: 0;
}
.hit.fresh .fire {
  animation: fire 520ms var(--ease-back) both;
}
.hit.fresh .scorch {
  animation: plop 300ms var(--ease-out) both;
}
.hit.fresh .wave {
  animation: wave 560ms var(--ease-out) both;
}
.hit.fresh .shard {
  animation: drop 620ms var(--ease-out) both;
}
@keyframes fire {
  0% {
    transform: scale(0.1);
  }
  55% {
    transform: scale(1.35, 1.5);
  }
}
@keyframes wave {
  0% {
    opacity: 1;
    transform: scale(0.3);
    stroke-width: 2.4;
  }
  100% {
    opacity: 0;
    transform: scale(1.5);
    stroke-width: 0.3;
  }
}
/* ── 準星：固定不動，換到新的格子時彈一下 ── */
.aim {
  pointer-events: none;
}
.sight {
  animation: aim-in 240ms var(--ease-back) both;
}
.sight circle,
.sight path {
  fill: none;
  stroke: var(--color-red);
  stroke-width: 0.8;
  stroke-linecap: round;
}
.sight .bracket {
  stroke-width: 1;
  stroke-linejoin: round;
}
@keyframes aim-in {
  from {
    transform: scale(1.5);
    opacity: 0;
  }
}
.miss,
.hit,
.ship,
.ghost {
  pointer-events: none;
}
.miss *,
.hit *,
.sight {
  transform-box: fill-box;
  transform-origin: center;
}
.hit .fire {
  transform-origin: 50% 85%;
}
.hit-area {
  fill: transparent;
}
.drag .hit-area {
  cursor: grab;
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
    transition: none !important;
  }
}
</style>

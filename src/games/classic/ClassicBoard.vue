<script setup lang="ts">
// 西洋棋與象棋共用的棋盤：
//   西洋棋：8 × 8 格子，棋子放在格子中間；黑白相間（深色格是炭黑色，棋子外圍有一圈米白描邊，黑棋放在深色格上也看得清楚）。
//   象棋：9 × 10 交叉點，中間楚河漢界、兩邊九宮畫斜線；棋子是圓形木子寫中文字（或圖示）。
// 只負責畫：選起的棋子、能走的位置（圓點）、上一步、被將軍的王、教學提示、滑鼠預覽的半透明棋子；
// 點了哪裡回報給上層。走子動畫：上一步走過去的棋子從原位滑過來、落地壓扁一下。
// 拖曳：按住自己的棋子拖到目標格放開（canDrag 有給才能拖）；拖曳放下的那一步不再播滑過來的動畫。
import { flatRect, toFlat } from '@/core/board3d'
import { cssColor, useScene3D } from '@/ui/three/useScene'
import { computed, ref, watch } from 'vue'
import { S } from '@/data/strings'
import PieceIcon from '@/ui/art/PieceIcon.vue'

const props = withDefaults(
  defineProps<{
    kind: 'chess' | 'xiangqi'
    board: readonly string[]
    /** 玩家拿黑方時把棋盤轉 180 度，自己永遠在下面 */
    flip?: boolean
    selected?: number
    targets?: readonly number[]
    lastMove?: { from: number; to: number } | null
    /** 被將軍的王（將帥）在哪一格 */
    checkSq?: number
    /** 教學：要亮起來的位置 */
    hints?: readonly number[]
    /** 滑鼠預覽：在某一格畫一顆半透明的棋子 */
    ghost?: { index: number; piece: string } | null
    pieceStyle?: 'text' | 'icon'
    interactive?: boolean
    /** 換了一個數字就重播走子動畫（同一步不重播） */
    moveKey?: number
    /** 這一格的棋子能不能拖（沒給就不能拖） */
    canDrag?: ((index: number) => boolean) | null
    /** 悔棋：這幾步倒著播（棋子從 to 滑回 from，被吃的子在 to 冒回來）；只在 moveKey 等於 plies 時有效 */
    rewind?: { moves: { from: number; to: number }[]; plies: number; key: number } | null
    /** 同機雙打（面對面坐）：上面那一方的棋子倒過來，各自的棋子朝向自己 */
    faceOwner?: boolean
  }>(),
  { canDrag: null, rewind: null, flip: false, selected: -1, targets: () => [], lastMove: null, checkSq: -1, hints: () => [], ghost: null, pieceStyle: 'text', interactive: true, moveKey: 0 },
)
const emit = defineEmits<{ pick: [index: number]; hover: [index: number]; grab: [index: number]; drop: [from: number, to: number] }>()

const chess = computed(() => props.kind === 'chess')
const COLS = computed(() => (chess.value ? 8 : 9))
const ROWS = computed(() => (chess.value ? 8 : 10))
const CELL = 10
const PAD = computed(() => (chess.value ? 5 : 7))
const W = computed(() => (chess.value ? COLS.value * CELL : (COLS.value - 1) * CELL) + PAD.value * 2)
const H = computed(() => (chess.value ? ROWS.value * CELL : (ROWS.value - 1) * CELL) + PAD.value * 2)

/** 畫面上的行、列（翻轉後） */
const vr = (i: number) => {
  const r = Math.floor(i / COLS.value)
  return props.flip ? ROWS.value - 1 - r : r
}
const vc = (i: number) => {
  const c = i % COLS.value
  return props.flip ? COLS.value - 1 - c : c
}
const px = (i: number) => PAD.value + vc(i) * CELL + (chess.value ? CELL / 2 : 0)
const py = (i: number) => PAD.value + vr(i) * CELL + (chess.value ? CELL / 2 : 0)

const pieces = computed(() => props.board.map((p, i) => ({ p, i })).filter((x) => x.p))
const isUpper = (p: string) => p === p.toUpperCase()
const lastTo = computed(() => props.lastMove?.to ?? -1)
const moveFrom = computed(() => {
  const m = props.lastMove
  if (!m) return { dx: 0, dy: 0 }
  return { dx: px(m.from) - px(m.to), dy: py(m.from) - py(m.to) }
})

/** 上面那一方的棋子（faceOwner 時倒過來）：以棋子中心轉 180 度 */
const topSeat = computed(() => (props.flip ? 0 : 1))
const turnOf = (p: string, i: number) => (props.faceOwner && (isUpper(p) ? 0 : 1) === topSeat.value ? `rotate(180 ${px(i)} ${py(i)})` : undefined)
const xqName = (p: string) => S.xiangqi.names[isUpper(p) ? 'r' : 'b'][p.toUpperCase() as 'K']

const svgEl = ref<SVGSVGElement>()
/** 指標在棋盤座標（viewBox 單位）的位置 */
function toSvg(e: MouseEvent) {
  // 3D 視角時先換回棋盤平放時的位置
  const rect = flatRect(svgEl.value!)
  const pt = toFlat(e.clientX, e.clientY, svgEl.value)
  return { x: ((pt.x - rect.left) / rect.width) * W.value, y: ((pt.y - rect.top) / rect.height) * H.value }
}
function pointAt(e: MouseEvent): number {
  const rect = flatRect(svgEl.value!)
  const pt = toFlat(e.clientX, e.clientY, svgEl.value)
  const x = ((pt.x - rect.left) / rect.width) * W.value - PAD.value
  const y = ((pt.y - rect.top) / rect.height) * H.value - PAD.value
  let c = chess.value ? Math.floor(x / CELL) : Math.round(x / CELL)
  let r = chess.value ? Math.floor(y / CELL) : Math.round(y / CELL)
  if (c < 0 || r < 0 || c >= COLS.value || r >= ROWS.value) return -1
  if (props.flip) {
    c = COLS.value - 1 - c
    r = ROWS.value - 1 - r
  }
  return r * COLS.value + c
}
function onClick(e: MouseEvent) {
  // 剛拖曳放下：這次的 click 不算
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
/** 拖曳放下的那一步：不播「從原位滑過來」 */
let pendingDrop = -1
const noSlideKey = ref(-1)
watch(
  () => props.moveKey,
  (k) => {
    if (pendingDrop >= 0 && lastTo.value === pendingDrop) noSlideKey.value = k
    pendingDrop = -1
  },
)
// ── 象棋吃子特效：被吃的那顆在原地被撞飛（往上彈、翻轉、淡掉），一圈黃色火花往外炸開 ──
/** 上一個局面（看得出這一步吃掉了誰） */
let prevBoard: readonly string[] = props.board
const hitFx = ref<{ key: number; at: number; p: string } | null>(null)
let hitKey = 0
watch(
  () => props.board,
  (b, old) => {
    const before = old ?? prevBoard
    prevBoard = b
    const m = props.lastMove
    if (chess.value || !m || rewinding.value || !before[m.to] || b[m.to] === before[m.to] || b[m.from]) return
    hitFx.value = { key: ++hitKey, at: m.to, p: before[m.to] }
    window.setTimeout(() => hitFx.value?.key === hitKey && (hitFx.value = null), 1100)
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
  // 有些瀏覽器拖到外面放開就不會有 click：下一輪自動解除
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
/** 畫的順序：拖著的那顆放最後，才會疊在別的棋子上面 */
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

const files = 'abcdefgh'
/** 西洋棋深色格 */
const DARK = '#4b4843'
const haloId = `halo-${Math.random().toString(36).slice(2, 8)}`
const lightSq = (r: number, c: number) => (r + c) % 2 === 0

/** 3D：棋盤上微微凸起的線（象棋的格線、九宮斜線）；西洋棋是棋盤一圈凸起的邊框 */
function classicRidges() {
  const P = PAD.value
  const ink = 'var(--color-ink)'
  type R = { x1: number; y1: number; x2: number; y2: number; w: number; h: number; color: string }
  const out: R[] = []
  const seg = (x1: number, y1: number, x2: number, y2: number, w = 0.45, h = 0.32) => out.push({ x1, y1, x2, y2, w, h, color: ink })
  if (chess.value) {
    const e = CELL * 8
    seg(P - 0.4, P - 0.4, P + e + 0.4, P - 0.4, 0.9, 0.9)
    seg(P - 0.4, P + e + 0.4, P + e + 0.4, P + e + 0.4, 0.9, 0.9)
    seg(P - 0.4, P - 0.4, P - 0.4, P + e + 0.4, 0.9, 0.9)
    seg(P + e + 0.4, P - 0.4, P + e + 0.4, P + e + 0.4, 0.9, 0.9)
    return out
  }
  for (let r = 0; r < 10; r++) seg(P, P + r * CELL, P + 80, P + r * CELL)
  for (let k = 0; k < 9; k++) {
    const x = P + k * CELL
    if (k === 0 || k === 8) seg(x, P, x, P + 90)
    else {
      seg(x, P, x, P + 40)
      seg(x, P + 50, x, P + 90)
    }
  }
  seg(P + 30, P, P + 50, P + 20)
  seg(P + 50, P, P + 30, P + 20)
  seg(P + 30, P + 70, P + 50, P + 90)
  seg(P + 50, P + 70, P + 30, P + 90)
  return out
}
// ── 3D 視角：西洋棋子立起來（車馬象后王兵各自的模型），象棋是有厚度的木頭棋子（頂面刻字） ──
useScene3D(() => {
  const cells = (i: number, w = 9.2) => ({ x: px(i), y: py(i), r: w / 2, w, h: w })
  const marks = []
  if (props.lastMove) for (const i of [props.lastMove.from, props.lastMove.to]) marks.push({ ...cells(i), kind: 'cell' as const, color: 'var(--color-red)', alpha: 0.18 })
  for (const h of props.hints) marks.push({ ...cells(h, 9.8), kind: 'cell' as const, color: 'var(--color-yellow)', alpha: 0.6, pulse: true })
  if (props.selected >= 0) marks.push({ x: px(props.selected), y: py(props.selected), r: 4.9, kind: 'ring' as const, color: 'var(--color-red)', pulse: true })
  if (props.checkSq >= 0) marks.push({ x: px(props.checkSq), y: py(props.checkSq), r: 4.8, kind: 'fill' as const, color: 'var(--color-red)', alpha: 0.45, pulse: true })
  for (const t of props.targets) marks.push(props.board[t] ? { x: px(t), y: py(t), r: 4.9, kind: 'ring' as const, color: 'var(--color-red)' } : { x: px(t), y: py(t), r: 1.5, kind: 'dot' as const, color: 'var(--color-ink)', alpha: 0.5 })
  if (props.ghost && props.ghost.index >= 0) marks.push({ x: px(props.ghost.index), y: py(props.ghost.index), r: 3.9, kind: 'fill' as const, color: 'var(--color-ink)', alpha: 0.22 })
  return {
    space: svgEl.value,
    board: {
      rect: [0.5, 0.5, W.value - 1.6, H.value - 1.6] as [number, number, number, number],
      round: 0.6,
      thick: 6,
      grain: chess.value ? ('paper' as const) : ('wood' as const),
      key: `${props.kind}${props.flip}`,
      ridges: classicRidges(),
      paint: (c: CanvasRenderingContext2D) => {
        const ink = cssColor('var(--color-ink)')
        if (chess.value) {
          c.fillStyle = cssColor('var(--color-card)')
          c.fillRect(0, 0, W.value, H.value)
          for (let r = 0; r < 8; r++) for (let k = 0; k < 8; k++) if (!lightSq(r, k)) {
            c.fillStyle = DARK
            c.fillRect(PAD.value + k * CELL, PAD.value + r * CELL, CELL, CELL)
          }
          c.strokeStyle = ink
          c.lineWidth = 0.6
          c.strokeRect(PAD.value, PAD.value, CELL * 8, CELL * 8)
          c.fillStyle = cssColor('var(--color-ink-2)')
          c.font = '900 2.4px "Noto Sans TC", sans-serif'
          c.textAlign = 'center'
          for (let k = 0; k < 8; k++) c.fillText(files[props.flip ? 7 - k : k], PAD.value + (k + 0.5) * CELL, H.value - 1.6)
          for (let r = 0; r < 8; r++) c.fillText(String(props.flip ? r + 1 : 8 - r), 2.4, PAD.value + (r + 0.5) * CELL + 1)
          return
        }
        const P = PAD.value
        c.fillStyle = cssColor('var(--color-yellow)')
        c.fillRect(0, 0, W.value, H.value)
        c.strokeStyle = ink
        c.lineWidth = 0.4
        c.beginPath()
        for (let r = 0; r < 10; r++) {
          c.moveTo(P, P + r * CELL)
          c.lineTo(P + 80, P + r * CELL)
        }
        for (let k = 0; k < 9; k++) {
          const x = P + k * CELL
          if (k === 0 || k === 8) {
            c.moveTo(x, P)
            c.lineTo(x, P + 90)
          } else {
            c.moveTo(x, P)
            c.lineTo(x, P + 40)
            c.moveTo(x, P + 50)
            c.lineTo(x, P + 90)
          }
        }
        c.moveTo(P + 30, P)
        c.lineTo(P + 50, P + 20)
        c.moveTo(P + 50, P)
        c.lineTo(P + 30, P + 20)
        c.moveTo(P + 30, P + 70)
        c.lineTo(P + 50, P + 90)
        c.moveTo(P + 50, P + 70)
        c.lineTo(P + 30, P + 90)
        c.stroke()
        c.lineWidth = 0.8
        c.strokeRect(P, P, 80, 90)
        c.fillStyle = ink
        c.globalAlpha = 0.55
        c.font = '900 4.2px "Noto Sans TC", sans-serif'
        c.textAlign = 'center'
        c.fillText(S.xiangqi.river[props.flip ? 1 : 0], P + 20, P + 46.6)
        c.fillText(S.xiangqi.river[props.flip ? 0 : 1], P + 60, P + 46.6)
        c.globalAlpha = 1
      },
    },
    pieces: pieces.value.map(({ p, i }) =>
      chess.value
        ? { id: `p${i}`, x: px(i), y: py(i), r: 3.5, from: i === lastTo.value && props.lastMove ? `p${props.lastMove.from}` : undefined, hit: i === lastTo.value, look: { k: 'chess' as const, kind: p.toUpperCase() as 'K', light: isUpper(p), face: (isUpper(p) !== props.flip ? 1 : -1) as 1 | -1 } }
        : {
            id: `p${i}`,
            x: px(i),
            y: py(i),
            r: 4.4,
            // 象棋吃子：被吃的子被撞飛＋火花
            from: i === lastTo.value && props.lastMove ? `p${props.lastMove.from}` : undefined,
            hit: i === lastTo.value,
            look: { k: 'disc' as const, top: 'var(--color-card)', side: '#d9c4a0', h: 0.4, ring: isUpper(p) ? 'var(--color-red)' : 'var(--color-ink)', text: xqName(p), textColor: isUpper(p) ? 'var(--color-red)' : 'var(--color-ink)' },
          },
    ),
    // 上一步：3D 一定看得到（走過去的棋子頂上一個黃色倒三角、起點和落點地上各一圈）
    last: props.lastMove ? [{ x: px(props.lastMove.to), y: py(props.lastMove.to), r: 3.5, from: [[px(props.lastMove.from), py(props.lastMove.from)] as [number, number]] }] : [],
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
    <!-- 底板：黑色實心陰影＋黑框 -->
    <rect x="1.7" y="2.1" :width="W - 1" :height="H - 1" fill="var(--color-ink)" />
    <rect x="0.5" y="0.5" :width="W - 1.6" :height="H - 1.6" :fill="chess ? 'var(--color-card)' : 'var(--color-yellow)'" stroke="var(--color-ink)" stroke-width="0.9" />
    <defs>
      <!-- 棋子外圍的一圈米白描邊 -->
      <filter :id="haloId" x="-20%" y="-20%" width="140%" height="140%">
        <feMorphology in="SourceAlpha" operator="dilate" radius="1.8" result="grow" />
        <feFlood flood-color="#fbf8f1" />
        <feComposite in2="grow" operator="in" result="ring" />
        <feMerge>
          <feMergeNode in="ring" />
          <feMergeNode in="SourceGraphic" />
        </feMerge>
      </filter>
    </defs>

    <!-- 西洋棋：格子與座標 -->
    <template v-if="chess">
      <template v-for="r in 8" :key="`r${r}`">
        <rect v-for="c in 8" :key="`c${c}`" :x="PAD + (c - 1) * CELL" :y="PAD + (r - 1) * CELL" :width="CELL" :height="CELL" :fill="lightSq(r - 1, c - 1) ? 'var(--color-card)' : DARK" />
      </template>
      <rect :x="PAD" :y="PAD" :width="CELL * 8" :height="CELL * 8" fill="none" stroke="var(--color-ink)" stroke-width="0.6" />
      <text v-for="c in 8" :key="`f${c}`" :x="PAD + (c - 0.5) * CELL" :y="H - 1.6" class="coord">{{ files[flip ? 8 - c : c - 1] }}</text>
      <text v-for="r in 8" :key="`n${r}`" :x="2.4" :y="PAD + (r - 0.5) * CELL + 1" class="coord">{{ flip ? r : 9 - r }}</text>
    </template>

    <!-- 象棋：格線、楚河漢界、九宮 -->
    <template v-else>
      <g stroke="var(--color-ink)" stroke-width="0.4">
        <line v-for="r in 10" :key="`h${r}`" :x1="PAD" :x2="PAD + 80" :y1="PAD + (r - 1) * CELL" :y2="PAD + (r - 1) * CELL" />
        <template v-for="c in 9" :key="`v${c}`">
          <line v-if="c === 1 || c === 9" :x1="PAD + (c - 1) * CELL" :x2="PAD + (c - 1) * CELL" :y1="PAD" :y2="PAD + 90" />
          <template v-else>
            <line :x1="PAD + (c - 1) * CELL" :x2="PAD + (c - 1) * CELL" :y1="PAD" :y2="PAD + 40" />
            <line :x1="PAD + (c - 1) * CELL" :x2="PAD + (c - 1) * CELL" :y1="PAD + 50" :y2="PAD + 90" />
          </template>
        </template>
        <path :d="`M${PAD + 30} ${PAD}l20 20M${PAD + 50} ${PAD}l-20 20M${PAD + 30} ${PAD + 70}l20 20M${PAD + 50} ${PAD + 70}l-20 20`" />
      </g>
      <rect :x="PAD" :y="PAD" width="80" height="90" fill="none" stroke="var(--color-ink)" stroke-width="0.8" />
      <text :x="PAD + 20" :y="PAD + 46.6" class="river">{{ S.xiangqi.river[flip ? 1 : 0] }}</text>
      <text :x="PAD + 60" :y="PAD + 46.6" class="river">{{ S.xiangqi.river[flip ? 0 : 1] }}</text>
    </template>

    <!-- 上一步：起點與終點淡淡標出 -->
    <template v-if="lastMove && !rewinding">
      <rect v-for="i in [lastMove.from, lastMove.to]" :key="`lm${i}`" :x="px(i) - 4.6" :y="py(i) - 4.6" width="9.2" height="9.2" rx="1" class="last" />
    </template>
    <!-- 教學提示、選起的子、被將軍 -->
    <circle v-for="h in hints" :key="`h${h}`" :cx="px(h)" :cy="py(h)" r="4.9" class="hint" />
    <rect v-if="selected >= 0" :key="`sel${selected}`" :x="px(selected) - 4.8" :y="py(selected) - 4.8" width="9.6" height="9.6" rx="1.2" class="sel" />
    <circle v-if="checkSq >= 0" :cx="px(checkSq)" :cy="py(checkSq)" r="4.8" class="check" />

    <!-- 棋子 -->
    <g
      v-for="{ p, i } in drawn"
      :key="pieceKey(i)"
      class="piece"
      :class="{
        moved: rewinding ? !!rewindFrom(i) : i === lastTo && moveKey !== noSlideKey,
        revive: !!rewinding && revived(i),
        dragging: drag?.moving && drag.from === i,
      }"
      :style="pieceTf(i)"
    >
     <g>
      <g v-if="chess" :transform="turnOf(p, i)"><PieceIcon :kind="p" :light="isUpper(p)" :x="px(i)" :y="py(i) + 0.2" :size="9.2" :filter="`url(#${haloId})`" /></g>
      <template v-else>
        <circle :cx="px(i) + 0.5" :cy="py(i) + 0.6" r="4.4" fill="var(--color-ink)" />
        <circle :cx="px(i)" :cy="py(i)" r="4.4" fill="var(--color-card)" stroke="var(--color-ink)" stroke-width="0.6" />
        <circle :cx="px(i)" :cy="py(i)" r="3.5" fill="none" :stroke="isUpper(p) ? 'var(--color-red)' : 'var(--color-ink)'" stroke-width="0.35" />
        <g :transform="turnOf(p, i)">
          <text v-if="pieceStyle === 'text'" :x="px(i)" :y="py(i) + 1.75" class="xq" :fill="isUpper(p) ? 'var(--color-red)' : 'var(--color-ink)'">{{ xqName(p) }}</text>
          <PieceIcon v-else set="xiangqi" :kind="p" :color="isUpper(p) ? 'var(--color-red)' : 'var(--color-ink)'" :x="px(i)" :y="py(i) + 0.1" :size="6" />
        </g>
      </template>
     </g>
    </g>

    <!-- 象棋吃子：被吃的子撞飛、火花 -->
    <g v-if="hitFx" :key="`hit${hitFx.key}`" class="hitfx" :style="{ '--hx': `${px(hitFx.at)}px`, '--hy': `${py(hitFx.at)}px` }">
      <circle :cx="px(hitFx.at)" :cy="py(hitFx.at)" r="5" class="shock" />
      <g class="sparks">
        <path v-for="k in 10" :key="k" :d="`M ${px(hitFx.at) + Math.cos((k * Math.PI) / 5) * 4.6} ${py(hitFx.at) + Math.sin((k * Math.PI) / 5) * 4.6} L ${px(hitFx.at) + Math.cos((k * Math.PI) / 5) * (k % 2 ? 8.2 : 10)} ${py(hitFx.at) + Math.sin((k * Math.PI) / 5) * (k % 2 ? 8.2 : 10)}`" :class="k % 3 ? 'sp' : 'sp red'" />
      </g>
      <g class="victim">
        <circle :cx="px(hitFx.at)" :cy="py(hitFx.at)" r="4.4" fill="var(--color-card)" stroke="var(--color-ink)" stroke-width="0.6" />
        <circle :cx="px(hitFx.at)" :cy="py(hitFx.at)" r="3.5" fill="none" :stroke="isUpper(hitFx.p) ? 'var(--color-red)' : 'var(--color-ink)'" stroke-width="0.35" />
        <text v-if="pieceStyle === 'text'" :x="px(hitFx.at)" :y="py(hitFx.at) + 1.75" class="xq" :fill="isUpper(hitFx.p) ? 'var(--color-red)' : 'var(--color-ink)'">{{ xqName(hitFx.p) }}</text>
        <PieceIcon v-else set="xiangqi" :kind="hitFx.p" :color="isUpper(hitFx.p) ? 'var(--color-red)' : 'var(--color-ink)'" :x="px(hitFx.at)" :y="py(hitFx.at) + 0.1" :size="6" />
      </g>
    </g>

    <!-- 滑鼠預覽：要走到的那一格出現一團淡淡的影子（不畫棋子本身） -->
    <ellipse v-if="ghost && ghost.index >= 0" :key="`g${ghost.index}`" :cx="px(ghost.index) + 0.4" :cy="py(ghost.index) + 0.6" :rx="chess ? 3.9 : 4.3" :ry="chess ? 3.5 : 4.1" class="ghost" />

    <!-- 能走的位置：空格是小圓點，能吃子是圓圈 -->
    <template v-for="t in targets" :key="`t${t}`">
      <circle v-if="board[t]" :cx="px(t)" :cy="py(t)" r="4.9" class="ring" />
      <circle v-else-if="t !== ghost?.index" :cx="px(t)" :cy="py(t)" r="1.5" class="dot" />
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
.coord {
  font-size: 2.4px;
  font-weight: 900;
  fill: var(--color-ink-2);
  text-anchor: middle;
}
.river {
  font-size: 4.2px;
  font-weight: 900;
  fill: var(--color-ink);
  opacity: 0.55;
  text-anchor: middle;
  letter-spacing: 0.6px;
}
.xq {
  font-size: 5px;
  font-weight: 900;
  text-anchor: middle;
  pointer-events: none;
}
.last {
  fill: rgb(255 74 28 / 0.16);
}
/* 選起的棋子：棋子本身不動，外框從大縮進來，之後輕輕放大縮小（呼吸） */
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
    transform: scale(1.12);
  }
}
.hint {
  fill: rgb(255 194 26 / 0.55);
  stroke: var(--color-ink);
  stroke-width: 0.5;
  stroke-dasharray: 1.6 1.2;
  animation: spin 3s linear infinite;
  transform-box: fill-box;
  transform-origin: center;
}
@keyframes spin {
  to {
    rotate: 360deg;
  }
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
/* 象棋吃子：攻方滑到一半時（約 0.3 秒）撞上，被吃的子往上彈開、翻轉、淡掉；黃色火花往外噴、一圈衝擊波擴散 */
.hitfx {
  pointer-events: none;
}
.hitfx .victim {
  transform-box: view-box;
  transform-origin: var(--hx) var(--hy);
  animation: knock 720ms 260ms cubic-bezier(0.2, 0.7, 0.4, 1) both;
}
@keyframes knock {
  0% {
    transform: none;
    opacity: 1;
  }
  12% {
    transform: scale(1.18, 0.82);
  }
  100% {
    transform: translate(9px, -16px) rotate(220deg) scale(0.55);
    opacity: 0;
  }
}
.hitfx .shock {
  fill: none;
  stroke: var(--color-yellow);
  stroke-width: 1.2;
  transform-box: fill-box;
  transform-origin: center;
  animation: shock 560ms 300ms ease-out both;
}
@keyframes shock {
  from {
    transform: scale(0.6);
    opacity: 0.95;
  }
  to {
    transform: scale(2.4);
    opacity: 0;
  }
}
.hitfx .sp {
  stroke: var(--color-yellow);
  stroke-width: 1.1;
  stroke-linecap: round;
  stroke-dasharray: 6;
  animation: spark 520ms 290ms ease-out both;
}
.hitfx .sp.red {
  stroke: var(--color-red);
}
@keyframes spark {
  from {
    stroke-dashoffset: 6;
    opacity: 1;
  }
  to {
    stroke-dashoffset: -6;
    opacity: 0;
  }
}
/* 拖著的棋子跟著手指走（稍微放大一點，看得出拿起來了） */
/* 悔棋：被吃掉的子在原位冒回來（等棋子滑回去一點再出現） */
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
  transform-box: fill-box;
  transform-origin: center;
  transform: scale(1.15);
}
.board.draggable {
  touch-action: none;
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
.ghost {
  fill: rgb(20 20 20 / 0.28);
  filter: blur(1.5px);
  pointer-events: none;
  transform-box: fill-box;
  transform-origin: center;
  animation: ghost-in 180ms var(--ease-out) both;
}
@keyframes ghost-in {
  from {
    opacity: 0;
    transform: scale(0.6);
  }
}
@media (prefers-reduced-motion: reduce) {
  .hitfx {
    display: none;
  }
}
</style>

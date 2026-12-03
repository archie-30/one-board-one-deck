<script setup lang="ts">
// 暗棋棋盤：4 × 8 的格子，每格一顆圓棋子。蓋著的棋是背面（鈷藍＋一圈米白細線），翻開的棋寫中文字（紅／黑）。
// 動畫：剛翻開的棋像翻牌一樣轉過來；走過去的棋從原本那格滑過來；被吃的棋在原地縮小消失。
// 悔棋（rewind）：一步一步倒回去——走過去的棋滑回原位、被吃的棋冒回來、翻開的棋翻回背面。
// 純畫面：點哪一格就往外丟 pick(格子)，規則與輪到誰由外面決定。
import { computed, nextTick, ref, watch } from 'vue'
import { reducedMotion } from '@/core/motion'
import { cssColor, useScene3D } from '@/ui/three/useScene'
import { S } from '@/data/strings'
import { COLS, colOf, colorOf, kindOf, rowOf, type Piece } from '@/engine/banqi/rules'

const props = defineProps<{
  board: readonly (Piece | null)[]
  up: readonly boolean[]
  selected: number
  targets: readonly number[]
  lastMove: { from: number; to: number; flip: boolean } | null
  /** 每走一步就變（觸發動畫用） */
  moveKey: number
  interactive: boolean
  /** 教學用：發亮提示的格子 */
  glow?: readonly number[]
  /** 悔棋：倒回這一步（key 每次都變；flip＝那一格翻回背面，否則棋從 to 滑回 from、to 被吃的棋冒回來） */
  rewind?: { key: number; from: number; to: number; flip: boolean } | null
  /** 同機雙打（面對面坐）：翻開的棋子的字全部倒過來（輪到坐對面的玩家二），換人時轉過去 */
  turned?: boolean
}>()
const emit = defineEmits<{ pick: [i: number] }>()

const cells = computed(() => props.board.map((p, i) => ({ i, p, up: props.up[i] })))
const nameOf = (p: Piece) => S.xiangqi.names[colorOf(p)][kindOf(p) as 'K']
const root = ref<HTMLElement>()

// 悔棋倒帶（要寫在「走棋」前面：同一次更新裡先跑，讓走棋那邊知道這次不是往前走）
let skipMove = NaN
const rewound = ref(false)
watch(
  () => props.rewind?.key,
  async () => {
    const r = props.rewind
    if (!r) return
    skipMove = props.moveKey
    rewound.value = true
    if (reducedMotion()) return
    await nextTick()
    const at = (i: number) => root.value?.querySelector<HTMLElement>(`[data-i="${i}"] .pc`)
    if (r.flip) {
      at(r.to)?.animate([{ transform: 'rotateY(90deg) scale(1.08)' }, { transform: 'rotateY(0deg) scale(1.08)', offset: 0.7 }, { transform: 'none' }], { duration: 300, easing: 'cubic-bezier(.22,1,.36,1)' })
      return
    }
    const dx = (colOf(r.to) - colOf(r.from)) * 100
    const dy = (rowOf(r.to) - rowOf(r.from)) * 100
    at(r.from)?.animate([{ transform: `translate(${dx}%, ${dy}%) scale(1.08)` }, { transform: 'translate(0, 0) scale(1.08)', offset: 0.8 }, { transform: 'none' }], { duration: 420, easing: 'cubic-bezier(.33,0,.25,1)' })
    // 被吃的棋冒回來
    at(r.to)?.animate([{ transform: 'scale(0.2)', opacity: 0 }, { transform: 'scale(1.12)', opacity: 1, offset: 0.7 }, { transform: 'none', opacity: 1 }], { duration: 320, delay: 120, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'backwards' })
  },
)

// 走棋：棋子從原本那格滑過來（翻棋：翻面動畫由 CSS 的 .flipin 負責）
watch(
  () => props.moveKey,
  async () => {
    if (props.moveKey === skipMove) return
    rewound.value = false
    const m = props.lastMove
    if (!m || m.flip || reducedMotion()) return
    await nextTick()
    const el = root.value?.querySelector<HTMLElement>(`[data-i="${m.to}"] .pc`)
    if (!el) return
    const dx = (colOf(m.from) - colOf(m.to)) * 100
    const dy = (rowOf(m.from) - rowOf(m.to)) * 100
    // 走得越遠（車衝）滑越久；整體放慢一點，看得清楚怎麼走
    const dist = Math.abs(colOf(m.from) - colOf(m.to)) + Math.abs(rowOf(m.from) - rowOf(m.to))
    el.animate([{ transform: `translate(${dx}%, ${dy}%) scale(1.08)` }, { transform: 'translate(0, 0) scale(1.08)', offset: 0.8 }, { transform: 'none' }], { duration: 420 + dist * 110, easing: 'cubic-bezier(.33,0,.25,1)' })
  },
)
// ── 3D 視角：有厚度的木頭棋子（翻開是米白頂面刻字，蓋著是鈷藍）；翻棋時整顆翻過來 ──
useScene3D(() => {
  const cx = (i: number) => colOf(i) + 0.5
  const cy = (i: number) => rowOf(i) + 0.5
  const marks = []
  if (props.lastMove) for (const i of [props.lastMove.from, props.lastMove.to]) marks.push({ x: cx(i), y: cy(i), r: 0.5, w: 1, h: 1, kind: 'cell' as const, color: 'var(--color-red)', alpha: 0.16 })
  for (const i of props.glow ?? []) marks.push({ x: cx(i), y: cy(i), r: 0.46, kind: 'ring' as const, color: 'var(--color-blue)', pulse: true })
  if (props.selected >= 0) marks.push({ x: cx(props.selected), y: cy(props.selected), r: 0.47, kind: 'ring' as const, color: 'var(--color-red)', pulse: true })
  for (const t of props.targets) marks.push(props.board[t] ? { x: cx(t), y: cy(t), r: 0.47, kind: 'ring' as const, color: 'var(--color-red)' } : { x: cx(t), y: cy(t), r: 0.11, kind: 'dot' as const, color: 'var(--color-ink)', alpha: 0.45 })
  return {
    space: root.value,
    units: [COLS, 4] as [number, number],
    board: {
      rect: [-0.05, -0.05, COLS + 0.1, 4.1] as [number, number, number, number],
      thick: 0.42,
      grain: 'wood' as const,
      ridges: [
        ...Array.from({ length: COLS + 1 }, (_, x) => ({ x1: x, y1: 0, x2: x, y2: 4, w: 0.03, h: 0.025, color: 'var(--color-ink)' })),
        ...Array.from({ length: 5 }, (_, y) => ({ x1: 0, y1: y, x2: COLS, y2: y, w: 0.03, h: 0.025, color: 'var(--color-ink)' })),
      ],
      paint: (c: CanvasRenderingContext2D) => {
        c.fillStyle = cssColor('var(--color-yellow)')
        c.fillRect(-1, -1, COLS + 2, 6)
        c.strokeStyle = 'rgba(20,20,20,0.55)'
        c.lineWidth = 0.025
        c.beginPath()
        for (let x = 0; x <= COLS; x++) {
          c.moveTo(x, 0)
          c.lineTo(x, 4)
        }
        for (let y = 0; y <= 4; y++) {
          c.moveTo(0, y)
          c.lineTo(COLS, y)
        }
        c.stroke()
      },
    },
    pieces: cells.value
      .filter((x) => x.p)
      .map((x) => ({
        id: `c${x.i}`,
        x: cx(x.i),
        y: cy(x.i),
        r: 0.4,
        from: props.lastMove && !props.lastMove.flip && props.lastMove.to === x.i ? `c${props.lastMove.from}` : undefined,
        look: x.up
          ? { k: 'disc' as const, top: 'var(--color-card)', side: '#d9c4a0', h: 0.42, ring: colorOf(x.p!) === 'r' ? 'var(--color-red)' : 'var(--color-ink)', text: nameOf(x.p!), textColor: colorOf(x.p!) === 'r' ? 'var(--color-red)' : 'var(--color-ink)' }
          : { k: 'disc' as const, top: 'var(--color-blue)', side: '#1c2f9e', h: 0.42, dash: 'var(--color-card)' },
      })),
    // 上一步：3D 一定看得到（翻開的或走過去的棋子頂上一個黃色倒三角）
    last: props.lastMove ? [{ x: cx(props.lastMove.to), y: cy(props.lastMove.to), r: 0.4, from: props.lastMove.flip ? [] : [[cx(props.lastMove.from), cy(props.lastMove.from)] as [number, number]] }] : [],
    marks,
  }
})

const isFlip = (i: number) => !rewound.value && props.lastMove?.flip && props.lastMove.to === i
</script>

<template>
  <div ref="root" class="obj bq" :class="{ turned }" :style="{ '--cols': COLS }">
    <button
      v-for="c in cells"
      :key="c.i"
      :data-i="c.i"
      class="cell"
      :class="{ sel: selected === c.i, tgt: targets.includes(c.i), last: lastMove && (lastMove.from === c.i || lastMove.to === c.i), glow: glow?.includes(c.i), live: interactive }"
      :aria-label="c.p ? (c.up ? nameOf(c.p) : '?') : ''"
      @click="emit('pick', c.i)"
    >
      <span v-if="c.p" :key="`${c.i}-${c.p}-${c.up}`" class="pc" :class="[c.up ? (colorOf(c.p) === 'r' ? 'red' : 'black') : 'down', { flipin: c.up && isFlip(c.i) }]">
        <svg viewBox="0 0 40 40" aria-hidden="true">
          <circle cx="21.2" cy="21.6" r="17" fill="var(--color-ink)" />
          <circle cx="20" cy="20" r="17" class="disc" stroke="var(--color-ink)" stroke-width="2.4" />
          <template v-if="c.up">
            <circle cx="20" cy="20" r="13.2" fill="none" class="ring" stroke-width="1.2" />
            <text x="20" y="27.5" class="ch">{{ nameOf(c.p) }}</text>
          </template>
          <template v-else>
            <circle cx="20" cy="20" r="12.6" fill="none" stroke="var(--color-card)" stroke-width="1.3" opacity="0.7" />
          </template>
        </svg>
      </span>
      <span v-if="targets.includes(c.i)" class="dot" :class="{ eat: !!c.p }" />
    </button>
  </div>
</template>

<style scoped>
/* 同機雙打：字朝向輪到的人，換人時轉過去 */
.ch {
  transform-box: fill-box;
  transform-origin: center;
  transition: rotate 450ms var(--ease-out);
}
.bq.turned .ch {
  rotate: 180deg;
}
/* 棋盤：亮黃底、墨黑格線，跟其他棋盤同一家族 */
.bq {
  display: grid;
  width: 100%;
  height: 100%;
  grid-template-columns: repeat(var(--cols), 1fr);
  grid-template-rows: repeat(4, 1fr);
  border: 0.18rem solid var(--color-ink);
  background: var(--color-board);
  box-shadow: 0.35rem 0.35rem 0 var(--color-ink);
}
.cell {
  position: relative;
  display: grid;
  place-items: center;
  border: 0.06rem solid rgb(20 20 20 / 0.55);
  background: none;
  padding: 0;
}
.cell.live {
  cursor: pointer;
}
.cell.last {
  background: rgb(255 74 28 / 0.14);
}
.pc {
  display: block;
  width: 86%;
  aspect-ratio: 1;
  transition: transform 160ms var(--ease-out);
}
.pc svg {
  display: block;
  width: 100%;
  height: 100%;
  overflow: visible;
}
.pc .disc {
  fill: var(--color-card);
}
.pc.down .disc {
  fill: var(--color-blue);
}
.pc.red .ring,
.pc.red .ch {
  stroke: var(--color-red);
  fill: var(--color-red);
}
.pc.black .ring,
.pc.black .ch {
  stroke: var(--color-ink);
  fill: var(--color-ink);
}
.pc .ring {
  fill: none !important;
}
.ch {
  font-size: 19px;
  font-weight: 900;
  text-anchor: middle;
  stroke: none !important;
}
/* 選起來：紅框縮進來再輕輕呼吸，棋子本身不動 */
.cell.sel::after {
  content: '';
  position: absolute;
  inset: 4%;
  border: 0.16rem solid var(--color-red);
  border-radius: 0.3rem;
  animation: sel-in 260ms var(--ease-back) both, breathe 1.6s ease-in-out 260ms infinite;
  pointer-events: none;
}
@keyframes sel-in {
  from {
    transform: scale(1.25);
    opacity: 0;
  }
}
@keyframes breathe {
  50% {
    transform: scale(0.95);
  }
}
/* 教學提示：鈷藍細框呼吸 */
.cell.glow::before {
  content: '';
  position: absolute;
  inset: 8%;
  border: 0.13rem solid var(--color-blue);
  border-radius: 50%;
  box-shadow: 0 0 0.6rem rgb(35 64 217 / 0.35);
  animation: breathe 1.4s ease-in-out infinite;
  pointer-events: none;
}
/* 能走的格子：小圓點；能吃的：一圈紅框 */
.dot {
  position: absolute;
  width: 22%;
  aspect-ratio: 1;
  border-radius: 50%;
  background: rgb(20 20 20 / 0.45);
  pointer-events: none;
}
.dot.eat {
  width: 90%;
  background: none;
  border: 0.16rem solid var(--color-red);
}
/* 翻開：像翻牌一樣轉過來 */
.pc.flipin {
  animation: flip-in 560ms var(--ease-out) both;
}
@keyframes flip-in {
  0% {
    transform: scaleX(0) translateY(-8%);
  }
  60% {
    transform: scaleX(1.06) translateY(-8%);
  }
}
@media (hover: hover) and (pointer: fine) {
  .cell.live:hover .pc {
    transform: translateY(-4%);
  }
}
@media (prefers-reduced-motion: reduce) {
  .pc.flipin,
  .cell.sel::after,
  .cell.glow::before {
    animation: none;
  }
}
</style>

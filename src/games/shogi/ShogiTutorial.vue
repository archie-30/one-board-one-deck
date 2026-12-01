<script setup lang="ts">
// 將棋互動教學：5 課（銀往前、桂馬跳過去吃金、打入持駒、飛車進敵陣升變、頭金將死）。你是先手（下方）。
// 照亮起來的棋子（或持駒）點一下，再點亮起來的格子就過關。
import { computed, ref } from 'vue'
import { playSound } from '@/core/audio'
import { online } from '@/core/online'
import { myLook } from '@/core/profile'
import { S } from '@/data/strings'
import { applyShogi, fromBoard, HANDS, promotion, sideOf, targetsFrom, type Hand, type ShogiMove, type ShogiState } from '@/engine/shogi/rules'
import Avatar from '@/ui/art/Avatar.vue'
import Btn from '@/ui/Btn.vue'
import Dialog from '@/ui/Dialog.vue'
import GuideNote from '@/ui/GuideNote.vue'
import IconBtn from '@/ui/IconBtn.vue'
import ShogiBoard from './ShogiBoard.vue'

const emit = defineEmits<{ exit: []; play: []; rules: [] }>()
const T = S.shogi
const E = '.........'
const sq = (r: number, c: number) => r * 9 + c
const NO: number[] = [0, 0, 0, 0, 0, 0, 0]
const GOLD: number[] = [0, 0, 1, 0, 0, 0, 0]

interface Lesson {
  rows: string[]
  hand?: number[]
  /** 要動哪一顆（格子）或打哪一種持駒 */
  from: number | Hand
  /** 走到這幾格都算對 */
  to: number[]
  /** 一定要升變 */
  promo?: boolean
  /** 走完要將死 */
  mate?: boolean
}
const LESSONS: Lesson[] = [
  { rows: ['....k....', E, E, E, E, E, '....S....', E, '....K....'], from: sq(6, 4), to: [sq(5, 4)] },
  { rows: ['....k....', E, E, E, '..g......', '...P.....', '...N.....', E, '....K....'], from: sq(6, 3), to: [sq(4, 2)] },
  { rows: ['....k....', E, E, E, E, E, E, E, '....K....'], hand: GOLD, from: 'G', to: [sq(4, 4)] },
  { rows: ['....k....', E, E, E, E, '.R.......', E, E, '....K....'], from: sq(5, 1), to: [sq(0, 1), sq(1, 1), sq(2, 1)], promo: true },
  { rows: ['....k....', E, '....P....', E, E, E, E, E, '....K....'], hand: GOLD, from: 'G', to: [sq(1, 4)], mate: true },
]

const step = ref(0)
const solved = ref(false)
const misses = ref(0)
const finished = ref(false)
const selected = ref(-1)
const handSel = ref<Hand | null>(null)
const promoAsk = ref<{ from: number; to: number } | null>(null)
const lesson = computed(() => LESSONS[step.value])
const build = (): ShogiState => fromBoard(lesson.value.rows.join(''), 0, [(lesson.value.hand ?? NO).slice(), NO.slice()])
const state = ref<ShogiState>(build())
const text = computed(() => T.tutorial[step.value])
const hand = computed(() => HANDS.map((h, k) => ({ h, n: state.value.hands[0][k] })).filter((x) => x.n > 0))
const targets = computed(() => (solved.value ? [] : handSel.value ? targetsFrom(state.value, -1 - HANDS.indexOf(handSel.value)) : selected.value >= 0 ? targetsFrom(state.value, selected.value) : []))
const chosen = computed(() => (typeof lesson.value.from === 'number' ? selected.value === lesson.value.from : handSel.value === lesson.value.from))
const hints = computed(() => {
  if (solved.value || finished.value) return []
  if (!chosen.value) return typeof lesson.value.from === 'number' ? [lesson.value.from] : []
  return lesson.value.to
})
const handHint = computed(() => !solved.value && !chosen.value && typeof lesson.value.from === 'string')

function wrong() {
  misses.value++
  playSound('error')
}
function pick(i: number) {
  if (solved.value || finished.value) return
  const p = state.value.board[i]
  if (handSel.value) {
    if (targets.value.includes(i)) return go({ from: -1, to: i, drop: handSel.value })
    handSel.value = null
  }
  if (p && sideOf(p) === 0) {
    selected.value = selected.value === i ? -1 : i
    playSound('piecePick')
    return
  }
  if (selected.value < 0 || !targets.value.includes(i)) return
  const pr = promotion(state.value.board, selected.value, i)
  if (pr.can && !pr.must) promoAsk.value = { from: selected.value, to: i }
  else go({ from: selected.value, to: i, ...(pr.must ? { promo: true } : {}) })
}
function pickHand(h: Hand) {
  if (solved.value || finished.value) return
  handSel.value = handSel.value === h ? null : h
  selected.value = -1
  playSound('piecePick')
}
function promote(yes: boolean) {
  const a = promoAsk.value
  promoAsk.value = null
  if (a) go({ ...a, ...(yes ? { promo: true } : {}) })
}
function go(m: ShogiMove) {
  const l = lesson.value
  const ok = (m.from < 0 ? m.drop === l.from : m.from === l.from) && l.to.includes(m.to) && (!l.promo || m.promo)
  selected.value = -1
  handSel.value = null
  if (!ok) return wrong()
  const r = applyShogi(state.value, { type: 'move', move: m })
  if (!r.ok || (l.mate && r.state.status !== 'checkmate')) return wrong()
  state.value = r.state
  solved.value = true
  playSound(r.state.captured.length ? 'xqCapture' : 'xqPiece')
  window.setTimeout(() => playSound('correct'), 300)
}
function next() {
  if (step.value + 1 >= LESSONS.length) {
    finished.value = true
    return
  }
  step.value++
  solved.value = false
  misses.value = 0
  selected.value = -1
  handSel.value = null
  state.value = build()
}
</script>

<template>
  <section class="gt">
    <div class="corner"><IconBtn icon="back" :label="S.common.back" @click="emit('exit')" /></div>
    <aside class="side">
      <div class="hand">
        <button v-for="x in hand" :key="x.h" class="koma" :class="{ on: handSel === x.h, hint: handHint && x.h === lesson.from }" @click="pickHand(x.h)">
          <svg viewBox="-5 -5.2 10 10.4"><polygon points="0,-4.4 3.15,-2.75 3.8,4.15 -3.8,4.15 -3.15,-2.75" fill="#f1d49a" stroke="var(--color-ink)" stroke-width="0.5" stroke-linejoin="round" /><text y="2.2" class="kt">{{ T.names[x.h] }}</text></svg>
        </button>
      </div>
      <span class="kid"><Avatar :look="myLook()" :mood="finished || solved ? 'happy' : misses ? 'shock' : 'think'" /></span>
    </aside>
    <div class="board-wrap">
      <div class="board-box">
        <ShogiBoard
          :key="step"
          :board="state.board"
          :interactive="!solved && !finished"
          :selected="selected"
          :targets="targets"
          :hints="hints"
          :last-move="state.lastMove"
          :move-key="state.plies"
          @pick="pick"
        />
      </div>
    </div>
    <aside class="guide">
      <GuideNote v-if="!finished" :step="step" :total="LESSONS.length" :text="text.text" :ok="text.ok" :solved="solved" :misses="misses" />
      <div v-else>
        <h2 class="t-black text-[2.4rem] leading-tight"><span class="mask"><span>{{ S.tutorial.finish }}</span></span></h2>
        <p class="text-ink-2">{{ S.tutorial.finishLead }}</p>
      </div>
      <div class="act">
        <template v-if="finished">
          <Btn v-if="!online.room" tone="red" size="lg" arrow block @click="emit('play')">{{ S.tutorial.play }}</Btn>
          <Btn icon="book" size="sm" block @click="emit('rules')">{{ S.tutorial.rules }}</Btn>
          <Btn icon="back" size="sm" block @click="emit('exit')">{{ S.common.back }}</Btn>
        </template>
        <Btn v-else-if="solved" class="rise" tone="red" size="lg" arrow block @click="next">{{ step + 1 >= LESSONS.length ? S.common.done : S.common.next }}</Btn>
      </div>
    </aside>

    <Dialog :open="!!promoAsk" :title="T.promoTitle" :label="S.shogi.name" tone="yellow" @close="promoAsk = null">
      <p class="text-[0.9rem] text-ink-2">{{ T.promoLead }}</p>
      <div class="promo">
        <Btn tone="red" block @click="promote(true)">{{ T.promoYes }}</Btn>
        <Btn block @click="promote(false)">{{ T.promoNo }}</Btn>
      </div>
    </Dialog>
  </section>
</template>

<style scoped>
.gt {
  position: relative;
  display: flex;
  height: 100%;
  gap: 1.2rem;
  padding: 0.6rem 1.2rem;
}
.side {
  display: flex;
  width: 5rem;
  flex-shrink: 0;
  flex-direction: column;
  align-items: center;
  justify-content: flex-end;
  gap: 0.6rem;
  padding-bottom: 1rem;
}
.kid {
  width: 4.2rem;
  height: 4.2rem;
}
.kid :deep(svg) {
  width: 100%;
  height: 100%;
}
.hand {
  display: flex;
  min-height: 2.2rem;
  justify-content: center;
}
.koma {
  position: relative;
  width: 2.1rem;
  height: 2.2rem;
  border-radius: 0.3rem;
  transition: transform 200ms var(--ease-back);
}
.koma svg {
  width: 100%;
  height: 100%;
  overflow: visible;
}
.koma.hint {
  background: rgb(255 194 26 / 0.6);
  outline: 0.1rem dashed var(--color-ink);
}
.koma.on {
  transform: translateY(-0.3rem) scale(1.12);
}
.koma.on polygon {
  stroke: var(--color-red);
  stroke-width: 0.8;
}
.kt {
  font-size: 4.4px;
  font-weight: 900;
  text-anchor: middle;
  fill: var(--color-ink);
}
.board-wrap {
  display: flex;
  min-width: 0;
  flex: 1;
  align-items: center;
  justify-content: center;
  container-type: size;
  animation: rise 520ms var(--ease-out) both;
}
.board-box {
  width: min(100cqw, 100cqh, 520px);
  aspect-ratio: 1 / 1;
}
.guide {
  display: flex;
  width: 15rem;
  flex-shrink: 0;
  flex-direction: column;
  justify-content: space-between;
  overflow-y: auto;
  padding: 0.8rem 0 0.4rem;
}
.act {
  display: flex;
  width: 10rem;
  flex-direction: column;
  gap: 0.5rem;
  align-self: flex-end;
}
.promo {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.8rem;
  margin-top: 0.8rem;
}
</style>

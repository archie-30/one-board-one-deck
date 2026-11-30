<script setup lang="ts">
// 角力棋互動教學：4 課（走一格、三顆一起直走、三顆橫移、三推二把白子推下去）。你是黑子，照亮起來的彈珠選好、往對的方向走就過關。
import { computed, ref } from 'vue'
import { playSound } from '@/core/audio'
import { online } from '@/core/online'
import { myLook } from '@/core/profile'
import { S } from '@/data/strings'
import { CELLS, cellOf, legalMoves, lineOf, MARBLES, ownerOf, STEP, tryMove } from '@/engine/abalone/rules'
import Avatar from '@/ui/art/Avatar.vue'
import Btn from '@/ui/Btn.vue'
import GuideNote from '@/ui/GuideNote.vue'
import IconBtn from '@/ui/IconBtn.vue'
import AbaloneBoard from './AbaloneBoard.vue'

const emit = defineEmits<{ exit: []; play: []; rules: [] }>()
const T = S.abalone
const C = cellOf

interface Lesson {
  blacks: number[]
  whites: number[]
  /** 要選哪幾顆 */
  goal: number[]
  /** 往哪些方向走都算對 */
  dirs: number[]
}
// 方向：0 右、1 右上、2 左上、3 左、4 左下、5 右下
const LESSONS: Lesson[] = [
  { blacks: [C(0, 2)], whites: [C(0, -3), C(1, -3)], goal: [C(0, 2)], dirs: [1, 2] },
  { blacks: [C(0, 3), C(0, 2), C(0, 1)], whites: [C(0, -3), C(1, -3)], goal: [C(0, 3), C(0, 2), C(0, 1)], dirs: [2] },
  { blacks: [C(-1, 2), C(0, 2), C(1, 2)], whites: [C(0, -3), C(1, -3)], goal: [C(-1, 2), C(0, 2), C(1, 2)], dirs: [1, 2] },
  { blacks: [C(0, 0), C(1, 0), C(2, 0)], whites: [C(3, 0), C(4, 0)], goal: [C(0, 0), C(1, 0), C(2, 0)], dirs: [0] },
]

const step = ref(0)
const solved = ref(false)
const misses = ref(0)
const finished = ref(false)
const sel = ref<number[]>([])
const last = ref<[number, number, number][] | null>(null)
function build(): number[] {
  const l = LESSONS[step.value]
  const b = Array(CELLS).fill(-1)
  l.blacks.forEach((c, k) => (b[c] = k))
  l.whites.forEach((c, k) => (b[c] = MARBLES + k))
  return b
}
const board = ref<number[]>(build())
const lesson = computed(() => LESSONS[step.value])
const text = computed(() => T.tutorial[step.value])
const same = (a: readonly number[], b: readonly number[]) => a.length === b.length && a.every((x) => b.includes(x))
const dirs = computed(() => (solved.value || !sel.value.length ? [] : legalMoves({ board: board.value, turn: 0 }).filter((m) => same(m.cells, sel.value)).map((m) => m.dir)))
const hints = computed(() => (solved.value || finished.value ? [] : lesson.value.goal.filter((c) => !sel.value.includes(c))))

function wrong() {
  misses.value++
  playSound('error')
}
const own = (c: number) => board.value[c] >= 0 && ownerOf(board.value[c]) === 0
function pick(c: number) {
  if (solved.value || finished.value) return
  if (own(c)) {
    if (sel.value.includes(c)) {
      sel.value = sel.value.filter((x) => x !== c)
      return
    }
    // 跟選起來的同一條線（隔一格也行）：中間的一起選
    for (const s of sel.value) {
      for (let d = 0; d < 6; d++) {
        const path: number[] = []
        let at = STEP[s][d]
        while (at >= 0 && path.length < 3) {
          path.push(at)
          if (at === c) break
          at = STEP[at][d]
        }
        if (path[path.length - 1] !== c) continue
        const next = [...new Set([...sel.value, ...path])]
        const line = next.length <= 3 ? lineOf(next) : null
        if (line && next.every(own)) {
          sel.value = line.cells
          return playSound('piecePick')
        }
      }
    }
    sel.value = [c]
    playSound('piecePick')
    return
  }
  // 點旁邊的格子＝往那邊走
  const d = dirs.value.find((x) => sel.value.some((s) => STEP[s][x] === c))
  if (d !== undefined) go(d)
}
function go(d: number) {
  if (solved.value) return
  if (!same(sel.value, lesson.value.goal) || !lesson.value.dirs.includes(d)) return wrong()
  const m = tryMove(board.value, 0, sel.value, d)
  if (typeof m === 'string') return wrong()
  const b = board.value.slice()
  for (const [, from] of m) b[from] = -1
  for (const [id, , to] of m) if (to >= 0) b[to] = id
  board.value = b
  last.value = m
  sel.value = []
  solved.value = true
  playSound(m.some(([, , to]) => to < 0) ? 'capture' : 'stone')
  window.setTimeout(() => playSound('correct'), 300)
}
function swipe(c: number, d: number) {
  if (!sel.value.includes(c)) sel.value = [c]
  go(d)
}
function next() {
  if (step.value + 1 >= LESSONS.length) {
    finished.value = true
    return
  }
  step.value++
  solved.value = false
  misses.value = 0
  sel.value = []
  last.value = null
  board.value = build()
}
</script>

<template>
  <section class="gt">
    <div class="corner"><IconBtn icon="back" :label="S.common.back" @click="emit('exit')" /></div>
    <aside class="side">
      <span class="kid"><Avatar :look="myLook()" :mood="finished || solved ? 'happy' : misses ? 'shock' : 'think'" /></span>
    </aside>
    <div class="board-wrap">
      <div class="board-box">
        <AbaloneBoard
          :key="step"
          :board="board"
          :lost="[0, last?.some(([, , to]) => to < 0) ? 1 : 0]"
          :interactive="!solved && !finished"
          :selected="sel"
          :dirs="dirs"
          :hints="hints"
          :last="last"
          :can-drag="own"
          @pick="pick"
          @dir="go"
          @swipe="swipe"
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
  align-items: flex-end;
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
  /* 六角形棋盤比較寬；大螢幕上不跟著放到超大 */
  width: min(100cqw, 100cqh * 1.14, 520px);
  aspect-ratio: 122 / 107;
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
</style>

<script setup lang="ts">
// 四子棋互動教學：4 課（橫的連四、擋住直的、斜的也算、別在對方聽牌的正下方墊子）。
// 跟對局一樣：點一行先出現淡淡的子，再點一次才丟下去。你是紅子。
// 第 4 課如果丟到對方聽牌的正下方，藍子會接著丟上去連成四，再退回來讓你重來。
import { computed, ref, shallowRef } from 'vue'
import { playSound } from '@/core/audio'
import { online } from '@/core/online'
import { myLook } from '@/core/profile'
import { S } from '@/data/strings'
import { applyConnect4, createConnect4, landingRow, type Connect4State } from '@/engine/connect4/rules'
import Avatar from '@/ui/art/Avatar.vue'
import Btn from '@/ui/Btn.vue'
import GuideNote from '@/ui/GuideNote.vue'
import IconBtn from '@/ui/IconBtn.vue'
import Connect4Board from './Connect4Board.vue'

const emit = defineEmits<{ exit: []; play: []; rules: [] }>()
const T = S.connect4

interface Lesson {
  /** 棋盤：R 紅、B 藍、. 空，第一行是最上面那一列 */
  rows: string[]
  /** 丟哪幾行算對 */
  goals: number[]
  /** 丟這一行會讓藍子接著丟上去贏（示範給你看） */
  trap?: number
}
const LESSONS: Lesson[] = [
  { rows: ['.......', '.......', '.......', '.......', '.B.B...', 'BRRR.B.'], goals: [4] },
  { rows: ['.......', '.......', '.......', '..B....', '..B.R..', '.RB.R..'], goals: [2] },
  { rows: ['.......', '.......', '.......', '..RB...', '.RBB...', 'RBBR...'], goals: [3] },
  { rows: ['.......', '.......', '.......', '.......', 'BBB....', 'RBR..RR'], goals: [0, 1, 2, 4, 5, 6], trap: 3 },
]

const step = ref(0)
const solved = ref(false)
const misses = ref(0)
const finished = ref(false)
const busy = ref(false)
const chosen = ref(-1)
function build(): Connect4State {
  const l = LESSONS[step.value]
  const cells = l.rows.join('').split('').map((ch) => (ch === 'R' ? 0 : ch === 'B' ? 1 : -1))
  return { ...createConnect4(), cells }
}
const state = shallowRef<Connect4State>(build())
const lesson = computed(() => LESSONS[step.value])
const text = computed(() => T.tutorial[step.value])
const hints = computed(() => (solved.value || finished.value ? [] : lesson.value.goals))

function pick(c: number) {
  if (solved.value || finished.value || busy.value || landingRow(state.value.cells, c) < 0) return
  if (chosen.value !== c) {
    chosen.value = c
    playSound('stonePick')
    return
  }
  chosen.value = -1
  const before = state.value
  const r = applyConnect4(before, { type: 'drop', col: c })
  if (!r.ok) return
  state.value = r.state
  playSound('stone')
  if (!lesson.value.goals.includes(c)) {
    // 丟錯了：先讓你看到（陷阱那一課藍子接著踩上去），再退回來
    misses.value++
    busy.value = true
    let back = 800
    if (c === lesson.value.trap) {
      window.setTimeout(() => {
        const t = applyConnect4(state.value, { type: 'drop', col: c })
        if (t.ok) state.value = t.state
        playSound('stone')
      }, 650)
      back = 2000
    }
    window.setTimeout(() => playSound('error'), back - 500)
    window.setTimeout(() => {
      state.value = before
      busy.value = false
    }, back)
    return
  }
  solved.value = true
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
  chosen.value = -1
  state.value = build()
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
        <Connect4Board
          :key="step"
          :cells="state.cells"
          :interactive="!solved && !finished && !busy"
          :preview="chosen >= 0 ? { col: chosen, side: 0 } : null"
          :hints="hints"
          :last="state.last ? state.last.cell : null"
          :line="state.line"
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
  /* 7 × 6 的棋盤（長寬比約 1.17）：大螢幕上不跟著放到超大 */
  width: min(100cqw, 117cqh, 540px);
  aspect-ratio: 74 / 63;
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

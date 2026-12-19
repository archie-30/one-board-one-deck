<script setup lang="ts">
// 十三隻互動教學：四關（鐵支放尾墩、同花放中墩剩下自動補頭墩、把倒水改好、六對半報到）。
// 畫面簡化成「桌上三墩格子＋你的手牌」；點手牌選起來、點一墩放進去，點放好的牌拿回手上（跟對局一樣）。
import { computed, ref } from 'vue'
import { playSound } from '@/core/audio'
import { reducedMotion } from '@/core/motion'
import { myLook } from '@/core/profile'
import { online } from '@/core/online'
import { S } from '@/data/strings'
import { evalHand, makeCard, QUADS, FLUSH, RANK_LABELS, rankOf, ROW_SIZES, rowsProblem, sortHand, suitOf, type Card, type Rows } from '@/engine/thirteen/rules'
import Avatar from '@/ui/art/Avatar.vue'
import CardArt from '@/ui/art/Card.vue'
import Btn from '@/ui/Btn.vue'
import GuideNote from '@/ui/GuideNote.vue'
import IconBtn from '@/ui/IconBtn.vue'

const emit = defineEmits<{ exit: []; play: []; rules: [] }>()
const T = S.thirteen
// 花色：0 梅花 1 方塊 2 紅心 3 黑桃
const C = makeCard

interface Lesson {
  hand: Card[]
  rows: Rows
  want: 'tail' | 'mid' | 'fix' | 'declare'
}
const L1_HAND = [C(3, 9), C(2, 9), C(1, 9), C(0, 9), C(0, 3), C(2, 2), C(2, 5), C(2, 8), C(2, 11), C(2, 13), C(3, 12), C(1, 12), C(0, 4)]
const LESSONS: Lesson[] = [
  { hand: L1_HAND, rows: [[], [], []], want: 'tail' },
  { hand: L1_HAND, rows: [[], [], [C(3, 9), C(2, 9), C(1, 9), C(0, 9), C(0, 3)]], want: 'mid' },
  {
    hand: [C(3, 1), C(2, 1), C(0, 7), C(3, 5), C(1, 5), C(0, 8), C(2, 10), C(3, 13), C(1, 3), C(0, 4), C(0, 5), C(3, 6), C(2, 7)],
    rows: [
      [C(3, 1), C(2, 1), C(0, 7)],
      [C(3, 5), C(1, 5), C(0, 8), C(2, 10), C(3, 13)],
      [C(1, 3), C(0, 4), C(0, 5), C(3, 6), C(2, 7)],
    ],
    want: 'fix',
  },
  { hand: [C(3, 1), C(2, 1), C(1, 3), C(0, 3), C(3, 5), C(2, 5), C(1, 7), C(0, 7), C(3, 9), C(2, 9), C(1, 11), C(0, 11), C(3, 13)], rows: [[], [], []], want: 'declare' },
]

const step = ref(0)
const solved = ref(false)
const misses = ref(0)
const finished = ref(false)
const selected = ref<Card[]>([])
const rows = ref<Rows>(copyRows(LESSONS[0].rows))
const text = computed(() => T.tutorial[step.value])
const lesson = computed(() => LESSONS[step.value])
const hand = computed(() => sortHand(lesson.value.hand.filter((c) => !rows.value.flat().includes(c))))
const full = computed(() => rows.value.every((r, k) => r.length === ROW_SIZES[k]))
const foul = computed(() => (full.value ? rowsProblem(rows.value) : null))
const labels = computed(() => rows.value.map((r, k) => (r.length === ROW_SIZES[k] ? T.handNames[evalHand(r).type] : '')))
const message = ref('')

function copyRows(r: Rows): Rows {
  return r.map((x) => x.slice()) as Rows
}
const handEls = new Map<Card, HTMLElement>()
function shake(cs: readonly Card[]) {
  if (reducedMotion()) return
  for (const c of cs) handEls.get(c)?.animate([{ transform: 'none' }, { transform: 'translateX(-0.3rem) rotate(-3deg)' }, { transform: 'translateX(0.3rem) rotate(3deg)' }, { transform: 'none' }], { duration: 340 })
}
function miss(cs: readonly Card[] = selected.value) {
  misses.value++
  shake(cs)
  playSound('error')
}
function tap(c: Card) {
  if (solved.value || finished.value) return
  selected.value = selected.value.includes(c) ? selected.value.filter((x) => x !== c) : [...selected.value, c]
  message.value = ''
  playSound('cardPick')
}
/** 點放好的牌：拿回手上（第 1、2、4 關不能動已經放好的） */
function tapPlaced(c: Card) {
  if (solved.value || finished.value) return
  if (lesson.value.want !== 'fix') return miss([])
  rows.value = rows.value.map((r) => r.filter((x) => x !== c)) as Rows
  message.value = ''
  playSound('cardPick')
}
function tapRow(k: number) {
  if (solved.value || finished.value || !selected.value.length) return
  const sel = selected.value
  const w = lesson.value.want
  if (w === 'tail' && (k !== 2 || sel.length !== 5 || evalHand(sel).type !== QUADS)) return miss()
  if (w === 'mid' && (k !== 1 || sel.length !== 5 || evalHand(sel).type !== FLUSH)) return miss()
  if (w === 'declare') return miss()
  if (rows.value[k].length + sel.length > ROW_SIZES[k]) {
    message.value = T.slotFull
    return miss()
  }
  const next = copyRows(rows.value)
  next[k] = sortHand([...next[k], ...sel])
  selected.value = []
  playSound('card')
  // 兩墩放滿：剩下的自動放進最後一墩
  const open = [0, 1, 2].filter((j) => next[j].length < ROW_SIZES[j])
  const rest = lesson.value.hand.filter((c) => !next.flat().includes(c))
  if (open.length === 1 && next[open[0]].length + rest.length === ROW_SIZES[open[0]]) next[open[0]] = sortHand([...next[open[0]], ...rest])
  rows.value = next
  if (w === 'tail' || w === 'mid') win()
}
function confirm() {
  if (solved.value) return
  if (lesson.value.want !== 'fix' || !full.value || foul.value) return miss([])
  win()
}
function clearRows() {
  if (solved.value || lesson.value.want !== 'fix') return
  rows.value = [[], [], []]
  selected.value = []
  playSound('collect')
}
function declare() {
  if (solved.value) return
  if (lesson.value.want !== 'declare') return miss([])
  win()
}
function win() {
  solved.value = true
  message.value = ''
  window.setTimeout(() => playSound('correct'), 250)
}
function next() {
  if (step.value + 1 >= LESSONS.length) {
    finished.value = true
    playSound('correct')
    return
  }
  step.value++
  rows.value = copyRows(LESSONS[step.value].rows)
  solved.value = false
  misses.value = 0
  selected.value = []
  message.value = ''
}
/** 答錯兩次：提示該選哪幾張 */
const hint = computed(() => {
  if (solved.value || misses.value < 2) return []
  const w = lesson.value.want
  if (w === 'tail') return hand.value.filter((c) => rankOf(c) === 9 || c === C(0, 3))
  if (w === 'mid') return hand.value.filter((c) => suitOf(c) === 2)
  return []
})
const status = computed(() => message.value || (foul.value && foul.value !== 'count' ? T.foul[foul.value] : ''))
const rankText = (c: Card) => RANK_LABELS[rankOf(c)]
</script>

<template>
  <section class="tt">
    <div class="corner"><IconBtn icon="back" :label="S.common.back" @click="emit('exit')" /></div>
    <aside class="side">
      <span class="kid"><Avatar :look="myLook()" :mood="finished || solved ? 'happy' : misses ? 'shock' : 'think'" /></span>
    </aside>
    <div class="mid">
      <div :key="`t${step}`" class="table">
        <span class="t-label lab">TABLE</span>
        <div v-for="k in 3" :key="k" class="row" :class="{ live: selected.length && !solved }" @click="tapRow(k - 1)">
          <span class="rname t-black">{{ T.rowNames[k - 1] }}</span>
          <span class="slots">
            <span v-for="i in ROW_SIZES[k - 1]" :key="i" class="slot">
              <button v-if="rows[k - 1][i - 1] !== undefined" class="pcard" @click.stop="tapPlaced(rows[k - 1][i - 1])">
                <svg viewBox="-2 -2 78 108"><CardArt :rank="rankText(rows[k - 1][i - 1])" :suit="suitOf(rows[k - 1][i - 1])" :shadow="false" /></svg>
              </button>
            </span>
          </span>
          <span class="rtype t-black" :class="{ bad: foul && ((foul === 'headOverMid' && k < 3) || (foul === 'midOverTail' && k > 1)) }">{{ labels[k - 1] }}</span>
        </div>
        <p class="st t-black">{{ status }}</p>
      </div>
      <div :key="`h${step}`" class="hand">
        <button
          v-for="(c, i) in hand"
          :key="c"
          :ref="(el) => (el ? handEls.set(c, el as HTMLElement) : handEls.delete(c))"
          class="hcard deal"
          :class="{ sel: selected.includes(c), hint: hint.includes(c) }"
          :style="{ '--d': `${150 + i * 45}ms`, zIndex: i }"
          @click="tap(c)"
        >
          <svg viewBox="-2 -2 78 108"><CardArt :rank="rankText(c)" :suit="suitOf(c)" /></svg>
        </button>
      </div>
    </div>
    <aside class="guide">
      <GuideNote v-if="!finished" :step="step" :total="LESSONS.length" :text="text.text" :ok="text.ok" :solved="solved" :misses="misses" />
      <div v-else class="pop">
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
        <template v-else>
          <Btn v-if="lesson.want === 'declare'" tone="yellow" block :class="{ hintbtn: misses >= 2 }" @click="declare">{{ T.declare(T.specialNames.sixPairs) }}</Btn>
          <Btn v-if="lesson.want === 'fix'" size="sm" block @click="clearRows">{{ T.clear }}</Btn>
          <Btn tone="red" block :disabled="!full || !!foul" @click="confirm">{{ T.confirm }}</Btn>
        </template>
      </div>
    </aside>
  </section>
</template>

<style scoped>
.tt {
  position: relative;
  display: flex;
  height: 100%;
  gap: 1rem;
  padding: 0.6rem 1.2rem;
}
.side {
  display: flex;
  width: 4.5rem;
  flex-shrink: 0;
  flex-direction: column;
  justify-content: flex-end;
  align-items: center;
  padding-bottom: 1rem;
}
.kid {
  display: block;
  width: 4rem;
  height: 4rem;
}
.kid :deep(svg) {
  width: 100%;
  height: 100%;
}
.mid {
  display: flex;
  min-width: 0;
  flex: 1.6;
  flex-direction: column;
  justify-content: center;
  gap: 0.7rem;
  animation: rise 520ms var(--ease-out) both;
}
.table {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
  padding: 0.7rem 0.6rem 0.2rem;
  border: 0.14rem solid var(--color-ink);
  background-image: radial-gradient(color-mix(in srgb, var(--color-ink) 10%, transparent) 30%, transparent 32%);
  background-size: 0.5rem 0.5rem;
}
.lab {
  position: absolute;
  left: 0.5rem;
  top: -0.55rem;
  padding: 0 0.4rem;
  background: var(--color-paper);
}
.row {
  display: grid;
  grid-template-columns: 3rem 1fr 3.6rem;
  align-items: center;
  gap: 0.4rem;
}
.row.live {
  cursor: pointer;
}
@media (hover: hover) and (pointer: fine) {
  .row.live:hover {
    background: color-mix(in srgb, var(--color-yellow) 22%, transparent);
  }
}
.rname {
  font-size: 0.75rem;
  color: var(--color-ink-2);
  text-align: right;
}
.rtype {
  font-size: 0.75rem;
  color: var(--color-blue);
  white-space: nowrap;
}
.rtype.bad {
  color: var(--color-red);
}
.slots {
  display: flex;
  justify-content: center;
  gap: 0.2rem;
}
.slot {
  display: block;
  width: 2.1rem;
  aspect-ratio: 78 / 108;
  border: 0.1rem dashed color-mix(in srgb, var(--color-ink) 35%, transparent);
  border-radius: 8%;
}
.pcard {
  display: block;
  width: 100%;
  padding: 0;
  animation: t-pop 300ms var(--ease-back) both;
}
.pcard svg {
  display: block;
  width: 100%;
}
@keyframes t-pop {
  from {
    opacity: 0;
    transform: scale(0.6);
  }
}
.st {
  min-height: 1.3rem;
  font-size: 0.85rem;
  text-align: center;
  color: var(--color-red);
}
.hand {
  display: flex;
  justify-content: center;
  padding-top: 0.6rem;
}
.hcard {
  position: relative;
  width: 2.9rem;
  margin-left: -0.9rem;
  padding: 0;
  transition: transform 160ms var(--ease-out);
}
.hcard:first-child {
  margin-left: 0;
}
.hcard svg {
  display: block;
  width: 100%;
}
.hcard.sel {
  transform: translateY(-0.6rem);
}
@media (hover: hover) and (pointer: fine) {
  .hcard:not(.sel):hover {
    transform: translateY(-0.25rem);
  }
}
.hcard.deal {
  animation: deal 380ms var(--ease-out) var(--d) both;
}
@keyframes deal {
  from {
    opacity: 0;
    transform: translateY(2rem) rotate(8deg);
  }
}
.hcard.sel::after,
.hcard.hint::after {
  content: '';
  position: absolute;
  inset: -0.15rem;
  border: 0.16rem solid var(--color-red);
  border-radius: 0.4rem;
  pointer-events: none;
}
.hcard.hint:not(.sel)::after {
  border-color: var(--color-blue);
  animation: breathe 1.4s ease-in-out infinite;
}
.hintbtn {
  animation: breathe 1.4s ease-in-out infinite;
}
@keyframes breathe {
  50% {
    transform: scale(1.05);
  }
}
.guide {
  display: flex;
  min-width: 13rem;
  flex: 1;
  flex-direction: column;
  justify-content: space-between;
  padding: 1rem 0 0.4rem;
}
.guide > :first-child {
  min-height: 0;
  overflow-y: auto;
}
.act {
  display: flex;
  width: 10rem;
  flex: none;
  flex-direction: column;
  gap: 0.5rem;
  align-self: flex-end;
  margin-top: 0.6rem;
}
@media (prefers-reduced-motion: reduce) {
  .hcard.deal,
  .pcard {
    animation: none;
  }
}
</style>

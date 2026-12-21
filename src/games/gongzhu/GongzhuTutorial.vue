<script setup lang="ts">
// 拱豬互動教學（九步）：一墩怎麼比大小、要跟花色、分數牌介紹、紅心能躲就躲、沒那個花色就墊（把豬丟出去）、搶羊、
// 算分兩題（變壓器、豬羊抵掉）、整場怎麼結束。
// 出牌的關：桌上已經有右家、對家、左家出的三張，你最後出；出完亮出這一墩誰吃、吃到幾分。
// 動畫：手牌一張張發上來、桌上的牌依序冒出；出的牌從手上飛到桌上；答錯晃一下。系統開「減少動態」時都不動。
import { computed, nextTick, ref } from 'vue'
import { playSound } from '@/core/audio'
import { reducedMotion } from '@/core/motion'
import { myLook } from '@/core/profile'
import { online } from '@/core/online'
import { S } from '@/data/strings'
import { canPlayCard, createGongzhu, isScoreCard, makeCard, PIG, RANK_LABELS, rankOf, scoreTaken, SHEEP, suitOf, TRANSFORMER, trickWinner, type Card, type GongzhuState } from '@/engine/gongzhu/rules'
import Avatar from '@/ui/art/Avatar.vue'
import CardArt from '@/ui/art/Card.vue'
import Btn from '@/ui/Btn.vue'
import GuideNote from '@/ui/GuideNote.vue'
import IconBtn from '@/ui/IconBtn.vue'

const emit = defineEmits<{ exit: []; play: []; rules: [] }>()
const T = S.gongzhu
const U = T.tut
const C = makeCard
const H = (r: number) => C(2, r)

type Lesson =
  | { kind: 'play'; trick: Card[]; hand: Card[]; want: (c: Card) => boolean }
  | { kind: 'chart' }
  | { kind: 'quiz'; taken: Card[]; choices: number[]; answer: number }
  | { kind: 'end' }
const LESSONS: Lesson[] = [
  { kind: 'play', trick: [C(0, 5), C(0, 9), C(0, 11)], hand: [C(0, 13), C(0, 3), C(1, 4), H(2)], want: (c) => c === C(0, 13) },
  { kind: 'play', trick: [C(1, 8), C(1, 12), C(1, 2)], hand: [C(1, 3), C(0, 1), C(3, 13), H(4)], want: (c) => c === C(1, 3) },
  { kind: 'chart' },
  { kind: 'play', trick: [H(9), H(3), H(11)], hand: [H(13), H(5), C(1, 9), C(0, 4)], want: (c) => c === H(5) },
  { kind: 'play', trick: [C(1, 13), C(1, 3), C(1, 7)], hand: [PIG, H(1), C(0, 2), C(0, 9)], want: (c) => c === PIG },
  { kind: 'play', trick: [C(1, 3), SHEEP, C(1, 8)], hand: [C(1, 13), C(1, 5), C(0, 9), H(3)], want: (c) => c === C(1, 13) },
  { kind: 'quiz', taken: [H(13), H(5), TRANSFORMER], choices: [-50, -100, 50], answer: -100 },
  { kind: 'quiz', taken: [PIG, SHEEP, H(12)], choices: [-130, -30, 70], answer: -30 },
  { kind: 'end' },
]
/** 分數牌一覽：牌、寫在下面的分數 */
const CHART: { cards: Card[]; label: string; name?: string }[][] = [
  [
    { cards: [H(1)], label: '-50' },
    { cards: [H(13)], label: '-40' },
    { cards: [H(12)], label: '-30' },
    { cards: [H(11)], label: '-20' },
    { cards: [H(10), H(5)], label: `${U.each} -10` },
    { cards: [H(4), H(2)], label: U.zero },
  ],
  [
    { cards: [PIG], label: '-100', name: T.cards.pig },
    { cards: [SHEEP], label: '+100', name: T.cards.sheep },
    { cards: [TRANSFORMER], label: '×2', name: T.cards.transformer },
  ],
]
/** 最後一步的總分表（預設超速模式 ±500：對家到 -500，整場結束，右家總分最高） */
const TOTALS = [-230, 60, -520, -150]

const step = ref(0)
const solved = ref(false)
const misses = ref(0)
const finished = ref(false)
const selected = ref<Card | null>(null)
const played = ref<Card | null>(null)
const wrong = ref<number | null>(null)
const lesson = computed(() => LESSONS[step.value])
const state = ref<GongzhuState>(build(0))
const text = computed(() => T.tutorial[step.value])
const hand = computed(() => state.value.hands[0].filter((c) => c !== played.value))
const playLesson = computed(() => (lesson.value.kind === 'play' ? lesson.value : null))
const quiz = computed(() => (lesson.value.kind === 'quiz' ? lesson.value : null))

function build(n: number): GongzhuState {
  const l = LESSONS[n]
  if (l.kind !== 'play') return createGongzhu([[], [], [], []])
  const s = createGongzhu([l.hand, [l.trick[0]], [l.trick[1]], [l.trick[2]]])
  // 桌上已經出了三張：右家、對家、左家，最後輪到你
  return { ...s, first: false, turn: 0, trick: l.trick.map((card, i) => ({ player: i + 1, card })) }
}
const seatName = (p: number) => (p === 0 ? S.common.you : U.seats[p - 1])
const fmt = (n: number) => (n > 0 ? `+${n}` : String(n))
/** 出完之後：這一墩誰吃、吃到幾分 */
const outcome = computed(() => {
  if (played.value === null) return null
  const plays = [...state.value.trick, { player: 0, card: played.value }]
  const w = trickWinner(plays)
  const pts = scoreTaken(plays.map((t) => t.card).filter(isScoreCard), { hearts: 'tw' })
  return { winner: w, card: plays.find((t) => t.player === w)!.card, text: U.took(seatName(w), fmt(pts)) }
})

const handEls = new Map<Card, HTMLElement>()
const tableEl = ref<HTMLElement>()
const EASE = 'cubic-bezier(.22,1,.36,1)'
function shake(el: HTMLElement | null | undefined) {
  if (!el || reducedMotion()) return
  el.animate([{ transform: 'none' }, { transform: 'translateX(-0.35rem) rotate(-3deg)' }, { transform: 'translateX(0.35rem) rotate(3deg)' }, { transform: 'translateX(-0.2rem)' }, { transform: 'none' }], { duration: 360 })
}

function tap(c: Card) {
  if (solved.value || finished.value) return
  // 選起來的牌再點一下＝放回去（取消選取）
  if (selected.value === c) {
    selected.value = null
    playSound('cardPick')
    return
  }
  selected.value = c
  message.value = ''
  playSound('cardPick')
}
function confirm() {
  const c = selected.value
  const l = playLesson.value
  if (c === null || solved.value || !l) return
  const err = canPlayCard(state.value, 0, c)
  if (err || !l.want(c)) {
    misses.value++
    shake(handEls.get(c))
    selected.value = null
    playSound('error')
    message.value = err ? T.errors[err] : ''
    return
  }
  message.value = ''
  const from = handEls.get(c)?.getBoundingClientRect()
  played.value = c
  selected.value = null
  solved.value = true
  playSound('card')
  if (!from || reducedMotion()) return
  void nextTick(() => {
    const to = tableEl.value?.querySelector('.mine')
    if (!to) return
    const r = to.getBoundingClientRect()
    const dx = from.left + from.width / 2 - (r.left + r.width / 2)
    const dy = from.top + from.height / 2 - (r.top + r.height / 2)
    ;(to as HTMLElement).animate([{ transform: `translate(${dx}px, ${dy}px) scale(${from.width / r.width}) rotate(-6deg)` }, { transform: 'scale(1.06)', offset: 0.85 }, { transform: 'none' }], { duration: 520, easing: EASE })
  })
}
const choiceEls: HTMLElement[] = []
function answer(v: number, i: number) {
  const q = quiz.value
  if (!q || solved.value) return
  if (v !== q.answer) {
    misses.value++
    wrong.value = i
    shake(choiceEls[i])
    playSound('error')
    return
  }
  wrong.value = null
  solved.value = true
  playSound('correct')
}
const message = ref('')
function next() {
  if (step.value + 1 >= LESSONS.length) {
    finished.value = true
    playSound('correct')
    return
  }
  step.value++
  state.value = build(step.value)
  played.value = null
  // 介紹的頁（分數牌、總分）直接就能按下一步
  solved.value = lesson.value.kind === 'chart' || lesson.value.kind === 'end'
  misses.value = 0
  selected.value = null
  wrong.value = null
  message.value = ''
}
const hint = computed(() => {
  const l = playLesson.value
  return l && !solved.value && misses.value >= 2 ? hand.value.filter((c) => l.want(c)) : []
})
/** 牌的大小：同花色比，A 最大、2 最小 */
const ORDER = ['A', 'K', 'Q', 'J', '10', '9', '8', '7', '6', '5', '4', '3', '2']
const special = (c: Card) => (c === PIG ? T.cards.pig : c === SHEEP ? T.cards.sheep : c === TRANSFORMER ? T.cards.transformer : '')
const best = Math.max(...TOTALS)
</script>

<template>
  <section class="gt">
    <div class="corner"><IconBtn icon="back" :label="S.common.back" @click="emit('exit')" /></div>
    <aside class="side">
      <span class="kid"><Avatar :look="myLook()" :mood="finished || solved ? 'happy' : misses ? 'shock' : 'think'" /></span>
    </aside>
    <div class="mid">
      <!-- 出牌的關 -->
      <template v-if="playLesson">
        <div class="order">
          <b class="ot">{{ T.order.title }}</b>
          <span class="oe">{{ T.order.big }}</span>
          <span v-for="(r, i) in ORDER" :key="r" class="or t-slab" :style="{ '--d': `${i * 40}ms` }">{{ r }}</span>
          <span class="oe">{{ T.order.small }}</span>
        </div>
        <div :key="`t${step}`" ref="tableEl" class="table">
          <span class="t-label lab">TABLE</span>
          <span v-for="(t, i) in state.trick" :key="t.card" class="tc appear" :class="{ win: outcome?.card === t.card }" :style="{ '--d': `${i * 120}ms` }">
            <svg viewBox="-2 -2 78 108"><CardArt :rank="RANK_LABELS[rankOf(t.card)]" :suit="suitOf(t.card)" :shadow="false" /></svg>
            <em v-if="special(t.card)" class="sp">{{ special(t.card) }}</em>
            <em class="who">{{ U.seats[i] }}</em>
          </span>
          <span v-if="played !== null" class="tc mine" :class="{ win: outcome?.card === played }">
            <svg viewBox="-2 -2 78 108"><CardArt :rank="RANK_LABELS[rankOf(played)]" :suit="suitOf(played)" :shadow="false" /></svg>
            <em class="who you">{{ S.common.you }}</em>
          </span>
          <span v-else class="tc slot"><em class="who you">{{ S.common.you }}</em></span>
        </div>
        <p class="msg" :class="{ on: !!message || !!outcome, res: !!outcome && !message }">{{ message || outcome?.text }}</p>
        <TransitionGroup :key="`h${step}`" tag="div" name="hc" class="hand">
          <button
            v-for="(c, i) in hand"
            :key="c"
            :ref="(el) => (el ? handEls.set(c, el as HTMLElement) : handEls.delete(c))"
            class="hcard deal"
            :class="{ sel: selected === c, hint: hint.includes(c) }"
            :style="{ '--d': `${250 + i * 90}ms` }"
            @click="tap(c)"
          >
            <svg viewBox="-2 -2 78 108"><CardArt :rank="RANK_LABELS[rankOf(c)]" :suit="suitOf(c)" /></svg>
          </button>
        </TransitionGroup>
      </template>

      <!-- 分數牌一覽 -->
      <div v-else-if="lesson.kind === 'chart'" :key="`c${step}`" class="chart">
        <div v-for="(row, ri) in CHART" :key="ri" class="crow">
          <b v-if="ri === 0" class="ctitle">{{ U.hearts }}</b>
          <span v-for="(it, k) in row" :key="k" class="citem appear" :class="{ big: ri === 1 }" :style="{ '--d': `${(ri * 6 + k) * 90}ms` }">
            <span class="cc">
              <svg v-for="c in it.cards" :key="c" viewBox="-2 -2 78 108"><CardArt :rank="RANK_LABELS[rankOf(c)]" :suit="suitOf(c)" :shadow="false" /></svg>
            </span>
            <em v-if="it.name" class="sp">{{ it.name }}</em>
            <b class="cv t-slab" :class="{ neg: it.label.includes('-'), pos: it.label.startsWith('+') }">{{ it.label }}</b>
          </span>
        </div>
        <p class="cnote">{{ U.others }}</p>
      </div>

      <!-- 算分 -->
      <div v-else-if="quiz" :key="`q${step}`" class="quiz">
        <span class="t-label">{{ U.takenLabel }}</span>
        <div class="qcards">
          <span v-for="(c, i) in quiz.taken" :key="c" class="tc appear" :style="{ '--d': `${i * 120}ms` }">
            <svg viewBox="-2 -2 78 108"><CardArt :rank="RANK_LABELS[rankOf(c)]" :suit="suitOf(c)" :shadow="false" /></svg>
            <em v-if="special(c)" class="sp">{{ special(c) }}</em>
          </span>
        </div>
        <b class="qask">{{ U.ask }}</b>
        <div class="choices">
          <button
            v-for="(v, i) in quiz.choices"
            :key="v"
            :ref="(el) => el && (choiceEls[i] = el as HTMLElement)"
            class="choice t-slab appear"
            :class="{ right: solved && v === quiz.answer, bad: wrong === i && !solved }"
            :style="{ '--d': `${400 + i * 90}ms` }"
            :disabled="solved"
            @click="answer(v, i)"
          >
            {{ fmt(v) }}
          </button>
        </div>
      </div>

      <!-- 整場怎麼結束：總分表 -->
      <div v-else :key="`e${step}`" class="totals">
        <span class="t-label">{{ U.totalTitle }}</span>
        <div v-for="(v, p) in TOTALS" :key="p" class="trow appear" :class="{ top: v === best, out: v <= -500 }" :style="{ '--d': `${p * 110}ms` }">
          <span class="tn t-black">{{ seatName(p) }}</span>
          <span class="tv t-slab">{{ fmt(v) }}</span>
          <em v-if="v <= -500" class="tag red">{{ U.reached }}</em>
          <em v-else-if="v === best" class="tag">{{ U.winner }}</em>
        </div>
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
        <Btn v-else-if="playLesson" tone="red" size="lg" arrow block :disabled="selected === null" @click="confirm">{{ T.play }}</Btn>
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
  width: 5.5rem;
  flex-shrink: 0;
  flex-direction: column;
  justify-content: flex-end;
  align-items: center;
  padding-bottom: 1rem;
}
.kid {
  display: block;
  width: 4.4rem;
  height: 4.4rem;
}
.kid :deep(svg) {
  width: 100%;
  height: 100%;
}
.mid {
  container-type: inline-size;
  display: flex;
  min-width: 0;
  flex: 1.6;
  flex-direction: column;
  justify-content: center;
  gap: 0.6rem;
  animation: rise 520ms var(--ease-out) both;
}
.table {
  position: relative;
  display: flex;
  justify-content: center;
  align-items: center;
  gap: 0.8rem;
  min-height: 8.2rem;
  padding: 1rem 0.6rem 1.3rem;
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
.tc {
  position: relative;
  width: 3.9rem;
  height: 5.4rem;
}
.tc svg {
  display: block;
  width: 100%;
  height: 100%;
}
.tc.slot {
  border: 0.08rem dashed var(--color-ink-3);
  border-radius: 0.35rem;
}
.tc em {
  position: absolute;
  left: 50%;
  bottom: -1.15rem;
  translate: -50% 0;
  font-style: normal;
  font-size: 0.7rem;
  font-weight: 900;
  white-space: nowrap;
}
.tc .sp {
  padding: 0 0.3rem;
  background: var(--color-yellow);
  color: var(--on-yellow, var(--color-ink));
}
.tc .you {
  color: var(--color-red);
}
.tc.appear {
  animation: t-pop 380ms var(--ease-back) var(--d) both;
}
@keyframes t-pop {
  from {
    opacity: 0;
    transform: scale(0.6);
  }
}
.msg {
  min-height: 1.2rem;
  text-align: center;
  font-size: 0.8rem;
  font-weight: 900;
  color: var(--color-red);
  opacity: 0;
  transition: opacity 160ms;
}
.msg.on {
  opacity: 1;
}
.hcard.deal {
  animation: deal 420ms var(--ease-out) var(--d) both;
}
@keyframes deal {
  from {
    opacity: 0;
    transform: translateY(2.2rem) rotate(8deg);
  }
}
.hc-move {
  transition: transform 320ms var(--ease-out);
}
.hc-leave-active {
  position: absolute;
  opacity: 0;
}
.hand {
  display: flex;
  justify-content: center;
  gap: 0.5rem;
}
.hcard {
  position: relative;
  width: 3.4rem;
  padding: 0;
  /* 選起／放回用 translate（發牌動畫佔著 transform，用 transform 會直接跳過去、沒有動畫） */
  transition: translate 220ms var(--ease-out);
}
.hcard svg {
  display: block;
  width: 100%;
}
.hcard.sel {
  translate: 0 -0.6rem;
}
@media (hover: hover) and (pointer: fine) {
  .hcard:not(.sel):hover {
    translate: 0 -0.25rem;
  }
}
.order {
  display: flex;
  justify-content: center;
  align-items: baseline;
  gap: 0.36rem;
  white-space: nowrap;
}
.ot {
  margin-right: 0.3rem;
  font-size: 0.8rem;
  font-weight: 900;
}
.oe {
  font-size: 0.66rem;
  font-weight: 900;
  color: var(--color-ink-3);
}
.or {
  font-size: 0.86rem;
  animation: t-pop 300ms var(--ease-back) var(--d) both;
}
/* 窄的時候標題收起來，只留「大 A K … 2 小」 */
@container (max-width: 21rem) {
  .ot {
    display: none;
  }
  .order {
    gap: 0.26rem;
  }
}
@media (prefers-reduced-motion: reduce) {
  .tc.appear,
  .or,
  .hcard.deal {
    animation: none;
  }
}
.hcard.sel::after,
.hcard.hint::after {
  content: '';
  position: absolute;
  inset: -0.2rem;
  border: 0.18rem solid var(--color-red);
  border-radius: 0.5rem;
  pointer-events: none;
}
.hcard.hint:not(.sel)::after {
  border-color: var(--color-blue);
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

/* 這一墩：誰出的、誰最大 */
.tc .who {
  bottom: auto;
  top: -1.15rem;
  font-size: 0.62rem;
  color: var(--color-ink-2);
}
.tc .who.you {
  color: var(--color-red);
}
.tc.win::after {
  content: '';
  position: absolute;
  inset: -0.22rem;
  border: 0.18rem solid var(--color-yellow);
  border-radius: 0.5rem;
  box-shadow: 0 0 0 0.1rem var(--color-ink);
  pointer-events: none;
  animation: t-pop 360ms var(--ease-back) 520ms both;
}
.table {
  padding-top: 1.5rem;
}
.msg.res {
  color: var(--color-ink);
}
.chart,
.quiz,
.totals {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.7rem;
}
.crow {
  display: flex;
  align-items: flex-end;
  justify-content: center;
  gap: 0.7rem;
}
.ctitle {
  align-self: center;
  white-space: nowrap;
  font-size: 0.8rem;
  font-weight: 900;
}
.citem {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.15rem;
}
.cc {
  display: flex;
}
.cc svg {
  display: block;
  width: 2.5rem;
}
.cc svg + svg {
  margin-left: -1.4rem;
}
.citem.big .cc svg {
  width: 3.3rem;
}
.citem .sp {
  padding: 0 0.3rem;
  background: var(--color-yellow);
  color: var(--on-yellow, var(--color-ink));
  font-style: normal;
  font-size: 0.7rem;
  font-weight: 900;
}
.cv {
  font-size: 0.95rem;
  white-space: nowrap;
}
.neg {
  color: var(--color-red);
}
.pos {
  color: var(--color-blue);
}
.cnote {
  font-size: 0.75rem;
  color: var(--color-ink-2);
}
.qcards {
  display: flex;
  gap: 0.8rem;
  padding-bottom: 1rem;
}
.qcards .tc em {
  bottom: -1.15rem;
}
.qask {
  font-size: 0.95rem;
  font-weight: 900;
}
.choices {
  display: flex;
  gap: 0.8rem;
}
.choice {
  min-width: 4.6rem;
  padding: 0.35rem 0.8rem;
  border: 0.14rem solid var(--color-ink);
  background: var(--color-card);
  box-shadow: 0.2rem 0.2rem 0 var(--color-ink);
  font-size: 1.15rem;
  transition:
    translate 120ms,
    box-shadow 120ms,
    background-color 200ms;
}
.choice:active:not(:disabled) {
  translate: 0.2rem 0.2rem;
  box-shadow: 0 0 0 var(--color-ink);
}
.choice.right {
  background: var(--color-yellow);
  color: var(--on-yellow, var(--color-ink));
}
.choice.bad {
  color: var(--color-red);
}
.choice:disabled:not(.right) {
  opacity: 0.45;
}
.totals {
  gap: 0.35rem;
}
.trow {
  display: flex;
  width: min(18rem, 100%);
  align-items: center;
  gap: 0.6rem;
  padding: 0.25rem 0.6rem;
  border-bottom: 0.07rem solid var(--color-ink);
}
.trow.top {
  background: rgb(255 194 26 / 0.32);
}
.tn {
  flex: 1;
  font-size: 0.9rem;
}
.tv {
  font-size: 1.05rem;
}
.trow.out .tv {
  color: var(--color-red);
}
.trow .tag {
  font-style: normal;
  font-size: 0.66rem;
  font-weight: 900;
}
.trow .tag.red {
  color: var(--color-red);
}
.appear {
  animation: t-pop 380ms var(--ease-back) var(--d) both;
}
@media (prefers-reduced-motion: reduce) {
  .appear,
  .tc.win::after {
    animation: none;
  }
}
</style>

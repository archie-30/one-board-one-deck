<script setup lang="ts">
// 拱豬互動教學：四關（有那個花色要跟、紅心能躲就躲、豬丟給吃這一墩的人、用大牌吃下有羊的那一墩）。
// 畫面簡化成「桌上這一墩＋你的手牌」，點牌選起、再按出牌（選起來的再點一次＝放回去）。上面一排是牌的大小（A 最大）。
// 動畫：手牌一張張發上來、桌上的牌依序冒出；出的牌從手上飛到桌上；答錯那張牌左右晃一下。系統開「減少動態」時都不動。
import { computed, nextTick, ref } from 'vue'
import { playSound } from '@/core/audio'
import { reducedMotion } from '@/core/motion'
import { myLook } from '@/core/profile'
import { online } from '@/core/online'
import { S } from '@/data/strings'
import { canPlayCard, createGongzhu, makeCard, PIG, RANK_LABELS, rankOf, SHEEP, suitOf, type Card, type GongzhuState } from '@/engine/gongzhu/rules'
import Avatar from '@/ui/art/Avatar.vue'
import CardArt from '@/ui/art/Card.vue'
import Btn from '@/ui/Btn.vue'
import GuideNote from '@/ui/GuideNote.vue'
import IconBtn from '@/ui/IconBtn.vue'

const emit = defineEmits<{ exit: []; play: []; rules: [] }>()
const T = S.gongzhu
const C = makeCard
const H = (r: number) => C(2, r)

interface Lesson {
  /** 桌上這一墩已經出的牌 */
  trick: Card[]
  hand: Card[]
  /** 對的答案 */
  want: (c: Card) => boolean
}
const LESSONS: Lesson[] = [
  { trick: [C(0, 8)], hand: [C(0, 3), C(1, 5), H(13), C(3, 4)], want: (c) => c === C(0, 3) },
  { trick: [H(9)], hand: [H(13), H(5), C(1, 9), C(0, 4)], want: (c) => c === H(5) },
  { trick: [C(3, 1), C(3, 6)], hand: [PIG, C(3, 4), C(1, 6), C(0, 7)], want: (c) => c === PIG },
  { trick: [C(1, 3), SHEEP, C(1, 8)], hand: [C(1, 13), C(1, 5), C(0, 9), H(3)], want: (c) => c === C(1, 13) },
]

const step = ref(0)
const solved = ref(false)
const misses = ref(0)
const finished = ref(false)
const selected = ref<Card | null>(null)
const played = ref<Card | null>(null)
const state = ref<GongzhuState>(build(0))
const text = computed(() => T.tutorial[step.value])
const lesson = computed(() => LESSONS[step.value])
const hand = computed(() => state.value.hands[0].filter((c) => c !== played.value))

function build(n: number): GongzhuState {
  const l = LESSONS[n]
  const others = [0, 1, 2].map((k) => l.trick[k] ?? C(0, 2 + k))
  const s = createGongzhu([l.hand, [others[0]], [others[1]], [others[2]]])
  // 桌上已經出了幾張：坐在你前面的人出的
  const trick = l.trick.map((card, i) => ({ player: 4 - l.trick.length + i, card }))
  return { ...s, first: false, turn: 0, trick }
}
const handEls = new Map<Card, HTMLElement>()
const tableEl = ref<HTMLElement>()
const EASE = 'cubic-bezier(.22,1,.36,1)'
function shake(c: Card) {
  if (reducedMotion()) return
  handEls.get(c)?.animate([{ transform: 'none' }, { transform: 'translateX(-0.35rem) rotate(-3deg)' }, { transform: 'translateX(0.35rem) rotate(3deg)' }, { transform: 'translateX(-0.2rem)' }, { transform: 'none' }], { duration: 360 })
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
  playSound('cardPick')
}
function confirm() {
  const c = selected.value
  if (c === null || solved.value) return
  const err = canPlayCard(state.value, 0, c)
  if (err || !lesson.value.want(c)) {
    misses.value++
    shake(c)
    selected.value = null
    playSound('error')
    if (err) message.value = T.errors[err]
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
  solved.value = false
  misses.value = 0
  selected.value = null
  message.value = ''
}
const hint = computed(() => (!solved.value && misses.value >= 2 ? hand.value.filter((c) => lesson.value.want(c)) : []))
/** 牌的大小：同花色比，A 最大、2 最小 */
const ORDER = ['A', 'K', 'Q', 'J', '10', '9', '8', '7', '6', '5', '4', '3', '2']
const special = (c: Card) => (c === PIG ? T.cards.pig : c === SHEEP ? T.cards.sheep : '')
</script>

<template>
  <section class="gt">
    <div class="corner"><IconBtn icon="back" :label="S.common.back" @click="emit('exit')" /></div>
    <aside class="side">
      <span class="kid"><Avatar :look="myLook()" :mood="finished || solved ? 'happy' : misses ? 'shock' : 'think'" /></span>
    </aside>
    <div class="mid">
      <div class="order">
        <b class="ot">{{ T.order.title }}</b>
        <span class="oe">{{ T.order.big }}</span>
        <span v-for="(r, i) in ORDER" :key="r" class="or t-slab" :style="{ '--d': `${i * 40}ms` }">{{ r }}</span>
        <span class="oe">{{ T.order.small }}</span>
      </div>
      <div :key="`t${step}`" ref="tableEl" class="table">
        <span class="t-label lab">TABLE</span>
        <span v-for="(t, i) in state.trick" :key="t.card" class="tc appear" :style="{ '--d': `${i * 120}ms` }">
          <svg viewBox="-2 -2 78 108"><CardArt :rank="RANK_LABELS[rankOf(t.card)]" :suit="suitOf(t.card)" :shadow="false" /></svg>
          <em v-if="special(t.card)" class="sp">{{ special(t.card) }}</em>
        </span>
        <span v-if="played !== null" class="tc mine">
          <svg viewBox="-2 -2 78 108"><CardArt :rank="RANK_LABELS[rankOf(played)]" :suit="suitOf(played)" :shadow="false" /></svg>
          <em class="you">{{ S.common.you }}</em>
        </span>
        <span v-else class="tc slot" />
      </div>
      <p class="msg" :class="{ on: !!message }">{{ message }}</p>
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
        <Btn v-else tone="red" size="lg" arrow block :disabled="selected === null" @click="confirm">{{ T.play }}</Btn>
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
</style>

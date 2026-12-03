<script setup lang="ts">
// 接龍對局：牌桌＋右下的分數、時間、步數，以及返回（扣分）、自動收牌、卡關時的選項。
// 規則都在引擎（applySolitaire），這裡只管流程、計時與存紀錄。
import { checkDeadEnd } from '@/core/deadEnd'
import { computed, onBeforeUnmount, ref, shallowRef } from 'vue'
import { playSound } from '@/core/audio'
import { isAuto, useAutoplay, useAutoRunner } from '@/core/autoplay'
import { bestAt, recordBest, recordResult, stats } from '@/core/settings'
import { S } from '@/data/strings'
import { seedRng } from '@/engine/common/rng'
import {
  applySolitaire,
  finishPlan,
  isStuck,
  finalScore,
  timeBonus,
  scoreOf,
  undoTo,
  UNDO_PENALTY,
  type SolitaireAction,
  type SolitaireState,
} from '@/engine/solitaire/rules'
import type { GameDef } from '@/games/types'
import { dealWinnable, solveSolitaire } from '@/engine/solitaire/solver'
import WatchBar from '@/ui/WatchBar.vue'
import StuckBtn from './StuckBtn.vue'
import Btn from '@/ui/Btn.vue'
import Dialog from '@/ui/Dialog.vue'
import CursorGlow from '@/ui/CursorGlow.vue'
import { liteFx } from '@/core/fx'
import GameMenu from '@/ui/GameMenu.vue'
import IconBtn from '@/ui/IconBtn.vue'
import SolitaireTable from './SolitaireTable.vue'

const props = defineProps<{ game: GameDef; options: Record<string, string | boolean>; resume?: unknown }>()
const emit = defineEmits<{ exit: []; save: [data: unknown] }>()

/** 「保存進度並退出」存的資料（復原紀錄只留最近 40 步） */
interface Saved {
  state: SolitaireState
  history: SolitaireState[]
  seconds: number
  /** 這一局剛發好牌的樣子（「重玩這一局」用） */
  initial?: SolitaireState
}
const saved = (props.resume ?? null) as Saved | null
const T = S.solitaire

const draw = computed(() => (props.options.difficulty === 'hard' ? 3 : 1))
/** 觀賞電腦玩：電腦照解法一步步玩（發牌時就算好） */
const auto = isAuto(props.options)
const ap = useAutoplay()
let autoPlan: SolitaireAction[] = []
let autoAt = 0
function fresh(): SolitaireState {
  const seed = (Date.now() ^ (Math.random() * 0x7fffffff)) >>> 0
  // 只發確定解得開的牌（電腦先自己玩過一遍）
  const s = dealWinnable(seedRng(seed), draw.value)[0]
  if (auto) {
    autoPlan = solveSolitaire(s) ?? []
    autoAt = 0
    ap.reset()
  }
  return s
}

const finishing = ref(false)
const state = shallowRef<SolitaireState>(saved ? saved.state : fresh())
/** 這一局剛發好牌的樣子 */
let initial: SolitaireState = saved?.initial ?? state.value
/** 卡關了：「返回」下面浮出「卡關並結算」 */
const stuck = ref(false)
/** 已經按「卡關並結算」結束這一局 */
const ended = ref(false)
const ready = ref(false)
/** 確定只靠收牌與翻牌堆就能收完：顯示「自動收牌」 */
const plan = computed(() => (finishing.value ? null : finishPlan(state.value)))
const history: SolitaireState[] = saved ? saved.history.slice() : []
const canUndo = ref(history.length > 0)
const dealKey = ref(0)
const menuOpen = ref(false)
const resultOpen = ref(false)
/** 結算視窗關掉後在看牌桌：右邊換成「看結果／再來一局／離開對局」 */
const reviewing = ref(false)
function closeResult() {
  resultOpen.value = false
  reviewing.value = true
}
const message = ref('')
let counted = !!saved

// ── 計時：第一步才開始算；暫停選單打開時停住 ──
const seconds = ref(saved ? saved.seconds : 0)
let timer = 0
function startClock() {
  if (timer) return
  timer = window.setInterval(() => {
    if (!menuOpen.value && !state.value.won) seconds.value++
  }, 1000)
}
function stopClock() {
  window.clearInterval(timer)
  timer = 0
}
onBeforeUnmount(() => {
  stopClock()
  window.clearTimeout(stuckTimer)
  window.clearTimeout(msgTimer)
  window.clearTimeout(finishTimer)
})
const clock = computed(() => `${Math.floor(seconds.value / 60)}:${String(seconds.value % 60).padStart(2, '0')}`)
const liveScore = computed(() => finalScore(scoreOf(state.value), seconds.value, false))

let msgTimer = 0
function say(text: string) {
  message.value = text
  window.clearTimeout(msgTimer)
  msgTimer = window.setTimeout(() => (message.value = ''), 1600)
}

function act(action: SolitaireAction) {
  if (finishing.value) return
  const r = applySolitaire(state.value, action)
  if (!r.ok) {
    if (r.reason === 'empty') say(T.noMoves)
    else if (r.reason !== 'won') say(T.cantPlace)
    playSound('error')
    return
  }
  history.push(state.value)
  canUndo.value = true
  state.value = r.state
  startClock()
  if (!counted && !auto) {
    counted = true
    stats.solitaire.played++
  }
  if (action.type === 'draw') playSound('flip')
  else if (action.to.pile === 'foundation') playSound('collect')
  if (r.state.won) win()
  else checkStuck()
}


/** 卡關：已經沒有能讓局面前進的步，或電腦算過確定怎麼走都過不了關（背景算，`core/deadEnd.ts`）。
 *  不跳視窗，「返回」下面浮出「卡關並結算」 */
let stuckTimer = 0
function checkStuck(now = false) {
  window.clearTimeout(stuckTimer)
  stuck.value = false
  const s = state.value
  if (plan.value || s.won || auto) return
  if (isStuck(s)) {
    stuckTimer = window.setTimeout(() => (stuck.value = true), now ? 0 : 700)
    return
  }
  void checkDeadEnd('solitaire', s).then((dead) => {
    if (dead && state.value === s && !plan.value && !ended.value) stuckTimer = window.setTimeout(() => (stuck.value = true), now ? 0 : 500)
  })
}
/** 發完牌（或讀回存檔）可以操作時：讀回的局面可能本來就卡關了 */
function onReady() {
  ready.value = true
  checkStuck()
  if (auto) runner.start()
}
/** 卡關並結算：這一局到此為止，照目前的分數結算（沒過關，沒有快速過關獎勵） */
function settleStuck() {
  if (!stuck.value || ended.value) return
  ended.value = true
  stuck.value = false
  stopClock()
  total.value = finalScore(scoreOf(state.value), seconds.value, false)
  recordBest('solitaire', String(props.options.difficulty ?? 'easy'), total.value)
  // 表現：收上去幾成
  recordResult('solitaire', String(props.options.difficulty ?? 'easy'), 'l', state.value.foundations.flat().length / 52)
  playSound('lose')
  window.setTimeout(() => (resultOpen.value = true), 500)
}

function undo() {
  if (!history.length || finishing.value || state.value.won || ended.value) return
  playSound('tap')
  // 復原要扣分（簡單、困難扣的不一樣）
  state.value = undoTo(history.pop()!, state.value)
  canUndo.value = history.length > 0
  say(T.undoCost(UNDO_PENALTY[state.value.draw]))
  // 退回去之後通常又有步可以走：收起「卡關並結算」，必要時再判斷一次
  checkStuck()
}

// ── 自動收牌：照著算好的步驟，一張一張收上去（需要時自動翻牌堆），收完就結算 ──
let finishTimer = 0
function autoFinish() {
  const steps = plan.value
  if (!steps || finishing.value) return
  finishing.value = true
  let i = 0
  const step = () => {
    const a = steps[i++]
    if (!a) {
      finishing.value = false
      return
    }
    const r = applySolitaire(state.value, a)
    if (!r.ok) {
      finishing.value = false
      return
    }
    history.push(state.value)
    state.value = r.state
    playSound(a.type === 'draw' ? 'flip' : 'collect')
    if (r.state.won) {
      finishing.value = false
      win()
      return
    }
    finishTimer = window.setTimeout(step, a.type === 'draw' ? 70 : 120)
  }
  step()
}

const total = ref(0)
function win() {
  stopClock()
  total.value = finalScore(scoreOf(state.value), seconds.value, true)
  if (auto) {
    // 觀賞：不記戰績
    playSound('win')
    window.setTimeout(() => (resultOpen.value = true), 900)
    return
  }
  stats.solitaire.wins++
  recordBest('solitaire', String(props.options.difficulty ?? 'easy'), total.value)
  // 表現：越快過關越高（3 分鐘內滿分）
  recordResult('solitaire', String(props.options.difficulty ?? 'easy'), 'w', 1 - (seconds.value - 180) / 900)
  if (!stats.solitaire.fastest || seconds.value < stats.solitaire.fastest) stats.solitaire.fastest = seconds.value
  playSound('win')
  window.setTimeout(() => (resultOpen.value = true), 900)
}

function restartWith(next: SolitaireState) {
  if (auto) runner.stop()
  stopClock()
  window.clearTimeout(finishTimer)
  window.clearTimeout(stuckTimer)
  finishing.value = false
  menuOpen.value = false
  resultOpen.value = false
  reviewing.value = false
  stuck.value = false
  ended.value = false
  history.length = 0
  canUndo.value = false
  seconds.value = 0
  counted = false
  ready.value = false
  state.value = next
  initial = next
  dealKey.value++
}
function newGame() {
  restartWith(fresh())
}

// ── 保存進度並退出 ──
const canSave = computed(() => !auto && !state.value.won && !ended.value && !finishing.value && state.value.moves > 0)
/** 目前的進度（可以存檔時才有；還沒動過、已經結束就是 null） */
function snapshot(): Saved | null {
  if (!canSave.value) return null
  const data: Saved = { state: state.value, history: history.slice(-40), seconds: seconds.value, initial }
  return data
}
function saveAndExit() {
  const data = snapshot()
  if (data) emit('save', data)
}
// 給外框用：切走分頁、離開視窗時自動暫停並存下進度
defineExpose({ pause: () => !state.value.won && !ended.value && !resultOpen.value && (menuOpen.value = true), snapshot })
if (saved && saved.state.moves > 0) startClock()

const bonus = computed(() => timeBonus(seconds.value))

// ── 觀賞電腦玩：暫停／繼續、上一步（退一步並暫停，不扣分；繼續時照原本那一步走） ──
const runner = useAutoRunner(ap, () => {
  if (state.value.won) return false
  const a = ap.take(() => autoPlan[autoAt++])
  if (!a) return false
  act(a)
  return !state.value.won
})
function autoBack() {
  if (!history.length || state.value.won || !ap.back()) return
  runner.stop()
  state.value = history.pop()!
  canUndo.value = history.length > 0
  playSound('tap')
}
</script>

<template>
  <section class="game">
    <SolitaireTable
      :state="state"
      :deal-key="dealKey"
      :interactive="!auto && !finishing && !state.won && !ended"
      @action="act"
      @invalid="playSound('error')"
      @ready="onReady"
    >
      <template #default="{ layout: L }">
        <div class="hud" :style="{ left: `${L.hud.x}px`, top: `${L.hud.y}px`, width: `${L.hud.w}px` }">
          <div class="head">
            <div class="score-box">
              <span class="t-label">{{ T.score }}</span>
              <b class="t-slab red">{{ liveScore }}</b>
            </div>
          </div>
          <dl class="nums">
            <div><dt class="t-label">{{ T.time }}</dt><dd class="t-slab">{{ clock }}</dd></div>
            <div><dt class="t-label">{{ T.moves }}</dt><dd class="t-slab">{{ state.moves }}</dd></div>
          </dl>
          <WatchBar v-if="auto && !reviewing && !state.won" compact :paused="ap.paused.value" :can-back="ready && canUndo" @toggle="runner.toggle" @back="autoBack" />
          <template v-else-if="!reviewing">
          <Btn v-if="plan || finishing" class="pop" tone="yellow" size="sm" block :disabled="finishing || !ready" @click="autoFinish">{{ T.autoFinish }}</Btn>
          <div v-else class="tools">
            <Btn size="sm" block :disabled="!ready || !canUndo || state.won || ended" @click="undo">{{ T.undo }}<small class="cost">−{{ UNDO_PENALTY[state.draw] }}</small></Btn>
          </div>
          </template>
          <!-- 卡關：從「返回」下面滑出來，輕輕晃動提醒 -->
          <!-- 結算視窗關掉（點背景或「查看棋盤」）之後：看結果、再來一局、離開對局 -->
          <div v-if="reviewing" class="after">
            <Btn class="rise" tone="ink" size="sm" arrow block @click="resultOpen = true">{{ S.common.showResult }}</Btn>
            <Btn class="rise" style="--i: 1" tone="red" size="sm" icon="again" block @click="newGame">{{ S.common.again }}</Btn>
            <Btn class="rise" style="--i: 2" size="sm" icon="exit" block @click="emit('exit')">{{ S.common.quit }}</Btn>
          </div>
          <Transition name="stuck">
            <div v-if="stuck" class="stuck">
              <StuckBtn @settle="settleStuck" />
            </div>
          </Transition>
        </div>
      </template>
    </SolitaireTable>

    <p v-if="message" :key="message" class="toast pop">{{ message }}</p>
    <!-- 選單按鈕：每個遊戲都在左上角同一個位置 -->
    <div class="corner"><IconBtn icon="menu" :label="S.common.menu" @click="menuOpen = true" /></div>

    <CursorGlow v-if="!liteFx" />
    <GameMenu :open="menuOpen" :game="game" :options="props.options" @close="menuOpen = false" @restart="newGame" @exit="emit('exit')" :can-save="canSave" @save-exit="saveAndExit" />

    <Dialog flip :open="resultOpen" :title="ended ? T.stuckResult : T.win" :label="T.resultLabel" tone="red" @close="closeResult">
      <!-- 觀賞電腦玩：不幫電腦算分，只說解完了 -->
      <p v-if="auto" class="solved rise" style="--i: 1">{{ S.autoplay.solved(state.moves) }}</p>
      <table v-else class="score">
        <tbody>
          <!-- 步數：只是讓你看走了幾步，不算進分數 -->
          <tr class="rise info" style="--i: 1"><td>{{ T.moves }}</td><td class="t-slab">{{ state.moves }}</td></tr>
          <tr class="rise" style="--i: 2"><td>{{ T.rowBase }}</td><td class="t-slab">{{ state.score }}</td></tr>
          <tr v-if="state.penalty" class="rise" style="--i: 2"><td>{{ T.rowPenalty }}</td><td class="t-slab">−{{ state.penalty }}</td></tr>
          <tr v-if="!ended" class="rise" style="--i: 4"><td>{{ T.rowBonus(clock) }}</td><td class="t-slab">+{{ bonus }}</td></tr>
          <tr class="rise total" style="--i: 5"><td class="t-black">{{ T.rowTotal }}</td><td class="t-slab red">{{ total }}</td></tr>
        </tbody>
      </table>
      <p v-if="!auto" class="t-label best rise" style="--i: 6">{{ T.best(bestAt('solitaire', String(props.options.difficulty ?? 'easy'))) }}</p>
      <template #actions>
        <Btn icon="exit" size="sm" @click="emit('exit')">{{ S.common.quit }}</Btn>
        <Btn size="sm" icon="check" @click="closeResult">{{ S.common.viewBoard }}</Btn>
        <Btn tone="red" icon="again" @click="newGame">{{ S.common.again }}</Btn>
      </template>
    </Dialog>
  </section>
</template>

<style scoped>
.game {
  position: relative;
  height: 100%;
}
.hud {
  position: absolute;
  z-index: 5;
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
}
.head {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}
.score-box {
  display: flex;
  min-width: 0;
  flex: 1;
  align-items: baseline;
  justify-content: space-between;
  border-bottom: 0.14rem solid var(--color-ink);
}
.score-box b {
  font-size: 1.35rem;
  line-height: 1.2;
}
.nums {
  /* 時間、步數並排一行，留出空間給卡關時出現的按鈕 */
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.6rem;
}
.nums div {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.25rem;
  border-bottom: 0.07rem solid var(--color-ink);
}
/* 窄螢幕：「時間」「步數」不換行 */
.nums dt {
  white-space: nowrap;
  letter-spacing: 0.05em;
}
.nums dd {
  font-size: 1rem;
  line-height: 1.35;
}
.red {
  color: var(--color-red);
}
/* 卡關並結算：從返回下面滑出來（不晃動；要按兩下才結算，見 StuckBtn） */
.stuck {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}
.stuck-enter-active {
  transition:
    opacity 260ms ease,
    transform 420ms var(--ease-back),
    clip-path 360ms var(--ease-out);
}
.stuck-leave-active {
  transition: opacity 160ms ease;
}
.stuck-enter-from {
  opacity: 0;
  transform: translateY(-0.9rem);
  clip-path: inset(0 0 100% 0);
}
.stuck-leave-to {
  opacity: 0;
}
.after {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}
.tools {
  display: flex;
  gap: 0.4rem;
}
.tools > * {
  min-width: 0;
  flex: 1;
}
.tools :deep(.btn .face) {
  justify-content: center;
  padding: 0 0.3rem;
}
/* 跳出來的提示文字：沒有外框、小小的 */
.toast {
  position: absolute;
  left: 50%;
  bottom: 0.7rem;
  z-index: 800;
  translate: -50% 0;
  font-size: 0.78rem;
  font-weight: 900;
  color: var(--color-red);
  text-shadow: 0 0 0.4rem var(--color-paper), 0 0 0.2rem var(--color-paper);
  pointer-events: none;
}
/* 按鈕上的扣分：小字 */
.cost {
  margin-left: 0.25rem;
  font-size: 0.62rem;
  font-weight: 900;
  opacity: 0.7;
}
.score {
  width: 100%;
  border-collapse: collapse;
}
.score td {
  padding: 0.25rem 0.2rem;
  border-bottom: 0.07rem solid var(--color-ink);
}
.score td:last-child {
  text-align: right;
  font-size: 1.1rem;
}
.score .info td {
  padding-top: 0.1rem;
  padding-bottom: 0.1rem;
  font-size: 0.85rem;
  color: var(--color-ink-2);
}
.score .info td:last-child {
  font-size: 0.95rem;
}
.score .total td {
  border-top: 0.14rem solid var(--color-ink);
  border-bottom: 0;
  font-size: 1.2rem;
}
.score .total td:last-child {
  font-size: 1.6rem;
}
.best {
  margin-top: 0.35rem;
  color: var(--color-ink-3);
}
</style>

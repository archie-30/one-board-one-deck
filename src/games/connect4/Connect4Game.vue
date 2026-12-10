<script setup lang="ts">
// 四子棋對局：你在左、對手在右，中間是直立的 7 × 6 棋盤。
// 開局猜拳，贏的人拿紅子先下，另一方是藍子。
// 點一行先出現淡淡的子（落在哪一格），再點一次同一行（或按「下這裡」）才丟下去。
// 悔棋每局一次（連線時要對方同意；同機雙打每一步都能悔）。
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { playSound } from '@/core/audio'
import { useBoardNet } from '@/core/boardNet'
import { useGrace } from '@/core/grace'
import { toAbs, watchSeats } from '@/core/onlineMatch'
import { opponentById, pickOpponents } from '@/core/opponents'
import { hotFace, hotFlip, hotOpponent, isHot } from '@/core/hotseat'
import { isAuto, useAutoplay } from '@/core/autoplay'
import { createReusable } from '@/ui/reuse'
import { myLook } from '@/core/profile'
import { recordResult, stats } from '@/core/settings'
import { S } from '@/data/strings'
import { TURN_SECONDS } from '@/data/timer'
import { asLevel, extraThink } from '@/engine/common/difficulty'
import { seedRng, type RngState } from '@/engine/common/rng'
import { chooseConnect4Action } from '@/engine/connect4/ai'
import { applyConnect4, createConnect4, landingRow, openCols, type Connect4Action, type Connect4State, type Side } from '@/engine/connect4/rules'
import type { GameDef } from '@/games/types'
import Avatar from '@/ui/art/Avatar.vue'
import TossTarget from '@/ui/toss/TossTarget.vue'
import { myTossInfo, tossInfoOf } from '@/core/toss'
import type { Mood } from '@/ui/art/look'
import Btn from '@/ui/Btn.vue'
import Dialog from '@/ui/Dialog.vue'
import GameMenu from '@/ui/GameMenu.vue'
import IconBtn from '@/ui/IconBtn.vue'
import RematchBtn from '@/ui/RematchBtn.vue'
import RpsDuel from '@/ui/RpsDuel.vue'
import TurnGlow from '@/ui/TurnGlow.vue'
import TurnTimer from '@/ui/TurnTimer.vue'
import UndoBtn from '@/ui/UndoBtn.vue'
import WatchBar from '@/ui/WatchBar.vue'
import Board3D from '@/ui/Board3D.vue'
import Connect4Board from './Connect4Board.vue'

const props = defineProps<{ game: GameDef; options: Record<string, string | boolean>; resume?: unknown }>()
const emit = defineEmits<{ exit: []; save: [data: unknown] }>()
const T = S.connect4
const record = stats.connect4
/** 連線對局：伺服器當裁判（猜拳、下子、交換、悔棋、認輸都經過伺服器）；沒有就是一般的單人對電腦 */
const bn = props.resume
  ? null
  : useBoardNet('connect4', {
      watchStart: (leftFirst) => startAfterRps(leftFirst),
      apply: (ev) => netApply(ev),
      undo: (by) => netUndo(by),
      resign: (player) => netResign(player),
    })
const watching = !!bn?.watching
/** 同機雙打：兩邊都是真人，輪流用這台裝置下（不猜拳、沒有電腦、不記戰績、不存進度、沒有 3D） */
const hot = isHot(props.options)
/** 觀賞電腦對戰：左右兩邊都是電腦（左邊那位當作「human」那一方），只能看；右下角換成暫停／上一步／速度 */
const auto = isAuto(props.options)
const ap = useAutoplay()
/** 觀賞時左邊那位電腦 */
const leftCpu = ref(auto ? pickOpponents(1)[0] : null)
/** 同機雙打的兩套面板（左邊玩家 1 正著、右邊玩家 2 倒過來）：狀態＋按鈕同一段畫面放兩份 */
const Pane = createReusable()
/** 這一套面板（0＝玩家 1、1＝玩家 2）現在輪到它（輪到才按得到走棋的按鈕）；平常只有右邊一套，永遠算 */
const mineAt = (pane: number) => !hot || (pane === 0) === (state.value.turn === human.value)
/** 打開暫停選單：玩家 2 按的就倒過來給他看 */
function openMenu(face: 0 | 1) {
  hotFace.value = face
  menuOpen.value = true
}
const meName = computed(() => (bn?.watching ? bn.left.name : leftCpu.value ? leftCpu.value.name : hot ? S.hotseat.p1 : S.common.you))
const meLook = () => (bn?.watching ? bn.left.look : leftCpu.value ? leftCpu.value.look : myLook())

/** 規則設定：連線時照房主的 */
const rules = bn ? { ...props.options, ...bn.net.opts } : props.options
const timed = rules.timer !== false
const level = asLevel(rules.difficulty)
/** 棋盤的長寬比（7 × 6 格，四周留一點） */
const aspect = (7 * 10 + 4) / (6 * 10 + 3)

interface Saved {
  state: Connect4State
  human: Side
  opponent: number
  rng: number
  undoUsed?: boolean
}
const saved = (props.resume ?? null) as Saved | null

const state = shallowRef<Connect4State>(saved ? saved.state : createConnect4())
const human = ref<Side>(saved ? saved.human : 0)
const grace = useGrace(props.options, state, () => state.value.turn === human.value)
const opponent = ref(bn ? bn.opponent : saved ? opponentById(saved.opponent) : hot ? hotOpponent() : pickOpponent())
/** 右邊的電腦（觀賞時不跟左邊那位重複） */
function pickOpponent() {
  if (!leftCpu.value) return pickOpponents(1)[0]
  const [a, b] = pickOpponents(2)
  return a.id === leftCpu.value.id ? b : a
}
if (bn) watchSeats(bn.net, (ps) => (opponent.value = ps[1]))
const phase = ref<'rps' | 'playing' | 'over'>(saved ? 'playing' : 'rps')
const message = ref('')
const menuOpen = ref(false)
const resultOpen = ref(false)
const thinking = ref(false)
const moods = ref<[Mood, Mood]>(['idle', 'idle'])
let rng: RngState = saved ? saved.rng : seedRng(Date.now())
const undoUsed = ref(saved?.undoUsed ?? false)
/** 選好、還沒下的那一行；滑鼠停的那一行 */
const chosen = ref(-1)
const hovered = ref<number | null>(null)
const hist: { state: Connect4State; side: number }[] = []
const timers = new Set<number>()
const later = (fn: () => void, ms: number) => {
  const id = window.setTimeout(() => {
    timers.delete(id)
    if ((menuOpen.value && !bn) || ap.paused.value) later(fn, 250)
    else fn()
  }, ms)
  timers.add(id)
}
onBeforeUnmount(() => {
  timers.forEach((t) => window.clearTimeout(t))
  bn?.stop()
})

const myTurn = computed(() => !watching && !auto && phase.value === 'playing' && !thinking.value && (hot || state.value.turn === human.value))
/** 這一步是誰下的（0＝左邊、1＝右邊；同機雙打時兩邊都是真人） */
const mover = (): 0 | 1 => (state.value.turn === human.value ? 0 : 1)
const opSide = computed<Side>(() => (human.value === 0 ? 1 : 0))
const seatName = (side: Side) => (side === 0 ? T.red : T.blue)
const winner = computed(() => state.value.winner)
const resultTitle = computed(() => (state.value.status === 'draw' ? T.draw : winner.value === human.value ? (watching || hot || auto ? S.online.watchWin(meName.value) : T.win) : watching || hot || auto ? S.online.watchWin(opponent.value.name) : T.lose(opponent.value.name)))
const status = computed(() => {
  const t = statusText()
  return watching ? S.online.watchingNow + (t ? '・' + t : '') : t
})
function statusText() {
  if (message.value) return message.value
  if (phase.value === 'over') return resultTitle.value
  if (phase.value === 'rps') return ''
  if (auto) return ap.paused.value ? S.autoplay.paused : T.cpuTurn(state.value.turn === human.value ? meName.value : opponent.value.name)
  if (hot) return S.hotseat.turnOf(state.value.turn === human.value ? meName.value : opponent.value.name)
  if (state.value.turn === human.value) {
    if (watching) return T.cpuTurn(meName.value)
    return T.yourTurn
  }
  return T.cpuTurn(opponent.value.name)
}
const preview = computed(() => {
  if (!myTurn.value) return null
  const c = chosen.value >= 0 ? chosen.value : hovered.value
  return c !== null && c >= 0 && landingRow(state.value.cells, c) >= 0 ? { col: c, side: hot ? state.value.turn : human.value } : null
})

/** side 現在丟得進去、丟了就連成四的行有幾個 */
function threats(cells: readonly number[], side: Side): number {
  let n = 0
  for (const c of openCols(cells)) {
    const r = applyConnect4({ ...createConnect4(), cells: cells.slice(), turn: side }, { type: 'drop', col: c })
    if (r.ok && r.state.winner === side) n++
  }
  return n
}

// ── 流程 ──
function startAfterRps(playerWins: boolean) {
  human.value = playerWins ? 0 : 1
  state.value = createConnect4()
  hist.length = 0
  undoUsed.value = false
  phase.value = 'playing'
  if (bn) return bn.next()
  if (!playerWins || auto) scheduleCpu()
}
function restart() {
  if (bn) return
  timers.forEach((t) => window.clearTimeout(t))
  timers.clear()
  menuOpen.value = false
  resultOpen.value = false
  if (auto) {
    ap.reset()
    leftCpu.value = pickOpponents(1)[0]
  }
  opponent.value = hot ? hotOpponent() : pickOpponent()
  state.value = createConnect4()
  hist.length = 0
  message.value = ''
  thinking.value = false
  chosen.value = -1
  moods.value = ['idle', 'idle']
  undoUsed.value = false
  acted.value = false
  phase.value = 'rps'
  if (hot || auto) startAfterRps(Math.random() < 0.5)
}

function flash(who: 0 | 1, mood: Mood) {
  const next: [Mood, Mood] = [...moods.value]
  next[who] = mood
  moods.value = next
  later(() => {
    if (moods.value[who] === mood && phase.value === 'playing') {
      const back: [Mood, Mood] = [...moods.value]
      back[who] = 'idle'
      moods.value = back
    }
  }, 1200)
}

/** 做一步（who：0 = 左邊的你、1 = 右邊的對手） */
function commit(a: Connect4Action, who: 0 | 1): boolean {
  if (who === 0) acted.value = true
  const before = state.value
  const r = applyConnect4(before, a)
  if (!r.ok) {
    message.value = T.errors[r.reason] ?? ''
    playSound('error')
    return false
  }
  const mover = before.turn
  const threatsBefore = threats(before.cells, mover)
  hist.push({ state: before, side: mover })
  state.value = r.state
  message.value = ''
  chosen.value = -1
  playSound('stone')
  // 做出新的「差一顆就連成四」（而且現在就丟得進去）：下的人得意、對方嚇一跳
  if (a.type === 'drop' && r.state.status === 'playing' && threats(r.state.cells, mover) > threatsBefore) {
    flash(who, 'smug')
    flash(who === 0 ? 1 : 0, 'shock')
  }
  if (state.value.status !== 'playing') finish()
  else if ((state.value.turn !== human.value || auto) && !bn) scheduleCpu()
  return true
}

function scheduleCpu() {
  if (hot) return
  /** 輪到哪一邊的電腦（觀賞時左邊也是電腦） */
  const who: 0 | 1 = auto && state.value.turn === human.value ? 0 : 1
  thinking.value = true
  setMood(who, 'think')
  const ms = 600 + extraThink(level) * 0.5 + Math.random() * 500
  later(
    () => {
      const a = ap.take<Connect4Action>(() => {
        let x: Connect4Action
        ;[x, rng] = chooseConnect4Action(state.value, level, rng)
        return x
      })
      thinking.value = false
      setMood(who, 'idle')
      commit(a, who)
    },
    auto ? ap.pace(ms) : ms,
  )
}
function setMood(who: 0 | 1, m: Mood) {
  const next: [Mood, Mood] = [...moods.value]
  next[who] = m
  moods.value = next
}

/** 時間到：這一手跳過，換對方 */
function onTimeout() {
  if (bn || !myTurn.value) return
  acted.value = true
  chosen.value = -1
  const r = applyConnect4(state.value, { type: 'timeout' })
  if (!r.ok) return
  hist.push({ state: state.value, side: state.value.turn })
  state.value = r.state
  playSound('error')
  message.value = S.common.timedOut
  scheduleCpu()
}

function finish(wait = 900) {
  phase.value = 'over'
  const w = winner.value
  const draw = state.value.status === 'draw'
  const won = !draw && w === human.value
  if (!watching && !hot && !auto) {
    if (draw) record.draws++
    else if (won) record.wins++
    else record.losses++
    // 表現：贏得越快越好；輸的話撐得越久越接近
    const used = Math.min(1, state.value.plies / 42)
    const perf = draw ? 0.5 : won ? 0.4 + (1 - used) * 0.6 : used * 0.8
    recordResult('connect4', level, draw ? 'd' : won ? 'w' : 'l', perf)
  }
  moods.value = draw ? ['idle', 'idle'] : won ? ['happy', 'sad'] : ['sad', 'happy']
  later(() => {
    playSound(draw ? 'draw' : won || hot || auto ? 'win' : 'lose')
    resultOpen.value = true
  }, wait)
}

// ── 你的操作 ──
watch(state, () => {
  resignArmed.value = false
})
/** 點一行：第一下預覽，再點同一行才丟下去 */
function pick(c: number) {
  if (!myTurn.value) return
  if (landingRow(state.value.cells, c) < 0) {
    message.value = T.full
    return
  }
  if (chosen.value === c) return confirmCell()
  chosen.value = c
  message.value = ''
  playSound('stonePick')
}
function confirmCell() {
  if (!myTurn.value || chosen.value < 0) return
  const c = chosen.value
  chosen.value = -1
  mine({ type: 'drop', col: c })
}

// 認輸並結算：要按兩次
const resignArmed = ref(false)
/** 按了第一下認輸的是哪一套面板 */
const armedPane = ref(1)
const undoArmed = ref(false)
let resignTimer = 0
/** pane：哪一套面板按的（同機雙打時就是那一位認輸） */
function resign(pane = 1) {
  if (phase.value !== 'playing' || watching) return
  if (!resignArmed.value || armedPane.value !== pane) {
    resignArmed.value = true
    armedPane.value = pane
    window.clearTimeout(resignTimer)
    resignTimer = window.setTimeout(() => (resignArmed.value = false), 2500)
    return
  }
  resignArmed.value = false
  window.clearTimeout(resignTimer)
  if (bn) return bn.resign()
  timers.forEach((t) => window.clearTimeout(t))
  timers.clear()
  thinking.value = false
  acted.value = true
  // 同機雙打：輪到的那一位認輸
  const r = applyConnect4(state.value, { type: 'resign', side: hot ? ((pane === 0 ? human.value : 1 - human.value) as typeof human.value) : human.value })
  if (r.ok) state.value = r.state
  finish(260)
}
/** 自己下一步：連線時送給伺服器（等它送回來才真的下），單人時直接下 */
function mine(a: Connect4Action) {
  if (!bn) return void commit(a, mover())
  if (!applyConnect4(state.value, a).ok) return
  acted.value = true
  bn.send(a)
}

// ── 悔棋 ──
const canUndo = computed(() => {
  void state.value
  if (watching || phase.value !== 'playing') return false
  // 同機雙打：退回最後一步（每一步都能悔）
  if (hot) return hist.length > 0
  return hist.some((h) => h.side === human.value) && (bn ? true : !undoUsed.value)
})
const usedUndo = computed(() => (bn ? bn.undoUsed.value : undoUsed.value))
function revertTo(k: number) {
  state.value = hist[k].state
  hist.splice(k)
  message.value = ''
  chosen.value = -1
  moods.value = ['idle', 'idle']
  playSound('stonePick')
}
function undo() {
  if (bn) return canUndo.value && bn.askUndo()
  if (!canUndo.value) return
  timers.forEach((t) => window.clearTimeout(t))
  timers.clear()
  thinking.value = false
  if (hot) return revertTo(hist.length - 1)
  undoUsed.value = true
  revertTo(hist.map((h) => h.side).lastIndexOf(human.value))
}
function netUndo(by: number) {
  const k = hist.map((h) => h.side).lastIndexOf(by)
  if (k >= 0) revertTo(k)
  later(() => bn!.next(), 420)
}
if (bn) watch(bn.undoRefused, () => (message.value = S.common.undoRefused(opponent.value.name)))

// ── 連線對局：伺服器送來的每一步 ──
function netApply(ev: { type: string; player: number; col?: unknown }) {
  const who = ev.player === human.value ? 0 : 1
  if (ev.type === 'drop') commit({ type: 'drop', col: ev.col as number }, who)
  else {
    const r = applyConnect4(state.value, { type: 'timeout' })
    if (r.ok) {
      hist.push({ state: state.value, side: state.value.turn })
      state.value = r.state
      if (who === 0) ((message.value = S.common.timedOut), playSound('error'))
    }
  }
  later(() => bn!.next(), ev.type === 'timeout' ? 50 : 560)
}
function netResign(player: number) {
  if (phase.value === 'playing') {
    const r = applyConnect4(state.value, { type: 'resign', side: player as Side })
    if (r.ok) state.value = r.state
    finish(260)
  }
  bn!.next()
}

// ── 保存進度並退出 ──
const acted = ref(!!saved)
const canSave = computed(() => !bn && !hot && !auto && phase.value === 'playing' && acted.value)
function snapshot(): Saved | null {
  if (!canSave.value) return null
  return { state: state.value, human: human.value, opponent: opponent.value.id, rng, undoUsed: undoUsed.value }
}
function saveAndExit() {
  const data = snapshot()
  if (data) emit('save', data)
}
defineExpose({ pause: () => phase.value === 'playing' && !resultOpen.value && (menuOpen.value = true), snapshot })
if (saved && state.value.turn !== human.value) scheduleCpu()
// 同機雙打：不猜拳，隨機決定誰先（等整個畫面準備好再開始）
if (hot || auto) queueMicrotask(() => startAfterRps(Math.random() < 0.5))

// ── 觀賞電腦對戰：暫停／繼續、上一步（退一步並暫停；之後繼續照原本那一步走） ──
function autoToggle() {
  ap.paused.value = !ap.paused.value
  if (!ap.paused.value && phase.value === 'playing' && !thinking.value) scheduleCpu()
}
const autoCanBack = computed(() => {
  void state.value
  return auto && hist.length > 0
})
function autoBack() {
  if (!autoCanBack.value || !ap.back()) return
  timers.forEach((t) => window.clearTimeout(t))
  timers.clear()
  thinking.value = false
  if (phase.value === 'over') {
    phase.value = 'playing'
    resultOpen.value = false
  }
  revertTo(hist.length - 1)
}
</script>

<template>
  <section class="gm" :class="{ 'hot-room': hot, 'hot-face': hot && hotFlip }" :style="{ '--ar': aspect }">
    <TurnGlow side="left" :me="!auto" :on="phase === 'playing' && state.turn === human" />
    <TurnGlow side="right" :on="phase === 'playing' && state.turn !== human" />
    <TurnTimer v-if="timed" :side="state.turn === human ? 'left' : 'right'" :active="phase === 'playing' && !(grace && state.turn === human)" :paused="!bn && menuOpen" :seconds="TURN_SECONDS.board" :turn-key="state" @timeout="onTimeout" />
    <div class="corner"><IconBtn icon="menu" :label="S.common.menu" @click="openMenu(0)" /></div>

    <aside class="side left">
      <div class="who rise" :class="{ active: phase === 'playing' && state.turn === human }">
        <span class="av"><TossTarget v-slot="{ mood }" seat="p0" :net="bn ? toAbs(bn.net, 0) : undefined" :from="hot ? 'p1' : undefined" :info="hot ? { name: meName, look: meLook() } : myTossInfo(meName)"><Avatar :look="meLook()" :mood="mood ?? moods[0]" /></TossTarget></span>
      </div>
      <p class="nm t-black"><span class="dotc" :class="`c${human}`" /><span class="hl" :class="{ on: phase === 'playing' && state.turn === human }" />{{ meName }}</p>
      <p v-if="phase !== 'rps'" class="t-label tg">{{ seatName(human) }}</p>
      <Pane.Reuse v-if="hot" :pane="0" />
    </aside>

    <div class="board-wrap">
      <Board3D :off="hot">
        <Connect4Board
          :cells="state.cells"
          :interactive="myTurn"
          :preview="preview"
          :last="state.last && state.last.cell >= 0 ? state.last.cell : null"
          :line="state.line"
          :turned="hot && hotFlip && phase === 'playing' && state.turn !== human"
          @pick="pick"
          @hover="(c) => (hovered = c)"
        />
      </Board3D>
    </div>

    <aside class="side right">
      <div class="who rise" style="--i: 1" :class="{ active: phase === 'playing' && state.turn !== human }">
        <span class="av"><TossTarget v-slot="{ mood }" seat="p1" from="p0" :net="bn ? toAbs(bn.net, 1) : undefined" :off="watching || auto" :info="tossInfoOf(opponent)"><Avatar :look="opponent.look" :mood="mood ?? moods[1]" flip talk /></TossTarget></span>
      </div>
      <p class="nm t-black"><span class="dotc" :class="`c${opSide}`" /><span class="hl" :class="{ on: phase === 'playing' && state.turn !== human }" />{{ opponent.name }}</p>
      <p class="t-label tg">{{ opponent.tag }}<template v-if="phase !== 'rps'"> · {{ seatName(opSide) }}</template></p>
      <!-- 狀態＋按鈕：平常只在右邊一份；同機雙打時左邊（玩家 1）再放一份 -->
      <Pane.Define v-slot="{ pane }">
        <div class="status-box">
          <p class="status" :class="{ mine: myTurn && mineAt(pane) && !message, warn: !!message }">{{ status }}</p>
        </div>
        <div class="act">
          <template v-if="phase === 'over'">
            <Btn v-if="!bn" tone="ink" icon="again" block @click="restart">{{ S.common.again }}</Btn>
            <RematchBtn v-else tone="ink" block />
            <div class="end2 mt-[0.8rem] grid grid-cols-2 gap-x-[0.4rem] gap-y-[0.7rem]">
              <Btn size="sm" block @click="resultOpen = true">{{ S.common.showResult }}</Btn>
              <Btn size="sm" block @click="emit('exit')">{{ bn ? S.online.backRoom : S.common.quit }}</Btn>
            </div>
          </template>
          <WatchBar v-else-if="auto" :paused="ap.paused.value" :can-back="autoCanBack" @toggle="autoToggle" @back="autoBack" />
          <template v-else-if="!watching">
            <Btn tone="red" icon="check" block :disabled="!myTurn || !mineAt(pane) || chosen < 0" @click="confirmCell">{{ T.dropHere }}</Btn>
            <div class="pair" :class="{ undoWide: undoArmed || !!bn?.undoAsked.value, resignWide: resignArmed }">
              <div class="slot u">
                <UndoBtn block :disabled="!canUndo" :used="usedUndo" :waiting="!!bn?.undoWaiting.value" :asked="!!bn?.undoAsked.value" @answer="(ok) => bn?.answerUndo(ok)" @undo="undo" @armed="(on) => (undoArmed = on)" />
              </div>
              <div class="slot r">
                <Btn size="sm" block :tone="resignArmed && armedPane === pane ? 'yellow' : 'plain'" :disabled="phase !== 'playing'" @click="resign(pane)">{{ resignArmed && armedPane === pane ? T.resignAgain : T.resign }}</Btn>
              </div>
            </div>
          </template>
        </div>
      </Pane.Define>
      <Pane.Reuse :pane="1" />
    </aside>

    <RpsDuel :open="phase === 'rps' && !watching && !hot && !auto && (!menuOpen || !!bn)" :opponent="opponent" :lead="T.rpsLead" :seconds="timed ? TURN_SECONDS.rps : 0" :remote="bn?.rps" @pick="(h) => bn?.pickRps(h)" @done="startAfterRps" @back="emit('exit')" />
    <GameMenu :open="menuOpen" :game="game" :options="props.options" :can-save="canSave" @close="menuOpen = false" @restart="restart" @exit="emit('exit')" @save-exit="saveAndExit" />

    <Dialog flip :open="resultOpen" :title="resultTitle" :label="T.resultLabel" tone="blue" @close="resultOpen = false">
      <p class="text-[0.95rem]">{{ T.endReason[state.status] }}</p>
      <p v-if="!watching && !hot && !auto" class="t-label pt-[0.4rem] text-ink-2">{{ T.record(record.wins, record.losses, record.draws) }}</p>
      <template #actions>
        <Btn size="sm" icon="exit" @click="emit('exit')">{{ bn ? S.online.backRoom : S.common.quit }}</Btn>
        <Btn size="sm" icon="check" @click="resultOpen = false">{{ S.common.viewBoard }}</Btn>
        <Btn v-if="!bn" tone="red" icon="again" @click="restart">{{ S.common.again }}</Btn>
        <RematchBtn v-else tone="red" />
      </template>
    </Dialog>
  </section>
</template>

<style scoped>
.gm {
  position: relative;
  isolation: isolate;
  display: flex;
  height: 100%;
  align-items: stretch;
  gap: 1.2rem;
  padding: 0.7rem 1.2rem;
}
/* 棋盤：照長寬比放到最大，但兩邊要留給名字和按鈕；上下各讓出左上角選單膠囊的高度（小螢幕上棋盤比較高，不然會被蓋到） */
.board-wrap {
  width: min(calc(100vw - 20rem - var(--cut-l) - var(--cut-r)), calc((100vh - 6rem - var(--cut-t) - var(--cut-b)) * var(--ar)));
  aspect-ratio: var(--ar);
  align-self: center;
  flex-shrink: 0;
  animation: rise 520ms var(--ease-out) both;
}
/* 同機雙打：左右兩邊都有一套按鈕（各至少 10.2rem），棋盤再讓一點 */
.hot-room > .board-wrap {
  width: min(calc(100vw - 26rem - var(--cut-l) - var(--cut-r)), calc((100vh - 6rem - var(--cut-t) - var(--cut-b)) * var(--ar)));
}
.side {
  display: flex;
  min-width: 0;
  flex: 1;
  flex-direction: column;
  align-items: center;
}
.side.left {
  justify-content: flex-end;
  padding-bottom: 0.6rem;
}
.side.right {
  min-width: 10.2rem;
  padding-top: 0.4rem;
}
/* 同機雙打：左邊玩家 1 也有一套按鈕，一樣寬才放得下 */
.hot-room > .side.left {
  min-width: 10.2rem;
}
.who {
  position: relative;
  width: 4.4rem;
  height: 4.4rem;
  flex-shrink: 0;
  transition: transform 300ms var(--ease-back);
}
.who.active {
  transform: translateY(-0.3rem);
}
.av {
  position: absolute;
  inset: 0;
}
.av :deep(svg) {
  width: 100%;
  height: 100%;
}
.nm {
  position: relative;
  display: flex;
  align-items: center;
  gap: 0.3rem;
  margin-top: 0.4rem;
  padding: 0 0.3rem;
  font-size: 1.1rem;
  line-height: 1.3;
}
.dotc {
  width: 0.7rem;
  height: 0.7rem;
  flex-shrink: 0;
  border: 0.1rem solid var(--color-ink);
  border-radius: 50%;
}
.dotc.c0 {
  background: var(--color-red);
}
.dotc.c1 {
  background: var(--color-blue);
}
.hl {
  position: absolute;
  inset: 0.2rem -0.1rem 0.05rem;
  z-index: -1;
  background: var(--color-yellow);
  transform: scaleX(0);
  transform-origin: left;
  transition: transform 300ms var(--ease-out);
}
.hl.on {
  transform: none;
}
.tg {
  font-size: 0.5rem;
  color: var(--color-ink-2);
  text-align: center;
}
.status-box {
  margin-top: auto;
  text-align: center;
}
.status {
  margin-top: 0.2rem;
  font-size: 1rem;
  font-weight: 900;
  line-height: 1.4;
  color: var(--color-ink-3);
}
.status.mine {
  color: var(--color-ink);
}
.status.warn {
  color: var(--color-red);
}
.act {
  width: min(9.6rem, 100%);
  margin-top: 0.4rem;
}
.pair {
  display: flex;
  margin: 0.9rem -0.3rem -0.35rem 0;
}
.pair .slot {
  min-width: 0;
  flex: 1 1 0;
  overflow: hidden;
  padding: 0 0.3rem 0.35rem 0;
  transition:
    flex-grow 320ms var(--ease-out),
    opacity 220ms,
    margin 320ms var(--ease-out);
}
.pair .slot.r {
  margin-left: 0.05rem;
}
.pair.undoWide .slot.r,
.pair.resignWide .slot.u {
  flex-grow: 0.0001;
  opacity: 0;
  pointer-events: none;
}
.pair.undoWide .slot.r,
.pair.resignWide .slot.r {
  margin-left: 0;
}
.pair :deep(.face) {
  justify-content: center;
  padding: 0 0.2rem;
  font-size: 0.74rem;
  white-space: nowrap;
}
.pair :deep(.lb) {
  flex: none;
}
.end2 :deep(.face) {
  justify-content: center;
  padding: 0 0.25rem;
  font-size: 0.76rem;
}
.end2 :deep(.lb) {
  flex: none;
}
</style>

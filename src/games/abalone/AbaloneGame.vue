<script setup lang="ts">
// 角力棋對局：你在左、對手在右，中間是六角形棋盤。開局猜拳，贏的人拿黑子先走；自己永遠在棋盤下面。
// 選彈珠：點自己的一顆；再點同一條線上的（隔一格也行，中間那顆會一起選）最多三顆。
// 走：點藍色箭頭，或點選起來那組旁邊的格子。
// 悔棋每局一次（連線時要對方同意）。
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
import { asCardLevel } from '@/engine/common/difficulty'
import { seedRng, type RngState } from '@/engine/common/rng'
import { ABALONE_STYLE, chooseAbaloneAction } from '@/engine/abalone/ai'
import { applyAbalone, createAbalone, legalMoves, lineOf, ownerOf, STEP, WIN_OFF, type AbaloneAction, type AbaloneState, type Layout, type Side } from '@/engine/abalone/rules'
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
import AbaloneBoard from './AbaloneBoard.vue'

const props = defineProps<{ game: GameDef; options: Record<string, string | boolean>; resume?: unknown }>()
const emit = defineEmits<{ exit: []; save: [data: unknown] }>()
const T = S.abalone
const record = stats.abalone
/** 連線對局：伺服器當裁判（猜拳、走子、悔棋、認輸都經過伺服器）；沒有就是一般的單人對電腦 */
const bn = props.resume
  ? null
  : useBoardNet('abalone', {
      watchStart: (leftFirst) => startAfterRps(leftFirst),
      apply: (ev) => netApply(ev),
      undo: (by) => netUndo(by),
      resign: (player) => netResign(player),
    })
const watching = !!bn?.watching
/** 同機雙打：兩邊都是真人，輪流用這台裝置下（不猜拳、沒有電腦、不記戰績、不存進度、沒有 3D） */
const hot = isHot(props.options)
/** 觀賞電腦對戰：兩邊都是電腦（左邊那位坐在原本玩家的位置），右下角換成暫停／上一步／速度 */
const auto = isAuto(props.options)
const ap = useAutoplay()
const leftCpu = auto ? pickOpponents(1)[0] : null
/** 右邊的電腦（觀賞時不跟左邊那位重複） */
function pickRight() {
  if (!leftCpu) return pickOpponents(1)[0]
  const [a, b] = pickOpponents(2)
  return a.id === leftCpu.id ? b : a
}
/** 同機雙打的兩套面板（左邊玩家 1 正著、右邊玩家 2 倒過來）：狀態＋按鈕同一段畫面放兩份 */
const Pane = createReusable()
/** 這一套面板（0＝玩家 1、1＝玩家 2）現在輪到它（輪到才按得到走棋的按鈕）；平常只有右邊一套，永遠算 */
const mineAt = (pane: number) => !hot || (pane === 0) === (state.value.turn === human.value)
/** 打開暫停選單：玩家 2 按的就倒過來給他看 */
function openMenu(face: 0 | 1) {
  hotFace.value = face
  menuOpen.value = true
}
const meName = bn?.watching ? bn.left.name : leftCpu ? leftCpu.name : hot ? S.hotseat.p1 : S.common.you
const meLook = () => (bn?.watching ? bn.left.look : leftCpu ? leftCpu.look : myLook())

/** 規則設定：連線時照房主的 */
const rules = bn ? { ...props.options, ...bn.net.opts } : props.options
const timed = rules.timer !== false
const level = asCardLevel(rules.difficulty)
const layout: Layout = rules.layout === 'belgian' ? 'belgian' : 'standard'

interface Saved {
  state: AbaloneState
  human: Side
  opponent: number
  rng: number
  undoUsed?: boolean
}
const saved = (props.resume ?? null) as Saved | null

const state = shallowRef<AbaloneState>(saved ? saved.state : createAbalone(layout))
const human = ref<Side>(saved ? saved.human : 0)
const grace = useGrace(props.options, state, () => state.value.turn === human.value)
const opponent = ref(bn ? bn.opponent : saved ? opponentById(saved.opponent) : (hot ? hotOpponent() : pickRight()))
if (bn) watchSeats(bn.net, (ps) => (opponent.value = ps[1]))
const phase = ref<'rps' | 'playing' | 'over'>(saved ? 'playing' : 'rps')
const message = ref('')
const menuOpen = ref(false)
const resultOpen = ref(false)
const thinking = ref(false)
const moods = ref<[Mood, Mood]>(['idle', 'idle'])
let rng: RngState = saved ? saved.rng : seedRng(Date.now())
const undoUsed = ref(saved?.undoUsed ?? false)
/** 選起來的彈珠（格子） */
const sel = ref<number[]>([])
const hist: { state: AbaloneState; side: number }[] = []
const timers = new Set<number>()
/** 觀賞：每一步電腦走之前的局面（上一步用） */
const autoPrev: (typeof state.value)[] = []
/** 觀賞：電腦正在等著走下一步 */
let autoWaiting = false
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
/** 這一步是誰走的（0＝左邊、1＝右邊；同機雙打時兩邊都是真人） */
const mover = (): 0 | 1 => (state.value.turn === human.value ? 0 : 1)
const opSide = computed<Side>(() => (human.value === 0 ? 1 : 0))
const seatName = (side: Side) => (side === 0 ? T.black : T.white)
const winner = computed(() => state.value.winner)
const resultTitle = computed(() => (winner.value === null ? T.draw : winner.value === human.value ? (watching || hot || auto ? S.online.watchWin(meName) : T.win) : watching || hot || auto ? S.online.watchWin(opponent.value.name) : T.lose(opponent.value.name)))
/** 輪到你時所有能走的步 */
const moves = computed(() => (myTurn.value ? legalMoves(state.value) : []))
const sameSet = (a: readonly number[], b: readonly number[]) => a.length === b.length && a.every((x) => b.includes(x))
/** 選起來的那組能往哪些方向走 */
const dirs = computed(() => (sel.value.length ? moves.value.filter((m) => sameSet(m.cells, sel.value)).map((m) => m.dir) : []))
const lastMoves = computed(() => state.value.last?.moves ?? null)
const status = computed(() => {
  const t = statusText()
  return watching ? S.online.watchingNow + (t ? '・' + t : '') : t
})
function statusText() {
  if (message.value) return message.value
  if (phase.value === 'over') return resultTitle.value
  if (phase.value === 'rps') return ''
  if (auto) return ap.paused.value ? S.autoplay.paused : T.cpuTurn(state.value.turn === human.value ? meName : opponent.value.name)
  if (hot) return S.hotseat.turnOf(state.value.turn === human.value ? meName : opponent.value.name)
  if (state.value.turn === human.value) return watching ? T.cpuTurn(meName) : T.yourTurn
  return T.cpuTurn(opponent.value.name)
}

// ── 流程 ──
function startAfterRps(playerWins: boolean) {
  ap.reset()
  autoPrev.length = 0
  human.value = playerWins ? 0 : 1
  state.value = createAbalone(layout)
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
  opponent.value = (hot ? hotOpponent() : pickRight())
  state.value = createAbalone(layout)
  hist.length = 0
  message.value = ''
  thinking.value = false
  sel.value = []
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
function commit(a: AbaloneAction, who: 0 | 1): boolean {
  if (who === 0) acted.value = true
  const before = state.value
  const r = applyAbalone(before, a)
  if (!r.ok) {
    message.value = T.errors[r.reason] ?? ''
    playSound('error')
    return false
  }
  hist.push({ state: before, side: before.turn })
  if (auto) autoPrev.push(before)
  state.value = r.state
  sel.value = []
  message.value = ''
  const m = r.state.last?.moves ?? []
  const pushed = m.some(([id]) => ownerOf(id) !== before.turn)
  const off = m.some(([, , to]) => to < 0)
  playSound(pushed ? 'piece' : 'stone')
  // 推出去：推的人得意、被推的嚇一跳
  if (off) {
    window.setTimeout(() => playSound('capture'), 300)
    flash(who, 'smug')
    flash(who === 0 ? 1 : 0, 'shock')
    message.value = hot ? T.cpuPushed(who === 0 ? meName : opponent.value.name) : who === 0 ? T.youPushed : T.cpuPushed(opponent.value.name)
  }
  if (state.value.status !== 'playing') finish()
  else if ((state.value.turn !== human.value || auto) && !bn) scheduleCpu()
  return true
}

function scheduleCpu() {
  if (hot || (auto && autoWaiting)) return
  /** 觀賞時輪到左邊那位電腦 */
  const left = auto && state.value.turn === human.value
  thinking.value = true
  moods.value = left ? ['think', moods.value[1]] : [moods.value[0], 'think']
  const think = 700 + (level === 'high' ? 300 : 0) + Math.random() * 500
  autoWaiting = auto
  later(
    () => {
      autoWaiting = false
      const a = ap.take(() => {
        let x: AbaloneAction | null
        ;[x, rng] = chooseAbaloneAction(state.value, ABALONE_STYLE[level], rng)
        return x
      })
      thinking.value = false
      moods.value = ['idle', 'idle']
      commit(a ?? { type: 'timeout' }, left ? 0 : 1)
    },
    auto ? ap.pace(think) : think,
  )
}

/** 時間到：這一手跳過，換對方 */
function onTimeout() {
  if (bn || !myTurn.value) return
  acted.value = true
  sel.value = []
  const r = applyAbalone(state.value, { type: 'timeout' })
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
  const won = w === human.value
  if (!watching && !hot && !auto) {
    if (w === null) record.draws++
    else if (won) record.wins++
    else record.losses++
    // 表現：推出去幾顆、被推出去幾顆
    const diff = (state.value.lost[opSide.value] - state.value.lost[human.value]) / WIN_OFF
    recordResult('abalone', level, w === null ? 'd' : won ? 'w' : 'l', won ? 0.4 + diff * 0.6 : 0.5 + diff)
  }
  moods.value = w === null ? ['shock', 'shock'] : won ? ['happy', 'sad'] : ['sad', 'happy']
  later(() => {
    playSound(w === null ? 'draw' : won || hot || auto ? 'win' : 'lose')
    resultOpen.value = true
  }, wait)
}

// ── 你的操作 ──
watch(state, () => {
  resignArmed.value = false
})
const own = (c: number) => state.value.board[c] >= 0 && ownerOf(state.value.board[c]) === (hot ? state.value.turn : human.value)
/** 點一格：自己的彈珠＝選（同一條線最多三顆）；旁邊的格子＝往那邊走 */
function pick(c: number) {
  if (!myTurn.value) return
  message.value = ''
  if (own(c)) {
    const cur = sel.value
    if (cur.includes(c)) {
      // 再點一下選起來的＝放掉那顆（剩下的還是一條線才留著）
      const rest = cur.filter((x) => x !== c)
      sel.value = rest.length && lineOf(rest) ? rest : []
      return playSound('piecePick')
    }
    // 跟選起來的在同一條線上（中間隔一格也行）：連中間的一起選
    for (const s of cur) {
      for (let d = 0; d < 6; d++) {
        const path: number[] = []
        let at = STEP[s][d]
        while (at >= 0 && path.length < 3) {
          path.push(at)
          if (at === c) break
          at = STEP[at][d]
        }
        if (path[path.length - 1] !== c) continue
        const next = [...new Set([...cur, ...path])]
        const line = next.length <= 3 ? lineOf(next) : null
        if (line && next.every(own)) {
          sel.value = line.cells
          return playSound('piecePick')
        }
      }
    }
    sel.value = [c]
    return playSound('piecePick')
  }
  if (!sel.value.length) return
  // 點選起來那組旁邊的格子：往那邊走（好幾個方向都行時挑最順的）
  const options = dirs.value.filter((d) => sel.value.some((s) => STEP[s][d] === c || (STEP[s][d] >= 0 && STEP[STEP[s][d]][d] === c && sel.value.length > 1)))
  if (options.length) return go(sel.value, options[0])
  sel.value = []
}
function go(cells: number[], dir: number) {
  if (!moves.value.some((m) => sameSet(m.cells, cells) && m.dir === dir)) {
    message.value = T.errors.blocked
    playSound('error')
    return
  }
  mine({ type: 'move', cells, dir })
}
function pickDir(d: number) {
  if (myTurn.value && sel.value.length) go(sel.value, d)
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
  const r = applyAbalone(state.value, { type: 'resign', side: hot ? ((pane === 0 ? human.value : 1 - human.value) as typeof human.value) : human.value })
  if (r.ok) state.value = r.state
  finish(260)
}
/** 自己走一步：連線時送給伺服器（等它送回來才真的走），單人時直接走 */
function mine(a: AbaloneAction) {
  if (!bn) return void commit(a, mover())
  if (!applyAbalone(state.value, a).ok) return
  acted.value = true
  sel.value = []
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
  sel.value = []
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
function netApply(ev: { type: string; player: number; cells?: unknown; dir?: unknown }) {
  const who = ev.player === human.value ? 0 : 1
  if (ev.type === 'move') commit({ type: 'move', cells: ev.cells as number[], dir: ev.dir as number }, who)
  else {
    const r = applyAbalone(state.value, { type: 'timeout' })
    if (r.ok) {
      hist.push({ state: state.value, side: state.value.turn })
      state.value = r.state
      if (who === 0) ((message.value = S.common.timedOut), playSound('error'))
    }
  }
  later(() => bn!.next(), ev.type === 'timeout' ? 50 : 420)
}
function netResign(player: number) {
  if (phase.value === 'playing') {
    const r = applyAbalone(state.value, { type: 'resign', side: player as Side })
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

// ── 觀賞電腦對戰：暫停／繼續、上一步（退一步並暫停；繼續時照原本那一步走） ──
function autoToggle() {
  ap.paused.value = !ap.paused.value
  if (!ap.paused.value && phase.value === 'playing' && !autoWaiting && autoStalled) {
    autoStalled = false
    scheduleCpu()
  }
}
/** 退回上一步之後還沒排下一步（繼續時要自己排） */
let autoStalled = false
const autoCanBack = computed(() => {
  void state.value
  return auto && autoPrev.length > 0
})
function autoBack() {
  if (!autoCanBack.value || !ap.back()) return
  timers.forEach((t) => window.clearTimeout(t))
  timers.clear()
  autoWaiting = false
  autoStalled = true
  thinking.value = false
  if (phase.value === 'over') {
    phase.value = 'playing'
    resultOpen.value = false
  }
  const prev = autoPrev.pop()!
  void prev
  revertTo(hist.length - 1)
}
</script>

<template>
  <section class="gm" :class="{ 'hot-room': hot, 'hot-face': hot && hotFlip }">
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
      <div v-if="phase !== 'rps'" class="pool">
        <span class="t-label">{{ T.pushedLabel }}</span>
        <span class="dots"><i v-for="k in WIN_OFF" :key="k" :class="[`c${opSide}`, { on: k <= state.lost[opSide] }]" /></span>
      </div>
      <Pane.Reuse v-if="hot" :pane="0" />
    </aside>

    <div class="board-wrap">
      <Board3D :off="hot">
        <AbaloneBoard
          :board="state.board"
          :lost="state.lost"
          :view="human"
          :interactive="myTurn"
          :selected="sel"
          :dirs="dirs"
          :last="lastMoves"
          @pick="pick"
          @dir="pickDir"
        />
      </Board3D>
    </div>

    <aside class="side right">
      <div class="who rise" style="--i: 1" :class="{ active: phase === 'playing' && state.turn !== human }">
        <span class="av"><TossTarget v-slot="{ mood }" seat="p1" from="p0" :net="bn ? toAbs(bn.net, 1) : undefined" :off="watching || auto" :info="tossInfoOf(opponent)"><Avatar :look="opponent.look" :mood="mood ?? moods[1]" flip talk /></TossTarget></span>
      </div>
      <p class="nm t-black"><span class="dotc" :class="`c${opSide}`" /><span class="hl" :class="{ on: phase === 'playing' && state.turn !== human }" />{{ opponent.name }}</p>
      <p class="t-label tg">{{ opponent.tag }}<template v-if="phase !== 'rps'"> · {{ seatName(opSide) }}</template></p>
      <div v-if="phase !== 'rps'" class="pool">
        <span class="t-label">{{ T.pushedLabel }}</span>
        <span class="dots"><i v-for="k in WIN_OFF" :key="k" :class="[`c${human}`, { on: k <= state.lost[human] }]" /></span>
      </div>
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
            <div class="pair" :class="{ undoWide: undoArmed || !!bn?.undoAsked.value, resignWide: resignArmed }">
              <div class="slot u" :class="{ used: usedUndo }">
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
      <p class="final t-slab"><span>{{ state.lost[opSide] }}</span> : <span>{{ state.lost[human] }}</span></p>
      <p class="t-label pb-[0.3rem] text-ink-2">{{ T.finalLabel }}</p>
      <p class="text-[0.95rem]">{{ T.endReason[state.status] }}</p>
      <p v-if="!watching && !hot" class="t-label pt-[0.4rem] text-ink-2">{{ T.record(record.wins, record.losses, record.draws) }}</p>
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
.board-wrap {
  /* 六角形棋盤比較寬（寬：高＝122：107） */
  height: min(100%, calc((100vw - 23rem - var(--cut-l) - var(--cut-r)) * 0.877));
  aspect-ratio: 122 / 107;
  align-self: center;
  flex-shrink: 0;
  animation: rise 520ms var(--ease-out) both;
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
  background: var(--color-ink);
}
.dotc.c1 {
  background: var(--color-card);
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
.pool {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.25rem;
  margin-top: 0.4rem;
}
.pool .t-label {
  font-size: 0.56rem;
  color: var(--color-ink-2);
}
/* 只剩 3 顆、可以飛子：黃底小標（電腦飛起來才不會看起來像亂走） */
.pool .fly {
  padding: 0.08rem 0.35rem;
  background: var(--color-yellow);
  color: var(--on-yellow);
}
/* 手上還沒放的子：一排小圓 */
.dots {
  display: flex;
  max-width: 6.4rem;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.18rem;
}
.dots i {
  width: 0.62rem;
  height: 0.62rem;
  border: 0.09rem solid var(--color-ink);
  border-radius: 50%;
}
/* 推出去幾顆：6 個空圈，推出一顆塗上一顆（對方的顏色） */
.dots i {
  opacity: 0.3;
  transition:
    opacity 300ms,
    transform 300ms var(--ease-back);
}
.dots i.on {
  opacity: 1;
  transform: scale(1.12);
}
.dots i.c0 {
  background: var(--color-ink);
}
.dots i.c1 {
  background: var(--color-card);
}
.c0 {
  color: var(--color-red);
}
.c1 {
  color: var(--color-blue);
}
.final {
  margin-bottom: 0.3rem;
  font-size: 2rem;
  line-height: 1.1;
}
.tip {
  margin-top: 0.25rem;
  font-size: 0.68rem;
  line-height: 1.4;
  color: var(--color-ink-2);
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
.swap {
  margin-bottom: 0.7rem;
}
.swapbtn-enter-active {
  animation: rise 360ms var(--ease-back) both;
}
.swapbtn-leave-active {
  transition:
    opacity 200ms,
    transform 200ms;
}
.swapbtn-leave-to {
  opacity: 0;
  transform: translateY(0.6rem);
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
/* 已悔過棋：字比較長，拿掉箭頭才不會擠出按鈕 */
.pair .slot.used :deep(.ic) {
  display: none;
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

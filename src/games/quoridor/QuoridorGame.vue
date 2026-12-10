<script setup lang="ts">
// 步步為營對局：你在左、對手在右，中間一張 9 × 9 棋盤。開局猜拳，贏的人拿紅子先走；自己永遠在棋盤下面、往上走。
// 四人（規則設定「人數」4 人）：不猜拳，紅子先走、順時針輪流；右邊一欄列出三位對手。
// 操作：「走棋」時能走的格子出現圓點，點一下就走；「放牆」時點格子之間的溝出現牆的預覽，再點一次同一個地方（或按「放這裡」）才放下。
// 悔棋每局一次：棋子滑回去、牆收起來（連線時要對方同意）。
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { playSound } from '@/core/audio'
import { useBoardNet } from '@/core/boardNet'
import { useGrace } from '@/core/grace'
import { matchPlayers, toAbs, watchSeats } from '@/core/onlineMatch'
import TossTarget from '@/ui/toss/TossTarget.vue'
import { myTossInfo, tossInfoOf } from '@/core/toss'
import { opponentById, pickOpponents, type Opponent } from '@/core/opponents'
import { hotFace, hotFlip, hotOpponent, isHot } from '@/core/hotseat'
import { isAuto, useAutoplay } from '@/core/autoplay'
import { createReusable } from '@/ui/reuse'
import { myLook } from '@/core/profile'
import { recordResult, stats } from '@/core/settings'
import { S } from '@/data/strings'
import { TURN_SECONDS } from '@/data/timer'
import { asLevel, extraThink, quoridorAt } from '@/engine/common/difficulty'
import { seedRng, type RngState } from '@/engine/common/rng'
import { chooseQuoridorAction } from '@/engine/quoridor/ai'
import { applyQuoridor, createQuoridor, distance, opponents, pawnMoves, playersOf, sidesOf, wallProblem, WALLS_EACH, WALLS_EACH_4, type Orient, type QuoridorAction, type QuoridorState, type Side } from '@/engine/quoridor/rules'
import type { GameDef } from '@/games/types'
import Avatar from '@/ui/art/Avatar.vue'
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
import QuoridorBoard from './QuoridorBoard.vue'

const props = defineProps<{ game: GameDef; options: Record<string, string | boolean>; resume?: unknown }>()
const emit = defineEmits<{ exit: []; save: [data: unknown] }>()
const T = S.quoridor
const record = stats.quoridor
/** 連線對局：伺服器當裁判（猜拳、走棋、放牆、悔棋、認輸都經過伺服器）；沒有就是一般的單人對電腦 */
const bn = props.resume
  ? null
  : useBoardNet('quoridor', {
      watchStart: (leftFirst) => startAfterRps(leftFirst),
      apply: (ev) => netApply(ev),
      undo: (by) => netUndo(by),
      resign: (player) => netResign(player),
    }, { noRps: (m) => m.opts.players === '4' })
/** 觀戰：只能看，畫面左邊是 0 號座位那位玩家 */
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
const level = asLevel(rules.difficulty)

interface Saved {
  state: QuoridorState
  human: Side
  opponent: number
  /** 四人：每個座位的電腦（自己的座位放 -1） */
  opponents?: number[]
  rng: number
  undoUsed?: boolean
}
const saved = (props.resume ?? null) as Saved | null

/** 幾個人（存檔照存檔的；連線照房主的；單人照規則設定） */
const four = saved ? playersOf(saved.state) === 4 : rules.players === '4'
const newGame = () => createQuoridor(four ? 4 : 2)
const wallsEach = four ? WALLS_EACH_4 : WALLS_EACH
const state = shallowRef<QuoridorState>(saved ? saved.state : newGame())
const human = ref<Side>(saved ? saved.human : bn?.noRps ? (bn.mySide.value as Side) : 0)
const grace = useGrace(props.options, state, () => state.value.turn === human.value)
const opponent = ref(bn ? bn.opponent : saved ? opponentById(saved.opponent) : (hot ? hotOpponent() : pickRight()))
/** 四人：每個座位（引擎的編號）是誰（自己的座位不用） */
const seatOpps = ref<(Opponent | null)[]>([])
function fourOpps(): (Opponent | null)[] {
  if (bn) {
    // 連線：座位就是引擎的編號；matchPlayers 是自己的視角（0＝自己、1＝下一個座位…）
    const ps = matchPlayers(bn.net)
    return [0, 1, 2, 3].map((side) => (side === human.value ? null : ps[(side - human.value + 4) % 4]))
  }
  const ids = saved?.opponents
  // 觀賞：自己的座位坐的是左邊那位電腦，另外三位不跟他重複
  const pick = ids ? null : pickOpponents(4).filter((o) => o.id !== leftCpu?.id).slice(0, 3)
  let k = 0
  return [0, 1, 2, 3].map((side) => (side === human.value ? null : ids ? opponentById(ids[side]) : pick![k++]))
}
if (four) seatOpps.value = fourOpps()
// 連線：對手離開房間、改由電腦代打時，名字換成「＿（電腦代打）」
if (bn) watchSeats(bn.net, (ps) => (four ? (seatOpps.value = fourOpps()) : (opponent.value = ps[1])))
/** side 這個座位的對手（雙人就是唯一那位） */
const oppOf = (side: Side): Opponent => (leftCpu && side === human.value ? leftCpu : four ? seatOpps.value[side] ?? opponent.value : opponent.value)
const nameOf = (side: Side) => (side === human.value ? meName : oppOf(side).name)
/** 四人時右邊一欄照輪流順序列出三位對手 */
const others = computed(() => (four ? sidesOf(state.value).filter((x) => x !== human.value) : []))
const phase = ref<'rps' | 'playing' | 'over'>(saved || four ? 'playing' : 'rps')
const message = ref('')
const menuOpen = ref(false)
const resultOpen = ref(false)
const thinking = ref(false)
/** 每個座位的表情（引擎的編號） */
const moods = ref<Mood[]>(['idle', 'idle', 'idle', 'idle'])
let rng: RngState = saved ? saved.rng : seedRng(Date.now())
const undoUsed = ref(saved?.undoUsed ?? false)
/** 放牆模式、牆的預覽（點一下預覽、再點同一個地方才放） */
const wallMode = ref(false)
const preview = ref<{ at: number; o: Orient } | null>(null)
const hoverWall = ref<{ at: number; o: Orient } | null>(null)
/** 每一步之前的局面、誰走的（悔棋找「那一方上一手之前」） */
const hist: { state: QuoridorState; side: number }[] = []
const timers = new Set<number>()
/** 觀賞：每一步電腦走之前的局面（上一步用） */
const autoPrev: (typeof state.value)[] = []
/** 觀賞：電腦正在等著走下一步 */
let autoWaiting = false
const later = (fn: () => void, ms: number) => {
  const id = window.setTimeout(() => {
    timers.delete(id)
    // 暫停中（選單打開）：電腦也停下來，等繼續再走（連線對局不能暫停）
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
const targets = computed(() => (myTurn.value && !wallMode.value ? pawnMoves(state.value) : []))
const opSide = computed<Side>(() => (human.value === 0 ? 1 : 0))
/** 雙人時右邊那位的座位；四人時「輪到的人不是自己」就算右邊 */
const mood = (side: Side) => moods.value[side]
/** 丟道具用的座位名稱：四人照座位 q0～q3，兩人照五子棋 p0／p1 */
const mySeatKey = computed(() => (four ? `q${human.value}` : 'p0'))
const canWall = computed(() => myTurn.value && state.value.wallsLeft[hot ? state.value.turn : human.value] > 0)
/** 畫面上的預覽：點過的優先，沒有就是滑鼠停的位置 */
const shownPreview = computed(() => {
  const w = preview.value ?? (wallMode.value ? hoverWall.value : null)
  return w ? { ...w, ok: !wallProblem(state.value, w.at, w.o) } : null
})
const seatName = (side: Side) => T.colors[side]
const winner = computed(() => state.value.winner)
const resultTitle = computed(() => {
  const w = winner.value
  if (w === null) return T.draw
  if (watching || hot || auto) return S.online.watchWin(nameOf(w))
  return w === human.value ? T.win : T.lose(nameOf(w))
})
const status = computed(() => {
  const t = statusText()
  return watching ? S.online.watchingNow + (t ? '・' + t : '') : t
})
function statusText() {
  if (message.value) return message.value
  if (phase.value === 'over') return resultTitle.value
  if (phase.value === 'rps') return ''
  if (auto) return ap.paused.value ? S.autoplay.paused : T.cpuTurn(nameOf(state.value.turn))
  if (hot) return S.hotseat.turnOf(nameOf(state.value.turn))
  if (state.value.turn === human.value) return watching ? T.cpuTurn(meName) : T.yourTurn
  return T.cpuTurn(nameOf(state.value.turn))
}
const toGo = (side: Side) => distance(state.value, side)
const lastShown = computed(() => {
  const l = state.value.last
  return l ? (l.type === 'move' ? { type: 'move' as const, from: l.from, to: l.to } : { type: 'wall' as const, at: l.at, o: l.o }) : null
})

// ── 流程 ──
function startAfterRps(playerWins: boolean) {
  ap.reset()
  autoPrev.length = 0
  human.value = playerWins ? 0 : 1
  state.value = newGame()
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
  state.value = newGame()
  hist.length = 0
  message.value = ''
  thinking.value = false
  wallMode.value = false
  preview.value = null
  moods.value = ['idle', 'idle', 'idle', 'idle']
  undoUsed.value = false
  acted.value = false
  // 四人不猜拳：你拿紅子先走
  if (four) {
    human.value = 0
    seatOpps.value = fourOpps()
    phase.value = 'playing'
  } else phase.value = 'rps'
  if (hot || auto) startAfterRps(four || Math.random() < 0.5)
}

function setMood(side: Side, m: Mood) {
  const next = [...moods.value]
  next[side] = m
  moods.value = next
}
function flash(side: Side, m: Mood) {
  setMood(side, m)
  later(() => {
    if (moods.value[side] === m && phase.value === 'playing') setMood(side, 'idle')
  }, 1200)
}

/** 做一步（輪到的那一位） */
function commit(a: QuoridorAction): boolean {
  const before = state.value
  const who = before.turn
  if (who === human.value) acted.value = true
  const r = applyQuoridor(before, a)
  if (!r.ok) {
    message.value = T.errors[r.reason] ?? ''
    playSound('error')
    return false
  }
  hist.push({ state: before, side: before.turn })
  if (auto) autoPrev.push(before)
  state.value = r.state
  message.value = ''
  preview.value = null
  wallMode.value = false
  if (a.type === 'wall') {
    playSound('xqPiece')
    // 這道牆讓某個對手多繞好幾步：放的人得意、被擋的人嚇一跳
    let victim: Side = who
    let gain = 0
    for (const o of opponents(before, who)) {
      const g = distance(r.state, o) - distance(before, o)
      if (g > gain) [victim, gain] = [o, g]
    }
    if (gain >= 3) {
      flash(who, 'smug')
      flash(victim, 'shock')
    }
  } else playSound('piece')
  if (state.value.status !== 'playing') finish()
  else if ((state.value.turn !== human.value || auto) && !bn) scheduleCpu()
  return true
}

function scheduleCpu() {
  if (hot || (auto && autoWaiting)) return
  thinking.value = true
  const side = state.value.turn
  setMood(side, 'think')
  const st = quoridorAt(oppOf(side).persona.chess, level)
  const think = 700 + st.depth * 150 + extraThink(level) + Math.random() * 500
  autoWaiting = auto
  later(
    () => {
      autoWaiting = false
      const a = ap.take(() => {
        let x: QuoridorAction | null
        ;[x, rng] = chooseQuoridorAction(state.value, st, rng)
        return x
      })
      thinking.value = false
      setMood(side, 'idle')
      if (a) commit(a)
    },
    auto ? ap.pace(think) : think,
  )
}

/** 時間到：這一步跳過，換對方 */
function onTimeout() {
  if (bn || !myTurn.value) return
  acted.value = true
  preview.value = null
  wallMode.value = false
  const r = applyQuoridor(state.value, { type: 'timeout' })
  if (!r.ok) return
  hist.push({ state: state.value, side: state.value.turn })
  state.value = r.state
  playSound('error')
  if (state.value.status !== 'playing') return finish()
  message.value = S.common.timedOut
  scheduleCpu()
}

function finish(wait = 900) {
  phase.value = 'over'
  const w = winner.value
  if (watching || hot || auto) void 0 // 觀戰不記戰績
  else if (w === null) record.draws++
  else if (w === human.value) record.wins++
  else record.losses++
  // 表現：贏的話對方離終點越遠越好；輸的話自己越接近越好
  const far = Math.min(8, w === human.value ? Math.min(...opponents(state.value, human.value).map((o) => distance(state.value, o))) : distance(state.value, human.value))
  if (!watching && !hot && !auto) recordResult('quoridor', level, w === null ? 'd' : w === human.value ? 'w' : 'l', w === human.value ? 0.3 + far / 12 : 1 - far / 8)
  moods.value = [0, 1, 2, 3].map((x) => (w === null ? 'shock' : x === w ? 'happy' : 'sad'))
  later(() => {
    playSound(w === null ? 'draw' : w === human.value || hot || auto ? 'win' : 'lose')
    resultOpen.value = true
  }, wait)
}

// ── 你的操作 ──
/** 規則設定「按兩下才走」（預設關，可以當場改）：第一下選要走到哪（出現淡淡的棋子），再點同一格或按「走這裡」才走 */
const doubleTap = computed(() => props.options.doubleTap === true)
const moveTo = ref(-1)
watch(state, () => {
  moveTo.value = -1
  resignArmed.value = false
})
function pick(i: number) {
  if (!myTurn.value || wallMode.value) return
  if (!targets.value.includes(i)) {
    moveTo.value = -1
    return
  }
  // 預設點一下就走；規則設定開了「按兩下才走」才要再點一次
  if (!doubleTap.value || moveTo.value === i) {
    moveTo.value = i
    return confirmMove()
  }
  moveTo.value = i
  message.value = ''
  playSound('piecePick')
}
function confirmMove() {
  if (!myTurn.value || moveTo.value < 0) return
  const to = moveTo.value
  moveTo.value = -1
  mine({ type: 'move', to })
}

// 認輸並結算：要按兩次（第一次變成「再按一次認輸」，2.5 秒內再按才算）
const resignArmed = ref(false)
/** 按了第一下認輸的是哪一套面板 */
const armedPane = ref(1)
/** 悔棋按了第一下（「再按一次悔棋」）：悔棋變寬、認輸先藏起來 */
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
  const r = applyQuoridor(state.value, { type: 'resign', side: hot ? ((pane === 0 ? human.value : 1 - human.value) as typeof human.value) : human.value })
  if (r.ok) state.value = r.state
  finish(260)
}
function setMode(wall: boolean) {
  if (wall && !canWall.value) return
  wallMode.value = wall
  moveTo.value = -1
  preview.value = null
  message.value = ''
  playSound('piecePick')
}
/** 點溝：第一下預覽，再點同一道才放 */
function tapWall(at: number, o: Orient) {
  if (!canWall.value) return
  const p = preview.value
  if (p && p.at === at && p.o === o) return placeWall()
  preview.value = { at, o }
  const bad = wallProblem(state.value, at, o)
  message.value = bad ? T.errors[bad] : ''
  if (bad) playSound('error')
}
function placeWall() {
  const p = preview.value
  if (!p) return
  const bad = wallProblem(state.value, p.at, p.o)
  if (bad) {
    message.value = T.errors[bad]
    playSound('error')
    return
  }
  mine({ type: 'wall', at: p.at, o: p.o })
}
/** 自己做一步：連線時送給伺服器（等它送回來才真的做），單人時直接做 */
function mine(a: QuoridorAction) {
  if (!bn) return void commit(a)
  if (!applyQuoridor(state.value, a).ok) return
  acted.value = true
  preview.value = null
  wallMode.value = false
  bn.send(a)
}

// ── 悔棋 ──
const canUndo = computed(() => {
  void state.value // hist 跟著 state 一起變：讀一下讓它重新算
  if (watching || phase.value !== 'playing') return false
  // 同機雙打：退回最後一步（每一步都能悔）
  if (hot) return hist.length > 0
  return hist.some((h) => h.side === human.value) && (bn ? true : !undoUsed.value)
})
const usedUndo = computed(() => (bn ? bn.undoUsed.value : undoUsed.value))
/** 倒回到 hist[k] 之前（棋子滑回去、牆收起來） */
function revertTo(k: number) {
  state.value = hist[k].state
  hist.splice(k)
  message.value = ''
  preview.value = null
  wallMode.value = false
  moods.value = ['idle', 'idle', 'idle', 'idle']
  playSound('piecePick')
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
if (bn) watch(bn.undoRefused, () => (message.value = four ? T.undoNo : S.common.undoRefused(opponent.value.name)))

// ── 連線對局：伺服器送來的每一步 ──
function netApply(ev: { type: string; player: number; to?: unknown; at?: unknown; o?: unknown }) {
  const who = ev.player === human.value ? 0 : 1
  if (ev.type === 'move') commit({ type: 'move', to: ev.to as number })
  else if (ev.type === 'wall') commit({ type: 'wall', at: ev.at as number, o: ev.o as Orient })
  else {
    const r = applyQuoridor(state.value, { type: 'timeout' })
    if (r.ok) {
      hist.push({ state: state.value, side: state.value.turn })
      state.value = r.state
      if (who === 0) ((message.value = S.common.timedOut), playSound('error'))
      if (state.value.status !== 'playing') finish()
    }
  }
  later(() => bn!.next(), ev.type === 'timeout' ? 50 : 360)
}
function netResign(player: number) {
  if (phase.value === 'playing') {
    const r = applyQuoridor(state.value, { type: 'resign', side: player as Side })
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
  return { state: state.value, human: human.value, opponent: opponent.value.id, ...(four ? { opponents: seatOpps.value.map((o) => o?.id ?? -1) } : {}), rng, undoUsed: undoUsed.value }
}
function saveAndExit() {
  const data = snapshot()
  if (data) emit('save', data)
}
defineExpose({ pause: () => phase.value === 'playing' && !resultOpen.value && (menuOpen.value = true), snapshot })
if (saved && state.value.turn !== human.value) scheduleCpu()
// 同機雙打：不猜拳，隨機決定誰先（等整個畫面準備好再開始）
if (hot || auto) queueMicrotask(() => startAfterRps(four || Math.random() < 0.5))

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
      <div class="stock">
        <span v-for="k in wallsEach" :key="k" class="bar" :class="{ used: k > state.wallsLeft[human] }" />
      </div>
      <p class="t-label wl">{{ T.wallsLeft(state.wallsLeft[human]) }}</p>
      <div class="who rise" :class="{ active: phase === 'playing' && state.turn === human }">
        <span class="av"><TossTarget v-slot="{ mood: hit }" :seat="mySeatKey" :from="hot ? 'p1' : undefined" :net="bn ? (four ? human : toAbs(bn.net, 0)) : undefined" :info="hot ? { name: meName, look: meLook() } : myTossInfo(meName)"><Avatar :look="meLook()" :mood="hit ?? mood(human)" /></TossTarget></span>
      </div>
      <p class="nm t-black"><span class="dotc" :class="`c${human}`" /><span class="hl" :class="{ on: phase === 'playing' && state.turn === human }" />{{ meName }}</p>
      <p v-if="phase !== 'rps'" class="t-label tg">{{ seatName(human) }}</p>
      <p v-if="phase !== 'rps'" class="togo"><span class="t-label">{{ T.toGoLabel }}</span><b class="t-slab">{{ toGo(human) }}</b><span class="t-label">{{ T.steps }}</span></p>
      <Pane.Reuse v-if="hot" :pane="0" />
    </aside>

    <div class="board-wrap">
      <Board3D :off="hot">
        <QuoridorBoard
          :pawns="state.pawns"
          :h="state.h"
          :v="state.v"
          :h-by="state.hBy"
          :v-by="state.vBy"
          :view="human"
          :targets="targets"
          :wall-mode="wallMode"
          :preview="shownPreview"
          :ghost="moveTo >= 0 ? { cell: moveTo, side: hot ? state.turn : human } : null"
          :interactive="myTurn"
          :last="lastShown"
          @pick="pick"
          @wall="tapWall"
          @hover="(w) => (hoverWall = w)"
        />
      </Board3D>
    </div>

    <aside class="side right">
      <!-- 四人：三位對手一人一排（頭像、名字、還差幾步、剩幾道牆） -->
      <div v-if="four" class="opps">
        <div v-for="(sd, k) in others" :key="sd" class="opp rise" :style="{ '--i': k }" :class="{ active: phase === 'playing' && state.turn === sd }">
          <span class="oav"><TossTarget v-slot="{ mood: hit }" :seat="`q${sd}`" :from="mySeatKey" :off="watching || auto" :net="bn ? sd : undefined" :info="tossInfoOf(oppOf(sd))"><Avatar :look="oppOf(sd).look" :mood="hit ?? mood(sd)" flip talk /></TossTarget></span>
          <span class="oinfo">
            <span class="onm t-black"><span class="dotc" :class="`c${sd}`" /><span class="hl" :class="{ on: phase === 'playing' && state.turn === sd }" />{{ oppOf(sd).name }}</span>
            <span class="orow">
              <span class="togo"><span class="t-label">{{ T.toGoLabel }}</span><b class="t-slab">{{ toGo(sd) }}</b><span class="t-label">{{ T.steps }}</span></span>
              <span class="stock xs"><span v-for="n in wallsEach" :key="n" class="bar" :class="{ used: n > state.wallsLeft[sd] }" /></span>
            </span>
          </span>
        </div>
      </div>
      <template v-else>
      <div class="who rise" style="--i: 1" :class="{ active: phase === 'playing' && state.turn !== human }">
        <span class="av"><TossTarget v-slot="{ mood: hit }" seat="p1" :from="mySeatKey" :off="watching || auto" :net="bn ? toAbs(bn.net, 1) : undefined" :info="tossInfoOf(opponent)"><Avatar :look="opponent.look" :mood="hit ?? mood(opSide)" flip talk /></TossTarget></span>
      </div>
      <p class="nm t-black"><span class="dotc" :class="`c${opSide}`" /><span class="hl" :class="{ on: phase === 'playing' && state.turn !== human }" />{{ opponent.name }}</p>
      <p class="t-label tg">{{ opponent.tag }}<template v-if="phase !== 'rps'"> · {{ seatName(opSide) }}</template></p>
      <p v-if="phase !== 'rps'" class="togo"><span class="t-label">{{ T.toGoLabel }}</span><b class="t-slab">{{ toGo(opSide) }}</b><span class="t-label">{{ T.steps }}</span></p>
      <div class="stock sm">
        <span v-for="k in wallsEach" :key="k" class="bar" :class="{ used: k > state.wallsLeft[opSide] }" />
      </div>
      </template>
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
            <!-- 走棋／放牆：點哪一邊都會切換 -->
            <button type="button" class="modes" :disabled="!myTurn || !mineAt(pane) || (!wallMode && !canWall)" @click="setMode(!wallMode)">
              <span class="mode" :class="{ on: !wallMode }">{{ T.modeMove }}</span>
              <span class="mode" :class="{ on: wallMode }">{{ T.modeWall(state.wallsLeft[hot ? state.turn : human]) }}</span>
            </button>
            <Btn v-if="wallMode" class="mt-[0.9rem]" tone="red" icon="check" block :disabled="!preview || !shownPreview?.ok || !mineAt(pane)" @click="placeWall">{{ T.placeWall }}</Btn>
            <Btn v-else-if="doubleTap" class="mt-[0.9rem]" tone="red" icon="check" block :disabled="!myTurn || !mineAt(pane) || moveTo < 0" @click="confirmMove">{{ T.moveHere }}</Btn>
            <!-- 悔棋、認輸並排。其中一顆按了第一下（「再按一次＿」）時，它變寬佔滿整排、另一顆縮起來藏好；
                 恢復時再展開回來。對方要求悔棋時（「同意／不同意」）也是悔棋那顆佔整排 -->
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
  gap: 1.4rem;
  padding: 0.7rem 1.2rem;
}
.board-wrap {
  /* 棋盤不能大到把兩邊擠扁：至少留 23rem 給左右兩欄 */
  height: min(100%, calc(100vw - 23rem - var(--cut-l) - var(--cut-r)));
  align-self: center;
  aspect-ratio: 1;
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
.left {
  justify-content: flex-end;
  padding-bottom: 0.6rem;
}
.right {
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
  background: var(--color-red);
}
.dotc.c1 {
  background: var(--color-blue);
}
.dotc.c2 {
  background: var(--color-yellow);
}
.dotc.c3 {
  background: var(--color-green);
}
/* 四人：右邊三位對手一人一排 */
.opps {
  display: flex;
  width: 100%;
  max-width: 13rem;
  flex-direction: column;
  gap: 0.35rem;
}
.opp {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  transition: transform 300ms var(--ease-back);
}
.opp.active {
  transform: translateX(-0.3rem);
}
.oav {
  width: 2.7rem;
  height: 2.7rem;
  flex-shrink: 0;
}
.oav :deep(svg) {
  width: 100%;
  height: 100%;
}
.oinfo {
  display: flex;
  min-width: 0;
  flex-direction: column;
}
.onm {
  position: relative;
  display: flex;
  align-items: center;
  gap: 0.25rem;
  padding: 0 0.2rem;
  font-size: 0.9rem;
  line-height: 1.3;
  white-space: nowrap;
}
.orow {
  display: flex;
  align-items: center;
  gap: 0.4rem;
}
.orow .togo {
  margin-top: 0;
}
.orow .togo b {
  font-size: 1rem;
}
.stock.xs {
  margin: 0;
  gap: 0.12rem;
}
.stock.xs .bar {
  width: 0.28rem;
  height: 0.8rem;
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
}
/* 手上還有幾道牆：一排小黃條，用掉的變淡 */
.stock {
  display: flex;
  max-width: 8rem;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.18rem;
  margin: 0.4rem 0 0.1rem;
}
.bar {
  width: 0.35rem;
  height: 1.3rem;
  border: 0.1rem solid var(--color-ink);
  background: var(--color-yellow);
  transition:
    opacity 260ms,
    transform 260ms var(--ease-out);
}
.bar.used {
  opacity: 0.18;
  transform: translateY(0.25rem);
}
.stock.sm .bar {
  height: 1rem;
}
.wl {
  margin-bottom: 0.6rem;
  font-size: 0.55rem;
  color: var(--color-ink-2);
}
/* 還差幾步：名字下面（跟撿紅點的分數一樣） */
.togo {
  display: flex;
  align-items: baseline;
  gap: 0.2rem;
  margin-top: 0.15rem;
}
.togo .t-label {
  font-size: 0.55rem;
  color: var(--color-ink-2);
}
.togo b {
  font-size: 1.2rem;
  line-height: 1;
  color: var(--color-red);
}
.status-box {
  margin-top: auto;
  text-align: center;
}
.status {
  margin-top: 0.2rem;
  font-size: 1.05rem;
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
/* 走棋／放牆：兩格切換（點哪一邊都會換） */
.modes {
  display: grid;
  width: 100%;
  grid-template-columns: 1fr 1.6fr;
  padding: 0;
  border: 0.14rem solid var(--color-ink);
  background: var(--color-card);
  cursor: pointer;
}
.modes:disabled {
  cursor: default;
}
.modes:disabled .mode {
  opacity: 0.45;
}
.mode {
  padding: 0.45rem 0.15rem;
  font-size: 0.74rem;
  white-space: nowrap;
  font-weight: 900;
  color: var(--color-ink-2);
  transition:
    background 160ms,
    color 160ms;
}
.mode + .mode {
  border-left: 0.14rem solid var(--color-ink);
}
.mode.on {
  background: var(--color-ink);
  color: var(--color-card);
}

.pair {
  display: flex;
  /* 底下、右邊給按鈕的偏移陰影留位置（格子要裁掉縮起來的那顆，陰影不能一起被裁掉） */
  margin: 0.9rem -0.3rem -0.35rem 0;
}
/* 兩顆各佔一半；某一顆按了第一下時，它展開佔滿整排、另一顆縮到沒有寬度並淡掉（反過來也一樣） */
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
.pair.undoWide .slot.r {
  margin-left: 0;
}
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

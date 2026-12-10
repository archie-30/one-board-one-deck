<script setup lang="ts">
// 將棋對局：你在左、對手在右，中間一張棋盤；兩邊頭像旁是各自的持駒。
// 開局猜拳，贏的人拿先手先走；玩家那一方永遠在棋盤下方。
// 操作：點自己的棋子 → 能走的位置出現圓點 → 點那個位置走過去（進敵陣時問要不要升變）；
//       點自己的持駒 → 能打的空格出現圓點 → 點那一格打下去。
// 流程（猜拳、悔棋、倒數、存檔、連線）照西洋棋／象棋的對局畫面。
import { useGrace } from '@/core/grace'
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { playSound } from '@/core/audio'
import { opponentById, pickOpponents } from '@/core/opponents'
import { hotFace, hotFlip, hotOpponent, isHot } from '@/core/hotseat'
import { isAuto, useAutoplay } from '@/core/autoplay'
import { createReusable } from '@/ui/reuse'
import { useBoardNet } from '@/core/boardNet'
import { toAbs, watchSeats } from '@/core/onlineMatch'
import { recordResult, stats } from '@/core/settings'
import { asLevel, chessAt, extraThink } from '@/engine/common/difficulty'
import { myLook } from '@/core/profile'
import { S } from '@/data/strings'
import { seedRng, type RngState } from '@/engine/common/rng'
import { applyShogi, createShogi, HANDS, inCheck, kingSquare, promotion, sideOf, targetsFrom, type Hand, type ShogiMove, type ShogiState, type Side } from '@/engine/shogi/rules'
import { chooseShogiMove } from '@/engine/shogi/ai'
import type { GameDef } from '@/games/types'
import Avatar from '@/ui/art/Avatar.vue'
import TossTarget from '@/ui/toss/TossTarget.vue'
import { myTossInfo, tossInfoOf } from '@/core/toss'
import type { Mood } from '@/ui/art/look'
import Btn from '@/ui/Btn.vue'
import RematchBtn from '@/ui/RematchBtn.vue'
import Dialog from '@/ui/Dialog.vue'
import GameMenu from '@/ui/GameMenu.vue'
import IconBtn from '@/ui/IconBtn.vue'
import RpsDuel from '@/ui/RpsDuel.vue'
import UndoBtn from '@/ui/UndoBtn.vue'
import WatchBar from '@/ui/WatchBar.vue'
import TurnGlow from '@/ui/TurnGlow.vue'
import TurnTimer from '@/ui/TurnTimer.vue'
import { TURN_SECONDS } from '@/data/timer'
import Board3D from '@/ui/Board3D.vue'
import ShogiBoard from './ShogiBoard.vue'

const props = defineProps<{ game: GameDef; options: Record<string, string | boolean>; resume?: unknown }>()
const emit = defineEmits<{ exit: []; save: [data: unknown] }>()
type St = ShogiState
type Seat = Side
const T = S.shogi
const record = stats.shogi
/** 引擎包成跟西洋棋一樣的幾個小函式 */
const A = {
  create: createShogi,
  turn: (s: St): Seat => s.turn,
  over: (s: St) => s.status !== 'playing',
  winner: (s: St) => s.winner,
  plies: (s: St) => s.plies,
  lastMove: (s: St) => s.lastMove,
  checkSq: (s: St) => (s.status !== 'resigned' && inCheck(s.board, s.turn) ? kingSquare(s.board, s.turn) : -1),
  apply: (s: St, m: ShogiMove) => applyShogi(s, { type: 'move', move: m }),
  skip: (s: St) => {
    const r = applyShogi(s, { type: 'timeout' })
    return r.ok ? r.state : s
  },
  resign: (s: St, seat: Seat) => {
    const r = applyShogi(s, { type: 'resign', side: seat })
    return r.ok ? r.state : s
  },
}
/** 連線對局：伺服器當裁判（猜拳、走子、悔棋、認輸都經過伺服器）；沒有就是一般的單人對電腦 */
const bn = props.resume
  ? null
  : useBoardNet('shogi', {
      watchStart: (leftFirst) => startAfterRps(leftFirst),
      apply: (ev) => netApply(ev),
      undo: (by) => netUndo(by),
      resign: (player) => netResign(player),
    })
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
const mineAt = (pane: number) => !hot || (pane === 0) === (A.turn(state.value) === human.value)
/** 打開暫停選單：玩家 2 按的就倒過來給他看 */
function openMenu(face: 0 | 1) {
  hotFace.value = face
  menuOpen.value = true
}
const meName = bn?.watching ? bn.left.name : leftCpu ? leftCpu.name : hot ? S.hotseat.p1 : S.common.you
const meLook = () => (bn?.watching ? bn.left.look : leftCpu ? leftCpu.look : myLook())

/** 規則設定：連線時照房主的（棋子樣式這種還是用自己的） */
const rules = bn ? { ...props.options, ...bn.net.opts } : props.options
/** 規則設定的「倒數計時」 */
const timed = rules.timer !== false
/** 難度：只決定電腦多強 */
const level = asLevel(rules.difficulty)

/** 「保存進度並退出」存的資料 */
interface Saved {
  state: St
  human: Seat
  opponent: number
  rng: number
  undoFrom?: St | null
  undoUsed?: boolean
}
const saved = (props.resume ?? null) as Saved | null

const state = shallowRef<St>(saved ? saved.state : A.create())
const human = ref<Seat>(saved ? saved.human : 0)
const grace = useGrace(props.options, state, () => A.turn(state.value) === human.value)
const opponent = ref(bn ? bn.opponent : saved ? opponentById(saved.opponent) : (hot ? hotOpponent() : pickRight()))
// 連線：對手離開房間、改由電腦代打時，名字換成「＿（電腦代打）」
if (bn) watchSeats(bn.net, (ps) => (opponent.value = ps[1]))
const phase = ref<'rps' | 'playing' | 'over'>(saved ? 'playing' : 'rps')
const selected = ref(-1)
const hoverAt = ref(-1)
const message = ref('')
const menuOpen = ref(false)
const resultOpen = ref(false)
const resignOpen = ref(false)
const promoAsk = ref<{ from: number; to: number } | null>(null)
/** 選起來要打入的持駒 */
const handSel = ref<Hand | null>(null)
const thinking = ref(false)
const moods = ref<[Mood, Mood]>(['idle', 'idle'])
let rng: RngState = saved ? saved.rng : seedRng(Date.now())
/** 悔棋：每局一次，退回玩家上一步之前的局面 */
const undoFrom = shallowRef<St | null>(saved?.undoFrom ?? null)
const undoUsed = ref(saved?.undoUsed ?? false)
/** 你上一步走了哪裡（悔棋時倒著播）；逾時跳過就是 null */
let myMove: { from: number; to: number } | null = null
/** 悔棋的倒帶動畫 */
const rewind = ref<{ moves: { from: number; to: number }[]; plies: number; key: number } | null>(null)
const timers = new Set<number>()
/** 觀賞：每一步電腦走之前的局面（上一步用） */
const autoPrev: (typeof state.value)[] = []
/** 觀賞：電腦正在等著走下一步 */
let autoWaiting = false
const later = (fn: () => void, ms: number) => {
  const id = window.setTimeout(() => {
    timers.delete(id)
    // 暫停中（選單打開）：電腦也停下來，等繼續再走
    if ((menuOpen.value && !bn) || ap.paused.value) later(fn, 250)
    else fn()
  }, ms)
  timers.add(id)
}
onBeforeUnmount(() => {
  timers.forEach((t) => window.clearTimeout(t))
  bn?.stop()
})

const board = computed(() => state.value.board)
const myTurn = computed(() => !watching && !auto && phase.value === 'playing' && !thinking.value && (hot || A.turn(state.value) === human.value))
/** 這一步是誰走的（0＝左邊、1＝右邊；同機雙打時兩邊都是真人） */
const mover = (): 0 | 1 => (A.turn(state.value) === human.value ? 0 : 1)
const targets = computed(() => (!myTurn.value ? [] : handSel.value ? targetsFrom(state.value, -1 - HANDS.indexOf(handSel.value)) : selected.value >= 0 ? targetsFrom(state.value, selected.value) : []))
const seatName = (seat: Seat) => (seat === 0 ? T.sente : T.gote)
const winnerSeat = computed(() => A.winner(state.value))
const resultTitle = computed(() => (winnerSeat.value === null ? T.draw : winnerSeat.value === human.value ? (watching || hot || auto ? S.online.watchWin(meName) : T.win) : watching || hot || auto ? S.online.watchWin(opponent.value.name) : T.lose(opponent.value.name)))
const reason = computed(() => (T.endReason as Record<string, string>)[state.value.status] ?? '')
const checkSq = computed(() => (phase.value === 'rps' ? -1 : A.checkSq(state.value)))
const status = computed(() => {
  const t = statusText()
  return watching ? S.online.watchingNow + (t ? '・' + t : '') : t
})
function statusText() {
  if (message.value) return message.value
  if (phase.value === 'over') return resultTitle.value
  if (phase.value === 'rps') return ''
  if (auto) return ap.paused.value ? S.autoplay.paused : T.cpuTurn(A.turn(state.value) === human.value ? meName : opponent.value.name)
  if (hot) return checkSq.value >= 0 ? T.check : S.hotseat.turnOf(A.turn(state.value) === human.value ? meName : opponent.value.name)
  if (A.turn(state.value) === human.value) return checkSq.value >= 0 ? T.check : (watching ? T.cpuTurn(meName) : T.yourTurn)
  return T.cpuTurn(opponent.value.name)
}
/** 持駒：照 飛 角 金 銀 桂 香 步 排，只列有的 */
const handOf = (seat: Seat) => HANDS.map((h, k) => ({ h, n: state.value.hands[seat][k] })).filter((x) => x.n > 0)

// 滑鼠預覽：選了棋子時，移到能走的位置上先出現半透明的那顆棋子
const ghost = computed(() => {
  const i = hoverAt.value
  if ((selected.value < 0 && !handSel.value) || i < 0 || !targets.value.includes(i)) return -1
  return i
})

// ── 流程 ──
function startAfterRps(playerWins: boolean) {
  ap.reset()
  autoPrev.length = 0
  human.value = playerWins ? 0 : 1
  state.value = A.create()
  undoFrom.value = null
  undoUsed.value = false
  phase.value = 'playing'
  if (bn) return bn.next()
  if (!playerWins || auto) scheduleCpu()
}

function restart() {
  // 連線對局：再來一局要回房間大家重新準備
  if (bn) return
  timers.forEach((t) => window.clearTimeout(t))
  timers.clear()
  menuOpen.value = false
  resultOpen.value = false
  resignOpen.value = false
  promoAsk.value = null
  handSel.value = null
  opponent.value = (hot ? hotOpponent() : pickRight())
  state.value = A.create()
  selected.value = -1
  message.value = ''
  thinking.value = false
  moods.value = ['idle', 'idle']
  undoFrom.value = null
  undoUsed.value = false
  phase.value = 'rps'
  if (hot || auto) startAfterRps(Math.random() < 0.5)
}

function commit(m: ShogiMove, who: 0 | 1) {
  if (who === 0) acted.value = true
  const before = state.value.captured.length
  const r = A.apply(state.value, m)
  if (!r.ok) {
    message.value = (T.errors as Record<string, string>)[r.reason] ?? ''
    playSound('error')
    return false
  }
  if (auto) autoPrev.push(state.value)
  if (who === 0 || hot) {
    undoFrom.value = state.value
    myMove = { from: m.from, to: m.to }
  }
  state.value = r.state
  selected.value = -1
  handSel.value = null
  message.value = ''
  const took = state.value.captured.length > before
  playSound(took ? 'xqCapture' : 'xqPiece')
  if (took) flash(who, 'happy')
  if (A.over(state.value)) finish()
  else if (A.checkSq(state.value) >= 0) flash(who === 0 ? 1 : 0, 'shock')
  if (!A.over(state.value) && (A.turn(state.value) !== human.value || auto) && !bn) scheduleCpu()
  return true
}

/** 時間到：這一步跳過，換對方（被將軍時逾時直接算輸） */
function onTimeout() {
  // 連線：時間到由伺服器判
  if (bn) return
  if (!myTurn.value) return
  acted.value = true
  selected.value = -1
  handSel.value = null
  promoAsk.value = null
  undoFrom.value = state.value
  myMove = null
  state.value = A.skip(state.value)
  playSound('error')
  if (A.over(state.value)) return finish()
  message.value = S.common.timedOut
  scheduleCpu()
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

function scheduleCpu() {
  if (hot || (auto && autoWaiting)) return
  /** 觀賞時輪到左邊那位電腦 */
  const left = auto && A.turn(state.value) === human.value
  const cpu = left ? leftCpu! : opponent.value
  thinking.value = true
  moods.value = left ? ['think', moods.value[1]] : [moods.value[0], 'think']
  const st = chessAt(cpu.persona.chess, level, cpu.id)
  const think = 450 + st.depth * 250 + extraThink(level) + Math.random() * 400
  autoWaiting = auto
  later(
    () => {
      autoWaiting = false
      const m = ap.take(() => {
        let x: ShogiMove | null
        ;[x, rng] = chooseShogiMove(state.value, st, rng)
        return x
      })
      thinking.value = false
      moods.value = ['idle', 'idle']
      if (m) commit(m, left ? 0 : 1)
    },
    auto ? ap.pace(think) : think,
  )
}

/** 結束：wait 毫秒後翻出結算（認輸時確認視窗剛關，不要再停太久，看起來才不會卡住） */
function finish(wait = 900) {
  phase.value = 'over'
  const w = winnerSeat.value
  if (watching || hot || auto) void 0 // 觀戰不記戰績
  else if (w === null) record.draws++
  else if (w === human.value) record.wins++
  else record.losses++
  // 表現：贏得越快越高；輸的話撐越久越高
  const plies = (state.value as { history?: unknown[] }).history?.length ?? 60
  if (!watching && !hot && !auto) recordResult('shogi', level, w === null ? 'd' : w === human.value ? 'w' : 'l', w === human.value ? 1 - plies / 200 : plies / 120)
  moods.value = w === null ? ['shock', 'shock'] : w === human.value ? ['happy', 'sad'] : ['sad', 'happy']
  later(() => {
    playSound(w === null ? 'draw' : w === human.value || hot || auto ? 'win' : 'lose')
    resultOpen.value = true
  }, wait)
}

// ── 你的操作 ──
function pick(i: number) {
  if (!myTurn.value) return
  const p = board.value[i]
  // 選了持駒：點能打的空格就打下去
  if (handSel.value) {
    if (targets.value.includes(i)) return mine({ from: -1, to: i, drop: handSel.value })
    handSel.value = null
  }
  // 點自己的子：選起來（再點一次取消）
  if (p && sideOf(p) === (hot ? A.turn(state.value) : human.value)) {
    selected.value = selected.value === i ? -1 : i
    message.value = ''
    playSound('piecePick')
    return
  }
  if (selected.value < 0) return
  if (!targets.value.includes(i)) {
    selected.value = -1
    return
  }
  const pr = promotion(board.value, selected.value, i)
  if (pr.can && !pr.must) {
    // 同機雙打：升變視窗朝向輪到的那一位
    if (hot) hotFace.value = mover()
    promoAsk.value = { from: selected.value, to: i }
    return
  }
  mine({ from: selected.value, to: i, ...(pr.must ? { promo: true } : {}) })
}
/** 點持駒：選起來要打入（再點一次取消） */
function pickHand(h: Hand) {
  if (!myTurn.value) return
  handSel.value = handSel.value === h ? null : h
  selected.value = -1
  message.value = ''
  playSound('piecePick')
}
/** 拖曳：只能拖自己的棋子 */
const canDrag = (i: number) => myTurn.value && !!board.value[i] && sideOf(board.value[i]) === (hot ? A.turn(state.value) : human.value)
function grab(i: number) {
  if (!canDrag(i)) return
  if (selected.value !== i) playSound('piecePick')
  handSel.value = null
  selected.value = i
  message.value = ''
}
function drop(from: number, to: number) {
  if (!myTurn.value || selected.value !== from) return
  if (targets.value.includes(to)) pick(to)
}
function promote(yes: boolean) {
  const ask = promoAsk.value
  promoAsk.value = null
  if (ask) mine({ ...ask, ...(yes ? { promo: true } : {}) })
}
/** 自己走一步：連線時送給伺服器（等它送回來才真的走），單人時直接走 */
function mine(m: ShogiMove) {
  if (!bn) return void commit(m, mover())
  if (!A.apply(state.value, m).ok) return
  acted.value = true
  selected.value = -1
  handSel.value = null
  bn.send({ type: 'move', move: m })
}
// 連線：自己走過（hist 跟著 state 一起變，所以讀一下 state 讓它重新算）
const canUndo = computed(() => (bn ? (void state.value, phase.value === 'playing' && hist.some((h) => h.side === bn.mySide.value)) : phase.value === 'playing' && !!undoFrom.value && !undoUsed.value))
/** 悔棋：電腦還在想就停下來，局面退回玩家上一步之前 */
function undo() {
  // 連線：送出申請，等對方同意
  if (bn) return canUndo.value && bn.askUndo()
  if (!canUndo.value || !undoFrom.value) return
  timers.forEach((t) => window.clearTimeout(t))
  timers.clear()
  thinking.value = false
  // 倒帶：電腦已經走了就先把它那步、再把你那步倒回去（同時滑回原位，被吃的子冒回來）
  const moves: { from: number; to: number }[] = []
  const last = A.lastMove(state.value)
  if (A.turn(state.value) === human.value && last) moves.push(last)
  if (myMove && !moves.some((x) => x.from === myMove!.from && x.to === myMove!.to)) moves.push(myMove)
  myMove = null
  state.value = undoFrom.value
  rewind.value = { moves, plies: A.plies(state.value), key: (rewind.value?.key ?? 0) + 1 }
  undoFrom.value = null
  // 同機雙打：每一步都能悔（只退一步）
  undoUsed.value = !hot
  selected.value = -1
  handSel.value = null
  promoAsk.value = null
  message.value = ''
  moods.value = ['idle', 'idle']
  playSound('piecePick')
}
/** 同機雙打：哪一位要認輸（確認視窗倒過來給玩家 2 看） */
let resignPane = 1
function askResign(pane: number) {
  resignPane = pane
  hotFace.value = pane === 1 && hot ? 1 : 0
  resignOpen.value = true
}
function resign() {
  resignOpen.value = false
  if (phase.value !== 'playing') return
  if (bn) return bn.resign()
  timers.forEach((t) => window.clearTimeout(t))
  timers.clear()
  thinking.value = false
  // 同機雙打：輪到的那一位認輸
  state.value = A.resign(state.value, hot ? ((resignPane === 0 ? human.value : 1 - human.value) as Seat) : human.value)
  finish(260)
}

// ── 保存進度並退出 ──
/** 玩家自己有沒有動過（還沒動過就離開：不必按兩次、也不需要存檔） */
const acted = ref(!!saved)
const canSave = computed(() => !bn && !hot && !auto && phase.value === 'playing' && acted.value)
/** 目前的進度（可以存檔時才有；還沒動過、已經結束就是 null） */
function snapshot(): Saved | null {
  if (!canSave.value) return null
  const data: Saved = { state: state.value, human: human.value, opponent: opponent.value.id, rng, undoFrom: undoFrom.value, undoUsed: undoUsed.value }
  return data
}
function saveAndExit() {
  const data = snapshot()
  if (data) emit('save', data)
}
// 給外框用：切走分頁、離開視窗時自動暫停並存下進度
defineExpose({ pause: () => phase.value === 'playing' && !resultOpen.value && (menuOpen.value = true), snapshot })
if (saved && A.turn(state.value) !== human.value) scheduleCpu()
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
  const last = A.lastMove(state.value)
  state.value = prev
  rewind.value = { moves: last ? [last] : [], plies: A.plies(state.value), key: (rewind.value?.key ?? 0) + 1 }
  selected.value = -1
  handSel.value = null
  moods.value = ['idle', 'idle']
  playSound('piecePick')
}

// ── 連線對局：伺服器送來的每一步 ──
/** 每一步之前的局面、誰走的、走了哪裡（悔棋時找「那一方上一手之前」，倒帶動畫用） */
const hist: { state: St; side: number; move: { from: number; to: number } | null }[] = []
function netApply(ev: { type: string; player: number; move?: unknown }) {
  const who = ev.player === human.value ? 0 : 1
  const before = state.value
  if (ev.type === 'move') {
    const m = ev.move as ShogiMove
    if (commit(m, who)) hist.push({ state: before, side: ev.player, move: { from: m.from, to: m.to } })
  } else {
    hist.push({ state: before, side: ev.player, move: null })
    state.value = A.skip(state.value)
    if (who === 0) playSound('error')
    if (A.over(state.value)) finish()
    else if (who === 0) message.value = S.common.timedOut
  }
  bn!.next()
}
function netUndo(by: number) {
  const k = hist.map((h) => h.side).lastIndexOf(by)
  if (k >= 0) {
    // 倒帶：從最後一步往回滑，被吃的子冒回來
    const moves = hist
      .slice(k)
      .map((h) => h.move)
      .filter((x): x is { from: number; to: number } => !!x)
      .reverse()
    state.value = hist[k].state
    hist.length = k
    rewind.value = { moves, plies: A.plies(state.value), key: (rewind.value?.key ?? 0) + 1 }
    selected.value = -1
    handSel.value = null
    promoAsk.value = null
    message.value = ''
    playSound('piecePick')
  }
  later(() => bn!.next(), 450)
}
function netResign(player: number) {
  if (phase.value === 'playing') {
    state.value = A.resign(state.value, player as Seat)
    finish(260)
  }
  bn!.next()
}
if (bn) watch(bn.undoRefused, () => (message.value = S.common.undoRefused(opponent.value.name)))

/** 升變視窗：升變前、升變後的字 */
const promoNames = computed(() => {
  const p = promoAsk.value ? board.value[promoAsk.value.from] : ''
  const b = p.toUpperCase()
  return p ? [T.names[b], T.names['+' + b]] : ['', '']
})
</script>

<template>
  <section class="gm" :class="{ 'hot-room': hot, 'hot-face': hot && hotFlip }">
    <!-- 輪到誰：那個人那一側淡淡亮起 -->
    <TurnGlow side="left" :me="!auto" :on="phase === 'playing' && A.turn(state) === human" />
    <TurnGlow side="right" :on="phase === 'playing' && A.turn(state) !== human" />
    <TurnTimer v-if="timed" :side="A.turn(state) === human ? 'left' : 'right'" :active="phase === 'playing' && !(grace && A.turn(state) === human)" :paused="!bn && menuOpen" :seconds="TURN_SECONDS.board" :turn-key="state" @timeout="onTimeout" />
    <div class="corner"><IconBtn icon="menu" :label="S.common.menu" @click="openMenu(0)" /></div>

    <aside class="side left">
      <div class="hand">
        <button v-for="x in handOf(human)" :key="x.h" class="koma pop" :class="{ on: handSel === x.h && A.turn(state) === human }" :disabled="!myTurn || A.turn(state) !== human" @click="pickHand(x.h)">
          <svg viewBox="-5 -5.2 10 10.4"><polygon points="0,-4.4 3.15,-2.75 3.8,4.15 -3.8,4.15 -3.15,-2.75" fill="#f1d49a" stroke="var(--color-ink)" stroke-width="0.5" stroke-linejoin="round" /><text y="2.2" class="kt">{{ T.names[x.h] }}</text></svg>
          <span v-if="x.n > 1" class="cnt t-slab">{{ x.n }}</span>
        </button>
      </div>
      <div class="who rise" :class="{ active: phase === 'playing' && A.turn(state) === human }">
        <span class="av"><TossTarget v-slot="{ mood }" seat="p0" :net="bn ? toAbs(bn.net, 0) : undefined" :from="hot ? 'p1' : undefined" :info="hot ? { name: meName, look: meLook() } : myTossInfo(meName)"><Avatar :look="meLook()" :mood="mood ?? moods[0]" /></TossTarget></span>
      </div>
      <p class="nm t-black"><span class="hl" :class="{ on: phase === 'playing' && A.turn(state) === human }" />{{ meName }}</p>
      <p v-if="phase !== 'rps'" class="t-label tg">{{ seatName(human) }}</p>
      <Pane.Reuse v-if="hot" :pane="0" />
    </aside>

    <div class="board-wrap">
      <Board3D :off="hot">
        <ShogiBoard
          :board="board"
          :flip="human === 1"
          :selected="selected"
          :targets="targets"
          :last-move="A.lastMove(state)"
          :check-sq="checkSq"
          :ghost="ghost"
          :interactive="myTurn"
          :move-key="A.plies(state)"
          :can-drag="canDrag"
          :rewind="rewind"
          @pick="pick"
          @grab="grab"
          @drop="drop"
          @hover="(i) => (hoverAt = i)"
        />
      </Board3D>
    </div>

    <aside class="side right">
      <div class="who rise" style="--i: 1" :class="{ active: phase === 'playing' && A.turn(state) !== human }">
        <span class="av"><TossTarget v-slot="{ mood }" seat="p1" from="p0" :net="bn ? toAbs(bn.net, 1) : undefined" :off="watching || auto" :info="tossInfoOf(opponent)"><Avatar :look="opponent.look" :mood="mood ?? moods[1]" flip talk /></TossTarget></span>
      </div>
      <p class="nm t-black"><span class="hl" :class="{ on: phase === 'playing' && A.turn(state) !== human }" />{{ opponent.name }}</p>
      <p class="t-label tg">{{ opponent.tag }}<template v-if="phase !== 'rps'"> · {{ seatName(human === 0 ? 1 : 0) }}</template></p>
      <div class="hand">
        <!-- 同機雙打：玩家 2 的持駒輪到他時點得到 -->
        <button v-for="x in handOf(human === 0 ? 1 : 0)" :key="x.h" class="koma pop" :class="{ on: hot && handSel === x.h && A.turn(state) !== human }" :disabled="!hot || !myTurn || A.turn(state) === human" @click="pickHand(x.h)">
          <svg viewBox="-5 -5.2 10 10.4"><polygon points="0,-4.4 3.15,-2.75 3.8,4.15 -3.8,4.15 -3.15,-2.75" fill="#f1d49a" stroke="var(--color-ink)" stroke-width="0.5" stroke-linejoin="round" /><text y="2.2" class="kt">{{ T.names[x.h] }}</text></svg>
          <span v-if="x.n > 1" class="cnt t-slab">{{ x.n }}</span>
        </button>
      </div>
      <!-- 狀態＋按鈕：平常只在右邊一份；同機雙打時左邊（玩家 1）再放一份 -->
      <Pane.Define v-slot="{ pane }">
        <div class="status-box">
          <p class="t-slab moves">{{ phase !== 'rps' ? String(Math.ceil(A.plies(state) / 2)).padStart(3, '0') : '' }}</p>
          <p class="status" :class="{ mine: myTurn && mineAt(pane) && !message, warn: !!message || (myTurn && checkSq >= 0) }">{{ status }}</p>
        </div>
        <div class="act">
          <template v-if="phase === 'over'">
            <Btn v-if="!bn" tone="ink" icon="again" block @click="restart">{{ S.common.again }}</Btn>
            <RematchBtn v-else tone="ink" block />
            <div class="end2 mt-[0.5rem] grid grid-cols-2 gap-[0.4rem]">
              <Btn size="sm" block @click="resultOpen = true">{{ S.common.showResult }}</Btn>
              <Btn size="sm" block @click="emit('exit')">{{ bn ? S.online.backRoom : S.common.quit }}</Btn>
            </div>
          </template>
          <WatchBar v-else-if="auto" :paused="ap.paused.value" :can-back="autoCanBack" @toggle="autoToggle" @back="autoBack" />
          <template v-else>
            <UndoBtn v-if="!watching" block :disabled="!canUndo" :used="undoUsed" :waiting="!!bn?.undoWaiting.value" :asked="!!bn?.undoAsked.value" @answer="(ok) => bn?.answerUndo(ok)" @undo="undo" />
            <Btn v-if="!watching" class="mt-[0.5rem]" size="sm" icon="exit" block :disabled="phase !== 'playing'" @click="askResign(pane)">{{ T.resign }}</Btn>
          </template>
        </div>
      </Pane.Define>
      <Pane.Reuse :pane="1" />
    </aside>

    <RpsDuel :open="phase === 'rps' && !watching && !hot && !auto && (!menuOpen || !!bn)" :opponent="opponent" :lead="T.rpsLead" :seconds="timed ? TURN_SECONDS.rps : 0" :remote="bn?.rps" @pick="(h) => bn?.pickRps(h)" @done="startAfterRps" @back="emit('exit')" />
    <GameMenu :open="menuOpen" :game="game" :options="props.options" :can-save="canSave" @close="menuOpen = false" @restart="restart" @exit="emit('exit')" @save-exit="saveAndExit" />

    <!-- 升變 -->
    <Dialog :open="!!promoAsk" :title="T.promoTitle" :label="game.name" tone="yellow" @close="promoAsk = null">
      <p class="text-[0.9rem] text-ink-2">{{ T.promoLead }}</p>
      <div class="promo">
        <button v-for="(yes, k) in [true, false]" :key="k" class="pc" @click="promote(yes)">
          <svg viewBox="-5 -5.2 10 10.4"><polygon points="0,-4.4 3.15,-2.75 3.8,4.15 -3.8,4.15 -3.15,-2.75" fill="#f1d49a" stroke="var(--color-ink)" stroke-width="0.5" stroke-linejoin="round" /><text y="2.2" class="kt" :fill="yes ? 'var(--color-red)' : 'var(--color-ink)'">{{ promoNames[yes ? 1 : 0] }}</text></svg>
          <span class="t-black">{{ yes ? T.promoYes : T.promoNo }}</span>
        </button>
      </div>
    </Dialog>

    <Dialog :open="resignOpen" :title="T.resignAsk" :label="game.name" @close="resignOpen = false">
      <template #actions>
        <div class="grid w-full grid-cols-2 gap-[0.8rem]">
          <Btn block @click="resignOpen = false">{{ S.common.cancel }}</Btn>
          <Btn tone="red" block @click="resign">{{ T.resign }}</Btn>
        </div>
      </template>
    </Dialog>

    <Dialog flip :open="resultOpen" :title="resultTitle" :label="T.resultLabel" tone="blue" @close="resultOpen = false">
      <p class="text-[0.95rem]">{{ reason }}</p>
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
  padding: 0.7rem 1.2rem 0.7rem 1.2rem;
}
.board-wrap {
  height: 100%;
  aspect-ratio: 1 / 1;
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
  margin-top: 0.4rem;
  padding: 0 0.3rem;
  font-size: 1.1rem;
  line-height: 1.3;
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
/* 持駒：一排小五角形，兩顆以上右下角寫數字；輪到你時點得到 */
.hand {
  display: flex;
  max-width: 10rem;
  min-height: 2rem;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.15rem;
  margin: 0.4rem 0;
}
.koma {
  position: relative;
  width: 1.9rem;
  height: 2rem;
  transition: transform 200ms var(--ease-back);
}
.koma:not(:disabled) {
  cursor: pointer;
}
.koma svg {
  width: 100%;
  height: 100%;
  overflow: visible;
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
.cnt {
  position: absolute;
  right: -0.25rem;
  bottom: -0.15rem;
  min-width: 1rem;
  border-radius: 1rem;
  background: var(--color-ink);
  color: var(--color-card);
  font-size: 0.62rem;
  line-height: 1rem;
  text-align: center;
}
.status-box {
  margin-top: auto;
  text-align: center;
}
.moves {
  font-size: 1.5rem;
  line-height: 1;
  color: var(--color-red);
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
.hint {
  min-height: 2.4em;
  font-size: 0.72rem;
  line-height: 1.3;
  color: var(--color-ink-2);
}
.act {
  width: 8.6rem;
  margin-top: 0.4rem;
}
/* 結束後看棋盤：看結果、離開對局兩顆小按鈕並排，字置中、內距縮小才放得下 */
.end2 :deep(.face) {
  justify-content: center;
  padding: 0 0.25rem;
  font-size: 0.76rem;
}
.end2 :deep(.lb) {
  flex: none;
}
.promo {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 0.5rem;
  margin-top: 0.7rem;
}
.pc {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.2rem;
  border: 0.13rem solid var(--color-ink);
  background: var(--color-card);
  padding: 0.4rem 0;
  box-shadow: 0.15rem 0.15rem 0 var(--color-ink);
}
.pc svg {
  width: 2.6rem;
  height: 2.6rem;
}
/* 按下時整顆往右下移；多一圈看不見的點擊範圍，放開的位置才不會落在按鈕外面（不然要按兩次） */
.pc {
  position: relative;
}
.pc::after {
  content: '';
  position: absolute;
  inset: -0.3rem;
}
.pc:active {
  transform: translate(0.15rem, 0.15rem);
  box-shadow: none;
}
</style>

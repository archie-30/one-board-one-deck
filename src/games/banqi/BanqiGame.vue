<script setup lang="ts">
// 暗棋對局：你在左、對手在右，中間 4 × 8 的棋盤。開局猜拳，贏的人先翻棋；第一顆翻出什麼顏色就是哪一方。
// 操作：點蓋著的棋＝翻開；點自己翻開的棋選起來 → 能去的格子出現圓點（能吃的是紅框）→ 點那格走過去。
// 規則設定開「連吃」時，吃完還能再吃會停在那顆棋上，可以繼續吃或按「不吃了」。
// 悔棋：每局一次（按兩次才生效），退回你上一手之前（電腦接著走的也一起退；連吃整串一起退）。
// 棋子一步步倒回去：走過去的滑回原位、被吃的冒回來、翻開的翻回背面。連線時要對方同意。
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { playSound } from '@/core/audio'
import { useGrace } from '@/core/grace'
import { opponentById, pickOpponents } from '@/core/opponents'
import { hotFace, hotFlip, hotOpponent, isHot } from '@/core/hotseat'
import { isAuto, useAutoplay } from '@/core/autoplay'
import { createReusable } from '@/ui/reuse'
import { useBoardNet } from '@/core/boardNet'
import { toAbs, watchSeats } from '@/core/onlineMatch'
import { myLook } from '@/core/profile'
import { recordResult, stats } from '@/core/settings'
import { S } from '@/data/strings'
import { TURN_SECONDS } from '@/data/timer'
import { chooseBanqiAction } from '@/engine/banqi/ai'
import { ALL_PIECES, applyBanqi, colorOf, dealBanqi, kindOf, targetsFrom, type BanqiAction, type BanqiState, type Color, type Piece, type Seat } from '@/engine/banqi/rules'
import { asCardLevel, banqiAt } from '@/engine/common/difficulty'
import { nextInt, seedRng, type RngState } from '@/engine/common/rng'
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
import TurnGlow from '@/ui/TurnGlow.vue'
import TurnTimer from '@/ui/TurnTimer.vue'
import UndoBtn from '@/ui/UndoBtn.vue'
import WatchBar from '@/ui/WatchBar.vue'
import Board3D from '@/ui/Board3D.vue'
import BanqiBoard from './BanqiBoard.vue'

const props = defineProps<{ game: GameDef; options: Record<string, string | boolean>; resume?: unknown }>()
const emit = defineEmits<{ exit: []; save: [data: unknown] }>()
const T = S.banqi
const record = stats.banqi
/** 連線對局：伺服器當裁判（猜拳、翻棋、走子、認輸都經過伺服器）；沒有就是一般的單人對電腦 */
const bn = props.resume
  ? null
  : useBoardNet('banqi', {
      watchStart: (leftFirst) => startAfterRps(leftFirst),
      apply: (ev) => netApply(ev),
      undo: (by) => void netUndo(by),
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
const mineAt = (pane: number) => !hot || (pane === 0) === (state.value.turn === human.value)
/** 打開暫停選單：玩家 2 按的就倒過來給他看 */
function openMenu(face: 0 | 1) {
  hotFace.value = face
  menuOpen.value = true
}
const meName = bn?.watching ? bn.left.name : leftCpu ? leftCpu.name : hot ? S.hotseat.p1 : S.common.you
const meLook = () => (bn?.watching ? bn.left.look : leftCpu ? leftCpu.look : myLook())

/** 規則設定：連線時照房主的 */
const opts = bn ? { ...props.options, ...bn.net.opts } : props.options
const timed = opts.timer !== false
const level = asCardLevel(opts.difficulty)
const rules = { rookSlide: opts.rookSlide === true, chain: opts.chain === true, darkEat: opts.darkEat === true }

interface Saved {
  state: BanqiState
  human: Seat
  opponent: number
  rng: number
  undoUsed?: boolean
}
const saved = (props.resume ?? null) as Saved | null

let rng: RngState = saved ? saved.rng : seedRng(Date.now())
function freshDeal(): BanqiState {
  let seed: number
  ;[seed, rng] = nextInt(rng, 2147483646)
  return dealBanqi(seed + 1, rules)
}
const state = shallowRef<BanqiState>(saved ? saved.state : freshDeal())
const human = ref<Seat>(saved ? saved.human : 0)
const grace = useGrace(props.options, state, () => state.value.turn === human.value)
const opponent = ref(bn ? bn.opponent : saved ? opponentById(saved.opponent) : (hot ? hotOpponent() : pickRight()))
// 連線：對手離開房間、改由電腦代打時，名字換成「＿（電腦代打）」
if (bn) watchSeats(bn.net, (ps) => (opponent.value = ps[1]))
const phase = ref<'rps' | 'playing' | 'over'>(saved ? 'playing' : 'rps')
const selected = ref(-1)
const message = ref('')
const menuOpen = ref(false)
const resultOpen = ref(false)
const resignOpen = ref(false)
const thinking = ref(false)
const moods = ref<[Mood, Mood]>(['idle', 'idle'])
/** 悔棋：每一步之前的局面（side＝走這一步的人；a＝這一步），倒帶用 */
const hist: { state: BanqiState; side: number; a: BanqiAction }[] = []
const undoUsed = ref(saved?.undoUsed ?? false)
/** 悔棋倒帶中（棋盤一步步倒回去） */
const rewinding = ref(false)
const rewind = ref<{ key: number; from: number; to: number; flip: boolean } | null>(null)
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

const myTurn = computed(() => !watching && !auto && phase.value === 'playing' && !thinking.value && !rewinding.value && (hot || state.value.turn === human.value))
const myColor = computed<Color | null>(() => state.value.colors[human.value])
/** 這一步是誰走的（0＝左邊、1＝右邊；同機雙打時兩邊都是真人） */
const mover = (): 0 | 1 => (state.value.turn === human.value ? 0 : 1)
/** 現在輪到的那一方的顏色（同機雙打時兩邊輪流選自己的棋） */
const turnColor = computed<Color | null>(() => state.value.colors[hot ? state.value.turn : human.value])
/** 連吃中：只能用那顆棋繼續吃 */
const chaining = computed(() => myTurn.value && state.value.chainAt >= 0)
const activeSel = computed(() => (chaining.value ? state.value.chainAt : selected.value))
const targets = computed(() => {
  if (!myTurn.value || activeSel.value < 0) return []
  const t = targetsFrom(state.value, activeSel.value)
  return chaining.value ? t.filter((i) => !!state.value.board[i]) : t
})
const colorName = (c: Color | null) => (c === 'r' ? T.red : c === 'b' ? T.black : T.unknown)
const winner = computed(() => state.value.winner)
const resultTitle = computed(() => (winner.value === null ? T.draw : winner.value === human.value ? (watching || hot || auto ? S.online.watchWin(meName) : T.win) : watching || hot || auto ? S.online.watchWin(opponent.value.name) : T.lose(opponent.value.name)))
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
  if (state.value.turn !== human.value) return T.cpuTurn(opponent.value.name)
  return myColor.value ? (watching ? T.cpuTurn(meName) : T.yourTurn) : T.yourFirst
}
const hint = computed(() => (!myTurn.value || message.value ? '' : chaining.value ? T.chainHint : T.pickHint))
/** 被吃掉的棋：左邊放你吃到的（對方顏色），右邊放對方吃到的 */
const takenBy = (seat: Seat) => {
  const c = state.value.colors[seat]
  return c ? state.value.captured.filter((p) => colorOf(p) !== c) : []
}
const nameOf = (p: Piece) => S.xiangqi.names[colorOf(p)][kindOf(p) as 'K']

// ── 流程 ──
function startAfterRps(playerWins: boolean) {
  ap.reset()
  autoPrev.length = 0
  human.value = playerWins ? 0 : 1
  state.value = bn ? netStart() : freshDeal()
  hist.length = 0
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
  opponent.value = (hot ? hotOpponent() : pickRight())
  state.value = freshDeal()
  hist.length = 0
  undoUsed.value = false
  selected.value = -1
  message.value = ''
  thinking.value = false
  moods.value = ['idle', 'idle']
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

/** who：0 = 你、1 = 電腦（畫面上的左右） */
function commit(a: BanqiAction, who: 0 | 1) {
  if (who === 0) acted.value = true
  const before = state.value.captured.length
  const r = applyBanqi(state.value, a)
  if (!r.ok) {
    message.value = T.errors[r.reason] ?? ''
    playSound('error')
    return false
  }
  hist.push({ state: state.value, side: state.value.turn, a })
  if (auto) autoPrev.push(state.value)
  const prev = state.value
  state.value = r.state
  selected.value = -1
  message.value = ''
  // 暗吃沒吃到：只翻開了那顆
  const missed = a.type === 'move' && r.state.lastMove?.flip
  if (missed) message.value = T.darkMiss(nameOf(prev.board[a.to]!))
  const took = state.value.captured.length > before
  if (a.type === 'flip' || missed) playSound('xqPiece')
  else if (a.type === 'move') playSound(took ? 'xqCapture' : 'xqPiece')
  if (took) {
    flash(who, 'happy')
    // 被吃的是大子（帥、仕）：被吃的一方嚇一跳
    const lost = state.value.captured[state.value.captured.length - 1]
    if ('KA'.includes(kindOf(lost))) flash(who === 0 ? 1 : 0, 'shock')
  }
  if (state.value.status !== 'playing') finish()
  else if ((state.value.turn !== human.value || auto) && !bn) scheduleCpu()
  return true
}

function scheduleCpu() {
  if (hot || (auto && autoWaiting)) return
  /** 觀賞時輪到左邊那位電腦 */
  const left = auto && state.value.turn === human.value
  const cpu = left ? leftCpu! : opponent.value
  const side = state.value.turn
  thinking.value = true
  moods.value = left ? ['think', moods.value[1]] : [moods.value[0], 'think']
  const st = banqiAt(cpu.persona.chess, level)
  // 電腦每一步想一下：低快一點、高慢一點；連吃的下一口快一點
  const think = (state.value.chainAt >= 0 ? 900 : 1300) + (level === 'high' ? 600 : level === 'mid' ? 300 : 0) + Math.random() * 700
  autoWaiting = auto
  later(
    () => {
      autoWaiting = false
      thinking.value = false
      moods.value = ['idle', 'idle']
      // 保險：已經不是電腦的回合（例如悔棋、結束）就什麼都不做，絕不幫玩家走
      if (phase.value !== 'playing' || (auto ? state.value.turn !== side : state.value.turn === human.value)) return
      const a = ap.take(() => {
        let x: BanqiAction | null
        ;[x, rng] = chooseBanqiAction(state.value, st, rng)
        return x
      })
      if (!a) return
      // 電腦連吃：commit 裡看到還是電腦的回合，會自己再排下一口（這裡不能再排一次，不然會多走一步、輪到你時幫你走）
      commit(a, left ? 0 : 1)
    },
    auto ? ap.pace(think) : think,
  )
}

/** 時間到：這一步跳過，換對方 */
function onTimeout() {
  // 連線：時間到由伺服器判
  if (bn) return
  if (!myTurn.value) return
  acted.value = true
  selected.value = -1
  const r = applyBanqi(state.value, { type: 'timeout' })
  if (!r.ok) return
  hist.push({ state: state.value, side: state.value.turn, a: { type: 'timeout' } })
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
  // 表現：吃掉對方幾成的棋（輸的話：差多少）
  const mine = takenBy(human.value).length
  const theirs = takenBy(human.value === 0 ? 1 : 0).length
  if (!watching && !hot && !auto) recordResult('banqi', level, w === null ? 'd' : w === human.value ? 'w' : 'l', w === human.value ? 0.4 + (mine - theirs) / 26 : mine / 16)
  moods.value = w === null ? ['shock', 'shock'] : w === human.value ? ['happy', 'sad'] : ['sad', 'happy']
  later(() => {
    playSound(w === null ? 'draw' : w === human.value || hot || auto ? 'win' : 'lose')
    resultOpen.value = true
  }, wait)
}

// ── 你的操作 ──
function pick(i: number) {
  if (!myTurn.value) return
  const s = state.value
  const p = s.board[i]
  // 連吃中：只能點能吃的格子
  if (chaining.value) {
    if (targets.value.includes(i)) mine({ type: 'move', from: s.chainAt, to: i })
    return
  }
  // 暗吃：選了自己的棋、點能吃的蓋著的棋＝走上去吃（不是翻開）
  if (p && !s.up[i] && selected.value >= 0 && targets.value.includes(i)) {
    mine({ type: 'move', from: selected.value, to: i })
    return
  }
  // 蓋著的棋：翻開
  if (p && !s.up[i]) {
    mine({ type: 'flip', at: i })
    return
  }
  // 自己翻開的棋：選起來（再點一次取消）
  if (p && turnColor.value && colorOf(p) === turnColor.value) {
    selected.value = selected.value === i ? -1 : i
    message.value = ''
    playSound('piecePick')
    return
  }
  if (selected.value >= 0 && targets.value.includes(i)) {
    mine({ type: 'move', from: selected.value, to: i })
    return
  }
  selected.value = -1
}
function endChain() {
  if (chaining.value) mine({ type: 'end' })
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
  const r = applyBanqi(state.value, { type: 'resign', seat: hot ? ((resignPane === 0 ? human.value : 1 - human.value) as Seat) : human.value })
  if (r.ok) state.value = r.state
  finish(260)
}

/** 自己的一步：連線時送給伺服器（等它送回來才真的走），單人時直接走 */
function mine(a: BanqiAction) {
  if (!bn) return void commit(a, mover())
  // 先在自己這邊檢查（蓋著的棋是什麼不影響能不能這樣走）
  if (!applyBanqi(state.value, a).ok) return
  acted.value = true
  selected.value = -1
  bn.send(a as unknown as Record<string, unknown>)
}

// ── 連線對局 ──
// 蓋著的棋在這裡只是「還沒出現的棋」隨便放（數量跟真的一樣）；翻開時伺服器告訴大家是哪顆，換到那一格再翻。
function netStart(): BanqiState {
  const s0 = bn!.net.start as BanqiState
  // 還沒出現的棋：整副減掉已經翻開的
  const pool = ALL_PIECES.slice()
  s0.board.forEach((p, i) => {
    if (p && s0.up[i]) pool.splice(pool.indexOf(p), 1)
  })
  const board = s0.board.map((p) => (p === '?' ? pool.pop()! : p))
  return { ...s0, board }
}
function netApply(ev: { type: string; player: number; at?: unknown; piece?: unknown; from?: unknown; to?: unknown }) {
  const who = ev.player === human.value ? 0 : 1
  if (ev.type === 'flip') {
    // 翻出來的那顆換到這一格（跟別的蓋著的棋交換，數量不變）
    const at = ev.at as number
    const piece = ev.piece as string
    const board = state.value.board.slice()
    if (board[at] !== piece) {
      const j = board.findIndex((p, i) => p === piece && !state.value.up[i] && i !== at)
      if (j >= 0) board[j] = board[at]
      board[at] = piece
      state.value = { ...state.value, board }
    }
    commit({ type: 'flip', at }, who)
  } else if (ev.type === 'move') {
    // 暗吃：走到蓋著的棋上，伺服器順便說那顆是什麼，先換到那一格
    const to = ev.to as number
    if (typeof ev.piece === 'string' && !state.value.up[to] && state.value.board[to] !== ev.piece) {
      const board = state.value.board.slice()
      const j = board.findIndex((p, i) => p === ev.piece && !state.value.up[i] && i !== to)
      if (j >= 0) board[j] = board[to]
      board[to] = ev.piece
      state.value = { ...state.value, board }
    }
    commit({ type: 'move', from: ev.from as number, to }, who)
  }
  else if (ev.type === 'end') commit({ type: 'end' }, who)
  else {
    const r = applyBanqi(state.value, { type: 'timeout' })
    if (r.ok) {
      hist.push({ state: state.value, side: state.value.turn, a: { type: 'timeout' } })
      state.value = r.state
      if (who === 0) ((message.value = S.common.timedOut), playSound('error'))
      if (state.value.status !== 'playing') finish()
    }
  }
  bn!.next()
}
function netResign(player: number) {
  if (phase.value === 'playing') {
    const r = applyBanqi(state.value, { type: 'resign', seat: player as Seat })
    if (r.ok) state.value = r.state
    finish(260)
  }
  bn!.next()
}

// ── 悔棋 ──
/** 這一方最後一串連續動作的第一步（連吃是同一個人連著好幾步，要整串一起退；沒走過是 -1） */
function runStart(side: number): number {
  let k = hist.map((h) => h.side).lastIndexOf(side)
  while (k > 0 && hist[k - 1].side === side) k--
  return k
}
const canUndo = computed(() => {
  void state.value // hist 跟著 state 一起變：讀一下讓它重新算
  if (watching || phase.value !== 'playing' || rewinding.value) return false
  // 同機雙打：退回最後走的那一方那一串（每一步都能悔）
  if (hot) return hist.length > 0
  const k = runStart(human.value)
  // 連線：伺服器記得用過沒（UndoBtn 的 used 由 bn 管）；單人：每局一次
  return k >= 0 && (bn ? true : !undoUsed.value)
})
const usedUndo = computed(() => (bn ? bn.undoUsed.value : undoUsed.value))
const wait = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms))
/** 從最後一步一步步倒回到 hist[k] 之前 */
async function revertTo(k: number) {
  rewinding.value = true
  selected.value = -1
  message.value = ''
  moods.value = ['idle', 'idle']
  const steps = hist.splice(k).reverse()
  for (const h of steps) {
    state.value = h.state
    const a = h.a
    if (a.type === 'flip' || a.type === 'move') {
      // 暗吃沒吃到：只是翻開了那顆，倒回去就是翻回背面
      const missed = a.type === 'move' && (() => {
        const r = applyBanqi(h.state, a)
        return r.ok && !!r.state.lastMove?.flip
      })()
      rewind.value =
        a.type === 'flip' || missed
          ? { key: (rewind.value?.key ?? 0) + 1, from: a.type === 'flip' ? a.at : a.to, to: a.type === 'flip' ? a.at : a.to, flip: true }
          : { key: (rewind.value?.key ?? 0) + 1, from: a.from, to: a.to, flip: false }
      playSound(a.type === 'flip' ? 'piecePick' : 'xqPiece')
      await wait(340)
    }
  }
  rewinding.value = false
}
async function undo() {
  // 連線：送出申請，等對方同意
  if (bn) return canUndo.value && bn.askUndo()
  if (!canUndo.value) return
  timers.forEach((t) => window.clearTimeout(t))
  timers.clear()
  thinking.value = false
  if (hot) return void (await revertTo(runStart(hist[hist.length - 1].side)))
  undoUsed.value = true
  await revertTo(runStart(human.value))
}
/** 連線：伺服器說悔棋（by 那一方退回他上一串動作之前） */
async function netUndo(by: number) {
  const k = runStart(by)
  if (k >= 0) await revertTo(k)
  bn!.next()
}
if (bn) watch(bn.undoRefused, () => (message.value = S.common.undoRefused(opponent.value.name)))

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
  return auto && autoPrev.length > 0 && !rewinding.value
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
  void revertTo(hist.length - 1)
}
</script>

<template>
  <section class="gm" :class="{ 'hot-room': hot, 'hot-face': hot && hotFlip }">
    <TurnGlow side="left" :me="!auto" :on="phase === 'playing' && state.turn === human" />
    <TurnGlow side="right" :on="phase === 'playing' && state.turn !== human" />
    <TurnTimer v-if="timed" :side="state.turn === human ? 'left' : 'right'" :active="phase === 'playing' && !(grace && state.turn === human)" :paused="!bn && menuOpen" :seconds="TURN_SECONDS.board" :turn-key="state" @timeout="onTimeout" />
    <div class="corner"><IconBtn icon="menu" :label="S.common.menu" @click="openMenu(0)" /></div>

    <aside class="side left">
      <div class="taken">
        <svg v-for="(p, k) in takenBy(human)" :key="k" viewBox="0 0 40 40" class="tk pop">
          <circle cx="20" cy="20" r="17" fill="var(--color-card)" stroke="var(--color-ink)" stroke-width="2.4" />
          <text x="20" y="27.5" class="tk-t" :fill="colorOf(p) === 'r' ? 'var(--color-red)' : 'var(--color-ink)'">{{ nameOf(p) }}</text>
        </svg>
      </div>
      <div class="who rise" :class="{ active: phase === 'playing' && state.turn === human }">
        <span class="av"><TossTarget v-slot="{ mood }" seat="p0" :net="bn ? toAbs(bn.net, 0) : undefined" :from="hot ? 'p1' : undefined" :info="hot ? { name: meName, look: meLook() } : myTossInfo(meName)"><Avatar :look="meLook()" :mood="mood ?? moods[0]" /></TossTarget></span>
      </div>
      <p class="nm t-black"><span class="hl" :class="{ on: phase === 'playing' && state.turn === human }" />{{ meName }}</p>
      <p v-if="phase !== 'rps'" class="t-label tg" :class="myColor ? `c-${myColor}` : ''">{{ colorName(myColor) }}</p>
      <Pane.Reuse v-if="hot" :pane="0" />
    </aside>

    <div class="board-wrap">
      <div class="board-box">
        <Board3D :off="hot">
          <BanqiBoard :board="state.board" :up="state.up" :selected="activeSel" :targets="targets" :last-move="state.lastMove" :move-key="state.plies * 100 + state.captured.length" :interactive="myTurn" :rewind="rewind" :turned="hot && hotFlip && phase === 'playing' && state.turn !== human" @pick="pick" />
        </Board3D>
      </div>
    </div>

    <aside class="side right">
      <div class="who rise" style="--i: 1" :class="{ active: phase === 'playing' && state.turn !== human }">
        <span class="av"><TossTarget v-slot="{ mood }" seat="p1" from="p0" :net="bn ? toAbs(bn.net, 1) : undefined" :off="watching || auto" :info="tossInfoOf(opponent)"><Avatar :look="opponent.look" :mood="mood ?? moods[1]" flip talk /></TossTarget></span>
      </div>
      <p class="nm t-black"><span class="hl" :class="{ on: phase === 'playing' && state.turn !== human }" />{{ opponent.name }}</p>
      <p class="t-label tg">{{ opponent.tag }}<template v-if="phase !== 'rps'"> · {{ colorName(state.colors[human === 0 ? 1 : 0]) }}</template></p>
      <div class="taken">
        <svg v-for="(p, k) in takenBy(human === 0 ? 1 : 0)" :key="k" viewBox="0 0 40 40" class="tk pop">
          <circle cx="20" cy="20" r="17" fill="var(--color-card)" stroke="var(--color-ink)" stroke-width="2.4" />
          <text x="20" y="27.5" class="tk-t" :fill="colorOf(p) === 'r' ? 'var(--color-red)' : 'var(--color-ink)'">{{ nameOf(p) }}</text>
        </svg>
      </div>
      <!-- 狀態＋按鈕：平常只在右邊一份；同機雙打時左邊（玩家 1）再放一份 -->
      <Pane.Define v-slot="{ pane }">
        <div class="status-box">
          <p class="t-label quiet">{{ phase === 'playing' && state.quiet >= 30 ? T.quietCount(state.quiet) : '' }}</p>
          <p class="status" :class="{ mine: myTurn && mineAt(pane) && !message, warn: !!message }">{{ status }}</p>
          <p class="hint">{{ hint }}</p>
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
            <Btn v-if="chaining" tone="red" block :disabled="!mineAt(pane)" @click="endChain">{{ T.endChain }}</Btn>
            <UndoBtn v-if="!watching" :class="{ 'mt-[0.5rem]': chaining }" block :disabled="!canUndo" :used="usedUndo" :waiting="!!bn?.undoWaiting.value" :asked="!!bn?.undoAsked.value" @answer="(ok) => bn?.answerUndo(ok)" @undo="void undo()" />
            <Btn v-if="!watching" class="mt-[0.5rem]" size="sm" icon="exit" block :disabled="phase !== 'playing'" @click="askResign(pane)">{{ T.resign }}</Btn>
          </template>
        </div>
      </Pane.Define>
      <Pane.Reuse :pane="1" />
    </aside>

    <RpsDuel :open="phase === 'rps' && !watching && !hot && !auto && (!menuOpen || !!bn)" :opponent="opponent" :lead="T.rpsLead" :seconds="timed ? TURN_SECONDS.rps : 0" :remote="bn?.rps" @pick="(h) => bn?.pickRps(h)" @done="startAfterRps" @back="emit('exit')" />
    <GameMenu :open="menuOpen" :game="game" :options="props.options" :can-save="canSave" @close="menuOpen = false" @restart="restart" @exit="emit('exit')" @save-exit="saveAndExit" />

    <Dialog :open="resignOpen" :title="T.resignAsk" :label="game.name" @close="resignOpen = false">
      <template #actions>
        <div class="grid w-full grid-cols-2 gap-[0.8rem]">
          <Btn block @click="resignOpen = false">{{ S.common.cancel }}</Btn>
          <Btn tone="red" block @click="resign">{{ T.resign }}</Btn>
        </div>
      </template>
    </Dialog>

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
  gap: 1.2rem;
  padding: 0.7rem 1.2rem;
}
/* 棋盤 2:1：寬度優先，太高時改用高度算 */
.board-wrap {
  display: flex;
  min-width: 0;
  flex: 3;
  align-items: center;
  justify-content: center;
  container-type: size;
  animation: rise 520ms var(--ease-out) both;
}
.board-box {
  width: min(100cqw, 200cqh);
  aspect-ratio: 2;
}
.side {
  display: flex;
  min-width: 7.5rem;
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
  width: 4.2rem;
  height: 4.2rem;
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
.tg.c-r {
  color: var(--color-red);
}
.taken {
  display: flex;
  max-width: 8rem;
  min-height: 1.3rem;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.05rem;
  margin: 0.4rem 0;
}
.tk {
  width: 1.1rem;
  height: 1.1rem;
}
.tk-t {
  font-size: 20px;
  font-weight: 900;
  text-anchor: middle;
}
.status-box {
  margin-top: auto;
  text-align: center;
}
.quiet {
  min-height: 1em;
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
.end2 :deep(.face) {
  justify-content: center;
  padding: 0 0.25rem;
  font-size: 0.76rem;
}
.end2 :deep(.lb) {
  flex: none;
}
</style>

<script setup lang="ts">
// 五子棋：你在左、對手在右，中間一張棋盤。棋子從各自的棋罐沿弧線飛到落點，落地時壓扁並泛起墨圈。
import { toScreen } from '@/core/board3d'
import { useGrace } from '@/core/grace'
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { playSound } from '@/core/audio'
import { reducedMotion } from '@/core/motion'
import { opponentById, pickOpponents } from '@/core/opponents'
import { hotFace, hotFlip, hotOpponent, isHot } from '@/core/hotseat'
import { isAuto, useAutoplay } from '@/core/autoplay'
import { createReusable } from '@/ui/reuse'
import { useBoardNet } from '@/core/boardNet'
import { toAbs, watchSeats } from '@/core/onlineMatch'
import { recordResult, stats } from '@/core/settings'
import { asLevel, extraThink, gomokuAt } from '@/engine/common/difficulty'
import { myLook } from '@/core/profile'
import { S } from '@/data/strings'
import { seedRng } from '@/engine/common/rng'
import { chooseGomokuMove } from '@/engine/gomoku/ai'
import { winPoints } from '@/engine/gomoku/vcf'
import { canPlace, createGomoku, placeStone, skipTurn, toXY, type GomokuOptions, type GomokuState, type Player } from '@/engine/gomoku/rules'
import type { GameDef } from '@/games/types'
import Avatar from '@/ui/art/Avatar.vue'
import TossTarget from '@/ui/toss/TossTarget.vue'
import { myTossInfo, tossInfoOf } from '@/core/toss'
import Bowl from '@/ui/art/Bowl.vue'
import type { Mood as KidMood } from '@/ui/art/look'
import Stone from '@/ui/art/Stone.vue'
import Btn from '@/ui/Btn.vue'
import RematchBtn from '@/ui/RematchBtn.vue'
import Dialog from '@/ui/Dialog.vue'
import GameMenu from '@/ui/GameMenu.vue'
import TurnGlow from '@/ui/TurnGlow.vue'
import TurnTimer from '@/ui/TurnTimer.vue'
import { TURN_SECONDS } from '@/data/timer'
import IconBtn from '@/ui/IconBtn.vue'
import RpsDuel from '@/ui/RpsDuel.vue'
import UndoBtn from '@/ui/UndoBtn.vue'
import WatchBar from '@/ui/WatchBar.vue'
import Board3D from '@/ui/Board3D.vue'
import GomokuBoard from './GomokuBoard.vue'

const props = defineProps<{ game: GameDef; options: Record<string, string | boolean>; resume?: unknown }>()
const emit = defineEmits<{ exit: []; save: [data: unknown] }>()

/** 「保存進度並退出」存的資料 */
interface Saved {
  state: GomokuState
  human: Player
  opponent: number
  rng: number
  undoFrom?: GomokuState | null
  undoUsed?: boolean
}

/** 連線對局：伺服器當裁判（猜拳、落子、悔棋都經過伺服器）；沒有就是一般的單人對電腦 */
const bn = props.resume
  ? null
  : useBoardNet('gomoku', {
      watchStart: (leftFirst) => startAfterRps(leftFirst),
      apply: (ev) => void netApply(ev),
      undo: (by) => void netUndo(by),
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
const rules = bn ? { ...props.options, ...bn.net.opts } : props.options
const options = { ...rules } as unknown as GomokuOptions
/** 規則設定的「倒數計時」 */
const timed = rules.timer !== false
/** 難度：只決定電腦多強 */
const level = asLevel(rules.difficulty)
const T = S.gomoku

const state = ref<GomokuState>(createGomoku(options))
const human = ref<Player>(1)
const opponent = ref(bn ? bn.opponent : (hot ? hotOpponent() : pickRight()))
// 連線：對手離開房間、改由電腦代打時，名字換成「＿（電腦代打）」
if (bn) watchSeats(bn.net, (ps) => (opponent.value = ps[1]))
const phase = ref<'rps' | 'playing' | 'over'>('rps')
const preview = ref(-1)
const message = ref('')
const menuOpen = ref(false)
const resultOpen = ref(false)
const flying = ref(false)
const moods = ref<[KidMood, KidMood]>(['idle', 'idle'])
let rng = seedRng(Date.now())
/** 悔棋：每局一次，退回玩家上一步之前的局面 */
const undoFrom = shallowRef<GomokuState | null>(null)
const undoUsed = ref(false)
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

const myTurn = computed(() => !watching && !auto && phase.value === 'playing' && !flying.value && (hot || state.value.turn === human.value))
/** 這一步是誰下的（0＝左邊、1＝右邊；同機雙打時兩邊都是真人） */
const mover = (): 0 | 1 => (state.value.turn === human.value ? 0 : 1)
const lastMove = computed(() => state.value.moves[state.value.moves.length - 1] ?? -1)
const resultTitle = computed(() => (state.value.winner === 3 ? T.draw : state.value.winner === human.value ? (watching || hot || auto ? S.online.watchWin(meName) : T.win) : watching || hot || auto ? S.online.watchWin(opponent.value.name) : T.lose(opponent.value.name)))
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
  return state.value.turn === human.value ? (watching ? T.cpuTurn(meName) : T.yourTurn) : T.cpuTurn(opponent.value.name)
}

// ── 棋子飛行 ──
const sectionEl = ref<HTMLElement>()
const boardEl = ref<HTMLElement>()
const bowlEls = ref<(HTMLElement | null)[]>([null, null])
const flier = ref<HTMLElement>()
const flierBlack = ref(true)

function pointOnScreen(index: number) {
  // 量棋盤本身（2D 放大、平移時它跟著變；外面的 board-wrap 不會）
  const rect = (boardEl.value!.querySelector('.layer > svg') ?? boardEl.value!).getBoundingClientRect()
  const [x, y] = toXY(index, state.value.size)
  const total = (state.value.size - 1) * 10 + 14
  // 3D 視角：算出棋盤平放時的位置，再換成現在螢幕上看到的位置（棋子大小、壓扁也跟著）
  const s = toScreen(rect.left + (rect.width * (7 + x * 10)) / total, rect.top + (rect.height * (7 + y * 10)) / total, boardEl.value)
  return { x: s.x, y: s.y, d: ((rect.width * 8.6) / total) * s.sx, q: s.sy / s.sx }
}

/** 棋子從 who 的棋罐飛到 index，飛完才真的落子；back = 反過來從 index 飛回棋罐（悔棋） */
function fly(who: 0 | 1, index: number, black: boolean, back = false): Promise<void> {
  const el = flier.value
  const bowl = bowlEls.value[who]
  const host = sectionEl.value
  if (!el || !bowl || !host || reducedMotion()) return Promise.resolve()
  const base = host.getBoundingClientRect()
  const b = bowl.getBoundingClientRect()
  const to = pointOnScreen(index)
  const x0 = b.left + b.width / 2 - base.left
  const y0 = b.top + b.height / 2 - base.top
  const x1 = to.x - base.left
  const y1 = to.y - base.top
  const lift = Math.min(120, Math.abs(x1 - x0) * 0.35 + 40)
  flierBlack.value = black
  el.style.width = `${to.d}px`
  el.style.height = `${to.d}px`
  el.style.display = 'block'
  flying.value = true
  const frames = [
    { transform: `translate(${x0}px, ${y0}px) translate(-50%, -50%) scale(0.9)` },
    { transform: `translate(${(x0 + x1) / 2}px, ${(y0 + y1) / 2 - lift}px) translate(-50%, -50%) scale(1.45)`, offset: 0.5 },
    { transform: `translate(${x1}px, ${y1}px) translate(-50%, -50%) scale(1, ${to.q})` },
  ]
  const anim = el.animate(back ? frames.reverse().map((f, i) => ({ ...f, offset: i / 2 })) : frames, { duration: back ? 380 : 420, easing: 'cubic-bezier(0.3, 0.6, 0.35, 1)' })
  return anim.finished.then(() => {
    el.style.display = 'none'
    flying.value = false
  })
}

// ── 流程 ──
function startAfterRps(playerWins: boolean) {
  ap.reset()
  autoPrev.length = 0
  human.value = playerWins ? 1 : 2
  state.value = createGomoku(options)
  preview.value = -1
  message.value = ''
  moods.value = ['idle', 'idle']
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
  opponent.value = (hot ? hotOpponent() : pickRight())
  state.value = createGomoku(options)
  preview.value = -1
  message.value = ''
  moods.value = ['idle', 'idle']
  undoFrom.value = null
  undoUsed.value = false
  phase.value = 'rps'
  if (hot || auto) startAfterRps(Math.random() < 0.5)
}

async function commit(index: number, who: 0 | 1) {
  if (who === 0) acted.value = true
  const error = canPlace(state.value, index)
  if (error) {
    message.value = T.errors[error]
    playSound('error')
    return
  }
  preview.value = -1
  message.value = ''
  const before = state.value
  if (auto) autoPrev.push(before)
  await fly(who, index, state.value.turn === 1)
  const result = placeStone(state.value, index)
  if (!result.ok) return
  if (who === 0 || hot) undoFrom.value = before
  state.value = result.state
  playSound('stone')
  if (result.state.winner !== 0) finish()
  else if ((result.state.turn !== human.value || auto) && !bn) scheduleCpu()
  else moods.value = ['idle', 'idle']
  // 做出「四」（下一手就能連成五）：下的人得意、對方嚇一跳，過一下再回到原本的表情
  if (result.state.winner === 0 && winPoints(result.state.board, result.state.size, result.state.board[index] as Player, options.overlineWins).length) {
    const back = moods.value
    moods.value = who === 1 ? ['shock', 'smug'] : [back[0], 'shock']
    later(() => phase.value === 'playing' && (moods.value = [back[0], state.value.turn !== human.value ? 'think' : 'idle']), 1300)
  }
}

function finish() {
  phase.value = 'over'
  const w = state.value.winner
  if (watching || hot || auto) void 0 // 觀戰不記戰績
  else if (w === 3) stats.gomoku.draws++
  else if (w === human.value) stats.gomoku.wins++
  else stats.gomoku.losses++
  // 表現：贏得越快越高；輸的話撐越久越高
  const n = state.value.moves.length
  if (!watching && !hot && !auto) recordResult('gomoku', level, w === 3 ? 'd' : w === human.value ? 'w' : 'l', w === human.value ? 1 - n / 120 : n / 80)
  moods.value = w === 3 ? ['shock', 'shock'] : w === human.value ? ['happy', 'sad'] : ['sad', 'happy']
  later(() => {
    playSound(w === 3 ? 'draw' : w === human.value || hot || auto ? 'win' : 'lose')
    resultOpen.value = true
  }, 1100)
}

function scheduleCpu() {
  if (hot || (auto && autoWaiting)) return
  /** 觀賞時輪到左邊那位電腦 */
  const left = auto && state.value.turn === human.value
  const cpu = left ? leftCpu! : opponent.value
  moods.value = left ? ['think', 'idle'] : ['idle', 'think']
  const st = gomokuAt(cpu.persona.gomoku, level, cpu.id)
  // 挑戰：多想一會兒（要找「連續衝四」）
  const think = 900 + (1 - st.noise) * 700 + extraThink(level) + (level === 'master' ? 500 : 0) + Math.random() * 600
  autoWaiting = auto
  later(
    () => {
      autoWaiting = false
      const move = ap.take(() => {
        let m: number
        ;[m, rng] = chooseGomokuMove(state.value, st, rng)
        return m
      })
      if (move >= 0) void commit(move, left ? 0 : 1)
    },
    auto ? ap.pace(think) : think,
  )
}

function pick(index: number) {
  if (!myTurn.value) return
  if (index === preview.value) return confirmMove()
  const error = canPlace(state.value, index)
  if (error) {
    message.value = T.errors[error]
    if (error === 'forbidden') playSound('error')
    return
  }
  message.value = ''
  preview.value = index
  playSound('stonePick')
}

/** 時間到：這一手跳過，換對方 */
function onTimeout() {
  // 連線：時間到由伺服器判
  if (bn) return
  if (!myTurn.value) return
  acted.value = true
  preview.value = -1
  undoFrom.value = state.value
  state.value = skipTurn(state.value)
  message.value = S.common.timedOut
  playSound('error')
  scheduleCpu()
}

// 連線：自己下過（hist 跟著 state 一起變，所以讀一下 state 讓它重新算）
const canUndo = computed(() => (bn ? (void state.value, phase.value === 'playing' && !flying.value && hist.some((h) => h.side === bn.mySide.value)) : phase.value === 'playing' && !flying.value && !!undoFrom.value && !undoUsed.value))
/** 悔棋：電腦還在想就停下來；剛下的棋子一顆顆飛回各自的棋罐（後下的先回去），局面退回玩家上一步之前 */
async function undo() {
  // 連線：送出申請，等對方同意
  if (bn) return canUndo.value && bn.askUndo()
  if (!canUndo.value || !undoFrom.value) return
  timers.forEach((t) => window.clearTimeout(t))
  timers.clear()
  const prev = undoFrom.value
  undoFrom.value = null
  // 同機雙打：每一步都能悔（只退一步）
  undoUsed.value = !hot
  await revert(prev)
}
/** 退回到 prev：剛下的棋子一顆顆飛回各自的棋罐（後下的先回去） */
async function revert(prev: GomokuState) {
  preview.value = -1
  message.value = ''
  moods.value = ['idle', 'idle']
  const taken = state.value.moves.slice(prev.moves.length).reverse()
  for (const idx of taken) {
    const color = state.value.board[idx]
    const board = state.value.board.slice()
    board[idx] = 0
    state.value = { ...state.value, board, moves: state.value.moves.filter((m) => m !== idx) }
    playSound('stonePick')
    await fly(color === human.value ? 0 : 1, idx, color === 1, true)
  }
  state.value = prev
}

function confirmMove() {
  if (!myTurn.value || preview.value < 0) return
  if (bn) {
    // 連線：先檢查能不能下，再送給伺服器（等它送回來才真的落子）
    if (canPlace(state.value, preview.value)) return
    acted.value = true
    bn.send({ type: 'place', index: preview.value })
    return
  }
  void commit(preview.value, mover())
}

// ── 連線對局：伺服器送來的每一步 ──
/** 每一步之前的局面與誰下的（悔棋時找「那一方上一手之前」） */
const hist: { state: GomokuState; side: number }[] = []
const sideOfHuman = () => (human.value === 1 ? 0 : 1)
async function netApply(ev: { type: string; player: number; index?: unknown }) {
  hist.push({ state: state.value, side: ev.player })
  const who = ev.player === sideOfHuman() ? 0 : 1
  if (ev.type === 'place') await commit(ev.index as number, who)
  else {
    state.value = skipTurn(state.value)
    if (who === 0) ((message.value = S.common.timedOut), playSound('error'))
  }
  bn!.next()
}
async function netUndo(by: number) {
  const k = hist.map((h) => h.side).lastIndexOf(by)
  if (k >= 0) {
    const prev = hist[k].state
    hist.length = k
    await revert(prev)
  }
  bn!.next()
}
if (bn) watch(bn.undoRefused, () => (message.value = S.common.undoRefused(opponent.value.name)))

// ── 保存進度並退出／讀回存檔 ──
/** 玩家自己有沒有動過（還沒動過就離開：不必按兩次、也不需要存檔） */
const acted = ref(!!props.resume)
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
if (props.resume) {
  const d = props.resume as Saved
  state.value = d.state
  human.value = d.human
  opponent.value = opponentById(d.opponent)
  rng = d.rng
  undoFrom.value = d.undoFrom ?? null
  undoUsed.value = d.undoUsed ?? false
  phase.value = 'playing'
  if (state.value.turn !== human.value) scheduleCpu()
}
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
  return auto && autoPrev.length > 0 && !flying.value
})
function autoBack() {
  if (!autoCanBack.value || !ap.back()) return
  timers.forEach((t) => window.clearTimeout(t))
  timers.clear()
  autoWaiting = false
  autoStalled = true
  if (phase.value === 'over') {
    phase.value = 'playing'
    resultOpen.value = false
  }
  const prev = autoPrev.pop()!
  void revert(prev)
}
const grace = useGrace(props.options, state, () => state.value.turn === human.value)
</script>

<template>
  <section ref="sectionEl" class="gm" :class="{ 'hot-room': hot, 'hot-face': hot && hotFlip }">
    <!-- 輪到誰：那個人那一側淡淡亮起 -->
    <TurnGlow side="left" :me="!auto" :on="phase === 'playing' && state.turn === human" />
    <TurnGlow side="right" :on="phase === 'playing' && state.turn !== human" />
    <TurnTimer v-if="timed" :side="state.turn === human ? 'left' : 'right'" :active="phase === 'playing' && !flying && !(grace && state.turn === human)" :paused="!bn && menuOpen" :seconds="TURN_SECONDS.board" :turn-key="state" @timeout="onTimeout" />
    <div class="corner"><IconBtn icon="menu" :label="S.common.menu" @click="openMenu(0)" /></div>

    <aside class="side left">
      <div class="who rise" :class="{ active: phase === 'playing' && state.turn === human }">
        <span class="av">
          <TossTarget v-slot="{ mood }" seat="p0" :net="bn ? toAbs(bn.net, 0) : undefined" :from="hot ? 'p1' : undefined" :info="hot ? { name: meName, look: meLook() } : myTossInfo(meName)">
            <Avatar :look="meLook()" :mood="mood ?? moods[0]" />
          </TossTarget>
        </span>
        <span :ref="(el) => (bowlEls[0] = el as HTMLElement | null)" class="bowl"><Bowl :black="human === 1" /></span>
      </div>
      <p class="nm t-black"><span class="hl" :class="{ on: phase === 'playing' && state.turn === human }" />{{ meName }}</p>
      <p v-if="phase !== 'rps'" class="t-label tg">{{ human === 1 ? T.black : T.white }}</p>
      <Pane.Reuse v-if="hot" :pane="0" />
    </aside>

    <div ref="boardEl" class="board-wrap">
      <Board3D :off="hot">
        <GomokuBoard :board="state.board" :last-move="lastMove" :win-line="state.winLine" :preview="preview" :preview-color="hot ? state.turn : human" :interactive="myTurn" @pick="pick" />
      </Board3D>
    </div>

    <aside class="side right">
      <div class="who rise" style="--i: 1" :class="{ active: phase === 'playing' && state.turn !== human }">
        <span class="av">
          <TossTarget v-slot="{ mood }" seat="p1" from="p0" :net="bn ? toAbs(bn.net, 1) : undefined" :off="watching || auto" :info="tossInfoOf(opponent)">
            <Avatar :look="opponent.look" :mood="mood ?? moods[1]" flip talk />
          </TossTarget>
        </span>
        <span :ref="(el) => (bowlEls[1] = el as HTMLElement | null)" class="bowl"><Bowl :black="human === 2" /></span>
      </div>
      <p class="nm t-black"><span class="hl" :class="{ on: phase === 'playing' && state.turn !== human }" />{{ opponent.name }}</p>
      <p class="t-label tg">{{ opponent.tag }}<template v-if="phase !== 'rps'"> · {{ human === 2 ? T.black : T.white }}</template></p>
      <!-- 狀態＋按鈕：平常只在右邊一份；同機雙打時左邊（玩家 1）再放一份 -->
      <Pane.Define v-slot="{ pane }">
        <div class="status-box">
          <p class="t-slab moves">{{ phase !== 'rps' ? String(state.moves.length).padStart(3, '0') : '' }}</p>
          <p class="status" :class="{ mine: myTurn && mineAt(pane) && !message, warn: !!message }">{{ status }}</p>
          <p class="hint">{{ myTurn && !message ? T.previewHint : '' }}</p>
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
          <template v-else>
            <WatchBar v-if="auto" :paused="ap.paused.value" :can-back="autoCanBack" @toggle="autoToggle" @back="autoBack" />
            <Btn v-else-if="!watching" tone="red" size="lg" arrow block :disabled="!myTurn || !mineAt(pane) || preview < 0 || !!bn?.sending.value" @click="confirmMove">{{ T.place }}</Btn>
            <UndoBtn v-if="!watching && !auto" class="mt-[0.5rem]" block :disabled="!canUndo" :used="undoUsed" :waiting="!!bn?.undoWaiting.value" :asked="!!bn?.undoAsked.value" @answer="(ok) => bn?.answerUndo(ok)" @undo="void undo()" />
          </template>
        </div>
      </Pane.Define>
      <Pane.Reuse :pane="1" />
    </aside>

    <div ref="flier" class="flier"><svg viewBox="-12 -12 26 26"><Stone :cx="0" :cy="0" :r="10" :black="flierBlack" /></svg></div>

    <RpsDuel :open="phase === 'rps' && !watching && !hot && !auto && (!menuOpen || !!bn)" :opponent="opponent" :seconds="timed ? TURN_SECONDS.rps : 0" :remote="bn?.rps" @pick="(h) => bn?.pickRps(h)" @done="startAfterRps" @back="emit('exit')" />
    <GameMenu :open="menuOpen" :game="game" :options="props.options" @close="menuOpen = false" @restart="restart" @exit="emit('exit')" :can-save="canSave" @save-exit="saveAndExit" />
    <Dialog flip :open="resultOpen" :title="resultTitle" :label="T.resultLabel" tone="blue" @close="resultOpen = false">
      <p class="text-[0.95rem]">{{ state.winner === 3 ? T.drawLead : T.winLead(state.moves.length) }}</p>
      <p v-if="!watching && !hot" class="t-label pt-[0.4rem] text-ink-2">{{ T.record(stats.gomoku.wins, stats.gomoku.losses, stats.gomoku.draws) }}</p>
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
  width: 6.4rem;
  height: 5.2rem;
  transition: transform 300ms var(--ease-back);
}
.who.active {
  transform: translateY(-0.3rem);
}
.av {
  position: absolute;
  left: 0;
  top: 0;
  width: 4.2rem;
  height: 4.2rem;
}
.right .av {
  left: auto;
  right: 0;
}
.bowl {
  position: absolute;
  right: 0;
  bottom: 0;
  width: 2.8rem;
  height: 2.8rem;
}
.right .bowl {
  right: auto;
  left: 0;
}
.av :deep(svg),
.bowl :deep(svg) {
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
.flier {
  position: absolute;
  left: 0;
  top: 0;
  display: none;
  pointer-events: none;
  z-index: 30;
}
.flier svg {
  width: 100%;
  height: 100%;
  overflow: visible;
}
</style>

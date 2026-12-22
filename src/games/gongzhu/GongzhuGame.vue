<script setup lang="ts">
// 拱豬：你在下面，三位電腦在右、上、左（照這個順序輪流）。一墩一墩打，桌子中間是這一墩，吃到的分數牌攤在吃的人旁邊。
// 點手牌選起來，再按「出牌」（再點一次同一張＝取消選取），也可以直接拖到桌上。開了「亮牌」：開局先決定要不要亮豬、羊、變壓器、紅心 A。
// 一局一局打，有人累計到 +目標或 -目標（預設 500＝超速模式）整場結束，總分最高的人贏。每張牌都是獨立的精靈（沿用大老二的 CardStage）。
// 連線：伺服器發牌、當裁判；別人的手牌是「沒看過的牌」當背面，打出來時才換成真的那張（CardStage.adopt）。
// 一局打完伺服器馬上發下一局（新的手牌只給自己，pendingNext），這裡結算停一下就自動接著發牌。
import { computed, onBeforeUnmount, onMounted, reactive, ref, shallowRef, watch } from 'vue'
import { playSound } from '@/core/audio'
import { useGrace } from '@/core/grace'
import { afterReveal } from '@/core/launch'
import { opponentById, pickOpponents } from '@/core/opponents'
import { bringInto, isWatching, joinLiveMatch, matchOpponents, matchPlayers, rotate, sendAct, toAbs, toLocal, watchSeats } from '@/core/onlineMatch'
import RematchBtn from '@/ui/RematchBtn.vue'
import { recordResult, stats } from '@/core/settings'
import { myLook } from '@/core/profile'
import { S } from '@/data/strings'
import { TURN_SECONDS } from '@/data/timer'
import { asCardLevel, gongzhuAt } from '@/engine/common/difficulty'
import { seedRng, nextInt, type RngState } from '@/engine/common/rng'
import { chooseExpose, chooseGongzhuAction } from '@/engine/gongzhu/ai'
import {
  allExposed,
  applyGongzhu,
  CLUB_TWO,
  createGongzhu,
  dealGongzhu,
  asTarget,
  reachedTarget,
  targetOf,
  EXPOSABLE,
  HEART,
  HEART_ACE,
  heartValue,
  legalPlays,
  nextRound,
  PIG,
  powerOf,
  RANK_LABELS,
  rankOf,
  scoreTaken,
  SHEEP,
  suitOf,
  TRANSFORMER,
  winners,
  placeOf,
  type Card,
  type GongzhuAction,
  type GongzhuRules,
  type GongzhuState,
  type Play,
} from '@/engine/gongzhu/rules'
import { CardStage } from '@/games/bigtwo/cardStage'
import type { GameDef } from '@/games/types'
import Avatar from '@/ui/art/Avatar.vue'
import TossTarget from '@/ui/toss/TossTarget.vue'
import { myTossInfo, tossInfoOf } from '@/core/toss'
import CardArt from '@/ui/art/Card.vue'
import type { Mood } from '@/ui/art/look'
import Btn from '@/ui/Btn.vue'
import CursorGlow from '@/ui/CursorGlow.vue'
import Dialog from '@/ui/Dialog.vue'
import GameMenu from '@/ui/GameMenu.vue'
import IconBtn from '@/ui/IconBtn.vue'
import TurnGlow from '@/ui/TurnGlow.vue'
import TurnTimer from '@/ui/TurnTimer.vue'
import { gzLayout, gzPoses, trickSpot, type GzLayout } from './layout'
import { cpuPause } from '@/core/cpuPause'

const props = defineProps<{ game: GameDef; options: Record<string, string | boolean>; resume?: unknown }>()
const emit = defineEmits<{ exit: []; save: [data: unknown] }>()

interface Saved {
  state: GongzhuState
  opponents: number[]
  seed: number
  rng: number
}
const saved = (props.resume ?? null) as Saved | null
/** 連線對局：伺服器發牌、當裁判（沒有就是一般的單人對電腦） */
const net = saved ? null : joinLiveMatch('gongzhu')
/** 觀戰：從下方那位玩家的角度看，看不到他的手牌、不能操作、不記戰績 */
const watching = !!net && isWatching(net)
/** 看不到的手牌從第幾位開始（觀戰時下方那位的也看不到） */
const H0 = watching ? 0 : 1
/** 規則設定：連線時照房主的 */
const opts = net ? { ...props.options, ...net.opts } : props.options

const T = S.gongzhu
const ME = 0
const ALL: Card[] = Array.from({ length: 52 }, (_, i) => i)
const SIDES = ['bottom', 'right', 'top', 'left'] as const
const timed = opts.timer !== false
const difficulty = asCardLevel(opts.difficulty)
const rules: GongzhuRules = {
  hearts: opts.hearts === 'flat' ? 'flat' : 'tw',
  expose: opts.expose === true,
  target: asTarget(opts.target),
}

let seed = saved ? saved.seed : (Date.now() >>> 0) % 2147483647
let rng: RngState = saved ? saved.rng : seedRng(seed + 7)
const opponents = reactive(net ? matchOpponents(net) : saved ? saved.opponents.map(opponentById) : pickOpponents(3, Date.now(), difficulty === 'high'))
const seated = watching ? matchPlayers(net!) : null
const names = reactive(seated ? seated.map((o) => o.name) : [S.common.you, ...opponents.map((o) => o.name)])
// 連線：有人離開房間、改由電腦代打時，名字換成「＿（電腦代打）」
if (net)
  watchSeats(net, (ps) =>
    ps.forEach((o, i) => {
      if (i > 0) ((opponents[i - 1] = o), (names[i] = o.name))
      else if (watching) names[0] = o.name
    }),
  )
const looks = seated ? seated.map((o) => o.look) : [myLook(), ...opponents.map((o) => o.look)]
const tossInfo = (p: number) => (seated ? tossInfoOf(seated[p]) : p === ME ? myTossInfo() : tossInfoOf(opponents[p - 1]))
const styleOf = (p: number) => gongzhuAt(opponents[p - 1].persona.bigtwo, difficulty)

/** 存檔停在「一局打完、整場還沒結束」（結算時暫時離開）：回來直接發下一局 */
const resumeNext = !!saved && saved.state.phase === 'done' && !saved.state.over
function firstState(): GongzhuState {
  if (net) return netStart()
  if (!saved) return dealGongzhu(seed, rules)
  if (!resumeNext) return saved.state
  let k: number
  ;[k, rng] = nextInt(rng, 2147483646)
  seed = k + 1
  return nextRound(saved.state, seed)
}
const state = shallowRef<GongzhuState>(firstState())
const grace = useGrace(props.options, state, () => state.value.turn === ME)
const phase = ref<'deal' | 'play' | 'over'>(saved && !resumeNext ? 'play' : 'deal')
const gathered = ref(!saved || resumeNext)
const selected = ref<Card | null>(null)
/** 亮牌時選起來的牌 */
const picks = ref<Card[]>([])
const message = ref('')
const menuOpen = ref(false)
const resultOpen = ref(false)
const moods = reactive<Mood[]>(['idle', 'idle', 'idle', 'idle'])
/** 剛出齊、還擺在桌上給大家看的那一墩 */
const showing = shallowRef<Play[] | null>(null)
/** 按住「上一墩」：把剛剛那一墩四張牌拿回桌上給你看，放開就收回去 */
const peeking = ref(false)
const canPeek = computed(() => phase.value === 'play' && state.value.phase === 'play' && !!state.value.lastTrick && !showing.value)
const peekPlays = computed(() => (peeking.value && canPeek.value ? state.value.lastTrick!.plays : null))
function peekOn(e: PointerEvent) {
  if (!canPeek.value || peeking.value) return
  ;(e.currentTarget as HTMLElement | null)?.setPointerCapture?.(e.pointerId)
  peeking.value = true
}
function peekOff() {
  peeking.value = false
}
// 拿出來／收回去：四張牌各自飛（從吃完的那疊、吃的人旁邊翻開飛到桌上，放開照原路飛回去）
watch(peekPlays, (now, was) => {
  const cards = (now ?? was ?? []).map((t) => t.card)
  if (cards.length) sync(cards, { stagger: 40, dur: 300, arc: L.value.cw * 0.4 })
})
/** 桌子中間跳出來的字 */
const banner = ref<{ key: number; text: string } | null>(null)
let bannerKey = 0

const timers = new Set<number>()
function later(fn: () => void, ms: number) {
  const id = window.setTimeout(() => {
    timers.delete(id)
    // 暫停中電腦也停下來（連線對局不能暫停，別人還在打）
    if (menuOpen.value && !net) later(fn, 250)
    else fn()
  }, ms)
  timers.add(id)
}
function say(text: string, ms = 1500) {
  const key = ++bannerKey
  banner.value = { key, text }
  later(() => banner.value?.key === key && (banner.value = null), ms)
}

// ── 版面與動畫 ──
const stageEl = ref<HTMLElement>()
const L = shallowRef<GzLayout>(gzLayout(844, 390))
const ch = computed(() => (L.value.cw * 108) / 78)
const stage = new CardStage()
let lastLand = 0
stage.onLand = () => {
  const now = performance.now()
  if (now - lastLand > 45) playSound(phase.value === 'deal' ? 'deal' : 'card')
  lastLand = now
}
function poses() {
  const sel = state.value.phase === 'expose' ? picks.value : selected.value === null ? [] : [selected.value]
  return gzPoses(L.value, state.value, sel, gathered.value, showing.value, peekPlays.value)
}
function sync(fly: Card[] = [], opts: { stagger?: number; dur?: number; arc?: number; order?: (c: Card) => number } = {}, instant = false) {
  const ps = poses()
  for (const c of ALL) {
    const pose = ps.get(c)
    if (!pose) continue
    const fi = fly.indexOf(c)
    if (fi >= 0) {
      const k = opts.order ? opts.order(c) : fi
      const v = Math.random()
      const st = opts.stagger ?? 0
      stage.move(c, pose, { delay: k * st + v * st * 0.4, dur: (opts.dur ?? 420) * (0.88 + v * 0.3), arc: (opts.arc ?? L.value.cw * 0.8) * (0.65 + Math.random() * 0.7), flightZ: 600 + k, land: true, instant })
    } else stage.move(c, pose, { dur: 240, instant })
  }
}
let observer: ResizeObserver | undefined
onMounted(() => {
  const el = stageEl.value!
  const measure = () => {
    L.value = gzLayout(el.clientWidth, el.clientHeight)
    sync([], {}, true)
  }
  measure()
  observer = new ResizeObserver(measure)
  observer.observe(el)
  if (saved && !resumeNext) begin()
  else void afterReveal().then(() => later(deal, 120))
})
onBeforeUnmount(() => {
  observer?.disconnect()
  stage.destroy()
  timers.forEach((t) => window.clearTimeout(t))
})

// ── 流程 ──
function deal() {
  phase.value = 'deal'
  playSound('shuffle')
  // 先照這一局的發牌順序把牌堆重疊一次（瞬間）：第一張要發的在最上面，一張張從頂上拿
  sync([], {}, true)
  gathered.value = false
  const order = new Map<Card, number>()
  state.value.hands.forEach((h, seat) => h.forEach((c, k) => order.set(c, k * 4 + seat)))
  sync(ALL, { stagger: 24, dur: 320, arc: 16, order: (c) => order.get(c) ?? 0 })
  later(() => {
    phase.value = 'play'
    begin()
  }, 52 * 24 + 420)
}

const cardName = (c: Card) => (c === PIG ? T.cards.pig : c === SHEEP ? T.cards.sheep : c === TRANSFORMER ? T.cards.transformer : c === HEART_ACE ? T.cards.heartAce : RANK_LABELS[rankOf(c)])

/** 開局：電腦先決定要不要亮牌，再看要不要等你 */
function begin() {
  if (net) return nextTurn()
  let s = state.value
  if (s.phase === 'expose') {
    const shown: string[] = []
    for (let p = 1; p < 4; p++) {
      if (s.exposeDone[p]) continue
      let cards: Card[]
      ;[cards, rng] = chooseExpose(s, p, styleOf(p), rng)
      const r = applyGongzhu(s, { type: 'expose', player: p, cards })
      if (r.ok) s = r.state
      if (cards.length) shown.push(T.exposedBy(names[p], cards.map(cardName).join('、')))
    }
    state.value = s
    if (shown.length) {
      say(shown.join('\n'), 2200)
      playSound('flip')
    }
    sync()
  }
  nextTurn()
}

let scheduledFor: GongzhuState | null = null
function nextTurn() {
  if (net) return pump()
  const s = state.value
  if (phase.value !== 'play' || showing.value) return
  if (s.phase === 'done') return finishRound()
  if (s.phase === 'expose') return
  if (scheduledFor === s) return
  scheduledFor = s
  moods.forEach((m, i) => m === 'think' && (moods[i] = 'idle'))
  if (s.turn === ME) return
  const p = s.turn
  moods[p] = 'think'
  const at = s
  later(() => {
    if (state.value !== at || phase.value !== 'play') return
    let a: GongzhuAction
    ;[a, rng] = chooseGongzhuAction(state.value, styleOf(p), rng)
    act(a)
  }, cpuPause())
}

function act(a: GongzhuAction, loose = false): boolean {
  const before = state.value
  const r = loose ? applyLoose(before, a) : applyGongzhu(before, a)
  if (!r.ok) {
    message.value = T.errors[r.reason]
    playSound('error')
    return false
  }
  state.value = r.state
  message.value = ''
  if (a.player === ME) selected.value = null
  const p = a.player
  if (moods[p] === 'think') moods[p] = 'idle'
  if (a.type === 'expose') {
    sync()
    later(nextTurn, 300)
    return true
  }
  const done = r.state.lastTrick !== before.lastTrick ? r.state.lastTrick : null
  if (!done) {
    const card = r.state.trick[r.state.trick.length - 1].card
    sync([card], { dur: 420, arc: L.value.cw * 0.8 })
    later(nextTurn, 360)
    return true
  }
  // 四張出齊：先擺在桌上給大家看，再收走（分數牌飛到吃的人旁邊）
  showing.value = done.plays
  sync([done.plays[3].card], { dur: 420, arc: L.value.cw * 0.8 })
  later(() => collect(done), 1000)
  return true
}

function collect(done: { plays: Play[]; winner: number }) {
  const cards = done.plays.map((t) => t.card)
  showing.value = null
  sync(cards, { stagger: 60, dur: 460, arc: L.value.cw * 0.5 })
  playSound('collect')
  const w = done.winner
  if (cards.includes(PIG)) {
    say(T.pigTo(names[w]))
    moods[w] = 'sad'
    const from = done.plays.find((t) => t.card === PIG)!.player
    if (from !== w) moods[from] = 'smug'
  } else if (cards.includes(SHEEP)) {
    say(T.sheepTo(names[w]))
    moods[w] = 'happy'
  } else if (cards.some((c) => suitOf(c) === HEART && powerOf(c) >= 11)) moods[w] = 'shock'
  later(() => moods.forEach((m, i) => m !== 'think' && (moods[i] = 'idle')), 1300)
  later(nextTurn, 520)
}

const scores = computed(() => state.value.scores ?? [0, 0, 0, 0])
const won = computed(() => winners(state.value))
/** 每個人目前吃到的分數（還沒打完也照目前吃到的算，給名字下面那一行） */
const live = computed(() => {
  const s = state.value
  return s.scores ?? s.taken.map((t) => scoreTaken(t, s.rules, allExposed(s)))
})

function finishRound() {
  phase.value = 'over'
  message.value = ''
  const s = state.value
  const sc = scores.value
  const best = Math.max(...sc)
  if (s.taken.some((t) => t.filter((c) => suitOf(c) === HEART).length === 13)) {
    const p = s.taken.findIndex((t) => t.filter((c) => suitOf(c) === HEART).length === 13)
    say(T.allHearts(names[p]), 2000)
  }
  if (s.over) {
    const w = won.value
    for (let p = 0; p < 4; p++) moods[p] = w.includes(p) ? 'happy' : 'sad'
    const tot = s.totals
    const place = placeOf(s, ME)
    // 觀戰不記戰績
    if (!watching) {
      stats.gongzhu.rounds++
      if (w.includes(ME)) stats.gongzhu.wins++
      // 前兩名都算贏（第 2 名的轉蛋點數照撲克牌少 1 點）；表現照跟第 3 名差多少（第 1 名再加一點）
      const third = tot.slice().sort((a, b) => b - a)[2]
      const perf = w.includes(ME) ? Math.min(1, (tot[ME] - third) / 400 + (place === 1 ? 0.3 : 0)) : Math.max(0, 1 - (Math.max(...tot) - tot[ME]) / 800)
      recordResult('gongzhu', difficulty, w.includes(ME) ? 'w' : 'l', perf, place)
    }
    playSound(w.includes(ME) && !watching ? 'win' : 'lose')
  } else {
    for (let p = 0; p < 4; p++) moods[p] = sc[p] === best && best > 0 ? 'happy' : sc[p] < -100 ? 'sad' : 'idle'
    playSound('collect')
    // 連線：伺服器已經發好下一局，看一下結算就自動接著打
    if (net) later(nextNetRound, NET_NEXT_MS)
  }
  later(() => (resultOpen.value = true), 1000)
}

/** next：接著打下一局（分數接著算）；不然整場重來 */
function newRound(next = false) {
  // 連線對局：下一局由伺服器發；再來一局要回房間大家重新準備
  if (net) return
  timers.forEach((t) => window.clearTimeout(t))
  timers.clear()
  menuOpen.value = false
  resultOpen.value = false
  selected.value = null
  picks.value = []
  showing.value = null
  banner.value = null
  message.value = ''
  moods.fill('idle')
  phase.value = 'deal'
  gathered.value = true
  sync(ALL, { stagger: 7, dur: 360, arc: 0 })
  later(() => {
    let k: number
    ;[k, rng] = nextInt(rng, 2147483646)
    seed = k + 1
    state.value = next && !state.value.over ? nextRound(state.value, seed) : dealGongzhu(seed, rules)
    if (!next) acted.value = false
    deal()
  }, 52 * 7 + 480)
}

// ── 連線對局 ──
// 伺服器送來的每個動作（包括自己的）照順序套用；動畫播完（nextTurn）再拿下一個。自己出牌先送給伺服器，等它送回來才真的出。
const sending = ref(false)
let waiting = false
/** 伺服器已經發好的下一局：自己的新手牌、誰先出、誰還要決定亮牌（伺服器的座位） */
let pendingNext: { hand: Card[]; turn: number; exposeDone: boolean[] } | null = null
/** 一局結算後過多久自動發下一局（伺服器停 9 秒；這裡收牌＋發牌約 2.5 秒，要比它晚準備好） */
const NET_NEXT_MS = 6200
if (net)
  net.onEvent = () => {
    if (!waiting) return
    waiting = false
    pump()
  }
if (net)
  net.onReject = () => {
    sending.value = false
    playSound('error')
  }
onBeforeUnmount(() => {
  if (net) net.onEvent = net.onReject = null
})
/** 開一局：自己的手牌是真的，別人的先放「沒看過的牌」；誰先出、誰要決定亮牌照伺服器 */
function netRound(mine: Card[], turnAbs: number, doneAbs: boolean[], totals: number[], round: number): GongzhuState {
  const m = net!
  const unknown = ALL.filter((c) => !mine.includes(c))
  let k = 0
  const hands = [0, 1, 2, 3].map((p) => (p === ME && !watching ? mine.slice() : unknown.slice(k, (k += 13))))
  const turn = toLocal(m, turnAbs)
  // 梅花 2 放到先出的人手上（第一手一定是它）
  if (turn >= H0) bringInto(hands.slice(H0), turn - H0, CLUB_TWO)
  const s = createGongzhu(hands, rules, totals, round)
  const exposeDone = rotate(m, doneAbs)
  return { ...s, turn, first: true, exposeDone, phase: exposeDone.every(Boolean) ? 'play' : 'expose' }
}
function netStart(): GongzhuState {
  const st = net!.start as { hand: Card[]; turn: number; exposeDone: boolean[] }
  return netRound(watching ? [] : st.hand, st.turn, st.exposeDone, [0, 0, 0, 0], 1)
}
/** 別人出牌：他手上的是背面（隨便放的），不檢查「要跟花色」這些（伺服器檢查過了） */
function applyLoose(s: GongzhuState, a: GongzhuAction) {
  if (a.type !== 'play') return applyGongzhu(s, a)
  const p = a.player
  const rest = s.hands[p].filter((c) => c !== a.card)
  const r = applyGongzhu({ ...s, hands: s.hands.map((h, i) => (i === p ? [a.card] : h)) }, a)
  if (!r.ok) return r
  return { ok: true as const, state: { ...r.state, hands: r.state.hands.map((h, i) => (i === p ? rest : h)) } }
}
/** 把真的牌換到他手上（跟他手上某張背面換位，看起來就是從他手上出來） */
function bring(p: number, cards: readonly Card[]) {
  const z = state.value.hands.map((h) => h.slice())
  const zones = z.slice(H0)
  for (const c of cards) {
    const pair = bringInto(zones, p - H0, c, cards)
    if (pair) stage.adopt([[pair[1], pair[0]], [pair[0], pair[1]]])
  }
  state.value = { ...state.value, hands: z }
}
function mine(a: GongzhuAction): boolean {
  if (!net) return act(a)
  if (sending.value) return false
  // 先在自己這邊檢查（自己的手牌、桌面都是真的），不能出的就直接提示，不送出去
  const r = applyGongzhu(state.value, a)
  if (!r.ok) {
    message.value = T.errors[r.reason]
    playSound('error')
    return false
  }
  sending.value = true
  acted.value = true
  sendAct({ ...a, player: toAbs(net, a.player) })
  return true
}
function pump() {
  const m = net!
  if (phase.value !== 'play' || showing.value) return
  if (state.value.phase === 'done') return finishRound()
  const e = m.queue.shift()
  if (!e) {
    waiting = true
    const s = state.value
    moods.forEach((v, i) => v === 'think' && (moods[i] = 'idle'))
    if (s.phase === 'play' && (s.turn !== ME || watching)) moods[s.turn] = 'think'
    return
  }
  // 攤牌：牌都出完了，沒有要翻開的
  if (e.end) return pump()
  const raw = e.ev as { type: 'expose' | 'play'; player: number; card?: Card; cards?: Card[]; hand?: Card[]; next?: { turn: number; exposeDone: boolean[] } }
  const p = toLocal(m, raw.player)
  if (p === ME && !watching) sending.value = false
  if (raw.next) pendingNext = { hand: raw.hand ?? [], turn: raw.next.turn, exposeDone: raw.next.exposeDone }
  const other = p !== ME || watching
  let ok: boolean
  if (raw.type === 'expose') {
    const cards = raw.cards ?? []
    if (other) bring(p, cards)
    if (cards.length) {
      say(T.exposedBy(names[p], cards.map(cardName).join('、')))
      playSound('flip')
    }
    if (p === ME) picks.value = []
    ok = act({ type: 'expose', player: p, cards })
  } else {
    const card = raw.card!
    if (other) bring(p, [card])
    ok = act({ type: 'play', player: p, card }, other)
  }
  if (!ok) {
    console.warn('online: 套用不了伺服器送來的動作', raw)
    later(nextTurn, 50)
  }
}
/** 伺服器發好的下一局：收牌、發牌 */
function nextNetRound() {
  const nx = pendingNext
  if (!nx) return
  pendingNext = null
  resultOpen.value = false
  selected.value = null
  picks.value = []
  banner.value = null
  message.value = ''
  moods.fill('idle')
  phase.value = 'deal'
  gathered.value = true
  sync(ALL, { stagger: 7, dur: 360, arc: 0 })
  later(() => {
    const s = state.value
    state.value = netRound(watching ? [] : nx.hand, nx.turn, nx.exposeDone, s.totals, s.round + 1)
    deal()
  }, 52 * 7 + 480)
}

// ── 你的操作 ──
const exposing = computed(() => !watching && phase.value === 'play' && state.value.phase === 'expose' && !state.value.exposeDone[ME])
const myTurn = computed(() => !watching && phase.value === 'play' && !showing.value && state.value.phase === 'play' && state.value.turn === ME)
const myLegal = computed(() => (myTurn.value ? legalPlays(state.value, ME) : []))
const status = computed(() => {
  if (peekPlays.value) return T.peekWho(names[state.value.lastTrick!.winner])
  if (message.value) return message.value
  const s = state.value
  if (phase.value === 'deal') return ''
  if (s.phase === 'done') return ''
  if (s.phase === 'expose') return exposing.value ? T.exposeAsk : T.exposeWait
  if (showing.value) return ''
  if (!myTurn.value) return (watching ? `${S.online.watchingNow}・` : '') + T.waiting(names[s.turn])
  if (selected.value !== null) {
    const info = cardInfo(selected.value)
    if (info) return info
  }
  if (s.first && s.trick.length === 0) return T.firstLead
  return T.yourTurn
})
/** 選起來的是分數牌：說明它的作用（亮過的照加倍算） */
function cardInfo(c: Card): string {
  const ex = allExposed(state.value)
  const I = T.cardInfo
  if (c === PIG) return I.pig(ex.includes(PIG))
  if (c === SHEEP) return I.sheep(ex.includes(SHEEP))
  if (c === TRANSFORMER) return I.transformer(ex.includes(TRANSFORMER))
  if (suitOf(c) === HEART) return I.heart(RANK_LABELS[rankOf(c)], -heartValue(c, rules) * (ex.includes(HEART_ACE) ? 2 : 1))
  return ''
}

let drag: { c: Card; id: number; x0: number; y0: number; base: ReturnType<CardStage['target']>; moving: boolean } | null = null
let suppressClick = false
function local(e: PointerEvent) {
  const r = stageEl.value!.getBoundingClientRect()
  return { x: e.clientX - r.left, y: e.clientY - r.top }
}
function onDown(c: Card, e: PointerEvent) {
  if (watching) return
  if (drag || phase.value !== 'play' || state.value.phase !== 'play' || !state.value.hands[ME].includes(c) || (e.pointerType === 'mouse' && e.button !== 0)) return
  const p = local(e)
  drag = { c, id: e.pointerId, x0: p.x, y0: p.y, base: stage.target(c), moving: false }
  window.addEventListener('pointermove', onMove)
  window.addEventListener('pointerup', onUp)
  window.addEventListener('pointercancel', onCancel)
}
function onMove(e: PointerEvent) {
  if (!drag || e.pointerId !== drag.id) return
  const p = local(e)
  const dx = p.x - drag.x0
  const dy = p.y - drag.y0
  if (!drag.moving && Math.hypot(dx, dy) < (e.pointerType === 'mouse' ? 6 : 14)) return
  drag.moving = true
  stage.move(drag.c, { ...drag.base, x: drag.base.x + dx, y: drag.base.y + dy, r: 0, s: 1.06, z: 1000 }, { instant: true })
}
function stopDrag() {
  window.removeEventListener('pointermove', onMove)
  window.removeEventListener('pointerup', onUp)
  window.removeEventListener('pointercancel', onCancel)
  const d = drag
  drag = null
  return d
}
function onUp(e: PointerEvent) {
  if (!drag || e.pointerId !== drag.id) return
  const d = stopDrag()!
  if (!d.moving) return
  suppressClick = true
  window.setTimeout(() => (suppressClick = false), 0)
  const p = local(e)
  const b = L.value.box
  const onTable = p.x > b.x && p.x < b.x + b.w && p.y > b.y && p.y < b.y + b.h
  if (onTable && myTurn.value) {
    acted.value = true
    if (mine({ type: 'play', player: ME, card: d.c })) return
  }
  backToHand(d.c)
}
function onCancel() {
  const d = stopDrag()
  if (d?.moving) backToHand(d.c)
}
function backToHand(c: Card) {
  sync()
  const pose = poses().get(c)
  if (!pose) return
  stage.move(c, pose, { dur: 380, arc: L.value.cw * 0.3, flightZ: pose.z, land: true })
}
onBeforeUnmount(() => stopDrag())

function tapCard(c: Card) {
  if (suppressClick || watching || phase.value !== 'play' || !state.value.hands[ME].includes(c)) return
  if (state.value.phase === 'expose') {
    if (!exposing.value) return
    if (!EXPOSABLE.includes(c)) {
      message.value = T.exposeOnly
      playSound('error')
      return
    }
    message.value = ''
    picks.value = picks.value.includes(c) ? picks.value.filter((x) => x !== c) : [...picks.value, c]
    playSound('cardPick')
    return sync()
  }
  // 選起來的牌再點一下＝出牌（輪到你、能出時）
  if (selected.value === c && myTurn.value && myLegal.value.includes(c)) return confirm()
  selected.value = selected.value === c ? null : c
  message.value = ''
  playSound('cardPick')
  sync()
}
/** 點空白處＝取消選取 */
function onFeltClick(e: MouseEvent) {
  if (selected.value === null || suppressClick) return
  const t = e.target as HTMLElement
  if (t.closest('.sprite, button, .actions')) return
  selected.value = null
  message.value = ''
  sync()
}
function confirm() {
  const c = selected.value
  if (!myTurn.value || c === null) return
  acted.value = true
  mine({ type: 'play', player: ME, card: c })
}
function confirmExpose() {
  if (!exposing.value) return
  acted.value = true
  const cards = picks.value.slice()
  // 連線：等伺服器送回來才算（那時才說「你亮了＿」）
  if (net) return void mine({ type: 'expose', player: ME, cards })
  picks.value = []
  if (!act({ type: 'expose', player: ME, cards })) return
  if (cards.length) {
    say(T.exposedBy(names[ME], cards.map(cardName).join('、')))
    playSound('flip')
  }
  sync()
}
function onTimeout() {
  // 連線：時間到由伺服器判
  if (net || !myTurn.value) return
  acted.value = true
  act({ type: 'timeout', player: ME })
}

// ── 保存進度並退出 ──
const acted = ref(!!saved)
/** 一局打完、整場還沒結束：結算的離開＝暫時離開（存進度，下次回來接著打下一局） */
const midMatch = computed(() => !net && state.value.phase === 'done' && !state.value.over)
const canSave = computed(() => midMatch.value || (!net && phase.value === 'play' && state.value.phase !== 'done' && !showing.value && (acted.value || state.value.round > 1)))
function snapshot(): Saved | null {
  if (!canSave.value) return null
  return { state: state.value, opponents: opponents.map((o) => o.id), seed, rng }
}
function leaveBtn() {
  if (midMatch.value) saveAndExit()
  else emit('exit')
}
function saveAndExit() {
  const data = snapshot()
  if (data) emit('save', data)
}
defineExpose({ pause: () => phase.value !== 'over' && !resultOpen.value && (menuOpen.value = true), snapshot })

const rankText = (c: Card) => RANK_LABELS[rankOf(c)]
const takenSorted = (p: number) => state.value.taken[p].slice().sort((a, b) => suitOf(a) - suitOf(b) || powerOf(b) - powerOf(a))
const exposedText = (p: number) => state.value.exposed[p].map(cardName).join('・')
const fmt = (n: number) => (n > 0 ? `+${n}` : String(n))
/** 整場的目標分數（舊存檔沒有就是 1000） */
const target = computed(() => targetOf(state.value.rules))
/** 累計分數：這一局還沒結算時把目前的分數加上去 */
const cumOf = (p: number) => state.value.totals[p] + (state.value.scores ? 0 : live.value[p])
/** 桌上這一墩裡的分數牌：在牌旁邊用小字寫它值多少 */
function tagOf(c: Card): [string, 'bad' | 'good' | 'mid'] | null {
  const ex = allExposed(state.value)
  const G = T.tableTag
  if (c === PIG) return [G.pig(ex.includes(PIG)), 'bad']
  if (c === SHEEP) return [G.sheep(ex.includes(SHEEP)), 'good']
  if (c === TRANSFORMER) return [G.transformer(ex.includes(TRANSFORMER)), 'mid']
  if (suitOf(c) === HEART) {
    const v = heartValue(c, rules) * (ex.includes(HEART_ACE) ? 2 : 1)
    return [G.heart(-v), v ? 'bad' : 'mid']
  }
  return null
}
const tableTags = computed(() => {
  if (phase.value !== 'play') return []
  const plays = [...state.value.trick, ...(showing.value ?? [])]
  const s = L.value.trickScale
  const hw = (L.value.cw * s) / 2
  const hh = (ch.value * s) / 2
  return plays
    .map((t) => {
      const tag = tagOf(t.card)
      if (!tag) return null
      const at = trickSpot(L.value, t.player)
      const dx = [0, hw, 0, -hw][t.player]
      const dy = [hh, 0, -hh, 0][t.player]
      return { card: t.card, text: tag[0], tone: tag[1], x: at.x + dx, y: at.y + dy }
    })
    .filter((t): t is NonNullable<typeof t> => !!t)
})
const resultTitle = computed(() => {
  const s = state.value
  if (!s.over) return T.roundOver(s.round)
  const w = won.value
  if (watching) return S.online.watchWin(w.map((p) => names[p]).join('、'))
  const pl = placeOf(s, ME)
  if (pl === 1) return s.totals.filter((x) => x === s.totals[ME]).length > 1 ? T.tie : T.win
  if (pl === 2) return T.second
  return T.lose(pl)
})
</script>

<template>
  <section ref="stageEl" class="felt" @click="onFeltClick">
    <TurnGlow v-for="(side, p) in SIDES" :key="side" :side="side" :me="p === ME" :on="phase === 'play' && state.phase === 'play' && !showing && state.turn === p" />
    <TurnTimer v-if="timed" :side="SIDES[state.turn]" :active="phase === 'play' && state.phase === 'play' && !showing && !(grace && state.turn === ME)" :paused="!net && (menuOpen || resultOpen)" :seconds="TURN_SECONDS.cards" :turn-key="state" @timeout="onTimeout" />

    <div class="table-box" :style="{ left: `${L.box.x}px`, top: `${L.box.y}px`, width: `${L.box.w}px`, height: `${L.box.h}px` }">
      <span class="t-label lab">TABLE</span>
      <span class="t-label rd">{{ T.roundLabel(state.round) }}・{{ T.playTo(target) }}</span>
    </div>

    <template v-for="(seat, p) in L.seats" :key="p">
      <div class="who" :class="{ active: phase === 'play' && state.phase === 'play' && state.turn === p }" :style="{ left: `${seat.kid.x - seat.kid.w / 2}px`, top: `${seat.kid.y - seat.kid.w}px`, width: `${seat.kid.w}px`, height: `${seat.kid.w}px` }">
        <TossTarget v-slot="{ mood }" :seat="`c${p}`" :net="net ? toAbs(net, p) : undefined" :from="p === ME ? undefined : 'c0'" :off="watching" :info="tossInfo(p)"><Avatar :look="looks[p]" :mood="mood ?? moods[p]" :flip="p === 1" :talk="p !== ME" /></TossTarget>
      </div>
      <div class="tag" :class="[`al-${seat.label.align}`, { active: phase === 'play' && state.phase === 'play' && state.turn === p, me: p === ME }]" :style="{ left: `${seat.label.x}px`, top: `${seat.label.y}px` }">
        <template v-if="p !== ME || watching">
          <span class="nm t-black"><span class="hl" />{{ names[p] }}</span>
          <span class="t-label tg">{{ (seated ? seated[p] : opponents[p - 1]).tag }}</span>
        </template>
        <span class="ptsr" :class="{ row: p === 2 }">
          <span class="pts t-slab" :class="{ neg: live[p] < 0, pos: live[p] > 0 }"><small>{{ T.thisRound }}</small>{{ fmt(live[p]) }}</span>
          <span class="pts cum t-slab" :class="{ neg: cumOf(p) < 0, pos: cumOf(p) > 0 }"><small>{{ T.cum }}</small>{{ fmt(cumOf(p)) }}</span>
        </span>
        <span v-if="state.exposed[p].length" class="exp-tag">{{ T.exposedShort }} {{ exposedText(p) }}</span>
      </div>
    </template>

    <div class="cards">
      <div
        v-for="c in ALL"
        :key="c"
        :ref="(el) => stage.attach(c, el as HTMLElement | null)"
        class="sprite"
        :class="{ mine: state.hands[ME].includes(c), sel: selected === c || picks.includes(c), dim: myTurn && state.hands[ME].includes(c) && !myLegal.includes(c), exp: state.exposed.some((e) => e.includes(c)) }"
        :style="{ width: `${L.cw}px`, height: `${ch}px`, marginLeft: `${-L.cw / 2}px`, marginTop: `${-ch / 2}px` }"
        @pointerdown="onDown(c, $event)"
        @click="tapCard(c)"
      >
        <svg class="face" viewBox="-2 -2 78 108" aria-hidden="true"><CardArt :rank="rankText(c)" :suit="suitOf(c)" /></svg>
        <svg class="back" viewBox="-2 -2 78 108" aria-hidden="true"><CardArt back /></svg>
      </div>
    </div>

    <TransitionGroup name="ttag">
      <span v-for="t in tableTags" :key="t.card" class="ttag t-black" :class="t.tone" :style="{ left: `${t.x}px`, top: `${t.y}px` }">{{ t.text }}</span>
    </TransitionGroup>

    <Transition name="banner">
      <p v-if="banner" :key="banner.key" class="banner t-black" :style="{ left: `${L.center.x}px`, top: `${L.box.y + L.box.h * 0.2}px` }">{{ banner.text }}</p>
    </Transition>

    <p class="status" :class="{ mine: (myTurn || exposing) && !message && !peekPlays, warn: !!message && !peekPlays, peek: !!peekPlays }" :style="{ top: `${L.box.y + L.box.h - 4}px` }">{{ status }}</p>

    <div class="corner"><IconBtn icon="menu" :label="S.common.menu" @click="menuOpen = true" /></div>
    <div class="actions" :class="{ over: phase === 'over' }">
      <template v-if="watching && phase !== 'over'" />
      <template v-else-if="exposing">
        <Btn class="rise" tone="red" size="lg" arrow block :disabled="sending" @click="confirmExpose">{{ picks.length ? T.expose(picks.length) : T.noExpose }}</Btn>
      </template>
      <template v-else-if="phase !== 'over'">
        <!-- 按住看上一墩（四個人剛剛出的牌），放開收回去 -->
        <Transition name="peek-b">
          <Btn
            v-if="state.lastTrick && state.phase === 'play'"
            class="peek"
            :tone="peeking ? 'yellow' : 'plain'"
            size="sm"
            icon="eye"
            block
            :disabled="!canPeek"
            @pointerdown="peekOn"
            @pointerup="peekOff"
            @pointercancel="peekOff"
            @lostpointercapture="peekOff"
            @keydown.space.prevent="peeking = canPeek"
            @keyup.space="peekOff"
            >{{ T.peekLast }}</Btn
          >
        </Transition>
        <Btn class="rise" tone="red" size="lg" arrow block :disabled="!myTurn || selected === null || sending" @click="confirm">{{ T.play }}</Btn>
      </template>
      <template v-else>
        <Btn class="rise" size="sm" icon="exit" @click="leaveBtn">{{ net ? S.online.backRoom : midMatch ? T.tempLeave : S.common.quit }}</Btn>
        <Btn v-if="!net" class="rise" size="sm" :icon="state.over ? 'again' : 'next'" style="--i: 1" @click="newRound(!state.over)">{{ state.over ? S.common.again : T.nextRound }}</Btn>
        <RematchBtn v-else-if="state.over" class="rise" size="sm" style="--i: 1" />
        <Btn class="rise" tone="ink" size="lg" arrow style="--i: 2" @click="resultOpen = true">{{ S.common.showResult }}</Btn>
      </template>
    </div>

    <CursorGlow />
    <GameMenu :open="menuOpen" :game="game" :options="props.options" :can-save="canSave" @close="menuOpen = false" @restart="newRound(false)" @exit="emit('exit')" @save-exit="saveAndExit" />

    <Dialog flip :open="resultOpen" :title="resultTitle" :label="state.over ? T.finalLabel : T.resultLabel" tone="red" wide @close="resultOpen = false">
      <table class="score">
        <thead>
          <tr>
            <th>{{ T.colPlayer }}</th>
            <th>{{ T.colTaken }}</th>
            <th>{{ T.colRound }}</th>
            <th>{{ T.colTotal }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="p in [0, 1, 2, 3]" :key="p" class="rise" :class="{ winner: state.over ? won.includes(p) : scores[p] === Math.max(...scores) }" :style="{ '--i': p + 2 }">
            <td>
              <span class="who-in">
                <span class="mini"><Avatar :look="looks[p]" :mood="moods[p] === 'think' ? 'idle' : moods[p]" /></span>
                <span class="t-black">{{ names[p] }}</span>
              </span>
            </td>
            <td>
              <span class="cov">
                <svg v-for="c in takenSorted(p)" :key="c" viewBox="-2 -2 78 108" class="cov-card"><CardArt :rank="rankText(c)" :suit="suitOf(c)" :shadow="false" /></svg>
                <span v-if="!state.taken[p].length" class="none">{{ T.noTaken }}</span>
              </span>
            </td>
            <td class="num t-slab" :class="{ red: scores[p] < 0 }">{{ fmt(scores[p]) }}</td>
            <td class="num t-slab" :class="{ red: reachedTarget(state.totals[p], state.rules) }">{{ fmt(state.totals[p]) }}</td>
          </tr>
        </tbody>
      </table>
      <p class="until t-black">{{ T.untilNote(target) }}</p>
      <p class="how">{{ T.how }}</p>
      <p v-if="net && !state.over" class="lifetime t-black">{{ T.nextSoon }}</p>
      <p v-if="state.over && !watching" class="lifetime t-black">{{ T.record(stats.gongzhu.rounds, stats.gongzhu.wins) }}</p>
      <template #actions>
        <Btn icon="exit" size="sm" @click="leaveBtn">{{ net ? S.online.backRoom : midMatch ? T.tempLeave : S.common.quit }}</Btn>
        <Btn size="sm" icon="check" @click="resultOpen = false">{{ S.common.viewBoard }}</Btn>
        <Btn v-if="!net" tone="red" :icon="state.over ? 'again' : 'next'" @click="newRound(!state.over)">{{ state.over ? S.common.again : T.nextRound }}</Btn>
        <RematchBtn v-else-if="state.over" tone="red" />
      </template>
    </Dialog>
  </section>
</template>

<style scoped>
.felt {
  position: relative;
  isolation: isolate;
  height: 100%;
  overflow: hidden;
}
.table-box {
  position: absolute;
  border: 0.14rem solid var(--color-ink);
  background-image: radial-gradient(color-mix(in srgb, var(--color-ink) 10%, transparent) 30%, transparent 32%);
  background-size: 0.5rem 0.5rem;
  animation: rise 520ms var(--ease-out) both;
}
.lab {
  position: absolute;
  left: 0.5rem;
  top: -0.55rem;
  padding: 0 0.4rem;
  background: var(--color-paper);
}
.rd {
  position: absolute;
  right: 0.5rem;
  top: -0.55rem;
  padding: 0 0.4rem;
  background: var(--color-paper);
  color: var(--color-ink-2);
}
.cards {
  position: absolute;
  inset: 0;
  isolation: isolate;
}
.sprite {
  position: absolute;
  left: 0;
  top: 0;
}
.sprite svg {
  display: block;
  width: 100%;
  height: 100%;
  overflow: visible;
}
.sprite[data-face='1'] .back,
.sprite[data-face='0'] .face {
  display: none;
}
.sprite.mine {
  cursor: grab;
  touch-action: none;
}
.sprite.dim .face {
  filter: brightness(0.82) saturate(0.5);
}
@media (hover: hover) and (pointer: fine) {
  .sprite.mine {
    transition: translate 160ms var(--ease-out);
  }
  .sprite.mine:hover {
    translate: 0 -7%;
  }
}
/* 亮過的牌：一圈黃框 */
.sprite.exp[data-face='1']::before {
  content: '';
  position: absolute;
  inset: -2%;
  border: 0.16rem solid var(--color-yellow);
  border-radius: 10%;
  pointer-events: none;
}
.sprite.sel::after {
  content: '';
  position: absolute;
  inset: -3% -4%;
  border: 0.18rem solid var(--color-red);
  border-radius: 10%;
  box-shadow: 0 0.35rem 0.9rem rgb(255 74 28 / 0.28);
  pointer-events: none;
  animation: sel-in 260ms var(--ease-back) both;
}
@keyframes sel-in {
  from {
    opacity: 0;
    transform: scale(1.12);
  }
}
.who {
  position: absolute;
  z-index: 2;
  pointer-events: none;
  transition: transform 300ms var(--ease-back);
}
.who.active {
  transform: translateY(-0.25rem);
}
.who :deep(svg) {
  width: 100%;
  height: 100%;
}
.tag {
  position: absolute;
  z-index: 2;
  display: flex;
  flex-direction: column;
  line-height: 1.2;
  white-space: nowrap;
  pointer-events: none;
}
.tag.me {
  translate: 0 -1.55rem;
}
.al-center {
  transform: translateX(-50%);
  align-items: center;
}
.al-right {
  transform: translateX(-100%);
  align-items: flex-end;
}
.nm {
  position: relative;
  padding: 0 0.25rem;
  font-size: 0.95rem;
}
.hl {
  position: absolute;
  inset: 0.15rem -0.1rem 0.05rem;
  z-index: -1;
  background: var(--color-yellow);
  transform: scaleX(0);
  transform-origin: left;
  transition: transform 300ms var(--ease-out);
}
.tag.active .hl {
  transform: none;
}
.tg {
  font-size: 0.5rem;
  color: var(--color-ink-2);
}
.pts {
  font-size: 0.85rem;
}
.pts small {
  margin: 0 0.15rem;
  font-family: var(--font-sans, inherit);
  font-size: 0.6rem;
  color: var(--color-ink-2);
}
.ptsr {
  display: flex;
  flex-direction: column;
  align-items: inherit;
}
.ptsr.row {
  flex-direction: row;
  align-items: baseline;
  gap: 0.4rem;
}
.pts.cum {
  font-size: 0.72rem;
}
.ttag {
  position: absolute;
  z-index: 700;
  padding: 0.05rem 0.3rem;
  border-radius: 0.3rem;
  background: var(--color-paper);
  box-shadow: 0 0 0 1px var(--color-ink);
  font-size: 0.62rem;
  line-height: 1.3;
  white-space: nowrap;
  pointer-events: none;
  transform: translate(-50%, -50%);
}
.ttag.bad {
  color: var(--color-red);
}
.ttag.good {
  color: var(--color-blue);
}
.ttag-enter-active {
  transition: opacity 0.25s ease 0.35s;
}
.ttag-leave-active {
  transition: opacity 0.15s ease;
}
.ttag-enter-from,
.ttag-leave-to {
  opacity: 0;
}
.until {
  margin-top: 0.5rem;
  font-size: 0.8rem;
}
.pts.neg {
  color: var(--color-red);
}
.pts.pos {
  color: var(--color-blue);
}
.exp-tag {
  margin-top: 0.1rem;
  padding: 0 0.3rem;
  background: var(--color-yellow);
  color: var(--on-yellow, var(--color-ink));
  font-size: 0.6rem;
  font-weight: 900;
}
.banner {
  position: absolute;
  z-index: 760;
  translate: -50% 0;
  padding: 0.25rem 0.8rem;
  border: 0.14rem solid var(--color-ink);
  background: var(--color-yellow);
  color: var(--on-yellow, var(--color-ink));
  box-shadow: 0.25rem 0.25rem 0 var(--color-ink);
  font-size: 1.05rem;
  text-align: center;
  white-space: pre-line;
  pointer-events: none;
}
.banner-enter-active {
  transition:
    opacity 180ms var(--ease-out),
    transform 320ms var(--ease-back);
}
.banner-leave-active {
  transition:
    opacity 200ms ease-in,
    transform 200ms ease-in;
}
.banner-enter-from {
  opacity: 0;
  transform: scale(0.7);
}
.banner-leave-to {
  opacity: 0;
  transform: translateY(0.5rem);
}
.status {
  position: absolute;
  left: 0;
  right: 0;
  z-index: 0;
  translate: 0 -100%;
  text-align: center;
  font-size: 1.05rem;
  font-weight: 900;
  line-height: 1.6;
  color: var(--color-ink-3);
  pointer-events: none;
}
.status.mine {
  color: var(--color-ink);
}
.status.warn {
  color: var(--color-red);
}
.actions {
  position: absolute;
  right: 1rem;
  bottom: 0.7rem;
  display: flex;
  width: 8.4rem;
  flex-direction: column;
  gap: 0.45rem;
  z-index: 700;
}
.peek-b-enter-active {
  transition:
    opacity 180ms var(--ease-out),
    transform 260ms var(--ease-back);
}
.peek-b-leave-active {
  transition:
    opacity 140ms ease-in,
    transform 140ms ease-in;
}
.peek-b-enter-from,
.peek-b-leave-to {
  opacity: 0;
  transform: translateY(0.5rem) scale(0.92);
}
.status.peek {
  color: var(--color-ink);
}
.actions.over {
  width: auto;
  flex-direction: row;
  align-items: flex-end;
  gap: 0.6rem;
}
.score {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.88rem;
  line-height: 1.4;
  font-variant-numeric: tabular-nums;
}
.score th {
  padding: 0 0.5rem 0.2rem;
  border-bottom: 0.14rem solid var(--color-ink);
  font-size: 0.6rem;
  font-weight: 900;
  letter-spacing: 0.15em;
  color: var(--color-ink-2);
  text-align: center;
}
.score td {
  padding: 0.1rem 0.5rem;
  border-bottom: 0.07rem solid var(--color-ink);
  text-align: center;
}
.score th:first-child,
.score td:first-child {
  text-align: left;
}
.score .winner td {
  background: rgb(255 194 26 / 0.3);
}
.who-in {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  white-space: nowrap;
}
.mini {
  display: block;
  width: 1.5rem;
  height: 1.5rem;
}
.mini :deep(svg) {
  width: 100%;
  height: 100%;
}
.cov {
  display: flex;
  min-height: 1.9rem;
  align-items: center;
  justify-content: center;
}
.cov-card {
  width: 1.3rem;
  flex: none;
}
.cov-card + .cov-card {
  margin-left: -0.75rem;
}
.none {
  font-size: 0.7rem;
  color: var(--color-ink-3);
}
.num {
  font-size: 1rem;
}
.red {
  color: var(--color-red);
}
.how {
  padding-top: 0.5rem;
  font-size: 0.72rem;
  line-height: 1.55;
  color: var(--color-ink-2);
}
.lifetime {
  padding-top: 0.2rem;
  font-size: 0.8rem;
}
</style>

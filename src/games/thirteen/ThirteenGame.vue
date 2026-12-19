<script setup lang="ts">
// 十三隻：你在下面，三位電腦在左、上、右。大家同時把 13 張分成三墩（頭 3、中 5、尾 5），擺好一起翻開比。
// 點手牌選起來（可以一次選好幾張），再點桌上要放的那一墩；點已經放好的牌拿回手上（選著一張手牌時點它＝交換）。
// 兩墩放滿時剩下的牌自動放進最後一墩。倒水（頭 > 中、中 > 尾）不能按「確定」。有特殊牌型時多一顆「報到」。
// 翻開：四個人的三墩排成菱形，一墩一墩比（每個人那一墩旁邊跳出 ± 分），再來報到、打槍、全壘打，最後總分。
// 每張牌都是獨立的精靈（沿用大老二的 CardStage）。還沒做連線。
import { computed, onBeforeUnmount, onMounted, reactive, ref, shallowRef } from 'vue'
import { playSound } from '@/core/audio'
import { useGrace } from '@/core/grace'
import { afterReveal } from '@/core/launch'
import { opponentById, pickOpponents } from '@/core/opponents'
import { recordBest, recordResult, stats } from '@/core/settings'
import { myLook } from '@/core/profile'
import { S } from '@/data/strings'
import { TURN_SECONDS } from '@/data/timer'
import { asCardLevel } from '@/engine/common/difficulty'
import { nextInt, nextRandom, seedRng, type RngState } from '@/engine/common/rng'
import { arrangeThirteen, greedyRows, specialRows } from '@/engine/thirteen/ai'
import {
  applyArrange,
  dealThirteen,
  evalHand,
  placesOf,
  RANK_LABELS,
  rankOf,
  ROW_SIZES,
  rowsProblem,
  scoreThirteen,
  sortHand,
  specialOf,
  suitOf,
  type Card,
  type Play,
  type Rows,
  type ThirteenOptions,
  type ThirteenScore,
  type ThirteenState,
} from '@/engine/thirteen/rules'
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
import { gainAt, slotAt, thirteenLayout, thirteenPoses, type ThirteenLayout } from './layout'

const props = defineProps<{ game: GameDef; options: Record<string, string | boolean>; resume?: unknown }>()
const emit = defineEmits<{ exit: []; save: [data: unknown] }>()

interface Saved {
  state: ThirteenState
  placed: Rows
  opponents: number[]
  seed: number
  rng: number
}
const saved = (props.resume ?? null) as Saved | null
const rules = props.options

const T = S.thirteen
const ME = 0
const ALL: Card[] = Array.from({ length: 52 }, (_, i) => i)
const timed = rules.timer !== false
const difficulty = asCardLevel(rules.difficulty)
const opts: Partial<ThirteenOptions> = {
  special: rules.special !== false,
  bonus: rules.bonus !== false,
  shoot: rules.shoot !== false,
  homerun: rules.homerun !== false,
  wheel: rules.wheel === 'second' ? 'second' : 'low',
}

let seed = saved ? saved.seed : (Date.now() >>> 0) % 2147483647
let rng: RngState = saved ? saved.rng : seedRng(seed + 7)
const opponents = reactive(saved ? saved.opponents.map(opponentById) : pickOpponents(3, Date.now(), difficulty === 'high'))
const names = [S.common.you, ...opponents.map((o) => o.name)]
const looks = [myLook(), ...opponents.map((o) => o.look)]
const tossInfo = (p: number) => (p === ME ? myTossInfo() : tossInfoOf(opponents[p - 1]))

const state = shallowRef<ThirteenState>(saved ? saved.state : dealThirteen(seed, opts))
const emptyRows = (): Rows => [[], [], []]
/** 你擺到格子裡的牌 */
const placed = ref<Rows>(saved ? (saved.placed.map((r) => r.slice()) as Rows) : emptyRows())
const selected = ref<Card[]>([])
const phase = ref<'deal' | 'arrange' | 'reveal' | 'over'>(saved ? 'arrange' : 'deal')
const gathered = ref(!saved)
const message = ref('')
const banner = ref('')
const menuOpen = ref(false)
const resultOpen = ref(false)
const moods = reactive<Mood[]>(['idle', 'idle', 'idle', 'idle'])
/** 翻開時：每個人的三墩（翻開前 null）、翻成正面了沒、正在比第幾墩 */
const shownRows = shallowRef<(Rows | null)[] | null>(null)
const opened = ref(false)
const focus = ref(-1)
/** 翻開時每個人每一墩旁邊跳出來的分數（[人][墩]，還沒播到 null） */
const gains = ref<(number | null)[][]>([0, 1, 2, 3].map(() => [null, null, null]))
/** 每個人的總分（最後才亮出來） */
const totalsShown = ref(false)
const score = shallowRef<ThirteenScore | null>(null)
const grace = useGrace(props.options, state, () => phase.value === 'arrange' && !state.value.plays[ME])
const acted = ref(!!saved)

const timers = new Set<number>()
function later(fn: () => void, ms: number) {
  const id = window.setTimeout(() => {
    timers.delete(id)
    if (menuOpen.value) later(fn, 250)
    else fn()
  }, ms)
  timers.add(id)
}

// ── 版面與動畫 ──
const stageEl = ref<HTMLElement>()
const L = shallowRef<ThirteenLayout>(thirteenLayout(844, 390))
const ch = computed(() => (L.value.cw * 108) / 78)
const stage = new CardStage()
let lastLand = 0
stage.onLand = () => {
  const now = performance.now()
  if (now - lastLand > 45) playSound(phase.value === 'deal' ? 'deal' : 'card')
  lastLand = now
}
/** 手上還沒放的牌（你的）；別人的手牌在翻開前都蓋著留在座位上 */
const inHand = computed(() => {
  const used = new Set(placed.value.flat())
  return state.value.hands[ME].filter((c) => !used.has(c))
})
function sync(fly: Card[] = [], o: { stagger?: number; dur?: number; arc?: number; order?: (c: Card) => number; z?: number } = {}, instant = false) {
  const showing = shownRows.value
  const hands = state.value.hands.map((h, p) => (showing?.[p] ? [] : p === ME ? inHand.value : h))
  const poses = thirteenPoses(L.value, { hands, selected: selected.value, placed: showing ? emptyRows() : placed.value, gathered: gathered.value, shown: showing, opened: opened.value, focus: focus.value })
  for (const c of ALL) {
    const pose = poses.get(c)
    if (!pose) continue
    const fi = fly.indexOf(c)
    if (fi >= 0) {
      const k = o.order ? o.order(c) : fi
      const v = Math.random()
      const st = o.stagger ?? 0
      stage.move(c, pose, { delay: k * st + v * st * 0.4, dur: (o.dur ?? 380) * (0.88 + v * 0.3), arc: (o.arc ?? L.value.cw * 0.5) * (0.65 + Math.random() * 0.7), flightZ: (o.z ?? 600) + k, land: true, instant })
    } else stage.move(c, pose, { dur: 240, instant })
  }
}
let observer: ResizeObserver | undefined
onMounted(() => {
  const el = stageEl.value!
  const measure = () => {
    L.value = thirteenLayout(el.clientWidth, el.clientHeight)
    sync([], {}, true)
  }
  measure()
  observer = new ResizeObserver(measure)
  observer.observe(el)
  if (saved) startArrange()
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
  gathered.value = false
  const order = new Map<Card, number>()
  state.value.hands.forEach((h, seat) => h.forEach((c, k) => order.set(c, k * 4 + seat)))
  sync(ALL, { stagger: 22, dur: 320, arc: 16, order: (c) => order.get(c) ?? 0 })
  later(startArrange, 52 * 22 + 420)
}
/** 開始擺牌：電腦各自想一下就擺好（只看自己的牌） */
function startArrange() {
  phase.value = 'arrange'
  for (let p = 1; p < 4; p++) if (!state.value.plays[p]) scheduleCpu(p, 2200 + Math.random() * 6500)
}
function scheduleCpu(p: number, ms: number) {
  moods[p] = 'think'
  const at = state.value.hands
  later(() => {
    if (state.value.hands !== at || state.value.plays[p] || phase.value !== 'arrange') return
    let r: RngState
    ;[, r] = nextRandom(rng + p * 101)
    const { play } = arrangeThirteen(state.value.hands[p], difficulty, state.value.opts, r)
    ;[, rng] = nextRandom(rng)
    commit(p, play)
    moods[p] = play.special ? 'smug' : 'idle'
    playSound('tap')
  }, ms)
}
function commit(p: number, play: Play) {
  const r = applyArrange(state.value, p, play)
  if (!r.ok) {
    if (p === ME) {
      message.value = T.errors[r.error]
      playSound('error')
    }
    return false
  }
  state.value = r.state
  if (r.state.over) later(reveal, p === ME ? 500 : 700)
  return true
}
/** 你的擺法交出去：剩下還沒擺好的電腦加快一點 */
function submitMine(play: Play) {
  if (!commit(ME, play)) return
  acted.value = true
  selected.value = []
  message.value = ''
  playSound('card')
  for (let p = 1; p < 4; p++)
    if (!state.value.plays[p]) {
      timers.forEach((t) => window.clearTimeout(t))
      timers.clear()
      for (let q = 1; q < 4; q++) if (!state.value.plays[q]) scheduleCpu(q, 500 + Math.random() * 900)
      break
    }
}

const plays = computed(() => state.value.plays)
const cpuLeft = computed(() => [1, 2, 3].filter((p) => !plays.value[p]).length)

/** 翻開比牌 */
function reveal() {
  phase.value = 'reveal'
  message.value = ''
  moods.fill('idle')
  const ps = state.value.plays as Play[]
  const sc = scoreThirteen(ps, state.value.opts)
  score.value = sc
  // 先蓋著飛到各自的位置，再一起翻開
  shownRows.value = ps.map((x) => x.rows)
  opened.value = false
  placed.value = emptyRows()
  const order = new Map<Card, number>()
  ps.forEach((x, p) => x.rows.flat().forEach((c, i) => order.set(c, p * 13 + i)))
  sync(ALL, { stagger: 12, dur: 420, arc: L.value.cw * 0.3, order: (c) => order.get(c) ?? 0 })
  let t = 52 * 12 + 520
  later(() => {
    opened.value = true
    playSound('flip')
    sync(ALL, { stagger: 8, dur: 360, arc: 0, order: (c) => order.get(c) ?? 0 })
  }, t)
  t += 52 * 8 + 500
  // 一墩一墩比（報到的人不比墩）
  for (let k = 0; k < 3; k++) {
    later(() => {
      focus.value = k
      banner.value = T.compare(T.rowNames[k])
      gains.value = gains.value.map((g, p) => g.map((v, j) => (j === k ? (ps[p].special ? null : sc.rowGain[k][p]) : v)))
      playSound('cardPick')
      sync()
    }, t)
    t += 1150
  }
  later(() => {
    focus.value = -1
    banner.value = ''
    sync()
  }, t)
  t += 200
  const steps: { text: string; good: number[]; bad: number[]; sound: 'reveal' | 'boom' | 'win' }[] = []
  ps.forEach((x, p) => x.special && steps.push({ text: T.special(names[p], T.specialNames[x.special]), good: [p], bad: [], sound: 'reveal' }))
  for (const pr of sc.pairs)
    if (pr.shot) {
      const [w, l] = pr.shot > 0 ? [pr.a, pr.b] : [pr.b, pr.a]
      if (sc.homerun !== w) steps.push({ text: T.shot(names[w], names[l]), good: [w], bad: [l], sound: 'boom' })
    }
  if (sc.homerun >= 0)
    steps.push({ text: T.homerun(names[sc.homerun]), good: [sc.homerun], bad: [0, 1, 2, 3].filter((p) => p !== sc.homerun), sound: 'boom' })
  for (const st of steps) {
    later(() => {
      banner.value = st.text
      playSound(st.sound)
      st.good.forEach((p) => flash(p, 'smug', 1100))
      st.bad.forEach((p) => flash(p, 'shock', 1100))
    }, t)
    t += 1250
  }
  later(() => {
    banner.value = ''
    totalsShown.value = true
    playSound('collect')
  }, t)
  later(finish, t + 1100)
}

function flash(p: number, mood: Mood, ms: number) {
  moods[p] = mood
  later(() => moods[p] === mood && phase.value === 'reveal' && (moods[p] = 'idle'), ms)
}

const places = computed(() => (score.value ? placesOf(score.value.totals) : [1, 1, 1, 1]))
function finish() {
  phase.value = 'over'
  banner.value = ''
  const sc = score.value!
  const pl = places.value
  for (let p = 0; p < 4; p++) moods[p] = pl[p] === 1 ? 'happy' : pl[p] === 4 ? 'sad' : 'idle'
  const mineTotal = sc.totals[ME]
  stats.thirteen.rounds++
  if (pl[ME] === 1) stats.thirteen.wins++
  recordBest('thirteen', difficulty, mineTotal)
  recordResult('thirteen', difficulty, pl[ME] === 1 ? 'w' : 'l', pl[ME] === 1 ? Math.min(1, 0.5 + mineTotal / 40) : (4 - pl[ME]) / 3, pl[ME])
  playSound(pl[ME] === 1 ? 'win' : 'lose')
  later(() => (resultOpen.value = true), 700)
}

function newRound() {
  timers.forEach((t) => window.clearTimeout(t))
  timers.clear()
  menuOpen.value = false
  resultOpen.value = false
  selected.value = []
  placed.value = emptyRows()
  message.value = ''
  banner.value = ''
  moods.fill('idle')
  shownRows.value = null
  opened.value = false
  focus.value = -1
  gains.value = [0, 1, 2, 3].map(() => [null, null, null])
  totalsShown.value = false
  score.value = null
  phase.value = 'deal'
  gathered.value = true
  sync(ALL, { stagger: 7, dur: 360, arc: 0 })
  later(() => {
    let k: number
    ;[k, rng] = nextInt(rng, 2147483646)
    seed = k + 1
    state.value = dealThirteen(seed, opts)
    acted.value = false
    deal()
  }, 52 * 7 + 480)
}

// ── 擺牌 ──
const arranging = computed(() => phase.value === 'arrange' && !state.value.plays[ME])
const rowOf = (c: Card) => placed.value.findIndex((r) => r.includes(c))
const full = computed(() => placed.value.every((r, k) => r.length === ROW_SIZES[k]))
const foul = computed(() => (full.value ? rowsProblem(placed.value, state.value.opts) : null))
/** 每一墩放滿時的牌型名稱 */
const rowLabels = computed(() => placed.value.map((r, k) => (r.length === ROW_SIZES[k] ? T.handNames[evalHand(r, state.value.opts.wheel).type] : '')))
const special = computed(() => (state.value.opts.special ? specialOf(state.value.hands[ME]) : null))

function setPlaced(rows: Rows) {
  placed.value = rows.map((r) => sortHand(r)) as Rows
  acted.value = true
}
/** 兩墩放滿時，剩下的牌剛好放得進最後一墩：自動放進去 */
function autoFill() {
  const rows = placed.value
  const open = [0, 1, 2].filter((k) => rows[k].length < ROW_SIZES[k])
  if (open.length !== 1) return
  const k = open[0]
  const rest = inHand.value
  if (rest.length && rows[k].length + rest.length === ROW_SIZES[k]) {
    const next = rows.map((r) => r.slice()) as Rows
    next[k] = [...next[k], ...rest]
    setPlaced(next)
    message.value = T.autoFilled
  }
}
function tapCard(c: Card) {
  if (!arranging.value || !state.value.hands[ME].includes(c)) return
  const k = rowOf(c)
  if (k >= 0) return tapPlaced(c, k)
  const sel = selected.value
  selected.value = sel.includes(c) ? sel.filter((x) => x !== c) : [...sel, c]
  message.value = ''
  playSound('cardPick')
  sync()
}
/** 點已經放好的牌：沒選手牌＝拿回手上；選著手牌＝放到這一墩（滿了而且只選一張＝交換） */
function tapPlaced(c: Card, k: number) {
  if (selected.value.length) {
    const row = placed.value[k]
    if (row.length + selected.value.length > ROW_SIZES[k] && selected.value.length === 1) {
      const next = placed.value.map((r) => r.slice()) as Rows
      next[k] = [...row.filter((x) => x !== c), selected.value[0]]
      setPlaced(next)
      selected.value = []
      message.value = ''
      playSound('card')
      sync()
      return
    }
    return tapRow(k)
  }
  const next = placed.value.map((r) => r.filter((x) => x !== c)) as Rows
  setPlaced(next)
  message.value = ''
  playSound('cardPick')
  sync()
}
function tapRow(k: number) {
  if (!arranging.value) return
  const sel = selected.value
  if (!sel.length) return
  if (placed.value[k].length + sel.length > ROW_SIZES[k]) {
    message.value = T.slotFull
    playSound('error')
    return
  }
  const next = placed.value.map((r) => r.slice()) as Rows
  next[k] = [...next[k], ...sel]
  setPlaced(next)
  selected.value = []
  message.value = ''
  playSound('card')
  autoFill()
  sync()
}
function clearRows() {
  if (!arranging.value) return
  setPlaced(emptyRows())
  selected.value = []
  message.value = ''
  playSound('collect')
  sync()
}
function confirm() {
  if (!arranging.value || !full.value) return
  if (foul.value) {
    message.value = T.errors[foul.value]
    playSound('error')
    return
  }
  submitMine({ rows: placed.value.map((r) => r.slice()) as Rows, special: null })
  sync()
}
function declare() {
  if (!arranging.value || !special.value) return
  const rows = specialRows(state.value.hands[ME], state.value.opts)
  setPlaced(rows)
  submitMine({ rows, special: special.value })
  sync()
}
function onTimeout() {
  if (!arranging.value) return
  if (full.value && !foul.value) return confirm()
  if (special.value) return declare()
  const rows = greedyRows(state.value.hands[ME], state.value.opts)
  setPlaced(rows)
  submitMine({ rows, special: null })
  message.value = T.timedOut
  sync()
}

const status = computed(() => {
  if (phase.value !== 'arrange') return ''
  if (arranging.value && foul.value && foul.value !== 'count') return T.foul[foul.value]
  if (message.value) return message.value
  if (!arranging.value) return T.waiting(cpuLeft.value)
  return T.arranging
})
const warn = computed(() => phase.value === 'arrange' && (!!foul.value || Object.values(T.errors).includes(message.value) || message.value === T.slotFull))

const canSave = computed(() => phase.value === 'arrange' && !state.value.plays[ME] && acted.value)
function snapshot(): Saved | null {
  if (!canSave.value) return null
  // 電腦擺好的也一起存（下次接著玩時不用重想）
  return { state: state.value, placed: placed.value, opponents: opponents.map((o) => o.id), seed, rng }
}
function saveAndExit() {
  const data = snapshot()
  if (data) emit('save', data)
}
defineExpose({ pause: () => phase.value !== 'over' && !resultOpen.value && (menuOpen.value = true), snapshot })

const rankText = (c: Card) => RANK_LABELS[rankOf(c)]
/** 結算表：照名次排 */
const order = computed(() => [0, 1, 2, 3].sort((a, b) => places.value[a] - places.value[b]))
const anySpecial = computed(() => state.value.plays.some((x) => x?.special))
/** 結算表每一欄：頭中尾（跟三家比完的墩分）、報到、打槍（加倍多出來的）、總分 */
function breakdown(p: number) {
  const sc = score.value
  if (!sc) return { rows: [0, 0, 0], special: 0, extra: 0, total: 0 }
  const rows = [0, 1, 2].map((k) => sc.rowGain[k][p])
  const special = sc.pairs.filter((x) => x.special && (x.a === p || x.b === p)).reduce((s, x) => s + (x.a === p ? x.total : -x.total), 0)
  const total = sc.totals[p]
  return { rows, special, extra: total - rows[0] - rows[1] - rows[2] - special, total }
}
const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0')
/** 每一墩格子的位置（墩名在左、牌型在右） */
const slotRects = computed(() =>
  [0, 1, 2].map((k) => {
    const a = slotAt(L.value, k, 0)
    const n = ROW_SIZES[k]
    const w = L.value.step * (n - 1) + L.value.cw * L.value.rs
    return { x: a.x - (L.value.cw * L.value.rs) / 2, y: L.value.rows[k].y, w, h: ch.value * L.value.rs, band: L.value.rows[k] }
  }),
)
</script>

<template>
  <section ref="stageEl" class="felt">
    <TurnGlow side="bottom" :me="true" :on="arranging" />
    <TurnTimer v-if="timed" side="bottom" :active="arranging && !grace" :paused="menuOpen || resultOpen" :seconds="TURN_SECONDS.thirteen" :turn-key="state.hands" @timeout="onTimeout" />

    <div class="table-box" :style="{ left: `${L.box.x}px`, top: `${L.box.y}px`, width: `${L.box.w}px`, height: `${L.box.h}px` }">
      <span class="t-label lab">TABLE</span>
    </div>

    <!-- 擺牌：三墩格子（整排都能點） -->
    <template v-if="phase === 'arrange' || phase === 'deal'">
      <div v-for="(r, k) in slotRects" :key="k" class="band" :class="{ live: arranging && selected.length }" :style="{ left: `${r.band.x}px`, top: `${r.band.y}px`, width: `${r.band.w}px`, height: `${r.band.h}px`, zIndex: 0 }" @click="tapRow(k)">
        <span class="rname t-black" :style="{ right: `${r.band.x + r.band.w - r.x + L.cw * 0.18}px`, top: `${r.h * 0.2}px` }">{{ T.rowNames[k] }}</span>
        <span v-if="rowLabels[k]" class="rtype t-black" :class="{ bad: foul && ((foul === 'headOverMid' && k < 2) || (foul === 'midOverTail' && k > 0)) }" :style="{ left: `${r.x + r.w - r.band.x + L.cw * 0.18}px`, top: `${r.h * 0.2}px` }">{{ rowLabels[k] }}</span>
      </div>
      <div v-for="(r, k) in slotRects" :key="`s${k}`" class="slots" :style="{ left: `${r.x}px`, top: `${r.y}px` }">
        <span v-for="i in ROW_SIZES[k]" :key="i" class="slot" :style="{ left: `${(i - 1) * L.step}px`, width: `${L.cw * L.rs}px`, height: `${r.h}px` }" />
      </div>
    </template>

    <!-- 翻開：每個人每一墩旁邊的分數、最後的總分 -->
    <template v-if="shownRows">
      <template v-for="p in 4" :key="p">
        <template v-for="k in 3" :key="k">
          <Transition name="pop">
            <span v-if="gains[p - 1][k - 1] !== null" class="gain t-slab" :class="{ up: gains[p - 1][k - 1]! > 0, down: gains[p - 1][k - 1]! < 0, left: gainAt(L, p - 1, k - 1).left }" :style="{ left: `${gainAt(L, p - 1, k - 1).x}px`, top: `${gainAt(L, p - 1, k - 1).y}px` }">{{ signed(gains[p - 1][k - 1]!) }}</span>
          </Transition>
        </template>
        <span v-if="plays[p - 1]?.special" class="decl t-black" :style="{ left: `${L.blocks[p - 1].x}px`, top: `${L.blocks[p - 1].y + L.blockH / 2}px` }">{{ T.specialNames[plays[p - 1]!.special!] }}</span>
        <Transition name="pop">
          <span v-if="totalsShown && score" class="total t-slab" :class="{ up: score.totals[p - 1] > 0, down: score.totals[p - 1] < 0 }" :style="{ left: `${L.blocks[p - 1].x}px`, top: `${L.blocks[p - 1].y}px` }">{{ signed(score.totals[p - 1]) }}</span>
        </Transition>
      </template>
    </template>

    <Transition name="pop">
      <p v-if="banner" :key="banner" class="banner t-black" :style="{ left: `${L.box.x + L.box.w / 2}px`, top: `${L.box.y + (L.H - 6 - L.box.y) / 2}px` }">{{ banner }}</p>
    </Transition>

    <!-- 座位上的人 -->
    <template v-for="(seat, p) in L.seats" :key="p">
      <div class="who" :class="{ active: phase === 'arrange' && !plays[p] }" :style="{ left: `${seat.kid.x - seat.kid.w / 2}px`, top: `${seat.kid.y - seat.kid.w}px`, width: `${seat.kid.w}px`, height: `${seat.kid.w}px` }">
        <TossTarget v-slot="{ mood }" :seat="`c${p}`" :from="p === ME ? undefined : 'c0'" :info="tossInfo(p)"><Avatar :look="looks[p]" :mood="mood ?? moods[p]" :flip="p === 1" :talk="p !== ME" /></TossTarget>
      </div>
      <div v-if="p !== ME" class="tag" :class="[`al-${seat.label.align}`]" :style="{ left: `${seat.label.x}px`, top: `${seat.label.y}px` }">
        <span class="nm t-black">{{ names[p] }}</span>
        <span class="t-label tg">{{ opponents[p - 1].tag }}</span>
      </div>
      <Transition name="pop">
        <span v-if="phase === 'arrange' && plays[p] && p !== ME" class="ready t-black" :style="{ left: `${seat.stamp.x}px`, top: `${seat.stamp.y}px` }">{{ T.ready }}</span>
      </Transition>
    </template>

    <div class="cards">
      <div
        v-for="c in ALL"
        :key="c"
        :ref="(el) => stage.attach(c, el as HTMLElement | null)"
        class="sprite"
        :class="{ mine: arranging && state.hands[ME].includes(c), sel: selected.includes(c) }"
        :style="{ width: `${L.cw}px`, height: `${ch}px`, marginLeft: `${-L.cw / 2}px`, marginTop: `${-ch / 2}px` }"
        @click="tapCard(c)"
      >
        <svg class="face" viewBox="-2 -2 78 108" aria-hidden="true"><CardArt :rank="rankText(c)" :suit="suitOf(c)" /></svg>
        <svg class="back" viewBox="-2 -2 78 108" aria-hidden="true"><CardArt back /></svg>
      </div>
    </div>

    <p v-if="status" class="status" :class="{ mine: arranging && !warn, warn }" :style="{ top: `${L.box.y + L.box.h - 2}px` }">{{ status }}</p>

    <div class="corner"><IconBtn icon="menu" :label="S.common.menu" @click="menuOpen = true" /></div>
    <div class="actions">
      <template v-if="phase === 'arrange' || phase === 'deal'">
        <Transition name="callin">
          <Btn v-if="special && arranging" class="callbtn" tone="yellow" block @click="declare">{{ T.declare(T.specialNames[special]) }}</Btn>
        </Transition>
        <Btn size="sm" block :disabled="!arranging || !placed.some((r) => r.length)" @click="clearRows">{{ T.clear }}</Btn>
        <Btn class="rise" tone="red" block :disabled="!arranging || !full || !!foul" @click="confirm">{{ T.confirm }}</Btn>
      </template>
      <template v-else-if="phase === 'over'">
        <Btn class="rise" size="sm" icon="exit" block @click="emit('exit')">{{ S.common.quit }}</Btn>
        <Btn class="rise" size="sm" icon="again" block style="--i: 1" @click="newRound">{{ S.common.again }}</Btn>
        <Btn class="rise" tone="ink" arrow block style="--i: 2" @click="resultOpen = true">{{ S.common.showResult }}</Btn>
      </template>
    </div>

    <CursorGlow />
    <GameMenu :open="menuOpen" :game="game" :options="props.options" :can-save="canSave" @close="menuOpen = false" @restart="newRound" @exit="emit('exit')" @save-exit="saveAndExit" />

    <Dialog flip :open="resultOpen" :title="T.resultTitle(places[ME])" :label="T.resultLabel" tone="red" wide @close="resultOpen = false">
      <table class="score">
        <thead>
          <tr>
            <th>{{ T.colPlace }}</th>
            <th>{{ T.colPlayer }}</th>
            <th v-for="(h, k) in T.colRows" :key="k">{{ h }}</th>
            <th v-if="anySpecial">{{ T.colSpecial }}</th>
            <th>{{ T.colDouble }}</th>
            <th>{{ T.colTotal }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(p, i) in order" :key="p" class="rise" :class="{ winner: places[p] === 1 }" :style="{ '--i': i + 2 }">
            <td class="num t-slab" :class="{ red: places[p] === 1 }">{{ places[p] }}</td>
            <td>
              <span class="who-in">
                <span class="mini"><Avatar :look="looks[p]" :mood="places[p] === 1 ? 'happy' : places[p] === 4 ? 'sad' : 'idle'" /></span>
                <span class="t-black">{{ names[p] }}</span>
              </span>
            </td>
            <td v-for="k in 3" :key="k" class="num t-slab sm">{{ plays[p]?.special ? '－' : signed(breakdown(p).rows[k - 1]) }}</td>
            <td v-if="anySpecial" class="num t-slab sm">{{ signed(breakdown(p).special) }}</td>
            <td class="num t-slab sm">{{ signed(breakdown(p).extra) }}</td>
            <td class="num t-slab" :class="{ red: breakdown(p).total > 0 }">{{ signed(breakdown(p).total) }}</td>
          </tr>
        </tbody>
      </table>
      <p class="how">{{ T.how }}</p>
      <p class="lifetime t-black">{{ T.record(stats.thirteen.rounds, stats.thirteen.wins, stats.thirteen.bestBy[difficulty] ?? 0) }}</p>
      <template #actions>
        <Btn icon="exit" size="sm" @click="emit('exit')">{{ S.common.quit }}</Btn>
        <Btn size="sm" icon="check" @click="resultOpen = false">{{ S.common.viewBoard }}</Btn>
        <Btn tone="red" icon="again" @click="newRound">{{ S.common.again }}</Btn>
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
/* 一墩的點擊範圍：整排 */
.band {
  position: absolute;
}
.band.live {
  cursor: pointer;
}
@media (hover: hover) and (pointer: fine) {
  .band.live:hover {
    background: color-mix(in srgb, var(--color-yellow) 22%, transparent);
  }
}
.rname,
.rtype {
  position: absolute;
  white-space: nowrap;
  font-size: 0.78rem;
  line-height: 1.2;
  pointer-events: none;
}
.rname {
  color: var(--color-ink-2);
}
.rtype {
  color: var(--color-blue);
}
.rtype.bad {
  color: var(--color-red);
}
.slots {
  position: absolute;
  z-index: 0;
  pointer-events: none;
}
.slot {
  position: absolute;
  top: 0;
  border: 0.1rem dashed color-mix(in srgb, var(--color-ink) 35%, transparent);
  border-radius: 8%;
  background: color-mix(in srgb, var(--color-card) 50%, transparent);
}
.gain {
  position: absolute;
  z-index: 800;
  translate: 0 -50%;
  font-size: 0.95rem;
  line-height: 1;
  color: var(--color-ink-3);
  pointer-events: none;
}
.gain.left {
  translate: -100% -50%;
}
.gain.up {
  color: var(--color-blue);
}
.gain.down {
  color: var(--color-red);
}
.decl {
  position: absolute;
  z-index: 800;
  translate: -50% 10%;
  padding: 0 0.4rem;
  background: var(--color-yellow);
  border: 0.12rem solid var(--color-ink);
  font-size: 0.75rem;
  color: var(--on-yellow);
  white-space: nowrap;
  pointer-events: none;
}
.total {
  position: absolute;
  z-index: 900;
  translate: -50% -50%;
  padding: 0.1rem 0.5rem;
  border: 0.14rem solid var(--color-ink);
  background: var(--color-card);
  box-shadow: 0.18rem 0.18rem 0 var(--color-ink);
  font-size: 1.5rem;
  line-height: 1.1;
  color: var(--color-ink-2);
  pointer-events: none;
}
.total.up {
  color: var(--color-blue);
}
.total.down {
  color: var(--color-red);
}
.ready {
  position: absolute;
  z-index: 750;
  translate: -50% -50%;
  rotate: -8deg;
  padding: 0 0.4rem;
  border: 0.14rem solid var(--color-blue);
  color: var(--color-blue);
  background: var(--color-paper);
  font-size: 0.8rem;
  white-space: nowrap;
  pointer-events: none;
}
.banner {
  position: absolute;
  z-index: 950;
  translate: -50% -50%;
  padding: 0.15rem 0.7rem;
  border: 0.14rem solid var(--color-ink);
  background: var(--color-yellow);
  box-shadow: 0.2rem 0.2rem 0 var(--color-ink);
  font-size: 1rem;
  white-space: nowrap;
  pointer-events: none;
  color: var(--on-yellow);
}
.pop-enter-active {
  transition:
    opacity 180ms var(--ease-out),
    scale 320ms var(--ease-back);
}
.pop-leave-active {
  transition: opacity 160ms ease-in;
}
.pop-enter-from {
  opacity: 0;
  scale: 0.6;
}
.pop-leave-to {
  opacity: 0;
}
.cards {
  position: absolute;
  inset: 0;
  isolation: isolate;
  pointer-events: none;
}
.sprite {
  position: absolute;
  left: 0;
  top: 0;
  will-change: transform;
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
  cursor: pointer;
  pointer-events: auto;
}
@media (hover: hover) and (pointer: fine) {
  .sprite.mine {
    transition: translate 160ms var(--ease-out);
  }
  .sprite.mine:hover {
    translate: 0 -7%;
  }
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
.al-center {
  transform: translateX(-50%);
  align-items: center;
}
.al-right {
  transform: translateX(-100%);
  align-items: flex-end;
}
.nm {
  padding: 0 0.25rem;
  font-size: 0.95rem;
}
.tg {
  font-size: 0.5rem;
  color: var(--color-ink-2);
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
.callin-enter-active {
  transition:
    opacity 200ms var(--ease-out),
    translate 300ms var(--ease-back);
}
.callin-leave-active {
  transition:
    opacity 150ms ease-in,
    translate 150ms ease-in;
}
.callin-enter-from {
  opacity: 0;
  translate: 0 0.8rem;
}
.callin-leave-to {
  opacity: 0;
  translate: 0 0.5rem;
}
.score {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.88rem;
  line-height: 1.4;
  font-variant-numeric: tabular-nums;
}
.score th {
  padding: 0 0.35rem 0.2rem;
  border-bottom: 0.14rem solid var(--color-ink);
  font-size: 0.6rem;
  font-weight: 900;
  letter-spacing: 0.1em;
  color: var(--color-ink-2);
  text-align: center;
  white-space: nowrap;
}
.score td {
  padding: 0.15rem 0.35rem;
  border-bottom: 0.07rem solid var(--color-ink);
  text-align: center;
}
.score th:nth-child(2),
.score td:nth-child(2) {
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
.num {
  font-size: 1rem;
}
.num.sm {
  font-size: 0.82rem;
  color: var(--color-ink-2);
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

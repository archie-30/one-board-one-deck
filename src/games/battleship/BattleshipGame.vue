<script setup lang="ts">
// 海戰棋對局：猜拳 → 擺船 → 輪流開火。
// 擺船：中間是自己的海域，船先隨機擺好；點一艘選起來、再點一次轉向，點海面把它搬過去（點的那一格當船頭）。
// 開火：右邊那片是對方的海域，點一格出現準星，再點一次（或按「開火」）才打。
// 版面：最左邊一欄上面是對手、下面是你；中間兩片海域（左邊自己的、右邊對方的，正在用的那片大一點）；右邊狀態和按鈕。
// 只有單人對電腦（不連線、不同機雙打、不看電腦玩、沒有 3D、不能悔棋：悔了就等於偷看過結果）。
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { playSound } from '@/core/audio'
import { useGrace } from '@/core/grace'
import { opponentById, pickOpponents } from '@/core/opponents'
import { myLook } from '@/core/profile'
import { recordResult, stats } from '@/core/settings'
import { myTossInfo, tossInfoOf } from '@/core/toss'
import { S } from '@/data/strings'
import { TURN_SECONDS } from '@/data/timer'
import { chooseBattleshipAction } from '@/engine/battleship/ai'
import { applyBattleship, canPlace, createBattleship, fleetProblem, other, randomFleet, setupFor, shipAt, type BattleshipState, type Ship, type Side } from '@/engine/battleship/rules'
import { asLevel, extraThink } from '@/engine/common/difficulty'
import { seedRng, type RngState } from '@/engine/common/rng'
import type { GameDef } from '@/games/types'
import Avatar from '@/ui/art/Avatar.vue'
import type { Mood } from '@/ui/art/look'
import Btn from '@/ui/Btn.vue'
import Dialog from '@/ui/Dialog.vue'
import GameMenu from '@/ui/GameMenu.vue'
import IconBtn from '@/ui/IconBtn.vue'
import RpsDuel from '@/ui/RpsDuel.vue'
import TossTarget from '@/ui/toss/TossTarget.vue'
import TurnGlow from '@/ui/TurnGlow.vue'
import TurnTimer from '@/ui/TurnTimer.vue'
import BattleshipGrid, { type ShipKind } from './BattleshipGrid.vue'

const props = defineProps<{ game: GameDef; options: Record<string, string | boolean>; resume?: unknown }>()
const emit = defineEmits<{ exit: []; save: [data: unknown] }>()
const T = S.battleship
const record = stats.battleship
const rules = props.options
const timed = rules.timer !== false
const level = asLevel(rules.difficulty)
/** 規則設定「船不能碰在一起」打開＝不能緊貼 */
const touch = rules.apart !== true
const setup = setupFor(level)
const meName = S.common.you

interface Saved {
  state: BattleshipState
  human: Side
  opponent: number
  rng: number
}
const saved = (props.resume ?? null) as Saved | null

let rng: RngState = saved ? saved.rng : seedRng(Date.now())
function freshFleet(): Ship[] {
  let ships: Ship[]
  ;[ships, rng] = randomFleet(setup.size, setup.fleet, touch, rng)
  return ships
}
const human = ref<Side>(saved ? saved.human : 0)
const opSide = computed<Side>(() => other(human.value))
const state = shallowRef<BattleshipState>(saved ? saved.state : createBattleship(setup.size, setup.fleet, [[], []], touch))
const grace = useGrace(props.options, state, () => state.value.turn === human.value)
const opponent = ref(saved ? opponentById(saved.opponent) : pickOpponents(1)[0])
const phase = ref<'rps' | 'placing' | 'playing' | 'over'>(saved ? 'playing' : 'rps')
const menuOpen = ref(false)
const resultOpen = ref(false)
const thinking = ref(false)
const moods = ref<[Mood, Mood]>(['idle', 'idle'])
/** 狀態列下面那一行：上一發的結果 */
const note = ref('')
const message = ref('')

const timers = new Set<number>()
const later = (fn: () => void, ms: number) => {
  const id = window.setTimeout(() => {
    timers.delete(id)
    if (menuOpen.value) later(fn, 250)
    else fn()
  }, ms)
  timers.add(id)
}
onBeforeUnmount(() => timers.forEach((t) => window.clearTimeout(t)))

// ── 擺船 ──
const fleet = ref<Ship[]>(saved ? saved.state.ships[saved.human] : freshFleet())
const picked = ref(-1)
const hovered = ref<number | null>(null)
/** 把第 i 艘船的船頭放到 cell（超出海域就往回推，剛好貼著邊） */
function movedTo(i: number, cell: number, vert = fleet.value[i].vert): Ship {
  const n = setup.size
  const len = fleet.value[i].len
  let r = Math.floor(cell / n)
  let c = cell % n
  if (vert) r = Math.min(r, n - len)
  else c = Math.min(c, n - len)
  return { len, vert, at: r * n + c }
}
const ghost = computed(() => {
  if (phase.value !== 'placing' || picked.value < 0 || hovered.value === null) return null
  if (shipAt(setup.size, fleet.value, hovered.value) === picked.value) return null
  const ship = movedTo(picked.value, hovered.value)
  return { ship, kind: kinds[picked.value], ok: canPlace(setup.size, fleet.value, ship, touch, picked.value) }
})
const fleetOk = computed(() => fleetProblem(setup.size, setup.fleet, fleet.value, touch) === null)
function setShip(i: number, ship: Ship) {
  const next = fleet.value.slice()
  next[i] = ship
  fleet.value = next
}
function placePick(cell: number) {
  if (phase.value !== 'placing') return
  const hit = shipAt(setup.size, fleet.value, cell)
  if (hit >= 0 && hit === picked.value) return rotate()
  if (hit >= 0) {
    picked.value = hit
    message.value = ''
    playSound('stonePick')
    return
  }
  if (picked.value < 0) return
  const ship = movedTo(picked.value, cell)
  if (!canPlace(setup.size, fleet.value, ship, touch, picked.value)) {
    message.value = touch ? T.errors.overlap : T.errors.touch
    playSound('error')
    return
  }
  setShip(picked.value, ship)
  message.value = ''
  playSound('stone')
}
/** 轉向：以船頭為準轉 90 度，放不下就沿著船身往回找一個放得下的位置 */
function rotate() {
  const i = picked.value
  if (phase.value !== 'placing' || i < 0) return
  const s = fleet.value[i]
  const n = setup.size
  const vert = !s.vert
  const r0 = Math.floor(s.at / n)
  const c0 = s.at % n
  for (let k = 0; k < s.len; k++) {
    const at = vert ? Math.max(0, r0 - k) * n + c0 : r0 * n + Math.max(0, c0 - k)
    const ship = movedTo(i, at, vert)
    if (canPlace(n, fleet.value, ship, touch, i)) {
      setShip(i, ship)
      message.value = ''
      playSound('stonePick')
      return
    }
  }
  message.value = T.cantTurn
  playSound('error')
}
/** 隨機擺放：船一艘艘滑到新的位置 */
const shuffling = ref(false)
let shuffleTimer = 0
function shuffleFleet() {
  if (phase.value !== 'placing') return
  shuffling.value = true
  window.clearTimeout(shuffleTimer)
  shuffleTimer = window.setTimeout(() => (shuffling.value = false), 640 + setup.fleet.length * 70)
  fleet.value = freshFleet()
  picked.value = -1
  message.value = ''
  playSound('shuffle')
}

// ── 流程 ──
function startAfterRps(playerWins: boolean) {
  human.value = playerWins ? 0 : 1
  picked.value = -1
  phase.value = 'placing'
}
function startBattle() {
  if (phase.value !== 'placing' || !fleetOk.value) return
  const ships: [Ship[], Ship[]] = [[], []]
  ships[human.value] = fleet.value.map((s) => ({ ...s }))
  ships[opSide.value] = freshFleet()
  state.value = createBattleship(setup.size, setup.fleet, ships, touch)
  picked.value = -1
  hovered.value = null
  message.value = ''
  note.value = ''
  phase.value = 'playing'
  playSound('reveal')
  if (state.value.turn !== human.value) scheduleCpu(900)
}
function restart() {
  timers.forEach((t) => window.clearTimeout(t))
  timers.clear()
  menuOpen.value = false
  resultOpen.value = false
  opponent.value = pickOpponents(1)[0]
  state.value = createBattleship(setup.size, setup.fleet, [[], []], touch)
  fleet.value = freshFleet()
  message.value = ''
  note.value = ''
  thinking.value = false
  aim.value = -1
  moods.value = ['idle', 'idle']
  acted.value = false
  phase.value = 'rps'
}

function setMood(who: 0 | 1, m: Mood) {
  const next: [Mood, Mood] = [...moods.value]
  next[who] = m
  moods.value = next
}
function flash(who: 0 | 1, mood: Mood) {
  setMood(who, mood)
  later(() => {
    if (moods.value[who] === mood && phase.value === 'playing') setMood(who, 'idle')
  }, 1300)
}

/** 每艘船的種類（畫圖用，跟 shipName 同一個順序） */
const kinds: ShipKind[] = setup.fleet.length === 4 ? ['carrier', 'battleship', 'cruiser', 'destroyer'] : ['carrier', 'battleship', 'cruiser', 'sub', 'destroyer']
const shipName = (i: number) => T.ships[setup.fleet.length === 4 ? 'small' : 'classic'][i] ?? ''
/** 開一發（who：0 = 左邊的你、1 = 右邊的電腦） */
function commit(cell: number, who: 0 | 1) {
  if (who === 0) acted.value = true
  const r = applyBattleship(state.value, { type: 'fire', cell })
  if (!r.ok) {
    message.value = T.errors[r.reason] ?? ''
    playSound('error')
    return
  }
  state.value = r.state
  message.value = ''
  aim.value = -1
  const last = r.state.last!
  const foe = who === 0 ? 1 : 0
  playSound('whoosh')
  later(() => playSound(last.hit ? 'boom' : 'splash'), 160)
  if (last.sunk >= 0) {
    note.value = who === 0 ? T.youSunk(shipName(last.sunk)) : T.cpuSunk(opponent.value.name, shipName(last.sunk))
    flash(who, 'happy')
    flash(foe, 'sad')
  } else if (last.hit) {
    note.value = who === 0 ? T.youHit : T.cpuHit(opponent.value.name)
    flash(who, 'smug')
    flash(foe, 'shock')
  } else note.value = who === 0 ? T.youMiss : T.cpuMiss(opponent.value.name)
  if (r.state.status !== 'playing') return finish()
  if (r.state.turn !== human.value) scheduleCpu(900)
}

function scheduleCpu(wait = 0) {
  thinking.value = true
  later(() => setMood(1, 'think'), wait)
  later(
    () => {
      let a
      ;[a, rng] = chooseBattleshipAction(state.value, opSide.value, level, rng)
      thinking.value = false
      setMood(1, 'idle')
      if (a.type === 'fire') commit(a.cell, 1)
    },
    wait + 500 + extraThink(level) * 0.3 + Math.random() * 500,
  )
}

/** 時間到：這一發跳過，換對方 */
function onTimeout() {
  if (!myTurn.value) return
  acted.value = true
  aim.value = -1
  const r = applyBattleship(state.value, { type: 'timeout' })
  if (!r.ok) return
  state.value = r.state
  playSound('error')
  message.value = S.common.timedOut
  scheduleCpu(300)
}

function finish(wait = 1100) {
  phase.value = 'over'
  thinking.value = false
  const won = state.value.winner === human.value
  if (won) record.wins++
  else record.losses++
  // 表現：贏的話看命中率；輸的話看打中了對方幾格
  const mine = state.value.shots[human.value]
  const hits = mine.filter((m) => m === 2).length
  const shots = mine.filter((m) => m).length
  const total = setup.fleet.reduce((t, n) => t + n, 0)
  const perf = won ? 0.3 + 0.7 * Math.min(1, (hits / Math.max(1, shots)) * 1.6) : (hits / total) * 0.8
  recordResult('battleship', level, won ? 'w' : 'l', perf)
  moods.value = won ? ['happy', 'sad'] : ['sad', 'happy']
  later(() => {
    playSound(won ? 'win' : 'lose')
    resultOpen.value = true
  }, wait)
}

// ── 你的操作 ──
const myTurn = computed(() => phase.value === 'playing' && !thinking.value && state.value.turn === human.value)
const aim = ref(-1)
watch(state, () => (resignArmed.value = false))
function firePick(cell: number) {
  if (!myTurn.value) return
  if (state.value.shots[human.value][cell]) {
    message.value = T.errors.fired
    return
  }
  message.value = ''
  if (aim.value === cell) return fire()
  aim.value = cell
  playSound('stonePick')
}
function fire() {
  if (!myTurn.value || aim.value < 0) return
  commit(aim.value, 0)
}

// 認輸並結算：要按兩次
const resignArmed = ref(false)
let resignTimer = 0
function resign() {
  if (phase.value !== 'playing') return
  if (!resignArmed.value) {
    resignArmed.value = true
    window.clearTimeout(resignTimer)
    resignTimer = window.setTimeout(() => (resignArmed.value = false), 2500)
    return
  }
  resignArmed.value = false
  window.clearTimeout(resignTimer)
  timers.forEach((t) => window.clearTimeout(t))
  timers.clear()
  thinking.value = false
  acted.value = true
  const r = applyBattleship(state.value, { type: 'resign', side: human.value })
  if (r.ok) state.value = r.state
  finish(260)
}

// ── 畫面要的資料 ──
const status = computed(() => {
  if (message.value) return message.value
  if (phase.value === 'over') return resultTitle.value
  if (phase.value === 'placing') return T.placeTurn
  if (phase.value !== 'playing') return ''
  return state.value.turn === human.value ? T.yourTurn : T.cpuTurn(opponent.value.name)
})
const won = computed(() => state.value.winner === human.value)
const resultTitle = computed(() => (won.value ? T.win : T.lose(opponent.value.name)))
/** 對方海域上看得到的船：打沉的（結束後全部亮出來） */
const foeShips = computed(() => {
  const all = state.value.ships[opSide.value]
  if (phase.value === 'over') return { ships: all, kinds, dead: state.value.sunk[human.value] }
  const sunk = state.value.sunk[human.value]
  return { ships: sunk.map((i) => all[i]), kinds: sunk.map((i) => kinds[i]), dead: sunk.map((_, k) => k) }
})
const lastOn = (side: Side) => (state.value.last && state.value.last.side === side && state.value.last.cell >= 0 ? state.value.last.cell : null)
/** 對方船隊的狀況（右邊那一排小船：打沉的打叉） */
const foeFleet = computed(() => {
  const sunk = new Set(phase.value === 'playing' || phase.value === 'over' ? state.value.sunk[human.value] : [])
  return setup.fleet.map((len, i) => ({ len, dead: sunk.has(i) }))
})
const myFleetLeft = computed(() => (phase.value === 'playing' || phase.value === 'over' ? setup.fleet.length - state.value.sunk[opSide.value].length : setup.fleet.length))
/** 擺船（含猜拳）時自己的海域放大，開打後對方的放大 */
const placing = computed(() => phase.value === 'placing' || phase.value === 'rps')

// ── 保存進度並退出 ──
const acted = ref(!!saved)
const canSave = computed(() => phase.value === 'playing' && acted.value)
function snapshot(): Saved | null {
  if (!canSave.value) return null
  return { state: state.value, human: human.value, opponent: opponent.value.id, rng }
}
function saveAndExit() {
  const data = snapshot()
  if (data) emit('save', data)
}
defineExpose({ pause: () => (phase.value === 'playing' || phase.value === 'placing') && !resultOpen.value && (menuOpen.value = true), snapshot })
if (saved && state.value.turn !== human.value) scheduleCpu()
</script>

<template>
  <section class="gm">
    <TurnGlow side="left" me :on="phase === 'playing' && state.turn === human" />
    <TurnGlow side="right" :on="phase === 'playing' && state.turn !== human" />
    <TurnTimer v-if="timed" :side="state.turn === human ? 'left' : 'right'" :active="phase === 'playing' && !(grace && state.turn === human)" :paused="menuOpen" :seconds="TURN_SECONDS.board" :turn-key="state" @timeout="onTimeout" />
    <div class="corner"><IconBtn icon="menu" :label="S.common.menu" @click="menuOpen = true" /></div>

    <!-- 最左邊一欄：上面對手、下面你 -->
    <aside class="side people">
      <div class="seat">
        <div class="who rise" style="--i: 1" :class="{ active: phase === 'playing' && state.turn !== human }">
          <span class="av"><TossTarget v-slot="{ mood }" seat="p1" from="p0" :info="tossInfoOf(opponent)"><Avatar :look="opponent.look" :mood="mood ?? moods[1]" flip talk /></TossTarget></span>
        </div>
        <p class="nm t-black"><span class="hl" :class="{ on: phase === 'playing' && state.turn !== human }" />{{ opponent.name }}</p>
        <p class="t-label tg">{{ opponent.tag }}</p>
      </div>
      <div class="seat">
        <div class="who rise" :class="{ active: phase === 'playing' && state.turn === human }">
          <span class="av"><TossTarget v-slot="{ mood }" seat="p0" :info="myTossInfo(meName)"><Avatar :look="myLook()" :mood="mood ?? moods[0]" /></TossTarget></span>
        </div>
        <p class="nm t-black"><span class="hl" :class="{ on: phase === 'playing' && state.turn === human }" />{{ meName }}</p>
      </div>
    </aside>

    <!-- 中間兩片海域：左邊自己的、右邊對方的 -->
    <div class="seas" :class="placing ? 'mine-on' : 'foe-on'">
      <div class="pane mine">
        <p class="cap t-black">{{ placing ? T.mySea : T.myFleet(myFleetLeft) }}</p>
        <div class="board">
          <BattleshipGrid
            v-if="placing"
            :size="setup.size"
            :ships="fleet"
            :kinds="kinds"
            :picked="picked"
            :ghost="ghost"
            :shuffling="shuffling"
            :interactive="phase === 'placing'"
            @pick="placePick"
            @hover="(c) => (hovered = c)"
          />
          <BattleshipGrid v-else :size="setup.size" :ships="state.ships[human]" :kinds="kinds" :dead="state.sunk[opSide]" :marks="state.shots[opSide]" :last="lastOn(opSide)" />
        </div>
      </div>
      <div class="pane foe">
        <p class="cap t-black">{{ T.foeSea }}</p>
        <div class="board">
          <BattleshipGrid
            :size="setup.size"
            :ships="foeShips.ships"
            :kinds="foeShips.kinds"
            :dead="foeShips.dead"
            :marks="placing ? [] : state.shots[human]"
            :aim="myTurn ? aim : null"
            :last="placing ? null : lastOn(human)"
            :interactive="myTurn"
            @pick="firePick"
          />
        </div>
      </div>
    </div>

    <aside class="side right">
      <p class="t-label tg">{{ T.foeFleet }}</p>
      <div class="fleet" :aria-label="T.foeFleet">
        <span v-for="(s, i) in foeFleet" :key="i" class="boat" :class="{ dead: s.dead }">
          <i v-for="k in s.len" :key="k" />
        </span>
      </div>
      <div class="status-box">
        <p class="status" :class="{ mine: (myTurn || phase === 'placing') && !message, warn: !!message }">{{ status }}</p>
        <p v-if="note && phase !== 'placing'" :key="note + state.plies" class="note">{{ note }}</p>
        <p v-if="phase === 'placing' && !message" class="note">{{ picked >= 0 ? T.placeMove : T.placeHint }}</p>
      </div>
      <div class="act">
        <template v-if="phase === 'over'">
          <Btn tone="ink" icon="again" block @click="restart">{{ S.common.again }}</Btn>
          <div class="end2 mt-[0.8rem] grid grid-cols-2 gap-x-[0.4rem] gap-y-[0.7rem]">
            <Btn size="sm" block @click="resultOpen = true">{{ S.common.showResult }}</Btn>
            <Btn size="sm" block @click="emit('exit')">{{ S.common.quit }}</Btn>
          </div>
        </template>
        <template v-else-if="placing">
          <Btn tone="red" icon="check" block :disabled="phase !== 'placing' || !fleetOk" @click="startBattle">{{ T.go }}</Btn>
          <div class="pair2">
            <Btn size="sm" block :disabled="phase !== 'placing' || picked < 0" @click="rotate">{{ T.turn }}</Btn>
            <Btn size="sm" block :disabled="phase !== 'placing'" @click="shuffleFleet">{{ T.shuffle }}</Btn>
          </div>
        </template>
        <template v-else>
          <Btn tone="red" icon="check" block :disabled="!myTurn || aim < 0" @click="fire">{{ T.fire }}</Btn>
          <div class="pair2 one">
            <Btn size="sm" block :tone="resignArmed ? 'yellow' : 'plain'" @click="resign">{{ resignArmed ? T.resignAgain : T.resign }}</Btn>
          </div>
        </template>
      </div>
    </aside>

    <RpsDuel :open="phase === 'rps' && !menuOpen" :opponent="opponent" :lead="T.rpsLead" :seconds="timed ? TURN_SECONDS.rps : 0" @done="startAfterRps" @back="emit('exit')" />
    <GameMenu :open="menuOpen" :game="game" :options="props.options" :can-save="canSave" @close="menuOpen = false" @restart="restart" @exit="emit('exit')" @save-exit="saveAndExit" />

    <Dialog flip :open="resultOpen" :title="resultTitle" :label="T.resultLabel" tone="blue" @close="resultOpen = false">
      <p class="text-[0.95rem]">{{ state.status === 'resigned' ? T.endReason.resigned : won ? T.endReason.win : T.endReason.lose }}</p>
      <p class="t-label pt-[0.4rem] text-ink-2">{{ T.record(record.wins, record.losses) }}</p>
      <template #actions>
        <Btn size="sm" icon="exit" @click="emit('exit')">{{ S.common.quit }}</Btn>
        <Btn size="sm" icon="check" @click="resultOpen = false">{{ S.common.viewBoard }}</Btn>
        <Btn tone="red" icon="again" @click="restart">{{ S.common.again }}</Btn>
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
  gap: 0.9rem;
  padding: 0.6rem 0.9rem;
}
/* 中間兩片海域：正在用的那片大一點（寬度平順過渡），正方形照可用的高度縮 */
.seas {
  display: flex;
  min-width: 0;
  flex: 1;
  align-items: center;
  justify-content: center;
  gap: 0.9rem;
  container-type: size;
  animation: rise 520ms var(--ease-out) both;
}
.pane {
  display: flex;
  min-width: 0;
  flex: 0 0 calc(56% - 0.45rem);
  flex-direction: column;
  align-items: center;
  transition:
    flex-basis 460ms var(--ease-out),
    opacity 300ms;
}
.mine-on .foe,
.foe-on .mine {
  flex-basis: calc(44% - 0.45rem);
}
.mine-on .foe {
  opacity: 0.55;
}
.cap {
  margin-bottom: 0.25rem;
  font-size: 0.8rem;
  line-height: 1.2;
  white-space: nowrap;
  color: var(--color-ink-2);
  transition: color 300ms;
}
.mine-on .mine .cap,
.foe-on .foe .cap {
  color: var(--color-ink);
}
.board {
  width: min(100%, 100cqh - 1.4rem);
  aspect-ratio: 1;
}
.side {
  display: flex;
  min-width: 0;
  flex: 1;
  flex-direction: column;
  align-items: center;
}
/* 最左邊一欄：上面留給左上角的選單按鈕 */
.side.people {
  min-width: 5rem;
  flex: 0 0 auto;
  justify-content: space-between;
  padding: 3.3rem 0 0.4rem;
}
.seat {
  display: flex;
  flex-direction: column;
  align-items: center;
}
.side.right {
  min-width: 9.8rem;
  flex: 0 0 auto;
  padding-top: 0.4rem;
}
.who {
  position: relative;
  width: 3.8rem;
  height: 3.8rem;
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
  margin-top: 0.4rem;
  padding: 0 0.3rem;
  font-size: 0.98rem;
  line-height: 1.3;
  max-width: 6rem;
  text-align: center;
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
/* 右邊：對方的船隊（每艘一排小格，打沉的打叉） */
.fleet {
  display: flex;
  max-width: 9.6rem;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.3rem 0.5rem;
  margin-top: 0.5rem;
}
.boat {
  position: relative;
  display: flex;
  gap: 0.08rem;
  padding: 0.1rem;
  border: 0.1rem solid var(--color-ink);
  border-radius: 0.5rem;
  background: var(--color-paper-2);
  transition:
    opacity 300ms,
    background 300ms;
}
.boat i {
  width: 0.42rem;
  height: 0.42rem;
  border-radius: 50%;
  background: var(--color-blue);
}
.boat.dead {
  background: var(--color-paper);
  opacity: 0.55;
}
.boat.dead i {
  background: var(--color-ink-3);
}
.boat.dead::after {
  content: '';
  position: absolute;
  top: 50%;
  left: -0.15rem;
  right: -0.15rem;
  height: 0.14rem;
  background: var(--color-red);
  transform: rotate(-8deg);
  animation: strike 320ms var(--ease-out) both;
}
@keyframes strike {
  from {
    transform: rotate(-8deg) scaleX(0);
  }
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
.note {
  max-width: 10rem;
  font-size: 0.72rem;
  line-height: 1.35;
  color: var(--color-ink-2);
  animation: rise 360ms var(--ease-out) both;
}
.act {
  width: min(9.6rem, 100%);
  margin-top: 0.4rem;
}
.pair2 {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.4rem;
  margin-top: 0.9rem;
}
.pair2.one {
  grid-template-columns: 1fr;
}
.pair2 :deep(.face),
.end2 :deep(.face) {
  justify-content: center;
  padding: 0 0.2rem;
  font-size: 0.76rem;
  white-space: nowrap;
}
.pair2 :deep(.lb),
.end2 :deep(.lb) {
  flex: none;
}
@media (prefers-reduced-motion: reduce) {
  .pane {
    transition: none;
  }
}
</style>

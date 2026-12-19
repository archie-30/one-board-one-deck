<script setup lang="ts">
// 海戰棋互動教學：4 課（擺船、開火、打中了往旁邊打、順著那一排把船打沉）。8 × 8 的小海域。
// 跟對局一樣：點一格先出現準星，再點一次才開火；擺船是點船選起來、再點一次轉向、點海面搬過去。
import { computed, ref } from 'vue'
import { playSound } from '@/core/audio'
import { online } from '@/core/online'
import { myLook } from '@/core/profile'
import { S } from '@/data/strings'
import { canPlace, shipAt, shipCells, type Mark, type Ship } from '@/engine/battleship/rules'
import Avatar from '@/ui/art/Avatar.vue'
import Btn from '@/ui/Btn.vue'
import GuideNote from '@/ui/GuideNote.vue'
import IconBtn from '@/ui/IconBtn.vue'
import BattleshipGrid from './BattleshipGrid.vue'

const emit = defineEmits<{ exit: []; play: []; rules: [] }>()
const T = S.battleship
const N = 8
const at = (r: number, c: number) => r * N + c

interface Lesson {
  /** 擺船：自己的船（第 0 艘要搬到 target） */
  place?: { ships: Ship[]; target: Ship }
  /** 開火：對方藏起來的船、已經打過的格子、算對的格子 */
  fire?: { ships: Ship[]; shots: [number, Mark][]; goals: number[]; sink?: boolean }
}
const LESSONS: Lesson[] = [
  { place: { ships: [{ len: 3, at: at(1, 1), vert: false }, { len: 2, at: at(6, 1), vert: false }], target: { len: 3, at: at(3, 5), vert: true } } },
  { fire: { ships: [{ len: 3, at: at(4, 2), vert: false }], shots: [], goals: [at(4, 3)] } },
  { fire: { ships: [{ len: 3, at: at(3, 3), vert: true }], shots: [[at(3, 3), 2]], goals: [at(2, 3), at(4, 3), at(3, 2), at(3, 4)] } },
  { fire: { ships: [{ len: 4, at: at(2, 2), vert: false }], shots: [[at(2, 3), 2], [at(2, 4), 2]], goals: [at(2, 2), at(2, 5)], sink: true } },
]

const step = ref(0)
const solved = ref(false)
const misses = ref(0)
const finished = ref(false)
const lesson = computed(() => LESSONS[step.value])
const text = computed(() => T.tutorial[step.value])

// ── 擺船 ──
const fleet = ref<Ship[]>([])
const picked = ref(-1)
// ── 開火 ──
const marks = ref<Mark[]>([])
const aim = ref(-1)
const last = ref<number | null>(null)
const sunk = ref(false)

function build() {
  const l = lesson.value
  solved.value = false
  misses.value = 0
  picked.value = -1
  aim.value = -1
  last.value = null
  sunk.value = false
  fleet.value = l.place ? l.place.ships.map((s) => ({ ...s })) : []
  const m: Mark[] = Array(N * N).fill(0)
  for (const [c, v] of l.fire?.shots ?? []) m[c] = v
  marks.value = m
}
build()

const hints = computed(() => {
  if (solved.value || finished.value) return []
  const l = lesson.value
  if (l.place) return shipCells(N, l.place.target) ?? []
  return (l.fire?.goals ?? []).filter((c) => !marks.value[c])
})

/** 點一下：點船選起來、點選起來的那艘轉 90 度、點海面取消選取 */
function placeTap(cell: number) {
  if (solved.value) return
  const hit = shipAt(N, fleet.value, cell)
  if (hit < 0) return void (picked.value = -1)
  if (hit === picked.value) {
    const s = fleet.value[hit]
    const turned = { ...s, vert: !s.vert }
    if (!canPlace(N, fleet.value, turned, true, hit)) return playSound('error')
    setShip(hit, turned)
    return
  }
  picked.value = hit
  playSound('stonePick')
}
/** 按住拖：按下去那一格對著手指 */
const dragging = ref<{ i: number; k: number; ship: Ship | null } | null>(null)
const ghost = computed(() => {
  const d = dragging.value
  return d && d.ship ? { ship: d.ship, ok: canPlace(N, fleet.value, d.ship, true, d.i) } : null
})
function placeDrag(cell: number | null, from: number) {
  if (solved.value) return
  let d = dragging.value
  if (!d) {
    const i = shipAt(N, fleet.value, from)
    if (i < 0) return
    const s = fleet.value[i]
    d = dragging.value = { i, k: s.vert ? Math.floor(from / N) - Math.floor(s.at / N) : (from % N) - (s.at % N), ship: null }
    picked.value = i
    playSound('stonePick')
  }
  if (cell === null) return void (dragging.value = { ...d, ship: null })
  const s = fleet.value[d.i]
  let r = Math.max(0, Math.floor(cell / N) - (s.vert ? d.k : 0))
  let c = Math.max(0, (cell % N) - (s.vert ? 0 : d.k))
  if (s.vert) r = Math.min(r, N - s.len)
  else c = Math.min(c, N - s.len)
  dragging.value = { ...d, ship: { ...s, at: r * N + c } }
}
function placeDrop(cell: number | null, from: number) {
  placeDrag(cell, from)
  const d = dragging.value
  dragging.value = null
  if (!d || !d.ship || solved.value || d.ship.at === fleet.value[d.i].at) return
  if (!canPlace(N, fleet.value, d.ship, true, d.i)) return playSound('error')
  setShip(d.i, d.ship)
}
function setShip(i: number, s: Ship) {
  const next = fleet.value.slice()
  next[i] = s
  fleet.value = next
  playSound('stone')
  const t = lesson.value.place!.target
  if (i === 0 && s.at === t.at && s.vert === t.vert) {
    solved.value = true
    picked.value = -1
    window.setTimeout(() => playSound('correct'), 300)
  }
}

function firePick(cell: number) {
  if (solved.value || marks.value[cell]) return
  if (aim.value !== cell) {
    aim.value = cell
    playSound('stonePick')
    return
  }
  aim.value = -1
  const f = lesson.value.fire!
  const hit = shipAt(N, f.ships, cell) >= 0
  const m = marks.value.slice()
  m[cell] = hit ? 2 : 1
  marks.value = m
  last.value = cell
  playSound('whoosh')
  window.setTimeout(() => playSound(hit ? 'boom' : 'splash'), 160)
  const good = f.goals.includes(cell)
  if (!good) misses.value++
  if (f.sink) {
    // 最後一課：要把船打沉才過（打到另一頭沒中也沒關係，換一頭就好）
    if (!f.ships.every((s) => shipCells(N, s)!.every((c) => m[c] === 2))) return
    sunk.value = true
  } else if (!good) {
    window.setTimeout(() => {
      const back = marks.value.slice()
      back[cell] = 0
      marks.value = back
      last.value = null
    }, 900)
    return
  }
  solved.value = true
  window.setTimeout(() => playSound('correct'), 500)
}
/** 對方海域上看得到的船：打沉了才亮出來 */
const shown = computed(() => (sunk.value ? lesson.value.fire!.ships : []))

function next() {
  if (step.value + 1 >= LESSONS.length) {
    finished.value = true
    return
  }
  step.value++
  build()
}
</script>

<template>
  <section class="gt">
    <div class="corner"><IconBtn icon="back" :label="S.common.back" @click="emit('exit')" /></div>
    <aside class="side">
      <span class="kid"><Avatar :look="myLook()" :mood="finished || solved ? 'happy' : misses ? 'shock' : 'think'" /></span>
    </aside>
    <div class="board-wrap">
      <div class="board-box">
        <BattleshipGrid v-if="lesson.place" :key="`p${step}`" :size="N" :ships="fleet" :picked="picked" :lifted="ghost ? dragging!.i : -1" :ghost="ghost" :hints="hints" :interactive="!solved && !finished" drag @tap="placeTap" @drag="placeDrag" @drop="placeDrop" />
        <BattleshipGrid v-else :key="`f${step}`" :size="N" :ships="shown" :dead="shown.map((_, i) => i)" :marks="marks" :aim="aim >= 0 ? aim : null" :last="last" :hints="hints" :interactive="!solved && !finished" @pick="firePick" />
      </div>
    </div>
    <aside class="guide">
      <GuideNote v-if="!finished" :step="step" :total="LESSONS.length" :text="text.text" :ok="text.ok" :solved="solved" :misses="misses" />
      <div v-else>
        <h2 class="t-black text-[2.4rem] leading-tight"><span class="mask"><span>{{ S.tutorial.finish }}</span></span></h2>
        <p class="text-ink-2">{{ S.tutorial.finishLead }}</p>
      </div>
      <div class="act">
        <template v-if="finished">
          <Btn v-if="!online.room" tone="red" size="lg" arrow block @click="emit('play')">{{ S.tutorial.play }}</Btn>
          <Btn icon="book" size="sm" block @click="emit('rules')">{{ S.tutorial.rules }}</Btn>
          <Btn icon="back" size="sm" block @click="emit('exit')">{{ S.common.back }}</Btn>
        </template>
        <Btn v-else-if="solved" class="rise" tone="red" size="lg" arrow block @click="next">{{ step + 1 >= LESSONS.length ? S.common.done : S.common.next }}</Btn>
      </div>
    </aside>
  </section>
</template>

<style scoped>
.gt {
  position: relative;
  display: flex;
  height: 100%;
  gap: 1.2rem;
  padding: 0.6rem 1.2rem;
}
.side {
  display: flex;
  width: 5rem;
  flex-shrink: 0;
  align-items: flex-end;
  padding-bottom: 1rem;
}
.kid {
  width: 4.2rem;
  height: 4.2rem;
}
.kid :deep(svg) {
  width: 100%;
  height: 100%;
}
.board-wrap {
  display: flex;
  min-width: 0;
  flex: 1;
  align-items: center;
  justify-content: center;
  container-type: size;
  animation: rise 520ms var(--ease-out) both;
}
.board-box {
  width: min(100cqw, 100cqh, 480px);
  aspect-ratio: 1;
}
.board-box :deep(svg) {
  display: block;
  width: 100%;
  height: 100%;
}
.guide {
  display: flex;
  width: 15rem;
  flex-shrink: 0;
  flex-direction: column;
  justify-content: space-between;
  overflow-y: auto;
  padding: 0.8rem 0 0.4rem;
}
.act {
  display: flex;
  width: 10rem;
  flex-direction: column;
  gap: 0.5rem;
  align-self: flex-end;
}
</style>

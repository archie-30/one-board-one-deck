<script setup lang="ts">
// 頭像的「丟道具」入口：包住對局裡的頭像。
//   點一下：丟最近一次選的道具（預設番茄）；一直點就一直丟，不用等上一顆飛完
//   按住 0.3 秒：展開放射狀選單（4 格道具＋查看個人資料）；手不放劃到某格放開＝執行，
//     劃回中央或劃太遠放開＝取消，在中央放開＝選單留著改用點的
//   0.3 秒內移動超過 8px＝普通觸碰（不開選單、也不丟）
// 同機雙打兩邊各自一個，各自記自己的 pointer id，兩人同時按也各管各的。
// from 沒給（自己的頭像）就只登記位置，讓別人丟的道具從這裡飛出去。
// 單人對電腦時，電腦的頭像也會朝玩家丟（v1.1.12，core/cpuToss.ts）：照頭像的表情變化、被丟了回丟。
import { computed, onBeforeUnmount, onMounted, provide, ref } from 'vue'
import { S } from '@/data/strings'
import { TOSS_COOLDOWN_MS, TOSS_HOLD_MS, TOSS_PER_MATCH, TOSS_SLOP_PX, tossItem } from '@/data/tossItems'
import { createTossGate, fanFor, pickSlot, slotAngles, type Fan } from '@/core/tossLogic'
import { type TossInfo, avatarRect, cpuTossLive, hitSeat, netOf, registerHit, registerNetAvatar, sendToss, lastToss, launchToss, registerAvatar, tossAllowed, tossSave, tossSlots } from '@/core/toss'
import { playSound } from '@/core/audio'
import { reducedMotion } from '@/core/motion'
import { createCpuTosser, type CpuTosser } from '@/core/cpuToss'
import { online } from '@/core/online'
import { TOSS_MOOD } from './moodKey'
import type { Mood } from '@/ui/art/look'
import Avatar from '@/ui/art/Avatar.vue'
import Dialog from '@/ui/Dialog.vue'
import RadialMenu from './RadialMenu.vue'
import TossIcon from './TossIcon.vue'


const props = defineProps<{
  /** 這顆頭像的座位代號（同一個畫面裡不重複） */
  seat: string
  /** 丟的人的座位代號；沒給＝這顆頭像不能被丟（只登記位置） */
  from?: string
  /** 查看個人資料用 */
  info?: TossInfo
  /** 暫時不能丟（觀戰、看電腦玩） */
  off?: boolean
  /** 連線對局：這顆頭像是房間裡第幾號座位（絕對座位）；有給才會送給別人看、收別人丟的 */
  net?: number
}>()
const emit = defineEmits<{ toss: [item: string] }>()

const T = S.toss
const root = ref<HTMLElement>()
onMounted(() => {
  registerAvatar(props.seat, root.value ?? null, props.net)
  registerHit(props.seat, (item) => setReact(tossItem(item)!.mood))
  if (props.net !== undefined && root.value) registerNetAvatar(props.net, { el: root.value, hit: (item) => setReact(tossItem(item)!.mood) })
})
onBeforeUnmount(() => {
  registerAvatar(props.seat, null)
  registerHit(props.seat, null)
  tosser?.stop()
  if (props.net !== undefined) registerNetAvatar(props.net, null)
  clearHold()
  window.clearTimeout(reactTimer)
  window.clearTimeout(hintTimer)
})

/** 能丟：有丟的人、沒關掉互動 */
const active = computed(() => !!props.from && !props.off && tossAllowed())
const gate = createTossGate(TOSS_COOLDOWN_MS, TOSS_PER_MATCH)

// ── 命中時的表情（蓋過遊戲給的表情一下） ──
const react = ref<Mood | null>(null)
let reactTimer = 0
function setReact(m: Mood) {
  react.value = m
  window.clearTimeout(reactTimer)
  reactTimer = window.setTimeout(() => (react.value = null), 1800)
}

// ── 電腦丟玩家：只有單人對電腦、這顆是電腦的頭像（連線、觀戰、看電腦玩、同機雙打都不會） ──
const isCpu = computed(() => cpuTossLive.value && !!props.from && !props.off && props.net === undefined && props.info?.cpu !== undefined && !props.info.human)
let tosser: CpuTosser | null = null
function cpu(): CpuTosser | null {
  if (!isCpu.value) return null
  if (!tosser) tosser = createCpuTosser(props.info!.cpu!, cpuThrow)
  return tosser
}
/** 電腦從這顆頭像丟一顆到玩家的頭像 */
function cpuThrow(item: string, tier: number): boolean {
  const from = root.value
  const to = avatarRect(props.from!)
  if (!from?.isConnected || !to || !to.width) return false
  const target = props.from!
  launchToss(item, from.getBoundingClientRect(), to, () => hitSeat(target, item), tier)
  return true
}
// 頭像（插槽裡的 Avatar）表情一變就告訴電腦；被丟中時換的表情不算（那是 react 蓋上去的）
provide(TOSS_MOOD, (m) => {
  if (react.value) return
  cpu()?.mood(m)
})

// ── 冷卻中：頭像輕輕抖一下 ──
const nope = ref(false)
function shake() {
  if (reducedMotion()) return
  nope.value = false
  requestAnimationFrame(() => (nope.value = true))
  window.setTimeout(() => (nope.value = false), 420)
}

/** 從 from 那顆頭像丟到這顆 */
function throwItem(item: string) {
  if (!active.value || !tossItem(item)) return
  if (!gate.use(performance.now())) return shake()
  const to = root.value?.getBoundingClientRect()
  const from = avatarRect(props.from!) ?? to
  if (!to || !from) return
  launchToss(item, from, to, () => setReact(tossItem(item)!.mood))
  cpu()?.hit(item)
  // 連線：丟的人是自己（有座位）、被丟的也有座位，就告訴伺服器
  const fromNet = netOf(props.from!)
  if (props.net !== undefined && fromNet !== undefined && fromNet !== props.net) sendToss(props.net, item)
  emit('toss', item)
}

// ── 選單 ──
const RADIUS = 100
const menu = ref<{ cx: number; cy: number; fan: Fan; angles: number[]; sticky: boolean; closing: boolean } | null>(null)
const hover = ref(-1)
const finger = ref<{ x: number; y: number } | null>(null)
const slots = ref<(string | null)[]>([])
const entries = computed(() => [
  ...slots.value.map((id, i) => (id && active.value ? { id, label: T.items[id] ?? id } : { id: `empty${i}`, label: '', empty: true })),
  { id: 'profile', label: T.profile },
])

function openMenu() {
  const r = root.value?.getBoundingClientRect()
  if (!r) return
  slots.value = tossSlots()
  let cx = r.left + r.width / 2
  let cy = r.top + r.height / 2
  const vw = window.innerWidth
  const vh = window.innerHeight
  const fan = fanFor(cx, cy, vw, vh, RADIUS + 34)
  const angles = slotAngles(fan, entries.value.length)
  // 整組往畫面內挪，格子不超出畫面
  const pad = 30
  let dx = 0
  let dy = 0
  for (const a of angles) {
    const x = cx + Math.cos((a * Math.PI) / 180) * RADIUS
    const y = cy + Math.sin((a * Math.PI) / 180) * RADIUS
    dx = Math.max(dx, pad - x)
    dx = Math.min(dx, vw - pad - x)
    dy = Math.max(dy, pad - y)
    dy = Math.min(dy, vh - pad - y)
  }
  cx += dx
  cy += dy
  hover.value = -1
  menu.value = { cx, cy, fan, angles, sticky: false, closing: false }
  playSound('tick')
}
function closeMenu() {
  if (!menu.value || menu.value.closing) return
  if (reducedMotion()) {
    menu.value = null
    return
  }
  menu.value.closing = true
  window.setTimeout(() => (menu.value = null), 170)
}
function choose(i: number) {
  const e = entries.value[i]
  if (!e || e.empty) return
  closeMenu()
  if (e.id === 'profile') {
    profileOpen.value = true
    return
  }
  tossSave.last = e.id
  throwItem(e.id)
}

// ── 手勢 ──
let pid = -1
let sx = 0
let sy = 0
let moved = false
let holdTimer = 0
const clearHold = () => window.clearTimeout(holdTimer)

function onDown(e: PointerEvent) {
  if (!props.from || pid !== -1 || (e.pointerType === 'mouse' && e.button !== 0)) return
  if (menu.value) return
  pid = e.pointerId
  sx = e.clientX
  sy = e.clientY
  moved = false
  try {
    root.value?.setPointerCapture(e.pointerId)
  } catch {
    // 拿不到也沒關係
  }
  clearHold()
  holdTimer = window.setTimeout(() => {
    if (pid === -1 || moved) return
    openMenu()
  }, TOSS_HOLD_MS)
}
function onMove(e: PointerEvent) {
  if (e.pointerId !== pid) return
  if (!menu.value) {
    if (Math.hypot(e.clientX - sx, e.clientY - sy) > TOSS_SLOP_PX) {
      moved = true
      clearHold()
    }
    return
  }
  if (menu.value.sticky || menu.value.closing) return
  finger.value = { x: e.clientX, y: e.clientY }
  const p = pickSlot(e.clientX - menu.value.cx, e.clientY - menu.value.cy, menu.value.angles, menu.value.fan, 26, RADIUS + 70)
  const next = typeof p === 'number' && !entries.value[p].empty ? p : -1
  if (next !== hover.value) {
    hover.value = next
    if (next >= 0) playSound('tick')
  }
}
function onUp(e: PointerEvent) {
  if (e.pointerId !== pid) return
  pid = -1
  clearHold()
  const m = menu.value
  if (!m) {
    // 點一下：丟上次的道具（冷卻中只抖一下）
    if (!moved && active.value) throwItem(lastToss())
    return
  }
  if (m.sticky || m.closing) return
  finger.value = null
  const p = pickSlot(e.clientX - m.cx, e.clientY - m.cy, m.angles, m.fan, 26, RADIUS + 70)
  // 放開在某一格上＝選那一格；其他地方（包括中央）放開＝選單收起來（v1.1.2 使用者要的）
  if (typeof p === 'number' && !entries.value[p].empty) choose(p)
  else closeMenu()
}
function onCancel(e: PointerEvent) {
  if (e.pointerId !== pid) return
  pid = -1
  clearHold()
  if (menu.value && !menu.value.sticky) closeMenu()
}

// ── 第一次對局：提示「長按頭像有更多」（只顯示一次） ──
const hint = ref(false)
let hintTimer = 0
onMounted(() => {
  if (!active.value || tossSave.hinted) return
  hintTimer = window.setTimeout(() => {
    if (!active.value || tossSave.hinted) return
    tossSave.hinted = true
    hint.value = true
    hintTimer = window.setTimeout(() => (hint.value = false), 5000)
  }, 1600)
})

// ── 查看個人資料 ──
const profileOpen = ref(false)
/** 連線的真人：等級、稱號、戰績照房間裡的最新資料（他進房時送的） */
const card = computed(() => {
  const i = props.info
  if (!i?.human) return null
  const p = i.pid ? online.room?.players.find((x) => x.id === i.pid) : undefined
  const titles = p?.titles ? p.titles.map((id) => S.profile.titles[id]?.name).filter(Boolean) : i.titles
  return { level: p?.level ?? i.level, titles: titles ?? [], rec: p?.rec ?? i.rec }
})
const badge = computed(() => lastToss())
</script>

<template>
  <span
    ref="root"
    class="toss-tg"
    :class="{ live: !!from, nope }"
    @pointerdown="onDown"
    @pointermove="onMove"
    @pointerup="onUp"
    @pointercancel="onCancel"
    @contextmenu.prevent
  >
    <slot :mood="react" />
    <span v-if="active" class="badge" aria-hidden="true"><TossIcon :id="badge" /></span>
    <Transition name="hint"><span v-if="hint" class="hint">{{ T.hint }}</span></Transition>
  </span>
  <RadialMenu
    v-if="menu"
    :cx="menu.cx"
    :cy="menu.cy"
    :angles="menu.angles"
    :radius="RADIUS"
    :entries="entries"
    :hover="hover"
    :finger="finger"
    :closing="menu.closing"
    :still="reducedMotion()"
    @pick="choose"
    @dismiss="closeMenu"
  />
  <Teleport to="body">
  <Dialog v-if="info" :open="profileOpen" :title="T.card" close-x @close="profileOpen = false">
    <div class="pf">
      <span class="pav"><Avatar :look="info.look" /></span>
      <div>
        <p class="t-black pn">{{ info.name }}</p>
        <template v-if="info.human">
          <p v-if="card?.level" class="t-label">{{ T.level(card.level) }}</p>
          <p class="pt">{{ card?.titles.length ? card.titles.join('・') : T.noTitle }}</p>
          <p v-if="card?.rec" class="pt"><span class="t-label">{{ S.online.pRecord }}</span>　{{ S.online.pRecordLine(card.rec[0], card.rec[1]) }}</p>
        </template>
        <template v-else>
          <p class="t-label">{{ T.cpu }}</p>
          <p v-if="info.tag" class="pt">{{ T.style }}：{{ info.tag }}</p>
        </template>
      </div>
    </div>
  </Dialog>
  </Teleport>
</template>

<style scoped>
.toss-tg {
  position: relative;
  display: block;
  width: 100%;
  height: 100%;
}
.toss-tg.live {
  /* 3D 棋盤時兩旁的欄是 pointer-events: none（手指穿過去轉棋盤），頭像要自己接得到 */
  pointer-events: auto;
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
  -webkit-touch-callout: none;
  cursor: pointer;
}
.nope {
  animation: toss-nope 0.4s ease-out;
}
@keyframes toss-nope {
  20% {
    transform: translateX(-3px) rotate(-3deg);
  }
  45% {
    transform: translateX(3px) rotate(2deg);
  }
  70% {
    transform: translateX(-2px);
  }
}
.badge {
  position: absolute;
  right: -0.25rem;
  top: -0.25rem;
  width: 1.45rem;
  height: 1.45rem;
  padding: 0.16rem;
  border: 1.5px solid var(--color-ink);
  border-radius: 50%;
  background: var(--color-card);
  pointer-events: none;
}
.hint {
  position: absolute;
  top: calc(100% + 0.3rem);
  right: 0;
  z-index: 5;
  padding: 0.18rem 0.55rem;
  border-radius: 99px;
  background: var(--color-ink);
  color: var(--color-card);
  font-size: 0.72rem;
  white-space: nowrap;
  pointer-events: none;
}
.hint-enter-active,
.hint-leave-active {
  transition:
    opacity 0.3s,
    transform 0.3s;
}
.hint-enter-from,
.hint-leave-to {
  opacity: 0;
  transform: translateY(-4px);
}
.pf {
  display: flex;
  gap: 1rem;
  align-items: center;
}
.pav {
  width: 4.5rem;
  height: 4.5rem;
  flex: none;
}
.pn {
  font-size: 1.3rem;
}
.pt {
  margin-top: 0.2rem;
  color: var(--color-ink-2);
  font-size: 0.9rem;
}
@media (prefers-reduced-motion: reduce) {
  .nope {
    animation: none;
  }
}
</style>

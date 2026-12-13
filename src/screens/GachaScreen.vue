<script setup lang="ts">
// 轉蛋頁（v1.1.0；v1.1.12 大改版）：左邊扭蛋機（點數燈在機身上，點機器＝抽一次；下面選抽哪一類：隨機 4 點、指定類別 5 點）、
// 中間預覽（自己的頭像；牌背分頁換成那張牌背）、右邊三個分頁：
//   互動：長按頭像的 4 格快捷（固定在上面）＋道具（下面可以捲）；點道具丟一顆試試，點等級看不同等級的效果。
//   頭像：形狀、顏色、花紋、飾品；點了馬上換上（以前在個人資料，v1.1.12 搬過來）；還沒抽到的在中間試穿給你看。
//   牌背：11 種；點了換上，閃亮的可以選要用哪一級。
// 抽一次是全螢幕動畫（約 5 秒），所有零件一開始就排好時間（Web Animations 的 delay），中途不跑 JS、只動 transform／opacity：
//   機器從頁面上的位置放大到畫面中間 → 硬幣從點數燈一顆顆跳進投幣口 → 把手轉一圈、玻璃罩裡的扭蛋翻滾、機身抖
//   → 扭蛋（顏色＝類別）從出口掉出來彈兩下 → 機器往下退場、扭蛋飛到中間放大轉一圈 → 抖三下 → 打開：上半殼飛走、下半殼掉、
//   閃光＋光芒、獎品彈出、彩紙、亮點 →（閃亮的話）再一下：彩虹光圈＋「閃亮！」蓋章 → 名字、新的／升級 →「收下／再抽一次」。
//   減少動態：直接顯示結果。
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { backTier, costOf, equipBack, gacha, gachaLeft, gachaLucky, hasToss, pull, pullsLeft, tossTier, tossUse, type PullResult } from '@/core/gacha'
import { devMode } from '@/core/devMode'
import { launchToss, tossSave, tossSlots } from '@/core/toss'
import { accsOf, hasPart, myLook, profile, setLook, wearAcc, type Part } from '@/core/profile'
import { back, route, setBackGuard } from '@/core/nav'
import { playSound, type Sound as SfxName } from '@/core/audio'
import { reducedMotion } from '@/core/motion'
import { TOSS_ITEMS, TOSS_SLOTS, tossItem } from '@/data/tossItems'
import { CARD_BACKS, GACHA_CATS, GACHA_MAX_TIER, type GachaCat } from '@/data/gacha'
import { AVATAR_ACCS, AVATAR_FILLS, AVATAR_SHAPES, AVATAR_TONES } from '@/data/profile'
import { S } from '@/data/strings'
import type { Acc, Look, Mood } from '@/ui/art/look'
import Avatar from '@/ui/art/Avatar.vue'
import CardArt from '@/ui/art/Card.vue'
import Icon from '@/ui/art/Icon.vue'
import Btn from '@/ui/Btn.vue'
import Dialog from '@/ui/Dialog.vue'
import GachaMachine from '@/ui/GachaMachine.vue'
import Page from '@/ui/Page.vue'
import Switch from '@/ui/Switch.vue'
import Tabs from '@/ui/Tabs.vue'
import TossIcon from '@/ui/toss/TossIcon.vue'
import { pipLeft } from '@/ui/gachaPips'

const T = S.gacha
const P = S.profile
/** 道具分兩類排（v1.1.4 使用者要的）：會散開的（水果、蛋、蛋糕…）、友善的 */
const KINDS = ['fruit', 'friendly'] as const
/** 扭蛋殼的顏色＝類別（打開前就猜得到是哪一類） */
const CAT_COLOR: Record<GachaCat, string> = { toss: 'var(--color-red)', avatar: 'var(--color-blue)', back: 'var(--color-yellow)' }

// ── 抽哪一類（v1.2.0 使用者要的）：每次進來都是隨機（4 點）；右上角的開關打開＝指定抽右邊目前這一頁的那一類（5 點） ──
const pickOn = ref(false)
const modeCat = computed(() => (pickOn.value ? tab.value : undefined))
const cost = computed(() => costOf(modeCat.value))
/** 扭蛋機下面的小灰字：目前哪一種、一次幾點 */
const modeLine = computed(() => T.modeLine(modeCat.value ? T.pickOf(T.tabs[modeCat.value]) : T.any, cost.value))
const left = computed(() => gachaLeft(modeCat.value))
const pulls = computed(() => pullsLeft(modeCat.value))
/** 機身上的點數燈：這一次還差幾點（夠抽就全亮） */
const pips = computed(() => (pulls.value > 0 ? cost.value : Math.min(cost.value, gacha.points % cost.value)))
const rulesOpen = ref(false)

// ── 右邊那一欄往下伸到最下面一排（返回、抽哪一類的右邊那段是空的；v1.1.13 使用者嫌浪費空間）：
//   量最下面一排的高度，右邊那一欄的下緣往下多伸這麼多；最下面一排的東西太寬、會撞到右邊那一欄就不伸 ──
const saveEl = ref<HTMLElement>()
const sideEl = ref<HTMLElement>()
const reach = ref(0)
/** 中間那一欄多寬幾 px，把右邊那一欄推到「儲存」右邊（最多 120px，再多就不伸下去） */
const meExtra = ref(0)
const ME_MAX = 120
function measure() {
  const side = sideEl.value
  const foot = side?.closest('.page')?.querySelector<HTMLElement>('.foot')
  const m = saveEl.value
  if (!side || !foot || !m) return
  const need = Math.ceil(meExtra.value + m.getBoundingClientRect().right + 14 - side.getBoundingClientRect().left)
  const fit = need <= ME_MAX
  meExtra.value = fit ? Math.max(0, need) : 0
  reach.value = fit ? Math.round(foot.getBoundingClientRect().height) : 0
}
let ro: ResizeObserver | undefined
onMounted(() => {
  measure()
  ro = new ResizeObserver(measure)
  if (sideEl.value?.parentElement) ro.observe(sideEl.value.parentElement)
  if (saveEl.value) ro.observe(saveEl.value)
  idleNext()
  window.addEventListener('pointerdown', poke, true)
  window.addEventListener('keydown', poke, true)
  setBackGuard(() => {
    if (!dirty.value) return true
    leaveOpen.value = true
    return false
  })
})

// ── 扭蛋機的小動畫（v1.1.13 使用者要的）：每隔幾秒隨機來一下（扭蛋在罩裡晃、把手扭一下、機器跳一下、點數燈跑一輪），
//   用計時器排、每次只動一下（不放常駐的 infinite 動畫，省電）；30 秒沒操作就停，碰一下畫面再開始 ──
let idleT = 0
let lastPoke = Date.now()
const IDLE_STOP = 30_000
function poke() {
  lastPoke = Date.now()
  if (!idleT) idleNext()
}
function idleNext() {
  window.clearTimeout(idleT)
  idleT = 0
  if (!alive || Date.now() - lastPoke > IDLE_STOP) return
  idleT = window.setTimeout(() => {
    idleT = 0
    if (!alive) return
    // 沒得抽的時候不動（v1.2.0 使用者要的）
    if (!show.value && pulls.value > 0 && !reducedMotion() && document.visibilityState === 'visible') idleFx()
    idleNext()
  }, rnd(2600, 4800))
}
let lastFx = -1
function idleFx() {
  const root = pageMachine.value
  if (!root) return
  const q = (sel: string) => [...root.querySelectorAll<HTMLElement>(sel)]
  let k = Math.floor(Math.random() * 4)
  if (k === lastFx) k = (k + 1) % 4
  lastFx = k
  if (k === 0) {
    // 扭蛋在罩裡晃一晃
    for (const el of q('.gm-ball')) {
      const dx = rnd(-0.18, 0.18)
      const r = rnd(-14, 14)
      el.animate(
        [{ transform: 'none' }, { transform: `translate(${dx}em, ${rnd(-0.35, -0.1)}em) rotate(${r}deg)`, offset: 0.35 }, { transform: `translate(${-dx * 0.4}em, 0) rotate(${-r * 0.4}deg)`, offset: 0.7 }, { transform: 'none' }],
        { duration: rnd(520, 700), delay: rnd(0, 90), easing: 'ease-in-out' },
      )
    }
  } else if (k === 1) {
    // 把手扭一下又彈回來
    q('.gm-knob')[0]?.animate([{ transform: 'rotate(0deg)' }, { transform: 'rotate(-38deg)', offset: 0.4 }, { transform: 'rotate(12deg)', offset: 0.75 }, { transform: 'rotate(0deg)' }], { duration: 620, easing: 'ease-in-out' })
  } else if (k === 2) {
    // 整台跳一下（落地壓扁）
    q('.gm-shake')[0]?.animate(
      [
        { transform: 'none' },
        { transform: 'translateY(0.1em) scale(1.03, .96)', offset: 0.18 },
        { transform: 'translateY(-0.45em) scale(.98, 1.03)', offset: 0.5 },
        { transform: 'translateY(0.06em) scale(1.02, .98)', offset: 0.82 },
        { transform: 'none' },
      ],
      { duration: 560, easing: 'ease-in-out' },
    )
  } else {
    // 點數燈從左到右跑一輪
    q('.gm-pip .lit').forEach((el, i) => {
      const on = el.classList.contains('on')
      el.animate([{ opacity: on ? 1 : 0 }, { opacity: on ? 0.15 : 0.75 }, { opacity: on ? 1 : 0 }], { duration: 300, delay: i * 90, easing: 'ease-in-out' })
    })
  }
}

// ── 草稿（v1.2.0 使用者要的，跟個人資料一樣）：換頭像、牌背、快捷格先放這裡，按左下「儲存」才生效；
//   沒儲存就返回會問「儲存／再看看／不儲存並返回」 ──
const LOOK_KEYS = ['shape', 'tone', 'fill', 'acc'] as const
tossSlots() // 補齊 4 格、清掉沒有的（要在草稿複製之前）
const draft = reactive({ look: myLook(), back: gacha.back, backTier: gacha.backTier, slots: tossSave.slots.slice() as (string | null)[], use: { ...(gacha.use ?? {}) } as Record<string, number> })
/** 草稿裡這個道具丟的時候用哪一級（沒選＝最高的） */
const useOf = (id: string) => {
  const max = tossTier(id)
  const u = draft.use[id]
  return u && u <= max ? u : max
}
const sameUse = () => TOSS_ITEMS.every((t) => useOf(t.id) === tossUse(t.id))
const sameLook = (a: Look, b: Look) => LOOK_KEYS.every((k) => (a[k] ?? 'none') === (b[k] ?? 'none'))
const dirty = computed(
  () => !sameLook(draft.look, myLook()) || draft.back !== gacha.back || draft.backTier !== gacha.backTier || draft.slots.join() !== tossSave.slots.join() || !sameUse(),
)
function commit() {
  setLook(draft.look)
  equipBack(draft.back, draft.backTier)
  tossSave.slots = draft.slots.slice() as typeof tossSave.slots
  gacha.use = { ...draft.use }
  // 寫回後再對一次（等級不夠時 equipBack 會自己降一級）
  draft.look = myLook()
  draft.back = gacha.back
  draft.backTier = gacha.backTier
}
const savedFlash = ref(false)
let flashTimer = 0
function save() {
  if (!dirty.value) return
  commit()
  playSound('correct')
  savedFlash.value = true
  window.clearTimeout(flashTimer)
  flashTimer = window.setTimeout(() => (savedFlash.value = false), 1400)
}
const leaveOpen = ref(false)
function leaveSave() {
  commit()
  leaveOpen.value = false
  back(true)
}
function leaveDiscard() {
  leaveOpen.value = false
  back(true)
}
/** 草稿裡裝的牌背 */
const draftBack = computed(() => ({ id: draft.back, tier: draft.backTier }))

// ── 右邊分頁 ──
const tab = ref<GachaCat>((route.value.name === 'gacha' && route.value.tab) || 'toss')
const tabs = GACHA_CATS.map((value) => ({ value, label: T.tabs[value] }))
function switchTab(v: string) {
  tab.value = v as GachaCat
  picked.value = null
  pickedPart.value = null
  pickedBack.value = null
  backPeek.value = null
}

// ── 互動：4 格快捷＋道具 ──
const slotSel = ref<number | null>(null)
const picked = ref<string | null>(null)
const ownedCount = computed(() => TOSS_ITEMS.filter((t) => hasToss(t.id)).length)
function pickSlot(i: number) {
  playSound('tap')
  slotSel.value = slotSel.value === i ? null : i
  picked.value = draft.slots[i] ?? null
}
const meAv = ref<HTMLElement>()
const react = ref<Mood | null>(null)
let reactTimer = 0
function moodFor(m: Mood, ms = 1800) {
  react.value = m
  window.clearTimeout(reactTimer)
  reactTimer = window.setTimeout(() => (react.value = null), ms)
}
/** 朝自己的頭像丟一顆（tier 沒給＝照自己有的等級） */
function throwAt(id: string, fromEl: Element, tier?: number) {
  const to = meAv.value?.getBoundingClientRect()
  if (!to) return
  launchToss(id, fromEl.getBoundingClientRect(), to, () => moodFor(tossItem(id)!.mood), tier ?? Math.max(1, useOf(id)))
}
function pickItem(id: string, ev: MouseEvent) {
  picked.value = id
  // 選了一格快捷就換上去（已經在別格就對調）；換完停在同一格。還沒抽到的不能放進快捷，但一樣可以丟丟看
  const i = slotSel.value
  if (i !== null && hasToss(id)) {
    const slots = draft.slots.slice()
    const j = slots.indexOf(id)
    if (j !== i) {
      if (j >= 0) slots[j] = slots[i]
      slots[i] = id
      draft.slots = slots
    }
  }
  throwAt(id, ev.currentTarget as Element)
}
/** 點等級：用那個等級丟一顆看效果（還沒到的等級也能看）；有的等級就換成丟這一級（v1.2.3 使用者要的，要按儲存） */
function previewTier(t: number, ev: MouseEvent) {
  const id = picked.value
  if (!id) return
  playSound('tap')
  if (tossTier(id) >= t) draft.use = { ...draft.use, [id]: t }
  throwAt(id, ev.currentTarget as Element, t)
}

// ── 頭像零件 ──
const parts: { part: Part; list: { value: string }[]; names: Record<string, string> }[] = [
  { part: 'shape', list: AVATAR_SHAPES, names: P.shapes },
  { part: 'tone', list: AVATAR_TONES, names: P.tones },
  { part: 'fill', list: AVATAR_FILLS, names: P.fills },
  { part: 'acc', list: AVATAR_ACCS, names: P.accs },
]
const partTotal = parts.reduce((a, p) => a + p.list.length, 0)
const partOwned = computed(() => parts.reduce((a, p) => a + p.list.filter((o) => hasPart(p.part, o.value)).length, 0))
/** 點到的零件（還沒抽到的在中間試穿） */
const pickedPart = ref<{ part: Part; value: string } | null>(null)
/** 清單格子裡的小頭像：只戴這一個飾品 */
const withPart = (part: Part, value: string): Look => {
  const { acc2: _drop, ...rest } = draft.look
  return { ...rest, [part]: value }
}
/** 換上這個零件（飾品可以戴兩個：同位置的換掉、再點一次拿下，v1.2.9） */
const putOn = (part: Part, value: string): Look => (part === 'acc' ? wearAcc(draft.look, value as Acc) : { ...draft.look, [part]: value })
const isOn = (part: Part, value: string) => {
  if (part !== 'acc') return (draft.look[part] ?? 'none') === value
  const now = accsOf(draft.look)
  return value === 'none' ? !now.length : now.includes(value as Acc)
}
function pickPart(part: Part, value: string) {
  playSound('tap')
  pickedPart.value = { part, value }
  if (hasPart(part, value)) {
    draft.look = putOn(part, value)
    // 換飾品時頭不動，只有飾品自己進場／退場（v1.2.9 使用者要的）
    if (part !== 'acc') moodFor('happy', 1200)
  }
}
const partLabel = computed(() => {
  const p = pickedPart.value
  if (!p) return ''
  const name = P.partName(P.parts[p.part], parts.find((x) => x.part === p.part)!.names[p.value])
  return hasPart(p.part, p.value) ? name : `${name}・${T.locked}`
})

// ── 牌背 ──
const pickedBack = ref<string | null>(null)
const backOwned = computed(() => CARD_BACKS.filter((id) => backTier(id) > 0).length)
/** 牌背頁點了某一級：有就換上，沒有就只是給你看（null＝照裝的那一級） */
const backPeek = ref<number | null>(null)
function pickBack(id: string) {
  playSound('tap')
  pickedBack.value = id
  backPeek.value = null
  if (backTier(id) > 0) {
    draft.back = id
    draft.backTier = backTier(id)
  }
}
function pickBackTier(t: number) {
  const id = pickedBack.value ?? draft.back
  playSound('tap')
  backPeek.value = t
  if (backTier(id) < t) return
  draft.back = id
  draft.backTier = t
}
/** 中間顯示哪一張牌背、哪一級 */
const shownBack = computed(() => {
  const id = pickedBack.value ?? draft.back
  const have = backTier(id)
  const peek = backPeek.value
  if (!have) return { id, tier: peek ?? 1, locked: true }
  return { id, tier: peek ?? (id === draft.back ? draft.backTier : have), locked: false }
})

/** 中間的頭像：試穿還沒抽到的零件，不然就是自己現在的 */
const centerLook = computed(() => {
  const p = pickedPart.value
  return tab.value === 'avatar' && p && !hasPart(p.part, p.value) ? putOn(p.part, p.value) : draft.look
})
/** 形狀、顏色、花紋換了才換 key、整顆頭彈一下；飾品換了只有那個飾品自己進場／退場（v1.2.9） */
const lookKey = computed(() => `${centerLook.value.shape}|${centerLook.value.tone}|${centerLook.value.fill}`)

// ── 抽 ──
const pageMachine = ref<HTMLElement>()
const gx = ref<HTMLElement>()
const busy = ref(false)
const show = ref<{ res: PullResult; color: string; stage: 'run' | 'done'; closing: boolean; cost: number } | null>(null)
const CONFETTI = 42
const GLINTS = 8
const CF_COLORS = ['var(--color-red)', 'var(--color-yellow)', 'var(--color-blue)', 'var(--color-green)', 'var(--color-card)']

/** 抽到的東西的名字、怎麼來的 */
function prizeName(r: PullResult) {
  if (r.cat === 'toss') return S.toss.items[r.id]
  if (r.cat === 'back') return T.backNames[r.id]
  const [part, value] = r.id.split(':') as [Part, string]
  return P.partName(P.parts[part], parts.find((x) => x.part === part)!.names[value])
}
const prizeLook = (r: PullResult): Look => {
  const [part, value] = r.id.split(':') as [Part, string]
  return withPart(part, value)
}

let alive = true
const anims: Animation[] = []
const timers: number[] = []
onBeforeUnmount(() => {
  alive = false
  ro?.disconnect()
  window.clearTimeout(idleT)
  window.removeEventListener('pointerdown', poke, true)
  window.removeEventListener('keydown', poke, true)
  anims.forEach((a) => a.cancel())
  timers.forEach((t) => window.clearTimeout(t))
  window.clearTimeout(reactTimer)
  window.clearTimeout(flashTimer)
  setBackGuard(null)
})
const at = (ms: number, fn: () => void) => timers.push(window.setTimeout(() => alive && fn(), ms))
const sfx = (ms: number, name: SfxName) => at(ms, () => playSound(name))
const rnd = (a: number, b: number) => a + Math.random() * (b - a)
function run(el: Element | null | undefined, frames: Keyframe[], delay: number, duration: number, easing = 'ease-in-out', fill: FillMode = 'forwards') {
  if (!el) return
  anims.push(el.animate(frames, { delay, duration, easing, fill }))
}

async function doPull() {
  if (busy.value || pulls.value < 1) return
  const c = cost.value
  const res = pull(modeCat.value)
  if (!res) return
  busy.value = true
  anims.splice(0).forEach((a) => a.cancel())
  show.value = { res, color: CAT_COLOR[res.cat], stage: 'run', closing: false, cost: c }
  await nextTick()
  const root = gx.value
  if (!alive || !root) return
  if (reducedMotion()) {
    show.value.stage = 'done'
    busy.value = false
    playSound(res.shiny ? 'gShiny' : 'gPrize')
    return
  }
  const q = (s: string) => root.querySelector<HTMLElement>(s)
  const qa = (s: string) => [...root.querySelectorAll<HTMLElement>(s)]
  const mach = q('.mach')!
  const cap = q('.cap')!
  const mcap = q('.gm-mcap')!
  // 先量好（機器還沒被移動）：出口裡的扭蛋、中間的大扭蛋
  const a = mcap.getBoundingClientRect()
  const b = cap.getBoundingClientRect()

  // 0. 背景鋪滿、機器從頁面上的位置放大到中間（0～0.65 秒）
  run(q('.bg'), [{ opacity: 0 }, { opacity: 1 }], 0, 450, 'ease-out', 'both')
  const pr = pageMachine.value?.getBoundingClientRect()
  const mr = mach.getBoundingClientRect()
  if (pr && pr.width) {
    const dx = pr.left + pr.width / 2 - (mr.left + mr.width / 2)
    const dy = pr.top + pr.height / 2 - (mr.top + mr.height / 2)
    const k = pr.height / mr.height
    run(mach, [{ transform: `translate(${dx}px, ${dy}px) scale(${k})` }, { transform: 'translate(0, 0) scale(1)' }], 0, 650, 'cubic-bezier(.6,0,.2,1)', 'both')
  }
  sfx(0, 'gZoom')

  // 1. 硬幣從點數燈一顆顆跳進投幣口（0.65 秒起）
  const coins = qa('.gm-coin')
  const lits = qa('.gm-pip .lit')
  coins.forEach((el, i) => {
    const t = 650 + i * 110
    const dx = 7.96 - (pipLeft(i, c) + 0.525)
    run(el, [
      { transform: 'translate(0, 0) scale(.6)', opacity: 0 },
      { transform: 'translate(0, -0.5em) scale(1.1)', opacity: 1, offset: 0.18 },
      { transform: `translate(${dx * 0.55}em, -2.2em) scale(1)`, opacity: 1, offset: 0.55 },
      { transform: `translate(${dx}em, 0.1em) scale(.55)`, opacity: 1, offset: 0.92 },
      { transform: `translate(${dx}em, 0.35em) scale(.4)`, opacity: 0 },
    ], t, 480, 'cubic-bezier(.3,0,.5,1)')
    run(lits[i], [{ opacity: 1 }, { opacity: 0 }], t, 140, 'ease-out')
    sfx(t + 400, 'gCoin')
  })

  // 2. 把手轉一圈（分兩段、有段落感），扭蛋在罩裡翻滾、機身抖
  const T2 = 650 + c * 110 + 260
  run(q('.gm-knob'), [
    { transform: 'rotate(0deg)' },
    { transform: 'rotate(195deg)', offset: 0.42 },
    { transform: 'rotate(180deg)', offset: 0.52 },
    { transform: 'rotate(378deg)', offset: 0.9 },
    { transform: 'rotate(360deg)' },
  ], T2, 1000)
  sfx(T2, 'gCrank')
  sfx(T2 + 470, 'gCrank')
  const jit: Keyframe[] = []
  for (let i = 0; i <= 10; i++) jit.push({ transform: i === 0 || i === 10 ? 'translate(0, 0) rotate(0deg)' : `translate(${rnd(-0.09, 0.09)}em, ${rnd(-0.07, 0.07)}em) rotate(${rnd(-0.7, 0.7)}deg)` })
  run(q('.gm-shake'), jit, T2, 1000, 'linear')
  for (const el of qa('.gm-ball')) {
    const fr: Keyframe[] = [{ transform: 'translate(0, 0) rotate(0deg)' }]
    let r = 0
    for (let i = 1; i <= 3; i++) {
      r += rnd(-160, 160)
      fr.push({ transform: `translate(${rnd(-0.8, 0.8)}em, ${rnd(-1, 0.5)}em) rotate(${r}deg)` })
    }
    fr.push({ transform: `translate(${rnd(-0.25, 0.25)}em, ${rnd(-0.1, 0.15)}em) rotate(${r + rnd(-40, 40)}deg)` })
    run(el, fr, T2 + rnd(0, 120), 1000 - rnd(0, 120), 'ease-in-out')
  }
  sfx(T2 + 200, 'gRoll')

  // 3. 扭蛋從出口掉出來彈兩下
  const T3 = T2 + 1000
  run(mcap, [
    { transform: 'translate(-0.6em, -1.3em) scale(.6)', opacity: 0 },
    { transform: 'translate(0, 0) scale(1.1, .88)', opacity: 1, offset: 0.38 },
    { transform: 'translate(0, -0.6em) scale(.96, 1.05)', opacity: 1, offset: 0.6 },
    { transform: 'translate(0, 0) scale(1.04, .95)', opacity: 1, offset: 0.8 },
    { transform: 'translate(0, -0.12em) scale(1)', opacity: 1, offset: 0.9 },
    { transform: 'translate(0, 0) scale(1)', opacity: 1 },
  ], T3, 550, 'ease-out')
  sfx(T3 + 180, 'gDrop')

  // 4. 機器往下退場，扭蛋飛到中間放大、轉一圈
  const T4 = T3 + 550
  run(mach, [{ transform: 'translate(0, 0) scale(1)', opacity: 1 }, { transform: 'translate(0, 45vh) scale(.8)', opacity: 0 }], T4, 650, 'cubic-bezier(.5,0,.8,.6)')
  run(mcap, [{ opacity: 1 }, { opacity: 0 }], T4, 1)
  {
    const dx = a.left + a.width / 2 - (b.left + b.width / 2)
    const dy = a.top + a.height / 2 - (b.top + b.height / 2)
    const k = a.width / b.width
    run(cap, [
      { transform: `translate(${dx}px, ${dy}px) scale(${k}) rotate(0deg)`, opacity: 1 },
      { transform: `translate(${dx * 0.3}px, ${dy * 0.3 - 50}px) scale(${k + (1 - k) * 0.7}) rotate(-220deg)`, opacity: 1, offset: 0.55 },
      { transform: 'translate(0, 0) scale(1.08) rotate(-372deg)', opacity: 1, offset: 0.86 },
      { transform: 'translate(0, 0) scale(1) rotate(-360deg)', opacity: 1 },
    ], T4, 700, 'cubic-bezier(.3,.1,.3,1)')
  }
  sfx(T4 + 60, 'gZoom')

  // 5. 抖三下，一次比一次大（閃亮的話扭蛋外面一圈彩虹光先亮起來）
  const T5 = T4 + 700
  run(cap, [
    { transform: 'rotate(0deg) scale(1)' },
    { transform: 'rotate(-6deg) scale(1.02)', offset: 0.1 },
    { transform: 'rotate(6deg) scale(1.02)', offset: 0.2 },
    { transform: 'rotate(0deg) scale(1)', offset: 0.3 },
    { transform: 'rotate(-10deg) scale(1.05)', offset: 0.44 },
    { transform: 'rotate(10deg) scale(1.05)', offset: 0.56 },
    { transform: 'rotate(0deg) scale(1)', offset: 0.66 },
    { transform: 'rotate(-15deg) scale(1.08)', offset: 0.77 },
    { transform: 'rotate(15deg) scale(1.1)', offset: 0.88 },
    { transform: 'rotate(0deg) scale(1.14)' },
  ], T5, 700, 'ease-in-out')
  sfx(T5, 'gRoll')
  // 殼的接縫透出光、後面一圈光芒慢慢亮起來（快要打開了）
  run(q('.seam'), [{ transform: 'scaleX(.2)', opacity: 0 }, { transform: 'scaleX(.7)', opacity: 0.7, offset: 0.5 }, { transform: 'scaleX(1.15)', opacity: 1 }], T5 + 100, 600, 'ease-in')
  run(q('.leak'), [{ transform: 'scale(.4) rotate(0deg)', opacity: 0 }, { transform: 'scale(1) rotate(25deg)', opacity: 0.85 }], T5 + 150, 550, 'ease-in')
  if (res.shiny) run(q('.aura'), [{ transform: 'scale(.6) rotate(0deg)', opacity: 0 }, { transform: 'scale(1) rotate(120deg)', opacity: 0.9, offset: 0.7 }, { transform: 'scale(1.1) rotate(160deg)', opacity: 0 }], T5, 760, 'ease-out')

  // 6. 打開：整個畫面輕輕一震、殼飛開、閃光＋光芒、獎品彈出、彩紙、亮點
  const T6 = T5 + 700
  run(q('.stagebox'), [{ transform: 'translate(0, 0)' }, { transform: 'translate(-9px, 6px)', offset: 0.15 }, { transform: 'translate(7px, -5px)', offset: 0.35 }, { transform: 'translate(-4px, 3px)', offset: 0.6 }, { transform: 'translate(2px, -1px)', offset: 0.8 }, { transform: 'translate(0, 0)' }], T6, 360, 'linear')
  run(q('.seam'), [{ opacity: 1 }, { opacity: 0 }], T6, 120, 'ease-out')
  run(q('.leak'), [{ transform: 'scale(1) rotate(25deg)', opacity: 0.85 }, { transform: 'scale(1.6) rotate(40deg)', opacity: 0 }], T6, 400, 'ease-out')
  // 整個畫面亮一下、兩圈衝擊波
  run(q('.white'), [{ opacity: 0.85 }, { opacity: 0 }], T6, 380, 'ease-out')
  qa('.wave').forEach((el, i) => run(el, [{ transform: 'scale(.3)', opacity: 1 }, { transform: `scale(${3.4 + i * 1.4})`, opacity: 0 }], T6 + i * 110, 700 + i * 150, 'cubic-bezier(.15,.7,.3,1)'))
  run(q('.cap .h.t'), [{ transform: 'translate(0, 0) rotate(0deg)', opacity: 1 }, { transform: 'translate(-2.4rem, -10rem) rotate(-40deg)', opacity: 1, offset: 0.6 }, { transform: 'translate(-3.4rem, -13rem) rotate(-58deg)', opacity: 0 }], T6, 620, 'cubic-bezier(.2,.7,.4,1)')
  run(q('.cap .h.b'), [{ transform: 'translate(0, 0) rotate(0deg)', opacity: 1 }, { transform: 'translate(2rem, 9rem) rotate(30deg)', opacity: 0 }], T6, 560, 'cubic-bezier(.5,0,.8,.6)')
  run(q('.flash'), [{ transform: 'scale(.2)', opacity: 0.95 }, { transform: 'scale(3)', opacity: 0 }], T6, 520, 'cubic-bezier(.2,.7,.3,1)')
  run(q('.rays'), [{ transform: 'scale(.2) rotate(0deg)', opacity: 0 }, { transform: 'scale(1.04) rotate(18deg)', opacity: 1, offset: 0.18 }, { transform: 'scale(1) rotate(70deg)', opacity: 1 }], T6, 3200, 'cubic-bezier(.2,.6,.4,1)')
  run(q('.prize'), [
    { transform: 'translateY(2rem) scale(0) rotate(-25deg)', opacity: 0 },
    { transform: 'translateY(-1rem) scale(1.28) rotate(8deg)', opacity: 1, offset: 0.55 },
    { transform: 'translateY(.3rem) scale(.94) rotate(-3deg)', opacity: 1, offset: 0.78 },
    { transform: 'translateY(0) scale(1) rotate(0deg)', opacity: 1 },
  ], T6 + 60, 720, 'cubic-bezier(.3,.8,.4,1)')
  for (const el of qa('.cf')) {
    const ang = rnd(0, Math.PI * 2)
    const d = rnd(150, 380)
    const x = Math.cos(ang) * d
    const y = Math.sin(ang) * d
    const r = rnd(-900, 900)
    run(el, [
      { transform: 'translate(0, 0) rotate(0deg) scale(.4)', opacity: 1 },
      { transform: `translate(${x * 0.8}px, ${y * 0.8 - 30}px) rotate(${r * 0.6}deg) scale(1)`, opacity: 1, offset: 0.45 },
      { transform: `translate(${x}px, ${y + rnd(60, 140)}px) rotate(${r}deg) scale(.8)`, opacity: 0 },
    ], T6 + rnd(0, 80), rnd(1000, 1700), 'cubic-bezier(.15,.7,.4,1)')
  }
  // 亮點：獎品旁邊一顆顆亮一下
  qa('.glint').forEach((el, i) => {
    const ang = (i / GLINTS) * Math.PI * 2 + rnd(-0.3, 0.3)
    const d = rnd(4.2, 6.2)
    el.style.left = `calc(50% + ${Math.cos(ang) * d}rem - 0.6rem)`
    el.style.top = `calc(50% + ${Math.sin(ang) * d * 0.8}rem - 0.6rem)`
    run(el, [{ transform: 'scale(0) rotate(0deg)', opacity: 1 }, { transform: 'scale(1.2) rotate(60deg)', opacity: 1, offset: 0.4 }, { transform: 'scale(0) rotate(120deg)', opacity: 0 }], T6 + 300 + i * 90, 620, 'ease-out')
  })
  sfx(T6, 'gPop')
  sfx(T6 + 140, 'gPrize')

  // 6b. 閃亮：再一下（彩虹光圈擴散＋「閃亮！」蓋章）
  let T7 = T6 + 480
  if (res.shiny) {
    const TS = T6 + 900
    run(q(".sring"), [{ transform: 'scale(.3)', opacity: 1 }, { transform: 'scale(2.4)', opacity: 0 }], TS, 700, 'cubic-bezier(.2,.7,.3,1)')
    run(q('.prize'), [{ transform: 'scale(1)' }, { transform: 'scale(1.18) rotate(-6deg)', offset: 0.35 }, { transform: 'scale(1)' }], TS, 420, 'ease-out')
    run(q('.stamp'), [
      { transform: 'scale(2.4) rotate(-14deg)', opacity: 0 },
      { transform: 'scale(.92) rotate(-8deg)', opacity: 1, offset: 0.6 },
      { transform: 'scale(1) rotate(-8deg)', opacity: 1 },
    ], TS + 80, 360, 'cubic-bezier(.3,.8,.4,1)')
    sfx(TS, 'gShiny')
    T7 = TS + 500
  }

  // 7. 名字、按鈕
  at(T7, () => {
    if (show.value) show.value.stage = 'done'
    busy.value = false
  })
}

/** 收下（v1.2.0 使用者要的：要有動畫回去）：背景、光芒、字淡掉，獎品縮小、劃一道弧線飛回右邊那一類的分頁，
 *  分頁彈一下、換到那一頁、那一格選起來 */
async function closeShow() {
  const sh = show.value
  if (!sh || sh.closing || sh.stage !== 'done') return
  sh.closing = true
  playSound('gKeep')
  const root = gx.value
  const prize = root?.querySelector<HTMLElement>('.prize')
  const idx = GACHA_CATS.indexOf(sh.res.cat)
  const tabBtn = sideEl.value?.querySelectorAll<HTMLElement>('.bar-top .tab')[idx]
  let ms = 280
  if (!reducedMotion() && root && prize && tabBtn) {
    ms = 700
    const fade = (sel: string, d = 380) => root.querySelectorAll(sel).forEach((el) => run(el, [{ opacity: Number(getComputedStyle(el).opacity) }, { opacity: 0 }], 0, d, 'ease-in'))
    fade('.bg', 520)
    fade('.rays')
    fade('.stamp')
    const pr = prize.getBoundingClientRect()
    const tr = tabBtn.getBoundingClientRect()
    const dx = tr.left + tr.width / 2 - (pr.left + pr.width / 2)
    const dy = tr.top + tr.height / 2 - (pr.top + pr.height / 2)
    const k = Math.min(0.4, (tr.height * 1.5) / pr.height)
    run(prize, [
      { transform: 'translate(0, 0) scale(1) rotate(0deg)', opacity: 1 },
      { transform: 'translate(0, -0.6rem) scale(1.12) rotate(-6deg)', opacity: 1, offset: 0.16 },
      { transform: `translate(${dx * 0.45}px, ${dy * 0.45 - 70}px) scale(${0.5 + k}) rotate(8deg)`, opacity: 1, offset: 0.55 },
      { transform: `translate(${dx}px, ${dy}px) scale(${k}) rotate(0deg)`, opacity: 1, offset: 0.93 },
      { transform: `translate(${dx}px, ${dy}px) scale(${k * 0.6}) rotate(0deg)`, opacity: 0 },
    ], 0, ms, 'cubic-bezier(.45,0,.35,1)')
    at(ms - 40, () => tabBtn.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.25)', offset: 0.4 }, { transform: 'scale(1)' }], { duration: 360, easing: 'ease-out' }))
  }
  await new Promise((r) => window.setTimeout(r, reducedMotion() ? 0 : ms))
  if (!alive) return
  anims.splice(0).forEach((a) => a.cancel())
  show.value = null
  // 換到那一類的分頁，把剛抽到的那一格選起來（彈一下）
  const r = sh.res
  if (tab.value !== r.cat) switchTab(r.cat)
  if (r.cat === 'toss') picked.value = r.id
  else if (r.cat === 'back') { pickedBack.value = r.id; backPeek.value = null }
  else {
    const [part, value] = r.id.split(':') as [Part, string]
    pickedPart.value = { part, value }
  }
}
async function again() {
  await closeShow()
  if (alive) doPull()
}
</script>

<template>
  <Page :title="T.title" label="GACHA" :num="devMode ? T.ptsInf : T.pts(gacha.points)">
    <template #head>
      <button class="info rise" style="--i: 2" :aria-label="T.rules" @click="rulesOpen = true">{{ T.rules }}</button>
      <!-- 長按頭像那 4 格的說明：放在右上、黑線上面（v1.2.0 使用者要的） -->
      <span class="tophint rise" style="--i: 3">
        <Transition name="nm"><span v-if="tab === 'toss'" class="t-label">{{ T.slotsHint }}</span></Transition>
      </span>
    </template>
    <div class="wrap">
      <!-- 扭蛋機：點了就抽；下面選抽哪一類 -->
      <div class="stage rise" style="--i: 1">
        <button class="mbtn" :class="{ gone: show && !show.closing }" :disabled="pulls < 1 || busy" :aria-label="T.turn" @click="doPull">
          <span ref="pageMachine" class="mm"><GachaMachine :pips="pips" :ready="pulls > 0" :cost="cost" :cap-color="modeCat ? CAT_COLOR[modeCat] : undefined" :lucky="gachaLucky && left" /></span>
        </button>
        <!-- 目前抽哪一種、一次幾點（小灰字） -->
        <p class="t-label hint">{{ !left ? T.allDone : pulls > 0 ? modeLine : `${modeLine}・${T.need(cost - pips)}` }}</p>
      </div>

      <!-- 中間：自己的頭像（道具丟過來試試、試穿零件）；牌背分頁換成牌背 -->
      <div class="me rise" style="--i: 2" :style="meExtra ? { width: `calc(max(14%, 8.6rem) + ${meExtra}px)` } : undefined">
        <Transition name="nm" mode="out-in">
          <div v-if="tab === 'back'" key="back" class="bigback">
            <span class="bbox">
              <Transition name="flip" mode="out-in">
                <svg :key="shownBack.id + shownBack.tier" viewBox="-2 -2 78 108" class="obj"><CardArt back :back-id="shownBack.id" :back-tier="shownBack.tier" /></svg>
              </Transition>
            </span>
            <Transition name="nm" mode="out-in">
              <span :key="shownBack.id + shownBack.locked" class="t-black nm">{{ shownBack.locked ? `${T.backNames[shownBack.id]}・${T.locked}` : T.backNames[shownBack.id] }}</span>
            </Transition>
            <!-- 普通／閃亮：還沒有的那一級也點得到，只是看看（v1.2.2 使用者要的） -->
            <div v-if="shownBack.id !== 'classic'" class="tiers">
              <button v-for="i in GACHA_MAX_TIER.back" :key="i" class="tier" :class="{ have: backTier(shownBack.id) >= i, cur: shownBack.tier === i, [`t${i}`]: true }" @click="pickBackTier(i)">
                {{ T.tiers[i - 1] }}
              </button>
            </div>
          </div>
          <div v-else key="av" class="avbox">
            <span ref="meAv" class="av">
              <Transition name="pop" mode="out-in">
                <span :key="lookKey" class="avin"><Avatar :look="centerLook" :mood="react ?? 'idle'" /></span>
              </Transition>
            </span>
            <span v-if="profile.name" class="t-black nm">{{ profile.name }}</span>
            <!-- 互動頁：點到的道具名稱＋等級鈕放在頭像下面（v1.2.2：右邊放不下會被切掉） -->
            <!-- 頭像頁：點到的零件名稱放在頭像下面（右邊不放說明小字，v1.2.3） -->
            <Transition name="nm" mode="out-in">
              <p v-if="tab === 'avatar' && pickedPart" :key="partLabel" class="t-black pname pk2">{{ partLabel }}</p>
            </Transition>
            <div v-if="tab === 'toss'" class="pk2">
              <Transition name="nm" mode="out-in">
                <p :key="picked ?? ''" class="t-black pname" :class="{ dim: !picked }">
                  {{ picked ? (hasToss(picked) ? S.toss.items[picked] : `${S.toss.items[picked]}・${T.locked}`) : T.pick }}
                </p>
              </Transition>
              <Transition name="nm">
                <div v-if="picked" class="tiers" :aria-label="T.pickTier">
                  <button v-for="(n, i) in T.tiers" :key="i" class="tier" :class="{ have: tossTier(picked) > i, cur: hasToss(picked) && useOf(picked) === i + 1, [`t${i + 1}`]: true }" @click="previewTier(i + 1, $event)">{{ n }}</button>
                </div>
              </Transition>
            </div>
          </div>
        </Transition>
      </div>

      <!-- 右邊：三個分頁 -->
      <section ref="sideEl" class="side rise" style="--i: 3" :style="{ marginBottom: reach ? `${-reach}px` : undefined }">
        <div class="bar-top">
          <Tabs :choices="tabs" :value="tab" @change="switchTab" />
          <p class="t-label cnt">
            {{ T.collection }}
            <b class="t-black">{{ tab === 'toss' ? T.count(ownedCount, TOSS_ITEMS.length) : tab === 'avatar' ? T.count(partOwned, partTotal) : T.count(backOwned, CARD_BACKS.length) }}</b>
          </p>
          <!-- 指定抽這一類：每次進來都是關的 -->
          <label class="pk" :class="{ on: pickOn }">
            <span class="t-label">{{ T.pickSwitch }}</span>
            <Switch :on="pickOn" :label="T.pickSwitch" @change="(v) => (pickOn = v)" />
          </label>
        </div>

        <Transition name="pane" mode="out-in">
        <!-- 互動 -->
        <div v-if="tab === 'toss'" key="toss" class="pane">
          <div class="qhead">
            <div class="qrow">
            <div class="qslots">
              <button v-for="i in TOSS_SLOTS" :key="i" class="qs" :class="{ on: slotSel === i - 1 }" :aria-label="draft.slots[i - 1] ? S.toss.items[draft.slots[i - 1]!] : String(i)" @click="pickSlot(i - 1)">
                <span class="t-slab qn">{{ i }}</span>
                <Transition name="swap" mode="out-in">
                  <span :key="draft.slots[i - 1] ?? 'none'" class="qi"><TossIcon v-if="draft.slots[i - 1]" :id="draft.slots[i - 1]!" /></span>
                </Transition>
                <!-- 這一格現在丟哪一級（跟下面清單一樣的點點；對局裡長按頭像不顯示） -->
                <span v-if="draft.slots[i - 1] && hasToss(draft.slots[i - 1]!)" class="dots qd" :class="`t${useOf(draft.slots[i - 1]!)}`"><i v-for="n in GACHA_MAX_TIER.toss" :key="n" :class="{ on: n <= useOf(draft.slots[i - 1]!) }" /></span>
              </button>
            </div>
            </div>
          </div>
          <div class="scroll-y list">
            <div v-for="k in KINDS" :key="k" class="grp">
              <p class="t-label gk">{{ T.kind[k] }}</p>
              <div class="coll">
                <button
                  v-for="t in TOSS_ITEMS.filter((x) => x.kind === k)"
                  :key="t.id"
                  class="gi"
                  :class="{ have: hasToss(t.id), sel: picked === t.id }"
                  :aria-label="S.toss.items[t.id]"
                  @click="pickItem(t.id, $event)"
                >
                  <TossIcon :id="t.id" />
                  <span v-if="hasToss(t.id)" class="dots" :class="`t${tossTier(t.id)}`"><i v-for="n in GACHA_MAX_TIER.toss" :key="n" :class="{ on: n <= tossTier(t.id) }" /></span>
                </button>
              </div>
            </div>
          </div>
        </div>

        <!-- 頭像 -->
        <div v-else-if="tab === 'avatar'" key="avatar" class="pane">
          <div class="scroll-y list">
            <div v-for="p in parts" :key="p.part" class="prow">
              <span class="t-label gk">{{ P.parts[p.part] }}</span>
              <div class="opts">
                <button
                  v-for="o in p.list"
                  :key="o.value"
                  class="opt"
                  :class="{ on: isOn(p.part, o.value), locked: !hasPart(p.part, o.value), sel: pickedPart?.part === p.part && pickedPart.value === o.value }"
                  :aria-label="p.names[o.value]"
                  @click="pickPart(p.part, o.value)"
                >
                  <span class="oav"><Avatar :look="withPart(p.part, o.value)" /></span>
                  <span class="t-label on-name"><Icon v-if="!hasPart(p.part, o.value)" name="lock" class="lk" /><span class="ont">{{ p.names[o.value] }}</span></span>
                </button>
              </div>
            </div>
          </div>
        </div>

        <!-- 牌背 -->
        <div v-else key="back" class="pane">
          <div class="scroll-y list">
            <div class="backs">
              <button
                v-for="id in CARD_BACKS"
                :key="id"
                class="bk"
                :class="{ have: backTier(id) > 0, on: draftBack.id === id, sel: pickedBack === id }"
                :aria-label="T.backNames[id]"
                @click="pickBack(id)"
              >
                <span class="bcard">
                  <svg viewBox="-2 -2 78 108" class="obj"><CardArt back :back-id="id" :back-tier="Math.max(1, backTier(id))" :shadow="false" /></svg>
                  <span v-if="!backTier(id)" class="blk"><Icon name="lock" /></span>
                  <span v-if="draftBack.id === id" class="t-label use">{{ T.equipped }}</span>
                  <span v-if="backTier(id) && id !== 'classic'" class="dots" :class="`t${backTier(id)}`"><i v-for="n in GACHA_MAX_TIER.back" :key="n" :class="{ on: n <= backTier(id) }" /></span>
                </span>
                <span class="bn">{{ T.backNames[id] }}</span>
              </button>
            </div>
          </div>
        </div>
        </Transition>
      </section>
    </div>

    <!-- 儲存：緊接著返回（跟個人資料一樣） -->
    <template #foot>
      <div ref="saveEl" class="save">
        <Btn icon="check" size="sm" :disabled="!dirty" @click="save">{{ savedFlash ? P.saved : P.save }}</Btn>
      </div>
    </template>

    <Teleport to="body">
      <Dialog :open="leaveOpen" :title="P.leave.title" label="UNSAVED" tone="ink" @close="leaveOpen = false">
        <p class="text-[0.9rem] text-ink-2">{{ T.leaveLead }}</p>
        <template #actions>
          <div class="three">
            <Btn size="sm" @click="leaveSave">{{ P.leave.save }}</Btn>
            <Btn size="sm" @click="leaveOpen = false">{{ P.leave.stay }}</Btn>
            <Btn size="sm" @click="leaveDiscard">{{ P.leave.discard }}</Btn>
          </div>
        </template>
      </Dialog>
    </Teleport>

    <Teleport to="body">
      <Dialog :open="rulesOpen" wide :title="T.rulesTitle" label="GACHA" tone="ink" close-x @close="rulesOpen = false">
        <ul class="rl">
          <li v-for="(l, i) in T.rulesLines" :key="i">{{ l }}</li>
        </ul>
      </Dialog>
    </Teleport>

    <!-- 抽：全螢幕動畫 -->
    <Teleport to="body">
      <div v-if="show" ref="gx" class="gx" :class="{ closing: show.closing, done: show.stage === 'done', shiny: show.res.shiny }" :style="{ '--cc': show.color }" @click.self="closeShow">
        <div class="bg" />
        <div class="white" />
        <div class="stagebox">
          <div class="mach"><GachaMachine :pips="show.cost" coins :cost="show.cost" :cap-color="show.color" /></div>
          <div class="center">
            <span class="rays" />
            <span class="leak" />
            <span class="flash" />
            <span v-for="n in 2" :key="'w' + n" class="wave" />
            <span v-if="show.res.shiny" class="aura" />
            <span v-if="show.res.shiny" class="sring" />
            <i v-for="n in CONFETTI" :key="n" class="cf" :style="{ background: CF_COLORS[n % CF_COLORS.length], width: `${6 + (n % 4) * 2}px`, height: `${4 + (n % 3) * 3}px` }" />
            <span class="prize obj" :class="`c-${show.res.cat}`">
              <TossIcon v-if="show.res.cat === 'toss'" :id="show.res.id" />
              <Avatar v-else-if="show.res.cat === 'avatar'" :look="prizeLook(show.res)" mood="happy" />
              <svg v-else viewBox="-2 -2 78 108"><CardArt back :back-id="show.res.id" :back-tier="show.res.to" /></svg>
            </span>
            <svg v-for="n in GLINTS" :key="'g' + n" class="glint" viewBox="0 0 20 20"><path d="M10 0l2.4 7.6L20 10l-7.6 2.4L10 20l-2.4-7.6L0 10l7.6-2.4z" :fill="n % 2 ? 'var(--color-yellow)' : 'var(--color-card)'" stroke="var(--color-ink)" stroke-width="1" /></svg>
            <span class="cap">
              <span class="h t" :style="{ background: show.color }" />
              <span class="h b" />
              <span class="seam" />
            </span>
            <span v-if="show.res.shiny" class="stamp t-black">{{ show.res.luck >= 3 ? T.rainbow : T.shiny }}</span>
          </div>
        </div>
        <div class="txt">
          <p class="t-label cat">{{ T.tabs[show.res.cat] }}</p>
          <p class="t-black nm2">{{ prizeName(show.res) }}</p>
          <p class="t-label tag" :class="{ fresh: show.res.from === 0 }">
            {{ show.res.from === 0 ? T.freshOf[show.res.cat] + (show.res.to > 1 ? ` ${T.tierOf(show.res.to)}` : '') : T.upTo(T.tierOf(show.res.to)) }}
          </p>
          <span v-if="show.res.cat !== 'avatar'" class="dots big" :class="`t${show.res.to}`"><i v-for="n in GACHA_MAX_TIER[show.res.cat]" :key="n" :class="{ on: n <= show.res.to }" /></span>
          <div class="acts">
            <Btn size="sm" @click="closeShow">{{ T.ok }}</Btn>
            <Btn v-if="pulls > 0" size="sm" tone="red" @click="again">{{ T.again }}</Btn>
          </div>
        </div>
      </div>
    </Teleport>
  </Page>
</template>

<style scoped>
.info {
  /* 規則：標題旁一行淡淡的小字（使用者嫌圓形 i 按鈕太顯眼） */
  align-self: flex-end;
  margin-bottom: 0.55rem;
  border-bottom: 0.08rem dashed currentColor;
  color: var(--color-ink-3);
  font-size: 0.78rem;
  font-weight: 700;
  line-height: 1.3;
  letter-spacing: 0.08em;
  transition: color 160ms ease;
}
.info:active {
  color: var(--color-ink);
}
@media (hover: hover) {
  .info:hover {
    color: var(--color-ink);
  }
}
.wrap {
  display: flex;
  height: 100%;
  gap: 1.4rem;
  align-items: stretch;
}
/* ── 扭蛋機 ── */
.stage {
  display: flex;
  width: 30%;
  min-width: 0;
  flex: none;
  flex-direction: column;
  align-items: center;
  container-type: size;
}
.mbtn {
  display: grid;
  min-height: 0;
  flex: 1;
  place-items: center;
  transition: transform 140ms ease;
}
.mbtn:not(:disabled):active {
  transform: translate(0.12rem, 0.12rem);
}
.mbtn:disabled {
  cursor: default;
}
.mbtn {
  transition: opacity 0.3s ease;
}
.mbtn.gone {
  opacity: 0;
  transition: none;
}
/* 右上角、黑線上面：長按頭像那 4 格的說明（只在互動頁） */
.tophint {
  min-width: 0;
  flex: 1;
  align-self: flex-end;
  margin-bottom: 0.2rem;
  text-align: right;
}
.tophint .t-label {
  display: -webkit-box;
  overflow: hidden;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  color: var(--color-ink-3);
  font-size: 0.66rem;
  line-height: 1.3;
  letter-spacing: 0.04em;
}
/* 指定抽這一類的開關（右邊那一欄右上角） */
.pk {
  display: flex;
  flex: none;
  align-items: center;
  gap: 0.4rem;
  cursor: pointer;
}
.pk .t-label {
  color: var(--color-ink-3);
  white-space: nowrap;
  transition: color 160ms ease;
}
.pk.on .t-label {
  color: var(--color-ink);
}
.pk :deep(.switch) {
  width: 2.7rem;
  height: 1.45rem;
}
.pk :deep(.knob) {
  width: 0.95rem;
  height: 0.95rem;
}
/* 圓鈕變小了，開的時候右邊留的空要跟關的時候左邊一樣（不然看起來沒對齊） */
.pk :deep(.switch.on .knob) {
  left: calc(100% - 1.11rem);
}
.mm {
  display: block;
  /* 機器 10 × 14.2 em，照這一欄的高度、寬度放得下（下面還有一行提示） */
  font-size: min(5.6cqh, 8.6cqw, 1.5rem);
}
/* 儲存：在最下面一排、緊接在返回右邊（auto 把剩下的空間吃掉，不被推到最右邊） */
.save {
  margin-right: auto;
}
.three {
  display: grid;
  width: 100%;
  grid-template-columns: repeat(3, 1fr);
  gap: 0.5rem;
}
.three :deep(.btn) {
  width: 100%;
}
.three :deep(.lb) {
  text-align: center;
}
/* 右邊那一欄往下伸進最下面一排：那一排空白的地方不擋點擊 */
.page :deep(.foot) {
  pointer-events: none;
}
.page :deep(.foot > *) {
  pointer-events: auto;
}
.hint {
  margin-top: 0.5rem;
  color: var(--color-ink-3);
  white-space: nowrap;
}
/* ── 自己的頭像 ── */
.me {
  display: flex;
  /* 下面放道具名稱、等級鈕，至少要放得下三顆等級鈕 */
  width: max(14%, 8.6rem);
  flex: none;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.4rem;
}
.pk2 {
  display: flex;
  max-width: 100%;
  flex-direction: column;
  align-items: center;
  gap: 0.35rem;
  margin-top: 0.5rem;
  text-align: center;
}
.me .tiers {
  flex-wrap: wrap;
  justify-content: center;
}
.avbox,
.bigback {
  display: flex;
  width: 100%;
  flex-direction: column;
  align-items: center;
  gap: 0.4rem;
}
.bbox {
  display: block;
  width: min(100%, 7rem, 24vh);
  perspective: 30rem;
}
.bbox svg {
  display: block;
  width: 100%;
}
.avin {
  display: block;
  width: 100%;
  height: 100%;
}
.av {
  display: block;
  width: min(100%, 7.5rem, 30vh);
  aspect-ratio: 1;
}
.av :deep(svg) {
  display: block;
  width: 100%;
  height: 100%;
}
.nm {
  max-width: 100%;
  overflow: hidden;
  font-size: 1rem;
  text-overflow: ellipsis;
  white-space: nowrap;
}
/* ── 快捷＋道具 ── */
/* 右邊：上面分頁、快捷 4 格固定（不貼上面的黑線），下面的清單自己捲 */
.side {
  display: flex;
  min-width: 0;
  min-height: 0;
  flex: 1;
  flex-direction: column;
  justify-content: flex-start;
  gap: 0.4rem;
  /* 分頁貼近上面的黑線（使用者要的） */
  margin-top: -0.6rem;
  container: gside / inline-size;
}
.bar-top {
  display: flex;
  flex: none;
  align-items: center;
  gap: 0.8rem;
  font-size: 0.85rem;
}
/* 分頁三格一定排成一排（手機上被擠成兩排過） */
.bar-top > :deep(.tabs) {
  flex: none;
  flex-wrap: nowrap;
}
/* 這一欄窄的時候（手機）收集幾個先收起來，讓分頁跟開關放得下 */
@container gside (max-width: 26rem) {
  .cnt {
    display: none;
  }
  .pk {
    margin-left: auto;
  }
}
.qhead {
  display: flex;
  flex: none;
  flex-direction: column;
  gap: 0.35rem;
}
/* 每個分頁一整塊（換分頁時整塊滑出、新的滑進來） */
.pane {
  display: flex;
  min-height: 0;
  flex: 1;
  flex-direction: column;
  gap: 0.4rem;
}
/* 快捷 4 格＋右邊名字、等級（同一排，省下高度給下面的清單） */
.qrow {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem 1rem;
}
.qinfo {
  display: flex;
  min-width: 0;
  flex: 1;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.3rem;
}
.list {
  min-height: 0;
  flex: 1;
  /* 上下左右留一點，點到的格子彈一下不會被切掉 */
  padding: 0.45rem 0.45rem 0.6rem 0.3rem;
}
.pline {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.3rem 0.7rem;
  min-height: 1.9rem;
}
.tiers {
  display: flex;
  flex: none;
  gap: 0.3rem;
}
.tier {
  flex: none;
  white-space: nowrap;
  padding: 0.12rem 0.5rem;
  border: 0.1rem solid var(--color-ink-3);
  border-radius: 1rem;
  color: var(--color-ink-3);
  font-size: 0.72rem;
  font-weight: 700;
  transition:
    transform 120ms ease,
    background-color 160ms ease;
}
.tier:active {
  transform: scale(0.92);
}
.tier.have {
  border-color: var(--color-ink);
  color: var(--color-ink);
}
.tier.have.t2 {
  background: color-mix(in srgb, var(--color-yellow) 55%, var(--color-card));
}
.tier.have.t3 {
  background: linear-gradient(90deg, #ffb3b3, #ffe28a, #a8e6b0, #a9c8ff, #e0b3ff);
  color: var(--color-ink);
}
.tier.cur {
  outline: 0.14rem solid var(--color-red);
  outline-offset: 0.08rem;
}
/* 等級小點：右下角 */
.dots {
  position: absolute;
  right: 0.05rem;
  bottom: 0.02rem;
  display: flex;
  gap: 0.08rem;
  pointer-events: none;
}
.dots i {
  width: 0.32rem;
  height: 0.32rem;
  border: 0.06rem solid var(--color-ink);
  border-radius: 50%;
  background: var(--color-card);
}
.dots i.on {
  background: var(--color-ink-3);
}
.dots.t2 i.on {
  background: var(--color-yellow);
}
.dots.t3 i.on {
  background: var(--color-red);
}
.dots.big {
  position: static;
  gap: 0.25rem;
}
.dots.big i {
  width: 0.7rem;
  height: 0.7rem;
  border-width: 0.1rem;
}
/* 頭像零件 */
.prow + .prow {
  margin-top: 0.5rem;
}
.opts {
  display: flex;
  flex-wrap: wrap;
  gap: 0.3rem;
}
.opt {
  display: flex;
  width: 3.6rem;
  flex-direction: column;
  align-items: center;
  gap: 0.05rem;
  padding: 0.2rem 0.1rem;
  border: 0.1rem solid transparent;
  border-radius: 0.35rem;
  transition: transform 140ms ease;
}
.opt:active {
  transform: scale(0.92);
}
.opt.on {
  border-color: var(--color-ink);
  background: var(--color-card);
}
.opt.sel {
  border-color: var(--color-red);
}
.oav {
  display: block;
  width: 2.5rem;
  height: 2.5rem;
}
.oav :deep(svg) {
  display: block;
  width: 100%;
  height: 100%;
}
.opt.locked .oav {
  opacity: 0.3;
  filter: grayscale(1);
}
.on-name {
  display: flex;
  align-items: center;
  max-width: 100%;
  overflow: hidden;
  color: var(--color-ink-2);
  font-size: 0.6rem;
  /* 字距收窄：四個字＋鎖頭要放得下（v1.2.8，以前「單片眼鏡」「小惡魔角」被切掉） */
  letter-spacing: 0.02em;
  white-space: nowrap;
}
.ont {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}
/* 英文名字比較長：照單字換兩行、字小一點，每格一樣高 */
html.en .on-name {
  min-height: 2.3em;
  font-size: 0.52rem;
  letter-spacing: 0;
  line-height: 1.15;
  white-space: normal;
}
html.en .ont {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  text-align: center;
}
/* 英文版鎖頭不放在名字前面（頭像本身已經變灰），名字才放得下 */
html.en .on-name .lk {
  display: none;
}
.opt.locked .on-name {
  color: var(--color-ink-3);
}
.lk {
  width: 0.7rem;
  height: 0.7rem;
  flex: none;
}
/* 牌背：每格一樣寬，牌、名字都置中；鎖、使用中、等級點都貼在牌上（不跑到格子外面） */
.backs {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(4.1rem, 1fr));
  gap: 0.45rem 0.35rem;
}
.bk {
  display: flex;
  min-width: 0;
  flex-direction: column;
  align-items: center;
  gap: 0.2rem;
  padding: 0.3rem 0.2rem 0.25rem;
  border: 0.1rem solid transparent;
  border-radius: 0.35rem;
  transition:
    transform 140ms ease,
    background-color 160ms ease;
}
.bk:active {
  transform: scale(0.94);
}
.bcard {
  position: relative;
  display: block;
  width: min(100%, 3.5rem);
}
.bcard > svg.obj {
  display: block;
  width: 100%;
  transition:
    filter 160ms ease,
    opacity 160ms ease;
}
/* 還沒抽到的：顏色留著、蒙一層淡淡的灰（v1.2.7 使用者要的），鎖頭照常清楚 */
.bk:not(.have) .bcard > svg.obj {
  filter: grayscale(0.6) brightness(0.97);
  opacity: 0.72;
}
/* 還沒抽到的牌背也看得到原本的顏色（v1.2.0 使用者要的），左下角一個小鎖 */
.blk {
  position: absolute;
  left: -0.25rem;
  bottom: -0.2rem;
  display: grid;
  width: 1.15rem;
  height: 1.15rem;
  place-items: center;
  border: 0.09rem solid var(--color-ink);
  border-radius: 50%;
  background: var(--color-card);
  color: var(--color-ink-2);
}
.blk :deep(svg) {
  width: 0.7rem;
  height: 0.7rem;
}
.bk.sel {
  border-color: var(--color-red);
}
.bk.on {
  background: var(--color-card);
}
.bn {
  max-width: 100%;
  overflow: hidden;
  color: var(--color-ink-2);
  font-size: 0.66rem;
  font-weight: 700;
  line-height: 1.2;
  text-align: center;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.bk:not(.have) .bn {
  color: var(--color-ink-3);
}
.use {
  position: absolute;
  left: 50%;
  top: -0.35rem;
  padding: 0 0.3rem;
  background: var(--color-red);
  color: var(--on-accent);
  font-size: 0.55rem;
  white-space: nowrap;
  transform: translateX(-50%);
}
.bk .dots {
  right: -0.2rem;
  bottom: -0.2rem;
}
.sh {
  color: var(--color-ink-3);
}
.qslots {
  display: flex;
  align-items: flex-end;
  gap: 0.5rem;
}
.qs {
  position: relative;
  display: grid;
  width: 3.3rem;
  height: 3.3rem;
  place-items: center;
  border: 0.13rem solid var(--color-ink);
  background: var(--color-card);
  box-shadow: 0.16rem 0.16rem 0 var(--color-ink);
  transition:
    transform 140ms ease,
    box-shadow 140ms ease,
    border-color 160ms ease;
}
.qs.on {
  border-color: var(--color-red);
  box-shadow: 0.16rem 0.16rem 0 var(--color-red);
  transform: translateY(-0.14rem);
}
.qs:active {
  transform: translate(0.12rem, 0.12rem);
  box-shadow: 0.04rem 0.04rem 0 var(--color-ink);
}
.qn {
  position: absolute;
  left: 0.22rem;
  top: 0.05rem;
  font-size: 0.65rem;
  color: var(--color-ink-3);
}
.qd {
  right: 0.15rem;
  bottom: 0.12rem;
}
.qs.on .qn {
  color: var(--color-red);
}
.qi {
  display: block;
  width: 2.2rem;
  height: 2.2rem;
}
.cnt {
  margin-left: auto;
  white-space: nowrap;
  color: var(--color-ink-3);
}
.cnt b {
  color: var(--color-ink);
}
.pname {
  min-height: 1.4em;
  font-size: 1rem;
}
.pname.dim {
  color: var(--color-ink-3);
  font-size: 0.85rem;
}
.grp + .grp {
  margin-top: 0.35rem;
}
.gk {
  margin-bottom: 0.1rem;
  color: var(--color-ink-3);
  font-size: 0.66rem;
}
.coll {
  display: grid;
  /* 一格至少 2.1rem，比原本一排 10 個大一點（使用者嫌 10 個太小、3rem 又太大）；排不下就多幾排，清單自己捲 */
  grid-template-columns: repeat(auto-fill, minmax(2.1rem, 1fr));
  gap: 0.35rem;
  max-width: 40rem;
}
.gi {
  position: relative;
  aspect-ratio: 1;
  padding: 0.08rem;
  border: 0.1rem solid transparent;
  border-radius: 0.3rem;
  transition:
    transform 140ms ease,
    background-color 160ms ease;
}
.gi :deep(svg) {
  display: block;
  width: 100%;
  height: 100%;
  /* 圖示本身在 40 格的畫布裡留了邊，放大一點填滿格子 */
  transform: scale(1.3);
  opacity: 0.22;
  filter: grayscale(1) brightness(0.25);
}
.gi.have :deep(svg) {
  opacity: 1;
  filter: none;
}
.gi.sel {
  border-color: var(--color-red);
}
.gi:active {
  transform: scale(0.9);
}
.rl {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  padding-left: 1.1rem;
  list-style: disc;
  font-size: 0.92rem;
}
/* 點到的格子彈一下（換道具、零件、牌背時；只播一次） */
.gi.sel,
.opt.sel,
.bk.sel {
  animation: pick 0.34s var(--ease-back);
}
@keyframes pick {
  0% {
    transform: scale(0.9);
  }
  60% {
    transform: scale(1.04);
  }
  100% {
    transform: none;
  }
}
/* 換分頁：舊的往左滑出淡掉、新的從右邊滑進來 */
.pane-enter-active {
  transition:
    transform 0.26s var(--ease-out),
    opacity 0.22s ease;
}
.pane-leave-active {
  transition:
    transform 0.16s ease-in,
    opacity 0.16s ease-in;
}
.pane-enter-from {
  transform: translateX(1.6rem);
  opacity: 0;
}
.pane-leave-to {
  transform: translateX(-1.2rem);
  opacity: 0;
}
/* 中間的牌背：換的時候翻過去再翻回來 */
.flip-enter-active {
  transition: transform 0.24s var(--ease-out);
}
.flip-leave-active {
  transition: transform 0.16s ease-in;
}
.flip-enter-from {
  transform: rotateY(-90deg);
}
.flip-leave-to {
  transform: rotateY(90deg);
}
/* 中間的頭像：換零件時縮一下、彈出來 */
.pop-enter-active {
  transition: transform 0.32s var(--ease-back);
}
.pop-leave-active {
  transition:
    transform 0.12s ease-in,
    opacity 0.12s ease-in;
}
.pop-enter-from {
  transform: scale(0.6) rotate(-8deg);
}
.pop-leave-to {
  transform: scale(0.85);
  opacity: 0;
}
.swap-enter-active,
.swap-leave-active {
  transition:
    transform 0.16s ease,
    opacity 0.16s ease;
}
.swap-enter-from {
  transform: translateY(0.5rem) scale(0.6);
  opacity: 0;
}
.swap-leave-to {
  transform: translateY(-0.4rem) scale(0.6);
  opacity: 0;
}
.nm-enter-active,
.nm-leave-active {
  transition:
    transform 0.16s ease,
    opacity 0.16s ease;
}
.nm-enter-from {
  transform: translateY(0.4rem);
  opacity: 0;
}
.nm-leave-to {
  transform: translateY(-0.3rem);
  opacity: 0;
}

/* ── 全螢幕動畫 ── */
.gx {
  position: fixed;
  inset: 0;
  z-index: 960;
  overflow: hidden;
}
.bg {
  position: absolute;
  inset: 0;
  /* 光芒外圈淡成紙色，背景也要是同一個紙色，不然看得到一圈邊 */
  background: var(--color-paper);
  opacity: 0;
  will-change: opacity;
}
.stagebox {
  position: absolute;
  inset: 0;
}
.mach {
  position: absolute;
  inset: 0;
  width: 10em;
  height: 14.2em;
  margin: auto;
  font-size: min(5.4vh, 6.4vw);
  will-change: transform, opacity;
}
.center {
  position: absolute;
  inset: 0;
  width: 9rem;
  height: 9rem;
  margin: auto;
  transform: translateY(-1.6rem);
  pointer-events: none;
}
.center > * {
  position: absolute;
  inset: 0;
  margin: auto;
}
.center > .rays {
  inset: -9rem;
  border-radius: 50%;
  background:
    radial-gradient(circle, transparent 0 14%, var(--color-paper) 68%),
    repeating-conic-gradient(color-mix(in srgb, var(--cc, var(--color-yellow)) 45%, var(--color-paper)) 0deg 9deg, transparent 9deg 24deg);
  opacity: 0;
  will-change: transform, opacity;
}
.flash {
  width: 7rem;
  height: 7rem;
  border-radius: 50%;
  background: var(--color-yellow);
  opacity: 0;
  will-change: transform, opacity;
}
.cf {
  width: 8px;
  height: 6px;
  border: 1.2px solid var(--color-ink);
  opacity: 0;
  will-change: transform, opacity;
}
.prize {
  display: block;
  width: 6.8rem;
  height: 6.8rem;
  opacity: 0;
  will-change: transform, opacity;
}
.prize :deep(svg) {
  display: block;
  width: 100%;
  height: 100%;
}
/* 牌背是直的，照牌的比例 */
.prize.c-back {
  width: 4.9rem;
}
.aura,
.sring {
  width: 9rem;
  height: 9rem;
  border-radius: 50%;
  opacity: 0;
  will-change: transform, opacity;
}
.aura {
  background: conic-gradient(#ff8a8a, #ffd36b, #8fe0a0, #8fb8ff, #d79bff, #ff8a8a);
  filter: blur(6px);
}
.sring {
  border: 0.35rem solid transparent;
  background:
    linear-gradient(var(--color-paper), var(--color-paper)) padding-box,
    conic-gradient(#ff8a8a, #ffd36b, #8fe0a0, #8fb8ff, #d79bff, #ff8a8a) border-box;
  mask: radial-gradient(circle, transparent 60%, #000 61%);
}
.center > .glint {
  inset: auto;
  width: 1.2rem;
  height: 1.2rem;
  margin: 0;
  opacity: 0;
  will-change: transform, opacity;
}
.stamp {
  inset: -0.4rem -2.4rem auto auto;
  margin: 0;
  padding: 0.15rem 0.6rem;
  border: 0.18rem solid var(--color-ink);
  background: linear-gradient(90deg, #ffb3b3, #ffe28a, #a8e6b0, #a9c8ff, #e0b3ff);
  box-shadow: 0.15rem 0.15rem 0 var(--color-ink);
  color: var(--color-ink);
  font-size: 1.1rem;
  white-space: nowrap;
  opacity: 0;
  will-change: transform, opacity;
}
.done .stamp {
  opacity: 1;
  transform: rotate(-8deg);
}
.cat {
  color: var(--color-ink-3);
  font-size: 0.7rem;
  letter-spacing: 0.1em;
}
.cap {
  width: 7.5rem;
  height: 7.5rem;
  opacity: 0;
  will-change: transform, opacity;
}
.cap .h {
  position: absolute;
  left: 0;
  width: 100%;
  height: 50%;
  border: 0.24rem solid var(--color-ink);
  will-change: transform, opacity;
}
.cap .h.t {
  top: 0;
  border-bottom-width: 0.12rem;
  border-radius: 7.5rem 7.5rem 0 0;
}
.cap .h.b {
  bottom: 0;
  border-top-width: 0.12rem;
  border-radius: 0 0 7.5rem 7.5rem;
  background: var(--color-card);
}
.done .prize,
.done .rays {
  opacity: 1;
}
.txt {
  position: absolute;
  left: 0;
  right: 0;
  top: calc(50% + 3.4rem);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.3rem;
  opacity: 0;
  transform: translateY(0.8rem);
  transition:
    opacity 0.3s,
    transform 0.4s var(--ease-back);
  pointer-events: none;
}
.done .txt {
  opacity: 1;
  transform: none;
  pointer-events: auto;
}
.nm2 {
  font-size: 1.7rem;
}
/* 結果的字一行行彈上來 */
.done:not(.closing) .txt > * {
  animation: txtin 0.42s var(--ease-back) both;
}
.done .txt > :nth-child(2) {
  animation-delay: 0.07s;
}
.done .txt > :nth-child(3) {
  animation-delay: 0.14s;
}
.done .txt > :nth-child(4) {
  animation-delay: 0.2s;
}
.done .txt > :nth-child(5) {
  animation-delay: 0.27s;
}
@keyframes txtin {
  from {
    transform: translateY(0.9rem) scale(0.9);
    opacity: 0;
  }
}
.tag {
  color: var(--color-ink-2);
}
.tag.fresh {
  padding: 0.1rem 0.5rem;
  background: var(--color-yellow);
  color: var(--on-yellow);
}
.acts {
  display: flex;
  gap: 0.7rem;
  margin-top: 0.5rem;
}
.closing .txt {
  opacity: 0;
  transform: translateY(1.2rem);
  transition:
    opacity 0.22s ease-in,
    transform 0.26s ease-in;
  pointer-events: none;
}
.closing {
  pointer-events: none;
}
/* 打開那一下：整個畫面亮一下、兩圈墨黑衝擊波 */
.white {
  position: absolute;
  inset: 0;
  background: color-mix(in srgb, var(--color-yellow) 45%, white);
  opacity: 0;
  pointer-events: none;
  will-change: opacity;
}
.center > .wave {
  width: 6rem;
  height: 6rem;
  border: 0.22rem solid var(--color-ink);
  border-radius: 50%;
  opacity: 0;
  will-change: transform, opacity;
}
.center > .wave + .wave {
  border-color: var(--cc);
  border-width: 0.35rem;
}
/* 快打開時殼後面透出來的光芒（類別色） */
.center > .leak {
  inset: -3.5rem;
  border-radius: 50%;
  background:
    radial-gradient(circle, transparent 0 30%, var(--color-paper) 70%),
    repeating-conic-gradient(color-mix(in srgb, var(--cc) 60%, white) 0deg 7deg, transparent 7deg 22deg);
  opacity: 0;
  will-change: transform, opacity;
}
/* 殼的接縫透出的光 */
.cap .seam {
  position: absolute;
  left: -8%;
  top: 50%;
  width: 116%;
  height: 0.5rem;
  margin-top: -0.25rem;
  border-radius: 1rem;
  background: radial-gradient(closest-side, white, color-mix(in srgb, var(--color-yellow) 80%, white) 55%, transparent);
  opacity: 0;
  will-change: transform, opacity;
}
@media (max-height: 430px) {
  .center {
    width: 7rem;
    height: 7rem;
    transform: translateY(-2.2rem);
  }
  .center > .rays {
    inset: -7rem;
  }
  .cap {
    width: 5.8rem;
    height: 5.8rem;
  }
  .prize {
    width: 5.2rem;
    height: 5.2rem;
  }
  .txt {
    top: calc(50% + 1.6rem);
  }
  .nm2 {
    font-size: 1.4rem;
  }
}
</style>

<script setup lang="ts">
// 轉蛋頁（v1.1.0 使用者要的）：左邊扭蛋機（點數燈在機身上，點機器＝轉把手抽一次）、中間自己的頭像、
// 右邊長按頭像的 4 格快捷＋30 個道具（點道具：看名字、朝自己的頭像丟一顆試試；有選一格快捷就換上去，不自動跳下一格）。
// 標題旁小 i ＝規則；右上角是點數。
// 抽一次是全螢幕動畫（約 4.8 秒），所有零件一開始就排好時間（Web Animations 的 delay），中途不跑 JS、只動 transform／opacity：
//   機器從頁面上的位置放大到畫面中間 → 5 顆硬幣從點數燈一顆顆跳進投幣口 → 把手轉一圈、玻璃罩裡的扭蛋翻滾、機身抖
//   → 扭蛋從出口掉出來彈兩下 → 機器往下退場、扭蛋飛到中間放大轉一圈 → 抖三下 → 打開：上半殼飛走、下半殼掉、閃光＋光芒、道具彈出、彩紙
//   → 名字、新的／重複 →「收下／再抽一次」。減少動態：直接顯示結果。
import { computed, nextTick, onBeforeUnmount, ref } from 'vue'
import { gacha, hasToss, pull, type PullResult } from '@/core/gacha'
import { launchToss, tossSave, tossSlots } from '@/core/toss'
import { myLook, profile } from '@/core/profile'
import { playSound, type Sound as SfxName } from '@/core/audio'
import { reducedMotion } from '@/core/motion'
import { GACHA_CAP_COLORS, GACHA_COST, TOSS_ITEMS, TOSS_SLOTS, tossItem } from '@/data/tossItems'
import { S } from '@/data/strings'
import type { Mood } from '@/ui/art/look'
import Avatar from '@/ui/art/Avatar.vue'
import Btn from '@/ui/Btn.vue'
import Dialog from '@/ui/Dialog.vue'
import GachaMachine from '@/ui/GachaMachine.vue'
import Page from '@/ui/Page.vue'
import TossIcon from '@/ui/toss/TossIcon.vue'

const T = S.gacha
/** 道具分兩類排（v1.1.4 使用者要的）：會散開的（水果、蛋、蛋糕…）、友善的 */
const KINDS = ['fruit', 'friendly'] as const
const owned = computed(() => TOSS_ITEMS.filter((t) => gacha.owned.includes(t.id)).length)
const pulls = computed(() => Math.floor(gacha.points / GACHA_COST))
/** 機身上的點數燈：這一次還差幾點（夠抽就全亮） */
const pips = computed(() => (pulls.value > 0 ? GACHA_COST : gacha.points % GACHA_COST))
const rulesOpen = ref(false)

// ── 4 格快捷＋道具 ──
tossSlots() // 補齊 4 格、清掉沒有的
const slotSel = ref<number | null>(null)
const picked = ref<string | null>(null)
const pickedName = computed(() => {
  const id = picked.value
  if (!id) return ''
  return hasToss(id) ? S.toss.items[id] : `${S.toss.items[id]}・${T.locked}`
})
function pickSlot(i: number) {
  playSound('tap')
  slotSel.value = slotSel.value === i ? null : i
  picked.value = tossSave.slots[i] ?? null
}
const meAv = ref<HTMLElement>()
const react = ref<Mood | null>(null)
let reactTimer = 0
function pickItem(id: string, ev: MouseEvent) {
  picked.value = id
  // 選了一格快捷就換上去（已經在別格就對調）；換完停在同一格。還沒抽到的不能放進快捷，但一樣可以丟丟看
  const i = slotSel.value
  if (i !== null && hasToss(id)) {
    const slots = tossSave.slots.slice()
    const j = slots.indexOf(id)
    if (j !== i) {
      if (j >= 0) slots[j] = slots[i]
      slots[i] = id
      tossSave.slots = slots
    }
  }
  // 朝自己的頭像丟一顆試試
  const to = meAv.value?.getBoundingClientRect()
  if (!to) return
  const from = (ev.currentTarget as HTMLElement).getBoundingClientRect()
  launchToss(id, from, to, () => {
    react.value = tossItem(id)!.mood
    window.clearTimeout(reactTimer)
    reactTimer = window.setTimeout(() => (react.value = null), 1800)
  })
}

// ── 抽 ──
const pageMachine = ref<HTMLElement>()
const gx = ref<HTMLElement>()
const busy = ref(false)
const show = ref<{ res: PullResult; color: string; stage: 'run' | 'done'; closing: boolean } | null>(null)
const CONFETTI = 26
const CF_COLORS = ['var(--color-red)', 'var(--color-yellow)', 'var(--color-blue)', 'var(--color-green)', 'var(--color-card)']

let alive = true
const anims: Animation[] = []
const timers: number[] = []
onBeforeUnmount(() => {
  alive = false
  anims.forEach((a) => a.cancel())
  timers.forEach((t) => window.clearTimeout(t))
  window.clearTimeout(reactTimer)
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
  const res = pull()
  if (!res) return
  busy.value = true
  anims.splice(0).forEach((a) => a.cancel())
  const color = GACHA_CAP_COLORS[Math.floor(Math.random() * GACHA_CAP_COLORS.length)]
  show.value = { res, color, stage: 'run', closing: false }
  await nextTick()
  const root = gx.value
  if (!alive || !root) return
  if (reducedMotion()) {
    show.value.stage = 'done'
    busy.value = false
    playSound(res.fresh ? 'win' : 'reveal')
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
  sfx(0, 'whoosh')

  // 1. 5 顆硬幣從點數燈一顆顆跳進投幣口（0.65～1.35 秒）
  const coins = qa('.gm-coin')
  const lits = qa('.gm-pip .lit')
  coins.forEach((c, i) => {
    const t = 650 + i * 110
    const dx = 7.96 - (1.625 + i * 1.27)
    run(c, [
      { transform: 'translate(0, 0) scale(.6)', opacity: 0 },
      { transform: 'translate(0, -0.5em) scale(1.1)', opacity: 1, offset: 0.18 },
      { transform: `translate(${dx * 0.55}em, -2.2em) scale(1)`, opacity: 1, offset: 0.55 },
      { transform: `translate(${dx}em, 0.1em) scale(.55)`, opacity: 1, offset: 0.92 },
      { transform: `translate(${dx}em, 0.35em) scale(.4)`, opacity: 0 },
    ], t, 480, 'cubic-bezier(.3,0,.5,1)')
    run(lits[i], [{ opacity: 1 }, { opacity: 0 }], t, 140, 'ease-out')
    sfx(t + 420, 'tick')
  })

  // 2. 把手轉一圈（分兩段、有段落感），扭蛋在罩裡翻滾、機身抖（1.35～2.35 秒）
  const T2 = 1350
  run(q('.gm-knob'), [
    { transform: 'rotate(0deg)' },
    { transform: 'rotate(195deg)', offset: 0.42 },
    { transform: 'rotate(180deg)', offset: 0.52 },
    { transform: 'rotate(378deg)', offset: 0.9 },
    { transform: 'rotate(360deg)' },
  ], T2, 1000)
  sfx(T2 + 100, 'tick')
  sfx(T2 + 420, 'tick')
  sfx(T2 + 800, 'tick')
  const jit: Keyframe[] = []
  for (let i = 0; i <= 10; i++) jit.push({ transform: i === 0 || i === 10 ? 'translate(0, 0) rotate(0deg)' : `translate(${rnd(-0.09, 0.09)}em, ${rnd(-0.07, 0.07)}em) rotate(${rnd(-0.7, 0.7)}deg)` })
  run(q('.gm-shake'), jit, T2, 1000, 'linear')
  for (const b of qa('.gm-ball')) {
    const fr: Keyframe[] = [{ transform: 'translate(0, 0) rotate(0deg)' }]
    let r = 0
    for (let i = 1; i <= 3; i++) {
      r += rnd(-160, 160)
      fr.push({ transform: `translate(${rnd(-0.8, 0.8)}em, ${rnd(-1, 0.5)}em) rotate(${r}deg)` })
    }
    fr.push({ transform: `translate(${rnd(-0.25, 0.25)}em, ${rnd(-0.1, 0.15)}em) rotate(${r + rnd(-40, 40)}deg)` })
    run(b, fr, T2 + rnd(0, 120), 1000 - rnd(0, 120), 'ease-in-out')
  }
  sfx(T2 + 250, 'shuffle')

  // 3. 扭蛋從出口掉出來彈兩下（2.35～2.9 秒）
  const T3 = 2350
  run(mcap, [
    { transform: 'translate(-0.6em, -1.3em) scale(.6)', opacity: 0 },
    { transform: 'translate(0, 0) scale(1.1, .88)', opacity: 1, offset: 0.38 },
    { transform: 'translate(0, -0.6em) scale(.96, 1.05)', opacity: 1, offset: 0.6 },
    { transform: 'translate(0, 0) scale(1.04, .95)', opacity: 1, offset: 0.8 },
    { transform: 'translate(0, -0.12em) scale(1)', opacity: 1, offset: 0.9 },
    { transform: 'translate(0, 0) scale(1)', opacity: 1 },
  ], T3, 550, 'ease-out')
  sfx(T3 + 200, 'piece')
  sfx(T3 + 400, 'stone')

  // 4. 機器往下退場，扭蛋飛到中間放大、轉一圈（2.9～3.6 秒）
  const T4 = 2900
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
  sfx(T4, 'whoosh')

  // 5. 抖三下，一次比一次大（3.6～4.3 秒）
  const T5 = 3600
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
  sfx(T5 + 40, 'tick')
  sfx(T5 + 300, 'tick')
  sfx(T5 + 560, 'tick')

  // 6. 打開（4.3 秒）
  const T6 = 4300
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
  for (const c of qa('.cf')) {
    const ang = rnd(0, Math.PI * 2)
    const d = rnd(130, 300)
    const x = Math.cos(ang) * d
    const y = Math.sin(ang) * d
    const r = rnd(-900, 900)
    run(c, [
      { transform: 'translate(0, 0) rotate(0deg) scale(.4)', opacity: 1 },
      { transform: `translate(${x * 0.8}px, ${y * 0.8 - 30}px) rotate(${r * 0.6}deg) scale(1)`, opacity: 1, offset: 0.45 },
      { transform: `translate(${x}px, ${y + rnd(60, 140)}px) rotate(${r}deg) scale(.8)`, opacity: 0 },
    ], T6 + rnd(0, 80), rnd(1000, 1700), 'cubic-bezier(.15,.7,.4,1)')
  }
  sfx(T6, res.fresh ? 'win' : 'reveal')
  if (res.fresh) sfx(T6 + 250, 'chime')

  // 7. 名字、按鈕
  at(T6 + 480, () => {
    if (show.value) show.value.stage = 'done'
    busy.value = false
  })
}

/** 收下：整層往下沉、淡掉 */
async function closeShow() {
  if (!show.value || show.value.closing || show.value.stage !== 'done') return
  show.value.closing = true
  playSound('tap')
  await new Promise((r) => window.setTimeout(r, reducedMotion() ? 0 : 280))
  if (!alive) return
  anims.splice(0).forEach((a) => a.cancel())
  show.value = null
}
async function again() {
  await closeShow()
  if (alive) doPull()
}
</script>

<template>
  <Page :title="T.title" label="GACHA" :num="T.pts(gacha.points)">
    <template #head>
      <button class="info rise" style="--i: 2" :aria-label="T.rules" @click="rulesOpen = true">{{ T.rules }}</button>
    </template>
    <div class="wrap">
      <!-- 扭蛋機：點了就抽 -->
      <div class="stage rise" style="--i: 1">
        <button class="mbtn" :class="{ gone: show }" :disabled="pulls < 1 || busy" :aria-label="T.turn" @click="doPull">
          <span ref="pageMachine" class="mm"><GachaMachine :pips="pips" :ready="pulls > 0" /></span>
        </button>
        <p class="t-label hint" :class="{ go: pulls > 0 }">{{ pulls > 0 ? T.turn : T.need(GACHA_COST - pips) }}</p>
      </div>

      <!-- 自己的頭像（道具丟過來試試） -->
      <div class="me rise" style="--i: 2">
        <span ref="meAv" class="av"><Avatar :look="myLook()" :mood="react ?? 'idle'" /></span>
        <span v-if="profile.name" class="t-black nm">{{ profile.name }}</span>
      </div>

      <!-- 快捷 4 格＋道具 -->
      <section class="side rise" style="--i: 3">
        <p class="t-label sh">{{ T.slotsHint }}</p>
        <div class="qslots">
          <button v-for="i in TOSS_SLOTS" :key="i" class="qs" :class="{ on: slotSel === i - 1 }" :aria-label="tossSave.slots[i - 1] ? S.toss.items[tossSave.slots[i - 1]!] : String(i)" @click="pickSlot(i - 1)">
            <span class="t-slab qn">{{ i }}</span>
            <Transition name="swap" mode="out-in">
              <span :key="tossSave.slots[i - 1] ?? 'none'" class="qi"><TossIcon v-if="tossSave.slots[i - 1]" :id="tossSave.slots[i - 1]!" /></span>
            </Transition>
          </button>
          <p class="t-label cnt">{{ T.collection }} <b class="t-black">{{ T.count(owned, TOSS_ITEMS.length) }}</b></p>
        </div>
        <Transition name="nm" mode="out-in">
          <p :key="picked ?? ''" class="t-black pname" :class="{ dim: !picked }">{{ picked ? pickedName : T.pick }}</p>
        </Transition>
        <div v-for="k in KINDS" :key="k" class="grp">
          <p class="t-label gk">{{ T.kind[k] }}</p>
          <div class="coll">
          <button
            v-for="t in TOSS_ITEMS.filter((x) => x.kind === k)"
            :key="t.id"
            class="gi"
            :class="{ have: gacha.owned.includes(t.id), sel: picked === t.id }"
            :aria-label="S.toss.items[t.id]"
            @click="pickItem(t.id, $event)"
          >
            <TossIcon :id="t.id" />
          </button>
        </div>
        </div>
      </section>
    </div>

    <Teleport to="body">
      <Dialog :open="rulesOpen" wide :title="T.rulesTitle" label="GACHA" tone="ink" close-x @close="rulesOpen = false">
        <ul class="rl">
          <li v-for="(l, i) in T.rulesLines" :key="i">{{ l }}</li>
        </ul>
      </Dialog>
    </Teleport>

    <!-- 抽：全螢幕動畫 -->
    <Teleport to="body">
      <div v-if="show" ref="gx" class="gx" :class="{ closing: show.closing, done: show.stage === 'done' }" @click.self="closeShow">
        <div class="bg" />
        <div class="mach"><GachaMachine :pips="GACHA_COST" coins :cap-color="show.color" /></div>
        <div class="center">
          <span class="rays" />
          <span class="flash" />
          <i v-for="n in CONFETTI" :key="n" class="cf" :style="{ background: CF_COLORS[n % CF_COLORS.length], width: `${6 + (n % 4) * 2}px`, height: `${4 + (n % 3) * 3}px` }" />
          <span class="prize obj"><TossIcon :id="show.res.id" /></span>
          <span class="cap">
            <span class="h t" :style="{ background: show.color }" />
            <span class="h b" />
          </span>
        </div>
        <div class="txt">
          <p class="t-black nm2">{{ S.toss.items[show.res.id] }}</p>
          <p class="t-label tag" :class="{ fresh: show.res.fresh }">{{ show.res.fresh ? T.fresh : T.dup(show.res.refund) }}</p>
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
.mbtn.gone {
  opacity: 0;
}
.mm {
  display: block;
  /* 機器 10 × 14.2 em，照這一欄的高度、寬度放得下 */
  font-size: min(5.9cqh, 8.6cqw, 1.45rem);
}
.hint {
  margin-top: 0.35rem;
  color: var(--color-ink-3);
  white-space: nowrap;
}
.hint.go {
  color: var(--color-red);
}
/* ── 自己的頭像 ── */
.me {
  display: flex;
  width: 14%;
  flex: none;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.4rem;
}
.av {
  display: block;
  width: min(100%, 7.5rem);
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
.side {
  display: flex;
  min-width: 0;
  flex: 1;
  flex-direction: column;
  justify-content: center;
  gap: 0.45rem;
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
  /* 30 個排成 3 排，一格大一點（使用者嫌太小） */
  grid-template-columns: repeat(10, 1fr);
  gap: 0.3rem;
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
    repeating-conic-gradient(color-mix(in srgb, var(--color-yellow) 75%, var(--color-paper)) 0deg 9deg, transparent 9deg 24deg);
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
.closing {
  opacity: 0;
  transition: opacity 0.26s ease-in;
}
.closing .txt {
  transform: translateY(1.2rem);
  transition: transform 0.26s ease-in;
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

<script setup lang="ts">
// 對局外框：開始前先看有沒有「保存進度並退出」留下的存檔。
// 有的話先問要不要接著玩；遊戲要保存時，把它給的資料存起來再離開。
import { lang } from '@/core/lang'
import { gamePrefs, settings } from '@/core/settings'
import { onBeforeUnmount, onMounted, provide, ref, watch } from 'vue'
import { revealLaunch, startExit } from '@/core/launch'
import { reducedMotion } from '@/core/motion'
import { back, go, resetTo } from '@/core/nav'
import { leaveRoom, online } from '@/core/online'
import { leaveMid, liveMatch, liveOver, rejoinMatch } from '@/core/onlineMatch'
import { runTurbo } from '@/core/turbo'
import { GRACE_AFTER_MS } from '@/core/grace'
import { canHotseat, hotFace, hotseatPick } from '@/core/hotseat'
import { autoplayPick, canAutoplay } from '@/core/autoplay'
import { clearResume, flushResume, getResume, resumeSlot, setResume } from '@/core/resume'
import { S } from '@/data/strings'
import { resolveOptions } from '@/games/options'
import { getGame } from '@/games/registry'
import { cpuTossLive } from '@/core/toss'
import Btn from '@/ui/Btn.vue'
import Dialog from '@/ui/Dialog.vue'

const props = defineProps<{ gameId: string }>()
const game = getGame(props.gameId)
/** 連線對戰（在房間裡開的局）：不讀、也不存「沒玩完的紀錄」，大家都從新的一局開始 */
const onlineMatch = !!online.room
/** 同機雙打（模式選單選了兩人、這個玩法支援、不在連線房間裡）：不問、不存「沒玩完的紀錄」；步步為營只有兩人 */
const hot = !onlineMatch && hotseatPick.value && canHotseat(props.gameId)
/** 觀賞電腦對戰：兩邊都是電腦，只能看（不問、不存「沒玩完的紀錄」、不記戰績、沒有倒數） */
const auto = !onlineMatch && !hot && autoplayPick.value && canAutoplay(props.gameId)
// 電腦會不會丟玩家：只有單人對電腦（v1.1.12）
const cpuOn = !onlineMatch && !hot && !auto
cpuTossLive.value = cpuOn
onMounted(() => (cpuTossLive.value = cpuOn))
onBeforeUnmount(() => (cpuTossLive.value = false))
/** 觀賞電腦對戰的棋類：不選難度，兩邊都用最強的電腦（難度選項的最後一個）；接龍類的難度會影響發牌，照模式選單選的 */
const strongest = (): Record<string, string> => {
  const d = game.settings.find((x) => x.key === 'difficulty')
  return game.category === 'board' && d && d.type !== 'toggle' ? { difficulty: d.choices[d.choices.length - 1].value } : {}
}
const options = ref<Record<string, string | boolean>>(
  hot
    ? { ...resolveOptions(game), hotseat: true, ...(props.gameId === 'quoridor' ? { players: '2' } : {}) }
    : auto
      ? { ...resolveOptions(game), ...strongest(), autoplay: true, timer: false }
      : resolveOptions(game),
)
/** 存檔的格子：同一個玩法不同難度各自一份 */
const slot = resumeSlot(props.gameId, options.value.difficulty)
const saved = onlineMatch || hot || auto ? null : getResume(slot)

// 暫停選單裡改了「不影響公平」的選項（例如棋子樣式）：馬上套用到這一局；其他選項要下一局才生效
watch(
  () => gamePrefs(game.id).options,
  () => {
    const now = resolveOptions(game)
    for (const d of game.settings) if (d.live && options.value[d.key] !== now[d.key]) options.value = { ...options.value, [d.key]: now[d.key] }
  },
  { deep: true },
)
const resume = ref<unknown>(null)
const ready = ref(!saved)

const when = saved ? new Date(saved.savedAt).toLocaleString(lang === 'en' ? 'en-US' : 'zh-TW', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : ''

function continueSaved() {
  if (!saved) return
  options.value = { ...options.value, ...saved.options, graceFirst: Date.now() - saved.savedAt > GRACE_AFTER_MS }
  resume.value = saved.data
  clearResume(slot)
  ready.value = true
}
function startNew() {
  clearResume(slot)
  ready.value = true
}
// ── 切走分頁、離開視窗、關掉分頁：把進度存起來（一定存，下次開這個玩法會問要不要繼續）；設定「自動暫停」開著才暫停 ──
const gameRef = ref<{ pause?: () => void; snapshot?: () => unknown } | null>(null)
function autoPause() {
  const g = gameRef.value
  if (!g || leaving) return
  if (settings.autoPause) g.pause?.()
  if (onlineMatch || hot) return
  const data = g.snapshot?.() ?? null
  if (data) setResume(slot, data, keep())
  else clearResume(slot)
  flushResume()
}
/** 網頁版：按 Esc 暫停（選單已經打開時由選單自己處理） */
function onEsc(e: KeyboardEvent) {
  if (e.key !== 'Escape' || !ready.value || leaving || e.repeat) return
  gameRef.value?.pause?.()
}
function onVisibility() {
  if (document.visibilityState === 'hidden') autoPause()
}
onMounted(() => {
  document.addEventListener('visibilitychange', onVisibility)
  window.addEventListener('keydown', onEsc)
  window.addEventListener('blur', autoPause)
  window.addEventListener('pagehide', autoPause)
})
onBeforeUnmount(() => {
  document.removeEventListener('visibilitychange', onVisibility)
  window.removeEventListener('keydown', onEsc)
  window.removeEventListener('blur', autoPause)
  window.removeEventListener('pagehide', autoPause)
})

// 對局畫面（或「要不要接著玩」的對話框）出現後，揭開進入遊戲的過場
onMounted(() => requestAnimationFrame(() => requestAnimationFrame(revealLaunch)))
// 中途加回連線對局：揭開過場之後，把離開期間的每一步快轉補播，補完恢復正常速度接著玩
onMounted(() => {
  const r = rejoinMatch.value
  const m = liveMatch.value
  rejoinMatch.value = null
  if (!onlineMatch || !r || !m || r.n !== m.n || !r.catchUp) return
  window.setTimeout(() => runTurbo(() => liveMatch.value !== m || m.queue.every((e) => e.seq > r.catchUp)), 900)
})

/** 存檔時不留「第一步不限時」的記號（下次接著玩再依存檔時間決定） */
function keep() {
  const { graceFirst: _, ...rest } = options.value
  return rest
}
function onSave(data: unknown) {
  if (!onlineMatch) setResume(slot, data, keep())
  void leave(true)
}

// ── 連線對局的離開 ──
//   遊戲裡的「離開」（暫停選單、結算後的按鈕）＝離開房間、回到自己的主畫面：
//     還沒打完先跳視窗確認（位子由電腦代打）；打完了直接離開。
//   「回到房間」（結算後「再玩一次」底下的小按鈕）＝照一般離開遊戲的過場回到房間頁。
//   確認視窗放在 App 層（RoomCountdown.vue），這裡只交出「確定離開」要做的事。
function onExit() {
  if (!onlineMatch) return void leave()
  // 對局中離開：確認後離開房間（位子由電腦接手）；打完了：回到房間（走一般的離開過場）
  if (liveMatch.value && !liveOver.value) leaveMid.value = () => void leaveRoomHome()
  else void leave()
}
onBeforeUnmount(() => (leaveMid.value = null))
// 經驗卡上點了剛解鎖的東西（經驗是打完才給的）：照一般的離開過場離開對局，再打開個人資料（連線對局不理，要回房間）
function onProfile(e: Event) {
  if (onlineMatch) return
  const tab = (e as CustomEvent<'titles'>).detail
  void leave().then(() => go({ name: 'profile', tab }))
}
window.addEventListener('obod:profile', onProfile)
onBeforeUnmount(() => window.removeEventListener('obod:profile', onProfile))
// 同機雙打結束：之後的視窗都正著打開
onBeforeUnmount(() => (hotFace.value = 0))
async function leaveRoomHome() {
  leaveMid.value = null
  if (leaving) return
  leaving = true
  await leaveRoom(true)
  resetTo([{ name: 'title' }])
}
provide('onlineExits', { toRoom: () => void leave() })
/** 再玩一次：伺服器開了新的一局（編號換了）→ 遊戲畫面整個換成新的一局 */
const matchKey = () => (onlineMatch ? (liveMatch.value?.n ?? 0) : 0)

/** 離開遊戲：色塊蓋住畫面 → 回到模式選單 → 卡片翻回去、飛回卡片堆（跟進場的翻卡片呼應） */
let leaving = false
async function leave(saved = false) {
  if (leaving) return
  leaving = true
  // 不保存直接離開：把自動存下的進度也刪掉
  if (!saved && !onlineMatch) clearResume(slot)
  if (reducedMotion()) return back()
  const css = getComputedStyle(document.documentElement)
  const color = css.getPropertyValue(game.category === 'cards' ? '--color-red' : '--color-blue').trim()
  await startExit(game.id, color, game.name, game.players)
  back()
}
</script>

<template>
  <component :is="game.component" v-if="ready" :key="matchKey()" ref="gameRef" :game="game" :options="options" :resume="resume" @exit="onExit" @save="onSave" />
  <Dialog v-else open :title="S.common.resumeTitle" :label="game.name" tone="yellow" @close="leave(true)">
    <p class="text-ink-2">{{ S.common.resumeLead(when) }}</p>
    <p class="mt-[0.3rem] text-[0.8rem] text-ink-3">{{ S.common.resumeNewNote }}</p>
    <template #actions>
      <!-- 回上一頁：存檔留著，回到模式選單 -->
      <Btn icon="back" size="sm" @click="leave(true)">{{ S.common.resumeBack }}</Btn>
      <Btn icon="again" size="sm" @click="startNew">{{ S.common.resumeNew }}</Btn>
      <Btn tone="red" icon="play" arrow @click="continueSaved">{{ S.common.resumeContinue }}</Btn>
    </template>
  </Dialog>
</template>

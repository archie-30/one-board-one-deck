// 丟道具的狀態與存檔（obod.toss.v1）：上次選的道具、4 格排法、「長按頭像有更多」提示看過沒。
// 飛行與命中動畫由 App 層的 ui/toss/TossLayer.vue 畫（這裡只排進佇列）。
import { reactive, watch } from 'vue'
import { DEFAULT_TOSS, TOSS_ITEMS, TOSS_MAX_FLIGHTS, TOSS_SLOTS, tossItem } from '@/data/tossItems'
import { fillSlots } from './tossLogic'
import { ownedToss } from './gacha'
import { levelOf, myLook, profile } from './profile'
import type { Opponent } from './opponents'
import type { Look } from '@/ui/art/look'
import { S } from '@/data/strings'
import { settings } from './settings'
import { loadSave, writeSave } from './storage'

interface TossSave {
  /** 最近一次選的道具（點一下頭像就丟這個） */
  last: string
  /** 選單裡 4 格道具的排法（null＝空格，新解鎖的自動補上） */
  slots: (string | null)[]
  /** 「長按頭像有更多」提示顯示過了 */
  hinted: boolean
}

export const tossSave = reactive(loadSave<TossSave>('toss', { last: DEFAULT_TOSS, slots: [], hinted: false }))
watch(tossSave, (v) => writeSave('toss', v), { deep: true })

/** 目前有的道具（一開始的 3 個＋轉蛋抽到的） */
export const unlockedToss = () => TOSS_ITEMS.filter((t) => ownedToss().includes(t.id)).map((t) => t.id)

/** 4 格道具（順便把新解鎖的補進空格、沒解鎖的清掉，存起來） */
export function tossSlots(): (string | null)[] {
  const next = fillSlots(tossSave.slots, unlockedToss(), TOSS_SLOTS)
  if (next.some((v, i) => v !== tossSave.slots[i]) || tossSave.slots.length !== TOSS_SLOTS) tossSave.slots = next
  return next
}

/** 點一下頭像丟的道具：上次選的（沒解鎖就退回番茄） */
export function lastToss(): string {
  return unlockedToss().includes(tossSave.last) && tossItem(tossSave.last) ? tossSave.last : DEFAULT_TOSS
}

/** 開著「不接受互動」就整個關掉 */
export const tossAllowed = () => !settings.noToss

// ── 飛行佇列（TossLayer 拿去畫） ──
export interface TossFlight {
  key: number
  item: string
  from: DOMRect
  to: DOMRect
  /** 命中那一刻（換表情、留污漬） */
  onHit?: () => void
}
export const flights = reactive<TossFlight[]>([])
let seq = 0
export function launchToss(item: string, from: DOMRect, to: DOMRect, onHit?: () => void) {
  flights.push({ key: ++seq, item, from, to, onHit })
  // 連點時太多顆同時在飛：收掉最舊的
  if (flights.length > TOSS_MAX_FLIGHTS) flights.splice(0, flights.length - TOSS_MAX_FLIGHTS)
}
export function landed(key: number) {
  const i = flights.findIndex((f) => f.key === key)
  if (i >= 0) flights.splice(i, 1)
}

// ── 頭像登記：誰的頭像在哪（丟的時候從丟的人的頭像飛到被丟的人的頭像） ──
const avatars = new Map<string, HTMLElement>()
export function registerAvatar(seat: string, el: HTMLElement | null) {
  if (el) avatars.set(seat, el)
  else avatars.delete(seat)
}
export const avatarRect = (seat: string) => avatars.get(seat)?.getBoundingClientRect()

// ── 查看個人資料要的東西 ──
export interface TossInfo {
  name: string
  look: Look
  /** 電腦：個性標籤；真人：沒有 */
  tag?: string
  human?: boolean
  level?: number
  titles?: string[]
}

/** 對手（電腦：名字、個性、頭像；真人：名字、稱號、頭像） */
export function tossInfoOf(op: Opponent, level?: number): TossInfo {
  if (op.human) return { name: op.name, look: op.look, human: true, level, titles: op.tag ? op.tag.split('・') : [] }
  return { name: op.name, look: op.look, tag: op.tag }
}
/** 自己 */
export function myTossInfo(name?: string): TossInfo {
  return {
    name: name || profile.name || S.common.you,
    look: myLook(),
    human: true,
    level: levelOf(profile.xp),
    titles: profile.equipped.map((id) => S.profile.titles[id]?.name).filter(Boolean) as string[],
  }
}

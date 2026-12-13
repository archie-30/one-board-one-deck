// 丟道具的狀態與存檔（obod.toss.v1）：上次選的道具、4 格排法、「長按頭像有更多」提示看過沒。
// 飛行與命中動畫由 App 層的 ui/toss/TossLayer.vue 畫（這裡只排進佇列）。
import { reactive, ref, watch } from 'vue'
import { DEFAULT_TOSS, TOSS_ITEMS, TOSS_MAX_FLIGHTS, TOSS_SLOTS, tossItem } from '@/data/tossItems'
import { fillSlots } from './tossLogic'
import { ownedToss, tossUse } from './gacha'
import { levelOf, myLook, myRec, profile } from './profile'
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
  /** 等級：1 普通（只丟過去）、2 閃亮（命中散開）、3 炫彩（再加飛行軌跡）（v1.1.12） */
  tier: number
}
export const flights = reactive<TossFlight[]>([])
let seq = 0
/** 丟一顆；tier 沒給就照自己這個道具的等級（還沒有的當普通） */
export function launchToss(item: string, from: DOMRect, to: DOMRect, onHit?: () => void, tier = Math.max(1, tossUse(item))) {
  flights.push({ key: ++seq, item, from, to, onHit, tier: Math.max(1, Math.min(3, tier)) })
  // 連點時太多顆同時在飛：收掉最舊的
  if (flights.length > TOSS_MAX_FLIGHTS) flights.splice(0, flights.length - TOSS_MAX_FLIGHTS)
}
export function landed(key: number) {
  const i = flights.findIndex((f) => f.key === key)
  if (i >= 0) flights.splice(i, 1)
}

// ── 連線對局也能丟（v1.1.6 使用者要的）：每顆頭像記它是房間裡的第幾號座位（絕對座位） ──
// 自己丟：照常在自己畫面上飛，再告訴伺服器（伺服器轉給房間裡其他人）；別人丟：照座位找到兩顆頭像、飛過去。
interface NetAvatar {
  el: HTMLElement
  /** 命中時換表情 */
  hit: (item: string) => void
}
const netAvatars = new Map<number, NetAvatar>()
export function registerNetAvatar(net: number, v: NetAvatar | null) {
  if (v) netAvatars.set(net, v)
  else if (netAvatars.get(net)) netAvatars.delete(net)
}
/** 送出去的方法（onlineWs.ts 接上；沒連線就是空的） */
let sender: ((to: number, item: string, lv: number) => void) | null = null
export function setTossSender(fn: ((to: number, item: string, lv: number) => void) | null) {
  sender = fn
}
/** 連點時最多每 0.45 秒送一顆給別人看（自己畫面照常一直丟；伺服器另外也限速） */
const SEND_GAP = 450
let lastSend = 0
export function sendToss(to: number, item: string) {
  const now = performance.now()
  if (!sender || now - lastSend < SEND_GAP) return
  lastSend = now
  sender(to, item, Math.max(1, tossUse(item)))
}
/** 伺服器轉來：from 號座位丟 item 給 to 號座位（lv＝對方那個道具的等級；舊版伺服器、舊版對方沒送就當閃亮） */
export function receiveToss(from: number, to: number, item: string, lv = 2) {
  if (!tossAllowed() || !tossItem(item)) return
  const a = netAvatars.get(from)
  const b = netAvatars.get(to)
  if (!a || !b || !a.el.isConnected || !b.el.isConnected) return
  launchToss(item, a.el.getBoundingClientRect(), b.el.getBoundingClientRect(), () => b.hit(item), lv)
}

// ── 頭像登記：誰的頭像在哪（丟的時候從丟的人的頭像飛到被丟的人的頭像） ──
const avatars = new Map<string, HTMLElement>()
const avatarNet = new Map<string, number>()
export function registerAvatar(seat: string, el: HTMLElement | null, net?: number) {
  if (el) avatars.set(seat, el)
  else avatars.delete(seat)
  if (el && net !== undefined) avatarNet.set(seat, net)
  else avatarNet.delete(seat)
}
/** 這顆頭像的絕對座位（連線對局才有） */
export const netOf = (seat: string) => avatarNet.get(seat)
export const avatarRect = (seat: string) => avatars.get(seat)?.getBoundingClientRect()

// ── 命中時換表情：每顆頭像登記自己的「被打中了」（電腦丟玩家時用） ──
const hits = new Map<string, (item: string) => void>()
export function registerHit(seat: string, fn: ((item: string) => void) | null) {
  if (fn) hits.set(seat, fn)
  else hits.delete(seat)
}
export const hitSeat = (seat: string, item: string) => hits.get(seat)?.(item)

/** 這一局電腦會不會丟玩家（v1.1.12）：只有單人對電腦（PlayScreen 開局時設，連線、同機雙打、看電腦玩不會） */
export const cpuTossLive = ref(false)

// ── 查看個人資料要的東西 ──
export interface TossInfo {
  name: string
  look: Look
  /** 電腦：個性標籤；真人：沒有 */
  tag?: string
  /** 電腦：對手編號（丟道具的個性照它） */
  cpu?: number
  human?: boolean
  level?: number
  titles?: string[]
  /** 連線真人：房間裡的玩家編號（等級、稱號、戰績照房間裡的最新資料） */
  pid?: string
  /** 戰績：[玩了幾場, 贏幾場] */
  rec?: [number, number]
}

/** 對手（電腦：名字、個性、頭像；真人：名字、稱號、頭像） */
export function tossInfoOf(op: Opponent, level?: number): TossInfo {
  if (op.human) return { name: op.name, look: op.look, human: true, level, titles: op.tag ? op.tag.split('・') : [], pid: op.pid }
  return { name: op.name, look: op.look, tag: op.tag, cpu: op.id }
}
/** 自己 */
export function myTossInfo(name?: string): TossInfo {
  return {
    name: name || profile.name || S.common.you,
    look: myLook(),
    human: true,
    level: levelOf(profile.xp),
    titles: profile.equipped.map((id) => S.profile.titles[id]?.name).filter(Boolean) as string[],
    rec: myRec(),
  }
}

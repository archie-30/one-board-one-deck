// 玩家個人資料：名字、經驗值／等級、稱號、頭像。存檔 obod.profile.v1。
// 每局結束（settings.ts 的 recordResult）呼叫 gainXp：依輸贏、表現、難度給經驗，一局有上限；
// 接著檢查有沒有新解鎖的稱號、頭像零件，有的話放進 unlockQueue，由 App 層的 UnlockDialog 跳出來。
import { reactive, watch } from 'vue'
import {
  ALL_GAMES, NEW_GAMES,
  ACC_MAX,
  ACC_SLOT,
  AVATAR_ACCS,
  AVATAR_FILLS,
  AVATAR_SHAPES,
  AVATAR_TONES,
  TITLE_SLOTS,
  TITLES,
  TOP_LEVEL,
  XP_GAME_CAP,
  XP_LEVEL_BONUS,
  XP_PER_LEVEL_BY_VERSION,
  XP_TIERS,
  MAX_LEVEL,
  XP_RULE,
  type TitleRule,
} from '@/data/profile'
import type { Acc, Look } from '@/ui/art/look'
import { loadSave, writeSave } from './storage'
import { cleanName, isBlocked } from './names'
import { devMode } from './devMode'

interface GameCount {
  played: number
  wins: number
  /** 在最難的難度贏的場數 */
  top: number
}
interface Profile {
  name: string
  xp: number
  /** 裝備中的稱號（最多 2 個） */
  equipped: string[]
  look: Look
  /** 已解鎖的稱號 */
  titles: string[]
  /** 每個玩法累計（不像近百場只記 100 場） */
  games: Record<string, GameCount>
  played: number
  /** 累計輸幾場（稱號「屢敗屢戰」） */
  lost: number
  /** 解鎖了還沒看過的稱號（個人資料裡標 NEW，點一下就算看過） */
  fresh: string[]
  /** 經驗換算版本：0＝每級 200 的舊存檔，2＝已換算成每級 300 */
  xpv: number
  /** 抽到（或改版前照等級解鎖）的頭像零件：`形狀:triangle` 這樣記；一開始就有的不記（v1.1.12） */
  parts: string[]
  /** 頭像零件改成轉蛋的換算做過了沒（1＝做過） */
  pv: number
}

const FREE = TITLES.filter((t) => t.rule.kind === 'free').map((t) => t.id)
const DEFAULT: Profile = { name: '', xp: 0, equipped: [FREE[0]], look: { shape: 'circle', tone: 'ink', fill: 'solid', acc: 'none' }, titles: FREE.slice(), games: {}, played: 0, lost: 0, fresh: [], xpv: 3, parts: [], pv: 1 }
const KNOWN = new Set(TITLES.map((t) => t.id))

export const profile = reactive(loadSave<Profile>('profile', structuredClone(DEFAULT)))
/** 存檔原本的經驗版本（讀進來時缺的會補成 DEFAULT 的值，所以看存檔原文）：沒有存檔＝最新、沒有 xpv＝0 */
const savedXpv = (() => {
  try {
    const raw = typeof localStorage === 'undefined' ? null : localStorage.getItem('obod.profile.v1') ?? localStorage.getItem('obod.profile.v1.bak')
    if (!raw) return DEFAULT.xpv
    const m = /"xpv"\s*:\s*(\d+)/.exec(raw)
    return m ? Number(m[1]) : 0
  } catch {
    return DEFAULT.xpv
  }
})()
watch(profile, (v) => writeSave('profile', v), { deep: true })
/** 存檔原文有沒有 pv（頭像零件換算做過了沒）：沒有存檔＝新玩家，不用換算 */
const savedPv = (() => {
  try {
    const raw = typeof localStorage === 'undefined' ? null : localStorage.getItem('obod.profile.v1') ?? localStorage.getItem('obod.profile.v1.bak')
    if (!raw) return 1
    const m = /"pv"\s*:\s*(\d+)/.exec(raw)
    return m ? Number(m[1]) : 0
  } catch {
    return 1
  }
})()

/** 從這一級升到下一級要多少經驗（分段，見 XP_TIERS） */
export const xpNeed = (level: number) => XP_TIERS.find((t) => level < t.below)!.per
/** 到達這一級時的累計經驗（Lv 1＝0） */
export function levelStart(level: number) {
  let xp = 0
  let lv = 1
  for (const t of XP_TIERS) {
    const n = Math.min(level, t.below) - lv
    if (n <= 0) continue
    xp += n * t.per
    lv += n
  }
  return xp
}
/** 等級：從 1 級開始，最多 MAX_LEVEL（100） */
/** 自己的戰績：[玩了幾場, 贏幾場]（連線時給別人看） */
export function myRec(): [number, number] {
  const wins = Object.values(profile.games).reduce((a, g) => a + g.wins, 0)
  return [profile.played, Math.min(wins, profile.played)]
}
export function levelOf(xp: number) {
  return Math.min(MAX_LEVEL, rawLevel(xp))
}
function rawLevel(xp: number) {
  let lv = 1
  let start = 0
  for (const t of XP_TIERS) {
    const span = (t.below - lv) * t.per
    if (xp < start + span) return lv + Math.floor((xp - start) / t.per)
    start += span
    lv = t.below
  }
  return lv
}
/** 這一級已經累積多少、還要多少 */
export function levelProgress(xp: number) {
  const lv = levelOf(xp)
  // 滿級：經驗條停在滿格
  if (lv >= MAX_LEVEL) return { into: xpNeed(lv), need: xpNeed(lv) }
  return { into: xp - levelStart(lv), need: xpNeed(lv) }
}

// ── 頭像零件（v1.1.12 起用轉蛋抽；一開始就有的 level 1 不用抽） ──
const PART_LISTS: Record<Part, { value: string; level: number }[]> = { shape: AVATAR_SHAPES, tone: AVATAR_TONES, fill: AVATAR_FILLS, acc: AVATAR_ACCS }
export const partKey = (part: Part, value: string) => `${part}:${value}`
/** 一開始就有的零件 */
export const freePart = (part: Part, value: string) => PART_LISTS[part].some((p) => p.value === value && p.level === 1)
/** 真的抽到了沒（開發者模式不算） */
const ownsPart = (part: Part, value: string) => freePart(part, value) || profile.parts.includes(partKey(part, value))
/** 這個零件能不能用（開發者模式全部能用） */
export const hasPart = (part: Part, value: string) => devMode.value || ownsPart(part, value)
/** 轉蛋抽得到的零件（還沒有的） */
export function partPool(): string[] {
  const out: string[] = []
  for (const part of Object.keys(PART_LISTS) as Part[]) for (const p of PART_LISTS[part]) if (p.level !== 1 && !ownsPart(part, p.value)) out.push(partKey(part, p.value))
  return out
}
/** 所有要抽的零件（開發者模式抽滿了還能抽） */
export function allParts(): string[] {
  const out: string[] = []
  for (const part of Object.keys(PART_LISTS) as Part[]) for (const p of PART_LISTS[part]) if (p.level !== 1) out.push(partKey(part, p.value))
  return out
}
/** 抽到一個零件 */
export function ownPart(key: string) {
  if (!profile.parts.includes(key)) profile.parts.push(key)
}

// ── 飾品（v1.2.9：最多戴兩個、同一個位置只能一個） ──
const slotOf = (a: Acc) => (a === 'none' ? null : ACC_SLOT[a])
/** 現在戴著的飾品（照戴上的先後，最多兩個、位置不重複） */
export function accsOf(look: Look): Acc[] {
  const out: Acc[] = []
  for (const a of [look.acc, look.acc2]) {
    if (!a || a === 'none' || out.includes(a) || out.some((b) => slotOf(b) === slotOf(a))) continue
    out.push(a)
  }
  return out.slice(0, ACC_MAX)
}
/** 照飾品清單寫回長相（沒有第二個就不留 acc2） */
function withAccs(look: Look, list: Acc[]): Look {
  const { acc2: _drop, ...rest } = look
  return list[1] ? { ...rest, acc: list[0], acc2: list[1] } : { ...rest, acc: list[0] ?? 'none' }
}
/** 點一個飾品：沒戴就戴上（同位置的換掉、已經兩個就換掉比較早戴的），戴著就拿下，「不戴」全部拿下 */
export function wearAcc(look: Look, a: Acc): Look {
  if (a === 'none') return withAccs(look, [])
  const now = accsOf(look)
  if (now.includes(a)) return withAccs(look, now.filter((b) => b !== a))
  const next = [...now.filter((b) => slotOf(b) !== slotOf(a)), a]
  return withAccs(look, next.slice(-ACC_MAX))
}

/** 某個長相（零件還沒有的話退回預設，避免舊存檔或格式化後用到還沒有的） */
export function safeLook(look: Look): Look {
  const ok = <T extends string>(part: Part, v: T, d: T): T => (hasPart(part, v) ? v : d)
  const base: Look = {
    shape: ok('shape', look.shape, 'circle'),
    tone: ok('tone', look.tone, 'ink'),
    fill: ok('fill', look.fill, 'solid'),
  }
  return withAccs(base, accsOf(look).filter((a) => hasPart('acc', a)))
}
/** 換頭像（轉蛋頁點零件，馬上生效） */
export function setLook(look: Look) {
  profile.look = safeLook(look)
}
/** 玩家現在的頭像 */
export const myLook = (): Look => safeLook(profile.look)

/** 整理名字：有不雅字眼就不採用（留空＝顯示「玩家」） */
export function tidyName(raw: string): string {
  const name = cleanName(raw)
  return name && !isBlocked(name) ? name : ''
}

/** 個人頁按「儲存」：名字、裝備的稱號（頭像改在轉蛋頁換，v1.1.12） */
export function saveProfile(draft: { name: string; equipped: string[]; look?: Look }) {
  profile.name = tidyName(draft.name)
  profile.equipped = draft.equipped.filter((id) => hasTitle(id)).slice(0, TITLE_SLOTS)
  if (draft.look) profile.look = safeLook(draft.look)
}

/** 這個稱號解鎖了沒（照目前的戰績算） */
function earned(rule: TitleRule): boolean {
  const g = (id: string) => profile.games[id] ?? { played: 0, wins: 0, top: 0 }
  switch (rule.kind) {
    case 'free':
      return true
    case 'level':
      return levelOf(profile.xp) >= rule.n
    case 'wins':
      return g(rule.game).wins >= rule.n
    case 'top':
      return g(rule.game).top >= rule.n
    case 'played':
      return profile.played >= rule.n
    case 'lost':
      return profile.lost >= rule.n
    case 'allWins':
      return ALL_GAMES.every((id) => g(id).wins >= 1)
    case 'gamePlayed':
      return g(rule.game).played >= rule.n
    case 'allNew':
      return NEW_GAMES.every((id) => g(id).wins >= 1)
  }
}

/** 稱號目前的進度（個人資料的說明格顯示「目前進度 2／5」）；免費的沒有進度 */
export function titleProgress(id: string): { now: number; need: number } | null {
  const rule = TITLES.find((t) => t.id === id)?.rule
  if (!rule) return null
  const g = (gid: string) => profile.games[gid] ?? { played: 0, wins: 0, top: 0 }
  switch (rule.kind) {
    case 'free':
      return null
    case 'level':
      return { now: levelOf(profile.xp), need: rule.n }
    case 'wins':
      return { now: g(rule.game).wins, need: rule.n }
    case 'top':
      return { now: g(rule.game).top, need: rule.n }
    case 'played':
      return { now: profile.played, need: rule.n }
    case 'lost':
      return { now: profile.lost, need: rule.n }
    case 'allWins':
      return { now: ALL_GAMES.filter((x) => g(x).wins >= 1).length, need: ALL_GAMES.length }
    case 'gamePlayed':
      return { now: g(rule.game).played, need: rule.n }
    case 'allNew':
      return { now: NEW_GAMES.filter((x) => g(x).wins >= 1).length, need: NEW_GAMES.length }
  }
}

export type Part = 'shape' | 'tone' | 'fill' | 'acc'
export type Unlock = { kind: 'level'; level: number } | { kind: 'title'; id: string } | { kind: 'avatar'; part: Part; value: string }
/** 一局結束後要告訴玩家的事：拿到幾點經驗、解鎖了什麼 */
export const unlockQueue = reactive<{ gained: number; items: Unlock[] }[]>([])
/** 最近一局拿到的經驗（App 層的經驗卡用）：from＝拿之前的總經驗、items＝這次解鎖的東西 */
/** pts：這局拿到的轉蛋點數（含每日任務 ptsDaily、連輸鼓勵 ptsCheer），recordResult 在 gainXp 之前填好 */
export const lastGain = reactive<{ xp: number; daily: number; key: number; from: number; items: Unlock[]; pts: number; ptsDaily: number; ptsCheer: number }>({
  xp: 0,
  daily: 0,
  key: 0,
  from: 0,
  items: [],
  pts: 0,
  ptsDaily: 0,
  ptsCheer: 0,
})

/**
 * 一局結束：給經驗、更新累計、檢查解鎖。
 * perf：這一局的表現 0～1——贏的時候是贏多少、輸的時候是差多少（1＝差一點點就贏），算不出來就給 0.5。
 */
export function gainXp(gameId: string, level: string, result: 'w' | 'l' | 'd', perf = 0.5, bonus = 0) {
  const p = Math.max(0, Math.min(1, Number.isFinite(perf) ? perf : 0.5))
  const rule = result === 'w' ? XP_RULE.win : result === 'd' ? XP_RULE.draw : XP_RULE.loss
  const lvBonus = XP_LEVEL_BONUS[level] ?? 0
  // bonus：每日任務完成的獎勵，不受一局上限限制
  const xp = Math.min(XP_GAME_CAP, Math.round(rule.base + rule.perf * p + (result === 'w' ? lvBonus : lvBonus / 2))) + bonus

  const from = profile.xp
  const before = levelOf(profile.xp)
  profile.xp += xp
  profile.played++
  if (result === 'l') profile.lost++
  const g = (profile.games[gameId] ??= { played: 0, wins: 0, top: 0 })
  g.played++
  if (result === 'w') {
    g.wins++
    if (TOP_LEVEL[gameId] === level) g.top++
  }

  const items: Unlock[] = []
  const after = levelOf(profile.xp)
  if (after > before) {
    items.push({ kind: 'level', level: after })
    // 頭像零件改成轉蛋抽（v1.1.12），升級不再送
  }
  for (const t of TITLES)
    if (!profile.titles.includes(t.id) && earned(t.rule)) {
      profile.titles.push(t.id)
      profile.fresh.push(t.id)
      items.push({ kind: 'title', id: t.id })
    }
  lastGain.xp = xp
  lastGain.daily = bonus
  lastGain.from = from
  lastGain.items = items
  lastGain.key++
  if (items.length) unlockQueue.push({ gained: xp, items })
  return xp
}

/** 稱號解鎖了沒（個人頁用） */
export const hasTitle = (id: string) => devMode.value || profile.titles.includes(id)
/** 剛解鎖、還沒看過的稱號（個人頁標 NEW） */
export const isFresh = (id: string) => profile.fresh.includes(id)
/** 看過了：拿掉 NEW */
export function seeTitle(id: string) {
  const i = profile.fresh.indexOf(id)
  if (i >= 0) profile.fresh.splice(i, 1)
}

/** 格式化遊戲進度：經驗、稱號、累計歸零（名字留著） */
export function resetProfile() {
  const name = profile.name
  Object.assign(profile, structuredClone(DEFAULT), { name })
  unlockQueue.splice(0)
}

// 舊版（v0.16.0）只有一個稱號欄位 title、稱號編號也不一樣：不認得的拿掉，照目前戰績重新算一次（不跳彈窗）
function migrate() {
  const old = profile as Profile & { title?: string }
  delete old.title
  // 每級經驗改過（200 → 300 → v0.58.8 分段）：舊存檔照原本的算法算出等級和這一級的進度，換成新算法的經驗，等級不變
  const per = XP_PER_LEVEL_BY_VERSION[savedXpv]
  if (per) {
    const lv = Math.floor(profile.xp / per) + 1
    profile.xp = levelStart(lv) + Math.round(((profile.xp % per) / per) * xpNeed(lv))
  }
  profile.xpv = DEFAULT.xpv
  profile.titles = profile.titles.filter((id) => KNOWN.has(id))
  for (const t of TITLES) if (!profile.titles.includes(t.id) && earned(t.rule)) profile.titles.push(t.id)
  profile.equipped = profile.equipped.filter((id) => profile.titles.includes(id)).slice(0, TITLE_SLOTS)
  profile.look.acc ??= 'none'
  // 頭像零件改成轉蛋抽（v1.1.12）：改版前已經照等級解鎖的照樣保留（使用者選的）
  if (savedPv < 1) {
    const lv = levelOf(profile.xp)
    for (const part of Object.keys(PART_LISTS) as Part[])
      for (const p of PART_LISTS[part]) if (p.level > 1 && p.level <= lv) ownPart(partKey(part, p.value))
  }
  profile.pv = 1
  profile.parts = profile.parts.filter((k) => {
    const [part, value] = k.split(':') as [Part, string]
    return PART_LISTS[part]?.some((p) => p.value === value && p.level !== 1)
  })
  profile.look = safeLook(profile.look)
}
migrate()

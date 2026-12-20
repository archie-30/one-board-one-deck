// 轉蛋（v1.1.0 起；v1.1.12 大改版）：贏一場拿點數（跟每日任務一樣：低／簡單 1、中以上 2、挑戰 3；單人玩法過關也算），
// 抽一次 GACHA_COST 點、指定類別 GACHA_PICK_COST 點。獎品三類：
//   互動（丟道具，三級：普通／閃亮／炫彩）、頭像零件（一級）、牌背（兩級：普通／閃亮）。
//   還沒抽滿的每一樣東西機率一樣；抽到重複就升一級；抽中後有機會直接閃亮／炫彩（gachaLogic 的 rollLuck），連續沒中有保底（dry）。
// 存檔 obod.gacha.v1：點數、各道具幾級（tiers）、各牌背幾級（backs）、裝備的牌背、連輸幾場（鼓勵點數）。
// 舊存檔（v1.1.11 以前，沒有 gv）：道具照抽到次數換成等級（一開始就有的再加一次）：1 次普通、2 次閃亮、3 次以上炫彩。
// 頭像零件記在個人資料（profile.parts），這裡只負責抽。
import { computed, reactive, watch } from 'vue'
import { TOSS_ITEMS } from '@/data/tossItems'
import { CARD_BACKS, CHEER_LOSSES, CHEER_POINTS, CHEER_SKIP, DEFAULT_BACK, GACHA_COST, GACHA_MAX_TIER, GACHA_PICK_COST, GACHA_PITY, OLD_BACKS, type GachaCat } from '@/data/gacha'
import { freeToss } from './tossLogic'
import { pickPrize, rollLuck, upgradeTo, type Prize } from './gachaLogic'
import { allParts, levelOf, ownPart, partPool, profile } from './profile'
import { devMode } from './devMode'
import { loadSave, writeSave } from './storage'

interface GachaSave {
  /** 手上的點數 */
  points: number
  /** 有的道具（舊欄位，跟 tiers 同步，留著給舊版） */
  owned: string[]
  /** 舊版：每個道具抽到幾次（只拿來換算） */
  pulls: Record<string, number>
  /** 改版送點數送過了 */
  granted: boolean
  /** 連輸幾場了（鼓勵點數用；和局不中斷、贏了歸零） */
  lossRun: number
  /** 存檔版本：2＝道具已經換成等級 */
  gv: number
  /** 每個道具幾級（0／沒有＝還沒有） */
  tiers: Record<string, number>
  /** 每個牌背幾級（classic 一開始就有） */
  backs: Record<string, number>
  /** 裝備的牌背、用哪一級 */
  back: string
  backTier: number
  /** 每個道具丟的時候用哪一級（沒有＝用最高的） */
  use: Record<string, number>
  /** 連續幾抽沒中閃亮／炫彩（保底用） */
  dry: number
  /** 已經送過的改版禮物（GIFTS 的 id） */
  gifts: string[]
}

/** 改版禮物：每個 id 每人送一次（v1.4.3：送一次隨機轉蛋＝GACHA_COST 點；v1.5.2：送 5 點，公告上有寫） */
const GIFTS: { id: string; points: number }[] = [
  { id: 'v1.4.3', points: GACHA_COST },
  { id: 'v1.5.2', points: 5 },
]

/** 存檔原文有沒有 gv（沒有存檔＝新玩家，不用換算） */
const savedGv = (() => {
  try {
    const raw = typeof localStorage === 'undefined' ? null : localStorage.getItem('obod.gacha.v1') ?? localStorage.getItem('obod.gacha.v1.bak')
    if (!raw) return 2
    const m = /"gv"\s*:\s*(\d+)/.exec(raw)
    return m ? Number(m[1]) : 0
  } catch {
    return 2
  }
})()

export const gacha = reactive(
  loadSave<GachaSave>('gacha', { points: 0, owned: [], pulls: {}, granted: false, lossRun: 0, gv: 2, tiers: {}, backs: {}, back: DEFAULT_BACK, backTier: 1, use: {}, dry: 0, gifts: [] }),
)
watch(gacha, (v) => writeSave('gacha', v), { deep: true })

const KNOWN = new Set(TOSS_ITEMS.map((t) => t.id))
function tidy() {
  const free = freeToss()
  if (savedGv < 2) {
    // 舊存檔：照抽到次數換成等級
    for (const id of new Set([...free, ...gacha.owned])) {
      if (!KNOWN.has(id)) continue
      const n = (gacha.pulls[id] ?? 0) + (free.includes(id) ? 1 : 0)
      gacha.tiers[id] = Math.min(GACHA_MAX_TIER.toss, Math.max(1, n))
    }
  }
  gacha.gv = 2
  for (const id of free) gacha.tiers[id] = Math.max(1, gacha.tiers[id] ?? 0)
  for (const id of Object.keys(gacha.tiers)) if (!KNOWN.has(id)) delete gacha.tiers[id]
  // v1.1.12 的舊牌背搬到新的那一款
  for (const [old, now] of Object.entries(OLD_BACKS)) {
    if (gacha.backs[old]) gacha.backs[now] = Math.max(gacha.backs[now] ?? 0, gacha.backs[old])
    if (gacha.back === old) gacha.back = now
  }
  for (const id of Object.keys(gacha.backs)) if (!(CARD_BACKS as readonly string[]).includes(id) || id === DEFAULT_BACK) delete gacha.backs[id]
  syncOwned()
  if (!gacha.granted) {
    gacha.granted = true
    gacha.points += levelOf(profile.xp)
  }
  if (!Array.isArray(gacha.gifts)) gacha.gifts = []
  for (const g of GIFTS) {
    if (gacha.gifts.includes(g.id)) continue
    gacha.gifts.push(g.id)
    gacha.points += g.points
  }
  if (backTier(gacha.back) < 1) gacha.back = DEFAULT_BACK
  gacha.backTier = Math.max(1, Math.min(gacha.backTier || 1, backTier(gacha.back)))
}
function syncOwned() {
  const next = TOSS_ITEMS.filter((t) => (gacha.tiers[t.id] ?? 0) > 0).map((t) => t.id)
  if (next.join() !== gacha.owned.join()) gacha.owned = next
}
tidy()

// ── 道具 ──
/** 這個道具幾級（0＝還沒有） */
export const tossTier = (id: string) => (devMode.value && KNOWN.has(id) ? GACHA_MAX_TIER.toss : realToss(id))
/** 真的抽到幾級（開發者模式不算） */
const realToss = (id: string) => gacha.tiers[id] ?? 0
/** 丟這個道具用哪一級（自己選的，沒選或超過有的＝最高的） */
export const tossUse = (id: string) => {
  const max = tossTier(id)
  const u = gacha.use?.[id]
  return u && u <= max ? u : max
}
/** 已經有的道具 */
export const ownedToss = () => gacha.owned
export const hasToss = (id: string) => tossTier(id) > 0

// ── 牌背 ──
/** 這個牌背幾級（classic 一開始就有、只有一級） */
export function backTier(id: string): number {
  if (id === DEFAULT_BACK) return 1
  return devMode.value && (CARD_BACKS as readonly string[]).includes(id) ? GACHA_MAX_TIER.back : (gacha.backs[id] ?? 0)
}
const realBack = (id: string) => (id === DEFAULT_BACK ? 1 : (gacha.backs[id] ?? 0))
/** 現在裝備的牌背（Card.vue 畫牌背用） */
export const equippedBack = computed(() => ({ id: gacha.back, tier: gacha.backTier }))
/** 裝備牌背（用哪一級；沒有那一級就用有的最高級） */
export function equipBack(id: string, tier = backTier(id)) {
  const max = backTier(id)
  if (max < 1) return
  gacha.back = id
  gacha.backTier = Math.max(1, Math.min(tier, max))
}

// ── 抽 ──
/** 抽得到的東西（指定類別就只看那一類） */
export function prizePool(cat?: GachaCat): Prize[] {
  const out: Prize[] = []
  if (!cat || cat === 'toss') for (const t of TOSS_ITEMS) out.push({ cat: 'toss', id: t.id, tier: realToss(t.id), max: GACHA_MAX_TIER.toss })
  if (!cat || cat === 'avatar') for (const k of partPool()) out.push({ cat: 'avatar', id: k, tier: 0, max: GACHA_MAX_TIER.avatar })
  if (!cat || cat === 'back') for (const id of CARD_BACKS) if (id !== DEFAULT_BACK) out.push({ cat: 'back', id, tier: realBack(id), max: GACHA_MAX_TIER.back })
  const left = out.filter((p) => p.tier < p.max)
  // 開發者模式：都抽滿了也能抽（從整類裡隨便抽，當成第一次抽到）
  if (!left.length && devMode.value) return devPool(cat)
  return left
}
function devPool(cat?: GachaCat): Prize[] {
  const out: Prize[] = []
  if (!cat || cat === 'toss') for (const t of TOSS_ITEMS) out.push({ cat: 'toss', id: t.id, tier: 0, max: GACHA_MAX_TIER.toss })
  if (!cat || cat === 'avatar') for (const k of allParts()) out.push({ cat: 'avatar', id: k, tier: 0, max: GACHA_MAX_TIER.avatar })
  if (!cat || cat === 'back') for (const id of CARD_BACKS) if (id !== DEFAULT_BACK) out.push({ cat: 'back', id, tier: 0, max: GACHA_MAX_TIER.back })
  return out
}
/** 保底中：連續 GACHA_PITY 抽沒中閃亮／炫彩，下一抽起機率提高 */
export const gachaLucky = computed(() => (gacha.dry ?? 0) >= GACHA_PITY)
/** 抽一次要幾點 */
export const costOf = (cat?: GachaCat) => (cat ? GACHA_PICK_COST : GACHA_COST)
/** 還有抽得到的東西嗎 */
export const gachaLeft = (cat?: GachaCat) => prizePool(cat).length > 0
export const canPull = (cat?: GachaCat) => (devMode.value || gacha.points >= costOf(cat)) && gachaLeft(cat)
/** 現在能抽幾次（開發者模式不限） */
export const pullsLeft = (cat?: GachaCat) => (!gachaLeft(cat) ? 0 : devMode.value ? Infinity : Math.floor(gacha.points / costOf(cat)))

/** 一局結束（recordResult 叫）：加這一局拿到的點數（daily.ts 的 resultPoints） */
export function gachaResult(pts: number): number {
  if (pts > 0) gacha.points += pts
  return pts
}

/** 一局結束（recordResult 叫）：連輸 CHEER_LOSSES 場送 CHEER_POINTS 點鼓勵點數（回傳送了幾點）；四種接龍、孔明棋不算 */
export function gachaCheer(gameId: string, result: 'w' | 'l' | 'd'): number {
  if (CHEER_SKIP.includes(gameId)) return 0
  if (result === 'w') gacha.lossRun = 0
  if (result !== 'l') return 0
  gacha.lossRun = (gacha.lossRun ?? 0) + 1
  if (gacha.lossRun < CHEER_LOSSES) return 0
  gacha.lossRun = 0
  gacha.points += CHEER_POINTS
  return CHEER_POINTS
}

export interface PullResult {
  cat: GachaCat
  id: string
  /** 抽之前幾級（0＝第一次抽到） */
  from: number
  /** 抽之後幾級 */
  to: number
  /** 這一抽中了閃亮或炫彩 */
  shiny: boolean
  /** 中了哪一種：0 沒中、2 閃亮、3 炫彩（牌背最高閃亮） */
  luck: number
}
/** 抽一次（點數不夠、沒得抽回 null）：先挑中哪一樣，再看是不是閃亮 */
export function pull(cat?: GachaCat, rand: () => number = Math.random): PullResult | null {
  if (!canPull(cat)) return null
  const p = pickPrize(prizePool(cat), rand())
  if (!p) return null
  const luck = rollLuck(p.max, rand(), gachaLucky.value)
  // 保底：只算會閃亮的東西（頭像零件不算）；中了歸零
  if (p.max > 1) gacha.dry = luck ? 0 : (gacha.dry ?? 0) + 1
  const to = upgradeTo(p.tier, p.max, luck)
  if (!devMode.value) gacha.points -= costOf(cat)
  if (p.cat === 'toss') {
    gacha.tiers[p.id] = to
    syncOwned()
  } else if (p.cat === 'back') gacha.backs[p.id] = to
  else ownPart(p.id)
  return { cat: p.cat, id: p.id, from: p.tier, to, shiny: luck > 0, luck: Math.min(luck, p.max) }
}

/** 格式化：點數歸零、道具收回（不再送改版點數） */
export function resetGacha() {
  const tiers: Record<string, number> = {}
  for (const id of freeToss()) tiers[id] = 1
  Object.assign(gacha, { points: 0, owned: freeToss(), pulls: {}, granted: true, lossRun: 0, gv: 2, tiers, backs: {}, back: DEFAULT_BACK, backTier: 1, use: {}, dry: 0, gifts: GIFTS.map((g) => g.id) })
}

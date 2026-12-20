// 電腦丟道具的純邏輯（不碰畫面，方便測試）：每位電腦的個性、遇到什麼情況丟不丟、丟什麼、丟幾顆、隔多久。
import { CPU_TOSS_POOLS } from '@/data/cpuToss'
import { TOSS_ITEMS } from '@/data/tossItems'
import { PERSONAS } from '@/engine/common/personas'
import { nextRandom, seedRng } from '@/engine/common/rng'

export interface CpuTemper {
  /** 0～1：遇到事情多常有反應 */
  chatty: number
  /** 0～1：好心（稱讚、撒花）還是壞心（丟水果） */
  kind: number
  /** 0～1：被丟了多想丟回來 */
  grudge: number
  /** 一次最多丟幾顆 */
  burst: number
  /** 反應前想多久（毫秒） */
  wait: [number, number]
  /** 一顆跟一顆隔多久（毫秒） */
  beat: [number, number]
  /** 自己兩次反應至少隔多久（毫秒） */
  gap: number
  /** 一局最多反應幾次 */
  cap: number
  /** 愛丟炫彩的程度 */
  flashy: number
  /** 偏愛的道具（各情況裡先挑它） */
  fav: string[]
}

const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x))

/** 每位電腦的個性：照他大老二的打法（衝不衝、會不會算、愛不愛炸）＋他自己的編號（固定的小習慣） */
export function temperOf(id: number): CpuTemper {
  const p = PERSONAS[((id % PERSONAS.length) + PERSONAS.length) % PERSONAS.length].bigtwo
  let s = seedRng(id * 7919 + 13)
  const r = () => {
    const [v, n] = nextRandom(s)
    s = n
    return v
  }
  const kind = clamp(0.85 - p.aggression * 0.55 - p.bomb * 0.25 + (r() - 0.5) * 0.4)
  const chatty = clamp(0.18 + p.aggression * 0.3 + p.bomb * 0.15 + (p.whim ?? 1 - p.skill) * 0.15 + (r() - 0.5) * 0.2, 0.12, 0.7)
  const all = TOSS_ITEMS.map((t) => t.id)
  const fav = [all[Math.floor(r() * all.length)], all[Math.floor(r() * all.length)]]
  return {
    chatty,
    kind,
    grudge: clamp(0.25 + p.block * 0.4 + p.aggression * 0.25 + (r() - 0.5) * 0.3, 0.15, 0.95),
    burst: 1 + Math.round(p.aggression * 2 + p.bomb + r()),
    wait: [Math.round(250 + p.skill * 600), Math.round(900 + p.skill * 1400)],
    beat: p.aggression > 0.6 ? [70, 180] : [160, 420],
    gap: Math.round(3500 + (1 - chatty) * 7000),
    cap: Math.round(4 + chatty * 14),
    flashy: clamp(p.bomb * 0.6 + r() * 0.4),
    fav,
  }
}

export type CpuTossEvent =
  /** 電腦自己得意（開心、得意的表情） */
  | { kind: 'gloat' }
  /** 玩家下得好（電腦難過、嚇一跳） */
  | { kind: 'upset' }
  /** 被玩家丟了（玩家停手之後才算一次）；count＝這一波被丟了幾顆 */
  | { kind: 'hit'; item: string; friendly: boolean; count: number }

export interface CpuTossPlan {
  /** 丟哪些（照順序） */
  items: string[]
  /** 等級 1～3 */
  tier: number
  /** 第一顆前等多久 */
  wait: number
  /** 一顆跟一顆隔多久 */
  beats: number[]
}

const pick = <T>(list: readonly T[], r: number) => list[Math.min(list.length - 1, Math.floor(r * list.length))]

/** 電腦丟哪一級（v1.4.4 使用者要的）：照玩家自己大概丟幾級（base 1～3），多半一樣、有時好一級，偶爾炫彩 */
export function cpuTier(t: CpuTemper, base: number, r1: number, r2: number): number {
  const b = Math.max(1, Math.min(3, Math.round(base)))
  if (r1 < 0.03 + t.flashy * 0.05) return 3
  if (r2 < 0.22 + t.flashy * 0.1) return Math.min(3, b + 1)
  return b
}

/** 這個情況丟不丟、丟什麼；rand 是 0～1 的亂數；base＝玩家自己大概丟幾級。不丟回 null */
export function planToss(t: CpuTemper, ev: CpuTossEvent, rand: () => number, base = 1): CpuTossPlan | null {
  let chance: number
  let pool: readonly string[]
  let most = t.burst
  if (ev.kind === 'gloat') {
    chance = t.chatty * 0.8
    pool = rand() < t.kind ? CPU_TOSS_POOLS.cheer : CPU_TOSS_POOLS.taunt
  } else if (ev.kind === 'upset') {
    const nice = rand() < t.kind
    chance = nice ? t.chatty * 0.7 : t.chatty * (1.2 - t.kind * 0.5)
    pool = nice ? CPU_TOSS_POOLS.praise : CPU_TOSS_POOLS.sulk
    if (nice) most = Math.min(2, most)
  } else {
    // 被丟：送好東西多半回禮；丟水果的看記不記仇，丟很多顆的更想回
    if (ev.friendly) {
      chance = 0.3 + t.kind * 0.5
      pool = CPU_TOSS_POOLS.thanks
      most = Math.min(2, most)
    } else {
      chance = clamp(t.grudge + Math.min(ev.count, 6) * 0.05)
      pool = rand() < 0.45 ? [ev.item] : rand() < t.kind ? CPU_TOSS_POOLS.praise : CPU_TOSS_POOLS.sulk
      most = Math.max(most, Math.min(ev.count, t.burst + 2))
    }
  }
  if (rand() >= chance) return null
  // 偏愛的道具：在這一類裡就常常用它
  const likes = t.fav.filter((id) => pool.includes(id))
  const first = likes.length && rand() < 0.5 ? pick(likes, rand()) : pick(pool, rand())
  const n = 1 + Math.floor(rand() * most)
  const items = [first]
  for (let i = 1; i < n; i++) items.push(rand() < 0.65 ? first : pick(pool, rand()))
  const tier = cpuTier(t, base, rand(), rand())
  const wait = t.wait[0] + rand() * (t.wait[1] - t.wait[0]) + (ev.kind === 'hit' ? 200 : 0)
  const beats = items.slice(1).map(() => t.beat[0] + rand() * (t.beat[1] - t.beat[0]))
  return { items, tier, wait, beats }
}

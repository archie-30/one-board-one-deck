// 電腦對手朝玩家丟道具（v1.1.12）：每位電腦一個「丟手」，照他的個性（core/cpuTossLogic.ts）決定。
// 什麼時候會想丟：表情變了（得意＝自己下得好、難過或嚇一跳＝玩家下得好），或被玩家丟了（等玩家停手才回）。
// 一局有上限、自己兩次反應之間會隔一段時間、同一時間只有一位電腦在丟，不會丟個不停。
import { CPU_TOSS_GLOBAL_GAP_MS, CPU_TOSS_QUIET_MS, CPU_TOSS_WARMUP_MS } from '@/data/cpuToss'
import { tossItem } from '@/data/tossItems'
import type { Mood } from '@/ui/art/look'
import { planToss, temperOf, type CpuTossEvent } from './cpuTossLogic'
import { tossAllowed, tossSave } from './toss'
import { hasToss, tossUse } from './gacha'

/** 玩家自己大概丟幾級：快捷 4 格裡有的道具，平常丟的那一級平均 */
function playerTier(): number {
  const ids = tossSave.slots.filter((id): id is string => !!id && hasToss(id))
  if (!ids.length) return 1
  return ids.reduce((a, id) => a + tossUse(id), 0) / ids.length
}

/** 所有電腦共用：上一次有人丟完的時間（同一時間只讓一位丟） */
let busyUntil = 0

export interface CpuTosser {
  /** 表情變了 */
  mood(m: Mood): void
  /** 被玩家丟了一顆 */
  hit(item: string): void
  stop(): void
}

/** throwOne：實際丟一顆（畫面那邊算位置、播動畫）；回 false＝丟不了（頭像不在了） */
export function createCpuTosser(id: number, throwOne: (item: string, tier: number) => boolean): CpuTosser {
  const t = temperOf(id)
  const born = performance.now()
  let last = -Infinity
  let used = 0
  let timers: number[] = []
  let wave: { item: string; friendly: boolean; count: number } | null = null
  let waveTimer = 0
  let throwing = false

  function fire(ev: CpuTossEvent) {
    const now = performance.now()
    if (!tossAllowed() || document.hidden || throwing) return
    if (now - born < CPU_TOSS_WARMUP_MS || used >= t.cap) return
    // 被丟的回應不受自己的間隔限制（像人一樣會馬上回），其他的要隔一段
    if (ev.kind !== 'hit' && now - last < t.gap) return
    if (now < busyUntil) return
    const plan = planToss(t, ev, Math.random, playerTier())
    if (!plan) return
    used++
    throwing = true
    let at = plan.wait
    const end = at + plan.beats.reduce((a, b) => a + b, 0)
    busyUntil = now + end + CPU_TOSS_GLOBAL_GAP_MS
    plan.items.forEach((item, i) => {
      if (i > 0) at += plan.beats[i - 1]
      timers.push(
        window.setTimeout(() => {
          if (!tossAllowed() || document.hidden) return
          throwOne(item, plan.tier)
        }, at),
      )
    })
    timers.push(
      window.setTimeout(() => {
        throwing = false
        last = performance.now()
      }, end + 50),
    )
  }

  return {
    mood(m) {
      if (m === 'happy' || m === 'smug') fire({ kind: 'gloat' })
      else if (m === 'sad' || m === 'shock') fire({ kind: 'upset' })
    },
    hit(item) {
      const friendly = tossItem(item)?.kind === 'friendly'
      if (wave && wave.friendly === friendly) wave.count++
      else wave = { item, friendly, count: 1 }
      wave.item = item
      window.clearTimeout(waveTimer)
      waveTimer = window.setTimeout(() => {
        const w = wave
        wave = null
        if (w) fire({ kind: 'hit', ...w })
      }, CPU_TOSS_QUIET_MS)
    },
    stop() {
      timers.forEach((x) => window.clearTimeout(x))
      timers = []
      window.clearTimeout(waveTimer)
      throwing = false
    },
  }
}

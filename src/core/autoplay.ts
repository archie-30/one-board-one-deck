// 觀賞電腦對戰（模式選單方形按鈕：一個人 → 兩個人 → 觀賞電腦；接龍類：一個人 → 觀賞電腦）。
// 開局時 options.autoplay＝true：兩邊（或全部座位）都是電腦，玩家只能看；不猜拳、不記戰績、不存進度、沒有倒數。
// 右下角的按鈕換成 WatchBar：暫停／繼續、上一步（退一步並暫停）、速度（慢中快，預設中）。
// 上一步之後按繼續，要走出跟原本一樣的步：每一步都記在 tape，退回去再往前時照 tape 走（不重新算）。
import { onBeforeUnmount, ref, type Ref } from 'vue'

/** 支援觀賞電腦對戰的玩法 */
export const AUTOPLAY_GAMES: readonly string[] = [
  'gomoku', 'go', 'othello', 'chess', 'xiangqi', 'shogi', 'banqi', 'checkers', 'starcheckers', 'quoridor', 'dots', 'hex', 'morris', 'pegs', 'abalone', 'connect4',
  'solitaire', 'spider', 'freecell', 'pyramid',
]
export const canAutoplay = (gameId: string) => AUTOPLAY_GAMES.includes(gameId)

/** 模式選單上目前選的是觀賞電腦（不存檔：每次開 App 都是一個人） */
export const autoplayPick = ref(false)

/** 這一局是觀賞電腦對戰 */
export const isAuto = (options: Record<string, unknown>) => options.autoplay === true

export type AutoSpeed = 'slow' | 'mid' | 'fast'
/** 速度（這次開 App 裡記著，不存檔；預設中） */
export const autoSpeed = ref<AutoSpeed>('mid')
/** 每一步的等待時間乘上多少 */
const FACTOR: Record<AutoSpeed, number> = { slow: 1.8, mid: 1, fast: 0.45 }

export interface Autoplay {
  /** 暫停中（電腦不出手；排好的下一步等到繼續才走） */
  paused: Ref<boolean>
  /** 這一步要等多久：原本電腦想的時間（最少 minMs，別出太快），照速度調 */
  pace: (ms: number, minMs?: number) => number
  /** 下一步：退回去過就照原本走過的那一步，不然才請電腦算 */
  take: <A>(compute: () => A) => A
  /** 退一步（呼叫的人負責把棋盤退回去）；沒得退回 false */
  back: () => boolean
  /** 走到第幾步 */
  at: () => number
  /** 新的一局：清掉記錄 */
  reset: () => void
}

/** 正在看的這一局（打開暫停選單時要跟著暫停） */
const live = new Set<Ref<boolean>>()
/** 打開暫停選單（☰）：看電腦玩也跟著暫停，關掉選單後要按「繼續」才往下走（使用者要的） */
export function pauseAutoplay() {
  for (const p of live) p.value = true
}

export function useAutoplay(): Autoplay {
  const paused = ref(false)
  live.add(paused)
  onBeforeUnmount(() => live.delete(paused))
  const tape: unknown[] = []
  let pos = 0
  return {
    paused,
    pace: (ms, minMs = 1400) => Math.round(Math.max(ms, minMs) * FACTOR[autoSpeed.value]),
    take<A>(compute: () => A): A {
      if (pos < tape.length) return structuredClone(tape[pos++]) as A
      const a = compute()
      tape.push(structuredClone(a))
      pos++
      return a
    },
    back() {
      if (pos === 0) return false
      pos--
      paused.value = true
      return true
    },
    at: () => pos,
    reset() {
      tape.length = 0
      pos = 0
      paused.value = false
    },
  }
}

/**
 * 接龍類、孔明棋：電腦照算好的解法一步一步走。step 走下一步（沒得走或結束了回傳 false）。
 * start 開始（或繼續）排下一步；toggle 暫停／繼續；stop 停下來（上一步之前叫，之後按繼續會接著走）。
 */
export function useAutoRunner(ap: Autoplay, step: () => boolean, ms = 600, minMs = 900) {
  let timer = 0
  let waiting = false
  let stalled = false
  function start() {
    if (waiting) return
    waiting = true
    timer = window.setTimeout(run, ap.pace(ms, minMs))
  }
  function run() {
    waiting = false
    if (ap.paused.value) {
      stalled = true
      return
    }
    if (step()) start()
  }
  function stop() {
    window.clearTimeout(timer)
    waiting = false
    stalled = true
  }
  function toggle() {
    ap.paused.value = !ap.paused.value
    if (!ap.paused.value && stalled) {
      stalled = false
      start()
    }
  }
  onBeforeUnmount(() => window.clearTimeout(timer))
  return { start, stop, toggle }
}

// 設定與戰績（會自動存檔）
import { reactive, watch } from 'vue'
import type { Difficulty } from '@/engine/common/types'
import { gainXp, lastGain, resetProfile } from './profile'
import { dailyXp, dailyResult, resetDaily, resultPoints, soloPoints } from './daily'
import { gachaCheer, gachaResult, resetGacha } from './gacha'
import { DAILY_GACHA } from '@/data/profile'
import { loadSave, storageKey, writeSave } from './storage'
import { devMode } from './devMode'

export interface GamePrefs {
  difficulty: Difficulty
  options: Record<string, string | boolean>
}

interface Settings {
  /** 0～1（音效） */
  volume: number
  /** 背景音樂（預設開；舊存檔沒有這個欄位也照預設開） */
  music: boolean
  games: Record<string, GamePrefs>
  /** 每個分類上次選的遊戲 */
  lastGame: Record<string, string>
  /** 舊的減少動畫開關（不再使用，留著不報錯；現在的是 liteFx） */
  reduceMotion: boolean
  /** 減少動畫效果：開＝改用比較不吃效能的動畫；沒動過＝照裝置判斷（liteAuto） */
  liteFx?: boolean
  /** 開機時判斷這台裝置要不要減少動畫效果（只判斷一次） */
  liteAuto?: boolean
  /** 切走分頁／App、離開視窗時自動暫停（進度一定會自動保存） */
  autoPause: boolean
  /** 開遊戲後第一次點畫面就自動全螢幕（瀏覽器規定要先點一下才能全螢幕） */
  fullscreen: boolean
  /** 鏡頭防遮擋：畫面避開手機的瀏海、挖孔鏡頭（往內縮一點） */
  avoidCutout: boolean
  /** 模式選單：點中間那張卡片也能開始遊戲（關掉就只能按「開始遊戲」） */
  cardStarts: boolean
  /** 保持螢幕恆亮：開著遊戲時不讓手機自動變暗、鎖螢幕 */
  keepAwake: boolean
  /** 震動反饋：發牌、出牌、落子、輪到你…依事情大小震不同強度 */
  haptics: boolean
  /** 震動強弱：關／低／中（原本只有開關，開著＝中） */
  hapticsLevel: 'off' | 'low' | 'mid'
  /** 模式選單的樣子：一疊卡片（deck）或一列一列（list）；撲克牌、棋盤共用 */
  modeView: 'deck' | 'list'
  /** 棋類 3D 視角（預設關；所有棋類共用，記住上次用 2D 還是 3D；角度不記，每次開都是預設視角） */
  board3d?: boolean
  /** 對局左上角的「2D／3D」選單（v1.1.3 使用者要的；沒存過＝開）；關掉＝只剩原本的選單按鈕、一律 2D */
  board3dMenu?: boolean
  /** 同機雙打「換方向」：開＝面對面坐（玩家二的面板、棋子倒過來）；沒存過＝開 */
  hotFlip?: boolean
  /** 不接受互動：看不到別人丟來的道具，自己也不能丟（預設關） */
  noToss?: boolean
  /** 外觀：淺色（預設）／深色。深色只換介面，棋子、牌、棋盤照原本的顏色 */
  theme?: 'light' | 'dark'
}

interface Stats {
  gomoku: { wins: number; losses: number; draws: number }
  /** best：所有難度裡最高的；bestBy：各難度各自的最高分 */
  bigtwo: { rounds: number; wins: number; totals: number[]; best: number; bestBy: Record<string, number> }
  crazybigtwo: { rounds: number; wins: number; totals: number[]; best: number; bestBy: Record<string, number> }
  redpoint: { rounds: number; wins: number; best: number }
  go: { wins: number; losses: number }
  solitaire: { played: number; wins: number; best: number; fastest: number; bestBy: Record<string, number> }
  spider: { played: number; wins: number; best: number; bestBy: Record<string, number> }
  pyramid: { played: number; wins: number; best: number; bestBy: Record<string, number> }
  /** 新接龍：fewest＝過關最少步數（0＝還沒過關過） */
  freecell: { played: number; wins: number; fewest: number }
  chess: { wins: number; losses: number; draws: number }
  xiangqi: { wins: number; losses: number; draws: number }
  othello: { wins: number; losses: number; draws: number }
  sevens: { rounds: number; wins: number }
  ninetynine: { rounds: number; wins: number }
  bluff: { rounds: number; wins: number }
  banqi: { wins: number; losses: number; draws: number }
  checkers: { wins: number; losses: number; draws: number }
  /** 星形跳棋：玩了幾局、拿第一幾次 */
  starcheckers: { games: number; firsts: number }
  quoridor: { wins: number; losses: number; draws: number }
  dots: { wins: number; losses: number; draws: number }
  hex: { wins: number; losses: number }
  morris: { wins: number; losses: number; draws: number }
  /** 孔明棋：fewest＝最少剩幾顆（0＝還沒玩完過） */
  pegs: { played: number; wins: number; perfect: number; fewest: number }
  abalone: { wins: number; losses: number; draws: number }
  shogi: { wins: number; losses: number; draws: number }
  connect4: { wins: number; losses: number; draws: number }
  battleship: { wins: number; losses: number }
  /** 拱豬：打了幾場、拿第一幾次 */
  gongzhu: { rounds: number; wins: number }
  /** 十三隻：玩了幾局、拿第一幾次、最高分（各難度） */
  /** 近百場戰況：「遊戲:難度」→ 最近最多 100 場的結果，一個字一場（w 贏、l 輸、d 和） */
  recent: Record<string, string>
  /** 一次性搬家記號（0＝還沒搬）：3＝牌類難度改成低／中／高；4＝大老二「玩到分出名次」改成預設開 */
  cardLevels: number
}

/** 以前就玩過（有設定存檔）：模式選單照舊預設卡片；新玩家預設條列（使用者要的） */
const veteran = (() => {
  try {
    return localStorage.getItem(storageKey('settings')) !== null || localStorage.getItem(`${storageKey('settings')}.bak`) !== null
  } catch {
    return false
  }
})()
export const settings = reactive(loadSave<Settings>('settings', { volume: 0.7, music: true, games: {}, lastGame: {}, reduceMotion: false, autoPause: true, fullscreen: true, avoidCutout: true, cardStarts: true, keepAwake: true, haptics: true, hapticsLevel: 'mid', modeView: veteran ? 'deck' : 'list' }))
// 舊存檔只有震動開關：關掉的搬成「關」（只搬一次：之後 haptics 跟著 hapticsLevel 走）
if (!settings.haptics && settings.hapticsLevel === 'mid') settings.hapticsLevel = 'off'

const STATS_DEFAULT: Stats = {
  gomoku: { wins: 0, losses: 0, draws: 0 },
  bigtwo: { rounds: 0, wins: 0, totals: [0, 0, 0, 0], best: 0, bestBy: {} },
  crazybigtwo: { rounds: 0, wins: 0, totals: [0, 0, 0, 0], best: 0, bestBy: {} },
  redpoint: { rounds: 0, wins: 0, best: 0 },
  go: { wins: 0, losses: 0 },
  solitaire: { played: 0, wins: 0, best: 0, fastest: 0, bestBy: {} },
  spider: { played: 0, wins: 0, best: 0, bestBy: {} },
  pyramid: { played: 0, wins: 0, best: 0, bestBy: {} },
  freecell: { played: 0, wins: 0, fewest: 0 },
  chess: { wins: 0, losses: 0, draws: 0 },
  xiangqi: { wins: 0, losses: 0, draws: 0 },
  othello: { wins: 0, losses: 0, draws: 0 },
  sevens: { rounds: 0, wins: 0 },
  ninetynine: { rounds: 0, wins: 0 },
  bluff: { rounds: 0, wins: 0 },
  banqi: { wins: 0, losses: 0, draws: 0 },
  checkers: { wins: 0, losses: 0, draws: 0 },
  starcheckers: { games: 0, firsts: 0 },
  quoridor: { wins: 0, losses: 0, draws: 0 },
  dots: { wins: 0, losses: 0, draws: 0 },
  hex: { wins: 0, losses: 0 },
  morris: { wins: 0, losses: 0, draws: 0 },
  pegs: { played: 0, wins: 0, perfect: 0, fewest: 0 },
  abalone: { wins: 0, losses: 0, draws: 0 },
  shogi: { wins: 0, losses: 0, draws: 0 },
  connect4: { wins: 0, losses: 0, draws: 0 },
  battleship: { wins: 0, losses: 0 },
  gongzhu: { rounds: 0, wins: 0 },
  recent: {},
  cardLevels: 0,
}

/** 近百場戰況最多記幾場（搬家時用；跟下面的 RECENT_MAX 一樣） */
const RECENT_MAX_SAVE = 100
export const stats = reactive(loadSave<Stats>('stats', structuredClone(STATS_DEFAULT)))
// 舊存檔只有一個最高分：算在當時的預設難度（大老二「中」、接龍「簡單」）
if (stats.bigtwo.best > 0 && !Object.keys(stats.bigtwo.bestBy).length) stats.bigtwo.bestBy.mid = stats.bigtwo.best
// 牌類（大老二、瘋狂大老二、排七）難度改成低／中／高：簡單 → 中、困難 → 高。
// 大老二更早是低／中／高／挑戰四段，當時的低、中算簡單（→ 中），高、挑戰算困難（→ 高）。只搬一次（cardLevels 記號）。
if (stats.cardLevels < 3) {
  const move = (by: Record<string, number>, legacyFour: boolean) => {
    const v = (k: string) => by[k] ?? 0
    const mid = Math.max(v('easy'), legacyFour ? Math.max(v('low'), v('mid')) : 0)
    const high = Math.max(v('hard'), legacyFour ? Math.max(v('high'), v('master')) : 0)
    for (const k of Object.keys(by)) delete by[k]
    if (mid) by.mid = mid
    if (high) by.high = high
  }
  move(stats.bigtwo.bestBy, true)
  move(stats.crazybigtwo.bestBy, false)
  for (const id of ['bigtwo', 'crazybigtwo', 'sevens']) {
    for (const [from, to] of [['easy', 'mid'], ['hard', 'high']]) {
      const k = `${id}:${from}`
      if (stats.recent[k] !== undefined) {
        stats.recent[`${id}:${to}`] = ((stats.recent[`${id}:${to}`] ?? '') + stats.recent[k]).slice(-RECENT_MAX_SAVE)
        delete stats.recent[k]
      }
    }
    const o = settings.games[id]?.options
    if (o?.difficulty === 'easy') o.difficulty = 'mid'
    else if (o?.difficulty === 'hard') o.difficulty = 'high'
  }
  stats.cardLevels = 3
}
// 大老二、瘋狂大老二的「玩到分出名次」改成預設開：以前存著的「關」清掉一次，照新的預設（之後自己再關就照自己的）
if (stats.cardLevels < 4) {
  for (const id of ['bigtwo', 'crazybigtwo']) {
    const o = settings.games[id]?.options
    if (o && o.playToRank === false) delete o.playToRank
  }
  stats.cardLevels = 4
}
// 海戰棋拿掉「挑戰」，只剩低／中／高：存著的「挑戰」換成「高」，近百場併過去
if (stats.cardLevels < 5) {
  const o = settings.games.battleship?.options
  if (o?.difficulty === 'master') o.difficulty = 'high'
  const k = 'battleship:master'
  if (stats.recent[k] !== undefined) {
    stats.recent['battleship:high'] = ((stats.recent['battleship:high'] ?? '') + stats.recent[k]).slice(-RECENT_MAX_SAVE)
    delete stats.recent[k]
  }
  stats.cardLevels = 5
}
if (stats.solitaire.best > 0 && !Object.keys(stats.solitaire.bestBy).length) stats.solitaire.bestBy.easy = stats.solitaire.best

/** 某個難度的最高分 */
export const bestAt = (game: 'bigtwo' | 'crazybigtwo' | 'solitaire' | 'spider' | 'pyramid', level: string): number => stats[game].bestBy[level] ?? 0
/** 記下一個分數：這個難度的最高分、所有難度裡的最高分都更新 */
export function recordBest(game: 'bigtwo' | 'crazybigtwo' | 'solitaire' | 'spider' | 'pyramid', level: string, value: number) {
  const g = stats[game]
  g.bestBy[level] = Math.max(g.bestBy[level] ?? 0, value)
  g.best = Math.max(g.best, value)
}

/** 近百場戰況要記幾場 */
export const RECENT_MAX = 100
/**
 * 記一場結果（每個玩法、每個難度各自記；沒有難度的玩法用 'all'），同時給經驗值（個人資料）。
 * perf：這一局的表現 0～1（贏多少／輸的話差多少，1＝差一點就贏），算不出來就不給（當 0.5）。
 */
/** place：撲克牌的名次（第 2 名也拿點數，少 1 點；v1.1.0）；remain：孔明棋剩幾顆（照它給點數，daily.ts 的 soloPoints） */
export function recordResult(gameId: string, level: string, result: 'w' | 'l' | 'd', perf?: number, place?: number, remain?: number) {
  // 開發者模式：勝負都不記（core/devMode.ts）
  if (devMode.value) return
  const key = `${gameId}:${level}`
  stats.recent[key] = ((stats.recent[key] ?? '') + result).slice(-RECENT_MAX)
  // 這一場剛好完成每日任務（中等以上贏 2 場或挑戰贏 1 場，難度照 level）：經驗多給 dailyXp()（平日 100、週六日 150；跟這局的經驗一起跳）
  const pts = soloPoints(gameId, level, result, remain) ?? resultPoints(result, level, place)
  const daily = dailyResult(pts)
  // 轉蛋點數：跟每日任務一樣的算法；剛好完成每日任務那一場另外送 DAILY_GACHA 點；連輸兩場送鼓勵點數（gachaCheer）
  const bonusPts = daily ? DAILY_GACHA : 0
  gachaResult(pts + bonusPts)
  const cheer = gachaCheer(gameId, result)
  // 經驗卡上顯示這局拿到幾點（v1.1.12 使用者要的）
  lastGain.pts = pts + bonusPts + cheer
  lastGain.ptsDaily = bonusPts
  lastGain.ptsCheer = cheer
  gainXp(gameId, level, result, perf, daily ? dailyXp() : 0)
}
/** 某個玩法某個難度最近幾場的勝負和 */
export function recentAt(gameId: string, level: string): { n: number; w: number; l: number; d: number } {
  const s = stats.recent[`${gameId}:${level}`] ?? ''
  const count = (ch: string) => s.split(ch).length - 1
  return { n: s.length, w: count('w'), l: count('l'), d: count('d') }
}

/** 清除所有戰績（設定頁用） */
export function resetStats() {
  Object.assign(stats, structuredClone(STATS_DEFAULT))
  resetProfile()
  resetDaily()
  resetGacha()
}

watch(settings, (v) => writeSave('settings', v), { deep: true })
watch(stats, (v) => writeSave('stats', v), { deep: true })

/** 取得某個遊戲的偏好設定，沒有就建立 */
export function gamePrefs(gameId: string): GamePrefs {
  if (!settings.games[gameId]) settings.games[gameId] = { difficulty: 'normal', options: {} }
  const prefs = settings.games[gameId]
  if (prefs.difficulty !== 'easy' && prefs.difficulty !== 'normal') prefs.difficulty = 'normal'
  if (typeof prefs.options !== 'object' || prefs.options === null) prefs.options = {}
  return prefs
}

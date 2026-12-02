// 同機雙打：兩個人輪流用同一台裝置下（棋盤類，星形跳棋、孔明棋不支援；步步為營只有兩人）。
// 模式選單「開始遊戲」右邊的方形按鈕切換一人／兩人（不存檔：每次開 App 都是一人）；
// 開局時把 options.hotseat 設成 true 傳給遊戲。遊戲裡：不猜拳（隨機先手）、沒有電腦、不記戰績、不存進度、沒有 3D。
import { ref } from 'vue'
import { S } from '@/data/strings'
import { opponentById, type Opponent } from './opponents'

/** 支援同機雙打的玩法 */
export const HOTSEAT_GAMES: readonly string[] = ['gomoku', 'go', 'othello', 'chess', 'xiangqi', 'shogi', 'banqi', 'checkers', 'quoridor', 'dots', 'hex', 'morris', 'abalone']
export const canHotseat = (gameId: string) => HOTSEAT_GAMES.includes(gameId)

/** 模式選單上目前選的是兩人 */
export const hotseatPick = ref(false)

/** 這一局是同機雙打 */
export const isHot = (options: Record<string, unknown>) => options.hotseat === true

/** 玩家 2：用一位對手的頭像，名字是「玩家 2」 */
export function hotOpponent(): Opponent {
  const o = opponentById(Math.floor(Math.random() * 30))
  return { ...o, name: S.hotseat.p2, tag: S.hotseat.tag, human: true }
}

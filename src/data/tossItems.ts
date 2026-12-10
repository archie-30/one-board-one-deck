// 對局中點對手頭像丟的道具（水果＋友善道具）：只是外觀互動，不影響勝負。
// 名稱在 strings 的 S.toss.items；畫法在 ui/toss/TossIcon.vue；命中效果在 ui/toss/TossLayer.vue。
// 解鎖等級：每一級最多一個道具，也不能跟頭像零件、等級稱號的解鎖等級撞在一起（tossLogic.test.ts 檢查）。

/** 命中效果的種類 */
export type TossFx = 'splat' | 'hearts' | 'stars' | 'petals' | 'confetti' | 'sparkle' | 'pop' | 'burst' | 'golden'

export interface TossItem {
  id: string
  /** 水果（會砸）或友善（會送） */
  kind: 'fruit' | 'friendly'
  /** 幾級解鎖（1＝開局就有） */
  level: number
  fx: TossFx
  /** 命中時對方的表情 */
  mood: 'shock' | 'happy' | 'sad' | 'smug'
}

export const TOSS_ITEMS: TossItem[] = [
  // 水果 15 個、友善 15 個（v0.59.4 使用者要的），照解鎖等級排
  { id: 'tomato', kind: 'fruit', level: 1, fx: 'splat', mood: 'shock' },
  { id: 'heart', kind: 'friendly', level: 1, fx: 'hearts', mood: 'happy' },
  { id: 'star', kind: 'friendly', level: 1, fx: 'stars', mood: 'happy' },
  { id: 'banana', kind: 'fruit', level: 13, fx: 'splat', mood: 'shock' },
  { id: 'egg', kind: 'fruit', level: 17, fx: 'splat', mood: 'shock' },
  { id: 'bouquet', kind: 'friendly', level: 19, fx: 'petals', mood: 'happy' },
  { id: 'watermelon', kind: 'fruit', level: 21, fx: 'splat', mood: 'shock' },
  { id: 'thumbsup', kind: 'friendly', level: 23, fx: 'stars', mood: 'smug' },
  { id: 'popper', kind: 'friendly', level: 25, fx: 'confetti', mood: 'happy' },
  { id: 'strawberry', kind: 'fruit', level: 27, fx: 'splat', mood: 'shock' },
  { id: 'rose', kind: 'friendly', level: 28, fx: 'petals', mood: 'happy' },
  { id: 'grapes', kind: 'fruit', level: 29, fx: 'burst', mood: 'shock' },
  { id: 'orange', kind: 'fruit', level: 31, fx: 'splat', mood: 'shock' },
  { id: 'gift', kind: 'friendly', level: 32, fx: 'confetti', mood: 'happy' },
  { id: 'trophy', kind: 'friendly', level: 33, fx: 'sparkle', mood: 'smug' },
  { id: 'cherry', kind: 'fruit', level: 34, fx: 'burst', mood: 'shock' },
  { id: 'coffee', kind: 'friendly', level: 36, fx: 'hearts', mood: 'happy' },
  { id: 'lemon', kind: 'fruit', level: 37, fx: 'splat', mood: 'sad' },
  { id: 'music', kind: 'friendly', level: 39, fx: 'stars', mood: 'happy' },
  { id: 'balloon', kind: 'friendly', level: 43, fx: 'pop', mood: 'happy' },
  { id: 'peach', kind: 'fruit', level: 46, fx: 'splat', mood: 'shock' },
  { id: 'cake', kind: 'fruit', level: 53, fx: 'splat', mood: 'shock' },
  { id: 'rainbow', kind: 'friendly', level: 56, fx: 'confetti', mood: 'happy' },
  { id: 'fireworks', kind: 'friendly', level: 64, fx: 'confetti', mood: 'happy' },
  { id: 'durian', kind: 'fruit', level: 70, fx: 'burst', mood: 'sad' },
  { id: 'pineapple', kind: 'fruit', level: 77, fx: 'burst', mood: 'shock' },
  { id: 'medal', kind: 'friendly', level: 82, fx: 'sparkle', mood: 'smug' },
  { id: 'pie', kind: 'fruit', level: 90, fx: 'splat', mood: 'shock' },
  { id: 'gem', kind: 'friendly', level: 95, fx: 'sparkle', mood: 'smug' },
  { id: 'goldtomato', kind: 'fruit', level: 99, fx: 'golden', mood: 'shock' },
]

export type TossId = string

/** 預設道具（點一下頭像丟的）＝番茄 */
export const DEFAULT_TOSS = 'tomato'
/** 選單：4 格道具＋1 格「查看個人資料」（v0.59.3 使用者要的；在個人資料的「丟道具」分頁排） */
export const TOSS_SLOTS = 4
/** 同一個人兩次丟道具至少隔多久（毫秒）：一直點就一直丟，不用等動畫（v0.59.3 使用者要的），只擋手指抖一下連點兩次 */
export const TOSS_COOLDOWN_MS = 50
/** 每一局最多丟幾次：單機不限（之後連線由伺服器限速） */
export const TOSS_PER_MATCH = Infinity
/** 同時最多幾顆在飛（連點時超過就收掉最舊的，免得手機卡） */
export const TOSS_MAX_FLIGHTS = 14
/** 按住多久展開選單（毫秒） */
export const TOSS_HOLD_MS = 300
/** 還沒到展開時間就移動超過這麼多（px）＝普通觸碰，不開選單 */
export const TOSS_SLOP_PX = 8

export const tossItem = (id: string) => TOSS_ITEMS.find((t) => t.id === id)

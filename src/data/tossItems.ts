// 對局中點對手頭像丟的道具（水果＋友善道具）：只是外觀互動，不影響勝負。
// 名稱在 strings 的 S.toss.items；畫法在 ui/toss/TossIcon.vue；命中效果在 ui/toss/TossLayer.vue。
// 怎麼拿到：一開始有 3 個（free），其他都要用轉蛋抽（v1.1.0 使用者要的，core/gacha.ts、screens/GachaScreen.vue）。

/** 命中效果的種類 */
export type TossFx = 'splat' | 'hearts' | 'stars' | 'petals' | 'confetti' | 'sparkle' | 'pop' | 'burst' | 'golden'

export interface TossItem {
  id: string
  /** 水果（會砸）或友善（會送） */
  kind: 'fruit' | 'friendly'
  /** 一開始就有（其他要用轉蛋抽） */
  free?: boolean
  fx: TossFx
  /** 命中時對方的表情 */
  mood: 'shock' | 'happy' | 'sad' | 'smug'
}

export const TOSS_ITEMS: TossItem[] = [
  // 水果 15 個、友善 15 個（v0.59.4 使用者要的）；v1.1.11 會散開的再加 5 個（排在最後）
  { id: 'tomato', kind: 'fruit', free: true, fx: 'splat', mood: 'shock' },
  { id: 'heart', kind: 'friendly', free: true, fx: 'hearts', mood: 'happy' },
  { id: 'star', kind: 'friendly', free: true, fx: 'stars', mood: 'happy' },
  { id: 'banana', kind: 'fruit', fx: 'splat', mood: 'shock' },
  { id: 'egg', kind: 'fruit', fx: 'splat', mood: 'shock' },
  { id: 'bouquet', kind: 'friendly', fx: 'petals', mood: 'happy' },
  { id: 'watermelon', kind: 'fruit', fx: 'splat', mood: 'shock' },
  { id: 'thumbsup', kind: 'friendly', fx: 'stars', mood: 'smug' },
  { id: 'popper', kind: 'friendly', fx: 'confetti', mood: 'happy' },
  { id: 'strawberry', kind: 'fruit', fx: 'splat', mood: 'shock' },
  { id: 'rose', kind: 'friendly', fx: 'petals', mood: 'happy' },
  { id: 'grapes', kind: 'fruit', fx: 'splat', mood: 'shock' },
  { id: 'orange', kind: 'fruit', fx: 'splat', mood: 'shock' },
  { id: 'gift', kind: 'friendly', fx: 'confetti', mood: 'happy' },
  { id: 'trophy', kind: 'friendly', fx: 'sparkle', mood: 'smug' },
  { id: 'cherry', kind: 'fruit', fx: 'splat', mood: 'shock' },
  { id: 'coffee', kind: 'friendly', fx: 'hearts', mood: 'happy' },
  { id: 'lemon', kind: 'fruit', fx: 'splat', mood: 'sad' },
  { id: 'music', kind: 'friendly', fx: 'stars', mood: 'happy' },
  { id: 'balloon', kind: 'friendly', fx: 'pop', mood: 'happy' },
  { id: 'peach', kind: 'fruit', fx: 'splat', mood: 'shock' },
  { id: 'cake', kind: 'fruit', fx: 'splat', mood: 'shock' },
  { id: 'rainbow', kind: 'friendly', fx: 'confetti', mood: 'happy' },
  { id: 'fireworks', kind: 'friendly', fx: 'confetti', mood: 'happy' },
  { id: 'durian', kind: 'fruit', fx: 'splat', mood: 'sad' },
  { id: 'pineapple', kind: 'fruit', fx: 'splat', mood: 'shock' },
  { id: 'medal', kind: 'friendly', fx: 'sparkle', mood: 'smug' },
  { id: 'pie', kind: 'fruit', fx: 'splat', mood: 'shock' },
  { id: 'gem', kind: 'friendly', fx: 'sparkle', mood: 'smug' },
  { id: 'goldtomato', kind: 'fruit', fx: 'golden', mood: 'shock' },
  { id: 'kiwi', kind: 'fruit', fx: 'splat', mood: 'shock' },
  { id: 'blueberry', kind: 'fruit', fx: 'splat', mood: 'shock' },
  { id: 'dragonfruit', kind: 'fruit', fx: 'splat', mood: 'shock' },
  { id: 'jelly', kind: 'fruit', fx: 'splat', mood: 'shock' },
  { id: 'pudding', kind: 'fruit', fx: 'splat', mood: 'shock' },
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

/** 轉蛋：抽一次要幾點、抽到重複的返還幾點、已經有的道具機率乘多少（v1.1.0 使用者要的） */
export const GACHA_COST = 5
export const GACHA_REFUND = 2
/** 每被抽到一次，下次抽中的機率再乘 2/3；被抽到 5 次之後不會再出現（v1.1.6 使用者要的） */
export const GACHA_DECAY = 2 / 3
export const GACHA_MAX_PULLS = 5
/** 鼓勵點數（v1.1.12 使用者要的）：連輸幾場送幾點（和局不中斷，贏了重新算）；四種接龍、孔明棋不算 */
export const CHEER_LOSSES = 2
export const CHEER_POINTS = 1
export const CHEER_SKIP = ['solitaire', 'spider', 'freecell', 'pyramid', 'pegs']
/** 扭蛋殼的顏色（上半殼） */
export const GACHA_CAP_COLORS = ['var(--color-red)', 'var(--color-blue)', 'var(--color-yellow)', 'var(--color-green)']

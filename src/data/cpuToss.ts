// 電腦對手丟道具（v1.1.12 使用者要的：「視情況丟、數量跟時機照每個電腦自己的個性、要像人」）的數值。
// 只在單人對電腦時（不含連線、同機雙打、看電腦玩）。

/** 開局多久之後才會丟（開局的表情不算） */
export const CPU_TOSS_WARMUP_MS = 2500
/** 同一時間只讓一位電腦在丟：上一位丟完至少再隔多久 */
export const CPU_TOSS_GLOBAL_GAP_MS = 1800
/** 被丟之後等玩家停手多久才回丟（一直點不會一顆換一顆） */
export const CPU_TOSS_QUIET_MS = 900

/** 照情況挑的道具 */
export const CPU_TOSS_POOLS = {
  /** 自己得意：壞心的丟水果嗆人 */
  taunt: ['tomato', 'egg', 'lemon', 'banana', 'pie', 'durian', 'watermelon'],
  /** 自己得意：好心的開心撒花 */
  cheer: ['popper', 'music', 'balloon', 'rainbow', 'fireworks', 'star'],
  /** 玩家下得好：好心的稱讚 */
  praise: ['thumbsup', 'heart', 'bouquet', 'medal', 'trophy', 'star', 'rose'],
  /** 玩家下得好：壞心的氣到丟東西 */
  sulk: ['tomato', 'egg', 'cake', 'pudding', 'jelly', 'kiwi', 'blueberry', 'strawberry', 'cherry'],
  /** 被丟了好東西：回禮 */
  thanks: ['heart', 'coffee', 'gift', 'rose', 'bouquet'],
} as const

// 轉蛋的數值（v1.1.12 使用者要的大改版）：
//   獎品分三類：互動（丟道具）、頭像（形狀、顏色、花紋、飾品）、牌背。
//   每一抽 GACHA_COST 點、指定類別 GACHA_PICK_COST 點；還沒抽滿的每一樣東西機率都一樣。
//   丟道具三級（普通／閃亮／炫彩）、牌背兩級（普通／閃亮）、頭像零件一級；抽到重複就升一級，抽滿就不會再抽到。
//   抽中之後 GACHA_SHINY 的機會直接變「閃亮」、GACHA_RAINBOW 直接變「炫彩」（v1.2.3 使用者定的；牌背最高閃亮、頭像不會）；
//   連續 GACHA_PITY 抽都沒中，下一抽起機率變 GACHA_SHINY_UP／GACHA_RAINBOW_UP，中一次就回來。

export type GachaCat = 'toss' | 'avatar' | 'back'
/** 類別的順序（轉蛋頁的分頁、指定類別的按鈕） */
export const GACHA_CATS: GachaCat[] = ['toss', 'avatar', 'back']

/** 抽一次幾點；指定類別幾點 */
export const GACHA_COST = 4
export const GACHA_PICK_COST = 5
/** 直接變閃亮、炫彩的機率 */
export const GACHA_SHINY = 0.15
export const GACHA_RAINBOW = 0.05
/** 連續幾抽沒中就提高機率；提高後的機率 */
export const GACHA_PITY = 5
export const GACHA_SHINY_UP = 0.3
export const GACHA_RAINBOW_UP = 0.1
/** 各類最高幾級 */
export const GACHA_MAX_TIER: Record<GachaCat, number> = { toss: 3, back: 2, avatar: 1 }

/** 牌背：classic 一開始就有（原本的鈷藍網點），其他 14 種要抽（v1.2.0 含經典共 15 種：前面 5 種樸素、後面花一點；有幾款閃亮的會多一些花紋，使用者要的） */
export const DEFAULT_BACK = 'classic'
export const CARD_BACKS = ['classic', 'ink', 'paper', 'crimson', 'candy', 'diag', 'waves', 'sun', 'night', 'botanic', 'tartan', 'bauhaus', 'memphis', 'deco', 'pinwheel'] as const
/** v1.1.12 的舊牌背換成哪一款（抽到的等級搬過去，兩款搬到同一款取高的） */
export const OLD_BACKS: Record<string, string> = { stripes: 'pinwheel', checker: 'bauhaus', grid: 'botanic', argyle: 'tartan', polka: 'memphis', chevron: 'deco', moon: 'night' }
export type CardBackId = (typeof CARD_BACKS)[number]

/** 鼓勵點數（v1.1.12 使用者要的）：連輸幾場送幾點（和局不中斷，贏了重新算）；四種接龍、孔明棋不算 */
export const CHEER_LOSSES = 2
export const CHEER_POINTS = 1
export const CHEER_SKIP = ['solitaire', 'spider', 'freecell', 'pyramid', 'pegs']

/** 扭蛋殼的顏色（上半殼） */
export const GACHA_CAP_COLORS = ['var(--color-red)', 'var(--color-blue)', 'var(--color-yellow)', 'var(--color-green)']

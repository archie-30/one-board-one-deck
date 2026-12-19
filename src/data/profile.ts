// 個人資料的數值：經驗值、等級、稱號的解鎖條件、頭像零件的解鎖等級。
// 稱號名稱與「怎麼解鎖」的說明文字在 strings.ts 的 S.profile.titles。
import type { Acc, Fill, Shape, Tone } from '@/ui/art/look'

/** 每升一級要的經驗值，分段（v0.58.8 使用者要的）：Lv 1～19 每級 200、Lv 20～49 每級 250、Lv 50 以上每級 300
 *  （以前固定：200 → v0.58.7 改 300） */
export const XP_TIERS: { below: number; per: number }[] = [
  { below: 20, per: 200 },
  { below: 50, per: 250 },
  { below: Infinity, per: 300 },
]
/** 舊存檔每級的經驗（照存檔的 xpv）：沒有 xpv＝200、xpv 2＝300；換算時保留等級和這一級的進度 */
export const XP_PER_LEVEL_BY_VERSION: Record<number, number> = { 0: 200, 2: 300 }
/** 等級上限 100（v0.59.4 使用者要的）：到 100 級之後經驗照樣累計，但不再升級、經驗條停在滿格 */
export const MAX_LEVEL = 100
export const LEVEL_CAP_SHOWN = MAX_LEVEL
/** 一局最多拿多少經驗 */
export const XP_GAME_CAP = 50
/** 每日任務：每天要拿幾分（贏一場：低／簡單 1 分、中以上 2 分、挑戰 3 分）、完成時多給多少經驗 */
export const DAILY_GOAL = 3
export const DAILY_XP = 100
/** 週六、週日完成每日任務的經驗 */
export const DAILY_XP_WEEKEND = 150
/** 完成每日任務另外送幾點轉蛋點數（跟贏一場簡單一樣；v1.1.11 使用者要的） */
export const DAILY_GACHA = 1

/** 一局的經驗值：贏 30＋表現 0～10、和 18＋表現 0～4、輸 4＋表現 0～16（輸得越接近越多）；再加難度獎勵（輸、和只拿一半） */
export const XP_RULE = {
  win: { base: 30, perf: 10 },
  draw: { base: 18, perf: 4 },
  loss: { base: 4, perf: 16 },
}
/** 難度獎勵：電腦越強拿越多（沒有難度的撿紅點算中等） */
export const XP_LEVEL_BONUS: Record<string, number> = { low: 0, easy: 0, mid: 4, all: 4, normal: 4, high: 8, hard: 10, master: 12 }

/** 每個玩法最難的那個難度（稱號「在最難的難度贏一場」用） */
export const TOP_LEVEL: Record<string, string> = {
  bigtwo: 'high',
  crazybigtwo: 'high',
  sevens: 'high',
  ninetynine: 'high',
  bluff: 'high',
  solitaire: 'hard',
  spider: 'hard',
  pyramid: 'hard',
  gomoku: 'master',
  go: 'master',
  othello: 'master',
  chess: 'master',
  xiangqi: 'master',
  banqi: 'high',
  checkers: 'master',
  starcheckers: 'master',
  quoridor: 'master',
  dots: 'high',
  hex: 'master',
  morris: 'master',
  abalone: 'high',
  shogi: 'master',
  connect4: 'master',
  battleship: 'master',
  thirteen: 'high',
}

export type TitleRule =
  | { kind: 'free' }
  | { kind: 'level'; n: number }
  | { kind: 'wins'; game: string; n: number }
  | { kind: 'top'; game: string; n: number }
  | { kind: 'played'; n: number }
  | { kind: 'lost'; n: number }
  | { kind: 'allWins' }
  | { kind: 'gamePlayed'; game: string; n: number }
  | { kind: 'allNew' }

/** 有勝負的玩法（「十項全能」要每個都贏過） */
export const ALL_GAMES = ['bigtwo', 'crazybigtwo', 'sevens', 'redpoint', 'solitaire', 'gomoku', 'go', 'othello', 'chess', 'xiangqi']
/** 後來加的八種玩法（「八面玲瓏」要每個都贏過；每種另有一個「玩滿 100 場」的稱號） */
export const NEW_GAMES = ['ninetynine', 'spider', 'freecell', 'banqi', 'checkers', 'starcheckers', 'quoridor', 'dots']

/**
 * 所有稱號（顯示順序）。門檻刻意拉高，不會一下子拿一大堆：
 * 一開始送 3 個；等級稱號；每個玩法 3 個（贏 5 場、贏 30 場、在最難的難度贏 3 場；撿紅點沒有難度，改成贏 80 場）；綜合 4 個。
 */
export const TITLES: { id: string; rule: TitleRule }[] = [
  { id: 'rookie', rule: { kind: 'free' } },
  { id: 'passby', rule: { kind: 'free' } },
  { id: 'messy', rule: { kind: 'free' } },
  { id: 'lv5', rule: { kind: 'level', n: 5 } },
  { id: 'lv10', rule: { kind: 'level', n: 10 } },
  { id: 'lv30', rule: { kind: 'level', n: 30 } },
  { id: 'lv50', rule: { kind: 'level', n: 50 } },
  { id: 'lv66', rule: { kind: 'level', n: 66 } },
  { id: 'lv88', rule: { kind: 'level', n: 88 } },
  { id: 'lv100', rule: { kind: 'level', n: 100 } },
  // 每個玩法 3 個稱號（暗棋、兩種跳棋、步步為營、點格棋、九九、蜘蛛接龍、新接龍是後來加的：有自己的稱號，但「十項全能」還是原本那十種）
  ...[...ALL_GAMES, 'banqi', 'checkers', 'starcheckers', 'quoridor', 'dots', 'ninetynine', 'spider', 'freecell', 'bluff', 'pyramid', 'hex', 'morris', 'pegs', 'abalone', 'shogi', 'connect4', 'battleship', 'thirteen'].flatMap((game) => [
    { id: `${game}A`, rule: { kind: 'wins', game, n: 5 } as TitleRule },
    { id: `${game}B`, rule: { kind: 'wins', game, n: 30 } as TitleRule },
    { id: `${game}Top`, rule: (game === 'redpoint' || game === 'freecell' || game === 'pegs' ? { kind: 'wins', game, n: 80 } : { kind: 'top', game, n: 3 }) as TitleRule },
    // 後來加的玩法：再多一個「這個玩法玩滿 100 場」（輸贏都算）
    ...(NEW_GAMES.includes(game) || game === 'bluff' || game === 'pyramid' || game === 'hex' || game === 'morris' || game === 'pegs' || game === 'abalone' || game === 'shogi' || game === 'connect4' || game === 'battleship' || game === 'thirteen' ? [{ id: `${game}P`, rule: { kind: 'gamePlayed', game, n: 100 } as TitleRule }] : []),
  ]),
  { id: 'played100', rule: { kind: 'played', n: 100 } },
  { id: 'lost50', rule: { kind: 'lost', n: 50 } },
  { id: 'played500', rule: { kind: 'played', n: 500 } },
  { id: 'allWins', rule: { kind: 'allWins' } },
  { id: 'allNew', rule: { kind: 'allNew' } },
]
/** 同時可以裝備幾個稱號 */
export const TITLE_SLOTS = 2

/** 頭像零件：level 1＝一開始就有，其他都要用轉蛋抽（v1.1.12 使用者要的）。
 *  level 是以前照等級解鎖的門檻：只拿來換算舊存檔（已經升過那一級的照樣保留，profile.ts 的 migrate）；0＝改版後新加的，只能抽 */
export const AVATAR_SHAPES: { value: Shape; level: number }[] = [
  { value: 'circle', level: 1 },
  { value: 'square', level: 1 },
  { value: 'triangle', level: 5 },
  { value: 'diamond', level: 12 },
  { value: 'hex', level: 18 },
  { value: 'half', level: 26 },
  { value: 'pill', level: 35 },
  { value: 'drop', level: 50 },
]
export const AVATAR_TONES: { value: Tone; level: number }[] = [
  { value: 'ink', level: 1 },
  { value: 'red', level: 1 },
  { value: 'blue', level: 3 },
  { value: 'yellow', level: 8 },
  { value: 'card', level: 15 },
]
export const AVATAR_FILLS: { value: Fill; level: number }[] = [
  { value: 'solid', level: 1 },
  { value: 'dots', level: 2 },
  { value: 'stripes', level: 7 },
  { value: 'checker', level: 14 },
  { value: 'grid', level: 22 },
  { value: 'split', level: 30 },
]
/** 飾品戴在哪裡（v1.2.9）：最多同時戴兩個，同一個位置只能一個（兩頂帽子會疊在一起） */
export type AccSlot = 'top' | 'eyes' | 'cheek' | 'mouth'
export const ACC_SLOT: Record<Exclude<Acc, 'none'>, AccSlot> = {
  blush: 'cheek',
  glasses: 'eyes',
  shades: 'eyes',
  monocle: 'eyes',
  eyepatch: 'eyes',
  mustache: 'mouth',
  bow: 'top',
  party: 'top',
  headphones: 'top',
  halo: 'top',
  crown: 'top',
  cap: 'top',
  beanie: 'top',
  tophat: 'top',
  catears: 'top',
  horns: 'top',
  flower: 'top',
  sprout: 'top',
}
/** 同時最多戴幾個飾品 */
export const ACC_MAX = 2
export const AVATAR_ACCS: { value: Acc; level: number }[] = [
  { value: 'none', level: 1 },
  { value: 'blush', level: 2 },
  { value: 'glasses', level: 4 },
  { value: 'mustache', level: 6 },
  { value: 'bow', level: 9 },
  { value: 'party', level: 11 },
  { value: 'shades', level: 16 },
  { value: 'headphones', level: 20 },
  { value: 'monocle', level: 24 },
  { value: 'halo', level: 40 },
  { value: 'crown', level: 60 },
  // v1.1.12 新加（只能抽）
  { value: 'cap', level: 0 },
  { value: 'beanie', level: 0 },
  { value: 'tophat', level: 0 },
  { value: 'catears', level: 0 },
  { value: 'horns', level: 0 },
  { value: 'flower', level: 0 },
  { value: 'sprout', level: 0 },
  { value: 'eyepatch', level: 0 },
]

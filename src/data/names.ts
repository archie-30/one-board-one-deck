// 對手的名字、一句話個性與頭像（幾何形狀＋顏色＋花紋）。順序對應 src/engine/common/personas.ts 的打法。
import type { Look } from '@/ui/art/look'
import { lang } from '@/core/lang'

export interface OpponentProfile {
  name: string
  /** 顯示在名字下方的個性 */
  tag: string
  look: Look
  /** 新手打法：困難模式不會出現 */
  beginner?: boolean
}

const ZH_OPPONENTS: OpponentProfile[] = [
  { name: '阿明', tag: '中規中矩', look: { shape: 'circle', tone: 'red', fill: 'solid' } },
  { name: '小美', tag: '精打細算', look: { shape: 'pill', tone: 'blue', fill: 'dots' } },
  { name: '老王', tag: '見牌就壓', look: { shape: 'square', tone: 'ink', fill: 'solid' } },
  { name: '阿豪', tag: '炸彈狂', look: { shape: 'triangle', tone: 'red', fill: 'stripes' } },
  { name: '小花', tag: '佛系', look: { shape: 'half', tone: 'yellow', fill: 'dots' } },
  { name: '阿土伯', tag: '老派', look: { shape: 'square', tone: 'yellow', fill: 'stripes' } },
  { name: '美玲', tag: '穩紮穩打', look: { shape: 'pill', tone: 'card', fill: 'dots' } },
  { name: '志明', tag: '一把梭', look: { shape: 'diamond', tone: 'blue', fill: 'solid' } },
  { name: '春嬌', tag: '先聲奪人', look: { shape: 'circle', tone: 'yellow', fill: 'solid' } },
  { name: '阿福', tag: '憑運氣', look: { shape: 'triangle', tone: 'card', fill: 'dots' } },
  { name: '小胖', tag: '慢熟', look: { shape: 'half', tone: 'red', fill: 'dots' } },
  { name: '阿珠', tag: '見縫插針', look: { shape: 'diamond', tone: 'yellow', fill: 'dots' } },
  { name: '阿雄', tag: '硬碰硬', look: { shape: 'triangle', tone: 'ink', fill: 'solid' } },
  { name: '秀琴', tag: '細心', look: { shape: 'circle', tone: 'blue', fill: 'stripes' } },
  { name: '建國', tag: '照本宣科', look: { shape: 'square', tone: 'card', fill: 'solid' } },
  { name: '淑芬', tag: '高手', look: { shape: 'diamond', tone: 'ink', fill: 'dots' } },
  { name: '阿寶', tag: '新手', look: { shape: 'circle', tone: 'card', fill: 'stripes' }, beginner: true },
  { name: '小黑', tag: '深藏不露', look: { shape: 'pill', tone: 'ink', fill: 'stripes' } },
  { name: '阿達', tag: '急性子', look: { shape: 'triangle', tone: 'yellow', fill: 'solid' } },
  { name: '阿蓮', tag: '溫柔難纏', look: { shape: 'half', tone: 'blue', fill: 'stripes' } },
  { name: '阿傑', tag: '眼明手快', look: { shape: 'pill', tone: 'red', fill: 'solid' } },
  { name: '小芳', tag: '小心翼翼', look: { shape: 'square', tone: 'blue', fill: 'dots' } },
  { name: '阿偉', tag: '愛賭一把', look: { shape: 'half', tone: 'ink', fill: 'solid' } },
  { name: '佩佩', tag: '隨興', look: { shape: 'diamond', tone: 'red', fill: 'stripes' } },
  { name: '大頭', tag: '算很細', look: { shape: 'circle', tone: 'ink', fill: 'dots' } },
  { name: '阿翔', tag: '速戰速決', look: { shape: 'triangle', tone: 'blue', fill: 'dots' } },
  { name: '小琪', tag: '留一手', look: { shape: 'pill', tone: 'yellow', fill: 'stripes' } },
  { name: '阿國', tag: '固執', look: { shape: 'square', tone: 'red', fill: 'dots' } },
  { name: '惠美', tag: '見機行事', look: { shape: 'half', tone: 'card', fill: 'solid' } },
  { name: '阿德', tag: '老實', look: { shape: 'diamond', tone: 'card', fill: 'stripes' } },
]

/** 英文介面的名字與個性（順序跟上面一樣） */
export const EN_OPPONENTS: { name: string; tag: string }[] = [
  { name: 'Max', tag: 'Steady' },
  { name: 'Mia', tag: 'Calculating' },
  { name: 'Walt', tag: 'Always beats' },
  { name: 'Rex', tag: 'Bomb lover' },
  { name: 'Lily', tag: 'Chill' },
  { name: 'Gus', tag: 'Old school' },
  { name: 'Grace', tag: 'Slow & steady' },
  { name: 'Jack', tag: 'All in' },
  { name: 'Ruby', tag: 'Strikes first' },
  { name: 'Lucky', tag: 'Trusts luck' },
  { name: 'Bun', tag: 'Slow starter' },
  { name: 'Pearl', tag: 'Finds gaps' },
  { name: 'Bruno', tag: 'Head-on' },
  { name: 'Clara', tag: 'Careful' },
  { name: 'Ned', tag: 'By the book' },
  { name: 'Iris', tag: 'Expert' },
  { name: 'Benny', tag: 'Newbie' },
  { name: 'Shadow', tag: 'Dark horse' },
  { name: 'Zip', tag: 'Impatient' },
  { name: 'Lotus', tag: 'Sweet but tough' },
  { name: 'Ace', tag: 'Quick eyes' },
  { name: 'Fay', tag: 'Cautious' },
  { name: 'Vic', tag: 'Gambler' },
  { name: 'Pepper', tag: 'Free spirit' },
  { name: 'Noodle', tag: 'Counts all' },
  { name: 'Dash', tag: 'Fast & done' },
  { name: 'Kiki', tag: 'Holds back' },
  { name: 'Stone', tag: 'Stubborn' },
  { name: 'Sage', tag: 'Opportunist' },
  { name: 'Abe', tag: 'Honest' },
]

export const ZH_OPPONENT_NAMES = ZH_OPPONENTS.map((o) => o.name)
export const EN_OPPONENT_NAMES = EN_OPPONENTS.map((o) => o.name)

export const OPPONENTS: OpponentProfile[] = lang === 'en' ? ZH_OPPONENTS.map((o, i) => ({ ...o, ...EN_OPPONENTS[i] })) : ZH_OPPONENTS

export const OPPONENT_NAMES = OPPONENTS.map((o) => o.name)

/** 玩家自己的頭像：黑色圓形 */
export const PLAYER_LOOK: Look = { shape: 'circle', tone: 'ink', fill: 'solid' }

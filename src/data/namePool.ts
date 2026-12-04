// 電腦對手的名字庫（50 個）：名字有不雅字眼時從這裡抽一個替換。前 30 個剛好是 30 位對手的預設名字。
// 另外是名字的長度上限與要濾掉的字眼（濾掉時不提示，直接換成名字庫裡的名字）。
import { lang } from '@/core/lang'
import { EN_OPPONENT_NAMES } from './names'

const ZH_POOL: readonly string[] = [
  '阿明', '小美', '老王', '阿豪', '小花', '阿土伯', '美玲', '志明', '春嬌', '阿福',
  '小胖', '阿珠', '阿雄', '秀琴', '建國', '淑芬', '阿寶', '小黑', '阿達', '阿蓮',
  '阿傑', '小芳', '阿偉', '佩佩', '大頭', '阿翔', '小琪', '阿國', '惠美', '阿德',
  '小安', '阿凱', '文雄', '雅婷', '阿輝', '小玉', '阿龍', '麗華', '阿宏', '小君',
  '阿勇', '怡君', '阿正', '小青', '阿財', '美惠', '阿忠', '小芬', '阿昌', '金花',
]
/** 英文介面的名字庫：前 30 個是英文的預設名字 */
const EN_POOL: readonly string[] = [
  ...EN_OPPONENT_NAMES,
  'Milo', 'Nina', 'Otto', 'Penny', 'Quinn', 'Rosa', 'Sam', 'Tess', 'Uma', 'Vera',
  'Wade', 'Xena', 'Yuki', 'Zane', 'Bea', 'Cody', 'Dora', 'Eli', 'Flo', 'Hugo',
]
export const NAME_POOL: readonly string[] = lang === 'en' ? EN_POOL : ZH_POOL

/** 名字最長多寬：中文字算 2、英數字算 1（最多 6 個中文字或 12 個英數字），畫面才不會被撐爆 */
export const NAME_MAX_WIDTH = 12

/** 不雅字眼（髒話、罵人、色情）：比對時不分大小寫、忽略空白與符號 */
export const BLOCKED_WORDS: readonly string[] = [
  '幹', '操你', '肏', '靠北', '靠杯', '靠夭', '機掰', '雞掰', '機巴', '雞巴', '屌', '婊', '賤', '王八', '白癡', '白痴', '智障',
  '腦殘', '去死', '他媽', '他馬', '你媽', '妳媽', '媽的', '三小', '洨', '屄', '尻', '畜生', '畜牲', '混蛋', '狗娘', '傻逼', '傻b', '垃圾', '廢物',
  '淫', '色情', '做愛', '打砲', '打炮', '約砲', '陰莖', '陰道', '陰唇', '奶頭', '乳頭', '巨乳', '口交', '肛', '射精', '自慰', '打手槍',
  '援交', '小穴', '雞雞', '懶叫', '懶趴', '卵葩', '強姦', '性交', '色狼', '妓',
  'fuck', 'fck', 'shit', 'bitch', 'dick', 'cock', 'pussy', 'cunt', 'asshole', 'bastard', 'slut', 'whore', 'sex', 'porn',
  'nigger', 'nigga', 'fag', 'retard', 'penis', 'vagina', 'boob', 'tits', 'xxx', 'damn',
]

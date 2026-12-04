// 所有顯示文字：照介面語言（core/lang.ts）挑繁體中文或英文那一份。元件裡不要寫死文字，一律從這裡拿。
// 兩份的結構一模一樣（英文那份的型別就是中文那份的型別，少一個欄位就編譯不過）。
import { lang } from '@/core/lang'
import { en } from './strings.en'
import { type Strings, zh } from './strings.zh'

export type { Strings }
export const S: Strings = lang === 'en' ? en : zh

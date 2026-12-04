// 介面語言：繁體中文（zh）或 English（en）。存檔 obod.lang.v1（只放語言）。
// 開機時讀一次就固定（所有文字在載入時就決定好）；換語言＝存起來再重新整理頁面。
import { loadSave, writeSave } from './storage'

export type Lang = 'zh' | 'en'
const saved = typeof localStorage === 'undefined' ? { lang: 'zh' } : loadSave<{ lang: string }>('lang', { lang: 'zh' })
export const lang: Lang = saved.lang === 'en' ? 'en' : 'zh'

/** 語言切換的兩格（名稱不翻譯，誰都看得懂自己的語言） */
export const LANGS = [
  { value: 'zh', label: '繁體中文' },
  { value: 'en', label: 'English' },
]

/** 換語言：存起來、重新整理（extra 是重新整理前要先做的事，例如把歡迎頁打到一半的名字先記起來） */
export function setLang(next: string, extra?: () => void) {
  if (next === lang || (next !== 'zh' && next !== 'en')) return
  writeSave('lang', { lang: next })
  extra?.()
  // 對局中：先照切走時一樣自動存進度（PlayScreen 聽 blur），重新整理後會問要不要接著玩
  window.dispatchEvent(new Event('blur'))
  window.setTimeout(() => location.reload(), 60)
}

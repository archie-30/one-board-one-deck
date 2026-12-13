// 對手頭像的長相：幾何形狀＋顏色＋花紋，加兩點眼睛
export type Shape = 'circle' | 'square' | 'triangle' | 'diamond' | 'half' | 'pill' | 'hex' | 'drop'
export type Tone = 'red' | 'blue' | 'yellow' | 'ink' | 'card'
export type Fill = 'solid' | 'dots' | 'stripes' | 'checker' | 'grid' | 'split'
/** 頭像飾品（玩家自己的頭像才有；對手沒有） */
export type Acc = 'none' | 'blush' | 'glasses' | 'mustache' | 'bow' | 'party' | 'shades' | 'headphones' | 'monocle' | 'halo' | 'crown' | 'cap' | 'beanie' | 'tophat' | 'catears' | 'horns' | 'flower' | 'sprout' | 'eyepatch'
export interface Look {
  shape: Shape
  tone: Tone
  fill: Fill
  acc?: Acc
  /** 第二個飾品（v1.2.9：可以同時戴兩個，位置不能一樣，見 data/profile.ts 的 ACC_SLOT） */
  acc2?: Acc
}
export type Mood = 'idle' | 'think' | 'happy' | 'sad' | 'smug' | 'shock'

// 頭像把自己的表情變化告訴外面包著它的 TossTarget（電腦照表情決定要不要丟玩家，v1.1.12）
import type { InjectionKey } from 'vue'
import type { Mood } from '@/ui/art/look'

export const TOSS_MOOD: InjectionKey<(m: Mood) => void> = Symbol('tossMood')

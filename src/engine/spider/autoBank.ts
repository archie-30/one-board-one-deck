// 觀賞電腦玩用的蜘蛛接龍牌局：發牌順序＋解法，存成字串（src/data/spiderAutoDeals.ts）。
// 解法每一步 4 個字：發牌是「dddd」；移動是「從哪一疊（0～9）＋從第幾張（兩位 16 進位）＋到哪一疊（0～9）」。
import { createSpider, type SpiderAction, type SpiderState, type SuitCount } from './rules'

export function encodeSpiderPath(path: readonly SpiderAction[]): string {
  return path.map((a) => (a.type === 'deal' ? 'dddd' : `${a.from.col}${a.from.index.toString(16).padStart(2, '0')}${a.to.col}`)).join('')
}

export function decodeSpiderPath(text: string): SpiderAction[] {
  const out: SpiderAction[] = []
  for (let i = 0; i < text.length; i += 4) {
    const w = text.slice(i, i + 4)
    if (w === 'dddd') out.push({ type: 'deal' })
    else out.push({ type: 'move', from: { col: Number(w[0]), index: parseInt(w.slice(1, 3), 16) }, to: { col: Number(w[3]) } })
  }
  return out
}

/** 從牌庫的一筆拿出開局與解法 */
export function fromAutoBank(entry: string, suits: SuitCount): { state: SpiderState; path: SpiderAction[] } {
  const [order, path] = entry.split(':')
  const ids = Array.from({ length: order.length / 2 }, (_, i) => parseInt(order.slice(i * 2, i * 2 + 2), 16))
  return { state: createSpider(ids, suits), path: decodeSpiderPath(path) }
}

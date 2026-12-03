// 產生「觀賞電腦玩」用的蜘蛛接龍牌局（2 種、4 種花色，連解法一起存），寫到 src/data/spiderAutoDeals.ts。
// 用法：npx vitest run -c scripts/vitest.gen.config.ts（要好幾分鐘；平常的 npm run test 不會跑到它）
// 每一副都是 engine/spider/solver.ts 的 buildSolvableSpider 做出來、並用真的規則照解法重玩驗證過的。
import { writeFileSync } from 'node:fs'
import { it } from 'vitest'
import { applySpider, createSpider, type SpiderAction, type SpiderState } from '../src/engine/spider/rules'
import { buildSolvableSpider } from '../src/engine/spider/solver'
import { encodeSpiderPath } from '../src/engine/spider/autoBank'

const WANT = Number(process.env.WANT ?? 20)
it('產生觀賞用的蜘蛛接龍牌局', () => {
  const out: Record<number, string[]> = {}
  for (const suits of [2, 4] as const) {
    const list: string[] = []
    for (let seed = 1; list.length < WANT; seed++) {
      const r = buildSolvableSpider(seed * 104729 + suits, suits, 60000, 3)
      if (!r) continue
      let s: SpiderState = createSpider(r.order, suits)
      for (const a of r.path as SpiderAction[]) {
        const x = applySpider(s, a)
        if (!x.ok) throw new Error('bad path')
        s = x.state
      }
      if (!s.won) throw new Error('not won')
      list.push(r.order.map((id) => id.toString(16).padStart(2, '0')).join('') + ':' + encodeSpiderPath(r.path))
    }
    out[suits] = list
  }
  const body = `// 觀賞電腦玩用的蜘蛛接龍牌局（自動產生，請用 scripts/find-spider-auto.test.ts 重新產生，不要手改）。
// 每一副是「發牌順序:解法」：發牌順序每張牌兩位 16 進位；解法每一步 4 個字（engine/spider/autoBank.ts）。
// 只有觀賞電腦玩時才載入。
export const SPIDER_AUTO_DEALS: Record<2 | 4, string[]> = {
  2: [
${out[2].map((s) => `    '${s}',`).join('\n')}
  ],
  4: [
${out[4].map((s) => `    '${s}',`).join('\n')}
  ],
}
`
  writeFileSync(new URL('../src/data/spiderAutoDeals.ts', import.meta.url), body)
}, 3600000)

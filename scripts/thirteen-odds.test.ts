// 十三隻：統計「一般人擺出來的每一墩」強度分布，寫進 src/engine/thirteen/odds.ts
// 先用直覺擺法統計一次，再用中難度（照第一次的表擺）再統計一次
import { writeFileSync } from 'node:fs'
import { test } from 'vitest'
import { arrangeThirteen, greedyRows, power, type Tables } from '@/engine/thirteen/ai'
import { dealThirteen, evalHand } from '@/engine/thirteen/rules'

const N = 101
function quant(xs: number[]): number[] {
  xs.sort((a, b) => a - b)
  return Array.from({ length: N }, (_, i) => xs[Math.min(xs.length - 1, Math.floor((i / (N - 1)) * (xs.length - 1)))])
}
function collect(deals: number, arrange: (h: number[]) => number[][]): Tables {
  const rows: number[][] = [[], [], []]
  for (let s = 0; s < deals; s++) {
    const st = dealThirteen(9000 + s)
    for (const h of st.hands) arrange(h).forEach((r, i) => rows[i].push(power(evalHand(r))))
  }
  return { head: quant(rows[0]), mid: quant(rows[1]), tail: quant(rows[2]) }
}

test('thirteen odds', () => {
  const t1 = collect(1500, (h) => greedyRows(h))
  const t2 = collect(250, (h) => arrangeThirteen(h, 'mid', undefined, 1, t1).play.rows)
  const line = (n: string, q: readonly number[]) => `export const ${n}: readonly number[] = [${q.join(',')}]\n`
  writeFileSync(
    'src/engine/thirteen/odds.ts',
    '// 一般人擺出來的頭／中／尾墩強度（ai.ts 的 power）分位數，scripts/thirteen-odds.test.ts 產生\n' + line('HEAD_Q', t2.head) + line('MID_Q', t2.mid) + line('TAIL_Q', t2.tail),
  )
}, 600000)

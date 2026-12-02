// 預覽：node frame.cjs 輸出資料夾 t1 t2 ...
const { chromium } = require('/opt/node22/lib/node_modules/playwright')
;(async () => {
  const out = process.argv[2], ts = process.argv.slice(3).map(Number)
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1920, height: 1080 } })
  p.on('pageerror', e => console.log('PAGEERR', e.message)); p.on('console', m => m.type() === 'error' && console.log('CONSOLE', m.text()))
  await p.goto('file://' + __dirname + '/video.html')
  await p.waitForFunction(() => typeof window.__seek === 'function')
  await p.evaluate(() => { for (const t of [0, 1, 2, 3]) window.__seek(t * 3 + 0.5) })
  await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(800)
  for (const t of ts) { await p.evaluate(t => window.__seek(t), t); await p.evaluate(() => document.fonts.ready); await p.screenshot({ path: `${out}/t${t}.png` }) }
  await b.close()
})()

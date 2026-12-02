// 逐格渲染：node capture.cjs 起始格 結束格(不含) 輸出檔；每格 t = i/30，單向遞增
const { chromium } = require('/opt/node22/lib/node_modules/playwright')
const { spawn } = require('child_process')
const FPS = 30
;(async () => {
  const [a, b, out] = [Number(process.argv[2]), Number(process.argv[3]), process.argv[4]]
  const br = await chromium.launch(); const p = await br.newPage({ viewport: { width: 1920, height: 1080 } })
  p.on('pageerror', e => console.log('PAGEERR', e.message))
  await p.goto('file://' + __dirname + '/video.html')
  await p.waitForFunction(() => typeof window.__seek === 'function')
  // 先把每個場景都走過一次，讓字型分段都載入
  await p.evaluate(() => { for (let t = 0; t < 60; t += 1.5) window.__seek(t) })
  await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(1500); await p.evaluate(() => document.fonts.ready)
  const ff = spawn('ffmpeg', ['-y', '-v', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-i', '-', '-c:v', 'libx264', '-crf', '12', '-preset', 'fast',
    '-pix_fmt', 'yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', out], { stdio: ['pipe', 'inherit', 'inherit'] })
  for (let i = a; i < b; i++) {
    await p.evaluate(t => window.__seek(t), i / FPS)
    const buf = await p.screenshot({ type: 'png' })
    if (!ff.stdin.write(buf)) await new Promise(r => ff.stdin.once('drain', r))
  }
  ff.stdin.end(); await new Promise(r => ff.on('close', r))
  if (a === 0) { require('fs').writeFileSync(__dirname + '/events.json', JSON.stringify(await p.evaluate(() => window.__events))) }
  await br.close()
})()

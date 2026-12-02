// 共用：開瀏覽器、跳過新手畫面、用 CDP screencast 錄高解析畫面（含時間戳）
const { chromium } = require('/opt/node22/lib/node_modules/playwright')
const fs = require('fs')
exports.launch = async (opts = {}) => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
  const ctx = await b.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1.5, hasTouch: false })
  await ctx.addInitScript(() => {
    if (!localStorage.getItem('obod.welcome.v1')) {
      localStorage.setItem('obod.welcome.v1', JSON.stringify({ done: true }))
      localStorage.setItem('obod.news.v1', JSON.stringify({ seen: ['modes-2026-12-shogi'] }))
      localStorage.setItem('obod.profile.v1', JSON.stringify({ name: '小明' }))
      localStorage.setItem('obod.settings.v1', JSON.stringify({ music: false, fullscreen: false, modeView: 'deck', ...(window.__SET || {}) }))
    }
  })
  const page = await ctx.newPage()
  page.on('pageerror', e => console.log('PAGEERR', e.message))
  await page.goto('http://127.0.0.1:5173/one-board-one-deck/')
  return { b, ctx, page }
}
// 錄影：每張畫面存成 jpg，記時間戳；stop() 後輸出 concat 清單
exports.recorder = async (page, dir) => {
  fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true })
  const cdp = await page.context().newCDPSession(page)
  const frames = []
  cdp.on('Page.screencastFrame', async ev => {
    const i = frames.length
    frames.push({ t: ev.metadata.timestamp, f: `f${String(i).padStart(5, '0')}.jpg` })
    fs.writeFileSync(`${dir}/${frames[i].f}`, Buffer.from(ev.data, 'base64'))
    cdp.send('Page.screencastFrameAck', { sessionId: ev.sessionId }).catch(() => {})
  })
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: 1920, maxHeight: 1080, everyNthFrame: 1 })
  return async () => {
    await cdp.send('Page.stopScreencast').catch(() => {})
    let list = ''
    for (let i = 0; i < frames.length; i++) {
      const d = i + 1 < frames.length ? frames[i + 1].t - frames[i].t : 0.05
      list += `file '${frames[i].f}'\nduration ${Math.max(d, 0.001).toFixed(4)}\n`
    }
    list += `file '${frames[frames.length - 1].f}'\n`
    fs.writeFileSync(`${dir}/list.txt`, list)
    return frames.length
  }
}

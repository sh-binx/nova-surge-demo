// 폴더블 네 화면에서 글과 단추가 온전한지, 휴대폰을 세로로 들거나 PC 창을 세로로 좁히면 안내를 띄우고 멈추는지 본다(웹판).
// 사용: node toss/scripts/verify-fold-webkit.mjs   (slice/ 를 직접 내준다)
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import http from 'node:http'
const { webkit } = createRequire(import.meta.url)('playwright')
const root = fileURLToPath(new URL('../../', import.meta.url))
const type = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.webp': 'image/webp', '.png': 'image/png', '.json': 'application/json' }
const server = http.createServer(async (q, s) => {
  try { const name = decodeURIComponent(new URL(q.url, 'http://x').pathname), body = await readFile(path.join(root, name)); s.writeHead(200, { 'content-type': type[path.extname(name)] ?? 'application/octet-stream' }); s.end(body) }
  catch { s.writeHead(404); s.end() }
})
await new Promise(ok => server.listen(0, '127.0.0.1', ok))
const origin = 'http://127.0.0.1:' + server.address().port
const browser = await webkit.launch(), faults = []
// 아이폰 듀오를 펼친 화면과 접은 화면, 안드로이드 폴더블 안쪽 화면을 눕혔을 때와 세웠을 때
const FOLDS = [[951, 669], [678, 466], [832, 749], [749, 832]], PHONES = [[390, 844], [360, 740], [669, 951], [669, 819]]
// PC에서 화면을 반으로 나눈 창은 그대로 두고, 그보다 좁은 창만 막는다
const HALVES = [[960, 970], [720, 789]], NARROWS = [[540, 960], [600, 900], [800, 1000]]
async function open([width, height], touch = true) {
  const page = await (await browser.newContext({ viewport: { width, height }, isMobile: touch, hasTouch: touch })).newPage()
  page.on('pageerror', e => faults.push(`${width}x${height} ${e.message}`))
  await page.route(u => u.origin !== origin, r => r.abort())
  await page.goto(origin + '/slice/index.html?dev')
  await page.waitForFunction(() => window.__test && window.__begin && window.__die, null, { timeout: 60000 })
  return page
}
const shown = page => page.evaluate(() => document.getElementById('turnPhone').checkVisibility())
const pick = page => page.evaluate(() => { __begin(8); __fast(.1); for (let i = 0; i < 30 && __slice.state.ST === 'levelup'; i++) document.querySelector('#cards .card').click() })
async function fold([width, height]) {
  const page = await open([width, height])
  // 단추와 제목이 창 밖으로 나가거나 서로 덮으면 이름을 돌려준다
  const check = async name => {
    await page.waitForTimeout(500)
    const bad = await page.evaluate(parts => {
      const at = [...document.querySelectorAll(parts)].filter(e => e.checkVisibility({ opacityProperty: true, visibilityProperty: true })).map(e => ({ e, n: e.id || e.textContent.trim().slice(0, 14), r: e.getBoundingClientRect() }))
        .filter(({ e, r }) => { const hit = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2); return r.width > 4 && (!hit || e.contains(hit) || hit.contains(e)) })
      const bad = at.filter(({ r }) => r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1).map(a => a.n + ' 창 밖')
      at.forEach((a, i) => at.slice(i + 1).forEach(b => {
        const w = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left), h = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top)
        if (w > 20 && h > 2 && !a.e.contains(b.e) && !b.e.contains(a.e)) bad.push(a.n + ' 겹침 ' + b.n)
      }))
      return at.length ? bad : ['보이는 것이 없음']
    }, 'button,[role=button],#over h1,.gateNext,.result-salvage,.hup .lbl')
    if (bad.length) faults.push(`${width}x${height} ${name}: ${bad.join(', ')}`)
  }
  assert.equal(await shown(page), false, `${width}x${height} 폴더블을 막음`)
  await check('첫 화면')
  await page.tap('#hangarBtn'); await check('격납고')
  // 강화 설명이 옆 단추 밑으로 들어가지 않는다
  const cut = await page.evaluate(() => [...document.querySelectorAll('.hup')].filter(u => { const r = document.createRange(); r.selectNodeContents(u.querySelector('.lbl')); return r.getBoundingClientRect().right > u.querySelector('button').getBoundingClientRect().left + 1 }).map(u => u.textContent.trim().slice(0, 20)))
  if (cut.length) faults.push(`${width}x${height} 격납고 글 잘림: ${cut}`)
  await page.tap('#hBack')
  await pick(page); await check('비행')
  await page.evaluate(() => __die()); await page.waitForFunction(() => document.querySelector('#retryBtn').checkVisibility(), null, { timeout: 9000 }); await page.waitForTimeout(900); await check('결과')
  await page.context().close()
}
async function phone([width, height]) {
  const page = await open([width, height])
  assert.equal(await shown(page), true, `${width}x${height} 세로를 막지 않음`)
  await page.setViewportSize({ width: height, height: width })
  await page.waitForFunction(() => !document.getElementById('turnPhone').checkVisibility())
  await pick(page)
  assert.equal(await page.evaluate(() => __slice.state.ST), 'play')
  await page.setViewportSize({ width, height })
  await page.waitForFunction(() => __slice.state.ST === 'pause')
  assert.equal(await shown(page), true)
  await page.setViewportSize({ width: height, height: width })
  await page.waitForFunction(() => !document.getElementById('turnPhone').checkVisibility())
  await page.tap('#resumeBtn')
  await page.waitForFunction(() => __slice.state.ST === 'play')
  await page.context().close()
}
async function half(size) {
  const page = await open(size, false)
  assert.equal(await shown(page), false, `${size.join('x')} 반으로 나눈 PC 창을 막음`)
  await page.context().close()
}
async function narrow([width, height]) {
  const page = await open([width, height], false)
  assert.equal(await shown(page), true, `${width}x${height} PC 세로 창을 막지 않음`)
  assert.equal(await page.evaluate(() => document.getElementById('turnPhone').textContent), 'Make the window widerNOVA ACE plays in landscape.')
  await page.setViewportSize({ width: 1280, height })
  await page.waitForFunction(() => !document.getElementById('turnPhone').checkVisibility())
  await pick(page)
  await page.setViewportSize({ width, height })
  await page.waitForFunction(() => __slice.state.ST === 'pause')
  await page.setViewportSize({ width: 1280, height })
  await page.click('#resumeBtn')
  await page.waitForFunction(() => __slice.state.ST === 'play')
  await page.context().close()
}
try {
  await Promise.all(FOLDS.map(fold))
  await Promise.all(HALVES.map(half))
  // 멈춤을 보는 시험은 하나씩 연다. 함께 열면 다른 창이 초점을 가져가 게임이 스스로 멈춘다.
  for (const size of PHONES) await phone(size)
  for (const size of NARROWS) await narrow(size)
  assert.deepEqual(faults, [])
  console.log('통과: 폴더블 네 화면은 온전하고, 휴대폰 세로 네 화면과 PC의 좁은 창 세 크기는 안내와 함께 멈췄다가 가로에서 이어진다. 반으로 나눈 PC 창은 막지 않는다')
} finally { await browser.close(); server.close() }

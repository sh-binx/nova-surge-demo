// 1920×1080 보다 큰 창에서 글자·단추가 창에 맞춰 커지는지, 마우스를 둔 곳으로 기체가 가고 2D 표시가 기체에 붙는지 본다.
// 사용: node toss/scripts/verify-wide-webkit.mjs   (slice/ 를 직접 내준다)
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
async function look([width, height]) {
  const page = await (await browser.newContext({ viewport: { width, height } })).newPage()
  page.on('pageerror', e => faults.push(`${width} ${e.message}`))
  await page.route(u => u.origin !== origin, r => r.abort())
  await page.goto(origin + '/slice/index.html?dev')
  await page.waitForFunction(() => window.__test && window.__begin && window.__die, null, { timeout: 60000 })
  await page.waitForTimeout(1200)
  await page.addStyleTag({ content: '*,*::before,*::after{animation:none!important;transition:none!important}' })
  const seen = {}
  const take = async name => { await page.waitForTimeout(250); seen[name] = await page.evaluate(() => [...document.querySelectorAll('#ui button,#ui h1,#ui .side,#ui .card')].filter(e => e.checkVisibility()).map(e => { const r = e.getBoundingClientRect(); return { id: e.id || e.className, at: [r.left, r.top, r.width, r.height] } })) }
  await take('첫 화면')
  await page.click('#hangarBtn'); await take('격납고')
  await page.waitForFunction(() => { const c = document.querySelector('#hcv'), r = c.getBoundingClientRect(); return c.width / r.width > .99 && c.height / r.height > .99 }, null, { timeout: 15000 })
    .catch(async () => assert.fail(`${width} 격납고 기체 그림이 흐리다 ` + await page.evaluate(() => { const c = document.querySelector('#hcv'), r = c.getBoundingClientRect(); return [c.width, r.width, c.height, r.height].join(' ') })))
  await page.click('#hBack')
  await page.evaluate(() => { __begin(8); __fast(.1) }); await take('강화')
  await page.evaluate(() => { for (let i = 0; i < 30 && __slice.state.ST === 'levelup'; i++) document.querySelector('#cards .card').click() })
  const at = []
  for (const x of [.35, .65]) { // 마우스로 찍은 곳에 기체가 간다
    await page.mouse.move(width * x, height * .8); await page.mouse.down()
    for (let i = 0; i < 24; i++) { await page.evaluate(() => { __test.fly({ hp: 100, maxhp: 100, pendingOffers: 0, invUntil: performance.now() + 9e4 }) }); await page.waitForTimeout(60) }
    at.push(await page.evaluate(() => __snap().px)); await page.mouse.up()
  }
  const art = await page.evaluate(() => { const f = document.querySelector('#fx'), c = document.querySelector('#c'), r = f.getBoundingClientRect(), p = __test.screenPos(), k = +getComputedStyle(document.documentElement).getPropertyValue('--k')
    const u = document.querySelector('#ui').getBoundingClientRect(); return { fx: [r.width, r.height], ui: [u.left, u.top, u.width, u.height], buffer: [f.width, f.height, c.width, c.height], ship: [p.x * k / r.width, p.y * k / r.height] } })
  // 토스판은 같은 화면 뒤에 toss.css 를 덧붙인다 — 그 규칙이 화면 틀을 창 밖으로 밀지 않는지
  //   비행 중에는 #ui.playing 규칙이 덮으므로 결과 화면에서 잰다
  const css = (await readFile(process.env.TOSS_CSS || path.join(root, 'toss/src/toss.css'), 'utf8')).replace(/@font-face\{[^}]*\}/g, '')
  await page.evaluate(css => { document.head.append(Object.assign(document.createElement('style'), { textContent: css })); __die() }, css)
  await page.waitForFunction(() => !document.querySelector('#ui').classList.contains('playing'), null, { timeout: 8000 })
  const toss = await page.evaluate(() => { const r = document.querySelector('#ui').getBoundingClientRect(); return [r.left, r.top, r.width, r.height] })
  await page.context().close()
  return { toss, width, height, k: Math.max(1, Math.min(width / 1920, height / 1080)), seen, at, art }
}
try {
  const [base, ...wide] = await Promise.all([[1920, 1080], [2560, 1440], [3360, 1890]].map(look))
  for (const { width, height, k, seen, at, art, toss } of [base, ...wide]) {
    assert.deepEqual(toss.map(Math.round), [0, 0, width, height], `${width} 토스판 화면 틀이 창과 다름`)
    assert.deepEqual([...art.fx, ...art.ui].map(Math.round), [width, height, 0, 0, width, height], `${width} 화면을 채우지 않음`)
    assert(art.buffer[0] >= width && art.buffer[2] >= width, `${width} 그림 화소가 창보다 적음 ${art.buffer}`)
    assert(at[0] < -.5 && at[1] > .5, `${width} 마우스를 따라가지 않음 ${at}`)
    at.forEach((x, i) => assert(Math.abs(x - base.at[i]) < .6, `${width} 기체 자리가 다름 ${at} 기준 ${base.at}`))
    assert(Math.abs(art.ship[1] - base.art.ship[1]) < .01, `${width} 기체 높이가 다름`)
    for (const name in seen) {
      assert.deepEqual(seen[name].map(b => b.id), base.seen[name].map(b => b.id), `${width} ${name} 요소가 다름`)
      seen[name].forEach((b, i) => b.at.forEach((v, j) => assert(Math.abs(v - base.seen[name][i].at[j] * k) < 2 * k, `${width} ${name} ${b.id} 자리·크기 ${b.at.map(Math.round)} 기준 ${base.seen[name][i].at.map(n => Math.round(n * k))}`)))
    }
  }
  assert.deepEqual(faults, [])
  console.log('통과: 큰 창 두 크기에서 글자·단추가 같은 비율로 커지고 조종 자리가 맞음', JSON.stringify([base, ...wide].map(r => r.at.map(v => +v.toFixed(2)))))
} finally { await browser.close(); server.close() }

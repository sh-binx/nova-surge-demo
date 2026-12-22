// 강화 카드의 이름·단계·설명·진화 조건은 어느 카드가 나와도, 어느 화면에서도 카드 안에 들어온다.
// 카드는 무작위로 나오므로 고르면서 되풀이해 모든 카드와 진화 직전 상태를 지나간다.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { webkit } from 'playwright'
import { origin } from './flight-page.mjs'
const sizes = [[320, 568], [360, 640], [390, 844], [568, 320], [667, 375], [844, 390], [821, 462], [1280, 720]]
const mock = readFileSync(new URL('../e2e/mock-sdk.js', import.meta.url), 'utf8')
const browser = await webkit.launch()
let failed = 0
try {
  // 노치 여백은 가로로 눕혔을 때만 양옆에 생긴다.
  const insets = side => `window.__MOCK_CFG__={insets:{top:0,left:${side},right:${side},bottom:21}};` + mock
  const upright = ([w, h]) => w < h
  for (const [name, dir, sdk, shapes] of [['포털 영어', '../../slice/', '', sizes],
    ['토스 한국어 세로', '../dist/', insets(0), sizes.filter(upright)], ['토스 한국어 가로', '../dist/', insets(47), sizes.filter(s => !upright(s))]]) {
    const root = new URL(dir, import.meta.url), errors = [], bad = new Map(), seen = new Set()
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
    page.on('pageerror', e => errors.push(e.message))
    await page.route('**/*', r => {
      const u = new URL(r.request().url()), file = u.pathname.slice(1) || 'index.html'
      return u.origin === origin && /^([\w-]+\/)*[\w.-]+$/.test(file) ? r.fulfill({ path: fileURLToPath(new URL(file, root)) }).catch(() => r.abort()) : r.abort()
    })
    if (sdk) await page.addInitScript({ content: sdk })
    await page.addInitScript(() => { let s = 77; Math.random = () => ((s = s * 16807 % 2147483647) / 2147483647) })
    await page.goto(origin + '/?dev')
    await page.waitForFunction(() => window.__test && window.__begin)
    for (let run = 0; run < 5; run++) {
      await page.evaluate(() => __begin())
      for (let round = 0; round < 18; round++) {
        await page.evaluate(() => __test.offerNow())
        for (const [width, height] of shapes) {
          await page.setViewportSize({ width, height })
          const cards = await page.evaluate(() => {
            for (const a of document.getAnimations()) try { a.finish() } catch { /* 끝없는 장식 */ }
            return [...document.querySelectorAll('#cards .card')].map(card => {
              const b = card.getBoundingClientRect()
              const out = [...card.querySelectorAll('.nm,.lv,.ds,.evo>*,.recipe>*,.rr')].flatMap(el => {
                const range = document.createRange()
                range.selectNodeContents(el)
                const r = range.getBoundingClientRect()
                const over = Math.max(b.left - r.left, r.right - b.right, b.top - r.top, r.bottom - b.bottom)
                return r.width && over > -2 ? [`${el.className || el.tagName} ${over.toFixed(1)}`] : []
              })
              const title = card.querySelector('.nm'), lines = title.getBoundingClientRect().height / parseFloat(getComputedStyle(title).lineHeight)
              if (lines > 2.3) out.push(`이름 ${lines.toFixed(1)}줄`)
              return { id: card.dataset.upgrade, evo: !!card.querySelector('.evo>*'), out }
            })
          })
          for (const c of cards) {
            seen.add(c.id)
            if (c.out.length) bad.set(`${width}x${height} ${c.id}`, c.out.join(', '))
          }
        }
        await page.evaluate(n => { const all = document.querySelectorAll('#cards .card'); all[n % all.length].click() }, round + run)
        await page.waitForTimeout(40)
      }
    }
    console.log(name, '카드', seen.size + '종', '넘침', bad.size)
    for (const [where, what] of [...bad].slice(0, 12)) console.log(' ', where, what)
    failed += bad.size
    assert.deepEqual(errors, [])
    assert(seen.size >= 15, '카드를 충분히 만나지 못함')
    await page.close()
  }
} finally { await browser.close() }
assert.equal(failed, 0, '카드 밖으로 나간 글자가 있음')

// 보스는 어떤 공격도 뚫지 못하고, 화면 속도와 상관없이 같은 피해를 받으며, 맞으면 선체가 번쩍인다.
// 사용: node toss/scripts/verify-boss-hit-webkit.mjs [대조할 index.html]
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import { webkit } from 'playwright'
const root = new URL('../../slice/', import.meta.url), base = 'http://127.0.0.1:3030/slice/'
const hook = 'if(DEV)window.__test={'
const source = readFileSync(process.argv[2] || new URL('index.html', root), 'utf8')
assert.equal(source.split(hook).length, 2)
const html = source.replace(hook, 'if(DEV)window.ev=s=>eval(s);' + hook)
const browser = await webkit.launch()
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.route('**/*', r => {
    const u = new URL(r.request().url())
    if (!u.href.startsWith(base)) return r.abort()
    const name = u.pathname.slice('/slice/'.length)
    return name ? r.fulfill({ path: fileURLToPath(new URL(name, root)) }).catch(() => r.abort()) : r.fulfill({ body: html, contentType: 'text/html' })
  })
  await page.addInitScript(() => {
    const raf = requestAnimationFrame
    window.requestAnimationFrame = fn => { if (fn.name === 'frame') { window.tick = fn; return 1 } return raf(fn) }
    window.time = 1000
    Object.defineProperty(performance, 'now', { value: () => window.time })
    let s = 2044
    Math.random = () => ((s = s * 16807 % 2147483647) / 2147483647)
  })
  await page.goto(base + '?dev')
  await page.waitForFunction(() => window.tick && window.ev && ev('!!FLEET.parts'))
  await page.evaluate(() => { document.querySelector('#playBtn').click(); window.tick(window.time += 25) })
  await page.evaluate(() => ev('maybeOffer=()=>{}')) // 강화 선택 창이 측정을 멈추지 않게
  const bosses = ['warden', 'elite', 'monarch', 'hive', 'twin', 'minelayer', 'aegis', 'gatekeeper']
  for (const kind of bosses) {
    await page.evaluate(k => ev(`fleetPrime('${k}')`), kind)
    await page.waitForFunction(k => ev(`!!FLEET.skin['${k}']`), kind)
  }
  const measure = (...args) => page.evaluate(([src, args]) => ev('(' + src + ')').apply(null, args), [((kind, w, lv, ms, off, shield) => {
    S.plvs[w] = lv; S.primary = w; S.fireRate = .18; S.fireT = S.beamTick = 0; S.maxhp = S.hp = 1e6; S.invUntil = 1e12; S.lullUntil = 1e9
    for (const f of [...foes]) releaseFoe(f)
    for (const x of bullets) bPool.put(x.m); bullets.length = 0
    for (const x of lances) lbPool.put(x.m); lances.length = 0
    const f = spawnFoe(kind, 0, -6); f.hp = f.max = 1e7
    if (f.segsAlive && !shield) f.segsAlive = 0
    const born = new Set, passed = new Set, ahead = new Map; let lift = 0, hot = 0, beam = null, n = Math.round(3000 / ms), segs = shield ? f.segHp.reduce((a, b) => a + b) : 0
    for (let i = 0; i < n; i++) {
      f.m.position.x = 0; f.m.position.z = -6; f.phase = 'hover'; f.pt = 0; S.xp = 0
      // 쌍둥이 전투기는 스스로 정한 궤적을 날므로 기체가 따라붙는다
      player.position.x = tx = off + (kind === 'twin' ? Math.sin((S.t + ms / 1000) * .9) * FW * .55 : 0)
      if (shield) f.segHp.fill(1e6)
      for (const o of [...foes]) if (o !== f) releaseFoe(o)
      window.tick(window.time += ms)
      for (const x of [...bullets, ...lances]) { // 앞에 있던 탄이 선체 폭 안에서 뒤로 넘어가면 통과
        born.add(x)
        const inside = Math.abs(x.m.position.x - f.m.position.x) < hitWide(f), dz = x.m.position.z - f.m.position.z
        if (inside && dz > 0) ahead.set(x, 1)
        else if (!inside) ahead.delete(x)
        else if (dz < -f.r - .5 && ahead.has(x)) passed.add(x)
      }
      const heat = f.m.userData.heat
      if (heat) { lift = Math.max(lift, heat.uLift.value); hot = Math.max(hot, ...heat.uHit.value.map(h => h.z)) }
      if (w === 'laser') { const m = window.__beam.children[0]; beam = window.__beam.position.z + m.position.z - 17 * m.scale.z + 6 - hullFront(f, off) } // 이 프레임에 보스가 움직이기 전 자리(0, -6)와 비교
    }
    const heat = f.m.userData.heat; bullets.length = 0; S.primary = 'rail'; S.fireT = 9
    for (let i = 0; i < 40; i++) { S.fireT = 9; for (const x of lances) lbPool.put(x.m); lances.length = 0; window.tick(window.time += 25) }
    return { fired: born.size, passed: passed.size, rate: (1e7 - f.hp) / 3, lift, hot, rest: heat?.uLift.value, beam }
  }).toString(), args])
  for (const [w, lv] of [['pulse', 1], ['pulse', 7], ['pulse', 10], ['spread', 4], ['spread', 10], ['rail', 4], ['rail', 10], ['laser', 4], ['laser', 10]]) {
    const pair = []
    for (const ms of [1000 / 60, 1000 / 30]) {
      const r = await measure('warden', w, lv, ms, 0, false)
      assert.equal(r.passed, 0, JSON.stringify([w, lv, ms, r]))
      assert(r.lift > .3 && r.hot > .5 && r.rest < .02, JSON.stringify([w, lv, r]))
      if (w === 'laser') assert(Math.abs(r.beam) < .02, JSON.stringify(r))
      pair.push(r.rate)
    }
    console.log(w, lv, '초당 피해 60fps', pair[0].toFixed(0), '30fps', pair[1].toFixed(0))
    assert(Math.abs(pair[1] / pair[0] - 1) < .13, w + lv + ' 화면 속도에 따라 피해가 다름 ' + pair)
  }
  for (const kind of bosses) for (const w of ['pulse', 'rail', 'laser']) {
    const r = await measure(kind, w, 7, 1000 / 60, kind === 'twin' ? 1.85 : .4, false)
    assert(r.passed === 0 && r.rate > 0 && r.lift > .3, JSON.stringify([kind, w, r]))
  }
  const ring = await measure('aegis', 'pulse', 10, 1000 / 60, 0, true)
  assert(ring.passed === 0 && ring.rate === 0, '방패 고리가 막는 동안 본체 피해 없음 ' + JSON.stringify(ring))
  assert.deepEqual(errors, [])
  console.log('여덟 보스 네 무기 통과')
} finally { await browser.close() }

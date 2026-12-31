// 원스토어판(dist/onestore) — 공식 SDK(v1.2.0)를 실제로 불러오고 앱 쪽만 흉내 내 순서, 멈춤, 뒤로 가기, 무음, 손잡이 자리를 확인한다.
// 실제 앱의 화면은 여기서 확인할 수 없다. 등록한 뒤 휴대폰에서 따로 본다.
// 사용: npm run build:onestore && node scripts/verify-onestore-webkit.mjs [사진을 남길 폴더]
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import fs from 'node:fs'; import path from 'node:path'
const { webkit } = createRequire(import.meta.url)('playwright')
const ROOT = fileURLToPath(new URL('../../dist/onestore/', import.meta.url)), SHOTS = process.argv[2]
const HOST = 'https://game.onestore.net/play', BASE = 'https://undefined-labs.dev/onestore/nova-ace/'
// 홈페이지 next.config.ts 가 이 주소에 붙일 정책. 기체 모형의 압축을 푸는 데 wasm-unsafe-eval 이 필요하다.
const CSP = "default-src 'self'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' https://h5sdk.onestore.net; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' data: blob:; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors https://*.onestore.co.kr https://*.onestore.net"
const TYPE = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.mp3': 'audio/mpeg', '.woff2': 'font/woff2', '.glb': 'model/gltf-binary' }
const LOCAL = "['localhost','127.0.0.1','[::1]'].includes(location.hostname)"
const results = [], errors = []
const ok = (n, c, x = '') => { results.push(!!c); console.log(`${c ? '✓' : '✗'} ${n}${x !== '' ? '  ' + x : ''}`) }
const sleep = ms => new Promise(r => setTimeout(r, ms))
const browser = await webkit.launch()

async function session({ config = {}, host = true, sdk = true, size = [844, 390], locale = 'ko-KR' } = {}) {
  const [width, height] = size, asked = [], game = BASE + 'index.html?dev'
  const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: true, isMobile: true, locale })
  await ctx.route(/^https?:/, route => {
    const u = new URL(route.request().url()); asked.push(u.href)
    if (u.hostname === 'h5sdk.onestore.net') return sdk ? route.continue() : route.abort()
    if (u.href === HOST) return route.fulfill({ contentType: 'text/html', body: `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0}iframe{border:0;width:100vw;height:100vh;display:block}</style><script>
     const config=${JSON.stringify({ playerId: 'p1', locale: 'ko-KR', ringerSilent: false, safeArea: { top: 0, right: 0, bottom: 16, left: 24 }, ...config })}
     window.log=[];let game
     const post=msg=>game.postMessage({ch:'onestore-h5',v:1,msg},'https://undefined-labs.dev')
     window.fire=(event,data={})=>post({event,data})
     addEventListener('message',e=>{const d=e.data;if(d?.ch!=='onestore-h5')return
      if(d.type==='hello'){game=e.source;game.postMessage({ch:'onestore-h5',v:1,type:'handshake'},e.origin);return}
      const m=d.msg;log.push({a:m.action,p:m.params});if(!m.requestId)return
      post({requestId:m.requestId,success:true,data:m.action==='core.getConfig'?config:{}})})
    </script><iframe src="${game}" allow="autoplay"></iframe>` })
    if (!u.href.startsWith(BASE)) return route.abort()
    const file = path.join(ROOT, u.pathname.slice(new URL(BASE).pathname.length))
    if (!fs.existsSync(file)) { errors.push('없는 파일 ' + u.pathname); return route.fulfill({ status: 404 }) }
    let body = fs.readFileSync(file)
    if (file.endsWith('index.html')) { // 시험용 조작은 내 컴퓨터 주소에서만 열린다. 여기서만 그 조건을 푼다.
      const parts = body.toString().split(LOCAL)
      if (parts.length !== 2) throw Error('시험용 조작의 조건을 찾지 못함')
      body = parts.join('true')
    }
    return route.fulfill({ body, headers: { 'content-type': TYPE[path.extname(file)] ?? 'application/octet-stream', 'content-security-policy': CSP } })
  })
  const page = await ctx.newPage()
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', m => { if (m.type() === 'error' && sdk) errors.push(m.text()) })
  await page.goto(host ? HOST : game)
  const frame = host ? await (await page.waitForSelector('iframe')).contentFrame() : page.mainFrame()
  if (host && sdk) await frame.waitForFunction(() => window.__test && window.__begin && !document.getElementById('appOnly'), null, { timeout: 30000 })
  else await frame.waitForFunction(() => document.querySelector('#appOnly b'), null, { timeout: 20000 })
  await sleep(500)
  const s = { ctx, page, frame, asked,
    log: () => page.evaluate(() => log.map(x => x.a)),
    fire: (e, d) => page.evaluate(([e, d]) => fire(e, d), [e, d]),
    state: () => frame.evaluate(() => ({ st: __slice.state.ST, t: __slice.state.t, au: __test.auState(), muted: __test.audio.muted, sys: __test.audio.sysMuted, ac: __test.audio.ac?.state, pf: __NS_PF.debugState(), mus: localStorage.getItem('ns2_mus') })),
    async back() { await s.fire('lifecycle.backPressed', { seq: Date.now() }); await sleep(250); return page.evaluate(() => log.findLast(x => x.a === 'core.backConsumed')?.p.consumed) },
    async fly() { await frame.evaluate(() => { __begin(0); for (let i = 0; i < 30 && __slice.state.ST === 'levelup'; i++) document.querySelector('#cards .card').click() }); await sleep(500) },
    shot: name => SHOTS && page.screenshot({ path: path.join(SHOTS, name + '.png') }),
  }
  return s
}
// 앱의 손잡이(오른쪽 38, 위 17~57)에 걸리는 글과 단추, 창 밖으로 나간 단추를 찾는다
const covered = s => s.frame.evaluate(() => {
  const seen = e => e.checkVisibility({ opacityProperty: true, visibilityProperty: true }), bad = []
  const name = e => (e.id || e.textContent.trim().slice(0, 14) || e.className) + ''
  for (const e of document.querySelectorAll('#ui *')) {
    if (!seen(e)) continue
    const press = e.matches('button,[role=button],.play,.hbtn'), text = [...e.childNodes].filter(n => n.nodeType === 3 && n.data.trim())
    const boxes = press ? [e.getBoundingClientRect()] : text.flatMap(n => { const r = document.createRange(); r.selectNodeContents(n); return [...r.getClientRects()] })
    for (const q of boxes) {
      if (q.width < 2 || q.height < 2) continue
      if (q.right > innerWidth - 38 && q.left < innerWidth && q.top < 57 && q.bottom > 17) bad.push(name(e) + ' 손잡이')
      if (press && (q.right > innerWidth + 1 || q.left < -1)) bad.push(name(e) + ' 창 밖')
    }
  }
  return [...new Set(bad)]
})
// 띄어쓰기 없는 한 낱말이나 숫자가 두 줄로 꺾인 곳
const broken = s => s.frame.evaluate(() => {
  const bad = [], walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  while (walk.nextNode()) {
    const t = walk.currentNode, e = t.parentElement
    if (!e || /^(SCRIPT|STYLE)$/.test(e.tagName) || !e.checkVisibility({ visibilityProperty: true })) continue
    for (const m of t.data.matchAll(/\S+/g)) {
      const r = document.createRange(); r.setStart(t, m.index); r.setEnd(t, m.index + m[0].length)
      const tops = [...r.getClientRects()].filter(x => x.width > 0).map(x => x.top)
      if (tops.length && Math.max(...tops) - Math.min(...tops) > 4) bad.push(m[0])
    }
  }
  return bad
})
const english = s => s.frame.evaluate(() => {
  const out = [], walk = document.createTreeWalker(document.getElementById('ui'), NodeFilter.SHOW_TEXT)
  while (walk.nextNode()) { const n = walk.currentNode; if (/[A-Za-z]{4,}/.test(n.data) && n.parentElement.checkVisibility({ opacityProperty: true, visibilityProperty: true })) out.push(n.data.trim()) }
  return [...new Set(out)].filter(t => !/^(NOVA|ACE|NOVA ACE|SURGE)$/.test(t))
})

try {
  const jobs = [
    async () => {
      const s = await session({ config: { ringerSilent: true } }), log = await s.log(), a = await s.state()
      ok('초기화를 먼저 하고 로딩을 알린 뒤 한 번만 시작한다', log[0] === 'core.getConfig' && log.indexOf('core.loadingProgress') < log.indexOf('core.ready') && log.filter(x => x === 'core.ready').length === 1, log.filter(x => x.startsWith('core.')).join(' '))
      ok('첫 화면이 열린다', a.st === 'start', a.st)
      ok('무음 모드면 소리를 끄고 시작하고 저장하지 않는다', a.sys && a.au.musOff && a.au.sfxOff && a.mus === null)
      const look = await s.frame.evaluate(() => ({ l: getComputedStyle(document.documentElement).getPropertyValue('--sa-l'), b: getComputedStyle(document.documentElement).getPropertyValue('--sa-b'), lb: document.getElementById('lbBtn').checkVisibility(), ship: !!__hangar.state().ready }))
      ok('시스템 표시줄만큼 화면을 안으로 들인다', look.l === '24px' && look.b === '16px', look.l + ' ' + look.b)
      ok('순위표 단추를 넣지 않는다', !look.lb)
      ok('첫 화면의 뒤로 가기는 앱에 맡긴다', await s.back() === false)
      await s.frame.evaluate(() => document.getElementById('hangarBtn').click()); await sleep(1200)
      ok('격납고에서 뒤로 가기는 첫 화면으로 간다', await s.back() === true && (await s.state()).st === 'start')
      await s.fly(); const b = await s.state(); await sleep(1300); const c = await s.state() // 시간 값은 1초 단위다
      ok('판이 시작된다', b.st === 'play' && c.t > b.t, `${b.t.toFixed(1)}초에서 ${c.t.toFixed(1)}초`)
      await s.fire('lifecycle.pause', { reason: 'background' }); await sleep(250); const d = await s.state(); await sleep(1300); const e = await s.state()
      ok('앱이 멈추라고 하면 판과 소리가 멈춘다', d.st === 'pause' && e.t === d.t && d.muted && e.ac !== 'running', `${e.ac}`)
      await s.fire('lifecycle.resume', { ringerSilent: false }); await sleep(400); const f = await s.state()
      ok('돌아오면 이어하기를 기다린다', f.st === 'pause' && f.t === d.t && !f.muted)
      ok('무음이 풀리면 앱이 끈 소리를 되돌린다', !f.sys && !f.au.musOff && !f.au.sfxOff)
      await s.frame.evaluate(() => document.getElementById('resumeBtn').click()); await sleep(1500); const g = await s.state()
      ok('이어하기로 판이 이어진다', g.st === 'play' && g.t > f.t)
      ok('플레이 중 뒤로 가기는 판을 멈춘다', await s.back() === true && (await s.state()).st === 'pause')
      ok('멈춘 화면에서 한 번 더 누르면 앱의 종료 확인으로 간다', await s.back() === false && (await s.state()).st === 'pause')
      await s.frame.evaluate(() => document.getElementById('resumeBtn').click()); await sleep(300); await s.fire('lifecycle.destroy'); await sleep(300)
      ok('앱이 닫을 때 판을 멈춘다', (await s.state()).st === 'pause')
      const out = s.asked.filter(x => !x.startsWith(BASE) && x !== HOST && !x.startsWith('https://h5sdk.onestore.net/'))
      ok('게임 파일과 원스토어 연결 파일 말고는 부르지 않는다', !out.length, out.join(' '))
      await s.ctx.close()
    },
    async () => {
      // 직접 고른 소리는 저장되고, 무음이 풀려도 바뀌지 않는다
      const s = await session({ config: { ringerSilent: true } })
      await s.frame.tap('#aitSfx'); await sleep(150); const a = await s.state()
      ok('무음에서도 직접 켜면 켠 것만 들린다', !a.au.sfxOff && a.au.musOff)
      await s.frame.tap('#aitMus'); await s.frame.tap('#aitMus'); await s.fire('lifecycle.resume', { ringerSilent: false }); await sleep(200)
      const b = await s.state(); ok('직접 끈 음악은 그대로 꺼져 있다', b.au.musOff && b.mus === '0')
      const salv = await s.frame.evaluate(() => __hangar.state().salv)
      await s.frame.evaluate(() => __hangar.grant(500)); await s.page.reload()
      const frame = await (await s.page.waitForSelector('iframe')).contentFrame()
      await frame.waitForFunction(() => window.__hangar && !document.getElementById('appOnly'), null, { timeout: 30000 })
      const kept = await frame.evaluate(() => ({ salv: __hangar.state().salv, mus: __test.auState().musOff }))
      ok('다시 열어도 자원과 소리 설정이 남는다', kept.salv === salv + 500 && kept.mus, `${salv} → ${kept.salv}`)
      await s.ctx.close()
    },
    ...[[844, 390], [914, 412], [780, 360], [951, 669], [832, 749]].map(size => async () => {
      // 화면마다 손잡이 자리가 비고 영어가 남지 않는다
      const s = await session({ size, config: { safeArea: { top: 0, right: 0, bottom: 0, left: 0 } } }), bad = [], left = [], split = []
      ok(`화면 크기가 휴대폰과 같다 ${size.join('×')}`, await s.frame.evaluate(() => innerWidth + 'x' + innerHeight) === size.join('x'))
      const look = async name => { await sleep(700); await s.shot(`${size.join('x')}-${name}`); bad.push(...(await covered(s)).map(x => name + ': ' + x)); left.push(...(await english(s)).map(x => name + ': ' + x)); split.push(...(await broken(s)).map(x => name + ': ' + x)) }
      await look('첫 화면')
      await s.frame.tap('#hangarBtn'); await sleep(900); await look('격납고'); await s.frame.tap('#hBack')
      await s.frame.tap('#routeBtn'); await look('항로'); ok(`항로에서 뒤로 가기는 첫 화면으로 간다 ${size.join('×')}`, await s.back() === true && (await s.state()).st === 'start')
      await s.frame.tap('#playBtn'); await look('출격')
      await s.fly(); await s.frame.evaluate(() => __test.fly({ salvRun: 1284040 })); await look('비행')
      const held = await s.frame.evaluate(() => document.getElementById('salv').textContent)
      await s.back(); await look('일시정지'); await s.frame.evaluate(() => document.getElementById('resumeBtn').click()); await sleep(900)
      await s.frame.evaluate(() => __test.offerNow()); await look('강화 선택')
      await s.frame.tap('#cards .card'); await sleep(900); await s.frame.evaluate(() => __die()); await s.frame.waitForFunction(() => document.getElementById('retryBtn').checkVisibility(), null, { timeout: 12000 }); await sleep(900); await look('결과')
      const ads = await s.frame.evaluate(() => ['reviveAd', 'salvAd', 'rwAd', 'lbBtn2'].filter(id => document.getElementById(id)?.checkVisibility()))
      await s.frame.evaluate(() => document.getElementById('retryBtn').click()); await sleep(900); const again = (await s.state()).st
      ok(`손잡이가 글과 단추를 가리지 않는다 ${size.join('×')}`, !bad.length, [...new Set(bad)].join(' | '))
      ok(`낱말과 큰 숫자가 두 줄로 꺾이지 않는다 ${size.join('×')}`, !split.length && held.length >= 9, held + ' ' + [...new Set(split)].join(' | '))
      ok(`모든 화면이 한국어다 ${size.join('×')}`, !left.length, [...new Set(left)].join(' | '))
      ok(`결과 화면에 광고와 순위 단추가 없고 바로 다시 시작한다 ${size.join('×')}`, !ads.length && again !== 'over', ads.join(' ') + ' ' + again)
      await s.ctx.close()
    }),
    async () => {
      const s = await session(); await s.fly()
      await s.page.setViewportSize({ width: 390, height: 844 }); await sleep(500)
      const a = await s.state(), up = await s.frame.evaluate(() => document.getElementById('turnPhone').checkVisibility()); await s.shot('세로 안내')
      await s.page.setViewportSize({ width: 844, height: 390 }); await sleep(500)
      const b = await s.state(), down = await s.frame.evaluate(() => document.getElementById('turnPhone').checkVisibility())
      ok('세로로 들면 돌려 달라고 하고 멈추며, 눕히면 이어하기를 기다린다', up && a.st === 'pause' && a.muted && !down && b.st === 'pause' && !b.muted)
      await s.ctx.close()
    },
    async () => {
      for (const [locale, title] of [['ko-KR', '원스토어 앱에서 플레이해 주세요'], ['en-US', 'Play in the ONE store app']]) {
        const s = await session({ host: false, locale }); await s.shot('앱 밖 ' + locale)
        const g = await s.frame.evaluate(() => ({ text: document.getElementById('appOnly').innerText, button: !!document.querySelector('#appOnly button'), hit: document.elementFromPoint(innerWidth * .8, innerHeight * .6)?.closest('#appOnly') !== null, off: typeof __test === 'undefined' }))
        ok(`앱 밖에서 주소를 열면 게임을 켜지 않고 안내만 보인다(${locale})`, g.text.includes(title) && !g.button && g.hit && g.off, g.text.replace(/\n+/g, ' / '))
        await s.ctx.close()
      }
      const s = await session({ host: false, sdk: false }), g = await s.frame.evaluate(() => ({ text: document.getElementById('appOnly').innerText, button: !!document.querySelector('#appOnly button') }))
      ok('연결 파일을 받지 못하면 다시 열기를 보여 준다', g.text.includes('열지 못했습니다') && g.button); await s.ctx.close()
    },
    async () => {
      // 이 정책에서 압축한 기체 모형이 풀려야 한다. 풀리지 않으면 임시 모양이 대신 나온다.
      const s = await session(); await s.frame.evaluate(() => document.getElementById('hangarBtn').click())
      const good = await s.frame.waitForFunction(() => __hangar.state().ready, null, { timeout: 15000 }).then(() => true, () => false)
      const wasm = await s.frame.evaluate(() => WebAssembly.compile(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0])).then(() => true, () => false))
      ok('홈페이지 정책에서 기체 모형이 풀린다', good && wasm, `${good} ${wasm}`); await s.ctx.close()
    },
  ]
  await Promise.all(Array.from({ length: 3 }, async () => { while (jobs.length) { const job = jobs.shift(); try { await job() } catch (e) { ok('시험이 끝까지 돈다', false, e.message.split('\n').slice(0, 3).join(' ')) } } }))
  const real = errors.filter(x => !/Failed to load resource/.test(x))
  ok('오류 없음', !real.length, [...new Set(real)].slice(0, 5).join(' | '))
} finally { await browser.close() }
console.log(`\n${results.filter(Boolean).length}/${results.length} 통과`)
process.exit(results.every(Boolean) ? 0 : 1)

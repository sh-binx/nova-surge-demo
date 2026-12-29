// 원스토어판(dist/onestore)을 연결된 안드로이드 휴대폰의 크롬에서 켜고 해 본다. 앱은 흉내 내고(손잡이도 같은 자리에 그린다) 화면과 속도는 실제 기기의 것이다.
// 앞부분은 손가락 조작으로 시작, 끌기, 카드, 서지, 홈으로 나갔다 오기를 하고, 뒤는 게임의 자동 조종으로 이어 간다.
//   node scripts/play-onestore-on-phone.mjs <저장할 폴더> --serial <기기> [--minutes 5]
// 끝나면 화면 방향, 꺼짐 시간, 포트 연결, 열었던 탭을 되돌린다.
import fs from 'node:fs'
import http from 'node:http'
import { execFileSync } from 'node:child_process'
import { extname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
const [OUT, ...rest] = process.argv.slice(2), opt = (k, d) => { const i = rest.indexOf('--' + k); return i < 0 ? d : rest[i + 1] }
const SERIAL = opt('serial'), ROOT = resolve(fileURLToPath(new URL('../../dist/onestore/', import.meta.url))), PORT = 3033, CDP = 3034
if (!OUT || !SERIAL) { console.error('저장할 폴더와 --serial 이 필요합니다'); process.exit(2) }
fs.mkdirSync(OUT, { recursive: true })
const ADB = process.env.ADB || join(process.env.HOME, 'Library/Android/sdk/platform-tools/adb')
const adb = (...a) => execFileSync(ADB, ['-s', SERIAL, ...a], { maxBuffer: 1 << 26 }), sh = c => adb('shell', c).toString().trim(), wait = ms => new Promise(r => setTimeout(r, ms))
const TYPE = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.mp3': 'audio/mpeg', '.webp': 'image/webp', '.woff2': 'font/woff2' }
// 공식 연결 파일 자리에 넣는 흉내. 순서와 답의 모양은 verify-onestore-webkit.mjs 가 공식 파일로 확인한다.
const APP = `const on={};window.__app={fire:(n,e)=>on[n]&&on[n](e),log:[]}
const knob=document.createElement('div');knob.style.cssText='position:fixed;right:0;top:17px;width:38px;height:40px;z-index:99999;background:#8889;border-radius:20px 0 0 20px;pointer-events:none';document.body.append(knob)
export const createSDK=()=>({on:(n,f)=>{on[n]=f},onBackPressed:f=>{on.back=f},initializeAsync:async()=>({ringerSilent:false,safeArea:{top:0,right:0,bottom:0,left:0}}),setLoadingProgress:p=>__app.log.push(p),startGameAsync:async()=>{__app.log.push('start')}})`
const srv = http.createServer((q, s) => {
  const name = new URL(q.url, 'http://x').pathname.replace(/^\/$/, '/index.html'), f = join(ROOT, name)
  if (name === '/app.js') { s.writeHead(200, { 'content-type': 'text/javascript' }); return s.end(APP) }
  if (!f.startsWith(ROOT) || !fs.existsSync(f)) { s.writeHead(404); return s.end() }
  let body = fs.readFileSync(f)
  if (/assets\/index-.*\.js$/.test(name)) { const t = body.toString().split('https://h5sdk.onestore.net/lib/v1.2.0/onestore-h5-sdk.min.js'); if (t.length !== 2) throw Error('연결 파일 주소를 찾지 못함'); body = t.join('/app.js') }
  s.writeHead(200, { 'content-type': TYPE[extname(f)] ?? 'application/octet-stream', 'cache-control': 'no-store' }); s.end(body)
}).listen(PORT, '127.0.0.1')
const errs = [], T0 = Date.now(), log = [], say = (k, d = {}) => { const e = { at: +((Date.now() - T0) / 1000).toFixed(1), k, ...d }; log.push(e); console.log(JSON.stringify(e)) }
let n = 0; const shot = name => fs.writeFileSync(`${OUT}/${String(++n).padStart(2, '0')}-${name}.png`, adb('exec-out', 'screencap', '-p'))
const was = { off: sh('settings get system screen_off_timeout'), auto: sh('settings get system accelerometer_rotation'), rot: sh('settings get system user_rotation') }
let ws, target
try {
  sh('input keyevent KEYCODE_WAKEUP; wm dismiss-keyguard; settings put system accelerometer_rotation 0; settings put system user_rotation 1; settings put system screen_off_timeout 1800000')
  adb('reverse', `tcp:${PORT}`, `tcp:${PORT}`); adb('forward', `tcp:${CDP}`, 'localabstract:chrome_devtools_remote')
  const url = `http://localhost:${PORT}/?dev`, open = () => sh(`am start -a android.intent.action.VIEW -d '${url}' com.android.chrome`)
  open()
  for (let i = 0; i < 25 && !target; i++) { await wait(600); try { target = (await (await fetch(`http://127.0.0.1:${CDP}/json`)).json()).find(t => t.url.startsWith(`http://localhost:${PORT}/`)) } catch {} }
  if (!target) throw Error('크롬에서 게임 탭을 찾지 못함')
  ws = new WebSocket(`ws://127.0.0.1:${CDP}/devtools/page/${target.id}`); await new Promise((r, j) => { ws.onopen = r; ws.onerror = () => j(Error('연결 실패')) })
  let id = 0; const pend = new Map()
  ws.onmessage = m => {
    const d = JSON.parse(m.data)
    if (d.id) { pend.get(d.id)?.(d); pend.delete(d.id) }
    else if (d.method === 'Runtime.exceptionThrown') errs.push(d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text)
    else if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') errs.push(d.params.args.map(a => a.value ?? a.description).join(' '))
  }
  const send = (method, params = {}) => new Promise((r, j) => { const i = ++id, t = setTimeout(() => j(Error(method + ' 응답 없음')), 9000); pend.set(i, d => { clearTimeout(t); d.error ? j(Error(d.error.message)) : r(d.result) }); ws.send(JSON.stringify({ id: i, method, params })) })
  const ev = async (f, ...a) => { const r = await send('Runtime.evaluate', { expression: `(${f})(...${JSON.stringify(a)})`, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description); return r.result.value }
  await send('Runtime.enable')
  const touch = (type, p) => send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ ...p, id: 1, radiusX: 8, radiusY: 8, force: 1 }] : [] })
  const tap = async sel => { const q = await ev(s => { const e = [...document.querySelectorAll(s)].find(e => e.checkVisibility()), r = e?.getBoundingClientRect(); return r && { x: r.x + r.width / 2, y: r.y + r.height / 2 } }, sel); if (!q) return false; await touch('touchStart', q); await wait(70); await touch('touchEnd'); return true }
  const state = () => ev(() => { const { ST, t, wave, hp, kills, surge, surgeFired, elite, elitesKilled } = __slice.state; return { ST, t, wave, hp, kills, surge, surgeFired, elite, elitesKilled, ac: __test.audio.ac?.state, muted: !!__test.audio.muted } })
  for (let i = 0; i < 60 && !await ev(() => !!window.__slice && !document.getElementById('appOnly')).catch(() => false); i++) await wait(400)
  say('첫 화면', await ev(() => ({ w: innerWidth, h: innerHeight, dpr: devicePixelRatio, 앱에알린순서: __app.log, 켜진때: Math.round(performance.now()) }))); await wait(1500); shot('첫 화면')
  await ev(() => { window.__fr = []; let last = 0; const f = now => { if (last && __slice.state.ST === 'play') __fr.push(now - last); last = now; requestAnimationFrame(f) }; requestAnimationFrame(f) })
  await tap('#hangarBtn'); await wait(1800); shot('격납고'); await tap('#hBack'); await wait(500); await tap('#routeBtn'); await wait(900); shot('항로'); await tap('#rBack'); await wait(500)

  // 손가락으로: 출격 → 좌우로 끌기 → 카드 고르기 → 서지
  await tap('#playBtn'); await wait(1200); say('출격', await state())
  const size = await ev(() => ({ w: innerWidth, h: innerHeight })), J = { x: size.w * .5, y: size.h * .7 }
  let cards = 0, dir = 1
  for (const end = Date.now() + 45000; Date.now() < end;) {
    const s = await state()
    if (s.ST === 'levelup') { await wait(700); if (!cards) shot('강화 선택'); await tap('#cards .card'); cards++; await wait(500); continue }
    if (s.ST === 'reward') { await tap('#rwCont'); await wait(400); continue }
    if (s.ST !== 'play') break
    if (s.surge >= 100) { await tap('#sbtn'); await wait(250); shot('서지') ; continue }
    await touch('touchStart', J); for (let k = 1; k <= 8; k++) { await touch('touchMove', { x: J.x + dir * k * 14, y: J.y }); await wait(35) } await touch('touchEnd'); dir = -dir; await wait(120)
  }
  const hand = await state(); shot('손가락 조작'); say('손가락 조작 45초', { ...hand, 고른카드: cards })

  // 홈으로 나갔다 돌아오기
  if (hand.ST === 'play') {
    sh('input keyevent KEYCODE_HOME'); await wait(2500); sh('settings put system user_rotation 1; am start -n com.android.chrome/com.google.android.apps.chrome.Main'); await wait(3000) // 홈 화면이 세로로 돌려놓는다
    const back = await state(); shot('돌아온 뒤'); say('나갔다 돌아옴', back)
    if (back.ST !== 'pause' || back.muted) errs.push('돌아왔을 때 일시정지 화면이 아님')
    await tap('#resumeBtn'); await wait(3500); const go = await state(); say('이어하기', go); if (go.ST !== 'play' || go.ac !== 'running') errs.push('이어하기 뒤 판이나 소리가 돌아오지 않음')
  }

  // 자동 조종으로 길게
  await ev(() => { __ai(3) }); let phase = '', boss = 0, runs = 0, lastShot = 0, fr = []; const speed = []
  for (const end = T0 + +opt('minutes', '5') * 60000; Date.now() < end;) {
    const s = await state()
    if (s.ST === 'levelup') { await wait(350); await tap('#cards .card') }
    else if (s.ST === 'reward') await tap('#rwCont')
    else if (s.ST === 'over') { await wait(2200); shot('결과'); say('판 끝', s); runs++; await tap('#retryBtn'); await wait(900); await ev(() => { __ai(3) }) }
    if (s.elite && !phase) { phase = 'boss'; boss++; say('보스', { wave: s.wave, t: s.t }); await wait(2500); shot('보스 ' + s.wave) } else if (!s.elite) phase = ''
    if (Date.now() - lastShot > 30000) { lastShot = Date.now(); shot(`웨이브 ${s.wave}`); fr = await ev(() => __fr.splice(0)); if (fr.length > 60) { fr.sort((a, b) => a - b); const avg = fr.reduce((a, b) => a + b, 0) / fr.length; speed.push({ 웨이브: s.wave, 초당: Math.round(1000 / avg), 느린5퍼센트: Math.round(fr[Math.floor(fr.length * .95)]), 최대: Math.round(fr.at(-1)) }) } }
    await wait(300)
  }
  say('마침', { ...(await state()), 만난보스: boss, 끝난판: runs, 속도: speed, 오류: errs })
} catch (e) { errs.push(e.message); say('멈춤', { 오류: e.message.slice(0, 300) }) } finally {
  fs.writeFileSync(`${OUT}/log.json`, JSON.stringify(log, null, 1)); try { ws?.close() } catch {}
  try { if (target) await fetch(`http://127.0.0.1:${CDP}/json/close/${target.id}`) } catch {}
  for (const c of [['shell', `settings put system user_rotation ${was.rot}; settings put system accelerometer_rotation ${was.auto}; settings put system screen_off_timeout ${was.off}`], ['reverse', '--remove', `tcp:${PORT}`], ['forward', '--remove', `tcp:${CDP}`]]) try { adb(...c) } catch {}
  srv.close()
}
process.exit(errs.length ? 1 : 0)

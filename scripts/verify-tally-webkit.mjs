// 웹 공개판의 이용 집계 검사 — 실제 서버에 닿지 않고, 실제 플레이로 무엇을 언제 보내는지 본다.
// 사용: NODE_PATH=toss/node_modules node scripts/verify-tally-webkit.mjs <저장소 폴더> <화면을 남길 폴더>
import { createRequire } from 'module'
import fs from 'fs'; import path from 'path'
const { webkit } = createRequire(import.meta.url)('playwright')
const [ROOT, OUT] = process.argv.slice(2), res=[], all=[], errors=[]
const ok=(n,c,x='')=>{res.push(!!c);console.log(`${c?'✓':'✗'} ${n} ${x}`)}, sleep=ms=>new Promise(r=>setTimeout(r,ms))
const b = await webkit.launch()
const HOME='https://undefined-labs.dev/games/nova-ace/index.html', PAGES='https://sh-binx.github.io/nova-surge-demo/slice/'
async function open(o={}) {
  const address=o.address||HOME
  const c = await b.newContext({ viewport:o.size||{width:1280,height:720}, hasTouch:!!o.touch, isMobile:!!o.touch, locale:o.locale||'ko-KR' }), sent=[], out=[]
  await c.addInitScript(seed => { window.__tallyTest=true; if(!sessionStorage.s){sessionStorage.s=1;for(const k in seed)localStorage.setItem(k,seed[k])} }, o.seed||{})
  if (o.init) await c.addInitScript(o.init)
  await c.route(/^https?:/, r => { const u=new URL(r.request().url())
    if (u.pathname==='/api/play-stats'){ sent.push(JSON.parse(r.request().postData())); return r.fulfill({status:204}) }
    const base=new URL('.',address).href
    if (!u.href.startsWith(base)){ out.push(u.host); return r.abort() }
    const f=path.join(ROOT,'slice',u.pathname.slice(new URL(base).pathname.length)||'index.html'); return fs.existsSync(f)?r.fulfill({path:f}):r.fulfill({status:404}) })
  const go = async () => { const p=await c.newPage(); p.on('pageerror',e=>errors.push(e.message)); await p.goto(address,{referer:o.referer}); await sleep(1500); return p }
  return { c, sent, out, go }
}
const hide=(p,on)=>p.evaluate(on=>{Object.defineProperty(document,'hidden',{configurable:true,get:()=>on});document.dispatchEvent(new Event('visibilitychange'))},on)
try { await Promise.all([
 (async()=>{ const s=await open({address:PAGES}); await s.go(); ok('예전 주소에서도 열리고 한 번 보낸다', s.sent.length===1&&s.sent[0].n===0); await s.c.close() })(),
 (async()=>{ const s=await open(), p=await s.go(), a=s.sent[0]
  ok('첫 화면에서 한 번 보낸다', s.sent.length===1&&a.d===0&&a.f===1&&a.n===0&&a.ld>0, JSON.stringify(a))
  ok('순위표 단추가 보이지 않는다', await p.evaluate(()=>['lbBtn','lbBtn2'].every(i=>getComputedStyle(document.getElementById(i)).display==='none')))
  await p.screenshot({path:OUT+'/nova-start.png'})
  await p.click('#playBtn'); await sleep(3200); const n=s.sent.length
  ok('첫 판을 시작하면 보낸다', n===2&&s.sent[1].n===1)
  await p.keyboard.press('Escape'); await sleep(300); await p.screenshot({path:OUT+'/nova-pause.png'})
  const vis=await p.evaluate(()=>!document.getElementById('pause').classList.contains('off')); await sleep(2500)
  await p.click('#resumeBtn'); await sleep(1000); await hide(p,true); await sleep(200); const e=s.sent.at(-1)
  ok('멈춘 시간은 빠지고 새 판으로 세지 않는다', vis&&e.n===1&&e.p>=3&&e.p<=5&&e.a>=e.p+2, `플레이 ${e.p} 화면 ${e.a}`)
  await hide(p,false); await sleep(200)
  if (await p.evaluate(()=>document.getElementById('pause').classList.contains('off'))) await p.keyboard.press('Escape')
  await p.click('#quitBtn'); await sleep(300); if(await p.evaluate(()=>document.getElementById('start').classList.contains('off'))){await p.click('#quitBtn');await sleep(400)} await p.click('#playBtn'); await sleep(1500); await hide(p,true); await sleep(200)
  ok('나갔다가 다시 시작하면 두 번째 판이다', s.sent.at(-1).n===2, String(s.sent.at(-1).n))
  ok('점수 저장소로 요청하지 않는다', !s.out.some(h=>h.includes('supabase')), [...new Set(s.out)].join()); all.push(...s.sent)
  const m=s.sent.length; await s.go(); ok('같은 날 다시 열면 새 사람이 아니다', s.sent[m].f===0&&s.sent[m].d===0); await s.c.close() })(),
 (async()=>{ const s=await open({seed:{ns2_meta:'{"salv":120,"diff":1}'},referer:'https://undefined-labs.dev/play/nova-ace',size:{width:667,height:375},touch:true,locale:'en-US'}), p=await s.go()
  ok('하던 사람은 새 방문자가 아니고 들어온 곳을 적는다', s.sent[0].d===99&&s.sent[0].r==='home'&&s.sent[0].t===1&&s.sent[0].l==='en', JSON.stringify(s.sent[0]))
  await p.tap('#playBtn'); await sleep(1800); await p.evaluate(()=>document.getElementById('pauseBtn').click()); await sleep(300)
  await p.locator('#tally button').scrollIntoViewIfNeeded()
  ok('휴대폰에서 끄기가 눌린다', await p.evaluate(()=>{const e=document.querySelector('#tally button'),r=e.getBoundingClientRect();return r.height>=44&&r.bottom<=innerHeight+1&&document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===e})); await p.screenshot({path:OUT+'/nova-pause-667.png'})
  await p.tap('#tally button'); const n=s.sent.length; await hide(p,true); await sleep(200); await s.go()
  ok('끈 뒤에는 보내지 않고 날짜도 지운다', s.sent.length===n&&await p.evaluate(()=>localStorage.ns2_since===undefined&&localStorage.ns2_tally==='off')); all.push(...s.sent); await s.c.close() })(),
 (async()=>{ const s=await open({init:`Object.defineProperty(navigator,'globalPrivacyControl',{get:()=>true})`}), p=await s.go(); await p.click('#playBtn'); await sleep(1200); await hide(p,true); await sleep(200)
  ok('추적 거부면 보내지 않고 단추도 숨긴다', s.sent.length===0&&await p.evaluate(()=>getComputedStyle(document.querySelector('#tally button')).display==='none')); await s.c.close() })(),
 (async()=>{ const t=new Date(Date.now()+324e5).toISOString().slice(0,10), s=await open({seed:{ns2_since:t+'|'+t},init:'{const n=Date.now.bind(Date);Date.now=()=>n()+864e5}'}); await s.go(); ok('다음 날은 1일째로 센다', s.sent[0].d===1&&s.sent[0].f===1); await s.c.close() })(),
 ]) ; ok('오류 0', !errors.length, errors.slice(0,2).join()) } catch(e){console.error(e);res.push(false)}
await b.close(); fs.writeFileSync(OUT+'/nova-sent.json',JSON.stringify(all)); console.log(res.filter(Boolean).length+'/'+res.length); process.exit(res.every(Boolean)?0:1)

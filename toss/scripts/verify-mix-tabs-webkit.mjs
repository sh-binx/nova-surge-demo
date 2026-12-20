// 같은 포털의 두 전투에서 한쪽이 바꾼 소리 설정을 이전 탭의 재개와 광고가 덮는지 확인한다.
import assert from 'node:assert/strict'
import {webkit} from 'playwright'
import {origin,prepareFlight} from './flight-page.mjs'

const browser=await webkit.launch()
try{
 const ctx=await browser.newContext({viewport:{width:844,height:390},hasTouch:true,isMobile:true})
 const errors=[]
 const start=async()=>{
  const page=await ctx.newPage()
  page.on('pageerror',e=>errors.push(e.message))
  page.setDefaultTimeout(9000)
  await prepareFlight(page,{app:false,home:0,side:0,hook:`
   window.audio=AU
   window.state=()=>ST
   window.advance=()=>window.tick(window.clock+=17)
  `})
  await page.goto(origin)
  await page.tap('#playBtn')
  await page.waitForFunction(()=>window.tick&&window.audio&&state()==='play'&&audio.ac.state==='running')
  await page.evaluate(()=>{window.clock=performance.now();advance()})
  await page.tap('#pauseBtn')
  await page.waitForSelector('#pause:not(.off)')
  return page
 }
 const earlier=await start()
 const later=await start()
 const level=(page,n)=>page.locator('#musicVolume').evaluate((el,n)=>{
  el.value=String(n)
  for(const type of ['input','change'])el.dispatchEvent(new Event(type,{bubbles:true}))
 },n)
 const read=page=>page.evaluate(()=>[audio.musicLevel,audio.musOff,audio.sfxOff,
  document.querySelector('#musicVolume').value,document.querySelector('#musicPercent').textContent,
  ...[...document.querySelectorAll('.flightMix button')].map(b=>b.getAttribute('aria-pressed'))])
 const expected=[35,true,true,'0','0%','false','false']
 await earlier.evaluate(()=>{audio.sysMuted=true;audio.muted=true})
 await level(later,35)
 await later.tap('#holdMusic')
 await later.tap('#holdEffects')
 assert.deepEqual(await read(later),expected)
 await earlier.bringToFront()
 await earlier.evaluate(()=>{dispatchEvent(new Event('focus'));advance()})
 await earlier.waitForTimeout(300)
 console.log('설정 변경 후 이전 창',await read(earlier))
 assert.deepEqual(await read(earlier),expected)
 await earlier.evaluate(()=>{audio.muted=false;advance()})
 await earlier.waitForFunction(()=>audio.master.gain.value<.001)
 await earlier.evaluate(()=>{audio.sysMuted=false;advance()})
 await earlier.tap('#resumeBtn')
 await earlier.evaluate(()=>advance())
 await earlier.waitForFunction(()=>state()==='play'&&audio.master.gain.value>.99)
 const buses=await earlier.evaluate(()=>[audio.mus.gain.value,audio.sfx.gain.value])
 assert(buses.every(v=>v<.001),JSON.stringify(buses))
 await earlier.tap('#pauseBtn')
 await earlier.tap('#holdMusic')
 await earlier.evaluate(()=>advance())
 await earlier.waitForFunction(()=>audio.mus.gain.value>.15)
 assert.deepEqual(await read(earlier),[35,false,true,'35','35%','true','false'])
 await later.bringToFront()
 await later.waitForFunction(()=>!audio.musOff)
 assert.deepEqual(await read(later),await read(earlier))
 // 캐시에 보관된 문서처럼 저장소 알림을 받지 못한 경우
 await later.evaluate(()=>{localStorage.setItem('ns2_music_level','55');dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}))})
 assert.deepEqual(await read(later),[55,false,true,'55','55%','true','false'])
 // WebKit에서 change가 빠져 이전 탭의 180ms 저장이 밀린 사이, 다른 창이 먼저 저장한다.
 await later.evaluate(()=>{
  const timer=window.setTimeout
  window.setTimeout=(fn,ms,...args)=>ms===180&&fn.name==='saveLevel'?timer(fn,4000):timer(fn,ms,...args)
  const input=document.querySelector('#musicVolume')
  input.value='20'
  input.dispatchEvent(new Event('input',{bubbles:true}))
  window.setTimeout=timer
 })
 await level(earlier,45)
 await later.waitForFunction(()=>localStorage.getItem('ns2_music_level')==='45')
 await later.evaluate(()=>{dispatchEvent(new Event('focus'));dispatchEvent(new Event('blur'))})
 assert.equal(await earlier.evaluate(()=>localStorage.getItem('ns2_music_level')),'45','이전 창 저장이 최근 음량을 덮음')
 assert.equal((await read(later))[0],45)
 // 읽기는 되지만 쓰기는 거부되는 환경에서 이전 저장값이 이번 조작을 취소해서는 안 된다.
 await later.evaluate(()=>{
  const write=Storage.prototype.setItem
  Storage.prototype.setItem=function(k,v){
   if(k.startsWith('ns2_'))throw new DOMException('용량 부족','QuotaExceededError')
   write.call(this,k,v)
  }
 })
 await later.tap('#holdMusic')
 await later.tap('#holdEffects')
 await level(later,25)
 await later.tap('#holdMusic')
 const local=await read(later)
 assert.deepEqual(local,[25,true,false,'0','0%','false','true'])
 await later.evaluate(()=>dispatchEvent(new Event('focus')))
 assert.deepEqual(await read(later),local,'쓰기 실패 시 현재 창의 선택 유지')
 assert.deepEqual(errors,[])
 console.log('재개 시 음악·효과음 게인',buses,'음악만 35% 복원, 캐시 복귀 55%')
}finally{await browser.close()}

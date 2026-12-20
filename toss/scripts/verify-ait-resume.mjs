// 실제 테스트 AIT를 고정 출처로 열어 전환 이벤트가 연속 입력의 저장보다 먼저 오는 경우를 확인한다.
import {readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'
import {webkit} from 'playwright'
import {verifyAit} from './verify-ait.mjs'

const read=ext=>readFileSync(new URL('../out/nova-surge.test.'+ext,import.meta.url))
const files=verifyAit(read('ait'),JSON.parse(read('json')),'test')
const scripts=Object.keys(files).filter(n=>n.endsWith('.js')).map(n=>Buffer.from(files[n]).toString()).join('')
assert(scripts.includes('ait-ad-test-rewarded-id')&&!scripts.includes('ait.v2.live.'),'테스트 광고만 허용')
const origin='http://127.0.0.1:3030'
const types={html:'text/html; charset=utf-8',css:'text/css',js:'application/javascript',woff2:'font/woff2',
  glb:'model/gltf-binary',webp:'image/webp',wav:'audio/wav',mp3:'audio/mpeg'}
const browser=await webkit.launch()
try{await verify()}finally{await browser.close()}

async function verify(){
 const page=await browser.newPage({viewport:{width:844,height:390},hasTouch:true,isMobile:true})
 page.setDefaultTimeout(10000)
 const errors=[]
 page.on('pageerror',e=>errors.push(e.name))
 page.on('console',m=>{if(m.type()==='error')errors.push('콘솔 오류')})
 await page.addInitScript({path:fileURLToPath(new URL('../e2e/mock-sdk.js',import.meta.url))})
 // GLB 내부 텍스처는 WebKit이 생성한 blob URL로 읽는다. HTTP 요청은 전부 여기서 처리한다.
 await page.route(/^https?:/,route=>{
  const u=new URL(route.request().url()),name=u.pathname.slice(1)||'index.html'
  const data=files['sources/'+name]
  if(u.origin!==origin||!data){errors.push('외부 또는 누락 요청');return route.abort()}
  return route.fulfill({body:Buffer.from(data),contentType:types[name.split('.').pop()]})
 })
 // 기기로 전달하기 직전의 파형을 읽고 검수 중 실제 스피커는 울리지 않는다.
 await page.addInitScript(()=>{
  const connect=AudioNode.prototype.connect
  AudioNode.prototype.connect=function(dst,...args){
   if(dst!==this.context.destination)return connect.call(this,dst,...args)
   const meter=this.context.createAnalyser(),silent=this.context.createGain()
   silent.gain.value=0
   connect.call(this,meter)
   connect.call(meter,silent)
   connect.call(silent,dst)
   const samples=new Float32Array(meter.fftSize)
   window.outputPeak=()=>{
    meter.getFloatTimeDomainData(samples)
    return Math.max(...samples.map(Math.abs))
   }
   return dst
  }
 })
 const adAway=process.argv.includes('--ad-away')
 const notice=process.argv.includes('--notice')
 await page.goto(adAway||notice ? origin+'/?dev' : origin)
 await page.tap('#playBtn')
 if(notice){
  await page.waitForFunction(()=>__toss.state().ads.interstitial==='loaded' && window.__die)
  const retry=async()=>{
   await page.evaluate(()=>{
    const now=Date.now.bind(Date)
    Date.now=()=>now()+200000
    __die()
   })
   await page.tap('#retryBtn')
   await page.locator('#aitAdNotice').waitFor()
  }
  const state=()=>page.evaluate(()=>[__slice.state.ST,__mock.adShows.length,__toss.state().audio.holds,document.querySelector('#over').inert])
  await retry()
  await page.evaluate(()=>dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true})))
  await page.locator('#aitAdNotice').waitFor({state:'detached'})
  console.log('재시작 안내 중 페이지 이탈',await state())
  assert.deepEqual(await state(),['pause',0,['bg'],false])
  await page.evaluate(()=>dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true})))
  await page.tap('#resumeBtn')
  await retry()
  // 분할 화면에서는 숨김 없이 초점만 돌아오기도 한다.
  await page.evaluate(()=>{
   dispatchEvent(new Event('blur'))
   dispatchEvent(new Event('focus'))
  })
  await page.locator('#aitAdNotice').waitFor({state:'detached'})
  assert.deepEqual(await state(),['pause',0,[],false])
  await page.tap('#resumeBtn')
  await retry()
  await page.evaluate(()=>__mock.back())
  await page.locator('#aitExit').waitFor()
  await page.locator('#aitAdNotice').waitFor({state:'detached'})
  console.log('재시작 안내 중 종료 확인',await state())
  assert.deepEqual(await state(),['pause',0,['exit'],false])
  await page.tap('#aitExit [data-a=stay]')
  await page.tap('#resumeBtn')
  await retry()
  await page.waitForFunction(()=>__mock.adShows.length===1 && !__mock.adVisible && __slice.state.ST==='play')
  assert.deepEqual(await state(),['play',1,[],false])
  assert.deepEqual(errors,[])
  console.log('정상 재시작 광고 한 번과 새 판 확인')
  return
 }
 if(adAway){
  await page.waitForFunction(()=>__toss.state().ads.rewarded==='loaded' && window.__die)
  await page.evaluate(()=>__die())
  await page.tap('#reviveAd')
  await page.evaluate(()=>{
   if(!__mock.adVisible)throw Error('부활 광고가 열리지 않음')
   dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true}))
  })
  await page.waitForFunction(()=>!__mock.adVisible && !__toss.state().adShowing)
  const away=await page.evaluate(()=>[__slice.state.ST,__toss.state().audio.holds,__mock.adShows.length])
  console.log('부활 완료 시 화면 이탈 상태',away)
  assert.deepEqual(away,['pause',['bg'],1])
  const flight=()=>page.evaluate(()=>[__slice.state.waveTime,__slice.state.hp])
  const held=await flight()
  assert.ok(held[1]>0)
  await page.waitForTimeout(2100)
  assert.deepEqual(await flight(),held)
  await page.evaluate(()=>dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true})))
  await page.locator('#resumeBtn').waitFor({state:'visible'})
  assert.equal(await page.evaluate(()=>__slice.state.ST),'pause')
  await page.tap('#resumeBtn')
  assert.deepEqual(await page.evaluate(()=>[__slice.state.ST,__toss.state().audio.holds,__mock.adShows.length]),['play',[],1])
  assert.deepEqual(errors,[])
  await page.waitForFunction(t=>__slice.state.waveTime>t,held[0])
  console.log('한 번의 광고로 부활 후 직접 재개 통과',held)
  return
 }
 if(process.argv.includes('--orientation')){
  const orientation=()=>page.evaluate(()=>__mock.orientation)
  assert.equal(await orientation(),'landscape')
  for(const hidden of [false,true]){
   await page.waitForFunction(()=>__toss.state().audio.ctx==='running')
   await page.evaluate(hidden=>{
    if(hidden)Object.defineProperty(document,'hidden',{configurable:true,value:true})
    dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true}))
   },hidden)
   assert.equal(await orientation(),'portrait')
   await page.waitForFunction(()=>__toss.state().audio.ctx==='suspended')
   if(!hidden){
    // 페이지를 떠나기 전의 재생 요청이 늦게 완료되는 순서를 재현한다.
    const held=await page.evaluate(async()=>{
     const ac=__toss.platform.game.AU.ac
     await ac.resume()
     await new Promise(resolve=>setTimeout(resolve,180))
     return __toss.state().audio
    })
    assert.deepEqual(held.holds,['bg'])
    assert.equal(held.ctx,'suspended','늦게 끝난 재생 요청도 화면 이탈 중에는 정지')
   }
   await page.evaluate(()=>dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true})))
   if(hidden){
    assert.equal(await page.evaluate(()=>__toss.state().audio.ctx),'suspended')
    await page.evaluate(()=>{
     delete document.hidden
     document.dispatchEvent(new Event('visibilitychange'))
    })
   }
   await page.waitForFunction(()=>__toss.state().audio.ctx==='running')
   assert.equal(await orientation(),'landscape','같은 페이지 복귀 후 가로 고정')
   assert.equal(await page.evaluate(()=>__toss.platform.game.state()),'pause')
   await page.tap('#resumeBtn')
   await page.waitForFunction(()=>__toss.platform.game.state()==='play')
  }
  assert.deepEqual(errors,[])
  console.log('페이지 복귀 2종 가로 방향과 소리 복원, 직접 재개 통과')
  return
 }
 await page.tap('#pauseBtn')
 await page.tap('#aitSfx')
 const interrupt=async level=>page.evaluate(level=>{
  const p=window.__toss.platform,au=p.game.AU
  if(level!=null){
   const slider=document.querySelector('#musicVolume')
   slider.value=String(level)
   slider.dispatchEvent(new Event('input',{bubbles:true}))
  }
  Object.defineProperty(document,'hidden',{configurable:true,value:true})
  document.dispatchEvent(new Event('visibilitychange'))
  return {level:p.readSaved('ns2_music_level'),preview:au._listenUntil>au.ac.currentTime,paused:p.game.state()==='pause'}
 },level)
 const back=async(held=false)=>{
  await page.waitForFunction(()=>__toss.state().audio.ctx==='suspended')
  await page.evaluate(()=>{
   delete document.hidden
   document.dispatchEvent(new Event('visibilitychange'))
  })
  if(held){
   const state=await page.evaluate(()=>__toss.state().audio)
   assert.deepEqual(state.holds,['exit'])
   assert.equal(state.ctx,'suspended')
   await page.tap('#aitExit [data-a=stay]')
  }
  await page.waitForFunction(()=>__toss.state().audio.ctx==='running'&&document.activeElement?.id==='resumeBtn')
 }
 const checkMix=async (stage,music,sfx,paused=true)=>{
  const expected=.85*music/100*(paused?.55:1)
  await page.waitForFunction(({expected,sfx,paused})=>{
   const game=__toss.platform.game,a=game.AU
   return game.state()===(paused?'pause':'play') && a.ac.state==='running' &&
    Math.abs(a.mus.gain.value-expected)<.002 && Math.abs(a.sfx.gain.value-Number(sfx))<.002 &&
    Math.abs(a.master.gain.value-1)<.002
  },{expected,sfx,paused})
  const values=await page.evaluate(()=>{
   const au=__toss.platform.game.AU
   return {music:+au.mus.gain.value.toFixed(4),sfx:+au.sfx.gain.value.toFixed(4)}
  })
  console.log(stage,values)
  if(paused){
   assert.equal(await page.inputValue('#musicVolume'),String(music))
   assert.equal(await page.getAttribute('#aitMus','aria-pressed'),String(!!music))
   assert.equal(await page.getAttribute('#aitSfx','aria-pressed'),String(sfx))
  }
 }
 // change 없이 전환하는 순간에 저장되어야 한다. 타이머 실행 뒤 확인하면 회귀를 놓친다.
 const snap=await interrupt(35)
 assert.deepEqual(snap,{level:'35',preview:false,paused:true})
 await back()
 await checkMix('조절 중 전환',35,false)
 await page.tap('#resumeBtn')
 await checkMix('전투 복귀',35,false,false)
 await page.waitForFunction(()=>window.outputPeak()>.001)
 await page.waitForFunction(()=>__toss.platform.game.AU.M.mode==='play')
 assert.deepEqual(await interrupt(null),snap)
 await back()
 await checkMix('비행 중 중단',35,false)
 await page.tap('#aitSfx')
 await page.tap('#aitMus')
 await page.evaluate(()=>__mock.back())
 assert.deepEqual(await interrupt(null),snap)
 await back(true)
 await checkMix('종료 확인과 중단 중첩',0,true)
 await page.reload()
 await page.tap('#playBtn')
 await page.tap('#pauseBtn')
 await checkMix('재실행 음소거 유지',0,true)
 await page.tap('#aitSfx')
 await page.waitForFunction(()=>window.outputPeak()<1e-5)
 await page.tap('#aitSfx')
 await page.tap('#aitMus')
 await checkMix('마지막 음악 음량 복원',35,true)
 await page.waitForFunction(()=>window.outputPeak()>.001)
 assert.deepEqual(errors,[])
 console.log('테스트 AIT 전환과 복귀 통과')
}

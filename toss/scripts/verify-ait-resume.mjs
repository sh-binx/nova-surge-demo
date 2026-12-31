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
 if(process.argv.includes('--partial-read')){
  await verifyPartialRead(page)
  assert.deepEqual(errors,[])
  return
 }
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
    Math.abs(a.master.gain.value-Number(expected>0||sfx))<.002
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
 if(process.argv.includes('--delayed-volume')){
  // 앞선 저장이 응답하지 않은 동안 다른 음량을 고르고 change 없이 앱을 떠난다.
  await page.evaluate(()=>{
   const storage=__TOSS_SDK__.Storage
   const write=storage.setItem
   storage.setItem=function(k,v){
    if(!k.endsWith(':ns2_music_level'))return write.call(this,k,v)
    return new Promise(resolve=>{
     window.finishLevel=()=>resolve(write.call(this,k,v))
     window.waitingLevel=v
    })
   }
   const slider=document.querySelector('#musicVolume')
   slider.value='55'
   slider.dispatchEvent(new Event('input',{bubbles:true}))
   slider.dispatchEvent(new Event('change',{bubbles:true}))
  })
  await page.waitForFunction(()=>window.waitingLevel==='55')
  assert.deepEqual(await interrupt(35),{level:'35',preview:false,paused:true})
  await back()
  await checkMix('55% 응답 전 복귀',35,false)
  await page.evaluate(()=>finishLevel())
  await page.waitForFunction(()=>window.waitingLevel==='35')
  await page.tap('#aitMus')
  await checkMix('앞선 55%만 저장된 상태에서 음악 끄기',0,false)
  await page.waitForFunction(()=>window.outputPeak()<1e-5)
  const saved=()=>page.evaluate(()=>{
   const prefix='u:mockUserHash01:', key=prefix+'ns2_music_level'
   const saved=__mock.store()
   const pending=JSON.parse(localStorage.getItem('ns2_pending_'+key))
   return [saved[key],saved[prefix+'ns2_mus'],pending?.value??null]
  })
  assert.deepEqual(await saved(),['55','0','35'])
  // 마지막 쓰기가 처리되기 전에 문서가 사라져도 같은 계정으로 복원해야 한다.
  await page.reload()
  await page.tap('#playBtn')
  await page.tap('#pauseBtn')
  await checkMix('중단 후 재실행',0,false)
  assert.deepEqual(await saved(),['35','0',null])
  await page.tap('#aitMus')
  await checkMix('음악 다시 켜기',35,false)
  await page.tap('#resumeBtn')
  await checkMix('전투 재개',35,false,false)
  await page.waitForFunction(()=>window.outputPeak()>.001)
  assert.deepEqual(await saved(),['35','1',null])
  assert.deepEqual(errors,[])
  return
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

// 기기 캐시가 없는 계정에서 최고점 하나가 실패해도 읽은 음량과 함대를 버리지 않는다.
async function verifyPartialRead(page){
 await page.addInitScript(()=>{
  if(sessionStorage.seeded)return
  sessionStorage.seeded='1'
  sessionStorage.dropRead='ns2_best'
  const store={}
  for(const [pilot,salv,best,music,sfx,level] of [
   ['mockUserHash01',6400,1100,'0','1','35'],['secondPilot',350,4200,'1','0','45']
  ]){
   Object.assign(store,Object.fromEntries(Object.entries({
    ns2_meta:JSON.stringify({salv,ships:{}}),ns2_best:String(best),ns2_snd:'1',ns2_mus:music,ns2_sfx:sfx,ns2_music_level:level
   }).map(([k,v])=>['u:'+pilot+':'+k,v])))
  }
  localStorage.setItem('__mockTossStorage',JSON.stringify(store))
 })
 const ready=()=>page.waitForFunction(()=>!!window.__toss&&window.__hangar?.state().ready)
 const snapshot=()=>page.evaluate(()=>{
  const a=__toss.platform.game.AU
  return [a.musOff,a.sfxOff,a.musicLevel,__hangar.state().salv,__NS_PF.readSaved('ns2_best')]
 })
 await page.goto(origin+'/?dev')
 await ready()
 const initial=await snapshot()
 console.log('최고점 읽기 실패 후 음악 끔·효과음 끔·음량·잔액·최고점',initial)
 assert.deepEqual(initial,[true,false,35,6400,null])
 await page.tap('#playBtn')
 await page.waitForFunction(()=>{
  const a=__toss.platform.game.AU
  return a.ac?.state==='running' && a.mus.gain.value<.0001 && a.sfx.gain.value>.99 && window.outputPeak()>.001
 })
 await page.tap('#pauseBtn')
 assert.equal(await page.inputValue('#musicVolume'),'0')
 await page.tap('#aitMus')
 await page.waitForFunction(()=>document.querySelector('#musicVolume').value==='35')
 await page.tap('#aitMus')
 await page.evaluate(async()=>{
  __test.setSalv(6300)
  __NS_PF.persist('ns2_best','800')
  await __NS_PF.flushAll()
 })
 const stored=()=>page.evaluate(()=>{
  const o=__mock.store()
  return [JSON.parse(o['u:mockUserHash01:ns2_meta']).salv,o['u:mockUserHash01:ns2_best'],o['u:secondPilot:ns2_best']]
 })
 assert.deepEqual(await stored(),[6300,'1100','4200'])
 await page.evaluate(()=>{
  sessionStorage.removeItem('dropRead')
  sessionStorage.stallRead='ns2_best'
  sessionStorage.pilot2='1'
 })
 await page.reload()
 await ready()
 assert.deepEqual(await snapshot(),[false,true,45,350,null])
 await page.evaluate(async()=>{window.finishRead();await __NS_PF.flushAll()})
 assert.deepEqual(await snapshot(),[false,true,45,350,null])
 await page.evaluate(()=>{sessionStorage.removeItem('stallRead');sessionStorage.removeItem('pilot2')})
 await page.reload()
 await ready()
 assert.deepEqual(await snapshot(),[true,false,35,6300,'1100'])
 assert.deepEqual(await stored(),[6300,'1100','4200'])
 // 함대만 조회 실패한 다른 조종사는 임시 플레이로 분리한다.
 await page.evaluate(()=>{sessionStorage.pilot2='1';sessionStorage.dropRead='ns2_meta'})
 await page.reload()
 await ready()
 assert.deepEqual(await snapshot(),[false,true,45,0,'4200'])
 assert(await page.evaluate(()=>__NS_PF.temporarySession))
 await page.evaluate(async()=>{__test.setSalv(90);await __NS_PF.flushAll()})
 assert.deepEqual(await page.evaluate(()=>[
  JSON.parse(localStorage.ns2_meta).salv,JSON.parse(__mock.store()['u:secondPilot:ns2_meta']).salv
 ]),[6300,350])
 // 음악 설정을 읽지 못하면 켠 채 시작하고, 효과음만 바꿔도 계정의 음악 설정은 그대로다.
 await page.evaluate(()=>sessionStorage.dropRead='ns2_mus')
 await page.reload()
 await ready()
 assert.deepEqual(await snapshot(),[false,true,45,350,'4200'])
 await page.evaluate(async()=>{__NS_PF.setSound('sfx',true);await __NS_PF.flushAll()})
 assert.deepEqual(await page.evaluate(()=>[
  __mock.store()['u:secondPilot:ns2_mus'],localStorage.getItem('ns2_pending_u:secondPilot:ns2_mus')
 ]),['1',null])
 await page.evaluate(()=>sessionStorage.removeItem('dropRead'))
 await page.reload()
 await ready()
 assert.deepEqual(await snapshot(),[false,false,45,350,'4200'])
 // 새 기기에서 음량만 읽지 못하면 기본 음량으로 재생한다. 무음으로 시작하면 고장으로 보인다.
 await page.evaluate(()=>{delete localStorage.ns2_music_level;sessionStorage.dropRead='ns2_music_level'})
 await page.reload()
 await ready()
 assert.deepEqual((await snapshot()).slice(0,3),[false,false,70],'음량 조회 중단 시 기본 음량으로 재생')
 await page.evaluate(async()=>{__NS_PF.setSound('sfx',false);await __NS_PF.flushAll()})
 await page.evaluate(()=>sessionStorage.removeItem('dropRead'))
 await page.reload()
 await ready()
 assert.deepEqual(await snapshot(),[false,true,45,350,'4200'])
 // 조회가 늦어도 켜진 채 시작하고, 뒤늦게 도착한 「끔」과 음량을 그때 반영한다.
 await page.evaluate(()=>{
  for(const k of ['ns2_mus','ns2_sfx','ns2_snd','ns2_music_level'])delete localStorage[k]
  delete sessionStorage.pilot2;sessionStorage.lateSound='1'
 })
 // 받는 중인 음원이 새로고침으로 끊기면 오류로 잡히므로 다 받은 뒤 다시 연다.
 await page.waitForLoadState('networkidle')
 await page.reload()
 await ready()
 assert.deepEqual((await snapshot()).slice(0,3),[false,false,70],'설정 도착 전에는 소리를 켠 채 시작')
 await page.waitForFunction(()=>__toss.platform.game.AU.musOff)
 assert.deepEqual((await snapshot()).slice(0,3),[true,false,35],'늦게 도착한 음악 끔과 음량 반영')
 console.log('전투 음악 끔, 35% 복귀, 다른 계정 45%, 지연 응답과 최고점 보호, 늦은 소리 설정 반영 통과')
}

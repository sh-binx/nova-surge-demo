// 실제 포털판에서 연결 지연과 선택 창의 게임 상태를 대조한다. 외부 SDK·점수 제출은 호출하지 않는다.
import { webkit } from 'playwright'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'

const base='http://127.0.0.1:3030/slice/'
const root=new URL('../../slice/',import.meta.url)
const browser=await webkit.launch()
const observed={}
try{
 for(const at of ['menu','playing','paused','upgrade','pagehide','adAway','adBlur']){
  const adCase=at==='adAway'||at==='adBlur'
  const reward=at==='upgrade'
  const page=await browser.newPage({viewport:{width:844,height:390},hasTouch:true})
  page.setDefaultTimeout(7500)
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.route(/^https?:/,r=>{
   const u=new URL(r.request().url())
   if(u.hostname==='sdk.crazygames.com')return r.fulfill({contentType:'text/javascript',body:`
    window.events=[]
    const game={addSettingsChangeListener:set=>window.siteAudio=set}
    for(const name of ['loadingStart','loadingStop','gameplayStart','gameplayStop'])
      game[name]=()=>events.push(name)
    const ad={requestAd:(kind,callback)=>{window.adCallback=callback;callback.adStarted()}}
    try{localStorage.setItem('ns2_ads','1')}catch{} // 광고가 나오는 지면
    window.CrazyGames={SDK:{ad,init:()=>new Promise(done=>window.connect=done),environment:'local',game}}
   `})
   if(!u.href.startsWith(base))return r.abort()
   const file=u.pathname.slice('/slice/'.length)||'index.html'
   if(!/^[\w-]+\.\w+$/.test(file))return r.abort()
   return r.fulfill({path:fileURLToPath(new URL(file,root))})
  })
  await page.goto(base+'?dev')
  await page.waitForFunction(()=>window.connect && window.__test)
  const connect=()=>page.evaluate(async()=>{window.connect();await new Promise(requestAnimationFrame)})
  const state=()=>page.evaluate(()=>__slice.state.ST)
  // SDK의 1초 제한보다 짧은 전환은 verify-portal-pace-webkit.mjs에서 본다.
  const beat=()=>page.waitForTimeout(1150)
  if(at==='menu')await connect()
  await page.tap('#playBtn')
  if(at==='paused')await page.tap('#pauseBtn')
  if(reward)await page.evaluate(()=>{__test.setT(61);__test.grab()})
  if(adCase)await page.evaluate(()=>__die())
  if(at!=='menu')await connect()
  assert.equal(await state(),adCase?'over':at==='paused'?'pause':reward?'levelup':'play')
  const initial=await page.evaluate(()=>events.slice())
  if(adCase){
   await page.tap('#reviveAd')
   await page.evaluate(type=>{
    window.dispatchEvent(new Event(type))
    adCallback.adFinished()
   },at==='adAway'?'pagehide':'blur')
   assert.equal(await state(),'pause',at)
   assert.deepEqual(await page.evaluate(()=>events.slice()),initial,at)
   assert.equal(await page.evaluate(()=>__test.hp()===__test.maxhp()),true)
   assert.equal(await page.evaluate(()=>__test.auState().on),false)
   if(at==='adAway')await page.evaluate(()=>siteAudio({muteAudio:true}))
   await page.evaluate(type=>window.dispatchEvent(new Event(type)),at==='adAway'?'pageshow':'focus')
   assert.equal(await state(),'pause')
   assert.equal(await page.evaluate(()=>__test.sysMuted()),at==='adAway')
   if(at==='adAway')await page.evaluate(()=>siteAudio({muteAudio:false}))
   assert.equal(await page.evaluate(()=>__test.auState().on),true)
   await page.tap('#resumeBtn')
  }else{
   if(at==='paused')await page.tap('#resumeBtn')
   if(!reward)await page.evaluate(()=>__test.grab())
   assert.equal(await state(),'levelup')
   await beat()
   await page.tap('#cards .card:first-child')
   if(reward){
    assert.equal(await state(),'reward')
    assert.deepEqual(await page.evaluate(()=>events.slice()),initial,'보상 선택 사이에 시작이나 정지가 중복됨')
    await page.tap('#rwCont')
   }
  }
  assert.equal(await state(),'play')
  await beat()
  if(at==='pagehide'){
   await page.evaluate(()=>window.dispatchEvent(new Event('pagehide')))
   assert.equal(await state(),'pause',at)
   await page.evaluate(()=>window.dispatchEvent(new Event('pageshow')))
  }else await page.tap('#pauseBtn')
  assert.equal(await state(),'pause')
  observed[at]=[initial,await page.evaluate(()=>events.slice())]
  assert.deepEqual(errors,[])
  await page.close()
 }
 console.log(JSON.stringify(observed))
 const load=['loadingStart','loadingStop'],play=['gameplayStart','gameplayStop']
 for(const [at,[initial,all]] of Object.entries(observed)){
  const live=at==='menu'||at==='playing'||at==='pagehide'
  assert.deepEqual(initial,live?[...load,play[0]]:load,at)
  assert.deepEqual(all,['upgrade','adAway','adBlur'].includes(at)?[...load,...play]:[...load,...play,...play],at)
 }
}finally{await browser.close()}

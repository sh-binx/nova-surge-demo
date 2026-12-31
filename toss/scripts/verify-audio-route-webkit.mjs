// 출력 장치 전환이나 전화처럼 화면 이탈 신호 없이 오디오만 멈추는 경우와, 음량 조절·광고 취소가 겹친 복귀를 확인한다.
import {webkit} from 'playwright'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {verifyAit} from './verify-ait.mjs'
import {origin,types} from './flight-page.mjs'

const report=process.argv.includes('--report')
const read=ext=>readFileSync(new URL('../out/nova-surge.test.'+ext,import.meta.url))
const ait=verifyAit(read('ait'),JSON.parse(read('json')),'test')
const hook=`window.N={AU,die,st:()=>ST,flight:()=>[S.hp,S.t],lean:()=>[Math.abs(tx-player.position.x)<.01,steeringPointer,keyMove.l||keyMove.r]};`
const portalSdk=`try{localStorage.setItem('ns2_ads','1')}catch{};window.CrazyGames={SDK:{init:async()=>{},environment:'local',game:{addSettingsChangeListener(){}},
 data:{getItem:()=>null,setItem(){}},ad:{requestAd:(_,cb)=>{window.ad=cb;cb.adStarted()}}}}`
const browser=await webkit.launch()

async function open(app){
 const page=await browser.newPage({viewport:{width:844,height:390},hasTouch:true,isMobile:true}),errors=[]
 page.setDefaultTimeout(8000)
 page.on('pageerror',e=>errors.push(e.message))
 if(app)await page.addInitScript({path:fileURLToPath(new URL('../e2e/mock-sdk.js',import.meta.url))})
 await page.addInitScript(()=>{
  const connect=AudioNode.prototype.connect
  AudioNode.prototype.connect=function(dst,...args){
   if(dst!==this.context.destination)return connect.call(this,dst,...args)
   const silent=this.context.createGain();silent.gain.value=0
   connect.call(this,silent);connect.call(silent,dst);return dst
  }
 })
 await page.route(/^https?:/,route=>{
  const url=new URL(route.request().url()),name=url.pathname.slice(1)||'index.html'
  if(url.hostname==='sdk.crazygames.com')return route.fulfill({contentType:types.js,body:portalSdk})
  if(url.origin!==origin||!/^([\w-]+\/)*[\w.-]+$/.test(name))return route.abort()
  const data=app?ait['sources/'+name]:/^[\w-]+\.\w+$/.test(name)&&readFileSync(new URL('../../slice/'+name,import.meta.url))
  if(!data)return route.abort()
  let body=Buffer.from(data)
  if(name==='index.html'){
   const html=body.toString();assert.equal(html.split('if(DEV)window.__test={').length,2)
   body=Buffer.from(html.replace('if(DEV)window.__test={',hook+'if(DEV)window.__test={'))
  }
  return route.fulfill({body,contentType:types[name.split('.').pop()]})
 })
 await page.goto(origin+'/?dev')
 if(app)await page.waitForFunction(()=>__toss.state().ads.rewarded==='loaded')
 await page.tap('#playBtn')
 await page.waitForFunction(()=>window.N?.st()==='play'&&N.AU.ac?.state==='running')
 return {app,page,errors,music:app?'#aitMus':'#holdMusic',sfx:app?'#aitSfx':'#holdEffects'}
}
const cut=page=>page.evaluate(()=>N.AU.ac.suspend())
const flight=page=>page.evaluate(()=>N.flight())
const away=page=>page.evaluate(()=>{
 dispatchEvent(new Event('blur'))
 Object.defineProperty(document,'hidden',{configurable:true,value:true})
 document.dispatchEvent(new Event('visibilitychange'))
})
const back=page=>page.evaluate(()=>{
 delete document.hidden
 document.dispatchEvent(new Event('visibilitychange'))
 dispatchEvent(new Event('focus'))
})
const mix=(page,level,sfx,paused)=>page.waitForFunction(([level,sfx,k])=>{
 const a=N.AU
 return a.ac.state==='running'&&Math.abs(a.mus.gain.value-.85*level/100*k)<.003&&Math.abs(a.sfx.gain.value-sfx)<.003&&Math.abs(a.master.gain.value-1)<.003
},[level,sfx,paused?.55:1])
const slide=(page,v)=>page.evaluate(v=>{
 const s=document.querySelector('#musicVolume');s.value=String(v);s.dispatchEvent(new Event('input',{bubbles:true}))
},v)

const cases={
 async 조향중_출력전환({page}){
  await page.mouse.move(420,250);await page.mouse.down()
  await cut(page)
  const from=await flight(page)
  let ms=null
  for(let i=0;i<30&&ms===null;i++){
   await page.mouse.move(420+(i%2?14:-14),250);await page.waitForTimeout(100)
   if(await page.evaluate(()=>N.AU.ac.state==='running'))ms=(i+1)*100
  }
  const to=await flight(page)
  await page.mouse.up()
  assert(ms!==null,`손을 대고 조향한 ${(to[1]-from[1]).toFixed(1)}초 동안 무음 유지`)
  return ms+'ms 안에 재생'
 },
 async 음소거중_출력전환({page,music,sfx}){
  // 두 소리를 직접 껐거나 화면을 떠난 동안에는 깨운 뒤에도 출력이 나오면 안 된다.
  await page.tap('#pauseBtn');await page.tap(music);await page.tap(sfx);await cut(page)
  // 멈춘 시계의 게인은 갱신되지 않는다. 출력이 실제로 다시 열린 뒤에만 값을 판정한다.
  const silent=()=>page.evaluate(()=>N.AU.ac.state!=='running'||(N.AU.mus.gain.value<1e-3&&N.AU.sfx.gain.value<1e-3)||N.AU.master.gain.value<1e-3)
  await page.waitForTimeout(1300);assert(await silent(),'꺼 둔 소리 출력')
  await away(page);await cut(page);await page.waitForTimeout(1300)
  assert(await page.evaluate(()=>N.AU.ac.state!=='running'),'화면 이탈 중 오디오 재개')
  await back(page);await page.waitForTimeout(1300);assert(await silent(),'복귀 뒤 꺼 둔 소리 출력')
 },
 async 음량조절_출력전환_이탈({page,sfx}){
  await page.keyboard.down('ArrowRight');await page.waitForTimeout(250)
  await page.evaluate(()=>document.querySelector('#pauseBtn').click())
  await page.tap(sfx);await slide(page,35)
  const held=await flight(page)
  await cut(page);await away(page);await page.waitForTimeout(500);await back(page)
  await page.waitForTimeout(700)
  assert.deepEqual(await flight(page),held,'재개 전 전투 진행')
  await page.tap('#resumeBtn')
  const lean=await page.evaluate(()=>N.lean())
  assert.deepEqual(lean,[true,null,false],'잔류 조향')
  await mix(page,35,0,false)
  await page.keyboard.up('ArrowRight')
 },
 async 음악끔_광고취소_이탈({app,page,music,sfx}){
  await page.tap('#pauseBtn');await slide(page,35);await page.tap(music);await page.tap(sfx);await page.tap(sfx)
  await page.tap('#resumeBtn')
  if(app)await page.evaluate(()=>{__mock.adMode='skip'})
  await page.evaluate(()=>N.die());await page.tap('#reviveAd')
  await away(page);await cut(page)
  if(app)await page.waitForFunction(()=>!__mock.adVisible&&!__toss.state().adShowing)
  else await page.evaluate(()=>ad.adError())
  assert.equal(await page.evaluate(()=>N.st()),'over')
  await back(page);await page.waitForTimeout(300)
  // 취소 뒤 다시 본 광고에서 보상을 받는다.
  if(app){await page.evaluate(()=>{__mock.adMode='reward'});await page.waitForFunction(()=>__toss.state().ads.rewarded==='loaded')}
  await page.tap('#reviveAd');await cut(page)
  if(app)await page.waitForFunction(()=>!__mock.adVisible&&!__toss.state().adShowing)
  else await page.evaluate(()=>ad.adFinished())
  await page.waitForFunction(()=>N.st()==='play'||N.st()==='pause')
  if(await page.evaluate(()=>N.st())==='pause')await page.tap('#resumeBtn')
  await mix(page,0,1,false)
  await page.tap('#pauseBtn');assert.equal(await page.inputValue('#musicVolume'),'0')
  await page.tap(music);assert.equal(await page.inputValue('#musicVolume'),'35')
  await mix(page,35,1,true)
 }
}
try{
 const jobs=[]
 for(const app of [false,true])for(const [name,fn] of Object.entries(cases))jobs.push([app,name,fn])
 const rows=[]
 // 오디오 시계와 WebGL을 함께 쓰므로 한 번에 두 창만 연다.
 const work=async()=>{for(let job;job=jobs.shift();){
  const [app,name,fn]=job,label=(app?'시험 AIT ':'포털 ')+name
  let t
  try{t=await open(app);const note=await fn(t);assert.deepEqual(t.errors,[]);rows.push([label,'통과',note||''])}
  catch(e){rows.push([label,'실패',String(e.message).split('\n').slice(0,6).join(' ')])}
  finally{await t?.page.close()}
 }}
 await Promise.all([work(),work()])
 for(const r of rows)console.log(...r)
 if(!report)assert(rows.every(r=>r[1]==='통과'),'오디오 전환 검사 실패')
}finally{await browser.close()}

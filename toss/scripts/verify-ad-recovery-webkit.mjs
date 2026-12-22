// 시험 채널 빌드만 로컬에서 연다. SDK 응답 순서와 시간만 제어하고 실제 결과창의 버튼을 누른다.
import assert from 'node:assert/strict'
import {webkit} from 'playwright'
import {fileURLToPath} from 'node:url'
import {readFileSync,readdirSync} from 'node:fs'
import {verifyAit} from './verify-ait.mjs'
import {types} from './flight-page.mjs'

// 두 채널을 연속으로 만들면 dist에는 마지막 것만 남는다. --ait는 검증한 시험 패키지에서만 읽는다.
const read=ext=>readFileSync(new URL('../out/nova-surge.test.'+ext,import.meta.url))
const files=process.argv.includes('--ait')?verifyAit(read('ait'),JSON.parse(read('json')),'test'):null
const root=new URL('../dist/',import.meta.url)
const assets=new URL('assets/',root)
const scripts=files?Object.keys(files).filter(name=>/^sources\/assets\/.*\.js$/.test(name))
 .map(name=>Buffer.from(files[name]).toString()).join(''):readdirSync(assets).filter(f=>f.endsWith('.js')).map(f=>readFileSync(new URL(f,assets),'utf8')).join('')
assert(scripts.includes('ait-ad-test-rewarded-id')&&!scripts.includes('ait.v2.live.'))
const browser=await webkit.launch()
try{
 const errors=[]
 const open=async()=>{
 const page=await browser.newPage({viewport:{width:844,height:390},hasTouch:true,isMobile:true})
 page.on('pageerror',e=>errors.push(e.message))
 await page.route('**/*',r=>{
  const u=new URL(r.request().url()),name=u.pathname.slice(1)||'index.html'
  if(u.origin!=='http://127.0.0.1:3030'||!/^(assets\/)?[\w.-]+\.\w+$/.test(name))return r.abort()
  if(files){
   const bytes=files['sources/'+name]
   return bytes?r.fulfill({body:Buffer.from(bytes),contentType:types[name.split('.').pop()]}):r.abort()
  }
  return r.fulfill({path:fileURLToPath(new URL(name,root))})
 })
 await page.clock.install()
 await page.addInitScript({content:readFileSync(new URL('../e2e/mock-sdk.js',import.meta.url),'utf8')+`
 ;(()=>{
  const sdk=window.__TOSS_SDK__
  const loads=[],shows=[]
  function intercept(key,list){
   const handler=function(req){
    if(this!==sdk)throw Error('잘못된 SDK 소유자')
    const record={...req,releases:0}
    list.push(record)
    return ()=>record.releases++
   }
   handler.isSupported=()=>true
   sdk[key]=handler
  }
  intercept('loadFullScreenAd',loads)
  intercept('showFullScreenAd',shows)
  window.probe={loads,shows,rewards:()=>loads.filter(r=>r.options.adGroupId==='ait-ad-test-rewarded-id')}
 })()`})
 await page.goto('http://127.0.0.1:3030/?dev')
 await page.waitForFunction(()=>window.__toss&&window.__die)
 return page
 }
 const page=await open()
 const state=()=>page.evaluate(()=>({slot:__toss.state().ads.rewarded,loads:probe.rewards().length,
  shows:probe.shows.length,paused:__toss.state().audio.holds.includes('ad'),blocked:document.querySelector('#over').inert,
  balance:__slice.state.metaSalv,game:__slice.state.ST}))
 // 앱이 보이는 분할 화면에서는 blur만 오고 visibilitychange가 생략될 수 있다.
 if(process.argv.includes('--revive-blur')){
  await page.tap('#playBtn')
  await page.evaluate(()=>{
   __die()
   probe.rewards().at(-1).onEvent({type:'loaded'})
  })
  await page.tap('#reviveAd')
  await page.evaluate(()=>{
   const show=probe.shows[0]
   show.onEvent({type:'show'})
   dispatchEvent(new Event('blur'))
   if(document.hidden)throw Error('화면이 보이는 상태에서 초점만 잃어야 함')
   for(const type of ['userEarnedReward','dismissed','dismissed'])show.onEvent({type})
  })
  const away=await state()
  console.log('다른 창에서 광고 종료',away)
  assert.deepEqual([away.game,away.blocked,away.paused,away.shows],['pause',false,false,1])
  await page.evaluate(()=>dispatchEvent(new Event('focus')))
  assert.equal((await state()).game,'pause')
  await page.tap('#resumeBtn')
  assert.equal((await state()).game,'play')
  await page.evaluate(()=>__die())
  assert.equal(await page.locator('#reviveAd').isVisible(),false)
  assert.deepEqual(errors,[])
  console.log('직접 이어하기 뒤 부활 재지급 없음')
 }else{
 const advance=ms=>page.clock.fastForward(ms)
 for(const wait of [15000,15000,15000,45000,15000,120000,15000,180000])await advance(wait+100)
 const exhausted=await state()
 console.log('광고 무응답',exhausted.slot,exhausted.loads)
 assert.equal(exhausted.slot,'idle')
 assert.equal(exhausted.loads,4)
 assert.deepEqual(await page.evaluate(()=>probe.loads.map(e=>e.releases)),Array(8).fill(1))
 await page.tap('#playBtn')
 await page.evaluate(()=>__die())
 const box=await page.locator('#reviveAd').boundingBox()
 await page.mouse.move(box.x+box.width/2,box.y+box.height/2)
 await page.mouse.down()
 for(const [width,height] of [[390,844],[844,390]]){
  await page.setViewportSize({width,height})
  await page.evaluate(()=>new Promise(requestAnimationFrame))
 }
 await page.mouse.up()
 assert.equal((await state()).loads,4,'회전 전에 누른 부활 버튼이 광고를 요청함')
 await page.tap('#reviveAd')
 assert.equal((await state()).loads,5)
 await page.evaluate(()=>probe.rewards()[0].onEvent({type:'loaded'}))
 assert.equal((await state()).slot,'loading')
 await page.evaluate(()=>{
  probe.rewards().at(-1).onEvent({type:'loaded'})
  probe.rewards()[1].onError(new Error('이전 요청 지연'))
 })
 assert.equal((await state()).slot,'loaded')
 await page.tap('#reviveAd')
 const show=(i,...types)=>page.evaluate(([i,types])=>{
  for(const type of types)probe.shows[i].onEvent({type})
 },[i,types])
 await show(0,'requested')
 assert.equal((await state()).paused,true)
 await advance(10500)
 const recovered=await state()
 assert.match(await page.locator('#aitToast').textContent(),/재생하지 못했어요/)
 console.log('표시 전 응답 누락',recovered)
 assert.deepEqual([recovered.game,recovered.blocked,recovered.paused],['over',false,false])
 const load=()=>page.evaluate(()=>probe.rewards().at(-1).onEvent({type:'loaded'}))
 await load()
 await page.tap('#reviveAd')
 await show(0,'show','userEarnedReward','dismissed')
 assert.equal((await state()).paused,true)
 await show(1,'requested','show')
 await advance(12000)
 assert.equal((await state()).paused,true)
 await show(1,'dismissed')
 assert.match(await page.locator('#aitToast').textContent(),/끝까지/)
 assert.equal((await state()).game,'over')
 await load()
 await page.tap('#reviveAd')
 await show(2,'show','impression','userEarnedReward','userEarnedReward','dismissed','dismissed')
 assert.equal((await state()).game,'play')
 await page.evaluate(()=>__test.setT(19.6))
 await page.waitForFunction(()=>__slice.state.salvRun>0,null,{timeout:5000})
 const earned=await page.evaluate(()=>__slice.state.salvRun)
 await page.evaluate(()=>__die())
 const balance=(await state()).balance
 await load()
 await page.tap('#salvAd')
 await show(3,'show','userEarnedReward','dismissed','userEarnedReward','dismissed')
 const final=await state()
 assert.equal(final.balance,balance+earned)
 assert.equal(final.blocked,false)
 assert.equal(final.paused,false)
 assert.deepEqual(await page.evaluate(()=>probe.shows.map(r=>r.releases)),[1,1,1,1])
 assert.deepEqual(errors,[])
 console.log('늦은 응답 무시, 취소 후 부활, 두 배 지급 한 번',balance,earned,final.balance)
 await page.close()
 await verifyLimits()
 }

// 12월 26일부터 방문자가 적은 지면은 1005, 줄 광고가 없으면 1003을 준다. 옛 안드로이드는 번호 없이 NO_AD 문구만 준다.
async function verifyLimits(){
 const count=page=>page.evaluate(()=>({all:probe.loads.length,reward:probe.rewards().length,slots:__toss.state().ads}))
 const adButtons=page=>page.evaluate(()=>['reviveAd','salvAd','rwAd'].filter(id=>getComputedStyle(document.getElementById(id)).display!=='none'))
 const wreck=async page=>{await page.tap('#playBtn');await page.evaluate(()=>{__test.setT(80);__die()})}
 const free=page=>page.evaluate(()=>[document.querySelector('#over').inert,__toss.state().audio.holds.includes('ad'),__slice.state.ST])

 // 불러올 때 1005. 번호가 문자로 와도 같다.
 for(const code of [1005,'1005']){
  const page=await open()
  await page.evaluate(code=>{for(const r of [...probe.loads])r.onError(Object.assign(new Error('ad blocked'),{code}))},code)
  await page.clock.fastForward(600000)
  let n=await count(page)
  assert.deepEqual([n.all,n.slots.rewarded,n.slots.interstitial],[2,'blocked','blocked'],'제한된 지면에 다시 요청함')
  await wreck(page)
  assert.deepEqual(await adButtons(page),[],'제한된 지면에 광고 단추가 남음')
  for(const [width,height] of [[844,390],[390,844],[667,375]]){
   await page.setViewportSize({width,height})
   await page.evaluate(()=>new Promise(requestAnimationFrame))
   const box=await page.locator('#retryBtn').boundingBox()
   assert(box&&box.x>=0&&box.y>=0&&box.x+box.width<=width&&box.y+box.height<=height&&box.height>=44,'다시 출격 자리 '+width)
   if(code===1005&&process.env.SHOT)await page.screenshot({path:process.env.SHOT+`/limit-${width}.png`})
  }
  // 전면 광고도 막힌 채로 다시 출격은 기다림 없이 이어진다.
  await page.tap('#retryBtn')
  assert.deepEqual(await free(page),[false,false,'play'])
  n=await count(page)
  assert.deepEqual([n.all,await page.evaluate(()=>probe.shows.length)],[2,0])
  await page.close()
 }

 // 줄 광고가 없을 때. 15·45·120초 간격으로 세 번만 더 묻고, 단추를 거듭 눌러도 10초에 한 번만 묻는다.
 for(const reply of [{code:1003,message:'no inventory'},'NO_AD',{message:'NO_AD'}]){
  const page=await open()
  const miss=()=>page.evaluate(reply=>probe.rewards().at(-1).onError(reply),reply)
  await miss()
  let expected=1
  for(const gap of [15000,45000,120000]){
   await page.clock.fastForward(gap-1000)
   assert.equal((await count(page)).reward,expected,gap+'ms 전에 다시 요청함')
   await page.clock.fastForward(1100)
   assert.equal((await count(page)).reward,++expected)
   await miss()
  }
  await page.clock.fastForward(600000)
  assert.equal((await count(page)).reward,4)
  await wreck(page)
  assert((await adButtons(page)).includes('reviveAd'),'재고 부족은 단추를 지우지 않는다')
  await page.tap('#reviveAd')
  assert.equal((await count(page)).reward,5)
  await miss()
  for(let i=0;i<3;i++)await page.tap('#reviveAd')
  assert.equal((await count(page)).reward,5,'거듭 누르면 요청이 몰림')
  await page.clock.fastForward(10100)
  await page.tap('#reviveAd')
  assert.equal((await count(page)).reward,6)
  assert.deepEqual(await free(page),[false,false,'over'])
  await page.close()
 }

 // 준비된 광고를 여는 순간 1005. 소리와 결과 화면을 돌려주고 단추를 거둔다.
 {
  const page=await open()
  await wreck(page)
  await page.evaluate(()=>probe.rewards().at(-1).onEvent({type:'loaded'}))
  await page.tap('#reviveAd')
  await page.evaluate(()=>probe.shows[0].onError({code:1005}))
  assert.deepEqual(await free(page),[false,false,'over'])
  assert.deepEqual(await adButtons(page),[])
  await page.clock.fastForward(600000)
  const n=await count(page)
  assert.deepEqual([n.reward,n.slots.rewarded],[1,'blocked'])
  await page.tap('#retryBtn')
  assert.equal((await free(page))[2],'play')
  await page.close()
 }
 assert.deepEqual(errors,[])
 console.log('제한된 지면은 요청 중지와 단추 숨김, 재고 부족은 간격을 둔 재시도, 다시 출격은 그대로')
}
}finally{await browser.close()}

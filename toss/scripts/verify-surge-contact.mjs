// WebKit에서 진화 직후 서지를 누른 경우, 서지 종료 직후에 진화한 경우를 대조한다.
import {webkit} from 'playwright'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {fileURLToPath} from 'node:url'
const root=new URL('../../slice/',import.meta.url)
const base='http://127.0.0.1:3030/slice/'
const html=readFileSync(new URL('index.html',root),'utf8').replace('if(DEV)window.__test={',`
if(DEV)window.interruptFlight=action=>{
 if(action==='charge'){S.surge=100;return S.surgeFired}
 if(action==='meter')return [S.surge,S.surgeFired]
 if(action==='advance')tick(time+=25)
 if(action==='pair'){S.nextOfferAt=Infinity;gainXP(S.xpNext);grabCrate()}
 if(action==='pause')pauseGame()
 if(action==='supply'){S.nextOfferAt=Infinity;grabCrate()}
 if(action==='level')gainXP(S.xpNext)
 if(action==='resume'){
  if(ST==='pause')resumeGame()
  else document.querySelector('#modal .card').click()
 }
 return [ST,player.position.x,tx,steeringPointer,keyMove.r]
}
if(DEV)window.contactRun=order=>{
 const audio={block:0,hurt:0}
 for(const key of Object.keys(audio)){
  const play=AU[key].bind(AU)
  AU[key]=(...args)=>{audio[key]++;return play(...args)}
 }
 const advance=duration=>{for(let i=0;i<duration;i+=25)tick(time+=25)}
 const evolveBoth=()=>{
  __test.setWeapon('pulse',6);__test.setWeapon('homing',3)
  __test.setWeapon('rapid',3);__test.evoCheck()
 }
 const surge=()=>{S.surge=100;fireSurge()}
 advance(25);S.lullUntil=10
 if(order.startsWith('queue')){
  const shield=order==='queue-block'
  if(shield){S.barrier=1;hurt(10)}else surge()
  advance(200)
  const remaining=()=>[Math.max(0,S.surgeUntil-(heldAt??time)),S.invUntil-(heldAt??time)]
  const world=S.t,clock=[remaining()],screens=[]
  S.nextOfferAt=0
  gainXP(S.xpNext+Math.round(S.xpNext*1.3+3))
  grabCrate()
  for(const wait of [5200,900,3200]){
   screens.push($('modal').querySelector('h2').textContent)
   tick(time+=wait);clock.push(remaining())
   const cards=Array.from(document.querySelectorAll('#modal .card'))
   cards.find(c=>c.dataset.upgrade!=='barrier').click()
  }
  screens.push(ST)
  tick(time+=6550)
  $('rwCont').click()
  clock.push(remaining())
  const resumed=ST==='play'&&heldAt===null&&S.t===world
  const health=S.hp
  advance(remaining()[1]-25);hurt(10)
  const safe=health-S.hp
  advance(25);hurt(10)
  return {order,clock,screens,resumed,safe,damage:health-S.hp}
 }
 S.barrier=1
 if(order==='evo'){evolveBoth();advance(25);surge()}
 else{surge();advance(2400);evolveBoth()}
 const resume=S.freezeUntil-time,world=S.t
 advance(order==='evo'?150:175)
 const moved=S.t>world
 const fire=()=>{for(const dx of [-.12,.12])ebShot(player.position.x+dx,player.position.z-.04,0,2)}
 advance(S.invUntil-time-25)
 const before=S.hp
 fire();advance(25)
 const guard=[S.barrier,before-S.hp,audio.block,audio.hurt]
 fire();advance(25)
 const during=[S.barrier,before-S.hp,audio.block,audio.hurt]
 advance(650);fire();advance(25)
 return {order,resume,moved,guard,during,end:[S.barrier,before-S.hp,audio.block,audio.hurt]}
}
if(DEV)window.__test={`)
const browser=await webkit.launch()
try{
 const results=[],errors=[],steering=[]
 for(const order of ['cards','cards-portrait','level','pause','supply','evo','surge','queue-block','queue-surge']){
  const page=await browser.newPage({viewport:order==='cards-portrait'?{width:390,height:844}:{width:844,height:390},isMobile:true,hasTouch:true})
  page.on('pageerror',e=>errors.push(e.message))
  await page.route('**/*',r=>{
   const u=new URL(r.request().url()),name=u.pathname.slice('/slice/'.length)
   if(!u.href.startsWith(base))return r.abort()
   if(!name)return r.fulfill({body:html,contentType:'text/html'})
   return /^[-\w]+\.\w+$/.test(name)?r.fulfill({path:fileURLToPath(new URL(name,root))}):r.abort()
  })
  await page.addInitScript(()=>{
   const raf=requestAnimationFrame
   window.requestAnimationFrame=cb=>{if(cb.name==='frame'){window.tick=cb;return 1}return raf(cb)}
   window.time=1000;Object.defineProperty(performance,'now',{value:()=>window.time})
   let seed=104
   Math.random=()=>((seed=seed*16807%2147483647)/2147483647)
  })
  await page.goto(base+'?dev')
  await page.click('#playBtn')
  if(order.startsWith('cards')){
   await page.evaluate(()=>{interruptFlight('advance');interruptFlight('pair')})
   const title=page.locator('#choiceTitle'),first=page.locator('#cards button.card').first()
   assert.equal(await title.innerText(),'LEVEL UP')
   await first.evaluate(card=>{
    const {left,top}=card.getBoundingClientRect()
    const send=(type,x,multi=false)=>{
     const point={identifier:9,clientX:left+x,clientY:top+34}
     const e=new Event(type,{bubbles:true,cancelable:true})
     Object.assign(e,{touches:type==='touchend'?[]:multi?[point,{...point,identifier:10}]:[point],changedTouches:[point]})
     const target=multi?card.nextElementSibling:card
     target.dispatchEvent(e)
    }
    send('touchstart',20);send('touchmove',58);send('touchend',20)
    send('touchstart',20);send('touchcancel',20);send('touchend',20)
    send('touchstart',20);send('touchend',-30)
    send('touchstart',20);send('touchstart',20,true);send('touchend',20)
   })
   assert.equal(await title.innerText(),'LEVEL UP')
   await first.tap()
   await page.waitForTimeout(360)
   assert.equal(await title.innerText(),'SUPPLY DROP')
   assert.equal((await page.evaluate(()=>interruptFlight('advance')))[0],'levelup')
   await first.tap()
   assert.equal((await page.evaluate(()=>interruptFlight('advance')))[0],'play')
   console.log(order,'두 번의 탭으로 두 카드 선택')
  }else if(['level','pause','supply'].includes(order)){
   const input=key=>page.evaluate(k=>interruptFlight(k),key)
   await input('advance')
   await page.mouse.move(670,200)
   await page.mouse.down()
   await page.keyboard.down('ArrowRight')
   // 아직 충전되지 않은 상태에서 누른 키가 선택창 복귀 후 충전된 서지를 소모하면 안 된다.
   await page.keyboard.down('Space')
   const before=await input('advance')
   const held=await input(order)
   await page.mouse.move(200,200)
   await page.mouse.up()
   await page.keyboard.up('ArrowRight')
   await input('resume')
   const after=await input('advance')
   await page.mouse.click(190,200)
   const fresh=await input('advance')
   const count=await input('charge')
   await page.keyboard.down('Space')
   const repeated=await input('meter')
   await page.keyboard.up('Space')
   await page.keyboard.press('Space')
   assert.deepEqual(repeated,[100,count],order+' 복귀 뒤 자동 반복으로 서지 소모')
   assert.deepEqual(await input('meter'),[0,count+1],order+' 새 입력으로 서지 사용')
   await page.keyboard.down('Space')
   await input('charge')
   await page.keyboard.down('Space')
   await page.keyboard.up('Space')
   assert.deepEqual(await input('meter'),[0,count+2],order+' 같은 비행 중 길게 누르기 유지')
   steering.push({order,before,held,after,fresh})
  }else results.push(await page.evaluate(order=>contactRun(order),order))
  await page.close()
 }
 console.log(JSON.stringify(steering))
 for(const {order,before,held,after,fresh} of steering){
  assert(before[3]!==null&&before[4]&&before[2]>before[1])
  assert.equal(held[0],order==='pause'?'pause':'levelup')
  assert.deepEqual(held.slice(2),[before[1],null,false])
  assert.deepEqual(after,['play',before[1],before[1],null,false])
  assert(fresh[1]<after[1]&&fresh[2]<after[2])
 }
 console.log(JSON.stringify(results))
 assert.deepEqual(errors,[])
 for(const result of results){
  if(result.order.startsWith('queue')){
   assert.deepEqual(result.screens,['LEVEL UP','LEVEL UP','SUPPLY DROP','reward'])
   assert.deepEqual(result.clock,Array(5).fill(result.order==='queue-block'?[0,500]:[2200,2400]))
   assert.equal(result.resumed,true)
   assert.equal(result.safe,0)
   assert.equal(result.damage,7)
   continue
  }
  assert.equal(result.resume,result.order==='evo'?175:200)
  assert.equal(result.moved,false)
  assert.deepEqual(result.guard,[0,0,1,0])
  assert.deepEqual(result.during,result.guard)
  assert.deepEqual(result.end,[0,6,1,1])
 }
}finally{await browser.close()}

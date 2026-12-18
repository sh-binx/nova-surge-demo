// 보상 뒤 첫 프레임의 탄과 다음 탄을 구분한다. 실제 프레임 함수와 카드·조향 입력을 사용한다.
import {webkit} from 'playwright'
import {readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'
const base='http://127.0.0.1:3030/slice/'
const root=new URL('../../slice/',import.meta.url)
const read=f=>readFileSync(new URL(f,root),'utf8')
const inset=(s,l,r)=>s.replace(/env\(safe-area-inset-left[^)]*\)/g,l+'px').replace(/env\(safe-area-inset-right[^)]*\)/g,r+'px')
const html=read('index.html').replace('if(DEV)window.__test={',`
if(DEV)window.crossing=(mode)=>{
 AU.sysMuted=true
 $('playBtn').click()
 tick(window.time+=25)
 S.lullUntil=20
 S.nextOfferAt=mode==='bonus'?0:Infinity
 S.surgeUntil=S.invUntil=S.blinkUntil=S.freezeUntil=S.barrier=0
 ebShot(0,PZ-.85,0,10)
 ebShot(0,PZ-5.85,0,10)
 if(mode==='chain'||mode==='long'){
  if(mode==='long')S.invUntil=S.blinkUntil=window.time+2000
  S.plvs.pulse=6;ULV.rapid=3
  queueOffer('LEVEL UP');queueOffer('SUPPLY DROP');maybeOffer()
  window.chain=()=>[ST,S.pendingOffers,S.rerolls,!!E.vulcan,S.freezeUntil-window.time,S.invUntil-window.time]
 }else if(mode==='pause')pauseGame()
 else if(mode==='level')gainXP(S.xpNext)
 else grabCrate()
 tick(window.time+=3300)
 window.watch=()=>[ST,S.hp,S.barrier,player.position.x,S.invUntil-window.time,S.blinkUntil-window.time]
}
if(DEV)window.__test={`)
const browser=await webkit.launch()
try{
 const failures=[]
 for(const [width,height,left,right] of [[568,320,0,0],[844,390,44,0],[844,390,0,44]]){
  const page=await browser.newPage({viewport:{width,height},isMobile:true,hasTouch:true})
  page.on('pageerror',e=>failures.push(e.message))
  await page.route('**/*',route=>{
   const href=route.request().url()
   if(!href.startsWith(base))return route.abort()
   const name=new URL(href).pathname.slice('/slice/'.length)
   if(!name)return route.fulfill({body:inset(html,left,right),contentType:'text/html'})
   if(name==='polish.css')return route.fulfill({body:inset(read(name),left,right),contentType:'text/css'})
   if(!/^[\w-]+\.\w+$/.test(name))return route.abort()
   return route.fulfill({path:fileURLToPath(new URL(name,root))})
  })
  await page.addInitScript(()=>{
   let seed=35
   Math.random=()=>((seed=seed*16807%2147483647)/2147483647)
   const raf=requestAnimationFrame
   window.requestAnimationFrame=fn=>{if(fn.name==='frame'){window.tick=fn;return 1}return raf(fn)}
   window.time=1000
   Object.defineProperty(performance,'now',{value:()=>window.time})
  })
  for(const [mode,turn] of [['level',false],['level',true],['supply',true],['bonus',true],['pause',false]]){
   await page.goto(base+'?dev')
   await page.waitForFunction(()=>!!window.tick&&!!window.crossing)
   await page.evaluate(mode=>crossing(mode),mode)
   if(mode==='pause')await page.locator('#resumeBtn').tap()
   else{
    await page.locator('#modal .card:not([data-upgrade="barrier"]):not([data-upgrade="orbit"])').first().tap()
    if(mode==='bonus'){
     await page.evaluate(()=>tick(window.time+=2000))
     await page.locator('#rwCont').tap()
    }
   }
   const initial=await page.evaluate(()=>watch())
   const data=await page.evaluate(()=>{
    tick(window.time+=25)
    const box=q=>document.querySelector(q).getBoundingClientRect()
    return {first:watch(),left:box('#wsel').left,right:innerWidth-box('#sbtn').right,pause:box('#pauseBtn').left}
   })
   const result=await page.evaluate(()=>{
    for(let i=0;i<11;i++)tick(window.time+=25)
    return watch()
   })
   if(turn)await page.keyboard.down('ArrowRight')
   const end=await page.evaluate(()=>{
    for(let i=0;i<14;i++)tick(window.time+=25)
    return watch()
   })
   if(turn)await page.keyboard.up('ArrowRight')
   const record={mode,turn,width,safe:[left,right],initial,...data,at300:result,end}
   console.log(JSON.stringify(record))
   const hp=initial[1],paused=mode==='pause'
   const expected=paused?hp-12:turn?hp:hp-6
   if(data.first[0]!=='play'||result[1]!==hp-(paused?6:0)||end[1]!==expected||
    data.left<left||data.right<right||data.pause<left||(!paused&&(initial[4]!==400||initial[5]!==400||result[4]!==100)))failures.push(record)
  }
  // 연속 선택 첫 장에서 진화하고 두 번째를 다시 뽑아도 정지와 보호 시간을 더하지 않는다.
  for(const mode of ['chain','long']){
   await page.goto(base+'?dev')
   await page.waitForFunction(()=>!!window.tick&&!!window.crossing)
   await page.evaluate(mode=>crossing(mode),mode)
   const pick=()=>page.locator('#modal .card').first().tap()
   await pick()
   const first=await page.evaluate(()=>chain())
   assert.deepEqual(first.slice(0,5),['levelup',0,2,true,200])
   assert.ok(mode==='long'?first[5]===2000:first[5]<=0, '첫 장의 보호 시간')
   await page.evaluate(()=>tick(window.time+=2100))
   await page.locator('#rerollBtn').tap()
   await page.evaluate(()=>tick(window.time+=1600))
   await pick()
   const end=await page.evaluate(()=>chain())
   assert.deepEqual(end,['play',0,1,true,200,mode==='long'?2000:600])
   console.log('연속 선택',width,mode,first,end)
  }
  await page.close()
 }
 assert.deepEqual(failures,[])
}finally{await browser.close()}

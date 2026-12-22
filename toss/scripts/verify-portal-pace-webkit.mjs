// CrazyGames SDK(2026-12-21 배포본)는 gameplayStart와 gameplayStop을 각각 1초에 한 번만 전하고 그 사이 호출을 버린다.
// 재개 직후 다시 멈추거나 선택이 이어질 때 포털이 아는 상태가 게임과 같은지 대조한다. 외부 SDK는 부르지 않는다.
// 실행: node scripts/verify-portal-pace-webkit.mjs [slice 폴더]
import { webkit } from 'playwright'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const base='http://127.0.0.1:3030/slice/'
const root=process.argv[2]?resolve(process.argv[2]):fileURLToPath(new URL('../../slice/',import.meta.url))
const browser=await webkit.launch()
const failures=[]
const cases={
 // [이름, 동작, 1.3초 뒤 포털이 알아야 할 상태]
 repause:[async p=>{await p.tap('#pauseBtn');await p.tap('#resumeBtn');await p.tap('#pauseBtn')},'gameplayStop'],
 quickResume:[async p=>{await p.tap('#pauseBtn');await p.tap('#resumeBtn')},'gameplayStart',true],
 nextLevel:[async p=>{
  for(let i=0;i<2;i++){
   await p.evaluate(()=>__test.grab())
   await p.waitForFunction(()=>__slice.state.ST==='levelup')
   if(!i){await p.tap('#cards .card:first-child');await p.waitForFunction(()=>__slice.state.ST==='play')}
  }
 },'gameplayStop'],
 downAfterPick:[async p=>{
  await p.evaluate(()=>__test.grab())
  await p.waitForFunction(()=>__slice.state.ST==='levelup')
  await p.tap('#cards .card:first-child')
  await p.waitForFunction(()=>__slice.state.ST==='play')
  await p.evaluate(()=>__die())
 },'gameplayStop'],
 steady:[async p=>{await p.tap('#pauseBtn');await p.waitForTimeout(1200);await p.tap('#resumeBtn')},'gameplayStart'],
}
try{
 await Promise.all(Object.entries(cases).map(async([name,[act,want,fresh]])=>{
  const page=await browser.newPage({viewport:{width:844,height:390},hasTouch:true})
  page.setDefaultTimeout(9000)
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.route(/^https?:/,r=>{
   const u=new URL(r.request().url())
   if(u.hostname==='sdk.crazygames.com')return r.fulfill({contentType:'text/javascript',body:`
    window.events=[];window.dropped=[]
    const game={addSettingsChangeListener:()=>{},loadingStart(){},loadingStop(){},happytime(){}}
    for(const name of ['gameplayStart','gameplayStop']){
     let last=0
     game[name]=()=>{const now=Date.now();if(now-last>1000){last=now;events.push(name)}else dropped.push(name)}
    }
    window.CrazyGames={SDK:{init:async()=>{},environment:'local',game,ad:{}}}
   `})
   const file=u.pathname.slice('/slice/'.length)||'index.html'
   if(!u.href.startsWith(base)||!/^[\w-]+\.\w+$/.test(file))return r.abort()
   return r.fulfill({path:resolve(root,file)})
  })
  try{
   await page.goto(base+'?dev')
   await page.waitForFunction(()=>window.events&&window.__test)
   await page.waitForTimeout(100)
   await page.tap('#playBtn')
   await page.waitForFunction(()=>events.at(-1)==='gameplayStart')
   if(!fresh)await page.waitForTimeout(1200)
   const start=Date.now()
   await act(page)
   const took=Date.now()-start
   await page.waitForTimeout(1300)
   const seen=await page.evaluate(()=>({st:__slice.state.ST,events,dropped}))
   const playing=seen.st==='play'?'gameplayStart':'gameplayStop'
   const ok=seen.events.at(-1)===want&&playing===want&&seen.dropped.length===0&&errors.length===0&&
    seen.events.every((e,i)=>!i||e!==seen.events[i-1])
   console.log(JSON.stringify({name,ok,took,...seen,errors}))
   if(!ok)failures.push(name)
  }catch(e){failures.push(name+' '+e.message.slice(0,160))}
  finally{await page.close()}
 }))
}finally{await browser.close()}
if(failures.length){console.error('실패',failures);process.exit(1)}

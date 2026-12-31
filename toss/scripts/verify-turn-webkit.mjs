// 손을 떼기 전에 화면 폭이 바뀐 경우와 단순 재배치 알림을 구분한다.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {webkit} from 'playwright'
import {verifyAit} from './verify-ait.mjs'
import {origin,prepareFlight} from './flight-page.mjs'

const hook=`
window.probe=()=>({mode:ST,weapon:S.primary,used:S.surgeFired,target:tx,id:steeringPointer,w:VW})
window.upgrade=()=>{S.rerolls=2;offer('LEVEL UP')}
window.rolls=()=>S.rerolls
window.bonus=()=>offerBonusPrompt()
window.charge=()=>{S.surge=100;tx=player.position.x=0}
`
const browser=await webkit.launch()
const failures=[]
try{
 for(const channel of process.argv.length>2?process.argv.slice(2):['portal','test']){
  assert(['portal','test'].includes(channel),'포털 원본 또는 테스트 AIT만 허용')
  const app=channel==='test'
  const read=ext=>readFileSync(new URL('../out/nova-surge.test.'+ext,import.meta.url))
  const files=app?verifyAit(read('ait'),JSON.parse(read('json')),channel):null
  const page=await browser.newPage({viewport:{width:844,height:390},isMobile:true,hasTouch:true})
  page.setDefaultTimeout(10000)
  page.on('pageerror',e=>failures.push(e.message))
  if(app)await page.addInitScript({path:fileURLToPath(new URL('../e2e/mock-sdk.js',import.meta.url))})
  await prepareFlight(page,{files,app,home:0,side:0,hook})
  await page.goto(origin)
  await page.tap('#playBtn')
  await page.waitForFunction(()=>window.tick&&window.probe&&probe().mode==='play')
  await page.evaluate(()=>{
   window.clock=performance.now()
   for(let i=0;i<120;i++)tick(window.clock+=25)
   // 합성 터치는 DOM 캡처가 없어서 같은 요소에 직접 보낸다. 클릭과 마지막 탭은 브라우저 입력이다.
   const native=Element.prototype.setPointerCapture
   Element.prototype.setPointerCapture=function(id){if(id!==737)return native.call(this,id)}
   window.touch=(type,dx)=>{
    const {el,x,y}=window.grip
    el.dispatchEvent(new PointerEvent('pointer'+type,{pointerId:737,pointerType:'touch',bubbles:true,clientX:x+dx,clientY:y}))
    return probe()
   }
  })
  const begin=selector=>page.evaluate(selector=>{
   charge()
   const el=document.querySelector(selector),b=el.getBoundingClientRect()
   if(!b.width)throw Error(selector+' 숨김')
   window.grip={el,x:b.x+b.width/2,y:b.y+b.height/2}
   return touch('down',0)
  },selector)
  const move=dx=>page.evaluate(dx=>touch('move',dx),dx)
  const end=dx=>page.evaluate(dx=>touch('up',dx),dx)
  async function size(width,height){
   await page.setViewportSize({width,height})
   await page.evaluate(()=>tick(window.clock+=20))
   await page.waitForFunction(w=>probe().w===w,width)
  }
  const turn=async()=>{await size(678,466);await size(844,390)}   // 폴더블을 접었다 펴는 크기. 세로는 게임이 멈춘다(verify-fold-webkit)
  const check=(ok,name)=>{if(!ok)failures.push(channel+' '+name)}
  for(const selector of ['#sbtn','.wchip:not(.cur)']){
   const before=await begin(selector)
   await turn()
   const after=await end(0)
   check(before.weapon===after.weapon&&after.used===before.used,selector+' 회전 뒤 오입력')
  }
  for(const selector of ['#c','#sbtn','.wchip']){
   await begin(selector)
   const initial=await move(30)
   await size(740,360)
   const shifted=await move(-67)
   const real=await move(-92)
   const last=await end(-92)
   console.log(channel,selector,[initial,shifted,real].map(v=>v.target.toFixed(2)))
   check(initial.target>0&&Math.abs(shifted.target-initial.target)<.01&&real.target<shifted.target-.5&&last.id===null,selector+' 조향 도약 또는 재조향 실패')
   await size(844,390)
  }
  // 회전 직전까지 탭 후보였던 손으로도 새 기준점에서 조향할 수 있어야 한다.
  const start=await begin('#sbtn')
  await size(740,360)
  const anchor=await move(-85)
  const dragged=await move(-121)
  const released=await end(-121)
  check(anchor.target===0&&dragged.target<-.5&&released.used===start.used&&released.id===null,'회전 후 버튼에서 새 조향')
  await size(844,390)
  const weapon=page.locator('.wchip:not(.cur)').first()
  const wanted=await weapon.getAttribute('data-w')
  const chip=await weapon.boundingBox()
  await page.mouse.move(chip.x+chip.width/2,chip.y+chip.height/2)
  await page.mouse.down()
  await turn()
  await page.mouse.up()
  check((await page.evaluate(()=>probe().weapon))!==wanted,'회전 뒤 브라우저 클릭으로 무기 변경')
  await weapon.tap()
  check((await page.evaluate(()=>probe().weapon))===wanted,'일반 탭 무기 선택 실패')
  const pause=page.locator('#pauseBtn')
  const box=await pause.boundingBox()
  await page.mouse.move(box.x+box.width/2,box.y+box.height/2)
  await page.mouse.down()
  await turn()
  await page.mouse.up()
  const mode=await page.evaluate(()=>probe().mode)
  check(mode==='play','회전 뒤 정지')
  if(mode==='pause')await page.tap('#resumeBtn')
  await pause.tap()
  check(await page.evaluate(()=>probe().mode==='pause'),'재탭 정지 실패')
  await page.tap('#resumeBtn')
  // 같은 버튼으로 돌아오는 드래그와 회전은 탭에서 제외하고 정상 탭만 정지한다.
  await begin('#c')
  const second=(type,dx=0)=>page.evaluate(({type,dx})=>{
   const el=document.querySelector('#pauseBtn'),b=el.getBoundingClientRect()
   el.dispatchEvent(new PointerEvent('pointer'+type,{pointerId:738,pointerType:'touch',bubbles:true,
    clientX:b.x+b.width/2+dx,clientY:b.y+b.height/2}))
   return probe()
  },{type,dx})
  for(const reason of ['move','turn','cancel']){
   await second('down')
   if(reason==='turn')await turn()
   else await second(reason,25)
   check((await second('up')).mode==='play','두 손 조향 중 정지 취소 '+reason)
  }
  await second('down')
  const paused=await second('up')
  check(paused.mode==='pause'&&paused.id===null,'두 번째 손으로 정지 시 조향 해제')
  await end(0)
  if(paused.mode==='pause')await page.tap('#resumeBtn')
  const first=await begin('#sbtn')
  await page.evaluate(()=>dispatchEvent(new Event('resize')))
  check((await end(0)).used===first.used+1,'같은 크기 알림으로 탭 손실')
  const pressAcrossTurn=async target=>{
   const b=await target.boundingBox()
   await page.mouse.move(b.x+b.width/2,b.y+b.height/2)
   await page.mouse.down()
   await turn()
   await page.mouse.up()
  }
  const state=()=>page.evaluate(()=>probe().mode)
  await page.evaluate(()=>upgrade())
  const roll=page.locator('#rerollBtn')
  await pressAcrossTurn(roll)
  const left=await page.evaluate(()=>rolls())
  check(left===2,'회전 중 다시 뽑기 소진')
  await roll.tap()
  check(await page.evaluate(()=>rolls())===left-1,'다시 뽑기 재탭')
  const card=page.locator('#cards .card').first()
  await pressAcrossTurn(card)
  check(await state()==='levelup','회전 중 강화 확정')
  if(await state()==='play')await page.evaluate(()=>upgrade())
  // WebView의 click 누락을 보완하는 touchend 경로도 이전 배치의 탭을 받지 않아야 한다.
  await card.evaluate(el=>{
   const b=el.getBoundingClientRect()
   const point={identifier:99,clientX:b.x+b.width/2,clientY:b.y+b.height/2}
   window.cardTouch=type=>{
    const e=new Event(type,{bubbles:true,cancelable:true})
    Object.assign(e,{touches:type==='touchstart'?[point]:[],changedTouches:[point]})
    el.dispatchEvent(e)
   }
   cardTouch('touchstart')
  })
  await turn()
  await page.evaluate(()=>cardTouch('touchend'))
  check(await state()==='levelup','회전 중 보완 탭으로 강화 확정')
  if(await state()==='play')await page.evaluate(()=>upgrade())
  await card.focus()
  await page.keyboard.press('Enter')
  check(await state()==='play','회전 후 키보드 선택 실패')
  await page.evaluate(()=>bonus())
  const back=page.locator('#rwCont')
  await pressAcrossTurn(back)
  check(await state()==='reward','회전 중 보너스 포기')
  if(await state()==='reward')await back.tap()
  check(await state()==='play','회전 후 비행 재개 실패')
  await page.close()
 }
}finally{await browser.close()}
assert.deepEqual(failures,[])
console.log('회전 시 이전 탭 해제·조향 유지·새 탭 통과')

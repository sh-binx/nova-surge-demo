// 화면이 보이는 채 다른 창으로 전환한 경우. 자동 시계가 멈춰도 이미 출력 중인 소리가 잦아들어야 한다.
import {webkit} from 'playwright'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {verifyAit} from './verify-ait.mjs'
import {origin,prepareFlight} from './flight-page.mjs'

const browser=await webkit.launch()
const errors=[]
try{
 for(const app of [false,true]){
  const read=ext=>readFileSync(new URL('../out/nova-surge.test.'+ext,import.meta.url))
  const files=app?verifyAit(read('ait'),JSON.parse(read('json')),'test'):null
  const page=await browser.newPage({viewport:{width:844,height:390},isMobile:true,hasTouch:true})
  page.setDefaultTimeout(8500)
  page.on('pageerror',e=>errors.push(e.message))
  if(app)await page.addInitScript({path:fileURLToPath(new URL('../e2e/mock-sdk.js',import.meta.url))})
  await prepareFlight(page,{files,app,home:0,side:0,hook:`
   window.mix=()=>[ST,AU.master.gain.value,AU.musicLevel,AU.sfxOff,document.hidden]
   window.siteMute=value=>{AU.sysMuted=value};
  `})
  await page.goto(origin)
  await page.tap('#playBtn')
  await page.waitForFunction(()=>window.tick&&window.mix&&mix()[0]==='play'&&mix()[1]>.99)
  await page.evaluate(()=>{window.clock=performance.now();tick(window.clock+=17)})
  const change=type=>page.evaluate(t=>dispatchEvent(new Event(t)),type)
  const sample=()=>page.evaluate(async()=>{
   await new Promise(done=>setTimeout(done,220))
   return mix()
  })
  await change('blur')
  const away=await sample()
  await page.evaluate(()=>tick(window.clock+=17))
  const dim=await sample()
  console.log(app?'테스트 AIT':'포털','이탈과 다음 프레임',away,dim)
  assert.equal(away[0],'pause')
  assert.equal(away[4],false)
  if(away[1]>.001||dim[1]>.001)errors.push((app?'AIT':'포털')+' 화면 이탈 중 소리')
  await page.evaluate(()=>siteMute(true))
  await change('focus')
  await page.evaluate(()=>tick(window.clock+=17))
  assert((await sample())[1]<.001)
  await page.evaluate(()=>{siteMute(false);tick(window.clock+=17)})
  const back=await sample()
  assert.equal(back[0],'pause')
  assert(back[1]>.99)
  assert.deepEqual(back.slice(2),away.slice(2))
  // 임베드 창이 focus 이벤트 없이 신뢰된 입력부터 보내도 개인 음량을 유지한다.
  await page.tap(app?'#aitSfx':'#holdEffects')
  await page.locator('#musicVolume').evaluate(input=>{
   input.value='35'
   input.dispatchEvent(new Event('input',{bubbles:true}))
   input.dispatchEvent(new Event('change',{bubbles:true}))
  })
  await page.tap('#resumeBtn')
  assert.equal(await page.evaluate(()=>mix()[0]),'play')
  await change('blur')
  const silent=await sample()
  assert.deepEqual(silent.slice(2),[35,true,false])
  assert(silent[1]<.001)
  await page.tap('#resumeBtn')
  await page.evaluate(()=>tick(window.clock+=17))
  const direct=await sample()
  assert.equal(direct[0],'play')
  assert(direct[1]>.99)
  assert.deepEqual(direct.slice(2),silent.slice(2))
  console.log('터치 복귀',direct)
  await page.close()
 }
 assert.deepEqual(errors,[])
}finally{await browser.close()}

// 포털판에서 음악과 경고음을 따로 끄고 복귀·재시작 뒤 선택을 확인한다.
import { webkit } from 'playwright'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import { watchErrors } from './page-errors.mjs'

const root=new URL('../../slice/',import.meta.url)
const base='http://127.0.0.1:3030/slice/'
const browser=await webkit.launch()
try{
 for(const [width,height] of [[568,320],[320,568],[844,390],[1440,900]]){
  const page=await browser.newPage({viewport:{width,height},hasTouch:true})
  const errors=[]
  watchErrors(page,errors)
  await page.route('**/*',r=>{
   const url=new URL(r.request().url())
   if(url.hostname==='sdk.crazygames.com')return r.fulfill({contentType:'text/javascript',body:
    `window.CrazyGames={SDK:{
      init:async()=>{if(location.search.includes('late'))await new Promise(r=>window.readySDK=r)},
      environment:"local",game:{addSettingsChangeListener:fn=>window.settings=fn},
      data:{
       getItem:k=>sessionStorage.getItem('portal:'+k)??(k==="ns2_sfx"?"0":null),
       setItem:(k,v)=>sessionStorage.setItem('portal:'+k,v)
      }
    }}`})
   if(!url.href.startsWith(base))return r.abort()
   const name=url.pathname.slice('/slice/'.length)||'index.html'
   if(!/^[\w-]+\.\w+$/.test(name))return r.abort()
   if(name==='index.html')return r.fulfill({contentType:'text/html',body:readFileSync(new URL(name,root),'utf8')
    .replace('if(DEV)window.__test={','if(DEV)window.__test={audio:AU,')})
   return r.fulfill({path:fileURLToPath(new URL(name,root))})
  })
  await page.addInitScript(()=>{
   if(location.search.includes('denied'))Object.defineProperty(window,'localStorage',{
    get(){throw new DOMException('저장소 접근 차단','SecurityError')}
   })
   const connect=AudioNode.prototype.connect
   AudioNode.prototype.connect=function(dst,...args){
    if(!(dst instanceof AudioDestinationNode))return connect.call(this,dst,...args)
    const silent=this.context.createGain()
    silent.gain.value=0
    connect.call(this,silent)
    connect.call(silent,dst)
    return dst
   }
  })
  const start=async()=>{
   await page.goto(base+'?dev')
   await page.tap('#playBtn')
   await page.waitForFunction(()=>window.settings&&window.__test?.audio?.ac?.state==='running')
   await page.tap('#pauseBtn')
   await page.waitForSelector('#pause:not(.off)')
  }
  const choice=()=>page.evaluate(()=>[...document.querySelectorAll('.flightMix button')].map(b=>b.getAttribute('aria-pressed')))
  await start()
  assert.deepEqual(await choice(),['true','false'])
  await page.keyboard.press('Tab')
  assert.equal(await page.evaluate(()=>document.activeElement.id),'holdMusic')
  await page.keyboard.press('Space')
  await page.tap('#holdEffects')
  assert.deepEqual(await choice(),['false','true'])
  const boxes=await page.locator('#resumeBtn,.flightMix button,#musicVolume,#quitBtn').evaluateAll(bs=>bs.map(b=>{
   const r=b.getBoundingClientRect()
   return [r.x,r.y,r.right,r.bottom,r.height,document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.closest('[id]')?.id===b.id]
  }))
  assert.ok(boxes.length===5&&boxes.every(([x,y,r,b,h,hit])=>x>=0&&y>=0&&r<=width&&b<=height&&h>=44&&hit),JSON.stringify(boxes))
  if(process.env.NOVA_MIX_SHOTS)await page.screenshot({path:process.env.NOVA_MIX_SHOTS+'/'+width+'.png'})
  await page.tap('#resumeBtn')
  await page.waitForFunction(()=>__test.audio.mus.gain.value<.001&&__test.audio.sfx.gain.value>.99)
  const level=await page.evaluate(async()=>{
   const a=__test.audio
   const meter=a.ac.createAnalyser()
   a.sfx.connect(meter)
   a.warn(0)
   await new Promise(r=>setTimeout(r,110))
   const data=new Float32Array(meter.fftSize)
   meter.getFloatTimeDomainData(data)
   a.sfx.disconnect(meter)
   return Math.max(...data.map(Math.abs))
  })
  assert.ok(level>.001,level)
  await start()
  assert.deepEqual(await choice(),['false','true'])
  // 이미 폭탄 감쇠가 걸린 도중 효과음을 끄면 다음 광고나 재개로 감쇠를 넘기지 않는다.
  if(width===844){
   await page.tap('#holdMusic')
   await page.evaluate(()=>__test.audio.duck(.2,5))
   await page.waitForFunction(()=>__test.audio.duckG.gain.value<.25)
   await page.tap('#holdEffects')
   await page.waitForFunction(()=>__test.audio.duckG.gain.value>.99&&__test.audio._ducks.length===0,null,{timeout:1500})
   await page.tap('#holdEffects')
   await page.tap('#holdMusic')
  }
  await page.evaluate(()=>settings({muteAudio:true}))
  await page.tap('#holdMusic')
  await page.tap('#holdEffects')
  await page.waitForFunction(()=>__test.audio.master.gain.value<.001&&__test.audio.sfx.gain.value<.001)
  await page.evaluate(()=>settings({muteAudio:false}))
  await page.waitForFunction(()=>__test.audio.master.gain.value>.1&&__test.audio.mus.gain.value>.1)
  assert.deepEqual(await choice(),['true','false'])
  if(width===844){
   // 로컬 저장이 막힌 iframe에서 SDK 준비 전에 바꾼 음악 설정만 동기화한다.
   await page.goto(base+'?dev&denied&late')
   await page.waitForFunction(()=>!!window.readySDK)
   await page.tap('#playBtn')
   await page.tap('#pauseBtn')
   assert.deepEqual(await choice(),['true','true'])
   const slider=page.locator('#musicVolume')
   await slider.press('ArrowLeft')
   assert.equal(await slider.inputValue(),'65')
   await page.tap('#holdMusic')
   assert.equal(await slider.inputValue(),'0')
   await page.evaluate(()=>readySDK())
   await page.waitForFunction(()=>!!window.settings)
   assert.deepEqual(await choice(),['false','false'])
   await page.goto(base+'?dev&denied')
   await page.waitForFunction(()=>!!window.settings)
   assert.deepEqual(await choice(),['false','false'],'로컬 저장 차단 뒤 포털에서 두 설정 복원')
   await page.tap('#playBtn')
   await page.tap('#pauseBtn')
   await page.tap('#holdMusic')
   assert.equal(await slider.inputValue(),'65')
   await page.tap('#resumeBtn')
   await page.waitForFunction(()=>Math.abs(__test.audio.mus.gain.value-.85*.65)<.01,null,{timeout:3500})
  }
  assert.deepEqual(errors,[])
  console.log(width,height,'경고 채널 최대',level)
  await page.close()
 }
}finally{await browser.close()}

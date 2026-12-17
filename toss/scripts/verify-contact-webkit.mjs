// 35웨이브의 속력과 방어막 보스에서, 접촉 경고가 먼저 부딪힐 적을 가리키는지 확인한다.
import {webkit} from 'playwright'
import {readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'
const base='http://127.0.0.1:3030/slice/'
const root=new URL('../../slice/',import.meta.url)
// 시험 문서에서만 표적과 충돌 순서를 관찰한다. 접촉 판정과 적의 이동은 게임 루프가 담당한다.
const html=readFileSync(new URL('index.html',root),'utf8')
 .replace(' interceptSignal(contactSignal())',' const focus=contactSignal();window.target=focus?.tag;interceptSignal(focus)')
 .replace("if(Math.hypot(pdx,pdz)<f.r+.55){hurt", "if(Math.hypot(pdx,pdz)<f.r+.55){if(f.tag)window.strikes.push(f.tag);hurt")
 .replace("if(DEV)window.__test={", `if(DEV)window.formation=(mirror,early)=>{
  window.strikes=[]
  window.grip=amount=>amount*Math.min(VW,560)/(2*FW*1.18)
  window.downTarget=()=>kill(foes.find(f=>f.tag===window.target),false)
  const put=(type,x,eta,tag)=>{
   const f=spawnFoe(type,mirror*x,0)
   f.tag=tag
   if(early==='dash'&&type==='crab')f.vx=mirror*3.8
   f.m.position.z=PZ-(f.r+.55+eta*f.spd*(type==='crab'?.55:1))
  }
  put('crab',early==='dash'?-1.65:early?-.25:-1.46,.15,'port')
  put('drone',.64,.30,'starboard')
  put('drone',-.86,.59,'rear')
 }
 if(DEV)window.__test={`)
const browser=await webkit.launch()
try{
 const results=[]
 for(const [width,height] of [[568,320],[844,390],[390,844]]){
  const page=await browser.newPage({viewport:{width,height},isMobile:true,hasTouch:true})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.route('**/*',r=>{
   const url=new URL(r.request().url())
   if(!url.href.startsWith(base))return r.abort()
   const name=url.pathname.slice('/slice/'.length)
   if(!name)return r.fulfill({body:html,contentType:'text/html'})
   if(!/^[\w-]+\.[\w]+$/.test(name))return r.abort()
   return r.fulfill({path:fileURLToPath(new URL(name,root))})
  })
  await page.addInitScript(()=>{
   let seed=35
   Math.random=()=>((seed=seed*16807%2147483647)/2147483647)
   const raf=requestAnimationFrame
   window.requestAnimationFrame=fn=>{if(fn.name==='frame'){window.tick=fn;return 1}return raf(fn)}
   window.time=1000
   Object.defineProperty(performance,'now',{value:()=>window.time})
  })
  for(const early of [false,true,'dash','left','right','down'])for(const mirror of [1,-1]){
   await page.goto(base+'?dev')
   await page.waitForFunction(()=>!!window.tick&&!!window.__test)
   const state=await page.evaluate(([mirror,early])=>{
    document.querySelector('#playBtn').click()
    __test.setT(680)
    tick(window.time+=25)
    window.formation(mirror,early==='left'?false:early)
    tick(window.time+=25)
    return {wave:__slice.state.wave,boss:__test.boss()?.type,first:window.target}
   },[mirror,early])
   assert(state.wave===35&&state.boss==='aegis',JSON.stringify(state))
   if(early==='left'||early==='right'){
    const x=width*.5,y=height*.64
    const offset=await page.evaluate(dx=>{
     for(const event of ['pointerdown','pointermove','pointerup'])
      window.addEventListener(event,e=>{if(e.pointerType==='mouse')Object.defineProperty(e,'pointerType',{value:'touch'})},true)
     return grip(dx)
    },mirror*(early==='left'?-1.65:1.8))
    await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+offset,y);await page.mouse.up()
    await page.evaluate(()=>tick(window.time+=25))
   }else if(early==='down')await page.evaluate(()=>{downTarget();tick(window.time+=25)})
   if(process.env.NOVA_SHOTS&&mirror===1)await page.screenshot({path:process.env.NOVA_SHOTS+'/'+width+'-'+early+'.png'})
   const result=await page.evaluate(()=>{
    const trace=[]
    for(let k=0;k<42&&!strikes.length;k++){
     trace.push(window.target||'-')
     tick(window.time+=25)
    }
    return {trace,hit:strikes[0]}
   })
   results.push({width,mirror,early,...state,...result})
  }
  assert.deepEqual(errors,[])
  await page.close()
 }
 for(const r of results)console.log(r.width,r.mirror,r.early,r.first,r.hit,r.trace.length,r.trace.filter(t=>t!==r.hit).length)
 assert(results.every(r=>r.first===(!r.early||r.early==='left'?'starboard':'port')&&r.hit===([false,'right','down'].includes(r.early)?'starboard':'port')&&r.trace.every(t=>t===r.hit)))
}finally{await browser.close()}

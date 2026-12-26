// 35웨이브의 속력과 방어막 보스에서, 접촉 경고가 먼저 부딪힐 적을 가리키는지 확인한다.
import {webkit} from 'playwright'
import {readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'
import { watchErrors } from './page-errors.mjs'
const base='http://127.0.0.1:3030/slice/'
const root=new URL('../../slice/',import.meta.url)
// 시험 문서에서만 표적과 충돌 순서를 관찰한다. 접촉 판정과 적의 이동은 게임 루프가 담당한다.
const html=readFileSync(new URL('index.html',root),'utf8')
 .replace(' interceptSignal(contactSignal())',' const focus=contactSignal();window.target=focus?.tag;interceptSignal(focus)')
 .replace("if(Math.hypot(pdx,pdz)<f.r+.55){hurt", "if(Math.hypot(pdx,pdz)<f.r+.55){if(f.tag){window.strikes.push(f.tag);if(now>=S.invUntil)window.live.push(f.tag)}hurt")
 .replace("if(DEV)window.__test={", `if(DEV)window.formation=(mirror,early)=>{
  window.strikes=[];window.live=[]
  window.grip=amount=>amount*Math.min(VW,560)/(2*FW*1.18)
  window.downTarget=()=>kill(foes.find(f=>f.tag===window.target),false)
  const put=(type,x,eta,tag)=>{
   const f=spawnFoe(type,mirror*x,0)
   f.tag=tag
   if(early==='dash'&&type==='crab')f.vx=mirror*3.8
   f.m.position.z=PZ-(f.r+.55+eta*f.spd*(type==='crab'?.55:1))
  }
  if(early==='surge'){
   put('crab',1.18,.076,'guarded')
   put('drone',1.1,.42,'late')
   return
  }
  put('crab',early==='dash'?-1.65:early?-.25:-1.46,.15,'port')
  put('drone',.64,.30,'starboard')
  put('drone',-.86,.59,'rear')
 }
 if(DEV)window.charge=()=>{S.surge=100;window.restGuns=()=>{S.fireT=1.25}}
 if(DEV)window.__test={`)
const browser=await webkit.launch()
try{
 const results=[],pulse=[]
 const mixed=process.argv.includes('--mixed')
 for(const [width,height] of [[568,320],[844,390],[390,844]]){
  const page=await browser.newPage({viewport:{width,height},isMobile:true,hasTouch:true})
  const errors=[]
  watchErrors(page,errors)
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
    while(__test.intro().on)tick(window.time+=50) // 보스 이름이 뜨는 동안의 느린 구간을 지난다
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
  // 서지 보호가 남은 동안 닿는 적과, 끝난 뒤 실제 피해를 주는 적을 구분한다.
  for(const guns of [false,true])for(const ms of [16,25,50])for(const mirror of [1,-1]){
   await page.goto(base+'?dev')
   await page.waitForFunction(()=>!!window.tick&&!!window.__test)
   await page.evaluate(()=>{
    document.querySelector('#playBtn').click();__test.setT(680)
    tick(window.time+=25)
    // 보스 이름이 뜨는 동안에는 시간이 느리게 흐른다. 지나간 뒤에 서지를 켠다.
    while(__test.intro().on)tick(window.time+=50)
    charge()
   })
   await page.keyboard.press('Space')
   const key=mirror===1?'ArrowRight':'ArrowLeft'
   const start=await page.evaluate(([mirror,guns])=>{
    for(let i=0;i<45;i++){
     // 자동탄 넉백이 충돌 시각을 바꾸므로 사격 휴지 구간과 평상시를 각각 측정한다.
     if(!guns&&i===40)restGuns()
     tick(window.time+=50)
    }
    window.formation(mirror,'surge')
    return __test.surgeState().ms
   },[mirror,guns])
   assert.equal(start,150)
   await page.keyboard.down(key)
   await page.evaluate(ms=>{for(let i=0;i<Math.round(100/ms);i++)tick(window.time+=ms)},ms)
   await page.keyboard.up(key)
   await page.evaluate(ms=>tick(window.time+=ms),ms)
   if(!guns&&ms===25&&mirror===1&&process.env.NOVA_SHOTS)await page.screenshot({path:process.env.NOVA_SHOTS+'/'+width+'-surge.png'})
   const probe=await page.evaluate(([ms,mixed])=>{
    const trace=[],hp=__slice.state.hp
    while(trace.length<(mixed?60:Math.ceil(900/ms))&&!live.length){
     trace.push(window.target||'-')
     const step=mixed?[16,16,50,25,33,25,16,50][(trace.length+ms)%8]:ms
     tick(window.time+=step)
    }
    return {trace,strikes,live,damage:hp-__slice.state.hp}
   },[ms,mixed])
   pulse.push({...probe,guns})
   console.log('서지',guns,width,ms,mirror,probe.strikes.join(','),probe.live.join(','),probe.damage,probe.trace.join(','))
  }
  assert.deepEqual(errors,[])
  await page.close()
 }
 for(const r of results)console.log(r.width,r.mirror,r.early,r.first,r.hit,r.trace.length,r.trace.filter(t=>t!==r.hit).length)
 const repeats=pulse.filter(p=>p.guns&&p.trace.filter((t,i,a)=>i&&t!==a[i-1]).length>1)
 console.log('서지 뒤 표적 재전환',repeats.length)
 assert.equal(repeats.length,0)
 assert(pulse.filter(p=>p.guns).every(p=>p.damage>0&&p.live[0]===p.trace.at(-1)))
 assert(pulse.filter(p=>!p.guns).every(p=>p.strikes[0]==='guarded'&&p.live[0]==='late'&&p.damage>0&&p.trace.every(t=>t==='late')))
 assert(results.every(r=>r.first===(!r.early||r.early==='left'?'starboard':'port')&&r.hit===([false,'right','down'].includes(r.early)?'starboard':'port')&&r.trace.every(t=>t===r.hit)))
}finally{await browser.close()}

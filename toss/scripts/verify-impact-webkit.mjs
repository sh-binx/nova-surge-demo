// WebKit에서 같은 적탄을 기체 좌우와 중앙으로 통과시킨다. 위치는 시험 문서에서만 설정한다.
import { webkit } from 'playwright'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
const base='http://127.0.0.1:3030/slice/'
const root=new URL('../../slice/',import.meta.url)
const html=readFileSync(new URL('index.html',root),'utf8').replace('if(DEV)window.__test={',`
if(DEV)window.fireAt=(x,side,block)=>{
 tx=player.position.x=x
 S.invUntil=S.blinkUntil=S.freezeUntil=S.impactUntil=0
 S.barrier=block?1:0
 const hp=S.hp,grazes=S.grazes
 ebShot(x+side,PZ-.5,0,30)
 tick(window.time+=25)
 // 독립된 경고 레이어에서 밝은 타격면의 무게 중심을 기체 기준으로 읽는다.
 function read(){
  fctx.clearRect(0,0,VW,VH)
  battleFX()
  const p=toScr(x,0,PZ), r=VH*.09
  const d=fctx.getTransform().a
  const w=Math.ceil(3*r*d),a=Math.round(p.x*d-w/2),b=Math.round(p.y*d-w/2)
  const data=fctx.getImageData(a,b,w,w).data
  let n=0,l=0,t=0
  for(let j=0;j<w*w;j++){
   const i=4*j
   if(data[i]>238&&data[i+1]>210&&data[i+2]<225&&data[i+3]>145){
    n++;l+=a+j%w-p.x*d;t+=b+Math.floor(j/w)-p.y*d
   }
  }
  return {n,x:n?l/n/d/r:0,y:n?t/n/d/r:0}
 }
 const mark=read()
 const state={damage:hp-S.hp,graze:S.grazes-grazes,mark}
 S.t+=.35
 state.after=read().n
 return state
}
if(DEV)window.__test={`)
const browser=await webkit.launch()
try{
 let checked=0
 for(const [width,height] of [[568,320],[844,390],[1280,720]]){
  const page=await browser.newPage({viewport:{width,height},reducedMotion:width===568?'reduce':'no-preference'})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.route('**/*',r=>{
   const href=r.request().url()
   if(!href.startsWith(base))return r.abort()
   const name=new URL(href).pathname.slice('/slice/'.length)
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
  for(const x of [-8.5,0,8.5]){
   await page.goto(base+'?dev')
   await page.waitForFunction(()=>!!window.tick&&!!window.fireAt)
   await page.evaluate(()=>{document.querySelector('#playBtn').click();tick(window.time+=25)})
   for(const [offset,block] of [[-.4,false],[0,false],[.4,false],[1,false],[-.4,true]]){
    const s=await page.evaluate(args=>fireAt(...args),[x,offset,block])
    const hit=!block&&Math.abs(offset)<.6
    const label=JSON.stringify({width,x,offset,block,...s})
    assert.equal(s.damage>0,hit,label)
    assert.equal(s.graze,offset===1?1:0,label)
    assert.equal(s.after,0,label)
    if(hit){
     assert.ok(s.mark.n>=6,label)
     assert.ok(offset?Math.sign(offset)*s.mark.x>.55:s.mark.y<-.55&&Math.abs(s.mark.x)<.1,label)
    }else assert.equal(s.mark.n,0,label)
    checked++
   }
  }
  assert.deepEqual(errors,[])
  await page.close()
 }
 console.log('WebKit 피격 방향·스침·방어막',checked)
}finally{await browser.close()}

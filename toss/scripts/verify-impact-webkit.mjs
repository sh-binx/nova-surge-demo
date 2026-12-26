// WebKit에서 같은 적탄을 기체 좌우와 중앙으로 통과시킨다. 위치는 시험 문서에서만 설정한다.
import { webkit } from 'playwright'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import { watchErrors } from './page-errors.mjs'
const base='http://127.0.0.1:3030/slice/'
const root=new URL('../../slice/',import.meta.url)
const html=readFileSync(new URL('index.html',root),'utf8').replace('if(PF&&PF.haptic)', 'if(window.taps){taps.push(ms);return}if(PF&&PF.haptic)')
.replace('if(DEV)window.__test={',`
if(DEV)window.volley=(offsets,block)=>{
 const hp=S.hp, count=S.grazes
 S.barrier=block?1:0
 S.surge=S.freezeUntil=S.invUntil=S.impactUntil=S.blinkUntil=0
 S.fireT=1
 window.taps=[]
 const sounds=[]
 const original=AU.graze
 AU.graze=(x,side)=>sounds.push(side)
 NUM.length=0
 for(const x of offsets)ebShot(player.position.x+x,PZ-.5,0,30)
 tick(window.time+=25)
 AU.graze=original
 const pulse=window.taps
 delete window.taps
 return {pulse,sounds,gain:S.surge,damage:hp-S.hp,count:S.grazes-count,labels:NUM.filter(n=>n.txt===T('GRAZE')).length}
}
if(DEV)window.crossfire=type=>{
 const f=spawnFoe(type,0,-13)
 f.pt=.3
 f.phase=type==='elite'?'tele':'hover'
 f.teleT=.7
 f.dx=0
 if(type==='monarch')f.destination=warpPlan(-3,-13,0)
 const x=f.destination?.gap??f.dx
 tx=player.position.x=x
 S.invUntil=S.blinkUntil=S.freezeUntil=S.impactUntil=S.barrier=0
 const hp=S.hp
 ebShot(x,PZ-.5,0,30)
 tick(window.time+=25)
 const p=toScr(x,0,PZ)
 const cue=flightLabels.find(v=>Math.abs(v.x-p.x)<1)
 // 경고 패널의 아래쪽 테두리부터 피격 표식 끝(삼각형과 외곽선)까지.
 return {hit:hp-S.hp,impact:S.impactUntil>S.t,word:cue?.label,
   gap:cue?p.y-VH*.09-5-1.75-(cue.y+13+.5):null}
}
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
  watchErrors(page,errors)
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
  await page.goto(base+'?dev')
  await page.waitForFunction(()=>!!window.tick&&!!window.volley)
  await page.evaluate(()=>{document.querySelector('#playBtn').click();tick(window.time+=25)})
  for(const block of [false,true])for(const offsets of [[-.3,1],[1,-.3]]){
   const s=await page.evaluate(a=>volley(...a),[offsets,block])
   const label=JSON.stringify({width,block,offsets,...s})
   console.log(label)
   assert.equal(s.damage>0,!block,label)
   assert.equal(s.count,1,label)
   assert.ok(s.gain>=6,label)
   assert.deepEqual(s.pulse,[block?25:55],label)
   assert.equal(s.labels+s.sounds.length,0,label)
  }
  const clean=await page.evaluate(()=>volley([1.2,-.8],false))
  assert.equal(clean.count,2)
  assert.ok(clean.gain>=12)
  assert.equal(clean.labels,1)
  assert.deepEqual(clean.pulse,[10])
  assert.ok(clean.sounds.length===1&&clean.sounds[0]<0)
  for(const type of ['elite','monarch']){
   await page.goto(base+'?dev')
   await page.waitForFunction(()=>!!window.tick&&!!window.crossfire)
   await page.evaluate(()=>{document.querySelector('#playBtn').click();tick(window.time+=25)})
   await page.waitForTimeout(450)
   const cue=await page.evaluate(type=>{
    for(let i=0;i<130;i++)tick(window.time+=25)
    return crossfire(type)
   },type)
   if(process.env.NOVA_SHOTS)await page.screenshot({path:process.env.NOVA_SHOTS+'/'+type+'-'+width+'.png'})
   console.log(type,width,cue)
   assert.ok(cue.hit>0&&cue.impact&&cue.word&&cue.gap>=4)
  }
  assert.deepEqual(errors,[])
  await page.close()
 }
 console.log('WebKit 피격 방향·스침·방어막',checked)
}finally{await browser.close()}

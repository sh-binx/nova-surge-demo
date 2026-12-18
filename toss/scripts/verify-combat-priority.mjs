// 같은 사격과 위협을 음악 없이, 일반 전투, 보스 순으로 비교한다. 선택 인수는 WAV 경로 접두어다.
import { webkit } from 'playwright'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'

const base='http://127.0.0.1:3030/slice/'
const browser=await webkit.launch()
const page=await browser.newPage()
try{
 const errors=[]
 page.on('pageerror',e=>errors.push(e.message))
 await page.route('**/*',r=>{
   const url=new URL(r.request().url())
   if(!url.href.startsWith(base))return r.abort()
   const name=url.pathname.slice('/slice/'.length)||'index.html'
   if(!/^[\w-]+\.\w+$/.test(name))return r.abort()
   const path=fileURLToPath(new URL('../../slice/'+name,import.meta.url))
   return r.fulfill({path,...name.endsWith('.html')?{contentType:'text/html'}:{}})
 })
 await page.addInitScript(()=>{
   const raf=requestAnimationFrame
   window.requestAnimationFrame=fn=>fn.name==='frame'?1:raf(fn)
 })
 await page.goto(base+'?dev')
 await page.click('#playBtn')
 await page.waitForFunction(()=>__test.auState().smp&&__test.auState().bgm.includes('boss'))
 await page.waitForFunction(()=>__test.auState().bgm.includes('play'))
 function balance(mix,time){
   const start=44+4*Math.round(44100*time)
   let left=0,right=0
   for(let n=start;n<start+4*5512;n+=4){
     left+=mix.readInt16LE(n)**2
     right+=mix.readInt16LE(n+2)**2
   }
   assert(left>0&&right>0)
   return 10*Math.log10(right/left)
 }
 async function render(spec){
   const out=await page.evaluate(async s=>({stats:await __test.auRender(s),wav:window.__wav}),{...spec,wav:true})
   assert.equal(out.stats.clip,0)
   return Buffer.from(out.wav,'base64')
 }
 for(const reward of ['evolve','lvl','surge','bomb']){
   const spec={secs:1,sfx:[[reward,.12]]}
   const ref=await render(spec),fresh=await render({...spec,freshRun:true})
   assert(ref.subarray(44).some(v=>v!==0))
   assert(ref.equals(fresh),reward+' 새 판에서 소리 변경')
 }
 for(const reward of ['pick','crate','evolve','surge','lvl','bomb']){
  for(const cue of ['warn','_sweep','leak','hurt']){
   const sfx=[],events=[]
   for(const delta of [-.12,-.04,0,.04,.12])for(const dir of [-1,1]){
    const t=.4+1.15*events.length
    events.push([t,dir])
    sfx.push(['shot',t-.04,0],['hit',t-.025,0,true],[reward,t+delta],[cue,t,cue==='_sweep'?dir:dir*6,dir*.6])
   }
   const spec={secs:12,bgm:{k:'boss'},sfx:sfx.sort((a,b)=>a[1]-b[1]),wav:true}
   const b=await render({...spec,freshRun:true})
   const db=events.map(([t,d])=>balance(b,t)*d)
   console.log(reward,cue,Math.min(...db).toFixed(2))
   assert(Math.min(...db)>2,reward+' '+cue+' 방향 '+db)
  }
 }
 assert.deepEqual(errors,[])
}finally{await browser.close()}

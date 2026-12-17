// WebKit 오디오 그래프를 보스 음악·전투·단독 신호·혼합으로 나누어 비교한다.
// node toss/scripts/qa-cues.mjs [출력 경로 접두어]  (지정한 경우에만 WAV를 쓴다)
import { webkit } from 'playwright'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'

const base='http://127.0.0.1:3030/slice/'
const browser=await webkit.launch()
const stage=process.argv[2]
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
 const cues=['warn','tele','graze','hurt','boss','bossP2'].map((n,i)=>[n,1+2*i,-6,-.6])
 const shots=[]
 for(let i=0;i<125;i++)shots.push(['shot',.2+i*.11,0],['hit',.22+i*.11,-4,true])
 const fs=await import('node:fs/promises')
 for(const [name,bgm,sfx] of [['music',true,[]],['cues',false,cues],['mixed',true,[...shots,...cues]],['fight',true,shots]]){
    const r=await page.evaluate(spec=>__test.auRender(spec),{secs:14,bgm:bgm?{k:'boss'}:null,sfx,wav:true})
    console.log(name,JSON.stringify(r).slice(0,105))
    assert.equal(r.clip,0)
    const bytes=await page.evaluate(()=>window.__wav)
    assert(r.peakDb > -30 && r.peakDb < -1)
    if(stage)await fs.writeFile(stage+'-'+name+'.wav',Buffer.from(bytes,'base64'))
 }
 if(process.argv.includes('--passes')){
   // 같은 위치와 시각에서 좌우가 바뀌는 스침. 연사 속도와 명중음 높이를 같은 난수열로 고정한다.
   const events=Array.from({length:18},(_,i)=>['graze',.7+i*.67,[-6,0,6][Math.floor(i/2)%3],i%2?1:-1])
   const spray=[]
   for(let i=0;i<160;i++)spray.push(['shot',.22+i*.08,0],['hit',.247+i*.08,0,true])
   const dense=Array.from({length:130},(_,i)=>['graze',.4+i*.096,0,i%2?1:-1])
   for(const [name,extra] of [['control',[]],['pass',events],['dense',dense]]){
     const result=await page.evaluate(async spec=>{
       const random=Math.random
       let seed=2057
       try{
         Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
         const r=await __test.auRender(spec)
         return {clip:r.clip,rms:r.rmsDb,peak:r.peakDb}
       }finally{Math.random=random}
     },{secs:14,bgm:{k:'boss'},sfx:[...spray,...extra],wav:true})
     console.log(name,result)
     assert.equal(result.clip,0)
     if(stage)await fs.writeFile(stage+'-'+name+'.wav',Buffer.from(await page.evaluate(()=>window.__wav),'base64'))
   }
 }
 if(process.argv.includes('--defense')){
   // 같은 공격 열과 음악 위에 좌우를 바꾼다. 이전 이벤트와 겹치는 네 번째 돌파도 포함한다.
   const times=[1,4,7,10]
   const matches=[]
   for(const dir of [-1,1]){
     const sequence=times.flatMap((t,i)=>[['_sweep',t,dir],['leak',t+(i===3?.24:1.1),-dir*7]])
     const levels=await page.evaluate(async({times,dir,spec})=>{
       const random=Math.random
       let seed=2065
       try{
         Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
         const result=await __test.auRender(spec)
         const pcm=new DataView(Uint8Array.from(atob(window.__wav),c=>c.charCodeAt(0)).buffer)
         const pan=t=>{
           const sum=[0,0],start=Math.floor(t*44100)
           for(let i=start;i<start+3969;i++)for(let c=0;c<2;c++)sum[c]+=pcm.getInt16(44+4*i+c*2,true)**2
           return 10*Math.log10(sum[1]/sum[0])
         }
         return {clip:result.clip,peak:result.peakDb,charge:times.map(t=>pan(t)*dir),
           leak:times.map((t,i)=>-dir*pan(t+(i===3?.24:1.1)))}
       }finally{Math.random=random}
     },{times,dir,spec:{secs:14,bgm:{k:'boss'},sfx:[...shots,...sequence],wav:true}})
     console.log('방어선',dir,JSON.stringify(levels))
     if(stage)await fs.writeFile(stage+'-defense'+dir+'.wav',Buffer.from(await page.evaluate(()=>window.__wav),'base64'))
     matches.push(levels)
   }
   for(const row of matches){
     assert(row.clip===0&&row.peak< -1)
     assert(row.charge.every(d=>d>2)&&row.leak.every(d=>d>2),'음악·연사 중 진입 방향')
   }
 }
 for(const x of [-6,0,6]){
   const levels=await page.evaluate(async x=>{
     const rendered=await __test.auRender({secs:2,sfx:[['warn',.1,x],['tele',1.1,x]],wav:true})
     const bytes=atob(window.__wav)
     const pcm=i=>(bytes.charCodeAt(i)|(bytes.charCodeAt(i+1)<<8))<<16>>16
     const db=[0,1].map(second=>{
       let l=0,r=0
       for(let i=44+second*44100*4;i<44+(second+1)*44100*4;i+=4){
         l+=pcm(i)**2;r+=pcm(i+2)**2
       }
       return 10*Math.log10(r/l)
     })
     return {db,clip:rendered.clip}
   },x)
   assert.equal(levels.clip,0)
   for(const d of levels.db)assert(x?Math.sign(x)*d>4:Math.abs(d)<.01,JSON.stringify({x,d}))
 }
 assert.deepEqual(errors,[])
}finally{await browser.close()}

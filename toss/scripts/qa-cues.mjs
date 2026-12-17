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

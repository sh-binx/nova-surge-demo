// 보스전 최종 출력에서 방어·방패 소진과 겹친 첫 경고 및 두 번째 박자의 좌우를 확인한다.
import { webkit } from 'playwright'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'

const base='http://127.0.0.1:3030/slice/'
const browser=await webkit.launch()
// --laser로 같은 조건에서 연속 주포가 경고와 방어음을 덮는지 확인한다.
const laser=process.argv.includes('--laser')
const stage=process.argv.slice(2).find(arg=>arg!=='--laser')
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
 const fs=await import('node:fs/promises')
 // 같은 음악·사격, 첫 100ms. 경고 쪽 채널이 반대편보다 얼마나 큰지 잰다.
 const tests=[]
 for(const kind of ['warn','_sweep'])for(const action of ['block','shieldDown'])
   for(const sign of [-1,1])tests.push({kind,action,sign,at:.55+tests.length*1.05})
 const bed=[],warnings=[],blocks=[]
 for(const {kind,action,sign,at} of tests){
   warnings.push([kind,at,sign*(kind==='warn'?6:1)])
   blocks.push([action,at])
   for(let i=-2;i<=5;i++)bed.push(['shot',at+i*.118,0],['hit',at+i*.118+.053,-sign*4,false])
 }
 async function render(label,events){
   const result=await page.evaluate(spec=>__test.auRender(spec),{
     secs:9,bgm:{k:'boss'},sfx:events.sort((a,b)=>a[1]-b[1]),wav:true,
     laser:laser?[.08,8.94]:undefined
   })
   assert.equal(result.clip,0,label)
   const wav=Buffer.from(await page.evaluate(()=>window.__wav),'base64')
   if(stage)await fs.writeFile(stage+'-'+label+'.wav',wav)
   return wav
 }
 const straight=await render('warning',[...bed,...warnings])
 const combat=await render('combat',[...bed,...blocks,...warnings])
 const reverse=await render('reverse',[...bed,...warnings,...blocks])
 // 부동소수점 합산 순서가 다를 때 PCM 16비트 양자화 마지막 한 단계까지 허용한다.
 assert.equal(reverse.length,combat.length)
 let maxDiff=0
 for(let i=44;i<combat.length;i+=2)maxDiff=Math.max(maxDiff,Math.abs(combat.readInt16LE(i)-reverse.readInt16LE(i)))
 assert.ok(maxDiff<=1,'같은 프레임의 처리 순서에 따른 차이 '+maxDiff)
 const guard=await render('guard',[...bed,...blocks])
 function level(wave,at,ch,ref){
   let energy=0
   const start=Math.round(44100*(at+.008))
   for(let j=start;j<start+4410;j++){
     const k=44+j*4+ch*2
     const s=wave.readInt16LE(k)-(ref?ref.readInt16LE(k):0)
     energy+=s*s
   }
   return 10*Math.log10(energy/4410/32768**2+1e-14)
 }
 const balance=(wav,t,side)=>side*(level(wav,t,1)-level(wav,t,0))
 for(const {kind,action,sign,at} of tests){
   const onset=balance(combat,at,sign),next=balance(combat,at+(kind==='warn'?.28:.24),sign)
   const channel=sign>0?1:0
   const delta=level(combat,at,channel,guard)-level(guard,at,channel)
   const impact=level(combat,at,channel,straight)-level(straight,at,channel)
   const label=kind+' '+action+' '+sign
   assert.ok(onset>=3&&next>=2.5,label+' 경고 방향 '+onset+' / '+next)
   assert.ok(delta> -1 && impact> -8,label+' 경고 또는 방어 성분 부족 '+delta+' / '+impact)
   console.log(kind,action,sign,...[balance(straight,at,sign),onset,next,delta,impact].map(n=>n.toFixed(2)))
 }
 assert.deepEqual(errors,[])
}finally{await browser.close()}

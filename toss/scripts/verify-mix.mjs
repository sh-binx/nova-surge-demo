// 같은 사격과 위협을 음악 없이, 일반 전투, 보스 순으로 비교한다. 선택 인수는 WAV 경로 접두어다.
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
 await page.waitForFunction(()=>__test.auState().bgm.includes('play'))
 const fs=await import('node:fs/promises')
 const bed=[]
 for(let i=0;i<94;i++){
   const t=.31+i*.117
   bed.push(['shot',t,0],['hit',t+.06,Math.sin(t)*3,false])
   if(i%5===2)bed.push(['kill',t+.09,i%14,2],['pop',t+.12,3,1])
   if(i%7===0)bed.push(['eshot',t+.1,-4])
 }
 const pickups=[['crit',1.23],['coin',1.74],['_streak',2.25,1,-3],['crit',3.05],
   ['_streak',4.6,2,3],['ready',6.1],['surge',6.9],['heart',9.5],['heart',10.55]]
 for(let i=0;i<23;i++)pickups.push(['xp',.82+i*.088,i])
 const cues=[['warn',3.5,6],['graze',5.4,0,-1],['_sweep',8,-1],['leak',9.08,6],['hurt',10.2,1,-.6]]
 async function render(name,track,sfx){
   const {result,draws}=await page.evaluate(async spec=>{
     let draws=0
     const random=Math.random
     try{
       Math.random=()=>{draws++;return random()}
       const result=await __test.auRender(spec)
       return {result,draws}
     }finally{Math.random=random}
   },{secs:12,bgm:track?{k:track}:null,sfx:[...sfx].sort((a,b)=>a[1]-b[1]),wav:true})
   assert.equal(draws,0,'전투용 난수 호출 '+name)
   assert.equal(result.clip,0,name)
   assert(result.peakDb<-.5&&result.peakDb> -38,name)
   console.log(name,result.peakDb,result.rmsDb)
   const data=Buffer.from(await page.evaluate(()=>window.__wav),'base64')
   if(stage)await fs.writeFile(stage+'-'+name+'.wav',data)
   return data
 }
 for(const track of [null,'play','boss']){
   const key=track||'dry'
   if(track)await render(key+'-music',track,[])
   await render(key+'-bed',track,[...bed,...pickups])
   const mix=await render(key,track,[...bed,...pickups,...cues])
   // 첫 125ms에서 치우친 방향을 확인한다. 스침은 경고보다 작은 근접 신호다.
   for(const [i,[cue,time]] of cues.entries()){
     const db=[1,-1,-1,1,-1][i]*balance(mix,time)
     assert(db>(cue==='graze'?1:2),key+' '+cue+' 방향 차이 '+db)
   }
 }
 // 같은 음원과 같은 반주에서 스친 방향만 반전한다. 화면 반대쪽으로 스쳐도 방향은 유지돼야 한다.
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
 const passes=[]
 for(const x of [-6,0,6])for(let variant=0;variant<3;variant++)passes.push([1+1.12*passes.length,x])
 const weak=[]
 for(const side of [-1,1]){
   const pass=await render('pass-'+(side<0?'left':'right'),'boss',
     [...bed,...passes.map(([t,x])=>['graze',t,x,side])])
   for(const [time,x] of passes){
     const diff=balance(pass,time)*side
     console.log('스침',x,side,time.toFixed(2),diff.toFixed(2))
     if(diff<=1)weak.push([time,x,side,diff])
   }
 }
 assert.deepEqual(weak,[],'보스 음악 위 스침 방향과 1dB 차이')
 // 기체가 양 끝에 있어도 동체 중앙의 피격은 정중앙, 살짝 빗맞은 탄은 맞은 쪽에서 들려야 한다.
 const strikes=[]
 for(const x of [-6,0,6])for(const side of [-.55,-.08,0,.08,.55])
   strikes.push(['hurt',.4+.76*strikes.length,x,side])
 const failures=[]
 for(const track of [null,'boss']){
   const mix=await render('contacts-'+(track||'dry'),track,track?[...bed,...strikes]:strikes)
   for(const [,time,x,side] of strikes){
     const diff=balance(mix,time)
     if(side===0){
       if(!track&&Math.abs(diff)>.1)failures.push([track,x,side,diff])
     }else if(diff*Math.sign(side)<(track ? .4 : 1))failures.push([track,x,side,diff])
   }
 }
 assert.deepEqual(failures,[])
 await render('detail',null,[...pickups,...cues])
 assert.deepEqual(errors,[])
}finally{await browser.close()}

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
 // 실제 설정 버튼으로 효과음만 껐을 때 무음 이벤트가 음악을 눌러서는 안 된다.
 const effects=()=>page.evaluate(()=>document.querySelector('#holdEffects').click())
 const cues=[['bomb',.12],['evolve',.43],['bossDown',.65]]
 await effects()
 for(const k of ['play','boss']){
   const music={secs:2,bgm:{k}}
   const plain=await render(music),muted=await render({...music,sfx:cues})
   assert(plain.subarray(44).some(v=>v!==0),'음악 출력 없음')
   let changed=0,minimum=0
   for(let i=44;i+8820<=plain.length;i+=8820){
     let a=0,b=0
     for(let j=i;j<i+8820;j+=2){
       const x=plain.readInt16LE(j),y=muted.readInt16LE(j)
       if(x!==y)changed++
       a+=x*x
       b+=y*y
     }
     if(a)minimum=Math.min(minimum,10*Math.log10(b/a))
   }
   console.log(k,'효과음 해제 시 변경 표본',changed,'최대 감쇠 dB',minimum.toFixed(2))
   assert.equal(changed,0,k+' 무음 효과음에 의한 배경음 변동')
 }
 await effects()
 for(const reward of ['evolve','lvl','surge','bomb']){
   const spec={secs:1,sfx:[[reward,.12]]}
   const ref=await render(spec),fresh=await render({...spec,freshRun:true})
   assert(ref.subarray(44).some(v=>v!==0))
   assert(ref.equals(fresh),reward+' 새 판에서 소리 변경')
 }
 // 44.1kHz 출력에 500Hz 4차 고역 통과 후 A 가중. 각 행은 b0,b1,b2,a1,a2다.
 // scipy.signal.butter(4,500,'high',fs=44100), A 가중의 쌍선형 변환을 2차 절로 나눴다.
 const filters=[
  [.911102468414,-1.822204936827,.911102468414,-1.871836089605,.876595790216],
  [1,-2,1,-1.942029293992,.946967481725],
  [.255743541035,.511487082070,.255743541035,-.140553790022,.004938841972],
  [1,-2.000236982717,1.000237010802,-1.884889716296,.886410708224],
  [1,-1.999763017283,.999763045359,-1.994138596266,.994147185279]
 ]
 function filter(samples){
  for(const [a,b,c,d,e] of filters){
   let x=0,y=0
   for(let i=0;i<samples.length;i++){
    const input=samples[i],out=a*input+x
    x=b*input-d*out+y
    y=c*input-e*out
    samples[i]=out
   }
  }
  return samples
 }
 function mono(wav){
  assert.equal(wav.readUInt32LE(24),44100)
  assert.equal(wav.readUInt16LE(22),2)
  assert.equal(wav.readUInt16LE(34),16)
  const samples=new Float64Array((wav.length-44)/4)
  for(let i=0;i<samples.length;i++)samples[i]=(wav.readInt16LE(44+i*4)+wav.readInt16LE(46+i*4))/65536
  return filter(samples)
 }
 // 단독 경고의 실제 파형과 혼합 후 파형의 정규화 내적이다. 청취자의 정답률로 해석하지 않는다.
 function similarity(a,b,time){
  const start=Math.round(time*44100)
  let dot=0,aa=0,bb=0
  for(let i=start;i<start+5512;i++){dot+=a[i]*b[i];aa+=a[i]**2;bb+=b[i]**2}
  return aa*bb>0?dot/Math.sqrt(aa*bb):0
 }
 const testTone=hz=>filter(Float64Array.from({length:44100},(_,i)=>Math.sin(i*hz*2*Math.PI/44100)))
 const low=testTone(100),high=testTone(1200)
 const energy=x=>x.reduce((n,s)=>n+s*s,0)
 assert(10*Math.log10(energy(high)/energy(low))>45)
 assert(similarity(high,high,.2)>.99&&Math.abs(similarity(high,low,.2))<.01)
 const isolated=new Map()
 let weakest=1,baseline=0,windows=0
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
   if(!isolated.has(cue)){
    const solo=await render({secs:12,sfx:spec.sfx.filter(e=>e[0]===cue)})
    isolated.set(cue,mono(solo))
   }
   const combined=mono(b)
   const without=mono(await render({...spec,sfx:spec.sfx.filter(e=>e[0]!==cue),freshRun:true}))
   for(const [t] of events){
    const score=similarity(combined,isolated.get(cue),t)
    assert(score>.5,reward+' '+cue+' 모노 경고 파형이 약해짐 '+score)
    const control=Math.abs(similarity(without,isolated.get(cue),t))
    assert(control<.25,reward+' '+cue+' 경고 없는 대조군과 구별 불가 '+control)
    baseline=Math.max(baseline,control)
    weakest=Math.min(weakest,score)
    windows++
   }
   const db=events.map(([t,d])=>balance(b,t)*d)
   console.log(reward,cue,Math.min(...db).toFixed(2))
   assert(Math.min(...db)>2,reward+' '+cue+' 방향 '+db)
  }
 }
 assert.equal(windows,240)
 console.log('모노 경고 파형 비교',windows,'최솟값',weakest.toFixed(3),'대조군 최대',baseline.toFixed(3))
 assert.deepEqual(errors,[])
}finally{await browser.close()}

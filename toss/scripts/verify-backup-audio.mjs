// WebKit의 동일 오디오 그래프에서 WAV 도착 전후의 첫 전투를 비교한다.
import {webkit} from 'playwright'
import {fileURLToPath} from 'node:url'
import {writeFile} from 'node:fs/promises'
import assert from 'node:assert/strict'

const base='http://127.0.0.1:3030/slice/'
const browser=await webkit.launch()
const events=[['shot',.12,-4],['hit',.5,4,false],['eshot',.9,-4],['graze',1.3,0,1],
 ['graze',1.7,0,-1],['graze',2.1,0,1],['hit',2.5,-4,true]]
const errors=[],reference=[]
try {
 for(const missing of [false,true]){
  const page=await browser.newPage()
  page.on('pageerror',e=>errors.push(e.message))
  let requests=0
  await page.route('**/*',r=>{
   const url=new URL(r.request().url())
   if(!url.href.startsWith(base))return r.abort()
   const name=url.pathname.slice('/slice/'.length)||'index.html'
   if(!/^[\w-]+\.\w+$/.test(name))return r.abort()
   if(name==='sfx.mp3'){
    requests++
    if(missing)return r.abort()
   }
   const path=fileURLToPath(new URL('../../slice/'+name,import.meta.url))
   return r.fulfill({path,...name.endsWith('.html')?{contentType:'text/html'}:{}})
  })
  await page.addInitScript(()=>{
   const raf=requestAnimationFrame
   window.requestAnimationFrame=fn=>fn.name==='frame'?1:raf(fn)
  })
  await page.goto(base+'?dev')
  await page.click('#playBtn')
  await page.waitForFunction(()=>__test.auState().bgm.includes('boss'))
  if(!missing)await page.waitForFunction(()=>__test.auState().smp)
  assert(requests>0)
  assert.equal(await page.evaluate(()=>__test.auState().smp),!missing)
  // 샘플 도착 전에도 중앙 방어음을 경고에서 분리한다. 다음 방어까지 감쇠가 남으면 안 된다.
  const guard=await page.evaluate(async()=>{
   const play=sfx=>__test.auRender({secs:1.5,sfx,wav:true})
   const block=await play([['block',1]])
   const baseline=window.__wav
   const mix=await play([['warn',.12,-6],['block',.12],['block',1]])
   return {block,mix,baseline,warning:window.__wav}
  })
  assert.ok(guard.block.peakDb>-42 && guard.block.clip===0 && guard.mix.clip===0)
  const a=Buffer.from(guard.baseline,'base64'),b=Buffer.from(guard.warning,'base64')
  const energy=data=>{
   let v=0
   for(let i=44+44100*4;i<data.length;i+=2)v+=data.readInt16LE(i)**2
   return v
  }
  const recovery=10*Math.log10(energy(b)/energy(a))
  console.log('방어음 복귀 dB',missing?'대체음':'원음',recovery)
  assert.ok(Math.abs(recovery)<1,'다음 방어음 감쇠 잔류')
  const combat=[]
  for(let i=0;i<42;i++){
   const t=.1+i*.09
   combat.push(['shot',t,0],['hit',t+.03,3,true])
   if(i%3===0)combat.push(['eshot',t,-4],['graze',t+.06,0,i%2?1:-1])
  }
  for(const [label,sfx] of [['solo',events],['boss',combat]]){
   const key=(missing?'backup':'sample')+'-'+label
   const result=await page.evaluate(async spec=>{
    const prev=Math.random
    let draws=0
    Math.random=()=>{draws++;return prev()}
    try{
     const {clip,peakDb,rmsDb}=await __test.auRender(spec)
     return {clip,peakDb,rmsDb,draws}
    }finally{Math.random=prev}
   },{secs:4,bgm:label==='boss'?{k:'boss'}:null,sfx,wav:true})
   assert.equal(result.draws,0)
   assert.equal(result.clip,0)
   const wav=Buffer.from(await page.evaluate(()=>window.__wav),'base64')
   if(process.argv[2])await writeFile(process.argv[2]+'-'+key+'.wav',wav)
   console.log(key,result)
   if(label==='solo')for(const [index,[cue,at,x,side]] of events.entries()){
    let l=0,r=0,late=0
    for(let i=0;i<5512;i++){
     const off=44+4*(Math.round(44100*at)+i)
     const a=wav.readInt16LE(off)**2,b=wav.readInt16LE(off+2)**2
     l+=a;r+=b
     if(i>=1323)late+=a+b
    }
    const db=v=>+(10*Math.log10(v)).toFixed(1)
    const pan=db(r/l)*Math.sign(x||side)
    const level=db((l+r)/11024/32768**2),tail=db(late/(l+r))
    console.log(cue,{pan,level,tail})
    assert(pan>2)
    if(!missing)reference.push({level,tail})
    else{
     assert(Math.abs(reference[index].level-level)<3,cue+' 음량 차이')
     assert(Math.abs(reference[index].tail-tail)<5,cue+' 첫 30ms 이후 에너지 차이')
    }
   }
  }
  await page.close()
 }
 assert.deepEqual(errors,[])
}finally{await browser.close()}

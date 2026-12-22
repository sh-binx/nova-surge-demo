// WebKit에서 진화 직후 서지로 시간이 느려진 실제 공격의 안내와 판정 시점을 비교한다.
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { webkit } from 'playwright'
import { writeFile } from 'node:fs/promises'
const browser=await webkit.launch()
const base='http://127.0.0.1:3030/slice/'
const results=[]
try {
 for(const [kind,phase] of [['warden','charge'],['elite','tele']]){
  const page=await browser.newPage({viewport:{width:568,height:320},isMobile:true,hasTouch:true})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.route('**/*',r=>{
   const url=new URL(r.request().url())
   const name=url.pathname.slice('/slice/'.length)||'index.html'
   if(!url.href.startsWith(base)||!/^[-\w]+\.\w+$/.test(name))return r.abort()
   return r.fulfill({path:fileURLToPath(new URL('../../slice/'+name,import.meta.url))})
  })
  await page.addInitScript(()=>{
   const raf=requestAnimationFrame
   window.requestAnimationFrame=f=>{if(f.name==='frame'){window.tick=f;return 1}return raf(f)}
   window.time=1000
   Object.defineProperty(performance,'now',{value:()=>window.time})
   let seed=104
   Math.random=()=>((seed=seed*16807%2147483647)/2147483647)
   const fill=CanvasRenderingContext2D.prototype.fillText
   window.labels=[]
   CanvasRenderingContext2D.prototype.fillText=function(text,...args){
    if(/Dive|Dodge|beam|VULCAN/.test(text))labels.push([text,Math.round(this.getTransform().f)])
    return fill.call(this,text,...args)
   }
  })
  await page.goto(base+'?dev')
  await page.click('#playBtn')
  await page.waitForFunction(()=>__test.auState().smp&&__test.auState().bgm.includes('boss'))
  if(kind==='warden'&&process.env.NOVA_MIX){
   for(const event of ['_sweep','warn']){
    for(const mode of ['mix','reward','warning','music']){
     const sfx=[]
     if(['mix','reward'].includes(mode))sfx.push(['evolve',.45])
     if(['mix','warning'].includes(mode))sfx.push([event,.45,event==='warn'?0:-1])
     const spec={secs:2,bgm:{k:'boss'},sfx,wav:true}
     const data=await page.evaluate(async s=>({stats:await __test.auRender(s),wav:window.__wav}),spec)
     assert.equal(data.stats.clip,0)
     await writeFile(process.env.NOVA_MIX+'-'+event+'-'+mode+'.wav',Buffer.from(data.wav,'base64'))
    }
   }
  }
  const start=await page.evaluate(([kind,phase])=>{
   const t=__test
   t.spawnAt(kind,0,-12)
   for(let i=0;i<240&&t.boss()?.phase!==phase;i++)tick(time+=25)
   t.setWeapon('pulse',6);t.setWeapon('rapid',3);t.evoCheck();t.setSurge(100)
   return [t.boss()?.phase,t.b3().evo]
  },[kind,phase])
  assert.equal(start[0],phase)
  assert(start[1].includes('vulcan'))
  await page.keyboard.press('Space')
  const result=await page.evaluate(phase=>{
   __test.bossHp(50) // 예고가 끝까지 이어지도록 강한 화력에도 버티게 한다
   labels.length=0
   tick(time+=25)
   const t=time,cue=labels.find(([text])=>/Dodge|Dive|beam/.test(text))?.[0],ms=__test.surgeState().ms
   for(let k=0;k<12;k++)tick(time+=25)
   const both=labels.slice(-2)
   while(__test.boss()?.phase===phase&&time-t<5000)tick(time+=25)
   return {cue,both,ms,actual:(time-t)/1000,attack:__test.boss()?.phase}
  },phase)
  console.log(kind,result)
  results.push(result)
  assert.deepEqual(errors,[])
  await page.close()
 }
}finally{await browser.close()}
for(const [i,{cue,both,ms,actual,attack}] of results.entries()){
 assert(ms>0)
 const warning=both.find(([text])=>/Dodge|Dive|beam/.test(text))
 const reward=both.find(([text])=>text.includes('VULCAN'))
 assert(warning&&reward&&warning[1]-reward[1]>=48)
 assert.equal(attack,i?'dash':'beam')
 assert(Math.abs(actual-Number(cue.split(' ').at(-1)))<=.125)
}

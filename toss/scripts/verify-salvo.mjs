import { webkit } from 'playwright'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'

const base='http://127.0.0.1:3030/slice/'
const browser=await webkit.launch()
const previous=process.argv[2]
// 서로 떨어진 드론 세 대는 주포가 닿지 않는다. 첫 일제사격의 실제 격추를 센다.
async function check(width,height,ms,seed){
  const page=await browser.newPage({viewport:{width,height},isMobile:true,hasTouch:true,reducedMotion:width===568?'reduce':'no-preference'})
  try{
    const errors=[]
    page.on('pageerror',error=>errors.push(error.message))
    await page.route('**/*',r=>{
      const url=new URL(r.request().url())
      if(!url.href.startsWith(base))return r.abort()
      const name=url.pathname.slice('/slice/'.length)||'index.html'
      if(!/^[\w-]+\.\w+$/.test(name))return r.abort()
      const path=previous&&name==='index.html'?previous:fileURLToPath(new URL('../../slice/'+name,import.meta.url))
      return r.fulfill({path, ...name.endsWith('.html')?{contentType:'text/html'}:{}})
    })
    await page.addInitScript(()=>{
      const raf=requestAnimationFrame
      window.requestAnimationFrame=fn=>{
        if(fn.name==='frame'){window.tick=fn;return 1}
        return raf(fn)
      }
      window.time=1000
      Object.defineProperty(performance,'now',{value:()=>window.time})
      let state=2044
      window.seedRun=n=>state=n
      Math.random=()=>((state=state*16807%2147483647)/2147483647)
    })
    await page.goto(base+'?dev')
    await page.waitForFunction(()=>!!window.__test&&!!window.tick)
    const initial=await page.evaluate(([ms,seed])=>{
      window.seedRun(seed)
      window.__norender=1
      document.getElementById('playBtn').click()
      const t=__test
      t.setT(365)
      window.tick(window.time+=ms)
      t.setWeapon('homing',3)
      window.prefix=t.foeHp().length
      window.seedRun(seed)
      for(const x of [-5.7,-2.9,5])t.spawnAt('drone',x,-7)
      return {wave:__slice.state.wave,foes:t.foeHp().slice(window.prefix)}
    },[ms,seed])
    const shots=process.env.NOVA_SHOTS
    const end=await page.evaluate(ms=>{
      for(let i=0;i<Math.floor(300/ms);i++)window.tick(window.time+=ms)
      window.__norender=0
      window.tick(window.time+=ms)
      return __slice.state.t
    },ms)
    if(shots)await page.screenshot({path:shots+'/'+width+'-salvo-'+seed+'.png'})
    const result=await page.evaluate(ms=>{
      window.__norender=1
      for(let i=0;i<Math.floor(390/ms);i++)window.tick(window.time+=ms)
      return {kills:__slice.state.kills,foes:__test.foeHp().slice(window.prefix)}
    },ms)
    console.log(width,ms,end,initial,result)
    assert.deepEqual(errors,[])
    assert.equal(initial.wave,19)
    assert.equal(initial.foes.filter(f=>f.t==='drone').length,3)
    const normal=seed===2044?3:0
    assert.equal(initial.foes.filter(f=>!f.vet).length,normal)
    if(previous){
      assert.equal(result.kills,0)
    }else{
      assert.equal(result.foes.length,3-normal)
      assert.equal(result.kills,normal)
      assert(result.foes.every(f=>f.vet&&f.hp===10))
    }
  }finally{await page.close()}
}
try{
 for(const args of [[568,320,50],[844,390,25],[390,844,17]])for(const seed of [2172,2044])await check(...args,seed)
}finally{await browser.close()}

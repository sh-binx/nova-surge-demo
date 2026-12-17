import { webkit } from 'playwright'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'

const base='http://127.0.0.1:3030/slice/'
const browser=await webkit.launch()
const previous=process.argv[2]
// 같은 직격탄을 칼날이 지나는 순간과 빈틈으로 들어오는 순간에 발사한다.
async function check(width,height,ms,aligned,kind){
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
    const result=await page.evaluate(([ms,aligned,kind])=>{
      document.getElementById('playBtn').click()
      const t=__test
      window.tick(window.time+=ms)
      t.setWeapon('orbit',1)
      // 1단계는 초당 3.1라디안이다. 3/4바퀴 뒤 칼끝에서 탄과 만나도록 기다린다.
      if(aligned)for(let i=0;i<Math.round(1520/ms);i++)window.tick(window.time+=ms)
      const hp=t.hp(),shield=t.flight().shield
      if(kind==='slow'){
        t.setSurge(100)
        document.getElementById('sbtn').dispatchEvent(new PointerEvent('pointerdown'))
        window.time+=90
      }
      if(kind==='cap')t.setSurge(99)
      const before=t.surgeState()
      t.passAt(0,kind)
      window.tick(window.time+=ms)
      const caught=t.ebCount()===0
      const gain=t.surgeState().charge-before.charge
      for(let i=0;i<Math.ceil(400/ms);i++)window.tick(window.time+=ms)
      return {caught,gain,slow:before.ms>0,cue:document.getElementById('surgeCue').textContent,blocks:__slice.state.parries||0,hurt:hp-t.hp(),shield:shield-t.flight().shield,grazes:t.surgeState().grazes}
    },[ms,aligned,kind])
    console.log(width,ms,aligned,kind,result)
    if(aligned&&!kind&&process.env.NOVA_SHOTS)await page.screenshot({path:process.env.NOVA_SHOTS+'/'+width+'-orbit.png'})
    assert.deepEqual(errors,[])
    const blocked=aligned&&!previous&&kind!=='wall'
    assert.equal(result.caught,blocked)
    assert.equal(result.blocks,Number(blocked))
    assert.equal(result.slow,kind==='slow')
    assert.equal(result.gain,blocked&&kind!=='slow'?kind==='cap'?1:3:0)
    if(blocked&&!kind)assert.match(result.cue,/PARRY \+3%/)
    assert.equal(result.hurt>0,!blocked)
    assert.equal(result.shield,0)
    assert.equal(result.grazes,0)
  }finally{await page.close()}
}
try{
  for(const layout of [[568,320,50],[844,390,25],[390,844,17]])
    for(const [aligned,kind] of [[true,null],[false,null],...previous?[]:[[true,'wall'],[true,'curve'],[true,'slow'],[true,'cap']]])
      await check(...layout,aligned,kind)
}finally{await browser.close()}

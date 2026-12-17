import { webkit } from 'playwright'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'

const base='http://127.0.0.1:3030/slice/'
const browser=await webkit.launch()
const previous=process.argv[2]
// 실제 빔에 가만히 맞는 경우와 충전 안내를 따라 움직이는 경우를 비교한다.
async function check(width,height,seed,overload,move,contact){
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
    await page.addInitScript(()=>{
      const stroke=CanvasRenderingContext2D.prototype.stroke
      window.brackets=0
      CanvasRenderingContext2D.prototype.stroke=function(...args){
        if(this.strokeStyle==='#ff6655'&&this.lineWidth===3)window.brackets++
        return stroke.apply(this,args)
      }
      const fill=CanvasRenderingContext2D.prototype.fillText
      window.labels=[]
      CanvasRenderingContext2D.prototype.fillText=function(label,...args){
        if(/Sweep|Dodge|beam/.test(label))window.labels.push(label)
        return fill.call(this,label,...args)
      }
    })
    await page.goto(base+'?dev')
    await page.waitForFunction(()=>!!window.__test&&!!window.tick)
    if(contact){
      const info=await page.evaluate(([enemy,aligned])=>{
        document.getElementById('playBtn').click()
        const t=__test
        t.spawnAt('aegis',0,-13.5)
        window.tick(window.time+=25)
        t.spawnAt(enemy,aligned?1.23:4.8,2.32)
        window.tick(window.time+=25)
        return {boss:t.boss()?.type,count:window.brackets}
      },contact)
      if(process.env.NOVA_SHOTS&&contact[1])await page.screenshot({path:process.env.NOVA_SHOTS+'/'+width+'-'+contact[0]+'.png'})
      const hits=await page.evaluate(()=>{
        for(let k=0;k<45;k++)window.tick(window.time+=25)
        return __metrics().hurts.filter(h=>h.cause==='ram').map(h=>h.enemy)
      })
      console.log(width,contact,info,hits)
      assert.deepEqual(errors,[])
      assert.equal(info.boss,'aegis')
      assert.equal(info.count,Number(contact[1]&&!previous))
      assert.deepEqual(hits,contact[1]?[contact[0]]:[])
      return
    }
    const cue=await page.evaluate(([seed,overload])=>{
      window.seedRun(seed)
      document.getElementById('playBtn').click()
      const t=__test
      t.setWeapon('orbit',1)
      t.spawnAt('warden',0,-12)
      if(overload)t.bossHp(.45)
      for(let k=0;k<120 && t.boss().phase!=='charge';k++)window.tick(window.time+=25)
      for(let k=0;k<12;k++)window.tick(window.time+=25)
      return {label:window.labels.at(-1),phase:t.boss().phase,p2:t.boss().p2}
    },[seed,overload])
    assert.equal(cue.phase,'charge')
    assert.equal(!!cue.p2,overload)
    if(process.env.NOVA_SHOTS&&!move)await page.screenshot({path:process.env.NOVA_SHOTS+'/'+width+'-'+seed+'.png'})
    if(move)await page.keyboard.down(cue.label.includes('←')?'ArrowLeft':'ArrowRight')
    const feedback=await page.evaluate(()=>{
      for(let k=0;k<11;k++)window.tick(window.time+=25)
      return window.labels.at(-1)
    })
    if(move)await page.keyboard.up(cue.label.includes('←')?'ArrowLeft':'ArrowRight')
    const result=await page.evaluate(()=>{
      for(let k=0;k<145 && __test.boss()?.phase!=='hover';k++)window.tick(window.time+=25)
      return {x:__snap().px,phase:__test.boss()?.phase,beam:__metrics().hurts.filter(h=>h.cause==='beam').length}
    })
    console.log(width,seed,move,cue.label,feedback,result)
    assert.deepEqual(errors,[])
    assert.equal(result.phase,'hover')
    assert.equal(result.beam,move?0:1)
    if(!previous){
      assert.match(cue.label,/Dodge/)
      assert.match(feedback,move?/Outside beam/:/Dodge/)
    }
    return cue.label
  }finally{await page.close()}
}
try{
 for(const dims of [[568,320],[844,390],[390,844]]){
  for(const enemy of ['drone','crab'])for(const aligned of [true,false])
    await check(...dims,0,false,false,[enemy,aligned])
  for(const seed of [2044,2045]){
   await check(...dims,seed,seed===2045,false)
   if(!previous)await check(...dims,seed,seed===2045,true)
  }
 }
}finally{await browser.close()}

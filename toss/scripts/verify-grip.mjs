import { webkit } from 'playwright'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'

const base='http://127.0.0.1:3030/slice/'
const browser=await webkit.launch()
const previous=process.argv[2]
// 첫 웨이브부터 자동 조종 후 워든 등장 시 플레이어 입력으로 전환한다.
async function check(width,height,seed){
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
      const fill=CanvasRenderingContext2D.prototype.fillText
      window.labels=[]
      window.covered=0
      let cue=null
      CanvasRenderingContext2D.prototype.fillText=function(label,...args){
        if(/Sweep|Dodge|beam/.test(label)){
          window.labels.push(label)
          const t=this.getTransform()
          cue={time:window.time,x:t.e/t.a,y:t.f/t.d,half:this.measureText(label).width*.5+11}
        }else if(cue?.time===window.time && this.font.includes('monospace') &&
          Math.abs(args[0]-cue.x)<cue.half+this.measureText(label).width*.5 && Math.abs(args[1]-cue.y)<14){
          window.covered++
        }
        return fill.call(this,label,...args)
      }
    })
    await page.goto(base+'?dev')
    await page.waitForFunction(()=>!!window.__test&&!!window.tick)
    const ready=await page.evaluate(seed=>{
      window.__norender=1
      window.seedRun(seed)
      document.getElementById('playBtn').click()
      window.__ai(3)
      window.choose=()=>{
        const cards=[...document.querySelectorAll('#cards .card')]
        const pick=['orbit','power','regen','barrier','rapid','hull','w_pulse','amp'].map(id=>cards.find(c=>c.dataset.upgrade===id)).find(Boolean)||cards[0]
        pick.click()
      }
      for(let n=0;n<4000;n++){
        const s=window.__slice.state
        if(s.ST==='over'||s.wave>=5)break
        if(s.ST==='levelup')window.choose()
        else if(s.ST==='reward')document.getElementById('rwCont').click()
        else window.tick(window.time+=40)
      }
      window.__ai(0)
      window.advance=ticks=>{
        for(let k=0;k<ticks;k++){
          if(__slice.state.ST==='levelup')window.choose()
          if(__slice.state.ST==='reward')document.getElementById('rwCont').click()
          window.tick(window.time+=25)
        }
        return {x:__snap().px,phase:__test.boss()?.phase,label:window.labels.at(-1),wave:__slice.state.wave,hp:__snap().hp,
          beam:__metrics().hurts.filter(h=>h.cause==='beam').length}
      }
      for(let k=0;k<360&&__test.boss()?.phase!=='charge';k++)window.advance(1)
      window.__norender=0
      return window.advance(5)
    },seed)
    assert.equal(ready.wave,5)
    assert.equal(ready.phase,'charge')
    const direction=ready.label.includes('←')?-1:ready.label.includes('→')?1:Math.sign(ready.x)
    // 시작 위치가 반대쪽 끝이면 화면 59%를 끌어도 한계점에 도달할 수 없다.
    // 첫 구간은 종전 거리로 시험하고, 남은 거리까지 끌어 별도로 한계점 반전을 확인한다.
    const y=height*.64,x=width*(.5-direction*.21)
    // WebKit 터치 탭을 반대편에 놓는다. 손가락을 다시 대기만 해도 이전 기체가 끌려가는지 잰다.
    await page.touchscreen.tap(x,y)
    const grip=await page.evaluate(()=>advance(10))
    if(process.env.NOVA_SHOTS)await page.screenshot({path:process.env.NOVA_SHOTS+'/tap-'+width+'-'+seed+'.png'})
    // 이동 구간은 WebKit이 캡처한 마우스 포인터에 터치 종류만 모사한다.
    await page.evaluate(()=>{
      for(const ev of ['pointerdown','pointermove','pointerup'])
        window.addEventListener(ev,e=>{if(e.pointerType==='mouse')Object.defineProperty(e,'pointerType',{value:'touch'})},true)
    })
    await page.mouse.move(x,y)
    await page.mouse.down()
    await page.mouse.move(x+direction*Math.min(width*.59,365),y,{steps:8})
    const dodge=await page.evaluate(()=>advance(14))
    await page.mouse.up()
    await page.mouse.move(x,y)
    await page.mouse.down()
    const end=x+direction*Math.min(width*.4,220)
    await page.mouse.move(end,y,{steps:4})
    const moved=await page.evaluate(()=>advance(8))
    const clearance=await page.evaluate(()=>{
      const {x,y}=__test.screenPos()
      const rect=id=>document.querySelector(id).getBoundingClientRect()
      const distance=r=>Math.hypot(Math.max(r.left-x,0,x-r.right),Math.max(r.top-y,0,y-r.bottom))
      const btn=rect('#sbtn')
      const gap=Math.hypot(x-btn.x-btn.width/2,y-btn.y-btn.height/2)-btn.width/2
      const upgrades=Math.min(999,...Array.from(document.querySelectorAll('#loadout .loi'),el=>distance(el.getBoundingClientRect())))
      return {x,y,gap,upgrades,cue:distance(rect('#surgeCue')),controls:distance(rect('#wsel')),edge:innerWidth-btn.right}
    })
    console.log('간격',width,seed,JSON.stringify(clearance))
    if(process.env.NOVA_SHOTS)await page.screenshot({path:process.env.NOVA_SHOTS+'/limit-'+width+'-'+seed+'.png'})
    await page.mouse.move(end-direction*30,y,{steps:3})
    const reversed=await page.evaluate(()=>advance(7))
    await page.mouse.up()
    if(process.env.NOVA_SHOTS)await page.screenshot({path:process.env.NOVA_SHOTS+'/grip-'+width+'-'+seed+'.png'})
    const result=await page.evaluate(()=>{
      window.__norender=1
      for(let k=0;k<160&&__test.boss()?.phase!=='hover';k++)advance(1)
      return advance(0)
    })
    console.log(width,seed,direction,JSON.stringify({ready,grip,dodge,moved,reversed,result}))
    const covered=await page.evaluate(()=>window.covered)
    console.log('가림',width,seed,covered)
    if(!previous){
      assert.equal(covered,0)
      const space=Math.min(clearance.gap,clearance.controls,clearance.cue,clearance.upgrades)
      assert(space>=height*.085,'회피 중 HUD와 기체 중심 간격 '+space)
      assert(Math.abs(grip.x-ready.x)<.01,'다시 짚은 위치가 조향 명령으로 처리됨')
      assert(dodge.label.includes('Outside beam')&&dodge.beam===0,'기존 드래그로 빔 회피')
      assert(moved.x*direction>7&&moved.label.includes('Outside beam'))
      assert((moved.x-reversed.x)*direction>.5,'한계점에서 반대 입력 무시')
      assert.equal(result.phase,'hover')
      assert.equal(result.beam,0)
    }
    if(seed===2044&&height<=540){
      const rack=await page.evaluate(()=>{
        __test.maxAllWeapons()
        for(const id of ['crit','regen','barrier','edge'])__test.setWeapon(id,1)
        __test.renderLoadout()
        const r=document.querySelector('#loadout'),box=r.getBoundingClientRect()
        return {items:r.childElementCount,h:box.height,content:r.scrollHeight,w:box.width,cols:r.scrollWidth}
      })
      console.log('최대 장비',width,rack)
      assert.equal(rack.items,9)
      assert(rack.content<=rack.h+1&&rack.cols<=rack.w+1,'후반 강화 목록 잘림')
      if(process.env.NOVA_SHOTS)await page.screenshot({path:process.env.NOVA_SHOTS+'/late-'+width+'.png'})
    }
    assert.deepEqual(errors,[])
  }finally{await page.close()}
}
try{
 for(const dims of [[568,320],[640,480],[720,480],[1024,768],[844,390],[390,844]])for(const seed of [2044,2045,2055])await check(...dims,seed)
}finally{await browser.close()}

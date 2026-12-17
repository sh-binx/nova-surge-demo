import { webkit } from 'playwright'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'

const base='http://127.0.0.1:3030/slice/'
const browser=await webkit.launch()
const previous=process.argv[2]
// 40웨이브 보스를 소환한다. 탄벽이 통과하는 동안 매 프레임 실제 HUD에 그려지는 통로를 센다.
async function gate(width,height,hp){
  const page=await browser.newPage({viewport:{width,height},isMobile:true,hasTouch:true,reducedMotion:hp<.33?'reduce':'no-preference'})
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
      window.lanes=0
      CanvasRenderingContext2D.prototype.stroke=function(...args){
        if(this.strokeStyle==='#53ffff'&&Math.abs(this.lineWidth-1.4)<.01)window.lanes++
        return stroke.apply(this,args)
      }
    })
    await page.goto(base+'?dev')
    await page.waitForFunction(()=>!!window.__test&&!!window.tick)
    await page.evaluate(hp=>{
      window.__norender=1
      window.seedRun(2061)
      document.getElementById('playBtn').click()
      window.__test.spawnBoss('gatekeeper')
      let frame=0
      window.advance=n=>{
        const rows=[]
        for(let i=0;i<n;i++){
          const s=window.__slice.state
          if(s.ST==='levelup')document.querySelector('#cards .card').click()
          if(s.ST==='reward')document.getElementById('rwCont').click()
          window.__test.bossHp(hp)
          window.__test.setHp(9999)
          // 그래픽 자원 로딩의 난수 소비와 분리해 두 빌드에서 같은 탄벽을 대조한다.
          window.seedRun(2061+(++frame)*314159)
          window.lanes=0
          window.tick(window.time+=25)
          rows.push({t:window.__slice.state.t,lane:window.lanes,preview:window.__test.boss()?.gap,wall:window.__test.gateWall?.()})
        }
        return rows
      }
    },hp)
    const frames=[]
    for(let n=0;n<12;n++){
      const rows=await page.evaluate(()=>{
        window.__norender=1
        const rows=window.advance(39)
        window.__norender=0
        return rows.concat(window.advance(1))
      })
      frames.push(...rows)
      if(process.env.NOVA_SHOTS && (n===6||n===8||n===10))
        await page.screenshot({path:process.env.NOVA_SHOTS+'/gate-'+width+'-'+(n+1)+'.png'})
    }
    const marked=frames.filter(r=>r.lane),flight=frames.filter(r=>r.wall?.length)
    console.log(width,hp,marked.length,flight.length,marked[0]?.t,marked.at(-1)?.t)
    assert.deepEqual(errors,[])
    if(previous){
      assert(marked.length>25&&!frames[359].lane)
      return
    }
    assert.ok(flight.length>70&&marked.length>flight.length+25)
    for(const {wall,lane} of flight){
      assert.equal(lane,1)
      const {gap}=wall[0]
      assert(gap>=1&&gap<=9)
      for(const b of wall){
        const i=Math.round((b.x+8.5)*11/17-.5)
        assert(i!==gap&&i!==gap+1&&b.gap===gap)
      }
    }
    assert.equal(frames.at(-1).lane,hp<.33?1:0)
    if(hp<.33){
      assert(flight.some(f=>f.preview!=null),'앞줄과 다음 예고가 겹치는 구간')
      const cleared=await page.evaluate(()=>{
        window.advance(30)
        window.__test.drop('bomb',0,4.6)
        return window.advance(4).at(-1)
      })
      assert.equal(cleared.wall.length,0)
      assert.equal(cleared.lane,0)
    }
  }finally{await page.close()}
}
try{
  await gate(844,390,.95)
  await gate(568,320,.25)
  await gate(390,844,.5)
}finally{await browser.close()}

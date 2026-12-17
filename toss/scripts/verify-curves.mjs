import { webkit } from 'playwright'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'

const base='http://127.0.0.1:3030/slice/'
const browser=await webkit.launch()
const previous=process.argv[2]
// 실제 부화장과 관문 보스의 곡선 예고를 세고 후속 탄 위치와 대조한다.
async function testBoss(width,height,hp,type){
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
      window.paths=0
      CanvasRenderingContext2D.prototype.stroke=function(...args){
        if(this.strokeStyle==='#ffa579'&&Math.abs(this.lineWidth-1.5)<.01)window.paths++
        return stroke.apply(this,args)
      }
    })
    await page.goto(base+'?dev')
    await page.waitForFunction(()=>!!window.__test&&!!window.tick)
    await page.evaluate(([hp,type])=>{
      window.__norender=1
      window.seedRun(2061)
      document.getElementById('playBtn').click()
      window.__test.spawnBoss(type)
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
          window.paths=0
          window.tick(window.time+=25)
          rows.push({frame,lane:window.paths,bullets:window.__test.curves?.()||[]})
        }
        return rows
      }
    },[hp,type])
    const frames=[]
    for(let n=0;n<13;n++){
      const rows=await page.evaluate(()=>{
        window.__norender=1
        const rows=window.advance(39)
        window.__norender=0
        return rows.concat(window.advance(1))
      })
      frames.push(...rows)
      if(process.env.NOVA_SHOTS&&n>=4&&n<=9)
        await page.screenshot({path:process.env.NOVA_SHOTS+'/'+type+'-'+width+'-'+(n+1)+'.png'})
    }
    assert.deepEqual(errors,[])
    const active=frames.filter(f=>f.lane>0)
    console.log(type,width,active.length)
    if(previous){assert.equal(active.length,0);return}
    assert(active.length>80)
    let checked=0,maxError=0
    for(const [i,{lane,bullets}] of frames.entries()){
      assert.equal(lane,bullets.length)
      for(const b of bullets){
        if(b.span<.85)continue
        // 같은 가속도를 가진 탄을 추적해 예고 종점의 깊이를 실제로 지날 때 좌우 오차를 잰다.
        let prev=b
        for(let j=i+1;j<frames.length;j++){
          const next=frames[j].bullets.find(o=>o.ax===b.ax&&o.vz===b.vz&&Math.abs(o.z-prev.z)<.35&&Math.abs(o.x-prev.x)<.5)
          if(!next)break
          if(next.z>=b.tip.z){
            const x=prev.x+(next.x-prev.x)*(b.tip.z-prev.z)/(next.z-prev.z)
            maxError=Math.max(maxError,Math.abs(x-b.tip.x));checked++;break
          }
          prev=next
        }
      }
    }
    console.log('탄도 대조 수와 최대 오차',checked,maxError)
    assert(checked>80&&maxError<.06)
  }finally{await page.close()}
}
try{
  await testBoss(844,390,.4,'hive')
  await testBoss(568,320,.25,'gatekeeper')
  await testBoss(390,844,.27,'hive')
}finally{await browser.close()}

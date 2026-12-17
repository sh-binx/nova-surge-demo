import { webkit } from 'playwright'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'

const base='http://127.0.0.1:3030/slice/'
const browser=await webkit.launch()
const previous=process.argv[2]
// 같은 위치의 드론을 놓쳤을 때 포착 시간과 실제 사인, 출격 유예를 대조한다.
async function breach(width,height,ram=false,side=0){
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
      const pan=AudioContext.prototype.createStereoPanner
      window.panners=[]
      AudioContext.prototype.createStereoPanner=function(){
        const node=pan.call(this)
        window.panners.push(node)
        return node
      }
      const text=CanvasRenderingContext2D.prototype.fillText
      window.labels=[]
      CanvasRenderingContext2D.prototype.fillText=function(label,...args){
        if(String(label).includes('marked drones'))window.labels.push(label)
        return text.call(this,label,...args)
      }
      const stroke=CanvasRenderingContext2D.prototype.stroke
      window.paths=0
      CanvasRenderingContext2D.prototype.stroke=function(...args){
        if(this.strokeStyle==='#ffcf69'&&Math.abs(this.lineWidth-2.25)<.01)window.paths++
        return stroke.apply(this,args)
      }
    })
    await page.goto(base+'?dev')
    await page.waitForFunction(()=>!!window.__test&&!!window.tick)
    await page.evaluate(([ram,side])=>{
      window.__norender=1
      window.seedRun(2061)
      document.getElementById('playBtn').click()
      let frame=0
      window.advance=n=>{
        const rows=[]
        for(let i=0;i<n;i++){
          const s=window.__slice.state
          if(s.ST==='over')break
          if(s.ST==='levelup')document.querySelector('#cards .card').click()
          if(s.ST==='reward')document.getElementById('rwCont').click()
          window.seedRun(2061+(++frame)*314159)
          if(frame===1||frame===365)window.__test.spawnAt('drone',(ram&&frame>1) ? .05 : (side||1)*5.5,(ram&&frame>1) ? 4.6 : side&&frame>1?4.1:-1)
          window.__test.setHp(frame<365?9999:1)
          window.paths=0;window.panners=[]
          window.tick(window.time+=25)
          rows.push({frame,count:window.paths,op:window.__test.lineOp(),pan:window.panners.map(p=>p.pan.value)})
        }
        return rows
      }
    },[ram,side])
    const rows=await page.evaluate(()=>window.advance(383))
    const shots=process.env.NOVA_SHOTS
    if(shots&&!ram&&!side){
      await page.evaluate(()=>{window.__norender=0;window.advance(1);window.__norender=1})
      await page.screenshot({path:shots+'/'+width+'-drone.png'})
    }
    rows.push(...await page.evaluate(()=>window.advance(175)))
    const info=await page.evaluate(()=>({x:__metrics().leaks.at(-1)?.x,cause:window.__slice.state.lastDmg,text:document.querySelector('.result-cause')?.textContent,ST:window.__slice.state.ST}))
    const active=rows.filter(f=>f.count)
    console.log(width,active[0],active.at(-1),rows.at(-1),info)
    if(shots&&!side)await page.screenshot({path:shots+'/'+width+'-result-'+ram+'.png'})
    // 결과창에서 누른 키와 브라우저의 반복 입력이 다음 출격으로 넘어가면 안 된다.
    await page.keyboard.down('ArrowLeft')
    const paused=await page.locator('#pauseBtn').isVisible()
    const balance=await page.evaluate(()=>__slice.state.metaSalv)
    await page.tap('#retryBtn')
    await page.keyboard.down('ArrowLeft')
    const fresh=await page.evaluate(()=>{
      for(let i=0;i<10;i++)window.tick(window.time+=25)
      const {ST,hp,leaks,lastDmg,metaSalv,wave,kills}=__slice.state
      return {ST,hp,leaks,lastDmg,metaSalv,wave,kills,x:__snap().px,hit:document.querySelector('#hpRow').classList.contains('hit'),opacity:__test.lineOp()}
    })
    await page.keyboard.up('ArrowLeft')
    console.log('재출격',width,paused,balance,JSON.stringify(fresh))
    if(!previous){
      assert.equal(paused,false)
      assert.deepEqual(fresh,{ST:'play',hp:100,leaks:0,lastDmg:null,metaSalv:balance,wave:1,kills:0,x:0,hit:false,opacity:.2})
      assert.equal(await page.evaluate(()=>labels.includes('Line up with marked drones to shoot')),!ram)
      if(shots&&!side){
        await page.evaluate(()=>{__norender=0;window.tick(window.time+=25);__norender=1})
        await page.screenshot({path:shots+'/'+width+'-retry-'+ram+'.png'})
      }
      await page.keyboard.down('ArrowRight')
      assert(await page.evaluate(()=>{window.tick(window.time+=25);return __snap().px>0}))
      await page.keyboard.up('ArrowRight')
    }
    assert.deepEqual(errors,[])
    assert.equal(info.ST,'over')
    if(!previous){
      if(!ram){
        const x=info.x
        const expected=Math.max(-.68,Math.min(.68,x/8.5*.6*1.38))
        console.log('돌파 위치',x,rows.at(-1).pan)
        if(side)assert(x*side>4)
        assert(rows.at(-1).pan.some(v=>Math.abs(v-expected)<.0001))
      }
      assert.equal(info.cause,ram?'ram':'leak-drone')
      assert.match(info.text,ram?/Collision/:/marked drones/)
      assert(rows.every(f=>f.count<=1&&(f.frame>=320||!f.count)))
      if(!ram)assert(active.length>22&&active.at(-1).frame<rows.at(-1).frame)
    }
  }finally{await page.close()}
}
try{
  for(const [w,h] of [[568,320],[844,390],[390,844]])await breach(w,h)
  await breach(568,320,true)
  for(const side of [-1,1])await breach(844,390,false,side)
}finally{await browser.close()}

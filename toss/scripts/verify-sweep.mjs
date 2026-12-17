import { writeFile } from 'node:fs/promises'
import { webkit } from 'playwright'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'

const base='http://127.0.0.1:3030/slice/'
const browser=await webkit.launch()
const surge=process.argv.includes('--surge')
const previous=process.argv.slice(2).find(v=>!v.startsWith('--'))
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
      // 가상 시각의 월드 좌표와 실제 Web Audio 자동화 요청을 한 프레임씩 대조한다.
      window.beamPans=[]
      const target=AudioParam.prototype.setTargetAtTime
      AudioParam.prototype.setTargetAtTime=function(value,at,tau){
        if(tau===.035&&this.minValue===-1&&this.maxValue===1)window.beamPans.push(value)
        return target.apply(this,arguments)
      }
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
    if(surge){
      await page.evaluate(()=>__test.setSurge(100))
      await page.keyboard.press('Space')
      const probe=await page.evaluate(()=>{
        const start=window.time
        window.tick(window.time+=25)
        const label=window.labels.at(-1)
        const ms=__test.surgeState().ms
        while(__test.boss()?.phase==='charge'&&window.time-start<5000)window.tick(window.time+=25)
        const actual=(window.time-start-25)/1000
        return {label,ms,actual,phase:__test.boss()?.phase,error:Math.abs(actual-Number(label.split(' ').at(-1)))}
      })
      const sweep=await page.evaluate(()=>{
        window.beamPans=[]
        let worst=0,compared=0
        const positions=[]
        for(let k=0;k<100&&__test.boss()?.phase==='beam';k++){
          const count=window.beamPans.length
          window.tick(window.time+=25)
          if(window.beamPans.length===count||!window.__wbeam?.visible)continue
          compared++
          positions.push(window.__wbeam.position.x)
          const expected=Math.min(.6,Math.max(-.6,window.__wbeam.position.x/8.5*.6))
          worst=Math.max(worst,Math.abs(expected-window.beamPans.at(-1)))
        }
        return {first:window.beamPans[0],last:window.beamPans.at(-1),samples:window.beamPans.length,compared,worst,positions}
      })
      console.log('감속',width,seed,JSON.stringify(probe),JSON.stringify({...sweep,positions:undefined}))
      assert(probe.ms>0&&probe.phase==='beam')
      const audio=await page.evaluate(async dir=>{
        const stats=await __test.auRender({secs:1.4,beam:true,wav:true,sfx:[['beam',.05,dir*8],['beam',.7,0]]})
        const pcm=new DataView(Uint8Array.from(atob(window.__wav),c=>c.charCodeAt(0)).buffer)
        function pan(start){
          const power=[0,0]
          for(let i=start;i<start+11025;i++)for(let c=0;c<2;c++)power[c]+=pcm.getInt16(44+4*i+2*c,true)**2
          return 10*Math.log10(power[1]/power[0])
        }
        return {clip:stats.clip,peak:stats.peakDb,entry:pan(11025),center:pan(39690)}
      },cue.label.includes('←')?1:-1)
      if(width===844){
        const volley=await page.evaluate(async positions=>{
          const secs=positions.length/40+.25
          const sfx=positions.map((x,i)=>['beam',.05+i/40,x])
          for(let i=0;i<positions.length;i+=5)sfx.push(['shot',.05+i/40,0])
          sfx.push(['dash',.4],['graze',.75,3,1],['hurt',1.2,-2,-1])
          return __test.auRender({secs,beam:true,sfx})
        },sweep.positions)
        console.log('빔과 사격·회피·피격',seed,volley.peakDb,volley.clip)
        assert(volley.clip===0&&volley.peakDb>-40)
      }
      if(process.env.NOVA_SHOTS&&width===844){
        const wav=await page.evaluate(async positions=>{
          const secs=positions.length/40+.25
          const sfx=positions.map((x,i)=>['beam',.05+i/40,x])
          const stats=await __test.auRender({secs,beam:true,wav:true,sfx})
          if(stats.clip)throw Error('빔 출력 클리핑')
          return window.__wav
        },sweep.positions)
        await writeFile(process.env.NOVA_SHOTS+'/beam-'+seed+'.wav',Buffer.from(wav,'base64'))
      }
      console.log('빔',width,seed,audio)
      assert.deepEqual(errors,[])
      return {probe,sweep,audio,dir:cue.label.includes('←')?1:-1}
    }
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
 const samples=[]
 for(const dims of [[568,320],[844,390],[390,844]]){
  if(surge){
   for(const seed of [2044,2045])samples.push(await check(...dims,seed,seed===2045,false))
   continue
  }
  for(const enemy of ['drone','crab'])for(const aligned of [true,false])
    await check(...dims,0,false,false,[enemy,aligned])
  for(const seed of [2044,2045]){
   await check(...dims,seed,seed===2045,false)
   if(!previous)await check(...dims,seed,seed===2045,true)
  }
 }
 if(surge)for(const {probe,sweep,audio,dir} of samples){
  assert(probe.error<=.11)
  assert(sweep.compared>=60&&sweep.worst<1e-5&&sweep.first*dir>.35&&sweep.last*dir<.06)
  assert(audio.clip===0&&audio.peak>-48&&dir*audio.entry>4&&Math.abs(audio.center)<1)
 }
}finally{await browser.close()}

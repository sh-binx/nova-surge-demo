import { webkit } from 'playwright'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'

const base='http://127.0.0.1:3030/slice/'
const browser=await webkit.launch()
const recovery=process.argv.includes('--return')
const scoring=process.argv.includes('--score')
const missing=process.argv.includes('--missing-ad')
const rewards=missing||scoring||recovery||process.argv.includes('--rewards')||process.argv.includes('--settle')
const previous=process.argv.slice(2).find(arg=>!arg.startsWith('--'))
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
    if(rewards)await page.addInitScript(()=>{
      window.ads=[]
      try{localStorage.setItem('ns2_ads','1')}catch{} // 광고가 나오는 지면
      window.CrazyGames={SDK:{environment:'test',init:async()=>{},game:{},ad:{requestAd(kind,cb){
        if(kind==='midgame'){cb.adFinished();return}
        ads.push(cb);cb.adStarted()
      }}}}
    })
    await page.goto(base+'?dev')
    await page.waitForFunction(()=>!!window.__test&&!!window.tick)
    if(process.argv.includes('--settle')){
      const hold=width===568?'reward':width===844?'levelup':'bonus'
      const before=await page.evaluate(hold=>{
        window.__norender=1
        __test.setSalv(321)
        document.querySelector('#playBtn').click()
        __test.setT(61)
        tick(time+=25)
        __test.grab()
        if(hold!=='levelup')document.querySelector('#cards .card').click()
        if(hold==='bonus'){
          document.querySelector('#rwAd').click()
          ads.at(-1).adFinished()
        }
        const {ST,metaSalv,salvRun}=__slice.state
        document.querySelector('#c').getContext('webgl2').getExtension('WEBGL_lose_context').loseContext()
        return {ST,metaSalv,salvRun}
      },hold)
      console.log(width,hold,before)
      assert.equal(before.ST,hold==='reward'?'reward':'levelup')
      assert(before.salvRun>0)
      await page.waitForEvent('load',{timeout:9000})
      await page.waitForFunction(()=>!!window.__test&&!!window.tick)
      const after=await page.evaluate(()=>{
        const {metaSalv,ST}=__slice.state
        document.querySelector('#playBtn').click()
        return {metaSalv,ST,restart:__slice.state.ST,earned:__slice.state.salvRun}
      })
      console.log(width,'복구 실패 후 정산',after)
      assert.deepEqual(after,{metaSalv:before.metaSalv+before.salvRun,ST:'start',restart:'play',earned:0})
      await page.reload()
      await page.waitForFunction(()=>!!window.__slice)
      assert.equal(await page.evaluate(()=>__slice.state.metaSalv),after.metaSalv)
      assert.deepEqual(errors,[])
      return
    }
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
    if(missing){
      // 게임 화면의 버튼을 누른 뒤 SDK가 시작·종료를 보내지 않는 경우를 재현한다.
      const start=await page.evaluate(()=>{
        const later=window.setTimeout.bind(window), clear=window.clearTimeout.bind(window)
        const timers=new Map()
        window.setTimeout=(fn,ms,...args)=>{
          const id=later(fn,ms,...args)
          if(ms===15000||ms===180000)timers.set(id,{ms,fn})
          return id
        }
        window.clearTimeout=id=>{timers.delete(id);clear(id)}
        window.elapseAd=ms=>{
          for(const [id,timer] of [...timers])if(timer.ms===ms){clearTimeout(id);timer.fn()}
        }
        CrazyGames.SDK.ad.requestAd=(_,cb)=>ads.push(cb)
        return __slice.state.metaSalv
      })
      assert(start>0)
      const status=()=>page.evaluate(()=>[document.getElementById('over').inert,!!document.getElementById('adRecovery'),
        __test.adMuted(),__slice.state.metaSalv,__slice.state.ST])
      await page.tap('#salvAd')
      await page.evaluate(()=>elapseAd(15000))
      console.log(width,'시작 신호 누락',await status())
      if(previous)return
      assert.deepEqual(await status(),[true,true,false,start,'over'])
      const back=page.locator('#adRecovery button')
      if(shots)await page.screenshot({path:shots+'/'+width+'-recover.png'})
      await back.tap()
      await page.evaluate(()=>{ads[0].adStarted();ads[0].adFinished()})
      assert.deepEqual(await status(),[false,false,false,start,'over'])
      await page.tap('#reviveAd')
      await page.evaluate(()=>{ads[1].adStarted();elapseAd(15000)})
      assert.deepEqual(await status(),[true,false,true,start,'over'])
      await page.evaluate(()=>elapseAd(180000))
      assert.deepEqual(await status(),[true,true,true,start,'over'])
      await back.tap()
      await page.evaluate(()=>{ads[1].adFinished();ads[1].adError()})
      assert.deepEqual(await status(),[false,false,false,start,'over'])
      await page.tap('#salvAd')
      await page.evaluate(()=>{elapseAd(15000);ads[2].adStarted()})
      assert.deepEqual(await status(),[true,false,true,start,'over'])
      await page.evaluate(()=>{ads[2].adFinished();ads[2].adFinished();elapseAd(180000)})
      assert.deepEqual(await status(),[false,false,false,start*2,'over'])
      await page.tap('#retryBtn')
      await page.evaluate(()=>elapseAd(15000))
      await page.locator('#adRecovery button').tap()
      assert.equal((await status()).at(-1),'play')
      assert.deepEqual(errors,[])
      console.log(width,'광고 대기 취소, 늦은 시작·종료, 1회 지급, 재출격 통과')
      return
    }
    if(scoring){
      assert.equal(info.ST,'over')
      const report=await page.evaluate(quit=>{
        const click=id=>document.getElementById(id).click()
        const result=()=>Number(document.querySelector('.result-score').textContent.replace(/,/g,''))
        const best=()=>Number(localStorage.getItem('ns2_best'))
        const first=result(),earned=__slice.state.metaSalv
        click('salvAd');ads.at(-1).adFinished()
        click('reviveAd');ads.at(-1).adFinished()
        if(quit){
          __test.setT(31)
          tick(time+=25)
        }
        const {kills,wave,comboMax,salvRun}=__slice.state
        const expected=kills*10+(wave-1)*1000+comboMax*40+earned+salvRun
        if(quit){click('pauseBtn');click('quitBtn');click('quitBtn')}
        else __die()
        const final=quit?best():result(),balance=__slice.state.metaSalv
        click(quit?'playBtn':'retryBtn')
        __die()
        return {first,earned,salvRun,expected,final,balance,fresh:result(),best:best()}
      },width===844)
      console.log(width,'부활 후 정산',report)
      assert(report.earned>0)
      if(width===844)assert(report.expected>report.first)
      assert.equal(report.final,report.expected)
      assert.equal(report.best,report.expected)
      assert.equal(report.balance,2*report.earned+report.salvRun)
      assert.equal(report.fresh,0)
      assert.deepEqual(errors,[])
      return
    }
    if(recovery){
      const hidden=v=>page.evaluate(value=>{
        Object.defineProperty(document,'hidden',{configurable:true,value})
        document.dispatchEvent(new Event('visibilitychange'))
      },v)
      const state=()=>page.evaluate(()=>__slice.state.ST)
      const loss=process.argv.includes('--gpu')
      const lose=async()=>{
        await page.evaluate(()=>{
          const gl=document.querySelector('#c').getContext('webgl2')
          window.glLoss=gl.getExtension('WEBGL_lose_context')
          glLoss.loseContext()
        })
        await page.waitForFunction(()=>window.__nsGl.lost===1)
      }
      const restore=async()=>{
        await page.evaluate(()=>glLoss.restoreContext())
        await page.waitForFunction(()=>window.__nsGl.lost===0)
      }
      await page.tap('#reviveAd')
      if(loss){
        await lose()
        await restore()
        assert.equal(await page.evaluate(()=>document.querySelector('#reward').inert),false)
      }
      await hidden(true)
      const record=await page.evaluate(()=>{
        ads.at(-1).adFinished()
        const t=__slice.state.waveTime
        for(let i=0;i<160;i++)tick(time+=25)
        return {state:__slice.state.ST,elapsed:__slice.state.waveTime-t,hp:__slice.state.hp}
      })
      await hidden(false)
      console.log(width,'부활 중 화면 이탈',record,await state())
      if(process.argv.includes('--bonus')){
        await page.locator('#resumeBtn').press('Enter')
        const focus=()=>page.evaluate(()=>document.activeElement.id||document.activeElement.dataset.upgrade||document.activeElement.tagName)
        await page.evaluate(()=>{__test.setT(61);__test.grab()})
        const first=await page.locator('#cards .card').first().getAttribute('data-upgrade')
        console.log(width,'보급 첫 선택',first,await focus())
        if(previous)return
        assert.equal(await focus(),first)
        await page.keyboard.press('Enter')
        assert.equal(await focus(),'rwCont')
        await page.keyboard.press('Shift+Tab')
        assert.equal(await focus(),'rwAd')
        await page.keyboard.press('Enter')
        await hidden(true)
        if(loss){await lose();await restore()}
        await page.evaluate(()=>ads.at(-1).adError())
        await hidden(false)
        assert.equal(await focus(),'rwAd')
        await page.keyboard.press('Space')
        if(loss)await lose()
        await hidden(true)
        await page.evaluate(()=>{ads.at(-1).adFinished();ads.at(-1).adFinished()})
        assert.equal(await state(),'levelup')
        await hidden(false)
        const names=await page.locator('#cards .card').evaluateAll(cards=>cards.map(c=>c.dataset.upgrade))
        if(loss){
          const before=await page.evaluate(()=>ads.length)
          await page.keyboard.press('Enter')
          console.log(width,'그래픽 복구 전 보너스 선택',await state())
          assert.equal(await state(),'levelup')
          assert.equal(await page.evaluate(()=>ads.length),before)
          await restore()
        }
        assert.equal(await focus(),names[0])
        await page.keyboard.press('ArrowRight')
        assert.equal(await focus(),names[1])
        await hidden(true);await hidden(false)
        assert.equal(await focus(),names[1])
        if(loss){
          await lose()
          await page.keyboard.press('Enter')
          await page.evaluate(()=>document.querySelectorAll('#cards .card')[1].click())
          assert.equal(await state(),'levelup')
          await restore()
          assert.equal(await focus(),names[1])
          assert.deepEqual(await page.locator('#cards .card').evaluateAll(cards=>cards.map(c=>c.dataset.upgrade)),names)
        }
        if(shots)await page.screenshot({path:shots+'/'+width+'-bonus.png'})
        await page.keyboard.down('Enter');await page.keyboard.down('Enter');await page.keyboard.up('Enter')
        assert.equal(await state(),'play')
        assert.deepEqual(errors,[])
        return
      }
      if(!previous){
        assert.deepEqual(record,{state:'pause',elapsed:0,hp:100})
        assert.equal(await state(),'pause')
        await page.tap('#resumeBtn')
        await page.evaluate(()=>{
          __test.spawnAt('drone',5,12)
          for(let i=0;i<10;i++)tick(time+=25)
        })
        assert.equal(await page.evaluate(()=>__slice.state.hp),100)
        await page.evaluate(()=>{
          __test.setT(61);__test.grab();document.querySelector('#cards .card').click()
        })
        await hidden(true);await hidden(false)
        assert.equal(await state(),'reward')
        await page.locator('#rwCont').press('Enter')
        assert.equal(await state(),'play')
        await page.evaluate(()=>__die())
        await page.evaluate(()=>{
          CrazyGames.SDK.ad.requestAd=(kind,cb)=>ads.push(cb)
        })
        await page.tap('#retryBtn')
        await hidden(true)
        await page.evaluate(()=>ads.at(-1).adError())
        await hidden(false)
        assert.equal(await state(),'pause')
        await page.tap('#resumeBtn')
        assert.equal(await state(),'play')
      }
      assert.deepEqual(errors,[])
      return
    }
    if(rewards){
      assert.equal(info.ST,'over')
      const result=await page.evaluate(()=>{
        const click=id=>document.getElementById(id).click()
        const state=()=>__slice.state
        const balance=()=>state().metaSalv
        const initial=balance()
        click('salvAd');click('salvAd')
        const requests=ads.length
        ads[0].adError()
        const cancelled=balance()
        ads[0].adFinished()
        const late=balance()
        click('salvAd')
        const payout=ads.at(-1)
        payout.adFinished();payout.adFinished();payout.adStarted()
        const paid=balance(),muted=__test.adMuted(),display=document.querySelector('.result-salvage strong').textContent
        click('reviveAd');ads.at(-1).adError()
        const failed=state().ST
        click('reviveAd');ads.at(-1).adFinished()
        const revive=ads.at(-1)
        const before=state().leaks
        const step=n=>{for(let i=0;i<n;i++)tick(time+=25)}
        step(30)
        __test.spawnAt('drone',5,12);step(10)
        const protectedHp=state().hp,protectedLeaks=state().leaks-before
        step(44)
        __test.spawnAt('drone',-5,12);step(10)
        const damage=protectedHp-state().hp
        const total=paid+state().salvRun
        __die()
        const once=document.querySelector('#reviveAd').style.display
        const settled=balance()
        click('retryBtn');step(2)
        __test.setHp(57)
        revive.adFinished();payout.adFinished()
        return {initial,requests,cancelled,late,paid,muted,display,failed,protectedHp,protectedLeaks,damage,total,settled,once,hp:state().hp,ST:state().ST,balance:balance()}
      })
      console.log(width,'보상과 부활',result)
      if(!previous){
        const r=result
        assert(r.initial>0&&r.requests===1&&r.initial===r.cancelled&&r.initial===r.late)
        assert(!r.muted&&r.paid===2*r.initial&&r.display==='◆ '+r.paid)
        assert.equal(r.failed,'over')
        assert(r.protectedHp===100&&!r.protectedLeaks&&r.damage>0)
        assert(r.once==='none'&&r.settled===r.total&&r.hp===57&&r.ST==='play'&&r.balance===r.settled)
      }
      if(!previous){
        await page.evaluate(()=>{
          __test.setT(61);__test.grab();document.querySelector('#cards .card').click()
        })
        await page.tap('#rwAd',{timeout:3000})
        await page.evaluate(()=>{ads.at(-1).adError();ads.at(-1).adFinished()})
        assert.equal(await page.evaluate(()=>__slice.state.ST),'reward')
        assert.match(await page.locator('#rwAd small').innerText(),/try again/i)
        if(shots)await page.screenshot({path:shots+'/'+width+'-unavailable.png'})
        await page.tap('#rwAd')
        await page.evaluate(()=>{ads.at(-1).adFinished();ads.at(-1).adFinished()})
        await page.locator('#cards .card').first().tap()
        assert.equal(await page.evaluate(()=>__slice.state.ST),'play')
      }
      if(!previous||process.argv.includes('--cooldown')){
        const again=await page.evaluate(()=>{
          const pickAt=t=>{
            __test.setT(t);__test.grab()
            document.querySelector('#cards .card').click()
            const offered=__slice.state.ST==='reward'
            if(offered)document.getElementById('rwCont').click()
            return offered
          }
          const late=pickAt(360)
          __test.setT(365);__die();document.getElementById('retryBtn').click()
          const slots=[late,...[59,60,69,70].map(pickAt)]
          __die();document.getElementById('retryBtn').click()
          __test.setT(10);__test.uniq('phoenix');__test.setHp(1);__test.hurtNow(50)
          const revived=__test.hp()
          __test.spawnAt('drone',5,12)
          for(let f=0;f<20;f++)tick(time+=25)
          return {slots,revived,hp:__test.hp(),leaks:__slice.state.leaks,used:__test.b3().phoenix}
        })
        console.log(width,'회생과 보급',again)
        if(!previous)assert.deepEqual(again,{slots:[true,false,false,false,true],revived:40,hp:40,leaks:0,used:2})
      }
      assert.deepEqual(errors,[])
      return
    }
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
  if(!rewards)await breach(568,320,true)
  if(!rewards)for(const side of [-1,1])await breach(844,390,false,side)
}finally{await browser.close()}

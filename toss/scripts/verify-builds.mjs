// WebKit에서 처음부터 8웨이브 진입, --sector는 사망이나 첫 구역 완주까지 진행한다. 화면·음향 품질과 사람 반응은 별도로 시험한다.
import { webkit } from 'playwright'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'

const base='http://127.0.0.1:3030/slice/'
const checkMusic=process.argv.includes("--check-music")
const dodge=process.argv.includes('--dodge')
const sector=dodge||process.argv.includes('--sector')
const chosen=process.argv.find(arg=>arg.startsWith('--seed='))
const selected=process.argv.find(arg=>arg.startsWith('--policy='))?.slice(9)
const policies=selected?[selected]:['evo','life']
assert(policies.every(p=>['evo','life','escort','orbit'].includes(p)))
const seeds=chosen?chosen.slice(7).split(',').map(Number):Array.from({length:12},(_,i)=>2044+i)
assert(seeds.every(seed=>Number.isInteger(seed)&&seed>0&&seed<2147483647))
const compare=process.argv.slice(2).find(arg=>!arg.startsWith('--'))
const browser=await webkit.launch()
async function fly(seed,policy,html,music=true,steer=null){
  const page=await browser.newPage({viewport:{width:844,height:390},hasTouch:true,isMobile:true})
  try{
    const errors=[]
    page.on('pageerror',error=>errors.push(error.message))
    await page.route('**/*',r=>{
      const url=new URL(r.request().url())
      if(!url.href.startsWith(base))return r.abort()
      const name=url.pathname.slice('/slice/'.length)||'index.html'
      if(!/^[\w-]+\.\w+$/.test(name))return r.abort()
      const path=name==='index.html'&&html?html:fileURLToPath(new URL('../../slice/'+name,import.meta.url))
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
    const data=await page.evaluate(({seed,policy,sector,music,checkMusic,steer})=>{
      window.__norender=1
      window.seedRun(seed)
      document.getElementById('playBtn').click()
      if(checkMusic){
        window.__test.auMusic(music)
        if(window.__test.auState().musOff===music)throw new Error('음악 설정 불일치')
      }
      window.__ai(3)
      const picks=[],encounters=[],orbitOffers=[]
      let entry=null
      for(let n=0;n<(sector?45000:6500);n++){
        const s=window.__slice.state
        // 2045번 궤도 우선 경로. 15웨이브 Monarch 2단계에서 7틱 뒤의 직격을 비교한다.
        if(steer&&window.time===419160&&s.ST==='play'){
          const snap=window.__snap()
          entry={x:snap.px,hp:snap.hp,wave:s.wave,stage:s.eliteStage,orbit:window.__test.primaryState().orbit}
          if(steer!=='auto'){
            window.__ai(0)
            document.body.dispatchEvent(new KeyboardEvent('keydown',{code:steer,bubbles:true}))
          }
        }
        if(steer&&window.time>=421000)break
        if(s.ST==='over'||(sector?s.sectorCleared:s.wave>=8))break
        if(sector&&s.elite!=null){
          const f=window.__test.boss()
          if(f){
            // 선택 우선순위와 실제로 보스전에 들고 간 장비를 구분한다.
            if(encounters.at(-1)?.w!==s.wave)encounters.push({
              type:f.type,w:s.wave,hp:s.hp,t:s.t,lvl:s.lvl,
              weapons:window.__test.primaryState(),phases:[],stages:[]
            })
            const boss=encounters.at(-1)
            if(f.phase&&!boss.phases.includes(f.phase))boss.phases.push(f.phase)
            const stage=s.eliteStage
            if(stage!=null&&!boss.stages.includes(stage))boss.stages.push(stage)
          }
        }
        if(s.ST==='levelup'){
          const cards=[...document.querySelectorAll('#cards .card')]
          const primary=s.plvs.pulse>=6?['rapid','w_pulse']:['w_pulse','rapid']
          const order=policy==='orbit'?['orbit','power','regen','barrier','rapid','hull','w_pulse','amp']:
            policy==='escort'?['homing','regen','barrier','rapid','hull','amp','w_pulse','power','orbit']:
            policy==='evo'?[...primary,'homing','power','orbit','barrier','hull']:
            ['barrier','hull','regen','w_pulse','power','rapid','orbit']
          const evolve=policy==='evo'&&cards.find(c=>c.querySelector('.unlock'))
          const pick=evolve||order.map(id=>cards.find(c=>c.dataset.upgrade===id)).find(Boolean)||cards[0]
          if(cards.some(c=>c.dataset.upgrade==='orbit'))orbitOffers.push({wave:s.wave,chosen:pick.dataset.upgrade==='orbit'})
          picks.push(pick.dataset.upgrade)
          pick.click()
        }else if(s.ST==='reward')document.getElementById('rwCont').click()
        else window.tick(window.time+=40)
      }
      const {wave,ST,t,sectorCleared,elitesKilled,kills,leaks,salvRun,plvs}=window.__slice.state
      const {evos,hurts,leaks:breaches,surges}=window.__metrics()
      const damage={}
      for(const h of [...hurts,...breaches]){
        const log=damage[h.w]??={}
        const key=h.cause||'leak-'+h.enemy
        log[key]=(log[key]||0)+h.d
      }
      const fatal=ST==='over'&&!sectorCleared?window.__slice.state.lastDmg:null
      // 마지막 충돌의 실제 적 종류를 확인한다. 보스 등장 중에도 일반 적이 충돌할 수 있다.
      const contacts=hurts.filter(h=>h.cause==='ram').map(h=>({wave:h.w,t:h.t,enemy:h.enemy??null,damage:h.d}))
      return {entry,seed,policy,wave,ST,t,sectorCleared,encounters,orbitOffers,orbitLevel:window.__test.primaryState().orbit,damage,fatal,contacts,surges:surges.length,elitesKilled,kills,leaks,salvRun,pulse:plvs.pulse,
        parries:window.__slice.state.parries??null,hits:hurts.length,evos:evos.map(e=>e.k),picks}
    },{seed,policy,sector,music,checkMusic,steer})
    assert.deepEqual(errors,[])
    if(!html&&sector){
      for(const boss of data.encounters)assert(boss.stages.length>0,boss.type)
      if(data.sectorCleared){
        assert.equal(data.encounters.length,8)
        assert.equal(data.elitesKilled,8)
        assert.equal(data.encounters.at(-1).type,'gatekeeper')
      }
    }
    if(policy==='orbit')assert(data.orbitOffers.every(o=>o.chosen))
    if(sector&&music&&!steer)console.log(JSON.stringify(data))
    if(steer)assert(data.ST==='over'||(data.t>=354&&data.ST==='play'),JSON.stringify(data))
    else assert((sector?data.sectorCleared:data.wave===8)||data.ST==='over',JSON.stringify(data))
    return data
  }finally{await page.close()}
}

try{
  if(dodge){
    const plays=[]
    for(const key of ['auto','ArrowLeft','ArrowRight']){
      const run=await fly(2045,'orbit',null,true,key)
      assert(run.entry&&run.entry.wave===15&&run.entry.stage===2&&run.entry.orbit===2)
      if(plays.length)assert.deepEqual(run.entry,plays[0].entry)
      plays.push(run)
      console.log(key,run.entry,run.t,run.fatal??run.ST)
    }
    assert.equal(plays[0].fatal,'shot')
    assert.equal(plays[1].fatal,'shot')
    assert.equal(plays[2].ST,'play')
    assert(plays[2].t>plays[0].t)
  }else for(const html of compare?[compare,null]:[null]){
    for(const policy of policies){
      const rows=[]
      for(const seed of seeds){
        const on=await fly(seed,policy,html)
        if(checkMusic){
          const off=await fly(seed,policy,html,false)
          assert.deepEqual(off,on,'음악에 따른 전투 결과 변화 '+seed+' '+policy)
          console.log('음악 켜기·끄기 일치',seed,policy,on.wave,on.t,on.kills,on.picks.length)
        }
        rows.push(on)
      }
      const median=k=>{
        const xs=rows.map(r=>r[k]).sort((a,b)=>a-b)
        return (xs[Math.floor((xs.length-1)/2)]+xs[Math.floor(xs.length/2)])/2
      }
      console.log(JSON.stringify({version:html?'before':'current',policy,
        orbitEquipped:rows.filter(r=>r.orbitLevel>0).length,
        orbitMax:rows.filter(r=>r.orbitLevel===3).length,
        cleared:rows.filter(r=>r.sectorCleared).length,wave8:rows.filter(r=>r.wave>=8).length,boss:rows.filter(r=>r.elitesKilled).length,
        pulse6:rows.filter(r=>r.pulse>=6).length,vulcan:rows.filter(r=>r.evos.includes('vulcan')).length,
        median:Object.fromEntries(['wave','elitesKilled','t','kills','hits','leaks','salvRun'].map(k=>[k,median(k)]))}))
    }
  }
}finally{await browser.close()}

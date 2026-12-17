// WebKit에서 처음부터 8웨이브 진입, --sector는 사망이나 첫 구역 완주까지 진행한다. 화면·음향 품질과 사람 반응은 별도로 시험한다.
import { webkit } from 'playwright'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'

const base='http://127.0.0.1:3030/slice/'
const sector=process.argv.includes('--sector')
const chosen=process.argv.find(arg=>arg.startsWith('--seed='))
const selected=process.argv.find(arg=>arg.startsWith('--policy='))?.slice(9)
const policies=selected?[selected]:['evo','life']
assert(policies.every(p=>['evo','life','escort','orbit'].includes(p)))
const seeds=chosen?chosen.slice(7).split(',').map(Number):Array.from({length:12},(_,i)=>2044+i)
assert(seeds.every(seed=>Number.isInteger(seed)&&seed>0&&seed<2147483647))
const compare=process.argv.slice(2).find(arg=>!arg.startsWith('--'))
const browser=await webkit.launch()
async function fly(seed,policy,html){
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
    const data=await page.evaluate(({seed,policy,sector})=>{
      window.__norender=1
      window.seedRun(seed)
      document.getElementById('playBtn').click()
      window.__ai(3)
      const picks=[],encounters=[]
      for(let n=0;n<(sector?45000:6500);n++){
        const s=window.__slice.state
        if(s.ST==='over'||(sector?s.sectorCleared:s.wave>=8))break
        if(sector&&s.elite!=null){
          const f=window.__test.boss()
          if(f&&encounters.at(-1)?.type!==f.type)encounters.push({type:f.type,w:s.wave,hp:s.hp,t:s.t,lvl:s.lvl})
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
      return {seed,policy,wave,ST,t,sectorCleared,encounters,damage,fatal,contacts,surges:surges.length,elitesKilled,kills,leaks,salvRun,pulse:plvs.pulse,
        parries:window.__slice.state.parries??null,hits:hurts.length,evos:evos.map(e=>e.k),picks}
    },{seed,policy,sector})
    assert.deepEqual(errors,[])
    if(sector)console.log(JSON.stringify(data))
    assert((sector?data.sectorCleared:data.wave===8)||data.ST==='over',JSON.stringify(data))
    return data
  }finally{await page.close()}
}

try{
  for(const html of compare?[compare,null]:[null]){
    for(const policy of policies){
      const rows=[]
      for(const seed of seeds)rows.push(await fly(seed,policy,html))
      const median=k=>{
        const xs=rows.map(r=>r[k]).sort((a,b)=>a-b)
        return (xs[Math.floor((xs.length-1)/2)]+xs[Math.floor(xs.length/2)])/2
      }
      console.log(JSON.stringify({version:html?'before':'current',policy,
        cleared:rows.filter(r=>r.sectorCleared).length,wave8:rows.filter(r=>r.wave>=8).length,boss:rows.filter(r=>r.elitesKilled).length,
        pulse6:rows.filter(r=>r.pulse>=6).length,vulcan:rows.filter(r=>r.evos.includes('vulcan')).length,
        median:Object.fromEntries(['wave','elitesKilled','t','kills','hits','leaks','salvRun'].map(k=>[k,median(k)]))}))
    }
  }
}finally{await browser.close()}

// WebKit에서 7웨이브를 건너뛰지 않고 진행한다. 화면·음향 품질과 사람 반응은 별도로 시험한다.
import { webkit } from 'playwright'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'

const base='http://127.0.0.1:3030/slice/'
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
    const data=await page.evaluate(({seed,policy})=>{
      window.__norender=1
      window.seedRun(seed)
      document.getElementById('playBtn').click()
      window.__ai(3)
      const picks=[]
      for(let n=0;n<6500;n++){
        const s=window.__slice.state
        if(s.ST==='over'||s.wave>=8)break
        if(s.ST==='levelup'){
          const cards=[...document.querySelectorAll('#cards .card')]
          const primary=s.plvs.pulse>=6?['rapid','w_pulse']:['w_pulse','rapid']
          const order=policy==='evo'?[...primary,'homing','power','orbit','barrier','hull']:
            ['barrier','hull','regen','w_pulse','power','rapid','orbit']
          const evolve=policy==='evo'&&cards.find(c=>c.querySelector('.unlock'))
          const pick=evolve||order.map(id=>cards.find(c=>c.dataset.upgrade===id)).find(Boolean)||cards[0]
          picks.push(pick.dataset.upgrade)
          pick.click()
        }else if(s.ST==='reward')document.getElementById('rwCont').click()
        else window.tick(window.time+=40)
      }
      const {wave,ST,t,elitesKilled,kills,leaks,salvRun,plvs}=window.__slice.state
      const {evos,hurts}=window.__metrics()
      return {seed,policy,wave,ST,t,elitesKilled,kills,leaks,salvRun,pulse:plvs.pulse,
        hits:hurts.length,evos:evos.map(e=>e.k),picks}
    },{seed,policy})
    assert.deepEqual(errors,[])
    assert(data.wave===8||data.ST==='over',JSON.stringify(data))
    return data
  }finally{await page.close()}
}

try{
  for(const html of process.argv[2]?[process.argv[2],null]:[null]){
    for(const policy of ['evo','life']){
      const rows=[]
      for(let seed=2044;seed<2056;seed++)rows.push(await fly(seed,policy,html))
      const median=k=>{
        const xs=rows.map(r=>r[k]).sort((a,b)=>a-b)
        return (xs[5]+xs[6])/2
      }
      console.log(JSON.stringify({version:html?'before':'current',policy,
        wave8:rows.filter(r=>r.wave===8).length,boss:rows.filter(r=>r.elitesKilled).length,
        pulse6:rows.filter(r=>r.pulse>=6).length,vulcan:rows.filter(r=>r.evos.includes('vulcan')).length,
        median:Object.fromEntries(['t','kills','hits','leaks','salvRun'].map(k=>[k,median(k)]))}))
    }
  }
}finally{await browser.close()}

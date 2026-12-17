// WebKit과 오프라인 검수용 복사본에서 같은 조향과 카드 선택을 사용한다.
// --late는 장비와 구간을 강제로 설정한다. 난이도·생존성 판정에 쓰지 않는다.
import {webkit} from 'playwright'
import {fileURLToPath} from 'node:url'
import {writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'

function pilot(late){
const out=(...v)=>console.log('TEST '+v.join(' '))
const target=+new URLSearchParams(location.search).get('seconds')*1000
let done=false,last=0,elapsed=0,report=0,samples=[],all=[],next=0,started=false,phase='',prev=false
const stats=s=>{s.sort((a,b)=>a-b);const ms=p=>s[Math.ceil(p*s.length)-1]?.toFixed(1);return ['n='+s.length,'p50='+ms(.5),'p95='+ms(.95),'max='+ms(1)].join(' ')}
function loop(now){
 if(done)return
 requestAnimationFrame(loop)
 if(!window.__slice||!window.__ai)return
 if(!started){started=true;out('start',innerWidth,innerHeight,devicePixelRatio);document.getElementById('playBtn').click();__ai(3);return}
 const s=__slice.state
 if(late&&s.ST==='play'&&s.t<10&&s.t>0.35){
  __test.maxAllWeapons()
  __test.setT(800.25)
  out('LATE',JSON.stringify(__test.primaryState()))
 }
 if(s.ST!==phase){out('state',s.ST,s.t,s.wave,s.kills);phase=s.ST;next=now+(s.ST==='over'?2000:330)}
 if(prev&&s.ST==='play'&&s.t>0){let dt=now-last;elapsed+=dt;samples.push(dt);all.push(dt)}
 last=now;prev=s.ST==='play'
 if(elapsed-report>=15000){out('sample',Math.round(elapsed/1000),s.wave,s.t,stats(samples),[...document.querySelectorAll('canvas')].filter(c=>c.clientWidth>0).map(c=>c.width+'x'+c.height).join(','));report=elapsed;samples=[]}
 if(elapsed>=target){done=true;window.flightDone=true;out('DONE',Math.round(elapsed/1000),stats(all));return}
 if(now<next)return
 next=now+250
 if(s.ST==='levelup'){
  const cards=[...document.querySelectorAll('#cards .card')]
  const best=['w_pulse','rapid','barrier','power','regen','hull','homing','orbit'].map(id=>cards.find(c=>c.dataset.upgrade===id)).find(Boolean)
  ;(cards.find(c=>c.querySelector('.unlock'))||best||cards[0])?.click()
 }else if(s.ST==='reward')document.getElementById('rwCont').click()
 else if(s.ST==='over'){document.getElementById('retryBtn').click();__ai(3)}
}
out('init');requestAnimationFrame(loop)
}
const option=k=>process.argv.includes(k)?process.argv[process.argv.indexOf(k)+1]:null
const late=process.argv.includes('--late')
const seconds=Number(option('--seconds')||60)
assert(seconds>=1&&seconds<=3600)
const source='('+pilot+')('+late+')'
if(option('--fixture')){
 writeFileSync(option('--fixture'),source)
}else{
 const base='http://127.0.0.1:3030/slice/'
 const browser=await webkit.launch()
 try{
  const page=await browser.newPage({viewport:{width:880,height:411},isMobile:true,hasTouch:true,deviceScaleFactor:2.625})
  const errors=[]
  let jumps=0
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{
   if(m.type()==='error')errors.push(m.text().slice(0,120))
   if(m.text().startsWith('TEST LATE'))jumps++
   if(m.text().startsWith('TEST '))console.log(m.text().slice(0,150))
  })
  await page.route('**/*',r=>{
   const url=new URL(r.request().url())
   if(!url.href.startsWith(base))return r.abort()
   const name=url.pathname.slice('/slice/'.length)||'index.html'
   if(!/^[\w-]+\.\w+$/.test(name))return r.abort()
   return r.fulfill({path:fileURLToPath(new URL('../../slice/'+name,import.meta.url))})
  })
  await page.addInitScript(()=>{let fixed=2045;Math.random=()=>((fixed=fixed*16807%2147483647)/2147483647)})
  await page.goto(base+'?dev&seconds='+seconds)
  await page.addScriptTag({content:source})
  await page.waitForFunction(()=>window.flightDone,null,{polling:500,timeout:seconds*1600+30000})
  assert.equal(jumps>0,late)
  assert.deepEqual(errors,[])
 }finally{await browser.close()}
}

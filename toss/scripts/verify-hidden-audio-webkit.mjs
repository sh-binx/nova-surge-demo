// 화면을 떠나면 소리 장치까지 쉬고, 돌아오면 같은 음량으로 깨어난다.
import {webkit} from 'playwright'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'

const root=new URL('../../slice/',import.meta.url),base='http://127.0.0.1:3030/slice/'
const browser=await webkit.launch()
try{
 const page=await browser.newPage({viewport:{width:844,height:390},isMobile:true,hasTouch:true}),errors=[]
 page.on('pageerror',e=>errors.push(e.message))
 await page.route('**/*',r=>{
  const url=new URL(r.request().url()),name=url.pathname.slice('/slice/'.length)||'index.html'
  if(!url.href.startsWith(base)||!/^[\w-]+\.\w+$/.test(name))return r.abort()
  return r.fulfill({path:fileURLToPath(new URL(name,root))})
 })
 await page.goto(base+'?dev')
 await page.tap('#playBtn')
 const audio=()=>page.evaluate(()=>[__test.audio.ac.state,__test.audio.master.gain.value])
 const settle=(state,level)=>page.waitForFunction(([s,g])=>__test.audio.ac.state===s&&(g===null||Math.abs(__test.audio.master.gain.value-g)<.02),[state,level],{timeout:3000})
 const hide=on=>page.evaluate(on=>{
  Object.defineProperty(document,'hidden',{configurable:true,get:()=>on})
  Object.defineProperty(document,'visibilityState',{configurable:true,get:()=>on?'hidden':'visible'})
  document.dispatchEvent(new Event('visibilitychange'))
 },on)
 await settle('running',1)
 await hide(true);await settle('suspended',null)
 const rest=(await audio())[1]
 assert(rest<.05,'소리를 줄인 뒤에 쉰다 '+rest)
 await hide(false);await settle('running',1)
 for(let i=0;i<20;i++){await hide(true);await page.waitForTimeout(i*20);await hide(false)}
 await settle('running',1)
 await page.waitForTimeout(300)
 assert.equal((await audio())[0],'running','빠르게 오가도 돌아온 뒤 멈추지 않는다')
 await page.evaluate(()=>{__test.audio.muted=true});await hide(true);await settle('suspended',null);await hide(false)
 await page.waitForTimeout(300)
 assert.equal((await audio())[0],'suspended','소리를 끈 채 돌아오면 깨우지 않는다')
 assert.deepEqual(errors,[])
 console.log('화면 이탈과 복귀의 소리 확인 통과')
}finally{await browser.close()}

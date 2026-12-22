// 보스 등장 그림이 띠 가운데에 온전히 들어오는지 잰다. 동작 줄이기를 켠 기기는 애니메이션 없이 같은 자리에 둔다.
// 포털 원본을 3031에서 띄운 뒤 실행한다.
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
const {webkit}=createRequire(import.meta.url)('playwright')
const browser=await webkit.launch(),errors=[]
try{
 for(const reducedMotion of ['reduce','no-preference'])for(const [width,height] of [[844,390],[1280,720],[390,844]]){
  const page=await browser.newPage({viewport:{width,height},reducedMotion})
  page.on('pageerror',e=>errors.push(e.message))
  await page.goto((process.env.NOVA_BASE||'http://127.0.0.1:3031/')+'?dev')
  await page.waitForFunction(()=>window.__test)
  await page.click('#playBtn')
  const off=[]
  for(const kind of ['warden','elite','monarch','hive','twin','minelayer','aegis','gatekeeper']){
   await page.evaluate(k=>{__test.setHp(100);__test.bossCue(k)},kind)
   await page.waitForFunction(()=>{const i=document.querySelector('#bossIn img');return i.complete&&i.naturalWidth>0})
   await page.waitForTimeout(reducedMotion==='reduce'?60:1000)
   const r=await page.evaluate(()=>{
    const i=document.querySelector('#bossIn img').getBoundingClientRect(),b=document.querySelector('#bossIn').getBoundingClientRect()
    return {on:!document.querySelector('#bossIn').classList.contains('off'),shift:(i.top+i.height/2-b.top-b.height/2)/b.height,bottom:(i.bottom-b.bottom)/b.height}
   })
   if(!r.on||Math.abs(r.shift)>.2||r.bottom>.16)off.push([kind,+r.shift.toFixed(2),+r.bottom.toFixed(2)])
  }
  console.log(reducedMotion,width+'x'+height,off.length?'벗어남 '+JSON.stringify(off):'여덟 보스 정상')
  if(off.length)errors.push(reducedMotion+' '+width)
  await page.close()
 }
 assert.deepEqual(errors,[])
}finally{await browser.close()}

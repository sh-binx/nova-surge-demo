// 값이 그대로인 전투 화면 글자를 매 화면 다시 쓰지 않는지 센다.
// WebKit은 같은 글자를 써도 그 묶음 전체를 새로 그려, 몇 분 뒤 PC에서 화면 간격이 두세 배로 늘었다.
// 포털 원본을 3031에서 띄운 뒤 실행한다.
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
const {webkit}=createRequire(import.meta.url)('playwright')
const browser=await webkit.launch(),errors=[]
try{
 const page=await browser.newPage({viewport:{width:1280,height:720}})
 page.on('pageerror',e=>errors.push(e.message))
 await page.goto((process.env.NOVA_BASE||'http://127.0.0.1:3031/')+'?dev')
 await page.waitForFunction(()=>window.__test)
 await page.click('#playBtn')
 await page.waitForTimeout(1500)
 const count=()=>page.evaluate(()=>new Promise(done=>{
  const name=n=>{const e=n.nodeType===3?n.parentNode:n;return e.id||e.parentNode.id+' '+e.tagName},writes={}
  const seen=new Map(),watch=new MutationObserver(list=>{
   for(const target of new Set(list.map(r=>r.target))){
    const text=target.textContent,k=name(target)
    // 직전과 같은 글자로 바뀌었다면 다시 쓰기만 한 것이다
    if(seen.get(target)===text)writes[k]=(writes[k]||0)+1
    seen.set(target,text)
   }})
  watch.observe(document.getElementById('ui'),{subtree:true,childList:true,characterData:true})
  let frames=0;requestAnimationFrame(function tick(){__test.setHp(100);if(++frames<240)return requestAnimationFrame(tick);watch.disconnect();done(writes)})
 }))
 const flight=await count()
 console.log('비행 240화면, 같은 글자 다시 쓰기',JSON.stringify(flight))
 await page.evaluate(()=>__test.bossCue('warden'))
 await page.waitForFunction(()=>document.getElementById('ebar').style.display==='block')
 const boss=await count()
 console.log('보스전 240화면, 같은 글자 다시 쓰기',JSON.stringify(boss))
 for(const [k,n] of [...Object.entries(flight),...Object.entries(boss)])if(n>4)errors.push(k+' '+n)
 // 무전 자막은 보스 이름·체력과 같은 자리라 보스전 동안 나오지 않는다
 assert.equal(await page.evaluate(()=>document.getElementById('radio').className),'off','보스전 중 무전')
 // 막대는 배율로 줄고, 값이 바뀌면 바로 따라온다
 await page.evaluate(()=>__test.bossHp(.5));await page.waitForTimeout(900)
 const part=await page.evaluate(()=>[...document.querySelectorAll('#ebar .hull i')].map(e=>e.getBoundingClientRect().width/e.parentNode.getBoundingClientRect().width))
 console.log('보스 체력 절반일 때 막대',part.map(n=>n.toFixed(2)).join(' '))
 assert.ok(part.every(n=>n>.4&&n<.52),'보스 막대 '+part)
 const live=await page.evaluate(()=>new Promise(done=>{__test.setHp(41);requestAnimationFrame(()=>requestAnimationFrame(()=>done(+document.getElementById('hpn').textContent)))}))
 console.log('체력 41로 바꾼 뒤 표시',live)
 await page.waitForTimeout(300)
 const bar=await page.evaluate(()=>{const i=document.getElementById('hpb');return i.getBoundingClientRect().width/i.parentNode.getBoundingClientRect().width-Number(document.getElementById('hpn').textContent)/100})
 assert.ok(Math.abs(bar)<.06,'체력 막대와 숫자 차이 '+bar)
 assert.ok(live>0&&live<=41,'바뀐 체력 표시 '+live)
 assert.deepEqual(errors,[])
}finally{await browser.close()}

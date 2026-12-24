// WebKit 전용. 40번째 웨이브의 격추부터 피격, 재시작, 저장값 복원까지 실제 처리기를 실행한다.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import ts from 'typescript'
import {webkit} from 'playwright'

const base='http://127.0.0.1:3030/slice/'
const root=new URL('../../slice/',import.meta.url)
const html=readFileSync(new URL('index.html',root),'utf8').replace('if(DEV)window.__test={',`
if(DEV)window.sectorTest={
 pause:pauseGame,resume:resumeGame,
 clear(wave){
  S.wave=wave;S.t=wave*30
  __test.spawnBoss('gatekeeper')
  kill(foes.find(f=>f.boss))
  return {bonus:S.clearBonus,visible:!$('victory').classList.contains('off'),title:$('victory').textContent}
 },
 end(drone){
  S.wave++;S.hp=1;S.invUntil=S.leakIf=0
  const old=META.salv
  // 훈장·명예 상금은 잔액에만 들어가고 점수에는 들어가지 않는다.
  const earned=S.salvRun,had=S.honors.length
  const raw=S.kills*10+(S.wave-1)*1000+S.comboMax*40+Math.round(earned-S.honorPay)
  if(drone)leak({type:'drone',m:{position:{x:0,z:0}}})
  else hurt(5,950,0,'wall')
  return {old,earned,raw,late:S.honors.slice(had).reduce((n,nm)=>n+HONORS.find(h=>h.nm===nm).pay,0)}
 },
 state:()=>({ST,best:PBEST,balance:META.salv,bonus:S.clearBonus,cleared:S.sectorCleared,
  wave:S.wave,hint:BANNER?.sub,carried:S.salvRun,visible:!$('victory').classList.contains('off')})
}
if(DEV)window.__test={`)
// 토스 쪽 실제 번역기와 사전을 네트워크 없이 불러온다.
const i18n=name=>readFileSync(new URL('../src/i18n/'+name,import.meta.url),'utf8')
const translator=ts.transpile(i18n('translate.ts').replace("import ko from './ko.json'",'const ko='+i18n('ko.json'))
 .replaceAll('export ',''),{target:ts.ScriptTarget.ES2022})
const browser=await webkit.launch()
try{
 for(const ko of [false,true])for(const [difficulty,width,height,repeated,drone] of [[0,320,568,false,true],[1,390,844,true,false],[2,568,320,false,false]]){
  const page=await browser.newPage({viewport:{width,height},isMobile:true,hasTouch:true})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.route('**/*',r=>{
   const u=new URL(r.request().url()),name=u.pathname.slice('/slice/'.length)
   if(!u.href.startsWith(base))return r.abort()
   if(!name)return r.fulfill({body:html,contentType:'text/html'})
   return /^[-\w]+\.\w+$/.test(name)?r.fulfill({path:fileURLToPath(new URL(name,root))}):r.abort()
  })
  await page.addInitScript(()=>{
   const raf=requestAnimationFrame
   window.requestAnimationFrame=cb=>cb.name==='frame'?1:raf(cb)
  })
  const state=()=>page.evaluate(()=>sectorTest.state())
  await page.goto(base+'?dev')
  if(ko)await page.addScriptTag({content:'{'+translator+';document.documentElement.lang="ko";installDomTranslation()}'})
  await page.locator('#diffSel [data-d="'+difficulty+'"]').evaluate(el=>el.click())
  await page.tap('#playBtn',{timeout:4000})
  const clear=await page.evaluate(()=>sectorTest.clear(40))
  const label=await page.locator('#victory').innerText()
  const clearBounds=await page.locator('#victory').evaluate(n=>Array.from(n.children,child=>{
   const r=child.getBoundingClientRect()
   return [r.left,r.top,innerWidth-r.right,innerHeight-r.bottom]
  }))
  assert.ok(Math.min(...clearBounds.flat())>=-.5,JSON.stringify(clearBounds))
  if(ko)assert.ok(await page.locator('.clear-title').evaluate(n=>n.clientHeight<1.5*parseFloat(getComputedStyle(n).lineHeight)))
  const bonus=[20000,25000,37500][difficulty]
  const formatted=bonus.toLocaleString('en-US')
  assert.equal(clear.visible,true)
  assert.equal(clear.bonus,25000)
  if(process.env.SHOTS)await page.screenshot({path:process.env.SHOTS+'/clear'+(ko?'ko':'')+width+'.png'})
  if(repeated){
   await page.evaluate(()=>sectorTest.pause())
   assert.equal((await state()).visible,false)
   await page.evaluate(()=>sectorTest.resume())
   const again=await page.evaluate(()=>sectorTest.clear(80))
   assert.equal(again.bonus,25000)
   assert.equal(again.visible,true) // 80웨이브는 닫히지 않는 문이 닫히는 때다
   assert.match(await page.locator('.clear-title').textContent(),ko?/문이 닫혔습니다/:/THE DOOR IS SHUT/)
  }
  const {old,earned,raw,late}=await page.evaluate(d=>sectorTest.end(d),drone)
  const over=await state()
  const text=await page.locator('#overStats').innerText()
  console.log(width,late,JSON.stringify(over),text.replace(/\s+/g,' '))
  if(process.env.SHOTS)await page.screenshot({path:process.env.SHOTS+'/over'+(ko?'ko':'')+width+'.png'})
  assert.equal(over.visible,false)
  assert.equal(over.ST,'over')
  assert.ok(earned>0)
  assert.equal(over.balance,old+earned+late) // 비행이 끝나며 새로 얻은 명예 상금까지 한 번만 더한다.
  assert.equal(over.best,Math.round(raw*[.8,1,1.5][difficulty])+bonus)
  assert.equal(await page.locator('.result-score').innerText(),over.best.toLocaleString('en-US'))
  assert.ok(label.includes((ko?'클리어 보너스 +':'CLEAR BONUS +')+formatted))
  assert.ok(text.includes(repeated?'40:00':'20:00'))
  assert.ok(text.includes(ko?'섹터 클리어':'SECTOR CLEARED'))
  assert.ok(text.includes('+'+formatted))
  assert.match(text,ko?(drone?/표시된 드론/:/탄벽 피격/):drone?/intercept marked drones/i:/aim for the gap/i)
  const bounds=await page.locator('#overStats,.flightActions,#retryBtn').evaluateAll(nodes=>nodes.map(n=>{
   const r=n.getBoundingClientRect()
   return [r.left,r.top,innerWidth-r.right,innerHeight-r.bottom]
  }))
  assert.ok(Math.min(...bounds.flat())>=-.5,JSON.stringify(bounds))
  await page.tap('#retryBtn',{timeout:4000})
  const retry=await state()
  // 마지막 관문을 깬 뒤에는 닫히지 않는 문에서 다시 출발하고, 그 비행에는 섹터 클리어 보너스가 다시 붙지 않는다.
  assert.deepEqual([retry.ST,retry.wave,retry.bonus,retry.cleared,retry.carried,retry.balance,retry.best],
   ['levelup',41,0,true,0,over.balance,over.best])
  await page.reload()
  await page.waitForFunction(()=>window.sectorTest!==undefined)
  const restored=await state()
  assert.deepEqual([restored.balance,restored.best],[over.balance,over.best])
  assert.deepEqual(errors,[])
  await page.close()
 }
}finally{await browser.close()}

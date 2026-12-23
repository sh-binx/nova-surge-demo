// 테스트 AIT에서 기기와 SDK 쓰기를 동시에 거부하고 격납고 기록을 대조한다.
import {readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'
import {webkit} from 'playwright'
import {verifyAit} from './verify-ait.mjs'

const read=ext=>readFileSync(new URL('../out/nova-surge.test.'+ext,import.meta.url))
const files=verifyAit(read('ait'),JSON.parse(read('json')),'test')
const scripts=Object.keys(files).filter(n=>n.endsWith('.js')).map(n=>Buffer.from(files[n]).toString()).join('')
assert(scripts.includes('ait-ad-test-rewarded-id')&&!scripts.includes('ait.v2.live.'),'테스트 광고만 허용')
const origin='http://127.0.0.1:3030'
const types={html:'text/html; charset=utf-8',css:'text/css',js:'application/javascript',woff2:'font/woff2',
  glb:'model/gltf-binary',webp:'image/webp',wav:'audio/wav',mp3:'audio/mpeg'}
const browser=await webkit.launch()
try{
 const page=await browser.newPage({viewport:{width:844,height:390},hasTouch:true,isMobile:true})
 page.setDefaultTimeout(10000)
 const errors=[]
 page.on('pageerror',e=>errors.push([e.name,e.stack?.split('\n')[0]?.slice(0,120)]))
 page.on('console',m=>{if(m.type()==='error')errors.push('콘솔 오류')})
 await page.addInitScript({path:fileURLToPath(new URL('../e2e/mock-sdk.js',import.meta.url))})
 // GLB 내부 텍스처는 WebKit이 생성한 blob URL로 읽는다. HTTP 요청은 전부 여기서 처리한다.
 await page.route(/^https?:/,route=>{
  const u=new URL(route.request().url()),name=u.pathname.slice(1)||'index.html'
  const data=files['sources/'+name]
  if(u.origin!==origin||!data){errors.push('외부 또는 누락 요청');return route.abort()}
  return route.fulfill({body:Buffer.from(data),contentType:types[name.split('.').pop()]})
 })
 // 저장 훅은 GLB 텍스처보다 먼저 준비된다. 표시할 기체가 뜨기 전에 탭을 다시 로드하지 않는다.
 const ready=async()=>page.waitForFunction(()=>{
   const ship=window.__hangar?.state()
   return !!window.__toss&&ship?.ready&&ship.cur===ship.sel
 })
 await page.goto(origin+'/?dev')
 await ready()
 const fleet=()=>page.evaluate(()=>{const {sel,salv,up}=__hangar.state();return [sel,salv,up.B.hull]})
 const replay=async()=>{await page.reload();await ready();await page.evaluate(()=>__NS_PF.flushAll())}
 const account=()=>page.evaluate(()=>JSON.parse(__mock.store()['u:mockUserHash01:ns2_meta']).salv)
 await page.evaluate(async()=>{
   __test.setSalv(6400)
   await __NS_PF.flushAll()
 })
 assert.equal(await account(),6400)
 await page.addInitScript(()=>{
   const write=Storage.prototype.setItem
   Storage.prototype.setItem=function(k,v){
     if(this===localStorage&&k!=='__mockTossStorage'&&sessionStorage.getItem('full'))throw new DOMException('full','QuotaExceededError')
     return write.call(this,k,v)
   }
 })
 await page.evaluate(()=>sessionStorage.setItem('full','1'))
 await replay()
 const back=()=>page.evaluate(()=>__mock.back())
 const modal=page.locator('#aitExit')
 const info=modal.locator('#aitExitInfo')
 const retry=modal.locator('[data-a=retry]')
 const warning=async()=>{
   await back()
   await modal.waitFor()
   assert.match(await info.textContent(),/저장되지 않았/)
   assert.equal(await modal.locator('[data-a=exit]').textContent(),'그대로 종료')
   assert(await retry.isVisible())
 }
 async function buyWithStorageBlocked(){
   await page.evaluate(()=>{
     const storage=__TOSS_SDK__.Storage
     const set=storage.setItem.bind(storage)
     storage.setItem=async(k,v)=>{
       if(k.endsWith(':ns2_meta')&&!window.canWrite)throw Error('모의 쓰기 거부')
       return set(k,v)
     }
   })
   const shown=async()=>page.waitForFunction(()=>__hangar.state().ready)
   await page.tap('#hangarBtn')
   await shown()
   await page.tap('#hNext')
   await shown()
   await page.tap('#hBuy')
   await page.tap('[data-up=hull]')
   await page.tap('#hSel')
   await page.evaluate(()=>__NS_PF.flushAll())
   const purchased=['B',0,1]
   assert.deepEqual(await fleet(),purchased)
   assert.equal(await account(),6400)
   return purchased
 }
 if(process.argv.includes('--latency')){
   await page.evaluate(async()=>{
     const storage=__TOSS_SDK__.Storage
     const set=storage.setItem.bind(storage)
     window.requests=0
     storage.setItem=async(k,v)=>{
       if(!k.endsWith(':ns2_meta'))return set(k,v)
       if(++window.requests===1)await new Promise((_,reject)=>window.deny=()=>reject(Error('저장 지연')))
       else throw Error('재요청 차단')
     }
     __test.setSalv(6270)
   })
   await page.waitForFunction(()=>!!window.deny)
   await warning()
   await retry.tap()
   await retry.tap()
   await page.waitForFunction(()=>!document.querySelector('#aitExit [data-a=retry]').hasAttribute('aria-disabled'))
   await retry.tap()
   await page.evaluate(async()=>{window.deny();await __NS_PF.flushAll()})
   assert.deepEqual(await page.evaluate(()=>[window.requests,__mock.closed]),[1,false])
   assert.equal(await account(),6400)
   // 기기 공간만 복구한다. 계정이 계속 실패해도 기기 사본을 남겨 다음 접속 때 동기화한다.
   await page.evaluate(()=>sessionStorage.removeItem('full'))
   await retry.tap()
   await page.waitForFunction(()=>document.querySelector('#aitExitInfo').textContent.includes('이 기기에'))
   await page.evaluate(()=>__NS_PF.flushAll())
   assert.equal(await account(),6400)
   assert.equal(await page.evaluate(()=>window.requests),2)
   await replay()
   assert.equal(await account(),6270)
   assert.deepEqual(await fleet(),['A',6270,0])
   console.log('지연 중 재시도 3회, 요청 1회 유지, 기기 보관 후 계정 동기화 통과')
 }else if(process.argv.includes('--read-loss')){
   const purchased=await buyWithStorageBlocked()
   // 계정 쓰기와 기기 저장이 실패한 채로 같은 탭에서 재접속한다.
   await page.evaluate(()=>sessionStorage.setItem('offline','1'))
   await replay()
   assert.deepEqual(await fleet(),purchased,'같은 계정의 탭 복구')
   // 함대 없이 소리 설정만 남은 다른 조종사에게 첫 조종사의 기체나 잔액을 넘기지 않는다.
   await page.evaluate(()=>{
     sessionStorage.setItem('pilot2','1')
     sessionStorage.setItem('ns2_pending_u:secondPilot:ns2_mus',JSON.stringify({base:'1',value:'0'}))
   })
   await replay()
   assert.deepEqual(await fleet(),['A',0,0])
   assert(await page.evaluate(()=>__NS_PF.temporarySession))
   await back()
   await modal.waitFor()
   assert.match(await info.textContent(),/임시 플레이/)
   assert(!await retry.isVisible())
   await page.keyboard.press('Escape')
   await page.evaluate(()=>{sessionStorage.removeItem('offline');sessionStorage.removeItem('full')})
   await replay()
   assert.equal((await fleet())[0],'A')
   await page.evaluate(async()=>{__test.setSalv(350);await __NS_PF.flushAll()})
   await page.evaluate(()=>{
     sessionStorage.removeItem('pilot2')
     sessionStorage.setItem('full','1')
     sessionStorage.setItem('offline','1')
   })
   await replay()
   assert.deepEqual(await fleet(),purchased,'기기의 마지막 계정이 달라도 현재 계정의 탭 사본만 복구')
   await page.evaluate(()=>__test.setSalv(170))
   await warning()
   await page.keyboard.press('Escape')
   await replay()
   assert.deepEqual(await fleet(),['B',170,1],'오프라인 추가 획득분 유지')
   assert.equal(await account(),6400)
   await page.evaluate(()=>{sessionStorage.removeItem('full');sessionStorage.removeItem('offline')})
   await replay()
   assert.equal(await account(),170)
   assert.deepEqual(await fleet(),['B',170,1])
   await page.evaluate(()=>sessionStorage.setItem('pilot2','1'))
   await replay()
   assert.deepEqual(await fleet(),['A',350,0])
   assert.deepEqual(errors,[])
   console.log('계정 변경과 읽기 중단 뒤 임시 구매·강화·추가 자원, 두 계정 동기화 통과')
 }else{
   const purchased=await buyWithStorageBlocked()
   // 격납고의 뒤로가기는 시작 화면으로 돌아가고, 저장 안 된 기록 경고는 그다음 종료 확인에서 뜬다.
   await back()
   await page.waitForFunction(()=>__slice.state.ST==='start')
   assert.equal(await modal.count(),0)
   await warning()
   await page.setViewportSize({width:568,height:320})
   await page.waitForFunction(()=>innerWidth===568)
   await page.keyboard.press('Shift+Tab')
   assert(await retry.evaluate(b=>b===document.activeElement))
   await page.keyboard.press('Enter')
   await page.waitForFunction(()=>document.querySelector('#aitExitInfo').textContent.includes('저장하지 못'))
   assert.equal(await account(),6400)
   assert(!await page.evaluate(()=>__mock.closed))
   const fits=()=>modal.locator('button:visible').evaluateAll(buttons=>buttons.every(b=>{
    const r=b.getBoundingClientRect()
    return r.height>=44&&r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight&&b.scrollWidth<=b.clientWidth
   }))
   assert(await fits())
   if(process.env.SHOTS)await page.screenshot({path:process.env.SHOTS+'/save.png'})
   await page.keyboard.press('Escape')
   assert.equal(await modal.count(),0)
   // 임시본이 남은 탭에서 계정을 바꿔도 다른 조종사에게 기체·강화를 적용하지 않는다.
   await page.evaluate(()=>sessionStorage.setItem('pilot2','1'))
   await replay()
   const other=await fleet()
   assert.equal(other[0],'A')
   assert.equal(other[2],0)
   assert.equal(await account(),6400)
   await page.evaluate(()=>sessionStorage.removeItem('pilot2'))
   await replay()
   assert.deepEqual(await fleet(),purchased)
   assert.equal(await account(),0)
   console.log('구입·강화·선택, 재시도 실패, 계정 분리, 같은 탭 계정 복구 통과')

   // 이번에는 탭 보관까지 거부한다. 새로고침 전에 창에서 직접 재시도한다.
   await page.evaluate(async()=>{
     const orig=Storage.prototype.setItem
     Storage.prototype.setItem=function(k,v){
       if(this===sessionStorage&&k.startsWith('ns2_pending_'))throw Error('탭 저장 차단')
       return orig.call(this,k,v)
     }
     const storage=__TOSS_SDK__.Storage
     const set=storage.setItem.bind(storage)
     storage.setItem=async(k,v)=>{
       if(k.endsWith(':ns2_meta')&&!window.canWrite)throw Error('모의 쓰기 거부')
       return set(k,v)
     }
     __test.setSalv(170)
     await __NS_PF.flushAll()
   })
   await warning()
   await page.evaluate(()=>window.canWrite=true)
   await retry.tap()
   await page.waitForFunction(()=>document.querySelector('#aitExit [data-a=retry]').hidden)
   assert.match(await info.textContent(),/유지돼요/)
   assert.equal(await account(),170)
   assert(await fits())
   assert(!await page.evaluate(()=>__mock.closed))
   await back()
   await replay()
   assert.deepEqual(await fleet(),['B',170,1])
   console.log('탭 저장 차단, 직접 재저장, 재접속 후 잔액 170과 B 강화 유지')
 }
 assert.deepEqual(errors,[])
}finally{await browser.close()}

// 같은 포털을 두 번 열고 먼저 열린 화면이 다른 탭의 구매와 정산을 되돌리는지 확인한다.
import assert from 'node:assert/strict'
import {webkit} from 'playwright'
import {origin,prepareFlight} from './flight-page.mjs'

const browser=await webkit.launch()
const errors=[]
const hook=`
window.finishRun=(gold,quit)=>{
 S.salvRun=gold
 let sent
 const original=submitScore
 submitScore=(score,wave,diff)=>{sent=diff}
 try{if(quit)quitToMenu();else die()}finally{submitScore=original}
 return sent
}
window.readyFleet=true;
`
try{
 const ctx=await browser.newContext({viewport:{width:1280,height:720}})
 async function open(seed){
  const page=await ctx.newPage()
  page.setDefaultTimeout(8000)
  page.on('pageerror',e=>errors.push(e.message))
  await prepareFlight(page,{files:null,app:false,home:0,side:0,hook})
  if(seed)await page.addInitScript(()=>localStorage.ns2_meta=JSON.stringify({salv:10000,ships:{}}))
  await page.goto(origin)
  await page.waitForFunction(()=>window.readyFleet)
  return page
 }
 const a=await open(true),b=await open(false)
 const fleet=()=>b.evaluate(()=>{
  const {salv,ships,diff}=JSON.parse(localStorage.ns2_meta)
  return [salv,ships.owned.join(''),ships.sel,ships.up.B.hull,diff]
 })
 const hull='#hUps [data-up="hull"]'
 await a.click('#hangarBtn')
 await a.click('#hNext')
 await a.click('#hBuy')
 await a.click('#hSel')
 await a.click(hull)
 assert.deepEqual(await fleet(),[3600,'AB','B',1,1])
 await b.click('.dchip[data-d="2"]')
 assert.deepEqual(await fleet(),[3600,'AB','B',1,2],'난이도 변경 후 구매·강화 유지')
 await b.click('#hangarBtn')
 await a.click(hull)
 await b.click(hull)
 assert.deepEqual(await fleet(),[2960,'AB','B',2,2],'화면에 없던 상위 단계의 가격을 청구하지 않음')
 await b.click('#hBack')
 await b.click('#playBtn')
 await a.click(hull)
 await a.click('#hBack')
 await a.click('.dchip[data-d="0"]')
 await a.evaluate(()=>localStorage.ns2_best='99999')
 const sent=await b.evaluate(()=>finishRun(100,true))
 assert.equal(sent,2)
 assert.deepEqual(await fleet(),[2036,'AB','B',3,0])
 assert.equal(await b.evaluate(()=>localStorage.ns2_best),'99999')
 assert.equal(await b.getAttribute('.dchip.on','data-d'),'0')
 await b.click('#playBtn')
 await a.click('#playBtn')
 assert.equal(await a.evaluate(()=>finishRun(64,false)),0)
 assert.equal(await b.evaluate(()=>finishRun(12,false)),0)
 assert.deepEqual(await fleet(),[2112,'AB','B',3,0])
 // 이전 값이 보이는 상태에서 쓰기만 거부해도 방금 얻은 재화를 잃지 않는다.
 await b.evaluate(()=>{
  const set=Storage.prototype.setItem
  Storage.prototype.setItem=function(key,val){
   if(key==='ns2_meta'&&!window.allowSave)throw Error('쓰기 거부')
   return set.call(this,key,val)
  }
 })
 await b.click('#hgBtn2')
 await b.click('#hUps [data-up="thr"]')
 await b.evaluate(()=>{window.allowSave=true})
 await b.click('#hUps [data-up="ars"]')
 assert.deepEqual(await fleet(),[1312,'AB','B',3,0])
 assert.deepEqual(await b.evaluate(()=>{
  const up=JSON.parse(localStorage.ns2_meta).ships.up.B
  return [up.thr,up.ars]
 }),[1,1])
 assert.deepEqual(errors,[])
 console.log('포털 WebKit 2탭 통과',await fleet())
}finally{await browser.close()}

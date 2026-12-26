// 광고가 꺼진 지면(1차 공개·어린이용·차단기)에서 눌러도 소용없는 보상 단추가 보이지 않는지 확인한다.
// 사용: node toss/scripts/verify-portal-ads-webkit.mjs [화면을 남길 폴더]
import assert from 'node:assert/strict'
import {fileURLToPath} from 'node:url'
import {join} from 'node:path'
import {webkit} from 'playwright'

const slice=fileURLToPath(new URL('../../slice/',import.meta.url)),shots=process.argv[2],browser=await webkit.launch()
const sdk=`window.asked=[];window.CrazyGames={SDK:{init:async()=>{},environment:'crazygames',game:{},data:{getItem:()=>null,setItem(){}},
 ad:{requestAd(kind,cb){asked.push(kind);const r=window.reply;setTimeout(()=>{if(r==='shown'){cb.adStarted();setTimeout(cb.adFinished,60)}else cb.adError({code:r,message:r})},40)}}}}`
const errors=[]
const open=async({saved,size=[800,450],noSdk}={})=>{
 const page=await browser.newPage({viewport:{width:size[0],height:size[1]},locale:'en-US',hasTouch:size[0]<size[1]})
 page.on('pageerror',e=>errors.push(e.message))
 await page.route(/^https?:/,r=>{const u=new URL(r.request().url())
  if(u.href.includes('crazygames-sdk'))return noSdk?r.abort():r.fulfill({contentType:'text/javascript',body:sdk})
  return u.hostname==='127.0.0.1'?r.fulfill({path:join(slice,decodeURIComponent(u.pathname).replace(/^\/$/,'/index.html'))}):r.abort()})
 await page.addInitScript(saved=>{localStorage.setItem('ns2_mus','0');localStorage.setItem('ns2_sfx','0');if(saved!==null)localStorage.setItem('ns2_ads',saved)},saved??null)
 await page.goto('http://127.0.0.1:3031/?dev=1');await page.waitForFunction(()=>window.__test&&window.__begin);await page.waitForTimeout(400)
 return page
}
const visible=page=>page.evaluate(()=>['reviveAd','salvAd'].filter(id=>document.getElementById(id).getClientRects().length))
const crash=page=>page.evaluate(()=>{if(__slice.state.ST==='start')__begin();__test.setT(80);__die()})
const reply=(page,code)=>page.evaluate(code=>{window.reply=code},code)
const state=page=>page.evaluate(()=>[__slice.state.ST,asked.join(),localStorage.getItem('ns2_ads')])
const retry=async(page,want)=>{await page.click('#retryBtn');await page.waitForFunction(()=>__slice.state.ST==='play');assert.deepEqual(await state(page),want)}

try{
 // 처음 온 사람: 답을 모르는 첫 격추에서는 단추가 없고, 전면 광고의 답을 본 뒤에 정해진다.
 for(const [code,saved,shown] of [['adsDisabled','0',[]],['adsDisabledBasicLaunch','0',[]],['adblock','0',[]],['unfilled','1',['reviveAd']],['adCooldown','1',['reviveAd']],['shown','1',['reviveAd']],['other',null,[]]]){
  const page=await open();await reply(page,code);await crash(page)
  assert.deepEqual(await visible(page),[],code+': 확인 전에 보상 단추가 보임')
  await retry(page,['play','midgame',saved])
  await crash(page);assert.deepEqual((await visible(page)).slice(0,1),shown,code+': 두 번째 격추')
  await page.close()
 }
 // 다시 온 사람: 지난 결과로 시작하고, 막힌 것을 알면 그 자리에서 거두며 초점은 다시 출격으로 간다.
 {
  const page=await open({saved:'1'});await reply(page,'adsDisabled');await crash(page)
  assert((await visible(page)).includes('reviveAd'))
  await page.click('#reviveAd');await page.waitForFunction(()=>localStorage.getItem('ns2_ads')==='0')
  assert.deepEqual(await visible(page),[])
  assert.equal(await page.evaluate(()=>document.activeElement.id),'retryBtn')
  assert.deepEqual(await state(page),['over','rewarded','0'])
  await page.close()
 }
 // 보급에서 강화를 고른 뒤 하나 더 권하는 화면은 광고가 나오는 지면에서만 뜬다. 아니면 바로 비행으로 돌아간다.
 for(const saved of ['0','1']){
  const page=await open({saved});await page.evaluate(()=>{__begin();__test.setT(61)});await page.waitForTimeout(300)
  await page.evaluate(()=>__test.grab());await page.waitForFunction(()=>__slice.state.ST==='levelup')
  await page.waitForTimeout(600);await page.evaluate(()=>document.querySelector('#cards .card').click())
  await page.waitForFunction(want=>__slice.state.ST===want,saved==='1'?'reward':'play')
  if(saved==='1'){assert(await page.locator('#rwAd').isVisible());await page.click('#rwCont');await page.waitForFunction(()=>__slice.state.ST==='play')}
  await page.close()
 }
 // 단추가 빠진 결과 화면도 온전하다.
 for(const size of [[800,450],[907,510],[1280,720],[390,844],[844,390]]){
  const page=await open({saved:'0',size});await crash(page);await page.waitForTimeout(700)
  const box=await page.locator('#retryBtn').boundingBox()
  assert(box&&box.x>=0&&box.y>=0&&box.x+box.width<=size[0]&&box.y+box.height<=size[1]&&box.height>=40,'다시 출격 자리 '+size)
  if(shots)await page.screenshot({path:join(shots,`over-${size[0]}.png`)})
  await page.close()
 }
 // 광고 서비스가 없는 공개 시연판은 전처럼 짧은 안내로 대신한다.
 {
  const page=await open({noSdk:true});await crash(page);assert((await visible(page)).includes('reviveAd'))
  await page.click('#reviveAd');await page.waitForFunction(()=>__slice.state.ST==='play',null,{timeout:6000});await page.close()
 }
 assert.deepEqual(errors,[])
 console.log('광고가 꺼진 지면은 보상 단추 없음, 나오는 지면은 확인 뒤 표시, 결과 화면 다섯 크기 정상')
}finally{await browser.close()}

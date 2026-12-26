// 포털 제출 묶음을 압축 파일에서 바로 읽어 켠다. 포털이 틀에 넣는 크기에서 기체 여섯 대, 글자 크기, 바깥 요청, 광고와 진행 신호를 본다.
// 사용: node scripts/package-portal.mjs && node toss/scripts/verify-portal-package-webkit.mjs   (화면을 남기려면 폴더를 인자로)
import {readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'
import {unzipSync} from 'fflate'
import {webkit} from 'playwright'

const files=unzipSync(readFileSync(new URL('../../dist/nova-ace-submission.zip',import.meta.url))),shots=process.argv[2]
const origin='https://portal.invalid',types={html:'text/html; charset=utf-8',css:'text/css',glb:'model/gltf-binary',webp:'image/webp',mp3:'audio/mpeg',bin:'application/octet-stream'}
const sdk=`window.events=[];const game={addSettingsChangeListener(){}};for(const n of ['loadingStart','loadingStop','gameplayStart','gameplayStop'])game[n]=()=>events.push(n)
window.CrazyGames={SDK:{init:async()=>{},environment:'crazygames',game,ad:{requestAd:(k,c)=>{events.push('ad:'+k);c.adStarted();c.adFinished()}}}}`
const browser=await webkit.launch()
const run=async([w,h,touch])=>{
 const page=await browser.newPage({viewport:{width:w,height:h},hasTouch:touch,isMobile:touch,locale:'en-US'})
 page.setDefaultTimeout(12000)
 const errors=[],got=new Map();let first=0
 page.on('pageerror',e=>errors.push(e.message))
 await page.route(/^https?:/,r=>{
  const u=new URL(r.request().url())
  if(u.hostname==='sdk.crazygames.com')return r.fulfill({contentType:'text/javascript',body:sdk})
  const name=u.pathname.slice(1)||'index.html',data=files[name]
  if(u.origin!==origin||!data){errors.push('바깥이거나 없는 파일: '+u.href);return r.abort()}
  let body=Buffer.from(data);got.set(name,body.length)
  if(name==='index.html'){const m='function hgFrame(now){';assert(body.includes(m));body=Buffer.from(body.toString().replace(m,()=>'window.probe={HG};'+m))}
  return r.fulfill({body,contentType:types[name.split('.').pop()]})
 })
 // 보이는 글자의 실제 크기. 확대·축소된 만큼 곱한다
 const small=()=>page.evaluate(()=>{const out={},walk=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);let n
  while(n=walk.nextNode()){const t=n.data.trim(),e=n.parentElement;if(!t||/^(SCRIPT|STYLE)$/.test(e.tagName)||!e.checkVisibility({opacityProperty:true,visibilityProperty:true}))continue
   const g=document.createRange();g.selectNodeContents(n);const r=g.getBoundingClientRect();if(!r.width||r.bottom<0||r.top>innerHeight||r.right<0||r.left>innerWidth)continue
   const s=e.offsetHeight?e.getBoundingClientRect().height/e.offsetHeight:1,px=parseFloat(getComputedStyle(e).fontSize)*(s||1);if(px<10.95)out[t.slice(0,24)]=+px.toFixed(1)}
  return out})
 const shot=async n=>shots&&page.screenshot({path:`${shots}/${w}x${h}-${n}.png`})
 await page.goto(origin+'/');await page.locator('#playBtn').waitFor({state:'visible'});await page.waitForTimeout(1500)
 first=[...got.values()].reduce((a,b)=>a+b,0)
 await page.evaluate(()=>{const b=document.createElement('b');b.id='probeText';b.textContent='tiny';b.style.cssText='position:fixed;left:9px;top:9px;font-size:9px;z-index:99';document.body.append(b)})
 assert.deepEqual(Object.keys(await small()),['tiny'],'작은 글자를 잡아내지 못함');await page.evaluate(()=>probeText.remove())
 const tiny={title:await small()};await shot('title')
 await page.locator('#hangarBtn').click()
 for(let i=0;i<6;i++){await page.waitForFunction(()=>probe.HG.ready);tiny['hangar'+i]=await small();if(i<5)await page.locator('#hNext').click()}
 await shot('hangar')
 const ships=await page.evaluate(()=>Object.keys(probe.HG.cache).sort().join(''))
 await page.locator('#hBack').click();await page.locator('#playBtn').click();await page.locator('#hpRow').waitFor({state:'visible'});await page.waitForTimeout(3500)
 tiny.play=await small();await shot('play')
 const events=await page.evaluate(()=>events)
 await page.keyboard.press('Escape');await page.waitForTimeout(600);tiny.pause=await small();await shot('pause')
 await page.close()
 return {size:`${w}×${h}`,ships,events,first,errors,tiny:Object.fromEntries(Object.entries(tiny).filter(([,v])=>Object.keys(v).length))}
}
try{
 const all=await Promise.all([[800,450,false],[907,510,false],[390,844,true]].map(run))
 for(const r of all)console.log(r.size,'기체',r.ships,'첫 화면까지',(r.first/1048576).toFixed(1)+'MB','신호',r.events.join(','),'작은 글자',JSON.stringify(r.tiny),r.errors)
 for(const r of all){assert.deepEqual(r.errors,[]);assert.equal(r.ships,'ABCDEF');assert.deepEqual(r.events.slice(0,3),['loadingStart','loadingStop','gameplayStart']);assert(r.first<20*1048576);assert.deepEqual(r.tiny,{})}
 console.log('포털 묶음 통과')
}finally{await browser.close()}

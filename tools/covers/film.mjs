// 미리보기 영상과 플레이 컷의 재료: 게임 시계를 한 장씩 넘기며 찍어 컴퓨터가 바빠도 움직임이 고르다.
// 사용: node tools/covers/film.mjs <장면> <land|port> <출력 폴더> [찍을 장 번호를 쉼표로]
//       --ko 를 붙이면 한국어 화면(dist/onestore, 먼저 toss 에서 npm run build:onestore)으로 찍는다.
// 장면마다 무기와 시각을 정해 두고 자동 조종으로 날리므로, 한 판을 이어 찍은 기록이나 사람의 플레이로 소개하지 않는다.
import {createRequire} from 'node:module'
import {mkdirSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {join} from 'node:path'

const root=fileURLToPath(new URL('../..',import.meta.url)),{webkit}=createRequire(join(root,'toss/x.js'))('playwright')
const korean=process.argv.includes('--ko'),[name,shape,out,pick]=process.argv.slice(2).filter(v=>v!=='--ko'),land=shape==='land',FPS=30
const scenes={
 // 스치며 모으는 초반
 graze:{frames:84,warm:150,from:0,setup:()=>{__test.setT(38);__test.setWeapon('spread',3);__test.setPrimary('spread')}},
 // 추적탄이 여럿을 겨누고 한꺼번에 나간다
 lock:{frames:96,warm:120,from:2,setup:()=>{__test.setT(150);__test.setWeapon('wlv',4);__test.setPrimary('rail');__test.setWeapon('homing',5);__test.setWeapon('orbit',2)},each:i=>{if(i===-60)for(let k=0;k<10;k++)__test.spawn('drone',-7+k*1.55)}},
 // 필살기로 화면을 뒤집는다
 surge:{frames:90,warm:120,from:4,setup:()=>{__test.setT(260);__test.setWeapon('wlv',5);__test.setPrimary('pulse');__test.setWeapon('homing',3)},each:i=>{if(i===-50)for(let k=0;k<14;k++)__test.spawn('drone',-8+k*1.2);if(i===12){__test.fly({surge:100});__surge()}}},
 // 보스 등장(플레이 컷 전용)
 warden:{frames:70,warm:150,from:1,setup:()=>{__test.setT(75);__test.setWeapon('spread',3);__test.setPrimary('spread')}},
 // 보스 둘
 monarch:{frames:96,warm:150,from:3,setup:()=>{__test.setT(200);__test.setWeapon('wlv',5);__test.setPrimary('laser');__test.setWeapon('homing',3);__test.bossCue('monarch')}},
 gatekeeper:{frames:96,warm:150,from:7,setup:()=>{__test.setT(420);__test.maxAllWeapons();__test.setPrimary('spread');__test.bossCue('gatekeeper')}}
}
const scene=scenes[name],shots=pick&&new Set(pick.split(',').map(Number));mkdirSync(out,{recursive:true})
const browser=await webkit.launch()
const page=await browser.newPage(land?{viewport:{width:1280,height:720},deviceScaleFactor:1.5,locale:'en-US'}:{viewport:{width:480,height:720},deviceScaleFactor:2.25,hasTouch:true,locale:'en-US'})
page.setDefaultTimeout(60000);page.on('pageerror',e=>console.log(name,'오류',e.message))
const app=`export const createSDK=()=>({on(){},onBackPressed(){},initializeAsync:async()=>({}),setLoadingProgress(){},startGameAsync:async()=>{}})`
await page.route(/^https?:/,r=>{const u=new URL(r.request().url());if(korean&&u.hostname==='h5sdk.onestore.net')return r.fulfill({contentType:'text/javascript',headers:{'access-control-allow-origin':'*'},body:app})
 return u.origin==='http://127.0.0.1:3031'?r.fulfill({path:join(root,korean?'dist/onestore':'slice',decodeURIComponent(u.pathname).replace(/^\/$/,'/index.html'))}):r.abort()})
await page.addInitScript(save=>{
 localStorage.setItem('ns2_meta',save);localStorage.setItem('ns2_mus','0');localStorage.setItem('ns2_snd','0')
 const V=window.__v={on:false,t:0,q:new Map(),id:1e6,timers:new Map()},{performance:P}=window
 const now=P.now.bind(P),raf=requestAnimationFrame.bind(window),st=setTimeout.bind(window),ct=clearTimeout.bind(window),si=setInterval.bind(window),ci=clearInterval.bind(window)
 P.now=()=>V.on?V.t:now()
 window.requestAnimationFrame=f=>V.on?(V.q.set(++V.id,f),V.id):raf(t=>V.on?V.q.set(++V.id,f):f(t))
 window.setTimeout=(f,d=0,...a)=>V.on&&typeof f==='function'?(V.timers.set(++V.id,{at:V.t+Math.max(1,d),f:()=>f(...a)}),V.id):st(f,d,...a)
 window.setInterval=(f,d=1,...a)=>V.on?(V.timers.set(++V.id,{at:V.t+Math.max(4,d),every:Math.max(4,d),f:()=>f(...a)}),V.id):si(f,d,...a)
 window.clearTimeout=i=>V.timers.delete(i)||ct(i);window.clearInterval=i=>V.timers.delete(i)||ci(i)
 V.start=()=>{V.t=now();V.on=true}
 V.step=ms=>{V.t+=ms
  for(let n=0;n<400;n++){let best;for(const e of V.timers)if(e[1].at<=V.t&&(!best||e[1].at<best[1].at))best=e;if(!best)break;const [i,x]=best;if(x.every)x.at+=x.every;else V.timers.delete(i);x.f()}
  const q=[...V.q.values()];V.q.clear();for(const f of q)f(V.t)
  for(const a of document.getAnimations()){if(a.playState==='running')a.pause();a.at=(a.at??(Number(a.currentTime)||0))+ms;if(a.at>=(a.effect?.getComputedTiming().endTime??Infinity))try{a.finish()}catch{a.cancel()}else a.currentTime=a.at}}
},JSON.stringify({salv:0,diff:1,ships:{owned:['A','B','C','D','E','F'],sel:name==='graze'||name==='warden'?'A':name==='lock'?'D':name==='surge'?'F':'C',up:{},paint:{}},orders:{rank:9,prog:[0,0,0],ok:0},log:{runs:40,got:[]}}))
await page.goto('http://127.0.0.1:3031/?dev=1');await page.waitForFunction(()=>window.__test&&__test.fleet().ready);await page.waitForTimeout(1200)
await page.addStyleTag({content:'*{cursor:none!important}#radio,#toast{display:none!important}'})
await page.evaluate(from=>{__v.start();__begin(from);__ai(3)},scene.from)
await page.evaluate(`(${scene.setup})()`)
await page.evaluate(`window.eachFrame=${scene.each||'()=>{}'}`)
for(let i=-scene.warm;i<scene.frames;i++){
 if(shots&&i>Math.max(...shots))break
 await page.evaluate(([i,ms])=>{__test.fly({xp:0,hp:100,maxhp:100});eachFrame(i);__v.step(ms)},[i,1000/FPS])
 if(i>=0&&(!shots||shots.has(i)))await page.screenshot({path:join(out,`${name}-${shape}-${String(i).padStart(4,'0')}.jpg`),type:'jpeg',quality:96})
}
console.log(name,shape,await page.evaluate(()=>__slice.state.ST))
await browser.close()

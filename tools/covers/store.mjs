// 상점 스크린샷 여섯 장: 게임 화면을 찍어 볼 곳을 크게 잘라 내고, 장점 한 줄을 비스듬한 띠에 넣는다.
// 사용: node tools/covers/store.mjs <출력 폴더> [찍을 번호]   (먼저 toss 에서 npm run build:onestore)
// 장면마다 무기와 시각을 정해 두고 자동 조종으로 날린다. 한 판을 이어 찍은 기록으로 소개하지 않는다.
import {createRequire} from 'node:module'
import {mkdirSync,readFileSync} from 'node:fs'
import {homedir} from 'node:os'
import {fileURLToPath} from 'node:url'
import {join} from 'node:path'

const root=fileURLToPath(new URL('../..',import.meta.url)),{webkit}=createRequire(join(root,'toss/x.js'))('playwright')
const [out,only]=process.argv.slice(2),game=join(root,'dist/onestore');mkdirSync(out,{recursive:true})
const app=`export const createSDK=()=>({on(){},onBackPressed(){},initializeAsync:async()=>({}),setLoadingProgress(){},startGameAsync:async()=>{}})`
// 이름, 글, 띠 색, 기체, 볼 곳[가운데 x, 가운데 y, 폭](화면 비율), 준비
const list=[
 {name:'01-dodge',text:'쏘는 건 자동, 피하는 건 당신!',tone:'#0b9fc4',ship:'C',from:3,view:[.5,.62,.97],bare:1,wait:3900,setup:()=>{__test.setT(200);__test.setWeapon('wlv',5);__test.setPrimary('laser');__test.setWeapon('homing',3);__test.fly({lvl:14});__test.bossCue('monarch')}},
 {name:'02-surge',text:'모았다가 한 방에 뒤집기',tone:'#e23b6d',ship:'F',from:4,view:[.5,.62,1],bare:1,wait:3600,setup:()=>{__test.setT(260);__test.setWeapon('wlv',5);__test.setPrimary('pulse');__test.setWeapon('homing',3);__test.fly({lvl:17})},before:()=>{for(let k=0;k<14;k++)__test.spawn('drone',-8+k*1.2)},shot:()=>{__test.fly({surge:100});document.getElementById('sbtn').click()},after:330},
 {name:'03-pick',text:'셋 중 하나, 매번 다른 조합',tone:'#d98a12',ship:'C',from:1,view:[.505,.53,.84],bare:1,wait:2500,setup:()=>{__test.setT(75);__test.setWeapon('spread',3);__test.setPrimary('spread');__test.fly({lvl:7})},shot:()=>__test.offerNow(),after:1500},
 {name:'04-fleet',text:'기체 여섯 대를 골라 키우기',tone:'#5a55e0',ships:'ABCDEF'},
 {name:'05-power',text:'끝까지 키우면 화면이 가득',tone:'#12a07c',ship:'C',from:7,view:[.5,.62,.97],bare:1,wait:5200,setup:()=>{__test.setT(420);__test.maxAllWeapons();__test.setPrimary('spread');__test.fly({lvl:26});__test.bossCue('gatekeeper')}},
 {name:'06-boss',text:'관문마다 다른 보스 여덟',tone:'#d62f45',ship:'A',from:1,view:[.52,.5,.96],bare:1,wait:1500,setup:()=>{__test.setT(75);__test.setWeapon('spread',3);__test.setPrimary('spread');__test.fly({lvl:8})},shot:()=>__test.bossCue('warden'),after:1500}
]
// 게임에 든 글꼴은 쓰는 글자만 담겨 있어 문구가 섞여 보인다. 글자가 다 있는 Pretendard(OFL)를 쓴다.
const font=process.env.STORE_FONT||join(homedir(),'Library/Fonts/Pretendard-Black.otf'),url='data:font/otf;base64,'+readFileSync(font).toString('base64')
const browser=await webkit.launch()
const open=async ship=>{
 const page=await browser.newPage({viewport:{width:1280,height:720},deviceScaleFactor:2,hasTouch:true,locale:'ko-KR'})
 page.on('pageerror',e=>console.log('오류',e.message))
 await page.addInitScript(s=>{localStorage.setItem('ns2_meta',s);localStorage.setItem('ns2_mus','0');localStorage.setItem('ns2_snd','0')},JSON.stringify({salv:4820,diff:1,ships:{owned:['A','B','C','D','E','F'],sel:ship,up:{},paint:{}},orders:{rank:9,prog:[0,0,0],ok:0},log:{runs:40,got:[]}}))
 await page.route(/^https?:/,r=>{const u=new URL(r.request().url());if(u.hostname==='h5sdk.onestore.net')return r.fulfill({contentType:'text/javascript',headers:{'access-control-allow-origin':'*'},body:app});return u.origin==='http://127.0.0.1:3031'?r.fulfill({path:join(game,decodeURIComponent(u.pathname).replace(/^\/$/,'/index.html'))}):r.abort()})
 await page.goto('http://127.0.0.1:3031/?dev=1');await page.waitForFunction(()=>window.__test&&__test.fleet().ready,undefined,{timeout:30000});await page.waitForTimeout(1200)
 return page
}
const grab=async(page,opt={})=>'data:image/jpeg;base64,'+(await page.screenshot({type:'jpeg',quality:97,...opt})).toString('base64')
await Promise.all(list.filter(l=>!only||l.name.startsWith(only)).map(async l=>{
 let art
 if(l.ships){ // 격납고의 기체를 하나씩 찍어 여섯 칸에 모은다
  const pics=await Promise.all([...l.ships].map(async id=>{const p=await open(id);await p.evaluate(()=>document.getElementById('hangarBtn').click());await p.waitForTimeout(2600)
   await p.addStyleTag({content:'#hangar button,#hangar .hname,#hangar .hrole,#hangar #paints{visibility:hidden!important}'});const a=await grab(p,{clip:{x:112,y:56,width:545,height:351}});await p.close();return a}))
  art=pics.map((a,i)=>`<i style="left:${(i%3)*427}px;top:${Math.floor(i/3)*275}px;background-image:url(${a})"></i>`).join('')
 }else{
  const page=await open(l.ship)
  await page.addStyleTag({content:'#radio,#toast{display:none!important}'+(l.bare?'#sideL,#sideR,#pauseBtn,#sbtn,#ebar,#combo{visibility:hidden!important}':'')})
  if(l.setup){
   await page.evaluate(from=>{__begin(from);__ai(3);setInterval(()=>__test.fly({xp:0,hp:100,maxhp:100}),30)},l.from);await page.evaluate(`(${l.setup})()`)
   await page.waitForTimeout(l.wait-900);if(l.before)await page.evaluate(`(${l.before})()`);await page.waitForTimeout(900)
  }
  if(l.shot){await page.evaluate(`(${l.shot})()`);await page.waitForTimeout(l.after)}
  const raw=await grab(page);await page.close()
  // 띠 위로 보이는 곳(높이 560)의 가운데에 볼 곳을 맞춘다
  const [cx,cy,k]=l.view,w=1280/k,h=w*9/16,x=Math.min(0,Math.max(1280-w,640-cx*w)),y=Math.min(0,Math.max(560-h,280-cy*h))
  art=`<img style="width:${w}px;left:${x}px;top:${y}px" src="${raw}">`
 }
 const card=await browser.newPage({viewport:{width:1280,height:720},deviceScaleFactor:1})
 await card.setContent(`<style>@font-face{font-family:G;src:url(${url});font-weight:900}*{margin:0}body{width:1280px;height:720px;overflow:hidden;background:#030917;position:relative}
  img,i{position:absolute}i{width:427px;height:275px;background-size:cover;background-position:center;box-shadow:0 0 0 3px #071225}
  .band{position:absolute;left:0;right:0;bottom:0;height:172px;background:${l.tone};clip-path:polygon(0 42px,100% 0,100% 100%,0 100%)}
  .edge{position:absolute;left:0;right:0;bottom:0;height:184px;background:#fff;clip-path:polygon(0 42px,100% 0,100% 13px,0 55px)}
  p{position:absolute;left:0;right:0;bottom:34px;text-align:center;font:italic 900 80px/1 G;letter-spacing:-.02em;word-spacing:-.06em;color:#fff;transform:rotate(-1.9deg);text-shadow:0 5px 0 #0713258c;white-space:nowrap}</style>
  ${art}<div class="band"></div><div class="edge"></div><p>${l.text}</p>`)
 await card.evaluate(()=>document.fonts.load('900 80px G').then(()=>document.fonts.ready));await card.waitForTimeout(250)
 await card.screenshot({path:join(out,l.name+'.jpg'),type:'jpeg',quality:93});await card.close();console.log(l.name)
}))
await browser.close()

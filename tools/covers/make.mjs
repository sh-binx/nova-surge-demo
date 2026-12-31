// 포털 표지: 게임의 첫 화면에서 단추를 걷고 제목과 기체만 남겨 찍는다. 규정에 따라 제목 말고 다른 글자는 넣지 않는다.
// 사용: node tools/covers/make.mjs [출력 폴더]   (toss 의 playwright 를 빌려 쓴다)
import {createRequire} from 'node:module'
import {readFileSync,mkdirSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {join} from 'node:path'

const root=fileURLToPath(new URL('../..',import.meta.url)),out=process.argv[2]||join(root,'press/crazygames')
const {webkit}=createRequire(join(root,'toss/x.js'))('playwright')
mkdirSync(out,{recursive:true})
// [파일, 화면 폭, 높이, 배율, 제목 폭, 제목 왼쪽(null 이면 가운데), 제목 위, 기체 옮기기, 가림]
const list=[
 ['cover-1920x1080',1280,720,1.5,470,60,196,'translate(338px,6px) scale(1.1)','linear-gradient(90deg,transparent 2%,#000 30%)'],
 ['cover-800x1200',400,600,2,344,null,44,'translate(7px,104px) scale(1.44)',''],
 ['cover-800x800',800,800,1,520,null,44,'translate(0,74px) scale(1.02)','']]
const save={salv:0,diff:1,ships:{owned:['A','B','C','D','E','F'],sel:'F',up:{},paint:{F:'std'}},orders:{rank:9,prog:[0,0,0],ok:0},log:{runs:9,got:[]}}
const only=process.argv[3],browser=await webkit.launch()
await Promise.all(list.filter(l=>!only||l[0].includes(only)).map(async([name,w,h,dpr,size,left,top,move,mask])=>{
 const page=await browser.newPage({viewport:{width:w,height:h},deviceScaleFactor:dpr,locale:'en-US'})
 await page.addInitScript(m=>{localStorage.setItem('ns2_meta',m);localStorage.setItem('ns2_mus','0');localStorage.setItem('ns2_snd','0')},JSON.stringify(save))
 await page.route(/^https?:/,r=>{const u=new URL(r.request().url());return u.hostname==='nova.invalid'?r.fulfill({path:join(root,'slice',decodeURIComponent(u.pathname).replace(/^\/$/,'/index.html'))}):r.abort()})
 await page.goto('https://nova.invalid/');await page.waitForFunction(()=>getComputedStyle(document.querySelector('#hcv')).visibility==='visible',undefined,{timeout:25000});await page.waitForTimeout(1500)
 await page.evaluate(([size,left,top,move,mask])=>{
  const css=document.createElement('style');css.textContent=`#start>:not(#dock,h1){display:none!important}#dock{transform:${move}!important;transform-origin:50% 60%!important;${mask?`-webkit-mask-image:${mask}!important`:''}}`;document.head.append(css)
  const t=document.querySelector('#start h1'),v=t.querySelector('svg'),b=t.getBoundingClientRect(),k=size/v.getBoundingClientRect().width,x=left??(innerWidth-size)/2
  for(const [p,q] of [['transform-origin','0 0'],['position','relative'],['z-index','3'],['translate',`${x-b.x}px ${top-b.y}px`],['scale',String(k)]])t.style.setProperty(p,q,'important')
 },[size,left,top,move,mask])
 await page.waitForTimeout(700);await page.screenshot({path:join(out,name+'.png')});await page.close();console.log(name)
}))
await browser.close()

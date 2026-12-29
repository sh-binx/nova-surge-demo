// 홍보 영상 재료: 게임 시계를 한 장씩 넘기고, 장면마다 카메라를 따로 움직여 찍는다. 소리는 화면 시각에 맞춰 게임의 효과음으로 뽑는다.
// 사용: node tools/covers/shoot.mjs <장면 파일.mjs> <장면> <출력 폴더> [--pick 0,30] [--fps 60] [--size 1920x1080] [--lang en]  (en 은 영어 원본 slice/, 기본은 한국어 원스토어 판)
// 장면 파일은 {장면: {from, ship, warm, frames, setup, each(i,t), cam(t,cam,g), hud}} 를 내보낸다. each·cam 은 화면 안에서 돈다.
import {createRequire} from 'node:module'
import {mkdirSync,readFileSync,writeFileSync,existsSync} from 'node:fs'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {join,resolve} from 'node:path'
const root=fileURLToPath(new URL('../..',import.meta.url)),{webkit}=createRequire(join(root,'toss/x.js'))('playwright')
const [file,name,out,...rest]=process.argv.slice(2),opt=(k,d)=>{const i=rest.indexOf('--'+k);return i<0?d:rest[i+1]}
const scene=(await import(pathToFileURL(resolve(file)))).default[name],FPS=+opt('fps',60),pick=opt('pick',''),shots=pick&&new Set(pick.split(',').map(Number))
const [W,H]=opt('size','1920x1080').split('x').map(Number);mkdirSync(out,{recursive:true})
const HOOK=/ cam\.updateMatrixWorld\(\)\n setUI\(\);drawFX\(rdt\)/
const browser=await webkit.launch(),page=await browser.newPage({viewport:{width:1280,height:720},deviceScaleFactor:W/1280,locale:'ko-KR'})
page.setDefaultTimeout(90000);page.on('pageerror',e=>console.log(name,'오류',e.message))
const app=`export const createSDK=()=>({on(){},onBackPressed(){},initializeAsync:async()=>({}),setLoadingProgress(){},startGameAsync:async()=>{}})`
await page.route(/^https?:/,r=>{const u=new URL(r.request().url());if(u.hostname==='h5sdk.onestore.net')return r.fulfill({contentType:'text/javascript',headers:{'access-control-allow-origin':'*'},body:app})
 if(u.origin!=='http://127.0.0.1:3031')return r.abort()
 const f=join(root,opt('lang','ko')==='en'?'slice':'dist/onestore',decodeURIComponent(u.pathname).replace(/^\/$/,'/index.html'));if(!existsSync(f))return r.abort()
 if(/ship.*glb$/.test(f))return r.fulfill({path:f.replace('dist/onestore','slice')})
 if(!f.endsWith('index.html'))return r.fulfill({path:f})
 const html=readFileSync(f,'utf8');if(!HOOK.test(html))throw new Error('카메라를 끼울 자리를 못 찾음')
 return r.fulfill({contentType:'text/html',body:html.replace(HOOK,' window.__camHook&&__camHook(cam,player,S,foes,{defLine,scene,ebullets,THREE,toScr,ebShot,ebRing,ebAim,fctx,steer:v=>{tx=v}});cam.updateMatrixWorld()\n setUI();drawFX(rdt)')})})
await page.addInitScript(([save,seed])=>{
 localStorage.setItem('ns2_meta',save);localStorage.setItem('ns2_mus','0');localStorage.setItem('ns2_snd','1')
 let s=seed;const rnd=()=>{s|=0;s=s+0x6D2B79F5|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}
 const V=window.__v={on:false,t:0,q:new Map(),id:1e6,timers:new Map()},{performance:P}=window
 const now=P.now.bind(P),raf=requestAnimationFrame.bind(window),st=setTimeout.bind(window),ct=clearTimeout.bind(window),si=setInterval.bind(window),ci=clearInterval.bind(window)
 P.now=()=>V.on?V.t:now()
 window.requestAnimationFrame=f=>V.on?(V.q.set(++V.id,f),V.id):raf(t=>V.on?V.q.set(++V.id,f):f(t))
 window.setTimeout=(f,d=0,...a)=>V.on&&typeof f==='function'?(V.timers.set(++V.id,{at:V.t+Math.max(1,d),f:()=>f(...a)}),V.id):st(f,d,...a)
 window.setInterval=(f,d=1,...a)=>V.on?(V.timers.set(++V.id,{at:V.t+Math.max(4,d),every:Math.max(4,d),f:()=>f(...a)}),V.id):si(f,d,...a)
 window.clearTimeout=i=>V.timers.delete(i)||ct(i);window.clearInterval=i=>V.timers.delete(i)||ci(i)
 V.start=()=>{Math.random=rnd;V.t=now();V.on=true}
 V.step=ms=>{V.t+=ms
  for(let n=0;n<400;n++){let best;for(const e of V.timers)if(e[1].at<=V.t&&(!best||e[1].at<best[1].at))best=e;if(!best)break;const [i,x]=best;if(x.every)x.at+=x.every;else V.timers.delete(i);x.f()}
  const q=[...V.q.values()];V.q.clear();for(const f of q)f(V.t)
  for(const a of document.getAnimations()){if(a.playState==='running')a.pause();a.at=(a.at??(Number(a.currentTime)||0))+ms;if(a.at>=(a.effect?.getComputedTiming().endTime??Infinity))try{a.finish()}catch{a.cancel()}else a.currentTime=a.at}}
},[JSON.stringify({salv:0,diff:1,ships:{owned:['A','B','C','D','E','F'],sel:scene.ship||'A',up:{},paint:{}},orders:{rank:9,prog:[0,0,0],ok:0},log:{runs:40,got:[]}}),scene.seed||7])
await page.goto('http://127.0.0.1:3031/?dev=1');await page.waitForFunction(()=>window.__test&&__test.fleet().ready);await page.waitForTimeout(1200)
await page.addStyleTag({content:'*{cursor:none!important}#radio,#toast{display:none!important}'+(scene.hud?'':'#ui,#ui *{visibility:hidden!important}'+(scene.pure?'':'#fx{visibility:hidden!important}'))+(scene.css||'')})
await page.evaluate(([from,sc])=>{
 // 게임이 낸 소리를 이름과 시각으로 적어 두었다가 나중에 한 번에 소리 파일로 만든다
 window.__log=[];const AU=__test.audio;for(const k of __test.auNames()){const f=AU[k];AU[k]=function(...a){if(__v.on&&!AU._off)__log.push([k,__T,...a.map(x=>typeof x==='number'||typeof x==='string'||typeof x==='boolean'?x:null)]);return f.apply(this,a)}}
 for(const k of ['laser','beam']){const f=AU[k];AU[k]=function(...a){if(__v.on&&!AU._off)__log.push(['~'+k,__T]);return f.apply(this,a)}}
 const fn=s=>s?(0,eval)('('+s+')'):()=>{};window.__each=fn(sc.each);const cf=sc.cam?fn(sc.cam):()=>{},sp=sc.speed?fn(sc.speed):()=>1;window.__sp=sp;window.__T=-9
 window.__camHook=(c,p,S,foes,x)=>{x.defLine.visible=false;window.__x={p:p.position,ship:p,S,foes,...x};cf(__T,c,__x);c.updateProjectionMatrix();if(sc.pure)for(const q of __stars)q.visible=false;if(sc.pure&&!x.fctx.cut){x.fctx.cut=1;const q=x.fctx,fr=q.fillRect.bind(q);for(const k of ['fillText','strokeText','fill','stroke'])q[k]=()=>{};q.fillRect=(a,b,w,h)=>w<=4&&h<=4&&fr(a,b,w,h)}}
 __v.start();__begin(from);__ai(sc.ai??3);fn(sc.setup)()
},[scene.from||0,{each:scene.each?.toString(),cam:scene.cam?.toString(),setup:scene.setup?.toString(),speed:scene.speed?.toString(),pure:scene.pure,ai:scene.ai}])
const end=shots?Math.max(...shots)+1:scene.frames;for(let i=-(scene.warm||0);i<end;i++){
 await page.evaluate(([i,ms,god])=>{window.__T=i*ms/1000;if(god)__test.fly({xp:0,hp:100,maxhp:100});__each(__T,i);__v.step(ms*(i<0?1:__sp(__T)))},[i,1000/FPS,!scene.mortal])
 if(i>=0&&(!shots||shots.has(i)))await page.screenshot({path:join(out,`${name}-${String(i).padStart(4,'0')}.jpg`),type:'jpeg',quality:97})
}
if(!shots&&!rest.includes('--mute')){const wav=await page.evaluate(async secs=>{const l=__log.filter(e=>e[1]>=0),w=k=>{const t=l.filter(e=>e[0]===k).map(e=>e[1]);return t.length?[Math.min(...t),Math.max(...t)+.15]:null}
 const r=await __test.auRender({secs,wav:true,sfx:l.filter(e=>e[0][0]!=='~'),laser:w('~laser')});return{wav:__wav,r,n:l.length,by:l.reduce((m,e)=>(m[e[0]]=(m[e[0]]||0)+1,m),{})}},end/FPS+.6)
 writeFileSync(join(out,name+'.wav'),Buffer.from(wav.wav,'base64'));console.log(name,'소리',JSON.stringify(wav.by),wav.r.peakDb)}
console.log(name,JSON.stringify(await page.evaluate(()=>{const s=__slice.state;return{ST:s.ST,wave:s.wave,foes:s.foes,elite:s.elite}})))
await browser.close()

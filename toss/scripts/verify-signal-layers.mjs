// 서지 종료 0.5초 전, 두 진화가 한 번에 열리는 순간에 화물 또는 점멸 경고가 있는 조건을 설정한다.
import {webkit} from 'playwright'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {fileURLToPath} from 'node:url'
const root=new URL('../../slice/',import.meta.url)
const base='http://127.0.0.1:3030/slice/'
const html=readFileSync(new URL('index.html',root),'utf8').replace('if(DEV)window.__test={',`
if(DEV)window.arrange=kind=>{
 S.surgeUntil=performance.now()+500
 if(kind==='warp'){
  const f=spawnFoe('monarch',0,-13)
  f.phase='hover';f.teleT=.8;f.destination=warpPlan(0,-13,0)
  tx=player.position.x=f.destination.gap
  window.attack=()=>!f.destination
 }else{
  S.bounty={rounds:2,left:.8,x:4}
  window.attack=()=>S.bounty?.rounds===1
 }
 __test.setWeapon('pulse',6);__test.setWeapon('homing',3)
 __test.setWeapon('rapid',3);__test.evoCheck()
}
if(DEV)window.__test={`)
const browser=await webkit.launch()
const issues=[]
try{
 for(const [width,height] of [[568,320],[880,411]])for(const kind of ['cargo','warp']){
  const page=await browser.newPage({viewport:{width,height},isMobile:true,hasTouch:true})
  page.on('pageerror',e=>issues.push(e.message))
  await page.route('**/*',r=>{
   const u=new URL(r.request().url()),name=u.pathname.slice('/slice/'.length)
   if(!u.href.startsWith(base))return r.abort()
   if(!name)return r.fulfill({body:html,contentType:'text/html'})
   return /^[-\w]+\.\w+$/.test(name)?r.fulfill({path:fileURLToPath(new URL(name,root))}):r.abort()
  })
  await page.addInitScript(()=>{
   const raf=requestAnimationFrame
   window.requestAnimationFrame=cb=>{if(cb.name==='frame'){window.tick=cb;return 1}return raf(cb)}
   window.time=1000;Object.defineProperty(performance,'now',{value:()=>window.time})
   let seed=104
   Math.random=()=>((seed=seed*16807%2147483647)/2147483647)
   const fill=CanvasRenderingContext2D.prototype.fillText
   window.lines=[]
   CanvasRenderingContext2D.prototype.fillText=function(text,x,y,...rest){
    if(/Warp|Dodge|VULCAN|HYDRA/.test(text)){
     const m=this.getTransform()
     lines.push({text,x:m.e+x*m.a,y:m.f+y*m.d,h:Math.abs(m.d),w:this.measureText(text).width*m.a})
    }
    return fill.call(this,text,x,y,...rest)
   }
  })
  await page.goto(base+'?dev')
  await page.click('#playBtn')
  if(process.env.NOVA_SHOTS)
   await page.exposeFunction('captureCue',()=>page.screenshot({path:process.env.NOVA_SHOTS+'/'+width+'-'+kind+'.png'}).then(()=>true))
  const info=await page.evaluate(async kind=>{
   tick(time+=25);arrange(kind)
   let cue,at,closest=999,reward=false,shown=0,shared=0
   for(let i=0;i<130;i++){
    lines.length=0;tick(time+=25)
    const danger=lines.find(x=>/Warp|Dodge/.test(x.text)),title=lines.find(x=>x.text.includes('VULCAN'))
    if(i===16&&window.captureCue)await window.captureCue()
    if(attack()&&!at)at=i
    if(title&&lines.some(x=>x.text.includes('HYDRA')))reward=true
    if(!at&&danger){
     shown++;cue??=danger.text
     if(title&&Math.abs(title.x-danger.x)<(title.w+danger.w)/2+20){
      shared++
      const compact=title.text.includes('HYDRA')
      closest=Math.min(closest,Math.max((danger.y-13*danger.h)-(title.y+(compact?15:56)*title.h),
       (title.y-(compact?15:26)*title.h)-(danger.y+13*danger.h)))
     }
    }
   }
   return {cue,actual:at*.025,shown,shared,closest,reward,frames:at}
  },kind)
  console.log(width,kind,JSON.stringify(info))
  if(!info.reward||!info.cue||Math.abs(info.actual-Number(info.cue.split(' ').at(-1)))>.125||
     !info.shared||info.closest<3||info.shown!==info.frames)issues.push([width,kind,info])
  await page.close()
 }
}finally{await browser.close()}
assert.deepEqual(issues,[])

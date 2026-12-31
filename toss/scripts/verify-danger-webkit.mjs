// 소리를 끄고 돌진과 과부하 예고에 적탄을 맞힌다. 위치는 시험 문서에서만 설정한다.
import { webkit } from 'playwright'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
const base='http://127.0.0.1:3030/slice/'
const root=new URL('../../slice/',import.meta.url)
const ko=JSON.parse(readFileSync(new URL('../src/i18n/ko.json',import.meta.url),'utf8')).exact
const html=readFileSync(process.argv[2]||new URL('index.html',root),'utf8')
.replace('const T=s=>','const T=s=>window.words?.[s]??(')
.replace(':s // 캔버스 텍스트',':s) // 캔버스 텍스트')
.replace('if(DEV)window.__test={',`
if(DEV)window.dual=(type,dir,block,edge)=>{
 AU.sysMuted=true
 const f=spawnFoe(type,0,-13)
 f.phase=type==='warden'?'charge':'tele'
 f.pt=.3; f.beamDir=dir;f.overload=true
 f.dx=dir*(type==='warden'?4.5:edge)
 tx=player.position.x=f.dx
 S.invUntil=S.blinkUntil=S.freezeUntil=S.impactUntil=0
 S.barrier=block?1:0
 const hp=S.hp,arrows=[]
 const stroke=fctx.stroke,line=fctx.lineTo
 let path=[]
 fctx.lineTo=function(x,y){path.push(x);return line.apply(this,arguments)}
 fctx.stroke=function(){
  if(this.strokeStyle==='#fff6bc')arrows.push([this.getTransform().e,...path.slice(-2)])
  return stroke.apply(this,arguments)
 }
 ebShot(f.dx,PZ-.5,0,30)
 tick(window.time+=25)
 const p=toScr(f.dx,0,PZ)
 const cue=flightLabels[0]
 fctx.save()
 fctx.font='850 italic '+cue.size+'px system-ui,sans-serif'
 const half=Math.ceil(fctx.measureText(cue.label).width/2)+11
 fctx.restore()
 fctx.stroke=stroke;fctx.lineTo=line
 const feedback=NUM.find(n=>n.txt===T('BLOCK')||n.txt==='−'+(hp-S.hp))
 const limit=document.querySelector('#wsel').getBoundingClientRect().right
 const right=document.querySelector('#sbtn').getBoundingClientRect().left
 const clear=[...document.querySelectorAll('#wsel .wchip,#time,#kills,#sbtn')].every(el=>{
  const r=el.getBoundingClientRect()
  return p.x+24<r.left||p.x-24>r.right||p.y-22>r.bottom||p.y+22<r.top
 })
 return {clear,damage:hp-S.hp,silent:!AU._on(),cue,half,arrows,p,feedback,limit,right,shield:S.barrier}
}
if(DEV)window.__test={`)
const browser=await webkit.launch()
try{
 let checked=0
 for(const [width,height,cut=0] of [[568,320,44],[844,390,44],[568,320],[844,390],[1280,720]]){
  const page=await browser.newPage({viewport:{width,height},reducedMotion:width===568?'reduce':'no-preference'})
  const errors=[]
  // 앞 장면의 기체 그림(blob)을 읽는 중에 화면을 넘기면 끊긴 요청이 오류로 온다. 넘기는 동안의 그 오류만 뺀다.
  let moving=false
  page.on('pageerror',e=>{if(!(moving&&/due to access control checks/.test(e.message)))errors.push(e.message)})
  await page.route('**/*',r=>{
   const href=r.request().url()
   if(!href.startsWith(base))return r.abort()
   const name=new URL(href).pathname.slice('/slice/'.length)
   if(!name)return r.fulfill({body:html,contentType:'text/html'})
   if(!/^[\w-]+\.[\w]+$/.test(name))return r.abort()
   return r.fulfill({path:fileURLToPath(new URL(name,root))})
  })
  await page.addInitScript(()=>{
   let seed=35
   Math.random=()=>((seed=seed*16807%2147483647)/2147483647)
   const raf=requestAnimationFrame
   window.requestAnimationFrame=fn=>{if(fn.name==='frame'){window.tick=fn;return 1}return raf(fn)}
   window.time=1000
   Object.defineProperty(performance,'now',{value:()=>window.time})
  })
  for(const [type,edge] of [['elite',8.5],['elite',5.4],['warden',0]])for(const dir of [-1,1])for(const block of [true,false]){
   moving=true
   await page.goto(base+'?dev')
   moving=false
   await page.waitForFunction(()=>!!window.tick&&!!window.dual)
   await page.evaluate(([cut,dir])=>{
    document.documentElement.style.setProperty(dir<0?'--sa-l':'--sa-r',cut+'px')
   },[cut,dir])
   await page.evaluate(()=>{document.querySelector('#playBtn').click();tick(window.time+=25)})
   const lang=block?'ko':'en'
   await page.evaluate(words=>window.words=words,block?ko:{})
   const result=await page.evaluate(args=>{
    for(let i=0;i<130;i++)tick(window.time+=25)
    return dual(...args)
   },[type,dir,block,edge])
   const {damage,shield,silent,cue,half,arrows,p,feedback,limit,right}=result
   const tag=JSON.stringify({type,edge,width,dir,block,lang,...result})
   assert.ok(silent&&shield===0&&(block?damage===0:damage>0),tag)
   if(edge===8.5)assert.ok(result.clear,tag)
   assert.ok(cue.x-half>=limit+4&&cue.x+half<=right-4,tag)
   assert.ok(feedback&&feedback.y>p.y&&feedback.y<height-6,tag)
   if(type==='elite'){
    assert.ok(cue.label.includes(block?'돌진':'Dive'),tag)
    assert.equal(arrows.length,edge===8.5?1:2,tag)
    for(const [x,tip,base] of arrows){
     assert.ok(x+tip>limit&&x+tip<right&&Math.abs(base)>half+4,tag)
     if(edge===8.5)assert.equal(Math.sign(tip-base),-dir,tag)
    }
   }else assert.ok(cue.label.includes(dir===1?'←':'→'),tag)
   console.log(type,edge,dir,lang,width,Math.round(cue.x-half-limit),Math.round(right-cue.x-half))
   if(process.env.NOVA_SHOTS)await page.screenshot({path:process.env.NOVA_SHOTS+'/'+[type,edge,width,dir,+block,cut].join('-')+'.png'})
   checked++
  }
  assert.deepEqual(errors,[])
  await page.close()
 }
 console.log(checked)
}finally{await browser.close()}

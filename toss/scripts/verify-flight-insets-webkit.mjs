// 홈 제스처 영역과 앱 여백을 동시에 재현한다. 자료는 로컬에서만 읽고 시험용 훅은 응답에만 넣는다.
import {readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'
import {webkit} from 'playwright'
import {verifyAit} from './verify-ait.mjs'

const origin='http://127.0.0.1:3030'
const types={html:'text/html; charset=utf-8',css:'text/css',js:'application/javascript',woff2:'font/woff2',
 glb:'model/gltf-binary',webp:'image/webp',wav:'audio/wav',mp3:'audio/mpeg'}
const hook=`
window.flightProbe=dir=>{
 AU.sysMuted=true
 for(const u of UPG.filter(u=>!u.wpn).slice(0,6))(u.supp?W:ULV)[u.id]=2
 renderLoadout()
 S.surge=100
 const f=spawnFoe('elite',0,-13)
 f.phase='tele';f.pt=.3;f.beamDir=dir;f.overload=true
 f.dx=tx=player.position.x=dir*FW
 window.tick(window.clock+=25)
 const p=toScr(f.dx,0,PZ)
 const cue=flightLabels[0]
 fctx.save()
 fctx.font='850 italic '+cue.size+'px system-ui,sans-serif'
 const half=Math.ceil(fctx.measureText(cue.label).width/2)+11
 fctx.restore()
 window.fired=()=>S.surgeFired
 return {x:p.x,y:p.y,min:cue.x-half,max:cue.x+half}
}
`
const browser=await webkit.launch()
try{
 for(const channel of ['portal','test','release']){
  const app=channel!=='portal'
  const read=ext=>readFileSync(new URL('../out/nova-surge.'+channel+'.'+ext,import.meta.url))
  const files=app?verifyAit(read('ait'),JSON.parse(read('json')),channel):null
  // 앱과 브라우저의 여백이 같거나 서로 다를 수 있다. 포털에서는 브라우저만 적용한다.
  const sizes=app?[[844,390,47,21,21],[780,360,44,0,21],[852,393,59,34,21]]:
                   [[844,390,47,21,0],[740,360,0,24,0],[896,414,44,21,0],[812,375,0,0,0]]
  for(const [width,height,side,home,sdk] of sizes){
   const page=await browser.newPage({viewport:{width,height},isMobile:true,hasTouch:true})
   page.setDefaultTimeout(10000)
   const errors=[]
   page.on('pageerror',e=>errors.push(e.message))
   const insets={left:side,right:side,top:0,bottom:sdk}
   if(app){
    await page.addInitScript(cfg=>{window.__MOCK_CFG__=cfg},{insets})
    await page.addInitScript({path:fileURLToPath(new URL('../e2e/mock-sdk.js',import.meta.url))})
   }
   await page.route(/^https?:/,route=>{
    const url=new URL(route.request().url()),name=url.pathname.slice(1)||'index.html'
    if(url.origin!==origin||!/^([\w-]+\/)*[\w.-]+$/.test(name))return route.abort()
    const data=app?files['sources/'+name]:/^[\w-]+\.\w+$/.test(name)&&readFileSync(new URL('../../slice/'+name,import.meta.url))
    if(!data)return route.abort()
    let body=Buffer.from(data)
    if(/\.(css|html)$/.test(name)){
     let text=body.toString().replace(/env\(safe-area-inset-(left|right|bottom)[^)]*\)/g,
       (_,edge)=>(edge==='bottom'?home:side)+'px')
     if(name==='index.html')text=text.replace('if(DEV)window.__test={',hook+'if(DEV)window.__test={')
     body=Buffer.from(text)
    }
    return route.fulfill({body,contentType:types[name.split('.').pop()]})
   })
   await page.addInitScript(()=>{
    let seed=35
    Math.random=()=>((seed=seed*16807%2147483647)/2147483647)
    window.clock=1000
    const raf=requestAnimationFrame
    window.requestAnimationFrame=fn=>{if(fn.name==='frame'){window.tick=fn;return 1}return raf(fn)}
    const connect=AudioNode.prototype.connect
    AudioNode.prototype.connect=function(dst,...args){
     if(dst!==this.context.destination)return connect.call(this,dst,...args)
     const silent=this.context.createGain();silent.gain.value=0
     connect.call(this,silent);connect.call(silent,dst);return dst
    }
   })
   for(const dir of [-1,1]){
    await page.goto(origin)
    await page.tap('#playBtn')
    await page.waitForFunction(()=>window.tick&&window.flightProbe&&document.querySelector('#start.off'))
    await page.evaluate(()=>{window.clock=performance.now();tick(window.clock+=25)})
    await page.evaluate(()=>document.fonts.ready)
    const p=await page.evaluate(d=>{
     for(let i=0;i<130;i++)tick(window.clock+=25)
     return flightProbe(d)
    },dir)
    const data=await page.evaluate(p=>{
     const box=sel=>document.querySelector(sel).getBoundingClientRect()
     const s=box('#sbtn'),load=box('#loadout')
     const items=[...document.querySelectorAll('#loadout .loi')]
     const covered=[...document.querySelectorAll('#wsel .wchip,#time,#kills,#sbtn,#loadout .loi,#surgeCue')].some(el=>{
      const r=el.getBoundingClientRect()
      return r.left<p.x+24&&r.right>p.x-24&&r.top<p.y+22&&r.bottom>p.y-22
     })
     return {covered,items:items.filter(el=>el.getBoundingClientRect().bottom<=load.bottom+.5).length,
      gap:Math.min(p.min-box('#wsel').right,s.left-p.max),bottom:innerHeight-s.bottom,
      x:s.left+s.width/2,y:s.bottom-4,size:Math.min(s.width,s.height),fired:fired()}
    },p)
    const label=JSON.stringify({channel,width,dir,...data})
    assert(!data.covered&&data.items===6&&data.gap>=4&&data.size>=66,label)
    assert(Math.abs(data.bottom-Math.max(home,sdk)-19)<1,label)
    await page.touchscreen.tap(data.x,data.y)
    assert.equal(await page.evaluate(()=>fired()),data.fired+1,label)
   }
   assert.deepEqual(errors,[])
   console.log(channel,width,height,'양끝 회피 및 서지 하단 터치 통과')
   await page.close()
  }
 }
}finally{await browser.close()}

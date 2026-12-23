// 로컬 AIT의 격납고에서 조작과 카메라 투영을 측정한다. SDK·외부 요청은 사용하지 않는다.
import {readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'
import {webkit} from 'playwright'
import {verifyAit} from './verify-ait.mjs'

const channel=process.argv[2]||'test'
assert(['test','release'].includes(channel))
const read=ext=>readFileSync(new URL('../out/nova-surge.'+channel+'.'+ext,import.meta.url))
const files=verifyAit(read('ait'),JSON.parse(read('json')),channel)
const origin='http://127.0.0.1:3030'
const types={html:'text/html; charset=utf-8',css:'text/css',js:'application/javascript',woff2:'font/woff2',
 glb:'model/gltf-binary',webp:'image/webp',wav:'audio/wav',mp3:'audio/mpeg'}
const browser=await webkit.launch()
try{
 const page=await browser.newPage({viewport:{width:844,height:390},hasTouch:true,isMobile:true})
 page.setDefaultTimeout(10000)
 const errors=[]
 page.on('pageerror',e=>errors.push(e.message))
 await page.addInitScript({path:fileURLToPath(new URL('../e2e/mock-sdk.js',import.meta.url))})
 await page.route(/^https?:/,route=>{
  const u=new URL(route.request().url()),name=u.pathname.slice(1)||'index.html'
  const data=files['sources/'+name]
  if(u.origin!==origin||!data){errors.push('외부 또는 누락 요청');return route.abort()}
  let body=Buffer.from(data)
  if(name==='index.html'){
   const marker='function hgFrame(now){'
   assert(body.includes(marker))
   body=Buffer.from(body.toString().replace(marker,'window.probe={HG,hgFrame};'+marker))
  }
  return route.fulfill({body,contentType:types[name.split('.').pop()]})
 })
 await page.goto(origin)
 await page.evaluate(()=>{const connect=AudioNode.prototype.connect
  AudioNode.prototype.connect=function(dst,...args){
   if(dst!==this.context.destination)return connect.call(this,dst,...args)
   const silent=this.context.createGain();silent.gain.value=0
   connect.call(this,silent);connect.call(silent,dst);return dst
  }
 })
 await page.tap('#hangarBtn')
 const failures=[]
 await page.waitForFunction(()=>probe.HG.ready)
 const preview=page.locator('#hcv')
 const r=await preview.boundingBox()
 const point=x=>page.mouse.move(r.x+r.width*x,r.y+r.height*.5)
 await point(.25)
 await page.mouse.down()
 await point(.4)
 const first=await page.evaluate(()=>{
  const {HG}=probe
  const cv=document.getElementById('hcv')
  cv.dispatchEvent(new PointerEvent('lostpointercapture',{pointerId:HG.drag.id+1}))
  return HG.yaw
 })
 await point(.65)
 const delta=await page.evaluate(()=>probe.HG.yaw)-first
 assert(Math.abs(delta-1.5)<.08,'다른 손가락을 떼면 회전이 끊김')
 await page.mouse.up()
 assert(await page.evaluate(()=>!probe.HG.drag))
 console.log('주 포인터 회전 및 해제',delta.toFixed(2))
 for(const key of ['A','B','D','C','E','F']){
  await page.waitForFunction(k=>window.probe?.HG.ready&&probe.HG.cur===k,key)
  for(const [width,height] of [[844,390],[1000,450],[1280,720],[667,375],[568,320],[390,844]]){
   await page.setViewportSize({width,height})
   await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))))
   const box=await page.evaluate(()=>{
    const {HG,hgFrame}=probe
    const el=document.getElementById('hcv'),rect=el.getBoundingClientRect()
    const nav=document.querySelector('#bay .hnav').getBoundingClientRect()
    const back=document.getElementById('hBack').getBoundingClientRect()
    const audio=document.getElementById('aitSnd').getBoundingClientRect()
    if(back.right+3>audio.left || audio.right>rect.right) throw Error('격납고 상단 버튼 겹침 '+innerWidth)
    for(const id of ['aitMus','aitSfx','hBack','hNext','hPrev']){
     const b=document.getElementById(id),r=b.getBoundingClientRect()
     if(Math.min(r.width,r.height)<43.9 || !b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))) throw Error('터치 영역 '+id+' '+innerWidth)
    }
    const angle=HG.yaw
    const old=HG.r.render
    // 36각의 자세는 게임 코드로 적용하고 GPU에 제출하지 않고 투영만 측정한다.
    HG.r.render=()=>{}
    const negative=new THREE.Vector3(-1,-1,-1),v=new THREE.Vector3(),m=new THREE.Matrix4(),vp=new THREE.Matrix4()
    let gap=Infinity,bottom=Infinity,worst,buttons=Infinity
    try{
     for(const wave of [-1,1])for(let turn=0;turn<36;turn++){
      HG.yaw=turn*Math.PI/18
      hgFrame(((Math.ceil(performance.now()*.00078/6.28)+1)*Math.PI*2+wave*Math.PI/2)/.00078)
      HG.grp.updateMatrixWorld(true);HG.cam.updateMatrixWorld(true)
      vp.multiplyMatrices(HG.cam.projectionMatrix,HG.cam.matrixWorldInverse)
      for(const part of HG.grp.children.filter((c,i)=>!i||c.userData.dock))part.traverseVisible(obj=>{
       if(!obj.isMesh)return
       const pos=obj.geometry.attributes.position
       // r128의 getX/Y/Z는 정규화된 GLB 위치도 원본 정수로 읽는다.
       if(pos.normalized&&!(pos.array instanceof Int16Array))throw Error('새 위치 형식')
       m.multiplyMatrices(vp,obj.matrixWorld)
       for(let i=0;i<pos.count;i++){
        v.fromBufferAttribute(pos,i)
        if(pos.normalized)v.multiplyScalar(1/32767).max(negative)
        v.applyMatrix4(m)
        const x=(v.x+1)*rect.width/2,y=(v.y+1)*rect.height/2
        const d=Math.min(x,rect.width-x,y,rect.height-y)
        const px=rect.left+x,py=rect.bottom-y
        buttons=Math.min(buttons,Math.max(px-back.right,py-back.bottom,back.left-px,back.top-py),Math.max(px-audio.right,py-audio.bottom,audio.left-px,audio.top-py))
        if(d<gap){gap=d;worst=turn*10}
        bottom=Math.min(bottom,nav.top-rect.bottom+y)
       }
      })
     }
    }finally{HG.yaw=angle;HG.r.render=old;hgFrame(performance.now())}
    return [Math.round(gap*10)/10,Math.round(bottom*10)/10,worst,Math.round(buttons*10)/10]
   })
   console.log(key,width,JSON.stringify(box))
   if(process.env.HANGAR_SHOTS && key==='A' && (width===844 || width===568)){
    await page.evaluate(deg=>{probe.HG.yaw=deg*Math.PI/180},box[2])
    await page.waitForTimeout(160)
    await page.screenshot({path:process.env.HANGAR_SHOTS+'/wing-'+width+'.png'})
   }
   if(!box.every(Number.isFinite)||box[0]<3||box[1]<4||box[3]<3)failures.push({key,width,box})
  }
  if(key!=='F')await page.tap('#hNext')
 }
 await page.setViewportSize({width:844,height:390})
 await page.focus('#hBack')
 await page.keyboard.press('Enter')
 await page.waitForSelector('#start:not(.off)')
 for(const id of ['aitMus','aitSfx'])assert(await page.locator('#'+id+' span').isVisible(),id+' 글자 미복구')
 console.log('키보드로 돌아가기와 소리 버튼 원복 확인')
 assert.deepEqual(errors,[])
 assert.deepEqual(failures,[])
}finally{await browser.close()}

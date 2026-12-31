import {readFileSync} from 'node:fs'
export const origin='http://127.0.0.1:3030'
export const types={html:'text/html; charset=utf-8',css:'text/css',js:'application/javascript',woff2:'font/woff2',
 glb:'model/gltf-binary',webp:'image/webp',wav:'audio/wav',mp3:'audio/mpeg'}

// 로컬 자산과 동일한 프레임 시계로 홈 제스처 여백 및 도중 회전을 비교한다.
export async function prepareFlight(page,{files,app,home,side,hook}){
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
}

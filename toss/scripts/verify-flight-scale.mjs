// 로컬 검수본에만 시간 주입 함수를 노출한다. 실제 포털 배포본에 시험 API를 더하지 않는다.
import {webkit} from 'playwright'
import {fileURLToPath} from 'node:url'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const base='http://127.0.0.1:3030/slice/'
const browser=await webkit.launch()
try{
 for(const [touch,dpr] of [[true,2.625],[true,1.75],[true,1.375],[false,2]]){
  const page=await browser.newPage({viewport:{width:880,height:412},isMobile:touch,hasTouch:touch,deviceScaleFactor:dpr})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,120))})
  await page.route('**/*',r=>{
   const url=new URL(r.request().url())
   if(!url.href.startsWith(base))return r.abort()
   const name=url.pathname.slice('/slice/'.length)||'index.html'
   if(!/^[\w-]+\.\w+$/.test(name))return r.abort()
   const path=fileURLToPath(new URL('../../slice/'+name,import.meta.url))
   if(name!=='index.html')return r.fulfill({path})
   const body=readFileSync(path,'utf8').replace('function sampleFlightScale(', 'window.feedScale=(dt,play)=>{sampleFlightScale(dt,play);resize()};function sampleFlightScale(')
   return r.fulfill({body,contentType:'text/html'})
  })
  await page.goto(base+'?dev')
  await page.click('#playBtn')
  await page.waitForFunction(()=>__slice.state.ST==='play')
  const result=await page.evaluate(()=>{
   const measure=()=>{
    const canvas=document.getElementById('c'),fx=document.getElementById('fx')
    const size=n=>{const r=n.getBoundingClientRect();return [r.x,r.y,r.width,r.height]}
    return {px:canvas.width,layout:[size(canvas),size(fx),fx.width,fx.height,size(document.querySelector('#sideR'))]}
   }
   const feed=(count,ms,play=true)=>{for(let i=0;i<count;i++)feedScale(ms,play)}
   const initial=measure()
   feed(200,40,false);feed(5,900);feed(50,40)
   const spike=measure()
   feed(1,30,false);feed(100,40)
   const reduced=measure()
   feed(850,16)
   const steady=measure()
   feed(200,16)
   return {initial,spike,reduced,steady,restored:measure()}
  })
  const {initial,spike,reduced,steady,restored}=result
  assert.equal(initial.px,Math.floor(880*Math.min(dpr,2)))
  assert.deepEqual(initial,spike)
  assert.equal(reduced.px,touch?Math.floor(880*Math.min(1.5,dpr)):initial.px)
  assert.deepEqual(reduced.layout,initial.layout)
  assert.deepEqual(reduced,steady)
  assert.deepEqual(initial,restored)
  assert.deepEqual(errors,[])
  console.log(touch?'터치':'PC',dpr,Object.values(result).map(r=>r.px))
  await page.close()
 }
}finally{await browser.close()}

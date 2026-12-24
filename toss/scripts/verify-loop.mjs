// 41웨이브부터 근무 번호와 초·보스가 폭을 다투는 실제 포털 HUD를 잰다.
import { webkit } from 'playwright'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'

const base='http://127.0.0.1:3030/slice/'
const browser=await webkit.launch()
const page=await browser.newPage({viewport:{width:880,height:411},isMobile:true,hasTouch:true})
try{
 const errors=[]
 page.on('pageerror',e=>errors.push(e.message))
 await page.route('**/*',r=>{
   const url=new URL(r.request().url())
   if(!url.href.startsWith(base))return r.abort()
   const name=url.pathname.slice('/slice/'.length)||'index.html'
   if(!/^[\w-]+\.\w+$/.test(name))return r.abort()
   const path=fileURLToPath(new URL('../../slice/'+name,import.meta.url))
   return r.fulfill({path,...name.endsWith('.html')?{contentType:'text/html'}:{}})
 })
 const failures=[]
 for(const wave of [41,121,45]){
  await page.setViewportSize({width:880,height:411})
  await page.goto(base+'?dev')
  await page.click('#playBtn')
  await page.waitForFunction(()=>__slice.state.ST==='play')
  console.log('웨이브',wave)
  await page.evaluate(w=>window.__test.setT((w-1)*20+.1),wave)
  await page.waitForFunction(w=>__slice.state.wave===w,wave,{timeout:4000})
  for(const [width,height] of [[880,411],[667,375],[1280,720],[390,844],[320,568]]){
   await page.setViewportSize({width,height})
   await page.waitForTimeout(100)
   const result=await page.evaluate(()=>{
    const group=document.querySelector('#sideR .wv'), box=group.getBoundingClientRect()
    const items=[...group.children].filter(n=>n.getBoundingClientRect().width||n.textContent)
    const rows=items.map(n=>{
     const r=document.createRange()
     r.selectNodeContents(n)
     const b=n.textContent?r.getBoundingClientRect():n.getBoundingClientRect()
     return {text:n.textContent,x:b.x,y:b.y,right:b.right,bottom:b.bottom}
    })
    const issue=rows.some((r,i)=>r.x<box.x-1||r.right>box.right+1||r.bottom>box.bottom+2||
      rows.slice(i+1).some(b=>Math.min(r.right,b.right)-Math.max(r.x,b.x)>1&&Math.min(r.bottom,b.bottom)-Math.max(r.y,b.y)>2))
    return {label:group.innerText,issue,bar:group.querySelector('.bar').clientWidth,right:Math.round(Math.max(...rows.map(r=>r.right))-box.right)}
   })
   if(result.issue||result.bar<30||!result.label.includes('WATCH '+Math.ceil((wave-40)/5)))failures.push({width,wave,...result})
   if(process.env.NOVA_SHOTS&&width===880)await page.screenshot({path:process.env.NOVA_SHOTS+'/wave-'+wave+'.png'})
  }
 }
 console.log('웨이브 표기 15개 중 문제',failures.length,failures.slice(0,3))
 assert.deepEqual(errors,[])
 assert(!failures.length)
}finally{await browser.close()}

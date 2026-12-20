// 같은 돌진을 원음과 로딩 중 경로에서 재현한다. 게임 코드에는 계측을 남기지 않는다.
import {webkit} from 'playwright'
import {readFileSync,writeFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'

const root=new URL('../../slice/',import.meta.url)
const base='http://127.0.0.1:3030/slice/'
const html=readFileSync(new URL('index.html',root),'utf8').replace('if(DEV)window.__test={',`
if(DEV)window.dive=()=>{
 const f=spawnFoe('elite',0,-13)
 f.phase='hover';f.pt=3.195;f.rad=0
 tx=player.position.x=-6
 const events=[]
 for(const key of ['warn','dash']){
  const old=AU[key]
  AU[key]=function(...args){events.push([key,window.time,...args]);return old.apply(this,args)}
 }
 for(let i=0;i<46;i++)tick(window.time+=25)
 return events
}
if(DEV)window.__test={`)
const browser=await webkit.launch()
const rows=[]
try{
 for(const missing of [false,true]){
  const page=await browser.newPage({viewport:{width:844,height:390}})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.route('**/*',r=>{
   const url=new URL(r.request().url())
   if(!url.href.startsWith(base))return r.abort()
   const name=url.pathname.slice('/slice/'.length)
   if(!name)return r.fulfill({body:html,contentType:'text/html'})
   if(!/^[\w-]+\.\w+$/.test(name)||(missing&&name==='sfx.wav'))return r.abort()
   return r.fulfill({path:fileURLToPath(new URL(name,root))})
  })
  await page.addInitScript(()=>{
   let seed=35
   Math.random=()=>((seed=seed*16807%2147483647)/2147483647)
   const raf=requestAnimationFrame
   window.requestAnimationFrame=fn=>{if(fn.name==='frame'){window.tick=fn;return 1}return raf(fn)}
   window.time=1000
  })
  await page.goto(base+'?dev')
  await page.click('#playBtn')
  await page.waitForFunction(()=>__test.auState().bgm.includes('boss'))
  if(!missing)await page.waitForFunction(()=>__test.auState().smp)
  assert.equal(await page.evaluate(()=>__test.auState().smp),!missing)
  const e=await page.evaluate(()=>{
   for(let i=0;i<130;i++)tick(window.time+=25)
   return dive()
  })
  console.log('돌진',e)
  assert.deepEqual(e.map(x=>x[0]),['warn','dash'])
  const gap=(e[1][1]-e[0][1])/1000
  assert(gap>=.94&&gap<=1.02&&e[0][2]<-5)
  const sfx=[['warn',.5,e[0][2]],['dash',.5+gap],['warn',2,6],['dash',2+gap],['warn',3.5]]
  for(const mix of [false,true]){
   const spec={secs:4.5,sfx,wav:true,...(mix?{bgm:{k:'boss'},laser:[.15,4.2]}:{})}
   const levels=await page.evaluate(p=>__test.auRender(p),spec)
   assert.equal(levels.clip,0)
   const b=Buffer.from(await page.evaluate(()=>window.__wav),'base64')
   if(process.argv[2])writeFileSync(process.argv[2]+'-'+(missing?'fallback':'wav')+'-'+(mix?'mix':'solo')+'.wav',b)
   const read=(t,i,ch)=>b.readInt16LE(44+4*(Math.round(t*44100)+i)+ch*2)
   if(!mix){
    // 첫 110 ms를 비교한다. 동일 음원의 반복과 주기적인 사각파 대체음을 각각 검출한다.
    const pulse=t=>Float64Array.from({length:4851},(_,i)=>read(t,i,0))
    const first=pulse(.5),second=pulse(.78)
    const dot=(a,b,lag=0)=>{
     let sum=0
     for(let i=lag;i<a.length;i++)sum+=a[i]*b[i-lag]
     return sum
    }
    const a=dot(first,first),c=dot(second,second)
    assert(a>0&&c>a*.1,'경고 두 번째 박이 사라짐')
    // 128 샘플 단위의 오프라인 이벤트 예약과 관계없이 두 박 사이 간격은 280 ms다.
    assert(Math.abs(dot(first,second))/Math.sqrt(a*c)<.7,'같은 경고음 반복')
    for(const x of [first,second]){
     const energy=dot(x,x)
     for(let lag=38;lag<260;lag++)
      assert(dot(x,x,lag)/energy<.65,'경고에 강한 단일 주기음')
    }
   }
   const balance=t=>{
    let l=0,r=0
    for(let i=0;i<5300;i++){l+=read(t,i,0)**2;r+=read(t,i,1)**2}
    return 10*Math.log10(l/r)
   }
   const db=[balance(.5),-balance(2),balance(3.5)]
   const limit=mix?1:4
   assert(db[0]>limit&&db[1]>limit&&Math.abs(db[2])<(mix?1.5:.01),String(db))
   rows.push({missing,mix,db:db.map(v=>v.toFixed(2))})
  }
  assert.deepEqual(errors,[])
  await page.close()
 }
 console.table(rows)
}finally{await browser.close()}

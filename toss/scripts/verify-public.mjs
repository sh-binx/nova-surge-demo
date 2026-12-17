// 포털 원본과 테스트 dist를 가상 출처로 열어 외부 요청 없이 실제 부팅 결과를 확인한다.
import assert from 'node:assert/strict'
import {fileURLToPath} from 'node:url'
import {readFileSync,readdirSync} from 'node:fs'
import {webkit} from 'playwright'

const dist=new URL('../dist/',import.meta.url)
const assets=new URL('assets/',dist)
for(const file of readdirSync(assets)){
  if(file.endsWith('.js'))assert(!readFileSync(new URL(file,assets),'utf8').includes('ait.v2.live.'),'테스트 채널만 검사')
}
assert.match(readFileSync(new URL('Meshoptimizer-MIT.txt',dist),'utf8'), /Arseny Kapoulkine/)
assert.match(readFileSync(new URL('Pretendard-OFL.txt',dist),'utf8'), /SIL OPEN FONT LICENSE/)
const hooks=['__hangar','__metrics','__snap','__test','__ai','__begin','__slice','__die','__met','__crate','__fast']
const browser=await webkit.launch()
try{
  for(const portal of [true,false]){
    const root=portal?new URL('../../slice/',import.meta.url):dist
    const html=readFileSync(new URL('index.html',root),'utf8')
    assert.match(html,/Three\.js r128[\s\S]*?Permission is hereby granted[\s\S]*?OTHER DEALINGS IN\s+THE SOFTWARE/)
    for(const [origin,query,dev] of [
      ['https://preview.invalid','',false],['https://preview.invalid','?dev=1',false],
      ['http://127.0.0.1:3030','?device=phone&dev=0',false],['http://127.0.0.1:3030','?dev',true]
    ]){
      const page=await browser.newPage({viewport:{width:844,height:390},isMobile:true,hasTouch:true})
      const errors=[]
      page.on('pageerror',e=>errors.push(e.message))
      if(!portal)await page.addInitScript({path:fileURLToPath(new URL('../e2e/mock-sdk.js',import.meta.url))})
      await page.route('**/*',route=>{
        const u=new URL(route.request().url())
        if(u.origin!==origin)return route.abort()
        const name=u.pathname.slice(1)||'index.html'
        if(!/^(assets\/)?[\w.-]+\.\w+$/.test(name))return route.abort()
        return route.fulfill({path:fileURLToPath(new URL(name,root))})
      })
      await page.goto(origin+'/'+query)
      await page.locator('#playBtn').click({timeout:12000})
      await page.locator('#hpRow').waitFor({state:'visible',timeout:8000})
      const found=await page.evaluate(keys=>keys.filter(k=>typeof window[k]!=='undefined'),hooks)
      console.log(portal?'포털':'앱인토스',origin,query,found.length)
      assert.deepEqual(errors,[])
      assert.deepEqual(found,dev?hooks:[])
      await page.close()
    }
  }
}finally{await browser.close()}

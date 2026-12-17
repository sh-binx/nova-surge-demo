// 계정과 외부 요청을 쓰지 않고 이전 진행·저장소 거부·플랫폼 복원을 실제 게임 시작까지 검사한다.
import {webkit} from 'playwright'
import {fileURLToPath} from 'node:url'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'

const browser=await webkit.launch()
const failures=[]
try{
 for(const scenario of ['local','cloud','denied','partial','tossDenied','tossSwitch','tossOfflineSwitch','tossUnknown']){
  const toss=scenario.startsWith('toss')
  const root=new URL(toss?'../dist/':'../../slice/',import.meta.url)
  const page=await browser.newPage({viewport:{width:844,height:390},isMobile:true,hasTouch:true})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.name))
  try{
   await page.addInitScript(({scenario,toss,mock})=>{
    const save={salv:1340,diff:2,ships:{sel:'B',owned:['A','B'],up:{B:{hull:2,thr:1,ars:0,srg:1}}}}
    const remote={ns2_meta:JSON.stringify(save),ns2_best:'6543',ns2_name:'HELIOS'}
    if(scenario==='local'||scenario==='partial'){
     if(scenario==='partial')delete save.ships.up
     localStorage.setItem('ns2_meta',JSON.stringify(save))
     localStorage.setItem('ns2_name','LOCAL')
    }
    if(toss){
     localStorage.setItem('__mockTossStorage',JSON.stringify(Object.fromEntries(Object.entries(remote)
      .map(([k,v])=>['u:mockUserHash01:'+k,v]))))
     if(['tossSwitch','tossOfflineSwitch','tossUnknown'].includes(scenario)){
      localStorage.setItem('ns2_toss_owner','earlier')
      localStorage.setItem('ns2_meta',JSON.stringify({...save,salv:707}))
     }
     ;(0,eval)(mock)
     if(scenario==='tossOfflineSwitch')window.__TOSS_SDK__.Storage.getItem=async()=>{throw Error('오프라인')}
     if(scenario==='tossUnknown')window.__TOSS_SDK__.User.getAnonymousKey=async()=>{throw Error('계정 확인 실패')}
    }else window.CrazyGames={SDK:{init:async()=>{},game:{},data:{
      getItem:k=>remote[k]??null,setItem:(k,v)=>{remote[k]=v}
    }}}
    if(scenario.toLowerCase().includes('denied')){
     // 차단된 키와 별도 공간인 모의 SDK의 저장 경로를 구분한다.
     for(const method of ['getItem','setItem','removeItem']){
      const orig=Storage.prototype[method]
      Storage.prototype[method]=function(key,...args){
       if(key.startsWith('ns2_'))throw new DOMException('저장 차단','SecurityError')
       return orig.call(this,key,...args)
      }
     }
    }
   },{scenario,toss,mock:toss?readFileSync(new URL('../e2e/mock-sdk.js',import.meta.url),'utf8'):''})
   await page.route('**/*',route=>{
    const u=new URL(route.request().url()),name=u.pathname.slice(1)||'index.html'
    if(u.origin!=='http://127.0.0.1:3030'||!/^(assets\/)?[\w.-]+\.\w+$/.test(name))return route.abort()
    return route.fulfill({path:fileURLToPath(new URL(name,root))})
   })
   await page.goto('http://127.0.0.1:3030/?dev')
   await page.waitForFunction(()=>!!window.__hangar||!!window.__snap,null,{timeout:4000})
   await page.waitForTimeout(250)
   const s=await page.evaluate(()=>window.__hangar.state())
   const isolated=['tossOfflineSwitch','tossUnknown'].includes(scenario)
   if(isolated){
    assert.equal(s.salv,0)
    assert.equal(s.sel,'A')
    await page.evaluate(()=>window.__test.setSalv(100))
    assert.deepEqual(await page.evaluate(()=>[localStorage.getItem('ns2_toss_owner'),
     JSON.parse(localStorage.getItem('ns2_meta')).salv,
     JSON.parse(__mock.store()['u:mockUserHash01:ns2_meta']).salv]),['earlier',707,1340])
   }else{
    assert.equal(s.salv,1340)
    assert.equal(s.sel,'B')
    assert.deepEqual(s.owned,['A','B'])
    if(scenario==='tossDenied'){
     await page.evaluate(()=>window.__test.setSalv(1401))
     await page.waitForFunction(()=>JSON.parse(__mock.store()['u:mockUserHash01:ns2_meta']).salv===1401,null,{timeout:1500})
    }
   }
   if(!toss){
    await page.evaluate(()=>document.getElementById('lbBtn').click())
    assert.equal(await page.locator('#lbName').inputValue(),['local','partial'].includes(scenario)?'LOCAL':'HELIOS')
    await page.evaluate(()=>document.getElementById('lbBack').click())
   }
   await page.locator('#playBtn').click({timeout:5000})
   await page.locator('#hpRow').waitFor({state:'visible',timeout:3500})
   assert.equal(await page.evaluate(()=>__snap().mhp),isolated?100:scenario==='partial'?80:96)
   assert.deepEqual(errors,[])
   console.log(scenario,'통과')
  }catch(e){
   failures.push(scenario)
   console.log(scenario,errors,e.message.slice(0,115))
  }finally{await page.close()}
 }
}finally{await browser.close()}
assert.deepEqual(failures,[])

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
   if(toss)assert.equal((await page.locator('#start .tag').innerText()).includes('저장되지 않습니다'),isolated)
   if(isolated){
    if(scenario==='tossUnknown'){
     const clipped=[]
     for(const [width,height] of [[568,320],[667,375],[844,390],[932,430]]){
      await page.setViewportSize({width,height})
      await page.evaluate(()=>document.fonts.ready)
      const visible=await page.evaluate(()=>{
       const t=document.querySelector('#start .tag'),r=t.getBoundingClientRect()
       return r.x>=47&&r.right<=innerWidth-47&&r.top>=0&&r.bottom<innerHeight-21&&t.scrollWidth<=t.clientWidth+1&&
        ['#start h1','#startBal','#diffSel','#playBtn','#hangarBtn','#lbBtn'].every(id=>{
         const q=document.querySelector(id).getBoundingClientRect()
         return q.right<=r.left||q.left>=r.right||q.bottom<=r.top||q.top>=r.bottom
        })
      })
      if(process.env.NOVA_SHOTS)await page.screenshot({path:process.env.NOVA_SHOTS+'/temp-'+width+'.png'})
      const below=await page.evaluate(()=>['#start .hint','#lbBtn','#hangarBtn','#playBtn','#diffSel'].filter(id=>
       document.querySelector(id).getBoundingClientRect().bottom>innerHeight-21))
      const overlaps=await page.evaluate(()=>{
       const boxes=['#startBal','#start .hint','#diffSel','#playBtn','#lbBtn','#hangarBtn'].map(id=>document.querySelector(id).getBoundingClientRect())
       return boxes.some((a,i)=>boxes.slice(i+1).some(b=>a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top))
      })
      if(!visible||below.length||overlaps)clipped.push([width,visible,below,overlaps])

     }
     assert.deepEqual(clipped,[])
    }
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
   console.log(scenario,errors,e.message.slice(0,450))
  }finally{await page.close()}
 }
}finally{await browser.close()}
assert.deepEqual(failures,[])

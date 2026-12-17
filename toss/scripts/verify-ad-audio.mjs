// WebKit에서 광고가 게임 프레임을 멈춘 동안에도 최종 출력이 사라지는지 확인한다.
import { webkit } from 'playwright'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'

const base='http://127.0.0.1:3030/slice/'
const browser=await webkit.launch()
try{
 const page=await browser.newPage()
 const errors=[]
 page.on('pageerror',e=>errors.push(e.message))
 await page.route('**/*',r=>{
  const url=new URL(r.request().url())
  if(url.hostname==='sdk.crazygames.com')return r.fulfill({contentType:'text/javascript',body:`
   window.CrazyGames={SDK:{init:async()=>{},environment:'local',
    game:{addSettingsChangeListener:fn=>window.settings=fn},
    ad:{requestAd:(_,cb)=>{window.ad=cb;cb.adStarted()}}}}`})
  if(!url.href.startsWith(base))return r.abort()
  const name=url.pathname.slice('/slice/'.length)||'index.html'
  if(!/^[\w-]+\.\w+$/.test(name))return r.abort()
  return r.fulfill({path:fileURLToPath(new URL('../../slice/'+name,import.meta.url)),
    ...name.endsWith('.html')?{contentType:'text/html'}:{}})
 })
 await page.addInitScript(()=>{
  const connect=AudioNode.prototype.connect
  AudioNode.prototype.connect=function(dst,...args){
   if(dst!==this.context.destination)return connect.call(this,dst,...args)
   const meter=window.meter=this.context.createAnalyser(),silent=this.context.createGain()
   silent.gain.value=0
   connect.call(this,meter)
   connect.call(meter,silent)
   connect.call(silent,dst)
   return dst
  }
  const raf=window.requestAnimationFrame
  window.requestAnimationFrame=f=>f.name==='frame'?(window.tick=f,1):raf(f)
 })
 await page.goto(base+'?dev')
 await page.click('#playBtn')
 await page.waitForFunction(()=>window.settings&&window.tick&&['boss','menu'].every(k=>__test.auState().bgm.includes(k)))
 const result=await page.evaluate(async()=>{
  const step=()=>tick(performance.now())
  const level=async()=>{
   const start=meter.context.currentTime
   await new Promise(resolve=>setTimeout(resolve,360))
   if(meter.context.currentTime-start<.25)throw Error('오디오 정지')
   const data=new Float32Array(meter.fftSize)
   meter.getFloatTimeDomainData(data)
   return Math.max(...data.map(Math.abs))
  }
  const track=()=>__test.auState().track
  __test.spawn('warden',0);step()
  const boss=track(),live=await level()
  settings({muteAudio:true})
  const paused=await level()
  settings({muteAudio:false});step()
  __die();step()
  const over=track(),menu=await level()
  const request=()=>document.querySelector('#reviveAd').click()
  request()
  if(!__test.adMuted())throw Error('검수 광고 시작 실패')
  const adLevel=await level()
  ad.adError();step()
  const cancelled=track(),afterCancel=await level()
  request();settings({muteAudio:true});ad.adFinished();step()
  const revived=track(),muted=await level()
  settings({muteAudio:false});step()
  const resumed=await level()
  return {boss,live,paused,over,menu,adLevel,cancelled,afterCancel,revived,muted,resumed,hp:__test.hp()}
 })
 console.log(result)
 assert.deepEqual(errors,[])
 assert.deepEqual([result.boss,result.over,result.cancelled,result.revived],['boss','menu','menu','boss'])
 assert.ok(result.hp>0)
 for(const k of ['live','menu','afterCancel','resumed'])assert.ok(result[k]>.001,k)
 for(const k of ['paused','adLevel','muted'])assert.ok(result[k]<.0001,k)
}finally{await browser.close()}

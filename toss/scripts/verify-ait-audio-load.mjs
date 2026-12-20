// WebKit에서 테스트 AIT의 효과음과 타이틀 음악 첫 요청을 보류한다.
import {readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'
import {webkit} from 'playwright'
import {verifyAit} from './verify-ait.mjs'

const read=ext=>readFileSync(new URL('../out/nova-surge.test.'+ext,import.meta.url))
const files=verifyAit(read('ait'),JSON.parse(read('json')),'test')
const scripts=Object.keys(files).filter(n=>n.endsWith('.js')).map(n=>Buffer.from(files[n]).toString()).join('')
assert(scripts.includes('ait-ad-test-rewarded-id')&&!scripts.includes('ait.v2.live.'),'테스트 광고만 허용')
const origin='http://127.0.0.1:3030'
const types={html:'text/html; charset=utf-8',css:'text/css',js:'application/javascript',woff2:'font/woff2',
  glb:'model/gltf-binary',webp:'image/webp',wav:'audio/wav',mp3:'audio/mpeg'}
const browser=await webkit.launch()
try{
 const page=await browser.newPage({viewport:{width:844,height:390},hasTouch:true,isMobile:true})
 page.setDefaultTimeout(10000)
 const errors=[]
 const attempts=new Map()
 let release
 const combat=new Promise(resolve=>{release=resolve})
 page.on('pageerror',e=>errors.push(e.name))
 page.on('console',m=>{if(m.type()==='error')errors.push('콘솔 오류')})
 await page.addInitScript({path:fileURLToPath(new URL('../e2e/mock-sdk.js',import.meta.url))})
 // GLB 내부 텍스처는 WebKit이 생성한 blob URL로 읽는다. HTTP 요청은 전부 여기서 처리한다.
 await page.route(/^https?:/,async route=>{
  const u=new URL(route.request().url()),name=u.pathname.slice(1)||'index.html'
  const data=files['sources/'+name]
  if(['sfx.wav','bgm-title.mp3','bgm-combat.mp3','bgm-boss.mp3'].includes(name)){
   if(name==='bgm-combat.mp3')await combat
   attempts.set(name,(attempts.get(name)||0)+1)
   if(attempts.get(name)===1&&['sfx.wav','bgm-title.mp3'].includes(name))return
  }
  if(u.origin!==origin||!data){errors.push('외부 또는 누락 요청');return route.abort()}
  return route.fulfill({body:Buffer.from(data),contentType:types[name.split('.').pop()]})
 })
 // 기기로 전달하기 직전의 파형을 읽고 검수 중 실제 스피커는 울리지 않는다.
 await page.addInitScript(()=>{
  const connect=AudioNode.prototype.connect
  AudioNode.prototype.connect=function(dst,...args){
   if(dst!==this.context.destination)return connect.call(this,dst,...args)
   const meter=this.context.createAnalyser(),silent=this.context.createGain()
   silent.gain.value=0
   connect.call(this,meter)
   connect.call(meter,silent)
   connect.call(silent,dst)
   return dst
  }
 })
 await page.goto(origin)
 await page.tap('#playBtn')
 await page.tap('#pauseBtn')
 await page.evaluate(()=>{
  const a=__toss.platform.game.AU,meter=a.ac.createAnalyser()
  a.mus.connect(meter)
  const buffer=new Float32Array(meter.fftSize)
  window.musicPeak=()=>{
   meter.getFloatTimeDomainData(buffer)
   return Math.max(...buffer.map(Math.abs))
  }
 })
 const early=await page.evaluate(async()=>{
  let peak=0
  for(let i=0;i<24;i++){
   await new Promise(resolve=>setTimeout(resolve,50))
   peak=Math.max(peak,musicPeak())
  }
  return peak
 })
 assert.equal(early,0,'전투 음악 수신 전에 음악 채널에서 소리가 난다')
 release()
 await page.waitForFunction(()=>__toss.platform.game.AU._tr?.k==='play'&&musicPeak()>.0001,null,{timeout:5000})
 assert.equal(attempts.get('bgm-title.mp3'),1)
 assert.equal(attempts.get('sfx.wav'),1)
 console.log('타이틀·효과음 대기 중 전투 음악 재생, 파일 수신 전 음악 피크',early)
 await page.waitForFunction(()=>{
  const a=__toss.platform.game.AU
  return a._sb&&['menu','play','boss'].every(k=>a._bg[k]?.buf)
 },null,{timeout:16000})
 assert.deepEqual(Object.fromEntries(attempts),{'sfx.wav':2,'bgm-title.mp3':2,'bgm-combat.mp3':1,'bgm-boss.mp3':1})
 assert.equal(await page.evaluate(()=>__toss.platform.game.AU._tr.k),'play')
 assert.deepEqual(errors,[])
 console.log('타이틀과 효과음만 1회 재시도, 제작 음원 4개 복구')
} finally {await browser.close()}

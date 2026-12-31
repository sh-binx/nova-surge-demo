// 실제 궤도 셰이더만 분리해 완전 검정이 생기지 않아야 하는 우주와 대기 부분을 읽는다.
// --html <파일>은 실기기용 오프라인 검수 문서, --before <파일>은 이전 빌드와의 비교다.
import {readFileSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {webkit} from 'playwright'

const option=k=>process.argv.includes(k)?process.argv[process.argv.indexOf(k)+1]:null
const html=readFileSync(new URL('../../slice/index.html',import.meta.url),'utf8')
const version=option('--before')
const previous=version?readFileSync(version,'utf8'):null
const three=html.match(/<script>(\/\*\*[\s\S]*?SPDX-License-Identifier: MIT[\s\S]*?)<\/script>/)?.[1]
const orbit=source=>source.match(/function orbitalPass\(\)[\s\S]*?(?=const advanceOrbit=)/)?.[0]
assert(three&&orbit(html)&&(!previous||orbit(previous)))

function measure(makeScene,label,renderer) {
  const w=1762,h=822
  renderer.setSize(w,h,false)
  const gl=renderer.getContext()
  const scene=new THREE.Scene(),cam=new THREE.PerspectiveCamera(48,w/h,.1,220)
  const draw=makeScene(scene,cam)
  // 궤도 외벽이나 기체의 그림자는 계측에서 제외한다.
  scene.children.forEach(m=>{m.visible=m.material?.isShaderMaterial===true})
  const data=new Uint8Array(w*h*4),rows=[]
  for(const [zone,time,x] of [[1,113,-6],[1,112,0],[0,15,2],[2,215,5],[3,330,-7],[4,480,0]]){
    draw(.1,zone,0,x)
    draw(.016,zone,time,x)
    renderer.render(scene,cam)
    gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,data)
    let black=0,blue=0
    for(let i=0;i<data.length;i+=4){
      if(!(data[i]|data[i+1]|data[i+2]))black++
      blue+=data[i+2]
    }
    if(gl.getError()!==gl.NO_ERROR||blue<w*h*4)throw Error('배경을 읽지 못함')
    rows.push({zone,time,black})
    console.log('TEST SKY',label,zone,time,black)
  }
  scene.traverse(m=>{if(!m.material)return;m.material.uniforms?.field.value.dispose();m.geometry.dispose();m.material.dispose()})
  return rows
}
const factory=src=>'((scene,cam)=>{'+orbit(src)+';return orbitalPass()})'
const body=`<!doctype html><meta charset="utf-8"><body><script>${three}</script>
<script>
const C=h=>new THREE.Color(h).convertSRGBToLinear(),reduceFX={matches:false},fleetReady=()=>{} // 외벽 모델은 이 계측에서 제외한다
const renderer=new THREE.WebGLRenderer({antialias:true})
document.body.appendChild(renderer.domElement)
renderer.outputEncoding=THREE.sRGBEncoding
renderer.toneMapping=THREE.ACESFilmicToneMapping
${measure}
console.log('TEST start')
${previous?"window.before=measure("+factory(previous)+",'before',renderer)":''}
window.after=measure(${factory(html)},'after',renderer)
renderer.dispose()
console.log('TEST DONE',window.after.every(x=>!x.black))
</script>`
if(option('--html'))writeFileSync(option('--html'),body)
const browser=await webkit.launch()
try{
  const page=await browser.newPage()
  page.on('pageerror',e=>console.log(e.message))
  await page.setContent(body)
  const {before,after}=await page.evaluate(()=>({before:window.before,after:window.after}))
  console.log({before,after})
  assert.equal(after.length,6)
  assert(after.every(row=>row.black===0))
}finally{await browser.close()}

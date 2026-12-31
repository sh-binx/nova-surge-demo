// 원스토어 대표 그림(1024x578): 보스와 맞붙은 실제 비행 장면 위에 보스 모형, 이름, 한 줄 문구를 얹는다.
// 사용: node tools/covers/feature.mjs press/onestore/feature-1024x578.jpg
import {createRequire} from 'node:module'
import {readFileSync} from 'node:fs'
import {homedir} from 'node:os'
import {fileURLToPath} from 'node:url'
import {join} from 'node:path'

const root=fileURLToPath(new URL('../..',import.meta.url)),{webkit}=createRequire(join(root,'toss/x.js'))('playwright')
const data=(file,type)=>`data:${type};base64,`+readFileSync(file).toString('base64')
const html=readFileSync(join(root,'slice/index.html'),'utf8'),mark=html.match(/<svg class="flightMark"[\s\S]*?<\/svg>/)[0]
const browser=await webkit.launch(),page=await browser.newPage({viewport:{width:1024,height:578},deviceScaleFactor:1})
await page.setContent(`<style>@font-face{font-family:G;src:url(${data(process.env.STORE_FONT||join(homedir(),'Library/Fonts/Pretendard-Black.otf'),'font/otf')});font-weight:900}
*{margin:0}body{width:1024px;height:578px;overflow:hidden;position:relative;background:#030a18;--wake:#60f4ff}
.f{position:absolute;height:578px;left:-196px;top:0;filter:brightness(1.04) contrast(1.06) saturate(1.2)}
.g{position:absolute;inset:0;background:linear-gradient(90deg,#030a18f2 0,#030a18d0 24%,#030a1800 50%),radial-gradient(60% 90% at 100% 0,#d14bff3d,transparent 60%)}
.boss{position:absolute;width:560px;left:436px;top:2px;filter:drop-shadow(0 0 40px #d14bffa8) brightness(1.14)}
.m{position:absolute;left:44px;top:150px;width:392px;color:#fff;filter:drop-shadow(0 4px 14px #020c19)}.m svg{width:100%;display:block}
p{position:absolute;left:46px;top:314px;font:900 34px/1.3 G;letter-spacing:-.025em;color:#fff;text-shadow:0 2px 10px #020c19}</style>
<img class="f" src="${data(join(root,'tools/covers/feature-bg.jpg'),'image/jpeg')}"><img class="boss" src="${data(join(root,'slice/fleet/hero-monarch.webp'),'image/webp')}"><div class="g"></div><div class="m">${mark}</div><p>적탄을 스치며 폭풍처럼 반격!</p>`)
await page.evaluate(()=>document.fonts.load('900 34px G').then(()=>document.fonts.ready));await page.waitForTimeout(400)
await page.screenshot({path:process.argv[2],type:'jpeg',quality:94});await browser.close()

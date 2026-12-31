// 자막과 끝 화면을 투명 그림으로 한 장씩 뽑는다. node titles.mjs <폴더> <Archivo 가변 글꼴(OFL)> <Pretendard SemiBold(OFL)> [뽑을 장,…]
import {createRequire} from 'node:module'
import {mkdirSync,readFileSync} from 'node:fs'
import {join} from 'node:path'
const {webkit}=createRequire(new URL('../../../toss/x.js',import.meta.url))('playwright')
const [out,ttf,kr,only]=process.argv.slice(2);mkdirSync(out,{recursive:true})
// 영어판: END='Free on ONE store|No install, play right away'
const END=(process.env.END||'원스토어에서 무료|설치 없이 바로 시작').split('|')
const B=240/119.39,font='data:font/ttf;base64,'+readFileSync(ttf).toString('base64')
const hangul='data:font/otf;base64,'+readFileSync(kr).toString('base64')
const slice=readFileSync(new URL('../../../slice/index.html',import.meta.url),'utf8'),a=slice.indexOf('<svg class="flightMark"'),logo=slice.slice(a,slice.indexOf('</svg>',a)+6)
// [시작 마디, 끝 마디, 문구, 자리, 크기]. 한 번에 한 문장. 앞 문장이 다음 장면의 이유가 된다.
const LINES=[[.25,1.0,'HOME IS EIGHT GATES AWAY','r'],[1.1,2,'PROTECT THE CONVOY',''],[4.12,5,'THE CLOSER THE BULLETS',''],[5.1,6,'THE CLOSER<br>THE BULLETS,<br>THE STRONGER<br>YOU GET','g'],[6.08,7.5,'CHOOSE<br>YOUR WEAPONS','g'],[8.1,10,'EIGHT BOSSES IN THE WAY',''],[11.5,12.4,'UNLEASH<br>IT ALL','big r'],[13.05,13.75,'BRING<br>THEM HOME','t']]
const html=`<style>@font-face{font-family:K;src:url(${font});font-weight:100 900;font-stretch:62% 125%}
@font-face{font-family:H;src:url(${hangul})}
*{margin:0;box-sizing:border-box}html,body{width:1920px;height:1080px;overflow:hidden;background:transparent;font-family:K;font-stretch:125%;color:#fff}
.c{position:absolute;inset:0;opacity:0}.c:before{content:'';position:absolute;inset:0;background:linear-gradient(0deg,#01030ad0 0,#01030a80 13%,#01030a00 30%)}
.c p{position:absolute;left:110px;bottom:88px;font-weight:600;font-size:56px;line-height:1.1;white-space:nowrap;text-shadow:0 1px 22px #000b,0 0 3px #0008}
.r p{left:auto;right:110px}.big p{right:64px;font-size:78px;bottom:84px;font-weight:700;line-height:1.16}.g p{font-size:44px;line-height:1.28;bottom:76px}.g:before{background:radial-gradient(900px 380px at 6% 100%,#01030acc 0,#01030a00 100%)}
.t:before,#e:before{background:linear-gradient(180deg,#01030a90 0,#01030a00 45%)}.t p{bottom:auto;top:130px;font-size:62px;line-height:1.2}
#p{position:absolute;right:300px;bottom:62px;font-weight:600;font-size:22px;letter-spacing:.14em;text-shadow:0 1px 8px #000d;opacity:0}
#e svg{position:absolute;left:104px;top:104px;width:640px;height:auto;--wake:#7fd8f2;filter:drop-shadow(0 4px 26px #000a)}
#e p{bottom:auto;left:110px;top:396px;font-family:H;font-size:50px;letter-spacing:-.01em}#e p+p{top:468px;font-size:36px;color:#d3dee8}
</style>${LINES.map((l,i)=>`<div class="c ${l[3]}" id=l${i}><p>${l[2]}</p></div>`).join('')}
<div class=c id=e>${logo}${END.map(x=>`<p>${x}</p>`).join('')}</div><div id=p>GAMEPLAY</div>
<script>
const $=q=>document.querySelector(q),B=${B},L=${JSON.stringify(LINES)},cl=x=>Math.max(0,Math.min(1,x)),out=x=>1-Math.pow(1-cl(x),3)
// 자간이 천천히 벌어지며 떠오른다. 튀거나 흔들리지 않는다.
window.draw=t=>{
 L.forEach(([a,z,,k],i)=>{a*=B;z=z*B-.05;const e=$('#l'+i),v=t>=a&&t<z,p=e.querySelector('p');e.style.opacity=v?Math.min(cl((t-a)/.25+.08),cl((z-t)/.2)):0;if(v){p.style.letterSpacing=((k.startsWith('big')?.05:.09)+.05*(t-a)/(z-a))+'em';p.style.filter='blur('+(8*(1-out((t-a)/.32)))+'px)'}})
 $('#p').style.opacity=t>=B*5&&t<B*8?.9*Math.min(cl((t-B*5)/.12+.2),cl((B*8-t)/.1)):0
 const u=t-B*13.78;$('#e').style.opacity=cl(u/.45);$('#e svg').style.transform='translateX('+(-24*(1-out(u/1)))+'px)';document.querySelectorAll('#e p').forEach((x,i)=>x.style.opacity=cl((u-.3-i*.2)/.35))
}</script>`
const N=905,list=only?only.split(',').map(Number):[...Array(N).keys()],browser=await webkit.launch(),W=only?1:6
await Promise.all([...Array(W).keys()].map(async w=>{const p=await browser.newPage({viewport:{width:1920,height:1080}});await p.setContent(html);await p.evaluate(()=>Promise.all([document.fonts.load('600 56px K'),document.fonts.load('700 56px K'),document.fonts.load('50px H','원스토어')]).then(()=>document.fonts.ready))
 for(let k=w;k<list.length;k+=W){await p.evaluate(t=>draw(t),list[k]/30);await p.screenshot({path:join(out,String(list[k]).padStart(5,'0')+'.png'),omitBackground:true})}}))
await browser.close();console.log(list.length)

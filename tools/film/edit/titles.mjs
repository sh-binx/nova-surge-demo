// 자막과 끝 화면을 투명 그림으로 한 장씩 뽑는다. node titles.mjs <폴더> [뽑을 장,…]
import {createRequire} from 'node:module'
import {mkdirSync,readFileSync} from 'node:fs'
import {homedir} from 'node:os'
import {join} from 'node:path'
const {webkit}=createRequire(new URL('../../../toss/x.js',import.meta.url))('playwright')
const [out,only]=process.argv.slice(2);mkdirSync(out,{recursive:true})
const B=240/119.39,font='data:font/otf;base64,'+readFileSync(join(homedir(),'Library/Fonts/Pretendard-Black.otf')).toString('base64')
const bold='data:font/otf;base64,'+readFileSync(join(homedir(),'Library/Fonts/Pretendard-Bold.otf')).toString('base64')
const slice=readFileSync(new URL('../../../slice/index.html',import.meta.url),'utf8'),a=slice.indexOf('<svg class="flightMark"'),logo=slice.slice(a,slice.indexOf('</svg>',a)+6)
const semi='data:font/otf;base64,'+readFileSync(join(homedir(),'Library/Fonts/Pretendard-SemiBold.otf')).toString('base64')
const html=`<style>@font-face{font-family:K;src:url(${bold});font-weight:700}@font-face{font-family:K;src:url(${semi});font-weight:600}
*{margin:0;box-sizing:border-box}html,body{width:1920px;height:1080px;overflow:hidden;background:transparent;font-family:K;color:#f4f7fa}
.c{position:absolute;inset:0;opacity:0}.shade{position:absolute;inset:0;background:radial-gradient(1250px 420px at 14% 100%,#02050be0 0,#02050b99 42%,#02050b00 100%)}
.l{position:absolute;left:104px;bottom:84px;font-weight:700;font-size:84px;line-height:1.2;white-space:nowrap;text-shadow:0 2px 18px #000c,0 1px 3px #0009}
.big{position:absolute;left:98px;bottom:84px;font-weight:700;font-size:136px;line-height:1.1;white-space:nowrap;text-shadow:0 4px 40px #000c,0 1px 4px #000a}
#h .l,#w .l{font-size:72px}
#p{font-weight:600;font-size:30px;position:absolute;right:64px;top:52px;color:#e6edf4;text-shadow:0 1px 8px #000d;opacity:0}
#e .shade{background:linear-gradient(270deg,#02050bd9 6%,#02050ba6 44%,#02050b00 76%)}
#e svg{position:absolute;left:880px;top:262px;width:860px;height:auto;--wake:#7fd8f2;filter:drop-shadow(0 6px 30px #000a)}
#e p{position:absolute;left:892px;top:642px;font-weight:700;font-size:56px;letter-spacing:-.02em;white-space:nowrap}#e p+p{top:730px;font-weight:600;font-size:40px;color:#c3d0db}
</style>
<div class=c id=a><div class=shade></div><div class=l>쏘는 건 자동</div></div>
<div class=c id=b><div class=shade></div><div class=l>피하는 건 당신</div></div>
<div class=c id=g><div class=shade></div><div class=l>적탄을 스쳐라</div></div>
<div class=c id=h><div class=shade></div><div class=l>스칠수록 힘이 모인다</div></div>
<div class=c id=w><div class=shade></div><div class=l>매번 다른 무기 조합</div></div>
<div class=c id=s><div class=shade></div><div class=big>폭풍이 되어라</div></div>
<div class=c id=k><div class=shade></div><div class=l>관문을 지키는 보스 여덟</div></div>
<div class=c id=e><div class=shade></div>${logo}<p>원스토어에서 무료로 플레이</p><p>설치 없이 바로 시작</p></div><div id=p>실제 플레이 화면</div>
<script>
const $=q=>document.querySelector(q),B=${B},cl=x=>Math.max(0,Math.min(1,x)),out=x=>1-Math.pow(1-cl(x),3)
// 자막은 자간이 천천히 벌어지며 떠오른다. 튀거나 흔들리지 않는다.
window.draw=t=>{
 const on=(id,a,z,inn=.22,o=.18,q='.l')=>{const e=$('#'+id),v=t>=a&&t<z;e.style.opacity=v?Math.min(cl((t-a)/inn+.1),cl((z-t)/o)):0;if(!v)return;const l=e.querySelector(q);if(l){l.style.letterSpacing=(-.02+.05*out((t-a)/(z-a)*1.1))+'em';l.style.filter='blur('+(7*(1-out((t-a)/.3)))+'px)'}return t-a}
 on('a',B*1.12,B*2-.04);on('b',B*2.02,B*3-.06);on('g',B*3.14,B*4-.04);on('h',B*4.1,B*5-.04);on('w',B*5.5,B*7-.05);on('s',B*9.3,B*10.8,.12,.35,'.big');on('k',B*11.1,B*13-.04)
 $('#p').style.opacity=t>=B*4&&t<B*7?.92*Math.min(cl((t-B*4)/.12+.2),cl((B*7-t)/.1)):0
 const u=on('e',B*13.3,99,.7);if(u!=null){$('#e svg').style.transform='translateX('+(30*(1-out(u/1.2)))+'px)';document.querySelectorAll('#e p').forEach((x,i)=>{const v=u-.75-i*.3;x.style.opacity=cl(v/.45)})}
}</script>`
const N=905,list=only?only.split(',').map(Number):[...Array(N).keys()],browser=await webkit.launch(),W=only?1:6
await Promise.all([...Array(W).keys()].map(async w=>{const p=await browser.newPage({viewport:{width:1920,height:1080}});await p.setContent(html);await p.evaluate(()=>Promise.all([document.fonts.load('600 80px K','가'),document.fonts.load('700 80px K','가')]).then(()=>document.fonts.ready))
 for(let k=w;k<list.length;k+=W){await p.evaluate(t=>draw(t),list[k]/30);await p.screenshot({path:join(out,String(list[k]).padStart(5,'0')+'.png'),omitBackground:true})}}))
await browser.close();console.log(list.length)

// 닫히지 않는 문(41웨이브부터): 떠안는 조건이 실제로 값을 바꾸는지, 문지기가 빌린 무기를 쓰는지, 여덟 번 버티면 닫히는지 실제 처리기로 본다.
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { webkit } from 'playwright'

const base='http://127.0.0.1:3030/slice/',root=new URL('../../slice/',import.meta.url)
const browser=await webkit.launch(),errors=[]
const cleared=[7,7,7,7,7,7,7,1]
const saved=(over={})=>({salv:0,diff:1,ships:{},log:{runs:9,got:[]},route:{open:[8,8,0],at:[8,8,0],watch:[0,0,0],kit:[[],[null,null,null,null,null,null,null,{l:22,w:'pulse',p:[8,5,3,2],u:{rapid:4,power:3,hull:3,orbit:3,homing:2},q:0}],[]],medal:[[0,0,0,0,0,0,0,0],cleared,[0,0,0,0,0,0,0,0]],...over}})
async function open(meta,size={width:844,height:390}){
 const context=await browser.newContext({viewport:size,hasTouch:true}),page=await context.newPage()
 page.on('pageerror',e=>errors.push(e.message))
 await page.route('**/*',r=>{const u=new URL(r.request().url());return u.href.startsWith(base)?r.fulfill({path:fileURLToPath(new URL(u.pathname.slice(7)||'index.html',root))}):r.abort()})
 await page.addInitScript(m=>{if(!localStorage.getItem('ns2_meta'))localStorage.setItem('ns2_meta',JSON.stringify(m))
  const raf=requestAnimationFrame;window.requestAnimationFrame=cb=>cb.name==='frame'?1:raf(cb)},meta)
 await page.goto(base+'?dev');await page.waitForFunction(()=>window.__test&&window.__begin)
 await page.evaluate(()=>{
  // 고른 카드 이름을 돌려주며 멈춘 화면을 모두 지난다.
  window.settle=()=>{const names=[];for(let i=0;i<40;i++){const st=__slice.state.ST
   if(st==='levelup'){const c=document.querySelector('#cards .card');names.push(c.dataset.term||'up');c.click()}
   else if(st==='reward')document.getElementById('rwCont').click();else break}
   return names}
  window.tough=()=>__test.fly({hp:1e6,maxhp:1e6})
  window.toWave=(w,more=.1)=>__test.fly({waveTime:(w-1)*20+more,lullUntil:0}) // 시계는 두고 웨이브만 넘긴다
  window.door=()=>{__begin(8);__fast(.1);const got=settle();__fast(.1);return got}
 })
 return {page,context}
}
const close=x=>x.context.close()

async function burdens(){
 const x=await open(saved()),{page}=x
 const start=await page.evaluate(()=>{__begin(8);__fast(.1);const shown=[];for(let i=0;i<20&&__slice.state.ST==='levelup';i++){
   const c=[...document.querySelectorAll('#cards .card')];if(c[0].dataset.term)shown.push({ids:c.map(k=>k.dataset.term),title:document.querySelector('#modal h2').textContent,reroll:getComputedStyle(document.getElementById('rerollBtn')).display,gain:c.map(k=>k.querySelector('.rr').textContent)})
   c[0].click()}
  return {shown,state:__slice.state,watch:__test.watch(),lvl:__slice.state.lvl}})
 assert.equal(start.shown.length,1,'문에서 출발하면 조건을 한 번 고른다')
 assert.equal(new Set(start.shown[0].ids).size,3)
 assert.equal(start.shown[0].title,'WATCH 1');assert.equal(start.shown[0].reroll,'none')
 assert.ok(start.shown[0].gain.every(g=>/^Salvage \+(20|25|30)%$/.test(g)))
 assert.deepEqual(start.watch.terms,[start.shown[0].ids[0]])
 assert.equal(start.state.from,8);assert.equal(start.state.wave,41);assert.equal(start.state.elitesKilled,8)
 // 조건마다: 떠안기 전과 뒤를 같은 자리에서 잰다.
 const r=await page.evaluate(()=>{
  const out={},ids=__test.termIds()
  const fresh=()=>{__begin(8);__fast(.05);__test.fly({termDue:0});const m=document.getElementById('modal');for(let i=0;i<20&&__slice.state.ST!=='play';i++){settle()};__test.fly({terms:[],termGain:0,maxhp:200,hp:200})}
  for(const id of ids){fresh();const a={...__test.watch(),eb:__test.diffK().eb,hp:__test.maxhp()};__test.term(id);const b={...__test.watch(),eb:__test.diffK().eb,hp:__test.maxhp()}
   out[id]={spawn:b.spawn/a.spawn,leak:b.leak/a.leak,srg:b.srg/a.srg,eb:b.eb/a.eb,hp:b.hp/a.hp,salv:b.salv/a.salv,gain:b.gain}}
  // 두꺼운 외피: 같은 적의 체력
  const foe=ids=>{fresh();for(const t of ids)__test.term(t);const n=__test.foeHp().length,hp=[];for(let i=0;i<30;i++)__test.spawn('drone',0);for(const f of __test.foeHp().slice(n))if(!f.vet)hp.push(f.hp);return Math.min(...hp)}
  out.shellHp=foe(['shells'])/foe([])
  const vet=ids=>{fresh();for(const t of ids)__test.term(t);let v=0,n=0;for(let k=0;k<25;k++){const at=__test.foeHp().length;for(let i=0;i<8;i++)__test.spawn('drone',0);for(const f of __test.foeHp().slice(at)){n++;v+=f.vet>0}
    __begin(8);__fast(.05);settle();__test.fly({terms:[...ids],termDue:0})}return v/n}
  out.vet=[vet([]),vet(['guard'])]
  return out})
 const near=(v,want,what)=>assert.ok(Math.abs(v-want)<.02,what+' '+v)
 const base1={spawn:1,leak:1,srg:1,eb:1,hp:1}
 const want={barrels:{eb:1.2},swarm:{spawn:1.25},plating:{hp:.75},cold:{srg:.65},flank:{leak:2}}
 for(const id of ['barrels','swarm','spite','tide','guard','plating','cold','dock','shells','keepers','flank']){
  assert.ok(r[id],id+' 없음')
  for(const [k,v] of Object.entries({...base1,...want[id]}))near(r[id][k],v,id+'.'+k)
  near(r[id].salv,1+r[id].gain,id+' 회수')
 }
 near(r.shellHp,1.35,'두꺼운 외피');assert.ok(r.vet[1]>1.8*r.vet[0],'강화된 적 비율 '+r.vet)
 // 행동으로만 드러나는 조건
 const acts=await page.evaluate(()=>{
  const out={},clear=terms=>{door();__test.fly({terms,termDue:0,safeAt:0});tough()}
  for(const on of [0,1]){clear(on?['tide']:[]);const seen=new Set;let n=0
   for(let i=0;i<19;i++){__fast(1);settle();const m=__test.foeTypes().filter(t=>t==='mine').length;n=Math.max(n,m)}out['mine'+on]=n}
  for(const on of [0,1]){clear(on?['dock']:[]);__test.fly({hp:1000,maxhp:1e6});toWave(__slice.state.wave+1);const b=__test.hp();__fast(.1);out['heal'+on]=Math.round(__test.hp()-b)}
  for(const on of [0,1]){clear(on?['keepers']:[]);__test.spawnBoss('monarch');out['echo'+on]=__test.watch().echo}
  return out})
 assert.ok(acts.mine1>=1,'기뢰가 흘러온다 '+JSON.stringify(acts))
 assert.ok(acts.mine1>acts.mine0,'조건이 없을 때보다 많다 '+JSON.stringify(acts))
 assert.ok(acts.heal0>=10&&acts.heal1<=0,'정비 '+JSON.stringify(acts))
 assert.equal(acts.echo0.length,1);assert.equal(acts.echo1.length,2);assert.ok(!acts.echo1.includes('monarch')&&new Set(acts.echo1).size===2)
 console.log('조건 11개',JSON.stringify({외피:r.shellHp.toFixed(2),강화된적:r.vet.map(v=>v.toFixed(2)),...acts}))
 // 열한 개를 모두 떠안아도 고를 것이 없다고 멈추지 않는다.
 const all=await page.evaluate(()=>{door();__test.fly({terms:__test.termIds(),termDue:__slice.state.t});tough();__fast(1);settle();return {st:__slice.state.ST,n:__test.watch().terms.length,due:__test.watch().due}})
 assert.deepEqual(all,{st:'play',n:11,due:0})
 await close(x)
}

async function borrowed(){
 const x=await open(saved()),{page}=x
 const r=await page.evaluate(()=>{
  const out={},kinds=['elite','monarch','hive','twin','minelayer','aegis','gatekeeper']
  for(const boss of ['elite','monarch','minelayer','gatekeeper'])for(const lent of kinds.filter(k=>k!==boss)){
   const run=on=>{door();tough();__test.fly({terms:[],termDue:0,diffSpawn:0});__test.spawnBoss(boss);const e=__test.watch().echo;if(!e)return null;e.length=0
    if(on)e.push(lent);let shots=0,minions=0,last=__test.ebCount(),foes=__test.foeCount()
    for(let i=0;i<220&&__test.boss();i++){__fast(.1);__test.bossHp(.95);settle();const n=__test.ebCount(),f=__test.foeCount();shots+=Math.max(0,n-last);minions+=Math.max(0,f-foes);last=n;foes=f}
    return {shots,minions}}
   out[boss+'+'+lent]=run(1)}
  return out})
 const rows=Object.entries(r)
 for(const [k,v] of rows)assert.ok(v&&v.shots+v.minions>0,k+' '+JSON.stringify(v))
 for(const k of rows.filter(([k])=>k.endsWith('+hive')||k.endsWith('+minelayer')).map(([k])=>k))assert.ok(r[k].minions>0,k+' '+JSON.stringify(r[k]))
 console.log('빌린 무기',rows.length,'가지')
 // 예고 고리가 먼저 뜨고 반 초쯤 뒤에 쏜다. 관문 8까지의 보스는 아무것도 빌리지 않는다.
 const early=await page.evaluate(()=>{__begin(0);__fast(.1);settle();__test.setT(700.2);__test.fly({wave:36,elitesKilled:7});__test.spawnBoss('monarch');return __test.watch().echo})
 assert.equal(early,null)
 await close(x)
}

async function eightWatches(){
 const x=await open(saved()),{page}=x
 const r=await page.evaluate(()=>{
  door();tough();const rows=[]
  for(let n=1;n<=9;n++){
   toWave(40+n*5);__fast(.1);settle()
   const boss=__test.boss(),wave=__slice.state.wave,before=__slice.state.salvRun
   __test.killBoss();const s=__slice.state;__fast(1.2) // 잔해가 터진 뒤에 알림이 뜬다
   const win=document.getElementById('bossIn'),v=document.getElementById('victory')
   rows.push({n,wave,boss:boss?.type,held:__test.watch().held.join(),pay:s.honorPay,small:win.querySelector('.wr span').textContent,seals:win.querySelectorAll('.seal .on').length,victory:!v.classList.contains('off'),title:v.querySelector('.clear-title').textContent})
   toWave(41+n*5);__fast(.1);settle();for(let k=0;k<6&&__test.watch().terms.length<=n;k++){__fast(1);settle()} // 레벨업이 끼면 시간이 거기서 끊긴다
   rows.at(-1).terms=__test.watch().terms.length
   tough()}
  return {rows,ST:__slice.state.ST,from:__slice.state.from}})
 for(const row of r.rows){
  assert.equal(row.wave,40+row.n*5);assert.ok(row.boss,'보스 '+row.n);assert.equal(row.held,[row.n,row.n,0].join(),'쉬운 난이도에도 같은 기록')
  assert.equal(row.victory,row.n===8,'문이 닫히는 화면은 여덟 번째에만 '+row.n)
  if(row.n!==8){assert.equal(row.small,'Watch '+row.n+' held');assert.equal(row.seals,Math.min(8,row.n))}
  assert.equal(row.terms,row.n+1,'근무마다 조건 하나 '+JSON.stringify(row))
 }
 assert.equal(r.rows[7].title,'THE DOOR IS SHUT');assert.equal(new Set(r.rows.slice(0,8).map(k=>k.boss)).size,8)
 assert.equal(r.ST,'play','문이 닫힌 뒤에도 비행은 이어진다')
 // 저장, 다시 켜기, 다시 버텨도 상금은 한 번. 무작위 카드로 되살아나는 강화를 얻었으면 한 번 더 격추한다.
 const again=await page.evaluate(()=>{const m=JSON.parse(localStorage.getItem('ns2_meta'));__die();if(__slice.state.ST==='play')__die();const from=document.querySelector('#overStats .result-from')?.textContent
  __begin(8);__fast(.1);settle();const fresh=__test.watch();const p0=__slice.state.honorPay;tough();toWave(45);__fast(.1);settle();__test.killBoss();return {watch:m.route.watch,got:m.log.got,from,terms:fresh.terms.length,pay:__slice.state.honorPay-p0}})
 assert.deepEqual(again.watch,[9,9,0]);assert.ok(again.got.includes('watch4')&&again.got.includes('watch8'));assert.equal(again.from,'From the door')
 assert.equal(again.terms,1,'새 비행은 조건 하나로 다시 시작한다');assert.equal(again.pay,0,'이미 버틴 근무는 상금이 없다')
 const clean=await page.evaluate(()=>{__begin(0);__fast(.2);settle();const w=__test.watch();return [w.terms.length,w.gain,w.salv,document.getElementById('holdTerms').childElementCount]})
 assert.deepEqual(clean.slice(0,2),[0,0])
 console.log('근무 아홉 번',r.rows.map(k=>k.boss).join(' '))
 await close(x)
}

async function saves(){
 // 문이 생기기 전 저장: 관문 8 훈장이 있으면 문이 열리고, 없으면 잠겨 있다.
 for(const [name,route,opened] of [['깬 저장',{open:[7,7,0],at:[7,7,0],watch:undefined},true],['못 깬 저장',{open:[7,7,0],at:[7,7,0],watch:undefined,medal:[[],[7,7,7,7,7,7,7,0],[]]},false],['망가진 저장',{open:[99,8,-3],at:[50,8,0],watch:['x',1e9,-2]},true]]){
  const x=await open(saved(route)),{page}=x
  await page.click('#routeBtn');await page.click('#gTrack .door')
  assert.equal(await page.locator('#rGo').isDisabled(),!opened,name)
  assert.equal(await page.locator('#gNo').textContent(),opened?(name==='망가진 저장'?'Shut':'Still open'):'Beyond gate 8',name)
  const held=await page.evaluate(()=>__test.watch().held);assert.ok(held.every(n=>Number.isInteger(n)&&n>=0&&n<=999),name+held)
  if(opened){await page.click('#rGo');const s=await page.evaluate(()=>{__fast(.1);settle();return __slice.state});assert.equal(s.from,8);assert.ok(s.lvl>=20,'무장 없이 온 사람도 채워 준다 '+s.lvl)}
  await close(x)
 }
 // 첫 관문부터 날아 관문 8을 깨면 문이 열리고, 죽은 뒤에는 문에서 다시 출발한다.
 const x=await open({salv:0,diff:1,ships:{}}),{page}=x
 const r=await page.evaluate(()=>{__begin(0);__fast(.1);settle();tough()
  for(let g=1;g<=8;g++){toWave(g*5);__fast(.1);settle();tough();__test.killBoss();__fast(.1);settle()}
  const title=document.querySelector('#victory .clear-next').textContent,shown=!document.getElementById('victory').classList.contains('off'),m=JSON.parse(localStorage.getItem('ns2_meta')).route
  toWave(41);__fast(.1);const terms=settle();__fast(2);terms.push(...settle());__die();return {title,shown,open:m.open,at:m.at,terms,again:document.querySelector('#retryBtn small').textContent}})
 assert.equal(r.shown,true);assert.match(r.title,/^THE GATE WILL NOT CLOSE/);assert.deepEqual([r.open[1],r.at[1]],[8,8]);assert.ok(r.terms.some(t=>t!=='up'),'41웨이브에서 조건을 고른다 '+r.terms)
 assert.equal(r.again,'THE DOOR')
 console.log('저장 이어받기 네 가지')
 await close(x)
}

async function layout(){
 for(const [width,height] of [[1280,720],[844,390],[667,375],[568,320],[390,844],[375,667],[320,568]]){
  const x=await open(saved({watch:[3,3,0]}),{width,height}),{page}=x
  await page.click('#routeBtn');await page.click('#gTrack .door')
  const route=await page.evaluate(()=>{const box=q=>{const r=document.querySelector(q).getBoundingClientRect();return [r.left,r.top,r.right,r.bottom]},hit=(a,b)=>Math.min(a[2],b[2])-Math.max(a[0],b[0])>1&&Math.min(a[3],b[3])-Math.max(a[1],b[1])>1
   const card=box('#gateCard'),inside=q=>{const r=box(q);return r[1]>=card[1]-1&&r[3]<=card[3]+1}
   return {over:[...document.querySelectorAll('#gTrack .gate,#rGo,.gtext,#gMedals')].filter(n=>{const r=n.getBoundingClientRect();return r.left<-.5||r.top<-.5||r.right>innerWidth+.5||r.bottom>innerHeight+.5}).map(n=>n.id||n.className),
    clash:hit(box('.gtext'),box('.gside')),fits:[...document.querySelectorAll('#gTrack .gate')].every((_,i)=>{document.querySelectorAll('#gTrack .gate')[i].click();return inside('.gtext')&&inside('#rGo')}),n:document.querySelectorAll('#gTrack .gate').length}})
  assert.deepEqual([route.over,route.clash,route.n,route.fits],[[],false,9,true],width+'×'+height+' '+JSON.stringify(route))
  const cards=await page.evaluate(()=>{__begin(8);__fast(.1);for(let i=0;i<20&&__slice.state.ST==='levelup'&&!document.querySelector('#cards .burden');i++)document.querySelector('#cards .card').click()
   const bad=[];for(const c of document.querySelectorAll('#cards .burden')){const r=c.getBoundingClientRect();if(r.left<0||r.right>innerWidth+.5||r.top<0||r.bottom>innerHeight+.5)bad.push('밖 '+[r.left,r.top,r.right,r.bottom])
     const kids=[...c.querySelectorAll('.nm,.ds')].map(n=>{const g=document.createRange();g.selectNodeContents(n);return g.getBoundingClientRect()}),tag=c.querySelector('.rr').getBoundingClientRect()
     for(const k of kids){if(k.bottom>r.bottom-6||k.right>r.right-2)bad.push('글 넘침');if(Math.min(k.right,tag.right)-Math.max(k.left,tag.left)>1&&Math.min(k.bottom,tag.bottom)-Math.max(k.top,tag.top)>1)bad.push('배지와 겹침')}}
   return {n:document.querySelectorAll('#cards .burden').length,bad}})
  assert.deepEqual(cards,{n:3,bad:[]},width+'×'+height)
  await close(x)
 }
 console.log('화면 일곱 크기')
}

try{
 const done=await Promise.allSettled([burdens(),borrowed(),eightWatches(),saves(),layout()])
 const bad=done.filter(d=>d.status==='rejected');for(const b of bad)console.log('실패',b.reason.message.slice(0,900),(b.reason.stack||'').split('\n').find(l=>l.includes('verify-watch'))||'')
 assert.deepEqual(errors,[]);assert.equal(bad.length,0)
 console.log('문 시험 통과')
}finally{await browser.close()}

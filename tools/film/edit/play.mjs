const B=60*4/119.39,F=n=>Math.round(n*B*60) // 한 마디의 장 수
const mob=(at,kinds,n=14)=>`for(let k=0;k<${n};k++)__test.spawn(${JSON.stringify(kinds)}[k%${kinds.length}],-8+k*${(16/n).toFixed(2)});`
const each=o=>`(t,i)=>{${Object.entries(o).map(([k,v])=>`if(i===${k}){${v}}`).join('')}}`
const X={}
// 1. 탄이 스쳐 가는 느린 화면
X.hook={pure:1,ai:0,from:0,ship:'C',warm:90,frames:F(1),seed:5,setup:()=>{__test.setT(38);__test.setWeapon('laser',1)},speed:t=>.26,
 each:(t,i)=>{if(i===-8){const x=__x,p=x.p;for(const [dx,dz,v] of [[-1.5,-6,13],[1.9,-9.5,14],[-2.6,-12,13],[.2,-13.5,13],[3.4,-7,13],[-4.4,-9,14],[4.9,-13,14],[-.9,-19,14]])x.ebShot(p.x+dx,p.z+dz,0,v)}
  if(i===20)__x.steer(1.5);if(i===66)__x.steer(-1.3)},
 cam:(t,c,{p})=>{const k=t/2.01;c.fov=62-6*k;c.position.set(.5+1.9*(1-k),.62+.25*k,p.z+3.5-.5*k);c.lookAt(p.x*.6-.3,.35,p.z-5)}}
// 2~3. 뒤따르던 카메라가 솟아올라 실제 게임 화면이 된다
X.rise={hud:1,ai:3,from:0,ship:'A',warm:200,frames:F(2),seed:11,setup:()=>{__test.setT(40);__test.setWeapon('spread',5);__test.setPrimary('spread')},
 each:`(t,i)=>{if(i<0){document.getElementById('ui').style.opacity=0;document.getElementById('fx').style.opacity=0}else{const o=Math.max(0,Math.min(1,(t-1.75)/.3));document.getElementById('ui').style.opacity=o;document.getElementById('fx').style.opacity=o}
  if(i===-90||i===20||i===110){${mob(0,['drone','chaff'],12)}}}`,
 cam:(t,c,{p})=>{const e=Math.max(0,Math.min(1,(t-.55)/1.35)),k=e*e*(3-2*e),m=(a,b)=>a+(b-a)*k,f=c.fov;const L=new __x.THREE.Vector3(m(p.x*.85,0),m(.5,0),m(-10,-6));c.fov=m(62,48);c.position.set(m(p.x*.8,0),m(2.1,14),m(p.z+5.6,16));c.lookAt(L)}}
// 4~5. 스치기: 옆에서 본 느린 화면, 이어서 서지가 차오르는 게임 화면
X.graze={pure:1,ai:0,from:2,ship:'A',warm:80,frames:F(1),seed:8,setup:()=>{__test.setT(150);__test.setWeapon('pulse',4)},speed:t=>.42,
 each:(t,i)=>{if(i===-10)for(let k=0;k<16;k++){const s=k%2?1:-1;__x.ebShot(__x.p.x+s*(1.15+((k*7)%5)*.62),__x.p.z-5-k*1.15,0,12)}if(i===26)__x.steer(.9);if(i===60)__x.steer(-.8);if(i===92)__x.steer(.6)},
 cam:(t,c,{p})=>{const k=t/2.01;c.fov=48;c.position.set(p.x*.4+4.6-1.6*k,1.5+.5*k,p.z-4.4+1.4*k);c.lookAt(p.x*.6,.1,p.z-.6)}}
// 보스가 쏜 탄 사이를 빠져나간다. 서지는 게임의 스침 판정이 채운다.
X.fill={hud:1,ai:0,from:3,ship:'A',warm:260,frames:F(1),seed:4,setup:()=>{__test.setT(205);__test.setWeapon('wlv',5);__test.setPrimary('spread');__test.fly({lvl:12});__test.bossCue('monarch')},
 each:(t,i)=>{const x=window.__x;if(!x)return;if(i===-120){x.steer(-1.4);__test.fly({surge:30})}if(i<0&&i>-120&&x.S.surge>30)x.S.surge=30;if(i===48)x.steer(1.5)
  const b=x.foes.find(f=>f.boss)?.m.position;if(!b)return;const T=66
  // 옆으로 옮기는 동안(46~70)에는 비워 둔다
  ;[4,13,22,31,40,74,83,92,101,110].forEach((at,k)=>{const cx=at<56?-1.4:1.5,s=k%2?1:-1;
   [s*1.05,-s*1.75,s*3.1,-s*3.7].forEach((d,n)=>{if(i!==at-T+n*3)return;const X0=b.x+d*.5,Z0=b.z+1;x.ebShot(X0,Z0,(cx+d-X0)*60/T,(x.p.z-Z0)*60/T)})})}}
// 6~7. 고르고, 무기가 자란다
X.pick={hud:1,ai:3,from:1,ship:'C',warm:170,frames:F(.5),seed:6,setup:()=>{__test.setT(75);__test.setWeapon('spread',3);__test.setPrimary('spread');__test.fly({lvl:7})},each:(t,i)=>{if(i===-26)__test.offerNow();if(i===50)document.querySelector('#cards>*').click()}}
const gun=(wp,ship,from,cam,o={})=>({pure:1,ai:3,from,ship,warm:220,frames:F(.5),seed:o.seed||9,setup:`()=>{__test.setT(${60+from*55});__test.setWeapon('wlv',10);${o.max?'__test.maxAllWeapons();':''}__test.setPrimary('${wp}');${o.more||''}}`,each:each({'-150':mob(0,['drone','chaff']),'-70':mob(0,['drone','chaff']),'-10':mob(0,['drone'])}),cam})
X.rail=gun('rail','D',3,(t,c,{p})=>{c.fov=60;c.position.set(p.x*.9+3.1-t*.5,1.5,p.z+4.5);c.lookAt(p.x*.9-1,.4,p.z-9)})
X.laser=gun('laser','B',4,(t,c,{p})=>{c.fov=60;c.position.set(p.x*.9-3.1+t*.5,1.35,p.z+4.2);c.lookAt(p.x*.9+1,.4,p.z-9)})
X.spread=gun('spread','E',7,(t,c,{p})=>{c.fov=64;c.position.set(p.x*.9,3.1+t*.5,p.z+5.4+t*.5);c.lookAt(p.x*.9,.2,p.z-9)},{max:1})
// 8. 보스가 다가온다
X.come={pure:1,ai:3,from:7,ship:'C',warm:200,frames:F(1),seed:10,setup:()=>{__test.setT(430);__test.setWeapon('wlv',8);__test.setPrimary('laser');__test.bossCue('gatekeeper')},
 cam:(t,c,{p,foes})=>{const b=foes.find(f=>f.boss)?.m.position||{x:0,z:-20},k=t/2.01;c.fov=44;c.position.set(b.x+5.4-3*k,.55+.5*k,b.z+11-4.6*k);c.lookAt(b.x,1.1,b.z)}}
// 9. 정적: 탄이 사방에서 조여 온다
X.still={pure:1,ai:0,from:7,ship:'C',warm:150,frames:F(1),seed:10,setup:()=>{__test.setT(430);__test.setWeapon('wlv',1);__test.setPrimary('pulse')},speed:t=>.3-.12*t/2,
 each:(t,i)=>{if(i<0)__test.fly({surge:100});if(i===-6){const x=__x,p=x.p;for(let r=0;r<3;r++)for(let k=0;k<18;k++){const a=k/18*6.283+r*.17,R=5.2+r*2.1;x.ebShot(p.x+Math.cos(a)*R,p.z+Math.sin(a)*R,-Math.cos(a)*5,-Math.sin(a)*5)}}},
 cam:(t,c,{p})=>{const k=t/2.01,a=.5+k*.75;c.fov=52-8*k;const R=6.6-1.7*k;c.position.set(p.x+Math.sin(a)*R,2.1-.7*k,p.z-Math.cos(a)*R);c.lookAt(p.x,.25,p.z)}}
// 10~11. 서지
X.surge={pure:1,ai:0,from:7,ship:'C',warm:150,frames:F(1),seed:10,setup:()=>{__test.setT(430);__test.setWeapon('wlv',10);__test.setPrimary('laser')},speed:t=>t<.12?.9:t<.9?.32:.32+.68*Math.min(1,(t-.9)/.6),
 each:(t,i)=>{if(i===-60){for(let k=0;k<13;k++)__test.spawnAt(k%2?'drone':'chaff',-7.5+k*1.25,-6-(k%3)*1.6)}if(i===-6){const x=__x,p=x.p;for(let r=0;r<3;r++)for(let k=0;k<18;k++){const a=k/18*6.283+r*.17,R=2.6+r*2;x.ebShot(p.x+Math.cos(a)*R,p.z+Math.sin(a)*R,-Math.cos(a)*2,-Math.sin(a)*2)}}if(i===0){__test.fly({surge:100});__surge()}},
 cam:(t,c,{p})=>{const e=Math.min(1,t/2.01),k=1-Math.pow(1-e,3);c.fov=58+8*k;c.position.set(p.x+1.2-1.2*k,1.9+3.6*k,p.z+4.2+4.4*k);const q=Math.exp(-t*3.2)*.16;c.position.x+=Math.sin(t*71)*q;c.position.y+=Math.sin(t*93+1)*q;c.lookAt(p.x,.2,p.z-6*k-1)}}
X.fall={pure:1,ai:3,from:7,ship:'C',warm:300,frames:F(.5),seed:13,setup:()=>{__test.setT(430);__test.maxAllWeapons();__test.setPrimary('spread');__test.bossCue('gatekeeper')},speed:t=>.62,
 each:(t,i)=>{if(i===4){const b=__x.foes.find(f=>f.boss);if(b)b.hp=1}},
 cam:(t,c,{p,foes})=>{const b=foes.find(f=>f.boss)?.m.position;if(b)window.__bp={x:b.x,z:b.z};const q=window.__bp||{x:0,z:-12},k=t/2.01;c.fov=50;c.position.set(q.x-5.5+1.5*k,2.3+.6*k,q.z+10-1.5*k);c.lookAt(q.x,.8,q.z)}}
X.strike={hud:1,ai:3,from:7,ship:'C',warm:300,frames:F(.5),seed:13,setup:()=>{__test.setT(430);__test.maxAllWeapons();__test.setPrimary('laser');__test.fly({lvl:28});__test.bossCue('gatekeeper')},
 each:(t,i)=>{const b=window.__x?.foes.find(f=>f.boss);if(b&&i>=0)b.hp=b.max*(.3-.27*t)}}
// 12~13. 보스 여덟
const boss=(k,z,ship,wp,s,sx)=>({pure:1,ai:3,from:z,ship,warm:330,frames:F(.25)+2,seed:s,setup:`()=>{__test.setT(${60+z*55});__test.setWeapon('wlv',6);__test.setPrimary('${wp}');__test.bossCue('${k}')}`,
 cam:`(t,c,{foes})=>{const b=foes.find(f=>f.boss)?.m.position||{x:0,z:-16};c.fov=46;c.position.set(b.x+${sx}*(4.4-t*2.2),1.5+t*.7,b.z+8.6-t*2.6);c.lookAt(b.x-(${sx})*.3,.95,b.z)}`})
Object.assign(X,{b1:boss('warden',0,'A','spread',3,1),b2:boss('elite',1,'F','pulse',4,-1),b3:boss('hive',2,'B','spread',5,1),b4:boss('monarch',3,'C','spread',6,-1),b5:boss('twin',4,'D','rail',7,1),b6:boss('minelayer',5,'E','pulse',8,-1),b7:boss('aegis',6,'A','rail',9,1),b8:boss('gatekeeper',7,'C','laser',10,-1)})
X.full={hud:1,ai:3,from:6,ship:'E',warm:330,frames:F(.5),seed:23,setup:()=>{__test.setT(360);__test.maxAllWeapons();__test.setPrimary('spread');__test.fly({lvl:26,surge:92});__test.bossCue('hive')},
 each:(t,i)=>{if(i===16){__test.fly({surge:100});__surge()}}}
X.play1={hud:1,ai:3,from:4,ship:'C',warm:300,frames:F(.5),seed:31,setup:()=>{__test.setT(250);__test.setWeapon('wlv',9);__test.setPrimary('laser');__test.fly({lvl:17,surge:44});__test.bossCue('twin')}}
X.play2={hud:1,ai:3,from:5,ship:'D',warm:300,frames:F(.5),seed:37,setup:()=>{__test.setT(300);__test.setWeapon('wlv',10);__test.setPrimary('rail');__test.fly({lvl:21,surge:62});__test.bossCue('aegis')}}
// 15~16. 끝 화면
X.end={pure:1,css:'',ai:0,from:0,ship:'C',warm:90,frames:F(2)+20,seed:2,setup:()=>{__test.setT(1);__test.setWeapon('pulse',1)},speed:t=>.8,
 each:(t,i)=>{for(const f of window.__x?.foes||[])f.m.visible=false},
 cam:(t,c,{p})=>{const k=Math.min(1,t/4),e=1-Math.pow(1-k,2);c.fov=36;c.position.set(p.x-2.6+1.1*e,.75+.35*e,p.z-7.2-.9*e);c.lookAt(p.x-2.35,1.15,p.z)}}
export default X

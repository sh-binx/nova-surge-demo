# 실제 녹음으로 장면 소리를 만들고 음악과 섞는다: sound.py <게임 소리 폴더> <결과.wav> <비행 녹음 폴더> <USC 녹음 폴더> <실사 폴더> (녹음은 모두 CC0, 저장소에는 넣지 않는다)
import sys,os,json,subprocess as sp,numpy as np,random,math
from scipy.signal import butter,sosfilt,resample_poly
T,OUT,FA,US,G=sys.argv[1:6];FA+='/';US+='/';B=240/119.39;R=48000;N=905;L=int(N/30*R)
ROOT=os.path.dirname(os.path.abspath(__file__))+'/../../../';NS=ROOT+'tools/sounds/src/'
C={}
def dec(p):
    if p not in C:C[p]=np.frombuffer(sp.run(['ffmpeg','-v','error','-i',p,'-f','f32le','-ac','2','-ar',str(R),'-'],capture_output=True,check=True).stdout,np.float32).reshape(-1,2).astype(float)
    return C[p]
F=lambda n:dec(FA+n+'.wav');S=lambda n:dec(NS+n+'.wav')
flt=lambda x,f,t:sosfilt(butter(2,f,t,fs=R,output='sos'),x,axis=0)
unit=lambda x:x/(abs(x).max()+1e-9)
def rate(x,k):return np.stack([np.interp(np.arange(0,len(x)-1,k),np.arange(len(x)),x[:,c]) for c in(0,1)],1)
def lufs(x):
    p=sp.run(['ffmpeg','-hide_banner','-f','f32le','-ac','2','-ar',str(R),'-i','-','-af','ebur128=peak=true','-f','null','-'],input=x.astype(np.float32).tobytes(),capture_output=True).stderr.decode();t=p[p.rindex('Summary'):]
    return [float(t.split(k)[1].split()[0]) for k in('I:','Peak:')]
fx=np.zeros((L+6*R,2));bed=np.zeros((L+6*R,2))
def put(x,t,g=1,pan=0,to=None,bus=None):
    i=int(t*R);x=x.copy();
    if i<0:x=x[-i:];i=0
    n=len(x);p=np.linspace(pan,pan if to is None else to,n);a=(p+1)*np.pi/4;m=x.mean(1);w=.45
    y=np.stack([(w*x[:,0]+(1-w)*m)*np.cos(a)*1.414,(w*x[:,1]+(1-w)*m)*np.sin(a)*1.414],1)*g;(fx if bus is None else bus)[i:i+n]+=y[:len(fx)-i]
def env(x,pts):t=np.arange(len(x))/R;return x*np.interp(t,*zip(*pts))[:,None]
def loop(x,sec):
    n=int(sec*R);X=int(.4*R);o=np.zeros((n+len(x),2));i=0
    while i<n:
        y=x.copy();y[:X]*=np.sin(np.linspace(0,np.pi/2,X))[:,None];y[-X:]*=np.cos(np.linspace(0,np.pi/2,X))[:,None];o[i:i+len(y)]+=y[:len(o)-i];i+=len(x)-X
    return o[:n]
def boom(t,g=1,k=1,lp=None,pan=0,w=0):   # 폭발: 몸통 녹음 + 저음 + 금속 파편
    x=unit(rate(F(('Blast','Blast1','Blast2')[w%3]),k));x=x if lp is None else unit(flt(x,lp,'lowpass'));put(x,t,g,pan)
    n=int(.8*R);u=np.arange(n)/R;s=np.sin(2*np.pi*np.cumsum(38+70*np.exp(-u*16))/R)*np.exp(-u*5.5);put(np.stack([s,s],1),t,g*.55)
def zip_(t,g,k,a,b):x=unit(flt(rate(F('Rush'),k),500,'highpass'));put(x,t,g,a,b)
def passby(t,g,a,b,k=1.0):   # 엔진이 다가와 스쳐 멀어진다(높낮이가 떨어진다)
    n=int(1.5*R);u=np.arange(n)/R-.62;src=F('Overdrive') if len(F('Overdrive'))>n*1.4 else loop(F('Exhaust'),3.2);sp_=k*(1.22-.36/(1+np.exp(-u*14)));ph=np.cumsum(sp_);x=np.stack([np.interp(ph,np.arange(len(src)),src[:,c]) for c in(0,1)],1)
    put(unit(x*(1/(1+(u*5.2)**2))[:,None]),t-.62,g,a,b)
r=random.Random(3);f=lambda n:n/30
def engine(t0,sec,g,k,lp,fin=.05,fo=.08):x=unit(flt(rate(loop(F('Exhaust'),sec*k+1.0),k),lp,'lowpass'))[:int(sec*R)];y=unit(loop(F('Slipstream'),sec));x=x+.55*y[:len(x)];put(env(x,[(0,0),(fin,1),(sec-fo,1),(sec,0)]),t0,g,bus=bed)
ev=lambda name:json.load(open(f'{G}/{name}.json'))   # 장면 도구가 적어 둔 폭발 기록 [장, x, y, z, 크기]
rum=flt(dec(US+'GOLD_TAPE_43_Seismic_Effects__G43-09-Low Muffled Rumble.wav')[2*R:],220,'lowpass')
def hum(t0,sec,g,k=.8):x=unit(rate(loop(rum[:int(3*R)],sec*k+1),k))[:int(sec*R)];put(env(x,[(0,0),(.25,1),(sec-.2,1),(sec,0)]),t0,g,bus=bed)
def fire(t,g,k,pan):put(unit(rate(S('pulse'),k)),t,g,pan)
# 0 선단과 관문: 큰 배의 낮은 울림 위로 호위기가 앞질러 나간다
hum(0,2*B+.2,.8);engine(0,B,.22,.8,1200,.004);passby(.55,1.0,-.8,.35,.95);put(unit(flt(rate(F('Frame'),.42),1500,'lowpass')),.9,.22,.4,.1)
# 1 호위
engine(B,B,.4,1.0,2100)
# 2 습격
for i in range(6):passby(2*B+.18+i*.13,.32,(-.7,.6)[i%2],(.3,-.1)[i%2],1.35+.07*i)
for i in range(20):fire(2*B+f(5+i*2.6)+r.uniform(-.02,.02),.16,.62+r.uniform(-.05,.05),r.uniform(-.6,.4))
for i,e in enumerate(ev('ambush')):boom(2*B+f(e[0]),.95 if e[4]>9 else .5,.72,None if e[4]>9 else 1800,-.2+r.uniform(-.2,.2),i)
put(unit(rate(F('Breach'),.75)),2*B+.75,.5,-.2)
for i in range(9):fire(2*B+f(8+i*3.4),.2+.012*i,1.0+r.uniform(-.04,.04),-.45)   # 호위기가 쏘며 화면 왼쪽 위로 스쳐 나간다
passby(2*B+1.2,1.0,-.35,-.9)
# 3 돌진
engine(3*B,B,.45,1.08,2600)
for i,e in enumerate(ev('dive')):boom(3*B+f(e[0]),1.0 if i==0 else .5,.75 if i==0 else .95,None,(0,.3,.5,.2)[i%4],i)
for i in range(20):fire(3*B+f(6+i*2.7),.24,1.0+r.uniform(-.04,.04),(-.3,.3)[i%2])
for i in range(8):zip_(3*B+.1+i*.24,r.uniform(.25,.5),r.uniform(.85,1.3),(-.2,.2)[i%2],(-.95,.95)[i%2])
passby(3*B+1.78,1.0,.1,-.6)
# 4 스침
engine(4*B,B,.5,1.05,2400)
for i in range(18):zip_(4*B+f(-1+i*3.2)+r.uniform(-.02,.02),(.75 if i%4==1 else .4),r.uniform(.75,1.15),-.8,.85)
# 5~7 실제 플레이: 게임이 낸 소리 그대로
for name,at,n in(('fill',5,1),('pick',6,.5),('play1',6.5,.5),('play2',7,.5),('full',7.5,.5)):
    x=dec(f'{T}/{name}.wav');d=int(n*B*R);x=x[:d+int(.2*R)].copy();x*=10**((-11-lufs(x[:d])[0])/20) if n>=.4 and lufs(x[:d])[0]>-60 else 1;x[:240]*=np.linspace(0,1,240)[:,None]
    if len(x)>d:x[d:]*=np.linspace(1,0,len(x)-d)[:,None]**2
    put(x,at*B,1.0)
# 8~9 보스 넷
for i in range(4):t=(8+i*.5)*B;boom(t,.8,.55+.05*i,900,0,i);put(unit(flt(rate(F('Buckling'),.55+.08*i),1800,'lowpass')),t+.05,.42,(-.4,.4)[i%2],0)
# 10 정적, 모으기
hum(10*B,B-.08,.55,.7);put(env(unit(flt(rate(F('Slipstream')[::-1],.7)[:int(B*R)],900,'lowpass')),[(0,.1),(B*.6,.25),(B-.09,1),(B-.05,0)]),10*B,.42)
c=unit(rate(S('charge'),.24));put(env(c[:int((B-.05)*R)],[(0,0),(.3,.4),(min(len(c)/R,B-.1),1)]),10*B+max(0,B-.06-len(c)/R),.5)
# 10.5 적이 좁혀 온다
put(unit(flt(rate(F('Frame'),.36),1300,'lowpass')),10.5*B,.4,.2)
for i in range(4):passby(10.5*B+.45+i*.12,.2,(-.6,.7)[i%2],(-.2,.3)[i%2],1.3+.08*i)
# 11 서지
boom(11*B,1.15,.62,None,0,1);boom(11*B+.02,.7,1.0,None,0,2);put(unit(rate(F('Overdrive'),.8)),11*B,.5)
for i,e in enumerate(ev('burst')):
    big=e[2]<-120;boom(11*B+f(e[0]),.7 if big else .2+.03*e[4],.62 if big else 1.0+.02*(i%7),None,max(-.8,min(.8,e[1]/(40 if big else 18))),i)
    if i%4==0:put(unit(rate(S('breakup'),1.1)),11*B+f(e[0])+.03,.22,.3)
# 12 무너짐
for i,e in enumerate(x for x in ev('breakup') if x[0]>0):boom(12*B+f(e[0]),1.0 if e[4]>16 else .5,.6 if e[4]>16 else .8,None,max(-.7,min(.7,e[1]/30)),i)
put(unit(rate(F('Breakup'),.7)),12*B+.1,.6,-.4);put(unit(rate(F('Breach'),.7)),12*B+.55,.6,.4);gi=dec(US+'SSE_Library_METAL__METLMvmt-GIRDERS_Steel girders wrench and tear; creaking metal_CS_USC.wav');put(env(unit(gi[R:R+int(2.2*R)]),[(0,0),(.2,1),(1.7,1),(2.2,0)]),12*B+.2,.45);passby(12*B+1.62,1.0,-.2,-.9)
# 13~14 열린 관문을 지나 귀환
boom(13*B,.55,.5,500);put(unit(flt(rate(F('Frame'),.42),1500,'lowpass')),13*B+.05,.3,.3);passby(13*B+.45,.5,-.7,.3,.9);hum(13*B,2*B,.6);x=unit(flt(loop(F('Slipstream'),2*B),800,'lowpass'));put(env(x,[(0,0),(.4,.5),(2.6,.35),(4.0,0)]),13*B,.22,bus=bed)
fx=(fx+bed)[:L]
mus=np.zeros((L,2));m=dec(ROOT+'slice/bgm-combat.mp3');s=lambda bar:int((.51+bar*B)*R);X=int(.03*R);v7=int(10*B*R)
a=m[s(0):s(10)+X].copy();a[:200]*=np.linspace(0,1,200)[:,None];a[-X:]*=np.cos(np.linspace(0,np.pi/2,X))[:,None];b=m[s(12)-X:s(12)+L-v7].copy();b[:X]*=np.sin(np.linspace(0,np.pi/2,X))[:,None]   # 열째 마디 뒤 음악이 숨을 고르는 대목으로 건너뛰어 서지와 함께 다시 터진다
mus[:len(a)]+=a;mus[v7-X:v7-X+len(b)]+=b;t=np.arange(L)/R/B
mus*=np.interp(t,[0,9.95,10.05,10.95,11,14.2,14.95],[1,1,.8,.6,1.1,1,0])[:,None]
la,lb=lufs(mus)[0],lufs(fx)[0];fx*=10**((la-.5-lb)/20);print('음악',la,'효과음',lb)
# 큰 폭발 때 음악이 잠깐 물러난다
e=np.sqrt(np.convolve((flt(fx,4000,'lowpass')**2).mean(1)[::48],np.ones(80)/80,'same'));e=np.interp(np.arange(L),np.arange(len(e))*48,e);mus*=(1/(1+1.1*np.clip(e/np.percentile(e,97),0,1.4)))[:,None]
mix=mus+fx;mix[-int(.5*R):]*=np.linspace(1,0,int(.5*R))[:,None]
for _ in range(3):
    mix*=10**((-14.5-lufs(mix)[0])/20);p=sp.run(['ffmpeg','-v','error','-f','f32le','-ac','2','-ar',str(R),'-i','-','-af','aresample=192000,alimiter=limit=0.8:attack=3:release=60:level=false,aresample=48000','-f','f32le','-'],input=mix.astype(np.float32).tobytes(),capture_output=True,check=True).stdout;mix=np.frombuffer(p,np.float32).reshape(-1,2).astype(float)
sp.run(['ffmpeg','-v','error','-y','-f','f32le','-ac','2','-ar',str(R),'-i','-','-c:a','pcm_s24le',OUT],input=mix.astype(np.float32).tobytes(),check=True);print('최종',lufs(mix),len(mix)/R)
for i in range(15):z=mix[int(i*B*R):int((i+1)*B*R)];zf=fx[int(i*B*R):int((i+1)*B*R)];print(i,'전체 %.1f 효과음 %.1f'%tuple(20*np.log10(np.sqrt((y**2).mean())+1e-9) for y in(z,zf)))

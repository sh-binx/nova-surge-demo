# 실사 장면과 실제 플레이 화면을 이어 붙인다: cut.py <실사 폴더> <플레이 폴더> <자막 폴더> <소리> <결과.mp4>
import sys,os,glob,subprocess as sp
G,T,C,A,OUT=sys.argv[1:6];B=240/119.39;N=905
plan=[('opening',0,1),('escort',1,1),('ambush',2,1),('dive',3,1),('graze',4,1),('*fill',5,1),('*pick',6,.5),('*play1',6.5,.5),('*play2',7,.5),('*full',7.5,.5)]+[(f'b{i+1}',8+i*.5,.5) for i in range(4)]+[('face',10,.5),('stand',10.5,.5),('burst',11,1),('breakup',12,1),('through',13,.5),('home',13.5,1.5)]
os.makedirs('seq2',exist_ok=True);miss=[]
for name,at,n in plan:
    play=name[0]=='*';a,b=round(at*B*30),min(N,round((at+n)*B*30));src=sorted(glob.glob(f'{T}/{name[1:]}-*.jpg' if play else f'{G}/{name}-*.jpg'))
    if not src:miss.append(name);continue
    if len(src)<(b-a)*(2 if play else 1):print('모자람',name,len(src),b-a)
    for k in range(a,b):
        d=f'seq2/{k:05d}.jpg'
        if os.path.islink(d):os.remove(d)
        os.symlink(os.path.abspath(src[min((k-a)*(2 if play else 1),len(src)-1)]),d)
print('없는 장면',miss)
# 고운 필름 입자를 전체에 얹어 실사와 플레이 화면의 결을 맞춘다. 플레이 구간은 넓게 자르지 않는다.
vf="[0:v]scale=1920:1080:flags=lanczos,setsar=1,noise=alls=3:allf=t[v];[v][1:v]overlay=format=auto,format=yuv420p[o]"
sp.run(['ffmpeg','-v','error','-y','-framerate','30','-i','seq2/%05d.jpg','-framerate','30','-i',f'{C}/%05d.png','-i',A,'-filter_complex',vf,'-map','[o]','-map','2:a','-c:v','libx264','-preset','slow','-crf','19','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','-c:a','aac','-b:a','256k','-movflags','+faststart','-t',f'{N/30:.4f}',OUT],check=True)

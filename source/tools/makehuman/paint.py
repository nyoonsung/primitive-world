# UV 공간에서 3D 위치를 구해, 위치 기반으로 피부·눈썹·수염·입술·가죽 허리싸개·발싸개를 그린다
import numpy as np, json
from PIL import Image
S=2048
d=json.load(open('/home/claude/mh/mh.json'))
V=np.array(d['v']); VT=np.array(d['vt']); B=d['bones']
P=np.zeros((S,S,3),np.float32); M=np.zeros((S,S),bool)
for f,g in zip(d['faces'],d['fg']):
    if g!='body': continue
    for a,b,c in ([0,1,2],[0,2,3]) if len(f)==4 else ([0,1,2],):
        ia=[f[a],f[b],f[c]]
        uv=np.array([VT[i[1]] for i in ia])*S; uv[:,1]=S-uv[:,1]
        p3=np.array([V[i[0]] for i in ia])
        x0,y0=np.floor(uv.min(0)).astype(int); x1,y1=np.ceil(uv.max(0)).astype(int)
        x0=max(x0-1,0);y0=max(y0-1,0);x1=min(x1+1,S-1);y1=min(y1+1,S-1)
        xs,ys=np.meshgrid(np.arange(x0,x1+1)+0.5,np.arange(y0,y1+1)+0.5)
        v0=uv[1]-uv[0];v1=uv[2]-uv[0];den=v0[0]*v1[1]-v1[0]*v0[1]
        if abs(den)<1e-9: continue
        wx=xs-uv[0][0];wy=ys-uv[0][1]
        b1=(wx*v1[1]-v1[0]*wy)/den; b2=(v0[0]*wy-wx*v0[1])/den; b0=1-b1-b2
        m=(b0>=-0.02)&(b1>=-0.02)&(b2>=-0.02)
        pts=b0[...,None]*p3[0]+b1[...,None]*p3[1]+b2[...,None]*p3[2]
        sub=P[y0:y1+1,x0:x1+1]; sm=M[y0:y1+1,x0:x1+1]
        sub[m]=pts[m]; sm[m]=True
print('covered',M.mean())
x,y,z=P[...,0],P[...,1],P[...,2]
rng=np.random.default_rng(3)
def noise(sc,seed):
    # 3D 값 노이즈 (해시 격자 보간)
    q=P*sc+seed; i=np.floor(q).astype(np.int64); fr=q-i; fr=fr*fr*(3-2*fr)
    def h(ix,iy,iz): return ((ix*73856093)^(iy*19349663)^(iz*83492791))%1000/1000.0
    out=0
    for dx in (0,1):
        for dy in (0,1):
            for dz in (0,1):
                w=(fr[...,0] if dx else 1-fr[...,0])*(fr[...,1] if dy else 1-fr[...,1])*(fr[...,2] if dz else 1-fr[...,2])
                out=out+w*h(i[...,0]+dx,i[...,1]+dy,i[...,2]+dz)
    return out
def fbm(sc,seed,o=4):
    s=0;a=0.5
    for k in range(o): s=s+a*noise(sc*2**k,seed+k*17); a*=0.5
    return s/0.94
def bp(n,e='head'): return np.array(B['mixamorig:'+n][e])
def near(c,r): return np.clip(1-np.linalg.norm(P-c,axis=-1)/r,0,1)
# 기본 피부: 햇볕에 그을린 구릿빛
col=np.zeros((S,S,3),np.float32); col[:]=np.array([165,112,82])/255
n1=fbm(18,1); n2=fbm(70,5)
col*= (0.9+0.2*n1)[...,None]
col*= (0.95+0.08*n2)[...,None]
red=np.array([0.72,0.36,0.30])
for c,r,k in [(bp('LeftForeArm'),0.06,0.35),(bp('RightForeArm'),0.06,0.35),(bp('LeftLeg'),0.08,0.35),(bp('RightLeg'),0.08,0.35),(bp('LeftHand','tail'),0.07,0.25),(bp('RightHand','tail'),0.07,0.25)]:
    w=near(c,r)*k; col=col*(1-w[...,None])+red*w[...,None]
# 얼굴 기준점
head=bp('Head'); eyes=[]
gv={}
for f,g in zip(d['faces'],d['fg']):
    if g in('helper-l-eye','helper-r-eye'): gv.setdefault(g,set()).update(i[0] for i in f)
for g in ('helper-l-eye','helper-r-eye'): eyes.append(V[list(gv[g])].mean(0))
E=np.array(eyes); ec=E.mean(0)
front=(y<ec[1]+0.035)
# 볼·코 혈색
col=col*(1-near(ec+np.array([0,-0.08,-0.04]),0.05)[...,None]*0.2)+red*near(ec+np.array([0,-0.08,-0.04]),0.05)[...,None]*0.2
# 눈썹
brow=np.zeros((S,S))
for e in E:
    side=np.sign(e[0]); dx=(x-e[0])*side
    zc=e[2]+0.022+0.006*np.clip(dx/0.03,-1,1)-0.006*np.clip(dx/0.03,0,1)**2
    m=front&(np.abs(z-zc)<0.0065*(1-np.clip((dx-0.01)/0.03,0,1)*0.5))&(dx>-0.022)&(dx<0.03)&(np.abs(x)>0.006)
    brow=np.maximum(brow,m*(0.6+0.4*fbm(900,9)))
col=col*(1-brow[...,None]*0.85)+np.array([0.07,0.05,0.04])*brow[...,None]*0.85
# 수염: 코 아래 ~ 턱, 앞·옆 (입술 제외)
lips=np.asarray(Image.open('/tmp/mpfb/src/mpfb/data/textures/mpfb_lips.jpg').convert('L').resize((S,S)))/255.0
jaw=(z<ec[2]-0.045)&(z>ec[2]-0.135)&(y<ec[1]+0.07)&(np.abs(x)<0.07)
neckcut=np.clip((z-(ec[2]-0.135))/0.02,0,1)*np.clip((ec[1]+0.07-y)/0.03,0,1)
soft=np.clip((ec[2]-0.045-z)/0.012,0,1)*np.clip((0.07-np.abs(x))/0.012,0,1)
beard=jaw*neckcut*soft*(1-np.clip(lips*2.5,0,1))*np.clip(0.55+0.6*fbm(500,21),0,1)
mous=(np.abs(z-(ec[2]-0.068))<0.008)&front&(np.abs(x)<0.03)
beard=np.maximum(beard,mous*(1-lips)*0.9)
col=col*(1-beard[...,None]*0.9)+np.array([0.07,0.05,0.04])*(0.8+0.4*fbm(1500,22))[...,None]*beard[...,None]*0.9
# 두피 머리카락: 이마선 위와 뒤통수
hairline=ec[2]+0.045+0.012*np.clip(np.abs(x)/0.05,0,1)
scalp=((z>hairline)|((y>ec[1]+0.085)&(z>ec[2]-0.07)))&(z>ec[2]-0.08)&(np.abs(x)<0.1)&(y>ec[1]-0.06)
ears=(np.abs(np.abs(x)-0.075)<0.02)&(z<ec[2]+0.01)&(z>ec[2]-0.06)&(y<ec[1]+0.11)
scalp=scalp&~ears
streak=0.7+0.5*fbm(np.float32(1),0) if False else 0.75+0.45*noise(np.float32(300),3)
col=np.where(scalp[...,None],np.array([0.05,0.035,0.028])*streak[...,None],col)
# 입술·젖꼭지·손발톱
col=col*(1-lips[...,None]*0.5)+np.array([0.5,0.26,0.22])*lips[...,None]*0.5
for nm,cc,k in [('aureolae',[0.42,0.24,0.18],0.6),('fingernails',[0.78,0.6,0.52],0.6),('toenails',[0.7,0.55,0.45],0.6),('eyelids',[0.45,0.28,0.22],0.25)]:
    m=np.asarray(Image.open(f'/tmp/mpfb/src/mpfb/data/textures/mpfb_{nm}.jpg').convert('L').resize((S,S)))/255.0
    col=col*(1-m[...,None]*k)+np.array(cc)*m[...,None]*k
# 가죽 허리싸개: 엉덩이부터 허벅지 위까지 몸에 감긴 가죽 + 아래 끝 모피 테
hip=bp('Hips'); knee=bp('LeftLeg')
hemZ=hip[2]-0.2-0.03*np.sin(np.arctan2(y-hip[1],x)*5)-0.02*fbm(40,31)
inwrap=(z<hip[2]+0.07)&(z>hemZ)&(np.abs(x)<0.21)
leather=np.array([0.36,0.22,0.13])*(0.8+0.4*fbm(60,40))[...,None]*(0.85+0.15*fbm(400,41))[...,None]
col=np.where(inwrap[...,None],leather,col)
fur=(z<=hemZ+0.03)&(z>hemZ-0.015)&(np.abs(x)<0.21)
furc=np.array([0.42,0.33,0.24])*(0.6+0.6*fbm(500,50))[...,None]
col=np.where(fur[...,None],furc,col)
stitch=inwrap&(np.abs(z-(hip[2]+0.05))<0.0025)&(np.sin(np.arctan2(y-hip[1],x)*80)>0.3)
col=np.where(stitch[...,None],np.array([0.75,0.66,0.5]),col)
# 발싸개: 발목 위 8cm 까지 가죽 끈
ank=bp('LeftFoot')[2]
wrap=(z<ank+0.06)
strap=wrap&(np.sin((z*260)+x*40)>-0.2)
col=np.where(wrap[...,None],np.where(strap[...,None],np.array([0.3,0.2,0.12])*(0.8+0.4*fbm(200,60))[...,None],np.array([0.2,0.13,0.08])),col)
# 흙먼지: 정강이 아래로
dirt=np.clip((knee[2]-z)/0.4,0,1)*np.clip(fbm(25,70)*1.4-0.3,0,1)*0.45
col=col*(1-dirt[...,None])+np.array([0.3,0.24,0.17])*dirt[...,None]
# 흉터 두 줄
for c,dvec in [(np.array([0.08,-0.1,1.35]),np.array([0.7,0,0.7])),(np.array([-0.3,0,1.38]),np.array([1,0,0.2]))]:
    dvec=dvec/np.linalg.norm(dvec); rel=P-c; t=rel@dvec; perp=np.linalg.norm(rel-t[...,None]*dvec,axis=-1)
    sc=(np.abs(t)<0.05)&(perp<0.002)
    col=np.where(sc[...,None],col*1.25+0.05,col)
col=np.clip(col,0,1)
img=(col*255).astype(np.uint8)
# UV 섬 바깥으로 색 번지기 (밉맵 경계 이음새 방지)
from scipy import ndimage
mask=M.copy()
for it in range(6):
    dil=ndimage.binary_dilation(mask)
    ring=dil&~mask
    if not ring.any(): break
    for ch in range(3):
        s=ndimage.uniform_filter(np.where(mask,img[...,ch],0).astype(np.float32),3); w=ndimage.uniform_filter(mask.astype(np.float32),3)
        img[...,ch]=np.where(ring,(s/np.maximum(w,1e-3)).astype(np.uint8),img[...,ch])
    mask=dil
Image.fromarray(img).save('/home/claude/mh/skin.png')
np.save('/home/claude/mh/eyes.npy',E)
print('ok',E)

# CMU BVH → 몸 좌표(+Y 위, +Z 앞, +X 왼쪽) 뼈별 회전(휴지 대비) 클립으로 변환
import sys, json, numpy as np
sys.path.insert(0,'/home/claude/anim'); import bvh
from scipy.spatial.transform import Rotation as Rot, Slerp
D='/tmp/cmu/data/'
MAP={'Hips':'Hips','LowerBack':'Spine','Spine':'Spine1','Spine1':'Spine2','Neck1':'Neck','Head':'Head',
     'LeftShoulder':'LeftShoulder','LeftArm':'LeftArm','LeftForeArm':'LeftForeArm','LeftHand':'LeftHand',
     'RightShoulder':'RightShoulder','RightArm':'RightArm','RightForeArm':'RightForeArm','RightHand':'RightHand',
     'LeftUpLeg':'LeftUpLeg','LeftLeg':'LeftLeg','LeftFoot':'LeftFoot','LeftToeBase':'LeftToeBase',
     'RightUpLeg':'RightUpLeg','RightLeg':'RightLeg','RightFoot':'RightFoot','RightToeBase':'RightToeBase'}
CHILD={'LeftArm':'LeftForeArm','LeftForeArm':'LeftHand','LeftHand':'LeftHandIndex1','RightArm':'RightForeArm','RightForeArm':'RightHand','RightHand':'RightHandIndex1',
       'LeftUpLeg':'LeftLeg','LeftLeg':'LeftFoot','RightUpLeg':'RightLeg','RightLeg':'RightFoot'}
CANON={'Left':np.array([1,0,0.]),'Right':np.array([-1,0,0.]),'Leg':np.array([0,-1,0.])}
def clip(file, t0=None, t1=None, loop=None, fps=30):
    J,Dt,ft=bvh.load(D+file); W,P=bvh.fk(J,Dt)
    nm=[j['name'] for j in J]; ix={n:i for i,n in enumerate(nm)}
    L=np.linalg.norm(J[ix['LeftLeg']]['offset'])+np.linalg.norm(J[ix['LeftFoot']]['offset'])
    # 휴지 자세 엉덩이 높이(발끝까지)
    hrest=-(J[ix['LeftUpLeg']]['offset'][1]+J[ix['LeftLeg']]['offset'][1]+J[ix['LeftFoot']]['offset'][1])
    floor=np.percentile(np.minimum(P[:,ix['LeftFoot'],1],P[:,ix['RightFoot'],1]),3)-0.0
    n=len(Dt); T=np.arange(n)*ft
    if loop:
        # 보행 주기: 왼발이 가장 앞으로 나간 순간부터 다음 같은 순간까지
        fwd=P[:,ix['LeftFoot']]-P[:,ix['RightFoot']]
        disp=P[-1,ix['Hips']]-P[0,ix['Hips']]; dirv=disp/np.linalg.norm(disp[[0,2]])
        s=fwd[:,0]*dirv[0]+fwd[:,2]*dirv[2]
        lo,hi=int(n*0.05),int(n*0.95); w=int(0.15/ft)
        pk=[i for i in range(lo,hi) if s[i]==max(s[max(0,i-w):i+w+1]) and s[i]>0]
        if len(pk)<2: pk=[i for i in range(lo,hi) if s[i]==min(s[max(0,i-w):i+w+1]) and s[i]<0]
        i0,i1=pk[0],pk[1]
        if len(pk)>2 and abs((pk[2]-pk[1])-(pk[1]-pk[0]))<6: i0,i1=pk[0],pk[1]
        t0,t1=T[i0],T[i1]
        seg=P[i1,ix['Hips']]-P[i0,ix['Hips']]; head=np.arctan2(seg[0],seg[2]); speed=np.hypot(seg[0],seg[2])/(t1-t0)/L
    else:
        i0,i1=int(t0/ft),int(t1/ft)
        speed=0
    if loop: unyaw=Rot.from_euler('y',-head)
    else:
        # 행동 클립: 매 프레임 엉덩이 방향을 정면으로 고정 (몸통 비틀림은 그대로, 몸 전체가 도는 것만 제거)
        fwa=W[ix['Hips']].apply([0,0,1]); hd=np.unwrap(np.arctan2(fwa[:,0],fwa[:,2]))
        k=int(0.25/ft); ker=np.ones(2*k+1)/(2*k+1); hd=np.convolve(np.pad(hd,k,mode='edge'),ker,'valid')
        unyaw=Rot.from_euler('y',-hd[:,None])
    tt=np.arange(t0,t1-1e-6,1/fps)
    out={}
    for s,t in MAP.items():
        R=unyaw*W[ix[s]]
        if s in CHILD:
            rest=J[ix[CHILD[s]]]['offset']; rest=rest/np.linalg.norm(rest)
            canon=CANON['Leg'] if 'Leg' in s else CANON['Left' if s.startswith('Left') else 'Right']
            A,_=Rot.align_vectors([rest],[canon]); R=R*A
        sl=Slerp(T,R)(np.clip(tt,T[0],T[-1]))
        q=sl.as_quat()
        for k in range(1,len(q)):
            if np.dot(q[k],q[k-1])<0: q[k]=-q[k]
        out[t]=np.round(q,4).flatten().tolist()
    hp=unyaw.apply(P[:,ix['Hips']]-P[i0,ix['Hips']])
    hy=(P[:,ix['Hips'],1]-floor-hrest)/L
    hz=hp[:,2]/L; hx=hp[:,0]/L
    if loop: hz=hz*0; hx=hx*0
    else: hz-=hz[i0:i1].mean(); hx-=hx[i0:i1].mean()
    f=lambda a: np.round(np.interp(tt,T,a),4).tolist()
    return {'fps':fps,'n':len(tt),'loop':bool(loop),'speed':round(float(speed),3),'q':out,'hy':f(hy),'hz':f(hz),'hx':f(hx)}
C={}
C['idle']=clip('082/82_08.bvh',0.4,4.4)
C['walk']=clip('016/16_15.bvh',loop=True)
C['run']=clip('016/16_35.bvh',loop=True)
C['chop']=clip('079/79_01.bvh',2.25,3.35); C['chop']['hit']=0.57
C['dig']=clip('079/79_04.bvh',2.95,4.2); C['dig']['hit']=0.68
C['pickup']=clip('069/69_70.bvh',2.25,4.1); C['pickup']['hit']=0.46
C['slash']=clip('002/02_07.bvh',2.0,4.0); C['slash']['hit']=0.8
C['punch']=clip('002/02_05.bvh',2.35,3.45); C['punch']['hit']=0.4
C['throw']=clip('111/111_33.bvh',5.5,7.3); C['throw']['hit']=0.72
C['bow']=clip('079/79_86.bvh',2.2,4.4); C['bow']['hit']=0.95
for k,v in C.items(): print(k,v['n'],'speed',v['speed'],'hy0',v['hy'][0],'hymin',min(v['hy']))
json.dump(C,open('/home/claude/game/dist2/anims.json','w'),separators=(',',':'))
import os; print(os.path.getsize('/home/claude/game/dist2/anims.json'))

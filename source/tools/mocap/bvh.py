import numpy as np
from scipy.spatial.transform import Rotation as Rot
def load(path):
    lines=open(path).read().split('\n'); i=0
    joints=[];stack=[];chan=[]
    while not lines[i].strip().startswith('MOTION'):
        t=lines[i].strip().split()
        if not t: i+=1; continue
        if t[0] in('ROOT','JOINT'):
            j={'name':t[1],'parent':stack[-1] if stack else -1,'offset':None,'ch':[]}; joints.append(j); cur=len(joints)-1
        elif t[0]=='End': j={'name':'_end','parent':stack[-1],'offset':None,'ch':[],'end':True}; joints.append(j); cur=len(joints)-1
        elif t[0]=='{': stack.append(cur)
        elif t[0]=='}': stack.pop()
        elif t[0]=='OFFSET': joints[cur]['offset']=np.array([float(x) for x in t[1:4]])
        elif t[0]=='CHANNELS': joints[cur]['ch']=t[2:]
        i+=1
    nf=int(lines[i+1].split()[1]); ft=float(lines[i+2].split()[2])
    data=np.array([[float(x) for x in l.split()] for l in lines[i+3:i+3+nf] if l.strip()])
    return joints,data,ft
def fk(joints,data):
    n=len(data); J=len(joints)
    W=[None]*J; P=np.zeros((n,J,3)); col=0
    idx=[]
    for j in joints: idx.append(col); col+=len(j['ch'])
    for k,j in enumerate(joints):
        ch=j['ch']; c0=idx[k]
        rot_ch=[c for c in ch if 'rotation' in c]
        if rot_ch:
            order=''.join(c[0] for c in rot_ch)
            ang=np.stack([data[:,c0+ch.index(c)] for c in rot_ch],1)
            R=Rot.from_euler(order.upper(),ang,degrees=True)
        else: R=Rot.identity(n)
        if j['parent']<0:
            pos=np.stack([data[:,c0+ch.index(a)] for a in ('Xposition','Yposition','Zposition')],1)
            W[k]=R; P[:,k]=pos+j['offset']
        else:
            p=j['parent']; W[k]=W[p]*R; P[:,k]=P[:,p]+W[p].apply(j['offset'])
    return W,P

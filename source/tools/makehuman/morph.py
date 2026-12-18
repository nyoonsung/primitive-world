# MakeHuman(MPFB2, CC0) 기본 몸에 남성·근육 타깃을 적용하고, 뼈 위치·가중치·UV를 Blender용으로 정리
import numpy as np, gzip, json, sys
D='/tmp/mpfb/src/mpfb/data/'
V=[];VT=[];F=[];FG=[];cur=None
for line in open(D+'3dobjs/base.obj'):
    if line.startswith('v '): V.append([float(x) for x in line.split()[1:4]])
    elif line.startswith('vt '): VT.append([float(x) for x in line.split()[1:3]])
    elif line.startswith('g '): cur=line.split()[1]
    elif line.startswith('f '):
        idx=[tuple(int(t) if t else 0 for t in p.split('/')) for p in line.split()[1:]]
        F.append(idx); FG.append(cur)
V=np.array(V);VT=np.array(VT)
def target(path,w):
    for l in gzip.open(D+'targets/macrodetails/'+path,'rt'):
        p=l.split()
        if len(p)==4: V[int(p[0])]+=w*np.array([float(p[1]),float(p[2]),float(p[3])])
base=V.copy()
T=[('universal-male-young-averagemuscle-averageweight.target.gz',0.35),('universal-male-young-maxmuscle-averageweight.target.gz',0.65),
   ('african-male-young.target.gz',0.3),('caucasian-male-young.target.gz',0.45),('asian-male-young.target.gz',0.25),
   ('proportions/male-young-averagemuscle-averageweight-idealproportions.target.gz',0.35),('proportions/male-young-maxmuscle-averageweight-idealproportions.target.gz',0.65),
   ('height/male-young-maxmuscle-averageweight-maxheight.target.gz',0.3)]
for p,w in T: target(p,w)
# 발바닥을 0 높이로
bodyv=sorted({i[0]-1 for f,g in zip(F,FG) if g=='body' for i in f}); V[:,1]-=V[bodyv,1].min()
# 뼈: MEAN = 정점 평균, CUBE = joint-* 그룹 정점 평균
gv={}
for f,g in zip(F,FG):
    if g and g.startswith('joint-'): gv.setdefault(g,set()).update(i[0]-1 for i in f)
def bl(p): return [p[0]*0.1, -p[2]*0.1, p[1]*0.1]
rig=json.load(open(D+'rigs/standard/rig.mixamo.json'))['bones']
bones={}
for k,b in rig.items():
    out={}
    for e in ('head','tail'):
        s=b[e]
        if s['strategy']=='MEAN': p=V[s['vertex_indices']].mean(0)
        else: p=V[list(gv[s['cube_name']])].mean(0)
        out[e]=bl(p)
    out['parent']=b['parent']; out['roll']=b.get('roll',0.0)
    bones[k]=out
W=json.load(open(D+'rigs/standard/weights.mixamo.json'))['weights']
keep=('body','helper-l-eye','helper-r-eye')
faces=[(f,g) for f,g in zip(F,FG) if g in keep]
used=sorted({i[0]-1 for f,g in faces for i in f})
json.dump({'v':[bl(p) for p in V.tolist()],'vt':VT.tolist(),'faces':[[[i[0]-1,i[1]-1] for i in f] for f,g in faces],'fg':[g for f,g in faces],'bones':bones,'weights':W},open('/home/claude/mh/mh.json','w'))
print('verts',len(V),'faces',len(faces),'used',len(used),'height',(V[:,1].max()-V[:,1].min())*0.1)

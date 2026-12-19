# MakeHuman(MPFB2, CC0) 기본 몸에 성별 타깃을 적용해 '깨끗한 얼굴' 머리 메시와 기준점을 만든다 (Blender 좌표, 미터, 얼굴 -Y)
import numpy as np, gzip, sys
D = '/tmp/mpfb/src/mpfb/data/'
sex = sys.argv[1]
V = []; F = []; FG = []; cur = None
for line in open(D + '3dobjs/base.obj'):
    if line.startswith('v '): V.append([float(x) for x in line.split()[1:4]])
    elif line.startswith('g '): cur = line.split()[1]
    elif line.startswith('f '): F.append([int(p.split('/')[0]) - 1 for p in line.split()[1:]]); FG.append(cur)
V = np.array(V)
def target(path, w):
    for l in gzip.open(D + 'targets/macrodetails/' + path, 'rt'):
        p = l.split()
        if len(p) == 4: V[int(p[0])] += w * np.array([float(p[1]), float(p[2]), float(p[3])])
if sex == 'male':
    T = [('universal-male-young-averagemuscle-averageweight.target.gz', 0.4), ('universal-male-young-maxmuscle-averageweight.target.gz', 0.6),
         ('african-male-young.target.gz', 0.25), ('caucasian-male-young.target.gz', 0.5), ('asian-male-young.target.gz', 0.25)]
else:
    T = [('universal-female-young-averagemuscle-averageweight.target.gz', 1.0),
         ('african-female-young.target.gz', 0.2), ('caucasian-female-young.target.gz', 0.5), ('asian-female-young.target.gz', 0.3)]
for p, w in T: target(p, w)
bl = lambda P: np.stack([P[:, 0] * 0.1, -P[:, 2] * 0.1, P[:, 1] * 0.1], 1)
B = bl(V)
body = sorted({i for f, g in zip(F, FG) if g == 'body' for i in f})
B[:, 2] -= B[body, 2].min()
Hb = B[body, 2].max()
def grp(g): return np.array(sorted({i for f, gg in zip(F, FG) if gg == g for i in f}))
le, re = grp('helper-l-eye'), grp('helper-r-eye')
eyeL, eyeR = B[le].mean(0), B[re].mean(0)
eyeRad = np.linalg.norm(B[le] - eyeL, axis=1).mean()
teeth = grp('helper-upper-teeth'); mouth = B[teeth].mean(0); mouth[1] = B[teeth, 1].min()
# 머리 부분(목 위)만: 몸 + 눈
zcut = Hb * 0.82
keep = [(f, g) for f, g in zip(F, FG) if g in ('body', 'helper-l-eye', 'helper-r-eye') and B[f, 2].min() > zcut]
idx = sorted({i for f, g in keep for i in f}); remap = {o: n for n, o in enumerate(idx)}
tris = []; isEye = []
for f, g in keep:
    q = [remap[i] for i in f]
    for k in range(1, len(q) - 1): tris.append([q[0], q[k], q[k + 1]]); isEye.append(g != 'body')
HV = B[idx]
front = HV[np.abs(HV[:, 0]) < 0.01]
nose = front[np.argmin(front[:, 1])]
np.savez(f'/home/claude/rig2/mh_{sex}.npz', v=HV, f=np.array(tris), eye=np.array(isEye), H=Hb, eyeL=eyeL, eyeR=eyeR, eyeRad=eyeRad, nose=nose, mouth=mouth)
print(sex, 'H', round(Hb, 3), 'nose', nose.round(3), 'eyeL', eyeL.round(3), 'rad', round(eyeRad, 4), 'mouth', mouth.round(3), 'tris', len(tris))

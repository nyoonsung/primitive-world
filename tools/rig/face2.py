# 얼굴 이식 (Blender): Tripo 얼굴 중심부를 잘라내고 MakeHuman 얼굴(형태+사진 피부+안구+눈썹+속눈썹, CC0)을 끼운다
import bpy, bmesh, sys, json, gzip, numpy as np
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree
argv = sys.argv[sys.argv.index('--') + 1:]
SRC, OUT, SEX = argv[0], argv[1], argv[2]
H = 1.8
D = '/tmp/mpfb/src/mpfb/data/'; HG = '/home/claude/ext/HumanGenWeb/data/'; VR = '/home/claude/ext/vrm-avatar-maker/web/assets/textures/'
# ---------- MakeHuman 몸 (성별 적용)
Vb = []; VT = []; F = []; FT = []; FG = []; cur = None
for line in open(D + '3dobjs/base.obj'):
    if line.startswith('v '): Vb.append([float(x) for x in line.split()[1:4]])
    elif line.startswith('vt '): VT.append([float(x) for x in line.split()[1:3]])
    elif line.startswith('g '): cur = line.split()[1]
    elif line.startswith('f '):
        ps = [p.split('/') for p in line.split()[1:]]; F.append([int(p[0]) - 1 for p in ps]); FT.append([int(p[1]) - 1 for p in ps]); FG.append(cur)
Vb = np.array(Vb); VT = np.array(VT)
def target(path, w):
    for l in gzip.open(D + 'targets/macrodetails/' + path, 'rt'):
        p = l.split()
        if len(p) == 4: Vb[int(p[0])] += w * np.array([float(p[1]), float(p[2]), float(p[3])])
if SEX == 'male':
    T0 = [('universal-male-young-averagemuscle-averageweight.target.gz', 0.4), ('universal-male-young-maxmuscle-averageweight.target.gz', 0.6), ('african-male-young.target.gz', 0.25), ('caucasian-male-young.target.gz', 0.5), ('asian-male-young.target.gz', 0.25)]
else:
    T0 = [('universal-female-young-averagemuscle-averageweight.target.gz', 1.0), ('african-female-young.target.gz', 0.2), ('caucasian-female-young.target.gz', 0.5), ('asian-female-young.target.gz', 0.3)]
for p, w in T0: target(p, w)
def proxy(path):  # mhclo 맞춤: 세 기준 정점의 가중합 + 축별 크기 보정 오프셋
    d = json.load(open(path)); sc = d['scale']
    s = np.array([abs(Vb[sc[a][0], i] - Vb[sc[a][1], i]) / sc[a][2] for i, a in enumerate('xyz')])
    fit = np.array(d['fit']); idx = fit[:, :3].astype(int); w = fit[:, 3:6]; off = fit[:, 6:9]
    P = (Vb[idx] * w[..., None]).sum(1) + off * s
    m = np.array(d['map']); uv = np.array(d['uv']).reshape(-1, 2); q = np.array(d['quads']).reshape(-1, 4)
    return P[m], uv, q
bl = lambda P: np.stack([P[:, 0] * 0.1, -P[:, 2] * 0.1, P[:, 1] * 0.1], 1)
body = sorted({i for f, g in zip(F, FG) if g == 'body' for i in f})
B = bl(Vb); z0 = B[body, 2].min(); B[:, 2] -= z0; Hm = B[body, 2].max()
k = H / Hm; B *= k
def tobl(P): Q = bl(P); Q[:, 2] -= z0; return Q * k
EYE = proxy(HG + 'eye.json'); LASH = proxy(HG + 'proxies/eyelashes/eyelashes01.json'); BROW = proxy(HG + ('proxies/eyebrows/eyebrow003.json' if SEX == 'male' else 'proxies/eyebrows/eyebrow001.json'))

# ---------- Tripo 불러오기·정리
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
obj = [o for o in bpy.context.scene.objects if o.type == 'MESH'][0]
mw = obj.matrix_world.copy(); obj.parent = None; obj.matrix_world = mw
for o in list(bpy.context.scene.objects):
    if o != obj: bpy.data.objects.remove(o, do_unlink=True)
bpy.context.view_layer.objects.active = obj; obj.select_set(True)
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
s0 = H / obj.dimensions.z; obj.scale = (s0, s0, s0); bpy.ops.object.transform_apply(scale=True)
me = obj.data
V = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('co', V); V = V.reshape(-1, 3)
off = np.array([-(V[:, 0].min() + V[:, 0].max()) / 2, -(V[:, 1].min() + V[:, 1].max()) / 2, -V[:, 2].min()])
me.transform(Matrix.Translation(Vector(off))); me.update()
bm0 = bmesh.new(); bm0.from_mesh(me); bmesh.ops.remove_doubles(bm0, verts=bm0.verts, dist=1e-6); bm0.to_mesh(me); bm0.free(); me.update()
V = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('co', V); V = V.reshape(-1, 3)
N = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('normal', N); N = N.reshape(-1, 3)
bmT = bmesh.new(); bmT.from_mesh(me); treeT = BVHTree.FromBMesh(bmT); bmT.free()

# ---------- 기준점: 코끝(정중선 옆모습의 위쪽 돌출), 미간
cen = np.abs(V[:, 0]) < 0.012
def tip_of(P, cmask):
    zs = np.arange(0.86 * H, 0.95 * H, 0.002); prof = []
    for z in zs:
        mm = cmask & (np.abs(P[:, 2] - z) < 0.0015); prof.append(P[mm, 1].min() if mm.sum() else 9)
    prof = np.array(prof)
    for i in range(len(zs) - 1, 0, -1):
        j = (zs > zs[i] + 0.012) & (zs < zs[i] + 0.035)
        if prof[i] < 8 and j.any() and prof[j].min() - prof[i] > 0.009 and prof[i] <= prof[max(0, i - 3):i + 4].min() + 1e-4:
            mm = cmask & (np.abs(P[:, 2] - zs[i]) < 0.002); return P[mm][np.argmin(P[mm][:, 1])]
    i = int(np.argmin(prof)); mm = cmask & (np.abs(P[:, 2] - zs[i]) < 0.002); return P[mm][np.argmin(P[mm][:, 1])]
def nasion(P, tip):
    c = np.abs(P[:, 0]) < 0.008; best = None
    for z in np.arange(tip[2] + 0.02, tip[2] + 0.07, 0.002):
        mm = c & (np.abs(P[:, 2] - z) < 0.0015)
        if mm.sum():
            y = P[mm, 1].min()
            if best is None or y > best[1]: best = (z, y)
    return best[0]
head = sorted({i for f, g in zip(F, FG) if g == 'body' for i in f if B[i, 2] > 0.8 * H})
BH = B[head]
tT = tip_of(V, cen)
mc = (np.abs(BH[:, 0]) < 0.008) & (BH[:, 2] > 0.86 * H) & (BH[:, 2] < 0.95 * H); tM = BH[mc][np.argmin(BH[mc][:, 1])]
# 크기·높이 정합: MH 얼굴 정점이 Tripo 표면에 가장 잘 겹치는 (크기, 높이)를 격자 탐색
mfront = (BH[:, 1] < tM[1] + 0.07) & (np.abs(BH[:, 0]) < 0.06 * k) & (BH[:, 2] > tM[2] - 0.05 * k) & (BH[:, 2] < tM[2] + 0.07 * k)
FP = BH[mfront]
best = None
for sc_ in np.linspace(0.72, 1.3, 17):
    for dz in np.linspace(-0.018, 0.018, 9):
        Q = (FP - tM) * sc_ + tT + np.array([0, 0, dz])
        dd = []
        for q in Q[::3]:
            loc, nrm, _, dist = treeT.find_nearest(Vector(q))
            if loc is not None: dd.append(q[1] - loc.y)
        dd = np.array(dd); dd -= np.median(dd); cost = np.mean(np.abs(dd))
        if best is None or cost < best[0]: best = (cost, sc_, dz)
sc = float(argv[3]) if len(argv) > 3 else float(best[1])
print('fit scale', round(sc, 3), 'dz', round(best[2], 4), 'cost', round(best[0], 4))
def Tm(P): return (P - tM) * sc + tT

# ---------- 얼굴 영역 (같은 타원을 양쪽에)
eyeL = Tm(B[sorted({i for f, g in zip(F, FG) if g == 'helper-l-eye' for i in f})].mean(0)[None])[0]
mouthM = Tm(B[sorted({i for f, g in zip(F, FG) if g == 'helper-upper-teeth' for i in f})].mean(0)[None])[0]
ez = eyeL[2]; cz = tT[2]
rx = abs(eyeL[0]) + 0.056 * sc
top = ez + (0.11 if SEX == 'female' else 0.075) * sc
bot = (mouthM[2] - 0.04 * sc) if SEX == 'female' else (tT[2] - 0.004)
def ell(P):
    dz = np.where(P[:, 2] > cz, (P[:, 2] - cz) / (top - cz), (cz - P[:, 2]) / (cz - bot))
    return np.sqrt((P[:, 0] / rx) ** 2 + dz ** 2)
# ---------- MakeHuman 얼굴 조각: 형태 + 경계 띠를 Tripo 표면에 붙이기
BT = Tm(B)
dM = ell(BT)
patchF = [i for i, (f, g) in enumerate(zip(F, FG)) if g == 'body' and BT[f, 1].max() < tT[1] + 0.09 and dM[f].max() < 1.02]
pv = sorted({i for i in patchF for i in F[i]})
# 깊이 맞추기: 띠(0.85~1.0)에서 Tripo 표면과의 차이 중앙값
band = [i for i in pv if 0.85 < dM[i] < 1.0]
dif = []
for i in band:
    loc, nrm, _, _ = treeT.find_nearest(Vector(BT[i]))
    if loc is not None: dif.append(loc.y - BT[i, 1])
dOff = float(np.median(dif)) if dif else 0.0
P2 = BT.copy(); P2[:, 1] += dOff
def sst(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
for i in pv:
    s = 1 - sst(0.84, 0.98, dM[i])            # 1=MH 그대로, 0=Tripo 표면에 붙임
    if s < 1:
        loc, nrm, _, _ = treeT.find_nearest(Vector(P2[i]))
        if loc is not None:
            snap = np.array(loc) + np.array(nrm) * 0.0012
            P2[i] = P2[i] * s + snap * (1 - s)
print('patch faces', len(patchF), 'depth off', round(dOff, 4))
# Tripo: 얼굴 조각이 정면에서 실제로 덮는 곳만 잘라낸다 (구멍 방지)
dT = ell(V)
front = (V[:, 1] < tT[1] + 0.09) & (N[:, 1] < 0.4)
ptree = BVHTree.FromPolygons([Vector(p) for p in P2], [tuple(F[fi]) for fi in patchF])
cut = np.zeros(len(V), bool)
for i in np.nonzero(front & (dT < 1.05))[0]:
    loc, nrm, _, _ = ptree.ray_cast(Vector((V[i, 0], tT[1] - 0.3, V[i, 2])), Vector((0, 1, 0)), 0.6)
    if loc is not None and (dT[i] < 0.88 or V[i, 1] > loc.y - 0.004):
        # 조각 가장자리 1.5mm 안쪽만
        cut[i] = True
bm = bmesh.new(); bm.from_mesh(me); bm.verts.ensure_lookup_table(); bm.faces.ensure_lookup_table()
kill = [f for f in bm.faces if all(cut[v.index] for v in f.verts)]
bmesh.ops.delete(bm, geom=kill, context='FACES_ONLY')
loose = [v for v in bm.verts if not v.link_faces]; bmesh.ops.delete(bm, geom=loose, context='VERTS')
bm.to_mesh(me); bm.free(); me.update()
print('tripo faces cut', len(kill))


def add_mesh(name, verts, faces, uvs, mat):
    m = bpy.data.meshes.new(name); m.from_pydata([tuple(v) for v in verts], [], [tuple(f) for f in faces]); m.update()
    uvl = m.uv_layers.new(name='UVMap')
    for poly in m.polygons:
        for li, vi in zip(poly.loop_indices, poly.vertices): pass
    o = bpy.data.objects.new(name, m); bpy.context.scene.collection.objects.link(o)
    return o, m
# 피부 조각 (정점을 uv별로 나눠 이음새 유지)
loops_v = []; loops_uv = []; faces = []
for fi in patchF:
    f = F[fi]; ft = FT[fi]; base = len(loops_v)
    for vi, ti in zip(f, ft): loops_v.append(P2[vi]); loops_uv.append(VT[ti])
    faces.append(list(range(base, base + len(f))))
def build(name, verts, faces, uv):
    m = bpy.data.meshes.new(name); m.from_pydata([tuple(map(float, v)) for v in verts], [], [tuple(int(i) for i in f) for f in faces]); m.update()
    ul = m.uv_layers.new(name='UVMap')
    for poly in m.polygons:
        for li in poly.loop_indices: ul.data[li].uv = tuple(uv[m.loops[li].vertex_index])
    for p in m.polygons: p.use_smooth = True
    o = bpy.data.objects.new(name, m); bpy.context.scene.collection.objects.link(o); return o
faceO = build('mhface', np.array(loops_v), faces, np.array(loops_uv))
bpy.context.view_layer.objects.active = faceO; faceO.select_set(True)
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.remove_doubles(threshold=1e-7); bpy.ops.object.mode_set(mode='OBJECT')
# 안구·속눈썹·눈썹
def prox(name, PX, mat):
    P, uv, q = PX; P = Tm(tobl(P)); P[:, 1] += dOff
    return build(name, P, q, uv)
EP, EU, EQ = EYE
keepq = np.array([not ((EU[q][:, 0] > 0.82).all() and (EU[q][:, 1] < 0.18).all()) for q in EQ])
EYE = (EP, EU, EQ[keepq]); print('eye quads', len(EQ), '->', int(keepq.sum()))
eyeO = prox('mheye', EYE, None); lashO = prox('mhlash', LASH, None); browO = prox('mhbrow', BROW, None)

# ---------- 재질
import os
def mat_img(name, path, rough, clip=False, metal=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; bs = nt.nodes['Principled BSDF']
    im = bpy.data.images.load(path); tx = nt.nodes.new('ShaderNodeTexImage'); tx.image = im
    nt.links.new(tx.outputs['Color'], bs.inputs['Base Color']); bs.inputs['Roughness'].default_value = rough; bs.inputs['Metallic'].default_value = metal
    if clip:
        nt.links.new(tx.outputs['Alpha'], bs.inputs['Alpha']);
        try: m.blend_method = 'CLIP'; m.alpha_threshold = 0.4
        except Exception: pass
        try: m.surface_render_method = 'DITHERED'
        except Exception: pass
    return m, im
# 사진 피부를 Tripo 피부색에 맞춘다 (얼굴 둘레 Tripo 텍셀 평균·분산 ↔ MH 얼굴 텍셀)
from PIL import Image
skinP = HG + ('skins/young_caucasian_male.jpg' if SEX == 'male' else 'skins/young_caucasian_female.jpg')
mhS = np.asarray(Image.open(skinP).convert('RGB')).astype(np.float32) / 255
def samp(img, uv): h, w = img.shape[:2]; x = np.clip((uv[:, 0] * (w - 1)).astype(int), 0, w - 1); y = np.clip(((1 - uv[:, 1]) * (h - 1)).astype(int), 0, h - 1); return img[y, x]
uvM = np.array(loops_uv)
mhC = samp(mhS, uvM)
# Tripo 둘레 색
tmat = me.materials[0]; timg = [n.image for n in tmat.node_tree.nodes if n.type == 'TEX_IMAGE' and n.image and 'base' in n.image.name.lower()][0]
tw, th = timg.size; tpx = np.empty(tw * th * 4, np.float32); timg.pixels.foreach_get(tpx); tpx = tpx.reshape(th, tw, 4)[::-1, :, :3]
uvT = np.zeros((len(me.loops), 2), np.float32); me.uv_layers.active.data.foreach_get('uv', uvT.ravel())
lv = np.array([l.vertex_index for l in me.loops])
V2 = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('co', V2); V2 = V2.reshape(-1, 3)
dl = ell(V2[lv]); ringL = (dl > 0.8) & (dl < 1.0) & (V2[lv, 1] < tT[1] + 0.09)
tC = samp(tpx, uvT[ringL]); lum = tC.mean(1); sat = (tC.max(1) - tC.min(1)) / np.maximum(tC.max(1), 1e-3)
tC = tC[(lum > np.percentile(lum, 50)) & (lum < np.percentile(lum, 97)) & (sat > 0.2)]
lm = mhC.mean(1); mhC2 = mhC[(lm > np.percentile(lm, 30)) & (lm < np.percentile(lm, 95))]
mT, sT = np.median(tC, 0), tC.std(0); mM, sM = np.median(mhC2, 0), mhC2.std(0)
adj = np.clip(((mhS - mM) * np.clip(sT / np.maximum(sM, 1e-3), 0.6, 1.0) + mT) * 0.93, 0, 1)
print('tone tripo', mT.round(3), 'mh', mM.round(3))
skinOut = OUT.replace('.glb', '_mhskin.jpg'); Image.fromarray((adj * 255).astype(np.uint8)).save(skinOut, quality=92)
mSkin, _ = mat_img('mh_skin', skinOut, 0.58)
# 조각 테두리 바깥 Tripo 피부를 맞춘 피부색 쪽으로 (어두운 머리카락·수염은 그대로)
Vc = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('co', Vc); Vc = Vc.reshape(-1, 3)
dc = ell(Vc); wv = (1 - sst(0.95, 1.35, dc)) * (Vc[:, 1] < tT[1] + 0.1)
at = me.attributes.new('rimw', 'FLOAT', 'POINT'); at.data.foreach_set('value', wv.astype(np.float32))
sc_ = bpy.context.scene; sc_.render.engine = 'CYCLES'; sc_.cycles.samples = 1; sc_.cycles.device = 'CPU'
nt = tmat.node_tree; outn = [n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL'][0]; orig = outn.inputs['Surface'].links[0].from_socket
em = nt.nodes.new('ShaderNodeEmission'); nt.links.new(em.outputs[0], outn.inputs['Surface'])
atn = nt.nodes.new('ShaderNodeAttribute'); atn.attribute_name = 'rimw'; nt.links.new(atn.outputs['Fac'], em.inputs['Color'])
bimg = bpy.data.images.new('rimw', tw, th, float_buffer=True); bimg.colorspace_settings.name = 'Non-Color'
tn_ = nt.nodes.new('ShaderNodeTexImage'); tn_.image = bimg
for n in nt.nodes: n.select = False
tn_.select = True; nt.nodes.active = tn_
bpy.context.view_layer.objects.active = obj
for o in bpy.context.scene.objects: o.select_set(o == obj)
bpy.ops.object.bake(type='EMIT', margin=8, use_clear=True)
wt = np.empty(tw * th * 4, np.float32); bimg.pixels.foreach_get(wt); wt = wt.reshape(th, tw, 4)[..., 0]
nt.links.new(orig, outn.inputs['Surface']); nt.nodes.remove(em); nt.nodes.remove(atn); nt.nodes.remove(tn_); me.attributes.remove(me.attributes['rimw'])
full = np.empty(tw * th * 4, np.float32); timg.pixels.foreach_get(full); full = full.reshape(th, tw, 4)
rgb = full[..., :3]; lumF = rgb.mean(-1)
skinm = np.clip((lumF - 0.22) / 0.12, 0, 1)
tgt = np.array(mT) * (0.92 + 0.16 * (lumF / max(float(np.mean(mT)), 1e-3) - 1)[..., None] * 0.5)
a = (wt * skinm * 0.85)[..., None]
full[..., :3] = rgb * (1 - a) + np.clip(tgt, 0, 1) * a
pth = OUT.replace('.glb', '_base.png'); nim = bpy.data.images.new('tbase_fixed', tw, th, alpha=True); nim.pixels.foreach_set(full.ravel())
nim.filepath_raw = pth; nim.file_format = 'PNG'; nim.save(); nim.source = 'FILE'; nim.filepath = pth; nim.reload()
for n in nt.nodes:
    if n.type == 'TEX_IMAGE' and n.image == timg: n.image = nim
print('rim texels', int((wt > 0.05).sum()))
mEye, _ = mat_img('mh_eye', VR + 'eye_brown.jpg', 0.12)
mLash, _ = mat_img('mh_lash', HG + 'proxies/eyelashes/eyelashes01.webp', 0.6, clip=True)
mBrow, _ = mat_img('mh_brow', HG + ('proxies/eyebrows/eyebrow003.webp' if SEX == 'male' else 'proxies/eyebrows/eyebrow001.webp'), 0.7, clip=True)
for o, m in ((faceO, mSkin), (eyeO, mEye), (lashO, mLash), (browO, mBrow)): o.data.materials.append(m)
# 하나로 합치기 (Tripo 몸 + 얼굴 + 눈 + 눈썹 + 속눈썹)
bpy.ops.object.select_all(action='DESELECT')
for o in (obj, faceO, eyeO, lashO, browO): o.select_set(True)
bpy.context.view_layer.objects.active = obj; bpy.ops.object.join()
# 축소 때 얼굴 보존: 얼굴 주변 정점 그룹
V3 = np.empty(len(obj.data.vertices) * 3); obj.data.vertices.foreach_get('co', V3); V3 = V3.reshape(-1, 3)
vg = obj.vertex_groups.new(name='face'); ids = np.nonzero((ell(V3) < 1.3) & (V3[:, 1] < tT[1] + 0.1))[0].tolist(); vg.add(ids, 1.0, 'REPLACE')
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_extras=True, export_yup=True)
print('done')

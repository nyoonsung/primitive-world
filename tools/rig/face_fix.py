# Tripo 얼굴 보정 (Blender): MakeHuman 얼굴 형태를 머리에 맞춰 앞면 깊이를 교체하고, 텍스처의 얼굴을 다시 그린다
import bpy, bmesh, sys, math, numpy as np
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree
argv = sys.argv[sys.argv.index('--') + 1:]
SRC, OUT, SEX = argv[0], argv[1], argv[2]
H = 1.8; TEX = 2048
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
obj = [o for o in bpy.context.scene.objects if o.type == 'MESH'][0]
mw = obj.matrix_world.copy(); obj.parent = None; obj.matrix_world = mw
for o in list(bpy.context.scene.objects):
    if o != obj: bpy.data.objects.remove(o, do_unlink=True)
bpy.context.view_layer.objects.active = obj; obj.select_set(True)
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
s = H / obj.dimensions.z; obj.scale = (s, s, s); bpy.ops.object.transform_apply(scale=True)
me = obj.data
V = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('co', V); V = V.reshape(-1, 3)
off = np.array([-(V[:, 0].min() + V[:, 0].max()) / 2, -(V[:, 1].min() + V[:, 1].max()) / 2, -V[:, 2].min()])
me.transform(Matrix.Translation(Vector(off))); me.update()
bm0 = bmesh.new(); bm0.from_mesh(me); bmesh.ops.remove_doubles(bm0, verts=bm0.verts, dist=1e-6); bm0.to_mesh(me); bm0.free(); me.update()
V = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('co', V); V = V.reshape(-1, 3)
N = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('normal', N); N = N.reshape(-1, 3)

# ---- MakeHuman 머리를 이 머리에 맞춘다
M = np.load(f'/home/claude/rig2/mh_{SEX}.npz')
k = H / float(M['H'])
MV = M['v'] * k; eyeL = M['eyeL'] * k; eyeR = M['eyeR'] * k; rad = float(M['eyeRad']) * k; mnose = M['nose'] * k; mouth = M['mouth'] * k
cen = np.abs(V[:, 0]) < 0.012
reg = cen & (V[:, 2] > 0.86 * H) & (V[:, 2] < 0.95 * H)
# 코끝: 정중선 옆모습에서 위쪽에 툭 튀어나온 곳 (수염보다 위)
zs = np.arange(0.86 * H, 0.95 * H, 0.002); prof = []
for z0 in zs:
    mm = cen & (np.abs(V[:, 2] - z0) < 0.0015); prof.append(V[mm, 1].min() if mm.sum() else 9)
prof = np.array(prof); best = None
for i in range(len(zs) - 1, 0, -1):
    j = (zs > zs[i] + 0.012) & (zs < zs[i] + 0.035)
    if prof[i] < 8 and j.any() and prof[j].min() - prof[i] > 0.009 and prof[i] <= prof[max(0, i - 3):i + 4].min() + 1e-4: best = i; break
if best is None: best = int(np.argmin(prof))
mm = cen & (np.abs(V[:, 2] - zs[best]) < 0.002); tn = V[mm][np.argmin(V[mm][:, 1])]
def width(P, ny, nz):
    m = (np.abs(P[:, 2] - nz) < 0.006) & (P[:, 1] < ny + 0.045)
    return np.abs(P[m, 0]).max() if m.sum() > 5 else None
wT = width(V, tn[1], tn[2] - 0.012); wM = width(MV, mnose[1], mnose[2] - 0.012)
rw = float(np.clip(wT / wM, 0.85, 1.15)) if wT and wM else 1.0
# 눈두덩: 코끝 위쪽, 좌우 ±(2~4.5cm)에서 가장 오목한(뒤로 들어간) 곳
def socket(P, nose_, eyex):
    ms = []
    for sg in (1, -1):
        m = (np.abs(P[:, 0] - sg * eyex) < 0.012) & (P[:, 2] > nose_[2] + 0.012) & (P[:, 2] < nose_[2] + 0.075) & (P[:, 1] < nose_[1] + 0.07)
        if m.sum() < 5: return None
        Q = P[m]; deep = Q[Q[:, 1] > np.percentile(Q[:, 1], 85)]; ms.append(deep[:, 2].mean())
    return float(np.mean(ms))
eyeM = (M['eyeL'] * k)[2]
sT = socket(V, tn, abs(M['eyeL'][0] * k) * rw); sM = socket(MV, mnose, abs(M['eyeL'][0] * k))
rv = float(np.clip((sT - tn[2]) / (sM - mnose[2]), 0.8, 1.3)) if sT and sM else rw
r = float(np.clip(rw, 0.88, 1.12))
# 세로 비율: 코끝 → 미간(코뿌리, 정중선에서 가장 오목한 곳) 거리로 맞춘다
def nasion(P, tip):
    c = np.abs(P[:, 0]) < 0.008; best = None
    for z0 in np.arange(tip[2] + 0.02, tip[2] + 0.07, 0.002):
        m = c & (np.abs(P[:, 2] - z0) < 0.0015)
        if m.sum():
            y = P[m, 1].min()
            if best is None or y > best[1]: best = (z0, y)
    return best[0] if best else tip[2] + 0.04
nzT = nasion(V, tn); nzM = nasion(M['v'] * k, mnose)
rv = float(np.clip((nzT - tn[2]) / (nzM - mnose[2]), 0.85, 1.35))
print('nasion T', round(nzT - tn[2], 4), 'M', round(nzM - mnose[2], 4), 'rv', round(rv, 3))
print('socket T', sT and round(sT, 3), 'M', sM and round(sM, 3), 'rw', round(rw, 3), 'rv', round(rv, 3))
SC = np.array([r, r, rv if SEX == 'male' else r])
def T(P): return (P - mnose) * SC + tn
MV = T(MV); eyeL, eyeR, mouth = T(eyeL), T(eyeR), T(mouth); rad *= r; nose = tn
print('align scale', round(k, 3), 'width ratio', round(r, 3), 'nose', nose.round(3), 'eyeL', eyeL.round(3), 'rad', round(rad, 4))
tree = BVHTree.FromPolygons([Vector(p) for p in MV], [tuple(int(i) for i in f) for f in M['f']])

# ---- 얼굴 영역 가중치 + 깊이 교체
ez = (eyeL[2] + eyeR[2]) / 2
rx = abs(eyeL[0]) + rad * (3.3 if SEX == 'female' else 3.8)
top = ez + (0.085 if SEX == 'female' else 0.062) * r
bot = (mouth[2] - 0.038 * r) if SEX == 'female' else (nose[2] - 0.006)
cz = nose[2]
def fw(P):
    dz = np.where(P[:, 2] > cz, (P[:, 2] - cz) / (top - cz), (cz - P[:, 2]) / (cz - bot))
    d = np.sqrt((P[:, 0] / rx) ** 2 + dz ** 2)
    t = np.clip((d - 0.72) / 0.28, 0, 1); return 1 - t * t * (3 - 2 * t), d
W, D = fw(V)
W *= (V[:, 1] < nose[1] + 0.095) & (N[:, 1] < 0.35)
newY = V[:, 1].copy(); hit = np.zeros(len(V), bool)
for i in np.nonzero(W > 0)[0]:
    loc, nrm, idx, dist = tree.ray_cast(Vector((V[i, 0], nose[1] - 0.25, V[i, 2])), Vector((0, 1, 0)), 0.5)
    if loc is not None: newY[i] = loc.y; hit[i] = True
W *= hit
gap0 = float(np.median(newY[hit & (W > 0.5)] - V[hit & (W > 0.5), 1])) if (hit & (W > 0.5)).sum() else 0.0
lat = np.abs(V[:, 0]) > abs(eyeL[0]) + rad * 1.2
W *= ~(lat & (V[:, 1] < newY - gap0 - 0.009))   # 볼 옆으로 늘어진 머리카락만 제외
ring = hit & (D > 0.8) & (D < 0.98)
dOff = float(np.median(newY[ring] - V[ring, 1])) if ring.sum() > 10 else 0.0
dd = (newY - dOff) - V[:, 1]
dd = np.maximum(dd, -0.002 - 0.014 * W ** 2)          # 테두리에선 뒤로 거의 안 밀리게 (머리카락과 틈 방지)
dd = np.where(V[:, 2] > ez + 0.035, np.maximum(dd, -0.0015), dd)
V[:, 1] += W * dd
me.vertices.foreach_set('co', V.ravel()); me.update()
print('face verts', int((W > 0.01).sum()), 'depth offset', round(dOff, 4), 'W>0.5', int((W>0.5).sum()), 'hit', int(hit.sum()), 'mean|dy|', float(np.abs(W*((newY-dOff)-V[:,1]+W*0)).max()))
print('ring', int(ring.sum()), 'nhits inner', int((hit&(D<0.6)).sum()), 'cand', int(((D<1)&(V[:,1] < nose[1] + 0.08)).sum()), 'cand_n', int(((D<1)&(V[:,1] < nose[1] + 0.08)&(N[:,1]<0.25)).sum()))
# 경계 다듬기: 가중치 영역에서 라플라시안 두 번 (형태 이음새 정리)
bm = bmesh.new(); bm.from_mesh(me); bm.verts.ensure_lookup_table()
sel = [v for v in bm.verts if 0.02 < W[v.index] < 0.9]
for _ in range(2): bmesh.ops.smooth_vert(bm, verts=sel, factor=0.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
Vn = np.array([v.co[:] for v in bm.verts])
eyeA = [v for v in bm.verts if W[v.index] > 0.3 and min(np.hypot(Vn[v.index, 0] - e[0], Vn[v.index, 2] - e[2]) for e in (eyeL, eyeR)) < rad * 2.8]
for _ in range(14): bmesh.ops.smooth_vert(bm, verts=eyeA, factor=0.6, use_axis_x=False, use_axis_y=True, use_axis_z=False)
bm.to_mesh(me); bm.free(); me.update()
# 정점 가중치 → 속성(베이크) + 정점 그룹(축소 시 얼굴 디테일 보존)
at = me.attributes.new('facew', 'FLOAT', 'POINT'); at.data.foreach_set('value', W.astype(np.float32))
vg = obj.vertex_groups.new(name='face'); grow = np.nonzero(fw(V)[1] < 1.25)[0]
for i in grow: vg.add([int(i)], 1.0, 'REPLACE')

# ---- 텍스처: 2048로 맞추고, 텍셀별 3D 위치·가중치를 베이크
mat = me.materials[0]; nt = mat.node_tree
imgs = {}
for nd in nt.nodes:
    if nd.type == 'TEX_IMAGE' and nd.image:
        n = nd.image.name.lower(); key = 'base' if 'base' in n else 'nrm' if 'normal' in n else 'rm' if '_rm' in n else None
        if key: imgs[key] = nd.image
for im in imgs.values():
    if im.size[0] != TEX: im.scale(TEX, TEX)
sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.samples = 1; sc.cycles.device = 'CPU'
outn = [n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL'][0]; orig = outn.inputs['Surface'].links[0].from_socket
em = nt.nodes.new('ShaderNodeEmission'); nt.links.new(em.outputs[0], outn.inputs['Surface'])
def bake(src_socket, name):
    img = bpy.data.images.new(name, TEX, TEX, float_buffer=True); img.colorspace_settings.name = 'Non-Color'
    tn_ = nt.nodes.new('ShaderNodeTexImage'); tn_.image = img
    for n in nt.nodes: n.select = False
    tn_.select = True; nt.nodes.active = tn_
    nt.links.new(src_socket, em.inputs['Color'])
    bpy.ops.object.bake(type='EMIT', margin=6, use_clear=True)
    a = np.empty(TEX * TEX * 4, np.float32); img.pixels.foreach_get(a); nt.nodes.remove(tn_)
    return a.reshape(TEX, TEX, 4)
geo = nt.nodes.new('ShaderNodeNewGeometry'); P = bake(geo.outputs['Position'], 'pos')[..., :3]
atn = nt.nodes.new('ShaderNodeAttribute'); atn.attribute_name = 'facew'; Wt = bake(atn.outputs['Fac'], 'w')[..., 0]
nt.links.new(orig, outn.inputs['Surface']); nt.nodes.remove(em); nt.nodes.remove(geo); nt.nodes.remove(atn)
print('baked; face texels', int((Wt > 0.01).sum()))

# ---- 얼굴 다시 그리기
def px(im): a = np.empty(TEX * TEX * 4, np.float32); im.pixels.foreach_get(a); return a.reshape(TEX, TEX, 4)
B = px(imgs['base']); NR = px(imgs['nrm']); RM = px(imgs['rm']) if 'rm' in imgs else None
m = Wt > 0.004
X, Y, Z = P[..., 0], P[..., 1], P[..., 2]
def sstep(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
# 피부 기준색: 얼굴 둘레(가중치 0.15~0.6)의 밝은 피부 텍셀 중앙값
ringT = (Wt > 0.15) & (Wt < 0.6)
lum = B[..., :3].mean(-1)
cand = B[ringT & (lum > np.percentile(lum[ringT], 35))][:, :3]
skin = np.median(cand, 0); print('skin', skin.round(3))
def vnoise(f):
    return (np.sin(X * f * 1.7 + 1.3) * np.sin(Z * f * 2.3 + 0.7) + np.sin((X + Z) * f * 3.1 + 2.1) * 0.5 + np.sin(Y * f * 2.9 - Z * f * 1.3) * 0.4) / 1.9
C = np.ones((TEX, TEX, 3)) * skin * (1 + 0.035 * vnoise(180)[..., None] + 0.02 * vnoise(700)[..., None])
# 볼·코 혈색
for cx in (-0.034 * r, 0.034 * r):
    d = np.sqrt((X - cx) ** 2 + (Z - (nose[2] + 0.004)) ** 2); C *= 1 - (1 - sstep(0, 0.03, d))[..., None] * np.array([-0.04, 0.03, 0.04])
dN = np.sqrt(X ** 2 + (Z - nose[2]) ** 2); C *= 1 - (1 - sstep(0, 0.018, dN))[..., None] * np.array([-0.05, 0.02, 0.03])
rough = np.full((TEX, TEX), 0.62)
hairC = np.array([0.065, 0.042, 0.03]) if SEX == 'male' else np.array([0.06, 0.038, 0.028])
irisC = np.array([0.24, 0.14, 0.07]) if SEX == 'male' else np.array([0.2, 0.13, 0.07])
for E, sg in ((eyeL, 1), (eyeR, -1)):
    dx, dz = X - E[0], Z - E[2]; dxz = np.sqrt(dx * dx + dz * dz); d3 = np.sqrt(dxz ** 2 + (Y - E[1]) ** 2)
    er = rad * 0.82; u = dx * sg / er
    upZ = E[2] + er * 0.40 * np.clip(1 - u * u, 0, 1) ** 0.75 + er * 0.06 * u
    loZ = E[2] - er * 0.30 * np.clip(1 - u * u, 0, 1) ** 0.9 + er * 0.03 * u
    ball = (np.abs(u) < 1) & (Z < upZ) & (Z > loZ) & (Y < E[1])
    # 눈두덩 그늘·윗눈꺼풀 주름
    C *= 1 - 0.16 * (1 - sstep(er * 0.8, er * 2.0, dxz))[..., None] * (~ball)[..., None]
    crease = (~ball) & (np.abs(Z - (upZ + er * 0.32)) < er * 0.07) & (np.abs(u) < 0.9); C[crease] *= 0.86
    # 속눈썹·눈꺼풀 선
    lash = (np.abs(u) < 1.05) & (Z >= upZ - er * 0.03) & (Z < upZ + er * (0.09 + 0.05 * np.clip(u * 0.8 + 0.4, 0, 1)))
    C[lash] = C[lash] * 0.35 + hairC * 0.65
    lowl = (np.abs(u) < 0.95) & (Z <= loZ + er * 0.02) & (Z > loZ - er * 0.05); C[lowl] *= 0.8
    # 눈알: 흰자(모서리 그늘) → 홍채 → 동공 → 빛
    rr = dxz / er
    eyeCol = np.ones((TEX, TEX, 3)) * np.array([0.74, 0.7, 0.66])
    eyeCol *= (1 - 0.3 * sstep(0.45, 1.0, np.abs(u)))[..., None]
    eyeCol *= (1 - 0.25 * sstep(0.0, er * 0.3, upZ - Z) * 0 - 0.22 * (1 - sstep(0, er * 0.22, upZ - Z)))[..., None]
    ang = np.arctan2(dz, dx); streak = 0.85 + 0.3 * np.abs(np.sin(ang * 23 + rr * 9))
    ir = 0.5
    iris = rr < ir
    eyeCol[iris] = irisC * streak[iris][:, None] * (1.2 - rr[iris][:, None] * 0.9)
    eyeCol[(rr > ir * 0.88) & (rr < ir * 1.04)] *= 0.5
    eyeCol[rr < ir * 0.4] = np.array([0.015, 0.012, 0.01])
    hl = (np.hypot(dx - er * 0.13, dz - er * 0.16) < er * 0.08); eyeCol[hl] = 0.8
    C[ball] = eyeCol[ball]; rough[ball] = 0.1
    # 눈썹
    u = np.clip((dx * sg) / (rad * 1.7), -1.2, 1.2)
    bz = E[2] + rad * (1.35 + 0.3 * (1 - u * u)) - 0.25 * u * rad * (0.6 if SEX == 'female' else 0.3)
    th = rad * (0.27 if SEX == 'male' else 0.15) * (1.15 - 0.45 * u)
    br = (np.abs(Z - bz) < th) & (np.abs(u) < 1.0) & (np.abs(dx * sg + rad * 0.3) < rad * 2.1)
    hairs = 0.55 + 0.45 * np.abs(np.sin((dx * sg) * 2400 + dz * 900))
    a = (1 - sstep(th * 0.5, th, np.abs(Z - bz))) * (1 - sstep(0.85, 1.0, np.abs(u))) * hairs
    a = a * br
    C = C * (1 - a[..., None] * (0.7 if SEX == 'male' else 0.55)) + hairC * a[..., None] * (0.7 if SEX == 'male' else 0.55)
# 입술 (여자: 마스크 안, 남자: 수염 그대로)
if SEX == 'female':
    lx = 0.0235 * r; ux = np.clip(X / lx, -1, 1); inx = np.abs(X) < lx
    upT = mouth[2] + 0.0072 * r * (1 - ux ** 2) ** 0.6 + 0.0012 * r * np.exp(-((np.abs(X) - 0.004 * r) / (0.003 * r)) ** 2)
    loB = mouth[2] - 0.0095 * r * (1 - ux ** 2) ** 0.55
    lip = inx & (Z < upT) & (Z > loB) & (Y < mouth[1] + 0.02)
    ea = (1 - sstep(0.75, 1.0, np.abs(ux)))
    lipC = skin * np.array([0.92, 0.68, 0.64])
    k2 = (lip * ea)[..., None]
    C = C * (1 - k2 * 0.6) + lipC * k2 * 0.6; rough[lip] = 0.45
    line = inx & (np.abs(Z - mouth[2] + 0.0006 * r) < 0.0007 * r) & (np.abs(ux) < 0.95)
    C[line] *= 0.62
# 섞기: 색·노멀·거칠기
w = Wt[..., None]
B[..., :3] = B[..., :3] * (1 - w) + np.clip(C, 0, 1) * w
flat = np.array([0.5, 0.5, 1.0]); NR[..., :3] = NR[..., :3] * (1 - w) + flat * w
if RM is not None: RM[..., 1] = RM[..., 1] * (1 - Wt) + rough * Wt
# 몸 전체의 회청색 얼룩(텍스처 생성 오류) → 피부색 쪽으로
rgb = B[..., :3]; lumB = rgb.mean(-1)
mx = rgb.max(-1); mn = rgb.min(-1); sat = (mx - mn) / np.maximum(mx, 1e-3)
blu = np.maximum(np.clip((rgb[..., 2] - rgb[..., 0] * 0.92) / 0.08, 0, 1), np.clip((0.16 - sat) / 0.08, 0, 1)) * (lumB > 0.26)
tint = skin / skin.mean() * lumB[..., None] * 0.95
B[..., :3] = rgb * (1 - blu[..., None]) + tint * blu[..., None]
print('blue texels fixed', int((blu > 0.5).sum()))
for key, a in (('base', B), ('nrm', NR), ('rm', RM)):
    if a is None: continue
    im = imgs[key]; path = OUT.replace('.glb', f'_{key}.png')
    out = bpy.data.images.new(key + '_fixed', TEX, TEX, alpha=True); out.colorspace_settings.name = im.colorspace_settings.name
    out.pixels.foreach_set(a.ravel()); out.filepath_raw = path; out.file_format = 'PNG'; out.save()
    out.source = 'FILE'; out.filepath = path; out.reload()
    for nd in nt.nodes:
        if nd.type == 'TEX_IMAGE' and nd.image == im: nd.image = out
me.attributes.remove(me.attributes['facew'])
sc.render.engine = 'BLENDER_EEVEE'
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_extras=True, export_yup=True)
np.save(OUT.replace('.glb', '_eyes.npy'), np.array([eyeL, eyeR, [rad, 0, 0]]))
print('done')

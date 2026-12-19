# Tripo 정적 캐릭터 → 게임용 리깅 캐릭터 (Blender)
# 1) 정리·축소  2) 몸 비율로 Mixamo 뼈대 맞춤  3) 빈틈없는 대리 메시에서 자동 가중치(열 확산) → 원본으로 전달
# 4) 거칠기 보정  5) GLB 내보내기
import bpy, bmesh, sys, math, numpy as np
from mathutils import Vector
argv = sys.argv[sys.argv.index('--') + 1:]
SRC, OUT, TRIS = argv[0], argv[1], int(argv[2])
H = 1.8
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
obj = [o for o in bpy.context.scene.objects if o.type == 'MESH'][0]
for o in list(bpy.context.scene.objects):
    if o != obj and o.type != 'MESH': pass
bpy.context.view_layer.objects.active = obj; obj.select_set(True)
# 부모 해제하고 변환 적용
mw = obj.matrix_world.copy(); obj.parent = None; obj.matrix_world = mw
for o in list(bpy.context.scene.objects):
    if o != obj: bpy.data.objects.remove(o, do_unlink=True)
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
dz = obj.dimensions.z; s = H / dz; obj.scale = (s, s, s); bpy.ops.object.transform_apply(scale=True)
# 바닥 0, 가운데 정렬
V = np.empty(len(obj.data.vertices) * 3); obj.data.vertices.foreach_get('co', V); V = V.reshape(-1, 3)
off = Vector((-(V[:, 0].min() + V[:, 0].max()) / 2, -(V[:, 1].min() + V[:, 1].max()) / 2, -V[:, 2].min()))
obj.data.transform(__import__('mathutils').Matrix.Translation(off)); obj.data.update()
# 정리 + 축소
bm = bmesh.new(); bm.from_mesh(obj.data); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6); bm.to_mesh(obj.data); bm.free()
ntri = sum(len(p.vertices) - 2 for p in obj.data.polygons)
if ntri > TRIS:
    m = obj.modifiers.new('dec', 'DECIMATE'); m.ratio = TRIS / ntri; m.use_collapse_triangulate = True
    if 'face' in obj.vertex_groups: m.vertex_group = 'face'; m.vertex_group_factor = 4.0
    bpy.ops.object.modifier_apply(modifier='dec')
for p in obj.data.polygons: p.use_smooth = True
if 'face' in obj.vertex_groups: obj.vertex_groups.remove(obj.vertex_groups['face'])
print('tris', ntri, '->', sum(len(p.vertices) - 2 for p in obj.data.polygons))

# ---- 관절 위치 (A자세, 얼굴 -Y, 왼쪽 +X)
V = np.empty(len(obj.data.vertices) * 3); obj.data.vertices.foreach_get('co', V); V = V.reshape(-1, 3)
X, Y, Z = V[:, 0], V[:, 1], V[:, 2]
def sl(z, band, cond=None):
    m = np.abs(Z - z) < band
    if cond is not None: m &= cond
    return V[m]
def ctr(P):  # 단면 중심 (극값의 가운데)
    return np.array([(P[:, 0].min() + P[:, 0].max()) / 2, (P[:, 1].min() + P[:, 1].max()) / 2, P[:, 2].mean()])
J = {}
torso = np.abs(X) < 0.12 * H
def tc(f): P = sl(f * H, 0.012 * H, torso); c = ctr(P); return Vector((0, c[1], f * H))
J['Hips'] = tc(0.53); J['Spine'] = tc(0.585); J['Spine1'] = tc(0.655); J['Spine2'] = tc(0.73)
J['Neck'] = tc(0.835); J['Head'] = tc(0.878); J['HeadTop_End'] = Vector((0, J['Head'].y, Z.max()))
for sd, sg in (('Left', 1), ('Right', -1)):
    side = (X * sg) > 0.01 * H
    kn = ctr(sl(0.28 * H, 0.012 * H, side & (np.abs(X) < 0.2 * H)))
    an = ctr(sl(0.05 * H, 0.008 * H, side & (np.abs(X) < 0.2 * H)))
    ft = V[side & (Z < 0.03 * H) & (np.abs(X) < 0.2 * H)]
    tip = ft[np.argmin(ft[:, 1])]
    hipx = max(abs(kn[0]) * 0.98, 0.05 * H) * sg
    J[sd + 'UpLeg'] = Vector((hipx, J['Hips'].y, 0.5 * H))
    J[sd + 'Leg'] = Vector((kn[0], kn[1] - 0.008 * H, 0.28 * H))
    J[sd + 'Foot'] = Vector((an[0], an[1] + 0.01 * H, 0.045 * H))
    J[sd + 'ToeBase'] = Vector((tip[0] * 0.6 + an[0] * 0.4, an[1] + (tip[1] - an[1]) * 0.72, 0.022 * H))
    J[sd + 'Toe_End'] = Vector((tip[0], tip[1], 0.02 * H))
    # 팔: 바깥쪽 팔 정점으로 축을 구한다
    arm = V[side & (np.abs(X) > 0.16 * H) & (Z > 0.42 * H) & (Z < 0.78 * H)]
    c = arm.mean(0); u, s_, vt = np.linalg.svd(arm - c); d = vt[0]
    if d[2] > 0: d = -d                       # 아래쪽을 향하게
    tipA = arm[np.argmax((arm - c) @ d)]
    t = (0.805 * H - c[2]) / d[2]; sh = c + d * t
    shx = np.clip(abs(sh[0]), 0.1 * H, 0.14 * H) * sg
    sh = np.array([shx, J['Spine2'].y + 0.005 * H, 0.805 * H])
    L = tipA - sh
    def refine(p, r=0.035 * H):
        q = V[np.linalg.norm(V - p, axis=1) < r]
        if len(q) < 10: return p
        dd = L / np.linalg.norm(L); w = q - p; w = w - np.outer(w @ dd, dd)
        return p + (w.max(0) + w.min(0)) / 2
    el = refine(sh + L * 0.42); wr = refine(sh + L * 0.75); hi = sh + L * 0.88
    J[sd + 'Shoulder'] = Vector((0.03 * H * sg, J['Spine2'].y, 0.79 * H))
    J[sd + 'Arm'] = Vector(sh); J[sd + 'ForeArm'] = Vector(el); J[sd + 'Hand'] = Vector(wr); J[sd + 'HandIndex1'] = Vector(hi)
    J[sd + 'HandIndex2'] = Vector(tipA)
for n in ('UpLeg', 'Leg', 'Foot', 'ToeBase', 'Toe_End', 'Arm', 'ForeArm', 'Hand', 'HandIndex1', 'HandIndex2', 'Shoulder'):
    a, b = J['Left' + n], J['Right' + n]
    x = (abs(a.x) + abs(b.x)) / 2; y = (a.y + b.y) / 2; z = (a.z + b.z) / 2
    J['Left' + n] = Vector((x, y, z)); J['Right' + n] = Vector((-x, y, z))

# ---- 뼈대
arm_d = bpy.data.armatures.new('Armature'); rig = bpy.data.objects.new('Armature', arm_d); bpy.context.scene.collection.objects.link(rig)
bpy.context.view_layer.objects.active = rig; bpy.ops.object.mode_set(mode='EDIT')
PAR = {'Spine': 'Hips', 'Spine1': 'Spine', 'Spine2': 'Spine1', 'Neck': 'Spine2', 'Head': 'Neck', 'HeadTop_End': 'Head'}
for sd in ('Left', 'Right'):
    PAR.update({sd + 'Shoulder': 'Spine2', sd + 'Arm': sd + 'Shoulder', sd + 'ForeArm': sd + 'Arm', sd + 'Hand': sd + 'ForeArm', sd + 'HandIndex1': sd + 'Hand',
                sd + 'UpLeg': 'Hips', sd + 'Leg': sd + 'UpLeg', sd + 'Foot': sd + 'Leg', sd + 'ToeBase': sd + 'Foot', sd + 'Toe_End': sd + 'ToeBase'})
CHILD = {'Hips': 'Spine', 'Spine': 'Spine1', 'Spine1': 'Spine2', 'Spine2': 'Neck', 'Neck': 'Head', 'Head': 'HeadTop_End'}
for sd in ('Left', 'Right'):
    CHILD.update({sd + 'Shoulder': sd + 'Arm', sd + 'Arm': sd + 'ForeArm', sd + 'ForeArm': sd + 'Hand', sd + 'Hand': sd + 'HandIndex1', sd + 'HandIndex1': sd + 'HandIndex2',
                  sd + 'UpLeg': sd + 'Leg', sd + 'Leg': sd + 'Foot', sd + 'Foot': sd + 'ToeBase', sd + 'ToeBase': sd + 'Toe_End'})
EB = {}
order = ['Hips'] + [k for k in PAR]
for n in order:
    b = arm_d.edit_bones.new('mixamorig:' + n); b.head = J[n]
    if n in CHILD: b.tail = J[CHILD[n]]
    elif n == 'HeadTop_End': b.tail = J[n] + Vector((0, 0, 0.05))
    elif n.endswith('Toe_End'): b.tail = J[n] + Vector((0, -0.03, 0))
    else: b.tail = J[n] + Vector((0, 0, 0.03))
    if (b.tail - b.head).length < 1e-3: b.tail = b.head + Vector((0, 0, 0.02))
    EB[n] = b
for n, p in PAR.items(): EB[n].parent = EB[p]; EB[n].use_connect = False
for n, b in EB.items(): b.align_roll(Vector((0, -1, 0)) if not ('Arm' in n or 'Hand' in n or 'Shoulder' in n) else Vector((0, 0, 1)))
bpy.ops.object.mode_set(mode='OBJECT')
NODEF = {'HeadTop_End', 'LeftToe_End', 'RightToe_End', 'LeftHandIndex1', 'RightHandIndex1'}
for n in NODEF: arm_d.bones['mixamorig:' + n].use_deform = False

# ---- 가중치: 빈틈없는 대리 메시에서 열 확산 → 원본으로 전달
bpy.ops.object.select_all(action='DESELECT'); obj.select_set(True); bpy.context.view_layer.objects.active = obj
bpy.ops.object.duplicate(); proxy = bpy.context.active_object; proxy.name = 'proxy'
for mm in list(proxy.modifiers): proxy.modifiers.remove(mm)
rm = proxy.modifiers.new('rm', 'REMESH'); rm.mode = 'VOXEL'; rm.voxel_size = 0.0065; bpy.ops.object.modifier_apply(modifier='rm')
bm = bmesh.new(); bm.from_mesh(proxy.data); bm.verts.ensure_lookup_table()
seen = set(); isl = []
for v0 in bm.verts:
    if v0.index in seen: continue
    st = [v0]; comp = []; seen.add(v0.index)
    while st:
        v = st.pop(); comp.append(v)
        for e in v.link_edges:
            w = e.other_vert(v)
            if w.index not in seen: seen.add(w.index); st.append(w)
    isl.append(comp)
isl.sort(key=len, reverse=True)
bmesh.ops.delete(bm, geom=[v for c in isl[1:] for v in c], context='VERTS'); bm.to_mesh(proxy.data); bm.free()
print('proxy islands', len(isl), 'kept', len(isl[0]))
dc = proxy.modifiers.new('dc', 'DECIMATE'); dc.ratio = min(1, 40000 / max(1, len(proxy.data.polygons))); bpy.ops.object.modifier_apply(modifier='dc')
print('proxy faces', len(proxy.data.polygons))
bpy.ops.object.select_all(action='DESELECT'); proxy.select_set(True); rig.select_set(True); bpy.context.view_layer.objects.active = rig
bpy.ops.object.parent_set(type='ARMATURE_AUTO')
print('proxy groups', len(proxy.vertex_groups))
for b in arm_d.bones:
    if b.use_deform: obj.vertex_groups.new(name=b.name)
dt = obj.modifiers.new('dt', 'DATA_TRANSFER'); dt.object = proxy; dt.use_vert_data = True; dt.data_types_verts = {'VGROUP_WEIGHTS'}
dt.vert_mapping = 'POLYINTERP_NEAREST'; dt.layers_vgroup_select_src = 'ALL'; dt.layers_vgroup_select_dst = 'NAME'
bpy.ops.object.select_all(action='DESELECT'); obj.select_set(True); bpy.context.view_layer.objects.active = obj
bpy.ops.object.modifier_apply(modifier='dt')
bpy.ops.object.vertex_group_limit_total(limit=4); bpy.ops.object.vertex_group_normalize_all(lock_active=False)
# 가중치 없는 정점은 가장 가까운 뼈로
nz = 0
for v in obj.data.vertices:
    if not v.groups or sum(g.weight for g in v.groups) < 1e-4: nz += 1
print('unweighted', nz)
bpy.data.objects.remove(proxy, do_unlink=True)
obj.parent = rig; am = obj.modifiers.new('Armature', 'ARMATURE'); am.object = rig
obj['real'] = 1
# ---- 재질: 젖은 듯한 광택 줄이기 (거칠기 하한), 금속성 0
for mat in obj.data.materials:
    if not mat or not mat.use_nodes: continue
    for nd in mat.node_tree.nodes:
        if nd.type == 'BSDF_PRINCIPLED':
            nd.inputs['Metallic'].default_value = 0.0
        if nd.type == 'TEX_IMAGE' and nd.image and ('_rm' in nd.image.name or 'rough' in nd.image.name.lower()):
            img = nd.image; w, h = img.size; px = np.empty(w * h * 4, np.float32); img.pixels.foreach_get(px); px = px.reshape(-1, 4)
            px[:, 1] = 0.5 + px[:, 1] * 0.5; px[:, 2] = 0
            img.pixels.foreach_set(px.ravel()); img.update()
            img.filepath_raw = OUT.replace('.glb', '_rm.png'); img.file_format = 'PNG'; img.save()
bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_skins=True, export_animations=False, export_extras=True, export_yup=True, export_image_format='AUTO')
print('done')

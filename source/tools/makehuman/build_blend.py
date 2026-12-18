import bpy, json, bmesh, math
from mathutils import Vector, Matrix
d=json.load(open('/home/claude/mh/mh.json'))
bpy.ops.wm.read_factory_settings(use_empty=True)
V=d['v']; VT=d['vt']
def make(name, groups, mat):
    fl=[(f,g) for f,g in zip(d['faces'],d['fg']) if g in groups]
    used=sorted({i[0] for f,g in fl for i in f}); remap={v:k for k,v in enumerate(used)}
    me=bpy.data.meshes.new(name); me.from_pydata([V[i] for i in used],[],[[remap[i[0]] for i in f] for f,g in fl])
    uvl=me.uv_layers.new(name='UV'); li=0
    for f,g in fl:
        for i in f: uvl.data[li].uv=VT[i[1]]; li+=1
    me.materials.append(mat); me.update()
    for p in me.polygons: p.use_smooth=True
    ob=bpy.data.objects.new(name,me); bpy.context.collection.objects.link(ob)
    W=d['weights']
    for bn,lst in W.items():
        vg=None
        for vi,w in lst:
            if vi in remap:
                if vg is None: vg=ob.vertex_groups.new(name=bn)
                vg.add([remap[vi]],w,'REPLACE')
    return ob
skin=bpy.data.materials.new('skin'); skin.use_nodes=True
bs=skin.node_tree.nodes['Principled BSDF']; img=bpy.data.images.load('/home/claude/mh/skin.png'); tn=skin.node_tree.nodes.new('ShaderNodeTexImage'); tn.image=img
skin.node_tree.links.new(tn.outputs['Color'],bs.inputs['Base Color']); bs.inputs['Roughness'].default_value=0.62
eye=bpy.data.materials.new('eye'); eye.use_nodes=True
eb=eye.node_tree.nodes['Principled BSDF']; vc=eye.node_tree.nodes.new('ShaderNodeVertexColor'); vc.layer_name='Col'
eye.node_tree.links.new(vc.outputs['Color'],eb.inputs['Base Color']); eb.inputs['Roughness'].default_value=0.15
body=make('Body',('body',),skin)
eyes=make('Eyes',('helper-l-eye','helper-r-eye'),eye)
# 눈: 매끈하게 나눈 뒤 정면 방향으로 홍채·동공 색칠
bpy.context.view_layer.objects.active=eyes; eyes.select_set(True)
m=eyes.modifiers.new('s','SUBSURF'); m.levels=2; bpy.ops.object.modifier_apply(modifier='s')
me=eyes.data; col=me.color_attributes.new('Col','BYTE_COLOR','CORNER')
import mathutils
for side in (1,-1):
    vs=[v for v in me.vertices if (v.co.x>0)==(side>0)]
    c=sum((v.co for v in vs),Vector())/len(vs)
    for poly in me.polygons:
        for li in poly.loop_indices:
            v=me.vertices[me.loops[li].vertex_index]
            if (v.co.x>0)!=(side>0): continue
            dvec=(v.co-c).normalized(); a=dvec.dot(Vector((0,-1,0)))
            if a>0.93: rgb=(0.02,0.02,0.02)
            elif a>0.8: rgb=(0.22,0.13,0.06)
            elif a>0.76: rgb=(0.08,0.05,0.03)
            else: rgb=(0.86,0.84,0.8)
            col.data[li].color=(*rgb,1)
# 뼈대
arm=bpy.data.armatures.new('Armature'); ao=bpy.data.objects.new('Armature',arm); bpy.context.collection.objects.link(ao)
bpy.context.view_layer.objects.active=ao; bpy.ops.object.mode_set(mode='EDIT')
eb_={}
for k,b in d['bones'].items():
    e=arm.edit_bones.new(k); e.head=b['head']; e.tail=b['tail']; e.roll=b['roll']; eb_[k]=e
for k,b in d['bones'].items():
    if b['parent']: eb_[k].parent=eb_[b['parent']]
bpy.ops.object.mode_set(mode='OBJECT')
for ob in (body,eyes):
    ob.parent=ao; md=ob.modifiers.new('arm','ARMATURE'); md.object=ao
# 눈은 머리뼈에 전부
for vg in list(eyes.vertex_groups): eyes.vertex_groups.remove(vg)
g=eyes.vertex_groups.new(name='mixamorig:Head'); g.add([v.index for v in eyes.data.vertices],1.0,'REPLACE')
bpy.ops.export_scene.gltf(filepath='/home/claude/mh/primal-male.glb',export_format='GLB',export_apply=False,export_animations=False,export_skins=True,export_image_format='JPEG',export_jpeg_quality=88)
print('exported')

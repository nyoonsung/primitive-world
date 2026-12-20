import bpy, sys, json, math, mathutils
src, out = sys.argv[-2], sys.argv[-1]
bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=src)
me=[o for o in bpy.data.objects if o.type=='MESH'][0]
# 중복 정점 병합(가열 가중치 실패 방지)은 UV 이음새를 해치므로 하지 않음
B=json.load(open('bones.json'))
arm=bpy.data.armatures.new('rig'); ao=bpy.data.objects.new('DragonRig',arm); bpy.context.scene.collection.objects.link(ao)
bpy.context.view_layer.objects.active=ao; bpy.ops.object.mode_set(mode='EDIT')
for n,(h,t,p) in B.items():
    b=arm.edit_bones.new(n); b.head=h; b.tail=t; b.roll=0
for n,(h,t,p) in B.items():
    if p: arm.edit_bones[n].parent=arm.edit_bones[p]; arm.edit_bones[n].use_connect=False
bpy.ops.object.mode_set(mode='OBJECT')
# 메시 부모가 있으면 해제 (변환 적용)
bpy.ops.object.select_all(action='DESELECT'); me.select_set(True); bpy.context.view_layer.objects.active=me
bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM'); bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
for o in list(bpy.data.objects):
    if o.type=='EMPTY': bpy.data.objects.remove(o)
me.select_set(True); ao.select_set(True); bpy.context.view_layer.objects.active=ao
bpy.ops.object.parent_set(type='ARMATURE_NAME')
import numpy as np
P=np.array([v.co[:] for v in me.data.vertices]); names=list(B.keys())
H=np.array([B[n][0] for n in names]); T=np.array([B[n][1] for n in names])
D=np.zeros((len(P),len(names)))
for j in range(len(names)):
    ab=T[j]-H[j]; t=np.clip(((P-H[j])@ab)/(ab@ab),0,1); D[:,j]=np.linalg.norm(P-(H[j]+t[:,None]*ab),axis=1)
W=1/np.maximum(D,0.004)**5
# 이웃 평균으로 경계 부드럽게
E=np.array([e.vertices[:] for e in me.data.edges]); 
W/=W.sum(1,keepdims=True)
for it in range(4):
    S=np.zeros_like(W); C=np.zeros(len(P))
    np.add.at(S,E[:,0],W[E[:,1]]); np.add.at(S,E[:,1],W[E[:,0]]); np.add.at(C,E[:,0],1); np.add.at(C,E[:,1],1)
    m=C>0; W[m]=0.5*W[m]+0.5*S[m]/C[m,None]
key={}
for i,p in enumerate(np.round(P,5)): key.setdefault(tuple(p),[]).append(i)
for g in key.values():
    if len(g)>1: W[g]=W[g].mean(0)
idx=np.argsort(-W,1)[:,:4]
for j,n in enumerate(names): me.vertex_groups.new(name=n)
for i in range(len(P)):
    ww=W[i,idx[i]]; ww=ww/ww.sum()
    for k in range(4):
        if ww[k]>0.01: me.vertex_groups[names[idx[i,k]]].add([i],float(ww[k]),'REPLACE')
np.save('W.npy',W)
vg=me.vertex_groups; unw=0
for v in me.data.vertices:
    if not v.groups or sum(g.weight for g in v.groups)<1e-4: unw+=1
print('UNWEIGHTED',unw,'of',len(me.data.vertices))
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_skins=True, export_animations=False, export_yup=True)

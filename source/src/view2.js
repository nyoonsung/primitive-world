import * as THREE from 'three';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/examples/jsm/libs/meshopt_decoder.module.js';
const names=['primal-human','heroine-caveman','giant-bear','giant-eagle','swamp-crocodile','source-spear','wild-deer','wild-wolf'];const _n=['primal-human','heroine-caveman','weapon-wood-club','weapon-stone-axe','source-spear','giant-eagle','swamp-crocodile','giant-bear','wild-rabbit','wild-wolf','wild-deer','saber-predator','wild-boar'];
const r=new THREE.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});r.setSize(1560,1040);document.body.appendChild(r.domElement);
r.setScissorTest(true);
const L=new GLTFLoader();L.setMeshoptDecoder(MeshoptDecoder);
const views=[[3,0.3,0],[-3,0.3,0],[0,3,0.001]]; // front(+Z), right(+X), top
(async()=>{
 for(let i=0;i<names.length;i++){
  const g=await L.loadAsync('m/'+names[i]+'.glb');
  const s=new THREE.Scene();s.background=new THREE.Color(0x8899aa);s.add(new THREE.HemisphereLight(0xffffff,0x444444,3));
  const o=g.scene;const b=new THREE.Box3().setFromObject(o);const c=b.getCenter(new THREE.Vector3());const sz=b.getSize(new THREE.Vector3());const m=Math.max(sz.x,sz.y,sz.z);o.position.sub(c);o.scale.multiplyScalar(1);
  const piv=new THREE.Group();piv.add(o);piv.scale.setScalar(1.6/m);s.add(piv);
  s.add(new THREE.AxesHelper(1.2));
  for(let v=0;v<3;v++){const cam=new THREE.PerspectiveCamera(40,1,0.1,100);cam.position.set(...views[v]);cam.lookAt(0,0,0);
   const x=v*260+(i%2)*780, y=Math.floor(i/2)*260; r.setViewport(x,1040-y-260,260,260);r.setScissor(x,1040-y-260,260,260);r.render(s,cam);}
 }
 document.title='done';
})();

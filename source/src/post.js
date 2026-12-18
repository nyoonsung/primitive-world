// 가벼운 HDR 후처리: 햇살 줄기(빛내림) + 부드러운 빛 번짐 + 필름 톤.
// 무거운 작업은 전부 1/4·1/8 해상도에서 하고, 원래 해상도에선 합성 한 번만 한다.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';

const VS = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const mat = (fs, uniforms) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: fs, uniforms, depthTest: false, depthWrite: false });

export class Post {
  constructor(renderer) {
    this.r = renderer;
    const o = { type: THREE.HalfFloatType, depthBuffer: false };
    this.main = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
    this.qA = new THREE.WebGLRenderTarget(4, 4, o); this.qB = new THREE.WebGLRenderTarget(4, 4, o);
    this.sA = new THREE.WebGLRenderTarget(4, 4, o); this.sB = new THREE.WebGLRenderTarget(4, 4, o);
    this.eA = new THREE.WebGLRenderTarget(4, 4, o); this.eB = new THREE.WebGLRenderTarget(4, 4, o);
    this.quad = new FullScreenQuad();
    this.mBright = mat(`uniform sampler2D t; uniform vec2 px; uniform float thr; varying vec2 vUv;
      void main(){ vec3 c = (texture2D(t, vUv + px*vec2(-1.,-1.)).rgb + texture2D(t, vUv + px*vec2(1.,-1.)).rgb + texture2D(t, vUv + px*vec2(-1.,1.)).rgb + texture2D(t, vUv + px*vec2(1.,1.)).rgb) * 0.25;
        float l = dot(c, vec3(0.2126,0.7152,0.0722)); float k = smoothstep(thr, thr*1.8, l);
        gl_FragColor = vec4(min(c * k, vec3(12.0)), 1.0); }`, { t: { value: null }, px: { value: new THREE.Vector2() }, thr: { value: 0.9 } });
    // 햇살 줄기 원천: 해 근처의 밝은 하늘만 (나무·지형 실루엣이 그 사이를 가려 줄기가 생긴다)
    this.mShaftSrc = mat(`uniform sampler2D t; uniform vec2 sun; uniform float aspect; varying vec2 vUv;
      void main(){ vec3 c = texture2D(t, vUv).rgb; float l = dot(c, vec3(0.2126,0.7152,0.0722));
        vec2 d = (vUv - sun) * vec2(aspect, 1.0); float f = exp(-dot(d, d) * 3.5);
        gl_FragColor = vec4(c * smoothstep(0.42, 1.1, l) * f, 1.0); }`, { t: { value: null }, sun: { value: new THREE.Vector2() }, aspect: { value: 1 } });
    this.mRadial = mat(`uniform sampler2D t; uniform vec2 sun; uniform float len; varying vec2 vUv;
      void main(){ vec2 dlt = (sun - vUv) * len / 24.0; vec2 uv = vUv; vec3 acc = vec3(0.0); float w = 1.0, ws = 0.0;
        for (int i = 0; i < 24; i++) { acc += texture2D(t, uv).rgb * w; ws += w; w *= 0.955; uv += dlt; }
        gl_FragColor = vec4(acc / ws, 1.0); }`, { t: { value: null }, sun: { value: new THREE.Vector2() }, len: { value: 0.5 } });
    this.mBlur = mat(`uniform sampler2D t; uniform vec2 dir; varying vec2 vUv;
      void main(){ vec3 c = texture2D(t, vUv).rgb * 0.227;
        c += (texture2D(t, vUv + dir * 1.385).rgb + texture2D(t, vUv - dir * 1.385).rgb) * 0.316;
        c += (texture2D(t, vUv + dir * 3.231).rgb + texture2D(t, vUv - dir * 3.231).rgb) * 0.070;
        gl_FragColor = vec4(c, 1.0); }`, { t: { value: null }, dir: { value: new THREE.Vector2() } });
    this.mComp = mat(`uniform sampler2D tMain, tBloom, tWide, tShaft; uniform vec3 sunCol; uniform float exposure, shaft, bloom, time; varying vec2 vUv;
      vec3 RRT(vec3 v){ vec3 a = v*(v+0.0245786)-0.000090537; vec3 b = v*(0.983729*v+0.4329510)+0.238081; return a/b; }
      vec3 aces(vec3 c){ const mat3 I = mat3(vec3(0.59719,0.07600,0.02840),vec3(0.35458,0.90834,0.13383),vec3(0.04823,0.01566,0.83777));
        const mat3 O = mat3(vec3(1.60475,-0.10208,-0.00327),vec3(-0.53108,1.10813,-0.07276),vec3(-0.07367,-0.00605,1.07602));
        c = O * RRT(I * c); return clamp(c, 0.0, 1.0); }
      vec3 srgb(vec3 c){ return mix(c * 12.92, 1.055 * pow(c, vec3(0.41666)) - 0.055, step(0.0031308, c)); }
      void main(){
        vec3 c = texture2D(tMain, vUv).rgb;
        c += texture2D(tBloom, vUv).rgb * bloom * 0.6 + texture2D(tWide, vUv).rgb * bloom;
        c += texture2D(tShaft, vUv).rgb * sunCol * shaft;
        c = aces(c * exposure / 0.6);
        float l = dot(c, vec3(0.2126,0.7152,0.0722));
        c = mix(vec3(l), c, 1.1);
        c = mix(c, c*c*(3.0-2.0*c), 0.12);
        c += vec3(0.024,0.012,-0.014) * smoothstep(0.35,1.0,l) + vec3(-0.008,0.002,0.02) * (1.0 - smoothstep(0.0,0.3,l));
        vec2 q = vUv - 0.5; c *= 1.0 - dot(q, q) * 0.55;
        c = srgb(clamp(c, 0.0, 1.0));
        c += (fract(sin(dot(vUv * 1000.0 + time, vec2(12.9898,78.233))) * 43758.5453) - 0.5) / 255.0;
        gl_FragColor = vec4(c, 1.0); }`,
      { tMain: { value: null }, tBloom: { value: null }, tWide: { value: null }, tShaft: { value: null }, sunCol: { value: new THREE.Color() }, exposure: { value: 1 }, shaft: { value: 0 }, bloom: { value: 0.25 }, time: { value: 0 } });
    this.v = new THREE.Vector2();
  }
  setSize() {
    const s = this.r.getDrawingBufferSize(this.v), w = Math.max(4, s.x), h = Math.max(4, s.y);
    this.main.setSize(w, h);
    const qw = Math.max(4, w >> 2), qh = Math.max(4, h >> 2), ew = Math.max(4, w >> 3), eh = Math.max(4, h >> 3);
    this.qA.setSize(qw, qh); this.qB.setSize(qw, qh); this.sA.setSize(qw, qh); this.sB.setSize(qw, qh); this.eA.setSize(ew, eh); this.eB.setSize(ew, eh);
    this.size = [w, h, qw, qh, ew, eh];
  }
  pass(m, target) { this.quad.material = m; this.r.setRenderTarget(target); this.quad.render(this.r); }
  // o: { sunWorld: Vector3(방향), sunCol: Color, exposure, shaft(0~1), bloom, time }
  render(scene, camera, o) {
    if (!this.size || this.r.getDrawingBufferSize(this.v).x !== this.size[0] || this.v.y !== this.size[1]) this.setSize();
    const [w, h, qw, qh, ew, eh] = this.size;
    this.r.setRenderTarget(this.main); this.r.render(scene, camera);
    // 빛 번짐
    this.mBright.uniforms.t.value = this.main.texture; this.mBright.uniforms.px.value.set(1 / w, 1 / h); this.pass(this.mBright, this.qA);
    this.mBlur.uniforms.t.value = this.qA.texture; this.mBlur.uniforms.dir.value.set(1 / qw, 0); this.pass(this.mBlur, this.qB);
    this.mBlur.uniforms.t.value = this.qB.texture; this.mBlur.uniforms.dir.value.set(0, 1 / qh); this.pass(this.mBlur, this.qA);
    this.mBlur.uniforms.t.value = this.qA.texture; this.mBlur.uniforms.dir.value.set(2 / ew, 0); this.pass(this.mBlur, this.eB);
    this.mBlur.uniforms.t.value = this.eB.texture; this.mBlur.uniforms.dir.value.set(0, 2 / eh); this.pass(this.mBlur, this.eA);
    // 햇살 줄기: 해가 화면 앞쪽에 있을 때만
    const sp = new THREE.Vector3().copy(o.sunWorld).multiplyScalar(400).add(camera.position).project(camera);
    const fwd = new THREE.Vector3(); camera.getWorldDirection(fwd);
    const facing = THREE.MathUtils.smoothstep(fwd.dot(o.sunWorld), -0.1, 0.5);
    let shaft = o.shaft * facing;
    const sun = new THREE.Vector2(sp.x * 0.5 + 0.5, sp.y * 0.5 + 0.5);
    if (shaft > 0.01) {
      this.mShaftSrc.uniforms.t.value = this.main.texture; this.mShaftSrc.uniforms.sun.value.copy(sun); this.mShaftSrc.uniforms.aspect.value = w / h; this.pass(this.mShaftSrc, this.sA);
      this.mRadial.uniforms.t.value = this.sA.texture; this.mRadial.uniforms.sun.value.copy(sun); this.mRadial.uniforms.len.value = 0.85; this.pass(this.mRadial, this.sB);
      this.mRadial.uniforms.t.value = this.sB.texture; this.mRadial.uniforms.len.value = 0.22; this.pass(this.mRadial, this.sA);
    } else shaft = 0;
    const u = this.mComp.uniforms;
    u.tMain.value = this.main.texture; u.tBloom.value = this.qA.texture; u.tWide.value = this.eA.texture; u.tShaft.value = this.sA.texture;
    u.sunCol.value.copy(o.sunCol); u.exposure.value = o.exposure; u.shaft.value = shaft; u.bloom.value = o.bloom; u.time.value = (o.time % 100);
    this.pass(this.mComp, null);
  }
}

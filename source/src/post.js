// 가벼운 HDR 후처리: 햇살 줄기(빛내림) + 부드러운 빛 번짐 + 필름 톤.
// 무거운 작업은 전부 1/4·1/8 해상도에서 하고, 원래 해상도에선 합성 한 번만 한다.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';

const VS = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const mat = (fs, uniforms) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: fs, uniforms, depthTest: false, depthWrite: false });

export class Post {
  constructor(renderer, lite = false, samples = 2) {
    this.r = renderer; this.lite = lite;
    // R11G11B10: 16비트 실수 4채널의 절반 크기 — 내장 그래픽은 메모리 대역폭이 병목이라 차이가 크다
    const HF = renderer.getContext().getExtension('EXT_color_buffer_float') ? { type: THREE.UnsignedInt101111Type, format: THREE.RGBFormat } : { type: THREE.HalfFloatType };
    const o = { ...HF, depthBuffer: false };
    this.main = new THREE.WebGLRenderTarget(4, 4, { ...HF, samples });
    this.kA = new THREE.WebGLRenderTarget(4, 4, o); this.kB = new THREE.WebGLRenderTarget(4, 4, o);   // 가로 빛줄기(아나모픽)
    this.qA = new THREE.WebGLRenderTarget(4, 4, o); this.qB = new THREE.WebGLRenderTarget(4, 4, o);
    this.sA = new THREE.WebGLRenderTarget(4, 4, o); this.sB = new THREE.WebGLRenderTarget(4, 4, o);
    this.eA = new THREE.WebGLRenderTarget(4, 4, o); this.eB = new THREE.WebGLRenderTarget(4, 4, o);
    this.quad = new FullScreenQuad();
    this.mBright = mat(`uniform sampler2D t; uniform vec2 px; uniform float thr; varying vec2 vUv;
      void main(){ vec3 c = (texture2D(t, vUv + px*vec2(-1.,-1.)).rgb + texture2D(t, vUv + px*vec2(1.,-1.)).rgb + texture2D(t, vUv + px*vec2(-1.,1.)).rgb + texture2D(t, vUv + px*vec2(1.,1.)).rgb) * 0.25;
        float l = dot(c, vec3(0.2126,0.7152,0.0722)); float k = smoothstep(thr, thr*1.8, l);
        gl_FragColor = vec4(clamp(c * k, vec3(0.0), vec3(12.0)), 1.0); }`, { t: { value: null }, px: { value: new THREE.Vector2() }, thr: { value: 0.9 } });
    // 햇살 줄기 원천: 해 근처의 밝은 하늘만 (나무·지형 실루엣이 그 사이를 가려 줄기가 생긴다)
    this.mShaftSrc = mat(`uniform sampler2D t; uniform vec2 sun; uniform float aspect; varying vec2 vUv;
      void main(){ vec3 c = texture2D(t, vUv).rgb; float l = dot(c, vec3(0.2126,0.7152,0.0722));
        vec2 d = (vUv - sun) * vec2(aspect, 1.0); float f = exp(-dot(d, d) * 3.5);
        gl_FragColor = vec4(clamp(c * smoothstep(0.42, 1.1, l) * f, vec3(0.0), vec3(12.0)), 1.0); }`, { t: { value: null }, sun: { value: new THREE.Vector2() }, aspect: { value: 1 } });
    this.mRadial = mat(`uniform sampler2D t; uniform vec2 sun; uniform float len, taps; varying vec2 vUv;
      void main(){ vec2 dlt = (sun - vUv) * len / taps; vec2 uv = vUv; vec3 acc = vec3(0.0); float w = 1.0, ws = 0.0;
        for (int i = 0; i < 24; i++) { if (float(i) >= taps) break; acc += texture2D(t, uv).rgb * w; ws += w; w *= 0.955; uv += dlt; }
        gl_FragColor = vec4(acc / ws, 1.0); }`, { t: { value: null }, sun: { value: new THREE.Vector2() }, taps: { value: 24 }, len: { value: 0.5 } });
    this.mBlur = mat(`uniform sampler2D t; uniform vec2 dir; varying vec2 vUv;
      void main(){ vec3 c = texture2D(t, vUv).rgb * 0.227;
        c += (texture2D(t, vUv + dir * 1.385).rgb + texture2D(t, vUv - dir * 1.385).rgb) * 0.316;
        c += (texture2D(t, vUv + dir * 3.231).rgb + texture2D(t, vUv - dir * 3.231).rgb) * 0.070;
        gl_FragColor = vec4(c, 1.0); }`, { t: { value: null }, dir: { value: new THREE.Vector2() } });
    this.mComp = mat(`uniform sampler2D tMain, tBloom, tWide, tShaft, tStreak, tVis; uniform vec3 sunCol; uniform float exposure, shaft, bloom, time, flare, streak, ca, golden, night, aspect, sharp, fxaa; uniform vec2 px; uniform vec2 sunUv; varying vec2 vUv;
      float disc(vec2 p, float r){ return smoothstep(r, r * 0.55, length(p * vec2(aspect, 1.0))); }
      vec3 RRT(vec3 v){ vec3 a = v*(v+0.0245786)-0.000090537; vec3 b = v*(0.983729*v+0.4329510)+0.238081; return a/b; }
      vec3 aces(vec3 c){ const mat3 I = mat3(vec3(0.59719,0.07600,0.02840),vec3(0.35458,0.90834,0.13383),vec3(0.04823,0.01566,0.83777));
        const mat3 O = mat3(vec3(1.60475,-0.10208,-0.00327),vec3(-0.53108,1.10813,-0.07276),vec3(-0.07367,-0.00605,1.07602));
        c = O * RRT(I * c); return clamp(c, 0.0, 1.0); }
      vec3 srgb(vec3 c){ return mix(c * 12.92, 1.055 * pow(c, vec3(0.41666)) - 0.055, step(0.0031308, c)); }
      float tl(vec3 v){ float l = dot(v, vec3(0.2126,0.7152,0.0722)) * exposure; return l / (1.0 + l); }
      void main(){
        vec3 c = texture2D(tMain, vUv).rgb;
        vec2 q0 = vUv - 0.5; float e2 = dot(q0, q0);
        // 선명하게(대비 적응 샤프닝): 이웃 4칸과의 차이를 키우되, 이웃의 최소·최대를 넘지 않게 (헤일로 없음)
        if (sharp > 0.0 || fxaa > 0.0) {
          vec3 a = texture2D(tMain, vUv + vec2(px.x, 0.0)).rgb, b = texture2D(tMain, vUv - vec2(px.x, 0.0)).rgb, d = texture2D(tMain, vUv + vec2(0.0, px.y)).rgb, f = texture2D(tMain, vUv - vec2(0.0, px.y)).rgb;
          vec3 mn = min(c, min(min(a, b), min(d, f))), mx = max(c, max(max(a, b), max(d, f)));
          float keep = 1.0;
          // 계단 제거(FXAA 방식): 밝기 차가 큰 경계에서 경계선 방향으로만 섞는다 — 하드웨어 안티앨리어싱보다 훨씬 싸다
          if (fxaa > 0.0) {
            float lr = tl(a), ll = tl(b), lu = tl(d), ld = tl(f), lc = tl(c), hi = max(lc, max(max(lr, ll), max(lu, ld))), lo2 = min(lc, min(min(lr, ll), min(lu, ld)));
            float rg = hi - lo2, e = smoothstep(0.05, 0.14, rg);
            if (e > 0.0) {
              vec2 t = vec2(-(lu - ld), lr - ll); float tm = min(abs(t.x), abs(t.y)) + 0.02; t = clamp(t / tm, -4.0, 4.0) * px;
              vec3 s1 = 0.5 * (textureLod(tMain, vUv + t * 0.1667, 0.0).rgb + textureLod(tMain, vUv - t * 0.1667, 0.0).rgb);
              vec3 s2 = 0.5 * s1 + 0.25 * (textureLod(tMain, vUv + t * 0.5, 0.0).rgb + textureLod(tMain, vUv - t * 0.5, 0.0).rgb);
              float l2 = tl(s2); c = mix(c, (l2 < lo2 || l2 > hi) ? s1 : s2, e); keep = 1.0 - e;
            }
          }
          c = mix(c, clamp(c + (c - (a + b + d + f) * 0.25) * sharp * 1.6, mn, mx), keep);
        }
        if (ca > 0.0) { vec2 o = q0 * e2 * ca; c += vec3(texture2D(tMain, vUv + o).r - texture2D(tMain, vUv).r, 0.0, texture2D(tMain, vUv - o).b - texture2D(tMain, vUv).b); }
        vec3 wide = texture2D(tWide, vUv).rgb;
        c += texture2D(tBloom, vUv).rgb * bloom * 0.6 + wide * (bloom * 0.8 + golden * 0.2 + night * 0.12);   // 넓은 번짐은 약하게 (화면이 뿌옇지 않게)
        c += texture2D(tShaft, vUv).rgb * sunCol * shaft;
        c += texture2D(tStreak, vUv).rgb * vec3(0.55, 0.75, 1.15) * streak;
        // 렌즈 플레어: 해가 보이면 해→화면 중심 선을 따라 고스트·무지개 고리·별빛 갈래
        if (flare > 0.001) {
          vec2 sv = sunUv - 0.5; vec3 fl = vec3(0.0);
          fl += disc(vUv - (0.5 - sv * 0.45), 0.05) * vec3(0.35, 0.55, 1.0) * 0.18;
          fl += disc(vUv - (0.5 - sv * 0.9), 0.09) * vec3(1.0, 0.6, 0.3) * 0.1;
          fl += disc(vUv - (0.5 - sv * 1.4), 0.03) * vec3(0.5, 1.0, 0.6) * 0.22;
          fl += disc(vUv - (0.5 + sv * 0.35), 0.022) * vec3(1.0, 0.85, 0.6) * 0.25;
          float hr = length((vUv - 0.5 + sv * 0.2) * vec2(aspect, 1.0));
          float ring = exp(-(hr - 0.42) * (hr - 0.42) * 256.0);
          fl += ring * vec3(1.0, 0.5, 0.25) * 0.05 + exp(-(hr - 0.40) * (hr - 0.40) * 256.0) * vec3(0.3, 0.5, 1.0) * 0.04;
          vec2 sd = (vUv - sunUv) * vec2(aspect, 1.0); float sl = length(sd), an = atan(sd.y, sd.x);
          float rays = pow(abs(cos(an * 6.0 + 0.3)), 30.0) + pow(abs(cos(an * 4.0 - 0.6)), 60.0) * 0.6;
          fl += rays * exp(-sl * 7.0) * 0.5 + exp(-sl * 22.0) * 0.6;
          c += fl * sunCol * flare * 1.8 * texture2D(tVis, vec2(0.5)).r;
        }
        c = aces(clamp(c, vec3(0.0), vec3(100.0)) * exposure / 0.6);
        float l = dot(c, vec3(0.2126,0.7152,0.0722));
        // 색보정: 옅은 색만 더 물들이고(바이브런스), 시간대마다 밝은 곳·어두운 곳의 색을 다르게 나눈다
        float sat = max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b));
        c = max(mix(vec3(l), c, 1.08 + 0.26 * (1.0 - sat)), 0.0);
        c = mix(c, c*c*(3.0-2.0*c), 0.2);
        float hiK = smoothstep(0.3, 1.0, l), loK = 1.0 - smoothstep(0.0, 0.38, l);
        c += mix(mix(vec3(0.03,0.018,-0.012), vec3(0.085,0.028,-0.02), golden), vec3(-0.01,0.02,0.05), night) * hiK;
        c += mix(mix(vec3(-0.004,0.010,0.026), vec3(0.022,0.002,0.040), golden), vec3(0.0,0.012,0.042), night) * loK * smoothstep(0.0, 0.05, l + 0.02);
        c *= 1.0 - e2 * (0.34 + night * 0.16);
        c = srgb(clamp(c, 0.0, 1.0));
        c += (fract(sin(dot(vUv * 1000.0 + time, vec2(12.9898,78.233))) * 43758.5453) - 0.5) / 255.0;
        gl_FragColor = vec4(c, 1.0); }`,
      { fxaa: { value: 0 }, tMain: { value: null }, tBloom: { value: null }, tWide: { value: null }, tShaft: { value: null }, sunCol: { value: new THREE.Color() }, exposure: { value: 1 }, shaft: { value: 0 }, bloom: { value: 0.25 }, time: { value: 0 }, tStreak: { value: null }, tVis: { value: null }, flare: { value: 0 }, streak: { value: 0 }, ca: { value: 0 }, golden: { value: 0 }, night: { value: 0 }, aspect: { value: 1 }, sunUv: { value: new THREE.Vector2() }, sharp: { value: 0.4 }, px: { value: new THREE.Vector2() } });
    // 해가 나무·산에 가렸는지: 해 주변 밝기를 1x1 로 줄여 본다 (다음 프레임 합성에서 사용)
    this.mVis = mat(`uniform sampler2D t; uniform vec2 sun; varying vec2 vUv;
      void main(){ float v = 0.0; for (int i = 0; i < 5; i++) for (int j = 0; j < 5; j++) { vec2 o = (vec2(float(i), float(j)) - 2.0) * 0.006; vec3 c = texture2D(t, sun + o).rgb; v += smoothstep(0.55, 1.3, dot(c, vec3(0.2126,0.7152,0.0722))); }
        gl_FragColor = vec4(vec3(v / 25.0), 1.0); }`, { t: { value: null }, sun: { value: new THREE.Vector2() } });
    this.vis = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false }); this.visV = 0;
    this.v = new THREE.Vector2();
  }
  setSamples(n) { if (this.main.samples !== n) { this.main.samples = n; this.main.dispose(); } }
  setSize() {
    this.fresh = true;
    const s = this.r.getDrawingBufferSize(this.v), w = Math.max(4, s.x), h = Math.max(4, s.y);
    this.main.setSize(w, h);
    const qw = Math.max(4, w >> 2), qh = Math.max(4, h >> 2), ew = Math.max(4, w >> 3), eh = Math.max(4, h >> 3);
    this.qA.setSize(qw, qh); this.qB.setSize(qw, qh); this.kA.setSize(ew, eh); this.kB.setSize(ew, eh); this.sA.setSize(qw, qh); this.sB.setSize(qw, qh); this.eA.setSize(ew, eh); this.eB.setSize(ew, eh);
    this.size = [w, h, qw, qh, ew, eh];
  }
  pass(m, target) { this.quad.material = m; this.r.setRenderTarget(target); this.quad.render(this.r); }
  // o: { sunWorld: Vector3(방향), sunCol: Color, exposure, shaft(0~1), bloom, time }
  render(scene, camera, o) {
    if (!this.size || this.r.getDrawingBufferSize(this.v).x !== this.size[0] || this.v.y !== this.size[1]) this.setSize();
    const [w, h, qw, qh, ew, eh] = this.size;
    this.r.setRenderTarget(this.main); this.r.render(scene, camera);
    // 균형·성능: 번짐과 햇살을 번갈아 한 프레임씩 갱신한다 (부드러운 빛이라 한 프레임 늦어도 티가 안 난다)
    this.fr = (this.fr || 0) + 1; const half = o.lite && this.fr > 4 && !this.fresh, doB = !half || (this.fr & 1), doS = !half || !(this.fr & 1); this.fresh = false;
    // 빛 번짐
    if (doB) {
    this.mBright.uniforms.t.value = this.main.texture; this.mBright.uniforms.px.value.set(1 / w, 1 / h); this.pass(this.mBright, this.qA);
    this.mBlur.uniforms.t.value = this.qA.texture; this.mBlur.uniforms.dir.value.set(1 / qw, 0); this.pass(this.mBlur, this.qB);
    this.mBlur.uniforms.t.value = this.qB.texture; this.mBlur.uniforms.dir.value.set(0, 1 / qh); this.pass(this.mBlur, this.qA);
    this.mBlur.uniforms.t.value = this.qA.texture; this.mBlur.uniforms.dir.value.set(2 / ew, 0); this.pass(this.mBlur, this.eB);
    this.mBlur.uniforms.t.value = this.eB.texture; this.mBlur.uniforms.dir.value.set(0, 2 / eh); this.pass(this.mBlur, this.eA);
    }
    // 아나모픽 가로 빛줄기: 밝은 점(모닥불·해·횃불)에서 옆으로 길게 번지는 영화 렌즈 느낌
    const stk = o.streak ?? 0;
    if (stk > 0.01 && doB) {
      this.mBlur.uniforms.t.value = this.qA.texture; this.mBlur.uniforms.dir.value.set(3 / ew, 0); this.pass(this.mBlur, this.kA);
      this.mBlur.uniforms.t.value = this.kA.texture; this.mBlur.uniforms.dir.value.set(7 / ew, 0); this.pass(this.mBlur, this.kB);
      this.mBlur.uniforms.t.value = this.kB.texture; this.mBlur.uniforms.dir.value.set(15 / ew, 0); this.pass(this.mBlur, this.kA);
    }
    // 햇살 줄기: 해가 화면 앞쪽에 있을 때만
    const sp = new THREE.Vector3().copy(o.sunWorld).multiplyScalar(400).add(camera.position).project(camera);
    const fwd = new THREE.Vector3(); camera.getWorldDirection(fwd);
    const facing = THREE.MathUtils.smoothstep(fwd.dot(o.sunWorld), -0.1, 0.5);
    let shaft = o.shaft * facing;
    const sun = new THREE.Vector2(sp.x * 0.5 + 0.5, sp.y * 0.5 + 0.5);
    if (shaft > 0.01 && !doS) { /* 지난 프레임 것을 쓴다 */ } else if (shaft > 0.01) {
      this.mShaftSrc.uniforms.t.value = this.main.texture; this.mShaftSrc.uniforms.sun.value.copy(sun); this.mShaftSrc.uniforms.aspect.value = w / h; this.pass(this.mShaftSrc, this.sA);
      this.mRadial.uniforms.t.value = this.sA.texture; this.mRadial.uniforms.sun.value.copy(sun); this.mRadial.uniforms.len.value = 0.85; this.mRadial.uniforms.taps.value = o.lite ? 12 : 24; this.pass(this.mRadial, this.sB);
      this.mRadial.uniforms.t.value = this.sB.texture; this.mRadial.uniforms.len.value = 0.22; this.pass(this.mRadial, this.sA);
    } else shaft = 0;
    // 렌즈 플레어 세기: 해가 화면 안에 있고 가려지지 않았을 때만
    let flare = 0;
    const onScr = sp.z < 1 && Math.abs(sp.x) < 1.15 && Math.abs(sp.y) < 1.15;
    if ((o.flare ?? 0) > 0.01 && onScr && facing > 0.05) {
      this.mVis.uniforms.t.value = this.main.texture; this.mVis.uniforms.sun.value.copy(sun); this.pass(this.mVis, this.vis);
      // 가려짐 값은 GPU 에서 읽지 않고, 합성 셰이더가 쓰기엔 비싸지 않게 1x1 텍스처를 그대로 곱한다
      flare = o.flare * facing * Math.max(0, 1 - Math.max(Math.abs(sp.x), Math.abs(sp.y)) * 0.6);
    }
    const u = this.mComp.uniforms;
    u.tMain.value = this.main.texture; u.tBloom.value = this.qA.texture; u.tWide.value = this.eA.texture; u.tShaft.value = this.sA.texture; u.tStreak.value = this.kA.texture;
    u.fxaa.value = this.main.samples ? 0 : 1; u.flare.value = flare; u.sharp.value = o.sharp ?? 0.4; u.px.value.set(1 / w, 1 / h); u.streak.value = stk > 0.01 ? stk : 0; u.ca.value = this.lite ? 0 : (o.ca ?? 0.012); u.golden.value = o.golden || 0; u.night.value = o.night || 0; u.aspect.value = w / h; u.sunUv.value.copy(sun);
    u.tVis.value = this.vis.texture;
    u.sunCol.value.copy(o.sunCol); u.exposure.value = o.exposure; u.shaft.value = shaft; u.bloom.value = o.bloom; u.time.value = (o.time % 100);
    this.pass(this.mComp, null);
  }
}

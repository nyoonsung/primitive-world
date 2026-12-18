// 대기 효과: 모든 재질에 공통으로 들어가는 안개·색보정 셰이더를 한 번에 교체한다.
// 별도의 후처리 패스 없이(추가 비용 거의 0) 태양 쪽 안개 산란, 낮게 깔리는 물안개, 필름풍 색보정을 얻는다.
import * as THREE from 'three';

// 유니폼 값은 일반 객체라서 재질마다 복제되지 않고 하나를 공유한다 (매 프레임 한 곳만 갱신)
export const ATM = {
  a: { x: 0, y: 1, z: 0, w: 0 },   // xyz: 태양 방향(월드), w: 물안개 세기
  b: { x: 1, y: 0.8, z: 0.6, w: 3 }, // rgb: 산란 색, w: 물안개 기준 높이
};

const extra = { fogA: { value: ATM.a }, fogB: { value: ATM.b } };
Object.assign(THREE.UniformsLib.fog, extra);
for (const k in THREE.ShaderLib) {
  const u = THREE.ShaderLib[k].uniforms;
  if (u && u.fogColor) Object.assign(u, extra);
}

const C = THREE.ShaderChunk;
C.fog_pars_vertex = `#ifdef USE_FOG
  varying float vFogDepth;
  varying vec3 vFogW;
#endif`;
C.fog_vertex = `#ifdef USE_FOG
  vFogDepth = - mvPosition.z;
  vFogW = cameraPosition + ( vec4( mvPosition.xyz, 0.0 ) * viewMatrix ).xyz;
#endif`;
C.fog_pars_fragment = `#ifdef USE_FOG
  uniform vec3 fogColor;
  uniform vec4 fogA;
  uniform vec4 fogB;
  varying float vFogDepth;
  varying vec3 vFogW;
  #ifdef FOG_EXP2
    uniform float fogDensity;
  #else
    uniform float fogNear;
    uniform float fogFar;
  #endif
#endif`;
C.fog_fragment = `#ifdef USE_FOG
  #ifdef FOG_EXP2
    float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
  #else
    float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
  #endif
  vec3 fogV = normalize( vFogW - cameraPosition );
  float fogS = max( dot( fogV, fogA.xyz ), 0.0 );
  vec3 fogC = fogColor + fogB.rgb * ( pow( fogS, 5.0 ) * 0.6 + pow( fogS, 40.0 ) * 0.6 );
  float fogM = fogA.w * exp( - max( vFogW.y - fogB.w, 0.0 ) * 0.22 ) * smoothstep( 6.0, 80.0, vFogDepth );
  fogFactor = max( fogFactor, clamp( fogM, 0.0, 0.8 ) );
  gl_FragColor.rgb = mix( gl_FragColor.rgb, fogC, fogFactor );
#endif`;

// 색보정: 채도 살짝↑, 부드러운 S커브, 밝은 곳은 따뜻하게·어두운 곳은 차갑게 (영화풍 스플릿 톤)
C.tonemapping_fragment = `#if defined( TONE_MAPPING )
  gl_FragColor.rgb = toneMapping( gl_FragColor.rgb );
  {
    vec3 gc = gl_FragColor.rgb;
    float gl = dot( gc, vec3( 0.2126, 0.7152, 0.0722 ) );
    gc = mix( vec3( gl ), gc, 1.14 );
    gc = mix( gc, gc * gc * ( 3.0 - 2.0 * gc ), 0.16 );
    gc += vec3( 0.022, 0.010, -0.016 ) * smoothstep( 0.35, 1.0, gl ) + vec3( -0.010, 0.002, 0.022 ) * ( 1.0 - smoothstep( 0.0, 0.3, gl ) );
    gl_FragColor.rgb = clamp( gc, 0.0, 1.0 );
  }
#endif`;

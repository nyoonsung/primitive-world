// 실제 GPU 처럼: pow(음수) = NaN, sqrt(음수) = NaN, normalize(0) = NaN
(()=>{const P=WebGL2RenderingContext.prototype,o=P.shaderSource;
const pre=`
float _nan(){ return uintBitsToFloat(0x7fc00000u); }
float _pw(float a,float b){ return a<0.0? _nan(): pow(a,b); }
vec2 _pw(vec2 a,vec2 b){ return vec2(_pw(a.x,b.x),_pw(a.y,b.y)); }
vec3 _pw(vec3 a,vec3 b){ return vec3(_pw(a.x,b.x),_pw(a.y,b.y),_pw(a.z,b.z)); }
vec4 _pw(vec4 a,vec4 b){ return vec4(_pw(a.xyz,b.xyz),_pw(a.w,b.w)); }
float _sq(float a){ return a<0.0? _nan(): sqrt(a); } vec2 _sq(vec2 a){return vec2(_sq(a.x),_sq(a.y));} vec3 _sq(vec3 a){return vec3(_sq(a.x),_sq(a.y),_sq(a.z));}
vec3 _nm(vec3 a){ float l=dot(a,a); return l<=0.0? vec3(_nan()): a/sqrt(l); } vec2 _nm(vec2 a){ float l=dot(a,a); return l<=0.0? vec2(_nan()): a/sqrt(l); } vec4 _nm(vec4 a){ return a/sqrt(dot(a,a)); }
#define pow _pw
#define sqrt _sq
#define normalize _nm
`;
P.shaderSource=function(s,src){ if(/void main/.test(src)&&/#version 300 es/.test(src)){ // 정밀도 선언 뒤에 넣는다
  const L=src.split('\n'); let at=L.findIndex(l=>/precision\s+(high|medium)p\s+float/.test(l)); if(at<0){at=L.findIndex(l=>/#version/.test(l)); L.splice(at+1,0,'precision highp float;precision highp int;');at++;} L.splice(at+1,0,pre); src=L.join('\n'); }
  return o.call(this,s,src)}})();
(()=>{const P=WebGL2RenderingContext.prototype,o=P.shaderSource;P.shaderSource=function(s,src){ if(this.getShaderParameter(s,this.SHADER_TYPE)===this.FRAGMENT_SHADER&&/pc_fragColor/.test(src)&&/void main\s*\(/.test(src)){ src=src.replace(/void main\s*\(\s*(void)?\s*\)/,'void _main()')+`
void main(){ _main(); vec4 q=pc_fragColor; if(isnan(q.x)||isnan(q.y)||isnan(q.z)||isnan(q.w)||isinf(q.x)||isinf(q.y)||isinf(q.z)) pc_fragColor=vec4(40.0,0.0,40.0,1.0); }`; } return o.call(this,s,src)}})();

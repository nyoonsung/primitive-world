// 공용 수학, 노이즈, 지형 함수
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const rand = (a = 0, b = 1) => a + Math.random() * (b - a);
export const randi = (a, b) => Math.floor(rand(a, b + 1));
export const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
export const angDiff = (a, b) => { let d = b - a; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; };
export const dist2 = (ax, az, bx, bz) => { const dx = ax - bx, dz = az - bz; return dx * dx + dz * dz; };

// 결정적 의사난수 (월드 배치용)
let seed = 1337;
export const srand = (s) => { seed = s; };
export const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };

function hash(x, z) {
  let h = x * 374761393 + z * 668265263;
  h = (h ^ (h >> 13)) * 1274126177;
  return ((h ^ (h >> 16)) & 0x7fffffff) / 0x7fffffff;
}
function vnoise(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z);
  const xf = x - xi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  const a = hash(xi, zi), b = hash(xi + 1, zi), c = hash(xi, zi + 1), d = hash(xi + 1, zi + 1);
  return lerp(lerp(a, b, u), lerp(c, d, u), v) * 2 - 1;
}
export function fbm(x, z) {
  return vnoise(x, z) * 0.55 + vnoise(x * 2.1 + 17, z * 2.1 - 9) * 0.28 + vnoise(x * 4.3 - 31, z * 4.3 + 5) * 0.17;
}
const g = (x, z, cx, cz, r) => Math.exp(-((x - cx) ** 2 + (z - cz) ** 2) / (r * r));

// 지역 중심
export const ZONES = {
  forest: { x: 8, z: -62, r: 46 },
  hills: { x: 66, z: 22, r: 38 },
  swamp: { x: -62, z: 24, r: 34 },
  meadow: { x: -8, z: 62, r: 46 },
  snow: { x: -10, z: -150, r: 52 },
  volcano: { x: 150, z: -30, r: 44 },
  beach: { x: 20, z: 150, r: 40 },
  canyon: { x: 105, z: 75, r: 30 },
};
export const ISLAND_R = 196;
export const SEA_R = 186;
export const VOLC = { x: 150, z: -30 };
export const PEAK = { x: -10, z: -165 };

export function H(x, z) {
  const r = Math.hypot(x, z);
  let h = 1.4 + fbm(x * 0.018, z * 0.018) * 2.6;
  h += 7.5 * g(x, z, 70, 22, 30) + 3.5 * g(x, z, 52, 48, 18) + 4 * g(x, z, 86, -8, 16);
  h += 1.8 * g(x, z, 8, -62, 40);
  h -= 4.6 * g(x, z, -62, 22, 22) + 2.6 * g(x, z, -44, 40, 12) + 2.4 * g(x, z, -74, 4, 12);
  // 설산: 북쪽 높은 산맥
  const sn = g(x, z, -10, -160, 48);
  h += 26 * sn + 9 * g(x, z, -50, -140, 22) + 11 * g(x, z, 35, -150, 20) + Math.abs(fbm(x * 0.05, z * 0.05)) * 7 * sn;
  // 화산: 원뿔 + 분화구
  const vd = Math.hypot(x - VOLC.x, z - VOLC.z);
  h += 24 * Math.exp(-(vd * vd) / (34 * 34)) - 14 * Math.exp(-(vd * vd) / (9 * 9));
  // 협곡(광산): 바위 지대 속 골짜기
  h += 6 * g(x, z, 110, 70, 26) - 5 * g(x, z, 104, 76, 9);
  // 남쪽 해변: 완만하게
  h = lerp(h, 0.6 + fbm(x * 0.05, z * 0.05) * 0.3, g(x, z, 20, 168, 26) * 0.8);
  const c = smooth(11, 24, r);
  h = lerp(1.2, h, c);
  const e = smooth(SEA_R - 14, ISLAND_R + 6, r);
  h = lerp(h, -7, e);
  return h;
}

export function zoneAt(x, z) {
  if (Math.hypot(x, z) < 17) return 'camp';
  let best = 'meadow', bd = 1e9;
  for (const k in ZONES) {
    const Z = ZONES[k];
    const d = Math.hypot(x - Z.x, z - Z.z) / Z.r;
    if (d < bd) { bd = d; best = k; }
  }
  if (bd > 1.35) return 'meadow';
  return best;
}
export const ZONE_NAME = { camp: '캠프', forest: '북쪽 숲', hills: '동쪽 바위 언덕', swamp: '서쪽 늪지', meadow: '남쪽 초원', snow: '북쪽 설산', volcano: '동쪽 화산', beach: '남쪽 해변', canyon: '광산 협곡' };
// 지역별 추위 (밤낮 상관없이 더해지는 체온 손실)
export const ZONE_COLD = { snow: 1.6, volcano: -1.2 };

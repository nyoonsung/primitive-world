// 실행 중에 캔버스로 그려 만드는 식생 텍스처 (내려받을 파일 없이 사실적인 잎·풀 실루엣)
import * as THREE from 'three';

function cnv(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }
let seed = 12345; const R = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
function finish(c, aniso) {
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso || 4;
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; return t;
}
const hsl = (h, s, l, a = 1) => `hsla(${h},${s}%,${l}%,${a})`;

// 솔가지: 왼쪽(줄기 쪽)에서 오른쪽(가지 끝)으로 뻗고, 바늘잎이 양옆으로 촘촘히. 오른쪽 위 구석은 채워진 색(속 채움용)
export function needleTex() {
  const [c, g] = cnv(512, 256); seed = 777;
  g.fillStyle = hsl(98, 26, 17); g.fillRect(480, 0, 32, 32);
  const twig = (x0, y0, ang, len, w, depth) => {
    const x1 = x0 + Math.cos(ang) * len, y1 = y0 + Math.sin(ang) * len;
    g.strokeStyle = hsl(30, 30, 18); g.lineWidth = w; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
    const n = Math.floor(len / 2.2);
    for (let i = 0; i < n; i++) {
      const t = i / n, px = x0 + (x1 - x0) * t, py = y0 + (y1 - y0) * t;
      const nl = (10 + R() * 9) * (1 - t * 0.45) * (depth ? 0.8 : 1);
      for (const s of [-1, 1]) {
        const a = ang + s * (0.75 + R() * 0.35) + (R() - 0.5) * 0.2;
        const l = 17 + t * 20 + R() * 15;
        g.strokeStyle = hsl(84 + R() * 26, 26 + R() * 18, l, 0.95); g.lineWidth = 1.4 + R() * 0.8;
        g.beginPath(); g.moveTo(px, py); g.lineTo(px + Math.cos(a) * nl, py + Math.sin(a) * nl); g.stroke();
      }
    }
    if (depth < 2) for (let k = 0; k < 4 - depth; k++) {
      const t = 0.2 + R() * 0.6, s = R() < 0.5 ? -1 : 1;
      twig(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, ang + s * (0.5 + R() * 0.4), len * (0.32 + R() * 0.2), w * 0.6, depth + 1);
    }
  };
  twig(6, 128, 0, 470, 4, 0);
  return finish(c);
}

// 활엽 잎 뭉치: 작은 잎 수십 장, 안쪽은 어둡고 바깥은 밝게. 오른쪽 위 구석은 채워진 색
// 덤불 전용 잎 뭉치: 크고 밝은 달걀꼴 잎, 색 변화, 잎맥, 잔가지
export function bushTex() {
  const [c, g] = cnv(256, 256); seed = 777;
  // 잔가지
  g.strokeStyle = 'rgba(70,48,28,0.9)'; g.lineCap = 'round';
  for (let i = 0; i < 7; i++) { const a = R() * 6.28; g.lineWidth = 2 + R() * 1.5; g.beginPath(); g.moveTo(128, 140); g.quadraticCurveTo(128 + Math.cos(a) * 40, 140 + Math.sin(a) * 40, 128 + Math.cos(a + 0.3) * 90, 140 + Math.sin(a + 0.3) * 80); g.stroke(); }
  const leaf = (x, y, a, s, h, sat, l) => {
    g.save(); g.translate(x, y); g.rotate(a);
    const grd = g.createLinearGradient(-s * 0.5, 0, s * 0.5, 0); grd.addColorStop(0, hsl(h, sat, l - 7)); grd.addColorStop(0.5, hsl(h - 4, sat + 5, l + 6)); grd.addColorStop(1, hsl(h, sat, l - 4));
    g.fillStyle = grd; g.beginPath(); g.moveTo(0, -s); g.bezierCurveTo(s * 0.75, -s * 0.45, s * 0.6, s * 0.55, 0, s); g.bezierCurveTo(-s * 0.6, s * 0.55, -s * 0.75, -s * 0.45, 0, -s); g.fill();
    g.strokeStyle = hsl(h - 10, sat - 10, l + 16, 0.55); g.lineWidth = 1; g.beginPath(); g.moveTo(0, -s * 0.85); g.lineTo(0, s * 0.9); g.stroke();
    g.restore();
  };
  for (let pass = 0; pass < 4; pass++) {
    const n = [45, 55, 50, 30][pass];
    for (let i = 0; i < n; i++) {
      const a = R() * Math.PI * 2, r = Math.sqrt(R()) * (104 - pass * 16);
      leaf(128 + Math.cos(a) * r, 128 + Math.sin(a) * r * 0.92, a + Math.PI / 2 + (R() - 0.5) * 1.2, 11 + R() * 8, 78 + R() * 26, 32 + R() * 20, 24 + pass * 7 + R() * 9);
    }
  }
  return finish(c);
}

export function leafTex() {
  const [c, g] = cnv(256, 256); seed = 4242;
  g.fillStyle = hsl(86, 34, 22); g.fillRect(224, 0, 32, 32);
  const leaf = (x, y, a, s, col) => {
    g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = col;
    g.beginPath(); g.moveTo(0, -s); g.quadraticCurveTo(s * 0.6, 0, 0, s); g.quadraticCurveTo(-s * 0.6, 0, 0, -s); g.fill();
    g.strokeStyle = 'rgba(30,50,15,0.35)'; g.lineWidth = 0.8; g.beginPath(); g.moveTo(0, -s * 0.9); g.lineTo(0, s * 0.9); g.stroke();
    g.restore();
  };
  for (let pass = 0; pass < 3; pass++) {
    const n = [70, 90, 70][pass];
    for (let i = 0; i < n; i++) {
      const a = R() * Math.PI * 2, r = Math.sqrt(R()) * (96 - pass * 14);
      const x = 112 + Math.cos(a) * r, y = 128 + Math.sin(a) * r;
      leaf(x, y, R() * 6.28, 7 + R() * 5.5, hsl(70 + R() * 32, 34 + R() * 22, 20 + pass * 9 + R() * 10));
    }
  }
  return finish(c);
}

// 풀·꽃 아틀라스 (가로 4칸): 0 풀, 1 라벤더, 2 양귀비, 3 노란·흰 들꽃
export function groundAtlas() {
  const [c, g] = cnv(1024, 256); seed = 99;
  const blades = (ox, n, hMin, hMax, lmin) => {
    for (let i = 0; i < n; i++) {
      // 가운데로 몰리고 가장자리로 갈수록 낮아져 한 포기의 둥근 덤불 실루엣이 된다
      const u = (R() + R() + R()) / 3 - 0.5, x = ox + 128 + u * 210, edge = 1 - Math.pow(Math.abs(u) * 2, 2) * 0.75;
      const h = (hMin + R() * (hMax - hMin)) * edge, bend = (R() - 0.5) * 60 + u * 70, w = 1.4 + R() * 2.0, dry = R() < 0.14;
      const grd = g.createLinearGradient(0, 256, 0, 256 - h);
      grd.addColorStop(0, hsl(80, 36, lmin)); grd.addColorStop(0.55, hsl(74 + R() * 16, 42, lmin + 14 + R() * 8)); grd.addColorStop(1, dry ? hsl(48 + R() * 8, 42, lmin + 38 + R() * 10) : hsl(66 + R() * 18, 46 + R() * 10, lmin + 26 + R() * 14));
      const bx = ox + 128 + u * 118;   // 밑동은 좁게 모이고 위로 갈수록 벌어진다
      g.fillStyle = grd; g.beginPath(); g.moveTo(bx - w, 256); g.quadraticCurveTo((bx + x) / 2 + bend * 0.2, 256 - h * 0.55, x + bend, 256 - h); g.quadraticCurveTo((bx + x) / 2 + bend * 0.2 + w * 0.6, 256 - h * 0.55, bx + w, 256); g.fill();
    }
  };
  // 0: 풀
  blades(0, 105, 70, 245, 20);
  // 1: 라벤더
  blades(256, 40, 60, 150, 14);
  for (let i = 0; i < 9; i++) {
    const x = 256 + 24 + R() * 208, top = 30 + R() * 70, bot = 256;
    g.strokeStyle = hsl(100, 30, 30); g.lineWidth = 2; g.beginPath(); g.moveTo(x, bot); g.lineTo(x + (R() - 0.5) * 16, top); g.stroke();
    for (let k = 0; k < 14; k++) { const y = top + k * 4.2; g.fillStyle = hsl(258 + R() * 22, 38, 52 + R() * 16); g.beginPath(); g.ellipse(x + (R() - 0.5) * 5, y, 3.6, 4.6, 0, 0, 6.28); g.fill(); }
  }
  // 2: 양귀비 (붉은 꽃)
  blades(512, 45, 60, 160, 14);
  for (let i = 0; i < 7; i++) {
    const x = 512 + 30 + R() * 196, y = 60 + R() * 90;
    g.strokeStyle = hsl(100, 30, 30); g.lineWidth = 2; g.beginPath(); g.moveTo(x, 256); g.quadraticCurveTo(x + 10, 160, x, y); g.stroke();
    for (let p = 0; p < 5; p++) { const a = p * 1.256 + R(); g.fillStyle = hsl(4 + R() * 12, 72, 48 + R() * 8); g.beginPath(); g.ellipse(x + Math.cos(a) * 7, y + Math.sin(a) * 5, 9, 7, a, 0, 6.28); g.fill(); }
    g.fillStyle = hsl(0, 30, 10); g.beginPath(); g.arc(x, y, 3.5, 0, 6.28); g.fill();
  }
  // 3: 노란·흰 들꽃
  blades(768, 45, 60, 160, 14);
  for (let i = 0; i < 12; i++) {
    const x = 768 + 26 + R() * 204, y = 70 + R() * 110, white = i < 8;
    g.strokeStyle = hsl(100, 30, 30); g.lineWidth = 1.6; g.beginPath(); g.moveTo(x, 256); g.lineTo(x + (R() - 0.5) * 10, y); g.stroke();
    for (let p = 0; p < 8; p++) { const a = p * 0.785; g.fillStyle = white ? hsl(50, 30, 92) : hsl(46 + R() * 8, 90, 55); g.beginPath(); g.ellipse(x + Math.cos(a) * 5, y + Math.sin(a) * 3.4, 4.6, 2.2, a, 0, 6.28); g.fill(); }
    g.fillStyle = hsl(40, 90, 40); g.beginPath(); g.arc(x, y, 2.6, 0, 6.28); g.fill();
  }
  return finish(c, 8);
}

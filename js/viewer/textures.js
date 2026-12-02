// Texturas procedurais desenhadas em <canvas> (sem fotos, sem logos).
import * as THREE from 'three';

const MOBILE = matchMedia('(max-width: 700px)').matches;
export const TEX_SCALE = MOBILE ? 0.5 : 1;

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(4, Math.round(w));
  c.height = Math.max(4, Math.round(h));
  return [c, c.getContext('2d')];
}

// Gerador pseudoaleatório com semente (resultados iguais a cada carregamento)
export function rng(seed = 1) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

function toTex(c, { srgb = true, repeat = null } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); }
  return t;
}

// ---------- ruído suave (value noise + fbm) usado em oxidação e metais ----------
export function makeNoiseField(size = 128, seed = 7) {
  const r = rng(seed);
  const g = new Float32Array(size * size).map(() => r());
  const at = (x, y) => g[((y % size + size) % size) * size + ((x % size + size) % size)];
  const smooth = (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const a = at(xi, yi), b = at(xi + 1, yi), c = at(xi, yi + 1), d = at(xi + 1, yi + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
  return (x, y) => {
    let f = 0, amp = 0.5, fr = 1;
    for (let o = 0; o < 5; o++) { f += amp * smooth(x * fr * 8, y * fr * 8); amp *= 0.5; fr *= 2; }
    return f; // ~0..1
  };
}

// ---------- PCB ----------
// layout: lista de retângulos {x,y,w,h,label} em cm (coordenadas do PCB)
export function pcbTextures(lenCm, hCm, color, layout, seed = 3) {
  const ppc = 60 * TEX_SCALE; // pixels por cm
  const W = lenCm * ppc, H = hCm * ppc;
  const [c, g] = canvas(W, H);
  const [b, gb] = canvas(W, H); // bump (relevo)
  const r = rng(seed);
  const base = { black: ['#0d0f0e', '#1b211e', '#2a332e'], green: ['#0f3d22', '#17502e', '#22663b'], blue: ['#0e2a4f', '#1b4277', '#2a5b9c'] }[color] || ['#0d0f0e', '#1b211e', '#2a332e'];
  g.fillStyle = base[0]; g.fillRect(0, 0, W, H);
  gb.fillStyle = '#000'; gb.fillRect(0, 0, W, H);

  // planos de cobre sob a máscara (manchas levemente mais claras)
  g.globalAlpha = 0.35; g.fillStyle = base[1];
  for (let i = 0; i < 10; i++) g.fillRect(r() * W, r() * H, (0.2 + r() * 0.4) * W, (0.1 + r() * 0.3) * H);
  g.globalAlpha = 1;

  // trilhas: segmentos ortogonais e a 45°
  const traces = (n, width) => {
    for (let i = 0; i < n; i++) {
      let x = r() * W, y = r() * H;
      g.beginPath(); gb.beginPath(); g.moveTo(x, y); gb.moveTo(x, y);
      const steps = 2 + Math.floor(r() * 4);
      for (let k = 0; k < steps; k++) {
        const dir = Math.floor(r() * 8), len = (0.4 + r() * 3) * ppc;
        const ang = dir * Math.PI / 4;
        x += Math.cos(ang) * len; y += Math.sin(ang) * len;
        g.lineTo(x, y); gb.lineTo(x, y);
      }
      g.lineWidth = gb.lineWidth = width;
      g.strokeStyle = base[2]; gb.strokeStyle = '#777';
      g.stroke(); gb.stroke();
    }
  };
  g.lineCap = gb.lineCap = 'round'; g.lineJoin = gb.lineJoin = 'round';
  traces(420, 1.6 * TEX_SCALE + 0.4);
  traces(60, 5 * TEX_SCALE);

  // feixes paralelos (barramento de memória) saindo do centro
  for (let k = 0; k < 6; k++) {
    const y0 = H * (0.2 + r() * 0.6), x0 = W * (0.3 + r() * 0.3), dirx = r() > 0.5 ? 1 : -1;
    for (let j = 0; j < 14; j++) {
      g.beginPath(); gb.beginPath();
      const yy = y0 + j * 3 * TEX_SCALE;
      g.moveTo(x0, yy); gb.moveTo(x0, yy);
      g.lineTo(x0 + dirx * W * 0.12, yy); gb.lineTo(x0 + dirx * W * 0.12, yy);
      g.lineTo(x0 + dirx * W * 0.12 + dirx * 20, yy - 20); gb.lineTo(x0 + dirx * W * 0.12 + dirx * 20, yy - 20);
      g.lineWidth = gb.lineWidth = 1.1 * TEX_SCALE + 0.3; g.strokeStyle = base[2]; gb.strokeStyle = '#666';
      g.stroke(); gb.stroke();
    }
  }

  // vias (furinhos metalizados)
  for (let i = 0; i < 900 * TEX_SCALE; i++) {
    const x = r() * W, y = r() * H, rad = (0.6 + r() * 0.9) * TEX_SCALE + 0.6;
    g.fillStyle = '#9a9a8e'; g.beginPath(); g.arc(x, y, rad + 0.8, 0, 7); g.fill();
    g.fillStyle = '#111'; g.beginPath(); g.arc(x, y, rad * 0.5, 0, 7); g.fill();
    gb.fillStyle = '#aaa'; gb.beginPath(); gb.arc(x, y, rad + 0.8, 0, 7); gb.fill();
  }

  // serigrafia: contornos e códigos dos componentes
  g.strokeStyle = 'rgba(235,235,225,0.85)'; g.fillStyle = 'rgba(235,235,225,0.85)';
  g.lineWidth = Math.max(1, 1.2 * TEX_SCALE);
  g.font = `${Math.round(8 * TEX_SCALE + 2)}px monospace`;
  let cnt = { C: 100, R: 10, U: 1, L: 1, Q: 1 };
  for (const it of layout) {
    const px = it.x * ppc, py = (hCm - it.y - it.h) * ppc, pw = it.w * ppc, ph = it.h * ppc;
    g.strokeRect(px - 3, py - 3, pw + 6, ph + 6);
    const p = it.prefix || 'U';
    const label = it.label || `${p}${cnt[p] = (cnt[p] || 0) + 1}`;
    g.fillText(label, px, py - 6);
  }
  // pequenos rótulos espalhados
  for (let i = 0; i < 70; i++) {
    const p = ['C', 'R', 'C', 'R', 'L'][Math.floor(r() * 5)];
    g.fillText(`${p}${Math.floor(r() * 900 + 100)}`, r() * W, r() * H);
  }
  // marcas de fabricação genéricas
  g.font = `${Math.round(12 * TEX_SCALE + 4)}px monospace`;
  g.fillText('PG-' + Math.floor(r() * 900 + 100) + '  REV A  94V-0  E-' + Math.floor(r() * 90000), W * 0.05, H * 0.95);

  const map = toTex(c);
  const bump = toTex(b, { srgb: false });
  return { map, bump };
}

// ---------- marcação de chips ----------
export function chipTexture(lines, { bg = '#141414', fg = 'rgba(210,210,200,0.75)', w = 256, h = 256, dot = true, laser = true } = {}) {
  const s = TEX_SCALE;
  const [c, g] = canvas(w * s, h * s);
  g.fillStyle = bg; g.fillRect(0, 0, c.width, c.height);
  // textura fosca do epóxi
  const r = rng(lines.join('').length + 11);
  for (let i = 0; i < 1500 * s; i++) {
    g.fillStyle = `rgba(255,255,255,${r() * 0.035})`;
    g.fillRect(r() * c.width, r() * c.height, 1.5, 1.5);
  }
  g.fillStyle = fg; g.textAlign = 'center';
  let fs = Math.round(c.height / (lines.length + 3));
  g.font = `${laser ? '' : 'bold '}${fs}px monospace`;
  // reduz a fonte até a linha mais larga caber no chip
  const widest = Math.max(...lines.map(l => g.measureText(l).width));
  if (widest > c.width * 0.86) { fs = Math.floor(fs * c.width * 0.86 / widest); g.font = `${laser ? '' : 'bold '}${fs}px monospace`; }
  lines.forEach((l, i) => g.fillText(l, c.width / 2, c.height / 2 + (i - (lines.length - 1) / 2) * fs * 1.25 + fs / 3));
  if (dot) { g.beginPath(); g.arc(c.width * 0.12, c.height * 0.12, c.width * 0.035, 0, 7); g.fill(); }
  return toTex(c);
}

// ---------- metal escovado (bump) ----------
let _brushed = null;
export function brushedBump() {
  if (_brushed) return _brushed;
  const [c, g] = canvas(512 * TEX_SCALE, 512 * TEX_SCALE);
  g.fillStyle = '#808080'; g.fillRect(0, 0, c.width, c.height);
  const r = rng(99);
  for (let i = 0; i < 2600 * TEX_SCALE; i++) {
    const y = r() * c.height, v = Math.floor(100 + r() * 60);
    g.strokeStyle = `rgba(${v},${v},${v},${0.15 + r() * 0.25})`;
    g.lineWidth = 0.5 + r();
    g.beginPath(); g.moveTo(r() * c.width - 100, y); g.lineTo(r() * c.width + 200, y + (r() - 0.5) * 2); g.stroke();
  }
  _brushed = toTex(c, { srgb: false, repeat: [2, 2] });
  return _brushed;
}

// ---------- grade de ventilação do bracket (alphaMap) ----------
export function ventAlpha(cols = 9, rows = 14, openings = []) {
  // openings: retângulos normalizados [u0, u1, v0, v1] que ficam vazados (conectores)
  const [c, g] = canvas(256, 512);
  g.fillStyle = '#fff'; g.fillRect(0, 0, 256, 512);
  g.fillStyle = '#000';
  const inOpen = (x, y) => openings.some(([u0, u1, v0, v1]) => x > u0 * 256 - 14 && x < u1 * 256 + 14 && y > (1 - v1) * 512 - 14 && y < (1 - v0) * 512 + 14);
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const x = 30 + i * (196 / (cols - 1)) + (j % 2) * 10, y = 40 + j * (432 / (rows - 1));
    if (inOpen(x, y)) continue;
    g.beginPath(); g.arc(x, y, 7, 0, 7); g.fill();
  }
  for (const [u0, u1, v0, v1] of openings) g.fillRect(u0 * 256, (1 - v1) * 512, (u1 - u0) * 256, (v1 - v0) * 512);
  return toTex(c, { srgb: false });
}

// ---------- capa do capacitor eletrolítico (faixa de polaridade) ----------
export function capSleeveTexture(color = '#1d3f8a') {
  const [c, g] = canvas(256, 128);
  g.fillStyle = color; g.fillRect(0, 0, 256, 128);
  g.fillStyle = 'rgba(230,230,230,0.85)'; g.fillRect(200, 0, 34, 128);
  g.fillStyle = color; g.font = 'bold 22px monospace';
  for (let y = 18; y < 128; y += 26) g.fillText('−', 208, y);
  g.fillStyle = 'rgba(255,255,255,0.8)'; g.font = '16px monospace';
  g.fillText('1000µF 16V', 40, 60); g.fillText('105°C', 60, 84);
  return toTex(c);
}

// ---------- logo genérico da carenagem (texto neutro, sem marca) ----------
export function shroudLabel(text) {
  const [c, g] = canvas(1024 * TEX_SCALE, 128 * TEX_SCALE);
  g.clearRect(0, 0, c.width, c.height);
  g.fillStyle = 'rgba(230,235,230,0.9)';
  g.font = `600 ${Math.round(56 * TEX_SCALE)}px "IBM Plex Mono", monospace`;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, c.width / 2, c.height / 2);
  return toTex(c);
}

// ---------- logotipos (NVIDIA / GeForce) ----------
// Os arquivos ficam em assets/logos. A textura é criada na hora e desenhada
// quando a imagem termina de carregar.
const imgCache = {};
function loadImg(src) {
  imgCache[src] ||= new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
  return imgCache[src];
}
function tinted(img, color, w, h) {
  const [c, g] = canvas(w, h);
  g.drawImage(img, 0, 0, w, h);
  g.globalCompositeOperation = 'source-in'; g.fillStyle = color; g.fillRect(0, 0, w, h);
  return c;
}
function asyncTex(w, h, draw) {
  const [c, g] = canvas(w, h);
  const t = toTex(c);
  draw(g, c).then(() => { t.needsUpdate = true; }).catch(() => {});
  return t;
}
export const LOGO = {
  nvidiaWhite: 'assets/logos/nvidia-logo-white.svg',
  eye: 'assets/logos/nvidia-eye.svg',
  geforce: 'assets/logos/geforce-wordmark.png',
};

// letreiro da borda superior: "GEFORCE" + nome do modelo (ex.: RTX 4090)
export function geforceLabel(suffix, color = '#e8ece8') {
  const W = 1024, H = 128;
  return asyncTex(W, H, async g => {
    const img = await loadImg(LOGO.geforce);
    // faixa escura de fundo (como o letreiro iluminado das placas reais)
    g.fillStyle = '#0c0e0f'; g.fillRect(0, 0, W, H);
    g.font = `600 78px "Rajdhani", "IBM Plex Sans", Arial, sans-serif`;
    const wmH = 70, wmW = wmH * img.width / img.height;
    const sw = suffix ? g.measureText(suffix).width + 28 : 0;
    const x0 = (W - wmW - sw) / 2;
    g.drawImage(tinted(img, color, Math.round(wmW), wmH), x0, (H - wmH) / 2);
    if (suffix) { g.fillStyle = color; g.textBaseline = 'middle'; g.fillText(suffix, x0 + wmW + 28, H / 2 + 4); }
  });
}

// logo completo da NVIDIA (olho verde + nome em branco)
export function nvidiaLogo() {
  return asyncTex(1024, 188, async g => { const img = await loadImg(LOGO.nvidiaWhite); g.drawImage(img, 0, 0, 1024, 188); });
}

// tampa central da ventoinha com o olho da NVIDIA
export function fanCapTexture() {
  const S = 256;
  return asyncTex(S, S, async g => {
    g.fillStyle = '#121314'; g.beginPath(); g.arc(S / 2, S / 2, S / 2, 0, 7); g.fill();
    const img = await loadImg(LOGO.eye);
    const w = S * 0.5, h = w * img.height / img.width;
    g.drawImage(img, (S - w) / 2, (S - h) / 2, w, h);
  });
}

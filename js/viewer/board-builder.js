// Gera uma placa de vídeo 3D a partir de uma configuração (data/models.json).
// Unidades: centímetros. Eixos: x = comprimento (bracket em x=0), y = altura
// (contatos PCIe embaixo), z = espessura (cooler para +z, backplate para −z).
import * as THREE from 'three';
import { pcbTextures, chipTexture, ventAlpha, rng, geforceLabel, nvidiaLogo, fanCapTexture } from './textures.js';

const T = 0.16, ZF = T / 2, ZB = -T / 2;
export const EXPLODE_SCALE = 5.5;

// deslocamento de cada componente na vista explodida (multiplicado por EXPLODE_SCALE)
const EZ = {
  backplate: -1.4, pcb: 0, 'gold-fingers': 0, mlcc: 0, 'vrm-mosfet': 0, choke: 0,
  'cap-electrolytic': 0, 'cap-polymer': 0, vram: 0, bios: 0, 'power-connector': 0,
  'display-io': 0, bracket: 0, sli: 0, bga: 0.3, 'gpu-substrate': 0.6, 'gpu-die': 0.6,
  'thermal-paste': 1.05, 'liquid-metal': 1.05, 'thermal-pad': 1.05, coldplate: 1.5,
  'vapor-chamber': 1.5, heatpipe: 1.9, fins: 2.3, shroud: 3.0, fan: 3.4, 'blower-fan': 3.4,
  midplate: 1.25, 'x-bracket': -0.9,
};

export const LAYERS = {
  cooler: ['shroud', 'fan', 'blower-fan', 'fins', 'heatpipe', 'coldplate', 'vapor-chamber', 'midplate'],
  tim: ['thermal-paste', 'liquid-metal', 'thermal-pad'],
  backplate: ['backplate'],
  shroud: ['shroud', 'fan', 'blower-fan'],
  interior: ['shroud', 'fan', 'blower-fan', 'fins', 'midplate'],
};

const VRAM_LABEL = {
  DDR: ['DDR SDRAM', '32Mb  -5'], GDDR3: ['GDDR3', '512Mb 1.0ns'], GDDR5: ['GDDR5', '8Gb  8Gbps'],
  GDDR5X: ['GDDR5X', '8Gb  10Gbps'], GDDR6: ['GDDR6', '16Gb 14Gbps'], GDDR6X: ['GDDR6X', '8Gb  19Gbps PAM4'],
  GDDR7: ['GDDR7', '16Gb 28Gbps PAM3'],
};

export function buildBoard(cfg, lib) {
  const R = rng(cfg.id.length * 31 + 7);
  const root = new THREE.Group();
  const groups = new Map();
  const matCache = new Map();
  const fans = [], capTops = [], residues = [];
  const layout = []; // contornos de serigrafia

  const M = (key, comp, variant = '', extra) => {
    const k = key + '|' + comp + '|' + variant;
    if (!matCache.has(k)) matCache.set(k, lib.get(key, comp, extra || {}));
    return matCache.get(k);
  };
  const G = comp => {
    if (!groups.has(comp)) { const g = new THREE.Group(); g.userData.comp = comp; root.add(g); groups.set(comp, g); }
    return groups.get(comp);
  };
  const add = (comp, obj, ez) => {
    obj.userData.z0 = obj.position.z;
    obj.userData.ez = ez ?? EZ[comp] ?? 0;
    G(comp).add(obj);
    return obj;
  };
  const mesh = (geo, mat, x = 0, y = 0, z = 0) => {
    const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z);
    m.castShadow = true; m.receiveShadow = true; return m;
  };
  const box = (w, h, d, mat, x, y, z) => mesh(new THREE.BoxGeometry(w, h, d), mat, x, y, z);
  const cylZ = (r, len, mat, x, y, z, seg = 24) => {
    const m = mesh(new THREE.CylinderGeometry(r, r, len, seg), mat, x, y, z);
    m.rotation.x = Math.PI / 2; return m;
  };
  const instanced = (geo, mat, list) => {
    const im = new THREE.InstancedMesh(geo, mat, list.length);
    const o = new THREE.Object3D();
    list.forEach((p, i) => {
      o.position.set(p[0], p[1], p[2]); o.rotation.set(p[3] || 0, p[4] || 0, p[5] || 0);
      o.scale.set(p[6] || 1, p[7] || 1, p[8] || 1); o.updateMatrix(); im.setMatrixAt(i, o.matrix);
    });
    im.castShadow = true; im.receiveShadow = true; return im;
  };

  // ---------------- dimensões gerais ----------------
  const cool = cfg.cooler;
  const split = !!cfg.pcb.split;
  const pS = cfg.pcb.start ?? 0;          // início do PCB principal
  const pL = cfg.pcb.len, pE = pS + pL;   // fim do PCB principal
  const y0 = split ? 1.0 : 0;             // base do PCB principal
  const H = cfg.pcb.h;
  const L = Math.max(cool.len, pE);       // comprimento total
  const zTop = cool.slots * 2 - 0.5;      // topo do cooler
  const D = cfg.die;                      // lado do substrato
  const notchX = cfg.pcb.notch ? pE - 2.4 : pE;

  // posição da GPU
  const gx = split ? pS + pL / 2 : pS + Math.max(6.2, Math.min(pL * 0.45, 9.6));
  const gy = y0 + H * 0.52;

  // ---------------- GPU: esferas BGA, substrato, die ----------------
  const zBall0 = ZF, zSub0 = ZF + 0.06, zDie0 = zSub0 + 0.12, zDieTop = zDie0 + 0.08;
  {
    const n = 22, pitch = (D - 0.3) / (n - 1), list = [];
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const ring = Math.max(Math.abs(i - (n - 1) / 2), Math.abs(j - (n - 1) / 2));
      if (ring < 3) continue; // centro sem esferas (comum em BGAs grandes)
      list.push([gx - (D - 0.3) / 2 + i * pitch, gy - (D - 0.3) / 2 + j * pitch, zBall0 + 0.03]);
    }
    add('bga', instanced(new THREE.SphereGeometry(0.045, 6, 4), M('solder', 'bga'), list));
    const sub = box(D, D, 0.12, M('substrate', 'gpu-substrate'), gx, gy, zSub0 + 0.06);
    add('gpu-substrate', sub);
    const dsz = D * 0.55;
    const sil = M('silicon', 'gpu-die');
    const dieTop = cfg.gpu ? M('silicon', 'gpu-die', 'top', {
      map: chipTexture([cfg.gpuMark || cfg.gpu, 'TAIWAN', '2104A1'], { bg: '#252a3c', fg: 'rgba(205,215,235,0.32)', dot: false }),
      color: new THREE.Color('#ffffff'),
    }) : sil;
    const dieMats = [sil, sil, sil, sil, dieTop, sil];
    // resina de preenchimento (underfill) aparecendo na borda do die
    add('gpu-die', box(dsz + 0.12, dsz * 0.92 + 0.12, 0.03, M('epoxy', 'gpu-die', 'uf', { color: new THREE.Color('#1a1712') }), gx, gy, zDie0 + 0.015));
    add('gpu-die', box(dsz, dsz * (cfg.id.includes('2080ti') ? 1.0 : 0.92), 0.08, dieMats, gx, gy, zDie0 + 0.04));
    // capacitores minúsculos sobre o substrato, ao redor do die
    const sm = [];
    for (let k = 0; k < 28; k++) {
      const side = k % 4, t = (Math.floor(k / 4) / 6 - 0.5) * dsz * 1.2;
      const off = dsz / 2 + (D - dsz) / 4;
      const p = [[gx + t, gy + off], [gx + t, gy - off], [gx + off, gy + t], [gx - off, gy + t]][side];
      sm.push([p[0], p[1], zDie0 + 0.03, 0, 0, side > 1 ? Math.PI / 2 : 0]);
    }
    add('mlcc', instanced(new THREE.BoxGeometry(0.16, 0.08, 0.06), M('ceramic', 'mlcc'), sm), EZ['gpu-substrate']);
    layout.push({ x: gx - D / 2 - pS, y: gy - D / 2 - y0, w: D, h: D, label: 'U1' });
  }

  // ---------------- memória (VRAM) ----------------
  const vr = cfg.vram;
  const tsop = vr.pkg === 'tsop';
  const cw = tsop ? 1.0 : 1.2, ch = tsop ? 2.2 : 1.4; // tamanho em coluna (rotacionado em linhas)
  const ringPlaced = [];
  {
    const m = tsop ? 0.6 : 0.45, pitch = Math.max(cw, ch) + 0.25;
    const colOff = D / 2 + m + cw / 2, rowOff = D / 2 + m + cw / 2;
    if (vr.pattern) {
      // posições definidas no models.json: [lado, deslocamento em "passos"]
      for (const [sd, k] of vr.pattern) {
        ringPlaced.push(sd === 'L' ? { x: gx - colOff, y: gy + k * pitch, w: cw, h: ch }
          : sd === 'R' ? { x: gx + colOff, y: gy + k * pitch, w: cw, h: ch }
          : sd === 'T' ? { x: gx + k * pitch, y: gy + rowOff, w: ch, h: cw }
          : { x: gx + k * pitch, y: gy - rowOff, w: ch, h: cw });
      }
    } else {
    const order = [0, 1, -1, 2, -2];
    const cands = [];
    for (const k of order) {
      const ks = k === 0 ? [0] : [k];
      for (const kk of ks) {
        cands.push({ x: gx - colOff, y: gy + kk * pitch, w: cw, h: ch });
        cands.push({ x: gx + colOff, y: gy + kk * pitch, w: cw, h: ch });
        cands.push({ x: gx + kk * pitch, y: gy + rowOff, w: ch, h: cw });
        cands.push({ x: gx + kk * pitch, y: gy - rowOff, w: ch, h: cw });
      }
    }
    // ordem simétrica: lados com k=0, depois pares ±1 em cada lado, depois ±2
    const ordered = [];
    const pick = (k, side) => cands.find(c => {
      const kk = side < 2 ? Math.round((c.y - gy) / pitch) : Math.round((c.x - gx) / pitch);
      const sideOf = Math.abs(c.x - (gx - colOff)) < 1e-6 ? 0 : Math.abs(c.x - (gx + colOff)) < 1e-6 ? 1 : Math.abs(c.y - (gy + rowOff)) < 1e-6 ? 2 : 3;
      return sideOf === side && kk === k;
    });
    [0].forEach(k => [0, 1, 2, 3].forEach(s => ordered.push(pick(k, s))));
    [1, 2].forEach(a => [0, 1, 2, 3].forEach(s => { ordered.push(pick(a, s)); ordered.push(pick(-a, s)); }));
    const xmin = pS + 0.3, xmax = notchX - 0.3, ymin = y0 + 0.5, ymax = y0 + H - 0.5;
    const overlap = (a, b) => Math.abs(a.x - b.x) < (a.w + b.w) / 2 + 0.1 && Math.abs(a.y - b.y) < (a.h + b.h) / 2 + 0.1;
    const want = vr.slots || vr.n;
    for (const c of ordered) {
      if (!c || ringPlaced.length >= want) continue;
      if (c.x - c.w / 2 < xmin || c.x + c.w / 2 > xmax || c.y - c.h / 2 < ymin || c.y + c.h / 2 > ymax) continue;
      if (ringPlaced.some(p => overlap(p, c))) continue;
      ringPlaced.push(c);
    }
    }
  }
  const lbl = VRAM_LABEL[vr.type] || ['DRAM', ''];
  const vramTex = chipTexture([lbl[0], lbl[1], 'FBGA-180', '2104 ' + (tsop ? 'TSOP' : 'K4Z')], { w: 256, h: 220, fg: 'rgba(200,200,190,0.55)' });
  const vMats = side => { const s = M('epoxy', 'vram', side); const t = M('epoxy', 'vram', 'top' + side, { map: vramTex }); return [s, s, s, s, side === 'b' ? s : t, side === 'b' ? t : s]; };
  const emptySlot = vr.slots && vr.slots > vr.n ? ringPlaced.length - 1 : -1;
  const chipZc = ZF + 0.07;
  ringPlaced.forEach((c, i) => {
    layout.push({ x: c.x - c.w / 2 - pS, y: c.y - c.h / 2 - y0, w: c.w, h: c.h });
    if (i === emptySlot) {
      // posição vazia: só os pads de solda no PCB
      const list = [];
      for (let a = 0; a < 6; a++) for (let b = 0; b < 8; b++) list.push([c.x - c.w / 2 + 0.2 + a * (c.w - 0.4) / 5, c.y - c.h / 2 + 0.2 + b * (c.h - 0.4) / 7, ZF + 0.005]);
      add('bga', instanced(new THREE.CylinderGeometry(0.035, 0.035, 0.01, 6).rotateX(Math.PI / 2), M('solder', 'bga'), list), 0);
      return;
    }
    const chip = box(c.w, c.h, 0.12, vMats('f'), c.x, c.y, chipZc);
    if (c.w > c.h) chip.rotation.z = 0; // marcação acompanha a orientação
    add('vram', chip);
    if (tsop) {
      // perninhas (TSOP)
      const legs = [];
      for (let k = 0; k < 18; k++) {
        const yy = c.y - c.h / 2 + 0.12 + k * (c.h - 0.24) / 17;
        legs.push([c.x - c.w / 2 - 0.07, yy, ZF + 0.02], [c.x + c.w / 2 + 0.07, yy, ZF + 0.02]);
      }
      add('vram', instanced(new THREE.BoxGeometry(0.16, 0.05, 0.03), M('solder', 'vram', 'legs'), legs));
    }
    // pad térmico sobre a memória
    if (cool.type !== 'fansink') add('thermal-pad', box(c.w * 0.95, c.h * 0.95, 0.15, M('pad', 'thermal-pad'), c.x, c.y, chipZc + 0.06 + 0.075));
  });
  // memória no verso do PCB (RTX 3090)
  if (vr.back) {
    ringPlaced.slice(0, vr.back).forEach(c => {
      add('vram', box(c.w, c.h, 0.12, vMats('b'), c.x, c.y, ZB - 0.06));
      if (cfg.backplate) add('thermal-pad', box(c.w * 0.95, c.h * 0.95, 0.12, M('pad', 'thermal-pad'), c.x, c.y, ZB - 0.18), -0.7);
    });
  }
  const ringBox = ringPlaced.reduce((b, c) => ({
    x0: Math.min(b.x0, c.x - c.w / 2), x1: Math.max(b.x1, c.x + c.w / 2),
    y0: Math.min(b.y0, c.y - c.h / 2), y1: Math.max(b.y1, c.y + c.h / 2),
  }), { x0: gx - D / 2, x1: gx + D / 2, y0: gy - D / 2, y1: gy + D / 2 });

  // ---------------- conectores de energia (posição primeiro, para o VRM desviar) ----------------
  const powerSpecs = {
    molex: { w: 2.1, rows: 1, cols: 4, mat: 'nylonWhite' }, '6pin': { w: 1.5, rows: 2, cols: 3 },
    '8pin': { w: 2.0, rows: 2, cols: 4 }, '12pin': { w: 1.9, rows: 2, cols: 6, small: true },
    '12vhpwr': { w: 1.9, rows: 2, cols: 6, small: true, sense: true }, '12v2x6': { w: 1.9, rows: 2, cols: 6, small: true, sense: true },
  };
  const powerXs = [];
  const powerPts = [];   // pontos de entrada de energia (para a animação de fluxo)
  const hpCurves = [];   // curvas dos heatpipes (para a animação de fluxo)
  {
    const pos = cfg.powerPos || 'top';
    let x = pos === 'end' ? cool.len - 1.6 : pos === 'top-center' ? Math.min(notchX - 1.4, pS + pL * 0.72) : notchX - 1.3;
    for (const p of [...(cfg.power || [])].reverse()) {
      const s = powerSpecs[p];
      const cx = x - s.w / 2;
      powerXs.push([cx - s.w / 2 - 0.2, cx + s.w / 2 + 0.2]);
      const zc = ZF + 0.55, hz = 1.0;
      const top = y0 + H + (pos === 'end' ? -0.6 : 0.05);
      const g = new THREE.Group();
      g.add(box(s.w, 0.95, hz, M(s.mat || 'nylon', 'power-connector'), cx, top - 0.475, zc));
      const pins = [], holes = [];
      const pw = s.small ? 0.3 : 0.42;
      for (let r = 0; r < s.rows; r++) for (let k = 0; k < s.cols; k++) {
        const px = cx - s.w / 2 + (k + 0.5) * s.w / s.cols, pz = zc + (r - (s.rows - 1) / 2) * (hz / (s.rows + 0.3));
        holes.push([px, top + 0.002, pz]); pins.push([px, top - 0.08, pz]);
      }
      g.add(instanced(new THREE.BoxGeometry(pw, 0.02, pw), M('plasticBlack', 'power-connector'), holes));
      g.add(instanced(new THREE.BoxGeometry(pw * 0.45, 0.1, pw * 0.45), M('solder', 'power-connector', 'pin'), pins));
      if (s.sense) g.add(box(s.w * 0.5, 0.2, 0.3, M('nylon', 'power-connector'), cx, top + 0.1, zc + hz / 2 - 0.15));
      // trava (clip)
      g.add(box(0.5, 0.25, 0.12, M(s.mat || 'nylon', 'power-connector'), cx, top - 0.2, zc + hz / 2 + 0.06));
      if (pos === 'end') {
        // fios até o PCB (GTX 1060 FE)
        for (let k = 0; k < 3; k++) {
          const wire = cylZ(0.06, 1, M('plasticBlack', 'power-connector', 'w'), 0, 0, 0, 6);
          const a = new THREE.Vector3(cx, top - 0.9, zc), b = new THREE.Vector3(pE - 0.4, y0 + H - 0.6 - k * 0.2, ZF + 0.1);
          wire.position.copy(a).add(b).multiplyScalar(0.5);
          wire.scale.y = a.distanceTo(b); wire.lookAt(b); wire.rotateX(Math.PI / 2);
          g.add(wire);
        }
      }
      g.position.z = 0; add('power-connector', g);
      powerPts.push(new THREE.Vector3(cx, top - 0.5, ZF + 0.35));
      if (pos !== 'end') layout.push({ x: cx - s.w / 2 - pS, y: H - 1.0, w: s.w, h: 0.95, label: 'J' + (powerXs.length) });
      x -= s.w + 0.35;
    }
  }
  const nearPower = (xa, xb) => powerXs.some(([a, b]) => xb > a && xa < b);

  // ---------------- VRM: MOSFETs, indutores e capacitores ----------------
  const phasesWanted = cfg.vrm;
  const phases = [];
  {
    const bandY0 = y0 + 1.6, bandY1 = y0 + H - 1.7, pitch = 1.0;
    const perCol = Math.max(1, Math.floor((bandY1 - bandY0) / pitch) + 1);
    const colW = 1.6;
    const regions = [];
    const rx0 = ringBox.x1 + 0.45, rx1 = notchX - 0.3;
    if (rx1 - rx0 >= colW) regions.push([rx0, rx1, 1]);
    const lx0 = pS + (split ? 0.4 : 2.3), lx1 = ringBox.x0 - 0.45;
    if (lx1 - lx0 >= colW) regions.push([lx0, lx1, -1]);
    for (const [a, b, dir] of regions) {
      const cols = Math.floor((b - a) / colW);
      for (let ci = 0; ci < cols && phases.length < phasesWanted; ci++) {
        const cx = dir > 0 ? a + ci * colW : b - (ci + 1) * colW;
        for (let ri = 0; ri < perCol && phases.length < phasesWanted; ri++) {
          const cy = bandY0 + ri * pitch;
          if (cy > bandY1 + 0.01) break;
          phases.push([cx, cy]);
        }
      }
    }
    const fetTop = chipTexture(['PWR', 'STAGE', '70A'], { w: 128, h: 128 });
    const fetMats = [M('epoxy', 'vrm-mosfet'), M('epoxy', 'vrm-mosfet'), M('epoxy', 'vrm-mosfet'), M('epoxy', 'vrm-mosfet'), M('epoxy', 'vrm-mosfet', 't', { map: fetTop }), M('epoxy', 'vrm-mosfet')];
    const chokeTop = M('ferrite', 'choke', 't', { map: chipTexture(['R22'], { w: 128, h: 128, bg: '#3a3c3f', fg: 'rgba(230,230,230,0.7)', dot: false }), color: new THREE.Color('#ffffff') });
    const fe = M('ferrite', 'choke');
    const chokeMats = [fe, fe, fe, fe, chokeTop, fe];
    for (const [cx, cy] of phases) {
      add('vrm-mosfet', box(0.5, 0.6, 0.1, fetMats, cx + 0.3, cy, ZF + 0.05));
      add('choke', box(0.78, 0.78, 0.55, chokeMats, cx + 1.05, cy, ZF + 0.275));
      // terminais de cobre estanhado dos indutores
      add('choke', box(0.2, 0.7, 0.05, M('copper', 'choke'), cx + 0.62, cy, ZF + 0.025));
      if (cool.type !== 'fansink') add('thermal-pad', box(0.55, 0.62, 0.15, M('pad', 'thermal-pad'), cx + 0.3, cy, ZF + 0.1 + 0.075));
      layout.push({ x: cx + 0.05 - pS, y: cy - 0.4 - y0, w: 1.45, h: 0.8, prefix: 'Q' });
    }
    // capacitores em fileiras abaixo e acima do VRM
    const capXs = [];
    const usedRegions = regions.length ? regions : [[ringBox.x1 + 0.4, notchX - 0.3, 1]];
    const elec = cfg.caps === 'electrolytic', mixed = cfg.caps === 'mixed';
    const capPitch = elec ? 1.0 : 0.75;
    for (const [a, b] of usedRegions) for (let x = a + 0.4; x < b - 0.3; x += capPitch) capXs.push(x);
    let ci = 0;
    const maxCaps = Math.min(capXs.length * 2, Math.max(6, phases.length * 2));
    for (const row of [y0 + 0.85, y0 + H - 0.85]) for (const x of capXs) {
      if (ci >= maxCaps) break;
      if (row > y0 + H / 2 && nearPower(x - 0.5, x + 0.5)) continue;
      const isElec = elec || (mixed && ci % 3 === 0);
      if (isElec) {
        const r = 0.38, hgt = 1.05;
        const body = cylZ(r, hgt, M('capSleeve', 'cap-electrolytic'), x, row, ZF + hgt / 2);
        add('cap-electrolytic', body);
        const top = mesh(new THREE.SphereGeometry(r * 0.98, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2), M('aluminum', 'cap-electrolytic'), x, row, ZF + hgt - 0.01);
        top.rotation.x = Math.PI / 2; top.scale.set(1, 0.08, 1);
        add('cap-electrolytic', top); capTops.push(top);
        // marca em K no topo (respiro de segurança)
        const k1 = box(r * 1.3, 0.03, 0.02, M('plasticGrey', 'cap-electrolytic'), x, row, ZF + hgt + 0.02); add('cap-electrolytic', k1); capTops.push(k1);
        const res = mesh(new THREE.CylinderGeometry(r * 1.6, r * 1.8, 0.02, 20).rotateX(Math.PI / 2), M('residue', 'cap-electrolytic'), x, row, ZF + 0.012);
        res.visible = false; add('cap-electrolytic', res); residues.push(res);
        layout.push({ x: x - r - pS, y: row - r - y0, w: 2 * r, h: 2 * r, prefix: 'C' });
      } else {
        const r = 0.3, hgt = 0.6;
        add('cap-polymer', cylZ(r, hgt, M('capPolymer', 'cap-polymer'), x, row, ZF + hgt / 2));
        add('cap-polymer', cylZ(r * 0.98, 0.02, M('plasticBlack', 'cap-polymer', 'base'), x, row, ZF + 0.01));
        layout.push({ x: x - r - pS, y: row - r - y0, w: 2 * r, h: 2 * r, prefix: 'C' });
      }
      ci++;
    }
  }

  // ---------------- capacitores cerâmicos (MLCC) espalhados ----------------
  {
    const list = [];
    for (let k = 0; k < 140; k++) {
      let x, y;
      if (k < 60) { // ao redor do substrato
        const ang = R() * Math.PI * 2, rad = D / 2 + 0.12 + R() * 0.25;
        x = gx + Math.cos(ang) * rad * 1.05; y = gy + Math.sin(ang) * rad * 1.05;
        x = Math.max(gx - D / 2 - 0.35, Math.min(gx + D / 2 + 0.35, x)); y = Math.max(gy - D / 2 - 0.35, Math.min(gy + D / 2 + 0.35, y));
        if (Math.abs(x - gx) < D / 2 + 0.05 && Math.abs(y - gy) < D / 2 + 0.05) continue;
      } else { x = pS + 0.6 + R() * (notchX - pS - 1.2); y = y0 + 0.5 + R() * (H - 1); }
      if (ringPlaced.some(c => Math.abs(c.x - x) < c.w / 2 + 0.15 && Math.abs(c.y - y) < c.h / 2 + 0.15)) continue;
      if (phases.some(([cx, cy]) => x > cx - 0.1 && x < cx + 1.6 && Math.abs(y - cy) < 0.5)) continue;
      list.push([x, y, ZF + 0.04, 0, 0, R() > 0.5 ? Math.PI / 2 : 0]);
    }
    add('mlcc', instanced(new THREE.BoxGeometry(0.17, 0.09, 0.07), M('ceramic', 'mlcc'), list));
  }

  // ---------------- BIOS ----------------
  {
    const bx = split ? pS + 0.9 : pS + 2.9, by = y0 + H - 1.3;
    const tex = chipTexture(['25Q80', 'SPI FLASH'], { w: 128, h: 128 });
    const e = M('epoxy', 'bios'), t = M('epoxy', 'bios', 't', { map: tex });
    add('bios', box(0.5, 0.5, 0.15, [e, e, e, e, t, e], bx, by, ZF + 0.075));
    const legs = [];
    for (let k = 0; k < 4; k++) legs.push([bx - 0.32, by - 0.19 + k * 0.127, ZF + 0.02], [bx + 0.32, by - 0.19 + k * 0.127, ZF + 0.02]);
    add('bios', instanced(new THREE.BoxGeometry(0.16, 0.05, 0.03), M('solder', 'bios'), legs));
    layout.push({ x: bx - 0.25 - pS, y: by - 0.25 - y0, w: 0.5, h: 0.5, label: 'U5' });
  }

  // ---------------- detalhes extras do PCB (modelo detalhado) ----------------
  if (cfg.detail) {
    const busy = [
      ...ringPlaced.map(c => [c.x - c.w / 2, c.x + c.w / 2, c.y - c.h / 2, c.y + c.h / 2]),
      ...phases.map(([cx, cy]) => [cx, cx + 1.5, cy - 0.45, cy + 0.45]),
      [gx - D / 2 - 0.4, gx + D / 2 + 0.4, gy - D / 2 - 0.4, gy + D / 2 + 0.4],
      [pS, pS + 1.6, y0, y0 + H], ...powerXs.map(([a, b]) => [a, b, y0 + H - 1.1, y0 + H]),
    ];
    const free = (x, y, m = 0.12) => x > pS + 0.3 && x < pE - 0.3 && y > y0 + 0.3 && y < y0 + H - 0.3 && !busy.some(([a, b, c, d]) => x > a - m && x < b + m && y > c - m && y < d + m);
    const chipAt = (comp, w, h, lines, x, y, legs = 0) => {
      const tex = chipTexture(lines, { w: 128, h: 128 });
      const e = M('epoxy', comp, 'x' + lines[0]), t = M('epoxy', comp, 't' + lines[0], { map: tex });
      add(comp, box(w, h, 0.09, [e, e, e, e, t, e], x, y, ZF + 0.045));
      if (legs) {
        const l = [];
        for (let k = 0; k < legs; k++) { const yy = y - h / 2 + 0.08 + k * (h - 0.16) / Math.max(1, legs - 1); l.push([x - w / 2 - 0.05, yy, ZF + 0.015], [x + w / 2 + 0.05, yy, ZF + 0.015]); }
        add(comp, instanced(new THREE.BoxGeometry(0.1, 0.04, 0.02), M('solder', comp, 'legs'), l));
      }
      busy.push([x - w / 2 - 0.1, x + w / 2 + 0.1, y - h / 2 - 0.1, y + h / 2 + 0.1]);
    };
    // controlador PWM do VRM, monitores de corrente e cristal de clock
    chipAt('vrm-mosfet', 0.6, 0.6, ['PWM', 'CTRL', '8PH'], gx - D / 2 - 1.0, y0 + 1.0);
    for (const [a] of powerXs) chipAt('power-connector', 0.35, 0.3, ['INA'], a + 1.2, y0 + H - 1.55, 3);
    add('mlcc', box(0.55, 0.32, 0.13, M('steel', 'mlcc', 'xtal'), gx - D / 2 - 0.65, gy + D / 2 + 0.75, ZF + 0.065));
    // conector da ventoinha (4 pinos, branco)
    add('fan', box(0.95, 0.4, 0.5, M('nylonWhite', 'fan', 'hdr'), pS + 2.4, y0 + 0.55, ZF + 0.25));
    // resistores e capacitores SMD (centenas)
    const res = [], caps = [];
    for (let k = 0; k < 1400 && res.length + caps.length < 380; k++) {
      const x = pS + 0.4 + R() * (pE - pS - 0.8), y = y0 + 0.4 + R() * (H - 0.8);
      if (!free(x, y)) continue;
      (R() > 0.45 ? res : caps).push([x, y, ZF + 0.025, 0, 0, R() > 0.5 ? Math.PI / 2 : 0]);
    }
    add('mlcc', instanced(new THREE.BoxGeometry(0.12, 0.06, 0.035), M('epoxy', 'mlcc', 'r', { color: new THREE.Color('#121212') }), res));
    add('mlcc', instanced(new THREE.BoxGeometry(0.12, 0.06, 0.05), M('ceramic', 'mlcc', 'd', { color: new THREE.Color('#7a6446') }), caps));
    // marcas de alinhamento (fiduciais)
    for (const [fx, fy] of [[pS + 0.5, y0 + H - 0.5], [pE - 0.5, y0 + 0.5], [pE - 0.5, y0 + H - 0.5]])
      add('pcb', mesh(new THREE.CircleGeometry(0.1, 16), M('copper', 'pcb', 'fid'), fx, fy, ZF + 0.003));
  }

  // ---------------- furos de fixação do cooler (anéis estanhados) ----------------
  {
    const off = D / 2 + 1.25;
    for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const x = gx + sx * off * 0.92, y = gy + sy * off * 0.92;
      add('pcb', mesh(new THREE.RingGeometry(0.17, 0.36, 24), M('solder', 'pcb', 'ring'), x, y, ZF + 0.004));
      add('pcb', mesh(new THREE.CircleGeometry(0.17, 20), M('plasticBlack', 'pcb', 'hole'), x, y, ZF + 0.003));
    }
  }

  // ---------------- PCB principal (com textura) ----------------
  {
    const tex = pcbTextures(pL, H, cfg.pcb.color, layout, cfg.id.length);
    const shape = new THREE.Shape();
    shape.moveTo(pS, y0); shape.lineTo(pE, y0);
    if (cfg.pcb.notch) { shape.lineTo(pE, y0 + H * 0.28); shape.lineTo(pE - 2.2, y0 + H * 0.5); shape.lineTo(pE, y0 + H * 0.72); }
    shape.lineTo(pE, y0 + H); shape.lineTo(pS, y0 + H); shape.lineTo(pS, y0);
    const geo = new THREE.ExtrudeGeometry(shape, { depth: T, bevelEnabled: false });
    geo.translate(0, 0, -T / 2);
    // UV das faces: normaliza para 0..1 sobre o retângulo do PCB
    const uv = geo.attributes.uv, pos = geo.attributes.position;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (pos.getX(i) - pS) / pL, (pos.getY(i) - y0) / H);
    const face = M('pcb', 'pcb', 'face', { map: tex.map, bumpMap: tex.bump, bumpScale: 0.6 });
    const edge = M('pcbEdge', 'pcb');
    const m = mesh(geo, [face, edge]);
    add('pcb', m);
  }
  // sub-placas da Blackwell (PCIe e saídas de vídeo) e cabo flexível
  if (split) {
    const sub = (x0, x1, ya, yb) => add('pcb', box(x1 - x0, yb - ya, T, M('pcbEdge', 'pcb', 'sub', { color: new THREE.Color('#1a1e1c') }), (x0 + x1) / 2, (ya + yb) / 2, 0));
    sub(3.8, 13.5, 0, 0.9);
    sub(0.15, 2.3, 1.0, 1.0 + H);
    add('pcb', box(pS - 2.3, 1.2, 0.03, M('plasticBlack', 'pcb', 'flex'), (2.3 + pS) / 2, y0 + H * 0.5, ZF + 0.05));
    add('pcb', box(0.6, 0.12, 0.03, M('plasticBlack', 'pcb', 'flex'), 9.5, 0.95, ZF + 0.05));
  }

  // ---------------- contatos dourados ----------------
  {
    const agp = cfg.bus === 'agp';
    const x0 = 4.2, len = agp ? 7.3 : 8.9, notchAt = agp ? 2.0 : 1.15, notchW = 0.2;
    const tabY0 = -0.85;
    const tabMat = M('pcbEdge', 'gold-fingers', '', { color: new THREE.Color(cfg.pcb.color === 'green' ? '#1d5c35' : '#151917') });
    add('gold-fingers', box(notchAt, -tabY0, T, tabMat, x0 + notchAt / 2, tabY0 / 2, 0));
    add('gold-fingers', box(len - notchAt - notchW, -tabY0, T, tabMat, x0 + notchAt + notchW + (len - notchAt - notchW) / 2, tabY0 / 2, 0));
    // faixa entre o PCB e os contatos (quando o PCB é curto ou dividido)
    const list = [];
    const seg1 = Math.round(notchAt / 0.1) - 1;
    const seg2full = Math.round((len - notchAt - notchW) / 0.1) - 1;
    const seg2 = cfg.bus === 'pcie8' ? Math.round(seg2full * 0.54) : seg2full;
    for (let k = 0; k < seg1; k++) { const x = x0 + 0.1 + k * 0.1; list.push([x, -0.45, ZF + 0.004], [x, -0.45, ZB - 0.004]); }
    for (let k = 0; k < seg2; k++) { const x = x0 + notchAt + notchW + 0.1 + k * 0.1; list.push([x, -0.45, ZF + 0.004], [x, -0.45, ZB - 0.004]); }
    add('gold-fingers', instanced(new THREE.BoxGeometry(0.07, 0.68, 0.008), M('gold', 'gold-fingers'), list));
  }

  // ---------------- conector SLI / NVLink ----------------
  if (cfg.sli && cfg.sli !== 'none') {
    const tabs = cfg.sli === 'sli2' ? [3.2, 6.4] : [3.6];
    const w = cfg.sli === 'nvlink' ? 3.4 : 2.3;
    for (const tx of tabs) {
      const x = pS + tx;
      add('sli', box(w, 0.6, T, M('pcbEdge', 'sli', '', { color: new THREE.Color('#151917') }), x + w / 2, y0 + H + 0.3, 0));
      const pads = [];
      const n = Math.round(w / 0.1) - 2;
      for (let k = 0; k < n; k++) pads.push([x + 0.15 + k * 0.1, y0 + H + 0.3, ZF + 0.004], [x + 0.15 + k * 0.1, y0 + H + 0.3, ZB - 0.004]);
      add('sli', instanced(new THREE.BoxGeometry(0.06, 0.45, 0.008), M('gold', 'sli'), pads));
    }
  }

  // ---------------- saídas de vídeo ----------------
  {
    const specs = {
      vga: { w: 3.1, h: 1.25, inner: 'nylonBlue' }, dvi: { w: 3.9, h: 1.15, inner: 'nylonWhite' },
      hdmi: { w: 1.5, h: 0.6, inner: 'nylon' }, dp: { w: 1.65, h: 0.7, inner: 'nylon' },
      usbc: { w: 0.9, h: 0.35, inner: 'nylon' }, svideo: { w: 1.0, h: 1.0, round: true, inner: 'nylon' },
    };
    let y = y0 + 0.5, zRow = ZF + 0.05, rowH = 0;
    const depth = 1.4, xFront = -0.74; // a face do conector passa um pouco do bracket
    const openings = []; // recortes no bracket
    // geometria extrudada ao longo de x a partir de um contorno no plano (y, z)
    const toX = new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0));
    const portShape = (type, w, h, k = 1) => {
      const W = w * k, Hh = h * k, c = Hh * 0.38, sh = new THREE.Shape();
      if (type === 'dp') { // DisplayPort: um canto chanfrado
        sh.moveTo(-W / 2 + c, -Hh / 2); sh.lineTo(W / 2, -Hh / 2); sh.lineTo(W / 2, Hh / 2); sh.lineTo(-W / 2, Hh / 2); sh.lineTo(-W / 2, -Hh / 2 + c);
      } else if (type === 'hdmi') { // HDMI: dois cantos chanfrados
        sh.moveTo(-W / 2 + c, -Hh / 2); sh.lineTo(W / 2 - c, -Hh / 2); sh.lineTo(W / 2, -Hh / 2 + c); sh.lineTo(W / 2, Hh / 2); sh.lineTo(-W / 2, Hh / 2); sh.lineTo(-W / 2, -Hh / 2 + c);
      } else if (type === 'usbc') { // USB-C: cantos arredondados
        const r = Hh / 2; sh.moveTo(-W / 2 + r, -r); sh.lineTo(W / 2 - r, -r); sh.absarc(W / 2 - r, 0, r, -Math.PI / 2, Math.PI / 2, false); sh.lineTo(-W / 2 + r, r); sh.absarc(-W / 2 + r, 0, r, Math.PI / 2, Math.PI * 1.5, false);
      } else { sh.moveTo(-W / 2, -Hh / 2); sh.lineTo(W / 2, -Hh / 2); sh.lineTo(W / 2, Hh / 2); sh.lineTo(-W / 2, Hh / 2); }
      sh.closePath(); return sh;
    };
    const extrudeX = (shape, d) => new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: false, curveSegments: 10 }).applyMatrix4(toX);
    for (const o of cfg.outputs) {
      const s = specs[o];
      if (y + s.w > y0 + H - 0.2) { y = y0 + 0.5; zRow += rowH + 0.45; rowH = 0; }
      const cy = y + s.w / 2, cz = zRow + s.h / 2;
      if (s.round) {
        const c = mesh(new THREE.CylinderGeometry(s.w / 2, s.w / 2, depth, 20), M('nylon', 'display-io'), xFront + depth / 2, cy, cz);
        c.rotation.z = Math.PI / 2; add('display-io', c);
      } else {
        // carcaça metálica oca + "língua" de plástico com os contatos
        const shell = portShape(o, s.w, s.h);
        const hole = portShape(o, s.w, s.h, 0.86); shell.holes.push(new THREE.Path(hole.getPoints().reverse()));
        add('display-io', mesh(extrudeX(shell, depth), M('steel', 'display-io'), xFront, cy, cz));
        add('display-io', mesh(extrudeX(portShape(o, s.w, s.h, 0.86), 0.05), M('plasticBlack', 'display-io', 'back'), xFront + 0.35, cy, cz));
        const tongue = o === 'vga' || o === 'dvi' ? portShape('rect', s.w * 0.8, s.h * 0.6) : portShape('rect', s.w * 0.62, o === 'usbc' ? 0.08 : s.h * 0.26);
        add('display-io', mesh(extrudeX(tongue, depth - 0.2), M(s.inner, 'display-io'), xFront + 0.12, cy, cz));
        if (o === 'vga' || o === 'dvi') {
          // furinhos dos pinos
          const pins = [], n = o === 'dvi' ? 8 : 5;
          for (let r = 0; r < 3; r++) for (let k = 0; k < n; k++) pins.push([xFront + 0.1, cy - s.w * 0.32 + k * (s.w * 0.64 / (n - 1)), cz - s.h * 0.18 + r * s.h * 0.18]);
          add('display-io', instanced(new THREE.BoxGeometry(0.02, 0.08, 0.08), M('plasticBlack', 'display-io', 'pin'), pins));
        }
        // parafusinhos (VGA/DVI) ou nada
        if (o === 'vga' || o === 'dvi') for (const sgn of [-1, 1]) {
          const scr = mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.3, 6), M('steel', 'display-io', 'scr'), xFront - 0.05, cy + sgn * (s.w / 2 + 0.3), cz);
          scr.rotation.z = Math.PI / 2; add('display-io', scr);
        }
      }
      openings.push([cy - s.w / 2 - 0.08, cy + s.w / 2 + 0.08, cz - s.h / 2 - 0.08, cz + s.h / 2 + 0.08]);
      y += s.w + 0.3; rowH = Math.max(rowH, s.h);
    }
    // bracket metálico com furos de ventilação e recortes para os conectores
    const zMin = ZB - 0.45, zMax = Math.max(zTop, 1.6) + 0.15, bw = zMax - zMin;
    const norm = openings.map(([ya, yb, za, zb]) => [(zMax - zb) / bw, (zMax - za) / bw, (ya + 1) / 12, (yb + 1) / 12]);
    const plateMat = M('steel', 'bracket', 'plate', { alphaMap: ventAlpha(9, 14, norm), alphaTest: 0.5, side: THREE.DoubleSide });
    const plate = mesh(new THREE.PlaneGeometry(bw, 12.0), plateMat, -0.62, 5.0, (zMin + zMax) / 2);
    plate.rotation.y = Math.PI / 2; add('bracket', plate);
    add('bracket', box(0.04, 1.4, Math.min(bw, 1.8), M('steel', 'bracket'), -0.62, -1.7, zMin + 0.9));
    add('bracket', box(1.6, 0.04, bw, M('steel', 'bracket'), -1.4, 11.0, (zMin + zMax) / 2));
  }

  // ---------------- material térmico ----------------
  const zTim1 = zDieTop + 0.03;
  {
    const dsz = D * 0.55;
    if (cfg.tim === 'liquidmetal') {
      add('liquid-metal', box(dsz * 0.98, dsz * 0.9, 0.03, M('liquidMetal', 'liquid-metal'), gx, gy, zDieTop + 0.015));
      // vedação ao redor (espuma)
      add('liquid-metal', box(dsz + 0.4, 0.15, 0.08, M('plasticGrey', 'liquid-metal', 'gasket'), gx, gy + dsz / 2 + 0.2, zDieTop));
      add('liquid-metal', box(dsz + 0.4, 0.15, 0.08, M('plasticGrey', 'liquid-metal', 'gasket'), gx, gy - dsz / 2 - 0.2, zDieTop));
    } else {
      const geo = new THREE.CylinderGeometry(dsz * 0.48, dsz * 0.5, 0.03, 32).rotateX(Math.PI / 2);
      add('thermal-paste', mesh(geo, M('paste', 'thermal-paste'), gx, gy, zDieTop + 0.015));
    }
  }

  // ---------------- cooler ----------------
  const zFin0 = 0.85;
  const fanR = (cool.fan || 8.5) / 2;
  const nickel = ['flow', 'flow2', 'fe-dual'].includes(cool.type) || (cool.type === 'blower' && cool.metal);
  const cuKey = nickel ? 'copperNickel' : 'copper';

  let _capTex = null;
  const axialFan = (x, y, z, r, back = false, frame = false) => {
    const g = new THREE.Group();
    const bl = M('fanBlade', 'fan', 'ds', { side: THREE.DoubleSide });
    g.add(cylZ(r * 0.32, 0.55, bl, 0, 0, 0, 28));
    _capTex ||= fanCapTexture();
    const capFace = new THREE.MeshBasicMaterial({ map: _capTex });
    const cap = mesh(new THREE.CircleGeometry(r * 0.3, 32), capFace, 0, 0, 0.281); g.add(cap);
    const n = cool.blades || (r > 4.6 ? 11 : r > 3 ? 9 : 7);
    const bladeGeo = fanBladeGeometry(r * 0.3, r * 0.97, (Math.PI * 2 / n) * 0.95);
    for (let i = 0; i < n; i++) {
      const piv = new THREE.Group(); piv.rotation.z = (i / n) * Math.PI * 2;
      const b = mesh(bladeGeo, bl); b.rotation.x = 0.42; piv.add(b); g.add(piv);
    }
    // anel externo que une as pontas das pás (comum nas Founders Edition modernas)
    if (r > 3.5) g.add(mesh(new THREE.TorusGeometry(r * 0.985, 0.05, 6, 64), bl));
    if (frame) {
      const ring = mesh(new THREE.TorusGeometry(r + 0.05, 0.08, 8, 48), M('plasticBlack', 'fan', 'frame'), 0, 0, 0);
      g.add(ring);
      const sq = new THREE.Shape(); const s = r + 0.35;
      sq.moveTo(-s, -s); sq.lineTo(s, -s); sq.lineTo(s, s); sq.lineTo(-s, s); sq.lineTo(-s, -s);
      const hole = new THREE.Path(); hole.absarc(0, 0, r + 0.05, 0, Math.PI * 2, true); sq.holes.push(hole);
      g.add(mesh(new THREE.ExtrudeGeometry(sq, { depth: 0.6, bevelEnabled: false }).translate(0, 0, -0.3), M('plasticBlack', 'fan', 'frame')));
    }
    g.position.set(x, y, z);
    if (back) g.rotation.y = Math.PI;
    g.userData.spin = back ? -1 : 1;
    fans.push(g);
    add('fan', g, back ? -2.4 : undefined);
    if (cfg.detail && !back) {
      // estator: base do motor e 3 hastes presas à carenagem (não giram)
      const st = new THREE.Group();
      const dk = M('plasticBlack', 'fan', 'stator');
      st.add(cylZ(r * 0.34, 0.12, dk, 0, 0, -0.32, 32));
      for (let i = 0; i < 3; i++) {
        const piv = new THREE.Group(); piv.rotation.z = Math.PI / 2 + i * Math.PI * 2 / 3 + 0.3;
        piv.add(box(r * 0.7, 0.22, 0.1, dk, r * 0.34 + r * 0.33, 0, -0.32)); st.add(piv);
      }
      // cabo da ventoinha
      st.add(box(r * 0.65, 0.12, 0.06, M('plasticBlack', 'fan', 'cable'), -r * 0.66, -0.3, -0.36));
      st.position.set(x, y, z); add('fan', st);
    }
    return g;
  };

  const blowerFan = (x, y, z0, z1, r) => {
    const g = new THREE.Group();
    const bl = M('fanBlade', 'blower-fan');
    const hgt = z1 - z0;
    g.add(cylZ(r * 0.45, hgt * 0.9, bl, 0, 0, 0, 28));
    g.add(cylZ(r, 0.05, bl, 0, 0, -hgt / 2, 40));
    for (let i = 0; i < 30; i++) {
      const piv = new THREE.Group(); piv.rotation.z = (i / 30) * Math.PI * 2;
      const b = box(r * 0.5, 0.04, hgt, bl, r * 0.72, 0, 0); b.rotation.z = 0.5; piv.add(b); g.add(piv);
    }
    g.position.set(x, y, (z0 + z1) / 2);
    g.userData.spin = 1.6;
    fans.push(g); add('blower-fan', g);
  };

  const finBlock = (xa, xb, ya, yb, za, zb, pitch = 0.17, normal = 'x', mat = M('aluminum', 'fins')) => {
    const list = [];
    if (normal === 'x') {
      for (let x = xa; x <= xb; x += pitch) list.push([x, (ya + yb) / 2, (za + zb) / 2]);
      add('fins', instanced(new THREE.BoxGeometry(0.03, yb - ya, zb - za), mat, list));
    } else {
      for (let y = ya; y <= yb; y += pitch) list.push([(xa + xb) / 2, y, (za + zb) / 2]);
      add('fins', instanced(new THREE.BoxGeometry(xb - xa, 0.03, zb - za), mat, list));
    }
  };

  const heatpipes = (n, x0, x1, zMid, dirs) => {
    for (let i = 0; i < n; i++) {
      const dy = (i - (n - 1) / 2) * Math.min(1.0, (D + 0.4) / n);
      const yA = gy + dy;
      const dir = dirs ? dirs[i % dirs.length] : (i % 2 ? -1 : 1);
      const xEnd = dir > 0 ? x1 : x0;
      const yEnd = Math.max(y0 + 1.0, Math.min(y0 + H - 0.6, gy + dy * 2.6));
      const pts = [
        new THREE.Vector3(gx - dir * D * 0.45, yA, 0.55),
        new THREE.Vector3(gx + dir * D * 0.45, yA, 0.55),
        new THREE.Vector3(gx + dir * (D * 0.5 + 1.4), (yA + yEnd) / 2, zMid),
        new THREE.Vector3(xEnd - dir * 2, yEnd, zMid),
        new THREE.Vector3(xEnd, yEnd, zMid),
      ];
      const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal'); hpCurves.push(curve);
      add('heatpipe', mesh(new THREE.TubeGeometry(curve, 64, 0.3, 12), M(cuKey, 'heatpipe')));
    }
  };

  const coldplate = (w, h, key = cuKey) => add('coldplate', box(w, h, 0.4, M(key, 'coldplate'), gx, gy, zTim1 + 0.2));
  const vaporChamber = (x0, x1, ya, yb) => add('vapor-chamber', box(x1 - x0, yb - ya, 0.4, M(cuKey, 'vapor-chamber'), (x0 + x1) / 2, (ya + yb) / 2, zTim1 + 0.2));

  // carenagem com furos para as ventoinhas (frente) e paredes laterais
  const shroud = (x0, x1, holes, matKey, opts = {}) => {
    const mat = M(matKey, 'shroud');
    const ya = (split ? 0 : y0) - 0.05, yb = y0 + H + 0.35;
    const sh = new THREE.Shape();
    sh.moveTo(x0, ya); sh.lineTo(x1, ya); sh.lineTo(x1, yb); sh.lineTo(x0, yb); sh.lineTo(x0, ya);
    for (const [hx, hy, hr] of holes) { const p = new THREE.Path(); p.absarc(hx, hy, hr, 0, Math.PI * 2, true); sh.holes.push(p); }
    for (const [ra, rb, rc, rd] of opts.rects || []) { const p = new THREE.Path(); p.moveTo(ra, rc); p.lineTo(ra, rd); p.lineTo(rb, rd); p.lineTo(rb, rc); p.lineTo(ra, rc); sh.holes.push(p); }
    const front = mesh(new THREE.ExtrudeGeometry(sh, { depth: 0.12, bevelEnabled: false, curveSegments: 40 }), opts.front ? M(opts.front, 'shroud', 'front') : mat, 0, 0, zTop - 0.12);
    add('shroud', front);
    const zLow = opts.full ? -0.45 : 0.3;
    const hz = zTop - zLow;
    add('shroud', box(x1 - x0, 0.12, hz, mat, (x0 + x1) / 2, yb - 0.06, zLow + hz / 2));
    add('shroud', box(x1 - x0, 0.12, hz, mat, (x0 + x1) / 2, ya + 0.06, zLow + hz / 2));
    add('shroud', box(0.12, yb - ya, hz, mat, x1 - 0.06, (ya + yb) / 2, zLow + hz / 2));
    // letreiro GEFORCE + modelo na borda superior (como nas placas reais)
    const suffix = cfg.id.startsWith('era') ? '' : cfg.nome.replace(/\s*\(.*\)/, '').replace('Founders Edition', '').trim().toUpperCase();
    const labW = Math.min(12, (x1 - x0) * 0.62);
    const lab = new THREE.Mesh(new THREE.PlaneGeometry(labW, labW / 8), new THREE.MeshBasicMaterial({ map: geforceLabel(suffix), transparent: true, depthWrite: false }));
    lab.position.set(x0 + (x1 - x0) * 0.55, yb + 0.002, zLow + hz * 0.5);
    lab.rotation.x = -Math.PI / 2; // voltado para cima
    add('shroud', lab);
    if (opts.back) {
      // placa traseira do cooler com furo para a ventoinha de trás
      const bs = new THREE.Shape();
      const bx0 = opts.back.x0;
      bs.moveTo(bx0, ya); bs.lineTo(x1, ya); bs.lineTo(x1, yb); bs.lineTo(bx0, yb); bs.lineTo(bx0, ya);
      for (const [hx, hy, hr] of opts.back.holes) { const p = new THREE.Path(); p.absarc(hx, hy, hr, 0, Math.PI * 2, true); bs.holes.push(p); }
      add('backplate', mesh(new THREE.ExtrudeGeometry(bs, { depth: 0.1, bevelEnabled: false, curveSegments: 40 }), M('aluminumDark', 'backplate'), 0, 0, ZB - 0.45));
    }
  };

  const fanY = y0 + H / 2 + 0.1;
  const fanZ = zTop - 0.55;
  switch (cool.type) {
    case 'fansink': {
      const s = cool.len;
      add('coldplate', box(s, s, 0.3, M('aluminum', 'coldplate'), gx, gy, zTim1 + 0.15));
      finBlock(gx - s / 2 + 0.1, gx + s / 2 - 0.1, gy - s / 2, gy + s / 2, zTim1 + 0.3, zTim1 + 1.2, 0.28, 'x', M('aluminum', 'fins'));
      axialFan(gx, gy, zTim1 + 1.55, cool.fan / 2 - 0.3, false, true);
      break;
    }
    case 'blower': {
      const fx = cool.len - fanR - 0.7;
      const fy = Math.max(y0 + fanR + 0.5, Math.min(y0 + H - fanR - 0.3, gy));
      if (cool.vaporChamber) vaporChamber(gx - D / 2 - 1.2, gx + D / 2 + 1.2, gy - D / 2 - 0.8, gy + D / 2 + 0.8);
      else coldplate(D + 0.8, D + 0.8);
      const fx0 = Math.max(0.6, gx - D / 2 - 2.6), fx1 = gx + D / 2 + 1.2;
      finBlock(fx0, fx1, gy - D / 2 - 0.9, gy + D / 2 + 0.9, zTim1 + 0.42, zTop - 0.2, 0.15, 'y', M('aluminum', 'fins'));
      blowerFan(fx, fy, zTim1 + 0.5, zTop - 0.15, fanR);
      shroud(0.1, cool.len, [[fx, fy, fanR * 0.62]], cool.metal ? 'shroudSilver' : 'plasticBlack', {});
      if (cool.metal) {
        // janela escura sobre as aletas e friso facetado (estilo Founders Edition da época)
        add('shroud', box(fx1 - fx0, D + 1.2, 0.04, M('plasticBlack', 'shroud', 'win'), (fx0 + fx1) / 2, gy, zTop + 0.01));
        add('shroud', box(cool.len - 0.4, 0.35, 0.05, M('aluminumDark', 'shroud', 'acc'), cool.len / 2, y0 + H - 0.4, zTop + 0.015));
        add('shroud', box(cool.len - 0.4, 0.35, 0.05, M('aluminumDark', 'shroud', 'acc'), cool.len / 2, y0 + 0.5, zTop + 0.015));
      }
      break;
    }
    case 'dual': {
      // ===== cooler detalhado de parceiro (RTX 3060) =====
      const Lc = cool.len, zF0 = 1.15, zF1 = zTop - 1.05;
      const yTopF = y0 + H + 0.5;
      // base de cobre usinada, onde os heatpipes passam achatados (contato direto)
      add('coldplate', box(D + 0.9, D + 0.7, 0.4, M('copper', 'coldplate'), gx, gy, zTim1 + 0.2));
      // suportes da base presos pelos parafusos do X-bracket
      add('coldplate', box(D + 3.0, 0.7, 0.12, M('steel', 'coldplate', 'bar', { color: new THREE.Color('#2b2e33') }), gx, gy + D / 2 + 0.1, zTim1 + 0.46));
      add('coldplate', box(D + 3.0, 0.7, 0.12, M('steel', 'coldplate', 'bar', { color: new THREE.Color('#2b2e33') }), gx, gy - D / 2 - 0.1, zTim1 + 0.46));

      // placa de contato (midplate) com recortes para a GPU e para os indutores
      {
        const ox0 = pS + 1.6, ox1 = pE - 0.5, oy0 = y0 + 1.35, oy1 = y0 + H - 1.35;
        const sh = new THREE.Shape();
        sh.moveTo(ox0, oy0); sh.lineTo(ox1, oy0); sh.lineTo(ox1, oy1); sh.lineTo(ox0, oy1); sh.closePath();
        const hw = D / 2 + 0.55;
        const rect = (a, b, c, d) => { const h = new THREE.Path(); h.moveTo(a, c); h.lineTo(a, d); h.lineTo(b, d); h.lineTo(b, c); h.closePath(); sh.holes.push(h); };
        rect(gx - hw, gx + hw, gy - hw, gy + hw);
        const cols = [...new Set(phases.map(p => p[0].toFixed(3)))].map(Number);
        for (const cx of cols) {
          const ys = phases.filter(p => Math.abs(p[0] - cx) < 1e-3).map(p => p[1]);
          const ya = Math.max(Math.min(...ys) - 0.48, oy0 + 0.12), yb = Math.min(Math.max(...ys) + 0.48, oy1 - 0.12);
          if (cx + 1.5 < ox1 - 0.1 && cx + 0.6 > ox0 + 0.1) rect(cx + 0.6, cx + 1.5, ya, yb);
        }
        const geo = new THREE.ExtrudeGeometry(sh, { depth: 0.12, bevelEnabled: false });
        add('midplate', mesh(geo, M('aluminumDark', 'midplate', '', { color: new THREE.Color('#15171a') }), 0, 0, 0.36));
        // parafusos da midplate
        for (const [sx, sy] of [[ox0 + 0.4, oy0 + 0.4], [ox0 + 0.4, oy1 - 0.4], [ox1 - 0.4, oy0 + 0.4], [ox1 - 0.4, oy1 - 0.4]])
          add('midplate', cylZ(0.16, 0.08, M('steel', 'midplate', 'scr'), sx, sy, 0.52, 12));
      }

      // pilha de aletas: sobre o PCB e, depois do fim do PCB, de ponta a ponta (flow-through)
      finBlock(0.9, pE - 0.15, y0 + 0.4, yTopF, zF0, zF1, 0.13, 'x');
      finBlock(pE + 0.15, Lc - 0.4, y0 + 0.4, yTopF, ZB - 0.3, zF1, 0.13, 'x');
      for (const ex of [0.86, pE - 0.11, pE + 0.11, Lc - 0.36])
        add('fins', box(0.06, yTopF - y0 - 0.4, (ex > pE ? zF1 - ZB + 0.3 : zF1 - zF0), M('aluminum', 'fins', 'cap'), ex, (y0 + 0.4 + yTopF) / 2, ex > pE ? (zF1 + ZB - 0.3) / 2 : (zF0 + zF1) / 2));

      // heatpipes em "U": passam pela base e sobem para os dois lados da pilha de aletas
      {
        const n = cool.heatpipes || 4, zB = zTim1 + 0.3;
        for (let i = 0; i < n; i++) {
          const yA = gy + (i - (n - 1) / 2) * 0.74;
          const yLeg = y0 + 1.7 + i * (H - 2.6) / (n - 1);
          const zHi = (i % 2 ? 0.62 : 0.38) * (zF1 - zF0) + zF0;
          const xL = 1.4 + i * 0.55, xR = Lc - 0.9 - i * 0.5;
          const pts = [
            [xL, yLeg, zHi], [gx - D / 2 - 2.4, yLeg, zHi], [gx - D / 2 - 0.9, (yLeg + yA) / 2, zB + 0.25],
            [gx - D / 2 + 0.2, yA, zB], [gx + D / 2 - 0.2, yA, zB], [gx + D / 2 + 0.9, (yLeg + yA) / 2, zB + 0.25],
            [gx + D / 2 + 2.4, yLeg, zHi], [xR, yLeg, zHi],
          ].map(p => new THREE.Vector3(...p));
          const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.5); hpCurves.push(curve);
          add('heatpipe', mesh(new THREE.TubeGeometry(curve, 160, 0.3, 14), M('copper', 'heatpipe')));
          // pontas seladas (onde o tubo foi fechado depois de receber a água)
          for (const e of [pts[0], pts[pts.length - 1]]) {
            add('heatpipe', mesh(new THREE.SphereGeometry(0.3, 14, 10), M('copper', 'heatpipe'), e.x, e.y, e.z));
            const tip = mesh(new THREE.CylinderGeometry(0.06, 0.12, 0.35, 8), M('copper', 'heatpipe'), e.x + (e.x < gx ? -0.38 : 0.38), e.y, e.z);
            tip.rotation.z = Math.PI / 2; add('heatpipe', tip);
          }
        }
      }

      // ventoinhas
      const holes = [];
      const fxA = fanR + 0.6, fxB = Lc - fanR - 0.6, fy = y0 + H / 2 + 0.45;
      for (const fx of [fxA, fxB]) { axialFan(fx, fy, fanZ, fanR - 0.15); holes.push([fx, fy, fanR]); }

      // carenagem com cantos chanfrados, frisos metálicos e parafusos
      {
        const xa = 0.1, xb = Lc, ya = y0 - 0.1, yb = y0 + H + 0.95, c = 1.0;
        const outline = (k) => {
          const sh = new THREE.Shape();
          sh.moveTo(xa + k, ya + k); sh.lineTo(xb - c - k * 0.4, ya + k); sh.lineTo(xb - k, ya + c + k * 0.4);
          sh.lineTo(xb - k, yb - c - k * 0.4); sh.lineTo(xb - c - k * 0.4, yb - k); sh.lineTo(xa + k, yb - k); sh.closePath();
          return sh;
        };
        const zLow = ZB - 0.4, hz = zTop - 0.3 - zLow;
        const body = M('plasticGrey', 'shroud', 'body', { color: new THREE.Color('#2a2d31') });
        // paredes que acompanham o contorno
        const wall = outline(0); wall.holes.push(new THREE.Path(outline(0.14).getPoints().reverse()));
        add('shroud', mesh(new THREE.ExtrudeGeometry(wall, { depth: hz, bevelEnabled: false }), body, 0, 0, zLow));
        // tampa frontal com furos das ventoinhas e borda arredondada
        const front = outline(0);
        for (const [hx, hy, hr] of holes) { const p = new THREE.Path(); p.absarc(hx, hy, hr, 0, Math.PI * 2, true); front.holes.push(p); }
        add('shroud', mesh(new THREE.ExtrudeGeometry(front, { depth: 0.24, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.06, bevelSegments: 3, curveSegments: 48 }), M('plasticBlack', 'shroud', 'front', { color: new THREE.Color('#1b1d20') }), 0, 0, zTop - 0.36));
        const acc = M('shroudSilver', 'shroud', 'acc');
        const poly = (pts, z = zTop - 0.02, d = 0.07) => { const sh = new THREE.Shape(); pts.forEach(([x, y], i) => i ? sh.lineTo(x, y) : sh.moveTo(x, y)); sh.closePath(); add('shroud', mesh(new THREE.ExtrudeGeometry(sh, { depth: d, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 1 }), acc, 0, 0, z)); };
        // ponte central entre as ventoinhas (hexágono)
        const xm = (fxA + fxB) / 2, gap = (fxB - fxA) / 2 - fanR - 0.25;
        poly([[xm - gap * 0.55, ya + 0.6], [xm + gap * 0.55, ya + 0.6], [xm + gap, fy], [xm + gap * 0.55, yb - 0.6], [xm - gap * 0.55, yb - 0.6], [xm - gap, fy]]);
        // frisos inferior e superior com pontas em ângulo
        poly([[1.2, ya + 0.2], [xb - 2.4, ya + 0.2], [xb - 2.0, ya + 0.5], [1.6, ya + 0.5]]);
        poly([[1.6, yb - 0.5], [xb - 2.0, yb - 0.5], [xb - 2.4, yb - 0.2], [1.2, yb - 0.2]]);
        // anéis das ventoinhas
        for (const [hx, hy, hr] of holes) add('shroud', mesh(new THREE.TorusGeometry(hr + 0.02, 0.08, 10, 72), acc, hx, hy, zTop - 0.1));
        // parafusos
        for (const [sx, sy, sz] of [[0.6, ya + 0.75, 0], [0.6, yb - 0.75, 0], [xm, ya + 1.25, 0.14], [xm, yb - 1.25, 0.14], [xb - 1.1, ya + 1.5, 0], [xb - 1.1, yb - 1.5, 0]]) {
          add('shroud', cylZ(0.17, 0.08, M('steel', 'shroud', 'scr', { color: new THREE.Color('#3a3e44') }), sx, sy, zTop - 0.04 + sz, 6));
        }
        // letreiro GEFORCE RTX 3060 na borda superior
        const suffix = cfg.nome.replace(/\s*\(.*\)/, '').trim().toUpperCase();
        const lab = new THREE.Mesh(new THREE.PlaneGeometry(10, 1.25), new THREE.MeshBasicMaterial({ map: geforceLabel(suffix), transparent: true, depthWrite: false }));
        lab.position.set(xa + (xb - xa) * 0.5, yb + 0.003, zLow + hz * 0.5); lab.rotation.x = -Math.PI / 2;
        add('shroud', lab);
        // grade de ventilação na ponta
        const vents = [];
        for (let k = 0; k < 7; k++) vents.push([xb + 0.003, ya + c + 0.9 + k * ((yb - ya - 2 * c - 1.8) / 6), zLow + hz * 0.5]);
        add('shroud', instanced(new THREE.BoxGeometry(0.01, 0.25, hz * 0.7), M('plasticBlack', 'shroud', 'vent'), vents));
      }
      break;
    }
    case 'open': {
      const n = cool.fans;
      const hasPipes = cool.heatpipes > 0;
      const x0 = hasPipes ? 1.0 : Math.max(1.0, gx - 5.2), x1 = hasPipes ? cool.len - 0.4 : Math.min(cool.len - 0.4, gx + 5.2);
      if (hasPipes) { coldplate(D + 0.6, D + 0.6); heatpipes(cool.heatpipes, x0 + 0.5, x1 - 0.5, (zFin0 + zTop - 1.05) / 2); }
      else add('coldplate', box(x1 - x0, H * 0.75, 0.3, M('aluminum', 'coldplate'), (x0 + x1) / 2, gy, zTim1 + 0.15));
      finBlock(x0, x1, y0 + 0.5, y0 + H - 0.3, hasPipes ? zFin0 : zTim1 + 0.3, zTop - 1.05, 0.2, 'x', M('aluminum', 'fins'));
      const holes = [];
      const xs = n === 1 ? [gx] : Array.from({ length: n }, (_, i) => fanR + 0.6 + i * ((cool.len - 2 * fanR - 1.2) / Math.max(1, n - 1)));
      xs.forEach(x => { axialFan(x, fanY, fanZ, fanR - 0.15); holes.push([x, fanY, fanR]); });
      shroud(0.1, cool.len, holes, 'plasticBlack', { front: 'plasticGrey' });
      add('shroud', box(cool.len - 0.6, 0.3, 0.04, M('aluminumDark', 'shroud', 'acc'), cool.len / 2, y0 + H - 0.25, zTop + 0.01));
      break;
    }
    case 'fe-dual': {
      vaporChamber(Math.max(0.8, ringBox.x0 - 0.3), Math.min(cool.len - 0.5, ringBox.x1 + 0.3), ringBox.y0 - 0.2, ringBox.y1 + 0.2);
      finBlock(0.8, cool.len - 0.4, y0 + 0.5, y0 + H - 0.3, zFin0, zTop - 1.05, 0.15, 'x');
      const xs = [cool.len * 0.27, cool.len * 0.73], holes = [];
      xs.forEach(x => { axialFan(x, fanY, fanZ, fanR - 0.15); holes.push([x, fanY, fanR]); });
      shroud(0.1, cool.len, holes, 'shroudSilver');
      // faixa escura central entre as ventoinhas
      add('shroud', box(cool.len * 0.16, H * 0.92, 0.04, M('aluminumDark', 'shroud', 'acc'), cool.len / 2, y0 + H / 2, zTop + 0.01));
      break;
    }
    case 'flow': case 'flow2': {
      const two = cool.type === 'flow2';
      if (cool.vaporChamber) vaporChamber(Math.max(pS + 0.5, ringBox.x0 - 0.3), Math.min(pE - 0.3, ringBox.x1 + 0.3), ringBox.y0 - 0.2, ringBox.y1 + 0.2);
      else coldplate(D + 1.0, D + 1.0);
      // aletas sobre o PCB
      finBlock(Math.max(two ? pS : 0.8, 0.8), pE - 0.2, y0 + 0.5, y0 + H - 0.3, zFin0, zTop - 1.05, 0.17, 'x');
      // aletas de passagem total (onde não há PCB)
      finBlock(pE + 0.15, cool.len - 0.3, (split ? 0 : y0) + 0.3, y0 + H - 0.2, ZB - 0.35, zTop - 0.15, 0.17, 'x');
      if (two) finBlock(2.5, pS - 0.2, 0.3, y0 + H - 0.2, ZB - 0.35, zTop - 0.15, 0.17, 'x');
      const hp = cool.heatpipes || 4;
      heatpipes(hp, two ? 3.0 : 1.2, cool.len - 0.8, (zFin0 + zTop - 1.05) / 2, two ? [1, -1] : [1, 1, -1, 1, 1]);
      const holes = [];
      const rearX = cool.len - fanR - 0.6;
      if (two) {
        const xa = fanR + 0.7; axialFan(xa, fanY, fanZ, fanR - 0.15); holes.push([xa, fanY, fanR]);
        axialFan(rearX, fanY, fanZ, fanR - 0.15); holes.push([rearX, fanY, fanR]);
        shroud(0.1, cool.len, holes, 'shroudSilver', { full: true, front: 'aluminumDark' });
      } else {
        const xa = Math.min(gx, pE - fanR * 0.6); axialFan(xa, fanY, fanZ, fanR - 0.15); holes.push([xa, fanY, fanR]);
        if (cool.rearSame) {
          axialFan(rearX, fanY, fanZ, fanR - 0.15); holes.push([rearX, fanY, fanR]);
          shroud(0.1, cool.len, holes, 'shroudSilver', { full: true, front: 'aluminumDark' });
        } else {
          axialFan(rearX, fanY, ZB - 0.95, fanR - 0.15, true);
          shroud(0.1, cool.len, holes, 'shroudSilver', { full: true, front: 'aluminumDark', rects: [[pE + 0.5, rearX - fanR - 0.4, y0 + 0.8, y0 + H - 0.5]], back: { x0: pE + 0.05, holes: [[rearX, fanY, fanR]] } });
        }
      }
      break;
    }
  }

  // ---------------- backplate ----------------
  if (cfg.backplate && !cfg.detail) {
    const x1 = ['flow', 'flow2'].includes(cool.type) && !cool.rearSame && cool.type !== 'flow2' ? pE + 0.05 : Math.max(pE, ['fe-dual', 'blower', 'flow', 'flow2'].includes(cool.type) ? cool.len : pE);
    const x0 = 0.15;
    const z = vr.back ? ZB - 0.3 : ZB - 0.2;
    add('backplate', box(x1 - x0, y0 + H - (split ? 0 : y0) - 0.1, 0.1, M('aluminumDark', 'backplate'), (x0 + x1) / 2, ((split ? 0 : y0) + y0 + H) / 2, z));
    // logo da NVIDIA no backplate (visível na câmera "Verso")
    const lw = Math.min(10, (x1 - x0) * 0.55);
    const logo = new THREE.Mesh(new THREE.PlaneGeometry(lw, lw * 188 / 1024), new THREE.MeshBasicMaterial({ map: nvidiaLogo(), transparent: true, depthWrite: false }));
    logo.position.set((x0 + x1) / 2, y0 + H * 0.5, z - 0.052); logo.rotation.y = Math.PI;
    add('backplate', logo);
  }

  // ---------------- versão detalhada: backplate com janela, X-bracket e verso do PCB ----------------
  if (cfg.detail) {
    const Lc = cool.len, bz = ZB - 0.36;
    const win = D / 2 + 1.35;
    {
      const sh = new THREE.Shape();
      const xa = 0.25, xb = Lc - 0.3, ya = y0 + 0.05, yb = y0 + H + 0.75;
      sh.moveTo(xa, ya); sh.lineTo(xb - 0.9, ya); sh.lineTo(xb, ya + 0.9); sh.lineTo(xb, yb - 0.9); sh.lineTo(xb - 0.9, yb); sh.lineTo(xa, yb); sh.closePath();
      const rect = (a, b, c, d) => { const h = new THREE.Path(); h.moveTo(a, c); h.lineTo(a, d); h.lineTo(b, d); h.lineTo(b, c); h.closePath(); sh.holes.push(h); };
      rect(gx - win, gx + win, gy - win, gy + win);                       // janela da GPU
      for (let x = pE + 0.6; x < xb - 1.2; x += 0.75) rect(x, x + 0.38, y0 + 1.4, yb - 1.1); // fendas do flow-through
      for (let k = 0; k < 5; k++) rect(pE - 3.2 + k * 0.55, pE - 2.95 + k * 0.55, y0 + 2.2, y0 + 4.2); // ventilação do VRM
      const bp = mesh(new THREE.ExtrudeGeometry(sh, { depth: 0.1, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 1 }), M('aluminumDark', 'backplate'), 0, 0, bz - 0.05);
      add('backplate', bp);
      // logo NVIDIA e letreiro no backplate
      const lx0 = gx + win + 0.6, lx1 = pE - 3.6, lw = Math.min(5.5, lx1 - lx0);
      if (lw > 2) {
        const logo = new THREE.Mesh(new THREE.PlaneGeometry(lw, lw * 188 / 1024), new THREE.MeshBasicMaterial({ map: nvidiaLogo(), transparent: true, depthWrite: false }));
        logo.position.set((lx0 + lx1) / 2, y0 + H * 0.62, bz - 0.08); logo.rotation.y = Math.PI; add('backplate', logo);
      }
      const gl = new THREE.Mesh(new THREE.PlaneGeometry(8, 1.0), new THREE.MeshBasicMaterial({ map: geforceLabel(cfg.nome.replace(/\s*\(.*\)/, '').trim().toUpperCase()), transparent: true, depthWrite: false }));
      gl.position.set(gx + 1.5, y0 + 1.1, bz - 0.08); gl.rotation.y = Math.PI; add('backplate', gl);
      for (const [sx, sy] of [[0.8, y0 + 0.6], [0.8, yb - 0.6], [pE - 0.6, y0 + 0.6], [pE - 0.6, yb - 0.9], [xb - 0.6, y0 + 1.6]])
        add('backplate', cylZ(0.17, 0.08, M('steel', 'backplate', 'scr', { color: new THREE.Color('#3a3e44') }), sx, sy, bz - 0.1, 6));
    }
    // capacitores cerâmicos (MLCC) no verso, bem atrás da GPU
    {
      const list = [], n = 12, pitch = (D * 0.78) / (n - 1);
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
        const x = gx - D * 0.39 + i * pitch, y = gy - D * 0.39 + j * pitch;
        if (Math.abs(i - (n - 1) / 2) < 1.6 && Math.abs(j - (n - 1) / 2) < 1.6) continue;
        list.push([x, y, ZB - 0.035, 0, 0, (i + j) % 2 ? Math.PI / 2 : 0]);
      }
      add('mlcc', instanced(new THREE.BoxGeometry(0.2, 0.1, 0.07), M('ceramic', 'mlcc'), list), 0);
      const res = [];
      for (let k = 0; k < 160; k++) {
        const x = gx + (R() - 0.5) * win * 2, y = gy + (R() - 0.5) * win * 2;
        if (Math.abs(x - gx) < D * 0.45 && Math.abs(y - gy) < D * 0.45) continue;
        res.push([x, y, ZB - 0.02, 0, 0, R() > 0.5 ? Math.PI / 2 : 0]);
      }
      add('mlcc', instanced(new THREE.BoxGeometry(0.16, 0.08, 0.04), M('epoxy', 'mlcc', 'res', { color: new THREE.Color('#151515') }), res), 0);
    }
    // X-bracket com 4 parafusos e molas
    {
      const a = (D / 2 + 1.25) * 0.92, xbM = M('steel', 'x-bracket', '', { color: new THREE.Color('#25282c') });
      const zc = ZB - 0.14;
      for (const [sx, sy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
        const arm = box(a * Math.SQRT2 - 0.45, 0.6, 0.1, xbM, gx + sx * a / 2, gy + sy * a / 2, zc);
        arm.rotation.z = Math.atan2(sy, sx); add('x-bracket', arm);
        const px = gx + sx * a, py = gy + sy * a;
        add('x-bracket', cylZ(0.42, 0.1, xbM, px, py, zc, 20));
        // mola
        for (let k = 0; k < 4; k++) add('x-bracket', mesh(new THREE.TorusGeometry(0.24, 0.04, 6, 18), M('steel', 'x-bracket', 'spring'), px, py, zc - 0.12 - k * 0.09));
        // cabeça do parafuso
        add('x-bracket', cylZ(0.3, 0.14, M('steel', 'x-bracket', 'scr'), px, py, zc - 0.5, 16));
        add('x-bracket', box(0.36, 0.06, 0.02, M('plasticBlack', 'x-bracket', 'slot'), px, py, zc - 0.575));
      }
      // centro vazado (quadro) para mostrar os capacitores atrás da GPU
      const fr = D * 0.24;
      for (const [w, h, ox, oy] of [[fr * 2 + 0.5, 0.25, 0, fr], [fr * 2 + 0.5, 0.25, 0, -fr], [0.25, fr * 2, fr, 0], [0.25, fr * 2, -fr, 0]])
        add('x-bracket', box(w, h, 0.1, xbM, gx + ox, gy + oy, zc));
    }
  }

  // ---------------- caminhos de energia e de calor (animação de fluxo) ----------------
  const flows = { power: [], heat: [] };
  {
    const V = (x, y, z) => new THREE.Vector3(x, y, z);
    const cr = pts => new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.5);
    const gpuPt = V(gx, gy, zDieTop + 0.06);
    // energia: conector (12 V) → fase do VRM (MOSFET + indutor) → GPU (~1 V)
    const inputs = powerPts.length ? powerPts : [];
    const slot = V(4.2 + 5.5, -0.4, ZF + 0.12); // até 75 W pelo slot PCIe
    const srcs = [...inputs, slot];
    const ph = phases.length ? phases : [[gx + D / 2 + 1, gy]];
    ph.forEach(([cx, cy], i) => {
      const a = srcs[i % srcs.length];
      flows.power.push({ ez: 0, curve: cr([a, V(a.x, (a.y + cy) / 2, ZF + 0.25), V(cx + 0.3, cy, ZF + 0.2), V(cx + 1.05, cy, ZF + 0.62), V((cx + gx) / 2, (cy + gy) / 2, ZF + 0.3), gpuPt]) });
    });
    // calor: GPU → base → heatpipes → aletas → ar
    const exitY = y0 + H + 2.2;
    if (hpCurves.length) {
      for (const c of hpCurves) {
        const samp = t => c.getPointAt(t);
        for (const [t0, t1] of [[0.5, 1], [0.5, 0]]) {
          const pts = [gpuPt.clone()];
          for (let k = 0; k <= 8; k++) pts.push(samp(t0 + (t1 - t0) * k / 8));
          const end = pts[pts.length - 1];
          pts.push(V(end.x, end.y + 1.2, end.z), V(end.x, exitY, end.z));
          flows.heat.push({ ez: EZ.heatpipe, curve: cr(pts) });
        }
      }
    } else {
      const zc = Math.max(zTim1 + 0.6, (zTim1 + zTop) / 2);
      const blower = cool.type === 'blower';
      for (let i = 0; i < 8; i++) {
        const off = (i - 3.5) * 0.5;
        const pts = blower
          ? [gpuPt.clone(), V(gx, gy + off * 0.6, zc), V(gx - 3, gy + off, zc), V(-1.5, gy + off, zc)]
          : [gpuPt.clone(), V(gx + off * 0.5, gy, zc), V(gx + off * 2.2, gy + 2, zc), V(gx + off * 2.6, exitY, zc)];
        flows.heat.push({ ez: EZ.coldplate, curve: cr(pts) });
      }
    }
  }

  // ---------------- âncoras para rótulos ----------------
  const anchors = new Map();
  root.updateMatrixWorld(true);
  groups.forEach((g, comp) => {
    const b = new THREE.Box3();
    // usa apenas filhos visíveis (ex.: resíduos escondidos não contam)
    g.children.forEach(c => { if (c.visible) b.expandByObject(c); });
    if (b.isEmpty()) return;
    const c = b.getCenter(new THREE.Vector3());
    const first = g.children[0];
    anchors.set(comp, { pos: c, ez: first ? first.userData.ez : 0, top: b.max.z });
  });

  const bounds = new THREE.Box3().setFromObject(root);
  return { root, groups, anchors, fans, capTops, residues, bounds, flows, dims: { L, H, zTop, gx, gy } };
}

// pá de ventoinha curva (meia-lua), no plano XY, centrada no ângulo 0
function fanBladeGeometry(r0, r1, width) {
  const s = new THREE.Shape();
  const sweep = width * 0.55, N = 10;
  const pt = (r, a) => [Math.cos(a) * r, Math.sin(a) * r];
  // borda interna
  for (let i = 0; i <= N; i++) {
    const a = -width / 2 + (i / N) * width * 0.6;
    const [x, y] = pt(r0, a); i ? s.lineTo(x, y) : s.moveTo(x, y);
  }
  // borda de ataque (curva para fora)
  for (let i = 1; i <= N; i++) {
    const t = i / N, r = r0 + (r1 - r0) * t;
    const a = -width / 2 + width * 0.6 + sweep * Math.pow(t, 1.4);
    s.lineTo(...pt(r, a));
  }
  // ponta
  const aTip = -width / 2 + width * 0.6 + sweep;
  for (let i = 1; i <= N; i++) s.lineTo(...pt(r1, aTip - (i / N) * width * 0.75));
  // borda de fuga (volta para o centro)
  const aEnd = aTip - width * 0.75;
  for (let i = 1; i <= N; i++) {
    const t = 1 - i / N, r = r0 + (r1 - r0) * t;
    const a = -width / 2 + (aEnd + width / 2) * Math.pow(t, 1.2);
    s.lineTo(...pt(r, a));
  }
  return new THREE.ExtrudeGeometry(s, { depth: 0.04, bevelEnabled: false, curveSegments: 4 }).translate(0, 0, -0.02);
}

// aplica a vista explodida (0..1)
export function applyExplode(board, e) {
  board.groups.forEach(g => g.children.forEach(c => { c.position.z = c.userData.z0 + c.userData.ez * e * EXPLODE_SCALE + (c.userData.dz || 0); }));
}

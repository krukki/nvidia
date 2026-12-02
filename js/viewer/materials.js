// Biblioteca de materiais: aparência realista (PBR), modo didático (cor por material
// químico) e aparência oxidada usada pelo simulador.
import * as THREE from 'three';
import { brushedBump, makeNoiseField, capSleeveTexture } from './textures.js';

// Propriedades realistas de cada material
const REAL = {
  copper:       { color: '#c87a50', metalness: 1, roughness: 0.28 },
  copperNickel: { color: '#c3c7ca', metalness: 1, roughness: 0.26 },
  gold:         { color: '#f0c05a', metalness: 1, roughness: 0.2 },
  solder:       { color: '#bfc4c9', metalness: 1, roughness: 0.32 },
  aluminum:     { color: '#c9cfd5', metalness: 1, roughness: 0.4, brushed: true },
  aluminumDark: { color: '#24282c', metalness: 0.85, roughness: 0.42, brushed: true },
  shroudSilver: { color: '#a3a9b0', metalness: 0.95, roughness: 0.3, brushed: true },
  steel:        { color: '#9ba2a8', metalness: 1, roughness: 0.38 },
  epoxy:        { color: '#ffffff', metalness: 0, roughness: 0.62 },
  silicon:      { color: '#20232f', metalness: 0.75, roughness: 0.12, iridescence: 0.9 },
  substrate:    { color: '#3e4a2c', metalness: 0.1, roughness: 0.5, clearcoat: 0.4 },
  pcb:          { color: '#ffffff', metalness: 0.05, roughness: 0.42, clearcoat: 0.7 },
  plasticBlack: { color: '#141517', metalness: 0, roughness: 0.55 },
  plasticGrey:  { color: '#33373b', metalness: 0.1, roughness: 0.5 },
  nylon:        { color: '#151515', metalness: 0, roughness: 0.75 },
  nylonBlue:    { color: '#2552a8', metalness: 0, roughness: 0.6 },
  nylonWhite:   { color: '#e6e0cf', metalness: 0, roughness: 0.7 },
  pcbEdge:      { color: '#59614a', metalness: 0.05, roughness: 0.6 },
  ferrite:      { color: '#3a3c3f', metalness: 0.25, roughness: 0.6 },
  ceramic:      { color: '#8c7553', metalness: 0, roughness: 0.6 },
  capPolymer:   { color: '#b2b8be', metalness: 1, roughness: 0.3 },
  capSleeve:    { color: '#ffffff', metalness: 0.1, roughness: 0.45, sleeve: true },
  paste:        { color: '#8f9296', metalness: 0.2, roughness: 0.85 },
  liquidMetal:  { color: '#dfe3e6', metalness: 1, roughness: 0.06 },
  pad:          { color: '#6aa6d1', metalness: 0, roughness: 0.92 },
  fanBlade:     { color: '#16171a', metalness: 0, roughness: 0.45 },
  residue:      { color: '#5a3a1a', metalness: 0, roughness: 0.9 },
};

// Modo didático: cor por material químico (legenda exibida na página)
export const DIDACTIC = [
  { id: 'Cu', nome: 'Cobre (Cu)', cor: '#f07f3c', keys: ['copper'] },
  { id: 'Ni', nome: 'Níquel (Ni)', cor: '#4fd1a0', keys: ['copperNickel'] },
  { id: 'Au', nome: 'Ouro (Au)', cor: '#ffd23f', keys: ['gold'] },
  { id: 'Sn', nome: 'Solda / estanho (Sn)', cor: '#5a9cff', keys: ['solder'] },
  { id: 'Al', nome: 'Alumínio (Al)', cor: '#d2dbe3', keys: ['aluminum', 'aluminumDark', 'shroudSilver', 'capPolymer'] },
  { id: 'Fe', nome: 'Aço (Fe)', cor: '#9a6e5c', keys: ['steel'] },
  { id: 'Si', nome: 'Silício (Si)', cor: '#a274ff', keys: ['silicon'] },
  { id: 'Ga', nome: 'Gálio (Ga)', cor: '#ff5fa2', keys: ['liquidMetal'] },
  { id: 'FR4', nome: 'FR-4: fibra de vidro + epóxi', cor: '#2e7d47', keys: ['pcb', 'pcbEdge', 'substrate'] },
  { id: 'Cer', nome: 'Cerâmicas e ferrites (óxidos)', cor: '#e9d9b4', keys: ['ceramic', 'ferrite'] },
  { id: 'Sil', nome: 'Silicone + óxidos (pasta, pads)', cor: '#86c7ea', keys: ['paste', 'pad'] },
  { id: 'Pol', nome: 'Plásticos e resinas (C, H)', cor: '#6b7079', keys: ['epoxy', 'plasticBlack', 'plasticGrey', 'nylon', 'nylonBlue', 'nylonWhite', 'fanBlade', 'capSleeve', 'residue'] },
];
const DIDACTIC_BY_KEY = {};
DIDACTIC.forEach(d => d.keys.forEach(k => (DIDACTIC_BY_KEY[k] = d)));

// quais chaves de material cada "material do simulador" afeta
export const SIM_KEYS = {
  copper: ['copper'],
  solder: ['solder'],
  gold: ['gold'],
  aluminum: ['aluminum', 'shroudSilver', 'capPolymer'],
  silver: ['paste'],
};

const HL = new THREE.Color('#a3e635');
const BLACK = new THREE.Color(0, 0, 0);

export class MaterialLibrary {
  constructor() {
    this.registry = new Map(); // key -> Set(material)
    this.didactic = false;
    this.oxTextures = {};
    this._sleeve = null;
  }

  get(key, comp, extra = {}) {
    const def = REAL[key];
    if (!def) throw new Error('material desconhecido: ' + key);
    const m = new THREE.MeshPhysicalMaterial({
      color: def.color, metalness: def.metalness, roughness: def.roughness,
      clearcoat: def.clearcoat || 0, clearcoatRoughness: 0.25,
      iridescence: def.iridescence || 0, iridescenceIOR: 1.6,
    });
    if (def.brushed) { m.bumpMap = brushedBump(); m.bumpScale = 0.15; }
    if (def.sleeve) { this._sleeve ||= capSleeveTexture(); m.map = this._sleeve; }
    Object.assign(m, extra);
    m.userData = {
      key, comp,
      real: { color: m.color.clone(), map: m.map, bumpMap: m.bumpMap, metalness: m.metalness, roughness: m.roughness, clearcoat: m.clearcoat, iridescence: m.iridescence },
      ox: null,
    };
    if (!this.registry.has(key)) this.registry.set(key, new Set());
    this.registry.get(key).add(m);
    this._apply(m);
    return m;
  }

  all() { const out = []; this.registry.forEach(s => s.forEach(m => out.push(m))); return out; }

  _apply(m) {
    const u = m.userData;
    const prevMap = m.map;
    if (this.didactic) {
      const d = DIDACTIC_BY_KEY[u.key];
      m.color.set(d ? d.cor : '#888');
      m.map = null; m.bumpMap = null; m.metalness = 0.05; m.roughness = 0.65; m.clearcoat = 0; m.iridescence = 0;
    } else {
      const r = { ...u.real, ...(u.ox || {}) };
      m.color.copy(r.color); m.map = r.map; m.bumpMap = r.bumpMap;
      m.metalness = r.metalness; m.roughness = r.roughness; m.clearcoat = r.clearcoat; m.iridescence = r.iridescence;
    }
    if (prevMap !== m.map) m.needsUpdate = true;
  }

  // deixa componentes semitransparentes (usado na vista explodida para ver o interior)
  setFade(compSet, opacity) {
    this.all().forEach(m => {
      const on = compSet.has(m.userData.comp) && opacity < 0.999;
      const want = on ? opacity : 1;
      if (m.opacity === want && m.transparent === on) return;
      m.transparent = on; m.opacity = want; m.depthWrite = !on;
      m.needsUpdate = true;
    });
  }

  setDidactic(on) { this.didactic = on; this.all().forEach(m => this._apply(m)); }

  // compSet: peças destacadas em verde; colorMap (opcional): Map(peça -> cor) para a vista de risco
  setHighlight(compSet, colorMap = null) {
    this.all().forEach(m => {
      const c = m.userData.comp;
      if (compSet && compSet.has(c)) { m.emissive.copy(HL); m.emissiveIntensity = 0.2; }
      else if (colorMap && colorMap.has(c)) { m.emissive.copy(colorMap.get(c)); m.emissiveIntensity = 0.9; }
      else { m.emissive.copy(BLACK); m.emissiveIntensity = 0; }
    });
  }

  // ---------- oxidação ----------
  // state: { copper:{p, kind}, solder:p, gold:p, aluminum:p, silver:p }
  setOxidation(state) {
    if (!this._noise) {
      const f = makeNoiseField(64, 21), f2 = makeNoiseField(64, 77);
      const N = 128; this._N = N;
      this._noise = new Float32Array(N * N); this._noise2 = new Float32Array(N * N);
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        this._noise[y * N + x] = f(x / N, y / N); this._noise2[y * N + x] = f2(x / N, y / N);
      }
    }
    const N = this._N, n1 = this._noise, n2 = this._noise2;
    const clamp = v => Math.max(0, Math.min(1, v));
    const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    const hex = h => { const c = new THREE.Color(h); return [c.r * 255, c.g * 255, c.b * 255]; };

    const paint = (name, fn) => {
      let t = this.oxTextures[name];
      if (!t) {
        const c = document.createElement('canvas'); c.width = c.height = N;
        t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        this.oxTextures[name] = t;
      }
      const ctx = t.image.getContext('2d'), img = ctx.createImageData(N, N);
      for (let i = 0; i < N * N; i++) {
        const [r, g, b] = fn(n1[i], n2[i]);
        img.data[i * 4] = r; img.data[i * 4 + 1] = g; img.data[i * 4 + 2] = b; img.data[i * 4 + 3] = 255;
      }
      ctx.putImageData(img, 0, 0); t.needsUpdate = true;
      return t;
    };
    const spot = (n, p, spread = 0.9) => clamp((p - (1 - n) * spread) * 5); // manchas que crescem com p

    const setOx = (keys, ox) => keys.forEach(k => (this.registry.get(k) || []).forEach(m => { m.userData.ox = ox; this._apply(m); }));

    // cobre: avermelhado (Cu2O) -> preto (CuO / Cu2S) -> verde (pátina)
    const cu = state.copper || { p: 0 };
    if (cu.p <= 0.001) setOx(SIM_KEYS.copper, null);
    else {
      const C0 = hex('#c87a50'), C1 = hex('#8a4a30'), C2 = hex('#2b201c'), CV = hex('#4e9c86'), CS = hex('#16141a');
      const tex = paint('copper', (a, b) => {
        let c = mix(C0, C1, clamp(cu.p * 2.2));
        c = mix(c, C2, spot(a, cu.p, 1.1) * 0.9);
        if (cu.kind === 'sulfide') c = mix(c, CS, spot(b, cu.p - 0.25));
        else if (cu.kind === 'patina') c = mix(c, CV, spot(b, cu.p - 0.35, 1.0));
        return c;
      });
      setOx(SIM_KEYS.copper, { color: new THREE.Color('#ffffff'), map: tex, roughness: 0.28 + cu.p * 0.55, metalness: 1 - cu.p * 0.6 });
    }

    // solda: brilhante -> cinza fosco (SnO2)
    const sn = state.solder || 0;
    if (sn <= 0.001) setOx(SIM_KEYS.solder, null);
    else {
      const S0 = hex('#bfc4c9'), S1 = hex('#7d7f80'), S2 = hex('#d8d8cf');
      const tex = paint('solder', (a, b) => mix(mix(S0, S1, clamp(sn * 1.6)), S2, spot(b, sn - 0.4) * 0.6));
      setOx(SIM_KEYS.solder, { color: new THREE.Color('#ffffff'), map: tex, roughness: 0.32 + sn * 0.55, metalness: 1 - sn * 0.5 });
    }

    // ouro: não muda; com valores altos aparecem pontinhos (níquel corroído pelos poros)
    const au = state.gold || 0;
    if (au <= 0.5) setOx(SIM_KEYS.gold, null);
    else {
      const G0 = hex('#f0c05a'), G1 = hex('#3d4a33');
      const tex = paint('gold', (a, b) => mix(G0, G1, clamp((b - (1.25 - (au - 0.5))) * 12)));
      setOx(SIM_KEYS.gold, { color: new THREE.Color('#ffffff'), map: tex });
    }

    // alumínio: camada protetora; com sal surgem pontos brancos
    const al = state.aluminum || 0;
    if (al <= 0.001) setOx(SIM_KEYS.aluminum, null);
    else {
      const A0 = hex('#c9cfd5'), A1 = hex('#eeeee6');
      const tex = paint('aluminum', (a) => mix(A0, A1, spot(a, al, 1.0) * 0.85));
      setOx(SIM_KEYS.aluminum, { color: new THREE.Color('#ffffff'), map: tex, roughness: 0.4 + al * 0.45 });
    }

    // prata (pasta térmica com prata): escurece (Ag2S)
    const ag = state.silver || 0;
    if (ag <= 0.001) setOx(SIM_KEYS.silver, null);
    else setOx(SIM_KEYS.silver, { color: new THREE.Color('#8f9296').lerp(new THREE.Color('#1c1b1e'), ag), roughness: 0.85 });
  }

  dispose() {
    this.all().forEach(m => m.dispose());
    this.registry.clear();
  }
}

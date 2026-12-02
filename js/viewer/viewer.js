// Visualizador 3D: cena, câmera, luzes, controles, seleção, rótulos e vista explodida.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/RoomEnvironment.js';
import { buildBoard, applyExplode, LAYERS, EXPLODE_SCALE } from './board-builder.js';
import { MaterialLibrary } from './materials.js';

export function webglAvailable() {
  try {
    const c = document.createElement('canvas');
    return !!(window.WebGL2RenderingContext && c.getContext('webgl2')) || !!c.getContext('webgl');
  } catch { return false; }
}

export class Viewer {
  constructor(container, opts = {}) {
    this.container = container;
    this.opts = { interactive: true, autoRotate: false, names: {}, onSelect: null, onHover: null, ...opts };
    this.explode = 0;
    this.hidden = new Set();
    this.hover = null; this.selected = null; this.pinned = null;
    this.spin = true; this.labelsOn = false;
    this.electrolyte = 0;
    this.flowMode = 'none'; this.riskMap = null;
    this.low = Viewer.loadLowPref();

    const r = this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    this._hiDPR = Math.min(window.devicePixelRatio, matchMedia('(max-width: 700px)').matches ? 1.5 : 2);
    r.setPixelRatio(this.low ? 1 : this._hiDPR);
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.05;
    r.shadowMap.enabled = !this.low; r.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(r.domElement);
    r.domElement.classList.add('viewer-canvas');

    this.scene = new THREE.Scene();
    const pm = new THREE.PMREMGenerator(r);
    this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.9;

    this.camera = new THREE.PerspectiveCamera(32, 1, 0.5, 600);
    this.scene.add(new THREE.HemisphereLight(0xdfe9e2, 0x0b0f0d, 0.35));
    const key = this.key = new THREE.DirectionalLight(0xffffff, 1.6);
    key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0005; key.shadow.normalBias = 0.02;
    this.scene.add(key, key.target);
    const rim = new THREE.DirectionalLight(0xb7f0c0, 0.5); rim.position.set(-30, 20, -40); this.scene.add(rim);

    this.ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.ShadowMaterial({ opacity: 0.35 }));
    this.ground.rotation.x = -Math.PI / 2; this.ground.receiveShadow = true;
    this.scene.add(this.ground);

    const c = this.controls = new OrbitControls(this.camera, r.domElement);
    c.enableDamping = true; c.dampingFactor = 0.08; c.autoRotate = this.opts.autoRotate; c.autoRotateSpeed = 0.8;
    c.minDistance = 8; c.maxDistance = 140;
    c.enabled = this.opts.interactive;
    if (!this.opts.interactive) { r.domElement.style.touchAction = 'auto'; r.domElement.style.pointerEvents = 'none'; }

    this.lib = new MaterialLibrary();
    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();

    // camada de rótulos
    this.labelLayer = document.createElement('div');
    this.labelLayer.className = 'label-layer';
    container.appendChild(this.labelLayer);
    this.labels = new Map();

    if (this.opts.interactive) this._bindPointer();
    this._resize = () => this.resize();
    new ResizeObserver(this._resize).observe(container);
    this.resize();

    this.visible = true;
    new IntersectionObserver(([e]) => { this.visible = e.isIntersecting; }).observe(container);
    this.clock = new THREE.Clock();
    this.renderer.setAnimationLoop(() => this._tick());
  }

  resize() {
    const w = this.container.clientWidth || 300, h = this.container.clientHeight || 300;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
  }

  setModel(cfg) {
    if (this.board) {
      this.scene.remove(this.board.root);
      this.board.root.traverse(o => { if (o.geometry) o.geometry.dispose(); });
      this.lib.dispose();
      this.lib = new MaterialLibrary();
    }
    this.cfg = cfg;
    this.board = buildBoard(cfg, this.lib);
    if (this.low) this.spin = false;
    this.scene.add(this.board.root);
    this.lib.setDidactic(!!this._didactic);
    this.hover = this.selected = null;
    this._buildLabels();
    this.setExplode(this.explode);
    this.hidden.forEach(l => this.setLayerVisible(l, false));
    if (this._ox) this.setOxidation(this._ox, this.electrolyte);
    this._refreshHighlight();
    this.setFlow(this.flowMode);
    this.resetCamera();
    return this.board;
  }

  // posições de câmera prontas: 'frente', 'camadas' (lateral, para a vista explodida), 'verso'
  view(name = 'frente', animate = true, { lift = 0, centered = false, zoom = 1 } = {}) {
    if (!this.board) return;
    // enquadra a placa no estado atual (inclui a vista explodida)
    const b = new THREE.Box3().setFromObject(this.board.root), ctr = b.getCenter(new THREE.Vector3());
    const size = b.getSize(new THREE.Vector3());
    const narrow = this.camera.aspect < 1;
    const dist = Math.max(size.x, size.y * 1.6, size.z) * (narrow ? 2.4 : name === 'camadas' ? 1.9 : 1.6) + 10;
    const tgt = ctr.clone(); if (!narrow && this.opts.interactive && !centered) tgt.x += size.x * 0.1;
    const dir = { frente: [0.36, 0.3, 0.88], camadas: [0.85, 0.5, 0.6], verso: [-0.25, 0.3, -0.95] }[name] || [0.36, 0.3, 0.88];
    const v = new THREE.Vector3(...dir).normalize().multiplyScalar(dist * zoom);
    const pos = tgt.clone().add(v);
    if (lift) { const off = new THREE.Vector3(0, -dist * lift, 0); tgt.add(off); pos.add(off); }
    this._flyTo(pos, tgt, animate ? 700 : 0);
  }

  // aproxima a câmera de uma peça (usado no tour guiado)
  focus(comp, { dir = [0.35, 0.32, 0.88], scale = 2.4, min = 8, dur = 1100, lift = 0 } = {}) {
    const g = this.board?.groups.get(comp); if (!g) return;
    const b = new THREE.Box3();
    g.children.forEach(c => { if (c.visible) b.expandByObject(c); });
    if (b.isEmpty()) return;
    const ctr = b.getCenter(new THREE.Vector3()), size = b.getSize(new THREE.Vector3());
    const narrow = this.camera.aspect < 1;
    const dist = Math.max(min, Math.max(size.x, size.y * 1.3) * scale) * (narrow ? 1.6 : 1);
    const pos = ctr.clone().add(new THREE.Vector3(...dir).normalize().multiplyScalar(dist));
    // "lift": desloca o enquadramento para a peça ficar acima da legenda do tour
    if (lift) {
      const fwd = ctr.clone().sub(pos).normalize();
      const up = new THREE.Vector3(0, 1, 0).sub(fwd.clone().multiplyScalar(fwd.y)).normalize();
      const off = up.multiplyScalar(-dist * lift);
      ctr.add(off); pos.add(off);
    }
    this._flyTo(pos, ctr, dur);
  }

  // esconde um conjunto de peças (além das camadas desligadas)
  setHidden(set) {
    this.hiddenComps = set || new Set();
    if (!this.board) return;
    this.board.groups.forEach((g, comp) => {
      const layerOff = [...this.hidden].some(l => (LAYERS[l] || []).includes(comp));
      g.visible = !layerOff && !this.hiddenComps.has(comp);
    });
  }

  _flyTo(pos, tgt, dur = 700) {
    if (!dur) { this.camera.position.copy(pos); this.controls.target.copy(tgt); this.controls.update(); this._fly = null; return; }
    const p0 = this.camera.position.clone(), t0 = this.controls.target.clone(), start = performance.now();
    this._fly = now => {
      const k = Math.min(1, (now - start) / dur), e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      this.camera.position.lerpVectors(p0, pos, e); this.controls.target.lerpVectors(t0, tgt, e);
      if (k >= 1) this._fly = null;
    };
  }

  resetCamera() {
    const b = this.board.bounds, ctr = b.getCenter(new THREE.Vector3());
    const L = this.board.dims.L;
    const narrow = this.camera.aspect < 1;
    const dist = L * (narrow ? 2.6 : 1.75) + 10;
    // desloca o alvo para a direita, deixando o modelo à esquerda do painel de controles
    const tgt = ctr.clone(); if (!narrow && this.opts.interactive) tgt.x += L * 0.12;
    this.controls.target.copy(tgt);
    this.camera.position.set(tgt.x + dist * 0.36, tgt.y + dist * 0.3, tgt.z + dist * 0.88);
    this.ground.position.y = b.min.y - 0.02;
    this.key.position.set(ctr.x + 25, ctr.y + 45, ctr.z + 35);
    this.key.target.position.copy(ctr);
    const s = this.key.shadow.camera; const ext = L * 0.9 + 6;
    s.left = -ext; s.right = ext; s.top = ext; s.bottom = -ext; s.near = 1; s.far = 160; s.updateProjectionMatrix();
    this.controls.update();
  }

  setExplode(e) {
    this.explode = e;
    if (!this.board) return;
    applyExplode(this.board, e);
    // carenagem e ventoinhas ficam translúcidas para mostrar o interior
    this.lib.setFade(new Set(['shroud', 'fan', 'blower-fan']), 1 - Math.min(1, e * 2) * 0.72);
  }

  setLayerVisible(layer, on) {
    if (on) this.hidden.delete(layer); else this.hidden.add(layer);
    if (!this.board) return;
    (LAYERS[layer] || []).forEach(comp => { const g = this.board.groups.get(comp); if (g) g.visible = on; });
  }

  setDidactic(on) { this._didactic = on; this.lib.setDidactic(on); }
  setSpin(on) { this.spin = on; }
  setAutoRotate(on) { this.controls.autoRotate = on; }

  setPinned(set) { this.pinned = set && set.size ? set : null; this._refreshHighlight(); }
  select(comp) { this.selected = comp; this._refreshHighlight(); if (this.opts.onSelect) this.opts.onSelect(comp); }
  _refreshHighlight() {
    const s = new Set(this.pinned || []);
    if (this.hover) s.add(this.hover);
    if (this.selected) s.add(this.selected);
    this.lib.setHighlight(s, this.riskMap);
  }

  // vista de risco: map { peça: 'alto' | 'medio' | 'baixo' } ou null para desligar
  setRiskView(riskByComp) {
    if (!riskByComp) this.riskMap = null;
    else {
      const col = { alto: new THREE.Color('#ff2a2a'), medio: new THREE.Color('#ff9a1a') };
      // o PCB e os capacitores minúsculos não brilham (cobririam a placa inteira de vermelho)
      const skip = new Set(['pcb', 'mlcc']);
      this.riskMap = new Map(Object.entries(riskByComp).filter(([k, r]) => col[r] && !skip.has(k)).map(([k, r]) => [k, col[r]]));
    }
    this._refreshHighlight();
  }

  // ---------- fluxo de energia / calor ----------
  setFlow(mode = 'none') {
    this.flowMode = mode;
    if (this._flowObjs) { this._flowObjs.forEach(o => { this.scene.remove(o.mesh); o.mesh.geometry.dispose(); o.mesh.material.dispose(); }); }
    this._flowObjs = [];
    if (!this.board || mode === 'none') return;
    const make = (list, colors, perCurve, size, speed) => {
      if (!list.length) return;
      const n = list.length * perCurve;
      const mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(size, 8, 6), new THREE.MeshBasicMaterial({ toneMapped: false, depthTest: false, transparent: true, opacity: 0.95 }), n);
      mesh.renderOrder = 20; mesh.frustumCulled = false;
      const parts = [];
      list.forEach((f, ci) => { for (let k = 0; k < perCurve; k++) parts.push({ f, t: (k / perCurve + ci * 0.137) % 1 }); });
      this.scene.add(mesh);
      this._flowObjs.push({ mesh, parts, colors, speed });
    };
    const per = this.low ? 8 : 18;
    if (mode === 'power' || mode === 'both') make(this.board.flows.power, [new THREE.Color('#5cc8ff'), new THREE.Color('#ffe14d')], per, 0.2, 0.3);
    if (mode === 'heat' || mode === 'both') make(this.board.flows.heat, [new THREE.Color('#ffb02e'), new THREE.Color('#ff2a1a')], per, 0.24, 0.2);
    this._updateFlow(0);
  }
  _updateFlow(dt) {
    if (!this._flowObjs?.length) return;
    const o3 = new THREE.Object3D(), c = new THREE.Color(), p = new THREE.Vector3();
    const ex = this.explode * EXPLODE_SCALE;
    for (const fo of this._flowObjs) {
      fo.parts.forEach((pt, i) => {
        pt.t = (pt.t + dt * fo.speed) % 1;
        pt.f.curve.getPointAt(pt.t, p);
        // calor: a parte que sai do chip acompanha a vista explodida aos poucos
        p.z += ex * pt.f.ez * Math.min(1, pt.t * 4);
        o3.position.copy(p);
        const s = 0.6 + 0.6 * Math.sin(Math.PI * pt.t);
        o3.scale.setScalar(s); o3.updateMatrix();
        fo.mesh.setMatrixAt(i, o3.matrix);
        // energia: azul (12 V) → amarelo (1 V); calor: laranja → vermelho e some ao sair
        c.copy(fo.colors[0]).lerp(fo.colors[1], pt.t);
        fo.mesh.setColorAt(i, c);
      });
      fo.mesh.instanceMatrix.needsUpdate = true;
      if (fo.mesh.instanceColor) fo.mesh.instanceColor.needsUpdate = true;
    }
  }

  // ---------- qualidade (modo PC fraco) ----------
  static loadLowPref() { try { return localStorage.getItem('gpu-low') === '1'; } catch { return false; } }
  setLowQuality(on, save = true) {
    this.low = on;
    this.renderer.setPixelRatio(on ? 1 : this._hiDPR);
    this.renderer.shadowMap.enabled = !on;
    this.scene.traverse(o => { if (o.material) { const ms = Array.isArray(o.material) ? o.material : [o.material]; ms.forEach(m => { m.needsUpdate = true; }); } });
    this.scene.environmentIntensity = on ? 0.7 : 0.9;
    if (on) this.spin = false;
    this.resize();
    if (this.flowMode !== 'none') this.setFlow(this.flowMode);
    if (save) { try { localStorage.setItem('gpu-low', on ? '1' : '0'); } catch { /* sem armazenamento */ } }
    if (this.opts.onQuality) this.opts.onQuality(on);
  }

  // oxidação (simulador)
  setOxidation(state, electrolyteP = 0) {
    this._ox = state; this.electrolyte = electrolyteP;
    this.lib.setOxidation(state);
    if (!this.board) return;
    for (const t of this.board.capTops) {
      if (t.geometry.type === 'SphereGeometry') { t.scale.y = 0.08 + electrolyteP * 0.85; }
      else t.userData.dz = electrolyteP * 0.3;
    }
    for (const r of this.board.residues) { r.visible = electrolyteP > 0.55; r.scale.setScalar(0.4 + (electrolyteP - 0.55) * 1.6); }
    applyExplode(this.board, this.explode);
  }

  componentsPresent() { return this.board ? [...this.board.groups.keys()] : []; }

  // ---------- rótulos ----------
  setLabels(on) { this.labelsOn = on; this.labelLayer.style.display = on ? '' : 'none'; }
  _buildLabels() {
    this.labelLayer.innerHTML = ''; this.labels.clear();
    this.board.anchors.forEach((a, comp) => {
      const el = document.createElement('button');
      el.type = 'button'; el.className = 'label3d'; el.textContent = this.opts.names[comp] || comp;
      el.addEventListener('click', () => this.select(comp));
      this.labelLayer.appendChild(el);
      this.labels.set(comp, el);
    });
    this.setLabels(this.labelsOn);
  }
  _updateLabels() {
    if (!this.labelsOn || !this.board) return;
    const w = this.container.clientWidth, h = this.container.clientHeight;
    const v = new THREE.Vector3();
    const placed = [];
    // ordena por profundidade (mais perto primeiro) e evita sobreposição
    const items = [];
    this.board.anchors.forEach((a, comp) => {
      const g = this.board.groups.get(comp);
      const el = this.labels.get(comp);
      if (!g || !g.visible) { el.style.display = 'none'; return; }
      v.copy(a.pos); v.z += a.ez * this.explode * EXPLODE_SCALE;
      v.project(this.camera);
      if (v.z > 1) { el.style.display = 'none'; return; }
      items.push({ el, x: (v.x * 0.5 + 0.5) * w, y: (-v.y * 0.5 + 0.5) * h, d: v.z, comp });
    });
    items.sort((a, b) => a.d - b.d);
    for (const it of items) {
      const clash = placed.some(p => Math.abs(p.x - it.x) < 90 && Math.abs(p.y - it.y) < 22);
      const show = !clash || it.comp === this.selected;
      it.el.style.display = show ? '' : 'none';
      if (show) { it.el.style.transform = `translate(${it.x}px, ${it.y}px) translate(-50%, -50%)`; placed.push(it); }
      it.el.classList.toggle('active', it.comp === this.selected);
    }
  }

  // ---------- ponteiro ----------
  _pick(ev) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.set(((ev.clientX - rect.left) / rect.width) * 2 - 1, -((ev.clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObject(this.board.root, true);
    for (const h of hits) {
      let o = h.object, visible = true, comp = null;
      while (o) { if (!o.visible) visible = false; if (o.userData.comp && !comp) comp = o.userData.comp; o = o.parent; }
      if (!visible || !comp) continue;
      if (o === null && h.object.material && h.object.material.transparent && !h.object.material.alphaTest) continue;
      return comp;
    }
    return null;
  }
  _bindPointer() {
    const el = this.renderer.domElement;
    let down = null, last = 0;
    el.addEventListener('pointermove', ev => {
      if (!this.board || ev.pointerType === 'touch') return;
      const now = performance.now(); if (now - last < 40) return; last = now;
      const c = this._pick(ev);
      if (c !== this.hover) {
        this.hover = c; this._refreshHighlight(); el.style.cursor = c ? 'pointer' : '';
        if (this.opts.onHover) this.opts.onHover(c);
      }
    });
    el.addEventListener('pointerleave', () => { this.hover = null; this._refreshHighlight(); if (this.opts.onHover) this.opts.onHover(null); });
    el.addEventListener('pointerdown', ev => { down = [ev.clientX, ev.clientY]; });
    el.addEventListener('pointerup', ev => {
      if (!down || !this.board) return;
      const moved = Math.hypot(ev.clientX - down[0], ev.clientY - down[1]); down = null;
      if (moved > 6) return; // foi um arraste para girar
      this.select(this._pick(ev));
    });
  }

  _tick() {
    if (!this.visible || document.hidden) return;
    const dt = Math.min(this.clock.getDelta(), 0.05);
    if (this.board && this.spin) for (const f of this.board.fans) f.rotation.z += dt * 6 * f.userData.spin;
    this._updateFlow(dt);
    // detecção automática de PC fraco: mede o FPS nos primeiros segundos
    if (!this.low && !this._fpsDone) {
      this._fpsT = (this._fpsT || 0) + dt; this._fpsN = (this._fpsN || 0) + 1;
      if (this._fpsT > 4) {
        this._fpsDone = true;
        let pref = null; try { pref = localStorage.getItem('gpu-low'); } catch { /* */ }
        if (this._fpsN / this._fpsT < 24 && pref !== '0') { this.setLowQuality(true, false); if (this.opts.onAutoLow) this.opts.onAutoLow(); }
      }
    }
    if (this._fly) this._fly(performance.now());
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
    this._updateLabels();
  }

  // captura (para testes)
  snapshot() { this.renderer.render(this.scene, this.camera); return this.renderer.domElement.toDataURL('image/png'); }
}

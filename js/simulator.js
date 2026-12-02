import { loadAll, esc } from './common.js';
import { simulate, REACTIONS } from './oxidation-model.js';

const $ = s => document.querySelector(s);
const { models } = await loadAll();

const PRESETS = [
  { nome: 'Quarto com ar-condicionado', rh: 40, temp: 45, sulfur: 0, salt: 0 },
  { nome: 'Casa comum', rh: 60, temp: 50, sulfur: 0, salt: 0 },
  { nome: 'Casa na praia', rh: 82, temp: 50, sulfur: 0, salt: 2 },
  { nome: 'Área industrial', rh: 65, temp: 50, sulfur: 2, salt: 0 },
  { nome: 'Porão úmido', rh: 92, temp: 35, sulfur: 1, salt: 0 },
  { nome: 'PC sem ventilação', rh: 55, temp: 80, sulfur: 0, salt: 0 },
];
const LEVEL = ['nenhuma', 'média', 'alta'];
const SALT = ['longe do mar', 'perto do mar', 'beira-mar'];
const MATNAMES = {
  copper: ['Cobre (Cu)', '#f07f3c'], solder: ['Solda de estanho (Sn)', '#5a9cff'], silver: ['Prata (Ag)', '#c9c9d6'],
  aluminum: ['Alumínio (Al)', '#d2dbe3'], gold: ['Contatos de ouro (Au/Ni)', '#ffd23f'], electrolyte: ['Capacitor eletrolítico', '#f2555a'],
};
const SIM_MODELS = ['rtx3060', 'era-agp', 'era-pcie', 'gtx1080fe'];

const inputs = ['rh', 'temp', 'sulfur', 'salt', 'years'].map(id => $('#' + id));
$('#presets').innerHTML = PRESETS.map((p, i) => `<button class="btn sm" data-i="${i}">${esc(p.nome)}</button>`).join('');
$('#presets').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  const p = PRESETS[b.dataset.i];
  $('#rh').value = p.rh; $('#temp').value = p.temp; $('#sulfur').value = p.sulfur; $('#salt').value = p.salt;
  if (+$('#years').value === 0) $('#years').value = 10;
  update();
});
$('#models').innerHTML = SIM_MODELS.map(id => `<button class="btn sm" data-id="${id}">${esc(models.find(m => m.id === id).nome.replace(/\s*\(.*\)/, '').replace('Founders Edition', 'FE'))}</button>`).join('');

// ---------- 3D ----------
let viewer = null;
const { Viewer, webglAvailable } = await import('./viewer/viewer.js');
if (webglAvailable()) {
  viewer = new Viewer($('#viewer'), { autoRotate: false });
  window.__viewer = viewer;
} else $('#viewer').insertAdjacentHTML('beforeend', '<div class="viewer-msg">Seu navegador não suporta WebGL; os gráficos ao lado continuam funcionando.</div>');

function setModel(id) {
  document.querySelectorAll('#models button').forEach(b => b.classList.toggle('primary', b.dataset.id === id));
  if (!viewer) return;
  viewer.setModel(models.find(m => m.id === id));
  applyInside();
  update();
}
function applyInside() { viewer?.setLayerVisible('interior', !$('#inside').checked); }
$('#models').addEventListener('click', e => { const b = e.target.closest('button'); if (b) setModel(b.dataset.id); });
$('#inside').addEventListener('change', applyInside);

// ---------- cálculo ----------
function update() {
  const c = { rh: +$('#rh').value, temp: +$('#temp').value, sulfur: +$('#sulfur').value / 2, salt: +$('#salt').value / 2, years: +$('#years').value };
  $('#rh-v').textContent = c.rh + '%';
  $('#temp-v').textContent = c.temp + ' °C';
  $('#sulfur-v').textContent = LEVEL[$('#sulfur').value];
  $('#salt-v').textContent = SALT[$('#salt').value];
  $('#years-v').textContent = String(c.years).replace('.', ',') + (c.years === 1 ? ' ano' : ' anos');
  const r = simulate(c);

  $('#bars').innerHTML = Object.entries(MATNAMES).map(([k, [n, col]]) => {
    const v = Math.round(r[k] * 100);
    return `<div class="row"><span>${n}</span><div class="track" role="progressbar" aria-valuenow="${v}" aria-valuemin="0" aria-valuemax="100" aria-label="${n}"><div class="fill" style="width:${v}%;background:${col}"></div></div><span class="pct">${v}%</span></div>`;
  }).join('');

  const active = REACTIONS.map(x => ({ ...x, active: x.on(r, c) }));
  active.sort((a, b) => b.active - a.active);
  $('#reactions').innerHTML = active.map(x => `<div class="reaction ${x.active ? '' : 'off'}"><span class="small">${esc(x.txt)}</span><div class="eq">${esc(x.eq)}</div></div>`).join('');

  const parts = [];
  if (c.years === 0) parts.push('Placa nova. Arraste o controle de <b>tempo</b> ou escolha um cenário.');
  else {
    parts.push(`Neste ambiente, a reação é <b>${r.factors.fT.toFixed(1).replace('.', ',')}×</b> mais rápida pela temperatura e o fator de umidade é <b>${r.factors.fUR.toFixed(2).replace('.', ',')}</b>.`);
    parts.push(`Um capacitor eletrolítico comum duraria cerca de <b>${r.capLifeYears >= 50 ? 'mais de 50' : Math.round(r.capLifeYears)} anos</b> a ${c.temp} °C.`);
    if (r.copper > 0.6) parts.push(r.copperKind === 'patina' ? 'O cobre exposto já está esverdeado (pátina).' : r.copperKind === 'sulfide' ? 'O cobre exposto está preto (sulfeto de cobre).' : 'O cobre exposto está bem escurecido.');
    if (c.rh < 45 && c.salt === 0 && c.sulfur === 0) parts.push('Ar seco e limpo: o melhor cenário para a placa.');
  }
  $('#diag').innerHTML = parts.join(' ');

  viewer?.setOxidation({
    copper: { p: r.copper, kind: r.copperKind }, solder: r.solder, gold: r.gold, aluminum: r.aluminum, silver: r.silver,
  }, r.electrolyte);
}
inputs.forEach(i => i.addEventListener('input', update));

// animação do tempo
let anim = null;
$('#play').addEventListener('click', () => {
  if (anim) { cancelAnimationFrame(anim); anim = null; $('#play').textContent = '▶ Animar o tempo'; return; }
  const y = $('#years'); if (+y.value >= 20) y.value = 0;
  $('#play').textContent = '❚❚ Pausar';
  let last = performance.now();
  const step = now => {
    const dt = (now - last) / 1000; last = now;
    y.value = Math.min(20, +y.value + dt * 2.5); update();
    if (+y.value >= 20) { anim = null; $('#play').textContent = '▶ Animar o tempo'; return; }
    anim = requestAnimationFrame(step);
  };
  anim = requestAnimationFrame(step);
});

setModel('rtx3060');

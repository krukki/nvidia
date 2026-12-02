import { loadAll, esc, fmtMem, fmtNum, modelForGpu } from './common.js';
import { renderComponent } from './component-info.js';

const $ = s => document.querySelector(s);

const GROUPS = [
  ['Gerações antigas', ['era-agp', 'era-pcie']],
  ['Pascal · GTX 10', 'pascal'], ['Turing · GTX 16 / RTX 20', 'turing'], ['Ampere · RTX 30', 'ampere'],
  ['Ada · RTX 40', 'ada'], ['Blackwell · RTX 50', 'blackwell'],
];

const data = await loadAll().catch(err => { $('#model-name').textContent = 'Erro ao carregar os dados'; throw err; });
const { gpus, archs, models, comps, elements } = data;
const elBySym = Object.fromEntries(elements.map(e => [e.s, e]));
const names = Object.fromEntries(Object.entries(comps).map(([k, v]) => [k, v.nome.replace(/\s*\(.*?\)\s*/g, ' ').trim()]));
const params = new URLSearchParams(location.search);

let current = null;
let viewer = null;

// ---------- seletor de modelos ----------
const picker = $('#picker');
for (const [label, sel] of GROUPS) {
  const list = Array.isArray(sel) ? sel.map(id => models.find(m => m.id === id)) : models.filter(m => m.arq === sel && !m.id.startsWith('era'));
  const g = document.createElement('div'); g.className = 'mp-group';
  g.innerHTML = `<span>${label}</span><div>${list.map(m => `<button class="mp-btn" data-id="${m.id}" aria-pressed="false">${esc(m.nome.replace(/\s*\(.*\)/, '').replace('Founders Edition', 'FE'))}</button>`).join('')}</div>`;
  picker.appendChild(g);
}
picker.addEventListener('click', e => { const b = e.target.closest('.mp-btn'); if (b) { params.delete('gpu'); showModel(b.dataset.id, true); } });

// ---------- 3D ----------
const box = $('#viewer');
const { Viewer, webglAvailable } = await import('./viewer/viewer.js');
if (!webglAvailable()) {
  box.insertAdjacentHTML('beforeend', '<div class="viewer-msg"><div><b>Seu navegador não suporta WebGL.</b><br>Os textos de cada peça continuam disponíveis abaixo.</div></div>');
} else {
  viewer = new Viewer(box, { names, onSelect: id => showComponent(id) });
  window.__viewer = viewer; // usado nos testes automatizados
}

// ---------- controles ----------
let autoView = true;
$('#explode').addEventListener('input', e => {
  const v = e.target.value / 100; $('#explode-v').textContent = e.target.value + '%';
  viewer?.setExplode(v);
  if (v > 0 && autoView) { autoView = false; viewer?.view('camadas'); }
});
document.querySelectorAll('[data-view]').forEach(b => b.addEventListener('click', () => { autoView = false; viewer?.view(b.dataset.view); }));
document.querySelectorAll('[data-layer]').forEach(c => c.addEventListener('change', () => viewer?.setLayerVisible(c.dataset.layer, c.checked)));
$('#labels').addEventListener('change', e => viewer?.setLabels(e.target.checked));
$('#spin').addEventListener('change', e => viewer?.setSpin(e.target.checked));
$('#didactic').addEventListener('change', async e => {
  viewer?.setDidactic(e.target.checked);
  const lg = $('#legend'); lg.hidden = !e.target.checked;
  if (!lg.childElementCount) {
    const { DIDACTIC } = await import('./viewer/materials.js');
    lg.innerHTML = DIDACTIC.map(d => `<div><i style="background:${d.cor}"></i>${esc(d.nome)}</div>`).join('');
  }
});
$('#tb-toggle').addEventListener('click', () => {
  const t = $('#toolbar'); const c = t.classList.toggle('collapsed'); $('#tb-toggle').setAttribute('aria-expanded', !c);
});
if (matchMedia('(max-width: 700px)').matches) { $('#toolbar').classList.add('collapsed'); $('#tb-toggle').setAttribute('aria-expanded', 'false'); }

// ---------- painel ----------
function showOverview() {
  const m = current;
  const a = archs.find(x => x.id === m.arq);
  $('#info').innerHTML = `
    <span class="cat">${esc(a.nome)} · ${esc(a.anos)}</span>
    <h2>${esc(m.nome)}</h2>
    <p>${esc(m.desc)}</p>
    <h4>Repare nisto</h4>
    <ul>${m.destaques.map(d => `<li>${esc(d)}</li>`).join('')}</ul>
    <div class="callout tip"><strong>Como usar</strong>Clique em qualquer peça do modelo, ou escolha uma na lista abaixo do 3D. Use a <b>vista explodida</b> para separar as camadas e ver a GPU, a pasta térmica e as esferas de solda.</div>`;
}
function showComponent(id) {
  document.querySelectorAll('#comp-index button').forEach(b => b.classList.toggle('on', b.dataset.id === id));
  if (!id) { showOverview(); return; }
  renderComponent($('#info'), id, comps[id], elBySym, { onClose: () => viewer ? viewer.select(null) : showComponent(null) });
  if (matchMedia('(max-width: 1020px)').matches) $('#info').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function showModel(id, push = false) {
  const m = models.find(x => x.id === id) || models.find(x => x.id === 'gtx1080fe');
  current = m;
  const a = archs.find(x => x.id === m.arq);
  document.querySelectorAll('.mp-btn').forEach(b => b.setAttribute('aria-pressed', b.dataset.id === m.id));
  document.querySelector(`.mp-btn[data-id="${m.id}"]`)?.scrollIntoView({ block: 'nearest', inline: 'center' });
  $('#model-name').textContent = m.nome;
  $('#model-sub').textContent = `Arquitetura ${a.nome} (${a.anos}) · representa: ${m.exemplos}`;
  $('#vt-name').textContent = m.nome; $('#vt-ex').textContent = a.nome + ' · ' + a.processo;
  document.title = `${m.nome} em 3D · GPU por Dentro`;

  if (viewer) viewer.setModel(m);
  autoView = true;
  if (viewer && viewer.explode > 0) { autoView = false; viewer.view('camadas', false); }
  const present = new Set(viewer ? viewer.componentsPresent() : Object.keys(comps));

  // índice de peças
  const order = ['pcb', 'gpu-die', 'gpu-substrate', 'bga', 'vram', 'vrm-mosfet', 'choke', 'cap-polymer', 'cap-electrolytic', 'mlcc', 'bios', 'power-connector', 'gold-fingers', 'sli', 'display-io', 'bracket', 'thermal-paste', 'liquid-metal', 'thermal-pad', 'coldplate', 'vapor-chamber', 'heatpipe', 'fins', 'fan', 'blower-fan', 'shroud', 'backplate'];
  $('#comp-index').innerHTML = order.map(k => `<button data-id="${k}" class="${present.has(k) ? '' : 'absent'}">${esc(names[k])}</button>`).join('');

  // sobre o modelo e a arquitetura
  $('#about-model').innerHTML = `
    <div class="card"><span class="eyebrow">Arquitetura</span><h3>${esc(a.nome)}</h3><p class="muted small">${esc(a.series)} · ${esc(a.processo)} · ${esc(a.interface)}</p><p>${esc(a.resumo)}</p>
      <ul>${a.inovacoes.map(i => `<li>${esc(i)}</li>`).join('')}</ul></div>
    <div class="card"><span class="eyebrow">Sobre este modelo 3D</span>
      <p>Este modelo é <b>representativo</b>: ele segue o projeto de referência (Founders Edition, quando existe) e as proporções reais aproximadas. As placas de outros fabricantes (ASUS, MSI, Gigabyte...) têm coolers e PCBs diferentes.</p>
      <p class="muted small">Medidas aproximadas: ${m.cooler.len} cm de comprimento, ${m.cooler.slots} slot(s), ${m.vram.n} chips de ${esc(m.vram.type)}, ${m.vrm} fases de VRM.</p></div>`;

  // placas representadas
  const list = gpus.filter(g => modelForGpu(g, archs) === m.id);
  $('#cards-title').textContent = `Placas representadas por este modelo (${list.length})`;
  $('#cards tbody').innerHTML = list.map(g => `<tr data-gpu="${esc(g.nome)}"><td>${esc(g.nome)}${g.obs ? ` <span class="tag">${esc(g.obs)}</span>` : ''}</td><td>${g.ano}</td><td class="num">${fmtNum(g.nucleos)}</td><td class="num">${fmtMem(g.mem)} ${esc(g.tipoMem)}</td><td class="num">${g.bits}-bit</td><td class="num">${g.tdp ? g.tdp + ' W' : '—'}</td></tr>`).join('');

  // veio do catálogo?
  const gname = params.get('gpu');
  const fg = $('#from-gpu');
  if (gname) {
    fg.hidden = false;
    fg.innerHTML = `Você escolheu a <b>${esc(gname)}</b>. Ela é representada por este modelo${m.id.startsWith('era') ? ' de época: as proporções e componentes são típicos da geração, não idênticos à placa' : ''}.`;
  } else fg.hidden = true;

  applyPin();
  showOverview();
  if (push) {
    const u = new URL(location.href); u.searchParams.set('modelo', m.id); u.searchParams.delete('arq');
    if (!params.get('gpu')) u.searchParams.delete('gpu');
    history.replaceState(null, '', u);
  }
}

$('#comp-index').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (viewer) {
    // garante que a peça esteja visível
    viewer.select(b.dataset.id);
    box.scrollIntoView({ behavior: 'smooth', block: 'center' });
  } else showComponent(b.dataset.id);
});

// destacar elemento químico (vindo da tabela periódica)
function applyPin() {
  const sym = params.get('destacar');
  const ban = $('#pin-banner');
  if (!sym || !elBySym[sym]) { ban.hidden = true; viewer?.setPinned(null); return; }
  const set = new Set(Object.entries(comps).filter(([, c]) => c.elementos.includes(sym)).map(([k]) => k));
  viewer?.setPinned(set);
  const present = new Set(viewer ? viewer.componentsPresent() : []);
  const here = [...set].filter(k => present.has(k)).map(k => names[k]);
  ban.hidden = false;
  ban.innerHTML = `<strong>Destacando: ${esc(elBySym[sym].nome)} (${sym})</strong>Peças deste modelo que contêm ${esc(elBySym[sym].nome.toLowerCase())}: ${here.length ? esc(here.join(', ')) : 'nenhuma visível'}. <button class="btn sm" id="unpin" style="margin-left:8px">Limpar destaque</button>`;
  $('#unpin').addEventListener('click', () => { params.delete('destacar'); const u = new URL(location.href); u.searchParams.delete('destacar'); history.replaceState(null, '', u); applyPin(); });
}

// ---------- início ----------
let start = params.get('modelo');
if (!start && params.get('arq')) start = archs.find(a => a.id === params.get('arq'))?.modelo;
if (!start && params.get('gpu')) { const g = gpus.find(x => x.nome === params.get('gpu')); if (g) start = modelForGpu(g, archs); }
showModel(start || 'gtx1080fe');
const peca = params.get('peca');
if (peca && comps[peca]) viewer ? viewer.select(peca) : showComponent(peca);

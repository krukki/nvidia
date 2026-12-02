import { loadAll, esc, fmtMem, fmtNum, modelForGpu } from './common.js';
import { renderComponent } from './component-info.js';

const $ = s => document.querySelector(s);

const GROUPS = [
  ['★ Destaque', ['rtx3060']],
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
  if (!touring && matchMedia('(max-width: 1020px)').matches) $('#info').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function showModel(id, push = false) {
  const m = models.find(x => x.id === id) || models.find(x => x.id === 'rtx3060');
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

// ---------- apresentação: tour guiado ----------
const COOLER = ['shroud', 'fan', 'blower-fan', 'fins', 'heatpipe', 'coldplate', 'vapor-chamber', 'midplate'];
const TIM = ['thermal-paste', 'liquid-metal', 'thermal-pad'];
const BACK = [-0.25, 0.3, -0.92], IO = [-0.92, 0.25, 0.35], BELOW = [0.25, -0.45, 0.86];
const TOUR = [
  { intro: true, view: 'frente' },
  { comp: 'shroud', scale: 1.1 },
  { comp: 'fan', scale: 1.5 },
  { comp: 'blower-fan', hide: ['shroud'], scale: 2 },
  { comp: 'fins', hide: ['shroud', 'fan', 'blower-fan'], scale: 1.1 },
  { comp: 'heatpipe', hide: ['shroud', 'fan', 'blower-fan', 'fins'], scale: 1.2 },
  { comp: 'vapor-chamber', hide: ['shroud', 'fan', 'blower-fan', 'fins', 'heatpipe'], scale: 2 },
  { comp: 'coldplate', hide: ['shroud', 'fan', 'blower-fan', 'fins', 'heatpipe', 'midplate'], scale: 2.4 },
  { comp: 'midplate', hide: ['shroud', 'fan', 'blower-fan', 'fins', 'heatpipe', 'coldplate'], scale: 1.2 },
  { comp: 'thermal-pad', hide: COOLER, scale: 1.4 },
  { comp: 'thermal-paste', hide: COOLER, scale: 3.2 },
  { comp: 'liquid-metal', hide: COOLER, scale: 3.2 },
  { comp: 'gpu-die', hide: [...COOLER, ...TIM], scale: 3.2 },
  { comp: 'gpu-substrate', hide: [...COOLER, ...TIM], scale: 2.4 },
  { comp: 'bga', hide: [...COOLER, ...TIM, 'vram', 'mlcc'], explode: 0.7, dir: [0.95, 0.28, 0.32], scale: 1.5 },
  { comp: 'vram', hide: [...COOLER, ...TIM], scale: 1.6 },
  { comp: 'vrm-mosfet', hide: [...COOLER, ...TIM], scale: 1.6 },
  { comp: 'choke', hide: [...COOLER, ...TIM], scale: 1.6 },
  { comp: 'cap-polymer', hide: [...COOLER, ...TIM], scale: 1.3 },
  { comp: 'cap-electrolytic', hide: [...COOLER, ...TIM], scale: 1.3 },
  { comp: 'mlcc', hide: [...COOLER, ...TIM], scale: 0.8 },
  { comp: 'bios', hide: [...COOLER, ...TIM], scale: 6, min: 5 },
  { comp: 'power-connector', hide: [...COOLER, ...TIM], scale: 2.2 },
  { comp: 'pcb', hide: [...COOLER, ...TIM], scale: 1.1 },
  { comp: 'gold-fingers', dir: BELOW, scale: 1.4 },
  { comp: 'sli', scale: 2 },
  { comp: 'display-io', dir: IO, scale: 1.6 },
  { comp: 'bracket', dir: IO, scale: 1.2 },
  { comp: 'backplate', dir: BACK, scale: 1.1 },
  { comp: 'x-bracket', dir: BACK, scale: 2 },
  { outro: true, explode: 0.85, view: 'camadas' },
];
const strip = h => h.replace(/<[^>]+>/g, '');
const firstSentence = t => { const m = strip(t).match(/^.*?[.!?](\s|$)/); return m ? m[0].trim() : strip(t); };
let touring = false, tourSteps = [], tourI = 0, tourTimer = null;
const tourEl = $('#tour');

window.__tourGo = i => tourGo(i); // usado nos testes automatizados
function tourGo(i) {
  tourI = Math.max(0, Math.min(tourSteps.length - 1, i));
  const st = tourSteps[tourI];
  const ex = st.explode || 0;
  viewer.setExplode(ex); $('#explode').value = Math.round(ex * 100); $('#explode-v').textContent = Math.round(ex * 100) + '%';
  viewer.setHidden(new Set(st.hide || []));
  let title, text, ox = '', cat = '';
  if (st.intro) { title = current.nome; text = current.desc; cat = archs.find(a => a.id === current.arq).nome; }
  else if (st.outro) { title = 'Vista explodida'; text = 'Todas as camadas separadas: do backplate e do PCB, passando pela GPU, pela pasta térmica e pela base de cobre, até as aletas, as ventoinhas e a carenagem.'; cat = 'Resumo'; }
  else { const c = comps[st.comp]; title = c.nome; text = c.oque; cat = c.cat; ox = '<b>Oxidação:</b> ' + firstSentence(c.oxid.efeito); }
  if (st.comp) { viewer.selected = st.comp; viewer._refreshHighlight(); showComponent(st.comp); viewer.focus(st.comp, { dir: st.dir, scale: st.scale, min: st.min, lift: box.clientHeight > 500 ? 0.12 : 0.2 }); }
  else { viewer.selected = null; viewer._refreshHighlight(); showOverview(); viewer.view(st.view || 'frente', true, { lift: 0.13, centered: true }); }
  $('#tour-step').textContent = `${tourI + 1} / ${tourSteps.length}`;
  $('#tour-cat').textContent = cat;
  $('#tour-title').textContent = title;
  $('#tour-text').innerHTML = text;
  $('#tour-ox').innerHTML = ox;
  $('#tour-progress').style.width = ((tourI + 1) / tourSteps.length * 100) + '%';
  $('#tour-prev').disabled = tourI === 0;
  $('#tour-next').textContent = tourI === tourSteps.length - 1 ? 'Concluir ✓' : 'Próximo →';
}
function tourStart() {
  if (!viewer) return;
  const present = new Set(viewer.componentsPresent());
  tourSteps = TOUR.filter(st => !st.comp || present.has(st.comp));
  touring = true; autoView = false;
  box.classList.add('touring'); tourEl.hidden = false;
  if (box.requestFullscreen && !document.fullscreenElement) box.requestFullscreen().catch(() => {});
  tourGo(0);
}
function tourStop() {
  touring = false; tourAuto(false);
  box.classList.remove('touring'); tourEl.hidden = true;
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  viewer.setHidden(new Set());
  viewer.setExplode(0); $('#explode').value = 0; $('#explode-v').textContent = '0%';
  viewer.select(null); viewer.view('frente');
}
function tourAuto(on) {
  clearInterval(tourTimer); tourTimer = null;
  if (on) tourTimer = setInterval(() => { if (tourI >= tourSteps.length - 1) tourAuto(false); else tourGo(tourI + 1); }, 9000);
  $('#tour-auto').textContent = on ? '⏸ Pausar' : '⏵ Automático';
}
$('#tour-start').addEventListener('click', tourStart);
$('#tour-next').addEventListener('click', () => tourI >= tourSteps.length - 1 ? tourStop() : tourGo(tourI + 1));
$('#tour-prev').addEventListener('click', () => tourGo(tourI - 1));
$('#tour-exit').addEventListener('click', tourStop);
$('#tour-auto').addEventListener('click', () => tourAuto(!tourTimer));
$('#fullscreen').addEventListener('click', () => {
  if (document.fullscreenElement) document.exitFullscreen(); else box.requestFullscreen?.().catch(() => {});
});
document.addEventListener('keydown', e => {
  if (!touring) return;
  if (e.key === 'ArrowRight' || e.key === ' ' || e.key === 'PageDown') { e.preventDefault(); tourI >= tourSteps.length - 1 ? tourStop() : tourGo(tourI + 1); }
  else if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); tourGo(tourI - 1); }
  else if (e.key === 'Escape') tourStop();
});
document.addEventListener('fullscreenchange', () => setTimeout(() => viewer?.resize(), 50));
if (!viewer) $('#tour-start').disabled = true;

// ---------- início ----------
let start = params.get('modelo');
if (!start && params.get('arq')) start = archs.find(a => a.id === params.get('arq'))?.modelo;
if (!start && params.get('gpu')) { const g = gpus.find(x => x.nome === params.get('gpu')); if (g) start = modelForGpu(g, archs); }
showModel(start || 'rtx3060');
const peca = params.get('peca');
if (peca && comps[peca]) viewer ? viewer.select(peca) : showComponent(peca);

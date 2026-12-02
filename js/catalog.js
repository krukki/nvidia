import { loadAll, esc, fmtMem, fmtNum } from './common.js';

const { gpus, archs } = await loadAll();
const archById = Object.fromEntries(archs.map((a, i) => [a.id, { ...a, i }]));
const $ = s => document.querySelector(s);

const fArq = $('#f-arq'), fMem = $('#f-mem'), q = $('#q');
archs.forEach(a => fArq.insertAdjacentHTML('beforeend', `<option value="${a.id}">${esc(a.nome)} (${esc(a.anos)})</option>`));
const memOrder = ['SDR', 'DDR', 'DDR2', 'DDR3', 'GDDR3', 'GDDR5', 'GDDR5X', 'GDDR6', 'GDDR6X', 'GDDR7'];
memOrder.filter(m => gpus.some(g => g.tipoMem === m)).forEach(m => fMem.insertAdjacentHTML('beforeend', `<option>${m}</option>`));

// filtros vindos da URL (ex.: catalogo.html?arq=pascal)
const p = new URLSearchParams(location.search);
if (p.get('arq')) fArq.value = p.get('arq');
if (p.get('q')) q.value = p.get('q');

let sortK = 'ano', sortDir = 1;
const iface = g => g.interface || archById[g.arq].interface;

function render() {
  const text = q.value.trim().toLowerCase();
  let list = gpus.filter(g =>
    (!fArq.value || g.arq === fArq.value) &&
    (!fMem.value || g.tipoMem === fMem.value) &&
    (!text || (g.nome + ' ' + archById[g.arq].nome).toLowerCase().includes(text)));
  list.sort((a, b) => {
    let va = a[sortK], vb = b[sortK];
    if (sortK === 'arq') { va = archById[a.arq].i; vb = archById[b.arq].i; }
    if (sortK === 'interface') { va = iface(a); vb = iface(b); }
    if (va == null) return 1; if (vb == null) return -1;
    const r = typeof va === 'string' ? va.localeCompare(vb, 'pt', { numeric: true }) : va - vb;
    return (r || a.nome.localeCompare(b.nome, 'pt', { numeric: true })) * sortDir;
  });
  $('#tbl tbody').innerHTML = list.map(g => `<tr tabindex="0" data-gpu="${esc(g.nome)}">
    <td><b>${esc(g.nome)}</b>${g.obs ? ` <span class="tag">${esc(g.obs)}</span>` : ''}</td>
    <td>${esc(archById[g.arq].nome)}</td>
    <td class="num">${g.ano}</td>
    <td class="num">${g.nm} nm</td>
    <td class="num">${fmtNum(g.nucleos)}</td>
    <td class="num">${fmtMem(g.mem)} ${esc(g.tipoMem)}</td>
    <td class="num">${g.bits}-bit</td>
    <td class="num">${g.tdp ? g.tdp + ' W' : '—'}</td>
    <td>${esc(iface(g))}</td></tr>`).join('');
  $('#count').textContent = `${list.length} de ${gpus.length} placas`;
  document.querySelectorAll('#tbl th').forEach(th => {
    if (th.dataset.k === sortK) th.setAttribute('aria-sort', sortDir > 0 ? 'ascending' : 'descending'); else th.removeAttribute('aria-sort');
  });
}

document.querySelectorAll('#tbl th').forEach(th => th.addEventListener('click', () => {
  if (sortK === th.dataset.k) sortDir *= -1; else { sortK = th.dataset.k; sortDir = 1; }
  render();
}));
[q, fArq, fMem].forEach(e => e.addEventListener('input', render));
const go = tr => { location.href = `placa.html?gpu=${encodeURIComponent(tr.dataset.gpu)}`; };
$('#tbl tbody').addEventListener('click', e => { const tr = e.target.closest('tr'); if (tr) go(tr); });
$('#tbl tbody').addEventListener('keydown', e => { if (e.key === 'Enter') { const tr = e.target.closest('tr'); if (tr) go(tr); } });
render();

import { loadAll, esc } from './common.js';

const { elements, comps } = await loadAll();
const $ = s => document.querySelector(s);
const pt = $('#pt');

// posição na grade: blocos f (lantanídeos/actinídeos) em linhas separadas
function pos(e) {
  if (e.cat === 'Lantanídeo') return [e.n - 57 + 3, 9];
  if (e.cat === 'Actinídeo') return [e.n - 89 + 3, 10];
  return [e.g, e.p];
}
const cells = [];
for (const e of elements) {
  const [c, r] = pos(e);
  const b = document.createElement('button');
  b.className = 'pel' + (e.gpu ? ' gpu' : '');
  b.style.gridColumn = c; b.style.gridRow = r >= 9 ? r + 0 : r;
  b.dataset.s = e.s;
  b.title = `${e.nome} (${e.n})`;
  b.innerHTML = `<span class="z">${e.n}</span><span class="s">${e.s}</span><span class="nm">${esc(e.nome)}</span>`;
  b.addEventListener('click', () => select(e.s, true));
  pt.appendChild(b); cells.push(b);
}
// linha vazia entre o bloco principal e o bloco f, e rótulos
pt.insertAdjacentHTML('beforeend', `<div style="grid-row:8;grid-column:1/19;height:10px"></div>
  <div class="fblock-label" style="grid-row:9">57–71</div><div class="fblock-label" style="grid-row:10">89–103</div>`);

const bestModel = { Ga: 'rtx5090fe', In: 'rtx5090fe', Pb: 'era-agp', Br: 'era-agp', B: 'era-agp', Ta: 'gtx1080fe' };

function select(sym, push) {
  const e = elements.find(x => x.s === sym) || elements.find(x => x.s === 'Cu');
  cells.forEach(c => c.classList.toggle('sel', c.dataset.s === e.s));
  const used = Object.entries(comps).filter(([, c]) => c.elementos.includes(e.s));
  const d = $('#detail');
  d.innerHTML = `
    <div style="display:flex;gap:16px;align-items:center;flex-wrap:wrap">
      <div class="el-chip ${e.gpu ? '' : 'chem'}" style="width:76px;height:76px;font-size:1.8rem">${e.s}</div>
      <div><h2 style="margin:0">${esc(e.nome)}</h2><span class="muted mono small">Nº atômico ${e.n} · ${esc(e.cat)}${e.g ? ' · grupo ' + e.g : ''} · período ${e.p}</span></div>
    </div>
    ${e.gpu ? `
      <h3 style="margin-top:18px">Onde está na placa</h3><p>${esc(e.gpu.onde)}</p>
      <h3>Reação com o oxigênio</h3><div class="eq" style="white-space:normal">${esc(e.gpu.ox)}</div>
      <div class="callout"><strong>Você sabia?</strong>${esc(e.gpu.curio)}</div>
      ${used.length ? `<h3>Componentes que usam ${esc(e.nome.toLowerCase())}</h3>
        <div class="comp-index">${used.map(([k, c]) => `<a class="btn sm" href="placa.html?modelo=${bestModel[e.s] || 'gtx1080fe'}&peca=${k}">${esc(c.nome)}</a>`).join('')}</div>
        <p style="margin-top:14px"><a class="btn primary" href="placa.html?modelo=${bestModel[e.s] || 'gtx1080fe'}&destacar=${e.s}">Ver na placa em 3D →</a></p>` : ''}
    ` : `<p class="muted" style="margin-top:14px">Este elemento não é um material importante numa placa de vídeo. Os elementos em verde são.</p>`}`;
  if (push) history.replaceState(null, '', '#' + e.s);
}
select(decodeURIComponent(location.hash.slice(1)) || 'Cu', false);
window.addEventListener('hashchange', () => select(location.hash.slice(1), false));

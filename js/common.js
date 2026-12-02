// Cabeçalho, rodapé, carregamento de dados e utilidades compartilhadas.

const NAV = [
  ['index.html', 'Início'],
  ['catalogo.html', 'Catálogo'],
  ['placa.html', 'Modelos 3D'],
  ['quimica.html', 'Química'],
  ['simulador.html', 'Simulador'],
  ['tabela.html', 'Tabela periódica'],
  ['sobre.html', 'Sobre'],
];

export function renderChrome() {
  const here = (location.pathname.split('/').pop() || 'index.html');
  const header = document.querySelector('header.site-header');
  if (header) {
    header.innerHTML = `<div class="wrap">
      <a class="brand" href="index.html" aria-label="GPU por Dentro, página inicial"><span class="brand-mark" aria-hidden="true"></span>GPU por Dentro</a>
      <button class="nav-toggle" aria-expanded="false" aria-controls="nav">Menu</button>
      <nav class="nav" id="nav" aria-label="Principal">
        ${NAV.map(([h, t]) => `<a href="${h}"${h === here ? ' aria-current="page"' : ''}>${t}</a>`).join('')}
      </nav></div>`;
    const btn = header.querySelector('.nav-toggle'), nav = header.querySelector('.nav');
    btn.addEventListener('click', () => { const o = nav.classList.toggle('open'); btn.setAttribute('aria-expanded', o); });
  }
  const footer = document.querySelector('footer.site-footer');
  if (footer) {
    footer.innerHTML = `<div class="wrap">
      <div><p><b>GPU por Dentro</b>: projeto educacional sobre hardware, química e oxidação.</p>
      <p>Trabalho escolar sem afiliação com a NVIDIA. NVIDIA, GeForce, RTX e GTX e seus logotipos são marcas da NVIDIA Corporation, usados aqui apenas com fins educacionais.</p></div>
      <div><p><a href="sobre.html">Fontes e limitações</a></p><p>Modelos 3D gerados por código com <a href="https://threejs.org" rel="noopener">three.js</a> (MIT).</p></div>
    </div>`;
  }
}

const cache = {};
export function loadJSON(name) {
  cache[name] ||= fetch(`data/${name}.json`).then(r => { if (!r.ok) throw new Error(`Falha ao carregar ${name}`); return r.json(); });
  return cache[name];
}

export async function loadAll() {
  const [gpus, archs, models, comps, elements] = await Promise.all(['gpus', 'architectures', 'models', 'components', 'elements'].map(loadJSON));
  return { gpus, archs, models, comps, elements };
}

export function fmtMem(gb) {
  if (gb == null) return '—';
  // valores guardados em GB decimais: 0.032 = 32 MB, 1.536 = 1536 MB
  if (gb < 1 || (gb < 2 && !Number.isInteger(gb))) return `${Math.round(gb * 1000)} MB`;
  return `${String(+gb.toFixed(3)).replace('.', ',')} GB`;
}
export const fmtNum = n => n == null ? '—' : n.toLocaleString('pt-BR');

export function esc(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function el(html) {
  const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild;
}

// modelo 3D de uma placa do catálogo
export function modelForGpu(gpu, archs) {
  if (gpu.modelo) return gpu.modelo;
  const a = archs.find(a => a.id === gpu.arq);
  return a ? a.modelo : 'era-pcie';
}

renderChrome();

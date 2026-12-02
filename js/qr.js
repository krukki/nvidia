// Painel em tela cheia com o QR code do site, para os colegas abrirem no celular.
const SITE = 'https://krukki.github.io/nvidia/';

function loadLib() {
  if (window.qrcode) return Promise.resolve(window.qrcode);
  return new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = 'vendor/qrcode/qrcode.js';
    s.onload = () => res(window.qrcode); s.onerror = rej;
    document.head.appendChild(s);
  });
}

// endereço público: se o site estiver rodando localmente, usa o do GitHub Pages
export function publicUrl(path = '') {
  const local = /^(localhost|127\.|192\.168\.|10\.)/.test(location.hostname) || location.protocol === 'file:';
  if (local) return SITE + path;
  return path ? new URL(path, location.href).href : location.href;
}

export async function showQR(path = '', title = 'Abra no celular') {
  const qrcode = await loadLib();
  const url = publicUrl(path);
  const qr = qrcode(0, 'M'); qr.addData(url); qr.make();
  const ov = document.createElement('div');
  ov.className = 'qr-overlay'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-label', 'QR code do site');
  ov.innerHTML = `<div class="qr-card"><b>${title}</b>${qr.createSvgTag({ cellSize: 8, margin: 2, scalable: true })}<p>${url.replace(/^https?:\/\//, '')}</p></div>`;
  const close = () => { ov.remove(); document.removeEventListener('keydown', onKey, true); };
  const onKey = e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  ov.addEventListener('click', close);
  document.addEventListener('keydown', onKey, true);
  (document.fullscreenElement || document.body).appendChild(ov);
}

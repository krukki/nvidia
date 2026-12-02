// Painel com as 4 abas de um componente: O que é · Como funciona · Materiais · Oxidação
import { esc } from './common.js';

export function renderComponent(container, id, comp, elementsBySymbol, { onClose } = {}) {
  if (!comp) { container.innerHTML = ''; return; }
  const tabs = [
    ['oque', 'O que é'], ['como', 'Como funciona'], ['mat', 'Materiais'], ['ox', 'Oxidação'],
  ];
  container.innerHTML = `
    <span class="cat">${esc(comp.cat)}</span>
    <h2>${esc(comp.nome)}${comp.risco ? `<span class="risk-tag ${comp.risco}" title="Quanto a oxidação desta peça afeta o desempenho">risco ${comp.risco === 'medio' ? 'médio' : comp.risco}</span>` : ''}</h2>
    <div class="tabs" role="tablist">
      ${tabs.map(([k, t], i) => `<button role="tab" id="tab-${k}" aria-controls="pane-${k}" aria-selected="${i === 0}" class="${k === 'ox' ? 'ox' : ''}" data-k="${k}">${t}</button>`).join('')}
    </div>
    <div role="tabpanel" id="pane-oque" aria-labelledby="tab-oque"><p>${comp.oque}</p></div>
    <div role="tabpanel" id="pane-como" aria-labelledby="tab-como" hidden><p>${comp.como}</p></div>
    <div role="tabpanel" id="pane-mat" aria-labelledby="tab-mat" hidden>
      <ul class="mat-list">${comp.materiais.map(m => {
        const e = elementsBySymbol[m.s];
        return `<li><a class="el-chip" href="tabela.html#${m.s}" title="${e ? esc(e.nome) : m.s}">${m.s}</a><div><b>${e ? esc(e.nome) : m.s}</b><br><span class="muted small">${esc(m.onde)}</span></div></li>`;
      }).join('')}</ul>
    </div>
    <div role="tabpanel" id="pane-ox" aria-labelledby="tab-ox" hidden>
      <p>${comp.oxid.efeito}</p>
      ${comp.efeitoDesempenho ? `<div class="callout"><strong>Efeito no desempenho</strong>${esc(comp.efeitoDesempenho)}<br><span class="muted small">Proteção de fábrica: ${esc(comp.protecao)}</span></div>` : ''}
      <h4 style="margin-top:14px">Reações</h4>
      ${comp.oxid.reacoes.map(r => `<div class="eq">${esc(r.eq)}</div><p class="eq-desc">${esc(r.txt)}</p>`).join('')}
      <div class="callout warn"><strong>Sinais</strong>${esc(comp.oxid.sinais)}</div>
      <div class="callout tip"><strong>Prevenção</strong>${esc(comp.oxid.prevencao)}</div>
    </div>`;
  const btns = container.querySelectorAll('[role="tab"]');
  btns.forEach(b => b.addEventListener('click', () => {
    btns.forEach(x => {
      const on = x === b;
      x.setAttribute('aria-selected', on);
      container.querySelector('#pane-' + x.dataset.k).hidden = !on;
    });
  }));
  if (onClose) {
    const c = document.createElement('button');
    c.className = 'btn sm'; c.textContent = '← Voltar ao modelo'; c.style.marginTop = '14px';
    c.addEventListener('click', onClose); container.appendChild(c);
  }
}

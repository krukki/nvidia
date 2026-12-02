// Confere a consistência dos arquivos em data/. Uso: node scripts/validate-data.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = f => JSON.parse(fs.readFileSync(path.join(root, f), 'utf8'));
const errors = [];
const err = m => errors.push(m);

const gpus = read('data/gpus.json');
const archs = read('data/architectures.json');
const models = read('data/models.json');
const comps = read('data/components.json');
const elements = read('data/elements.json');

const archIds = new Set(archs.map(a => a.id));
const modelIds = new Set(models.map(m => m.id));
const syms = new Set(elements.map(e => e.s));

// placas
const seen = new Set();
for (const g of gpus) {
  if (seen.has(g.nome)) err(`placa duplicada: ${g.nome}`);
  seen.add(g.nome);
  if (!archIds.has(g.arq)) err(`${g.nome}: arquitetura desconhecida "${g.arq}"`);
  if (g.modelo && !modelIds.has(g.modelo)) err(`${g.nome}: modelo 3D desconhecido "${g.modelo}"`);
  if (!(g.ano >= 1999 && g.ano <= 2030)) err(`${g.nome}: ano inválido ${g.ano}`);
  for (const k of ['nm', 'nucleos', 'mem', 'bits']) if (!(g[k] > 0)) err(`${g.nome}: campo ${k} inválido`);
  if (g.tdp !== null && !(g.tdp > 0)) err(`${g.nome}: tdp inválido`);
  if (!g.tipoMem) err(`${g.nome}: sem tipo de memória`);
}
for (const id of ['pascal', 'turing', 'ampere', 'ada', 'blackwell'])
  for (const g of gpus.filter(x => x.arq === id)) if (!g.modelo) err(`${g.nome}: placa moderna sem modelo 3D específico`);

// arquiteturas
for (const a of archs) if (!modelIds.has(a.modelo)) err(`arquitetura ${a.id}: modelo padrão desconhecido "${a.modelo}"`);

// modelos
const COOLERS = ['fansink', 'blower', 'open', 'dual', 'fe-dual', 'flow', 'flow2'];
const POWER = ['molex', '6pin', '8pin', '12pin', '12vhpwr', '12v2x6'];
const OUTS = ['vga', 'dvi', 'svideo', 'hdmi', 'dp', 'usbc'];
for (const m of models) {
  if (!archIds.has(m.arq)) err(`modelo ${m.id}: arquitetura desconhecida`);
  if (!COOLERS.includes(m.cooler?.type)) err(`modelo ${m.id}: tipo de cooler inválido`);
  for (const p of m.power || []) if (!POWER.includes(p)) err(`modelo ${m.id}: conector "${p}" inválido`);
  for (const o of m.outputs || []) if (!OUTS.includes(o)) err(`modelo ${m.id}: saída "${o}" inválida`);
  if (!(m.pcb?.len > 0 && m.pcb?.h > 0)) err(`modelo ${m.id}: PCB sem medidas`);
  if (!(m.vram?.n > 0)) err(`modelo ${m.id}: sem memória`);
  if (!gpus.some(g => (g.modelo || archs.find(a => a.id === g.arq)?.modelo) === m.id)) err(`modelo ${m.id}: nenhuma placa do catálogo usa este modelo`);
}

// componentes usados pelo gerador 3D precisam ter conteúdo
const builder = fs.readFileSync(path.join(root, 'js/viewer/board-builder.js'), 'utf8');
const used = new Set([...builder.matchAll(/add\('([a-z0-9-]+)'/g)].map(x => x[1]));
for (const c of used) if (!comps[c]) err(`componente "${c}" aparece no 3D mas não tem texto em components.json`);
for (const [id, c] of Object.entries(comps)) {
  for (const k of ['nome', 'cat', 'oque', 'como']) if (!c[k]) err(`componente ${id}: falta "${k}"`);
  if (!c.oxid?.efeito || !c.oxid?.reacoes?.length) err(`componente ${id}: falta seção de oxidação`);
  if (!['alto', 'medio', 'baixo'].includes(c.risco)) err(`componente ${id}: risco inválido "${c.risco}"`);
  if (!c.efeitoDesempenho || !c.protecao) err(`componente ${id}: falta efeitoDesempenho/protecao`);
  for (const s of c.elementos || []) if (!syms.has(s)) err(`componente ${id}: elemento "${s}" não existe`);
  for (const m of c.materiais || []) if (!syms.has(m.s)) err(`componente ${id}: material "${m.s}" não existe`);
}

// elementos
if (elements.length !== 118) err(`a tabela periódica deveria ter 118 elementos (tem ${elements.length})`);

if (errors.length) {
  console.error(`✗ ${errors.length} problema(s):\n- ` + errors.join('\n- '));
  process.exit(1);
}
console.log(`✓ dados OK: ${gpus.length} placas, ${archs.length} arquiteturas, ${models.length} modelos 3D, ${Object.keys(comps).length} componentes, ${elements.length} elementos`);

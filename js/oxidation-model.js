// Modelo QUALITATIVO de oxidação, para fins didáticos (não é uma previsão real).
//
// Para cada material:  p = 1 − e^(−k · fT · fUR · fS · fSal · anos)
//   fT  = 2^((T − 25)/10)   → regra prática: +10 °C ≈ reação 2× mais rápida
//   fUR = depende da umidade relativa; acelera acima de ~60% (umidade crítica,
//         quando se forma uma película de água sobre o metal)
//   fS  = enxofre/poluição (H₂S, SO₂)   fSal = maresia (íons cloreto)
// Capacitor eletrolítico: vida útil dobra a cada 10 °C a menos (regra de Arrhenius).

// cenários prontos (enxofre e sal em níveis 0, 1 e 2)
export const PRESETS = [
  { nome: 'Quarto com ar-condicionado', rh: 40, temp: 45, sulfur: 0, salt: 0 },
  { nome: 'Casa comum', rh: 60, temp: 50, sulfur: 0, salt: 0 },
  { nome: 'Casa na praia', rh: 82, temp: 50, sulfur: 0, salt: 2 },
  { nome: 'Área industrial', rh: 65, temp: 50, sulfur: 2, salt: 0 },
  { nome: 'Porão úmido', rh: 92, temp: 35, sulfur: 1, salt: 0 },
  { nome: 'PC sem ventilação', rh: 55, temp: 80, sulfur: 0, salt: 0 },
];

// aplica a oxidação calculada num Viewer
export function applyToViewer(viewer, preset, years) {
  const c = { rh: preset.rh, temp: preset.temp, sulfur: preset.sulfur / 2, salt: preset.salt / 2, years };
  const r = simulate(c);
  viewer.setOxidation({ copper: { p: r.copper, kind: r.copperKind }, solder: r.solder, gold: r.gold, aluminum: r.aluminum, silver: r.silver }, r.electrolyte);
  return { r, c, active: REACTIONS.filter(x => x.on(r, c)) };
}

export function humidityFactor(rh) {
  if (rh <= 40) return 0.05;
  if (rh <= 60) return 0.05 + (rh - 40) / 20 * 0.3;
  if (rh <= 80) return 0.35 + (rh - 60) / 20 * 0.85;
  return 1.2 + (rh - 80) / 20 * 1.3;
}

const MATS = {
  copper:   { k: 0.06,  s: 3,  sal: 2.5 },
  solder:   { k: 0.035, s: 1,  sal: 3 },
  gold:     { k: 0.01,  s: 2,  sal: 4 },
  aluminum: { k: 0.004, s: 0,  sal: 12 },
  silver:   { k: 0.004, s: 20, sal: 1 },
};

export function simulate({ rh, temp, sulfur, salt, years, hoursPerDay = 6 }) {
  const fT = Math.pow(2, (temp - 25) / 10);
  const fUR = humidityFactor(rh);
  const out = {};
  for (const [name, m] of Object.entries(MATS)) {
    const rate = m.k * fT * fUR * (1 + m.s * sulfur) * (1 + m.sal * salt);
    out[name] = 1 - Math.exp(-rate * years);
  }
  // capacitor eletrolítico: 2000 h a 105 °C, dobrando a cada 10 °C a menos
  const life = 2000 * Math.pow(2, (105 - temp) / 10);
  const hours = years * 365 * hoursPerDay;
  out.electrolyte = Math.min(1, hours / life);
  out.capLifeYears = life / (365 * hoursPerDay);
  out.copperKind = sulfur >= 0.5 && sulfur * 2 >= (rh - 50) / 25 ? 'sulfide' : rh >= 65 ? 'patina' : 'oxide';
  out.factors = { fT, fUR };
  return out;
}

export const REACTIONS = [
  { id: 'cu2o', mat: 'copper', eq: '4 Cu + O₂ → 2 Cu₂O', txt: 'Cobre escurece (óxido de cobre I, avermelhado).', on: (r) => r.copper > 0.05 },
  { id: 'cuo', mat: 'copper', eq: '2 Cu + O₂ → 2 CuO', txt: 'Óxido de cobre II, preto.', on: (r) => r.copper > 0.3 },
  { id: 'patina', mat: 'copper', eq: '2 Cu + O₂ + CO₂ + H₂O → Cu₂(OH)₂CO₃', txt: 'Pátina verde: precisa de umidade alta.', on: (r, c) => r.copper > 0.35 && c.rh >= 65 },
  { id: 'cu2s', mat: 'copper', eq: '2 Cu + H₂S → Cu₂S + H₂', txt: 'Sulfetação: gases com enxofre deixam o cobre preto.', on: (r, c) => c.sulfur >= 0.5 && r.copper > 0.15 },
  { id: 'migr', mat: 'copper', eq: 'Cu → Cu²⁺ + 2 e⁻', txt: 'Migração eletroquímica: com água + íons + tensão, o cobre se dissolve e cresce em dendritas (risco de curto).', on: (r, c) => c.rh >= 75 && (c.salt > 0 || c.sulfur > 0) },
  { id: 'sno2', mat: 'solder', eq: 'Sn + O₂ → SnO₂', txt: 'A solda fica opaca; o óxido aumenta a resistência dos contatos.', on: (r) => r.solder > 0.1 },
  { id: 'ag2s', mat: 'silver', eq: '4 Ag + 2 H₂S + O₂ → 2 Ag₂S + 2 H₂O', txt: 'A prata (pasta térmica, terminais) escurece.', on: (r, c) => c.sulfur >= 0.5 },
  { id: 'al2o3', mat: 'aluminum', eq: '4 Al + 3 O₂ → 2 Al₂O₃', txt: 'Passivação: a camada fina de óxido PROTEGE o alumínio.', on: () => true },
  { id: 'alcl', mat: 'aluminum', eq: 'Al → Al³⁺ + 3 e⁻   (ataque do Cl⁻)', txt: 'Íons cloreto da maresia furam a camada protetora (corrosão por pites).', on: (r, c) => c.salt >= 0.5 },
  { id: 'ni', mat: 'gold', eq: 'Ni + ½ O₂ + H₂O → Ni(OH)₂', txt: 'O ouro não reage, mas o níquel embaixo corrói pelos poros.', on: (r) => r.gold > 0.5 },
  { id: 'cap', mat: 'electrolyte', eq: '2 Al + 3 H₂O → Al₂O₃ + 3 H₂↑', txt: 'Gás hidrogênio dentro do capacitor eletrolítico: ele estufa.', on: (r) => r.electrolyte > 0.35 },
];

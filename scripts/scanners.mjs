// Monta os dados da página /scanners/ (acessos e origens das páginas de scanners no GA4).
// Recebe as abas ga4_scanners_* da planilha base, gravadas todo dia pelo Apps Script (apps-script/scanners.gs).

export const ABAS_SCANNERS = ['ga4_scanners_diario', 'ga4_scanners_paginas', 'ga4_scanners_publico'];

const SEMANAS = 16;
const n = (v) => { const x = Number(v); return Number.isFinite(x) ? x : 0; };
const dia = (iso, d) => new Date(Date.parse(iso + 'T00:00:00Z') + d * 86400000).toISOString().slice(0, 10);
const caminho = (p) => String(p).trim().toLowerCase().replace(/\/+$/, '') || '/';

/* ---------- nomes das páginas ---------- */
const NOMES = {
  '/scanners/basico-hobby': 'Básico / Hobby',
  '/scanners/semi-profissional': 'Semi-profissional',
  '/scanners/softwares': 'Softwares',
  '/scanners/marcadores': 'Marcadores (categoria)',
  '/scanners/software-engenharia-reversa-quicksurface-pro': 'Quicksurface PRO',
  '/scanners/software-engenharia-reversa-quicksurface-solidworks': 'Quicksurface SOLIDWORKS',
  '/scanners/software-engenharia-reversa-quicksurface-lite-1-year': 'Quicksurface Lite',
  '/scanners/sistema-para-escaneamento-wireless-creality': 'Escaneamento Wireless',
  '/scanners/marcador-adesivo-adesivo-refletivo-3mm-420un': 'Marcador 3mm 420un',
  '/scanners/marcador-adesivo-adesivo-refletivo-3mm-840un': 'Marcador 3mm 840un',
  '/scanners/marcador-adesivo-refletivo-6mm-400un': 'Marcador 6mm 400un',
  '/scanners/marcador-adesivo-refletivo-6mm-800un': 'Marcador 6mm 800un',
};
const palavra = (w) => (w.length <= 2 || w === 'pro' ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1));

// Scanner novo entra sozinho: basta o endereço terminar em "cr-scan-<modelo>".
export function identificar(p) {
  const c = caminho(p);
  if (c === '/scanners' || c === '/equipamentos/scanners') return { nome: 'Categoria Scanners', tipo: 'categoria' };
  const fim = c.split('/').pop();
  const m = fim.match(/^(?:scanner-3d-)?(?:creality-)?cr-scan-(.+?)(?:-creality)?$/);
  if (m) return { nome: 'CR-Scan ' + m[1].split('-').map(palavra).join(' '), tipo: 'scanner' };
  return { nome: NOMES[c] || fim.split('-').map(palavra).join(' '), tipo: 'outra' };
}

/* ---------- origens ---------- */
export function origem(fonte, midia) {
  const f = String(fonte).toLowerCase(), m = String(midia).toLowerCase();
  if (f === 'google' && m === 'cpc') return 'Google Ads';
  if (f === 'google' && m === 'organic') return 'Google orgânico';
  if (f === '(direct)') return 'Direto';
  if (f.startsWith('(')) return 'Não identificado';
  if (/digisac|wl\.co|whatsapp|wa\.me/.test(f)) return 'WhatsApp / atendimento';
  if (/^(ig|fb)$|instagram|facebook|tiktok/.test(f) || /social/.test(m)) return 'Redes sociais';
  if (m === 'ai-assistant' || /chatgpt|claude\.ai|gemini|perplexity|copilot/.test(f)) return 'Assistentes de IA';
  return 'Outros';
}
const plataforma = (fonte, midia) => {
  const f = String(fonte).toLowerCase(), m = String(midia).toLowerCase();
  if (f === 'google' && m === 'cpc') return 'Google Ads';
  if (/^paid/.test(m) && /^(ig|fb)$|instagram|facebook/.test(f)) return 'Meta Ads';
  return null;
};

/* ---------- lugares ---------- */
const ESTADOS = { 'Sao Paulo': 'São Paulo', Parana: 'Paraná', Ceara: 'Ceará', Goias: 'Goiás', 'Espirito Santo': 'Espírito Santo', 'Federal District': 'Distrito Federal', Paraiba: 'Paraíba', Para: 'Pará', Maranhao: 'Maranhão', Piaui: 'Piauí', Amapa: 'Amapá', Rondonia: 'Rondônia' };
const CIDADES = { Brasilia: 'Brasília', Goiania: 'Goiânia', Florianopolis: 'Florianópolis', Maringa: 'Maringá', Chapeco: 'Chapecó', Criciuma: 'Criciúma', Itajai: 'Itajaí', Vitoria: 'Vitória', Belem: 'Belém', Cuiaba: 'Cuiabá', Uberlandia: 'Uberlândia', Niteroi: 'Niterói', 'Santo Andre': 'Santo André', Jundiai: 'Jundiaí', Maceio: 'Maceió', 'Balneario Camboriu': 'Balneário Camboriú', 'Jaragua do Sul': 'Jaraguá do Sul', Araucaria: 'Araucária', 'Ribeirao Preto': 'Ribeirão Preto', Osorio: 'Osório', 'Sao Jose dos Pinhais': 'São José dos Pinhais', 'Sao Jose dos Campos': 'São José dos Campos', 'Sao Jose': 'São José' };
const DISPOSITIVOS = { desktop: 'Computador', mobile: 'Celular', tablet: 'Tablet', 'smart tv': 'TV' };
function lugar(dimensao, pais, item) {
  if (dimensao === 'dispositivo') return DISPOSITIVOS[String(item).toLowerCase()] || String(item);
  if (pais !== 'Brazil') return /^\(/.test(pais) ? 'Não identificado' : 'Exterior';
  const i = String(item).replace(/^State of /, '');
  if (/^\(/.test(i)) return 'Não identificado';
  return dimensao === 'estado' ? ESTADOS[i] || i : CIDADES[i] || i.replace(/\bSao\b/g, 'São').replace(/\bJose\b/g, 'José').replace(/\bJoao\b/g, 'João');
}

/* ---------- montagem ---------- */
export function montarScanners(fontes, dataIso) {
  const linhas = fontes.ga4_scanners_paginas.map((r) => ({ ...r, inicio: dataIso(r.inicio), fim: dataIso(r.fim) }));
  const total = (p) => linhas.find((r) => r.periodo === p && r.pagina === 'TOTAL');
  const ta = total('atual'), tb = total('anterior');
  if (!ta || !ta.fim) return null;
  const { inicio, fim } = ta;

  const paginas = new Map();
  for (const r of linhas.filter((x) => x.pagina !== 'TOTAL')) {
    const id = identificar(r.pagina);
    const o = paginas.get(id.nome) || { pagina: id.nome, tipo: id.tipo, views: 0, usuarios: 0, engajamento: 0, views_ant: 0 };
    if (r.periodo === 'atual') { o.views += n(r.visualizacoes); o.usuarios += n(r.usuarios); o.engajamento += n(r.engajamento_s); }
    else o.views_ant += n(r.visualizacoes);
    paginas.set(id.nome, o);
  }
  const lista = [...paginas.values()].filter((o) => o.views > 0)
    .map(({ engajamento, ...o }) => ({ ...o, tempo_s: o.usuarios ? Math.round(engajamento / o.usuarios) : 0 }))
    .sort((a, b) => b.views - a.views);
  const nomes = new Set(lista.map((o) => o.pagina));

  const somar = (mapa, chaves, v) => { const k = JSON.stringify(chaves); mapa.set(k, (mapa.get(k) || 0) + v); };
  const abrir = (mapa, campos) => [...mapa].map(([k, v]) => ({ ...Object.fromEntries(JSON.parse(k).map((c, i) => [campos[i], c])), views: v })).sort((a, b) => b.views - a.views);

  const primeiroDia = dia(fim, -7 * SEMANAS + 1);
  const mOrig = new Map(), mCamp = new Map(), mSem = new Map(), mPub = new Map();
  for (const r of fontes.ga4_scanners_diario) {
    const data = dataIso(r.data), pag = identificar(r.pagina).nome, v = n(r.visualizacoes);
    if (!nomes.has(pag) || data > fim) continue;
    if (data >= primeiroDia) {
      const i = Math.floor((Date.parse(data) - Date.parse(primeiroDia)) / 86400000 / 7);
      somar(mSem, [pag, dia(primeiroDia, 7 * i)], v);
    }
    if (data < inicio) continue;
    somar(mOrig, [pag, origem(r.origem, r.midia)], v);
    const pl = plataforma(r.origem, r.midia), camp = String(r.campanha).trim();
    if (pl && camp && !camp.startsWith('(')) somar(mCamp, [pag, camp, pl], v);
  }
  for (const r of fontes.ga4_scanners_publico) {
    const pag = identificar(r.pagina).nome;
    if (nomes.has(pag)) somar(mPub, [pag, String(r.dimensao), lugar(r.dimensao, r.pais, r.item)], n(r.visualizacoes));
  }

  return {
    meta: { inicio, fim, gerado_em: new Date().toISOString(), semanas: Array.from({ length: SEMANAS }, (_, i) => dia(primeiroDia, 7 * i)) },
    total: { views: n(ta.visualizacoes), usuarios: n(ta.usuarios), views_ant: n(tb?.visualizacoes), usuarios_ant: n(tb?.usuarios) },
    paginas: lista,
    origens: abrir(mOrig, ['pagina', 'origem']),
    campanhas: abrir(mCamp, ['pagina', 'campanha', 'plataforma']),
    semanas: abrir(mSem, ['pagina', 'semana']),
    publico: abrir(mPub, ['pagina', 'dimensao', 'item']),
  };
}

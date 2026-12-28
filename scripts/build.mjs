// Gera o Painel de Mídias Pagas da Slim 3D.
// 1. Lê a planilha "Painel Diretoria Slim 3D · Base de dados" (Google Ads, GA4 e Tray).
// 2. Monta as tabelas mensais usadas pelo painel.
// 3. Criptografa tudo com a senha do painel (AES-GCM + PBKDF2) e grava em public/.
// Nenhum número sai em texto aberto: no site e no repositório só existe o arquivo criptografado.
//
// Variáveis de ambiente:
//   PAINEL_SENHA     (obrigatória) senha que a diretoria digita para abrir o painel
//   GOOGLE_ACCESS_TOKEN  token de acesso do Google (no GitHub Actions vem da federação de identidade, sem chave)
//   GOOGLE_SA_JSON   alternativa: JSON da conta de serviço com acesso de leitura à planilha
//   PLANILHA_ID      ID da planilha base (padrão abaixo)
//   FONTE_LOCAL      pasta com as abas em CSV (uso local, no lugar da planilha)

import { readFile, writeFile, mkdir, cp, rm } from 'node:fs/promises';
import { createSign, webcrypto } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ABAS_SCANNERS, montarScanners } from './scanners.mjs';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SAIDA = path.join(RAIZ, 'public');
const PLANILHA_ID = process.env.PLANILHA_ID || '1kC9Gdfao5Rjlwhem0EB276xoak_xCy04x-tlF5TCagc';
const ABAS = ['ads_campanhas_diario', 'ga4_canais_diario', 'ga4_canais_ajuste', 'tray_mensal', 'tray_categoria_mensal', 'marcos'];
const ITERACOES = 600000;

/* ---------- utilitários ---------- */
const falhar = (msg) => { console.error('ERRO: ' + msg); process.exit(1); };

function lerCsv(texto) {
  const linhas = []; let campo = '', linha = [], aspas = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (aspas) {
      if (c === '"' && texto[i + 1] === '"') { campo += '"'; i++; }
      else if (c === '"') aspas = false;
      else campo += c;
    } else if (c === '"') aspas = true;
    else if (c === ',') { linha.push(campo); campo = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && texto[i + 1] === '\n') i++;
      linha.push(campo); campo = '';
      if (linha.some((v) => v !== '')) linhas.push(linha);
      linha = [];
    } else campo += c;
  }
  linha.push(campo); if (linha.some((v) => v !== '')) linhas.push(linha);
  return linhas;
}

const paraObjetos = (matriz) => {
  if (!matriz || !matriz.length) return [];
  const cab = matriz[0].map((c) => String(c).trim());
  return matriz.slice(1).map((l) => Object.fromEntries(cab.map((c, i) => [c, l[i] ?? ''])));
};

const num = (v) => {
  if (typeof v === 'number') return v;
  if (v == null || v === '') return 0;
  let s = String(v).trim().replace(/^R\$\s*/, '');
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  const n = Number(s);
  return Number.isFinite(n) ? n : 0;
};

const dataIso = (v) => {
  if (typeof v === 'number') return new Date(Date.UTC(1899, 11, 30) + v * 86400000).toISOString().slice(0, 10);
  const s = String(v).trim();
  const br = s.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (br) return `${br[3]}-${br[2]}-${br[1]}`;
  return s.slice(0, 10);
};

const r2 = (v) => Math.round(v * 100) / 100;
const soma = (rs, f) => rs.reduce((a, r) => a + f(r), 0);

/* ---------- leitura das fontes ---------- */
async function tokenGoogle(sa) {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const agora = Math.floor(Date.now() / 1000);
  const corpo = b64({ alg: 'RS256', typ: 'JWT' }) + '.' + b64({
    iss: sa.client_email, scope: 'https://www.googleapis.com/auth/spreadsheets.readonly',
    aud: 'https://oauth2.googleapis.com/token', iat: agora, exp: agora + 3600,
  });
  const assinatura = createSign('RSA-SHA256').update(corpo).sign(sa.private_key, 'base64url');
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: corpo + '.' + assinatura }),
  });
  if (!r.ok) falhar('não foi possível autenticar no Google (' + r.status + '): ' + (await r.text()).slice(0, 300));
  return (await r.json()).access_token;
}

async function lerPlanilha(abas) {
  let token = process.env.GOOGLE_ACCESS_TOKEN, quem = 'a conta de serviço do painel';
  if (!token) {
    if (!process.env.GOOGLE_SA_JSON) falhar('defina GOOGLE_ACCESS_TOKEN, GOOGLE_SA_JSON ou FONTE_LOCAL.');
    const sa = JSON.parse(process.env.GOOGLE_SA_JSON);
    quem = sa.client_email;
    token = await tokenGoogle(sa);
  }
  const qs = new URLSearchParams({ valueRenderOption: 'UNFORMATTED_VALUE', dateTimeRenderOption: 'FORMATTED_STRING' });
  abas.forEach((a) => qs.append('ranges', a));
  const r = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${PLANILHA_ID}/values:batchGet?${qs}`, {
    headers: { authorization: 'Bearer ' + token },
  });
  if (!r.ok) throw new Error('não foi possível ler a planilha (' + r.status + '). Ela está compartilhada com ' + quem + '? ' + (await r.text()).slice(0, 300));
  const j = await r.json();
  return Object.fromEntries(abas.map((a, i) => [a, paraObjetos(j.valueRanges[i]?.values || [])]));
}

async function lerLocal(abas, pasta) {
  const out = {};
  for (const a of abas) out[a] = paraObjetos(lerCsv(await readFile(path.join(pasta, a + '.csv'), 'utf8')));
  return out;
}

/* ---------- regras de negócio ---------- */
const CANAIS = {
  'Cross-network': 'Google Ads (PMax)', 'Paid Search': 'Google Ads (Pesquisa)', 'Paid Shopping': 'Google Ads (Shopping)',
  'Organic Search': 'Busca orgânica', 'Direct': 'Direto', 'Unassigned': 'Não atribuído', 'Referral': 'Sites de referência',
  'Organic Shopping': 'Shopping orgânico', 'Organic Social': 'Redes sociais', 'Paid Social': 'Redes sociais pagas',
  'AI Assistant': 'Assistentes de IA', 'Email': 'E-mail', 'Organic Video': 'Vídeo orgânico', 'Paid Video': 'Vídeo pago',
  'Display': 'Display', 'Paid Other': 'Outros pagos', 'Affiliates': 'Afiliados', 'SMS': 'SMS',
};
// Receita do GA4 não registrada de 04/08 a 25/10/2026 (tag de compra sem valor).
const RECEITA_GA4_FALHA = ['2026-08', '2026-09', '2026-10'];

const categoriaPorNome = (nome) => {
  const n = nome.toLowerCase();
  if (/remarketing|rmkt/.test(n)) return 'Remarketing';
  if (/odonto|resina|sla/.test(n)) return 'Resina (SLA/Odonto)';
  if (/filamento/.test(n)) return 'Filamentos';
  if (/scanner/.test(n)) return 'Scanners';
  if (/fdm|impressora/.test(n)) return 'Impressoras FDM';
  if (/marca|concorr|views|visualiza|institucional/.test(n)) return 'Marca e institucional';
  return null;
};

async function montar(fontes) {
  const mapa = new Map(paraObjetos(lerCsv(await readFile(path.join(RAIZ, 'config/campanhas_categoria.csv'), 'utf8')))
    .map((r) => [r.campanha.trim(), r.categoria.trim()]));
  const avisos = [];

  const ads = fontes.ads_campanhas_diario.map((r) => ({
    data: dataIso(r.data), campanha: String(r.campanha).trim(), custo: num(r.custo),
    conversoes: num(r.conversoes), valor: num(r.valor_conversao_ads),
  })).filter((r) => /^\d{4}-\d{2}-\d{2}$/.test(r.data));
  const ga4 = fontes.ga4_canais_diario.map((r) => ({
    data: dataIso(r.data), canal: String(r.canal).trim(), compras: num(r.compras), receita: num(r.receita),
  })).filter((r) => /^\d{4}-\d{2}-\d{2}$/.test(r.data));
  const trayMes = fontes.tray_mensal.map((r) => ({
    mes: dataIso(r.mes).slice(0, 7), receita: num(r.receita), pedidos: num(r.pedidos), receita_site: num(r.receita_site),
    receita_vendedor: num(r.receita_vendedor), receita_google_tray: num(r.receita_google_tray),
    pedidos_google_tray: num(r.pedidos_google_tray), dados_ate: dataIso(r.dados_ate),
  })).filter((r) => /^\d{4}-\d{2}$/.test(r.mes)).sort((a, b) => a.mes.localeCompare(b.mes));
  const trayCat = fontes.tray_categoria_mensal.map((r) => ({
    mes: dataIso(r.mes).slice(0, 7), categoria: String(r.categoria).trim(), receita: num(r.receita),
    receita_google_tray: num(r.receita_google_tray), receita_vendedor: num(r.receita_vendedor),
  })).filter((r) => /^\d{4}-\d{2}$/.test(r.mes));

  if (!trayMes.length) falhar('a aba tray_mensal está vazia.');
  const max = (rs) => rs.reduce((m, r) => (r.data > m ? r.data : m), '');
  const ate = { tray: trayMes.at(-1).dados_ate, ads: max(ads), ga4: max(ga4) };
  // Todas as fontes são cortadas na mesma data, para o ROAS comparar períodos iguais.
  const corte = [ate.tray, ate.ads, ate.ga4].filter(Boolean).sort()[0];
  const mesCorte = corte.slice(0, 7);
  if (ate.tray < ate.ads) avisos.push(`Tray atualizada até ${ate.tray}; Google Ads e GA4 vão até ${ate.ads}. O painel mostra tudo até ${corte}.`);

  const adsP = ads.filter((r) => r.data <= corte).map((r) => ({ ...r, mes: r.data.slice(0, 7) }));
  const ga4P = ga4.filter((r) => r.data <= corte).map((r) => ({ ...r, mes: r.data.slice(0, 7) }));

  const catDe = (camp) => {
    if (mapa.has(camp)) return mapa.get(camp);
    const c = categoriaPorNome(camp);
    avisos.push(`Campanha sem categoria definida em config/campanhas_categoria.csv: "${camp}" (classificada como ${c || 'Sem categoria'}).`);
    mapa.set(camp, c || 'Sem categoria');
    return mapa.get(camp);
  };

  // Campanhas por mês
  const campanhas = new Map();
  for (const r of adsP) {
    const k = r.mes + '|' + r.campanha;
    const o = campanhas.get(k) || { mes: r.mes, campanha: r.campanha, categoria: catDe(r.campanha), custo: 0, valor_conv: 0, conversoes: 0 };
    o.custo += r.custo; o.valor_conv += r.valor; o.conversoes += r.conversoes;
    campanhas.set(k, o);
  }
  const campanhas_mensal = [...campanhas.values()].filter((o) => o.custo > 0)
    .map((o) => ({ ...o, custo: r2(o.custo), valor_conv: r2(o.valor_conv), conversoes: r2(o.conversoes) }))
    .sort((a, b) => a.mes.localeCompare(b.mes) || b.custo - a.custo);

  const meses = trayMes.filter((r) => r.mes <= mesCorte).map((r) => r.mes);

  const mensal = trayMes.filter((r) => r.mes <= mesCorte).map((t) => {
    const a = campanhas_mensal.filter((c) => c.mes === t.mes);
    const g = ga4P.filter((c) => c.mes === t.mes);
    const { dados_ate, ...resto } = t;
    return { ...resto, dados_ate: t.mes === mesCorte ? corte : dados_ate,
      investimento_ads: r2(soma(a, (c) => c.custo)), valor_conv_ads: r2(soma(a, (c) => c.valor_conv)),
      compras_ga4: soma(g, (c) => c.compras), receita_ga4: r2(soma(g, (c) => c.receita)) };
  });

  // Categorias: faturamento da Tray + investimento das campanhas da categoria
  const cats = new Map();
  for (const t of trayCat.filter((r) => meses.includes(r.mes))) cats.set(t.mes + '|' + t.categoria, { ...t, investimento_ads: 0, valor_conv_ads: 0 });
  for (const c of campanhas_mensal.filter((r) => meses.includes(r.mes))) {
    const k = c.mes + '|' + c.categoria;
    const o = cats.get(k) || { mes: c.mes, categoria: c.categoria, receita: 0, receita_google_tray: 0, receita_vendedor: 0, investimento_ads: 0, valor_conv_ads: 0 };
    o.investimento_ads = r2(o.investimento_ads + c.custo); o.valor_conv_ads = r2(o.valor_conv_ads + c.valor_conv);
    cats.set(k, o);
  }
  const categoria_mensal = [...cats.values()].sort((a, b) => a.mes.localeCompare(b.mes) || a.categoria.localeCompare(b.categoria));

  // GA4 por canal
  const canais = new Map();
  for (const r of ga4P.filter((r) => meses.includes(r.mes))) {
    const nome = CANAIS[r.canal] || r.canal;
    if (!CANAIS[r.canal]) avisos.push(`Canal do GA4 sem tradução: "${r.canal}".`);
    const k = r.mes + '|' + nome;
    const o = canais.get(k) || { mes: r.mes, canal: nome, compras: 0, receita: 0, receita_confiavel: RECEITA_GA4_FALHA.includes(r.mes) ? 'nao' : 'sim' };
    o.compras += r.compras; o.receita += r.receita;
    canais.set(k, o);
  }
  // Meses com ajuste manual (ago a out/2026: a coleta diária não conta as compras da tag quebrada,
  // então vale a leitura feita no GA4 em 08/12/2026, guardada na aba ga4_canais_ajuste).
  const ajuste = fontes.ga4_canais_ajuste.map((r) => ({ mes: dataIso(r.mes).slice(0, 7), canal: String(r.canal).trim(), compras: num(r.compras), receita: num(r.receita) }))
    .filter((r) => /^\d{4}-\d{2}$/.test(r.mes) && meses.includes(r.mes));
  const mesesAjuste = new Set(ajuste.map((r) => r.mes));
  for (const k of [...canais.keys()]) if (mesesAjuste.has(k.slice(0, 7))) canais.delete(k);
  for (const r of ajuste) canais.set(r.mes + '|' + r.canal, { ...r, receita_confiavel: RECEITA_GA4_FALHA.includes(r.mes) ? 'nao' : 'sim' });
  const ga4_canais = [...canais.values()].filter((o) => o.compras > 0 || o.receita > 0)
    .map((o) => ({ ...o, receita: r2(o.receita) })).sort((a, b) => a.mes.localeCompare(b.mes) || b.compras - a.compras);

  const marcos = fontes.marcos.map((r) => ({ data: dataIso(r.data), fonte: String(r.fonte), tipo: String(r.tipo), evento: String(r.evento), efeito: String(r.efeito) }))
    .filter((r) => /^\d{4}-\d{2}-\d{2}$/.test(r.data)).sort((a, b) => a.data.localeCompare(b.data));

  for (const m of mensal) {
    const g = ga4_canais.filter((c) => c.mes === m.mes);
    m.compras_ga4 = soma(g, (c) => c.compras); m.receita_ga4 = r2(soma(g, (c) => c.receita));
  }

  return {
    meta: { ate: corte, gerado_em: new Date().toISOString(), fontes_ate: ate, avisos: [...new Set(avisos)] },
    mensal, categoria_mensal, campanhas_mensal, ga4_canais, marcos,
  };
}

/* ---------- criptografia ---------- */
async function criptografar(obj, senha) {
  const { subtle } = webcrypto;
  // Sal fixo do site: permite que o navegador lembre a chave entre atualizações diárias.
  // Trocar a senha (ou SAL_VERSAO) invalida as chaves lembradas.
  const sal = new Uint8Array(await subtle.digest('SHA-256', new TextEncoder().encode('slim3d|painel-midias-pagas|' + (process.env.SAL_VERSAO || 'v1')))).slice(0, 16);
  const iv = webcrypto.getRandomValues(new Uint8Array(12));
  const base = await subtle.importKey('raw', new TextEncoder().encode(senha), 'PBKDF2', false, ['deriveKey']);
  const chave = await subtle.deriveKey({ name: 'PBKDF2', salt: sal, iterations: ITERACOES, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt']);
  const ct = await subtle.encrypt({ name: 'AES-GCM', iv }, chave, new TextEncoder().encode(JSON.stringify(obj)));
  const b = (u) => Buffer.from(u).toString('base64');
  return { v: 1, kdf: 'PBKDF2-SHA256', iter: ITERACOES, sal: b(sal), iv: b(iv), dados: b(new Uint8Array(ct)) };
}

/* ---------- execução ---------- */
const senha = process.env.PAINEL_SENHA;
if (!senha || senha.length < 8) falhar('defina PAINEL_SENHA com pelo menos 8 caracteres.');
const ler = (abas) => (process.env.FONTE_LOCAL ? lerLocal(abas, process.env.FONTE_LOCAL) : lerPlanilha(abas));
const fontes = await ler(ABAS).catch((e) => falhar(e.message));
const dados = await montar(fontes);
await rm(SAIDA, { recursive: true, force: true });
await mkdir(SAIDA, { recursive: true });
await cp(path.join(RAIZ, 'site'), SAIDA, { recursive: true });
await writeFile(path.join(SAIDA, 'dados.enc.json'), JSON.stringify(await criptografar(dados, senha)));
await writeFile(path.join(SAIDA, '.nojekyll'), '');
if (process.env.SALVAR_ABERTO) await writeFile(process.env.SALVAR_ABERTO, JSON.stringify(dados, null, 1));
console.log(`Painel gerado com dados até ${dados.meta.ate} (Tray ${dados.meta.fontes_ate.tray}, Google Ads ${dados.meta.fontes_ate.ads}, GA4 ${dados.meta.fontes_ate.ga4}).`);
dados.meta.avisos.forEach((a) => console.log('AVISO: ' + a));

// Página /scanners/: lida à parte, para um problema nela não impedir a atualização do painel principal.
try {
  const scanners = montarScanners(await ler(ABAS_SCANNERS), dataIso);
  if (!scanners) throw new Error('a aba ga4_scanners_paginas está vazia');
  await writeFile(path.join(SAIDA, 'scanners', 'dados.enc.json'), JSON.stringify(await criptografar(scanners, senha)));
  if (process.env.SALVAR_ABERTO) await writeFile(process.env.SALVAR_ABERTO.replace(/\.json$/, '') + '-scanners.json', JSON.stringify(scanners, null, 1));
  console.log(`Scanners: dados de ${scanners.meta.inicio} a ${scanners.meta.fim}, ${scanners.paginas.length} páginas.`);
} catch (e) {
  console.log('::warning::A página de scanners não foi atualizada: ' + e.message);
}

/* Painel de Mídias Pagas · Slim 3D
   Os dados chegam criptografados (dados.enc.json) e só são abertos no navegador, com a senha. */
(() => {
  'use strict';
  const CHAVE_LS = 'slim3d-painel-chave-v1';
  const META_ROAS = 8;

  /* ---------- formatação ---------- */
  const loc = d3.formatLocale({ decimal: ',', thousands: '.', grouping: [3], currency: ['R$ ', ''] });
  const brl0 = loc.format('$,.0f');
  const brlK = (v) => Math.abs(v) >= 1e6 ? 'R$ ' + loc.format(',.2f')(v / 1e6) + ' mi' : Math.abs(v) >= 1e3 ? 'R$ ' + loc.format(',.0f')(v / 1e3) + ' mil' : brl0(v);
  const int = loc.format(',.0f');
  const x1 = (v) => (v == null || !isFinite(v)) ? '—' : loc.format(',.1f')(v) + 'x';
  const pct = (v) => (v == null || !isFinite(v)) ? '—' : loc.format(',.0f')(v * 100) + '%';
  const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  const MES_NOME = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  const mLab = (m) => MESES[+m.slice(5, 7) - 1];
  const dataBr = (iso) => iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(0, 4);

  /* ---------- criptografia ---------- */
  const b64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  const paraB64 = (u) => btoa(String.fromCharCode(...new Uint8Array(u)));
  let pacote = null;

  async function carregarPacote() {
    if (pacote) return pacote;
    const r = await fetch('dados.enc.json', { cache: 'no-store' });
    if (!r.ok) throw new Error('arquivo');
    pacote = await r.json();
    return pacote;
  }
  async function chaveDaSenha(senha, p) {
    const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(senha), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: b64(p.sal), iterations: p.iter, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, true, ['decrypt']);
  }
  async function abrir(chave, p) {
    const claro = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64(p.iv) }, chave, b64(p.dados));
    return JSON.parse(new TextDecoder().decode(claro));
  }
  const lerChaveSalva = () => { try { return localStorage.getItem(CHAVE_LS); } catch (e) { return null; } };
  const salvarChave = (v) => { try { v ? localStorage.setItem(CHAVE_LS, v) : localStorage.removeItem(CHAVE_LS); } catch (e) { /* navegador sem armazenamento */ } };

  /* ---------- tela de senha ---------- */
  const $ = (id) => document.getElementById(id);
  const form = $('form-senha'), erro = $('erro'), botao = $('entrar');

  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    erro.textContent = ''; botao.disabled = true; botao.textContent = 'Abrindo…';
    try {
      const p = await carregarPacote();
      const chave = await chaveDaSenha($('senha').value, p);
      const dados = await abrir(chave, p);
      if ($('lembrar').checked) salvarChave(paraB64(await crypto.subtle.exportKey('raw', chave)));
      $('senha').value = '';
      iniciar(dados);
    } catch (e) {
      erro.textContent = e.message === 'arquivo' ? 'Não foi possível baixar os dados. Tente de novo em instantes.' : 'Senha incorreta.';
    } finally { botao.disabled = false; botao.textContent = 'Abrir painel'; }
  });

  $('sair').addEventListener('click', () => { salvarChave(null); location.hash = ''; location.reload(); });

  (async () => {
    const salva = lerChaveSalva();
    if (!salva) { $('senha').focus(); return; }
    try {
      const p = await carregarPacote();
      const chave = await crypto.subtle.importKey('raw', b64(salva), 'AES-GCM', false, ['decrypt']);
      iniciar(await abrir(chave, p));
    } catch (e) { salvarChave(null); $('senha').focus(); }
  })();

  /* ---------- painel ---------- */
  let D = null;
  const P = { de: '', ate: '', categoria: '', canal: '' };
  let DEF = {};

  function iniciar(dados) {
    D = dados;
    const meses = D.mensal.map((r) => r.mes);
    const ultimo = D.mensal[D.mensal.length - 1];
    const mesAberto = ultimo && ultimo.dados_ate < fimDoMes(ultimo.mes);
    const rotulo = (m) => mLab(m) + '/' + m.slice(2, 4) + (mesAberto && m === ultimo.mes ? ' (até ' + +ultimo.dados_ate.slice(8, 10) + ')' : '');
    document.querySelectorAll('[data-param=de],[data-param=ate]').forEach((s) => {
      s.replaceChildren(...meses.map((m) => new Option(rotulo(m), m)));
    });
    const ano = meses[meses.length - 1].slice(0, 4);
    DEF = { de: meses.find((m) => m.startsWith(ano)) || meses[0], ate: meses[meses.length - 1], categoria: '', canal: '' };
    Object.assign(P, DEF, lerHash());
    $('subtitulo').textContent = 'Tray, Google Ads e GA4 · dados até ' + dataBr(D.meta.ate);
    $('gerado').textContent = 'Atualizado em ' + new Date(D.meta.gerado_em).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' });
    $('aviso-mes-aberto').textContent = mesAberto
      ? MES_NOME[+ultimo.mes.slice(5) - 1][0].toUpperCase() + MES_NOME[+ultimo.mes.slice(5) - 1].slice(1) + ' considera só os dias 1 a ' + +ultimo.dados_ate.slice(8, 10) + '.'
      : 'Todos os meses do painel estão fechados.';
    $('aviso-mes-aberto').hidden = false;
    const lista = $('lista-atualizacao');
    (D.meta.avisos || []).forEach((a) => { const li = document.createElement('li'); li.textContent = a; lista.appendChild(li); });

    $('login').hidden = true; $('painel-app').hidden = false;
    ligarControles(meses);
    if (location.hash.startsWith('#notas')) abrirAba('notas');
    desenhar();
    let w = window.innerWidth;
    window.addEventListener('resize', () => { if (window.innerWidth !== w) { w = window.innerWidth; desenhar(); } });
  }

  const fimDoMes = (m) => { const [y, mm] = m.split('-').map(Number); return m + '-' + String(new Date(Date.UTC(y, mm, 0)).getUTCDate()).padStart(2, '0'); };

  function lerHash() {
    const q = new URLSearchParams(location.hash.replace(/^#(painel|notas)?\??/, ''));
    const o = {};
    ['de', 'ate', 'categoria', 'canal'].forEach((k) => { if (q.has(k)) o[k] = q.get(k); });
    return o;
  }
  function filtros() {
    let { de, ate } = P;
    if (de > ate) [de, ate] = [ate, de];
    return { de, ate, cat: P.categoria, canal: P.canal };
  }
  function setParams(o) {
    Object.entries(o).forEach(([k, v]) => { P[k] = v == null ? '' : v; });
    const q = new URLSearchParams();
    Object.entries(P).forEach(([k, v]) => { if (v && v !== DEF[k]) q.set(k, v); });
    history.replaceState(null, '', q.toString() ? '#painel?' + q : location.pathname);
    desenhar();
  }

  function abrirAba(alvo) {
    document.querySelectorAll('.sd-tab').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.alvo === alvo)));
    document.querySelectorAll('.sd [role=tabpanel]').forEach((s) => { s.hidden = s.id !== alvo; });
    if (alvo === 'painel') desenhar();
  }

  function ligarControles(meses) {
    document.querySelectorAll('.sd-tab').forEach((b) => b.addEventListener('click', () => abrirAba(b.dataset.alvo)));
    document.querySelectorAll('.sd-f').forEach((s) => s.addEventListener('change', () => setParams({ [s.dataset.param]: s.value })));
    $('limpar').addEventListener('click', () => setParams({ ...DEF }));
    const ult = D.mensal[D.mensal.length - 1];
    const fechados = meses.filter((m) => m !== ult.mes || ult.dados_ate >= fimDoMes(m));
    $('atalho').addEventListener('change', (ev) => {
      const v = ev.target.value; ev.target.value = '';
      if (v === 'ano') setParams({ de: DEF.de, ate: DEF.ate });
      if (v === 'ult') { const m = fechados[fechados.length - 1]; setParams({ de: m, ate: m }); }
      if (v === 'tri') setParams({ de: fechados[Math.max(0, fechados.length - 3)], ate: fechados[fechados.length - 1] });
      if (v === 'pos') setParams({ de: '2026-11', ate: meses[meses.length - 1] });
    });
    window.addEventListener('beforeprint', () => { document.querySelectorAll('.sd [role=tabpanel]').forEach((s) => { s.hidden = false; }); document.querySelectorAll('.sd-det').forEach((d) => { d.open = true; }); });
    window.addEventListener('afterprint', () => abrirAba(document.querySelector('.sd-tab[aria-selected=true]')?.dataset.alvo || 'painel'));
  }

  /* ---------- cálculos ---------- */
  const n = (v) => +v || 0;
  function calcSerie(f) {
    if (!f.cat) return D.mensal.map((r) => ({ mes: r.mes, site: n(r.receita_site), vendedor: n(r.receita_vendedor), total: n(r.receita),
      receita_google: n(r.receita_google_tray), investimento: n(r.investimento_ads), pedidos: n(r.pedidos), no_periodo: r.mes >= f.de && r.mes <= f.ate }));
    return D.mensal.map((m) => {
      const c = D.categoria_mensal.find((r) => r.mes === m.mes && r.categoria === f.cat) || {};
      return { mes: m.mes, site: n(c.receita) - n(c.receita_vendedor), vendedor: n(c.receita_vendedor), total: n(c.receita),
        receita_google: n(c.receita_google_tray), investimento: n(c.investimento_ads), pedidos: null, no_periodo: m.mes >= f.de && m.mes <= f.ate };
    });
  }
  function calcKpis(serie) {
    const dentro = serie.filter((r) => r.no_periodo);
    const ini = serie.findIndex((r) => r.no_periodo);
    const antes = ini >= dentro.length ? serie.slice(ini - dentro.length, ini) : [];
    const soma = (rs) => ({ fat: d3.sum(rs, (r) => r.total), inv: d3.sum(rs, (r) => r.investimento), goo: d3.sum(rs, (r) => r.receita_google),
      ped: rs.some((r) => r.pedidos == null) ? null : d3.sum(rs, (r) => r.pedidos), vend: d3.sum(rs, (r) => r.vendedor) });
    const a = soma(dentro), b = antes.length ? soma(antes) : null;
    return { faturamento: a.fat, investimento: a.inv, receita_google: a.goo, roas_google: a.inv ? a.goo / a.inv : null,
      pct_google: a.fat ? a.goo / a.fat : null, pedidos: a.ped, ticket: a.ped ? a.fat / a.ped : null,
      faturamento_ant: b ? b.fat : null, roas_google_ant: b && b.inv ? b.goo / b.inv : null,
      var_faturamento: b && b.fat ? a.fat / b.fat - 1 : null, var_investimento: b && b.inv ? a.inv / b.inv - 1 : null,
      kpi5: a.ped != null ? a.ped : (a.fat ? a.vend / a.fat : null) };
  }
  function calcCategorias(f) {
    const sel = D.categoria_mensal.filter((r) => r.mes >= f.de && r.mes <= f.ate);
    return d3.rollups(sel, (g) => {
      const rec = d3.sum(g, (r) => n(r.receita)), goo = d3.sum(g, (r) => n(r.receita_google_tray)), inv = d3.sum(g, (r) => n(r.investimento_ads));
      return { receita: rec, receita_google: goo, investimento: inv, roas_google: inv && rec ? goo / inv : null, pct_vendedor: rec ? d3.sum(g, (r) => n(r.receita_vendedor)) / rec : null };
    }, (r) => r.categoria).map(([categoria, v]) => ({ categoria, ...v })).filter((r) => r.receita || r.investimento)
      .sort((a, b) => b.receita - a.receita || b.investimento - a.investimento);
  }
  function calcCampanhas(f) {
    const sel = D.campanhas_mensal.filter((r) => r.mes >= f.de && r.mes <= f.ate && (!f.cat || r.categoria === f.cat));
    const total = d3.sum(sel, (r) => n(r.custo));
    return d3.rollups(sel, (g) => ({ categoria: g[0].categoria, investimento: d3.sum(g, (r) => n(r.custo)), valor_conv: d3.sum(g, (r) => n(r.valor_conv)), ultimo_mes: d3.max(g, (r) => r.mes) }),
      (r) => r.campanha).map(([campanha, v]) => ({ campanha, ...v, pct_invest: total ? v.investimento / total : null }))
      .filter((r) => r.investimento > 0).sort((a, b) => b.investimento - a.investimento);
  }
  const grupoCanal = (c) => c.startsWith('Google Ads') ? 'Google Ads' : ['Busca orgânica', 'Direto', 'Não atribuído', 'Sites de referência'].includes(c) ? c : 'Outros';
  function calcOrigem(f) {
    const tot = d3.rollup(D.ga4_canais, (g) => d3.sum(g, (r) => n(r.compras)), (r) => r.mes);
    return d3.rollups(D.ga4_canais.filter((r) => r.mes >= f.de && r.mes <= f.ate), (g) => d3.sum(g, (r) => n(r.compras)), (r) => r.mes, (r) => grupoCanal(r.canal))
      .flatMap(([mes, gs]) => gs.map(([grupo, compras]) => ({ mes, grupo, compras, participacao: tot.get(mes) ? compras / tot.get(mes) : null })))
      .filter((r) => !f.canal || r.grupo === f.canal).sort((a, b) => d3.ascending(a.mes, b.mes));
  }

  /* ---------- desenho ---------- */
  const tip = (el) => {
    const t = document.createElement('div'); t.className = 'sd-tip'; t.hidden = true; el.appendChild(t);
    return {
      show(ev, linhas) {
        t.replaceChildren(); linhas.forEach((l, i) => { const e = document.createElement(i ? 'div' : 'b'); e.textContent = l; t.appendChild(e); }); t.hidden = false;
        const r = el.getBoundingClientRect(); let x = ev.clientX - r.left + 12; const y = ev.clientY - r.top + 12;
        if (x + 200 > r.width) x = Math.max(0, x - 220); t.style.left = x + 'px'; t.style.top = y + 'px';
      },
      hide() { t.hidden = true; },
    };
  };
  const aviso = (el, msg) => { el.replaceChildren(); const p = document.createElement('p'); p.className = 'sd-kn'; p.textContent = msg; el.appendChild(p); };
  const nomeMes = (m) => {
    const u = D.mensal[D.mensal.length - 1];
    return MES_NOME[+m.slice(5) - 1] + (m === u.mes && u.dados_ate < fimDoMes(m) ? ' (1 a ' + +u.dados_ate.slice(8, 10) + ')' : '');
  };
  const eixos = (svg, x, y, W, H, m, fy) => {
    svg.append('g').attr('class', 'grid').attr('transform', `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(4).tickSize(-(W - m.l - m.r)).tickFormat('')).call((g) => g.select('.domain').remove());
    svg.append('g').attr('transform', `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(4).tickFormat(fy)).call((g) => g.select('.domain').remove());
    svg.append('g').attr('transform', `translate(0,${H - m.b})`).call(d3.axisBottom(x).tickFormat(mLab).tickSizeOuter(0));
  };
  const soMes = (mes) => setParams({ de: mes, ate: mes });
  const txt = (id, v) => { $(id).textContent = v; };

  function desenhar() {
    if (!D || $('painel').hidden) return;
    const f = filtros();
    document.querySelectorAll('.sd-f').forEach((s) => { s.value = { de: f.de, ate: f.ate, categoria: f.cat, canal: f.canal }[s.dataset.param] ?? ''; });
    const serie = calcSerie(f);
    const k = calcKpis(serie);

    txt('r_escopo', f.cat ? 'a categoria ' + f.cat : 'a loja');
    txt('r_fat', brlK(k.faturamento)); txt('r_roas', x1(k.roas_google)); txt('r_inv', brlK(k.investimento));
    txt('k_fat', brlK(k.faturamento)); txt('k_inv', brlK(k.investimento)); txt('k_roas', x1(k.roas_google)); txt('k_goo', brlK(k.receita_google));
    txt('k_ped', k.pedidos == null ? pct(k.kpi5) : int(k.kpi5));
    txt('k_ped_l', f.cat ? 'Fechado pelo vendedor' : 'Pedidos');
    const varia = (v) => v == null ? 'sem período anterior para comparar' : (v >= 0 ? '▲ ' : '▼ ') + pct(Math.abs(v)) + ' vs período anterior';
    const delta = (id, texto, a, b) => { const el = $(id); el.textContent = texto; el.classList.remove('up', 'down'); if (a != null && b != null) el.classList.add(a >= b ? 'up' : 'down'); };
    delta('k_fat_d', varia(k.var_faturamento), k.faturamento, k.faturamento_ant);
    delta('k_inv_d', varia(k.var_investimento));
    delta('k_roas_d', k.roas_google_ant == null ? 'sem período anterior para comparar' : 'antes: ' + x1(k.roas_google_ant) + ' · referência 8x', k.roas_google, k.roas_google_ant);
    delta('k_goo_d', pct(k.pct_google) + ' do faturamento');
    delta('k_ped_d', k.pedidos == null ? 'da receita da categoria' : 'ticket médio ' + brl0(k.ticket));

    graficoFat($('g_fat'), serie);
    graficoRoas($('g_roas'), serie);
    graficoOrigem($('g_origem'), calcOrigem(f));
    tabela($('t_cat'), calcCategorias(f), 'categoria', [(r) => r.categoria, (r) => brl0(r.receita), (r) => brl0(r.receita_google), (r) => brl0(r.investimento), (r) => pill(r.roas_google), (r) => pct(r.pct_vendedor)],
      (r) => setParams({ categoria: filtros().cat === r.categoria ? '' : r.categoria }), f.cat);
    tabela($('t_camp'), calcCampanhas(f), 'campanha', [(r) => r.campanha, (r) => r.categoria, (r) => brl0(r.investimento), (r) => pct(r.pct_invest), (r) => brl0(r.valor_conv), (r) => mLab(r.ultimo_mes) + '/' + r.ultimo_mes.slice(2, 4)]);
    linhaDoTempo($('tl'));
  }

  function graficoFat(el, serie) {
    const rows = serie.filter((r) => r.no_periodo);
    if (!rows.length) return aviso(el, 'Sem dados no período.');
    el.replaceChildren();
    const W = el.clientWidth || 320, H = 230, m = { t: 10, r: 8, b: 22, l: 58 };
    const svg = d3.select(el).append('svg').attr('viewBox', `0 0 ${W} ${H}`).attr('role', 'img').attr('aria-label', 'Faturamento mensal separado entre site e vendedor');
    const x = d3.scaleBand(rows.map((r) => r.mes), [m.l, W - m.r]).padding(0.2);
    const y = d3.scaleLinear([0, d3.max(rows, (r) => r.total) || 1], [H - m.b, m.t]).nice();
    eixos(svg, x, y, W, H, m, brlK);
    const g = svg.append('g').selectAll('g').data(rows).join('g');
    g.append('rect').attr('x', (r) => x(r.mes)).attr('width', x.bandwidth()).attr('y', (r) => y(r.site)).attr('height', (r) => y(0) - y(r.site)).style('fill', 'var(--roxo)');
    g.append('rect').attr('x', (r) => x(r.mes)).attr('width', x.bandwidth()).attr('y', (r) => y(r.site + r.vendedor)).attr('height', (r) => y(r.site) - y(r.site + r.vendedor)).style('fill', 'var(--verde)');
    const tt = tip(el);
    svg.append('g').selectAll('rect').data(rows).join('rect').attr('class', 'clic').attr('x', (r) => x(r.mes)).attr('width', x.bandwidth()).attr('y', m.t).attr('height', H - m.b - m.t).style('fill', 'transparent')
      .on('pointermove', (ev, r) => tt.show(ev, [nomeMes(r.mes), 'Total ' + brl0(r.total), 'Site ' + brl0(r.site), 'Vendedor ' + brl0(r.vendedor)]))
      .on('pointerleave', () => tt.hide()).on('click', (ev, r) => soMes(r.mes));
  }

  function graficoRoas(el, serie) {
    const rows = serie.filter((r) => r.no_periodo).map((r) => ({ ...r, roas: r.investimento ? r.receita_google / r.investimento : null }));
    if (!rows.length) return aviso(el, 'Sem dados no período.');
    if (!d3.sum(rows, (r) => r.investimento)) return aviso(el, 'Sem investimento em Google Ads para esta categoria no período.');
    el.replaceChildren();
    const W = el.clientWidth || 320, H = 230, m = { t: 10, r: 36, b: 22, l: 58 };
    const svg = d3.select(el).append('svg').attr('viewBox', `0 0 ${W} ${H}`).attr('role', 'img').attr('aria-label', 'Investimento mensal no Google Ads em barras e ROAS das vendas Google em linha');
    const x = d3.scaleBand(rows.map((r) => r.mes), [m.l, W - m.r]).padding(0.25);
    const y = d3.scaleLinear([0, d3.max(rows, (r) => r.investimento) || 1], [H - m.b, m.t]).nice();
    const y2 = d3.scaleLinear([0, Math.max(META_ROAS * 1.2, d3.max(rows, (r) => r.roas || 0))], [H - m.b, m.t]).nice();
    eixos(svg, x, y, W, H, m, brlK);
    svg.append('g').attr('transform', `translate(${W - m.r},0)`).call(d3.axisRight(y2).ticks(4).tickFormat((v) => v + 'x')).call((g) => g.select('.domain').remove());
    svg.append('g').selectAll('rect').data(rows).join('rect').attr('x', (r) => x(r.mes)).attr('width', x.bandwidth()).attr('y', (r) => y(r.investimento)).attr('height', (r) => y(0) - y(r.investimento)).style('fill', 'var(--roxo)').style('opacity', 0.85);
    svg.append('line').attr('x1', m.l).attr('x2', W - m.r).attr('y1', y2(META_ROAS)).attr('y2', y2(META_ROAS)).style('stroke', 'var(--verde)').style('stroke-width', 3).style('stroke-dasharray', '5 4');
    const cx = (r) => x(r.mes) + x.bandwidth() / 2;
    const comRoas = rows.filter((r) => r.roas != null);
    svg.append('path').datum(comRoas).attr('d', d3.line().x(cx).y((r) => y2(r.roas))).style('fill', 'none').style('stroke', 'var(--ink)').style('stroke-width', 2);
    svg.append('g').selectAll('circle').data(comRoas).join('circle').attr('cx', cx).attr('cy', (r) => y2(r.roas)).attr('r', 3.5).style('fill', 'var(--ink)');
    const tt = tip(el);
    svg.append('g').selectAll('rect').data(rows).join('rect').attr('class', 'clic').attr('x', (r) => x(r.mes)).attr('width', x.bandwidth()).attr('y', m.t).attr('height', H - m.b - m.t).style('fill', 'transparent')
      .on('pointermove', (ev, r) => tt.show(ev, [nomeMes(r.mes), 'Investimento ' + brl0(r.investimento), 'Vendas Google (Tray) ' + brl0(r.receita_google), 'ROAS ' + x1(r.roas)]))
      .on('pointerleave', () => tt.hide()).on('click', (ev, r) => soMes(r.mes));
  }

  const GRUPOS = ['Google Ads', 'Busca orgânica', 'Direto', 'Não atribuído', 'Sites de referência', 'Outros'];
  const CORES = ['var(--roxo)', 'var(--verde)', 'var(--ink)', 'var(--cinza)', 'var(--roxo2)', 'var(--verde2)'];
  function graficoOrigem(el, dados) {
    if (!dados.length) return aviso(el, 'Sem compras do GA4 no período.');
    const meses = [...new Set(dados.map((r) => r.mes))];
    const grupos = GRUPOS.filter((g) => dados.some((r) => r.grupo === g));
    const tab = meses.map((mes) => { const o = { mes }; grupos.forEach((g) => { const r = dados.find((x) => x.mes === mes && x.grupo === g); o[g] = r ? r.compras : 0; o['p_' + g] = r ? r.participacao : null; }); return o; });
    const st = d3.stack().keys(grupos)(tab);
    el.replaceChildren();
    const W = el.clientWidth || 320, H = 240, m = { t: 18, r: 8, b: 22, l: 40 };
    const svg = d3.select(el).append('svg').attr('viewBox', `0 0 ${W} ${H}`).attr('role', 'img').attr('aria-label', 'Compras registradas no GA4 por mês e grupo de canal');
    const x = d3.scaleBand(meses, [m.l, W - m.r]).padding(0.2);
    const y = d3.scaleLinear([0, d3.max(tab, (o) => d3.sum(grupos, (g) => o[g])) || 1], [H - m.b, m.t]).nice();
    const lac = ['2026-08', '2026-09', '2026-10'].filter((mm) => meses.includes(mm));
    if (lac.length) {
      svg.append('rect').attr('x', x(lac[0]) - x.step() * x.padding() / 2).attr('width', x.step() * lac.length).attr('y', m.t - 14).attr('height', H - m.b - m.t + 14).style('fill', 'var(--warn)').style('opacity', 0.12);
      svg.append('text').attr('x', x(lac[0])).attr('y', m.t - 4).text('sem receita no GA4');
    }
    eixos(svg, x, y, W, H, m, (v) => int(v));
    svg.append('g').selectAll('g').data(st).join('g').style('fill', (s) => CORES[GRUPOS.indexOf(s.key)]).selectAll('rect').data((s) => s).join('rect')
      .attr('x', (p) => x(p.data.mes)).attr('width', x.bandwidth()).attr('y', (p) => y(p[1])).attr('height', (p) => y(p[0]) - y(p[1]));
    const tt = tip(el);
    svg.append('g').selectAll('rect').data(tab).join('rect').attr('class', 'clic').attr('x', (o) => x(o.mes)).attr('width', x.bandwidth()).attr('y', m.t).attr('height', H - m.b - m.t).style('fill', 'transparent')
      .on('pointermove', (ev, o) => tt.show(ev, [nomeMes(o.mes) + ' · ' + int(d3.sum(grupos, (g) => o[g])) + ' compras', ...grupos.map((g) => g + ' ' + int(o[g]) + ' (' + pct(o['p_' + g]) + ' do mês)')]))
      .on('pointerleave', () => tt.hide()).on('click', (ev, o) => soMes(o.mes));
  }

  const pill = (v) => { const s = document.createElement('span'); if (v == null || !isFinite(v)) { s.textContent = '—'; return s; } s.className = 'sd-pill ' + (v >= META_ROAS ? 'ok' : v >= META_ROAS / 2 ? 'mid' : 'bad'); s.textContent = x1(v); return s; };
  function tabela(tb, linhas, chave, cols, aoClicar, selecionada) {
    tb.replaceChildren();
    if (!linhas.length) { const td = tb.insertRow().insertCell(); td.colSpan = cols.length; td.textContent = 'Nada no período escolhido.'; return; }
    linhas.forEach((r) => {
      const tr = tb.insertRow();
      if (aoClicar) { tr.classList.add('clic'); tr.tabIndex = 0; tr.addEventListener('click', () => aoClicar(r)); tr.addEventListener('keydown', (e) => { if (e.key === 'Enter') aoClicar(r); }); }
      if (selecionada && r[chave] === selecionada) tr.classList.add('sel');
      cols.forEach((c) => { const td = tr.insertCell(); const v = c(r); if (v instanceof Node) td.appendChild(v); else td.textContent = v; });
    });
  }

  function linhaDoTempo(ul) {
    ul.replaceChildren();
    D.marcos.forEach((r) => {
      const li = document.createElement('li');
      const dd = document.createElement('div'); dd.className = 'd'; dd.textContent = dataBr(r.data);
      const body = document.createElement('div');
      const t = document.createElement('span'); t.className = 't ' + r.tipo; t.textContent = r.tipo === 'correcao' ? 'correção' : r.tipo === 'configuracao' ? 'configuração' : r.tipo;
      const fo = document.createElement('b'); fo.textContent = r.fonte + ': ';
      const ev = document.createElement('span'); ev.textContent = r.evento;
      const ef = document.createElement('div'); ef.className = 'e'; ef.textContent = r.efeito;
      body.append(t, fo, ev, ef); li.append(dd, body); ul.appendChild(li);
    });
  }
})();

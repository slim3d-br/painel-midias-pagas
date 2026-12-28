/* Acessos às páginas de scanners · Slim 3D
   Os dados chegam criptografados (dados.enc.json) e só são abertos no navegador, com a mesma senha do painel. */
(() => {
  'use strict';
  const CHAVE_LS = 'slim3d-painel-chave-v1'; // a mesma do painel principal: quem marcou "Lembrar" lá entra direto aqui
  const $ = (id) => document.getElementById(id);
  const el = (tag, txt, cls) => { const e = document.createElement(tag); if (txt != null) e.textContent = txt; if (cls) e.className = cls; return e; };
  const nf = new Intl.NumberFormat('pt-BR');
  const pct = (v) => (v > 0 ? '+' : '') + nf.format(Math.round(v)) + '%';
  const tempo = (s) => (s >= 60 ? Math.floor(s / 60) + ' min ' + String(s % 60).padStart(2, '0') + ' s' : s + ' s');
  const dm = (s) => s.slice(8, 10) + '/' + s.slice(5, 7);
  const dma = (s) => dm(s) + '/' + s.slice(0, 4);

  /* ---------- senha ---------- */
  const b64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  const paraB64 = (u) => btoa(String.fromCharCode(...new Uint8Array(u)));
  let pacote = null;
  async function carregar() {
    if (!pacote) { const r = await fetch('dados.enc.json', { cache: 'no-store' }); if (!r.ok) throw new Error('arquivo'); pacote = await r.json(); }
    return pacote;
  }
  async function chaveDaSenha(senha, p) {
    const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(senha), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: b64(p.sal), iterations: p.iter, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, true, ['decrypt']);
  }
  const abrir = async (chave, p) => JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64(p.iv) }, chave, b64(p.dados))));
  const lerChave = () => { try { return localStorage.getItem(CHAVE_LS); } catch (e) { return null; } };
  const salvarChave = (v) => { try { v ? localStorage.setItem(CHAVE_LS, v) : localStorage.removeItem(CHAVE_LS); } catch (e) { /* sem armazenamento */ } };

  $('form-senha').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const erro = $('erro'), botao = $('entrar');
    erro.textContent = ''; botao.disabled = true; botao.textContent = 'Abrindo…';
    try {
      const p = await carregar(), chave = await chaveDaSenha($('senha').value, p), dados = await abrir(chave, p);
      if ($('lembrar').checked) salvarChave(paraB64(await crypto.subtle.exportKey('raw', chave)));
      $('senha').value = '';
      iniciar(dados);
    } catch (e) {
      erro.textContent = e.message === 'arquivo' ? 'Não foi possível baixar os dados. Tente de novo em instantes.' : 'Senha incorreta.';
    } finally { botao.disabled = false; botao.textContent = 'Abrir painel'; }
  });
  $('sair').addEventListener('click', () => { salvarChave(null); location.hash = ''; location.reload(); });
  (async () => {
    const salva = lerChave();
    if (!salva) { $('senha').focus(); return; }
    let p; try { p = await carregar(); } catch (e) { $('erro').textContent = 'Não foi possível baixar os dados. Tente de novo em instantes.'; return; }
    try { iniciar(await abrir(await crypto.subtle.importKey('raw', b64(salva), 'AES-GCM', false, ['decrypt']), p)); }
    catch (e) { $('senha').focus(); }
  })();

  /* ---------- página ---------- */
  const COL = [['Google Ads'], ['Google orgânico'], ['Direto'], ['WhatsApp / atendimento', 'WhatsApp'], ['Redes sociais'], ['Assistentes de IA', 'IA'], ['Outros'], ['Não identificado', 'Não identif.']];
  const TODOS = '*', CAT = 'Categoria Scanners';
  let D, scanners, pag = TODOS;
  const soma = (rs) => rs.reduce((t, r) => t + r.views, 0);
  const curto = (s) => s.replace('CR-Scan ', '');
  const daPagina = (r) => (pag === TODOS ? scanners.has(r.pagina) : r.pagina === pag);
  function agrupar(rs, campo) {
    const m = new Map();
    rs.forEach((r) => m.set(r[campo], (m.get(r[campo]) || 0) + r.views));
    return [...m].map(([k, v]) => ({ k, v })).sort((a, b) => b.v - a.v);
  }
  const principal = (rs) => { const a = agrupar(rs, 'origem'); const t = a.reduce((s, r) => s + r.v, 0); return a[0] ? { nome: a[0].k, pct: Math.round((a[0].v / t) * 100) } : null; };
  const variacao = (a, b) => (b ? pct((a / b - 1) * 100) : 'Página nova');

  function iniciar(dados) {
    D = dados;
    scanners = new Set(D.paginas.filter((p) => p.tipo === 'scanner').map((p) => p.pagina));
    $('login').hidden = true; $('painel-app').hidden = false;
    $('subtitulo').textContent = 'Site slim3d.com.br, Google Analytics 4, ' + dma(D.meta.inicio) + ' a ' + dma(D.meta.fim) + ' (28 dias)';
    $('gerado').textContent = 'Atualizado em ' + new Date(D.meta.gerado_em).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' });
    const h = decodeURIComponent(location.hash.slice(1));
    if (D.paginas.some((p) => p.pagina === h && p.tipo !== 'outra')) pag = h;
    topo(); tabelas(); quadro();
    let w = innerWidth;
    addEventListener('resize', () => { if (innerWidth !== w) { w = innerWidth; semanas(); } });
  }

  function topo() {
    const t = D.total, base = D.origens.filter((r) => r.pagina === CAT || scanners.has(r.pagina)), o = principal(base);
    const top = D.paginas.find((p) => p.tipo === 'scanner'), v = t.views_ant ? (t.views / t.views_ant - 1) * 100 : null;
    const p = $('resumo');
    p.replaceChildren('As páginas de scanners tiveram ', el('b', nf.format(t.views)), ' visualizações em 28 dias');
    if (v != null) p.append(', ', el('b', pct(v)), ' sobre os 28 dias anteriores');
    p.append('.');
    if (o) p.append(' A principal origem foi ', el('b', o.nome), ', com ', el('b', o.pct + '%'), ' dos acessos aos scanners e à categoria.');
    const cartoes = [
      ['Visualizações', nf.format(t.views), 'eram ' + nf.format(t.views_ant) + ' nos 28 dias anteriores'],
      ['Usuários', nf.format(t.usuarios), t.usuarios_ant ? pct((t.usuarios / t.usuarios_ant - 1) * 100) + ' sobre os 28 dias anteriores' : ''],
    ];
    if (o) cartoes.push(['Principal origem', o.nome, o.pct + '% das visualizações dos scanners e da categoria', 1]);
    if (top) cartoes.push(['Scanner mais visto', curto(top.pagina), nf.format(top.views) + ' visualizações', 1]);
    $('kpis').replaceChildren(...cartoes.map(([a, b, c, tx]) => { const d = el('div', null, 'sc-kpi'); d.append(el('span', a), el('b', b, tx ? 'tx' : ''), el('small', c)); return d; }));
  }

  function tabelas() {
    const linha = (p) => {
      const o = principal(D.origens.filter((r) => r.pagina === p.pagina)), tr = el('tr');
      [p.pagina, nf.format(p.views), nf.format(p.views_ant), variacao(p.views, p.views_ant), nf.format(p.usuarios), tempo(p.tempo_s), o ? o.nome : '–'].forEach((v, i) => tr.append(el('td', v, i === 6 ? 'l' : '')));
      return tr;
    };
    $('t-paginas').replaceChildren(...D.paginas.filter((p) => p.tipo !== 'outra').map(linha));
    $('t-outras').replaceChildren(...D.paginas.filter((p) => p.tipo === 'outra').map(linha));
    const h = el('tr'); ['Página', ...COL.map((c) => c[1] || c[0]), 'Total'].forEach((c) => h.append(el('th', c)));
    $('mapa-h').replaceChildren(h);
    $('mapa').replaceChildren(...D.paginas.filter((p) => p.tipo !== 'outra').map((p) => {
      const rs = D.origens.filter((r) => r.pagina === p.pagina), t = soma(rs), tr = el('tr');
      tr.append(el('td', p.pagina));
      COL.forEach(([c]) => {
        const v = soma(rs.filter((r) => r.origem === c)), td = el('td', v ? nf.format(v) : '–');
        if (v) { const f = v / t; td.style.background = 'rgba(89,78,248,' + (0.08 + f * 0.92).toFixed(2) + ')'; td.style.color = f > 0.75 ? '#fff' : '#000'; if (f > 0.5) td.style.fontWeight = 700; td.title = Math.round(f * 100) + '% das visualizações desta página'; }
        tr.append(td);
      });
      const td = el('td', nf.format(t)); td.style.fontWeight = 700; tr.append(td);
      return tr;
    }));
  }

  function quadro() {
    const opcoes = [[TODOS, 'Todos os scanners'], ...D.paginas.filter((p) => p.tipo === 'categoria').map((p) => [p.pagina, p.pagina]), ...[...scanners].map((p) => [p, curto(p)])];
    $('chips').replaceChildren(...opcoes.map(([k, r]) => {
      const b = el('button', r, 'sc-chip'); b.type = 'button'; b.setAttribute('aria-pressed', String(k === pag));
      b.addEventListener('click', () => { pag = k; history.replaceState(null, '', k === TODOS ? location.pathname : '#' + encodeURIComponent(k)); quadro(); $('chips').querySelector('[aria-pressed=true]').focus({ preventScroll: true }); });
      return b;
    }));
    const o = principal(D.origens.filter(daPagina));
    let L;
    if (pag === TODOS) {
      const ps = D.paginas.filter((p) => p.tipo === 'scanner'), a = soma(ps), b = ps.reduce((t, p) => t + p.views_ant, 0);
      L = [['Visualizações', nf.format(a)], ['28 dias antes', nf.format(b)], ['Variação', variacao(a, b)]];
    } else {
      const p = D.paginas.find((x) => x.pagina === pag);
      L = [['Visualizações', nf.format(p.views)], ['28 dias antes', nf.format(p.views_ant)], ['Variação', variacao(p.views, p.views_ant)], ['Usuários', nf.format(p.usuarios)], ['Tempo médio', tempo(p.tempo_s)]];
    }
    if (o) L.push(['Principal origem', o.nome + ' (' + o.pct + '%)']);
    $('stats').replaceChildren(...L.map(([a, b]) => { const d = el('div'); d.append(el('span', a), el('b', b)); return d; }));

    barras('g-origem', agrupar(D.origens.filter(daPagina), 'origem'));
    barras('g-campanha', agrupar(D.campanhas.filter(daPagina).map((r) => ({ ...r, rot: r.campanha + (r.plataforma === 'Meta Ads' ? ' (Meta Ads)' : '') })), 'rot'), 8, 'Outras campanhas');
    [['estado', 'Outros estados'], ['cidade', 'Outras cidades'], ['dispositivo']].forEach(([d, resto]) => barras('g-' + d, agrupar(D.publico.filter((r) => r.dimensao === d && daPagina(r)), 'item'), 8, resto));
    semanas();
  }

  function barras(id, rs, max = 99, resto) {
    const alvo = $(id);
    if (!rs.length) { alvo.replaceChildren(el('p', 'Nenhum acesso registrado no período.', 'sc-n')); return; }
    const t = rs.reduce((s, r) => s + r.v, 0);
    if (rs.length > max + 1) rs = [...rs.slice(0, max), { k: resto, v: rs.slice(max).reduce((s, r) => s + r.v, 0), resto: true }];
    const m = Math.max(...rs.map((r) => r.v));
    alvo.replaceChildren(...rs.map((r) => {
      const l = el('div', null, 'sc-bar'), tr = el('div', null, 't'), f = el('div', null, 'f'), v = el('span', nf.format(r.v), 'v');
      f.style.width = (r.v / m) * 100 + '%'; if (r.resto) f.style.background = 'var(--cinza)';
      tr.append(f); v.append(el('em', ' (' + Math.round((r.v / t) * 100) + '%)')); l.append(el('span', r.k, 'r'), tr, v);
      return l;
    }));
  }

  function semanas() {
    const alvo = $('g-semana'), m = new Map(D.meta.semanas.map((s) => [s, 0]));
    D.semanas.filter(daPagina).forEach((r) => m.set(r.semana, (m.get(r.semana) || 0) + r.views));
    const ds = [...m].map(([x, v]) => ({ x, v }));
    alvo.replaceChildren();
    const w = alvo.clientWidth || 520, h = 270, x = d3.scaleBand(ds.map((d) => d.x), [0, w]).padding(0.22), y = d3.scaleLinear([0, d3.max(ds, (d) => d.v) || 1], [h - 26, 24]);
    const svg = d3.select(alvo).append('svg').attr('viewBox', `0 0 ${w} ${h}`).attr('height', h).attr('role', 'img').attr('aria-label', 'Visualizações por semana');
    svg.append('line').attr('x2', w).attr('y1', h - 25.5).attr('y2', h - 25.5).attr('stroke', '#D0D0D0');
    const tip = el('div', null, 'sc-tip'); tip.hidden = true; alvo.append(tip);
    const passo = Math.ceil(40 / x.step());
    ds.forEach((d, i) => {
      const cx = x(d.x) + x.bandwidth() / 2;
      svg.append('rect').attr('x', x(d.x)).attr('width', x.bandwidth()).attr('y', y(d.v)).attr('height', Math.max(d.v ? 1 : 0, h - 26 - y(d.v))).attr('rx', 2).attr('fill', d.x >= D.meta.inicio ? '#594EF8' : '#ACA7FC');
      if (x.step() >= 21) svg.append('text').attr('x', cx).attr('y', y(d.v) - 6).attr('text-anchor', 'middle').style('fill', '#000').style('font-size', x.step() < 28 ? '11px' : null).text(nf.format(d.v));
      if ((ds.length - 1 - i) % passo === 0) svg.append('text').attr('x', cx).attr('y', h - 7).attr('text-anchor', 'middle').text(dm(d.x));
      svg.append('rect').attr('x', x(d.x)).attr('width', x.step()).attr('height', h).attr('fill', 'transparent')
        .on('pointerenter pointerdown', () => { tip.textContent = 'Semana de ' + dm(d.x) + ': ' + nf.format(d.v); tip.hidden = false; tip.style.left = Math.max(0, Math.min(w - tip.offsetWidth, cx - tip.offsetWidth / 2)) + 'px'; })
        .on('pointerleave', () => { tip.hidden = true; });
    });
  }
})();

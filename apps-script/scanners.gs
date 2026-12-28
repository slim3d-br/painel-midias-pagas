/**
 * Cópia de referência. A versão que roda fica na planilha base (Extensões > Apps Script,
 * projeto "Painel Diretoria - Coleta GA4") e é chamada no fim de atualizarTudo(), todo dia às 6h30.
 * Usa rodarRelatorio_, gravarAba_, registrarLog_ e dataIso_, que já existem nesse projeto.
 *
 * Acessos às páginas de scanners (endereço com "scan"), para a página /scanners/ do painel no GitHub.
 * Abas gravadas: ga4_scanners_diario, ga4_scanners_paginas, ga4_scanners_publico.
 * Período: 28 dias até ontem, comparados aos 28 anteriores. Erro aqui não interrompe a coleta principal.
 */
function atualizarScanners() {
  const inicio = new Date();
  try {
    const filtro = {filter: {fieldName: 'unifiedPagePathScreen', stringFilter: {matchType: 'CONTAINS', value: 'scan', caseSensitive: false}}};
    const pag = {name: 'unifiedPagePathScreen'};
    const atual = {startDate: '28daysAgo', endDate: 'yesterday'};
    const anterior = {startDate: '56daysAgo', endDate: '29daysAgo'};

    const diario = rodarRelatorio_({
      dateRanges: [{startDate: '119daysAgo', endDate: 'yesterday'}],
      dimensions: [{name: 'date'}, pag, {name: 'sessionSource'}, {name: 'sessionMedium'}, {name: 'sessionCampaignName'}],
      metrics: [{name: 'screenPageViews'}],
      dimensionFilter: filtro
    }).map((r) => [dataIso_(r[0]), r[1], r[2], r[3], r[4], +r[5]]);

    // Usuários não podem ser somados entre dias ou páginas: por isso vêm prontos do GA4, por período.
    const metricas = [{name: 'screenPageViews'}, {name: 'activeUsers'}, {name: 'userEngagementDuration'}];
    const paginas = [];
    [['atual', atual, 28, 1], ['anterior', anterior, 56, 29]].forEach(([nome, faixa, de, ate]) => {
      const ini = diaAtras_(de), fim = diaAtras_(ate);
      rodarRelatorio_({dateRanges: [faixa], metrics: metricas, dimensions: [{name: 'streamName'}], dimensionFilter: filtro})
        .forEach((r) => paginas.push([nome, ini, fim, 'TOTAL', +r[1], +r[2], +r[3]]));
      rodarRelatorio_({dateRanges: [faixa], metrics: metricas, dimensions: [pag], dimensionFilter: filtro})
        .forEach((r) => paginas.push([nome, ini, fim, r[0], +r[1], +r[2], +r[3]]));
    });

    const publico = [];
    [['estado', 'region'], ['cidade', 'city'], ['dispositivo', 'deviceCategory']].forEach(([nome, dim]) => {
      rodarRelatorio_({dateRanges: [atual], metrics: [{name: 'screenPageViews'}], dimensions: [pag, {name: 'country'}, {name: dim}], dimensionFilter: filtro})
        .forEach((r) => publico.push([r[0], nome, r[1], r[2], +r[3]]));
    });

    gravarAba_('ga4_scanners_diario', ['data', 'pagina', 'origem', 'midia', 'campanha', 'visualizacoes'], diario);
    gravarAba_('ga4_scanners_paginas', ['periodo', 'inicio', 'fim', 'pagina', 'visualizacoes', 'usuarios', 'engajamento_s'], paginas);
    gravarAba_('ga4_scanners_publico', ['pagina', 'dimensao', 'pais', 'item', 'visualizacoes'], publico);
    registrarLog_('ok', 'Scanners atualizados: ' + diario.length + ' linhas', inicio);
  } catch (e) {
    registrarLog_('erro', 'Scanners: ' + String(e && e.message || e), inicio);
  }
}

function diaAtras_(n) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return Utilities.formatDate(d, 'America/Sao_Paulo', 'yyyy-MM-dd');
}

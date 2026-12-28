# Painel de Mídias Pagas · Slim 3D

Painel da diretoria com faturamento da Tray, investimento e ROAS do Google Ads e origem das compras no GA4.
Publicado no GitHub Pages e aberto **somente com senha**: os números ficam criptografados (AES-256-GCM, chave derivada da senha com PBKDF2, 600 mil iterações) e só são abertos no navegador de quem digita a senha. Nem o repositório nem o site guardam números em texto aberto.

## Como funciona
1. Todo dia a planilha **Painel Diretoria Slim 3D · Base de dados** recebe os dados do Google Ads (05h) e do GA4 (06h30).
2. Às 07h10 o workflow **Atualizar painel** (`.github/workflows/painel.yml`) lê a planilha, monta as tabelas, criptografa com a senha e publica na branch `gh-pages`.
3. Também roda a cada alteração na `main` e pode ser disparado à mão em *Actions > Atualizar painel > Run workflow*.

Todas as fontes são cortadas na mesma data (a mais atrasada entre Tray, Google Ads e GA4), para o ROAS comparar sempre o mesmo período.

## Abas da planilha usadas
| Aba | Origem | Atualização |
|---|---|---|
| `ads_campanhas_diario` | Google Ads | automática, todo dia |
| `ga4_canais_diario` | GA4 | automática, todo dia |
| `ga4_canais_ajuste` | GA4 (leitura de 08/12/2026) | fixa: substitui ago a out/2026, quando a tag de compra estava quebrada |
| `tray_mensal` | Tray, por mês (faturamento, pedidos, site, vendedor, origem Google) e `dados_ate` | manual por enquanto |
| `tray_categoria_mensal` | Tray, por mês e categoria | manual por enquanto |
| `marcos` | Linha do tempo do rastreamento | manual |

Campanha nova do Google Ads: inclua o nome e a categoria em `config/campanhas_categoria.csv`. Sem isso, o painel classifica pelo nome e avisa na aba Notas.

## Página de scanners (`/scanners/`)
Acessos e origens das páginas de scanners no GA4, nos últimos 28 dias, com a mesma senha do painel. Não mostra vendas.
- Coleta: `atualizarScanners()` no Apps Script da planilha base (cópia em `apps-script/scanners.gs`), todo dia junto com a coleta do GA4.
- Abas: `ga4_scanners_diario`, `ga4_scanners_paginas` e `ga4_scanners_publico`. São regravadas por inteiro, não edite à mão.
- Montagem: `scripts/scanners.mjs`. Scanner novo entra sozinho se o endereço terminar em `cr-scan-<modelo>`; outras páginas com "scan" no endereço vão para "Outras páginas da linha".
- Se os dados de scanners falharem, o painel principal é publicado normalmente e o aviso aparece em *Actions*.

## Configuração
**Secret** (*Settings > Secrets and variables > Actions*): `PAINEL_SENHA`, a senha do painel (mínimo 8 caracteres). Trocar a senha desloga todos os navegadores que tinham "Lembrar".

**Acesso à planilha, sem chave:** a organização bloqueia chaves de conta de serviço (`iam.disableServiceAccountKeyCreation`), então o workflow entra no Google por **federação de identidade** (Workload Identity Federation):
- Projeto Google Cloud `project-44dab75a-0e09-4487-818` (número 36243340118).
- Pool `github`, provedor `slim3d-br` (emissor `https://token.actions.githubusercontent.com`), aceitando só o repositório `slim3d-br/painel-midias-pagas`.
- Conta de serviço `painel-midias-pagas@project-44dab75a-0e09-4487-818.iam.gserviceaccount.com`, sem papéis no projeto, com a planilha base compartilhada como **Leitor** e o papel `Workload Identity User` concedido só a este repositório.

Opcional: variável `PLANILHA_ID`, se a planilha base mudar.

GitHub Pages: *Settings > Pages > Source: Deploy from a branch > gh-pages / (root)*.

## Rodar no computador
```bash
FONTE_LOCAL=pasta_com_as_abas_em_csv PAINEL_SENHA=sua-senha node scripts/build.mjs
cd public && python3 -m http.server 8000
```
Nunca suba CSVs com dados para este repositório.

## Se o painel parar de atualizar
1. Veja a última execução em *Actions*. Falhas também chegam por e-mail.
2. Erro de autenticação no Google: confira se o provedor `slim3d-br` e a conta de serviço continuam ativos no Google Cloud e se a planilha segue compartilhada com a conta.
3. O GitHub pausa workflows agendados de repositórios sem atividade por 60 dias. Se acontecer, reative em *Actions*.

Slim 3D Impressoras · uso interno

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

## Configuração (Settings > Secrets and variables > Actions)
| Nome | Tipo | Descrição |
|---|---|---|
| `PAINEL_SENHA` | Secret | Senha do painel (mínimo 8 caracteres). Trocar a senha desloga todos os navegadores que tinham "Lembrar". |
| `GOOGLE_SA_JSON` | Secret | JSON da conta de serviço do Google Cloud (API Google Sheets ativada). Compartilhe a planilha com o e-mail da conta como **Leitor**. |
| `PLANILHA_ID` | Variable (opcional) | ID da planilha base, se mudar. |

GitHub Pages: *Settings > Pages > Source: Deploy from a branch > gh-pages / (root)*.

## Rodar no computador
```bash
FONTE_LOCAL=pasta_com_as_abas_em_csv PAINEL_SENHA=sua-senha node scripts/build.mjs
cd public && python3 -m http.server 8000
```
Nunca suba CSVs com dados para este repositório.

## Se o painel parar de atualizar
1. Veja a última execução em *Actions*. Falhas também chegam por e-mail.
2. Erro de autenticação no Google: confira o secret `GOOGLE_SA_JSON` e se a planilha continua compartilhada com a conta de serviço.
3. O GitHub pausa workflows agendados de repositórios sem atividade por 60 dias. Se acontecer, reative em *Actions*.

Slim 3D Impressoras · uso interno

"""Resume a exportação da Tray (pedidos + produtos vendidos) nas linhas das abas
tray_mensal e tray_categoria_mensal da planilha base. Não grava nada: imprime as linhas para colar.

Uso: python3 scripts/tray_exportacao.py pedidos.csv produtos_vendidos.csv AAAA-MM-DD(última data completa)

Regras (as mesmas do painel):
- Pedidos válidos: todos, menos status CANCELADO e CANCELADO AUT.
- Faturamento: coluna Total do pedido. Vendedor: canal de venda PARTICULAR.
- Origem Google: parceiro 3361 ou 4154, ou UTM Source contendo "google".
- Categoria: pelo nome do produto (função categoria); faturamento por categoria = preço x quantidade dos itens.
Nunca suba as exportações da Tray para o repositório: elas têm dados de clientes.
"""
import html, re, sys
import pandas as pd

def num(s):
    return pd.to_numeric(s.fillna('0').str.replace('.', '', regex=False).str.replace(',', '.', regex=False))

def categoria(nome):
    n = html.unescape(str(nome)).lower()
    if re.search(r'scanner|cr-scan|raptor|otter|ferret', n): return 'Scanners'
    if re.search(r'sensor de corte|cabo|placa|extrusora|bico|hotend|tubo ptfe', n): return 'Peças e acessórios'
    if re.search(r'^(caixa \d+un )?filamento|^kit .*filamento', n): return 'Filamentos'
    if re.search(r'resina|wash|w&c|saturn|mars|mercury|photon|halot|odontol|sla\b|dlp', n): return 'Resina (SLA/Odonto)'
    if (re.search(r'^(anycubic|creality|elegoo|bambu|flashforge|sovol|two trees|qidi)\s+.*\btipo\b|kobra|ender 3 v3|\bk1c?\b|\bk2\b|creality hi\b|centauri|neptune', n)
            and not re.search(r'manta|kit hotend|placa|película|filme|motor|kit cabos|buffer|nema|capa|silicone|resist|termistor|mesa aquecida|desumidificador|sensor', n)):
        return 'Impressoras FDM'
    return 'Peças e acessórios'

def main(pf, itf, ate):
    p = pd.read_csv(pf, sep=';', encoding='latin-1', dtype=str)
    i = pd.read_csv(itf, sep=';', encoding='latin-1', dtype=str)
    p['Total'] = num(p['Total']); p['dt'] = pd.to_datetime(p['Data'], format='%d/%m/%Y')
    p = p[~p['Status pedido'].fillna('').str.upper().str.startswith('CANCELADO') & (p.dt <= ate)].copy()
    p['vendedor'] = p['Canal de venda'].eq('PARTICULAR')
    p['google'] = p['Parceiro'].isin(['3361', '4154']) | p['UTM Source'].fillna('').str.lower().str.contains('google')
    p['mes'] = p.dt.dt.strftime('%Y-%m')
    i['valor'] = num(i['Preço venda']) * num(i['Quantidade']); i['categoria'] = i['Nome produto'].map(categoria)
    i = i.merge(p[['Pedido', 'mes', 'vendedor', 'google']], left_on='Código pedido', right_on='Pedido', how='inner')
    print('tray_mensal: mes, receita, pedidos, receita_site, receita_vendedor, receita_google_tray, pedidos_google_tray, dados_ate')
    for mes, g in p.groupby('mes'):
        print(mes, round(g.Total.sum(), 2), len(g), round(g[~g.vendedor].Total.sum(), 2), round(g[g.vendedor].Total.sum(), 2),
              round(g[g.google].Total.sum(), 2), int(g.google.sum()), ate, sep='\t')
    print('\ntray_categoria_mensal: mes, categoria, receita, receita_google_tray, receita_vendedor')
    for (mes, cat), g in i.groupby(['mes', 'categoria']):
        print(mes, cat, round(g.valor.sum(), 2), round(g[g.google].valor.sum(), 2), round(g[g.vendedor].valor.sum(), 2), sep='\t')

if __name__ == '__main__':
    main(*sys.argv[1:4])

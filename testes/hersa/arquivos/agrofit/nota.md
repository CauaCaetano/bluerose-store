# Agrofit (dados abertos do MAPA) - colunas reais

Conjunto: https://dados.agricultura.gov.br/dataset/sistema-de-agrotoxicos-fitossanitarios-agrofit
Recursos (CSV, separador `;`, UTF-8, baixados em 14/12/2026; o servidor reseta conexao de `curl` sem User-Agent de navegador):
- Produtos formulados: https://dados.agricultura.gov.br/dataset/6c913699-e82e-4da3-a0a1-fb6c431e367f/resource/d30b30d7-e256-484e-9ab8-cd40974e1238/download/agrofitprodutosformulados.csv
- Produtos tecnicos: https://dados.agricultura.gov.br/dataset/6c913699-e82e-4da3-a0a1-fb6c431e367f/resource/a200c70b-e025-4a9a-be1b-ec7275d7921f/download/agrofitprodutostecnicos.csv (nao baixado; so formulados importam para aplicacao)

## Formulados: tamanho
399.399.641 bytes (~381 MB); 282.649 linhas de dados; 4.451 registros distintos (NR_REGISTRO); 245 valores distintos de CULTURA. Uma linha = produto x cultura x praga (por isso tantas linhas). Zero linhas com numero de colunas diferente de 15.

## 15 colunas (reais, na ordem)
NR_REGISTRO; MARCA_COMERCIAL; FORMULACAO; INGREDIENTE_ATIVO; TITULAR_DE_REGISTRO; CLASSE; MODO_DE_ACAO; CULTURA; PRAGA_NOME_CIENTIFICO; PRAGA_NOME_COMUM; EMPRESA_PAIS_TIPO; CLASSE_TOXICOLOGICA; CLASSE_AMBIENTAL; ORGANICOS; SITUACAO

## Tem cultura / praga / dose?
- Cultura: SIM (`CULTURA`, ex.: "Soja", "Soja OGM", "Todas as culturas", vazio em alguns).
- Praga: SIM (`PRAGA_NOME_CIENTIFICO`, `PRAGA_NOME_COMUM`).
- Dose / volume de calda / intervalo de seguranca / modalidade de aplicacao (aerea): NAO. Nenhuma coluna de dose. Dose so existe na bula (nao no CSV aberto).
- Concentracao do ingrediente ativo vem embutida em texto em `INGREDIENTE_ATIVO` (ex.: "(20 g/L)").

## Cuidados
- NR_REGISTRO vem com espaco no fim (`"35226 "`); fazer trim.
- Campos com `;` dentro de aspas (MARCA_COMERCIAL com virgula/aspas, EMPRESA_PAIS_TIPO enorme com " + "). Usar parser CSV de verdade, nao split.
- Alguns textos tem caracteres corrompidos na origem (U+FFFD em acentos, ex. "Abóbora").
- A planilha oficial do relatorio mensal do MAPA tem aba com lista de produtos do Agrofit (ver ../mapa/nota.md): casar por marca comercial.

## Amostra
`agrofit-formulados-amostra300.csv`: as primeiras 300 linhas de dados + cabecalho, mesmas 15 colunas (~500 KB porque EMPRESA_PAIS_TIPO e longa). Dados publicos do MAPA (dados abertos).

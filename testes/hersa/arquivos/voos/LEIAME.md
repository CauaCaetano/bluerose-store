# Arquivos de voo (P0a)

## Resultado: nenhum arquivo REAL baixado
Busca no GitHub (api), documentacao e foruns: nao ha exemplo publico de exportacao DJI SmartFarm/Agras ou XAG com licenca que permita redistribuir. Os repositorios achados nao trazem amostras (ou nao tem licenca). Nao foi copiado nada de terceiros. Para perfil "DJI real", pedir arquivos a clientes da demonstracao/beta (remover nome, CPF, coordenadas reais da fazenda).

## Estrutura REAL documentada (de codigo aberto e docs; nao e arquivo)
1. DJI SmartFarm, aba Task History > Download: **.xlsx** com planilha chamada `flight record`. Colunas confirmadas pelo conversor https://github.com/MaccaDroneMate/flyfreely-uploader (main.py; sem licenca declarada, so lemos os nomes): `Flight time` (texto "AAAA-MM-DD HH:MM:SS-..." ; o codigo separa por espaco e por "-"), `Flight duration(min:sec)`, `Task Type`, `Pliot Name` (sic, erro de grafia da DJI), `Aircraft name`, `Battery SN`. Pode haver outras colunas nao listadas; nao confirmadas. Doc: https://knowledge.flyfreely.io/importing-agras-data-into-flyfreely
2. DJI Agras KML de voo (usado pelo AirData: https://groups.google.com/g/airdata/c/OsOtDN9P_aM). Atributos por feicao de linha (de https://github.com/sergiosanlunTK4/DJI_Agras_KML-2-JD_WORKS, sem licenca, so lemos nomes): `Pilot_Name`, `Aircraft_Name`, `Route_Spacing`, `Task_Flight_Speed`, `Task_Area`, `Spray_amount`.
3. Controle Agras importa limite de talhao como Shapefile WGS84 em `SD Card/disk/dji/ShapeFile` (https://github.com/JoaquinAkerman/KML-and-KMZ-to-Shapefile); a SmartFarm/Agras nao tem exportacao automatica para terceiros (FlyFreely).
4. XAG One e CSV generico lat/lon/tempo: nenhuma documentacao de colunas encontrada. O CSV sintetico e uma suposicao nossa.

## Arquivos SINTETICOS (inventados, sem dado de ninguem; talhao ficticio ~10 ha)
- `sintetico-dji-smartfarm-flight-record.xlsx`: aba `flight record`, as 6 colunas confirmadas, 3 voos (um de 48 s para testar voo curto). Formato do fuso em `Flight time` e suposicao.
- `sintetico-dji-agras-talhao-trajeto.kml`: Polygon do limite + LineString em zigue-zague (faixa 6 m) com ExtendedData `Pilot_Name`, `Aircraft_Name`, `Route_Spacing`, `Task_Flight_Speed`, `Task_Area`, `Spray_amount`. Estrutura de ExtendedData (Data/value) e suposicao; DJI real pode usar SimpleData.
- `sintetico-trajeto-piloto.csv`: tempo_iso, lat, lon, altura_m, velocidade_ms, bico_ligado, vazao_l_ha (formato generico para o mapeador de colunas).
Nada aqui valida o parser contra a DJI real: tratar como teste de contrato, nao de compatibilidade.

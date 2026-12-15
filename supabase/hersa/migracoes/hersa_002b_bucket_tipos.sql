-- Hersa 2 / pedido do P4 — NÃO APLICADA (muda a configuração de um bucket que outros sistemas usam; espera o aceite do dono).
-- Só AMPLIA a lista de tipos aceitos em nexo-anexos (mantém jpeg/png/webp/pdf e o limite de 5 MB) para trajetos
-- ({espaco}/hersa/trajetos/{vooId}.{hash16}.json.gz) e arquivos brutos dos controles (KML/KMZ/CSV/XLSX/zip).
-- As políticas de leitura/gravação por empresa (sou_membro / pode_escrever na pasta 1) não mudam.
-- application/octet-stream aceita qualquer conteúdo; só deixe se o app não conseguir mandar o tipo certo.
update storage.buckets
   set allowed_mime_types = (
     select array_agg(distinct t order by t) from unnest(coalesce(allowed_mime_types, '{}') || array[
       'application/gzip', 'application/json', 'application/zip', 'text/csv',
       'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
       'application/vnd.google-earth.kml+xml', 'application/vnd.google-earth.kmz',
       'application/octet-stream'
     ]) t)
 where id = 'nexo-anexos';

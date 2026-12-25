// Explica a recusa do Emissor Nacional da NFS-e em palavras do dono. Fonte: perguntas frequentes do gov.br/nfse (v1.5, 23/11/2026).
const E = [
  ['E0160', 'O regime da empresa não bate com o cadastro do Simples no mês do serviço. Confira o regime em Administração, Nota fiscal, com o contador. Se nada mudou, espere algumas horas e emita de novo.'],
  ['E0039', 'A prefeitura ainda não liberou os emissores nacionais. Só ela resolve: peça a liberação no convênio.'],
  ['E0037 E0038', 'A cidade não tem convênio ativo na nota nacional. Só a prefeitura resolve.'],
  ['E0025', 'A prefeitura liberou a sua empresa numa data depois desse serviço. Peça para corrigir a data de autorização no cadastro.'],
  ['E0540', 'A prefeitura marcou esse serviço como não tributado. Quem corrige é a cidade onde o ISS é devido.'],
  ['E0015', 'A data do serviço está no futuro. Use o dia em que ele foi feito.'],
  ['E0016 E1270', 'O serviço é de antes de a cidade entrar na nota nacional. Confira a data. Se está certa, pergunte à prefeitura como emitir.'],
  ['E0018 E0020', 'A data do serviço é de antes da abertura do CNPJ. Corrija a data.'],
  ['E0312', 'A cidade não tinha esse serviço cadastrado nessa data. A prefeitura pode autorizar a nota antiga.'],
  ['E0240 E1309', 'O CEP do cliente não existe ou é de outra cidade. Corrija o endereço no cadastro do cliente.'],
  ['E0202', 'O cliente e a sua empresa têm o mesmo CNPJ. Matriz e filial também não podem.'],
  ['E0031', 'O cliente só pode reter o ISS quando o imposto é da cidade dele. Emita sem marcar a retenção.'],
  ['E0316', 'O código NBS não existe na tabela nacional. Peça ao contador o código de 9 números e corrija em Dados fiscais dos serviços.'],
  ['E0710 E0713', 'O percentual do Simples foi preenchido, mas a empresa é MEI ou está fora do Simples. Confira o regime em Administração, Nota fiscal.'],
  ['E0675 E0676', 'CPF e MEI não informam PIS, Cofins e outras retenções federais. Emita pelo valor cheio.'],
  ['E0717 E0718', 'O certificado digital não serviu. Ele precisa ser do CNPJ que emite. Confira na conta do emissor.'],
  ['E0010', 'A série é de outro canal. No emissor, use uma série entre 1 e 49999.'],
  ['E0822 E0827', 'O cancelamento automático não vale mais para essa nota. Peça análise fiscal no site do Emissor Nacional. A prefeitura decide.'],
  ['E0840', 'Já existe um pedido de cancelamento em análise. Espere a resposta da prefeitura.'],
];
export function explicaNfse(motivo) {
  const cs = (String(motivo || '').toUpperCase().match(/\bE\d{4}\b/g) || []);
  return [...new Set(cs.map((c) => E.find(([k]) => k.split(' ').includes(c))?.[1]).filter(Boolean))].join(' ');
}

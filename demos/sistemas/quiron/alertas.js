// Quíron · avisos do sino e da tela inicial
import { iso } from './util.js?v=14';
import { S, tem } from './dados.js?v=14';
// ---------------------------------------------------------------- alertas (sino e tela inicial)
export function alertas() {
  const hoje = iso(new Date()), em30 = iso(new Date(Date.now() + 30 * 864e5)), r = [];
  if (tem('clinica')) {
    const venc = S.D.vacinas.filter((v) => v.proxima_dose && v.proxima_dose <= em30 && !S.D.vacinas.some((o) => o !== v && o.pet_id === v.pet_id && o.nome === v.nome && o.aplicada_em > v.aplicada_em));
    if (venc.length) r.push({ n: venc.length, txt: venc.length === 1 ? 'vacina próxima do vencimento' : 'vacinas próximas do vencimento', icone: 'seringa', cls: '', ir: '#/clientes?aba=vacinas' });
  }
  const falta = S.D.produtos.filter((p) => p.ativo && Number(p.estoque) <= Number(p.minimo) && tem(p.area === 'loja' ? 'loja' : p.area));
  if (falta.length) r.push({ n: falta.length, txt: falta.length === 1 ? 'produto precisa de reposição' : 'produtos precisam de reposição', icone: 'caixa', cls: '', ir: '#/pdv?aba=estoque' });
  const amanha = iso(new Date(Date.now() + 864e5));
  const conf = S.D.agenda.filter((a) => ['agendado'].includes(a.status) && !a.confirmado_whatsapp && iso(new Date(a.inicio)) >= hoje && iso(new Date(a.inicio)) <= amanha);
  if (conf.length) r.push({ n: conf.length, txt: conf.length === 1 ? 'confirmação pendente' : 'confirmações pendentes', icone: 'agenda', cls: 'a-azul', ir: '#/agenda' });
  const pend = S.D.cobrancas.filter((c) => c.status === 'pendente' && c.vencimento <= hoje);
  if (pend.length && tem('banho')) r.push({ n: pend.length, txt: pend.length === 1 ? 'cobrança de pacote em aberto' : 'cobranças de pacote em aberto', icone: 'moedas', cls: 'a-verm', ir: '#/banho?aba=assinaturas' });
  return r;
}


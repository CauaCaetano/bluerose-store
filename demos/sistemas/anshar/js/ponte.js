// Coisas usadas por várias telas: mensagens prontas do WhatsApp, pagamento e cadastro rápido de cliente.
import { esc, brl, dataBR, hoje, maisDias, janela, num, campoNum, r2, zap, toast, semAcento } from './util.js';
import { S, por, FORMAS, falta, linkOrcamento, caixaAberto, pode, nomePessoa } from './dados.js';
import { atualizado } from './extra.js';
import { pixMensagem } from './geral8-regras.js'; // Pix copia e cola com o valor
import { contatoPara, papelDa } from './geral9-regras.js'; // geral 9: cada mensagem vai para o contato certo do cliente
export * from './dados.js';

// textos do WhatsApp: a empresa troca em Administração, Mensagens e cobrança. O que está entre chaves é preenchido na hora.
export const TEXTOS = {
  orcamento: ['Enviar o orçamento', 'Olá, {cliente}! Aqui é da {empresa}. O orçamento de “{servico}” ficou em {valor}. Dá para ver e aprovar por aqui: {link}'],
  resposta: ['Cobrar a resposta do orçamento', 'Olá, {cliente}! Aqui é da {empresa}. Conseguiu ver o orçamento de “{servico}”, de {valor}? Ele vale até {validade}. {link}'],
  visita: ['Confirmar dia e hora', 'Olá, {cliente}! Aqui é da {empresa}. Confirmando: {servico}, {data}. Pode ser?'],
  caminho: ['Avisar que está a caminho', 'Olá, {cliente}! Aqui é da {empresa}. {pessoa} está a caminho para fazer: {servico}.'],
  pronto: ['Avisar que está pronto', 'Olá, {cliente}! O seu pedido {numero} ({servico}) está pronto. {falta} {empresa}'],
  aparelho_pronto: ['Aparelho pronto para retirar (assistência: use {aparelho}, {conta}, {garantia}, {pix})', 'Olá, {cliente}! Seu {aparelho} está pronto. {conta} {garantia} {pix} Pode retirar aqui na {empresa}. OS {numero}.'],
  resumo: ['Enviar o pedido', 'Olá, {cliente}! Segue o seu pedido {numero} na {empresa}: {valor}. {link}'],
  cobranca: ['Cobrar', 'Olá, {cliente}! Aqui é da {empresa}. Passando para lembrar de {valor} ({servico}), com vencimento em {vencimento}. {pix} Se já pagou, pode desconsiderar.'],
  retorno: ['Procurar o cliente de novo', 'Olá, {cliente}! Aqui é da {empresa}. Deu tudo certo com o último serviço? Se precisar de algo, é só responder aqui.'],
  revisao: ['Lembrar da revisão', 'Olá, {cliente}! Aqui é da {empresa}. Está na hora da revisão: {servico}. Qual dia fica bom para você?'],
  niver: ['Dar parabéns', 'Olá, {cliente}! A {empresa} deseja um feliz aniversário.'] };
export const texto = (k, v) => { let m = (S.cfg.mensagens?.[k] || '').trim() || (k === 'revisao' && S.perfil?.ramo === 'petshop' ? 'Olá, {cliente}! Aqui é da {empresa}. Está na hora de trazer {servico}. Qual dia fica bom para você?' : TEXTOS[k][1]); const d = { empresa: S.cfg.nome, pix: S.cfg.pix ? `Chave Pix: ${S.cfg.pix}.` : '', horario: S.cfg.horario || '', ...v }; if (!d.cliente) m = m.replace(/,? \{cliente\}/g, '');
  return m.replace(/\{(\w+)\}/g, (_, x) => d[x] ?? '').replace(/\n +/g, '\n').replace(/ {2,}/g, ' ').replace(/ +([.,!?])/g, '$1').trim(); };
const nome1 = (c) => c?.nome.split(' ')[0] || '';
// quem recebe a mensagem k deste cliente (sem contato marcado, é o próprio cliente); quemPaga faz o mesmo com as linhas das telas de cobrança
export const alvo = (c, k) => { const q = c && contatoPara(S.contatos, c, papelDa(k)); return q?.papel ? q : c; };
export const quemPaga = (x, id, campo = 'cliente') => { const q = x && contatoPara(S.contatos, { id }, 'paga'); return q?.papel ? { ...x, [campo]: q.nome, telefone: q.telefone } : x; };
export const mensagens = (p) => { const c = por('clientes', p.cliente_id), v = { cliente: nome1(c), servico: p.titulo, numero: p.numero, valor: brl(p.total), falta: falta(p) > 0 ? `Falta acertar ${brl(falta(p))}. ${pixMensagem(S.cfg, falta(p))}` : '', link: S.demo ? '' : linkOrcamento(p), validade: dataBR(p.validade), pessoa: p.responsavel ? nomePessoa(p.responsavel).split(' ')[0] : 'A equipe',
  data: p.agendado ? `dia ${dataBR(p.agendado)} às ${new Date(p.agendado).toTimeString().slice(0, 5)}` : 'data a combinar' }; return Object.fromEntries(['orcamento', 'resposta', 'visita', 'caminho', 'pronto', 'resumo'].map((k) => [k, texto(k, { ...v, cliente: nome1(alvo(c, k)) })])); };
export function falar(c, k, v = {}) { c = alvo(c, k); if (!c?.telefone) throw new Error('Cadastre o WhatsApp do cliente primeiro.'); zap(c.telefone, texto(k, { cliente: nome1(c), ...v })); }
export const cobranca = (l) => { try { localStorage.setItem('anshar-cobrou:' + S.espaco, '1'); } catch { /* sem armazenamento */ } return cobranca0(l); };
// tudo o que o cliente deve numa mensagem só: com mais de uma conta aberta, soma todas e cita a mais antiga
export function cobraTudo(c) {
  const deve = Number(S.resumo?.[c.id]?.deve || 0), l = S.D.lancamentos.filter((x) => x.cliente_id === c.id && x.tipo === 'entrada' && !x.pago_em && !x.estorno_de).sort((a, b) => (a.vencimento < b.vencimento ? -1 : 1)), base = l.reduce((a, x) => a + Number(x.valor), 0);
  if (l.length === 1 && Math.abs(base - deve) < 0.01) return cobranca(l[0]); const v = l.length && Math.abs(base - deve) < 0.01 ? l.reduce((a, x) => a + atualizado(x), 0) : deve;
  try { localStorage.setItem('anshar-cobrou:' + S.espaco, '1'); } catch { /* sem armazenamento */ }
  return falar(c, 'cobranca', { pix: pixMensagem(S.cfg, v), valor: brl(v), servico: l.length > 1 ? `${l.length} contas em aberto` : l[0] ? l[0].descricao.toLowerCase() : 'conta em aberto', vencimento: l.length > 1 ? `${dataBR(l[0].vencimento)} na mais antiga` : dataBR(l[0]?.vencimento || hoje()) });
}
const cobranca0 = (l) => falar(por('clientes', l.cliente_id), 'cobranca', { pix: pixMensagem(S.cfg, atualizado(l)), valor: brl(atualizado(l)), servico: l.descricao.toLowerCase(), vencimento: dataBR(l.vencimento) });
export const opcoesForma = (sel = 'pix') => Object.entries(FORMAS).map(([k, n]) => `<option value="${k}" ${k === sel ? 'selected' : ''}>${n}</option>`).join('');

export function receberPedido(p, depois) {
  const resta = falta(p) - (p.aprazo || 0); const cli = por('clientes', p.cliente_id);
  janela({ titulo: `Receber do pedido ${p.numero}`, botao: 'Registrar pagamento', corpo: `<label>Valor<input name="valor" inputmode="decimal" required value="${campoNum(resta)}"></label><label>Como<select name="forma">${opcoesForma()}<option value="prazo">A prazo (fiado, boleto, parcelas)</option></select></label><label class="g10-parc" hidden>Em quantas vezes no cartão<select name="g10p">${[...Array(12)].map((_, i) => `<option value="${i + 1}">${i ? i + 1 + ' vezes' : 'À vista'}</option>`).join('')}</select></label><div class="prazo" hidden><div class="dois"><label>Vence em<input type="date" name="venc" value="${maisDias(hoje(), 30)}"></label><label>Parcelas<input name="parc" type="number" min="1" max="24" value="1"></label></div>${cli ? '' : '<p class="dica">Para vender a prazo, escolha o cliente no pedido antes.</p>'}</div>${caixaAberto(p.unidade_id) ? '' : '<p class="dica">O caixa está fechado: dinheiro só entra com o caixa aberto.</p>'}`,
    aoAbrir(d) { const s = d.querySelector('[name=forma]'); s.onchange = () => { d.querySelector('.prazo').hidden = s.value !== 'prazo'; d.querySelector('.g10-parc').hidden = s.value !== 'credito'; }; },
    async envia(d) {
      const v = r2(num(d.valor)); if (!(v > 0)) throw new Error('Digite o valor.');
      if (d.forma !== 'prazo') { const l = await S.api.rpc('receber', { p_pedido: p.id, p_valor: v, p_forma: d.forma }); if (d.forma === 'credito' && Number(d.g10p) > 1) await S.api.rpc('g10_parcelas', { p_id: l, p_parcelas: Number(d.g10p) }).catch((e) => toast(e.message, 'erro')); }
      else { if (p.cliente_id) { const { confereFiado } = await import('./novo-vendas.js'); if (!(await confereFiado(p.cliente_id, v))) throw new Error('Venda a prazo cancelada.'); }
        const n = Math.max(1, Math.min(24, Number(d.parc) || 1)), base = Math.floor((v * 100) / n) / 100; if (!d.venc) throw new Error('Escolha o vencimento.');
        for (let i = 0; i < n; i++) { const x = new Date(d.venc + 'T12:00:00'), dia = x.getDate(); x.setDate(1); x.setMonth(x.getMonth() + i); x.setDate(Math.min(dia, new Date(x.getFullYear(), x.getMonth() + 1, 0).getDate())); await S.api.rpc('receber', { p_pedido: p.id, p_valor: i === n - 1 ? r2(v - base * (n - 1)) : base, p_forma: null, p_vencimento: `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}` }); } }
      await depois(); toast(d.forma === 'prazo' ? 'Prazo combinado' : 'Pagamento registrado');
    } });
}
export const grupos = () => [...new Set(S.D.clientes.map((c) => c.grupo).filter(Boolean))].sort((a, b) => a.localeCompare(b));
export const camposCliente = (c = {}) => `<label>Nome<input name="nome" required maxlength="120" value="${esc(c.nome)}" autofocus></label><div class="dois"><label>WhatsApp<input name="telefone" inputmode="tel" maxlength="30" value="${esc(c.telefone)}"></label><label>CPF ou CNPJ<input name="documento" maxlength="24" value="${esc(c.documento)}"></label></div><label>Endereço<input name="endereco" maxlength="240" value="${esc(c.endereco)}"></label><div class="dois"><label>Com quem falar<input name="contato" maxlength="120" value="${esc(c.contato)}"></label><label>Grupo<input name="grupo" maxlength="40" list="grps" value="${esc(c.grupo)}" placeholder="Ex.: contrato, revenda"><datalist id="grps">${grupos().map((g) => `<option>${esc(g)}</option>`).join('')}</datalist></label><label>Aniversário<input name="aniversario" type="date" value="${esc(c.aniversario)}"></label></div><div class="dois"><label>E-mail<input name="email" type="email" maxlength="160" value="${esc(c.email)}"></label><label>Como conheceu a empresa<input name="origem" maxlength="40" list="origs" value="${esc(c.origem)}" placeholder="Ex.: indicação, Instagram"><datalist id="origs">${[...new Set(['Indicação', 'Instagram', 'Google', 'Passou na frente', ...S.D.clientes.map((x) => x.origem).filter(Boolean)])].map((g) => `<option>${esc(g)}</option>`).join('')}</datalist></label></div><label>Anotações<textarea name="obs" rows="3" maxlength="2000">${esc(c.obs)}</textarea></label>`;
export const limpa = (d) => Object.fromEntries(Object.entries(d).map(([k, v]) => [k, typeof v === 'string' ? v.trim() || null : v]));
export function editarCliente(c, depois, nome) {
  janela({ titulo: c ? 'Editar cliente' : 'Novo cliente', corpo: camposCliente(c || { nome }), botao: c ? 'Salvar cliente' : 'Cadastrar cliente', async envia(d, f) { const l = limpa(d), so = (x) => String(x || '').replace(/\D/g, ''), sd = (x) => String(x || '').toUpperCase().replace(/[^0-9A-Z]/g, ''); const igual = S.D.clientes.find((x) => x.id !== c?.id && x.ativo && ((so(l.telefone).length > 7 && so(x.telefone) === so(l.telefone)) || (sd(l.documento).length > 10 && sd(x.documento) === sd(l.documento)) || semAcento(x.nome) === semAcento(l.nome)));
    if (igual && f.dataset.viu !== igual.id + l.nome) { f.dataset.viu = igual.id + l.nome; throw new Error(`Já existe ${igual.nome}${igual.telefone ? `, ${igual.telefone}` : ''}. Se for outra pessoa, salve de novo.`); }
    const r = c ? await S.api.alterar('clientes', c.id, l) : (await S.api.inserir('clientes', l))[0]; await depois(r); toast(c ? 'Cliente salvo' : 'Cliente cadastrado'); } });
}
// pagamentos e devoluções de um pedido
export const contasPedido = (p) => (pode('receber') ? S.api.rpc('contas_pedido', { p_pedido: p.id }) : Promise.resolve([]));

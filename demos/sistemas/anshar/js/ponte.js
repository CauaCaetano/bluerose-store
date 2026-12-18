// Coisas usadas por várias telas: mensagens prontas do WhatsApp, pagamento e cadastro rápido de cliente.
import { esc, brl, dataBR, hoje, maisDias, janela, num, campoNum, r2, zap, toast, semAcento } from './util.js';
import { S, por, FORMAS, falta, linkOrcamento, caixaAberto, pode } from './dados.js';
export * from './dados.js';

const oi = (c) => `Olá${c ? ', ' + c.nome.split(' ')[0] : ''}!`;
export const mensagens = (p) => { const c = por('clientes', p.cliente_id), e = S.cfg.nome, l = S.demo ? '' : `\n${linkOrcamento(p)}`;
  return { orcamento: `${oi(c)} Aqui é da ${e}. O orçamento de “${p.titulo}” ficou em ${brl(p.total)}. Dá para ver e aprovar por aqui:${l}`, pronto: `${oi(c)} O seu pedido ${p.numero} (${p.titulo}) está pronto.${falta(p) > 0 ? ` Falta acertar ${brl(falta(p))}.` : ''} ${e}`,
    visita: `${oi(c)} Aqui é da ${e}. Confirmando: ${p.titulo}, ${p.agendado ? `dia ${dataBR(p.agendado)} às ${new Date(p.agendado).toTimeString().slice(0, 5)}` : 'data a combinar'}. Pode ser?`, resumo: `${oi(c)} Segue o seu pedido ${p.numero} na ${e}: ${brl(p.total)}.${l}` }; };
export function cobranca(l) { const c = por('clientes', l.cliente_id); zap(c?.telefone, `${oi(c)} Aqui é da ${S.cfg.nome}. Passando para lembrar de ${brl(l.valor)} (${l.descricao.toLowerCase()}), com vencimento em ${dataBR(l.vencimento)}.${S.cfg.pix ? ` Chave Pix: ${S.cfg.pix}.` : ''} Se já pagou, pode desconsiderar.`); }
export const opcoesForma = (sel = 'pix') => Object.entries(FORMAS).map(([k, n]) => `<option value="${k}" ${k === sel ? 'selected' : ''}>${n}</option>`).join('');

export function receberPedido(p, depois) {
  const resta = falta(p) - (p.aprazo || 0); const cli = por('clientes', p.cliente_id);
  janela({ titulo: `Receber do pedido ${p.numero}`, botao: 'Registrar pagamento', corpo: `<label>Valor<input name="valor" inputmode="decimal" required value="${campoNum(resta)}"></label><label>Como<select name="forma">${opcoesForma()}<option value="prazo">A prazo (fiado, boleto, parcelas)</option></select></label><div class="prazo" hidden><div class="dois"><label>Vence em<input type="date" name="venc" value="${maisDias(hoje(), 30)}"></label><label>Parcelas<input name="parc" type="number" min="1" max="24" value="1"></label></div>${cli ? '' : '<p class="dica">Para vender a prazo, escolha o cliente no pedido antes.</p>'}</div>${caixaAberto(p.unidade_id) ? '' : '<p class="dica">O caixa está fechado: dinheiro só entra com o caixa aberto.</p>'}`,
    aoAbrir(d) { const s = d.querySelector('[name=forma]'); s.onchange = () => { d.querySelector('.prazo').hidden = s.value !== 'prazo'; }; },
    async envia(d) {
      const v = r2(num(d.valor)); if (!(v > 0)) throw new Error('Digite o valor.');
      if (d.forma !== 'prazo') await S.api.rpc('receber', { p_pedido: p.id, p_valor: v, p_forma: d.forma });
      else { const n = Math.max(1, Math.min(24, Number(d.parc) || 1)), base = Math.floor((v * 100) / n) / 100; if (!d.venc) throw new Error('Escolha o vencimento.');
        for (let i = 0; i < n; i++) { const x = new Date(d.venc + 'T12:00:00'), dia = x.getDate(); x.setDate(1); x.setMonth(x.getMonth() + i); x.setDate(Math.min(dia, new Date(x.getFullYear(), x.getMonth() + 1, 0).getDate())); await S.api.rpc('receber', { p_pedido: p.id, p_valor: i === n - 1 ? r2(v - base * (n - 1)) : base, p_forma: null, p_vencimento: `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}` }); } }
      await depois(); toast(d.forma === 'prazo' ? 'Prazo combinado' : 'Pagamento registrado');
    } });
}
export const grupos = () => [...new Set(S.D.clientes.map((c) => c.grupo).filter(Boolean))].sort((a, b) => a.localeCompare(b));
export const camposCliente = (c = {}) => `<label>Nome<input name="nome" required maxlength="120" value="${esc(c.nome)}" autofocus></label><div class="dois"><label>WhatsApp<input name="telefone" inputmode="tel" maxlength="30" value="${esc(c.telefone)}"></label><label>CPF ou CNPJ<input name="documento" maxlength="24" value="${esc(c.documento)}"></label></div><label>Endereço<input name="endereco" maxlength="240" value="${esc(c.endereco)}"></label><div class="dois"><label>Com quem falar<input name="contato" maxlength="120" value="${esc(c.contato)}"></label><label>Grupo<input name="grupo" maxlength="40" list="grps" value="${esc(c.grupo)}" placeholder="Ex.: contrato, revenda"><datalist id="grps">${grupos().map((g) => `<option>${esc(g)}</option>`).join('')}</datalist></label><label>Aniversário<input name="aniversario" type="date" value="${esc(c.aniversario)}"></label></div><label>E-mail<input name="email" type="email" maxlength="160" value="${esc(c.email)}"></label><label>Anotações<textarea name="obs" rows="3" maxlength="2000">${esc(c.obs)}</textarea></label>`;
export const limpa = (d) => Object.fromEntries(Object.entries(d).map(([k, v]) => [k, typeof v === 'string' ? v.trim() || null : v]));
export function editarCliente(c, depois, nome) {
  janela({ titulo: c ? 'Editar cliente' : 'Novo cliente', corpo: camposCliente(c || { nome }), botao: c ? 'Salvar cliente' : 'Cadastrar cliente', async envia(d, f) { const l = limpa(d), so = (x) => String(x || '').replace(/\D/g, ''); const igual = S.D.clientes.find((x) => x.id !== c?.id && x.ativo && ((so(l.telefone).length > 7 && so(x.telefone) === so(l.telefone)) || (so(l.documento).length > 10 && so(x.documento) === so(l.documento)) || semAcento(x.nome) === semAcento(l.nome)));
    if (igual && f.dataset.viu !== igual.id + l.nome) { f.dataset.viu = igual.id + l.nome; throw new Error(`Já existe ${igual.nome}${igual.telefone ? `, ${igual.telefone}` : ''}. Se for outra pessoa, salve de novo.`); }
    const r = c ? await S.api.alterar('clientes', c.id, l) : (await S.api.inserir('clientes', l))[0]; await depois(r); toast(c ? 'Cliente salvo' : 'Cliente cadastrado'); } });
}
// pagamentos e devoluções de um pedido
export const contasPedido = (p) => (pode('receber') ? S.api.rpc('contas_pedido', { p_pedido: p.id }) : Promise.resolve([]));

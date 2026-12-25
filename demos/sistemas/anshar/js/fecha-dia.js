// Fechar o dia da equipe: quem cuida marca de uma vez o que foi feito, sem depender de cada um apertar botão no celular.
import { S, pode, por, nomePessoa } from './ponte.js'; import { esc, hoje, diaDe, horaBR, dataCurta, plural, janela } from './util.js'; import { feito } from './app.js';
const dia = (p) => diaDe(p.agendado) || p.prazo;
export const abertos = () => S.D.pedidos.filter((p) => ['fila', 'fazendo'].includes(p.etapa) && !p.trava && dia(p) && dia(p) <= hoje() && (!p.unidade_id || p.unidade_id === S.unidade));
export const podeFechar = () => S.ctx.grava && pode('mover') && S.ctx.cargo !== 'tecnico' && S.ctx.equipe.length > 1;
export function fechaDia() {
  const l = abertos().sort((a, b) => String(nomePessoa(a.responsavel) || '~').localeCompare(String(nomePessoa(b.responsavel) || '~')) || String(a.agendado || dia(a)).localeCompare(String(b.agendado || dia(b)))); let q = null;
  janela({ titulo: 'Fechar o dia da equipe', botao: l.length ? 'Marcar como pronto' : '', largo: true,
    corpo: l.length ? `<p>Marque o que foi feito. Vale também para quem não mexe no sistema: pergunte no grupo e marque aqui de uma vez.</p><ul class="g10-marcar" style="max-height:none">${l.map((p) => { const n = p.responsavel ? nomePessoa(p.responsavel) : 'Sem ninguém', t = n === q ? '' : `<li><b>${esc(n)}</b></li>`; q = n; return `${t}<li><label class="caixinha"><input type="checkbox" data-id="${p.id}"${p.etapa === 'fazendo' ? ' checked' : ''}><span>${esc(p.titulo)}<small>${esc(por('clientes', p.cliente_id)?.nome || 'Sem cliente')}, ${dia(p) < hoje() ? `era para ${dataCurta(dia(p))}` : p.agendado ? `hoje às ${horaBR(p.agendado)}` : 'hoje'}${p.etapa === 'fazendo' ? ', já começou' : ''}</small></span></label></li>`; }).join('')}</ul><p class="dica">O que ficar sem marcar continua na lista e aparece como atrasado amanhã.</p>` : '<p class="nada">Nada em aberto até hoje. O dia da equipe está fechado.</p>',
    async envia(f, form) {
      const ids = [...form.querySelectorAll('[data-id]:checked')].map((x) => x.dataset.id); if (!ids.length) throw new Error('Marque pelo menos um serviço.'); let n = 0; const nao = [];
      for (const i of ids) { const p = por('pedidos', i); try { await S.api.rpc('mover_pedido', { p_pedido: i, p_etapa: 'pronto' }); n++; } catch (e) { nao.push(`${p.titulo}: ${e.message}`); } }
      if (!n) throw new Error(nao.join(' ')); await feito(`${plural(n, 'serviço pronto', 'serviços prontos')}${nao.length ? `. Ficou de fora: ${nao.join('; ')}` : ''}`, 'pedidos', 'saldos');
    } });
}

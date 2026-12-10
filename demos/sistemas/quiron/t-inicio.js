// Quíron · tela Início (visão geral do dia)
import { esc, brl, brlCurto, ico, iso, dia0, addDias, horaBR, DIAS, mesAbrev } from './util.js?v=1';
import { S, tem, pet, tutor, nomeProf, servico } from './dados.js?v=1';
import { alertas } from './alertas.js?v=1';
import { fotoPet } from './forms.js?v=1';

const totalDia = (d) => S.D.vendas.filter((v) => v.status === 'paga' && iso(new Date(v.data)) === d).reduce((s, v) => s + Number(v.total), 0);
const ETAPAS = { agendado: 'Agendados', recebido: 'Recebidos', em_banho: 'Em atendimento', em_tosa: 'Em atendimento', finalizado: 'Prontos', entregue: 'Entregues' };

export default {
  render() {
    const hoje = new Date(), hj = iso(hoje), ontem = iso(addDias(hoje, -1));
    const fat = totalDia(hj), fatOntem = totalDia(ontem); const dif = fatOntem > 0 ? Math.round((fat / fatOntem - 1) * 100) : null;
    const agHoje = S.D.agenda.filter((a) => iso(new Date(a.inicio)) === hj && a.status !== 'cancelado');
    const cons = agHoje.filter((a) => a.tipo === 'consulta' && tem('clinica')).length, ban = agHoje.filter((a) => a.tipo === 'banho' && tem('banho')).length;
    const emAt = agHoje.filter((a) => a.status === 'em_atendimento').length;
    // semana (segunda a domingo) e semana anterior
    const seg = dia0(hoje); seg.setDate(seg.getDate() - ((seg.getDay() + 6) % 7));
    const dias = [...Array(7)].map((_, i) => { const d = addDias(seg, i); return { d, iso: iso(d), v: totalDia(iso(d)) }; });
    const antes = [...Array(7)].reduce((s, _, i) => s + totalDia(iso(addDias(seg, i - 7))), 0), semana = dias.reduce((s, x) => s + x.v, 0);
    const max = Math.max(...dias.map((x) => x.v), 1);
    const compara = antes > 0 ? Math.round((semana / antes - 1) * 100) : null;
    const etapas = { agendado: 0, andamento: 0, finalizado: 0, entregue: 0 };
    agHoje.filter((a) => a.tipo === 'banho').forEach((a) => { const e = a.etapa; if (e === 'agendado') etapas.agendado++; else if (e === 'finalizado') etapas.finalizado++; else if (e === 'entregue') etapas.entregue++; else etapas.andamento++; });
    // comissões do mês
    const mes = hj.slice(0, 7); const porProf = {}; S.D.comissoes.filter((c) => iso(new Date(c.data)).startsWith(mes)).forEach((c) => { porProf[c.profissional_id] = (porProf[c.profissional_id] || 0) + Number(c.valor); });
    const com = Object.entries(porProf).sort((a, b) => b[1] - a[1]).slice(0, 4);
    const al = alertas();
    const lista = agHoje.sort((a, b) => a.inicio.localeCompare(b.inicio)).slice(0, 6);
    const dataLonga = `${DIAS[hoje.getDay()].slice(0, 3)}, ${hoje.toLocaleDateString('pt-BR')}`;
    return `<div class="cab"><div><h1>Visão geral</h1><p>Resumo da operação de hoje.</p></div><div class="dir"><span class="bt bt-sec" aria-label="Data de hoje">${ico('agenda')} ${esc(dataLonga)}</span></div></div>
    <div class="kpis">
      <div class="kpi k-verde">${ico('moedas')}<div><small>Faturamento hoje</small><b>${brl(fat)}</b>${dif != null ? `<em>${dif >= 0 ? '▲ +' : '▼ '}${dif}% vs. ontem</em>` : ''}</div></div>
      ${tem('clinica') ? `<div class="kpi k-azul">${ico('esteto')}<div><small>Consultas</small><b>${cons}</b></div></div>` : ''}
      ${tem('banho') ? `<div class="kpi k-laranja">${ico('tesoura')}<div><small>Banhos e tosas</small><b>${ban}</b></div></div>` : ''}
      <div class="kpi k-roxo">${ico('pata')}<div><small>Pets em atendimento</small><b>${emAt}</b></div></div></div>
    <div class="g-inicio">
      <div class="col"><section class="card"><div class="card-t">${ico('grafico')} Faturamento da semana ${compara != null ? `<span class="rotulo ${compara >= 0 ? 'r-verde' : 'r-verm'}" style="margin-left:auto">${compara >= 0 ? '▲ +' : '▼ '}${compara}% semana anterior</span>` : ''}</div>
        <div class="barras" role="img" aria-label="Faturamento por dia da semana">${dias.map((x) => `<div class="b ${x.iso === hj ? 'hoje' : ''}">${x.v ? brlCurto(x.v) : ''}<i style="height:${Math.max(2, Math.round(x.v / max * 150))}px"></i></div>`).join('')}</div>
        <div class="barras-eixo">${dias.map((x) => `<span>${DIAS[x.d.getDay()].slice(0, 3)}<br>${String(x.d.getDate()).padStart(2, '0')}/${String(x.d.getMonth() + 1).padStart(2, '0')}</span>`).join('')}</div></section>
      ${tem('banho') ? `<section class="card"><div class="card-t">${ico('tesoura')} Banho e tosa em andamento <a data-ir="#/banho" href="#/banho">Ver detalhes →</a></div><div class="kpis peq" style="margin:0"><div class="kpi k-azul" style="flex-direction:column;align-items:center;text-align:center;padding:12px"><small>Agendados</small><b>${etapas.agendado}</b></div><div class="kpi k-laranja" style="flex-direction:column;align-items:center;text-align:center;padding:12px"><small>Em atendimento</small><b>${etapas.andamento}</b></div><div class="kpi k-verde" style="flex-direction:column;align-items:center;text-align:center;padding:12px"><small>Prontos</small><b>${etapas.finalizado}</b></div><div class="kpi k-roxo" style="flex-direction:column;align-items:center;text-align:center;padding:12px"><small>Entregues</small><b>${etapas.entregue}</b></div></div></section>` : ''}</div>
      <div class="col"><section class="card"><div class="card-t">${ico('agenda')} Agenda de hoje <a href="#/agenda" data-ir="#/agenda">Ver agenda →</a></div>
        ${lista.length ? `<div class="lista-simples">${lista.map((a) => { const p = pet(a.pet_id); return `<div class="lin" style="align-items:center"><span class="rotulo r-azul">${esc(horaBR(a.inicio))}</span><span class="pet-mini" style="flex:1">${fotoPet(p)}<span><b>${esc(p?.nome)}</b><small>${esc(servico(a.servico_id)?.nome || (a.tipo === 'banho' ? 'Banho' : 'Consulta'))}</small></span></span><span class="sub" style="text-align:right">${esc(nomeProf(a.profissional_id))}</span>${a.status === 'concluido' ? `<span class="rotulo r-verde">${ico('check')}</span>` : a.status === 'em_atendimento' ? `<span class="rotulo r-amb">${ico('relogio')}</span>` : ''}</div>`; }).join('')}</div>` : '<p class="vazio">Nada marcado para hoje.</p>'}</section>
      <section class="card"><div class="card-t">${ico('alerta')} Alertas importantes</div><div class="lista-simples">${al.length ? al.map((x) => `<a class="alerta-l ${x.cls}" href="${esc(x.ir)}" data-ir="${esc(x.ir)}">${ico(x.icone)}<span><b>${x.n}</b> ${esc(x.txt)}</span>${ico('seta')}</a>`).join('') : '<p class="vazio">Tudo em dia por aqui.</p>'}</div></section></div>
      <div class="col"><section class="card"><div class="card-t">${ico('pessoas')} Comissões (mês)</div>${com.length ? com.map(([id, v]) => `<div class="lin"><span>${esc(S.D.profissionais.find((p) => p.id === id)?.nome || '')}</span><b>${brl(v)}</b></div>`).join('') : '<p class="vazio">Sem comissões neste mês.</p>'}</section>
      <section class="card"><div class="card-t">${ico('fone')} Suporte humano</div><p><span class="rotulo r-verde">Disponível</span></p><ul class="marcas"><li>${ico('check')} Atendimento por chat, WhatsApp e telefone</li><li>${ico('check')} Resposta em até 1 hora útil</li></ul><a class="bt bt-ctn" style="width:100%" href="${window.BR_WA ? 'https://wa.me/' + encodeURIComponent(window.BR_WA) + '?text=' + encodeURIComponent('Olá! Preciso de ajuda com o Quíron.') : '../../../contato.html'}" target="_blank" rel="noopener">${ico('whats')} Falar com o suporte</a></section></div></div>
    <h2 class="card-t" style="margin-top:22px">${ico('zap')} Acesso rápido</h2>
    <div class="ag-barra">${tem('clinica') || tem('banho') ? `<button class="bt bt-pri" data-agendar="">${ico('agenda')} Novo agendamento</button>` : ''}<a class="bt" href="#/pdv" data-ir="#/pdv">${ico('carrinho')} Nova venda (PDV)</a><button class="bt" data-novo-pet>${ico('pata')} Cadastrar pet</button><a class="bt" href="#/pdv?aba=estoque" data-ir="#/pdv?aba=estoque">${ico('caixa')} Entrada no estoque</a><a class="bt" href="#/dre" data-ir="#/dre">${ico('arquivo')} Ver DRE</a></div>`;
  },
};

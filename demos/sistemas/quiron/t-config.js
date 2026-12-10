// Quíron · Configurações: clínica, equipe, migração e exportação, backup, plano e cobrança, suporte e fiscal
import { esc, brl, ico, iso, dataHoraBR, numIn, normal, paraCsv, baixar, zipar, lerCsv, janela, campo, seleciona, confirma, toast, PORTE, PELAGEM } from './util.js?v=2';
import { S, tem, NOME_PLANO, PRECO_PLANO, buscar, inserir, alterar, salvarConfig, falha, carregar } from './dados.js?v=2';
import { refazer } from './forms.js?v=2';

let aba = 'geral';
const ABAS = [['geral', 'Geral'], ['equipe', 'Equipe'], ['dados', 'Migração e exportação'], ['plano', 'Plano e cobrança'], ['suporte', 'Suporte'], ['fiscal', 'Nota fiscal']];
const FUNCAO = { veterinario: 'Veterinário(a)', banhista: 'Banhista', tosador: 'Tosador(a)', atendente: 'Atendente', vendedor: 'Vendedor(a)' };
const wa = (t) => (window.BR_WA ? `https://wa.me/${encodeURIComponent(window.BR_WA)}?text=${encodeURIComponent(t)}` : '../../../contato.html');

function geral() {
  const c = S.cfg;
  return `<form class="card col" data-form="geral">${campo('Nome da clínica ou pet shop', 'nome', c.nome || S.espacoNome, { max: 120 })}<div class="grade2">${campo('Telefone', 'telefone', c.telefone, { max: 30 })}${campo('Chave Pix (aparece na cobrança de pacote)', 'chave_pix', c.chave_pix, { max: 140 })}</div>${campo('Endereço', 'endereco', c.endereco, { max: 300 })}<div class="grade2">${campo('Veterinário responsável', 'responsavel', c.responsavel, { max: 120 })}${campo('CRMV', 'crmv', c.crmv, { max: 40 })}</div><div><button class="bt bt-pri" type="submit">Salvar</button></div></form>`;
}
function equipe() {
  return `<div class="card"><div class="card-t">${ico('pessoas')} Profissionais <button class="bt bt-pri bt-peq" style="margin-left:auto" data-acao="novo-prof">${ico('mais')} Novo</button></div><div class="tab-rolagem"><table class="t"><thead><tr><th>Nome</th><th>Função</th><th>CRMV</th><th class="n">Comissão</th><th></th></tr></thead><tbody>${S.D.profissionais.map((p) => `<tr><td><b>${esc(p.nome)}</b>${p.ativo ? '' : ' <span class="rotulo r-cinza">inativo</span>'}</td><td>${esc(FUNCAO[p.funcao])}</td><td>${esc(p.crmv || '')}</td><td class="n">${esc(String(p.comissao_pct))}%</td><td class="n"><button class="bt bt-peq" data-acao="edita-prof" data-id="${esc(p.id)}" aria-label="Editar ${esc(p.nome)}">${ico('lapis')}</button></td></tr>`).join('')}</tbody></table></div></div>`;
}
function dados() {
  return `<div class="tres"><section class="card card-verde"><div class="card-t">${ico('baixar')} Exportar tudo</div><p>Baixe todos os seus dados, a qualquer hora, em planilhas legíveis (abrem direto no Excel). Sem pedir nada ao suporte.</p><p><button class="bt bt-pri" data-acao="zip">${ico('baixar')} Baixar tudo (.zip)</button></p><p class="sub">${S.cfg.ultima_exportacao ? 'Última exportação: ' + esc(dataHoraBR(S.cfg.ultima_exportacao)) : 'Você ainda não exportou.'}</p><div style="display:flex;gap:6px;flex-wrap:wrap">${[['tutores', 'Tutores'], ['pets', 'Pets'], ['produtos', 'Produtos'], ['vendas', 'Vendas']].map(([t, n]) => `<button class="bt bt-peq" data-acao="csv" data-t="${t}">${n} (.csv)</button>`).join('')}</div></section>
  <section class="card"><div class="card-t">${ico('subir')} Trazer dados de planilha ou sistema antigo</div><p>Migração grátis: mande a planilha ou o arquivo do sistema antigo para o suporte, ou importe você mesmo aqui um arquivo .csv.</p><p style="display:flex;gap:8px;flex-wrap:wrap"><button class="bt bt-pri" data-acao="importar">${ico('subir')} Importar arquivo</button><a class="bt" target="_blank" rel="noopener" href="${esc(wa('Olá! Quero a migração grátis da minha planilha ou sistema antigo para o Quíron.'))}">${ico('whats')} Pedir migração ao suporte</a></p></section>
  <section class="card"><div class="card-t">${ico('cloud')} Backup</div><p>Seus dados ficam na nuvem e são salvos a cada alteração. Mesmo assim, baixe o .zip de vez em quando e guarde no seu computador.</p></section></div>`;
}
function plano() {
  const ate = S.info?.ate; const dias = ate && S.info?.plano === 'teste' ? Math.max(0, Math.ceil((new Date(ate + 'T23:59:59') - new Date()) / 864e5)) : null;
  const cards = [['banho', 'Banho e Loja', 'Agenda de banho e tosa, preço por porte e pelagem, pacotes e assinaturas, PDV, estoque, comissões e DRE.'], ['clinica', 'Clínica', 'Agenda de consultas, prontuário, vacinas com próxima dose, receitas, PDV, estoque, comissões e DRE.'], ['completo', 'Completo', 'Tudo dos dois planos, numa conta só.']];
  return `<div class="g-2"><section class="plano-caixa"><small>Seu plano</small><b>${esc(NOME_PLANO[S.plano])}</b>${S.demo ? '<p>Você está na demonstração.</p>' : dias != null ? `<p>Teste grátis: ${dias} ${dias === 1 ? 'dia' : 'dias'} restantes.</p>` : `<p>${brl(PRECO_PLANO[S.plano])} por mês, sem fidelidade.</p>`}<p><a class="bt bt-pri" href="../../../${S.demo ? 'quiron.html#planos' : 'conta.html'}">${S.demo ? 'Ver planos' : 'Gerenciar assinatura'}</a></p></section>
  <section class="card"><div class="card-t">${ico('caixa')} Nunca bloqueamos seu caixa</div><p>Se a assinatura atrasar, o PDV continua vendendo e você continua exportando seus dados. Preço fechado por mês, sem taxa por venda e sem surpresa.</p></section></div>
  <div class="tres" style="margin-top:16px">${cards.map(([k, n, d]) => `<section class="card" ${S.plano === k ? 'style="border-color:var(--pri);box-shadow:0 0 0 2px var(--pri)"' : ''}><h3>${n}</h3><p><b style="font-size:1.6rem">${brl(PRECO_PLANO[k])}</b> /mês</p><p>${esc(d)}</p>${S.plano === k ? '<span class="rotulo r-verde">Seu plano</span>' : ''}</section>`).join('')}</div>`;
}
const suporte = () => `<div class="card"><div class="card-t">${ico('fone')} Suporte humano</div><p>Atendimento por chat, WhatsApp e telefone. Resposta em até 1 hora útil.</p><p><a class="bt bt-ctn" target="_blank" rel="noopener" href="${esc(wa('Olá! Preciso de ajuda com o Quíron.'))}">${ico('whats')} Falar com o suporte</a></p></div>`;
const fiscal = () => `<div class="card"><div class="card-t">${ico('arquivo')} Nota fiscal</div><p><span class="rotulo r-amb">Em breve</span></p><p>O Quíron ainda não emite nota fiscal. Enquanto isso, você exporta as vendas em planilha para o seu contador e segue usando o seu emissor atual.</p></div>`;

async function tudo() {
  const mem = { tutores: S.D.tutores, pets: S.D.pets, profissionais: S.D.profissionais, servicos: S.D.servicos, tabela_banho: S.D.tabela_banho, pacotes: S.D.pacotes, assinaturas_pet: S.D.assinaturas_pet, cobrancas: S.D.cobrancas, agenda: S.D.agenda, vacinas: S.D.vacinas, produtos: S.D.produtos, comissoes: S.D.comissoes };
  const t = { ...mem, vendas: await buscar('vendas', (q) => q.order('data')), venda_itens: await buscar('venda_itens'), atendimentos: tem('clinica') ? await buscar('atendimentos') : [], pesos: tem('clinica') ? await buscar('pesos') : [], receitas: tem('clinica') ? await buscar('receitas') : [], despesas: await buscar('despesas'), estoque_mov: await buscar('estoque_mov') };
  return t;
}
const csvDe = (linhas) => { const cols = [...new Set(linhas.flatMap((l) => Object.keys(l)))].filter((c) => !['espaco', 'token'].includes(c)); return paraCsv(cols, linhas.map((l) => cols.map((c) => l[c]))); };
const IMP = { tutores: ['nome', 'telefone', 'email', 'endereco'], pets: ['nome', 'tutor', 'especie', 'raca', 'porte', 'pelagem', 'nascimento'], produtos: ['nome', 'preco', 'custo', 'estoque', 'minimo'] };
export default {
  render({ q }) {
    if (q.get('aba') && ABAS.some((a) => a[0] === q.get('aba'))) aba = q.get('aba');
    return `<div class="cab"><div><h1>Configurações</h1><p>Clínica, equipe, dados e plano.</p></div></div><div class="abas" role="tablist">${ABAS.map(([v, n]) => `<button role="tab" aria-selected="${aba === v}" data-acao="aba" data-v="${v}">${esc(n)}</button>`).join('')}</div>${{ geral, equipe, dados, plano, suporte, fiscal }[aba]()}`;
  },
  async envia(f) {
    if (f.dataset.form !== 'geral') return;
    try { await salvarConfig({ nome: f.nome.value.trim() || null, telefone: f.telefone.value.trim() || null, chave_pix: f.chave_pix.value.trim() || null, endereco: f.endereco.value.trim() || null, responsavel: f.responsavel.value.trim() || null, crmv: f.crmv.value.trim() || null }); toast('Configurações salvas.'); refazer(); } catch (e) { falha(e); }
  },
  async clique(acao, el) {
    try {
      if (acao === 'aba') { aba = el.dataset.v; refazer(); }
      else if (acao === 'novo-prof' || acao === 'edita-prof') formProf(S.D.profissionais.find((x) => x.id === el.dataset.id));
      else if (acao === 'zip') { el.disabled = true; const t = await tudo(); const hoje = iso(new Date()); baixar(`quiron-dados-${hoje}.zip`, zipar(Object.entries(t).map(([n, l]) => [`${n}.csv`, csvDe(l)]))); if (!S.demo) await salvarConfig({ ultima_exportacao: new Date().toISOString() }); else S.cfg.ultima_exportacao = new Date().toISOString(); toast('Arquivo gerado. Confira a pasta de downloads.'); el.disabled = false; refazer(); }
      else if (acao === 'csv') { const t = el.dataset.t; const l = t === 'vendas' ? await buscar('vendas', (q) => q.order('data')) : S.D[t]; baixar(`quiron-${t}.csv`, csvDe(l)); }
      else if (acao === 'importar') importar();
    } catch (e) { falha(e); el.disabled = false; }
  },
};
function formProf(p) {
  janela({ titulo: p ? 'Editar profissional' : 'Novo profissional', salvar: 'Salvar',
    corpo: `${campo('Nome', 'nome', p?.nome, { req: 1, max: 120 })}<div class="grade2">${seleciona('Função', 'funcao', Object.entries(FUNCAO), p?.funcao || 'veterinario')}${campo('CRMV', 'crmv', p?.crmv, { max: 40 })}</div>${campo('Comissão (%)', 'pct', p?.comissao_pct ?? S.cfg.comissao_padrao ?? 0, { tipo: 'number', extra: 'min="0" max="100" step="0.5"' })}${p ? `<label class="cp chk"><input type="checkbox" name="ativo" ${p.ativo ? 'checked' : ''}> Ativo</label>` : ''}`,
    onSalvar: async (f) => { const d = { nome: f.nome.value.trim(), funcao: f.funcao.value, crmv: f.crmv.value.trim() || null, comissao_pct: Math.min(100, Math.max(0, +f.pct.value || 0)) }; if (p) { d.ativo = f.ativo.checked; await alterar('profissionais', p.id, d); } else await inserir('profissionais', d); refazer(); toast('Salvo.'); } });
}
function importar() {
  janela({ titulo: 'Importar de planilha (.csv)', salvar: 'Importar', largura: 620,
    corpo: `${seleciona('O que tem no arquivo', 'tipo', [['tutores', 'Tutores'], ['pets', 'Pets (com o nome do tutor)'], ['produtos', 'Produtos e estoque']], 'tutores')}<p class="sub" data-colunas></p><label class="cp"><span>Arquivo .csv (salve a planilha como CSV)</span><input type="file" name="arq" accept=".csv,text/csv,text/plain" required></label><p class="sub">A primeira linha precisa ter os nomes das colunas. Linhas sem nome são ignoradas. Nada é apagado.</p>`,
    onSalvar: async (f) => {
      const tipo = f.tipo.value; const arq = f.arq.files[0]; if (!arq) return false; if (arq.size > 3e6) { toast('Arquivo grande demais (máx. 3 MB). Peça a migração ao suporte.', 'erro'); return false; }
      const linhas = lerCsv(await arq.text()); const cab = linhas[0].map((c) => normal(c).replace(/[^a-z]/g, '')); const idx = (n) => cab.indexOf(n); let ok = 0;
      if (idx('nome') < 0) { toast('Não achei a coluna "nome" na primeira linha.', 'erro'); return false; }
      const v = (l, n) => (idx(n) >= 0 ? String(l[idx(n)] ?? '').trim() : '');
      for (const l of linhas.slice(1, 1501)) {
        const nome = v(l, 'nome'); if (!nome) continue;
        if (tipo === 'tutores') { await inserir('tutores', { nome: nome.slice(0, 120), telefone: v(l, 'telefone').slice(0, 30) || null, email: v(l, 'email').slice(0, 160) || null, endereco: v(l, 'endereco').slice(0, 300) || null }); }
        else if (tipo === 'produtos') { await inserir('produtos', { nome: nome.slice(0, 120), preco: numIn(v(l, 'preco')), custo: numIn(v(l, 'custo')), estoque: numIn(v(l, 'estoque')), minimo: numIn(v(l, 'minimo')), area: 'loja' }); }
        else { let t = S.D.tutores.find((x) => normal(x.nome) === normal(v(l, 'tutor'))); if (!t) t = await inserir('tutores', { nome: (v(l, 'tutor') || 'Tutor sem nome').slice(0, 120) });
          const esp = normal(v(l, 'especie')).startsWith('gat') ? 'gato' : normal(v(l, 'especie')).startsWith('cao') || normal(v(l, 'especie')).startsWith('cach') || !v(l, 'especie') ? 'cao' : 'outro'; const por = Object.entries(PORTE).find(([, n]) => normal(n) === normal(v(l, 'porte')))?.[0] || null; const pel = Object.entries(PELAGEM).find(([, n]) => normal(n) === normal(v(l, 'pelagem')))?.[0] || null;
          await inserir('pets', { tutor_id: t.id, nome: nome.slice(0, 80), especie: esp, raca: v(l, 'raca').slice(0, 80) || null, porte: por, pelagem: pel, nascimento: /^\d{4}-\d{2}-\d{2}$/.test(v(l, 'nascimento')) ? v(l, 'nascimento') : null }); }
        ok++;
      }
      toast(`${ok} registros importados.`); refazer();
    } }).querySelector('[name=tipo]').addEventListener('change', (e) => { e.target.closest('form').querySelector('[data-colunas]').textContent = 'Colunas: ' + IMP[e.target.value].join(', '); });
}

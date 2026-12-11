// Quíron · Configurações: migração e exportação, equipe e função de cada pessoa, plano e cobrança, suporte e nota fiscal
import { esc, brl, ico, iso, dataBR, dataHoraBR, idade, foneBR, ESPECIE, numIn, normal, paraCsv, baixar, zipar, lerCsv, janela, campo, seleciona, toast, PORTE, PELAGEM } from './util.js?v=14';
import { modelosAnamnese, MODELOS_ANAMNESE } from './forms.js?v=14';
import { S, tem, pode, FUNCOES, NOME_PLANO, PRECO_PLANO, buscar, inserir, alterar, salvarConfig, falha, erroAmigavel, membrosEspaco, rpc } from './dados.js?v=14';
import { refazer } from './forms.js?v=14';
import { fiscalAba, fiscalEnvia, fiscalClique, fiscalMuda, fiscalDepois } from './t-fiscal.js?v=14';
import { resumoFiscal, rotuloFiscal } from './nota.js?v=14';

const SUPORTE_EMAIL = 'blueroseexpressoficial@gmail.com';
const FUNCAO_PROF = { veterinario: 'Veterinário(a)', banhista: 'Banhista', tosador: 'Tosador(a)', atendente: 'Atendente', vendedor: 'Vendedor(a)' };
// o que cada função vê (uma linha por função). O servidor confere de verdade; aqui só se escondem telas e botões.
const VE = { dono: 'vê tudo, inclusive DRE e a equipe.', veterinario: 'vê agenda, prontuário, vacinas e receitas. Não vê DRE nem equipe.', banho: 'vê agenda de banho e tosa, clientes e PDV. Não vê prontuário nem DRE.', balcao: 'vê agenda, clientes e PDV. Não vê prontuário nem DRE.' };
const ABAS = [['geral', 'Geral', 'engrenagem'], ['dados', 'Migração e exportação', 'troca'], ['equipe', 'Equipe', 'pessoas'], ['plano', 'Plano e cobrança', 'cartao'], ['suporte', 'Suporte', 'suporte'], ['fiscal', 'Nota fiscal', 'arquivo']];
const wa = (t) => (window.BR_WA ? `https://wa.me/${encodeURIComponent(window.BR_WA)}?text=${encodeURIComponent(t)}` : '../../../contato.html');
const mailSuporte = `mailto:${SUPORTE_EMAIL}?subject=${encodeURIComponent('Quíron: preciso de ajuda')}`;
const nf = (n) => Number(n || 0).toLocaleString('pt-BR');
const tutorDe = (p) => S.D.tutores.find((t) => t.id === p.tutor_id)?.nome || 'sem tutor';
const linha = (icone, rot, valor) => `<li>${ico(icone)}<span>${esc(rot)}</span><b>${esc(String(valor))}</b></li>`;
const marca = (txt) => `<li>${ico('check')}<span>${esc(txt)}</span></li>`;

let aba = 'dados';
let membros = null, membrosErro = '', contProntuarios = null;

function resumoPlano() {
  const ate = S.info?.ate; const dias = ate && S.info?.plano === 'teste' ? Math.max(0, Math.ceil((new Date(ate + 'T23:59:59') - new Date()) / 864e5)) : null;
  return S.demo ? 'Você está na demonstração.' : dias != null ? `Teste grátis: ${dias} ${dias === 1 ? 'dia' : 'dias'} restantes.` : `${brl(PRECO_PLANO[S.plano])} por mês, sem fidelidade.`;
}
// taxas em texto com ponto: até 2 dígitos antes e 3 depois (ex.: 3.5). Quem grava é o banco; aqui só se confere o formato.
const TAXA_OK = /^\d{1,2}(\.\d{1,3})?$/;
const taxaCampo = (v, rot) => { const t = String(v ?? '').trim().replace(',', '.') || '0'; if (!TAXA_OK.test(t)) throw new Error(`${rot}: use até 2 números antes do ponto e até 3 depois (ex.: 3.5).`); return t; };
function geral() {
  const c = S.cfg; const dono = pode('equipe'); const tx = c.taxas || {};
  return `<form class="card col" data-form="geral"><fieldset ${dono ? '' : 'disabled'} style="border:0;padding:0;margin:0;display:grid;gap:12px">${dono ? '' : '<p class="sub">Só o dono da clínica altera estes dados.</p>'}${campo('Nome da clínica ou pet shop', 'nome', c.nome || S.espacoNome, { max: 120 })}<div class="grade2">${campo('Telefone', 'telefone', c.telefone, { max: 30 })}${campo('Chave Pix (CPF, CNPJ, e-mail, celular ou chave aleatória)', 'chave_pix', c.chave_pix, { max: 140, dica: 'Vai no QR e no Pix copia e cola das cobranças e das vendas no Pix.' })}${campo('Cidade (como está no cadastro da chave)', 'cidade', c.cidade, { max: 15, dica: 'Até 15 letras. Sem cidade, o Pix usa BRASIL.' })}</div>${campo('Endereço', 'endereco', c.endereco, { max: 300 })}<div class="grade2">${campo('Veterinário responsável', 'responsavel', c.responsavel, { max: 120 })}${campo('CRMV', 'crmv', c.crmv, { max: 40 })}</div><div class="grade3">${campo('Taxa do crédito (%)', 'taxa_credito', tx.credito ?? '', { max: 6, dica: 'Ex.: 3.5. Entra como custo no DRE.' })}${campo('Taxa do débito (%)', 'taxa_debito', tx.debito ?? '', { max: 6 })}${campo('Taxa do Pix (%)', 'taxa_pix', tx.pix ?? '', { max: 6, dica: 'Zero se o seu Pix não tem taxa.' })}</div>${dono ? '<div><button class="bt bt-pri" type="submit">Salvar</button></div>' : ''}</fieldset></form>${atalhos()}${modelosEditor()}`;
}

// ---------------------------------------------------------------- Migração e exportação (cartões da referência)
function dados() {
  const pront = pode('prontuario') && tem('clinica');
  const cont = contProntuarios == null ? '…' : contProntuarios < 0 ? '—' : nf(contProntuarios);
  const pets = S.D.pets;
  return `<div class="tres">
  <section class="card cfg-c"><div class="card-t">${ico('nuvemSobe')} Migração sem custo</div>
    <p class="sub cfg-sub">Traga seus dados do sistema anterior.</p>
    <ul class="cfg-lista">${linha('pessoas', 'Tutores', nf(S.D.tutores.length))}${linha('pata', 'Pets', nf(pets.length))}${pront ? linha('estetoscopio', 'Prontuários', cont) : ''}${linha('caixa', 'Produtos', nf(S.D.produtos.length))}</ul>
    <div class="cfg-acao"><button class="bt bt-pri cfg-largo" data-acao="importar">${ico('subir')} Iniciar migração</button></div>
    <p class="sub">Planilha em CSV, com os nomes das colunas na primeira linha. Prefere que a gente faça? <a target="_blank" rel="noopener" href="${esc(wa('Olá! Quero a migração grátis da minha planilha ou sistema antigo para o Quíron.'))}">Peça pelo WhatsApp</a>.</p>
  </section>
  <section class="card cfg-c"><div class="card-t">${ico('nuvemDesce')} Seus dados sempre disponíveis</div>
    <p class="sub cfg-sub">Exporte tudo em formatos legíveis, sem pedir nada ao suporte.</p>
    <ul class="marcas">${marca('Tutores e pets (CSV)')}${pront ? marca('Prontuários e evoluções (CSV, e PDF por pet)') : ''}${marca('Estoque (CSV)')}${pode('dre') ? marca('Financeiro (CSV)') : ''}${marca('Agendamentos (CSV)')}${marca('Histórico de cobranças (CSV)')}</ul>
    <p class="cfg-ultima">${ico('relogio')} ${S.cfg.ultima_exportacao ? 'Última exportação: ' + esc(dataHoraBR(S.cfg.ultima_exportacao)) : 'Você ainda não exportou.'}</p>
    <div class="cfg-acao"><button class="bt bt-pri cfg-largo" data-acao="zip">${ico('baixar')} Exportar agora</button></div>
    ${pront ? `<div class="cfg-pront"><select aria-label="Pet do prontuário" data-pet-pront>${pets.map((p) => `<option value="${esc(p.id)}">${esc(p.nome)} (${esc(tutorDe(p))})</option>`).join('')}</select><button type="button" class="bt bt-peq" data-acao="prontuario" ${pets.length ? '' : 'disabled'}>${ico('imprimir')} Prontuário para imprimir ou salvar em PDF</button></div>` : ''}
    <div class="cfg-csv">${[['tutores', 'Tutores'], ['pets', 'Pets'], ['produtos', 'Produtos'], ['vendas', 'Vendas']].map(([t, n]) => `<button type="button" class="bt bt-peq" data-acao="csv" data-t="${t}">${n} (.csv)</button>`).join('')}</div>
  </section>
  <section class="card cfg-c"><div class="card-t">${ico('suporte')} Suporte de verdade</div>
    <p class="sub cfg-sub">Atendimento humano, por WhatsApp e e-mail.</p>
    <ul class="cfg-lista"><li>${ico('whats')}<span>WhatsApp</span></li><li>${ico('enviar')}<span>E-mail</span><b class="cfg-mail">${esc(SUPORTE_EMAIL)}</b></li><li>${ico('relogio')}<span>Prazo de resposta</span><b>em até 1 dia útil</b></li></ul>
    <div class="cfg-acao"><a class="bt bt-pri cfg-largo" target="_blank" rel="noopener" href="${esc(wa('Olá! Preciso de ajuda com o Quíron.'))}">${ico('whats')} Falar com o suporte</a></div>
  </section></div>
  <div class="g-31" style="margin-top:16px">
    <section class="card cfg-c"><div class="card-t">${ico('cartao')} Plano e cobrança</div>
      <div class="plano-caixa"><small>Seu plano</small><b>${esc(NOME_PLANO[S.plano])}</b><p class="sub">${esc(resumoPlano())}</p></div>
      <ul class="marcas">${marca('Sem fidelidade')}${marca('Sem bloqueio por pagamento em dia')}${marca('Cancelamento simples, direto no sistema')}</ul>
      <div class="cfg-acao"><button type="button" class="bt" data-acao="aba" data-v="plano">${ico('lapis')} Alterar plano</button></div>
    </section>
    <section class="card cfg-c"><div class="card-t">${ico('arquivo')} Nota fiscal ${rotuloFiscal()}</div>
      <p class="sub cfg-sub">Cupom (produto) e nota de serviço, direto da venda.</p>
      <p>${esc(resumoFiscal())}</p>
      <div class="cfg-acao"><button type="button" class="bt bt-sec cfg-largo" data-acao="csv" data-t="vendas">${ico('baixar')} Exportar vendas (.csv)</button></div>
    </section></div>`;
}
async function imprimirProntuario(petId) {
  const p = S.D.pets.find((x) => x.id === petId); if (!p) { toast('Escolha um pet.', 'erro'); return; }
  const t = S.D.tutores.find((x) => x.id === p.tutor_id);
  const [ats, vac, rec, pes] = await Promise.all([buscar('atendimentos', (q) => q.eq('pet_id', p.id).order('data')), buscar('vacinas', (q) => q.eq('pet_id', p.id).order('aplicada_em')), buscar('receitas', (q) => q.eq('pet_id', p.id).order('data')), buscar('pesos', (q) => q.eq('pet_id', p.id).order('data'))]);
  const tabela = (cols, l, f) => `<table><thead><tr>${cols.map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${l.length ? l.map(f).join('') : `<tr><td colspan="${cols.length}">Sem registros.</td></tr>`}</tbody></table>`;
  const box = document.getElementById('impressao');
  box.innerHTML = `<div class="imp"><div class="cb"><h1>${esc(S.cfg.nome || S.espacoNome)}</h1>${esc([S.cfg.endereco, S.cfg.telefone && foneBR(S.cfg.telefone)].filter(Boolean).join(' · '))}</div>
    <h2>Prontuário</h2>
    <p><b>Paciente:</b> ${esc(p.nome)} (${esc(ESPECIE[p.especie] || '')}${p.raca ? ', ' + esc(p.raca) : ''}${p.sexo ? ', ' + (p.sexo === 'macho' ? 'macho' : 'fêmea') : ''})${p.nascimento ? ' · ' + esc(idade(p.nascimento)) : ''}<br><b>Tutor(a):</b> ${esc(t?.nome || '')}${t?.telefone ? ' · ' + esc(foneBR(t.telefone)) : ''}<br><b>Impresso em:</b> ${esc(dataBR(new Date().toISOString()))}</p>
    <h3>Atendimentos e evoluções</h3>${tabela(['Data', 'Tipo', 'Profissional', 'Queixa', 'Diagnóstico', 'Conduta e evolução'], ats, (a) => `<tr><td>${esc(dataHoraBR(a.data))}</td><td>${esc(a.tipo || '')}</td><td>${esc(a.profissional_nome || '')}${a.crmv ? '<br>' + esc(a.crmv) : ''}</td><td>${esc(a.queixa || '')}</td><td>${esc(a.diagnostico || '')}</td><td>${esc([a.conduta, a.evolucao].filter(Boolean).join(' · '))}</td></tr>`)}
    <h3>Peso</h3>${tabela(['Data', 'Peso'], pes, (x) => `<tr><td>${esc(dataBR(x.data))}</td><td>${esc(String(x.peso).replace('.', ','))} kg</td></tr>`)}
    <h3>Vacinas</h3>${tabela(['Vacina', 'Aplicada em', 'Próxima dose', 'Lote'], vac, (v) => `<tr><td>${esc(v.nome)}</td><td>${esc(dataBR(v.aplicada_em))}</td><td>${esc(dataBR(v.proxima_dose))}</td><td>${esc(v.lote || '')}</td></tr>`)}
    <h3>Receitas</h3>${rec.length ? rec.map((r) => `<p><b>${esc(dataBR(r.data))}</b> · ${esc(r.profissional_nome || '')}${r.crmv ? ' (' + esc(r.crmv) + ')' : ''}<br>${(r.itens || []).map((i) => `${esc(i.medicamento)}${i.concentracao ? ' ' + esc(i.concentracao) : ''}, ${esc(i.quantidade)}: ${esc(i.posologia)}`).join('<br>')}</p>`).join('') : '<p>Sem receitas.</p>'}
    <div class="ass" style="margin-top:40px">${esc(S.cfg.responsavel || '')}<br>${esc(S.cfg.crmv || 'Responsável técnico')}</div></div>`;
  setTimeout(() => window.print(), 80);
}

// ---------------------------------------------------------------- Equipe: função de cada pessoa (só o dono)
const funcaoDe = (m) => (m.papel === 'dono' ? 'dono' : m.permissoes?.quiron_funcao || 'balcao');
const linhaMembro = (m) => {
  const f = funcaoDe(m); const dono = m.papel === 'dono';
  return `<tr><td><b>${esc(m.email || '(sem e-mail)')}</b><small class="sub">${dono ? 'Dono da conta' : m.papel === 'admin' ? 'Administrador' : 'Membro'}</small></td><td>${dono ? esc(FUNCOES.dono) : `<select aria-label="Função de ${esc(m.email || '')}" data-func>${['veterinario', 'banho', 'balcao'].map((k) => `<option value="${k}" ${k === f ? 'selected' : ''}>${esc(FUNCOES[k])}</option>`).join('')}</select>`}</td><td class="n">${dono ? '' : `<button type="button" class="bt bt-peq bt-pri" data-acao="salvar-funcao" data-u="${esc(m.usuario)}">Salvar</button>`}</td></tr>`;
};
function equipe() {
  const corpo = membros == null ? '<p class="vazio">Carregando a equipe…</p>' : membros.length ? `<div class="tab-rolagem"><table class="t"><thead><tr><th>Pessoa</th><th>Função no Quíron</th><th></th></tr></thead><tbody>${membros.map(linhaMembro).join('')}</tbody></table></div>` : '<p class="vazio">Só você por enquanto.</p>';
  return `${S.demo ? demoVer() : ''}<section class="card"><div class="card-t">${ico('pessoas')} Função de cada pessoa</div>
    <p class="sub cfg-sub">A função decide o que cada pessoa vê. Só o dono troca a função.</p>
    ${membrosErro ? `<p class="rotulo r-verm">${esc(membrosErro)}</p>` : ''}${corpo}
    <ul class="cfg-funcoes">${Object.entries(VE).map(([f, t]) => `<li><b>${esc(FUNCOES[f])}</b> ${esc(t)}</li>`).join('')}</ul></section>
    ${profissionais()}`;
}
function demoVer() {
  return `<section class="card cfg-demo"><div class="card-t">${ico('i')} Ver o sistema como cada função</div><p class="sub cfg-sub">Só na demonstração: a página recarrega com os dados de exemplo e abre com a função escolhida.</p><div class="abas">${Object.entries(FUNCOES).map(([f, n]) => `<button type="button" data-acao="ver-como" data-f="${f}" aria-selected="${S.funcao === f}">${esc(n)}</button>`).join('')}</div></section>`;
}
// atalhos de teclado (listados aqui para quem usa a tela inteira)
function atalhos() {
  return `<section class="card" style="margin-top:16px"><div class="card-t">${ico('i')} Atalhos de teclado</div><p class="sub cfg-sub">Valem em qualquer tela, quando você não está digitando em um campo.</p><ul class="cfg-lista"><li><kbd>/</kbd><span>Buscar pet ou tutor (foca a busca do topo)</span></li><li><kbd>N</kbd><span>Novo agendamento</span></li><li><kbd>V</kbd><span>Ir para o PDV</span></li></ul></section>`;
}
// modelos de anamnese: a clínica edita os roteiros de perguntas. Lista vazia = modelos padrão.
function modelosEditor() {
  const dono = pode('equipe');
  return `<form class="card" style="margin-top:16px" data-form="modelos-anamnese"><div class="card-t">${ico('estetoscopio')} Modelos de anamnese</div><p class="sub cfg-sub">Roteiros de perguntas para o botão "Usar modelo" no atendimento. Cada modelo tem <code>nome</code>, <code>queixa</code> (as perguntas) e <code>exame</code> (o que checar). Não coloque diagnóstico nem dose. Lista vazia volta aos padrões.</p><label class="cp"><span>Modelos (lista em formato JSON)</span><textarea name="json" rows="12" ${dono ? '' : 'disabled'} spellcheck="false" style="font-family:monospace;font-size:.85rem">${esc(JSON.stringify(modelosAnamnese(), null, 2))}</textarea></label>${dono ? '<div class="btn-par" style="margin-top:8px"><button class="bt bt-pri" type="submit">Salvar modelos</button><button class="bt" type="button" data-acao="modelos-padrao-anamnese">Voltar aos padrões</button></div>' : '<p class="sub">Só o dono da clínica altera os modelos.</p>'}</form>`;
}
async function salvarModelos(f) {
  try {
    const lista = JSON.parse(f.json.value.trim() || '[]');
    if (!Array.isArray(lista)) throw new Error('Os modelos precisam estar numa lista, entre colchetes [ ].');
    const limpa = lista.map((m) => ({ nome: String(m?.nome || '').trim().slice(0, 80), queixa: String(m?.queixa || '').trim().slice(0, 2000), exame: String(m?.exame || '').trim().slice(0, 1000) })).filter((m) => m.nome);
    if (!limpa.length) throw new Error('Deixe ao menos um modelo com nome, ou use "Voltar aos padrões".');
    if (limpa.length > 20) throw new Error('Use no máximo 20 modelos.');
    const iguais = JSON.stringify(limpa) === JSON.stringify(MODELOS_ANAMNESE);
    await salvarConfig({ modelos_anamnese: iguais ? [] : limpa }); toast('Modelos de anamnese salvos.'); refazer();
  } catch (e) { toast(e instanceof SyntaxError ? 'Não entendi o texto. Confira as aspas e as vírgulas.' : (e.message || 'Não foi possível salvar.'), 'erro'); }
}
function verComo(f) { const u = new URL(location.href); u.searchParams.set('funcao', f); u.hash = '#/config?aba=equipe'; location.href = u.toString(); }
function profissionais() {
  const edita = pode('equipe');
  return `<div class="card" style="margin-top:16px"><div class="card-t">${ico('pessoas')} Profissionais (agenda e comissão) ${edita ? `<button class="bt bt-pri bt-peq" style="margin-left:auto" data-acao="novo-prof">${ico('mais')} Novo</button>` : ''}</div><div class="tab-rolagem"><table class="t"><thead><tr><th>Nome</th><th>Função</th><th>CRMV</th><th class="n">Comissão</th><th></th></tr></thead><tbody>${S.D.profissionais.map((p) => `<tr><td><b>${esc(p.nome)}</b>${p.ativo ? '' : ' <span class="rotulo r-cinza">inativo</span>'}</td><td>${esc(FUNCAO_PROF[p.funcao])}</td><td>${esc(p.crmv || '')}</td><td class="n">${esc(String(p.comissao_pct))}%</td><td class="n">${edita ? `<button class="bt bt-peq" data-acao="edita-prof" data-id="${esc(p.id)}" aria-label="Editar ${esc(p.nome)}">${ico('lapis')}</button>` : ''}</td></tr>`).join('')}</tbody></table></div></div>`;
}

// ---------------------------------------------------------------- plano, suporte e nota fiscal (abas de detalhe)
function plano() {
  const cards = [['banho', 'Banho e Loja', 'Agenda de banho e tosa, preço por porte e pelagem, pacotes e assinaturas, PDV, estoque, comissões e DRE.'], ['clinica', 'Clínica', 'Agenda de consultas, prontuário, vacinas com próxima dose, receitas, PDV, estoque, comissões e DRE.'], ['completo', 'Completo', 'Tudo dos dois planos, numa conta só.']];
  return `<div class="g-2"><section class="plano-caixa"><small>Seu plano</small><b>${esc(NOME_PLANO[S.plano])}</b><p>${esc(resumoPlano())}</p><p><a class="bt bt-pri" href="../../../${S.demo ? 'quiron.html#planos' : 'conta.html'}">${S.demo ? 'Ver planos' : 'Gerenciar assinatura'}</a></p></section>
  <section class="card"><div class="card-t">${ico('caixa')} Nunca bloqueamos seu caixa</div><p>Se a assinatura atrasar, o PDV continua vendendo e você continua exportando seus dados; cadastro, agenda e prontuário ficam só para leitura. Preço fechado por mês, sem taxa por venda e sem surpresa.</p></section></div>
  <div class="tres" style="margin-top:16px">${cards.map(([k, n, d]) => `<section class="card" ${S.plano === k ? 'style="border-color:var(--pri);box-shadow:0 0 0 2px var(--pri)"' : ''}><h3>${n}</h3><p><b style="font-size:1.6rem">${brl(PRECO_PLANO[k])}</b> /mês</p><p>${esc(d)}</p>${S.plano === k ? '<span class="rotulo r-verde">Seu plano</span>' : ''}</section>`).join('')}</div>`;
}
const suporte = () => `<div class="card"><div class="card-t">${ico('suporte')} Suporte humano</div><p>Atendimento por WhatsApp e e-mail. Resposta em até 1 dia útil.</p><p class="sub">E-mail: <a href="${esc(mailSuporte)}">${esc(SUPORTE_EMAIL)}</a></p><p><a class="bt bt-ctn" target="_blank" rel="noopener" href="${esc(wa('Olá! Preciso de ajuda com o Quíron.'))}">${ico('whats')} Falar com o suporte</a></p></div>`;
const fiscal = () => fiscalAba();

async function tudo() {
  const mem = { tutores: S.D.tutores, pets: S.D.pets, profissionais: S.D.profissionais, servicos: S.D.servicos, tabela_banho: S.D.tabela_banho, pacotes: S.D.pacotes, assinaturas_pet: S.D.assinaturas_pet, cobrancas: S.D.cobrancas, agenda: S.D.agenda, vacinas: S.D.vacinas, produtos: S.D.produtos, comissoes: S.D.comissoes };
  const t = { ...mem, vendas: await buscar('vendas', (q) => q.order('data')), venda_itens: await buscar('venda_itens'), atendimentos: tem('clinica') ? await buscar('atendimentos') : [], pesos: tem('clinica') ? await buscar('pesos') : [], receitas: tem('clinica') ? await buscar('receitas') : [], despesas: await buscar('despesas'), estoque_mov: await buscar('estoque_mov') };
  return t;
}
// dados fiscais (jsonb) saem como colunas fiscal_ncm, fiscal_cfop etc., não como texto JSON
const csvDe = (linhas0) => { const linhas = linhas0.map((l) => { if (!l.fiscal || typeof l.fiscal !== 'object') return l; const { fiscal, ...resto } = l; return { ...resto, ...Object.fromEntries(Object.entries(fiscal).map(([k, v]) => ['fiscal_' + k, v])) }; }); const cols = [...new Set(linhas.flatMap((l) => Object.keys(l)))].filter((c) => !['espaco', 'token'].includes(c)); return paraCsv(cols, linhas.map((l) => cols.map((c) => l[c]))); };
const IMP = { tutores: ['nome', 'telefone', 'email', 'endereco'], pets: ['nome', 'tutor', 'especie', 'raca', 'porte', 'pelagem', 'nascimento'], produtos: ['nome', 'preco', 'custo', 'estoque', 'minimo'] };

async function carregarEquipe() {
  try { membros = await membrosEspaco(); membrosErro = ''; } catch (e) { membros = []; membrosErro = erroAmigavel(e); }
  refazer();
}
async function contarProntuarios() {
  try { contProntuarios = (await buscar('atendimentos')).length; } catch { contProntuarios = -1; }
  refazer();
}

export default {
  render({ q }) {
    if (q.get('aba') && ABAS.some((a) => a[0] === q.get('aba'))) aba = q.get('aba');
    const abas = ABAS.filter(([v]) => v !== 'equipe' || pode('equipe'));
    if (!abas.some(([v]) => v === aba)) aba = 'dados';
    const corpo = { geral, dados, equipe, plano, suporte, fiscal }[aba]();
    return `<div class="cab"><div><h1>Configurações</h1><p>Clínica, equipe, migração e exportação, plano e suporte.</p></div></div><div class="abas" role="tablist">${abas.map(([v, n, i]) => `<button type="button" role="tab" aria-selected="${aba === v}" data-acao="aba" data-v="${v}">${ico(i)}${esc(n)}</button>`).join('')}</div>${corpo}`;
  },
  depois() {
    if (aba === 'equipe' && membros === null && pode('equipe')) carregarEquipe();
    if (aba === 'dados' && contProntuarios === null && pode('prontuario') && tem('clinica')) contarProntuarios();
    if (aba === 'fiscal' || aba === 'dados') fiscalDepois();
  },
  muda(el) { fiscalMuda(el); },
  digita(el) { fiscalMuda(el); },
  async envia(f) {
    if (f.dataset.form === 'modelos-anamnese') { await salvarModelos(f); return; }
    if (f.dataset.form?.startsWith('fiscal-')) { await fiscalEnvia(f); return; }
    if (f.dataset.form !== 'geral') return;
    try { await salvarConfig({ nome: f.nome.value.trim() || null, telefone: f.telefone.value.trim() || null, chave_pix: f.chave_pix.value.trim() || null, cidade: f.cidade.value.trim() || null, endereco: f.endereco.value.trim() || null, responsavel: f.responsavel.value.trim() || null, crmv: f.crmv.value.trim() || null, taxas: { credito: taxaCampo(f.taxa_credito.value, 'Taxa do crédito'), debito: taxaCampo(f.taxa_debito.value, 'Taxa do débito'), pix: taxaCampo(f.taxa_pix.value, 'Taxa do Pix') } }); toast('Configurações salvas.'); refazer(); } catch (e) { falha(e); }
  },
  async clique(acao, el) {
    if (acao.startsWith('nf-')) { await fiscalClique(acao, el); return; }
    if (acao === 'modelos-padrao-anamnese') { try { await salvarConfig({ modelos_anamnese: [] }); toast('Voltei aos modelos padrão.'); refazer(); } catch (e) { falha(e); } return; }
    try {
      if (acao === 'aba') { aba = el.dataset.v; refazer(); }
      else if (acao === 'novo-prof' || acao === 'edita-prof') { if (pode('equipe')) formProf(S.D.profissionais.find((x) => x.id === el.dataset.id)); }
      else if (acao === 'zip') { el.disabled = true; const t = await tudo(); const hoje = iso(new Date()); baixar(`quiron-dados-${hoje}.zip`, zipar(Object.entries(t).map(([n, l]) => [`${n}.csv`, csvDe(l)]))); if (!S.demo) await salvarConfig({ ultima_exportacao: new Date().toISOString() }); else S.cfg.ultima_exportacao = new Date().toISOString(); toast('Arquivo gerado. Confira a pasta de downloads.'); el.disabled = false; refazer(); }
      else if (acao === 'csv') { const t = el.dataset.t; const l = t === 'vendas' ? await buscar('vendas', (q) => q.order('data')) : S.D[t]; baixar(`quiron-${t}.csv`, csvDe(l)); }
      else if (acao === 'prontuario') { await imprimirProntuario(el.parentElement.querySelector('[data-pet-pront]').value); }
      else if (acao === 'salvar-funcao') { const f = el.closest('tr').querySelector('[data-func]').value; el.disabled = true; await rpc('quiron_definir_funcao', { p_espaco: S.espaco, p_usuario: el.dataset.u, p_funcao: f }); membros = null; toast('Função atualizada.'); refazer(); }
      else if (acao === 'ver-como') verComo(el.dataset.f);
      else if (acao === 'importar') importar();
    } catch (e) { falha(e); el.disabled = false; }
  },
};
function formProf(p) {
  janela({ titulo: p ? 'Editar profissional' : 'Novo profissional', salvar: 'Salvar',
    corpo: `${campo('Nome', 'nome', p?.nome, { req: 1, max: 120 })}<div class="grade2">${seleciona('Função', 'funcao', Object.entries(FUNCAO_PROF), p?.funcao || 'veterinario')}${campo('CRMV', 'crmv', p?.crmv, { max: 40 })}</div>${campo('Comissão (%)', 'pct', p?.comissao_pct ?? S.cfg.comissao_padrao ?? 0, { tipo: 'number', extra: 'min="0" max="100" step="0.5"' })}${p ? `<label class="cp chk"><input type="checkbox" name="ativo" ${p.ativo ? 'checked' : ''}> Ativo</label>` : ''}`,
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

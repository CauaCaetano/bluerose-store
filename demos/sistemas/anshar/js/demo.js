// Anshar · demonstração: roda o MESMO banco (mesmas regras e funções) dentro do navegador. Nada sai do aparelho; recarregar volta ao começo.
import { PGlite } from '../vendor/pglite/index.js';
import { amigavel, COLS, TABELA, PLANOS, vista } from './dados.js';
import { hoje, maisDias } from './util.js';
import { base, copia, nomeCopia } from './adianta.js';

const id = (p, n) => `${p}0000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
export const ESPACO = id(1, 1);
const V = 'vendas', E = 'servicos';
const G = [['Helena Prado', 'dono'], ['Marcos Lima', 'gerente', [V, E, 'estoque', 'financeiro']], ['Bia Nunes', 'equipe', [V, E]], ['Jonas Reis', 'tecnico', [E]], ['Davi Melo', 'tecnico', [E]], ['Rute Sales', 'equipe', ['financeiro']], ['Caio Dutra', 'equipe', ['estoque']]];

// cópia pronta da empresa de exemplo (testes/gerar-copias.mjs): abre em menos de 1 s; montar do zero leva uns 20 s num celular simples
let banco = null; export const copiar = async () => { await banco.exec('vacuum full'); await banco.exec('select pg_switch_wal()'); await banco.exec('checkpoint'); return { seg: (await banco.query('select pg_walfile_name(pg_current_wal_lsn()) s, (pg_current_wal_lsn() - \'0/0\'::pg_lsn) % 16777216 o')).rows[0], tar: await banco.dumpDataDir('none') }; };
const COPIAS = { refrigeracao: 1, assistencia: 1, dedetizacao: 1 };
async function daCopia(plano, ramo) {
  const q = new URLSearchParams(location.search); if (q.get('copia') === '0') return null;
  const nome = nomeCopia(plano, ramo); if (!nome) return null;
  try {
    const [c, b] = await Promise.all([copia(nome), base()]); if (!c) return null;
    const db = await PGlite.create({ loadDataDir: c.tar, ...b }); await paraHoje(db, c.dia); return db;
  } catch (e) { console.warn('cópia pronta não abriu, montando do zero:', e.message); return null; }
}
// a cópia foi feita num dia; as datas andam juntas até hoje. Coluna que só guarda dia 1º é mês: anda em meses.
async function paraHoje(db, dia) {
  const H = hoje(), n = Math.round((Date.parse(H) - Date.parse(dia)) / 864e5); if (!n) return;
  const m = (Number(H.slice(0, 4)) - Number(dia.slice(0, 4))) * 12 + Number(H.slice(5, 7)) - Number(dia.slice(5, 7));
  await db.exec(`do $$ declare t record; c record; s1 text; s2 text; mes boolean; begin set local session_replication_role = replica;
    for t in select k.oid::regclass r, k.oid from pg_class k where k.relkind = 'r' and k.relnamespace = 'public'::regnamespace and k.relname ~ '^(ans|nexo)_' loop s1 := ''; s2 := '';
      for c in select quote_ident(a.attname) n, a.atttypid = 'date'::regtype d from pg_attribute a where a.attrelid = t.oid and a.attnum > 0 and not a.attisdropped and a.attgenerated = '' and a.atttypid in ('date'::regtype, 'timestamptz'::regtype) loop
        mes := false; if c.d then execute format('select coalesce(bool_and(extract(day from %s) = 1), false) from %s', c.n, t.r) into mes; end if;
        s1 := s1 || format(', %1$s = %1$s + interval ''400 years''', c.n); s2 := s2 || case when mes then format(', %1$s = %1$s - interval ''400 years'' + interval ''${m} months''', c.n) else format(', %1$s = %1$s - interval ''400 years'' + interval ''${n} days''', c.n) end; end loop;
      if s1 <> '' then execute format('update %s set %s', t.r, substr(s1, 3)); execute format('update %s set %s', t.r, substr(s2, 3)); end if; end loop; end $$`);
}

let aberta = null; // trocar de pessoa mantém a mesma empresa; trocar de plano começa outra
async function doZero(t) {
  const [db, s0, s1, s2, s4, s5, s6, ...sNovos] = await Promise.all([PGlite.create(), t('00-local.sql'), t('01-anshar.sql'), t('02-anshar.sql'), t('04-funcoes.sql'), t('05-reclamacoes.sql'), t('06-escala.sql'), ...['07-vendas', '08-servicos', '09-estoque', '10-financeiro', '11-admin', '12-fiscal', '13-extrato', '14-boleto', '16-grade', '17-perfil', '18-importar', '19-dedetizacao', '20-assistencia', '21-refrigeracao', '22-assistencia2', '23-dedetizacao2', '24-refrigeracao2', '25-refrigeracao3', '26-assistencia3', '27-dedetizacao3', '28-assistencia4', '29-refrigeracao4', '30-dedetizacao4', '31-seguranca', '32-refrigeracao5', '33-assistencia5', '34-dedetizacao5', '35-geral6', '36-refrigeracao6', '37-assistencia6', '38-dedetizacao6', '39-seguranca2', '40-assistencia7', '41-refrigeracao7', '42-dedetizacao7', '43-geral7', '44-geral8', '45-assistencia8', '46-dedetizacao8', '47-operacao8', '48-copia', '49-geral9', '50-refrigeracao9', '51-assistencia9', '52-dedetizacao9', '53-geral10', '54-campo10', '55-dedetizacao10', '58-planos', '59-dias', '60-individual', '61-conversa', '62-receita', '63-vendas-nota', '64-gastos-dia', '65-licenca-ambiental', '66-orcamento-completo', '67-caixa-dagua', '68-pmoc-anexo1', '69-nfse-nacional', '70-reajuste-aviso', '71-ibs-cbs', '72-cnpj-com-letra'].map((n) => t(n + '.sql'))]);
  await db.exec(s0); await db.exec(s1); await db.exec(s2); await db.exec(s4); await db.exec(s5); await db.exec(s6); for (const s of sNovos) await db.exec(s);
  return db;
}

export async function abrirDemo(quer, pessoa = 0, ramo = new URLSearchParams(location.search).get('ramo')) {
  // Início e Essencial usam a mesma empresa do Equipe, com a assinatura trocada no fim
  const plano = quer === 'operacao' ? quer : 'equipe';
  if (aberta?.plano === quer) { aberta.vira(pessoa); return aberta.api; }
  const t = async (f) => { const r = await fetch(new URL('../banco/' + f, import.meta.url)); if (!r.ok) throw new Error('Não deu para abrir a demonstração. Recarregue a página.'); return r.text(); };
  const pronta = await daCopia(plano, ramo), db = pronta || await doZero(t);
  banco = db;
  const qtos = quer === 'individual' ? 1 : quer === 'inicio' ? 2 : G.length; let uid = id(9, 0);
  const como = (sql, args = [], anon = false) => db.transaction(async (x) => { await x.query("select set_config('app.uid', $1, true)", [anon ? '' : uid]); await x.exec(`set local role ${anon ? 'anon' : 'authenticated'}`); return (await x.query(sql, args)).rows; })
    .catch((e) => { throw new Error(amigavel(e)); });
  const json = (sql, args, anon) => como(`select to_jsonb(x) j from (${sql}) x`, args, anon).then((r) => r.map((y) => y.j));
  const val = (v) => (v && typeof v === 'object' ? JSON.stringify(v) : v);
  const api = {
    listar(t2, f = {}) { const w = ['espaco = $1'], a = [ESPACO]; for (const [k, v] of Object.entries(f.eq || {})) { a.push(v); w.push(`${k} = $${a.length}`); } if (f.vivo) w.push(f.vivo.sql); if (f.entre) { a.push(f.entre[1], f.entre[2]); w.push(`${f.entre[0]} >= $${a.length - 1} and ${f.entre[0]} < $${a.length}`); } const o = (f.ordem || []).map(([c, d]) => `${c} ${d === 'desc' ? 'desc' : 'asc'}`).join(',');
      return json(`select ${f.cols || COLS[t2] || '*'} from ans_${vista(t2)} where ${w.join(' and ')}${o ? ' order by ' + o : ''}${f.limite ? ' limit ' + f.limite : ''}`, a); },
    async inserir(t2, l) { const out = []; for (const x of Array.isArray(l) ? l : [l]) { const y = { ...x, espaco: ESPACO }, k = Object.keys(y); out.push(...(await como(`insert into ans_${t2} (${k}) values (${k.map((_, i) => '$' + (i + 1))}) returning id`, k.map((c) => val(y[c]))))); } const ids = out.map((x) => x.id); return (await api.listar(t2)).filter((x) => ids.includes(x.id)); },
    async alterar(t2, i, p) { const k = Object.keys(p), c = t2 === 'config' ? 'espaco' : 'id'; const r = await como(`update ans_${t2} set ${k.map((x, n) => `${x} = $${n + 2}`)} where ${c} = $1 returning ${c}`, [i, ...k.map((x) => val(p[x]))]); if (!r.length) throw new Error('Não deu para gravar. O seu cargo não permite.'); return (await api.listar(t2, { eq: { [c]: i } }))[0]; },
    async apagar(t2, i) { await como(`delete from ans_${t2} where id = $1`, [i]); },
    async rpc(nome, args = {}) { const k = Object.keys(args), anon = ['orcamento', 'responder_orcamento', 'acompanhar', 'os_link'].includes(nome), cham = `ans_${nome}(${k.map((x, i) => `${x} => $${i + 1}`)})`, v = k.map((x) => val(args[x]));
      return TABELA.includes(nome) ? json(`select * from ${cham}`, v, anon) : (await como(`select to_jsonb(${cham}) r`, v, anon))[0]?.r ?? null; },
  };
  if (!pronta) {
  await semear(db, api, plano, G.length); for (const m of await Promise.all(['vendas', 'servicos', 'estoque', 'financeiro', 'admin', 'fiscal', 'extrato', 'boleto', 'grade', 'dedetizacao'].filter((n) => n !== 'grade' || !COPIAS[ramo]).map((n) => import(`./novo-${n}.js`)))) try { await m.demo?.(api, { ESPACO, id, plano, qtos, db }); } catch (e) { console.warn('exemplo de uma área não montou:', e.message); } try { await (await import('./perfil.js')).demoRamo(api, { ESPACO, id, plano, qtos, db }); } catch (e) { console.warn('exemplo do ramo não montou:', e.message); } try { await (await import('./refrigeracao.js')).demo(api, { ESPACO, id, plano, qtos, db }); } catch (e) { console.warn('exemplo da refrigeração não montou:', e.message); } try { await (await import('./assistencia.js')).demo(api, { ESPACO, id, plano, qtos, db }); } catch (e) { console.warn('exemplo da assistência não montou:', e.message); } try { await (await import('./geral6.js')).demo(api, { ESPACO, id, plano, qtos, db }); } catch (e) { console.warn('exemplo geral 6 não montou:', e.message); } try { await (await import('./geral7.js')).demo(api, { ESPACO, id, plano, qtos, db }); } catch (e) { console.warn('exemplo geral 7 não montou:', e.message); }
  for (const n of ['geral8', 'assistencia8', 'dedetizacao8', 'operacao8', 'geral9', 'refrigeracao9', 'assistencia9', 'dedetizacao9', 'geral10', 'campo10', 'dedetizacao10']) try { await (await import(`./${n}.js`)).demo?.(api, { ESPACO, id, plano, qtos, db }); } catch (e) { console.warn('exemplo não montou:', n, e.message); }
  }
  if (pronta) for (const n of ['fiscal', 'boleto']) await (await import(`./novo-${n}.js`)).daCopia(db);
  const veste = new URLSearchParams(location.search).get('exemplo') || ['assistencia', 'dedetizacao'].find((x) => x === new URLSearchParams(location.search).get('ramo')); if (veste) try { await (await import('./vestir.js')).vestir(db, veste); } catch (e) { console.warn('exemplo do ramo não montou:', e.message); }
  if (quer !== plano) await db.query('update nexo_assinaturas set produto = $1, valor = $2', ['a-sis-anshar-' + quer, PLANOS[quer].mensal]);
  if (qtos < 3) await db.query('delete from nexo_membros where not (usuario = any($1::uuid[]))', [[id(9, 0), id(9, qtos - 1)]]);
  const vira = (n) => { uid = id(9, Math.min(n, qtos - 1)); }; vira(pessoa); aberta = { plano: quer, api, vira };
  return api;
}

async function semear(db, api, plano, qtos) {
  await db.query("insert into nexo_espacos (id, app, nome, dono, plano) values ($1,'anshar','Vento Sul Climatização',$2,'ativo')", [ESPACO, id(9, 0)]);
  await db.query("insert into nexo_assinaturas (usuario, produto, app, status, criado, valor, proxima_cobranca) values ($1,$2,'anshar','ativa', now() - interval '3 months', $3, (date_trunc('month', current_date) + interval '1 month 9 days')::date)", [id(9, 0), 'a-sis-anshar-' + plano, PLANOS[plano].mensal]);
  for (let i = 0; i < qtos; i++) await db.query("insert into nexo_membros (espaco, usuario, email, papel, criado, permissoes) values ($1,$2,$3,$4,now() - interval '90 days' + $5 * interval '1 hour',$6)", [ESPACO, id(9, i), `${G[i][0].split(' ')[0].toLowerCase()}@exemplo.invalid`, i ? 'membro' : 'dono', i, JSON.stringify({ ans_nome: G[i][0], ...(i ? { ans_cargo: G[i][1], ans_areas: G[i][2] } : {}) })]);
  await api.rpc('iniciar', { p_espaco: ESPACO });
  await api.alterar('config', ESPACO, { telefone: '(11) 4000-0000', endereco: 'Rua das Palmeiras, 210', ramo: 'Climatização', recado: 'Garantia de 90 dias no serviço.', orc_pagamento: 'Pix, dinheiro ou cartão em até 3 vezes', meta_mes: plano === 'operacao' ? 18000 : 0 });
  const [u] = await api.listar('unidades'); await api.alterar('unidades', u.id, { nome: 'Loja Centro' }); const u2 = plano === 'operacao' ? (await api.inserir('unidades', { nome: 'Loja Norte' }))[0] : null;
  const cad = async (t, l) => { const o = {}; for (const x of l) o[x.nome] = (await api.inserir(t, x))[0].id; return o; };
  const C = await cad('clientes', [['Padaria Dois Irmãos', '(11) 98000-0001', 'Av. Brasil, 1200'], ['Clínica Sorriso', '(11) 98000-0002', 'Rua Sete, 45, sala 3'], ['Condomínio Ipê', '(11) 98000-0003', 'Rua dos Ipês, 900'], ['Rosana Teles', '(11) 98000-0004', 'Rua Alfa, 33'], ['Academia Pulso', '(11) 98000-0005', 'Av. Central, 77'], ['Escola Girassol', '(11) 98000-0006', 'Rua do Sol, 10'], ['Otávio Brandão', '(11) 98000-0007', 'Rua Nova, 518'], ['Mercado Bom Dia', '(11) 98000-0008', 'Av. Brasil, 85']].map(([nome, telefone, endereco]) => ({ nome, telefone, endereco })));
  const I = await cad('itens', [['servico', 'Limpeza de split', 'SV01', 180, 25], ['servico', 'Instalação de split até 12.000 BTU', 'SV02', 650, 140], ['servico', 'Visita técnica', 'SV03', 120, 20], ['servico', 'Recarga de gás', 'SV04', 320, 95], ['produto', 'Split 12.000 BTU inverter', 'P100', 2390, 1780], ['produto', 'Suporte para condensadora', 'P110', 89, 41], ['produto', 'Controle remoto universal', 'P120', 59, 22], ['produto', 'Filtro de ar lavável', 'P130', 45, 16], ['produto', 'Kit tubulação 3 m', 'P140', 210, 118]].map(([tipo, nome, codigo, preco, custo]) => ({ tipo, nome, codigo, preco, custo, minimo: tipo === 'produto' ? 4 : 0, categoria: tipo === 'servico' ? 'Mão de obra' : nome.startsWith('Split') ? 'Aparelhos' : 'Peças', ...(tipo === 'produto' ? { fornecedor: nome.startsWith('Split') ? 'Distribuidora Polar' : 'Peças do Sul', local: `Prateleira ${codigo.slice(1, 3)}` } : {}) })));
  if (plano !== 'essencial') for (const [n, q] of [['Split 12.000 BTU inverter', 9], ['Suporte para condensadora', 14], ['Controle remoto universal', 5], ['Filtro de ar lavável', 26], ['Kit tubulação 3 m', 11]]) { await api.rpc('mover_estoque', { p_item: I[n], p_unidade: u.id, p_tipo: 'compra', p_qtd: q, p_motivo: 'Estoque inicial' }); if (u2) await api.rpc('mover_estoque', { p_item: I[n], p_unidade: u2.id, p_tipo: 'compra', p_qtd: 6, p_motivo: 'Estoque inicial' }); }
  const PR = Object.fromEntries((await api.listar('itens')).map((x) => [x.nome, Number(x.preco)])), linha = (n, q = 1) => ({ item_id: I[n], descricao: n, qtd: q, preco: PR[n] }), H = hoje(), em = (d, h) => new Date(`${maisDias(H, d)}T${h}:00`).toISOString();
  const T1 = qtos > 3 ? id(9, 3) : id(9, 1), T2 = qtos > 3 ? id(9, 4) : id(9, 2);
  const ped = async (p) => { const r = await api.rpc('salvar_pedido', { p_espaco: ESPACO, p: { tipo: 'servico', etapa: 'fila', unidade_id: u.id, ...p, cliente_id: C[p.c], endereco: p.endereco } }); if (p.ir) await api.rpc('mover_pedido', { p_pedido: r, p_etapa: p.ir }); return r; };
  const cx0 = await api.rpc('abrir_caixa', { p_unidade: u.id, p_fundo: 150 });
  // um ano de história, um serviço por mês, para o gráfico do resultado
  const ANO = [['Escola Girassol', 'Limpeza de split', 22], ['Condomínio Ipê', 'Instalação de split até 12.000 BTU', 8], ['Clínica Sorriso', 'Limpeza de split', 26], ['Mercado Bom Dia', 'Recarga de gás', 12], ['Academia Pulso', 'Limpeza de split', 18], ['Escola Girassol', 'Instalação de split até 12.000 BTU', 5], ['Condomínio Ipê', 'Limpeza de split', 16], ['Padaria Dois Irmãos', 'Recarga de gás', 11], ['Mercado Bom Dia', 'Instalação de split até 12.000 BTU', 7], ['Clínica Sorriso', 'Limpeza de split', 30], ['Academia Pulso', 'Instalação de split até 12.000 BTU', 10]];
  if (plano !== 'essencial') for (const [k, [c, n, q]] of ANO.entries()) { const d = -35 - (10 - k) * 30, p = await ped({ titulo: n, c, responsavel: k % 2 ? T1 : T2, itens: [linha(n, q)] }); await api.rpc('receber', { p_pedido: p, p_valor: PR[n] * q, p_forma: ['pix', 'credito', 'debito'][k % 3] }); await api.rpc('mover_pedido', { p_pedido: p, p_etapa: 'concluido' }); await db.query("update ans_pedidos set criado = now() + $2 * interval '1 day', concluido_em = now() + $2 * interval '1 day' where id = $1", [p, d]); await db.query("update ans_lancamentos set pago_em = now() + $2 * interval '1 day', vencimento = current_date + $2::int where pedido_id = $1", [p, d]); }
  // vendas dos últimos dias (datas ajustadas direto no banco da demonstração)
  const velhas = [[-19, 'Limpeza de split', 2, 'Clínica Sorriso'], [-16, 'Split 12.000 BTU inverter', 1, 'Rosana Teles'], [-13, 'Recarga de gás', 1, 'Mercado Bom Dia'], [-9, 'Instalação de split até 12.000 BTU', 1, 'Rosana Teles'], [-8, 'Filtro de ar lavável', 4, 'Academia Pulso'], [-6, 'Limpeza de split', 3, 'Escola Girassol'], [-5, 'Suporte para condensadora', 2, 'Otávio Brandão'], [-3, 'Kit tubulação 3 m', 1, 'Otávio Brandão'], [-2, 'Limpeza de split', 2, 'Academia Pulso']];
  for (const [d, n, q, c] of velhas) { const p = await ped({ titulo: n, c, responsavel: d % 2 ? T1 : T2, itens: [linha(n, q)] }); await api.rpc('receber', { p_pedido: p, p_valor: PR[n] * q, p_forma: { 1: 'pix', 2: 'credito' }[-d % 3] || 'dinheiro' }); await api.rpc('mover_pedido', { p_pedido: p, p_etapa: 'concluido' }); await db.query("update ans_pedidos set criado = now() + $2 * interval '1 day', concluido_em = now() + $2 * interval '1 day' where id = $1", [p, d]); await db.query("update ans_lancamentos set pago_em = now() + $2 * interval '1 day', vencimento = current_date + $2::int where pedido_id = $1", [p, d]); }
  const esp = (await api.rpc('caixas_gestao', { p_espaco: ESPACO }))[0].esperado; await api.rpc('fechar_caixa', { p_caixa: cx0, p_contado: Number(esp) - 4 }); await db.query("update ans_caixas set aberto_em = now() - interval '1 day 9 hours', fechado_em = now() - interval '1 day'");
  // dia de hoje
  await ped({ titulo: 'Limpeza de 3 aparelhos', duracao: 90, garantia_dias: 90, lista: [{ t: 'Sala da frente', ok: true }, { t: 'Cozinha' }, { t: 'Escritório' }], c: 'Padaria Dois Irmãos', responsavel: T1, agendado: em(0, '08:30'), endereco: 'Av. Brasil, 1200', itens: [linha('Limpeza de split', 3)], ir: 'fazendo' });
  const ping = await ped({ titulo: 'Aparelho pingando na recepção', objeto: 'Split 9.000 BTU da recepção', prioridade: true, lista: [{ t: 'Fotografar antes de abrir' }, { t: 'Limpar o dreno' }, { t: 'Testar 15 minutos ligado' }], c: 'Clínica Sorriso', responsavel: T2, agendado: em(0, '10:00'), endereco: 'Rua Sete, 45, sala 3', itens: [linha('Visita técnica')] });
  await ped({ titulo: 'Instalação no quarto', objeto: 'Split 12.000 BTU novo', duracao: 120, garantia_dias: 90, c: 'Rosana Teles', responsavel: T1, agendado: em(0, '14:00'), endereco: 'Rua Alfa, 33', itens: [linha('Instalação de split até 12.000 BTU'), linha('Kit tubulação 3 m')] });
  await ped({ titulo: 'Troca de filtros', c: 'Academia Pulso', responsavel: T2, agendado: em(0, '16:30'), endereco: 'Av. Central, 77', itens: [linha('Filtro de ar lavável', 6)] });
  await ped({ titulo: 'Recarga de gás no salão', c: 'Condomínio Ipê', responsavel: T2, prazo: maisDias(H, -1), itens: [linha('Recarga de gás')] });
  const pr = await ped({ titulo: 'Controle consertado', c: 'Otávio Brandão', responsavel: id(9, 2), itens: [linha('Controle remoto universal')], ir: 'pronto' });
  await ped({ titulo: 'Manutenção das 12 salas', c: 'Escola Girassol', responsavel: T1, agendado: em(1, '09:00'), itens: [linha('Limpeza de split', 12)] }); await ped({ titulo: 'Entrega de 2 splits', tipo: 'entrega', c: 'Mercado Bom Dia', responsavel: T2, agendado: em(2, '11:00'), itens: [linha('Split 12.000 BTU inverter', 2)] });
  await ped({ titulo: 'Climatizar sala de espera', c: 'Clínica Sorriso', etapa: 'orcamento', prazo: maisDias(H, 8), itens: [linha('Split 12.000 BTU inverter'), linha('Instalação de split até 12.000 BTU'), linha('Suporte para condensadora')], desconto: 129 }); await ped({ titulo: 'Contrato de limpeza trimestral', c: 'Condomínio Ipê', etapa: 'orcamento', prazo: maisDias(H, 8), itens: [linha('Limpeza de split', 8)] });
  for (const x of ['A dona pediu para chegar pela entrada lateral.', 'Levar o dreno de reserva.']) await api.inserir('notas', { pedido_id: ping, texto: x });
  await api.rpc('receber', { p_pedido: pr, p_valor: 20, p_forma: 'pix' });
  const fi = await ped({ titulo: 'Limpeza de 2 aparelhos', c: 'Mercado Bom Dia', itens: [linha('Limpeza de split', 2)] }); await api.rpc('receber', { p_pedido: fi, p_valor: 360, p_forma: null, p_vencimento: maisDias(H, -3) }); await api.rpc('mover_pedido', { p_pedido: fi, p_etapa: 'concluido' });
  for (const x of [{ titulo: 'Ligar para confirmar as visitas de amanhã', prazo: H, repetir: 'dia' }, { titulo: 'Separar peças da instalação das 14h', prazo: H, para: T1 }, { titulo: 'Conferir o extintor', prazo: maisDias(H, 5), repetir: 'mes' }, { titulo: 'Preparar a van para a escola', prazo: H, para: T2, urgente: true, obs: 'São 12 salas: levar material para o dia inteiro.', lista: [{ t: 'Carregar a lavadora', ok: true }, { t: 'Separar 12 filtros', ok: false }, { t: 'Conferir a escada', ok: false }] }]) await api.inserir('tarefas', x);
  // equipamentos com revisão, retornos combinados, de onde veio o cliente, mural e modelo de pedido
  for (const [c, nome, marca, revisar_meses, dias] of [['Clínica Sorriso', 'Split 9.000 BTU da recepção', 'Springer', 6, 4], ['Academia Pulso', 'Split 30.000 BTU do salão', 'Elgin', 3, -2], ['Padaria Dois Irmãos', 'Split 18.000 BTU da loja', 'LG', 6, 40]]) await api.inserir('equipamentos', { cliente_id: C[c], nome, marca, revisar_meses, instalado: maisDias(H, -400), proxima: maisDias(H, dias) });
  for (const [c, origem] of [['Padaria Dois Irmãos', 'Indicação'], ['Clínica Sorriso', 'Google'], ['Rosana Teles', 'Instagram'], ['Academia Pulso', 'Indicação'], ['Escola Girassol', 'Google'], ['Otávio Brandão', 'Passou na frente'], ['Mercado Bom Dia', 'Indicação']]) await api.alterar('clientes', C[c], { origem });
  await api.alterar('clientes', C['Condomínio Ipê'], { origem: 'Indicação', retorno: H, retorno_nota: 'Ver se o síndico fechou o contrato trimestral' });
  await api.inserir('mural', { texto: 'Dia 24 a loja fecha às 12h. Quem tiver serviço marcado à tarde, remarque com o cliente até amanhã.', ate: maisDias(H, 5) });
  await api.inserir('modelos', { nome: 'Limpeza padrão', dados: { titulo: 'Limpeza de split', tipo: 'servico', duracao: 60, garantia_dias: 90, descricao: '', itens: [linha('Limpeza de split')], lista: [{ t: 'Fotografar antes' }, { t: 'Lavar filtros e serpentina' }, { t: 'Testar 15 minutos ligado' }] } });
  await api.alterar('config', ESPACO, { taxa_debito: 1.9, taxa_credito: 3.5, multa: 2, juros: 1, horario: 'Segunda a sábado, 8h às 18h' });
  if (plano !== 'essencial') {
    for (const x of [{ nome: 'Distribuidora Polar', telefone: '(11) 98000-0101', contato: 'Marina', prazo_dias: 7, pagamento: 'Boleto em 28 dias' }, { nome: 'Peças do Sul', telefone: '(11) 98000-0102', contato: 'Renato', prazo_dias: 3, pagamento: 'Pix na entrega' }]) await api.inserir('fornecedores', x);
    for (const [fornecedor, n, qtd, custo, previsto, vai] of [['Distribuidora Polar', 'Split 12.000 BTU inverter', 6, 1780, 1, 1], ['Peças do Sul', 'Suporte para condensadora', 10, 41, 6, 0]]) { const k = await api.rpc('salvar_compra', { p_espaco: ESPACO, p: { unidade_id: u.id, fornecedor, previsto: maisDias(H, previsto), itens: [{ item_id: I[n], qtd, custo }] } }); if (vai) await api.rpc('mudar_compra', { p_compra: k, p_etapa: 'enviada' }); }
    if (qtos > 2) await api.inserir('ausencias', { usuario: id(9, 2), de: maisDias(H, 3), ate: maisDias(H, 5), motivo: 'Folga' });
    for (const x of [{ tipo: 'saida', descricao: 'Aluguel da loja', valor: 2400, dia: 5, categoria: 'Aluguel' }, { tipo: 'saida', descricao: 'Internet e telefone', valor: 189, dia: 20, categoria: 'Contas da loja' }, { tipo: 'entrada', descricao: 'Contrato mensal', valor: 540, dia: 10, cliente_id: C['Academia Pulso'] }]) await api.inserir('fixos', { ...x, inicio: maisDias(H, -40) });
    await api.rpc('gerar_fixos', { p_espaco: ESPACO }); for (const l of (await api.listar('lancamentos')).filter((x) => x.fixo_id && x.vencimento <= H)) await api.rpc('baixar', { p_lanc: l.id, p_forma: 'pix' });
    await api.rpc('lancar', { p_espaco: ESPACO, p: { tipo: 'saida', descricao: 'Reposição de peças', favorecido: 'Peças do Sul', categoria: 'Fornecedores', valor: 780, vencimento: maisDias(H, 2) } });
  }
  for (const [i, funcao, comissao] of [[0, 'Diretora', 0], [1, 'Gerente da loja', 1], [2, 'Atendimento', 2], [3, 'Técnico de instalação', 3], [4, 'Técnico de manutenção', 3], [5, 'Financeiro', 0], [6, 'Estoquista', 0]].slice(0, qtos)) await api.rpc('definir_perfil', { p_espaco: ESPACO, p_usuario: id(9, i), p: { nome: G[i][0], funcao, comissao, ...(plano === 'operacao' && comissao ? { meta: 6000 } : {}) } });
  if (plano === 'operacao') { await api.rpc('definir_pessoa', { p_espaco: ESPACO, p_usuario: id(9, 6), p_acesso: { nome: 'Caio Dutra', cargo: 'equipe', areas: ['estoque'], unidades: [u2.id] } }); await db.query("select set_config('app.uid', $1, false)", [id(9, 2)]); await db.query('select ans_salvar_pedido($1, $2)', [ESPACO, JSON.stringify({ titulo: 'Split com desconto', tipo: 'entrega', unidade_id: u2.id, cliente_id: C['Otávio Brandão'], itens: [linha('Split 12.000 BTU inverter')], desconto: 390 })]); await db.query("select set_config('app.uid', '', false)"); }
}

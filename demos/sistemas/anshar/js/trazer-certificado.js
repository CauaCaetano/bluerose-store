// O certificado feito sem conta (/anshar-certificado) entra aqui sem digitar de novo: dados da empresa, produtos, clientes e o retorno na agenda.
// Fica só no aparelho até a pessoa confirmar. Cada linha tem dono: a primeira conta que abre fica com ela, e o que é de outra conta sai do aparelho sem aparecer. Sair da conta apaga tudo, menos a contagem dos três.
import { esc, plural, janela, novoId, hoje, dataBR } from './util.js';
import { S, pode, carregar, salvarConfig } from './ponte.js';
import { feito, desenhar, ir } from './app.js';
import { ramo } from './perfil.js';
import { achaCliente } from './trazer-regras.js';
import { lerPainel } from './novo-dedetizacao.js';

const K = 'anshar-certificado', lista = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object' && String(x.nome || '').trim()) : []);
const t = (v, n) => String(v ?? '').trim().slice(0, n);
const le = () => { try { const x = JSON.parse(localStorage.getItem(K) || 'null'); return x && typeof x === 'object' && !Array.isArray(x) ? x : null; } catch { return null; } };
const grava = (x) => { try { localStorage.setItem(K, JSON.stringify(x)); } catch { /* ok */ } };
export const certGuardado = () => {
  const g = le(), eu = S.ctx?.eu; if (!g || !g.em || g.levei === g.em || S.demo || !eu || !(Date.now() - g.em < 30 * 864e5) ) return null;
  const meu = (x) => { const d = x.dono || g.dono; return !d || d === eu; }, meus = (l) => lista(l).filter(meu).map((x) => ({ ...x, dono: eu })), minha = g.empresa && typeof g.empresa === 'object' && meu(g.empresa);
  const l = { em: g.em, empresa: minha ? { ...g.empresa, dono: eu } : {}, produtos: meus(g.produtos), clientes: meus(g.clientes) }; const { dono, ...resto } = g; grava({ ...resto, ...l }); return l.produtos.length || l.clientes.length ? l : null;
};
const podeTrazer = () => ramo() === 'dedetizacao' && S.ctx.grava && S.ctx.cargo !== 'tecnico' && pode('vender');
export const limpaCert = () => { const x = le(); if (x) grava({ feitos: x.feitos, ultimo: x.ultimo }); };
export const blocoLevar = () => { const g = podeTrazer() && certGuardado(); return g ? `<section class="rp-tarefa"><h2>O certificado que você já fez</h2><p>${[g.produtos.length && plural(g.produtos.length, 'produto', 'produtos'), g.clientes.length && plural(g.clientes.length, 'cliente', 'clientes')].filter(Boolean).join(' e ')}, sem digitar de novo.</p><div class="cab-dir"><button class="bt bt-pri" data-a="trazCert">Conferir e trazer</button><button class="link" data-a="largaCert">Não trazer</button></div></section>` : ''; };
// campo da conta <- campo da página; só preenche o que ainda está vazio
const CFG = [['documento', 'documento', 24, 'CNPJ'], ['telefone', 'telefone', 40, 'telefone'], ['endereco', 'endereco_empresa', 200, 'endereço'], ['licenca_sanitaria', 'licenca', 80, 'licença sanitária'], ['licenca_validade', 'licenca_validade', 10, 'validade da licença'], ['licenca_ambiental', 'licenca_ambiental', 80, 'licença ambiental'], ['licenca_ambiental_validade', 'licenca_ambiental_validade', 10, 'validade da licença ambiental'], ['razao_social', 'razao_social', 160, 'razão social'], ['resp_tecnico', 'resp_tecnico', 120, 'responsável técnico'], ['resp_registro', 'resp_registro', 80, 'registro do responsável']];
const daEmpresa = (e) => (pode('admin') ? CFG.filter(([c, p]) => !S.cfg[c] && t(e[p], 9) && (!c.endsWith('_validade') || /^\d{4}-\d\d-\d\d$/.test(e[p]))) : []);
const igual = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();
const volta = (c) => /^\d{4}-\d\d-\d\d$/.test(c.retorno || '') && c.retorno >= hoje();
export async function trazerCert() {
  const g = certGuardado(); if (!g) return desenhar(true); if (!podeTrazer()) throw new Error('O seu cargo não permite cadastrar.');
  const tem = async () => (await lerPainel())?.produtos || [], ja = await tem(), ps = g.produtos.filter((p) => !ja.some((x) => igual(x.nome, t(p.nome, 80)))), emp = daEmpresa(g.empresa), rets = g.clientes.filter(volta), li = (nome, sub) => `<li class="tz-p"><span><b>${esc(nome)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</span></li>`;
  janela({ titulo: 'Trazer o que você já preencheu', botao: 'Trazer para cá', largo: true,
    corpo: `${emp.length ? `<p><b>Da sua empresa</b></p><ul class="tz-l">${emp.map(([, p, , nome]) => li(p.endsWith('_validade') ? dataBR(g.empresa[p]) : g.empresa[p], nome)).join('')}</ul>` : ''}${ps.length ? `<p><b>Produtos</b></p><ul class="tz-l">${ps.map((p) => li(p.nome, [p.ativo, p.registro && `registro ${p.registro}`, p.diluicao].filter(Boolean).join(', '))).join('')}</ul>` : ''}${g.clientes.length ? `<p><b>Clientes</b></p><ul class="tz-l">${g.clientes.map((c) => li(c.nome, [c.endereco, volta(c) && `retorno em ${dataBR(c.retorno)}`].filter(Boolean).join(', '))).join('')}</ul>` : ''}<p class="dica">O que já está cadastrado não entra de novo${rets.length ? '. O retorno entra na agenda, no dia certo' : ''}. O certificado que você já entregou não muda.</p>`,
    async envia() {
      if (emp.length) await salvarConfig(Object.fromEntries(emp.map(([c, p, n]) => [c, t(g.empresa[p], n)])));
      const agora = await tem(); // lê de novo: se a internet caiu no meio, tentar outra vez não cadastra em dobro
      for (const p of g.produtos) if (!agora.some((x) => igual(x.nome, t(p.nome, 80)))) { await S.api.rpc('dedet_produto', { p_espaco: S.espaco, p: { id: null, nome: t(p.nome, 80), principio: t(p.ativo, 120), grupo: t(p.grupo, 60), registro: t(p.registro, 40), diluicao: t(p.diluicao, 60), un_uso: 'ml', fator: 1, ativo: true } }); agora.push({ nome: t(p.nome, 80) }); }
      for (const c of g.clientes) {
        let cli = achaCliente({ nome: t(c.nome, 120) }, S.D.clientes); if (!cli) { [cli] = await S.api.inserir('clientes', { id: novoId(), nome: t(c.nome, 120), endereco: t(c.endereco, 200) || null }); S.D.clientes.push(cli); }
        if (volta(c)) await S.api.rpc('g9_rapido', { p_espaco: S.espaco, p: { ref: c.id, cliente_id: cli.id, nome: '', telefone: '', item_id: null, texto: `Retorno: ${lista((c.pragas || []).map((nome) => ({ nome }))).map((x) => x.nome).join(', ').toLowerCase() || 'dedetização'}`.slice(0, 120), dia: c.retorno, hora: '', responsavel: null, unidade_id: S.unidade } });
      }
      const x = le(); if (x) grava({ ...x, levei: g.em, clientes: [] });
      await Promise.all([carregar('clientes', 'pedidos'), lerPainel()]); ir('#/dedet-produtos'); await feito(['Pronto', ps.length && plural(ps.length, 'produto', 'produtos'), g.clientes.length && plural(g.clientes.length, 'cliente', 'clientes'), rets.length && plural(rets.length, 'retorno na agenda', 'retornos na agenda')].filter(Boolean).join(', '));
    } });
}
export const acoesLevar = { trazCert: trazerCert, largaCert() { const x = le(); if (x) grava({ ...x, levei: x.em, clientes: [] }); desenhar(true); } };

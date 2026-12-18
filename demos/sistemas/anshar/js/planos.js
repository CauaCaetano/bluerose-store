// O que cada plano tem. Só entra aqui o que existe de verdade no sistema. Usado no portal, na administração e no guia.
import { S } from './dados.js';
const ORDEM = ['essencial', 'equipe', 'operacao'];
export const proximoPlano = (p = S.ctx.plano) => ORDEM[ORDEM.indexOf(p) + 1];
export const GANHA = {
  equipe: ['Agenda por dia, semana e mês, com serviço que se repete', 'Estoque com baixa sozinha, entrada em lote e contagem', 'Contas a pagar e a receber, parceladas e fixas', 'Resultado do mês e comissão por pessoa', 'Previsão do dinheiro para as próximas semanas', 'Até 8 contas, em vez de 3'],
  operacao: ['Várias unidades, com caixa e estoque separados', 'Desconto acima do limite espera a sua liberação', 'Conta de técnico, que vê só o serviço dele', 'Histórico de quem mudou o quê, com antes e depois', 'Meta do mês e resultado por unidade', 'Até 20 contas, em vez de 8'] };
// [grupo, [função, a partir de qual plano]]
export const TABELA_PLANOS = [
  ['Vendas e serviços', [['Pedidos, serviços e entregas por etapa', 0], ['Orçamento por link, com aprovação do cliente', 0], ['Fotos, recados e lista de conferência no pedido', 0], ['Ordem de serviço impressa', 0], ['Venda rápida com recibo, parcelas e venda em espera', 0], ['Clientes com aniversário, grupo e extrato', 0], ['Tarefas que se repetem', 0], ['Agenda por dia, semana e mês', 1], ['Serviço que se repete sozinho', 1], ['Conta de técnico, que vê só o dele', 2], ['Liberação de desconto acima do limite', 2]]],
  ['Estoque', [['Cadastro de produtos e serviços, com categoria', 0], ['Reajuste de preço em lote', 0], ['Baixa sozinha na venda e aviso de mínimo', 1], ['Entrada de mercadoria em lote e contagem', 1], ['Transferência entre unidades', 2]]],
  ['Financeiro', [['Caixa com abertura e fechamento', 0], ['Venda a prazo e cobrança no WhatsApp', 0], ['Contas a pagar e a receber, com parcelas', 1], ['Mensalidades e contas fixas automáticas', 1], ['Previsão do dinheiro', 1], ['Resultado do mês e comissão por pessoa', 1], ['Meta do mês e resultado por unidade', 2]]],
  ['Administração', [['Portal de áreas e permissão por conta', 0], ['Perfil e foto da equipe, só o administrador muda', 0], ['Instalar no computador e no celular', 0], ['Exportar tudo em planilha', 0], ['Mais de uma unidade', 2], ['Histórico de mudanças', 2]]]];

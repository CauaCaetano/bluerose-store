// Ajuda: guia em PDF, como instalar e o passo a passo das áreas que a pessoa usa.
import { esc, ico, toast } from './util.js';
import { S, AREAS, pode, minhasAreas } from './ponte.js';
import { desenhar } from './app.js';
import { busca, comeco, gente, novidadesA, digitaH, acoesH } from './ajuda-mais.js';

let pede = null; // o navegador avisa quando dá para instalar
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); pede = e; if (location.hash.startsWith('#/ajuda')) desenhar(true); });
window.addEventListener('appinstalled', () => { pede = null; toast('Anshar instalado neste aparelho'); });
const instalado = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const PASSOS = {
  vendas: [['Fazer um orçamento', 'Novo pedido, escolha o cliente, coloque os itens e salve. Depois, Enviar orçamento manda o link no WhatsApp. O cliente aprova pelo celular e o pedido entra na fila.'], ['Vender no balcão', 'Venda rápida: leia o código ou escreva o nome, Enter, escolha a forma de pagamento e conclua. Dá para deixar uma venda esperando e atender outra pessoa.'], ['Vender a prazo', 'Escolha o cliente, marque A prazo e diga em quantas parcelas. Quem está devendo aparece em Clientes, no filtro Devendo.']],
  servicos: [['Organizar o dia', 'Hoje mostra o que está atrasado, o que tem hora e o que falta entregar. Os botões Começar e Terminar andam o serviço.'], ['Marcar na agenda', 'Clique no + do dia e da pessoa. Para mudar, arraste o serviço para outro dia ou outra pessoa.'], ['Registrar o serviço', 'Dentro do pedido, marque a lista de conferência, tire fotos e deixe recados para a equipe.']],
  estoque: [['Dar entrada', 'Em Entradas e saídas, aba Chegou mercadoria: coloque os produtos, a quantidade e o custo. A conta do fornecedor pode sair lançada junto.'], ['Contar o estoque', 'Em Entradas e saídas, abra a aba Contar o estoque e escreva o que você contou. O sistema acerta a diferença.'], ['Saber o que comprar', 'Comprar mostra o que chegou no mínimo, separado por fornecedor.']],
  financeiro: [['Abrir e fechar o caixa', 'De manhã, conte a gaveta e abra. No fim do dia, conte de novo e feche: a diferença aparece depois da contagem.'], ['Lançar contas', 'Em Contas, Lançar conta aceita parcelas. O que se repete todo mês fica em Todo mês e entra sozinho.'], ['Ver se sobrou', 'Resultado mostra o que vendeu, custou e sobrou no mês, por produto e por pessoa.']],
  admin: [['Criar conta para alguém', 'Contas e permissões, Criar conta. Marque só as áreas que a pessoa usa.'], ['Mudar nome e foto', 'Em Contas e permissões, abra o Perfil da pessoa. Só administrador faz isso.'], ['Mudar de plano', 'Em Plano, compare o que cada um tem e escolha.']] };
export default {
  render() {
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent), l = minhasAreas();
    return `<header class="cab"><h1>Ajuda e guia</h1></header>
    <div class="ajuda-g"><section class="bloco-p"><h2>Guia de uso</h2><p>O passo a passo do sistema inteiro, com as telas. Serve para ler no celular ou imprimir e deixar no balcão.</p><a class="bt bt-pri" href="guia-anshar.pdf" target="_blank" rel="noopener" data-guia>${ico('baixar')}Abrir o guia em PDF</a></section>
    <section class="bloco-p"><h2>Instalar neste aparelho</h2>${instalado() ? '<p>O Anshar já está instalado aqui.</p>' : pede ? `<p>Fica com ícone próprio e abre em janela separada, sem a barra do navegador.</p><button class="bt bt-pri" data-a="instala">${ico('baixar')}Instalar o Anshar</button>` : `<ol class="passo-i">${(ios ? ['Abra o Anshar no Safari.', 'Toque no botão Compartilhar.', 'Escolha Adicionar à Tela de Início.'] : ['No computador, abra no Chrome ou no Edge e clique no ícone de instalar, no fim da barra de endereço.', 'No Android, abra o menu do Chrome e escolha Instalar aplicativo.', 'No iPhone, abra no Safari, toque em Compartilhar e em Adicionar à Tela de Início.']).map((x) => `<li>${x}</li>`).join('')}</ol>`}</section>${gente()}${comeco()}</div>
    ${busca()}    ${l.map((k) => `<section class="como"><h2>${ico(AREAS[k][1])}${AREAS[k][0]}</h2><dl>${PASSOS[k].map(([t, d]) => `<div><dt>${t}</dt><dd>${d}</dd></div>`).join('')}</dl></section>`).join('')}
    <section class="como"><h2>${ico('menu')}Atalhos do teclado</h2><dl>${[['/', 'Buscar pedido ou cliente'], ...(pode('vender') ? [['N', 'Novo pedido'], ['V', 'Venda rápida']] : [])].map(([k, d]) => `<div><dt><kbd>${esc(k)}</kbd></dt><dd>${d}</dd></div>`).join('')}</dl></section>${novidadesA()}`;
  },
  digita: digitaH,
  acoes: { ...acoesH, async instala() { if (!pede) return; pede.prompt(); await pede.userChoice; pede = null; desenhar(true); } },
};

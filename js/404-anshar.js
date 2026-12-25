// endereço errado dentro do Anshar: abre a página de não encontrado do próprio sistema, com o caminho de volta
(function () {
  if (/^\/(demos\/sistemas|app)\/anshar\/./.test(location.pathname)) location.replace('/demos/sistemas/anshar/app.html#/pagina-nao-existe');
  // nome antigo do sistema
  if (/^\/anshur(\/|$)/.test(location.pathname)) location.replace('/anshar');
})();

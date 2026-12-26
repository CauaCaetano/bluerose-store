"""Põe o mesmo menu e o mesmo rodapé em todas as páginas públicas. Uso: python -X utf8 ferramentas/moldura.py"""
import glob, re
V = '5'
PULA = ('demos/', 'node_modules/', 'anshur/', 'app/', 'anshar/', 'portfolio/', 'test-results/', 'testes/', 'supabase/', 'i18n/', 'reportpdf/', 'c/', 'sair/', 'agendar/', 'cardapio/', 'baixar/', 'video/', 'parceiros/')
SO = ('privacy-en', 'terms-en', 'lab-en')
CABECA = '''<header class="nav">
  <div class="wrap">
    <a class="brand" href="/" aria-label="Blue Rose Express, página inicial">
      <img src="/img/blue-rose-logo-96.webp" alt="" width="30" height="30">BLUE ROSE
    </a>
    <button class="nav-toggle" type="button" aria-expanded="false" aria-controls="menu" aria-label="Abrir menu">
      <svg class="ico" aria-hidden="true"><use href="/img/icones.svg#i-list"/></svg>
    </button>
    <nav class="nav-links" id="menu" aria-label="Principal">
      %s
    </nav>
  </div>
</header>'''
MENU = [('/anshar', 'Anshar'), ('/ferramentas/', 'Ferramentas'), ('/#precos', 'Preços'), ('/sobre', 'Quem somos')]
RODAPE = '''<footer class="rodape-site rd">
  <div class="wrap">
    <div class="rd-grade">
      <div class="rd-marca">
        <a class="brand" href="/"><img src="/img/blue-rose-logo-96.webp" alt="" width="30" height="30" loading="lazy">BLUE ROSE</a>
        <p class="rd-frase">Sistemas e ferramentas para a pequena empresa brasileira.</p>
      </div>
      <nav aria-label="Sistemas"><b>Sistemas</b>
        <a href="/anshar">Anshar, gestão da empresa</a>
        <a href="/jano">Jano, agenda</a>
        <a href="/hersa">Hersa, drone agrícola</a>
        <a href="/sob-medida">Sistema sob medida</a>
      </nav>
      <nav aria-label="Ferramentas"><b>Ferramentas</b>
        <a href="/conferir-nota-fiscal/">Nota fiscal do marketplace</a>
        <a href="/frete-mercado-livre/">Frete do Mercado Livre</a>
        <a href="/auditor-margem/">Auditor de Margem</a>
        <a href="/calculadora-taxas-marketplace/">Calculadora de taxas</a>
        <a href="/piso-frete-antt/">Piso de frete ANTT</a>
        <a href="/guias-seller/">Guias do vendedor</a>
        <a href="/radar-recuperacao-judicial/">Recuperação judicial</a>
        <a href="/ferramentas/">Ver todas</a>
      </nav>
      <nav aria-label="Blue Rose"><b>Blue Rose</b>
        <a href="/sobre">Quem somos</a>
        <a href="/seguranca">Segurança e dados</a>
        <a href="/termos">Termos de Serviço</a>
        <a href="/termos#cancelamento">Cancelamento e reembolso</a>
        <a href="/privacidade">Privacidade</a>
        <a href="https://www.instagram.com/blue.rose.express/" target="_blank" rel="noopener">Instagram</a>
      </nav>
    </div>
    <div class="linha2">
      <span>© 2026 Blue Rose Express. Atendimento de segunda a sexta, das 8h às 18h, pelo e-mail <a href="mailto:blueroseexpressoficial@gmail.com">blueroseexpressoficial@gmail.com</a>.</span>
    </div>
  </div>
</footer>'''
SUB = {
  'piso-frete-antt/': [('/piso-frete-antt/', 'Calculadora do piso'), ('/piso-frete-antt/tabelas/', 'Tabelas por carga'), ('/piso-frete-antt/guias/ciot-o-que-e-quando-obrigatorio', 'Quem emite o CIOT'), ('/piso-frete-antt/tempo-de-espera/', 'Tempo de espera'), ('/piso-frete-antt/carta-cobranca-estadia/', 'Carta de cobrança'), ('/piso-frete-antt/guias/', 'Guias do frete')],
  'guias-seller/': [('/guias-seller/', 'Todos os guias'), ('/calculadora-taxas-marketplace/', 'Calculadora de taxas'), ('/frete-mercado-livre/', 'Frete do Mercado Livre'), ('/conferir-nota-fiscal/', 'Conferir a nota fiscal'), ('/auditor-margem/', 'Auditor de Margem')],
}
SUB['frete-mercado-livre/'] = SUB['auditor-margem/'] = SUB['calculadora-taxas-marketplace/'] = SUB['conferir-nota-fiscal/'] = [('/conferir-nota-fiscal/', 'Conferir a nota fiscal'), ('/auditor-margem/', 'Auditor de Margem'), ('/calculadora-taxas-marketplace/', 'Calculadora de taxas'), ('/frete-mercado-livre/', 'Frete do Mercado Livre'), ('/guias-seller/', 'Guias do vendedor')]
SUB['radar-recuperacao-judicial/'] = [('/radar-recuperacao-judicial/', 'Como funciona o Radar'), ('/radar-recuperacao-judicial/consulta-cnpj/', 'Consulta por CNPJ'), ('/radar-recuperacao-judicial/lista-2026.html', 'Lista de 2026'), ('/radar-recuperacao-judicial/lista-falencia-2026.html', 'Falências de 2026'), ('/radar-recuperacao-judicial/setor/', 'Por setor'), ('/radar-recuperacao-judicial/calculadora-prazos/', 'Calculadora de prazos'), ('/radar-recuperacao-judicial/guias/', 'Guias do credor')]

def aqui(f):
    u = '/' + re.sub(r'(index)?\.html$', '', f)
    return u

def link(h, t, u):
    return '<a href="%s"%s>%s</a>' % (h, ' aria-current="page"' if h == u else '', t)

# o botão do menu leva ao produto da página, e não sempre ao Anshar
BOTAO = [(r'jano|.*agenda|calculadora-prejuizo-horarios|mensagem-confirmacao-horario|reduzir-faltas', ('/jano#precos', 'Testar grátis')),
         (r'hersa|.*(drone|pulveriza|receituario|calda)', ('/hersa#preco', 'Testar grátis')),
         (r'radar-recuperacao-judicial/', ('/radar-recuperacao-judicial/#teste', 'Testar grátis')),
         (r'piso-frete-antt/', ('/piso-frete-antt/#form-calc', 'Calcular o piso')),
         (r'auditor-margem/', ('/auditor-margem/#drop', 'Analisar planilha')),
         (r'(guias-seller|calculadora-taxas-marketplace|frete-mercado-livre|conferir-nota-fiscal)/', ('/auditor-margem/', 'Analisar planilha'))]
def botao(f): return next((b for p, b in BOTAO if re.match(p, f)), ('/anshar#precos', 'Testar grátis'))

# imagem que aparece quando o link é mandado no WhatsApp: a tela real da seção (ferramentas/imagem-social.mjs)
FOTO = {'piso-frete-antt/': 'piso', 'guias-seller/': 'guias', 'radar-recuperacao-judicial/': 'radar', 'leilao/': 'leilao-lista', 'auditor-margem/': 'auditor', 'calculadora-taxas-marketplace/': 'taxas', 'frete-mercado-livre/': 'frete-ml', 'conferir-nota-fiscal/': 'nota', 'ferramentas/': 'ferramentas', 'certificado-limpeza-caixa-dagua/': 'caixa-dagua', 'cartaz-dedetizacao/': 'cartaz-dedetizacao'}
def foto(f, s):
    q = next((v for p, v in FOTO.items() if f.startswith(p)), None)
    if not q or 'property="og:title"' not in s: return s
    s = re.sub(r'<meta (property="og:image[^>]*|name="twitter:card"[^>]*)>\n?', '', s)
    m = '<meta property="og:image" content="https://bluerose-store.com/img/og/%s.jpg?v=1">\n<meta property="og:image:width" content="1200">\n<meta property="og:image:height" content="630">\n<meta name="twitter:card" content="summary_large_image">\n' % q
    return re.sub(r'(<meta property="og:title"[^>]*>\n?)', lambda k: k[1].rstrip('\n') + '\n' + m, s, count=1)

n = 0
for f in sorted(glob.glob('**/*.html', recursive=True)):
    f = f.replace('\\', '/')
    if f.startswith(PULA) or f.split('.')[0] in SO: continue
    o = open(f, encoding='utf-8', newline='').read(); s = foto(f, o)
    if '<header class="nav"' not in s or '<footer class="rodape-site' not in s:
        if s != o: open(f, 'w', encoding='utf-8', newline='').write(s); n += 1
        continue
    u = aqui(f)
    menu = '\n      '.join([link(h, t, u) for h, t in MENU] + ['<a class="nav-conta" href="/conta">Entrar</a>', '<a class="btn btn-primary" href="%s">%s</a>' % botao(f)])
    cab = CABECA % menu
    for p, l in SUB.items():
        if f.startswith(p): cab += '\n<nav class="sub-nav" aria-label="Nesta seção"><div class="wrap">' + ''.join(link(h, t, u) for h, t in l) + '</div></nav>'
    s = re.sub(r'<header class="nav".*?</header>(\s*<nav class="sub-nav".*?</nav>)?', lambda m: cab, s, count=1, flags=re.S)
    s = re.sub(r'<footer class="rodape-site.*?</footer>', lambda m: RODAPE, s, count=1, flags=re.S)
    s = re.sub(r'\s*<link rel="stylesheet" href="/css/moldura\.css[^>]*>', '', s)
    s = s.replace('</head>', '<link rel="stylesheet" href="/css/moldura.css?v=%s">\n</head>' % V, 1)
    if not re.search(r'<script src="[^"]*js/site\.js', s): s = s.replace('</head>', '<script src="/js/site.js?v=28" defer></script>\n</head>', 1)
    if s != o: open(f, 'w', encoding='utf-8', newline='').write(s); n += 1
print(n, 'páginas')

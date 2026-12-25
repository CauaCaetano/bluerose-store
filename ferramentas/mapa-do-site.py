"""Confere o sitemap.xml: lista (e com --gravar acrescenta) páginas públicas que ficaram de fora.
Rodar da raiz do site depois de criar página: python -X utf8 ferramentas/mapa-do-site.py --gravar"""
import re, sys, glob, datetime
FORA = ('demos/', 'anshur/', 'node_modules/', 'previas/', 'midia/', 'anshar/parceria')
NUNCA = re.compile(r'(privacidade|termos|contato|confirmar|painel|404)(\.html)?$')
sm = open('sitemap.xml', encoding='utf-8', newline='').read()
locs = set(re.findall(r'<loc>https://bluerose-store\.com/([^<]*)', sm)); novas = []
for f in glob.glob('**/*.html', recursive=True):
    f = f.replace('\\', '/')
    if f.startswith(FORA): continue
    t = open(f, encoding='utf-8', errors='ignore').read()
    if re.search(r'name="robots"[^>]*noindex', t) or 'http-equiv="refresh"' in t: continue
    m = re.search(r'rel="canonical" href="https://bluerose-store\.com/([^"]*)"', t)
    if m and m[1] not in locs and not NUNCA.search(m[1]): novas.append(m[1]); locs.add(m[1])
print(len(novas), 'fora do mapa'); print('\n'.join(novas))
if '--gravar' in sys.argv and novas:
    h = datetime.date.today().isoformat()
    x = ''.join(f'  <url><loc>https://bluerose-store.com/{u}</loc><lastmod>{h}</lastmod></url>\n' for u in sorted(novas))
    open('sitemap.xml', 'w', encoding='utf-8', newline='').write(sm.replace('</urlset>', x + '</urlset>'))

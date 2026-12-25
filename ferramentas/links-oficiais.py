"""Faz os links internos apontarem para o endereço oficial (canonical) de cada página. O GitHub Pages abre /x e /x.html,
e link para um com canonical no outro divide a página em dois endereços no Google. Rodar da raiz: python -X utf8 ferramentas/links-oficiais.py [--gravar]"""
import re, sys, os, posixpath, subprocess
B = 'https://bluerose-store.com'; can = {}; T = {}
for f in subprocess.check_output(['git', 'ls-files', '-c', '-o', '--exclude-standard', '*.html'], text=True, encoding='utf-8').split('\n'):
    if not f or f.startswith(('demos/', 'anshur/')): continue
    t = open(f, encoding='utf-8', errors='surrogateescape', newline='').read(); T[f] = t
    m = re.search(r'rel="canonical" href="' + re.escape(B) + r'(/[^"]*)"', t)
    if m and 'http-equiv="refresh"' not in t:
        limpo = '/' + re.sub(r'(^|/)index\.html$', r'\1', f); limpo = re.sub(r'\.html$', '', limpo)
        eu = re.sub(r'(^|/)index\.html$', r'\1', '/' + f)
        if re.sub(r'\.html$', '', m[1]) == re.sub(r'\.html$', '', eu): can[limpo.rstrip('/') or '/'] = m[1]
n = 0; arq = 0
for f, t in T.items():
    if re.search(r'name="robots"[^>]*noindex', t): continue  # fora do Google, não precisa
    def troca(m):
        global n
        u = m[2]; cam, resto = re.match(r'([^?#]*)(.*)', u, re.S).groups()
        host = B if cam.startswith(B + '/') else ''; c = cam[len(host):]
        if not c or re.match(r'[a-z]+:|//', c): return m[0]
        a = c if c.startswith('/') else posixpath.normpath(posixpath.join('/' + posixpath.dirname(f), c)) + ('/' if c.endswith('/') else '')
        k = re.sub(r'(^|/)index(\.html)?$', r'\1', a); k = re.sub(r'\.html$', '', k).rstrip('/') or '/'
        if k not in can or can[k] == a: return m[0]
        n += 1; return m[1] + host + can[k] + resto + '"'
    corte = t.find('<body'); corte = 0 if corte < 0 else corte
    novo = t[:corte] + re.sub(r'(<a\b[^>]*?\shref=")([^"]*)"', troca, t[corte:])
    if novo != t:
        arq += 1
        if '--gravar' in sys.argv: open(f, 'w', encoding='utf-8', errors='surrogateescape', newline='').write(novo)
print(n, 'links fora do endereço oficial em', arq, 'páginas')

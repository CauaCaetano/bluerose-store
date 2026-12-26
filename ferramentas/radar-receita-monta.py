# Junta o que radar-receita-baixa.py guardou e grava radar-recuperacao-judicial/receita.json (país) e receita/<uf>.json.
# Uso, na raiz do site: python -X utf8 ferramentas/radar-receita-monta.py <pasta> 2026-12-13
# Só pessoa jurídica: empresário individual e produtor rural pessoa física ficam fora (o nome deles é nome de gente).
import sys, glob, csv, json, re, collections, pathlib, unicodedata
pasta, posicao = sys.argv[1:3]; R = pathlib.Path('radar-recuperacao-judicial')
mun = {a: b for a, b in csv.reader(open(pasta + '/mun/Municipios.csv', encoding='utf-8'), delimiter=';')}
emp = {}
fe, fs = glob.glob(pasta + '/Empresas*.txt'), glob.glob(pasta + '/Estabelecimentos*.txt')
assert len(fe) == len(fs) == 10, (len(fe), len(fs))
for f in fe:
    for l in open(f, encoding='utf-8'):
        b, rz, nat, porte = l.rstrip('\n').split('\t'); emp[b] = (rz.strip(), nat)
SIT = {'RECUPERACAO JUDICIAL': 0, 'FALIDO': 1}
def setor(c):
    d = int(c[:2] or 0)
    for a, z, s in ((1, 3, 'agronegocio'), (10, 33, 'industria'), (41, 43, 'construcao'), (45, 47, 'varejo'), (49, 53, 'transporte'), (55, 56, 'alimentacao'), (86, 88, 'saude')):
        if a <= d <= z: return s
    return ''
MIN = {'De', 'Da', 'Do', 'Das', 'Dos', 'E'}
# a Receita escreve a cidade sem acento: o nome certo vem da lista do IBGE
# (curl --compressed "https://servicodados.ibge.gov.br/api/v1/localidades/municipios?view=nivelado" -o <pasta>/ibge.json)
def limpo(t): return re.sub(r'[^A-Z ]', ' ', unicodedata.normalize('NFD', t.upper()).encode('ascii', 'ignore').decode().replace("'", ' ').replace('-', ' '))
IBGE = {(m['UF-sigla'], limpo(m['municipio-nome'])): m['municipio-nome'] for m in json.load(open(pasta + '/ibge.json', encoding='utf-8'))}
TROCA = {'SANTANA DO LIVRAMENTO': 'SANT ANA DO LIVRAMENTO', 'PARATI': 'PARATY', 'BRASOPOLIS': 'BRAZOPOLIS', 'BALNEARIO DE PICARRAS': 'BALNEARIO PICARRAS', 'FORTALEZA DO TABOCAO': 'TABOCAO'}
def cidade(c, uf): return IBGE.get((uf, TROCA.get(limpo(mun.get(c, '')), limpo(mun.get(c, ''))))) or titulo(c)
def titulo(c): return ' '.join(p.lower() if i and p in MIN else p for i, p in enumerate(mun.get(c, '').title().split()))
por, fora = {}, collections.Counter()
for f in fs:
    for l in open(f, encoding='utf-8'):
        cnpj, mf, cad, dcad, ini, cnae, uf, m, sit, d = l.rstrip('\n').split('\t')
        if sit not in SIT: continue
        b = cnpj[:8]; rz, nat = emp.get(b, ('', ''))
        if cad == '08': fora['baixada'] += 1; continue
        if not rz: fora['sem nome'] += 1; continue
        if not nat.startswith('2') or nat == '2135': 
            if nat not in ('3999', '3069'): fora['natureza ' + nat] += 1; continue
        if uf == 'EX' or not re.fullmatch(r'\d{8}', d): fora['uf ou data'] += 1; continue
        r = [cnpj, rz, SIT[sit], f'{d[:4]}-{d[4:6]}-{d[6:]}', uf, cidade(m, uf), setor(cnae)]
        if b not in por or mf == '1': por[b] = r
l = sorted(por.values(), key=lambda r: (r[3], r[0]), reverse=True)
print(len(l), collections.Counter(r[2] for r in l), dict(fora))
def grava(p, e): p.write_text('{"posicao":"%s","e":[\n' % posicao + ',\n'.join(json.dumps(r, ensure_ascii=False, separators=(',', ':')) for r in e) + '\n]}\n', encoding='utf-8', newline='\n')
grava(R / 'receita.json', l); (R / 'receita').mkdir(exist_ok=True)
for uf in sorted({r[4] for r in l}): grava(R / 'receita' / (uf.lower() + '.json'), [r for r in l if r[4] == uf])
c = collections.Counter((r[4], r[2]) for r in l)
for uf in sorted({r[4] for r in l}, key=lambda u: -c[u, 0]): print(uf, c[uf, 0], c[uf, 1])
print('por mês 2026', sorted(collections.Counter((r[3][:7], r[2]) for r in l if r[3] >= '2026').items()))
print('cidades fora da lista do IBGE', collections.Counter((r[4], r[5]) for r in l if (r[4], limpo(r[5])) not in IBGE).most_common(15))
print('por setor', collections.Counter((r[6], r[2]) for r in l))

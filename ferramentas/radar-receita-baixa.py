# Lê os dados abertos do CNPJ (Receita Federal) em fluxo, sem gravar os zips (5 GB), e guarda só as empresas
# com situação especial. Um arquivo por vez, para dar para rodar em paralelo.
# Uso: python radar-receita-baixa.py 2026-12 Estabelecimentos1.zip <pasta>   (primeiro os 10 Estabelecimentos)
#      python radar-receita-baixa.py 2026-12 Empresas1.zip <pasta>          (depois os 10 Empresas)
import sys, urllib.request, base64, zlib, struct, time, csv, io, glob
mes, nome, pasta = sys.argv[1:4]
U = f'https://arquivos.receitafederal.gov.br/public.php/webdav/{mes}/{nome}'  # pasta pública da Receita
A = 'Basic ' + base64.b64encode(b'YggdBLfdninEJX9:').decode()  # código da pasta pública, não é senha
def fluxo():
    pos = falhas = 0; tam = None
    while tam is None or pos < tam:
        try:
            r = urllib.request.urlopen(urllib.request.Request(U, headers={'Authorization': A, 'Range': f'bytes={pos}-'}), timeout=60)
            if tam is None: tam = int(r.headers['Content-Range'].split('/')[1])
            while b := r.read(1 << 20):
                pos += len(b); falhas = 0; yield b
            if pos < tam: raise IOError('cortou')
        except Exception:
            falhas += 1
            if falhas > 12: raise
            time.sleep(5)
est = nome.startswith('Est'); quer = set()
if not est:
    for f in glob.glob(pasta + '/Estabelecimentos*.txt'): quer |= {l[:8] for l in open(f, 'rb')}
    assert len(quer) > 1000, 'rode os Estabelecimentos antes'
def linha(l): return next(csv.reader(io.StringIO(l.decode('latin-1')), delimiter=';'))
def trata(ls, out):
    n = 0
    for l in ls:
        if est:
            if l.rstrip(b'\r').endswith(b'"";""') or b';' not in l: continue
            c = linha(l)
            if len(c) < 30 or not c[28].strip(): continue
            o = [c[0] + c[1] + c[2], c[3], c[5], c[6], c[10], c[11], c[19], c[20], c[28], c[29]]
        else:
            if l[1:9] not in quer: continue
            c = linha(l); o = [c[0], c[1], c[2], c[5]]
        out.write(('\t'.join(o) + '\n').encode()); n += 1
    return n
g = fluxo(); buf = next(g); assert buf[:4] == b'PK\x03\x04'
n, m = struct.unpack('<HH', buf[26:30]); buf = buf[30 + n + m:]
d = zlib.decompressobj(-15); resto = b''; tot = ach = 0
with open(f'{pasta}/{nome[:-4]}.txt', 'wb') as out:
    while True:
        x = d.decompress(buf)
        if x:
            ls = (resto + x).split(b'\n'); resto = ls.pop(); tot += len(ls); ach += trata(ls, out)
        if d.eof: break
        buf = next(g)
    if resto: ach += trata([resto], out)
print(nome, 'linhas', tot, 'achadas', ach, flush=True)

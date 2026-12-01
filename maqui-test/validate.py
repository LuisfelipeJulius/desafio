"""Validador determinista de Maqui (prueba): no usa IA."""
import re, sys, os
from html.parser import HTMLParser
from urllib.parse import urlparse, parse_qs
H=open('index.html',encoding='utf-8').read()
errs=[];warn=[]
class P(HTMLParser):
    imgs=[];links=[]
    def handle_starttag(s,t,a):
        a=dict(a)
        if t=='img': s.imgs.append(a)
        if t=='a': s.links.append(a.get('href',''))
p=P();p.feed(H)
MAX_TOTAL=1_000_000; total=0
for i in p.imgs:
    src=i.get('src','')
    if not os.path.exists(src): errs.append(f'imagen no existe: {src}'); continue
    sz=os.path.getsize(src); total+=sz
    if 'alt' not in i: errs.append(f'sin alt: {src}')
    if sz>250_000: errs.append(f'pesa {sz//1024} KB (>250): {src}')
if total>MAX_TOTAL: errs.append(f'peso total de imágenes {total//1024} KB')
need={'utm_source','utm_medium','utm_campaign','utm_content'}
seen=set()
for l in p.links:
    u=urlparse(l)
    if u.netloc.endswith('mizooco.com'):
        q=parse_qs(u.query)
        if not need<=q.keys(): errs.append(f'UTM incompleta: {l}')
        c=q.get('utm_content',[''])[0]
        if c in seen: errs.append(f'utm_content repetido: {c}')
        seen.add(c)
    elif u.netloc: warn.append(f'enlace externo a confirmar: {l}')
if 'placeholder' in ' '.join(i.get('src','') for i in p.imgs): warn.append('GIF es placeholder (falta versión liviana)')
if not re.search(r'<title>.+</title>',H): errs.append('sin asunto')
if 'display:none' not in H: errs.append('sin preheader')
print(f'imágenes: {len(p.imgs)}  peso total: {total//1024} KB  enlaces: {len(p.links)}')
for e in errs: print('ERROR ',e)
for w in warn: print('AVISO ',w)
sys.exit(1 if errs else 0)

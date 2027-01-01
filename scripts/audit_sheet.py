"""Temporary audit: Drive results sheets against the Season Tracker Log. Read-only unless --fix."""
import os,sys,re,json,gzip,csv,io,collections
src=open('scripts/tracker_sync.py').read();sys.argv=[sys.argv[0]]+sys.argv[1:]
exec(src[:src.index('# ---------------- NFL ----------------')].replace('SHADOW = ','SHADOW = True or '))
base=f'https://sheets.googleapis.com/v4/spreadsheets/{TRACKER}'
V=[];st=1
while True:
    r=S.get(f'{base}/values/Log!A{st}:W{st+1999}')
    if r.status_code==400:break
    r.raise_for_status();b=r.json().get('values',[])
    if len(b)==0:break
    V+=b+[[]]*(2000-len(b)) if False else b
    if len(b)<2000:break
    st+=2000
print('Log rows',len(V),'header',V[0][:4]);L={}
dup=[];odd=[]
for i,r in enumerate(V):
    if not r or r[0]=='Key':continue
    if r[0] in L:dup.append(r[0])
    if not re.match(r'^[A-Z]+\|',r[0]) or (len(r)>22 and r[22]):odd.append((i+1,r[:3]))
    L[r[0]]=(i+1,r+['']*(22-len(r)))
print('dup',dup[:5],len(dup),'odd',odd[:5],len(odd),collections.Counter(k.split('|')[0] for k in L))
r=S.get(f'{base}?fields=sheets.properties(title,gridProperties)').json();print(r)
U={}
for z in r['sheets']:
    n=z['properties']['title']
    if n!='Log':U[n]=S.get(f'{base}/values/{n}!A1:Z200?valueRenderOption=UNFORMATTED_VALUE').json().get('values')
T=S.get(f'{base}/values/Log!H1:I{len(V)}?valueRenderOption=UNFORMATTED_VALUE').json().get('values');print('text numbers in H/I',sum(isinstance(x,str) and x not in('','Model %','Vegas %') for q in T for x in q))
json.dump({'log':V,'tabs':U},gzip.open('audit/log4.json.gz','wt'))

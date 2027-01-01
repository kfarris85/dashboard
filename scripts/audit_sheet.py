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
A='1970-01-01T00:00:00Z'
def cmp(name,fs,key,cols):
    n=0;bad=[];miss=[]
    for f in fs:
        R=sheet(f['id']) if f['mimeType'].endswith('spreadsheet') else csvfile(f['id'])
        for r in R:
            k=key(f,r)
            if not k:continue
            n+=1
            if k not in L:miss.append((k,f['name']));continue
            g=L[k][1]
            for c,i in cols.items():
                a,b=str(r.get(c) or '').strip(),str(g[i]).strip()
                if a!=b and not(num(a) is not None and num(b) is not None and abs(num(a)-num(b))<.11):bad.append((k,c,a,b))
    print(name,'files',len(fs),'rows',n,'not in Log',len(miss),miss[:10],'cells differ',len(bad),collections.Counter(x[1] for x in bad),bad[:8])
C={'Pick':6,'Result':11,'Final':10}
fs=[f for f in ls('1Y8OVacj2Le5uI5PbAOWrpRFp-BiEF5-V',A) if re.match(r'^2026-27 NBA Results \(',f['name']) and f['mimeType'].endswith('spreadsheet')]
cmp('NBA',fs,lambda f,r:'NBA|'+r['Game ID'] if r.get('Game ID') and r.get('Result') else None,C)
fs=[f for f in ls('1P8oaadd8DTQcavJ_zEtN8biHso4bDMVZ',A) if re.match(r'^2026-27 CBB Results \(',f['name']) and f['mimeType'].endswith('spreadsheet')]
cmp('NCAAB',fs,lambda f,r:'NCAAB|'+r['Game ID'] if r.get('Game ID') and r.get('Result') else None,dict(C,**{'Spread Pick':12,'Win %':7}))
allc=ls(F['clv'],A)
for lg,rx in(('NCAAB',r'NCAAB CLV Results \('),('NBA',r'NBA CLV Results \('),('NFL',r'NFL CLV Results \(.* Wed\)'),('NCAA',r'NCAAF CLV Results \(\d{4}-\d{2}-\d{2}\)')):
    fs=[f for f in allc if re.match(rx,f['name'])];cmp('CLV '+lg,fs,lambda f,r,lg=lg:lg+'|'+r['game_key'] if r.get('clv_pts') else None,{'clv_pts':19,'beat_close':20})
fs=[f for f in ls(F['cfb_picks'],A) if re.match(r'^2026 CFB Week \d+ Results data\.csv$',f['name'])]
cmp('NCAA',fs,lambda f,r:f"NCAA|{r['game_date']}_{r['away']}_{r['home']}" if r.get('result') else None,{'pick':6,'result':11,'ats':13,'final':10})
# rows needing correction
O=[]
for f in allc:
    if re.match(r'NCAAB CLV Results \(2026-11-2[34]',f['name']):O+=csvfile(f['id'])
bad={r['game_key']:r for r in O if r['game_key'] in '401928859 401917676 401924267 401929035 401921666 401921707 401911458 401921030 401920414 401911535 401911253 401909763 401929445 401911457 401917543'.split()}
for r in bad.values():print('CLVROW',r['game_key'],r['side'],r['side_spread_at_pick'],r['side_spread_close'],r['clv_pts'],r['beat_close'],r['model_edge'],r['side_result'],r['close_source'],r['captured_at_ct'])
r=S.get(f'{base}/values/Summary!A1:N40').json().get('values',[])
for x in r:print('SUM',x)
print('tabs',[x['properties']['title'] for x in S.get(base,params={'fields':'sheets.properties'}).json()['sheets']])
os.makedirs('audit',exist_ok=True);gzip.open('audit/log.json.gz','wt').write(json.dumps(V))

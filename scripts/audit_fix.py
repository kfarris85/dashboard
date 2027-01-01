"""One-time Season Tracker corrections, Jan 1 2027. Dry run unless --fix."""
import os,sys,re,json
FIX='--fix' in sys.argv;sys.path.insert(0,'scripts');import logcells
src=open('scripts/tracker_sync.py').read();exec(src[:src.index('# ---------------- NFL ----------------')].replace('SHADOW = ','SHADOW = True or '))
ps=open('scripts/publish_data.py').read()
exec(re.search(r'^FINAL_RE = .*$',ps,re.M)[0]);exec(re.search(r'^SIDE_RE = .*$',ps,re.M)[0]);exec(ps[ps.index('def regrade(r):'):ps.index('\n\n\n',ps.index('def regrade(r):'))])
base=f'https://sheets.googleapis.com/v4/spreadsheets/{TRACKER}'
def read(mode):
    r=S.get(f'{base}/values/Log!A1:W',params={'valueRenderOption':mode});r.raise_for_status();return r.json()['values']
V=read('UNFORMATTED_VALUE');Fm=read('FORMATTED_VALUE');assert len(V)==len(Fm) and V[0][0]=='Key'
at={r[0]:i for i,r in enumerate(V) if r};U=[];plan=[]
val=lambda k,c:str((Fm[at[k]]+['']*23)[ord(c)-65]).strip()
def put(k,c,old,new):
    cur=val(k,c);ok=(cur==str(old)) or (num(cur) is not None and num(old) is not None and abs(num(cur)-num(old))<.011)
    if not ok:print('SKIP (unexpected value)',k,c,'found',repr(cur),'expected',old);return
    U.append({'range':f'Log!{c}{at[k]+1}','values':[[new]]});plan.append((k,c,cur,new));Fm[at[k]]=(Fm[at[k]]+['']*23)[:23];Fm[at[k]][ord(c)-65]=str(new)
# finals ESPN corrected later (and one written with the two teams' scores swapped)
p='NCAAB|'
for k,o,n,ao,an in(('401920849','PRIN 76–STMN 77','PRIN 77–STMN 76','153','153'),('401919213','YSU 69–RMU 59','YSU 69–RMU 57','128','126'),('401926075','SOU 85–ORE 100','SOU 84–ORE 100','185','184'),('401928401','CHCC 56–UAPB 109','CHCC 54–UAPB 109','165','163')):
    put(p+k,'K',o,n);ao==an or put(p+k,'Q',ao,an)
put(p+'401920849','L','✓','✗')
# closing lines saved with the sign flipped (neutral courts, Nov 23-28)
for k,o,n in(('401928859',15,0),('401917676',16,1),('401924267',11,0),('401929035',-4,-1),('401921666',3,0),('401921707',-18,1),('401911458',3,0),('401921030',-4,1),('401920414',-20,1),('401911535',-4,-1),('401911253',3,0),('401909763',9,0),('401929445',13,0),('401911457',15,0),('401917543',7,0),('401920849',-5,0)):
    put(p+k,'T',o,n);b='✓' if n>0 else '=' if n==0 else '✗';ob='✓' if o>0 else '✗';ob==b or put(p+k,'U',ob,b)
# Week 15 NFL: Vegas %, totals and leans from the saved Wednesday sheet
for r in sheet('1XJtCRj5nNS4NOX9dFsEE1WMgs4lUGpqx_YtboyrYXrY'):
    a,h=(NICK[r[x].replace('*','').strip()] for x in('Away','Home'));k=f'NFL|2026_15_{a}_{h}'
    for c,x in(('I','Vegas Win % (pick)'),('O','Formula Total'),('P','Market Total')):put(k,c,'',num(r[x]))
    if r['Total Lean'] in('Over','Under'):put(k,'R','',r['Total Lean'])
    if val(k,'S')=='' and r['Total Lean'] in('Over','Under'):put(k,'S','',ou(r['Total Lean'],r['Market Total'],val(k,'Q')))
put('NCAA|2026-11-07_Louisville_Georgia Tech','Q','','61')
# grades that disagree with the final score (ATS and over/under; the site already corrects these on the fly)
for k,i in at.items():
    if k=='Key':continue
    g=lambda c:val(k,c);r=dict(key=k,final=g('K'),away=g('E'),home=g('F'),pick=g('G'),result=g('L'),spreadPick=g('M'),ats=g('N'),lean=g('R'),mTotal=num(g('P')),ou=g('S'))
    for c,a,b in regrade(r):put(k,'N' if c=='ats' else 'S',a,b)
# the one graded game that never got a row
k=p+'401911252';new=None
if k not in at:
    r=next(x for x in sheet('1-iCkHlcAtFa5lu6LL3IeMxMfxMTQxgvBtxbO5_CqIdY') if x['Game ID']=='401911252')
    c=next(x for f in ls(F['clv'],'1970-01-01T00:00:00Z') if f['name'].startswith('NCAAB CLV Results (2026-11-20') for x in csvfile(f['id']) if x['game_key']=='401911252')
    new=[k,'NCAAB','2026-27',r['Date'],r['Away'],r['Home'],r['Pick'],fmt(r['Win %']),fmt(r['Vegas %']),r['Best Pick'],r['Final'],r['Result'],r['Spread Pick'],r['ATS'],fmt(r['Model Total']),fmt(r['Market Total']),fmt(r['Actual Total']),r['Total Lean'],r['O/U Result'],fmt(c['clv_pts']),c['beat_close'],'2026-27 CBB Results (Nov 20)']
    print('NEW ROW',new)
for x in plan:print('CHANGE',*x)
text=[(i,j) for i,r in enumerate(V) for j in logcells.NUM if i and j<len(r) and isinstance(r[j],str) and isinstance(logcells.cell(j,r[j]),(int,float))]
left=[(V[i][0],j,V[i][j]) for i in range(1,len(V)) for j in logcells.NUM if j<len(V[i]) and isinstance(V[i][j],str) and V[i][j].strip() and isinstance(logcells.cell(j,V[i][j]),str)]
print('planned',len(plan),'| numbers stored as text',len(text),'| not a number',left[:6],len(left))
done={(u['range']) for u in U}
T=[{'range':f'Log!{chr(65+j)}{i+1}','values':[[logcells.cell(j,V[i][j])]]} for i,j in text if f'Log!{chr(65+j)}{i+1}' not in done]
if FIX:
    Z=logcells.data(U)+T
    for s in range(0,len(Z),4000):S.post(f'{base}/values:batchUpdate',json={'valueInputOption':'RAW','data':Z[s:s+4000]}).raise_for_status()
    if new:
        n=len(V)+1;m=next(x['properties'] for x in S.get(base,params={'fields':'sheets.properties'}).json()['sheets'] if x['properties']['title']=='Log')
        if n>m['gridProperties']['rowCount']:S.post(f'{base}:batchUpdate',json={'requests':[{'appendDimension':{'sheetId':m['sheetId'],'dimension':'ROWS','length':5}}]}).raise_for_status()
        assert not S.get(f'{base}/values/Log!A{n}:V{n}').json().get('values')
        S.put(f'{base}/values/Log!A{n}:V{n}',params={'valueInputOption':'RAW'},json={'values':logcells.rows([new])}).raise_for_status()
    SM=S.get(f'{base}/values/Summary!A4:A12').json()['values'];names=[x[0] if x else '' for x in SM]
    if names[:6]==['League','NFL','NCAA','NBA','MLB','All']:      # add college hoops and NHL under NBA, copying NBA's row
        q=[{'insertDimension':{'range':{'sheetId':1,'dimension':'ROWS','startIndex':7,'endIndex':9},'inheritFromBefore':True}},
           {'copyPaste':{'source':{'sheetId':1,'startRowIndex':6,'endRowIndex':7,'startColumnIndex':0,'endColumnIndex':12},'destination':{'sheetId':1,'startRowIndex':7,'endRowIndex':9,'startColumnIndex':0,'endColumnIndex':12}}}]
        S.post(f'{base}:batchUpdate',json={'requests':q}).raise_for_status()
        S.post(f'{base}/values:batchUpdate',json={'valueInputOption':'RAW','data':[{'range':'Summary!A8:A9','values':[['NCAAB'],['NHL']]}]}).raise_for_status()
        S.post(f'{base}/values:batchUpdate',json={'valueInputOption':'USER_ENTERED','data':[{'range':'Summary!B2','values':[['=IFERROR(TEXT(MAX(ARRAYFORMULA(DATEVALUE(FILTER(Log!D2:D,Log!D2:D<>"")))),"ddd mmm d, yyyy"),"—")']]}]}).raise_for_status()
    else:print('Summary layout unexpected',names)
    for x in S.get(f'{base}/values/Summary!A1:L60').json()['values']:
        if x:print('SUM',x)
    W=read('UNFORMATTED_VALUE');print('AFTER rows',len(W),'text numbers',sum(isinstance(r[j],str) and isinstance(logcells.cell(j,r[j]),(int,float)) for r in W[1:] for j in logcells.NUM if j<len(r)))

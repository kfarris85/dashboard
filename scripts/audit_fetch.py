"""Temporary audit: official scores for every game date, from ESPN. Writes audit/espn.json.gz on the audit branch only."""
import json,gzip,urllib.request,datetime as dt,concurrent.futures as cf,os,time
B='https://site.api.espn.com/apis/site/v2/sports/'
def get(u):
    for i in range(4):
        try:
            with urllib.request.urlopen(urllib.request.Request(u,headers={'User-Agent':'Mozilla/5.0 (audit)'}),timeout=60) as r:return json.load(r)
        except Exception as e:
            err=str(e);time.sleep(3*(i+1))
    print('FAIL',u,err);return None
J=[]
def days(a,b):
    a=dt.date.fromisoformat(a);b=dt.date.fromisoformat(b)
    while a<=b:yield a.strftime('%Y%m%d');a+=dt.timedelta(1)
for d in days('2026-10-20','2027-01-08'):J.append(('nba',f'basketball/nba/scoreboard?dates={d}'))
for d in days('2026-10-06','2027-01-08'):J.append(('nhl',f'hockey/nhl/scoreboard?dates={d}'))
for d in days('2026-11-02','2027-01-08'):J.append(('cbb',f'basketball/mens-college-basketball/scoreboard?groups=50&limit=500&dates={d}'))
for d in days('2026-08-22','2027-01-25'):
    for g in (80,81):J.append(('cfb',f'football/college-football/scoreboard?groups={g}&limit=400&dates={d}'))
for w in range(1,19):J.append(('nfl',f'football/nfl/scoreboard?seasontype=2&week={w}&dates=2026'))
for d in days('2026-08-14','2027-01-31'):J.append(('epl',f'soccer/eng.1/scoreboard?dates={d}'))
for d in days('2026-10-01','2026-12-20'):J.append(('mls',f'soccer/usa.1/scoreboard?dates={d}'))
for d in days('2026-10-01','2026-11-05'):J.append(('mlb',f'baseball/mlb/scoreboard?dates={d}'))
for d in days('2026-10-01','2027-01-31'):J.append(('ufc',f'mma/ufc/scoreboard?dates={d}'))
O={}
def one(j):
    lg,u=j;r=get(B+u);out=[]
    for e in (r or {}).get('events',[]):
        for c in e.get('competitions',[]):
            k=c.get('competitors',[]);t=(c.get('status') or e.get('status') or {}).get('type',{})
            X={}
            for x in k:
                T=x.get('team') or x.get('athlete') or {}
                X[x.get('homeAway') or str(x.get('order'))]=dict(id=x.get('id'),ab=T.get('abbreviation'),nm=T.get('displayName'),loc=T.get('location'),sc=x.get('score'),w=x.get('winner'),rec=((x.get('records') or [{}])[0] or {}).get('summary'),rk=(x.get('curatedRank') or {}).get('current'))
            o=(c.get('odds') or [None])[0] or {}
            out.append((c['id'],dict(lg=lg,d=c.get('date') or e.get('date'),st=t.get('name'),state=t.get('state'),n=c.get('neutralSite'),t=X,odds=o.get('details'),ou=o.get('overUnder'),per=(c.get('status') or {}).get('period'),name=e.get('name'))))
    return r is not None,j,out
with cf.ThreadPoolExecutor(12) as p:
    for ok,j,out in p.map(one,J):
        for i,x in out:O[j[0]+':'+i]=x
import collections;print(collections.Counter(k.split(':')[0] for k in O))
os.makedirs('audit',exist_ok=True);gzip.open('audit/espn.json.gz','wt').write(json.dumps(O))

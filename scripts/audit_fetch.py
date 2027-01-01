import json,gzip,urllib.request,os,concurrent.futures as cf
B='https://site.api.espn.com/apis/site/v2/sports/'
def get(u):
    try:
        with urllib.request.urlopen(urllib.request.Request(u,headers={'User-Agent':'Mozilla/5.0 (audit)'}),timeout=60) as r:return r.status,r.read()
    except urllib.error.HTTPError as e:return e.code,b''
    except Exception as e:return str(e),b''
for p in ('hockey/nhl','basketball/nba','basketball/mens-college-basketball','football/nfl','football/college-football','baseball/mlb','soccer/eng.1','soccer/usa.1','golf/pga','mma/ufc'):
    for d in ('20261222-20261228','20261222-20261223'):
        s,b=get(f'{B}{p}/scoreboard?dates={d}&limit=500');print('RANGE',p,d,s,len(json.loads(b).get('events',[])) if s==200 else b[:80])
O={}
U=[('wr',f'https://kfarris85.github.io/war-room/data/{f}.json') for f in ('cards','nfl','nba','cbb','cfb','nhl','epl','mls','mlb','slate','coaches','results_nhl')]
U+=[('sb',f'https://kfarris85.github.io/streak-board/data/{f}.json') for f in ('dk','kalshi','streaks','top_props','tp','track')]
U+=[('gc',f'https://kfarris85.github.io/dashboard/data/{f}') for f in ('picks.json','history.json','lines.json','kalshi.json','bets.json','nba/record.json','nfl/picks/2026_wk17_wed.csv','cfb/picks/2026_wk19_upd.csv','model_eval.json')]+[('gc','https://kfarris85.github.io/dashboard/index.html'),('wr','https://kfarris85.github.io/war-room/index.html'),('sb','https://kfarris85.github.io/streak-board/index.html')]
for s,u in U:
    c,b=get(u);print('LIVE',u.split('.io/')[1],c,len(b));O[u.split('.io/')[1]]=b.decode('utf8','replace')
# closes for NHL etc: injuries + standings
for k,u in dict(inj_nfl='football/nfl/injuries',inj_nba='basketball/nba/injuries',inj_nhl='hockey/nhl/injuries').items():
    c,b=get(B+u);O[k]=b.decode();print(k,c,len(b))
for k,u in dict(st_nfl='https://site.api.espn.com/apis/v2/sports/football/nfl/standings?season=2026',st_nba='https://site.api.espn.com/apis/v2/sports/basketball/nba/standings?season=2027',st_nhl='https://site.api.espn.com/apis/v2/sports/hockey/nhl/standings?season=2027',st_epl='https://site.api.espn.com/apis/v2/sports/soccer/eng.1/standings?season=2026').items():
    c,b=get(u);O[k]=b.decode();print(k,c,len(b))
os.makedirs('audit',exist_ok=True);gzip.open('audit/live.json.gz','wt').write(json.dumps(O))

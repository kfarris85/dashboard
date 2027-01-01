import json,gzip,urllib.request,datetime as dt,concurrent.futures as cf
S='https://site.api.espn.com/apis/site/v2/sports/';W='https://site.web.api.espn.com/apis/v2/sports/'
def get(u):
    for _ in range(3):
        try:return json.loads(urllib.request.urlopen(urllib.request.Request(u,headers={'User-Agent':'Mozilla/5.0'}),timeout=30).read())
        except Exception as e:x=str(e)
    return {'err':x}
U={}
def days(a,b):
    a=dt.date.fromisoformat(a);b=dt.date.fromisoformat(b)
    while a<=b: yield a.strftime('%Y%m%d'); a+=dt.timedelta(1)
for d in days('2026-08-01','2027-01-10'):
    U['epl:'+d]=S+'soccer/eng.1/scoreboard?limit=100&dates='+d
for d in days('2026-12-15','2027-01-05'): U['mls:'+d]=S+'soccer/usa.1/scoreboard?limit=100&dates='+d
for d in ('20261205','20261212','20270116'): U['ufc:'+d]=S+'mma/ufc/scoreboard?dates='+d
U['pga']=S+'golf/leaderboard?event=401909147'
for d in days('2026-10-20','2027-01-05'):
    for l,p,q in (('nba','basketball/nba',''),('nhl','hockey/nhl',''),('cbb','basketball/mens-college-basketball','&groups=50'),('cfb','football/college-football','&groups=80'),('nfl','football/nfl','')):
        U[f'{l}:{d}']=S+p+'/scoreboard?limit=500'+q+'&dates='+d
for l,p in (('nba','basketball/nba'),('nhl','hockey/nhl'),('nfl','football/nfl'),('epl','soccer/eng.1'),('cbb','basketball/mens-college-basketball')): U['st:'+l]=W+p+'/standings?level=3'
for l,p in (('cbb','basketball/mens-college-basketball'),('cfb','football/college-football')): U['rk:'+l]=S+p+'/rankings'
with cf.ThreadPoolExecutor(8) as ex: O=dict(zip(U,ex.map(get,U.values())))
import csv
for l in('nfl','cfb','nba','cbb','nhl','mlb','epl','mls','slate','cards'): O['war:'+l]=get(f'https://kfarris85.github.io/war-room/data/{l}.json')
for n in('picks','history','lines','season_sim','cfp_bracket','kalshi','injuries','weekly','situations','model_eval','brackets'): O['live:'+n]=get(f'https://kfarris85.github.io/dashboard/data/{n}.json')
for n in('track','streaks','kalshi','dk'): O['sb:'+n]=get(f'https://kfarris85.github.io/streak-board/data/{n}.json')
for l,p in(('nba','basketball/nba'),('nhl','hockey/nhl'),('nfl','football/nfl')): O['inj:'+l]=get(S+p+'/injuries')
json.dump(O,gzip.open('audit/espn4.json.gz','wt'));print(len(O),[k for k in O if 'err' in O[k]])

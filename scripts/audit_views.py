import json,re,os,sys,time,threading,http.server,functools,urllib.request,subprocess
from playwright.sync_api import sync_playwright
os.makedirs('/tmp/site',exist_ok=True)
subprocess.run('cp -r . /tmp/site/dashboard; cd /tmp/site; true',shell=True)
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(s,*a):pass
threading.Thread(target=http.server.ThreadingHTTPServer(('127.0.0.1',8000),functools.partial(H,directory='/tmp/site')).serve_forever,daemon=True).start()
B='https://kfarris85.github.io/';cur=['start'];P=[];T={};os.makedirs('audit/shots',exist_ok=True)
def note(k,m):
    l=f'{k} [{cur[0]}] {m}'
    if l not in P:P.append(l);print('PROBLEM',l,flush=True)
def espn(r):
    for i in range(2):
        try:b,s=urllib.request.urlopen(urllib.request.Request(r.request.url,headers={'User-Agent':'Mozilla/5.0'}),timeout=30).read(),200;break
        except Exception as e:b,s=str(e).encode(),getattr(e,'code',502)
    if s>=400:note('espn',f'{s} {r.request.url[:170]}')
    r.fulfill(status=s,body=b,headers={'access-control-allow-origin':'*','content-type':'application/json'})
import mimetypes
def local(r):
    u=r.request.url.split('?')[0].split('#')[0].replace(B+'dashboard/','') or 'index.html'
    if os.path.isfile(u):r.fulfill(status=200,body=open(u,'rb').read(),headers={'content-type':mimetypes.guess_type(u)[0] or 'text/plain','access-control-allow-origin':'*'})
    else:r.fulfill(status=404,body='')
BAD=re.compile(r'.{0,50}(?:undefined|\bNaN\b|\bnull\b|Invalid Date|Infinity|\[object|�|\$\{).{0,40}')
def snap(pg,name,shot=True):
    t=pg.evaluate("()=>document.body.innerText");T[name]=t
    for m in list(dict.fromkeys(BAD.findall(t)))[:4]:note('text',f'{name}: {m!r}')
    w=pg.evaluate("()=>document.scrollingElement.scrollWidth-innerWidth")
    if w>2:note('wide',f'{name} {w}px')
    if shot:pg.screenshot(path=f"audit/shots/{re.sub('[^a-z0-9]+','_',name.lower())}.jpg",type='jpeg',quality=45,full_page=True)
with sync_playwright() as p:
    b=p.chromium.launch()
    def page():
        pg=b.new_page(viewport={'width':390,'height':860},service_workers='block',timezone_id='America/Chicago')
        pg.on('pageerror',lambda e:note('JS',str(e)[:200]));pg.on('console',lambda m:m.type=='error' and 'status of 404' not in m.text and 'ERR_ABORTED' not in m.text and note('console',m.text[:200]))
        pg.on('response',lambda r:r.status>=400 and r.url.startswith(B) and note('missing',f'{r.status} {r.url[:150]}'))
        pg.route('https://site.api.espn.com/**',espn);pg.route('https://site.web.api.espn.com/**',espn);pg.route('https://sports.core.api.espn.com/**',espn);pg.route('https://ntfy.sh/**',lambda r:r.fulfill(status=200,body='{}'))
        return pg
    pg=page();cur[0]='home';pg.goto(B+'dashboard/');pg.wait_for_timeout(12000);snap(pg,'home')
    def op(l):
        pg.evaluate("()=>{const b=document.querySelector('.brand h1');if(b)b.click()}");pg.wait_for_timeout(600);cur[0]=l
        ok=pg.evaluate("l=>{const b=document.querySelector('[data-l=\"'+l+'\"]');if(b){b.click();return 1}return 0}",l)
        if not ok:print('no view',l)
        pg.wait_for_timeout(8000)
    views=pg.evaluate("()=>[...new Set([...document.querySelectorAll('[data-l]')].map(b=>b.dataset.l))]");print('views',views)
    for l in views:
        try:
            op(l);snap(pg,'v '+l)
            if l=='bracket':
                for i in range(pg.locator('[data-hbk]').count()):
                    pg.locator('[data-hbk]').nth(i).click(timeout=2500);pg.wait_for_timeout(3000);snap(pg,f'bracket {i}')
            if l=='odds':
                for i in range(pg.locator('[data-odlg]').count()):pg.locator('[data-odlg]').nth(i).click(timeout=2500);pg.wait_for_timeout(2000);snap(pg,f'odds {i}')
            if l=='ranks':
                s=pg.locator('[data-prlg]')
                for i in range(s.count()):s.nth(i).click(timeout=2500);pg.wait_for_timeout(2000);snap(pg,f'ranks {i}')
            if l=='hist':
                pg.evaluate("()=>document.querySelectorAll('details').forEach(d=>d.open=true)");pg.wait_for_timeout(2500);snap(pg,'hist open')
            g=pg.locator('button.nr-main, button.wc-main')
            for i in range(min(g.count(),3)):
                g=pg.locator('button.nr-main, button.wc-main')
                try:g.nth(i).click(timeout=2500);pg.wait_for_timeout(2500)
                except Exception:continue
                n=pg.locator('[data-dtab]').count();snap(pg,f'{l} game {i}',i==0)
                for k in range(min(n,9)):
                    try:pg.locator('[data-dtab]').nth(k).click(timeout=2000);pg.wait_for_timeout(1500);snap(pg,f'{l} game {i} tab {k}',False)
                    except Exception:pass
        except Exception as e:note('fail',f'{l}: {str(e)[:150]}')
    pg.close()
    pg=page()
    for h in ('','#board','#value','#picks','#slate','#tools','#track'):
        cur[0]='streak '+h;pg.goto(B+'streak-board/?t=1'+h);pg.reload();pg.wait_for_timeout(9000);snap(pg,'streak '+(h or 'home'))
    pg.close();pg=page();cur[0]='war';pg.goto('https://kfarris85.github.io/war-room/');pg.wait_for_timeout(9000);snap(pg,'war home')
    SL=json.loads(urllib.request.urlopen('https://kfarris85.github.io/war-room/data/slate.json',timeout=30).read());G=SL.get('games') if isinstance(SL,dict) else SL;print('slate',type(SL).__name__,len(G),str(G[0] if isinstance(G,list) else list(G.items())[:1])[:500])
    for l in('nfl','cfb','nba','cbb','nhl','mlb','epl','mls'):
        cur[0]='war '+l;pg.evaluate("h=>{location.hash=h}",'#'+l);pg.wait_for_timeout(3000);snap(pg,'war '+l)
    b.close()
json.dump(T,open('audit/views.json','w'),ensure_ascii=False);print(len(T),'views',len(P),'problems')

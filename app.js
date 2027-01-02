(function(){
'use strict';
const PROXY=location.hostname==='localhost'||location.hostname==='127.0.0.1';
/* Dec 16 2026 (the owner): odds-off switch. When on, every line, Kalshi price, model pick, cover % and edge is hidden
   site-wide and the betting pages leave the menu. Stats, scores, win probability stay. */
const NOODDS=(()=>{ try{ return localStorage.getItem('mgc_noodds')==='1'; }catch(e){ return false; } })();
const ODDS_PAGES=['stars','lines','hist','props'];
/* BUILD is declared in index.html's <head> (Dec 15 2026 split), so the update check can still read it from the page. */
/* Phones keep an old copy of this page for a while: check for a newer build and offer a one-tap update */
async function checkBuild(auto){
  try{ const r=await fetch(location.pathname,{cache:'no-cache'}); /* revalidates: unchanged page = tiny 304 reply */ if(!r.ok) return false;
    const m=/const BUILD='([^']+)'/.exec(await r.text()); if(!m||m[1]===BUILD) return false;
    // reopened after a while away: just load the new version (it opens on Home) instead of asking
    if(auto){ location.replace(location.pathname+'?v='+Date.now()+location.hash); return true; }
    if(document.getElementById('upbar')) return false;
    const b=document.createElement('button'); b.id='upbar'; b.type='button'; b.textContent='New version of the dashboard is ready — tap to update';
    b.style.cssText='position:fixed;left:0;right:0;top:0;z-index:90;border:0;box-shadow:0 4px 16px rgba(0,0,0,.35);padding:calc(14px + env(safe-area-inset-top,0px)) max(16px,env(safe-area-inset-left,0px)) 14px;background:var(--accent);color:var(--panel);font:700 15px/1.2 var(--f-body);cursor:pointer';
    b.onclick=()=>location.replace(location.pathname+'?v='+Date.now()+location.hash); document.body.appendChild(b);
  }catch(e){}
}
setTimeout(checkBuild,4000);
// Dec 4 2026: phones don't reload a page you come back to, they un-pause it on whatever you last
// viewed. Treat coming back after 30+ minutes (or on a new day) like a first open: newest version, Home.
let hiddenAt=null;
async function reopenCheck(){
  if(document.hidden){ hiddenAt=Date.now(); return; }
  if(hiddenAt==null) return; const away=Date.now()-hiddenAt, newDay=new Date(hiddenAt).toDateString()!==new Date().toDateString(); hiddenAt=null;
  if(away<30*60000&&!newDay) return;
  if(await checkBuild(true)) return;
  if(S.league!=='home') goHome(); else { S.home.t=0; loadHome(true); }
}
document.addEventListener('visibilitychange',reopenCheck);
window.addEventListener('pagehide',()=>{ hiddenAt=Date.now(); });
window.addEventListener('pageshow',e=>{ if(e.persisted) reopenCheck(); }); // restored from the back/forward cache
function goHome(){ setMenu(false); S.league='home'; S.token++; clearTimeout(S.timer); S.events=[]; S.evTok=-1; S.open.clear(); render(); openView(); window.scrollTo(0,0); }
setInterval(()=>{ if(document.hidden) return; const t=typeof ageTxt==='function'?ageTxt():''; const st=S.last&&Date.now()-S.last>45000; document.querySelectorAll('[data-age]').forEach(e=>{ e.textContent=t; e.classList.toggle('stale',!!st); }); },1000); setInterval(()=>{ if(!document.hidden) checkBuild(); },300000);
document.addEventListener('visibilitychange',()=>{ if(!document.hidden){ checkBuild(); if(typeof LEAGUES!=='undefined'&&LEAGUES[S.league]&&S.events&&S.events.some(g=>g.state!=='post')&&Date.now()-(S.last||0)>8000) loadBoard(); } });
const API=PROXY?'/api/espn/':'https://site.api.espn.com/apis/site/v2/sports/';
const GEO=PROXY?'/api/geo?':'https://geocoding-api.open-meteo.com/v1/search?';
const WX=PROXY?'/api/wx?':'https://api.open-meteo.com/v1/forecast?';
const WEBAPI=PROXY?'/api/espnweb/':'https://site.web.api.espn.com/apis/';
const isBB=l=>l==='mlb'||l==='cbase';   // baseball rules: innings, runs, pitchers
const LG_BY_ID={'28':'nfl','23':'cfb','46':'nba','41':'cbb','10':'mlb','14':'cbase'};
const ESPNV2=PROXY?'/api/espnv2/':'https://site.api.espn.com/apis/v2/sports/';
const LEAGUES={
  nfl:{label:'NFL',path:'football/nfl',web:'nfl',nav:'week',wx:true,stats:['totalYards','netPassingYards','rushingYards','firstDowns','thirdDownEff','turnovers','totalPenaltiesYards','possessionTime']},
  cfb:{label:'College FB',path:'football/college-football',web:'college-football',nav:'week',wx:true,params:{groups:'80',limit:'400'},stats:['totalYards','netPassingYards','rushingYards','firstDowns','thirdDownEff','turnovers','totalPenaltiesYards','possessionTime']},
  nba:{label:'NBA',path:'basketball/nba',web:'nba',nav:'day',wx:false,stats:['fieldGoalsMade-fieldGoalsAttempted','fieldGoalPct','threePointFieldGoalsMade-threePointFieldGoalsAttempted','threePointFieldGoalPct','totalRebounds','assists','turnovers','steals','blocks']},
  cbb:{label:'College BB',path:'basketball/mens-college-basketball',web:'mens-college-basketball',nav:'day',wx:false,params:{groups:'50',limit:'400'},stats:['fieldGoalsMade-fieldGoalsAttempted','fieldGoalPct','threePointFieldGoalsMade-threePointFieldGoalsAttempted','threePointFieldGoalPct','totalRebounds','assists','turnovers','steals','blocks']},
  mlb:{label:'MLB',path:'baseball/mlb',web:'mlb',nav:'day',wx:true,stats:['hits','runs','errors','homeRuns','strikeouts','walks']},
  cbase:{label:'College Baseball',path:'baseball/college-baseball',web:'college-baseball',nav:'day',wx:false,reg:9,params:{limit:'400'},stats:['hits','runs','errors','homeRuns','strikeouts','walks']},   // Dec 24 2026: model in scripts/cbase_daily.py; ESPN has no venues or betting lines for it
  // Dec 5 2026: scores-only tabs (no model yet). Everything comes straight from ESPN in the browser.
  nhl:{label:'NHL',path:'hockey/nhl',web:'nhl',nav:'day',wx:false,reg:3,stats:['shotsTotal','powerPlayGoals','powerPlayOpportunities','powerPlayPct','faceoffPercent','hits','blockedShots','takeaways','giveaways','penaltyMinutes']},
  epl:{label:'Premier League',path:'soccer/eng.1',web:'soccer',gp:'match',nav:'day',wx:false,reg:2,soccer:true,stats:['possessionPct','totalShots','shotsOnTarget','wonCorners','foulsCommitted','yellowCards','redCards','offsides','saves']},
  mls:{label:'MLS',path:'soccer/usa.1',web:'soccer',gp:'match',nav:'day',wx:false,reg:2,soccer:true,stats:['possessionPct','totalShots','shotsOnTarget','wonCorners','foulsCommitted','yellowCards','redCards','offsides','saves']}
};
const STATES={AL:'Alabama',AK:'Alaska',AZ:'Arizona',AR:'Arkansas',CA:'California',CO:'Colorado',CT:'Connecticut',DE:'Delaware',DC:'District of Columbia',FL:'Florida',GA:'Georgia',HI:'Hawaii',ID:'Idaho',IL:'Illinois',IN:'Indiana',IA:'Iowa',KS:'Kansas',KY:'Kentucky',LA:'Louisiana',ME:'Maine',MD:'Maryland',MA:'Massachusetts',MI:'Michigan',MN:'Minnesota',MS:'Mississippi',MO:'Missouri',MT:'Montana',NE:'Nebraska',NV:'Nevada',NH:'New Hampshire',NJ:'New Jersey',NM:'New Mexico',NY:'New York',NC:'North Carolina',ND:'North Dakota',OH:'Ohio',OK:'Oklahoma',OR:'Oregon',PA:'Pennsylvania',RI:'Rhode Island',SC:'South Carolina',SD:'South Dakota',TN:'Tennessee',TX:'Texas',UT:'Utah',VT:'Vermont',VA:'Virginia',WA:'Washington',WV:'West Virginia',WI:'Wisconsin',WY:'Wyoming'};
const WMO={0:'Clear',1:'Mostly clear',2:'Partly cloudy',3:'Overcast',45:'Fog',48:'Fog',51:'Drizzle',53:'Drizzle',55:'Drizzle',56:'Freezing drizzle',57:'Freezing drizzle',61:'Light rain',63:'Rain',65:'Heavy rain',66:'Freezing rain',67:'Freezing rain',71:'Light snow',73:'Snow',75:'Heavy snow',77:'Snow',80:'Showers',81:'Showers',82:'Heavy showers',85:'Snow showers',86:'Snow showers',95:'Thunderstorms',96:'Thunderstorms',99:'Thunderstorms'};

const store={get(k){try{return localStorage.getItem('mgc_'+k)}catch(e){return null}},set(k,v){try{localStorage.setItem('mgc_'+k,v)}catch(e){}}};
const S={league:(LEAGUES[store.get('league')]||['hist','stars','mv','lines','odds','ranks','bracket','status','ufc','pga','arena','props','new'].includes(store.get('league')))?store.get('league'):'nfl',hLg:'all',hRows:null,hLive:0,hBusy:false,filter:'all',date:null,week:null,seasontype:null,events:[],open:new Set(),sum:{},wx:{},geo:{},err:null,last:null,timer:null,tick:null,next:0,token:0,weekNum:null,moneyline:null,props:{lg:null,id:null,name:'',img:'',q:'',stat:null,lines:{},top:[],find:null,ctx:null,ctxKey:null,busy:false,err:null}};
S.league='home'; // Dec 4 2026: the dashboard opens on Home …
/* Dec 14 2026 (the owner): … unless the address says which page. Every page change writes #/<page> (Arena adds the game),
   so a refresh stays put, the browser / phone back gesture steps back through pages, and links can be bookmarked. */
const NAV_OK=l=>(!NOODDS||!ODDS_PAGES.includes(l))&&(!!LEAGUES[l]||['home','hist','stars','mv','lines','odds','ranks','bracket','status','ufc','pga','arena','props','war','new'].includes(l));
function navParse(h){ const m=/^#\/([a-z0-9]+)(?:\/(.+))?$/.exec(h||''); return m?{lg:m[1]==='fan'?'props':m[1],sub:m[2]?decodeURIComponent(m[2]):null}:null; }
if(NOODDS&&ODDS_PAGES.includes(S.league)) S.league='home';
{ const r=navParse(location.hash); if(r&&NAV_OK(r.lg)){ S.league=r.lg; if(r.lg==='arena'&&r.sub) store.set('arsel',r.sub); if(r.lg==='war') S.warSub=r.sub||''; } }
// Deep link (Dec 12 2026): ?lg=nba&g=<ESPN id>[&d=YYYYMMDD] opens that sport with the game's card open (used by the Streak Board).
const DEEP=(()=>{ try{ const q=new URLSearchParams(location.search), lg=q.get('lg'), g=q.get('g'); return lg&&g&&LEAGUES[lg]?{lg,g,d:q.get('d')}:null; }catch(e){ return null; } })();
{ try{ const q=new URLSearchParams(location.search), lg=q.get('lg'); if(lg&&!q.get('g')&&['home','stars','hist'].includes(lg)){ S.league=lg; history.replaceState(null,'',location.pathname); } }catch(e){} }
if(DEEP){ S.league=DEEP.lg; S.open.add(DEEP.g); S.pendingScroll=DEEP.g; if(DEEP.d&&LEAGUES[DEEP.lg].nav==='day'&&/^\d{8}$/.test(DEEP.d)) S.date=DEEP.d; try{ history.replaceState(null,'',location.pathname); }catch(e){} }
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pad=n=>String(n).padStart(2,'0');
const ymd=d=>d.getFullYear()+pad(d.getMonth()+1)+pad(d.getDate());
const parseYmd=s=>new Date(+s.slice(0,4),+s.slice(4,6)-1,+s.slice(6,8));
const fmtKick=d=>d.tbd?d.toLocaleDateString([], {weekday:'short',month:'numeric',day:'numeric'})+', TBD':d.toLocaleString([], {weekday:'short',month:'numeric',day:'numeric',hour:'numeric',minute:'2-digit'});

/* Dec 18 2026 (weakness review #4): every ESPN scoreboard that loads is also kept on this device (Cache API, by URL).
   If ESPN fails (error, timeout, or a scoreboard with no events list), the last good copy is used and the page says so.
   ESPN feed shape changes are watched on GitHub (scripts/espn_watch.py) and alert the phone. */
const SB_CACHE='gc-sb-backup', isSB=u=>/espn\.com\/.*\/scoreboard/i.test(u);
async function sbSave(key,j){ try{ if(!('caches' in window)) return; const c=await caches.open(SB_CACHE);
  await c.put(key,new Response(JSON.stringify({t:Date.now(),j}),{headers:{'Content-Type':'application/json'}})); }catch(e){} }
async function sbLoad(key){ try{ if(!('caches' in window)) return null; const c=await caches.open(SB_CACHE), r=await c.match(key); if(!r) return null;
  const o=await r.json(); return o&&o.j&&Date.now()-o.t<36*36e5?o:null; }catch(e){ return null; } }
/* Jan 2 2027: a second source. data/backup_scores.json has the NHL's and MLB's own scores every 15 minutes in ESPN's shape (scripts/backup_scores.py).
   When ESPN fails, the newer of that and this device's saved copy is used. */
const BK={at:0,p:null};
async function bkLoad(key){ const m=/\/(hockey\/nhl|baseball\/mlb)\/scoreboard(?:\?(.*))?$/.exec(key); if(!m) return null;
  if(!BK.p||Date.now()-BK.at>6e4){ BK.at=Date.now(); BK.p=getOnce('data/backup_scores.json',6000).catch(()=>{ BK.at=0; return null; }); }
  const B=((await BK.p)||{})[m[1].split('/')[1]], ev=B&&(B.days||{})[new URLSearchParams(m[2]||'').get('dates')||ymd(new Date())], t=B?Date.parse(B.updated):NaN;
  return ev&&Date.now()-t<3*36e5?{t,src:B.src,j:{events:ev}}:null; }
async function sbBest(key){ const [a,b]=await Promise.all([sbLoad(key),bkLoad(key)]); return a&&b?(b.t>a.t?b:a):a||b; }
/* Dec 19 2026 (the owner: "why is ESPN not responding"): ESPN was up. One missed request out of seven or so put the warning up, and
   nothing retried for up to 2 min. Now a miss is retried once on the spot; if that fails too, the saved copy is used, the page
   keeps trying on its own (8 s, 15 s, then every 30 s, plus right away when the phone wakes or its signal returns), and the
   message says what actually happened: offline, one sport's scores, or ESPN as a whole. Failures are tracked per feed, so one
   feed loading no longer hides that another is still on its saved copy. */
const SB={fail:new Map(),got:new Map(),okAt:0,n:0,t:null};
const sbLabel=key=>{ const m=/\/sports\/([a-z]+\/[a-z0-9.-]+)\/scoreboard/i.exec(key), k=m&&Object.keys(LEAGUES).find(x=>LEAGUES[x].path===m[1]); return k?LEAGUES[k].label:m&&/pga/.test(m[1])?'PGA Tour':m&&/ufc/.test(m[1])?'UFC':''; };
/* Jan 1 2027 (the owner: "a better way to keep live games accurate"): every ESPN feed is rebuilt every 10 s, and each answer says how many
   seconds are left. Asking just after that gets each update right away; asking on our own clock got it up to 10 s late, and asking more
   often only brought the same copy back. nextDue = when to ask again: the one rule for the ticker, Home, the Arena and the sport pages. */
function nextDue(d){ const now=Date.now(); return d&&d.savedAt?now+8000:now+Math.max(3000,Math.min(15000,(d&&d.nextAt||now+12000)-now)); }
async function getOnce(url,ms){ const ctl=new AbortController(); const t=setTimeout(()=>ctl.abort(),ms);
  // Never serve a cached copy: live scores must be fresh on every poll (phones cache aggressively)
  if(/espn/i.test(url)) url+=(url.includes('?')?'&':'?')+'_='+Date.now();
  try{ const r=await fetch(url,{signal:ctl.signal,cache:'no-store'}); if(!r.ok){ const e=new Error('HTTP '+r.status); e.http=r.status; throw e; } const j=await r.json(), m=/max-age=(\d+)/.exec(r.headers.get('cache-control')||'');
    if(m&&j&&typeof j==='object'&&/espn/i.test(url)) Object.defineProperty(j,'nextAt',{value:Date.now()+ +m[1]*1000+600}); return j; }
  finally{ clearTimeout(t); } }
async function getJSON(url,ms=12000){
  if(!isSB(url)) return getOnce(url,ms);
  const load=async()=>{ const j=await getOnce(url,ms); if(!Array.isArray(j&&j.events)) throw new Error('ESPN scoreboard came back without games'); return j; };
  const got=SB.got.get(url); if(got){ SB.got.delete(url); if(Date.now()-got.at<15000) return got.j; }   // the slow answer that landed after its saved copy was shown
  let early=false, done=false;
  const live=(async()=>{ let j; try{ j=await load(); }catch(e){ if(e.name==='AbortError'||(e.http&&e.http<500&&e.http!==429)) throw e; await new Promise(r=>setTimeout(r,1200)); j=await load(); }
    await sbSave(url,j); SB.okAt=Date.now(); if(SB.fail.delete(url)&&!SB.fail.size) SB.n=0; sbBanner();
    if(early){ SB.got.set(url,{j,at:Date.now()}); sbRedraw(); }
    return j; })();
  live.then(()=>{ done=true; },()=>{ done=true; });
  const miss=(o,why)=>{ if(!document.hidden){ SB.fail.set(url,{t:o.t,at:Date.now(),why,src:o.src}); sbBanner(); } o.j.savedAt=o.t; return o.j; };   // a page in the background loses its requests; that says nothing about ESPN
  // Dec 19 2026: a stalled signal kept the page empty for 12 s. After 4 s the saved scores go up and the live ones replace them when they land.
  const wait=new Promise(r=>setTimeout(r,4000)).then(()=>done?null:sbBest(url)).then(o=>{ if(!o||done) return live; early=true; live.catch(()=>sbAgain()); return miss(o,'slow'); });
  try{ return await Promise.race([live,wait]); }
  catch(err){ const o=await sbBest(url); if(!o) throw err; const j=miss(o,err.message); if(!document.hidden) sbAgain(); return j; }
}
let sbDraw=null;
function sbRedraw(){ clearTimeout(sbDraw); sbDraw=setTimeout(()=>{ if(document.hidden) return; if(LEAGUES[S.league]){ if(!S.busy) loadBoard(); } else if(S.league==='home') loadHome(true); else if(S.league==='arena') liveAll(); else if(S.league==='mv') mvTick(true); },300); }
function sbAgain(){ if(SB.t) return; SB.t=setTimeout(()=>{ SB.t=null; sbRetry(); },[8000,15000][SB.n++]||30000); }
function sbRetry(){ sbBanner(); if(document.hidden||!SB.fail.size) return; if(LEAGUES[S.league]){ if(S.busy) sbAgain(); else loadBoard(); } else if(S.league==='home') loadHome(true); else if(S.league==='arena') liveAll(); else if(S.league==='mv') mvTick(true); }
window.addEventListener('online',()=>{ if(SB.fail.size){ SB.n=0; sbRetry(); } });
window.addEventListener('offline',()=>sbBanner());
document.addEventListener('visibilitychange',()=>{ if(!document.hidden&&SB.fail.size){ SB.n=0; sbRetry(); } });
function sbBanner(){ try{ for(const [k,f] of SB.fail) if(Date.now()-f.at>18e4) SB.fail.delete(k);   // feeds a page we left no longer asks for
  let el=document.getElementById('sbBackup'); const F=[...SB.fail];
  if(!F.length){ if(el) el.remove(); return; }
  const m=Math.max(1,Math.round((Date.now()-Math.min(...F.map(([,f])=>f.t)))/6e4)), ago=m<60?m+' min':Math.round(m/60)+' h';
  const names=[...new Set(F.map(([k])=>sbLabel(k)).filter(Boolean))], list=names.length>2?names.length+' sports’':names.join(' and ');
  if(!el){ el=document.createElement('div'); el.id='sbBackup'; el.className='sb-backup'; el.setAttribute('role','status'); const main=document.querySelector('main')||document.body; main.insertBefore(el,main.firstChild); }
  const tx=navigator.onLine===false?`You’re offline. These scores were saved ${ago} ago and will refresh when your signal is back.`
    :F.some(([,f])=>f.src)?(B=>`ESPN didn’t answer. ${[...new Set(B.map(([k])=>sbLabel(k)))].join(' and ')} scores are from ${[...new Set(B.map(([,f])=>f.src))].join(' and ')}, ${Math.max(1,Math.round((Date.now()-Math.min(...B.map(([,f])=>f.t)))/6e4))} min ago.${B.length<F.length?' The other scores are saved ones.':''} Trying ESPN again.`)(F.filter(([,f])=>f.src))
    :F.every(([,f])=>f.why==='slow')?`Slow signal. These scores were saved ${ago} ago; live ones are still loading.`
    :Date.now()-SB.okAt<6e4&&list?`${list} scores didn’t load just now, so you’re seeing the copy from ${ago} ago. Trying again.`
    :`Couldn’t reach ESPN just now, usually a weak signal. These scores were saved ${ago} ago. Trying again.`;
  if(el.textContent!==tx) el.textContent=tx; }catch(e){} }

/* ---------- college basketball trim (Dec 24 2026) ----------
   ESPN's Division 1 feed includes D1 teams playing smaller schools (Bob Jones, Dallas Christian). Those games are dropped everywhere; the
   D1 list is data/cbb_d1.json (season_sim.py, nightly) and nothing is dropped if it can't be read. On top of that the sport page opens on
   Top 25 games with an All D1 button, and Home, the Arena, the ticker and Multiview's list show Top 25, My teams and games you've added. */
let D1=null; const d1Load=fetch('data/cbb_d1.json',{cache:'no-cache'}).then(r=>r.ok?r.json():null).then(j=>{ if(j&&Array.isArray(j.teams)&&j.teams.length>300) D1=new Set(j.teams.map(String)); }).catch(()=>{});
const d1Only=(lg,evs)=>lg==='cbb'&&D1?evs.filter(g=>D1.has(String(g.home.id))&&D1.has(String(g.away.id))):evs;
const isTop25=g=>(g.away.rank>0&&g.away.rank<=25)||(g.home.rank>0&&g.home.rank<=25)||g.stype===3;   // 3 = the tournament
const cbKeep=(lg,g)=>lg!=='cbb'||isTop25(g)||isFav(lg,g.home)||isFav(lg,g.away)||(S.mv||[]).some(x=>x.lg===lg&&String(x.id)===g.id);
const cbScope=()=>store.get('cbscope')==='all'?'all':'top';
function cbScopeHTML(evs){
  if(S.league!=='cbb'||!evs.length) return ''; const n=evs.filter(g=>cbKeep('cbb',g)).length, on=cbScope()==='all'||!n;
  const b=(k,t,p)=>`<button class="fchip" type="button" data-cbs="${k}" aria-pressed="${p}">${t}</button>`;
  return `<div class="hchips" style="margin:0 0 10px;display:flex;gap:8px">${b('top',`Top 25 · ${n}`,!on)}${b('all',`All D1 · ${evs.length}`,on)}</div>${!n&&cbScope()==='top'?'<p class="sub" style="margin:0 0 10px">No Top 25 teams play this day, so here’s all of Division 1.</p>':''}`;
}
/* ---------- normalize ESPN ---------- */
// Dec 4 2026: ESPN squeezes some small-school names into vowel-less stubs ("Jarvis Chrstn").
// When that happens, use the school's full location name if it's short enough to fit the card.
function shortName(t){ const s=t.shortDisplayName||'', l=t.location||'';
  return s&&l&&l.length<=18&&s.split(/\s+/).some(w=>w.length>=4&&!/[aeiouy]/i.test(w))?l:s; }
function team(x){ if(!x) return {}; const t=x.team||{};
  return {ls:(x.linescores||[]).map(l=>l.value!=null?l.value:l.displayValue),color:t.color,alt:t.alternateColor,lead:x.leaders,hits:x.hits,errors:x.errors,id:t.id,abbr:t.abbreviation,name:t.name,loc:t.location,short:shortName(t),full:t.displayName,logo:t.logo||(t.logos&&t.logos[0]&&t.logos[0].href),score:x.score,record:x.records&&x.records[0]&&x.records[0].summary,rank:x.curatedRank&&x.curatedRank.current,winner:x.winner}; }
function norm(ev){
  const c=(ev.competitions&&ev.competitions[0])||{}; const cs=c.competitors||[];
  const home=cs.find(x=>x.homeAway==='home')||cs[0], away=cs.find(x=>x.homeAway==='away')||cs[1];
  const st=(ev.status&&ev.status.type)||(c.status&&c.status.type)||{};
  const when=new Date(ev.date); if(c.timeValid===false&&st.state==='pre'){ when.setTime(+when+12*36e5); when.tbd=true; when.toLocaleTimeString=()=>'TBD'; }   // Dec 24 2026: no start time yet = midnight Eastern in the feed, the day before in Central
  return {id:String(ev.id),date:when,state:st.state,detail:st.shortDetail||st.detail||'',home:team(home),away:team(away),
    venue:c.venue,indoor:c.venue&&c.venue.indoor,odds:NOODDS?null:c.odds&&c.odds[0],situation:c.situation,neutral:c.neutralSite,
    tv:(c.broadcasts||[]).flatMap(b=>b.names||[]).join(', '),leaders:c.leaders||[],
    period:+((ev.status||c.status||{}).period)||0,clock:(ev.status||c.status||{}).displayClock||'',
    stype:+((ev.season||{}).type)||0,wx:ev.weather&&ev.weather.temperature!=null?{t:ev.weather.temperature,d:ev.weather.displayValue||''}:null,note:((c.notes||[])[0]||{}).headline||''};
}

/* ---------- model picks ---------- */
const nrm=s=>String(s||'').toLowerCase().replace(/\*/g,'').replace(/\((fl|oh)\)/g,'').replace(/[^a-z0-9]/g,'');
const teamIs=(n,t)=>{const k=nrm(n); return !!k&&!!t&&[t.abbr,t.name,t.loc,t.short,t.full].some(v=>nrm(v)===k)};
const sideOf=(n,g)=>teamIs(n,g.home)?'home':teamIs(n,g.away)?'away':null;
function picksBlock(lg){return (window.MODEL_PICKS||{})[lg||S.league]||null}
// Dec 6 2026: weather in the over/under. The formula total is a season scoring average and knows nothing
// about weather. Backtest on NFL outdoor games 2012-25 (nflverse game-time wind, formula built the same way):
// each mph of wind above 5 took 0.32 pts off the actual total vs the formula (fit 2012-21; 2022-25 holdout:
// windy-game miss 10.20 -> 9.70 pts, all games 10.56 -> 10.44). Temperature showed no real effect; rain isn't in
// the data, so it's shown but not used. CFB uses the same NFL estimate (not separately tested). Applied to
// pre-game and live NFL/CFB games from the kickoff-hour forecast; finals keep the saved (pre-weather) lean.
// Jan 1 2027: NFL totals marked wxIn (the upgraded formula) already count the wind, so they're left alone.
const WX_PER_MPH=-0.32, WX_KNOT=5;
function wxApply(g,p,lg){
  lg=lg||S.league;
  if(!p||(lg!=='nfl'&&lg!=='cfb')) return p;
  if(!('_ft0' in p)){ p._ft0=p.fTotal; p._lean0=p.lean; }
  const w=S.wx[g.id], raw=p._ft0;
  const adj=(w&&!p.wxIn&&!g.indoor&&g.state!=='post'&&raw!=null&&raw!=='')?WX_PER_MPH*Math.max(0,Math.min(w.wind,30)-WX_KNOT):0;
  if(Math.abs(adj)>=.5){
    p.fTotal=Math.round((+raw+adj)*10)/10;
    if(p._lean0&&p.total!=null&&p.total!=='') p.lean=p.fTotal>+p.total?'Over':p.fTotal<+p.total?'Under':p._lean0;   // only re-lean if the model publishes a lean (CFB leans are off)
    p._wx={adj:Math.round(adj*10)/10,wind:w.wind,raw:+raw};
  } else { p.fTotal=raw; p.lean=p._lean0; p._wx=null; }
  return p;
}
const wxNote=p=>p&&p._wx?` <span class="muted">(weather: wind ${p._wx.wind} mph, formula ${p._wx.raw} → ${p.fTotal})</span>`:'';
/* Jan 1 2027: p.early = priced the night before (publish_data.py). Shown until the real pick replaces it; once the game starts it's never shown or graded as the pick */
function findPick(g,lg){ if(NOODDS) return null; const p=findPick0(g,lg); return p&&p.early&&g.state!=='pre'?null:wxApply(g,p,lg); }
function findPick0(g,lg){
  const P=picksBlock(lg); if(!P||!P.games) return null;
  for(const p of P.games){
    if(p.id){ if(p.id===g.id) return p; continue; }
    if(teamIs(p.away,g.away)&&teamIs(p.home,g.home)){
      if(p.date){const pd=new Date(p.date+'T12:00:00'); if(Math.abs(pd-g.date)>3*864e5) continue;}
      return p;
    }
    // Dec 4 2026: neutral-site games (conference title games, bowls) - the picks sheet and ESPN can list
    // home/away the other way round. Match them anyway, with the pick flipped to ESPN's orientation.
    if(teamIs(p.away,g.home)&&teamIs(p.home,g.away)){
      if(p.date){const pd=new Date(p.date+'T12:00:00'); if(Math.abs(pd-g.date)>3*864e5) continue;}
      if(!p._sw) p._sw=Object.assign({},p,{away:p.home,home:p.away,proj:Array.isArray(p.proj)?[p.proj[1],p.proj[0]]:p.proj,_sw:null});
      return p._sw;
    }
  }
  return null;
}
function grade(g,p){
  const hs=parseFloat(g.home.score), as=parseFloat(g.away.score);
  if(g.state==='pre'||isNaN(hs)||isNaN(as)) return {};
  const r={}; const res=(my,op)=>my>op?'win':my<op?'loss':'push';
  const sd=sideOf(p.pick,g);
  if(sd) r.su=sd==='home'?res(hs,as):res(as,hs);
  if(p.spreadPick){const m=p.spreadPick.match(/^(.*\S)\s+([+-]?\d+(?:\.\d+)?)$/);
    if(m){const s2=sideOf(m[1],g); if(s2){const my=s2==='home'?hs:as, op=s2==='home'?as:hs; r.ats=res(my+parseFloat(m[2]),op);}}}
  if(p.total&&p.lean){const t=hs+as, over=p.lean.toLowerCase()==='over';
    if(g.state==='post') r.tot=t===p.total?'push':((t>p.total)===over?'win':'loss');
    else r.tot=t>p.total?(over?'win':'loss'):'';
    r.totNow=t;}
  return r;
}
function resText(r,state){ if(!r) return ''; if(state==='post') return r==='win'?'W':r==='loss'?'L':'P'; return r==='win'?'ahead':r==='loss'?'behind':'even'; }

/* ---------- data loads ---------- */
// NBA late update (Dec 12 2026): the 5:47 PM CT re-price with the newest injury news. Since Jan 1 2027 that run locks the graded pick; a news re-price stays display only.
function loadNbaLate(){
  if(S.league!=='nba'||(S.nbaLateAt&&Date.now()-S.nbaLateAt<5*60e3)) return; S.nbaLateAt=Date.now();
  const d=new Date(), iso=d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
  fetch('data/nba/late/'+iso+'.json',{cache:'no-cache'}).then(r=>r.ok?r.json():null).then(j=>{ if(j&&j.games){ S.nbaLate=j; S.events.forEach(g=>repaint(g.id)); } }).catch(()=>{});
}
function lateHTML(g,p){
  if(S.league!=='nba'||g.state!=='pre'||!S.nbaLate||!S.nbaLate.games) return '';
  const L=S.nbaLate.games[g.id]; if(!L||!L.was) return '';
  const flip=L.was.winner!==L.winner; if(!flip&&!(Math.abs(L.moved||0)>=2)) return '';
  const hm=String(S.nbaLate.updated||'').slice(11,16).split(':'), t=hm.length===2?`${(+hm[0]%12)||12}:${hm[1]} ${+hm[0]>=12?'PM':'AM'}`:'', why=String(L.why||'').split(';').slice(0,2).join(';');
  return `<div class="late-upd${flip?' flip':''}"><b>Update ${esc(t)}:</b> ${esc(L.winner)} ${Math.round(L.win)}% <span class="muted">(was ${esc(L.was.winner)} ${Math.round(L.was.win)}%)${why?' · '+esc(why):''} · ${L.locked?'this is the pick that gets graded':'display only, the saved pick is graded'}</span></div>`;
}
const errHTML=t=>`<div class="err" role="status"><span>${esc(t)}</span><button type="button" data-again="1">Try again</button></div>`;
document.addEventListener('click',e=>{ const t=e.target.closest('[data-again]'); if(!t) return; t.disabled=true; t.textContent='Trying…'; if(S.league==='home') loadHome(true); else loadBoard(); });
async function loadBoard(){
  loadKalshi();   // refreshes at most every 3 min
  loadNbaLate();
  if(!LEAGUES[S.league]) return;
  const tok=++S.token; const L=LEAGUES[S.league]; const q=new URLSearchParams(L.params||{});
  if(L.nav==='day'){ if(!S.date) S.date=ymd(new Date()); q.set('dates',S.date); }
  else if(S.week){ q.set('week',S.week); if(S.seasontype) q.set('seasontype',S.seasontype); }
  S.busy=true; S.brdNx=0; $('upd').textContent='Updating…'; $('upd').classList.add('busy');
  try{
    const d=await getJSON(API+L.path+'/scoreboard?'+q).finally(()=>{ S.busy=false; });
    if(tok!==S.token) return; S.brdNx=nextDue(d);
    if(S.league==='cbb'&&!D1) await d1Load; if(tok!==S.token) return;
    S.events=d1Only(S.league,(d.events||[]).map(norm)).sort((a,b)=>a.date-b.date);
    S.evTok=tok;   // Dec 19 2026: games for this board are in (until then the page says Loading, not "No games")
    S.events.forEach(liveFix);
    S.weekNum=d.week&&d.week.number!=null?d.week.number:S.weekNum;
    if(!S.seasontype&&d.season) S.seasontype=d.season.type;
    if(S.week==null) S.wkCur=wkKey();
    if(S.pendingScroll) wkShow(S.pendingScroll);
    S.err=null; S.last=new Date(d.savedAt||Date.now());   // a saved copy keeps its own age, so the header doesn't say "just now"
    snapTake(); loadRest(tok);
  }catch(e){ if(tok!==S.token) return; S.err='Can’t reach ESPN right now. Check your signal. Trying again every 30 seconds.'; }
  render(); schedule(); enrich(tok);
  // arrived from Home: scroll to the game that was tapped (its card opens expanded)
  if(S.pendingScroll&&tok===S.token){ const el=document.querySelector('[data-id="'+S.pendingScroll+'"]'); if(el){ el.scrollIntoView({block:'start'}); S.pendingScroll=null; } }
}
function schedule(){
  clearTimeout(S.timer); const now=Date.now(); const live=S.events.some(g=>g.state==='in');
  // a game at (or past) its start time that ESPN still shows as "pre" is about to go live: check often
  const starting=S.events.some(g=>g.state==='pre'&&g.date-now<90000&&now-g.date<3*36e5);
  const nextStart=Math.min(...S.events.filter(g=>g.state==='pre'&&g.date>now).map(g=>g.date-now),Infinity);
  const ms=S.err?30000:(live||starting)?(S.brdNx?Math.max(1000,S.brdNx-now):12000):Math.max(20000,Math.min(120000,nextStart+5000)); S.next=now+ms;
  S.timer=setTimeout(loadBoard,ms);
}
function sumTTL(g){return g.state==='in'?12000:g.state==='pre'?600000:1800000}
async function loadSummary(g){
  const c=S.sum[g.id]; if(c&&(g.state==='in'&&S.open.has(g.id)&&c.nx?Date.now()<c.nx:Date.now()-c.t<sumTTL(g))) return false;   // an open card's details keep ESPN's pace; the rest every other round
  try{ const d=await getJSON(API+LEAGUES[S.league].path+'/summary?event='+g.id,15000); const nx=nextDue(d); S.sum[g.id]=await parseSum(d,S.league); S.sum[g.id].nx=nx; return true; }catch(e){ return false; }
}
function sumHdr(d){ const hc=d.header&&d.header.competitions&&d.header.competitions[0]; if(!hc) return null; const st=hc.status||{};
  return {state:st.type&&st.type.state,detail:(st.type&&(st.type.shortDetail||st.type.detail))||'',period:+st.period||0,clock:st.displayClock||'',
    sc:Object.fromEntries((hc.competitors||[]).map(c=>[String(c.id||(c.team&&c.team.id)),{score:c.score,ls:(c.linescores||[]).map(l=>l.value!=null?l.value:l.displayValue)}]))}; }
async function parseSum(d,lg){
  lg=lg||S.league;
  const o={t:Date.now()};
  if(Array.isArray(d.winprobability)&&d.winprobability.length) o.wp=d.winprobability.map(x=>x.homeWinPercentage).filter(v=>typeof v==='number');
  const pr=d.predictor; if(pr&&pr.homeTeam){const h=parseFloat(pr.homeTeam.gameProjection); if(!isNaN(h)) o.pre=h/100;}
  o.inj=(d.injuries||[]).map(t=>({id:t.team&&t.team.id,abbr:t.team&&t.team.abbreviation,list:(t.injuries||[]).map(i=>({name:(i.athlete&&(i.athlete.displayName||i.athlete.shortName))||'',pos:(i.athlete&&i.athlete.position&&i.athlete.position.abbreviation)||'',status:i.status||(i.type&&i.type.description)||'',what:(i.details&&(i.details.type||i.details.detail))||''}))}));
  o.stats=((d.boxscore&&d.boxscore.teams)||[]).map(t=>({id:t.team&&t.team.id,abbr:t.team&&t.team.abbreviation,stats:(t.statistics||[]).map(s=>({k:s.name,label:s.label||s.abbreviation||s.name,v:s.displayValue}))}));
  const nm=a=>(a&&a.athlete&&(a.athlete.displayName||a.athlete.shortName))||'';
  const ps=a=>(a&&a.athlete&&a.athlete.position&&a.athlete.position.abbreviation)||'';
  const num=v=>parseFloat(v)||0;
  const pickStats=(labels,stats,want)=>want.map(l=>{const i=labels.indexOf(l);return i>=0&&stats[i]!=null&&stats[i]!==''?{k:l,v:stats[i]}:null}).filter(Boolean);

  /* pregame fallback: ESPN's season-leader feed, relabeled per sport so it reads like the real thing */
  const leadRole=(lg==='nfl'||lg==='cfb')?(n=>{n=String(n||'').toLowerCase(); if(n.startsWith('pass')) return 'QB'; if(n.startsWith('rush')) return 'RB'; if(n.startsWith('rece')) return 'WR'; return '';})
    :(lg==='nba'||lg==='cbb')?(n=>{n=String(n||'').toLowerCase(); if(n==='rebounds') return 'defense'; return 'offense';})
    :(()=>'hitter');
  o.leaders=(d.leaders||[]).map(t=>({abbr:t.team&&t.team.abbreviation,cats:(t.leaders||[]).slice(0,4).map(c=>({id:val(c,'leaders',0,'athlete','id'),role:leadRole(c.name),cat:c.displayName||c.name,who:c.leaders&&c.leaders[0]&&c.leaders[0].athlete&&c.leaders[0].athlete.displayName,val:c.leaders&&c.leaders[0]&&c.leaders[0].displayValue})).filter(c=>c.who)}));

  o.top=[];
  const bp=(d.boxscore&&d.boxscore.players)||[];

  if(lg==='nfl'||lg==='cfb'){
    /* starting QB / RB / WR / TE — box scores don't carry position, so pull it from the roster */
    const rosters={};
    await Promise.all(bp.map(async t=>{ const tid=t.team&&t.team.id; if(tid) rosters[tid]=await propRoster(lg,tid); }));
    for(const t of bp){
      const cats=t.statistics||[]; const players=[]; const abbr=t.team&&t.team.abbreviation;
      const ros=rosters[t.team&&t.team.id]||null;
      const posOf=a=>{ const n=nm(a); if(!ros) return ps(a); const r=ros.find(x=>x.name===n); return (r&&r.pos)||ps(a); };
      const used=new Set();
      const want={passing:['C/ATT','YDS','TD','INT'],rushing:['CAR','YDS','TD','AVG'],receiving:['REC','YDS','TD','TGTS']};
      const pc=cats.find(c=>c.name==='passing'), rc=cats.find(c=>c.name==='rushing'), recc=cats.find(c=>c.name==='receiving');
      if(pc&&pc.athletes&&pc.athletes.length){
        const L=pc.labels||[], ai=L.indexOf('C/ATT');
        const att=a=>{ const s=(ai>=0&&a.stats[ai])||''; const m=/\/(\d+)/.exec(s); return m?parseFloat(m[1]):0; };
        const qb=[...pc.athletes].filter(a=>a.stats&&a.stats.length).sort((x,y)=>att(y)-att(x))[0];
        if(qb){ players.push({id:val(qb,'athlete','id'),name:nm(qb),pos:posOf(qb)||'QB',role:'QB',line:pickStats(L,qb.stats,want.passing)}); used.add(nm(qb)); }
      }
      if(rc&&rc.athletes&&rc.athletes.length){
        const L=rc.labels||[], yi=L.indexOf('YDS');
        const byYds=[...rc.athletes].filter(a=>a.stats&&a.stats.length&&!used.has(nm(a))).sort((x,y)=>num(y.stats[yi])-num(x.stats[yi]));
        const rb=byYds.find(a=>/^(RB|FB|HB)$/i.test(posOf(a)))||byYds[0];
        if(rb){ players.push({id:val(rb,'athlete','id'),name:nm(rb),pos:posOf(rb)||'RB',role:'RB',line:pickStats(L,rb.stats,want.rushing)}); used.add(nm(rb)); }
      }
      if(recc&&recc.athletes&&recc.athletes.length){
        const L=recc.labels||[], yi=L.indexOf('YDS');
        const byYds=[...recc.athletes].filter(a=>a.stats&&a.stats.length&&!used.has(nm(a))).sort((x,y)=>num(y.stats[yi])-num(x.stats[yi]));
        const wr=byYds.find(a=>posOf(a).toUpperCase()==='WR')||byYds[0];
        if(wr){ players.push({id:val(wr,'athlete','id'),name:nm(wr),pos:posOf(wr)||'WR',role:'WR',line:pickStats(L,wr.stats,want.receiving)}); used.add(nm(wr)); }
        const te=byYds.find(a=>posOf(a).toUpperCase()==='TE'&&!used.has(nm(a)))||byYds.find(a=>!used.has(nm(a)));
        if(te){ players.push({id:val(te,'athlete','id'),name:nm(te),pos:posOf(te)||'TE',role:'TE',line:pickStats(L,te.stats,want.receiving)}); used.add(nm(te)); }
      }
      if(players.length) o.top.push({abbr,players});
    }
  } else if(lg==='nba'||lg==='cbb'){
    /* 2 offensive leaders (points) + 2 defensive leaders (steals+blocks+boards) */
    for(const t of bp){
      const cats=t.statistics||[]; const players=[]; const abbr=t.team&&t.team.abbreviation;
      const c=cats.find(x=>(x.labels||[]).includes('PTS'))||cats[0]; if(!c) continue;
      const L=c.labels||[]; const pi=L.indexOf('PTS'), ri=L.indexOf('REB'), si=L.indexOf('STL'), bi=L.indexOf('BLK');
      const ath=(c.athletes||[]).filter(a=>a.stats&&a.stats.length&&!a.didNotPlay);
      const off=[...ath].sort((x,y)=>num(y.stats[pi])-num(x.stats[pi])).slice(0,2);
      const offNames=new Set(off.map(nm));
      const dScore=a=>num(a.stats[si])*1.5+num(a.stats[bi])*1.5+num(a.stats[ri])*0.5;
      const def=ath.filter(a=>!offNames.has(nm(a))).sort((x,y)=>dScore(y)-dScore(x)).slice(0,2);
      const want=['MIN','PTS','REB','AST','STL','BLK'];
      off.forEach(a=>players.push({id:val(a,'athlete','id'),name:nm(a),pos:ps(a),role:'offense',line:pickStats(L,a.stats,want)}));
      def.forEach(a=>players.push({id:val(a,'athlete','id'),name:nm(a),pos:ps(a),role:'defense',line:pickStats(L,a.stats,want)}));
      if(players.length) o.top.push({abbr,players});
    }
  } else if(isBB(lg)){
    /* starting pitcher + the 4 hitters who did the most damage that game */
    for(const t of bp){
      const cats=t.statistics||[]; const players=[]; const abbr=t.team&&t.team.abbreviation;
      const bc=cats.find(x=>(x.labels||[]).includes('RBI')), pcat=cats.find(x=>(x.labels||[]).includes('ERA'));
      if(pcat){
        const L=pcat.labels||[];
        const sp=(pcat.athletes||[]).find(a=>a.starter&&a.stats&&a.stats.length)||(pcat.athletes||[]).find(a=>a.stats&&a.stats.length);
        if(sp) players.push({id:val(sp,'athlete','id'),name:nm(sp),pos:ps(sp)||'SP',role:'SP',line:pickStats(L,sp.stats,['IP','H','R','ER','BB','K'])});
      }
      if(bc){
        const L=bc.labels||[]; const hi=L.indexOf('H'), hri=L.indexOf('HR'), rbi=L.indexOf('RBI'), ri=L.indexOf('R');
        let bats=(bc.athletes||[]).filter(a=>a.stats&&a.stats.length&&a.starter);
        if(bats.length<4) bats=(bc.athletes||[]).filter(a=>a.stats&&a.stats.length);
        const score=a=>num(a.stats[hi])+num(a.stats[hri])*2+num(a.stats[rbi])*1.5+num(a.stats[ri]);
        [...bats].sort((x,y)=>score(y)-score(x)).slice(0,4)
          .forEach(a=>players.push({id:val(a,'athlete','id'),name:nm(a),pos:ps(a),role:'hitter',line:pickStats(L,a.stats,['H-AB','R','H','RBI','HR','BB'])}));
      }
      if(players.length) o.top.push({abbr,players});
    }
  }

  if(Array.isArray(d.plays)&&d.plays.length) o.last=d.plays[d.plays.length-1].text;
  // Dec 4 2026 live-score upgrade: the summary's header is often a few seconds ahead of the scoreboard feed
  { const h=sumHdr(d); if(h) o.hdr=h; }
  // current scoring run (basketball): points in a row by one team, from the play-by-play
  if((lg==='nba'||lg==='cbb')&&Array.isArray(d.plays)){
    const sp=d.plays.filter(x=>x.scoringPlay&&x.team&&x.team.id); let tid=null, pts=0, n=0;
    for(let i=sp.length-1;i>=0;i--){ const x=sp[i]; if(tid==null) tid=String(x.team.id); if(String(x.team.id)!==tid) break; pts+=+x.scoreValue||0; n++; }
    if(tid&&pts) o.run={tid,pts,n};
  }
  if(d.gameInfo&&d.gameInfo.weather) o.espnWx=d.gameInfo.weather;
  o.series=(d.seasonseries||[]).filter(x=>x.type!=='current').map(x=>({type:x.type,ev:(x.events||[]).map(e=>h2hEv(e,e.competitors,(e.statusType&&e.statusType.state)||e.status))}));
  return o;
}
async function geo(city,st,ctry){
  const us=!ctry||/^(usa?|united states)$/i.test(ctry), k=city+'|'+st+(us?'':'|'+ctry); if(k in S.geo) return S.geo[k];
  try{ const d=await getJSON(GEO+'count=10&language=en&format=json'+(us?'&countryCode=US':'')+'&name='+encodeURIComponent(city));
    const full=STATES[st]||st; const rs=d.results||[]; const r=us?rs.find(x=>x.admin1===full)||rs[0]:rs.find(x=>String(x.country||'').toLowerCase()===ctry.toLowerCase())||rs[0];
    S.geo[k]=r?{lat:r.latitude,lon:r.longitude}:null; }catch(e){ return null; }   // a failed lookup is tried again next time
  return S.geo[k];
}
/* Dec 24 2026: covers the whole game, not just the kickoff hour (Texans at Eagles read "Overcast" with rain on both sides of kickoff), and is
   read again every 30 minutes (an open page used to keep its first forecast). temp, wind and sky are still the kickoff hour, which is what the
   wind adjustment to totals was tested on; rain, gust and code are the worst of the game. */
const WX_HRS={nfl:4,cfb:4,mlb:3}, WX_BAD=[95,96,99,66,67,56,57,75,86,73,85,71,77,82,65,81,63,80,61,55,53,51];
async function loadWx(g,lg){
  lg=lg||S.league; if(!(LEAGUES[lg]||{}).wx||g.indoor||g.state==='post') return false;
  const a=g.venue&&g.venue.address; if(!a||!a.city) return false;
  const now=Date.now(), when=g.state==='in'?now:+g.date; if(when-now>15*864e5) return false;
  const H=36e5, t0=Math.floor(when/H)*H, t1=Math.max(t0,Math.floor((+g.date+(WX_HRS[lg]||3)*H-1)/H)*H), iso=t=>new Date(t).toISOString().slice(0,13)+':00';
  const key=g.id+'|'+iso(t0), old=S.wx[g.id]; if(old&&old.key===key&&now-old.at<30*6e4) return false;
  const p=await geo(a.city,a.state,a.country); if(!p) return false;
  try{
    const d=await getJSON(`${WX}latitude=${p.lat}&longitude=${p.lon}&hourly=temperature_2m,precipitation_probability,precipitation,wind_speed_10m,wind_gusts_10m,weather_code&temperature_unit=fahrenheit&wind_speed_unit=mph&precipitation_unit=inch&timezone=GMT&start_date=${iso(t0).slice(0,10)}&end_date=${iso(t1).slice(0,10)}`);
    const h=d.hourly||{}, T=h.time||[], i=T.indexOf(iso(t0)); if(i<0) return false; let k=T.indexOf(iso(t1)); if(k<i) k=T.length-1;
    const R=[]; for(let n=i;n<=k;n++) R.push({t:t0+(n-i)*H,r:+h.precipitation_probability[n]||0,a:+(h.precipitation||[])[n]||0,g:+h.wind_gusts_10m[n]||0,c:h.weather_code[n]});
    const rain=Math.max(...R.map(x=>x.r)), code=WX_BAD.find(c=>R.some(x=>x.c===c&&x.r>=30)), wet=R.find(x=>x.r>=50);
    S.wx[g.id]={key,at:now,temp:Math.round(h.temperature_2m[i]),wind:Math.round(h.wind_speed_10m[i]),sky:WMO[h.weather_code[i]]||'',rain0:R[0].r,rain,amt:R.reduce((x,y)=>x+y.a,0),
      gust:Math.round(Math.max(...R.map(x=>x.g))),code:code!=null?code:h.weather_code[i],wetAt:wet&&wet!==R[0]?wet.t:null};
    return true; }catch(e){ return false; }
}
// "Rain 93%", "Rain by 9 PM (80%)", "Storms 60%": the wet part of a forecast, or '' under 30%
function wxWet(w){
  if(!w||!(w.rain>=30)) return ''; const c=w.code;
  const what=[95,96,99].includes(c)?'⚡ Storms':[56,57,66,67].includes(c)?'🧊 Ice':[71,73,75,77,85,86].includes(c)?'❄️ Snow':'🌧️ Rain';
  const amt=w.amt>=.05&&!/Snow|Ice/.test(what)?`, about ${w.amt<.1?w.amt.toFixed(2):w.amt.toFixed(1)} in`:'';
  return w.wetAt?`${what} by ${new Date(w.wetAt).toLocaleTimeString([], {hour:'numeric'})} (${w.rain}%${amt})`:`${what} ${w.rain}%${amt}`;
}
const wxSky=w=>w.rain>=50?'':w.sky;
// one line for the closed cards; colored when it's worth knowing before a bet
async function enrich(tok){   // Dec 29 2026: the bowl page holds 47 games, so its cards never got a forecast; games in the next three days do now
  const evs=S.events; const small=evs.length<=16;
  const jobs=[];
  for(const g of evs){
    const big=evs.length>40, key=!big||S.open.has(g.id)||(g.away.rank>0&&g.away.rank<=25)||(g.home.rank>0&&g.home.rank<=25)||!!findPick(g)||(S.filter!=='all'&&visible(g));
    if((g.state==='in'&&key)||S.open.has(g.id)||small||missCand(g)) jobs.push(()=>loadSummary(g).then(ch=>ch&&tok===S.token&&repaint(g.id)));
    if(evs.length<=40||S.open.has(g.id)||(g.state!=='post'&&g.date-Date.now()<3*864e5&&(visible(g)||!!findPick(g)))) jobs.push(()=>loadWx(g).then(ch=>{ if(ch&&tok===S.token){ repaint(g.id); renderAlerts(); } }));
  }
  let i=0; const run=async()=>{while(i<jobs.length&&tok===S.token){const j=jobs[i++]; try{await j()}catch(e){}}};
  await Promise.all([run(),run(),run(),run()]);
}
function repaint(id){ const g=S.events.find(x=>x.id===id); if(g) liveFix(g); const el=document.querySelector('[data-id="'+id+'"]'); if(g&&el&&visible(g)){ const h=card(g); if(el.__h!==h) el.replaceWith(htmlNode('g'+id,h)); } if(S.open.has(id)){ loadWavs(id); loadH2H(id); } }
function htmlNode(key,html){ const t=document.createElement('template'); t.innerHTML=html.trim(); const n=t.content.firstElementChild; n.dataset.k=key; n.__h=html; return n; }
// Keyed patch of #games: unchanged blocks stay as they are, changed ones are swapped, order is fixed up.
function patchGames(parts){
  const box=$('games'); const old=new Map(); [...box.children].forEach(el=>{ if(el.dataset.k) old.set(el.dataset.k,el); else el.remove(); });
  let prev=null;
  for(const [k,html] of parts){ if(!html) continue;
    let el=old.get(k);
    if(el){ old.delete(k); if(el.__h!==html){ const nu=htmlNode(k,html); el.replaceWith(nu); el=nu; } }
    else el=htmlNode(k,html);
    const want=prev?prev.nextElementSibling:box.firstElementChild; if(want!==el) box.insertBefore(el,want);
    prev=el; }
  old.forEach(el=>el.remove());
}

/* Dec 17 2026: List view day headers ("Today · Thu, Dec 17 · 6 games") above each day's games */
function nxDayLbl(d){ const k=ymd(d), t=new Date(), y=new Date(t); y.setDate(t.getDate()-1); const tm=new Date(t); tm.setDate(t.getDate()+1);
  const rel=k===ymd(t)?'Today':k===ymd(tm)?'Tomorrow':k===ymd(y)?'Yesterday':'';
  const full=d.toLocaleDateString([], {weekday:rel?'short':'long',month:'short',day:'numeric'});
  return rel?`<b>${rel}</b><span>${esc(full)}</span>`:`<b>${esc(full)}</b>`; }
function nxDayParts(gs){ const out=[]; let cur=null;
  for(const g of gs){ const k=ymd(g.date); if(k!==cur){ cur=k; const n=gs.filter(x=>ymd(x.date)===k), lv=n.filter(x=>x.state==='in').length;
      out.push(['day'+k,`<h3 class="nx-dayh">${nxDayLbl(g.date)}<em>${n.length} game${n.length>1?'s':''}${lv?` · <i>${lv} live</i>`:''}</em></h3>`]); }
    out.push(['g'+g.id,card(g)]); }
  return out; }
/* Dec 19 2026 (the owner: "todays games on the page and the other games by using the week selector"): week sports (NFL, college football)
   open on today. The other days of that week are buttons beside the week arrows; All week shows everything. No games today: the next
   day that has some. Other weeks open on All week. A filter or a search looks through the whole week unless a day was tapped.
   S.wkDay: null = automatic, 'all', or YYYYMMDD. A game still being played always counts as today's (late starts run past midnight). */
S.wkDay=null; S.wkCur=null;
const wkKey=()=>(S.seasontype||'')+'|'+S.weekNum;
const wkNow=()=>S.week==null||wkKey()===S.wkCur;
const gDay=g=>g.state==='in'?ymd(new Date()):ymd(g.date);
const wkLong=()=>{ const D=wkDays(); return D.length>1&&parseYmd(D[D.length-1])-parseYmd(D[0])>8*864e5; };   // bowl season: ESPN files every bowl, mid-December to late January, under one week
const wkDays=()=>[...new Set(S.events.map(gDay))].sort();
function wkSel(){ const L=LEAGUES[S.league]; if(!L||L.nav!=='week'||!S.events.length) return 'all';
  const D=wkDays(); if(S.wkDay==='all'||D.includes(S.wkDay)) return S.wkDay;
  if(S.filter!=='all'||S.q||!wkNow()) return 'all';
  const t=ymd(new Date()); return D.find(d=>d>=t)||D[D.length-1]; }
function wkShow(id){ const g=S.events.find(x=>x.id===id); if(g&&wkSel()!=='all'&&gDay(g)!==wkSel()) S.wkDay=gDay(g); }   // jumping to a game opens its day
function wkBar(){ const row=document.querySelector('header.bar .mrow'); if(!row) return; let el=$('wkdays');
  if(!el){ el=document.createElement('div'); el.id='wkdays'; el.setAttribute('role','group'); el.setAttribute('aria-label','Day'); row.appendChild(el); }
  const L=LEAGUES[S.league], D=L&&L.nav==='week'?wkDays():[], sel=wkSel(), t=ymd(new Date()); el.hidden=!D.length; if(!D.length){ el.innerHTML=''; el.__h=''; return; }
  const b=(k,lab,n,on,live,full)=>`<button type="button" data-wkd="${k}" aria-pressed="${on}" aria-label="${esc(full)}, ${n} game${n===1?'':'s'}">${live?'<i></i>':''}${lab}</button>`;
  const h=(wkNow()?'':'<button type="button" data-wkd="now" aria-pressed="false">Today</button>')
    +b('all',wkLong()?'All bowls':'All week',S.events.length,sel==='all',false,wkLong()?'Every bowl':'Whole week')
    +D.map(d=>{ const gs=S.events.filter(g=>gDay(g)===d), x=parseYmd(d), full=x.toLocaleDateString([], {weekday:'long',month:'long',day:'numeric'}); return b(d,d===t?'Today':x.toLocaleDateString([], {weekday:'short'})+' '+(x.getMonth()!==parseYmd(D[0]).getMonth()?x.toLocaleDateString([], {month:'short'})+' ':'')+x.getDate(),gs.length,d===sel,gs.some(g=>g.state==='in'),full); }).join('');
  if(el.__h!==h){ el.innerHTML=h; el.__h=h; const on=el.querySelector('[aria-pressed="true"]'); if(on) el.scrollLeft=on.offsetLeft-el.offsetLeft-(el.clientWidth-on.offsetWidth)/2; } }
document.addEventListener('click',e=>{ const t=e.target.closest('[data-wkd]'); if(!t) return; if(t.dataset.wkd==='now'){ $('today').onclick(); return; }
  S.wkDay=t.dataset.wkd; render(); window.scrollTo(0,0); });
/* ---------- render ---------- */
function matchGame(g,q){
  const hay=[g.home.full,g.home.abbr,g.home.loc,g.home.name,g.away.full,g.away.abbr,g.away.loc,g.away.name];
  const s=S.sum[g.id];
  if(s){ (s.top||[]).forEach(t=>t.players.forEach(p=>hay.push(p.name))); (s.leaders||[]).forEach(t=>t.cats.forEach(c=>hay.push(c.who))); (s.inj||[]).forEach(t=>t.list.forEach(i=>hay.push(i.name))); }
  return hay.some(h=>h&&String(h).toLowerCase().includes(q));
}
function visible(g){ if(S.q&&!matchGame(g,S.q)) return false; const p=findPick(g);
  if(S.league==='cbb'&&!S.q&&cbScope()==='top'&&!S.open.has(g.id)&&!cbKeep('cbb',g)&&S.events.some(x=>cbKeep('cbb',x))) return false;
  switch(S.filter){case 'live':return g.state==='in';case 'top':return (g.away.rank>0&&g.away.rank<=25)||(g.home.rank>0&&g.home.rank<=25);case 'best':return !!(p&&p.best);case 'bp':return !!(p&&p.bestOld);case 'fav':return isFav(S.league,g.away)||isFav(S.league,g.home);case 'dis':return !!(p&&(p.agrees===false||p.followed));case 'picked':return !!p;default:return true;} }
/* Dec 14 2026: page history (see NAV_OK above) */
function navScr(){ if(!S.navScroll){ try{ S.navScroll=JSON.parse(sessionStorage.getItem('mgc_navscroll')||'{}'); }catch(e){ S.navScroll={}; } } return S.navScroll; }
function navRoute(){ return '#/'+S.league+(S.league==='arena'&&S.ar&&S.ar.sel?'/'+encodeURIComponent(S.ar.sel):S.league==='war'&&S.warSub?'/'+S.warSub:''); }
function navBackBtn(){ const b=$('navback'); if(!b) return; const d=(history.state&&history.state.d)||0; b.hidden=!d; document.documentElement.classList.toggle('navb',!!d); }
function navSync(){
  if(S.navLock||S.league==='team') return; const r=navRoute(), st=history.state||{};
  if(location.hash===r){ if(!st.r){ try{ history.replaceState({r,d:0},'',r); }catch(e){} } S.navInit=true; navBackBtn(); return; }   // Jan 1 2027: navInit was left off here, so the first move off a page opened by its address replaced it and Back skipped it
  const same=st.r&&st.r.split('/')[1]===r.split('/')[1];
  if(st.ov){ navScr()[location.hash]=window.scrollY; try{ sessionStorage.setItem('mgc_navscroll',JSON.stringify(S.navScroll)); history.replaceState({r,d:same?st.d||0:(st.d||0)+1},'',r); }catch(e){} window.scrollTo(0,0); requestAnimationFrame(()=>window.scrollTo(0,0)); S.navInit=true; navBackBtn(); return; }   // picked from the menu: its own entry becomes the new page
  try{ if(!S.navInit||same) history.replaceState({r,d:st.d||0},'',r);
    else { navScr()[location.hash]=window.scrollY; try{ sessionStorage.setItem('mgc_navscroll',JSON.stringify(S.navScroll)); }catch(e){} history.pushState({r,d:(st.d||0)+1},'',r); window.scrollTo(0,0); requestAnimationFrame(()=>window.scrollTo(0,0)); } }catch(e){}   // Dec 15 2026 (the owner): a new page opens at its top
  S.navInit=true; navBackBtn();
}
function teamPop(){   // Dec 28 2026: in and out of team pages, keeping the day, the open cards and the place on the page
  const st=history.state||{}, was=S.league==='team'; if(!st.tm&&!(was&&S.teamBack&&S.teamBack!=='team')) return false;
  if(st.tm){ if(S.league!=='team') S.teamBack=st.tb||S.league; S.team=st.tm; S.teamCtx=null; S.tsTab=''; S.league='team'; }
  else if(navParse(location.hash)&&navParse(location.hash).lg!==S.teamBack) return false; else S.league=S.teamBack;
  S.navLock=true; setMenu(false); render(); openView(); S.navLock=false; navBackBtn();
  const y=st.ty||0; window.scrollTo(0,y); if(y) [60,300,900].forEach(t=>setTimeout(()=>{ if(Math.abs(window.scrollY-y)>40&&document.documentElement.scrollHeight>y) window.scrollTo(0,y); },t));
  return true;
}
window.addEventListener('popstate',()=>{
  if(teamPop()) return;
  const r=navParse(location.hash); if(!r||!NAV_OK(r.lg)) return;
  S.navLock=true; setMenu(false);
  if(r.lg==='arena'&&r.sub&&S.ar){ if(S.ar.sel!==r.sub){ S.ar.rzOn=null; S.ar.rzPick=true; } S.ar.sel=r.sub; store.set('arsel',r.sub); }
  if(r.lg==='war') S.warSub=r.sub||'';
  if(r.lg!==S.league){ S.league=r.lg; store.set('league',S.league); S.token++; clearTimeout(S.timer); S.events=[]; S.evTok=-1; S.date=null; S.week=null; S.wkDay=null; S.seasontype=null; S.weekNum=null; S.open.clear(); warBack(r.lg); render(); openView(); }
  else if(r.lg==='arena'){ renderArena(); loadArena(true); }
  else if(r.lg==='war') renderWar();
  S.navLock=false; navBackBtn();
  const y=navScr()[location.hash]||0; window.scrollTo(0,0); if(y) [80,400,900,1600].forEach(t=>setTimeout(()=>{ if(Math.abs(window.scrollY-y)>40&&document.documentElement.scrollHeight>y) window.scrollTo(0,y); },t));   // content may still be loading
});
document.addEventListener('click',e=>{ if(e.target.closest('#navback')){ e.preventDefault(); history.back(); } });
function render(){
  navSync();
  { const fc=document.querySelector('[data-f="fav"]'); if(fc) fc.hidden=!Object.keys(S.fav||{}).length; if(S.league==='cfb'||S.league==='home'||S.league==='stars') loadBowl(); }
  const _tb=$('tabs');
  $('tabs').innerHTML=menuHTML();
  nxChrome();
  setCurLbl();
  const isH=S.league==='home'||S.league==='ufc'||S.league==='pga'||S.league==='hist'||S.league==='stars'||S.league==='mv'||S.league==='lines'||S.league==='odds'||S.league==='ranks'||S.league==='bracket'||S.league==='team'||S.league==='status'||S.league==='arena'||S.league==='props'||S.league==='war'||S.league==='new';
  Retro.apply();
  document.documentElement.classList.toggle('fp',S.league==='home'||S.league==='bracket'||S.league==='arena');   // Dec 27 2026: Home, Brackets and the Arena are set like an old newspaper on the dashboard's navy
  ['row2','navbox','summary','note','err','games','alerts'].forEach(id=>{$(id).hidden=isH}); $('hist').hidden=!isH; renderTicker(); syncBarH(); // header height changes between Home and a sport
  wkBar();
  if(isH){ if(S.league==='home') renderHome(); else if(S.league==='ufc') renderUFC(); else if(S.league==='pga') renderPGA(); else if(S.league==='stars') renderStars(); else if(S.league==='mv') renderMV(); else if(S.league==='lines') renderLines(); else if(S.league==='team') renderTeam(); else if(S.league==='status') renderStatus(); else if(S.league==='odds') renderOdds(); else if(S.league==='ranks') renderRanks(); else if(S.league==='bracket') renderBracket(); else if(S.league==='arena') renderArena(); else if(S.league==='props') renderProps(); else if(S.league==='war') renderWar(); else if(S.league==='new') renderNew(); else renderHistory(); return; }
  const L=LEAGUES[S.league];
  $('navlbl').title=''; $('navlbl').textContent=L.nav==='day'?parseYmd(S.date||ymd(new Date())).toLocaleDateString([], {weekday:'short',month:'short',day:'numeric'}):(S.weekNum!=null?'Week '+S.weekNum:'This week');
  document.querySelectorAll('.fchip[data-f]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.f===S.filter)));
  $('err').innerHTML=S.err?errHTML(S.err):'';
  // summary
  const evs=S.events; const live=evs.filter(g=>g.state==='in').length; const rec={su:[0,0],ats:[0,0],tot:[0,0]}; let picked=0,best=0,bestW=0,bestDone=0;
  for(const g of evs){const p=findPick(g); if(!p) continue; picked++; if(p.best) best++;
    if(g.state==='post'){const r=grade(g,p); for(const k of ['su','ats','tot']){ if(r[k]==='win') rec[k][0]++; else if(r[k]==='loss') rec[k][1]++; }
      if(p.best&&(r.ats==='win'||r.ats==='loss')){bestDone++; if(r.ats==='win') bestW++;}}}
  $('summary').innerHTML=stripHTML([   // Dec 19 2026: game/live counts dropped, the day headers already show them
    [recTxt(rec.su),'straight up',recCls(rec.su)],[recTxt(rec.ats),'ATS',recCls(rec.ats)],[recTxt(rec.tot),'totals',recCls(rec.tot)],[bestDone?`${bestW}\u2013${bestDone-bestW}`:null,'\u2605 ATS',bestDone?(bestW*2>bestDone?'good':bestW*2<bestDone?'bad':''):'']]);
  const P=picksBlock();
  // Dec 4 2026: ESPN and the picks sheet can number weeks differently (CFB: ESPN Week 14 = sheet "Week 15").
  // When this week's games carry picks from a sheet with another number, show both so they line up.
  if(L.nav==='week'&&S.weekNum!=null&&picked&&P){ const wm=/Week\s*(\d+)/i.exec(P.sheet||''); if(wm&&+wm[1]!==S.weekNum){ $('navlbl').innerHTML=`Week ${S.weekNum}<small style="display:block;font-size:11px;font-weight:500;letter-spacing:0;opacity:.7">sheet: Week ${wm[1]}</small>`; $('navlbl').title=`ESPN calls this Week ${S.weekNum}; the model sheet calls it Week ${wm[1]}`; } }
  $('note').innerHTML=NOODDS?'<span>ESPN · Open-Meteo</span>':P&&P.games&&P.games.length?`<span><a href="${esc(P.url)}" target="_blank" rel="noopener">${esc(P.sheet)}</a> · ESPN · Open-Meteo</span>`:`<span>No model picks loaded for ${esc(L.label)} · ESPN · Open-Meteo</span>`;
  // live first, then green top plays, purple best payouts, other ★ picks, the rest, finals last; kickoff order within each
  // Dec 2 2026: the owner wants tip-time order. Live first, then upcoming by start time, finals last; green/purple boxes still mark the standouts.
  const grp=g=>g.state==='in'?0:g.state==='post'?2:1;
  // Dec 17 2026 (the owner): My teams no longer pinned to the top (the My teams filter stays). List view groups games by day:
  // days in order, and within a day live first, then upcoming by start time, finals last.
  const listV=true, dk=g=>ymd(g.date);
  const day=wkSel(), shown=evs.filter(g=>(day==='all'||gDay(g)===day)&&visible(g)).sort((a,b)=>(listV&&dk(a)!==dk(b)?a.date-b.date:0)||grp(a)-grp(b)||a.date-b.date);
  renderAlerts();
  // Dec 4 2026: patch the board instead of rebuilding it, so a refresh only touches cards that changed
  // (taps mid-refresh no longer land on a card that's being thrown away).
  patchGames([['cbscope',cbScopeHTML(evs)],['moved',movedHTML()],['pnote',pendingNote(evs)],['cfpstrip',cfpStrip()]].concat(shown.length?(listV?nxDayParts(shown):shown.map(g=>['g'+g.id,card(g)])):(S.league==='cbase'&&!evs.length&&S.evTok>=0?[['cbtop',cbaseTop()]]:[]).concat([['empty',`<div class="empty">${evs.length?S.league==='cbb'&&cbScope()==='top'&&S.filter!=='all'&&evs.some(g=>cbKeep('cbb',g))?'No Top 25 games match this filter. Tap All D1 to check the rest.':'No games match this filter.':S.err?'Waiting for ESPN…':(S.evTok==null||S.evTok<0)?'Loading games…':`No ${esc(L.label)} games on this ${L.nav==='day'?'date':'week'}. Use the arrows to look ahead or back.`}</div>`]])).concat([['lvstrip',lvStrip(evs)],['ssnote',ssNote(evs)]]));   // Jan 1 2027: games first, the notes about the model under them
}
// Dec 4 2026: when today's games have no model picks yet, say when they usually land instead of looking broken.
// Jan 1 2027: the times come from the jobs' own UTC clock (cbb.yml, nba.yml, nhl.yml, mlb.yml, cbase.yml) plus the next publish run, so they stay right when the clocks change.
const ctOff=()=>{ const d=new Date(), at=z=>new Date(d.toLocaleString('en-US',{timeZone:z})); return Math.round((at('UTC')-at('America/Chicago'))/36e5); };   // 6 in winter, 5 in summer
const ctAt=u=>{ const m=Math.round((u-ctOff())*60), h=Math.floor(m/60); return `${h%12||12}:${pad(m%60)} ${h<12?'AM':'PM'}`; };
const PICK_ETA={nba:{u:21+2/3,txt:()=>`around ${ctAt(21+2/3)} CT (games before 4 PM: around ${ctAt(16+2/3)}), with early ones the night before`},cbb:{u:14+2/3},nhl:{u:15+2/3},mlb:{u:15+1/6},cbase:{u:14+2/3},
  nfl:{txt:()=>'Wednesday morning, with a Saturday update'},cfb:{txt:()=>'Thursday morning'}};
function pendingNote(evs){
  if(NOODDS) return '';
  const e=PICK_ETA[S.league]; if(!e) return '';
  const up=evs.filter(g=>g.state==='pre'); if(!up.length||evs.some(g=>findPick(g))) return '';
  if(S.dataFail&&S.dataFail.has('data/picks.json')) return `<div class="pnote late"><b>Couldn’t load model picks</b><span>The picks file didn’t download (connection or site problem), so this isn’t the model running late. Retrying every 30 seconds; scores, lines and weather below are still live.</span></div>`;
  if(LEAGUES[S.league]&&LEAGUES[S.league].nav==='day'&&S.date&&S.date!==ymd(new Date())) return '';
  const ct=new Date(new Date().toLocaleString('en-US',{timeZone:'America/Chicago'})); const h=ct.getHours()+ct.getMinutes()/60;
  const late=e.u!=null&&h>e.u-ctOff()+1.25, txt=e.txt?e.txt():`around ${ctAt(e.u)} CT`;
  return `<div class="pnote${late?' late':''}"><b>${late?'Model picks are running late':'Model picks aren’t in yet'}</b><span>${late?'They normally post '+esc(txt)+'. Check <i>System status</i> in the menu, or ask Claude to run the model.':'They post '+esc(txt)+'. Scores, lines and weather below are live now.'}</span></div>`;
}
function trow(t,g,p){
  const won=g.state==='post'&&t.winner===false&&(g.home.winner===true||g.away.winner===true); // a draw greys out neither side
  const isPick=p&&teamIs(p.pick,t);
  const rk=t.rank&&t.rank<=25?`<span class="rk">#${t.rank}</span>`:'';
  const side=(t.id&&g.home&&g.home.id&&String(t.id)===String(g.home.id))?'home':'away';
  const m=myCheck(S.league,g); const mine=!MY_PICKS_OFF&&!!m&&m.side===side;
  // Dec 4 2026: "Make this your pick" buttons removed from cards (MY_PICKS_OFF); the code stays for an easy restore
  const dot=MY_PICKS_OFF?'':g.state==='pre'?`<button class="pickdot ${mine?'on':''}" type="button" data-my="${S.league}|${g.id}|${side}" aria-pressed="${mine}" title="${mine?'Remove your pick':'Make this your pick'}" aria-label="${mine?'Remove your pick':'Pick '+esc(t.short||t.name||'')}">${mine?'\u2713':'+'}</button>`:'';
  const badge=!MY_PICKS_OFF&&mine&&g.state!=='pre'?`<span class="mypk ${m.res||''}">Your pick${m.res?' '+m.res:''}</span>`:'';
  return `<div class="trow ${won?'lose':''} ${mine?'mine':''}">${t.logo?`<img src="${esc(t.logo)}" alt="" loading="lazy">`:'<span></span>'}<div class="tname">${rk}<button class="tlink" type="button" data-team="${esc(S.league)}|${esc(t.id||'')}|${esc(t.abbr||'')}|${esc(t.short||t.full||t.name||'')}" title="Team page"><b>${esc(t.short||t.full||t.name)}</b></button>${isFav(S.league,t)?'<span class="favm" title="Your team">⭐</span>':''}${t.record?`<span class="rec">${esc(t.record)}</span>`:''}${isPick?'<span class="pk">Model pick</span>':''}${badge}</div><div class="score">${g.state==='pre'?dot:g.state==='in'?liveScore(t,g,side):esc(t.score??'')}</div></div>`;
}
function liveScore(t,g,side){
  const other=side==='home'?g.away:g.home, trail=(+t.score||0)<(+other.score||0);
  const poss=g.situation&&g.situation.possession&&String(g.situation.possession)===String(t.id);
  const c=S.chg[g.id], fresh=c&&c.side===side&&Date.now()-c.t<9000;
  return `${poss?'<i class="poss" title="Has the ball"></i>':''}${fresh?`<span class="bump">+${c.d}</span>`:''}<span class="${trail?'trail':''}${fresh?' flash':''}">${esc(t.score??'')}</span>`;
}
function wpHTML(g){
  const s=S.sum[g.id]; if(!s) return ''; let h=null, lbl='';
  if(g.state==='in'&&s.wp&&s.wp.length){h=s.wp[s.wp.length-1]; lbl='Live win probability';}
  else if(g.state==='pre'&&s.pre!=null){h=s.pre; lbl='ESPN projection';}
  if(h==null) return ''; const hp=Math.round(h*100), ap=100-hp;
  return `<div class="wp"><div class="lab"><span>${esc(g.away.abbr)} ${ap}%</span><span>${lbl}</span><span>${esc(g.home.abbr)} ${hp}%</span></div><div class="track"><div class="a" style="width:${ap}%"></div><div class="h" style="width:${hp}%"></div></div></div>`;
}
function sitHTML(g){
  if(g.state!=='in') return ''; const s=g.situation||{}; const sm=S.sum[g.id];
  const poss=s.possession?(s.possession===g.home.id?g.home.abbr:s.possession===g.away.id?g.away.abbr:''):'';
  const dd=s.downDistanceText||s.shortDownDistanceText||'';
  const last=(s.lastPlay&&s.lastPlay.text)||(sm&&sm.last)||'';
  if(!dd&&!last) return '';
  return `<div class="sit">${poss||dd?`<b>${esc([poss&&poss+' ball',dd].filter(Boolean).join(' · '))}</b>${s.isRedZone?' · Red zone':''}<br>`:''}${last?`<span class="muted">${esc(last.length>160?last.slice(0,157)+'…':last)}</span>`:''}</div>`;
}
/* ======================= Dec 12 2026 (evening): money tools =======================
   Bet log ("My bets"), good-down-to prices, stake sizer, bowl opt-out hold, second-opinion chip,
   followed teams. Bets, bankroll and followed teams live on this device only (localStorage). */
const sgnN=n=>n==null||isNaN(n)?'':Math.abs(n)<0.05?'PK':(n>0?'+':'')+(+n);
const halfUp=x=>Math.ceil(x*2-1e-9)/2, halfDn=x=>Math.floor(x*2+1e-9)/2;
const sideNum=txt=>{ const m=/^(.*\S)\s+([+-]?\d+(?:\.\d+)?)$/.exec(String(txt||'').trim()); return m?{team:m[1],n:parseFloat(m[2])}:null; };
const bankroll=()=>{ const v=+store.get('bankroll'); return v>0?v:null; };

/* ---- 2. good-down-to prices ---- */
function valueLimit(p){   // ★ value pick: the worst number where the model is still the rule's gap off the line
  const v=p&&p.value, s=v&&sideNum(v.side); if(!s||v.gap==null) return null;
  return {team:s.team,n:s.n,worst:halfUp(s.n-(+v.gap-(v.min!=null?+v.min:5)))};
}
function leanLimit(p,lg){ // college total lean (games picked before Jan 1 2027; no totals lean is published since)
  if(lg!=='cbb'||!p||!p.lean||p.fTotal==null||p.total==null) return null; const f=+p.fTotal, t=+p.total;
  if(isNaN(f)||isNaN(t)||Math.abs(f-t)<6) return null;
  return f>t?{over:true,t,worst:halfDn(f-6)}:{over:false,t,worst:halfUp(f+6)};
}
// straight-up chance for the pick: the card's win % is already the market's no-vig % nudged by only as much
// model as has earned it (model_eval w_use), so it's the honest number to price against
/* ---- 3. stake sizer: quarter Kelly, capped at 2% (proven rules; spread rules never star while testing) ---- */
function curSideLine(g,team){ const h=homeSpreadFrom((g.odds||{}).details,g), s=sideOf(team,g); return h==null||!s?null:s==='home'?h:-h; }
function priceRows(g,p,lg){   // extra rows for the model block
  const rows=[]; if(!p||g.state==='post') return rows;
  const vl=p.best&&valueLimit(p);
  if(vl){ const cur=curSideLine(g,vl.team), ok=cur==null?null:cur>=vl.worst-1e-9;
    rows.push(['Good to',`<b>${esc(vl.team)} ${sgnN(vl.worst)}</b> or better${cur!=null?` <span class="${ok?'good':'bad'}">· now ${sgnN(cur)} ${ok?'✓':'✗ past it'}</span>`:''}`,'']); }
  const ll=leanLimit(p,lg);
  if(ll){ const cur=(g.odds||{}).overUnder!=null?+g.odds.overUnder:null, ok=cur==null?null:ll.over?cur<=ll.worst:cur>=ll.worst;
    rows.push(['Total',`<b>${ll.over?'Over':'Under'}</b> good to <b>${ll.worst}</b>${cur!=null?` <span class="${ok?'good':'bad'}">· now ${cur} ${ok?'✓':'✗'}</span>`:''}`,'']); }
  return rows;
}

/* ---- 5. second opinion: ESPN's pregame projection, once the card's details have loaded ---- */
function espnChip(g,p){
  const s=S.sum&&S.sum[g.id]; if(!p||!s||s.pre==null||g.state!=='pre'||!(p.best||p.bestOld)) return '';
  const pickHome=teamIs(p.pick,g.home), ep=100*(pickHome?s.pre:1-s.pre);
  if(p.best&&p.value){ const vt=sideNum(p.value.side), vHome=vt&&sideOf(vt.team,g)==='home', ev=100*(vHome?s.pre:1-s.pre),
      mk=p.mkt!=null?+p.mkt:p.vegas!=null?+p.vegas:null, mv=mk==null?null:(teamIs(p.pick,vHome?g.home:g.away)?mk:100-mk);
    if(mv==null) return ''; const ag=ev>mv;
    return `<span class="esp ${ag?'ag':'dg'}" title="ESPN gives ${esc(vt.team)} ${ev.toFixed(0)}% vs the market's ${mv.toFixed(0)}%">ESPN ${ag?'agrees':'disagrees'}</span>`; }
  const ag=ep>50; return `<span class="esp ${ag?'ag':'dg'}" title="ESPN projection: ${esc(p.pick)} ${ep.toFixed(0)}%">ESPN ${ag?'agrees':'disagrees'} · ${ep.toFixed(0)}%</span>`;
}

/* ---- 4. bowl opt-outs ---- */
S.bowlOk=(()=>{ try{ return JSON.parse(store.get('bowlOk')||'{}')||{}; }catch(e){ return {}; } })();
function loadBowl(){
  if(S.bowlAt&&Date.now()-S.bowlAt<15*60e3) return; S.bowlAt=Date.now();
  fetch('data/cfb/bowl_watch.json',{cache:'no-cache'}).then(r=>r.ok?r.json():null).then(j=>{ if(j&&j.games){ S.bowl=j; if(S.league==='cfb'||S.league==='home'||S.league==='stars') render(); } }).catch(()=>{});
}
function bowlInfo(g,lg){ if(lg!=='cfb'||!g) return null; const B=S.bowl&&S.bowl.games&&S.bowl.games[g.id]; if(B) return B; return g.stype===3?{items:[],name:g.note||'Bowl game'}:null; }
function bowlHold(g,lg,p){ const b=bowlInfo(g,lg); return !!(b&&p&&(p.best||p.bestOld)&&g.state==='pre'&&!S.bowlOk[g.id]); }
function bowlHTML(g,lg,p){
  const b=bowlInfo(g,lg); if(!b||g.state==='post') return '';
  const hold=bowlHold(g,lg,p), has=p&&(p.best||p.bestOld), ic={optout:'\u{1F6AA}',portal:'\u{1F501}',coach:'\u{1F9E2}',injury:'\u{1F691}'};
  return `<div class="bowl${hold?' hold':''}"><b>${hold?'⏸ Pick on hold: check opt-outs':'\u{1F3C8} Bowl watch'}</b>
    <p class="muted">The model doesn't know who's sitting out, transferring or changing coaches. ${b.items.length?'ESPN headlines:':'No opt-out, portal or coaching headlines on ESPN yet.'}</p>
    ${b.items.length?`<ul>${b.items.slice(0,6).map(i=>`<li>${ic[i.kind]||'•'} <b>${esc(i.team)}</b> ${i.link?`<a href="${esc(i.link)}" target="_blank" rel="noopener">${esc(i.h)}</a>`:esc(i.h)} <span class="muted">${esc(i.d)}</span></li>`).join('')}</ul>`:''}
    ${has?(hold?`<button class="btn" type="button" data-bowlok="${esc(g.id)}">Checked, keep the pick</button>`:`<span class="muted">You checked this one. <button class="linkbtn" type="button" data-bowlok="${esc(g.id)}" data-undo="1">Put it back on hold</button></span>`):''}</div>`;
}

/* ---- 10. followed teams ---- */
S.fav=(()=>{ try{ return JSON.parse(store.get('fav')||'{}')||{}; }catch(e){ return {}; } })();
const isFav=(lg,t)=>!!(t&&t.id&&S.fav[lg+'|'+t.id]);
function favToggle(lg,id,abbr,name){ const k=lg+'|'+id; if(S.fav[k]) delete S.fav[k]; else S.fav[k]={lg,id,abbr,name}; store.set('fav',JSON.stringify(S.fav)); }
function favBtns(lg,g){ return [g.away,g.home].filter(t=>t&&t.id).map(t=>`<button class="act-b" type="button" data-fav="${esc(lg)}|${esc(t.id)}|${esc(t.abbr||'')}|${esc(t.short||t.name||'')}">${isFav(lg,t)?'⭐ Following':'☆ Follow'} ${esc(t.abbr||t.short||'')}</button>`).join(''); }

/* ---- 1. bet log ---- */
document.addEventListener('click',e=>{
  const t=e.target.closest('[data-fav],[data-bowlok]'); if(!t) return;
  const d=t.dataset;
  if(d.fav){ const [lg,id,ab,nm]=d.fav.split('|'); favToggle(lg,id,ab,nm); render(); return; }
  if(d.bowlok){ if(d.undo) delete S.bowlOk[d.bowlok]; else S.bowlOk[d.bowlok]=Date.now(); store.set('bowlOk',JSON.stringify(S.bowlOk)); render(); return; }
});

/* ---- 6. Track record: when to bet + second opinion ---- */
function timingHTML(op){
  const E=S.evalJson; if(!E||!E.leagues) return '';
  const rows=Object.entries(E.leagues).filter(([k,e])=>e.clv&&e.clv.n>=30).map(([k,e])=>{ const c=e.clv, el=e.early_line;
    const v=c.z>=1.96&&c.avg_pts>0?`<b class="good">Bet when the pick posts.</b> The line moves toward the model ${c.beat_pct}% of the time (${c.beat}–${c.lost}), +${c.avg_pts} pts on average by the close.`
      :c.z<=-1.96?`<b class="bad">Wait.</b> The line tends to move against the pick (${c.beat}–${c.lost}).`
      :`<b>No timing edge yet.</b> Moved toward the pick ${c.beat_pct}% (${c.beat}–${c.lost}), avg ${c.avg_pts>0?'+':''}${c.avg_pts} pts.`;
    const ex=el&&el.n?`<div class="muted">${esc(el.line)}: ${el.n} games · ${el.clv&&el.clv.beat_pct!=null?`moved toward the pick ${el.clv.beat_pct}% (avg ${el.clv.avg_pts>0?'+':''}${el.clv.avg_pts} pts)`:'no line moves yet'}${el.ats?` · ATS ${el.ats.w}–${el.ats.l}`:''}</div>`
      :(k==='cbb'||k==='nba')?`<div class="muted">${k==='cbb'?'Night-before (8:40 PM)':'Morning (~10 AM)'} numbers: collecting since Dec 12, useful after about 2 weeks.</div>`:'';
    return `<div class="mk-row"><div><b>${esc(HLG[k]||k.toUpperCase())}</b> <span class="muted">· pick time vs close, ${c.n} games</span></div><div>${v}</div>${ex}</div>`; });
  if(!rows.length) return '';
  return `<details class="panel hdeet" data-hs="timing"${op('timing')}><summary><div><h3>⏱ When to bet</h3><p class="sub">Does the line move toward the model after the pick posts? If so, betting early beats waiting.</p></div></summary><div class="dbody"><div class="mk-list">${rows.join('')}</div>
    <p class="muted" style="font-size:12px">CLV = how many points the line moved your way between the pick and the close.</p></div></details>`;
}
function loadBpi(){ if(S.bpiAt&&Date.now()-S.bpiAt<15*60e3) return; S.bpiAt=Date.now();
  fetch('data/bpi/summary.json',{cache:'no-cache'}).then(r=>r.ok?r.json():null).then(j=>{ if(j){ S.bpiSum=j; if(S.league==='hist') renderHistory(); } }).catch(()=>{}); }
function bpiHTML(op){
  loadBpi(); const B=S.bpiSum; if(!B) return '';
  const r=x=>x&&x.w+x.l?`${x.w}–${x.l} <span class="muted">(${x.pct}%)</span>`:'<span class="muted">none graded yet</span>';
  return `<details class="panel hdeet" data-hs="bpi"${op('bpi')}><summary><div><h3>\u{1F9ED} Second opinion: ESPN</h3><p class="sub">Do picks do better when ESPN's own model (BPI / FPI) agrees? ${B.logged} picks logged since Dec 12.</p></div></summary><div class="dbody">
    <table class="bt-t"><tr><th></th><th>ESPN agrees</th><th>ESPN disagrees</th></tr>
      <tr><td>✓ Likely winners (straight up)</td><td>${r(B.best.agree)}</td><td>${r(B.best.disagree)}</td></tr>
      <tr><td>★ Good price (vs spread)</td><td>${r(B.value.agree)}</td><td>${r(B.value.disagree)}</td></tr></table>
    <p class="muted" style="font-size:12px">${esc(B.how||'')} If the “agrees” column keeps winning more over a few hundred picks, it becomes a filter. Until then it's a note on the card (open a game's details to see it).</p></div></details>`;
}
function modelHTML(g,p){
  if(!p) return ''; const r=grade(g,p);
  const res=x=>x?`<span class="mres ${x}">${resText(x,g.state)}</span>`:'';
  const rows=[];
  // Dec 12 2026: the % is the market's no-vig % nudged by the model (the market has been the better forecaster in
  // every league); the model's own % sits next to it.
  rows.push(['Pick',`<b>${esc(p.pick)}</b> ${p.win}%${p.pm!=null&&Math.abs(+p.pm-+p.win)>=0.5?` <span class="muted">· model ${Math.round(+p.pm)}%</span>`:''}${p.draw!=null?` <span class="muted">· draw ${Math.round(+p.draw)}%</span>`:''}${p.pmRaw!=null&&Math.abs(+p.pmRaw-+p.pm)>=0.5?` <span class="muted" title="Corrected by the model's own track record (Dec 16 self-check)">(raw ${Math.round(+p.pmRaw)}%)</span>`:''}${p.conf?` <span class="muted">· ${esc(p.conf)}</span>`:''}`,res(r.su)]);
  if(p.best&&p.value) rows.push([p.value.kind==='alert'?'\u2605 Line alert':'\u2605 Value',`<b>${esc(p.value.side)}</b> <span class="muted">· model ${p.value.gap} pts off the ${p.value.kind==='alert'?'night-before ':''}line${p.value.status==='proven'?'':' · rule still testing'}</span>`,res(r.ats)]);
  rows.push(...priceRows(g,p,S.league));   // Dec 12 2026: good-down-to numbers, fair price, stake
  // Spread & total moved to Details (Dec 2026): ~48-50% ATS and no totals edge in every backtest, so they are info only.
  // Hockey (Dec 5 2026): a points-style model line means nothing; show projected goals and the puck-line lean instead.
  const L=S.league==='nhl'?null:modelLine(g,p);
  if(S.league==='nhl'&&Array.isArray(p.proj)&&p.proj[0]!=null) rows.push(['Proj goals',`<b>${esc(g.away.abbr)} ${(+p.proj[0]).toFixed(1)} – ${esc(g.home.abbr)} ${(+p.proj[1]).toFixed(1)}</b>${p.spreadPick?` <span class="muted">· ${esc(p.spreadPick)} ${p.cover?p.cover+'%':''}</span>`:''}`,'']);
  if(L){ let delta='', big=false;
    if(L.diff!=null){ const d=Math.abs(L.diff); delta=d<0.05?'same as market':`${d.toFixed(1)} pt${d<0.95||d>=1.05?'s':''} toward ${esc(L.diff>0?L.home:L.away)}`; big=L.M*L.market<0; }
    rows.push(['Model line',`<b>${L.txt}</b>${delta?` <span class="muted delta">· ${delta}</span>`:''}`,'',big?'big':'']); }
  { const kb=kalBuy(g,p); if(kb) rows.push(['Coinbase',`<b>${kbC(kb.c)}</b> · needs ${Math.round(kb.need)}% with the 2¢ fee · edge ${kbE(kb.e)}${kb.e>=8?' <span class="muted">big gap, check the news</span>':''}`,'']); }
  { const kp=kalshiPickPct(g,p);   // Kalshi replaces the Vegas number on the card when Kalshi lists the game
    if(kp!=null) rows.push(['Kalshi',`${kp}% on pick${p.agrees===false?' · <span class="dis">Model disagrees with Vegas</span>':''}`,'']);
    else if(p.vegas!=null||p.agrees===false) rows.push(['Vegas',`${p.vegas!=null?`${p.vegas}% on pick`:''}${p.agrees===false?`${p.vegas!=null?' · ':''}<span class="dis">Model disagrees</span>`:''}`,'']); }
  return `<div class="model"><div class="m-head"><span class="m-tag">Model</span>${bowlHold(g,S.league,p)?'<span class="hold-tag">⏸ on hold</span>':`${p.best?'<span class="star">\u2605 Good price</span>':''}${p.bestOld?'<span class="bp-tag" title="High-confidence straight-up pick (the ★ before Dec 12)">✓ Likely winner</span>':''}`}${espnChip(g,p)}<span class="m-sw">${sweatChip(g,p)}</span></div>
  <div class="mgrid">${rows.map(([k,v,x,cls])=>`<span class="mk">${k}</span><span class="mval ${cls||''}">${v}</span><span>${x||''}</span>`).join('')}</div>${g.state!=='post'?topHTML(S.league,p)+valueHTML(S.league,p)+upsetPickHTML(g,p):missShortHTML(g,p)}${moveHTML(g,p)}${g.state!=='post'&&LEAGUES[S.league]?``:''}</div>`;
}
// One place for anything that should change how you read the game:
// bad weather and hurt key offensive players. Hidden once the game is final.
// Dec 4 2026 (smoother cards): one row per player, never the same injury twice. A player who turned
// Out/Doubtful after the pick gets one row tagged "after the pick"; questionable players fold into one
// row per team. At most 2 rows show on the card; the rest are counted and listed in Details.
const AL_MAX=2;
function alertRows(g){
  if(g.state==='post') return [];
  const rows=[]; const xp=findPick(g);
  const uw=upsetWatch(g,xp); if(uw) rows.push(Object.assign({pr:0},uw));
  const ki=keyInjAll(g), kn=new Set(ki.map(i=>i.name));
  const stale=stalePicks(g,xp), sn=new Set(stale.map(x=>x.n));
  stale.filter(x=>!kn.has(x.n)).forEach(x=>rows.push(Object.assign({pr:1},x)));
  ki.filter(i=>i.sev>=2).forEach(i=>{ const af=sn.has(i.name);
    rows.push({pr:af?1:2,ic:af?'⚠️':i.sev===3?'\u{1F691}':'⚠️',t:`${i.abbr} ${i.pos} ${i.sev===3?'out':'doubtful'}${af?' · after the pick':''}`,d:i.name+(i.what?` · ${i.what}`:''),cls:af?'stale':'bad'}); });
  const ww=wxWarn(g); if(ww){ const sp=ww.lab.indexOf(' '); rows.push({pr:3,ic:ww.lab.slice(0,sp),t:ww.lab.slice(sp+1),d:ww.det,cls:''}); }
  const q={}; ki.filter(i=>i.sev===1).forEach(i=>{ (q[i.abbr]=q[i.abbr]||[]).push(i); });
  Object.entries(q).forEach(([ab,l])=>rows.push({pr:4,ic:'❓',t:l.length===1?`${ab} ${l[0].pos} questionable`:`${ab}: ${l.length} questionable`,d:l.map(i=>l.length===1?i.name+(i.what?` · ${i.what}`:''):`${i.name} (${i.pos})`).join(', '),cls:''}));
  return rows.sort((a,b)=>a.pr-b.pr);
}
function alertsHTML(g){
  const rows=alertRows(g); if(!rows.length) return '';
  const more=rows.length-AL_MAX;
  return `<div class="alerts-c">${rows.slice(0,AL_MAX).map(x=>`<div class="al-row ${x.cls}"><span>${x.ic}</span><span class="al-t"><b>${esc(x.t)}</b> <span class="al-d">${esc(x.d)}</span></span></div>`).join('')}${more>0?`<button class="al-more" type="button" data-more="${g.id}" data-dtab-go="inj">+${more} more in Details</button>`:''}</div>`;
}
function wxText(g){
  if(LEAGUES[S.league].wx===false) return '';
  if(g.indoor) return '<span>Indoors</span>';
  const w=S.wx[g.id]; if(!w) return '';
  return `<span>${w.temp}°F${wxSky(w)?' '+esc(wxSky(w)):''} · Wind ${w.wind} mph${w.gust>w.wind+5?` (gusts ${w.gust})`:''} · ${esc(wxWet(w)||`Rain ${w.rain}%`)}</span>`;
}
// Bad-weather warning for outdoor games — picks the single most relevant
// condition to flag (storms/snow/ice beat wind/rain/temp) so the badge stays
// scannable rather than listing every threshold that happens to be crossed.
function wxWarn(g,lg){
  if((LEAGUES[lg||S.league]||{}).wx===false||g.indoor) return null;
  const w=S.wx[g.id]; if(!w) return null;
  const c=w.code, wet=w.rain>=50, windy=w.wind>=15||w.gust>=25;
  if(c===95||c===96||c===99) return {lab:'⚡ Storms',det:`Thunderstorms in the forecast (${w.rain}%) · ${w.temp}°F`};
  if([71,73,75,77,85,86].includes(c)) return {lab:'❄️ Snow',det:`${WMO[c]} expected (${w.rain}%) · ${w.temp}°F`};
  if([56,57,66,67].includes(c)) return {lab:'🧊 Ice',det:`Freezing precipitation · ${w.temp}°F`};
  if(windy) return {lab:wet?'🌧️ Rain and wind':'💨 High wind',det:`${wet?wxWet(w).replace(/^\S+ /,'')+' · ':''}Wind ${w.wind} mph${w.gust>w.wind+5?` (gusts ${w.gust})`:''}${(S.league==='nfl'||S.league==='cfb')&&w.wind>WX_KNOT?` · about ${(-WX_PER_MPH*(Math.min(w.wind,30)-WX_KNOT)).toFixed(1)} pts off the total`:''}`};
  if(w.rain>=50) return {lab:'🌧️ Rain likely',det:wxWet(w).replace(/^\S+ /,'')};
  if(w.temp<=25) return {lab:'🥶 Extreme cold',det:`${w.temp}°F`};
  if(w.temp>=100) return {lab:'🥵 Extreme heat',det:`${w.temp}°F`};
  return null;
}
// Key-offensive-player injury warning — football only (nfl/cfb). Flags
// QB/RB/WR/TE designations of Out/IR, Doubtful, or Questionable so a hurt
// starter shows up the same way a weather warning does.
const KEY_OFF_POS=['QB','RB','WR','TE'];
function keyInjAll(g){
  if(S.league!=='nfl'&&S.league!=='cfb') return [];
  const s=S.sum[g.id]; if(!s||!s.inj) return [];
  const sevOf=st=>/out|injured reserve|\bir\b/i.test(st)?3:/doubtful/i.test(st)?2:/quest/i.test(st)?1:0;
  const out=[];
  for(const t of s.inj){ for(const i of t.list){ const pos=(i.pos||'').toUpperCase(); if(!KEY_OFF_POS.includes(pos)) continue; const sev=sevOf(i.status); if(!sev) continue; out.push({abbr:t.abbr,name:i.name,pos,status:i.status,what:i.what,sev}); } }
  return out.sort((a,b)=>b.sev-a.sev||(a.pos==='QB'?-1:b.pos==='QB'?1:0));
}
function injCount(g){
  if(g.state!=='post'&&keyInjAll(g).length) return ''; // football: the alert rows above already cover it
  const s=S.sum[g.id]; if(!s||!s.inj||!s.inj.length) return '';
  const parts=s.inj.map(t=>{const n=t.list.filter(i=>/out|injured reserve|doubtful/i.test(i.status)).length; return n?`${esc(t.abbr)} ${n}`:''}).filter(Boolean);
  return parts.length?`<span class="inj">Out/doubtful: ${parts.join(' · ')}</span>`:'';
}
// One \u22ef menu per card for Multiview and the play-money slip, instead of a row of
// buttons on every game. Small tags show when the game is already in either.
// Top play: the tier your graded history says hits most often. Model 80%+ AND
// Vegas within 10 points of the model (when the model is far more confident
// than the market, those picks went 1-5). Record shown is computed live from
// the same history the History tab uses.
const TOP_WIN=80, TOP_GAP=10;
// Dec 12 2026: shown only where model_eval.json says the zone returned money over 50+ graded picks (it hadn't anywhere:
// 80%+ favorites ran -1% to -2% after the vig), so this is off until the data says otherwise.
function evalZone(lg,k){ const e=S.evalJson&&S.evalJson.leagues&&S.evalJson.leagues[lg]; const z=e&&e.zones&&e.zones[k]; return z?{w:z.w,l:z.l,n:z.w+z.l,roi:z.roi}:null; }
function zoneOn(lg,k){ const z=evalZone(lg,k); return !!(z&&z.n>=50&&z.roi>0); }
function topPlay(p,lg){ if(!p) return false; lg=lg||p.lg||S.league; const w=+(p.pm!=null?p.pm:p.win); return zoneOn(lg,'favorite_80')&&w>=TOP_WIN&&p.vegas!=null&&p.vegas!==''&&+p.vegas>=w-TOP_GAP; }
function topRec(lg){
  S._topRec=S._topRec||{}; const k=lg+'|'+heatRows().length; if(S._topRec[k]) return S._topRec[k];
  const rs=heatRows().filter(r=>r.lg===lg&&topPlay(r)); const w=rs.filter(r=>r.res==='W').length;
  return (S._topRec[k]={w,l:rs.length-w,n:rs.length});
}
function topHTML(lg,p){
  if(!topPlay(p)) return ''; const r=topRec(lg);
  return `<div class="tp-note">\u2705 Top play${r.n>=10?` · <b>${Math.round(100*r.w/r.n)}%</b> hit rate (${r.w}\u2013${r.l}) on ${esc(HLG[lg]||lg.toUpperCase())} picks like this`:''}</div>`;
}
// Best payout: the model picks the Vegas underdog in the 40-50% range (roughly
// +100 to +150). Across your graded history that's the one zone that has
// returned money after the vig (about +15%), while picking favorites runs a
// little below break-even. Skipped for a sport whose own history there is
// clearly losing (10+ picks and a negative return). Return is an estimate from
// Vegas %, with a 4.5% vig haircut.
const VAL_LO=40, VAL_HI=50, VIG=0.045;
function valueZone(p){ return !!(p&&p.vegas!=null&&p.vegas!==''&&+p.vegas>=VAL_LO&&+p.vegas<VAL_HI); }
function valueRec(lg){
  S._valRec=S._valRec||{}; const k=lg+'|'+heatRows().length; if(S._valRec[k]) return S._valRec[k];
  const rs=heatRows().filter(r=>r.lg===lg&&valueZone(r)); let w=0,tot=0;
  rs.forEach(r=>{ const v=+r.vegas/100; if(r.res==='W'){ w++; tot+=(1-v)/v*(1-VIG); } else tot-=1; });
  return (S._valRec[k]={w,l:rs.length-w,n:rs.length,roi:rs.length?tot/rs.length:0});
}
function valuePlay(p,lg){ return valueZone(p)&&zoneOn(lg||S.league,'dog_40_50'); }
function valueHTML(lg,p){
  if(!valuePlay(p,lg)) return ''; const r=valueRec(lg), v=+p.vegas/100, odds='+'+Math.round(100*(1-v)/v);
  const z=evalZone(lg,'dog_40_50')||{w:r.w,l:r.l,n:r.n,roi:Math.round(r.roi*100)};
  return `<div class="vp-note">\u{1F4B0} Best payout · <b>${esc(p.pick)} ~${odds}</b> · ${esc(HLG[lg]||lg.toUpperCase())} underdog picks like this: ${z.w}\u2013${z.l}, est. <b>${z.roi>=0?'+':''}${Math.round(z.roi)}%</b> return (not proven yet)</div>`;
}
const MY_PICKS_OFF=false;   // Dec 12 2026: back on for You vs the Model
function actMenu(lg,g){
  if(g.state==='post') return '';
  const open=S.actOpen&&S.actOpen.has(lg+'|'+g.id);   // ⋯ menu: Multiview, follow teams
  return `<details class="act" data-act="${lg}|${g.id}"${open?' open':''}><summary aria-label="More actions">\u22ef</summary><div class="act-pop">${mvBtn(lg,g)}${favBtns(lg,g)}</div></details>`;
}
/* ---------- live score accuracy + change tracking (Dec 4 2026) ---------- */
const secLeft=c=>{ const m=/(\d+):(\d+(?:\.\d+)?)/.exec(c||''); if(m) return +m[1]*60+ +m[2]; const x=parseFloat(c); return isNaN(x)?null:x; };
// soccer's clock counts up ("61'", "90'+5'"); every other one counts down
function progress(st,per,clock,pts){ const up=/^\s*(\d+)'(?:\s*\+\s*(\d+))?/.exec(clock||''), sl=up?-(+up[1]+(+up[2]||0)/100):secLeft(clock); return [st==='post'?2:st==='in'?1:0,per||0,sl==null?0:-sl,pts||0]; }
const ahead=(a,b)=>{ for(let i=0;i<a.length;i++){ if(a[i]!==b[i]) return a[i]>b[i]; } return false; };
S.lastSc=S.lastSc||{}; S.chg=S.chg||{}; S.hd=S.hd||{};   // S.hd: score and clock from the last game summary the Arena or Home loaded
function liveFix(g){
  if(g.state==='pre') return; const again=g.lfx; g.lfx=true;   // again: the plays feed or a redraw going over an answer already handled
  const c1=S.sum[g.id], c2=S.hd[g.id], c=c1&&c1.hdr&&(!c2||c1.t>c2.t)?c1:c2, h=c&&c.hdr;
  if(h&&h.state&&g.state!=='post'){
    const hs=h.sc[String(g.home.id)], as=h.sc[String(g.away.id)];
    if(hs&&as){ const tot=(+hs.score||0)+(+as.score||0), cur=(+g.home.score||0)+(+g.away.score||0);
      if(ahead(progress(h.state,h.period,h.clock,Date.now()-c.t<30000?tot:cur),progress(g.state,g.period,g.clock,cur))){
        g.state=h.state; g.period=h.period; g.clock=h.clock; g.detail=h.detail||g.detail;
        g.home.score=hs.score; g.away.score=as.score; if(hs.ls.length) g.home.ls=hs.ls; if(as.ls.length) g.away.ls=as.ls; g.src='summary'; } } }
  const prev=S.lastSc[g.id], a=+g.away.score||0, hh=+g.home.score||0;
  if(again&&prev&&prev.held&&a===prev.a&&hh===prev.h) return;   // Jan 2 2027: still held. This pass used to clear the mark, so points taken off the board stayed up all game
  if(prev&&g.state==='in'&&a+hh<prev.a+prev.h&&!prev.held){   // a one-poll dip is usually a stale feed copy: hold the higher score once
    prev.held=true; g.away.score=String(prev.a); g.home.score=String(prev.h); return; }
  if(prev&&(a!==prev.a||hh!==prev.h)&&g.state==='in'){
    if(a>prev.a) S.chg[g.id]={side:'away',d:a-prev.a,t:Date.now()}; else if(hh>prev.h) S.chg[g.id]={side:'home',d:hh-prev.h,t:Date.now()}; }
  S.lastSc[g.id]={a,h:hh};
}
const gameOff=g=>g.state==='post'&&(/postpon|cancel|suspend/i.exec(g.detail||'')||[''])[0].toLowerCase().replace(/^postpon$/,'postponed').replace(/^cancel$/,'canceled').replace(/^suspend$/,'suspended');   // ESPN files these as finished, usually 0-0
const hkOT=(g,q)=>q<=4?'OT':g&&g.stype===3?(q-3)+'OT':'SO';   // no shootouts in the NHL playoffs: period 5 is a second overtime
function perLabel(g){
  const lg=S.league, p=g.period; if(!p) return '';
  if(lg==='cbb') return p<=2?'H'+p:(p===3?'OT':(p-2)+'OT');
  if(lg==='nba'||lg==='nfl'||lg==='cfb') return p<=4?'Q'+p:(p===5?'OT':(p-4)+'OT');
  if(lg==='nhl') return p<=3?'P'+p:hkOT(g,p);
  return '';
}
function liveClock(g){
  if(/half|end|delay|suspend|postpon|top|bot|mid|int/i.test(g.detail)||!perLabel(g)) return g.detail||'Live';
  return perLabel(g)+(g.clock&&g.clock!=='0:00'?' '+g.clock:' end');
}
function ageTxt(){ const t=S.last?Math.round((Date.now()-S.last)/1000):null; return t==null?'':t<5?'just now':t+'s ago'; }
// line score: one column per period, totals last; the current period is highlighted
function lineScoreHTML(g){
  const A=g.away.ls||[], H=g.home.ls||[]; const n=Math.max(A.length,H.length); if(!n||g.state==='pre') return '';
  const lg=S.league, reg=(LEAGUES[lg]&&LEAGUES[lg].reg)||(lg==='cbb'?2:isBB(lg)?9:4), cols=g.state==='in'?Math.max(n,reg):n;
  const lab=i=>isBB(lg)?String(i+1):(LEAGUES[lg]&&LEAGUES[lg].soccer)?(i<2?(i?'2H':'1H'):(i<4?'ET':'PK')):lg==='nhl'&&i>=3?hkOT(g,i+1):i<reg?String(i+1):(i===reg?'OT':(i-reg+1)+'OT');
  const cur=g.state==='in'?n-1:-1;
  const cell=(v,i)=>`<td class="${i===cur?'cur':''}">${v==null||v===''?'':esc(v)}</td>`;
  const row=t=>`<tr><th>${esc(t.abbr||'')}</th>${Array.from({length:cols},(_,i)=>cell((t.ls||[])[i],i)).join('')}<td class="tot">${esc(t.score??'')}</td></tr>`;
  return `<div class="ls-wrap"><table class="ls"><thead><tr><th></th>${Array.from({length:cols},(_,i)=>`<td class="${i===cur?'cur':''}">${lab(i)}</td>`).join('')}<td class="tot">${isBB(lg)?'R':'T'}</td></tr></thead><tbody>${row(g.away)}${row(g.home)}</tbody></table></div>`;
}
// live strip: scoring run + hot hands (basketball) or QB lines (football)
function liveStripHTML(g){
  if(g.state!=='in') return ''; const s=S.sum[g.id]; if(!s) return ''; const bits=[]; const lg=S.league;
  if(s.run&&s.run.pts>=6){ const t=String(g.home.id)===s.run.tid?g.home:String(g.away.id)===s.run.tid?g.away:null;
    if(t) bits.push(`<span class="lv-run">\u{1F525} ${esc(t.abbr)} on a ${s.run.pts}–0 run</span>`); }
  const short=n=>{ const p=String(n||'').split(' '); return p.length>1?p[0][0]+'. '+p.slice(1).join(' '):n; };
  const v=(pl,k)=>{ const x=(pl.line||[]).find(z=>z.k===k); return x?x.v:null; };
  for(const t of (s.top||[])){
    const pl=(t.players||[])[0]; if(!pl) continue;
    if(lg==='nba'||lg==='cbb'){ const pts=v(pl,'PTS'); if(pts==null) continue; const r=v(pl,'REB'), a=v(pl,'AST');
      bits.push(`<span><b>${esc(short(pl.name))}</b> ${esc(pts)} pts${r&&+r>=5?' · '+esc(r)+' reb':''}${a&&+a>=5?' · '+esc(a)+' ast':''}</span>`); }
    else if(lg==='nfl'||lg==='cfb'){ const q=t.players.find(x=>x.role==='QB'||x.pos==='QB'); if(!q) continue;
      bits.push(`<span><b>${esc(short(q.name))}</b> ${esc((q.line||[]).slice(0,3).map(z=>z.v+' '+z.k.toLowerCase()).join(' · '))}</span>`); }
  }
  return bits.length?`<div class="lv-strip">${bits.join('')}</div>`:'';
}
/* ---------- Kalshi prices on the cards (Dec 5 2026; display only - picks and ★ still use Vegas) ----------
   data/kalshi.json is refreshed every 15 min by the Live Lines & Alerts job (scripts/kalshi_feed.py). */
async function loadKalshi(force){
  if(!force&&S.kalAt&&Date.now()-S.kalAt<180000) return; S.kalAt=Date.now();
  try{ const r=await fetch('data/kalshi.json',{cache:'no-cache'}); if(r.ok){ const j=await r.json(); if(j&&j.games){ const ch=!S.kal||S.kal.updated!==j.updated; S.kal=j; S.kalIx={}; if(ch&&LEAGUES[S.league]&&S.events&&S.events.length) render(); } } }catch(e){}
}
const K2E={GSW:'GS',SAS:'SA',NOP:'NO',NYK:'NY',UTA:'UTAH',WAS:'WSH',LAK:'LA',NJD:'NJ',SJS:'SJ',TBL:'TB',KCC:'KC',NOS:'NO',NEP:'NE',GBP:'GB',SFO:'SF',TBB:'TB',LVR:'LV',JAC:'JAX'};
const K_ALIAS={'University at Albany':'UAlbany','USC Upstate':'South Carolina Upstate','Miami (FL)':'Miami','Miami (OH)':'Miami (OH)'};
function kTeamIs(k,t){
  if(!k||!t) return false; const c=k.c||'';
  if(t.abbr&&(nrm(c)===nrm(t.abbr)||nrm(K2E[c]||'')===nrm(t.abbr))&&c.length>=2) return true;
  const n=K_ALIAS[k.n]||String(k.n||''); if(teamIs(n,t)||teamIs(n.replace(/\bSt\.$/,'State'),t)||teamIs(n.replace(/\bSt\.\s*$/,'State').trim(),t)) return true;
  const m=/^(.*\S)\s+([A-Z])$/.exec(n);   // "Los Angeles L", "New York R"
  return !!(m&&nrm(m[1])===nrm(t.loc)&&String(t.name||'').toUpperCase().startsWith(m[2]));
}
function kalshiFor(g,lg){
  lg=lg||S.league; const L=S.kal&&S.kal.games&&S.kal.games[lg]; if(!L||!L.length||!g||!g.date) return null;
  const ck=lg+'|'+g.id; S.kalIx=S.kalIx||{}; if(ck in S.kalIx) return S.kalIx[ck];
  const d=etYmd(g.date), ds=[d.slice(0,4)+'-'+d.slice(4,6)+'-'+d.slice(6)];
  let hit=null;
  for(const k of L){ if(!ds.includes(k.d)) continue;
    if(kTeamIs(k.a,g.away)&&kTeamIs(k.h,g.home)){ hit={pa:k.pa,ph:k.ph,ca:k.ca,ch:k.ch,pd:k.pd,sp:k.sp,tot:k.tot}; break; }
    if(kTeamIs(k.a,g.home)&&kTeamIs(k.h,g.away)){ hit={pa:k.ph,ph:k.pa,ca:k.ch,ch:k.ca,pd:k.pd,sp:k.sp,tot:k.tot}; break; } }
  if(hit&&hit.sp){ const t=kTeamIs(hit.sp,g.home)?g.home:kTeamIs(hit.sp,g.away)?g.away:null; hit.spTeam=t?t.abbr:(hit.sp.c||hit.sp.n); }
  S.kalIx[ck]=hit; return hit;
}
function kalshiPickPct(g,p,lg){ const k=kalshiFor(g,lg); if(!k||!p) return null; const s=sideOf(p.pick,g); const v=s==='home'?k.ph:s==='away'?k.pa:null; return v==null?null:Math.round(v); }
/* Dec 23 2026: the owner bets through Coinbase, which routes to Kalshi. What the pick costs there, what it has to win with the fee in,
   and the edge against the card's win %. Coinbase charged a flat 2¢ a contract on all three receipts he sent. Pregame only; ★ and
   the records still use Vegas lines. */
const CB_FEE=2;
function kalBuy(g,p,lg){
  if(NOODDS||!p||p.win==null||g.state!=='pre') return null; const k=kalshiFor(g,lg), s=k&&sideOf(p.pick,g), c=s==='home'?k.ch:s==='away'?k.ca:null;
  if(c==null) return null; const need=c+CB_FEE; return {c,need,e:Math.round((+p.win-need)*10)/10};
}
const kbC=c=>`${Number.isInteger(c)?c:c.toFixed(1)}¢`, kbE=e=>`<span class="${e>0?'good':'muted'}">${e>0?'+':''}${e.toFixed(1)}${Math.abs(e)>=8?' ?':''}</span>`;
function kalshiLine(g,lg){ if(NOODDS) return '';
  const k=kalshiFor(g,lg); if(!k) return '';
  const fav=k.ph!=null&&k.pa!=null?(k.ph>=k.pa?g.home:g.away):null, fp=fav?Math.round(Math.max(k.ph,k.pa)):null;
  return ['Kalshi '+(fav?`${fav.abbr} ${fp}%`:'')+(k.pd!=null?` · draw ${Math.round(k.pd)}%`:''),k.sp?`${k.spTeam} -${k.sp.x}`:'',k.tot?`O/U ${k.tot.x}`:''].filter(Boolean).join(' · ');
}
function card(g){
  if(S.open.has(g.id)) return cardOpen(g);   // Dec 14 2026 (the owner): cleaner expanded card
  const p=findPick(g); const open=S.open.has(g.id); const o=g.odds||{};
  const status=g.state==='pre'?fmtKick(g.date):g.state==='in'?liveClock(g):g.detail;
  const line=kalshiLine(g)||[o.details&&o.details!=='EVEN'?'Line '+o.details:o.details,o.overUnder?'O/U '+o.overUnder:''].filter(Boolean).join(' · ');
  const top=g.state!=='post'&&topPlay(p), val=g.state!=='post'&&!top&&valuePlay(p,S.league);
  return `<article class="game s-${g.state}${top?' top':''}${val?' val':''}" data-id="${g.id}">
  <div class="g-top"><span class="status">${g.state==='in'?`<b class="lv-clk">${esc(status)}</b><span class="lv-age" data-age="1">${ageTxt()}</span>`:esc(status)}</span><span class="g-tr"><span>${esc(g.tv)}</span>${actMenu(S.league,g)}</span></div>
  <div class="teams">${trow(g.away,g,p)}${trow(g.home,g,p)}</div>
  ${restHTML(g)}${lineScoreHTML(g)}${liveStripHTML(g)}${sitHTML(g)}${wpHTML(g)}${liveProjHTML(g,p)}${alertsHTML(g)}${bowlHTML(g,S.league,p)}${modelHTML(g,p)}${lateHTML(g,p)}
  <div class="meta">${line?`<span>${esc(line)}</span>`:''}${lineSpark(g)}${nxMove(S.league,g,p)}${wxText(g)}${injCount(g)}</div>
  ${nxToolsHTML(g,p)}
  <button class="more" type="button" data-more="${g.id}" aria-expanded="${open}">${open?'Hide details':'Details'}</button>
  ${open?detail(g,p):''}
  </article>`;
}
/* Dec 14 2026 (the owner): the expanded card, cleaned up (mockup option A). One verdict up top (pick, model vs
   market, edge or no edge), then tabs that each fit about one phone screen. The old model block, line charts,
   power trend, rest notes and the rest sit under "Full model detail" so nothing is lost. Stats only. */
S.xoMore=S.xoMore||{};
/* Dec 20 2026: Kalshi is a live price once a game starts; compare with the pregame line then */
function xoMkt(g,p){ const k=g.state==='pre'?kalshiPickPct(g,p):null; return k!=null?{v:k,n:'Kalshi'}:p&&p.vegas!=null?{v:Math.round(+p.vegas),n:'Vegas'}:null; }
/* Dec 18 2026 (the owner's weakness review #6): models with few graded picks get an "early" badge so they don't read as solid
   as college hoops (1,600+ graded). Threshold = the win % self-check's 300 (model_eval CAL_MIN). */
const SS_MIN=300;
function ssN(lg){ const e=S.evalJson&&S.evalJson.leagues&&S.evalJson.leagues[lg]; return e&&e.n!=null?+e.n:0; }
function ssBadge(lg,short){ if(!S.evalJson||NOODDS) return ''; const n=ssN(lg); if(n>=SS_MIN) return '';
  const t=n?`Early model: ${n} graded pick${n===1?'':'s'} so far. Win % and confidence are rough until about ${SS_MIN}.`:'New model: no graded picks yet. Treat win % and confidence as rough.';
  return `<span class="ss-b" title="${esc(t)}">${n?(short?`early · ${n}`:`early · ${n} graded`):'new model'}</span>`; }
/* Dec 18 2026 (weakness review #1): lead with line value. The model's win % adds ~nothing over the market (fitted
   weight ~0), but its picks beat the closing line more often than not. Shown at the top of each sport page. */
function lvStrip(evs){ if(NOODDS||!S.evalJson||!evs||!evs.some(g=>findPick(g))) return '';
  const e=S.evalJson.leagues&&S.evalJson.leagues[S.league]; if(!e||!e.clv||!(e.clv.beat+e.clv.lost)) return '';
  const c=e.clv, a=e.ats, sig=c.z!=null&&c.z>=1.96;
  const ap=c.avg_pts!=null?` · avg ${c.avg_pts>=0?'+':''}${c.avg_pts} pts`:'';
  return `<div class="pnote lv-strip"><b>Line value${sig?' ✓':''}:</b> beats the close ${c.beat_pct}% (${c.beat}–${c.lost}${ap})${a&&a.w+a.l?` · ATS ${a.w}–${a.l} (${a.pct}%, need 52.4%)`:''}</div>`; }
function ssNote(evs){ if(!S.evalJson||NOODDS||!evs||!evs.some(g=>findPick(g))) return ''; const lg=S.league, n=ssN(lg); if(n>=SS_MIN) return '';
  return `<div class="pnote ss-note"><b>${n?`Early model · ${n} graded pick${n===1?'':'s'}`:'New model · no graded picks yet'}</b><span>Win % and confidence aren’t proven yet. College hoops has ${ssN('cbb').toLocaleString()} graded picks for comparison; treat these as rough until about ${SS_MIN}.</span></div>`; }
function xoChanges(g,p){
  if(g.state==='post') return '';
  const items=alertRows(g).map(x=>{ const ch=/^changed after/i.test(x.t); return `<li><span>${esc(ch?x.d:x.t)}</span><span class="xo-d">${esc(ch?'since the pick':x.d)}</span></li>`; });
  const r=linesFor(S.league,g.id,g.away,g.home);
  if(r&&r.s&&r.s.length>1){
    const sp=r.s.filter(x=>x[1]!=null).map(x=>[x[0],x[1]]), tt=r.s.filter(x=>x[2]!=null).map(x=>[x[0],x[2]]), f=v=>(v>0?'+':'')+(+v).toFixed(1);
    const mv=(a,lab,fm)=>{ if(a.length<2) return; const x=a[0][1], y=a[a.length-1][1]; items.push(`<li><span>${lab}</span><span class="mono">${x===y?'no change':`${fm(x)} → ${fm(y)}`}</span></li>`); };
    mv(sp,`${esc(r.home)} spread`,f); mv(tt,'Total',v=>(+v).toFixed(1));
  }
  if(!items.length) return '';
  return `<div class="xo-sec"><h4>${p?'What changed since the pick':'Flags &amp; line moves'}</h4><ul class="xo-ch">${items.join('')}</ul></div>`;
}
function xoModel(g,p){
  const out=[], o=g.odds||{};
  if(p){
    if(g.state==='in') out.push(liveProjHTML(g,p));
    if(g.state==='post') out.push(missDetailHTML(g,p));
    const m=xoMkt(g,p), mod=p.pm!=null?Math.round(+p.pm):Math.round(+p.win), L=S.league==='nhl'?null:modelLine(g,p);
    const tot=p.total!=null?p.total:o.overUnder;
    const rows=[];
    if(Array.isArray(p.proj)&&p.proj[0]!=null) rows.push([`Score <small>${esc(g.away.abbr)}–${esc(g.home.abbr)}</small>`,`${(+p.proj[0]).toFixed(1)} – ${(+p.proj[1]).toFixed(1)}`,'—']);
    rows.push(['Win %',`${mod}%`,m?`${m.v}%`:'—']);
    if(L) rows.push(['Spread',L.txt,L.mtxt||'—']);
    if(p.fTotal!=null&&tot!=null) rows.push(['Total',`<span class="${p.lean?'xo-lean':''}">${p.fTotal}</span>`,esc(String(tot))]);
    out.push(`<div class="xo-tbl"><span></span><span class="xo-th">Model</span><span class="xo-th">${m?m.n:'Market'}</span>${rows.map(([a,b,c])=>`<span class="xo-k">${a}</span><span class="mono">${b}</span><span class="mono">${c}</span>`).join('')}</div><p class="xo-note">Spread and total are info only, not picks${p.lean&&p.fTotal!=null?` · total lean ${esc(p.lean)} is still testing`:''}.</p>`);
  }
  out.push(xoChanges(g,p));
  const more=[p?modelHTML(g,p):'',p?modelDetailHTML(g,p):'',p?infoATSHTML(g,p):'',sbPropsHTML(g),linePathHTML(S.league,linesFor(S.league,g.id,g.away,g.home)),ratingTrendHTML(g),restHTML(g),bowlHTML(g,S.league,p),lateHTML(g,p),g.state!=='post'?`<div class="meta">${lineSpark(g)}${wxText(g)}</div>`:''].filter(Boolean).join('');
  if(more) out.push(`<details class="xo-more" data-xomore="${g.id}"${S.xoMore[g.id]?' open':''}><summary>Full model detail</summary><div class="xo-mb">${more}</div></details>`);
  return out;
}
document.addEventListener('toggle',e=>{ const d=e.target; if(d&&d.dataset&&d.dataset.xomore) S.xoMore[d.dataset.xomore]=d.open; },true);
/* Dec 20 2026 (the owner: "simplify the game cards ... more like the War Room cards"): one win %, one facts line, one
   reason line, one matchup summary. Model vs market numbers, alerts and the full model detail sit in the tabs. */
function gcCall(g,p){
  if(!p||!p.pick) return `<div class="gc-call gc-none">${g.state==='pre'?'No model pick yet':'No model pick'}</div>`;
  const sd=sideOf(p.pick,g), t=sd?g[sd]:null, ab=t?esc(t.abbr||t.short||''):esc(p.pick), win=Math.round(+p.win);
  const kb=kalBuy(g,p), m=NOODDS?null:xoMkt(g,p), mod=p.pm!=null?Math.round(+p.pm):win, gap=m?mod-m.v:null, r=g.state==='pre'?{}:grade(g,p);
  const al=p.value&&p.value.kind==='alert';
  const tag=bowlHold(g,S.league,p)?'<span class="xo-tag">⏸ on hold</span>':p.best&&!NOODDS?`<span class="xo-tag">${al?`★ Line alert: ${esc(p.value.side)}`:'★ Good price'}</span>`:'';
  let right='';
  if(g.state==='in'){ const sm=S.sum[g.id], w=sm&&sm.wp&&sm.wp.length?sm.wp[sm.wp.length-1]:null, lw=w==null||!sd?null:Math.round(100*(sd==='home'?w:1-w));
    right=`<span class="gc-st ${r.su==='win'?'good':r.su==='loss'?'bad':''}">pick ${r.su==='win'?'ahead':r.su==='loss'?'behind':'tied'}${lw!=null?` · live ${lw}%`:''}</span>`; }
  else if(g.state==='post') right=r.su==='win'?'<span class="gc-st good">✓ Hit</span>':r.su==='loss'?'<span class="gc-st bad">✗ Miss</span>':'';
  else if(p.early) right='<span class="gc-st">Early pick</span>';
  const sub=p.followed?`Vegas favorite · model leaned ${esc(p.modelPick)}${p.modelWin!=null?` ${Math.round(p.modelWin)}%`:''}`:p.agrees===false?`Model ${mod}% · ${m?m.n:'the market'} favors the other side`:m?`Model ${mod}% · ${m.n} ${m.v}% · ${Math.abs(gap)<3?'agree':gap>0?`model ${gap} pts higher`:`${m.n} ${-gap} pts higher`}`:(mod!==win?`Model ${mod}%`:'');
  const col=t&&/^[0-9a-f]{6}$/i.test(t.color||'')?`#${t.color}`:'var(--accent)';
  return `<div class="gc-call"><div class="gc-h"><span><b>${ab} ${win}%</b>${p.conf?` · ${esc(p.conf)}`:''} ${tag}${ssBadge(S.league)}</span>${right}</div>
  <div class="gc-bar" role="img" aria-label="${ab} ${win}% to win"><i style="width:${Math.max(2,Math.min(98,win))}%;background:${col}"></i></div>${sub?`<div class="gc-sub">${sub}</div>`:''}${kb?`<div class="gc-sub">Coinbase ${kbC(kb.c)} · needs ${Math.round(kb.need)}% with the fee · edge ${kbE(kb.e)}</div>`:''}</div>`;
}
function gcFacts(g,p){
  const o=g.odds||{}, lg=S.league, tiles=[];
  const line=o.details&&o.details!=='EVEN'?o.details:lineTx(lg,g,p), tot=p&&p.total!=null?p.total:o.overUnder;
  if(!NOODDS&&(line||tot!=null)) tiles.push(['Line · total',[line||'—',tot!=null&&tot!==''?String(tot):''].filter(Boolean).join(' · ')]);
  if(!NOODDS&&p&&p.spreadPick){ const r=g.state==='pre'?{}:grade(g,p); tiles.push(['Spread side',nxAbbrPick(p.spreadPick,g)+(g.state==='post'?(r.ats==='win'?' ✓':r.ats==='loss'?' ✗':''):r.ats==='win'?' · covering':r.ats==='loss'?' · not covering':p.best?'':' · not a bet')]); }
  if(p&&Array.isArray(p.proj)&&p.proj[0]!=null){ const d=lg==='nhl'||isBB(lg)||(LEAGUES[lg]&&LEAGUES[lg].soccer)?1:0, f=v=>(+v).toFixed(d);
    tiles.push([g.state==='pre'?'Model score':'Model had',`${g.away.abbr||''} ${f(p.proj[0])} – ${g.home.abbr||''} ${f(p.proj[1])}`]); }
  else if(p&&p.fTotal!=null) tiles.push(['Model total',String(p.fTotal)]);
  const w=S.wx[g.id];
  if(w&&!g.indoor&&g.state!=='post'&&w.temp!=null) tiles.push(['Weather',[wxWet(w),`${w.temp}°F${wxSky(w)?' '+wxSky(w):''}`,`wind ${w.wind} mph`].filter(Boolean).join(' · ')]);
  return tiles.length?`<div class="gc-facts">${tiles.map(([k,v])=>`<div${k==='Weather'?' class="wx"':''}><span>${k}</span><b>${esc(v)}</b></div>`).join('')}</div>`:'';
}
function gcWhy(p){
  if(!p||!p.why) return ''; const s=String(p.why);
  const parts=(s.includes(';')?s.split(/;\s*/):s.split(/(?<=\.)\s+/)).map(x=>x.trim().replace(/\.$/,'')).filter(Boolean).slice(0,2);
  return parts.length?`<p class="gc-why"><span>Why:</span> ${esc(parts.join(' · '))}</p>`:'';
}
function gcEdge(g){
  const lg=S.league, E=wrEdges(lg,g);
  if(!E) return wrHas(lg,g)?`<div class="gc-edge"><a href="${wrHref(lg,g)}">Full matchup in War Room ›</a></div>`:'';
  const D=E.D, pts=D.edge==='points'?'pts':D.edge, ab=t=>esc(t.abbr||t.short||''), hN=E.u.filter(u=>u.d>0).length, aN=E.u.filter(u=>u.d<0).length;
  const lead=hN>aN?g.home:aN>hN?g.away:null, big=[...E.u].sort((a,b)=>Math.abs(b.d)-Math.abs(a.d))[0], bt=big.d>0?g.home:g.away, low=x=>/^\d/.test(x)?x:x.toLowerCase();
  const head=lead?`<b>${ab(lead)} leads ${Math.max(hN,aN)} of ${E.u.length} areas</b>`:`<b>Areas split ${aN}–${hN}</b>`;
  const segs=E.u.map(u=>`<span title="${esc(u.label)}: ${u.d?`${ab(u.d>0?g.home:g.away)} by ${wrAmt(u.d,D)} ${pts}`:'even'}"><s style="background:${u.d>0?'var(--wh)':u.d<0?'var(--wa)':'var(--line)'}"></s><em>${esc(u.ab)}</em></span>`).join('');
  return `<div class="gc-edge" style="${wrColors(lg,g,E)}"><div class="gc-et">${head} <span>· biggest: ${esc(low(big.label))} ${ab(bt)} +${wrAmt(big.d,D)} ${pts}</span></div><div class="gc-seg">${segs}</div>
  <div class="gc-leg"><span><i style="background:var(--wa)"></i>${ab(g.away)}</span><span><i style="background:var(--wh)"></i>${ab(g.home)}</span><a href="${wrHref(lg,g)}">War Room ›</a></div></div>`;
}
function gcMenu(lg,g,p){
  const tools=p&&LC_SD[lg]&&g.state!=='post'&&!NOODDS, t=S.nxTool[g.id]||'', b=(k,l)=>`<button class="mvbtn" type="button" data-nxtool="${g.id}|${k}" aria-pressed="${t===k}">${l}</button>`;
  const items=(g.state!=='post'?mvBtn(lg,g):'')+(tools?b('lc','Line check')+b('sim','Simulate'):'')+(AR_LG.includes(lg)&&g.state!=='pre'?`<button class="mvbtn" type="button" data-arena="${lg}|${g.id}">▶ Arena</button>`:'')+favBtns(lg,g);
  const open=S.actOpen&&S.actOpen.has(lg+'|'+g.id);
  return `<details class="act" data-act="${lg}|${g.id}"${open?' open':''}><summary aria-label="More actions">\u22ef</summary><div class="act-pop">${items}</div></details>`;
}
function cardOpen(g){
  const p=findPick(g), L=LEAGUES[S.league], s=S.sum[g.id];
  const status=g.state==='pre'?fmtKick(g.date):g.state==='in'?liveClock(g):g.detail;
  const top=g.state!=='post'&&topPlay(p), val=g.state!=='post'&&!top&&valuePlay(p,S.league);
  const tabs=DTABS.filter(([k])=>k!=='model'||p);
  let cur=S.dtab[g.id]; if(!tabs.some(([k])=>k===cur)) cur=dtabDefault(g,p);
  const injN=alertRows(g).filter(x=>x.pr===1||x.pr===2||x.pr===4).length;
  const lab={model:'Model',game:'Stats',players:'Players',inj:'Injuries'};
  const bar=`<div class="dtabs xo-tabs" role="tablist">${tabs.map(([k])=>`<button type="button" role="tab" aria-selected="${k===cur}" data-dtab="${g.id}|${k}">${lab[k]||k}${k==='inj'&&injN?` <b class="xo-n">${injN}</b>`:''}</button>`).join('')}</div>`;
  const pane=(cur==='model'?xoModel(g,p):detailTab(g,p,s,L,cur)).filter(Boolean).join('')||'<p class="muted">Nothing here for this game yet.</p>';
  const t=S.nxTool[g.id]||'', canT=p&&LC_SD[S.league]&&g.state!=='post'&&!NOODDS;
  const tool=canT&&t?`<div class="gc-tool"><div class="gc-th"><b>${t==='lc'?'Line check':'Simulate'}</b><button type="button" data-nxtool="${g.id}|${t}" aria-label="Close">✕</button></div><div class="nt-body">${t==='lc'?nxLCHTML(g,p):nxSimHTML(g,p)}</div></div>`:'';
  const v=g.venue, w=S.wx[g.id];
  const place=[v&&v.fullName,v&&v.address&&[v.address.city,v.address.state].filter(Boolean).join(', ')].filter(Boolean).map(esc).join(' · ');
  const wxl=w&&!g.indoor?`${w.temp}°F${wxSky(w)?' '+esc(wxSky(w)):''}, wind ${w.wind} mph${wxWet(w)?', '+esc(wxWet(w)):''}`:'';
  const venue=`<div class="venue-l">\u{1F4CD} <b>${place||(S.league==='cbase'?'At '+esc(g.home.short||g.home.loc||''):'Venue TBA')}</b>${g.indoor?' · Indoors':''}${g.neutral?' · Neutral site':''}${wxl?` · ${wxl}`:''} · <a href="https://www.espn.com/${L.web}/${L.gp||'game'}/_/gameId/${g.id}" target="_blank" rel="noopener">ESPN</a></div>`;
  return `<article class="game xo gc s-${g.state}${top?' top':''}${val?' val':''}" data-id="${g.id}">
  <div class="g-top"><span class="status">${g.state==='in'?`<b class="lv-clk">${esc(status)}</b><span class="lv-age" data-age="1">${ageTxt()}</span>`:esc(status)}</span><span class="g-tr"><span>${esc(g.tv)}</span>${gcMenu(S.league,g,p)}</span></div>
  <div class="teams">${trow(g.away,g,p)}${trow(g.home,g,p)}</div>
  ${lineScoreHTML(g)}${sitHTML(g)}${liveStripHTML(g)}
  ${gcCall(g,p)}${gcFacts(g,p)}${tool}${gcWhy(p)}${gcEdge(g)}
  <div class="detail xo-d${S.justOpen===g.id?' d-in':''}">${bar}<div class="dpane">${pane}</div>${venue}</div>
  <button class="more" type="button" data-more="${g.id}" aria-expanded="true">Close</button>
  </article>`;
}
// Dec 12 2026: the spread since the line log started (15-min snapshots, data/lines.json). Up = home more favored.
function lineSpark(g){
  if(g.state==='post'||!S.lines) return '';
  const r=S.lines[S.league+'|'+g.id]; if(!r||!r.s) return '';
  const v=r.s.map(x=>x[1]).filter(x=>x!=null); if(v.length<3) return '';
  const a=v[0], b=v[v.length-1]; if(Math.sign(a)!==Math.sign(b)&&Math.abs(a-b)>6) return '';   // home/away swap, not a move
  const lo=Math.min(...v), hi=Math.max(...v), W=56, H=14, n=v.length, y=x=>hi===lo?H/2:1+(x-lo)/(hi-lo)*(H-2);
  const pts=v.map((x,i)=>`${(i/(n-1)*W).toFixed(1)},${y(x).toFixed(1)}`).join(' '), f=x=>x===0?'PK':(x>0?'+':'')+x;
  const fav=b<=0?r.home:r.away, fa=b<=0?a:-a, fb=b<=0?b:-b;
  const since=new Date(r.s[0][0]*1000).toLocaleString([], {weekday:'short',hour:'numeric',minute:'2-digit'});
  return `<span class="lspark" title="Spread since ${esc(since)}: home ${f(a)} to ${f(b)}"><svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true"><polyline points="${pts}"/></svg>${a===b?'line steady':`${esc(fav)} ${f(fa)} → ${f(fb)}`}</span>`;
}
function spark(arr){
  if(!arr||arr.length<2) return ''; const W=300,H=56,n=arr.length;
  const pts=arr.map((v,i)=>`${(i/(n-1)*W).toFixed(1)},${(H-v*H).toFixed(1)}`).join(' ');
  return `<svg class="spark" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-label="Home win probability over the game"><line class="mid" x1="0" y1="${H/2}" x2="${W}" y2="${H/2}"/><polygon class="ar" points="0,${H} ${pts} ${W},${H}"/><polyline class="ln" points="${pts}"/></svg>`;
}
/* ---------- visual comparisons for the details panel ---------- */
// Mirrored bars, away on the left and home on the right. The better side is
// drawn in its team color; the other side stays grey. rows: {lab, a, h (text),
// av, hv (numbers), lower (lower is better), pct (av/hv are already 0-1),
// signed (values can be negative), nob (no "better" side)}.
function vsHTML(g,rows,head){
  rows=(rows||[]).filter(r=>r&&(r.av!=null||r.hv!=null)); if(!rows.length) return '';
  const body=rows.map(r=>{
    let fa,fh;
    if(r.pct){ fa=r.av||0; fh=r.hv||0; }
    else if(r.signed){ const m=Math.max(Math.abs(r.av||0),Math.abs(r.hv||0))||1; fa=.5+(r.av||0)/(2*m); fh=.5+(r.hv||0)/(2*m); }
    else { const m=Math.max(Math.abs(r.av||0),Math.abs(r.hv||0))||1; fa=Math.abs(r.av||0)/m; fh=Math.abs(r.hv||0)/m; }
    const better=(r.nob||r.av==null||r.hv==null||r.av===r.hv)?'':((r.av>r.hv)!==!!r.lower?'a':'h');
    const w=f=>Math.max(3,Math.min(100,f*100)).toFixed(0);
    return `<div><div class="vs-lab">${esc(r.lab)}</div><div class="vs-line"><span class="vs-v ${better==='a'?'win':''}">${r.a==null?'—':r.a}</span><span class="vs-bar a"><i class="${better==='a'?'win':''}" style="width:${r.av==null?0:w(fa)}%"></i></span><span class="vs-bar h"><i class="${better==='h'?'win':''}" style="width:${r.hv==null?0:w(fh)}%"></i></span><span class="vs-v ${better==='h'?'win':''}">${r.h==null?'—':r.h}</span></div></div>`;
  }).join('');
  return `<div class="vs">${head===false?'':`<div class="vs-head"><span class="vs-ta">${esc(g.away.abbr)}</span><span class="vs-th">${esc(g.home.abbr)}</span></div>`}${body}</div>`;
}
// Rank row: bar length = how high the team ranks (longer = better).
function rankRow(lab,A,H,key,n,sub){
  const t=x=>x&&x[key]?`#${x[key]}${sub&&sub(x)!==''?`<small>${sub(x)}</small>`:''}`:null;
  const f=x=>x&&x[key]?1-(x[key]-1)/n:null;
  return {lab,a:t(A),h:t(H),av:f(A),hv:f(H),pct:true};
}
// Model vs market: two markers on one track, the gap between them shaded.
function trackHTML(rows){
  rows=rows.filter(Boolean); if(!rows.length) return '';
  return `<div class="trk-wrap"><div class="trk-leg"><span><b class="dot m"></b>Model</span><span><b class="dot k"></b>Market</span></div>${rows.map(r=>{
    const lo0=Math.min(r.m,r.k), hi0=Math.max(r.m,r.k), pad=Math.max((hi0-lo0)*.6,r.pad||3);
    const lo=r.min!=null?Math.max(r.min,lo0-pad):lo0-pad, hi=r.max!=null?Math.min(r.max,hi0+pad):hi0+pad;
    const pos=v=>Math.max(0,Math.min(100,(v-lo)/((hi-lo)||1)*100));
    const x=pos(r.m), y=pos(r.k);
    return `<div class="trk-row"><span class="trk-lab">${r.lab}</span><div class="trk"><i class="trk-gap" style="left:${Math.min(x,y)}%;width:${Math.abs(x-y)}%"></i><b class="trk-k" style="left:${y}%"></b><b class="trk-m" style="left:${x}%"></b></div><span class="trk-txt"><b>${r.mt}</b> <span class="muted">vs ${r.kt}</span></span></div>`;
  }).join('')}</div>`;
}
function infoATSHTML(g,p){
  if(!p||!(p.spreadPick||(p.lean&&p.total))) return '';
  const r=grade(g,p); const res=x=>x?` <span class="mres ${x}">${resText(x,g.state)}</span>`:'';
  const rows=[];
  if(p.spreadPick) rows.push(`<li>Spread side: <b>${esc(p.spreadPick)}</b>${res(r.ats)}</li>`);
  if(p.lean&&p.total){ const m=lineMove(g,p); const mv=g.state!=='post'&&m.total&&Math.abs(m.total.toward)>=2?` <span class="muted">· total moved ${Math.abs(m.total.toward)} ${m.total.toward>0?'toward':'against'} it (${m.total.then} \u2192 ${m.total.now})</span>`:'';
    rows.push(`<li>Total lean: <b>${esc(p.lean)} ${p.total}</b>${p.fTotal!=null?` <span class="muted">· model ${p.fTotal}, testing</span>`:''}${wxNote(p)}${r.totNow!=null&&g.state==='in'?` <span class="muted">(${r.totNow} now)</span>`:''}${res(r.tot)}${mv}</li>`); }
  return `<div class="ats-info"><h4>Spread &amp; total \u00b7 info only</h4><ul>${rows.join('')}</ul><p class="sub">Not a pick: every model ran about 48\u201350% against the spread (52.4% breaks even). NBA, NFL and college totals show the model\u2019s number with no over/under side, because those sides haven\u2019t won. The line-movement note on the card is the better read.</p></div>`;
}
function modelDetailHTML(g,p){
  const parts=[];
  if(p.proj&&p.proj.length===2) parts.push(vsHTML(g,[{lab:'Projected score',a:esc(p.proj[0]),h:esc(p.proj[1]),av:+p.proj[0],hv:+p.proj[1]}]));
  const t=[];
  if(p.win!=null&&p.vegas!=null) t.push({lab:'Win %',m:+p.win,k:+p.vegas,min:0,max:100,pad:8,mt:`${p.win}%`,kt:`${p.vegas}%`});
  if(p.kalshi!=null) t.push({lab:'Kalshi',m:+p.win,k:+p.kalshi,min:0,max:100,pad:8,mt:`${p.win}%`,kt:`${p.kalshi}%`});
  if(p.cover!=null) t.push({lab:'Cover',m:+p.cover,k:50,min:0,max:100,pad:8,mt:`${p.cover}%`,kt:'50%'});
  const L=modelLine(g,p);
  if(L&&L.market!=null) t.push({lab:'Spread',m:L.M,k:L.market,pad:3,mt:L.txt,kt:L.mtxt});
  if(p.fTotal!=null&&p.total!=null) t.push({lab:p._wx?'Total (wx)':'Total',m:+p.fTotal,k:+p.total,pad:3,mt:`${p.fTotal}`,kt:`${p.total}`});
  if(!parts.length&&!t.length&&!p.why) return '';
  return `<div><h4>Model vs market</h4>${parts.join('')}${trackHTML(t)}${p._wx?`<p class="muted" style="font-size:12.5px;margin:4px 0 0">Total includes weather: wind ${p._wx.wind} mph takes ${Math.abs(p._wx.adj)} pts off the formula (${p._wx.raw} → ${p.fTotal}). NFL backtest 2012–25.</p>`:''}${p.why?`<details class="why-d"><summary>Model's reasoning</summary><p class="why">${esc(p.why)}</p></details>`:''}</div>`;
}
// Team box-score stats as numbers we can draw: "5-12" efficiency -> %, "40-85" -> made, "32:15" -> minutes.
const STAT_LOWER=/turnover|penalt|errors|fouls|interception|fumble|sacked/i;
const STAT_NOB=/strikeouts|possession/i;
function statNum(k,v){
  v=String(v==null?'':v).trim(); if(!v) return null;
  let m=/^(\d+)-(\d+)$/.exec(v); if(m) return /eff/i.test(k)?(+m[2]?+m[1]/+m[2]:0):+m[1];
  m=/^(\d+):(\d+)$/.exec(v); if(m) return +m[1]+(+m[2])/60;
  const n=parseFloat(v.replace(/,/g,'')); return isNaN(n)?null:n;
}
function statsVisHTML(g,s,L,fox){
  if(!(s.stats&&s.stats.length===2&&s.stats[0].stats.length)) return '';
  const byK=t=>Object.fromEntries(t.stats.map(x=>[x.k,x]));
  const [a,b]=s.stats; const awayFirst=String(a.id)===String(g.away.id)||a.abbr===g.away.abbr;
  const A=byK(awayFirst?a:b), H=byK(awayFirst?b:a);
  let keys=L.stats.filter(k=>A[k]||H[k]); if(keys.length<3) keys=a.stats.slice(0,8).map(x=>x.k);
  const rows=keys.map(k=>{ const x=A[k], y=H[k];
    return {lab:(x||y).label,a:x?esc(x.v):null,h:y?esc(y.v):null,av:x?statNum(k,x.v):null,hv:y?statNum(k,y.v):null,lower:STAT_LOWER.test(k),nob:STAT_NOB.test(k)}; });
  const html=vsHTML(g,rows); return html?`<div><h4>Team stats <small class="muted">ESPN</small></h4>${html}${fox||''}</div>`:(fox?`<div><h4>Team stats</h4>${fox}</div>`:'');
}
function injDetailHTML(g,s){
  if(!s.inj||!s.inj.some(t=>t.list.length)) return `<div><h4>Injuries</h4><p class="muted">None posted yet.</p></div>`;
  const grp=st=>/out|reserve/i.test(st)?'out':/doubt/i.test(st)?'doubtful':/quest|day/i.test(st)?'questionable':'other';
  const li=(i,st)=>`<li>${esc(i.name)} <span>${esc(i.pos)}${st?` · ${esc(i.status)}`:''}${i.what?` · ${esc(i.what)}`:''}</span></li>`;
  const cols=s.inj.map(t=>{
    const c={out:[],doubtful:[],questionable:[],other:[]}; t.list.forEach(i=>c[grp(i.status)].push(i));
    const pills=['out','doubtful','questionable','other'].filter(k=>c[k].length).map(k=>`<span class="ipill ${k}">${c[k].length} ${k}</span>`).join('');
    const top=[...c.out,...c.doubtful], rest=[...c.questionable,...c.other];
    return `<div><b>${esc(t.abbr)}</b><div class="ipills">${pills||'<span class="muted" style="font-size:12.5px">None listed</span>'}</div>${top.length?`<ul>${top.slice(0,8).map(i=>li(i,c.doubtful.includes(i))).join('')}${top.length>8?`<li><span>+${top.length-8} more</span></li>`:''}</ul>`:''}${rest.length?`<details class="inj-more"><summary>Questionable &amp; other (${rest.length})</summary><ul>${rest.map(i=>li(i,true)).join('')}</ul></details>`:''}</div>`;
  }).join('');
  return `<div><h4>Injuries</h4><div class="injcols">${cols}</div></div>`;
}
// Dec 4 2026 (smoother cards): Details is split into tabs (Model · Game · Players · Injuries) instead of
// one ~2,400px column on a phone. Only the open tab is drawn. The tab bar sticks under the header with a
// close button, and closing scrolls the card back into view.
S.dtab=S.dtab||{};
const DTABS=[['model','Model'],['game','Game'],['players','Players'],['inj','Injuries']];
function dtabDefault(g,p){ return p?'model':'game'; }
function detail(g,p){
  const L=LEAGUES[S.league]; const s=S.sum[g.id];
  const tabs=DTABS.filter(([k])=>k!=='model'||p);
  let cur=S.dtab[g.id]; if(!tabs.some(([k])=>k===cur)) cur=dtabDefault(g,p);
  const bar=`<div class="dtabs" role="tablist">${tabs.map(([k,lab])=>`<button type="button" role="tab" aria-selected="${k===cur}" data-dtab="${g.id}|${k}">${lab}</button>`).join('')}<button class="dclose" type="button" data-more="${g.id}" aria-label="Close details">✕</button></div>`;
  const out=detailTab(g,p,s,L,cur);
  const v=g.venue; const w=S.wx[g.id];
  const place=[v&&v.fullName,v&&v.address&&[v.address.city,v.address.state].filter(Boolean).join(', ')].filter(Boolean).map(esc).join(' · ');
  const wxl=w&&!g.indoor?`${w.temp}°F${wxSky(w)?' '+esc(wxSky(w)):''}, wind ${w.wind}${w.gust>w.wind+5?` (gusts ${w.gust})`:''} mph, ${esc(wxWet(w)||`rain ${w.rain}%`)}`:'';
  const venue=`<div class="venue-l">\u{1F4CD} <b>${place||(S.league==='cbase'?'At '+esc(g.home.short||g.home.loc||''):'Venue TBA')}</b>${g.indoor?' · Indoors':''}${g.neutral?' · Neutral site':''}${wxl?` · ${wxl}`:''} · <a href="https://www.espn.com/${L.web}/${L.gp||'game'}/_/gameId/${g.id}" target="_blank" rel="noopener">ESPN</a></div>`;
  return `<div class="detail${S.justOpen===g.id?' d-in':''}">${bar}<div class="dpane">${out.filter(Boolean).join('')||'<p class="muted">Nothing here for this game yet.</p>'}</div>${venue}</div>`;
}
// Dec 5 2026: the Streak Board's top props for this game (its "Board export" job writes them every 2 hours).
const SB_URL='https://kfarris85.github.io/streak-board/';
S.sbTop=S.sbTop||{at:0,data:null,busy:false};
async function loadStreakTop(){
  const c=S.sbTop; if(c.busy||(c.data&&Date.now()-c.at<10*60e3)) return;
  c.busy=true;
  try{ const d=await getJSON(SB_URL+'data/top_props.json?t='+Math.floor(Date.now()/6e5)); if(d&&d.games){ c.data=d; c.at=Date.now(); S.open.forEach(id=>repaint(id)); } }catch(e){}
  c.busy=false;
}
function sbPropsHTML(g){
  loadStreakTop();
  const d=S.sbTop.data; if(!d) return '';
  const rows=d.games[S.league+'|'+g.id]; if(!rows||!rows.length) return '';
  const am=v=>v==null?'':(v>0?'+':'')+Math.round(v);
  const li=rows.slice(0,3).map(r=>`<li><b>${esc(r.name)}</b> <span>${esc(r.team)}</span><br><span class="sl">${esc(r.mk)} <b>${r.side==='over'?'o':'u'}${r.line}</b> · hit ${Math.round(r.r10*100)}% L10 · ${r.streak} straight${r.model===1?' · ✓ model':''} · ${r.book&&r.price!=null?`${esc(r.book)} ${am(r.price)}`:r.book?`${esc(r.book)} line`:`fair ${am(r.fair)} (est. line)`}</span></li>`).join('');
  return `<div><h4>Streak props · this game</h4><ul class="sbl">${li}</ul><a class="sb-more" href="${SB_URL}?game=${encodeURIComponent(S.league+'|'+g.id)}#board">All props for this game on the Streak Board ›</a></div>`;
}
/* Dec 14 2026 (the owner): Fox Sports as a second source for pre-game team stats (data/fox_stats.json, built on GitHub
   by scripts/fox_stats.py from Fox's public game pages). Shown next to ESPN's season numbers with a check mark
   when the two agree and a flag when they don't. Fox's NFL passing yards are net of sack yards (the league's
   official team figure); ESPN's pre-game passing yards are before sacks, so those two rows differ by design. */
S.fox={data:null,at:0,busy:false};
async function loadFox(){ const c=S.fox; if(c.busy||Date.now()-c.at<6e5) return; c.busy=true;
  try{ const d=await getJSON('data/fox_stats.json?t='+Math.floor(Date.now()/6e5)); if(d&&d.games){ c.data=d; S.open.forEach(id=>repaint(id)); } }catch(e){}
  c.at=Date.now(); c.busy=false; }
const foxSlug=v=>String(v||'').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/[.'&]/g,'').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
function foxFind(lg,g){
  const D=S.fox.data; if(!D) return null;
  const a=foxSlug(g.away.full), h=foxSlug(g.home.full), A=String(g.away.abbr||'').toUpperCase(), H=String(g.home.abbr||'').toUpperCase();
  const near=x=>{ const d=new Date(x.date+'T12:00:00'); return Math.abs(d-g.date)<2.2*864e5; };
  for(const x of D.games){ if(x.lg!==lg||!near(x)) continue;
    const ia=a?x.slug.indexOf(a):-1, ih=h?x.slug.indexOf(h):-1;
    if(ia>=0&&ih>=0&&ia!==ih) return {x,flip:ia>ih};
    const T=(x.teams||[]).map(t=>String(t).toUpperCase());
    if(T.length===2&&T.includes(A)&&T.includes(H)&&A!==H) return {x,flip:T[0]===H}; }
  return null;
}
const FOX_ESPN={
  nfl:{'PTS/G':'totalPointsPerGame','PASS YARDS':'passingYardsPerGame','RUSH YARDS':'rushingYardsPerGame','OPP PTS/G':'totalPointsPerGameAllowed','OPP PASS YARDS':'passingYardsPerGameAllowed','OPP RUSH YARDS':'rushingYardsPerGameAllowed'},
  nba:{'PPG':'avgPoints','RPG':'avgRebounds','APG':'avgAssists','TPG':'avgTotalTurnovers-avgTeamTurnovers','PPG Allowed':'avgPointsAgainst'},
  nhl:{'GPG':'avgGoals','SPG':'avgShots','GAA':'avgGoalsAgainst'}
};
FOX_ESPN.cfb=FOX_ESPN.nfl; FOX_ESPN.cbb=FOX_ESPN.nba;
const FOX_LAB={'PTS/G':'Points / game','PASS YARDS':'Pass yards / game','RUSH YARDS':'Rush yards / game','OPP PTS/G':'Points allowed / game','OPP PASS YARDS':'Pass yards allowed','OPP RUSH YARDS':'Rush yards allowed',
  'PPG':'Points / game','RPG':'Rebounds / game','APG':'Assists / game','TPG':'Turnovers / game','PPG Allowed':'Points allowed / game','GPG':'Goals / game','SPG':'Shots / game','SV':'Saves','A':'Assists / game','GAA':'Goals against avg'};
/* Dec 14 2026 (the owner: "too many items under the game cards"): Fox Sports no longer gets its own table. ESPN and Fox
   report the same official numbers, so averaging them adds nothing; Fox is used as a cross-check instead: one line
   under ESPN's team stats, naming any number that disagrees. */
function foxCheckHTML(g,s){
  if(!['nfl','cfb','nba','cbb','nhl'].includes(S.league)) return '';
  loadFox(); const f=foxFind(S.league,g); if(!f) return '';
  const x=f.x, M=FOX_ESPN[S.league]||{}, es={a:{},h:{}};
  if(s&&s.stats&&s.stats.length===2){ for(const t of s.stats){ const side=String(t.id)===String(g.away.id)||t.abbr===g.away.abbr?'a':'h'; for(const st of t.stats) es[side][st.k]=st.v; } }
  const n=v=>{ const z=parseFloat(String(v).replace(/,/g,'')); return isNaN(z)?null:z; };
  const same=(p,q)=>{ const a=n(p), b=n(q); if(a==null||b==null) return null; return Math.abs(a-b)<=Math.max(0.06,Math.abs(b)*0.006); };
  const ev=(side,k)=>{ if(!k) return null; if(k.includes('-')){ const [p,q]=k.split('-'), A=n(es[side][p]), B=n(es[side][q]); return A==null||B==null?null:(A-B).toFixed(1); } return es[side][k]??null; };
  let agree=0; const bad=[];
  for(const [lab,l,r] of x.stats){ const k=M[lab]; if(!k||((S.league==='nfl'||S.league==='cfb')&&/PASS YARDS/.test(lab))) continue;   // Fox pass yards are net of sacks on purpose
    for(const [side,fv] of [['a',f.flip?r:l],['h',f.flip?l:r]]){ const e=ev(side,k), c=e!=null?same(e,fv):null;
      if(c===true) agree++; else if(c===false) bad.push(`${(side==='a'?g.away:g.home).abbr||''} ${FOX_LAB[lab]||lab}: Fox ${fv}, ESPN ${e}`); } }
  if(!agree&&!bad.length) return '';
  const link=`<a href="${esc(x.url)}" target="_blank" rel="noopener">Fox ↗</a>`;
  return bad.length?`<p class="fx-chk"><b class="fx-no">⚠ Fox Sports differs on ${bad.length}</b> · ${esc(bad.join(' · '))} ${link}</p>`
    :`<p class="fx-chk"><b class="fx-ok">✓ Fox Sports agrees</b> on all ${agree} numbers it has ${link}</p>`;
}
/* Dec 14 2026 (the owner: "add all 3"): more team-stat sources in game details → Game tab, built on GitHub by
   scripts/team_sources.py: T-Rank for college hoops (data/torvik.json), MoneyPuck for the NHL (data/moneypuck.json),
   CollegeFootballData for college football (data/cfbd.json). Stats only; the better side of each row is bold. */
S.src=S.src||{};
function loadSrc(n){ const c=S.src[n]||(S.src[n]={data:null,at:0,busy:false}); if(c.busy||Date.now()-c.at<6e5) return c.data; c.busy=true;
  getJSON('data/'+n+'.json?t='+Math.floor(Date.now()/6e5)).then(d=>{ if(d&&d.teams){ c.data=d; S.open.forEach(id=>repaint(id)); if(S.nxQ) S.nxQ.forEach(id=>repaint(id)); } }).catch(()=>{}).then(()=>{ c.at=Date.now(); c.busy=false; });
  return c.data; }
function srcTable(g,title,link,credit,rows){
  rows=rows.filter(r=>r&&(r.a!=null||r.h!=null)); if(!rows.length) return '';
  const fm=(r,v)=>v==null?'—':r.f?r.f(v):v;
  const tr=rows.map(r=>{ const better=r.b&&r.a!=null&&r.h!=null&&r.a!==r.h?((r.b==='hi')===(r.a>r.h)?'a':'h'):'';
    const cell=(v,rk,side)=>`<td${better===side?' class="sx-b"':''}><b class="mono">${esc(fm(r,v))}</b>${rk?`<small>#${rk}</small>`:''}</td>`;
    return `<tr><th>${esc(r.lab)}${r.tip?` <small>${esc(r.tip)}</small>`:''}</th>${cell(r.a,r.ra,'a')}${cell(r.h,r.rh,'h')}</tr>`; }).join('');
  const r0=rows[0], hl=r0?`${esc(r0.lab)}: ${esc(g.away.abbr||'')} <b class="mono">${esc(fm(r0,r0.a))}</b> · ${esc(g.home.abbr||'')} <b class="mono">${esc(fm(r0,r0.h))}</b>`:'';
  const key=title.split(' ·')[0]; S.sxOpen=S.sxOpen||{};   // Dec 14 2026: folded by default to keep the Game tab short; stays open once opened
  return `<details class="fx sx sx-d" data-sx="${esc(key)}"${S.sxOpen[key]?' open':''}><summary><h4>${esc(title)}</h4><span class="sx-hl">${hl}</span></summary><table class="fx-t"><thead><tr><th></th><th>${esc(g.away.abbr||'')}</th><th>${esc(g.home.abbr||'')}</th></tr></thead><tbody>${tr}</tbody></table>${link?`<p class="fx-chk"><a href="${esc(link)}" target="_blank" rel="noopener">${esc(credit)} ↗</a></p>`:''}</details>`;
}
// Dec 20 2026: T-Rank only if the CBBD file failed (it 404'd while CBBD was still loading)
function torvikHTML(g){
  const C=loadSrc('cbbd'), cb=S.src.cbbd, T0=C||!(cb&&cb.at&&!cb.busy)?null:loadSrc('torvik'), D=C||T0; if(!D) return ''; const A=D.teams[String(g.away.id)], H=D.teams[String(g.home.id)]; if(!A&&!H) return '';
  const v=(t,k)=>t?t[k]:null, f=(t,k)=>t&&t.ff?t.ff[k]:null, p1=x=>x.toFixed(1), pc=x=>x.toFixed(1)+'%';
  return srcTable(g,C?'Adjusted efficiency · college hoops':'T-Rank · college hoops',C?'https://collegebasketballdata.com/':'https://barttorvik.com/',C?'CollegeBasketballData.com':'barttorvik.com',[
    {lab:C?'Rank (net rating)':'T-Rank',a:v(A,'rank'),h:v(H,'rank'),b:'lo',f:x=>'#'+x},
    {lab:'Net rating',tip:'pts / 100 vs average',a:v(A,'net'),h:v(H,'net'),b:'hi',f:x=>(x>0?'+':'')+x.toFixed(1)},
    {lab:'Adj. offense',tip:'pts / 100 poss',a:v(A,'adjoe'),h:v(H,'adjoe'),ra:v(A,'adjoeRk'),rh:v(H,'adjoeRk'),b:'hi',f:p1},
    {lab:'Adj. defense',tip:'pts allowed / 100',a:v(A,'adjde'),h:v(H,'adjde'),ra:v(A,'adjdeRk'),rh:v(H,'adjdeRk'),b:'lo',f:p1},
    {lab:'Tempo',tip:'poss / 40 min',a:v(A,'adjt'),h:v(H,'adjt'),f:p1},
    {lab:'Barthag',tip:'win % vs average team',a:v(A,'barthag'),h:v(H,'barthag'),b:'hi',f:x=>(x*100).toFixed(0)+'%'},
    {lab:'Wins above bubble',a:v(A,'wab'),h:v(H,'wab'),b:'hi',f:x=>(x>0?'+':'')+x.toFixed(1)},
    {lab:'Effective FG%',a:f(A,'efg'),h:f(H,'efg'),b:'hi',f:pc},{lab:'Opp. effective FG%',a:f(A,'efgD'),h:f(H,'efgD'),b:'lo',f:pc},
    {lab:'Turnover rate',a:f(A,'tov'),h:f(H,'tov'),b:'lo',f:pc},{lab:'Forced turnover rate',a:f(A,'tovD'),h:f(H,'tovD'),b:'hi',f:pc},
    {lab:'Off. rebound rate',a:f(A,'orb'),h:f(H,'orb'),b:'hi',f:pc},{lab:'Opp. off. rebound rate',a:f(A,'orbD'),h:f(H,'orbD'),b:'lo',f:pc},
    {lab:'Free-throw rate',a:f(A,'ftr'),h:f(H,'ftr'),b:'hi',f:p1},{lab:'3-point %',a:f(A,'p3'),h:f(H,'p3'),b:'hi',f:pc}]);
}
const MP_ALIAS={UTA:'UTAH',UTAH:'UTA',WAS:'WSH',WSH:'WAS',NJD:'NJ',SJS:'SJ',LAK:'LA',TBL:'TB'};
function mpHTML(g){
  const D=loadSrc('moneypuck'); if(!D) return ''; const T=ab=>D.teams[ab]||D.teams[MP_ALIAS[ab]]; const A=T(String(g.away.abbr||'')), H=T(String(g.home.abbr||'')); if(!A&&!H) return '';
  const v=(t,k)=>t?t[k]:null, pc=x=>x.toFixed(1)+'%', p2=x=>x.toFixed(2), sg=x=>(x>0?'+':'')+x.toFixed(1);
  return srcTable(g,'MoneyPuck · expected goals','https://moneypuck.com/','MoneyPuck.com',[
    {lab:'Expected goals share',tip:'all situations',a:v(A,'xgPct'),h:v(H,'xgPct'),b:'hi',f:pc},
    {lab:'5-on-5 xG share',a:v(A,'xgPct5'),h:v(H,'xgPct5'),b:'hi',f:pc},
    {lab:'5-on-5 shot attempt share',a:v(A,'cfPct5'),h:v(H,'cfPct5'),b:'hi',f:pc},
    {lab:'5v5 xG for / 60',a:v(A,'xgf60'),h:v(H,'xgf60'),b:'hi',f:p2},{lab:'5v5 xG against / 60',a:v(A,'xga60'),h:v(H,'xga60'),b:'lo',f:p2},
    {lab:'High-danger shots for / 60',a:v(A,'hdf60'),h:v(H,'hdf60'),b:'hi',f:x=>x.toFixed(1)},{lab:'High-danger shots against / 60',a:v(A,'hda60'),h:v(H,'hda60'),b:'lo',f:x=>x.toFixed(1)},
    {lab:'Power play xG / 60',a:v(A,'ppxg60'),h:v(H,'ppxg60'),b:'hi',f:p2},{lab:'Penalty kill xG against / 60',a:v(A,'pkxga60'),h:v(H,'pkxga60'),b:'lo',f:p2},
    {lab:'Goalies: saves above expected',tip:'goals',a:v(A,'gsax'),h:v(H,'gsax'),b:'hi',f:sg},
    {lab:'Finishing: goals minus xG',a:v(A,'fin'),h:v(H,'fin'),b:'hi',f:sg}]);
}
function cfbdHTML(g){
  const D=loadSrc('cfbd'); if(!D) return ''; const A=D.teams[String(g.away.id)], H=D.teams[String(g.home.id)]; if(!A&&!H) return '';
  const s=(t,k)=>t&&t.sp?t.sp[k]:null, o=(t,k)=>t?t.off[k]:null, d=(t,k)=>t?t.def[k]:null, p3=x=>x.toFixed(2), p1=x=>x.toFixed(1), pc=x=>x.toFixed(1)+'%';
  return srcTable(g,'Advanced · college football','https://collegefootballdata.com/','CollegeFootballData.com',[
    {lab:'SP+ rating',a:s(A,'rating'),h:s(H,'rating'),ra:s(A,'rank'),rh:s(H,'rank'),b:'hi',f:p1},
    {lab:'SP+ offense',a:s(A,'off'),h:s(H,'off'),ra:s(A,'offRk'),rh:s(H,'offRk'),b:'hi',f:p1},{lab:'SP+ defense',tip:'lower is better',a:s(A,'def'),h:s(H,'def'),ra:s(A,'defRk'),rh:s(H,'defRk'),b:'lo',f:p1},
    {lab:'Offense EPA / play',a:o(A,'ppa'),h:o(H,'ppa'),ra:o(A,'ppaRk'),rh:o(H,'ppaRk'),b:'hi',f:p3},{lab:'Defense EPA / play',tip:'allowed',a:d(A,'ppa'),h:d(H,'ppa'),ra:d(A,'ppaRk'),rh:d(H,'ppaRk'),b:'lo',f:p3},
    {lab:'Offense success rate',a:o(A,'sr'),h:o(H,'sr'),b:'hi',f:pc},{lab:'Defense success rate',tip:'allowed',a:d(A,'sr'),h:d(H,'sr'),b:'lo',f:pc},
    {lab:'Explosiveness',a:o(A,'expl'),h:o(H,'expl'),b:'hi',f:p3},
    {lab:'Points per scoring chance',a:o(A,'ppo'),h:o(H,'ppo'),b:'hi',f:p3},{lab:'Points allowed per chance',a:d(A,'ppo'),h:d(H,'ppo'),b:'lo',f:p3},
    {lab:'Defensive havoc rate',a:d(A,'havoc'),h:d(H,'havoc'),b:'hi',f:pc},
    {lab:'Avg. drive start',tip:'own yard line',a:o(A,'start')!=null?100-o(A,'start'):null,h:o(H,'start')!=null?100-o(H,'start'):null,b:'hi',f:x=>'own '+Math.round(x)}]);
}
/* Dec 14 2026 (the owner: "add sources for the best team stats"): NFL from nflverse play-by-play (data/nflverse.json) and NBA
   possession-based ratings + four factors from hoopR box scores (data/nba4.json), both built by scripts/team_sources.py. */
function nflvHTML(g){
  const D=loadSrc('nflverse'); if(!D) return ''; const A=D.teams[String(g.away.id)], H=D.teams[String(g.home.id)]; if(!A&&!H) return '';
  const o=(t,k)=>t?t.off[k]:null, d=(t,k)=>t?t.def[k]:null, p3=x=>(x>0?'+':'')+x.toFixed(2), pc=x=>x.toFixed(1)+'%';
  return srcTable(g,'EPA · NFL'+(D.through_week?' (thru wk '+D.through_week+')':''),'https://github.com/nflverse','nflverse',[
    {lab:'Net EPA / play',tip:'offense − defense',a:A&&A.net,h:H&&H.net,ra:A&&A.netRk,rh:H&&H.netRk,b:'hi',f:p3},
    {lab:'Offense EPA / play',a:o(A,'epa'),h:o(H,'epa'),ra:o(A,'epaRk'),rh:o(H,'epaRk'),b:'hi',f:p3},
    {lab:'Defense EPA / play',tip:'allowed',a:d(A,'epa'),h:d(H,'epa'),ra:d(A,'epaRk'),rh:d(H,'epaRk'),b:'lo',f:p3},
    {lab:'Pass EPA / dropback',a:o(A,'pass'),h:o(H,'pass'),ra:o(A,'passRk'),rh:o(H,'passRk'),b:'hi',f:p3},
    {lab:'Pass EPA allowed',a:d(A,'pass'),h:d(H,'pass'),ra:d(A,'passRk'),rh:d(H,'passRk'),b:'lo',f:p3},
    {lab:'Rush EPA / carry',a:o(A,'rush'),h:o(H,'rush'),ra:o(A,'rushRk'),rh:o(H,'rushRk'),b:'hi',f:p3},
    {lab:'Rush EPA allowed',a:d(A,'rush'),h:d(H,'rush'),ra:d(A,'rushRk'),rh:d(H,'rushRk'),b:'lo',f:p3},
    {lab:'Success rate',a:o(A,'sr'),h:o(H,'sr'),b:'hi',f:pc},{lab:'Success rate allowed',a:d(A,'sr'),h:d(H,'sr'),b:'lo',f:pc},
    {lab:'Explosive play rate',tip:'20+ pass, 10+ run',a:o(A,'expl'),h:o(H,'expl'),b:'hi',f:pc},
    {lab:'3rd-down conversion',a:o(A,'d3'),h:o(H,'d3'),b:'hi',f:pc},{lab:'3rd down allowed',a:d(A,'d3'),h:d(H,'d3'),b:'lo',f:pc},
    {lab:'Drives ending in a TD',a:o(A,'tdDrive'),h:o(H,'tdDrive'),b:'hi',f:pc},{lab:'TD drives allowed',a:d(A,'tdDrive'),h:d(H,'tdDrive'),b:'lo',f:pc},
    {lab:'Sacks taken',tip:'per dropback',a:o(A,'sack'),h:o(H,'sack'),b:'lo',f:pc},{lab:'Sack rate (defense)',a:d(A,'sack'),h:d(H,'sack'),b:'hi',f:pc},
    {lab:'Giveaways',tip:'per play',a:o(A,'to'),h:o(H,'to'),b:'lo',f:x=>x.toFixed(2)+'%'},{lab:'Takeaways',tip:'per play',a:d(A,'to'),h:d(H,'to'),b:'hi',f:x=>x.toFixed(2)+'%'}]);
}
function nba4HTML(g){
  const D=loadSrc('nba4'); if(!D) return ''; const A=D.teams[String(g.away.id)], H=D.teams[String(g.home.id)]; if(!A&&!H) return '';
  const v=(t,k)=>t?t[k]:null, p1=x=>x.toFixed(1), sg=x=>(x>0?'+':'')+x.toFixed(1), pc=x=>x.toFixed(1)+'%';
  return srcTable(g,'Four factors · NBA','https://github.com/sportsdataverse/hoopR-nba-data','hoopR / ESPN box scores',[
    {lab:'Net rating',tip:'pts / 100 poss',a:v(A,'net'),h:v(H,'net'),ra:v(A,'netRk'),rh:v(H,'netRk'),b:'hi',f:sg},
    {lab:'Net rating, last 10',a:v(A,'net10'),h:v(H,'net10'),ra:v(A,'net10Rk'),rh:v(H,'net10Rk'),b:'hi',f:sg},
    {lab:'Offensive rating',a:v(A,'ortg'),h:v(H,'ortg'),ra:v(A,'ortgRk'),rh:v(H,'ortgRk'),b:'hi',f:p1},
    {lab:'Defensive rating',tip:'allowed',a:v(A,'drtg'),h:v(H,'drtg'),ra:v(A,'drtgRk'),rh:v(H,'drtgRk'),b:'lo',f:p1},
    {lab:'Pace',tip:'poss / game',a:v(A,'pace'),h:v(H,'pace'),f:p1},
    {lab:'Effective FG%',a:v(A,'efg'),h:v(H,'efg'),b:'hi',f:pc},{lab:'Opp. effective FG%',a:v(A,'efgD'),h:v(H,'efgD'),b:'lo',f:pc},
    {lab:'Turnover rate',a:v(A,'tov'),h:v(H,'tov'),b:'lo',f:pc},{lab:'Forced turnover rate',a:v(A,'tovD'),h:v(H,'tovD'),b:'hi',f:pc},
    {lab:'Off. rebound rate',a:v(A,'orb'),h:v(H,'orb'),b:'hi',f:pc},{lab:'Opp. off. rebound rate',a:v(A,'orbD'),h:v(H,'orbD'),b:'lo',f:pc},
    {lab:'Free throws per FGA',a:v(A,'ftr'),h:v(H,'ftr'),b:'hi',f:p1},{lab:'Opp. free throws per FGA',a:v(A,'ftrD'),h:v(H,'ftrD'),b:'lo',f:p1},
    {lab:'3-point attempt rate',a:v(A,'p3a'),h:v(H,'p3a'),f:pc}]);
}
/* Dec 14 2026 (the owner: "Add MLS"): expected goals from American Soccer Analysis (data/asa_mls.json, scripts/team_sources.py). */
function mlsHTML(g){
  const D=loadSrc('asa_mls'); if(!D) return ''; const A=D.teams[String(g.away.id)], H=D.teams[String(g.home.id)]; if(!A&&!H) return '';
  const v=(t,k)=>t?t[k]:null, p2=x=>x.toFixed(2), sg=x=>(x>0?'+':'')+x.toFixed(2), pc=x=>x.toFixed(1)+'%';
  return srcTable(g,'Expected goals · MLS '+D.season,'https://app.americansocceranalysis.com/','American Soccer Analysis',[
    {lab:'xG difference',tip:'per game',a:v(A,'xgd'),h:v(H,'xgd'),ra:v(A,'xgdRk'),rh:v(H,'xgdRk'),b:'hi',f:sg},
    {lab:'xG for',tip:'per game',a:v(A,'xgf'),h:v(H,'xgf'),ra:v(A,'xgfRk'),rh:v(H,'xgfRk'),b:'hi',f:p2},
    {lab:'xG against',tip:'per game',a:v(A,'xga'),h:v(H,'xga'),ra:v(A,'xgaRk'),rh:v(H,'xgaRk'),b:'lo',f:p2},
    {lab:'Goals for',tip:'per game',a:v(A,'gf'),h:v(H,'gf'),b:'hi',f:p2},{lab:'Goals against',tip:'per game',a:v(A,'ga'),h:v(H,'ga'),b:'lo',f:p2},
    {lab:'Shots for',tip:'per game',a:v(A,'sf'),h:v(H,'sf'),b:'hi',f:x=>x.toFixed(1)},{lab:'Shots against',tip:'per game',a:v(A,'sa'),h:v(H,'sa'),b:'lo',f:x=>x.toFixed(1)},
    {lab:'Shot share',a:v(A,'tsr'),h:v(H,'tsr'),b:'hi',f:pc},
    {lab:'Goal diff. minus xG diff.',tip:'per game; + = running hot',a:v(A,'luck'),h:v(H,'luck'),f:sg},
    {lab:'Points per game',a:v(A,'ppg'),h:v(H,'ppg'),b:'hi',f:p2},{lab:'Expected points per game',a:v(A,'xppg'),h:v(H,'xppg'),b:'hi',f:p2}]);
}
function srcHTML(g){ return S.league==='cbb'?torvikHTML(g):S.league==='nhl'?mpHTML(g):S.league==='cfb'?cfbdHTML(g):S.league==='nfl'?nflvHTML(g):S.league==='nba'?nba4HTML(g):S.league==='mls'?mlsHTML(g):''; }
function detailTab(g,p,s,L,cur){
  const out=[];
  if(cur==='model'){
    if(p){ out.push(missDetailHTML(g,p)); out.push(modelDetailHTML(g,p)); out.push(infoATSHTML(g,p)); out.push(sbPropsHTML(g)); }
    out.push(linePathHTML(S.league,linesFor(S.league,g.id,g.away,g.home)));
    out.push(ratingTrendHTML(g));
    return out;
  }
  if(!s) return ['<div class="sk">Loading game detail…</div>'];
  if(cur==='game'){
    if(s.wp&&s.wp.length>1) out.push(`<div><h4>Win probability · ${esc(g.home.abbr)} (home)</h4>${spark(s.wp)}</div>`);
    out.push(statsVisHTML(g,s,L,g.state==='pre'?foxCheckHTML(g,s):'')); out.push(srcHTML(g)); out.push(rankHTML(g)); out.push(h2hHTML(g));
    return out;
  }
  if(cur==='inj'){
    const rows=alertRows(g); if(rows.length) out.push(`<div><h4>Flags</h4><div class="alerts-c" style="margin:0">${rows.map(x=>`<div class="al-row ${x.cls}"><span>${x.ic}</span><span class="al-t"><b>${esc(x.t)}</b> <span class="al-d">${esc(x.d)}</span></span></div>`).join('')}</div></div>`);
    out.push(injDetailHTML(g,s)); return out;
  }
  if(!p) out.push(sbPropsHTML(g));
  const plink=(n,id)=>`<button class="plink" type="button" data-pname="${esc(n)}"${id?` data-pid="${esc(id)}"`:''} data-plg="${esc(S.league)}" title="Open ${esc(n)} in Props">${esc(n)}</button>`;
  const topTitle=(lg=>lg==='nfl'||lg==='cfb'?'Starting QB · RB · WR · TE':lg==='nba'||lg==='cbb'?'2 offense · 2 defense':isBB(lg)?'Starting pitcher · top 4 hitters':'Top players')(S.league);
  const posTag=p=>{ const r=String(p.role||'').toUpperCase(), pos=String(p.pos||'').toUpperCase(); if(!pos||pos===r) return esc(p.pos||p.role||''); return `${esc(p.pos)} · ${esc(p.role)}`; };
  if(s.top&&s.top.length){
    out.push(`<div><h4>${esc(topTitle)} · ${g.state==='in'?'live':'this game'}</h4><div class="injcols">${s.top.map(t=>`<div><b>${esc(t.abbr)}</b><ul>${t.players.map(p=>`<li>${plink(p.name,p.id)} <span>${posTag(p)}</span><br><span class="sl">${p.line.map(x=>`${esc(x.k)} <b>${esc(x.v)}</b>`).join(' · ')||'—'}</span>${wavHTML(p.id,p.role)}</li>`).join('')}</ul></div>`).join('')}</div></div>`);
  } else if(s.leaders&&s.leaders.some(t=>t.cats.length)){
    out.push(`<div><h4>${esc(topTitle)} · season leaders</h4><div class="injcols">${s.leaders.map(t=>`<div><b>${esc(t.abbr)}</b><ul>${t.cats.map(c=>`<li>${plink(c.who,c.id)}<br><span class="sl">${esc(c.cat)}: <b>${esc(c.val)}</b></span>${wavHTML(c.id,c.role)}</li>`).join('')}</ul></div>`).join('')}</div></div>`);
  }
  return out;
}
// Tab switching inside Details, and the "+N more" link on a card (opens Details on Injuries)
document.addEventListener('click',e=>{
  const t=e.target.closest('[data-dtab]'); if(!t) return;
  const [id,k]=t.dataset.dtab.split('|'); S.dtab[id]=k; repaint(id);
  const nb=document.querySelector(`[data-id="${id}"] [data-dtab="${id}|${k}"]`); if(nb) nb.focus({preventScroll:true});
});
function syncBarH(){ const b=document.querySelector('.bar'); if(b) document.documentElement.style.setProperty('--barh',b.offsetHeight+'px'); }
window.addEventListener('resize',syncBarH); setTimeout(syncBarH,0);
/* ---------- slim stat strip (replaces the big summary tiles) ---------- */
// items: [value, label, cls]; empty/null values are skipped so pre-game boards stay short.
function stripHTML(items){
  return items.filter(x=>x&&x[0]!=null&&x[0]!==''&&x[0]!=='\u2014').map(([v,l,cls])=>`<span class="sp ${cls||''}"><b>${v}</b>${l}</span>`).join('');
}
const recTxt=r=>r[0]+r[1]?`${r[0]}\u2013${r[1]}`:null;
const recCls=r=>r[0]+r[1]?(r[0]>r[1]?'good':r[0]<r[1]?'bad':''):'';

/* Dec 27 2026 (the owner): Keep screen on. Off until switched on, remembered on this device, and shared by the dashboard, War Room and
   Streak Board (same address, so the same 'mgc_awake' setting). The browser drops the hold whenever the page is hidden; it comes back
   when the page does. Android can refuse it (low battery, power saving): the switch says Blocked and each tap tries again. */
const Awake=(()=>{
  let lk=null, busy=false, bad=false; const K='mgc_awake', can='wakeLock' in navigator&&window.top===window;
  const on=()=>{ try{ return localStorage.getItem(K)==='1'; }catch(e){ return false; } }, label=()=>!on()?'Off':bad?'Blocked':'On';
  const paint=()=>document.querySelectorAll('[data-awake]').forEach(b=>{ b.setAttribute('aria-pressed',String(on())); const l=b.querySelector('.ms'); if(l&&l.textContent!==label()) l.textContent=label(); });
  async function sync(){
    if(!can) return; if(!on()||document.hidden){ bad=false; if(lk){ const x=lk; lk=null; x.release().catch(()=>{}); } paint(); return; }
    if(lk||busy) return; busy=true;
    try{ const x=await navigator.wakeLock.request('screen'); lk=x; bad=false; x.addEventListener('release',()=>{ if(lk===x){ lk=null; if(on()&&!document.hidden) bad=true; paint(); } }); }catch(e){ bad=!document.hidden; }
    busy=false; if(lk&&(!on()||document.hidden)) sync(); else paint();
  }
  if(can){
    document.addEventListener('click',e=>{ if(e.target.closest&&e.target.closest('[data-awake]')){ try{ localStorage.setItem(K,on()?'0':'1'); }catch(_){} bad=false; paint(); sync(); } else if(on()&&!lk) sync(); });
    document.addEventListener('visibilitychange',sync); window.addEventListener('pageshow',sync); window.addEventListener('storage',e=>{ if(e.key===K) sync(); }); sync();
  }
  return {can,on,label};
})();
/* Dec 31 2026 (the owner): Retro look (black-border trading cards). Off until switched on, remembered on this device, and shared by the dashboard, War Room
   and Streak Board (same address, so the same 'mgc_retro' setting; `Retro` in each site's code, keep the three alike). Colors are under html.retro in the styles. */
const Retro=(()=>{
  const K='mgc_retro', H=document.documentElement, tc=document.querySelector('meta[name="theme-color"]'), dark=tc&&tc.content; let mem=null;
  const on=()=>{ if(mem!==null) return mem; try{ return localStorage.getItem(K)==='1'; }catch(e){ return false; } }, label=()=>on()?'On':'Off';
  function apply(){ const r=on(); H.classList.toggle('retro',r); if(tc) tc.content=r?'#0B0908':dark;
    if(r&&!document.getElementById('retroFont')){ const l=document.createElement('link'); l.id='retroFont'; l.rel='stylesheet'; l.href='https://fonts.googleapis.com/css2?family=Barlow+Semi+Condensed:wght@400;500;600;700;800&family=Caprasimo&display=swap'; document.head.appendChild(l); }
    document.querySelectorAll('[data-retro]').forEach(b=>{ b.setAttribute('aria-pressed',String(on())); const t=b.querySelector('.ms'); if(t) t.textContent=label(); }); }
  document.addEventListener('click',e=>{ if(!(e.target.closest&&e.target.closest('[data-retro]'))) return; const v=!on(); try{ localStorage.setItem(K,v?'1':'0'); mem=null; }catch(_){ mem=v; } apply(); const y=$('tabs').scrollTop, m=!!e.target.closest('#tabs'); setTimeout(()=>{ render(); if(m){ $('tabs').scrollTop=y; const b=document.querySelector('#tabs [data-retro]'); if(b) b.focus({preventScroll:true}); } },0);   // after this tap is done, or the menu would count it as a tap outside
  });
  window.addEventListener('storage',e=>{ if(e.key===K) apply(); }); window.addEventListener('pageshow',apply);
  return {on,label,apply};
})();

/* ---------- What's New (Dec 31 2026, the owner: "a what's new section that has new features and what they do") ----------
   Menu > What's New, route #/new. The list is data/whatsnew.json, newest first: {id, d:'YYYY-MM-DD', on:site, t:title, x:what it does, go, btn}. ids only go up.
   The badge counts entries newer than the last one seen on this device; a first visit counts the newest day's. Add an entry with every feature the owner can see. */
function wnLoad(){ return S.wn?Promise.resolve(S.wn):getJSON('data/whatsnew.json?t='+Math.floor(Date.now()/6e5)).then(j=>{ S.wn=(j&&j.items)||[]; return S.wn; }); }
function wnSeen(){ const v=store.get('newseen'); if(v!=null&&v!=='') return +v||0; const l=S.wn||[]; return l.length?Math.max(0,...l.filter(x=>x.d!==l[0].d).map(x=>x.id)):0; }
const wnCount=()=>{ const s=wnSeen(); return (S.wn||[]).filter(x=>x.id>s).length; };
const wnBadge=()=>{ const n=S.league==='new'?0:wnCount(); return n?`<span class="nx-nb" title="${n} new">${n} new</span>`:''; };
const wnDot=()=>{ const n=S.league==='new'?0:wnCount(); return n?`<span class="nx-nb" title="${n} new in What’s New">${n}</span>`:''; };
function renderNew(){
  const box=$('hist'); if(!box) return; const l=S.wn;
  if(!l){ box.innerHTML=`<div class="panel wn"><h3>What’s New</h3><p>${S.wnErr?'The list didn’t load. Check your signal and tap ↻.':'Loading…'}</p></div>`; return; }
  $('upd').textContent='What’s new'; if(S.wnFrom==null) S.wnFrom=wnSeen();
  const days=[...new Set(l.map(x=>x.d))], dt=d=>new Date(d+'T12:00').toLocaleDateString([], {weekday:'short',month:'long',day:'numeric'});
  const go=x=>x.sw==='retro'?`<button type="button" data-retro="1" aria-pressed="${Retro.on()}">Retro: <span class="ms" style="margin-left:4px">${Retro.label()}</span></button>`:!x.go?'':x.go.startsWith('#/')?`<button type="button" data-wngo="${esc(x.go)}">${esc(x.btn||'Open')}</button>`:`<a href="${esc(x.go)}">${esc(x.btn||'Open')}</a>`;
  box.innerHTML=`<div class="panel wn"><h3>What’s New</h3><p>New features on Game Center, War Room and Streak Board, and what each one does.</p>${days.map(d=>`<h4>${esc(dt(d))}</h4><ul>${l.filter(x=>x.d===d&&!(NOODDS&&x.odds)).map(x=>`<li><div><b>${esc(x.t)}${x.id>S.wnFrom?'<em>New</em>':''}</b><small>${esc(x.on)}</small></div><div>${go(x)}</div><p>${esc(x.x)}</p></li>`).join('')}</ul>`).join('')}</div>`;
  store.set('newseen',String(Math.max(0,...l.map(x=>x.id))));
}
function loadNew(force){ if(force) S.wn=null; S.wnErr=false; renderNew(); wnLoad().catch(()=>{ S.wnErr=true; }).then(()=>{ if(S.league==='new'){ renderNew(); nxChrome(); } }); }
document.addEventListener('click',e=>{ const b=e.target.closest&&e.target.closest('[data-wngo]'); if(b) location.hash=b.dataset.wngo; });
setTimeout(()=>wnLoad().then(()=>{ if(!wnCount()) return; nxChrome(); if($('tabs').hidden) $('tabs').innerHTML=menuHTML(); else { const t=document.querySelector('#tabs [data-l="new"]'); if(t&&!t.querySelector('.nx-nb')) t.insertAdjacentHTML('beforeend',wnBadge()); } }).catch(()=>{}),2500);
/* ---------- hamburger menu (sport + tool tabs) ---------- */
function curLabel(){
  const L=LEAGUES[S.league]; if(L) return (MENU_ICON[S.league]||'')+' '+L.label;
  return {home:'\u{1F3E0} Home',ufc:'\u{1F94A} UFC',pga:'⛳ PGA Tour',mv:'\u25A6 Multiview',arena:'\u25B6 Arena',props:'\u{1F3AF} Player props',stars:'\u2605 Today',lines:'\u2696 Line check',team:'Team',status:'\u{1F9EA} System status',odds:'\u{1F4C8} Season odds',ranks:'Power ratings',new:'What’s New',bracket:'\u{1F3C6} Brackets',hist:'\u{1F4CA} Track record'}[S.league]||'Menu';
}
function setCurLbl(){ const el=$('curlbl'); if(el) el.innerHTML=curLabel(); }
function setMenu(open){ const m=$('tabs'), b=$('menubtn'); if(!m||!b) return; m.hidden=!open; const sc=$('scrim'); if(sc) sc.hidden=!open; b.setAttribute('aria-expanded',String(open)); b.setAttribute('aria-label',open?'Close menu':'Open menu'); if(open) ovPush(); else ovDrop(); }
/* Jan 1 2027: the phone's Back button closes an open menu or the Sports sheet instead of leaving the page. Opening one adds a history entry marked ov; picking a
   page from it reuses that entry (navSync), and closing it any other way takes the entry back out. */
const ovOn=()=>!$('tabs').hidden||!!S.spOn;
function ovPush(){ const st=history.state||{}; if(!st.ov) try{ history.pushState({...st,ov:1},''); }catch(e){} }
function ovDrop(){ setTimeout(()=>{ if((history.state||{}).ov&&!ovOn()&&!S.ovPop){ S.ovPop=true; history.back(); } },0); }
const ovClean=()=>{ const st=history.state; if(st&&st.ov&&!ovOn()){ const {ov,...r}=st; try{ history.replaceState(r,''); }catch(e){} } };
window.addEventListener('popstate',e=>{ if(S.ovPop){ S.ovPop=false; e.stopImmediatePropagation(); if(S.ovTop){ S.ovTop=false; [0,80].forEach(t=>setTimeout(()=>window.scrollTo(0,0),t)); } return; }
  if(ovOn()){ e.stopImmediatePropagation(); setMenu(false); nxSportSheet(false); return; } ovClean(); },true);
ovClean();
const toTop=()=>{ try{ window.scrollTo({top:0,behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'auto':'smooth'}); }catch(e){ window.scrollTo(0,0); } };
/* A tap on the page you're already on goes to its top; in War Room, back to its game list */
function sameTap(){ if(S.league==='war'&&S.warSub){ S.warFrom=null; goWar(''); window.scrollTo(0,0); } else if((history.state||{}).ov) S.ovTop=true; else toTop(); }
/* Dec 13 2026: desktop sidebar hide / pin (button at the top of the menu, or the [ key) */
if(store.get('sbh')==='1') document.documentElement.classList.add('sbh');
function sbhToggle(){ const on=!document.documentElement.classList.contains('sbh'); document.documentElement.classList.toggle('sbh',on); store.set('sbh',on?'1':'0'); setMenu(false); const m=$('tabs'); if(m) m.innerHTML=nxMenuHTML(); }
document.addEventListener('click',e=>{ if(e.target.closest('[data-sbh]')){ e.preventDefault(); sbhToggle(); } },true);
document.addEventListener('keydown',e=>{ if(e.key!=='['||e.ctrlKey||e.metaKey||e.altKey||window.innerWidth<1000) return; const a=document.activeElement; if(a&&(/^(input|textarea|select)$/i.test(a.tagName)||a.isContentEditable)) return; sbhToggle(); });
document.addEventListener('click',e=>{
  if(e.target.closest('#menubtn')){ setMenu($('tabs').hidden); return; }
  if(!$('tabs').hidden&&!e.target.closest('#tabs')) setMenu(false);
});
document.addEventListener('click',e=>{ if(!e.target.closest('details[data-act]')) document.querySelectorAll('details[data-act][open]').forEach(x=>x.open=false); });
document.addEventListener('keydown',e=>{ if(e.key==='Escape') document.querySelectorAll('details[data-act][open]').forEach(x=>x.open=false); if(e.key==='Escape'&&!$('tabs').hidden){ setMenu(false); $('menubtn').focus(); } });

/* ---------- events ---------- */
document.addEventListener('click',e=>{
  const t=e.target.closest('[data-l],[data-f],[data-cbs],[data-more],[data-hl]'); if(!t) return;
  if(t.dataset.hl){ S.hLg=t.dataset.hl; renderHistory(); return; }
  if(t.dataset.l){ setMenu(false); if(t.dataset.l===S.league){ sameTap(); return; } S.league=t.dataset.l; store.set('league',S.league); S.token++; clearTimeout(S.timer); S.events=[]; S.evTok=-1; S.date=null; S.week=null; S.wkDay=null; S.seasontype=null; S.weekNum=null; S.open.clear(); render(); openView(); }
  else if(t.dataset.cbs){ store.set('cbscope',t.dataset.cbs); render(); }
  else if(t.dataset.f){ S.filter=t.dataset.f; render(); }
  else if(t.dataset.more){ const id=t.dataset.more; const closing=S.open.has(id)&&!t.dataset.dtabGo;
    if(closing) S.open.delete(id); else { if(!S.open.has(id)) S.justOpen=id; S.open.add(id); if(t.dataset.dtabGo) S.dtab[id]=t.dataset.dtabGo; }
    const g=S.events.find(x=>x.id===id); repaint(id); setTimeout(()=>{ if(S.justOpen===id) S.justOpen=null; },400);
    // closing from far down a long card: bring the card's top back into view
    if(closing){ const el=document.querySelector(`[data-id="${id}"]`); if(el&&el.getBoundingClientRect().top<0) el.scrollIntoView({block:'start'}); }
    if(g&&S.open.has(id)){ const tok=S.token; Promise.all([loadSummary(g),loadWx(g)]).then(()=>{ if(tok===S.token){ repaint(id); renderAlerts(); } }); } }
});
function step(dir){
  const L=LEAGUES[S.league];
  if(L.nav==='day'){ const d=parseYmd(S.date||ymd(new Date())); d.setDate(d.getDate()+dir); S.date=ymd(d); }
  else { if(S.weekNum==null) return; S.week=Math.max(1,S.weekNum+dir); S.weekNum=S.week; }
  S.events=[]; S.evTok=-1; S.wkDay=null; S.open.clear(); render(); loadBoard();
}
$('prev').onclick=()=>step(-1); $('next').onclick=()=>step(1);
$('today').onclick=()=>{S.wkDay=null;S.date=null;S.week=null;S.seasontype=null;S.events=[]; S.evTok=-1;S.open.clear();render();loadBoard();};
$('refresh').onclick=()=>{ if(S.league==='new'){ loadNew(true); return; } if(S.league==='props'){ loadProps(true); return; } if(S.league==='arena'){ loadArena(true); return; } if(S.league==='home'){ loadData().then(()=>loadHome(true)); return; } if(S.league==='status'){ S.stAt=0; loadStatus(); return; } if(S.league==='team'){ S.teamCtx=null; loadTeam(); return; } if(S.league==='lines'){ loadData().then(renderLines); return; } if(S.league==='odds'||S.league==='bracket'){ S.xLoaded=0; openView(); return; } if(S.league==='ranks'){ S.rHist=null; openView(); return; } if(S.league==='ufc'){ loadUFC(); return; } if(S.league==='hist'){S.hRows=null;loadData().then(loadHistory);return;} if(S.league==='stars'){loadData().then(loadStars);return;} if(S.league==='mv'){loadMV(true);return;} S.sum={};loadBoard();};
function wake(){ if(document.hidden) return; if(LEAGUES[S.league]&&(!S.last||Date.now()-S.last>20000)) loadBoard(); else if(S.league==='ufc'&&(!S.ufLast||Date.now()-S.ufLast>20000)) loadUFC(); else if(S.league==='pga'&&(!S.pgLast||Date.now()-S.pgLast>20000)) loadPGA(); else if(S.league==='stars'&&(!S.stLast||Date.now()-S.stLast>20000)) loadStars(); }
document.addEventListener('visibilitychange',wake);
window.addEventListener('focus',wake);
window.addEventListener('pageshow',e=>{ if(e.persisted) wake(); });
setInterval(()=>{ if(document.hidden) return; if(LEAGUES[S.league]&&!S.busy&&S.last&&Date.now()-S.last>(S.events.some(g=>g.state==='in'||(g.state==='pre'&&g.date-Date.now()<90000&&Date.now()-g.date<3*36e5))?45000:150000)) loadBoard(); else if(S.league==='stars'&&S.stLast&&Date.now()-S.stLast>150000) loadStars(); },15000);
setInterval(()=>{ if(S.league==='war'){ const u=$('upd'); if(u.textContent!=='War Room') u.textContent='War Room'; u.classList.remove('live','busy'); return; } if(S.league==='home'){ const u=$('upd'); const a=S.home.t?Math.round((Date.now()-S.home.t)/1000):null; const tx=homeDown()?'No connection to ESPN':S.homeFlight?'Updating…':a==null?'Loading…':'Updated '+(a<60?'just now':Math.floor(a/60)+' min ago'); if(u.textContent!==tx) u.textContent=tx; u.classList.toggle('busy',!!S.homeFlight); u.classList.remove('live'); return; } if(S.league==='arena'||S.league==='props'){ const u=$('upd'), ar=S.league==='arena', tx=!ar?'Player props':window.__GC_AR?window.__GC_AR.arAge():'Loading games…'; if(u.textContent!==tx) u.textContent=tx; u.classList.remove('busy'); u.classList.remove('live'); return; }   /* Dec 22 2026: the Arena and Fantasy (now Player props) had no header line, so it stayed on Loading… */ if(S.league==='status'){ $('upd').textContent=S.stAt?'Checked '+new Date(S.stAt).toLocaleTimeString([], {hour:'numeric',minute:'2-digit'}):'System status'; return; } if(S.league==='team'){ $('upd').textContent=S.league==='team'&&S.team?S.team.name:'Matchup'; return; }  if(S.league==='ranks'){ $('upd').textContent='Power ratings'; return; } if(S.league==='odds'||S.league==='bracket'){ $('upd').textContent=S.simUpd?'Simulated '+S.simUpd:'Season odds'; return; } if(S.league==='lines'){ $('upd').textContent=S.dataUpdated?'Picks updated '+S.dataUpdated:'Line check'; return; } if(S.league==='ufc'){ $('upd').textContent=S.ufBusy?'Loading fights…':(S.ufLast?'Updated '+new Date(S.ufLast).toLocaleTimeString([], {hour:'numeric',minute:'2-digit'}):'UFC'); return; } if(S.league==='hist'){ $('upd').textContent=S.hBusy?'Grading recent picks…':(S.dataUpdated?'Data updated '+S.dataUpdated:'Pick history'); return; } if(S.league==='stars'){ $('upd').textContent=S.stBusy?'Loading scores…':'Picks for the next 3 days'; return; } if(S.league==='pga'){ const D=S.pga&&(S.pga.events||[])[0]; $('upd').textContent=S.pgErr?'Couldn’t update':S.pga?(((D||{}).status||{}).type||{}).state==='in'?'Live · updates every 45 sec':'Up to date':'Loading…'; return; } if(S.league==='mv'){ $('upd').textContent=S.mvLast?'Updated '+new Date(S.mvLast).toLocaleTimeString([], {hour:'numeric',minute:'2-digit',second:'2-digit'})+(S.mv.some(x=>(S.mvEv[x.lg+'|'+x.id]||{}).state==='in')?' · live':''):'Multiview'; return; } if(S.err&&!S.busy&&LEAGUES[S.league]){ const u=$('upd'); u.textContent='No connection to ESPN'; u.classList.remove('live','busy'); return; } if(!S.last) return; const s=Math.max(0,Math.round((S.next-Date.now())/1000));
  // Dec 4 2026: calmer header - no per-second countdown. A dot pulses while a refresh is running;
  // otherwise "Updated just now / N min ago". Exact time and next refresh are in the tooltip.
  const u=$('upd'), age=Math.round((Date.now()-S.last)/1000), live=S.events.some(g=>g.state==='in');
  const txt=S.busy?'Updating…':(live?'Live · ':'')+'Updated '+(age<60?'just now':Math.floor(age/60)+' min ago');
  if(u.textContent!==txt) u.textContent=txt; u.classList.toggle('busy',!!S.busy); u.classList.toggle('live',live&&!S.busy);
  u.title=`Last update ${S.last.toLocaleTimeString([], {hour:'numeric',minute:'2-digit',second:'2-digit'})} · next in ${s}s`; },1000);

/* ---------- search: games + players ---------- */
let qTimer=null, qSeq=0;
function setQuery(v){ $('q').value=v; S.q=v.trim().toLowerCase(); $('qclear').hidden=!S.q; if(S.league!=='hist') render(); }
$('q').addEventListener('input',e=>{
  setQuery(e.target.value); clearTimeout(qTimer);
  if(S.q.length<3){ $('sres').hidden=true; return; }
  qTimer=setTimeout(()=>searchPlayers(S.q),400);
});
$('q').addEventListener('keydown',e=>{ if(e.key==='Escape'){ setQuery(''); $('sres').hidden=true; } if(e.key==='Enter'){ clearTimeout(qTimer); if(S.q.length>=2) searchPlayers(S.q); e.target.blur(); } });
$('qbtn').onclick=()=>{ const b=$('qbox'); b.hidden=!b.hidden&&!S.q; $('qbtn').setAttribute('aria-expanded',String(!b.hidden)); if(!b.hidden) $('q').focus(); };
$('qclear').onclick=()=>{ setQuery(''); $('sres').hidden=true; $('q').focus(); };
function gameNote(){
  if(!S.q||S.league==='hist'||!LEAGUES[S.league]) return '';
  const n=S.events.filter(g=>matchGame(g,S.q)).length;
  return `<p class="sub" style="margin:0">${n?`${n} ${LEAGUES[S.league].label} game${n===1?'':'s'} below match “${esc(S.q)}”.`:`No ${LEAGUES[S.league].label} games on this ${LEAGUES[S.league].nav==='day'?'date':'week'} match “${esc(S.q)}”.`}</p>`;
}
async function searchPlayers(q,autoName){
  const my=++qSeq; const box=$('sres'); box.hidden=false;
  box.innerHTML=`<div class="panel">${gameNote()}<p class="muted" style="margin:0">Searching players…</p></div>`;
  let found=[], err=null;
  try{
    const d=await getJSON(WEBAPI+'common/v3/search?limit=20&type=player&query='+encodeURIComponent(q),12000);
    const seen=new Set();
    (function walk(o){ if(!o||typeof o!=='object') return; if(Array.isArray(o)){o.forEach(walk);return;}
      const m=/l:(\d+)~a:(\d+)/.exec(o.uid||'');
      if(m&&o.displayName&&LG_BY_ID[m[1]]&&!seen.has(m[2])){ seen.add(m[2]);
        found.push({id:m[2],lg:LG_BY_ID[m[1]],name:o.displayName,sub:o.subtitle||o.description||'',img:(o.image&&(o.image.default||o.image.href))||(o.headshot&&o.headshot.href)||''}); }
      for(const k in o) if(o[k]&&typeof o[k]==='object') walk(o[k]); })(d);
  }catch(e){ err=e.name==='AbortError'?'timed out':e.message; }
  if(my!==qSeq) return;
  if(autoName){ const hit=found.find(f=>f.name.toLowerCase()===autoName.toLowerCase())||(found.length===1?found[0]:null); if(hit) return openPlayer(hit); }
  box.innerHTML=`<div class="panel">${gameNote()}${nxFind(S.q)}
    ${found.length?`<h3>Players</h3><div class="plist">${found.map(f=>`<button class="pbtn" type="button" data-player="${f.lg}|${f.id}|${esc(f.name)}|${esc(f.img)}">${f.img?`<img src="${esc(f.img)}" alt="" loading="lazy">`:'<span class="ph"></span>'}<span><b>${esc(f.name)}</b><span>${esc(f.sub)}</span></span><em>${HLG[f.lg]||''}</em></button>`).join('')}</div>`
    :`<p class="muted" style="margin:0">${err?`Player search couldn’t reach ESPN (${esc(err)}).`:`No NFL, college football, NBA, college basketball or MLB players match “${esc(q)}”.`}</p>`}</div>`;
}
const val=(o,...ks)=>{for(const k of ks){ if(o==null) return undefined; o=o[k]; } return o;};
/* the daily/weekly models publish opponent-adjusted defensive ratings for some leagues */
function modelDef(lg,id,t){
  try{
    if(lg==='nfl'){ const R=S.nflRanks, e=R&&R.teams&&R.teams[t.abbr];
      if(e&&e.def) return {rank:+e.def,n:R.n||32,src:'NFL model',detail:e.defEpa!=null?(e.defEpa>=0?'+':'')+(+e.defEpa).toFixed(3)+' EPA allowed per play':null}; }
    if(lg==='cbb'){ const R=S.cbbRanks, e=R&&R.teams&&R.teams[String(id)];
      if(e&&e.defRank) return {rank:+e.defRank,n:R.n||0,src:'CBB model',detail:e.def!=null?(+e.def).toFixed(1)+' defensive rating':null}; }
  }catch(e){}
  return null;
}
/* which published defensive split answers THIS stat for THIS player */
/* the grade for one stat against one defense, from the model's own per-category split */
/* one grade per defense, from the best source available for that league */
/* opponent defense: points (runs) allowed per game from ESPN standings */
async function defense(lg){
  S.def=S.def||{}; const c=S.def[lg]; if(c&&c.v===3&&Date.now()-c.t<36e5) return c;
  const d=await getJSON(ESPNV2+LEAGUES[lg].path+'/standings',15000);
  const teams={};
  (function walk(o){ if(!o||typeof o!=='object') return; if(Array.isArray(o)){o.forEach(walk);return;}
    if(o.team&&o.team.id&&Array.isArray(o.stats)){
      const s={}; o.stats.forEach(x=>{ if(x&&x.name&&x.value!=null) s[x.name]=+x.value; });
      const gp=s.gamesPlayed||((s.wins||0)+(s.losses||0)+(s.ties||0)+(s.otLosses||0));
      let pa=s.avgPointsAgainst; if(!(pa>0)&&s.pointsAgainst>0&&gp>0) pa=s.pointsAgainst/gp;
      let pf=s.avgPointsFor; if(!(pf>0)&&s.pointsFor>0&&gp>0) pf=s.pointsFor/gp;
      if(pa>0&&!teams[o.team.id]) teams[o.team.id]={id:String(o.team.id),pa,pf:pf>0?pf:null,gp:gp||null,abbr:o.team.abbreviation||'',name:o.team.displayName||''};
      return; }
    for(const k in o) if(o[k]&&typeof o[k]==='object') walk(o[k]); })(d);
  const ids=Object.keys(teams); if(!ids.length) throw new Error('no standings data');
  const avg=ids.reduce((s,i)=>s+teams[i].pa,0)/ids.length;
  [...ids].sort((a,b)=>teams[a].pa-teams[b].pa).forEach((id,i)=>{teams[id].rank=i+1;});
  const withPf=ids.filter(i=>teams[i].pf!=null);
  [...withPf].sort((a,b)=>teams[b].pf-teams[a].pf).forEach((id,i)=>{teams[id].oRank=i+1;});
  [...withPf].sort((a,b)=>(teams[b].pf-teams[b].pa)-(teams[a].pf-teams[a].pa)).forEach((id,i)=>{teams[id].nRank=i+1;});
  /* pace: a fast team concedes more just by playing more possessions, which is not defense.
     Divide points allowed by the team's own scoring environment relative to the league. */
  const tot=withPf.length?withPf.reduce((s,i)=>s+teams[i].pf+teams[i].pa,0)/withPf.length:null;
  ids.forEach(i=>{ const t=teams[i];
    t.pace=(tot&&t.pf!=null)?((t.pf+t.pa)/tot):1;
    t.paAdj=t.pace>0?t.pa/t.pace:t.pa; });
  [...ids].sort((a,b)=>teams[a].paAdj-teams[b].paAdj).forEach((id,i)=>{teams[id].aRank=i+1;});
  /* the model's own opponent-adjusted defensive rating beats raw points allowed where it exists */
  let mN=0;
  ids.forEach(i=>{ const m=modelDef(lg,i,teams[i]); if(m){ teams[i].m=m; mN++; } });
  return (S.def[lg]={v:3,t:Date.now(),teams,avg,n:ids.length,nO:withPf.length,paceOn:!!tot,mN});
}
/* opponent-weighted season averages for the top players inside game details */
S.wav={};
S.ros={};
function wavCols(lg,role){
  role=String(role||'').toLowerCase();
  if(lg==='nfl'||lg==='cfb'){
    if(role==='qb'||role.startsWith('pass')) return {anchor:['CMP','C/ATT','COMP'],cols:[['YDS',['passingYards']],['TD',['passingTouchdowns']],['INT',['interceptions']]]};
    if(role==='rb'||role.startsWith('rush')) return {anchor:['CAR','ATT'],cols:[['CAR',['rushingAttempts']],['YDS',['rushingYards']],['TD',['rushingTouchdowns']]]};
    return {anchor:['REC'],cols:[['REC',['receptions']],['YDS',['receivingYards']],['TD',['receivingTouchdowns']]]};
  }
  if(lg==='nba'||lg==='cbb') return {anchor:[],cols:[['PTS',['points']],['REB',['totalRebounds','rebounds']],['AST',['assists']],['MIN',['minutes']]]};
  if(isBB(lg)&&(role==='sp'||role==='pitcher')) return {anchor:[],cols:[['IP',['innings']],['ER',['earnedRuns']],['K',['strikeouts']],['BB',['walks']]]};
  return {anchor:[],cols:[['H',['hits']],['HR',['homeRuns']],['RBI',['RBIs','RBI','runsBattedIn']]]};
}
function colIndex(labels,names,label,cands,anchor){
  for(const n of cands){ const i=(names||[]).indexOf(n); if(i>=0) return i; }
  let start=0; for(const a of anchor){ const i=labels.indexOf(a); if(i>=0){ start=i; break; } }
  for(let i=start;i<labels.length;i++) if(labels[i]===label) return i;
  return labels.indexOf(label);
}
const NFLV={LAR:'LA',WSH:'WAS'};
function modelRankHTML(g){
  const R=S.nflRanks; if(S.league!=='nfl'||!R||!R.teams) return '';
  const get=t=>R.teams[NFLV[t.abbr]||t.abbr]; const A=get(g.away), H=get(g.home); if(!A&&!H) return '';
  const n=R.n||32; const sg=x=>x==null?'':(x>=0?'+':'')+x;
  const edge=(o,d)=>{ const x=(o-d)/n; return Math.abs(x)<0.15?'even matchup':x<0?'edge to the offense':'edge to the defense'; };
  const ml=(o,on,dn,d)=>o&&d?`<li><b>${esc(on.abbr)}</b> offense <b>#${o.off}</b> vs <b>${esc(dn.abbr)}</b> defense <b>#${d.def}</b> <span class="muted">· ${edge(o.off,d.def)}</span></li>`:'';
  const thru=R.through?new Date(R.through+'T12:00:00').toLocaleDateString([], {month:'short',day:'numeric'}):'';
  return `<div><h4>Your NFL model · rank of ${n}</h4>${vsHTML(g,[rankRow('Power',A,H,'power',n,t=>sg(t.rating)),rankRow('Offense',A,H,'off',n,()=>''),rankRow('Defense',A,H,'def',n,()=>'')])}
    <ul class="rk-m" style="margin-top:8px">${ml(A,g.away,g.home,H)}${ml(H,g.home,g.away,A)}</ul>${thru?`<p class="vs-note">EPA per play, games through ${thru}. Longer bar = better rank.</p>`:''}</div>`;
}
function powerOnlyHTML(g){
  const lg=S.league; const R=lg==='nba'?S.nbaRanks:lg==='cfb'?S.cfbRanks:lg==='cbb'?S.cbbRanks:lg==='cbase'?cbaseRanks():null; if(!R||!R.teams) return '';
  const get=t=>(lg==='cfb'||lg==='cbb'||lg==='cbase')?R.teams[String(t.id)]:R.teams[t.abbr]; const A=get(g.away), H=get(g.home); if(!A&&!H) return '';
  const n=R.n||Object.keys(R.teams).length;
  const sg=x=>x==null?'':(x>=0?'+':'')+x;
  const asof=R.asof?new Date(R.asof+'T12:00:00').toLocaleDateString([], {month:'short',day:'numeric'}):R.through?new Date(String(R.through).slice(0,10)+'T12:00:00').toLocaleDateString([], {month:'short',day:'numeric'}):'';
  let rows, name;
  if(lg==='nba'){
    name='NBA';
    rows=[rankRow('Power (full health)',A,H,'rank',n,t=>sg(t.power)),rankRow('Tonight (with injuries)',A,H,'nowRank',n,t=>sg(t.powerNow)),
      {lab:'Recent form',a:A&&A.form!=null?sg(A.form):null,h:H&&H.form!=null?sg(H.form):null,av:A?A.form:null,hv:H?H.form:null,signed:true}];
  } else if(lg==='cbb'){
    name='college hoops';
    rows=[rankRow('Power',A,H,'rank',n,t=>sg(t.rating)),rankRow('Offense',A,H,'offRank',n,t=>sg(t.off)),rankRow('Defense',A,H,'defRank',n,t=>sg(t.def))];
  } else {
    name=lg==='cbase'?'college baseball':'college football';
    rows=[rankRow('Power',A,H,'rank',n,t=>sg(t.rating))];
  }
  let gap='';
  if(A&&H){ const a=lg==='nba'?A.powerNow:A.rating, h=lg==='nba'?H.powerNow:H.rating; if(a!=null&&h!=null){ const d=h-a; gap=`<p class="vs-say"><b>${esc(d>=0?g.home.abbr:g.away.abbr)}</b> rates <b>${Math.abs(d).toFixed(1)} ${isBB(lg)?'runs':'pts'}</b> better${lg==='nba'?' tonight':''}, before home field.</p>`; } }
  return `<div><h4>Your ${name} model · rank of ${n}</h4>${vsHTML(g,rows)}${gap}<p class="vs-note">${asof?`${asof} run. `:''}Longer bar = better. Small number = ${isBB(lg)?'runs':'points'} vs an average team.</p></div>`;
}
/* Dec 18 2026 (the owner: "add back the defensive and offensive matchups on the game cards"): each offense unit vs the
   other team's matching defense unit. Ranks are computed over every team in the source file (1 = best for that unit).
   Bar leans toward whoever has the edge: offense rank percentile minus defense rank percentile. */
function rankHTML(g){
  return modelRankHTML(g)+powerOnlyHTML(g)+scoreRankHTML(g);
}
function scoreRankHTML(g){
  const lg=S.league; const d=S.def&&S.def[lg];
  if(!d||d.v!==3){ if(!S.defLoading){ S.defLoading=true; defense(lg).then(()=>{ S.defLoading=false; S.open.forEach(id=>repaint(id)); }).catch(()=>{ S.defLoading=false; S.defFail=lg; }); }
    return S.defFail===lg?'':'<div><h4>Scoring ranks</h4><p class="muted">Loading…</p></div>'; }
  const A=d.teams[g.away.id], H=d.teams[g.home.id];
  if(!A&&!H) return '';
  const unit=isBB(lg)?'runs':'pts';
  const f1=x=>x==null?'':x.toFixed(1);
  const net=t=>t&&t.pf!=null?t.pf-t.pa:null;
  const mline=(o,od,dn,dd)=>o&&dd&&o.oRank?`<li><b>${esc(od.abbr)}</b> offense <b>#${o.oRank}</b> vs <b>${esc(dn.abbr)}</b> defense <b>#${dd.rank}</b> <span class="muted">· ${edge(o.oRank,dd.rank,d.nO,d.n)}</span></li>`:'';
  const edge=(or,dr,nO,nD)=>{ const x=or/nO-dr/nD; return Math.abs(x)<0.15?'even matchup':x<0?'edge to the offense':'edge to the defense'; };
  const rows=[rankRow(`Scored per game`,A,H,'oRank',d.nO,t=>f1(t.pf)),rankRow(`Allowed per game`,A,H,'rank',d.n,t=>f1(t.pa)),rankRow('Net',A,H,'nRank',d.nO,t=>{const x=net(t); return x==null?'':(x>=0?'+':'')+x.toFixed(1);})];
  return `<div><h4>Scoring ranks · ${unit} per game</h4>${vsHTML(g,rows)}
    <ul class="rk-m" style="margin-top:8px">${mline(A,g.away,g.home,H)}${mline(H,g.home,g.away,A)}</ul><p class="vs-note">ESPN standings, rank of ${d.n}. Longer bar = better.</p></div>`;
}
function wavHTML(id,role){
  if(!id) return ''; const c=S.wav[S.league+'|'+id];
  if(!c||c==='loading') return '<br><span class="sl">Opp-weighted: …</span>';
  if(c==='err') return '';
  const spec=wavCols(S.league,role);
  const parts=spec.cols.map(([lab,cands])=>{const i=colIndex(c.labels,c.names,lab,cands,spec.anchor); return i>=0&&c.w[i]!=='—'?`${lab} <b>${esc(c.w[i])}</b>`:''}).filter(Boolean);
  return parts.length?`<br><span class="sl">Opp-weighted (${c.n} G): ${parts.join(' · ')}</span>`:'';
}
/* ---------- head-to-head (this season only) ---------- */
S.h2h={};
function h2hEv(e,cs,state){return {id:String(e.id),date:e.date,post:state==='post',neutral:!!e.neutralSite,
  c:(cs||[]).map(x=>({ha:x.homeAway,id:x.team&&String(x.team.id),abbr:x.team&&x.team.abbreviation,score:x.score&&typeof x.score==='object'?x.score.displayValue:x.score,win:!!x.winner}))};}
async function loadH2H(gid){
  const g=S.events.find(x=>x.id===gid); const lg=S.league; const L=LEAGUES[lg]; if(!g||!L) return;
  const k=lg+'|'+gid; if(S.h2h[k]) return;
  const A=String(g.away.id),H=String(g.home.id); let meets=[],label='Earlier this season';
  if(lg==='nba'||lg==='mlb'){
    const s=S.sum[gid]; if(!s) return;
    const ser=s.series||[]; const pick=ser.find(x=>x.type==='playoff'&&x.ev.some(e=>e.id===gid))||ser.find(x=>x.type==='season')||ser[0];
    meets=pick?pick.ev:[]; label=pick&&pick.type==='playoff'?'Playoff series':'Season series';
  }
  S.h2h[k]='loading';
  try{
    if(!(lg==='nba'||lg==='mlb')){
      const d=await getJSON(API+L.path+'/teams/'+H+'/schedule',12000);
      meets=(d.events||[]).map(e=>{const c=(e.competitions||[])[0]||{}; return h2hEv({id:e.id,date:e.date,neutralSite:c.neutralSite},c.competitors,c.status&&c.status.type&&c.status.type.state);});
    }
    meets=meets.filter(m=>m.post&&m.id!==gid&&new Date(m.date)<g.date&&m.c.some(x=>x.id===A)&&m.c.some(x=>x.id===H)).sort((a,b)=>new Date(a.date)-new Date(b.date));
    const res={label,meets,last:null};
    if(meets.length){ try{ res.last=h2hLast(lg,await getJSON(API+L.path+'/summary?event='+meets[meets.length-1].id,12000)); }catch(e){} }
    S.h2h[k]=res;
  }catch(e){ S.h2h[k]='err'; }
  if(S.league===lg) repaint(gid);
}
function h2hLast(lg,d){
  const o={}; const pc=(d.pickcenter||[])[0]; if(pc&&pc.details) o.line=pc.details;
  const bp=(d.boxscore&&d.boxscore.players)||[]; const nm=a=>(a&&a.athlete&&(a.athlete.displayName||a.athlete.shortName))||'';
  if(isBB(lg)) o.sp=bp.map(t=>{const c=(t.statistics||[]).find(x=>x.type==='pitching'||(x.labels||[]).includes('IP')); if(!c) return null;
    const a=(c.athletes||[]).find(x=>x.starter)||(c.athletes||[])[0]; if(!a) return null; const L=c.labels||[]; const v=l=>{const i=L.indexOf(l); return i>=0?a.stats[i]:''};
    return {abbr:t.team&&t.team.abbreviation,name:nm(a),line:`${v('IP')} IP, ${v('ER')} ER, ${v('K')} K`};}).filter(Boolean);
  if(lg==='nba'||lg==='cbb') o.dnp=bp.map(t=>({abbr:t.team&&t.team.abbreviation,list:(((t.statistics||[])[0]||{}).athletes||[]).filter(a=>a.didNotPlay&&!/coach/i.test(a.reason||'')).map(a=>nm(a))})).filter(t=>t.list.length);
  return o;
}
function h2hATS(line,m){
  const x=/^([A-Z0-9&]+)\s+([-+]?\d+(?:\.\d+)?)$/i.exec(String(line||'').trim()); if(!x) return '';
  const f=m.c.find(c=>String(c.abbr).toUpperCase()===x[1].toUpperCase()), o=m.c.find(c=>c!==f); if(!f||!o) return '';
  const r=(+f.score)-(+o.score)+parseFloat(x[2]); return r>0?`${f.abbr} covered`:r<0?`${o.abbr} covered`:'Push';
}
function h2hHTML(g){
  const lg=S.league; const r=S.h2h[lg+'|'+g.id]; if(!r||typeof r!=='object'||!r.meets.length) return '';
  const A=String(g.away.id),H=String(g.home.id); const w={[A]:0,[H]:0}, pts={[A]:0,[H]:0};
  r.meets.forEach(m=>m.c.forEach(c=>{ if(c.win&&w[c.id]!=null) w[c.id]++; if(pts[c.id]!=null) pts[c.id]+=(+c.score||0); }));
  const ab={[A]:g.away.abbr,[H]:g.home.abbr}; const n=r.meets.length;
  const lead=w[A]===w[H]?`Tied ${w[A]}–${w[H]}`:(w[A]>w[H]?`${esc(ab[A])} leads ${w[A]}–${w[H]}`:`${esc(ab[H])} leads ${w[H]}–${w[A]}`);
  const unit=isBB(lg)?'runs':'pts';
  const avg=n>1?`<li>Avg score: ${esc(ab[A])} ${(pts[A]/n).toFixed(1)} – ${esc(ab[H])} ${(pts[H]/n).toFixed(1)} ${unit}</li>`:'';
  const dt=d=>new Date(d).toLocaleDateString('en-US',{month:'short',day:'numeric'});
  const row=m=>{const a=m.c.find(c=>c.ha==='away')||m.c[0], h=m.c.find(c=>c.ha==='home')||m.c[1]; const t=c=>c.win?`<b>${esc(c.abbr)} ${esc(c.score)}</b>`:`${esc(c.abbr)} ${esc(c.score)}`;
    return `<li><span class="muted">${dt(m.date)}</span> ${t(a)} ${m.neutral?'vs':'@'} ${t(h)}${m.neutral?' <span class="muted">(neutral)</span>':''}</li>`;};
  const shown=r.meets.slice(-5).reverse(); const lm=r.meets[n-1]; const L=r.last||{}; const extra=[];
  if(L.line&&L.line!=='EVEN'&&!isBB(lg)){ const ats=h2hATS(L.line,lm); extra.push(`<li>Last meeting line: ${esc(L.line)}${ats?` · <b>${esc(ats)}</b>`:''}</li>`); }
  if(L.sp&&L.sp.length) extra.push(`<li>Last meeting starters: ${L.sp.map(p=>`${esc(p.abbr)} ${esc(p.name)} <span class="muted">(${esc(p.line)})</span>`).join(' · ')}</li>`);
  if(L.dnp&&L.dnp.length) extra.push(`<li>Sat out last meeting: ${L.dnp.map(t=>`${esc(t.abbr)} ${t.list.map(esc).join(', ')}`).join(' · ')}</li>`);
  const vrows=[{lab:'Wins',a:String(w[A]),h:String(w[H]),av:w[A],hv:w[H]}];
  if(n>1) vrows.push({lab:`Avg ${unit}`,a:(pts[A]/n).toFixed(1),h:(pts[H]/n).toFixed(1),av:pts[A]/n,hv:pts[H]/n});
  return `<div><h4>${esc(r.label)} · ${lead}</h4>${vsHTML(g,vrows)}<ul class="rk-m" style="margin-top:8px">${shown.map(row).join('')}${n>5?`<li class="muted">+${n-5} earlier meeting${n-5>1?'s':''}</li>`:''}${extra.join('')}</ul></div>`;
}
async function loadWavs(gid){
  const s=S.sum[gid]; if(!s) return; const lg=S.league; if(!LEAGUES[lg]) return;
  const ids=[]; if(s.top&&s.top.length) s.top.forEach(t=>t.players.forEach(p=>p.id&&ids.push(p.id)));
  else (s.leaders||[]).forEach(t=>t.cats.forEach(c=>c.id&&ids.push(c.id)));
  const todo=[...new Set(ids)].filter(id=>!S.wav[lg+'|'+id]); if(!todo.length) return;
  todo.forEach(id=>S.wav[lg+'|'+id]='loading');
  const [sport,league]=LEAGUES[lg].path.split('/');
  let def=null; try{ def=await defense(lg); }catch(e){}
  await Promise.all(todo.map(async id=>{
    try{ const g=parseGameLog(await getJSON(WEBAPI+'common/v3/sports/'+sport+'/'+league+'/athletes/'+id+'/gamelog',12000));
      if(!g.rows.length) throw 0;
      const w=r=>{const t=def&&r.opp&&def.teams[r.opp.id]; return t?def.avg/t.pa:1;};
      S.wav[lg+'|'+id]={labels:g.labels,names:(g.names||[]),w:avgStats(g.labels,g.rows,w),n:g.rows.length};
    }catch(e){ S.wav[lg+'|'+id]='err'; }
  }));
  if(S.league===lg) repaint(gid);
}
const dGrade=(rank,n)=>{const p=(rank-1)/n; return p<.2?'A':p<.4?'B':p<.6?'C':p<.8?'D':'F';};
function parseGameLog(d){
  const labels=d.labels||[], names=d.names||[]; const meta=d.events||{}; const rows=[];
  const sts=d.seasonTypes||[]; const st=sts.find(s=>/regular/i.test(s.displayName||''))||sts[0];
  if(st) for(const c of (st.categories||[])){ if(c.type&&c.type!=='event') continue;
    for(const e of (c.events||[])){ const m=meta[e.eventId]||{}; rows.push({id:e.eventId,stats:e.stats||[],date:m.gameDate,opp:m.opponent||{},atVs:m.atVs||'',res:m.gameResult||'',score:m.score||''}); } }
  rows.sort((a,b)=>new Date(b.date||0)-new Date(a.date||0));
  return {labels,names,rows,season:(st&&st.displayName)||''};
}
function avgStats(labels,rows,wfn){
  return labels.map((l,i)=>{ let sw=0,s1=0,s2=0,frac=false,ok=0;
    for(const r of rows){ const v=String(r.stats[i]==null?'':r.stats[i]).replace(/,/g,''); const w=wfn(r);
      const m=/^(-?\d+(?:\.\d+)?)[-\/](\d+(?:\.\d+)?)$/.exec(v); let a;
      if(m){frac=true;a=+m[1];s2+=w*(+m[2]);} else { a=parseFloat(v); if(isNaN(a)) continue; }
      sw+=w; s1+=w*a; ok++; }
    if(!ok||!sw) return '—';
    if(frac) return (s1/sw).toFixed(1)+'-'+(s2/sw).toFixed(1);
    const x=s1/sw; return Math.abs(x)>=100?x.toFixed(0):x.toFixed(1);
  });
}
/* ---------- Yahoo fantasy projection on the player card (Dec 19 2026) ----------
   The owner: "add fantasy projections for Yahoo ... when I search a player", from his own models (Yahoo's terms don't allow copying
   their projections onto this site, so none of their numbers are used). NFL and NBA, next game, in Yahoo default scoring.
     NFL  per-game average of each stat, recent games counting more (half weight 8 games back), pulled toward the position
          average by 2 games' worth. Half-PPR, INT -1, fumble lost -2, 2-pt 2.
     NBA  expected minutes (half weight 4 games back) x per-minute rates (20 games back, plus 60 minutes of position average).
          Points leagues: 1 / 1.2 / 1.5 / 3 / 3 / -1 TO. High Score: 1 / 1 / 2 / 3 / 3.
     Both x square root of (game model's score for his team / his team's scoring average).
   Built on 2023-25 NFL and 2024-26 NBA, then checked on this season, which it had not seen (average miss, RMSE):
     NFL 1,455 player games 6.90 vs 7.16 for the Fantasy tab's formula; NBA 4,630: 10.17 vs 10.34. With the game model's saved scores:
     NBA 268 games 10.14 vs 10.17 without (helped in 99%+ of resamples); NFL 88 games 6.91 vs 6.93 (70%: likely, not proven).
     Defense-vs-position was tested for the NFL and made it worse, so it isn't used. */
const YP={
  nfl:{pos:['QB','RB','WR','TE'],w:[.04,4,-1,.1,6,.5,.1,6,-2,2],q:[-.758,.539],sd:y=>4.6+.2*y,
    pr:{QB:[224.5,1.437,.663,16.98,.186,.011,.023,.003,.191,.081],RB:[.009,.002,0,52.81,.424,2.361,17.85,.099,.063,.019],WR:[.073,.002,.001,1.211,.01,4.118,53.32,.348,.024,.017],TE:[.054,.001,0,.413,.012,3.974,41.69,.313,.03,.016]}},
  nba:{pos:['G','F','C'],w:[1,1.2,1.5,3,3,-1,0],hs:[1,1,2,3,3,0,0],q:[-.696,.649],sd:y=>7.6+.1*y,   // pts reb ast stl blk to 3pm
    pr:{G:[.5024,.1327,.1373,.0368,.0125,.0611,.0674],F:[.4948,.1954,.0936,.0319,.0211,.0555,.0555],C:[.4838,.3102,.0919,.0281,.0406,.0561,.0264]}}};
const ypDot=(a,b)=>a.reduce((t,v,i)=>t+v*b[i],0);
/* p: a player from data/fantasy_<lg>.json. ex: what that file doesn't carry, from his ESPN game log, oldest game first:
   NFL {int:[], fl:[]}; NBA {to:[[minutes, turnovers], ...]}. f: the team-score factor. */
function ypCalc(lg,p,cols,ex,f){
  const C=YP[lg], pr=C.pr[p.p]; if(!pr||!p.G||!p.G.length) return null;
  const ix=k=>cols.indexOf(k), ew=(a,h)=>{ const d=Math.pow(.5,1/h); let s=0,c=0; for(const v of a){ s=s*d+v; c=c*d+1; } return [s,c]; };
  let st, min=null;
  if(lg==='nfl'){
    const k=2*Math.max(0,Math.min(1,(p.avg-2)/3)), mix=(a,q)=>{ if(!a||!a.length) return q; const [s,c]=ew(a,8); return (s+k*q)/(c+k); };
    const col=c=>p.G.map(r=>+r[ix(c)]||0);
    st=[mix(col('py'),pr[0]),mix(col('ptd'),pr[1]),mix(ex&&ex.int,p.p==='QB'?pr[2]:0),mix(col('ry'),pr[3]),mix(col('rtd'),pr[4]),mix(col('rec'),pr[5]),mix(col('rcy'),pr[6]),mix(col('rctd'),pr[7]),mix(ex&&ex.fl,pr[8]),pr[9]];
  } else {
    const M=p.G.map(r=>+r[ix('min')]||0), [ms,mc]=ew(M,4); min=ms/mc;
    const rate=(m,v,q)=>{ const a=ew(m,20)[0], b=ew(v,20)[0]; return (b+60*q)/(a+60); };
    st=['pts','reb','ast','stl','blk'].map((c,i)=>min*rate(M,p.G.map(r=>+r[ix(c)]||0),pr[i]));
    const T=ex&&ex.to||[]; st.push(min*(T.length?rate(T.map(x=>x[0]),T.map(x=>x[1]),pr[5]):pr[5]));
    st.push(min*rate(M,p.G.map(r=>+r[ix('tpm')]||0),pr[6]));
  }
  f=Math.max(.7,Math.min(1.35,f||1)); const b=ypDot(st,C.w); st=st.map(v=>v*f);
  const y=ypDot(st,C.w), sd=C.sd(Math.max(0,y));
  return {y,base:b,st,min,lo:Math.max(0,y+C.q[0]*sd),hi:y+C.q[1]*sd,hs:C.hs?ypDot(st,C.hs):null};
}
async function ypData(lg){ S.yp=S.yp||{}; const c=S.yp[lg]; if(c&&Date.now()-c.t<30*6e4) return c.d;
  const r=await fetch('data/fantasy_'+lg+'.json',{cache:'no-cache'}); if(!r.ok) throw new Error('HTTP '+r.status); const d=await r.json(); S.yp[lg]={d,t:Date.now()}; return d; }
/* his team's next game that isn't over: the team's own schedule first (ESPN refuses a date range on the scoreboard), then the scoreboard itself */
async function ypNext(lg,tid){ const L=LEAGUES[lg], now=Date.now(), far=now+(lg==='nfl'?14:7)*864e5, mine=d=>(d.events||[]).map(norm)
    .filter(g=>g.state!=='post'&&g.date>now-6*36e5&&g.date<far&&(String(g.home.id)===tid||String(g.away.id)===tid)).sort((a,b)=>a.date-b.date)[0]||null;
  let ok=false, g=null; try{ g=mine(await getJSON(API+L.path+'/teams/'+tid+'/schedule',12000)); ok=true; }catch(e){}
  for(const q of g?[]:lg==='nfl'?['']:[0,1,2,3].map(k=>'?dates='+ymd(new Date(now+k*864e5)))){ try{ g=mine(await getJSON(API+L.path+'/scoreboard'+q,12000)); ok=true; }catch(e){} if(g) break; }
  if(!ok) throw new Error('ESPN'); return g; }
function ypInj(lg,tid,name,espn){ const P=(S.inj&&S.inj[lg]&&S.inj[lg].players)||{}, n=nrm(name), v=Object.values(P).find(x=>String(x.teamId)===tid&&nrm(x.name)===n);
  const s=(v&&v.status)||espn||''; return /^active$/i.test(s)?'':s; }
async function ypFill(f,name,gl,def,espnInj){
  const el=$('yproj'); if(!el) return; const lg=f.lg, my=qSeq, put=h=>{ const e=$('yproj'); if(e&&my===qSeq){ e.innerHTML=h; e.hidden=!h; } };
  const say=t=>put(`<div class="yp-h"><h4>Yahoo projection</h4></div><p class="sub">${t}</p>`);
  try{
    const D=await ypData(lg), p=D.players[String(f.id)]; if(my!==qSeq) return;
    if(!p||!YP[lg].pos.includes(p.p)) return put('');
    if(p.g<(lg==='nfl'?4:5)) return say(`Only ${p.g} game${p.g===1?'':'s'} this season, too few for a projection.`);
    let g=null; try{ g=await ypNext(lg,String(p.t)); }catch(e){ return say('Couldn’t load his next game from ESPN. Search him again in a minute.'); }
    if(my!==qSeq) return; if(!g) return say(lg==='nfl'?'No game in the next two weeks.':'No game in the next week.');
    const home=String(g.home.id)===String(p.t), opp=home?g.away:g.home, me=home?g.home:g.away;
    const mp=findPick(g,lg), mod=mp&&Array.isArray(mp.proj)&&mp.proj.length===2?+mp.proj[home?1:0]:null, T=def&&def.teams[p.t], avg=T&&T.pf, use=mod>0&&avg>0;
    const gx=(n)=>{ const i=gl?(gl.names||[]).indexOf(n):-1; return i<0?null:gl.rows.slice().reverse().map(r=>parseFloat(String(r.stats[i]==null?'':r.stats[i]).replace(/,/g,''))||0); };
    const to=gx('turnovers'), mn=gx('minutes');
    const ex=lg==='nfl'?{int:gx('interceptions'),fl:gx('fumblesLost')}:{to:to&&mn?to.map((v,i)=>[mn[i],v]):[]};
    const r=ypCalc(lg,p,D.cols,ex,use?Math.sqrt(mod/avg):1); if(!r) return put('');
    const inj=ypInj(lg,String(p.t),name,espnInj), out=/^(out|injured reserve|ir|suspen|pup|nfi)/i.test(inj), n1=v=>v.toFixed(1), s=r.st;
    const cells=(lg==='nfl'?(p.p==='QB'?[['Pass yds',s[0].toFixed(0)],['Pass TD',n1(s[1])],['INT',n1(s[2])],['Rush yds',s[3].toFixed(0)],['Rush TD',n1(s[4])]]
        :p.p==='RB'?[['Rush yds',s[3].toFixed(0)],['Catches',n1(s[5])],['Rec yds',s[6].toFixed(0)],['TD',n1(s[4]+s[7])]]
        :[['Catches',n1(s[5])],['Rec yds',s[6].toFixed(0)],['TD',n1(s[4]+s[7])]].concat(s[3]>=3?[['Rush yds',s[3].toFixed(0)]]:[]))
      :[['Min',r.min.toFixed(0)],['Pts',n1(s[0])],['Reb',n1(s[1])],['Ast',n1(s[2])],['Stl',n1(s[3])],['Blk',n1(s[4])],['TO',n1(s[5])]]).map(([k,v])=>`<span><b>${v}</b>${k}</span>`).join('');
    const pc=use?Math.round(100*(mod/avg-1)):0, dd=r.y-r.base;
    const why=use?`Your ${LEAGUES[lg].label} model has ${esc(me.abbr)} scoring ${Math.round(mod)}, ${pc===0?'right at its average':`${Math.abs(pc)}% ${pc>0?'above':'below'} its average`}. That ${Math.abs(dd)<.05?'doesn’t move this':`${dd>0?'adds':'takes off'} ${n1(Math.abs(dd))}`}.`
      :NOODDS?'':`Your ${LEAGUES[lg].label} model hasn’t posted this game yet, so this is his own form only.`;
    const when=g.state==='in'?'playing now':nxDay(g.date)+nxTime(g.date);
    put(`<div class="yp-h"><div><h4>Yahoo projection</h4><p class="sub">${home?'vs':'at'} ${esc(opp.abbr)}, ${esc(when)}</p></div><div class="yp-n">${out?`<b>0</b><span>${esc(inj)}</span>`:`<b>${n1(r.y)}</b><span>${lg==='nfl'?'half-PPR':'points league'}</span>`}</div>${r.hs!=null&&!out?`<div class="yp-n alt"><b>${n1(r.hs)}</b><span>High Score</span></div>`:''}</div>
      ${out?`<p class="sub">If he played: ${n1(r.y)}${r.hs!=null?` (${n1(r.hs)} in High Score)`:''}.</p>`:`<p class="yp-r">Half the time he lands between <b>${r.lo.toFixed(0)}</b> and <b>${r.hi.toFixed(0)}</b>.${inj?` Listed as <b>${esc(inj)}</b>, so check before lock.`:''}</p>`}
      <div class="yp-s">${cells}</div>${why?`<p class="sub">${why}</p>`:''}`);
  }catch(e){ say('Couldn’t load the player file. Check the signal and search him again.'); }
}
async function openPlayer(f){
  const my=++qSeq; const box=$('sres'); box.hidden=false; window.scrollTo({top:0,behavior:'smooth'});
  box.innerHTML=`<div class="panel"><p class="muted" style="margin:0">Loading ${esc(f.name)}…</p></div>`;
  const L=LEAGUES[f.lg]; const [sport,league]=L.path.split('/');
  const base=WEBAPI+'common/v3/sports/'+sport+'/'+league+'/athletes/'+f.id;
  const [info,ov,glr,dfr]=await Promise.allSettled([getJSON(base,12000),getJSON(base+'/overview',12000),getJSON(base+'/gamelog',12000),defense(f.lg)]);
  if(my!==qSeq) return;
  const a=(info.status==='fulfilled'&&(info.value.athlete||info.value))||{};
  const o=ov.status==='fulfilled'?ov.value:{};
  const team=val(a,'team','displayName')||'', pos=val(a,'position','displayName')||val(a,'position','abbreviation')||'';
  const head=val(a,'headshot','href')||f.img||'';
  const inj=(a.injuries||[])[0]; const injTxt=inj?(inj.status||val(inj,'type','description')||''):'';
  const out=[`<div class="phead">${head?`<img src="${esc(head)}" alt="">`:''}<div><h3>${esc(a.displayName||f.name)}</h3><p class="sub" style="margin:0">${esc([pos,team,a.displayJersey?'#'+String(a.displayJersey).replace('#',''):''].filter(Boolean).join(' · '))}${injTxt?` · <span class="st-out">${esc(injTxt)}</span>`:''}</p></div></div>`];
  const gl2=glr.status==='fulfilled'?parseGameLog(glr.value):null;
  const def=dfr.status==='fulfilled'?dfr.value:null;
  let shownLog=false;
  if(gl2&&gl2.rows.length&&gl2.labels.length){
    const opp=r=>def&&r.opp&&def.teams[r.opp.id];
    const w=r=>{const t=opp(r); return t?def.avg/t.pa:1;};
    const wAvg=avgStats(gl2.labels,gl2.rows,w), sAvg=avgStats(gl2.labels,gl2.rows,()=>1);
    const graded=gl2.rows.filter(r=>opp(r)).length;
    const tough=def?gl2.rows.reduce((s,r)=>s+(opp(r)?opp(r).pa:def.avg),0)/gl2.rows.length:null;
    const sched=def&&graded?(tough<def.avg?`a tougher-than-average slate (opponents allow ${tough.toFixed(1)} vs league ${def.avg.toFixed(1)})`:`an easier-than-average slate (opponents allow ${tough.toFixed(1)} vs league ${def.avg.toFixed(1)})`):'';
    out.push(`<div><h4 style="margin:6px 0">${esc(gl2.season||'This season')} · ${gl2.rows.length} games</h4>
      <div class="tbl"><table class="btable"><thead><tr><th>Per game</th>${gl2.labels.map(l=>`<th>${esc(l)}</th>`).join('')}</tr></thead><tbody>
      <tr><td><b>Opponent-weighted</b></td>${wAvg.map(v=>`<td><b>${esc(v)}</b></td>`).join('')}</tr>
      <tr><td class="muted">Straight average</td>${sAvg.map(v=>`<td class="muted">${esc(v)}</td>`).join('')}</tr></tbody></table></div>
      <p class="sub" style="margin:6px 0 0">${def?`Each game counts more the tougher the defense: weight = league average allowed ÷ that opponent’s average allowed, so a defense allowing 10% less than average counts about 10% more. ${sched?`He’s faced ${sched}.`:''}${graded<gl2.rows.length?` ${gl2.rows.length-graded} game${gl2.rows.length-graded===1?'':'s'} vs teams outside ESPN’s standings counted at normal weight.`:''}`:`Couldn’t load opponent defense from ESPN standings, so both rows are straight averages.`}</p></div>`);
    out.push(`<div><h4 style="margin:6px 0">Game log · opponent defense grade</h4><div class="tbl" style="max-height:340px;overflow:auto"><table class="btable"><thead><tr><th>Game</th><th>Opp D</th>${gl2.labels.map(l=>`<th>${esc(l)}</th>`).join('')}</tr></thead><tbody>${gl2.rows.map(r=>{const t=opp(r); const dt=r.date?new Date(r.date).toLocaleDateString([], {month:'numeric',day:'numeric'}):'';
      return `<tr><td>${esc([dt,[r.atVs,r.opp.abbreviation].filter(Boolean).join(' '),[r.res,r.score].filter(Boolean).join(' ')].filter(Boolean).join(' · '))}</td><td title="${t?`Allows ${t.pa.toFixed(1)}/game, #${t.rank} of ${def.n}`:''}">${t?`<b class="${'AB'.includes(dGrade(t.rank,def.n))?'good':'DF'.includes(dGrade(t.rank,def.n))?'bad':''}">${dGrade(t.rank,def.n)}</b> <span class="muted">#${t.rank}</span>`:'—'}</td>${gl2.labels.map((l,i)=>`<td>${esc(r.stats[i]==null?'':r.stats[i])}</td>`).join('')}</tr>`}).join('')}</tbody></table></div><p class="sub" style="margin:6px 0 0">A = toughest 20% of defenses by points allowed per game, F = easiest 20%.</p></div>`);
    S.pctx={labels:gl2.labels,rows:gl2.rows,def,opp,w};
    const numCols=gl2.labels.map((l,i)=>({l,i})).filter(c=>gl2.rows.filter(r=>/^-?\d+(\.\d+)?$/.test(String(r.stats[c.i]==null?'':r.stats[c.i]).replace(/,/g,''))).length>=Math.ceil(gl2.rows.length*0.6));
    if(numCols.length){
      const pref=['PTS','YDS','REC','H','K','REB','AST'].map(x=>numCols.find(c=>c.l===x)).find(Boolean)||numCols[0];
      out.splice(2,0,`<div class="prop"><h4 style="margin:0">Prop check</h4><div class="row"><select id="propStat" aria-label="Stat">${numCols.map(c=>`<option value="${c.i}"${c===pref?' selected':''}>${esc(c.l)}</option>`).join('')}</select><span class="muted">over</span><input id="propLine" type="number" step="0.5" inputmode="decimal" placeholder="Line" aria-label="Prop line"><span class="muted">this season</span></div><div id="propChart"></div><div class="out" id="propOut"></div></div>`);
    }
    shownLog=true;
  }
  const st=o.statistics;
  if(!shownLog&&st&&st.labels&&st.splits&&st.splits.length){
    out.push(`<div><h4 style="margin:6px 0">Season stats</h4><div class="tbl"><table class="btable"><thead><tr><th></th>${st.labels.map(l=>`<th>${esc(l)}</th>`).join('')}</tr></thead><tbody>${st.splits.slice(0,3).map(sp=>`<tr><td>${esc(sp.displayName||'')}</td>${(sp.stats||[]).map(v=>`<td>${esc(v)}</td>`).join('')}</tr>`).join('')}</tbody></table></div></div>`);
  }
  const gl=o.gameLog; const gst=gl&&gl.statistics&&gl.statistics[0];
  if(!shownLog&&gst&&gst.labels&&gst.events&&gst.events.length){
    const evs=gl.events||{};
    out.push(`<div><h4 style="margin:6px 0">Recent games</h4><div class="tbl"><table class="btable"><thead><tr><th>Game</th>${gst.labels.map(l=>`<th>${esc(l)}</th>`).join('')}</tr></thead><tbody>${gst.events.slice(0,5).map(e=>{const ev=evs[e.eventId]||{}; const dt=ev.gameDate?new Date(ev.gameDate).toLocaleDateString([], {month:'numeric',day:'numeric'}):''; const opp=[ev.atVs,val(ev,'opponent','abbreviation')].filter(Boolean).join(' '); const res=[ev.gameResult,ev.score].filter(Boolean).join(' ');
      return `<tr><td>${esc([dt,opp,res].filter(Boolean).join(' · '))}</td>${(e.stats||[]).map(v=>`<td>${esc(v)}</td>`).join('')}</tr>`}).join('')}</tbody></table></div></div>`);
  }
  if(out.length===1) out.push(`<p class="muted" style="margin:0">ESPN didn’t return stats for this player${ov.status==='rejected'?` (${esc(ov.reason&&ov.reason.message||'error')})`:''}.</p>`);
  const tName=val(a,'team','shortDisplayName')||val(a,'team','name')||'';
  out.push(`<p style="margin:0;display:flex;gap:16px;flex-wrap:wrap">${tName?`<button class="linkbtn" type="button" data-pteam="${f.lg}|${esc(tName)}">Show ${esc(tName)} games</button>`:''}<a href="https://www.espn.com/${L.web}/player/_/id/${esc(f.id)}" target="_blank" rel="noopener">Full profile on ESPN</a><button class="linkbtn" type="button" data-pclose="1">Close</button></p>`);
  if(YP[f.lg]) out.splice(1,0,'<div class="prop yproj" id="yproj"><p class="sub">Loading Yahoo projection…</p></div>');
  box.innerHTML=`<div class="panel">${out.join('')}</div>`;
  if($('propOut')) propCalc();
  if(YP[f.lg]) ypFill(f,a.displayName||f.name,gl2,def,injTxt);
}
document.addEventListener('click',e=>{
  const t=e.target.closest('[data-player],[data-pname],[data-pteam],[data-pclose]'); if(!t) return;
  if(t.dataset.player){ const [lg,id,name,img]=t.dataset.player.split('|'); openPlayer({lg,id,name,img}); }
  else if(t.dataset.pname){ // Dec 19 2026: the Props tab is gone: the player card when ESPN gave an id, else a Streak Board search
    const n=t.dataset.pname, id=t.dataset.pid, lg=t.dataset.plg||S.league;
    if(id&&LEAGUES[lg]) openPlayer({lg,id:String(id),name:n,img:''}); else location.assign(SB_URL+'?q='+encodeURIComponent(n)+'#board'); }
  else if(t.dataset.pteam){ const [lg,tm]=t.dataset.pteam.split('|'); $('sres').hidden=true;
    if(S.league!==lg){ S.league=lg; store.set('league',lg); S.token++; clearTimeout(S.timer); S.events=[]; S.evTok=-1; S.date=null; S.week=null; S.wkDay=null; S.seasontype=null; S.weekNum=null; S.open.clear(); setQuery(tm); loadBoard(); }
    else setQuery(tm);
    window.scrollTo({top:0,behavior:'smooth'}); }
  else if(t.dataset.pclose){ $('sres').hidden=true; }
});

/* ---------- pick history ---------- */
// Remember which collapsible history panels are open across re-renders
// (renderHistory() fully rebuilds the tab's innerHTML on every refresh
// or league-filter change, so the <details> open state wouldn't survive
// without tracking it ourselves). 'toggle' doesn't bubble, so listen on
// the capture phase.
document.addEventListener('toggle',e=>{
  const d=e.target; if(d.matches&&d.matches('[data-act]')){ S.actOpen=S.actOpen||new Set(); if(d.open){ S.actOpen.clear(); document.querySelectorAll('details[data-act][open]').forEach(x=>{ if(x!==d) x.open=false; }); S.actOpen.add(d.dataset.act); } else S.actOpen.delete(d.dataset.act); return; }
  if(!d.matches||!d.matches('[data-hs]')) return;
  S.histOpen=S.histOpen||{}; S.histOpen[d.dataset.hs]=d.open;
},true);
const HLG={nfl:'NFL',cfb:'CFB',nba:'NBA',cbb:'CBB',mlb:'MLB',cbase:'CBSB',nhl:'NHL',epl:'EPL',mls:'MLS',ufc:'UFC'};
const hkey=(lg,d,a,h)=>lg+'|'+d+'|'+nrm(a)+'|'+nrm(h);
const ynMap=v=>{v=String(v==null?'':v).trim(); return v==='✓'?'W':v==='✗'?'L':v==='P'?'P':v==='T'?'T':v==='='?'E':null;};
function baseHistory(){ return baseHistory0().filter(r=>r.lg!=='ufc').concat(ufcHistRows()); }
function baseHistory0(){
  if(S.histJson&&Array.isArray(S.histJson.rows)&&S.histJson.rows.length){
    return S.histJson.rows.map(r=>({lg:({ncaa:'cfb',ncaab:'cbb',cbb:'cbb'})[String(r.lg||'').toLowerCase()]||String(r.lg||'').toLowerCase(),date:r.date,away:r.away,home:r.home,pick:r.pick,win:+r.win,vegas:r.vegas===''||r.vegas==null?null:+r.vegas,best:r.bestOld!=null?!!r.best:false,bestOld:r.bestOld!=null?!!r.bestOld:!!r.best,final:r.final||'',
      res:ynMap(r.result)||'L',ats:ynMap(r.ats),ou:ynMap(r.ou),lean:r.lean||'',clv:r.clv===''||r.clv==null||isNaN(+r.clv)?null:+r.clv,beat:ynMap(r.beat),spreadPick:r.spreadPick||'',src:'tracker'})).filter(r=>r.lg&&r.date&&r.res!=='T');
  }
  const H=window.PICK_HISTORY||{}; const out=[];
  for(const lg of Object.keys(H)) for(const r of H[lg]) out.push({lg,date:r[0],away:r[1],home:r[2],pick:r[3],win:+r[4],best:!!r[5],res:r[6]?'W':'L',ats:r[7]===1?'W':r[7]===0?'L':r[7]==='P'?'P':null,src:'sheet'});
  return out;
}
async function loadHistory(){
  const rows=baseHistory(); const have=new Set(rows.map(r=>hkey(r.lg,r.date,r.away,r.home)));
  S.hRows=rows; S.hLive=0; renderHistory();
  const MP=window.MODEL_PICKS||{}; const today=ymd(new Date()); const tasks=[];
  for(const lg of ['nfl','cfb','nba','cbb','mlb']){
    const P=MP[lg]; if(!P||!P.games||!P.games.length) continue;
    const dates=[...new Set(P.games.map(g=>g.date).filter(Boolean))].map(d=>d.replace(/-/g,'')).filter(d=>d<=today);
    for(const d of dates) tasks.push({lg,d});
  }
  if(!tasks.length) return;
  S.hBusy=true; const tok=S.token;
  await Promise.all(tasks.map(async({lg,d})=>{
    const L=LEAGUES[lg]; const q=new URLSearchParams(L.params||{}); q.set('dates',d);
    try{
      const data=await getJSON(API+L.path+'/scoreboard?'+q,15000);
      for(const ev of (data.events||[]).map(norm)){
        if(ev.state!=='post') continue;
        const p=MP[lg].games.find(p=>p.id?p.id===ev.id:(teamIs(p.away,ev.away)&&teamIs(p.home,ev.home)));
        if(!p||p.early) continue;
        const k=hkey(lg,p.date,p.away,p.home); if(have.has(k)) continue;
        const r=grade(ev,p); if(!r.su||r.su==='push') continue;
        have.add(k); S.hRows.push({lg,date:p.date,away:p.away,home:p.home,pick:p.pick,win:+p.win,vegas:p.vegas!=null?+p.vegas:null,best:!!p.best,res:r.su==='win'?'W':'L',ou:r.tot==='win'?'W':r.tot==='loss'?'L':r.tot==='push'?'P':null,ats:r.ats==='win'?'W':r.ats==='loss'?'L':r.ats==='push'?'P':null,src:'live'}); S.hLive++;
      }
    }catch(e){}
  }));
  S.hBusy=false; S._heatRows=null; if(tok===S.token&&S.league==='hist') renderHistory();
}
const BUCKETS=[[50,55,'50–54%'],[55,60,'55–59%'],[60,65,'60–64%'],[65,70,'65–69%'],[70,75,'70–74%'],[75,80,'75–79%'],[80,90,'80–89%'],[90,101,'90%+']];
function rec(rows){ const w=rows.filter(r=>r.res==='W').length, l=rows.length-w; return {w,l,n:rows.length,pct:rows.length?w/rows.length:null,exp:rows.length?rows.reduce((s,r)=>s+r.win,0)/rows.length/100:null}; }
const pctTxt=p=>p==null?'—':(p*100).toFixed(1)+'%';
function recCell(r){ return `${r.w}–${r.l}`; }
function vegasTable(rows){
  const rs=rows.filter(r=>r.vegas!=null&&!isNaN(r.vegas)); if(!rs.length) return '<p class="muted">No Vegas % on these picks.</p>';
  const row=(lab,x,ax=x)=>{const r=rec(x); const a=ax.filter(z=>z.ats==='W'||z.ats==='L'); const aw=a.filter(z=>z.ats==='W').length; return `<tr><td>${lab}</td><td>${r.n?recCell(r):'—'}</td><td class="pct">${pctTxt(r.pct)}</td><td>${a.length?`${aw}–${a.length-aw}`:'—'}</td><td class="pct">${a.length?pctTxt(aw/a.length):'—'}</td></tr>`;};
  return `<div class="tbl"><table class="btable"><thead><tr><th></th><th>Straight up</th><th>Hit</th><th>ATS</th><th>Hit</th></tr></thead><tbody>${row('Agree with Vegas',rs.filter(r=>r.vegas>=50))}${row('Disagree',rs.filter(r=>r.vegas<50))}${row('★ Good price',rs.filter(r=>r.best),rs.filter(r=>r.best&&r.lg!=='nhl'))}</tbody></table></div>${rs.some(r=>r.best&&r.lg==='nhl')?'<p class="sub" style="margin:6px 0 0">★ ATS leaves out NHL: the puck-line pick is usually the other team +1.5, not the ★ team.</p>':''}`;
}
function clvTable(rows,clvStat){
  const lgs=Object.keys(HLG).filter(k=>rows.some(r=>r.lg===k&&r.clv!=null));
  const row=(lab,x)=>{const c=clvStat(x); if(!c.n) return ''; return `<tr><td>${lab}</td><td>${c.n}</td><td class="pct ${c.avg>0?'good':c.avg<0?'bad':''}">${(c.avg>=0?'+':'')+c.avg.toFixed(2)}</td><td>${c.b}–${c.e}–${c.w}</td><td class="pct">${pctTxt(c.beat)}</td></tr>`;};
  return `<div class="tbl"><table class="btable"><thead><tr><th></th><th>Games</th><th>Avg CLV</th><th>B–E–W</th><th>Beat %</th></tr></thead><tbody>${lgs.map(k=>row(HLG[k],rows.filter(r=>r.lg===k))).join('')}${row('★ Good price',rows.filter(r=>r.best))}${row('Other picks',rows.filter(r=>!r.best))}</tbody></table></div><p class="sub" style="margin:6px 0 0">B–E–W = beat, even, worse than the close. Beat % leaves out games where the line didn't move.</p>`;
}
// Rolling trend: actual hit rate vs the model's own predicted win % over
// the last N graded dates, so you can see if the model is heating up or
// cooling off rather than just a season-long average.
function trendPoints(rows,win){
  if(!rows.length) return [];
  const byDate={};
  for(const r of rows){ const d=r.date; const b=byDate[d]||(byDate[d]={w:0,n:0,ws:0}); b.n++; if(r.res==='W') b.w++; b.ws+=(+r.win||0); }
  const dates=Object.keys(byDate).sort();
  const pts=[];
  for(let i=0;i<dates.length;i++){
    const lo=Math.max(0,i-win+1); let w=0,n=0,ws=0;
    for(let j=lo;j<=i;j++){ const b=byDate[dates[j]]; w+=b.w; n+=b.n; ws+=b.ws; }
    pts.push({date:dates[i],actual:n?w/n:null,expected:n?ws/n/100:null,n});
  }
  return pts;
}
function trendHTML(rows){
  const sorted=[...rows].sort((a,b)=>a.date.localeCompare(b.date));
  const win=sorted.length>300?20:10;
  let pts=trendPoints(sorted,win);
  // drop the noisy leading edge where the rolling window hasn't filled with
  // enough games yet (a day or two of games can swing 0-100% on its own)
  const minN=Math.min(40,Math.max(5,Math.round((sorted.length||0)/25)));
  const firstOk=pts.findIndex(p=>p.n>=minN);
  if(firstOk>0) pts=pts.slice(firstOk);
  if(pts.length<5) return `<div class="panel"><h3>Trend</h3><p class="sub">Not enough graded dates yet to chart a trend — it fills in as more games are graded.</p></div>`;
  const W=600,H=120;
  const vals=pts.flatMap(p=>[p.actual,p.expected]).filter(v=>v!=null);
  let lo=Math.min(...vals), hi=Math.max(...vals);
  if(hi-lo<0.12){ const mid=(hi+lo)/2; lo=mid-0.06; hi=mid+0.06; }
  lo=Math.max(0,lo-0.04); hi=Math.min(1,hi+0.04);
  const x=i=>pts.length>1?i/(pts.length-1)*W:0;
  const y=v=>H-10-(v-lo)/(hi-lo)*(H-40);
  const lineFor=k=>pts.map((p,i)=>p[k]!=null?`${x(i).toFixed(1)},${y(p[k]).toFixed(1)}`:null).filter(Boolean).join(' ');
  const first=pts[0], last=pts[pts.length-1];
  const seasonPct=sorted.length?sorted.filter(r=>r.res==='W').length/sorted.length:null;
  const delta=(last.actual!=null&&seasonPct!=null)?(last.actual-seasonPct)*100:null;
  const trendTxt=delta==null?'':Math.abs(delta)<1.5?'right at the season average':delta>0?`\u{1F525} running ${delta.toFixed(0)} pts above season avg`:`\u{1F9CA} running ${Math.abs(delta).toFixed(0)} pts below season avg`;
  const fmtD=d=>new Date(d+'T12:00:00').toLocaleDateString([],{month:'numeric',day:'numeric'});
  const lastTxt=last.actual!=null?`${(last.actual*100).toFixed(0)}%`:'';
  const firstTxt=first.actual!=null?`${(first.actual*100).toFixed(0)}%`:'';
  return `<div class="panel"><h3>Trend</h3><p class="sub">Actual hit rate vs the model's own predicted win %, rolled over its last ${win} graded dates. Shows whether the model's running hot or cold lately, not just the season average.</p>
  <div class="ch-p tr"><svg class="trendsvg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Actual hit rate against the model's expected rate">
    <polyline class="exp" points="${lineFor('expected')}"/>
    <polyline class="act" points="${lineFor('actual')}"/>
  </svg>${first.actual!=null?chLab(0,y(first.actual)/H*100,firstTxt,'st'):''}${last.actual!=null?chLab(100,y(last.actual)/H*100,lastTxt,'en'):''}</div>
  <div class="trend-lbl"><span><i class="dot act"></i>Actual hit rate</span><span><i class="dot exp"></i>Model's expected %</span></div>
  <div class="trend-foot"><span>${fmtD(first.date)} – ${fmtD(last.date)}</span><span>${trendTxt}</span></div>
  </div>`;
}
// Dec 12 2026 (#2): the scorecard that decides whether a model is any good. Not wins and losses: did the model's %
// beat the market's, did it beat the spread at its own number, and did the line move toward it after the pick.
// From data/model_eval.json (built from every graded game each publish run).
function marketCardHTML(){
  const E=S.evalJson; if(!E||!E.leagues) return '';
  const order=['cbb','nba','cfb','nfl','nhl','mlb','ufc'].filter(k=>E.leagues[k]&&E.leagues[k].n>=10);
  if(!order.length) return '';
  const fmt=(v,d)=>v==null?'—':(+v).toFixed(d);
  const row=k=>{ const e=E.leagues[k], a=e.ats, c=e.clv, r=(E.rules||{})[k];
    const prob=e.logloss_model<=e.logloss_market?'<span class="good">better than the market</span>':'<span class="bad">worse than the market</span>';
    const lv=r&&r.live&&(r.live.w+r.live.l)?` <span class="muted">· since it turned on ${esc(String(r.since||'').slice(5))}: ${r.live.w}–${r.live.l} (${r.live.pct}%)</span>`:'';
    const verdict=r&&r.status==='off'?`<b class="bad">★ switched off</b> <span class="muted">· ${esc(r.off_reason||'')}</span>`:r?`<b class="good">★ ${r.gap_min}+ pts off the line: ${r.ats.w}–${r.ats.l} ATS (${r.status})</b>${lv}${r.past?` <span class="muted">· past seasons, ${r.past.gap_min}+ pt gap at the close: ${r.past.pct}% (${r.past.w+r.past.l} games)</span>`:''}`:(c&&c.z>=1.96?'Line moves its way, but no ATS edge yet':'<span class="muted">Market-level: no edge shown yet</span>');
    const el=e.early_line&&e.early_line.ats?(x=>`<div class="muted">Earlier line, ${esc(x.line)}: ATS ${x.ats.w}–${x.ats.l} (${x.ats.pct}%)${x.clv&&x.clv.beat_pct!=null?` · moved toward pick ${x.clv.beat_pct}%`:''}${x.by_gap&&x.by_gap['5']?` · 5+ pt gap ${x.by_gap['5'].w}–${x.by_gap['5'].l}`:''}</div>`)(e.early_line):'';
    const bt=e.backtest&&e.backtest.ats?`<div class="muted">Past seasons (walk-forward, ${esc(e.backtest.line||'close')}): ATS ${e.backtest.ats.pct}% over ${e.backtest.games.toLocaleString()} games${e.backtest.su_model!=null?` · right ${e.backtest.su_model}% vs Vegas fav ${e.backtest.su_vegas}%`:''}</div>`:'';
    const cell=(lab,big,small,c)=>`<div><span>${lab}</span><b class="${c||''}">${big}</b>${small?`<small>${small}</small>`:''}</div>`;
    return `<div class="mk-row"><div class="mk-t"><b>${esc(HLG[k]||k.toUpperCase())}</b> <span class="muted">${e.n} games</span></div>
      <div class="mk-g">${cell('Winners',fmt(e.acc_model,1)+'%','Vegas favorite '+fmt(e.acc_market,1)+'%')}${a?cell('Against the spread',a.pct+'%',`${a.w}–${a.l}`,a.pct>E.break_even?'good':''):''}${c&&c.beat_pct!=null?cell('Line moved toward pick',c.beat_pct+'%',`${c.beat}–${c.lost}`,c.z>=1.96?'good':''):''}${e.totals?cell('Over/unders',e.totals.pct+'%',`${e.totals.w}–${e.totals.l} since ${esc(String(e.totals.since||'').slice(5).replace('-','/'))}`):''}</div>
      <div>Win % is ${prob}</div>${el}${bt}<div>${verdict}</div></div>`; };
  const op=S.histOpen&&S.histOpen.mkt===false?'':' open';
  return `<details class="panel hdeet" data-hs="mkt"${op}><summary><div><h3>Model vs market</h3><p class="sub">The real scorecard. Break-even against the spread is ${E.break_even}%.</p></div></summary><div class="dbody">
    <div class="mk-list">${order.map(row).join('')}</div>
    <p class="sub" style="margin-top:8px">Win % vs market compares how well-calibrated the percentages are (log loss) against the no-vig Vegas %. Every pick's % on the board is now the market's % nudged by the model only as much as its record earns (${order.filter(k=>k!=='ufc').map(k=>`${HLG[k]||k} ${Math.round(100*(E.leagues[k].w_use||0))}%`).join(', ')}; UFC: the line plus 26% of the model's lean, fit on 2,765 past fights). ★ on a spread needs a model-vs-line gap with 150+ graded picks that beats break-even with 95% confidence, with past seasons' backtests counted too (UFC: 4+ pts over the line, graded straight up). Until a rule clears that, there are no spread ★. Updated ${esc(String(E.updated||'').slice(0,10))}.</p></div></details>`;
}
/* ---------- Dec 12 2026: the fun stuff - badges, pretend bankroll, Bad Beat Hall of Fame, Robbery of the Week ---------- */
const THIN={nba:2,cbb:2,nfl:3,cfb:3,nhl:1,mlb:1,cbase:1,ufc:0};   // "lost by a whisker": a bucket, a field goal, one goal or run
function scoreOf(r){   // {my, opp, side} from "AWAY 20–HOME 17" (away first), from the pick's side
  const m=/^\s*(.+?)\s+(\d+)\s*[–-]\s*(.+?)\s+(\d+)/.exec(String(r.final||'')); if(!m) return null;
  const nm=x=>String(x||'').toLowerCase().replace(/[^a-z0-9]/g,''), pk=nm(r.pick), a=nm(r.away), h=nm(r.home);
  const side=pk&&(pk===h||h.startsWith(pk)||pk.startsWith(h))?'home':pk&&(pk===a||a.startsWith(pk)||pk.startsWith(a))?'away':null; if(!side) return null;
  const as=+m[2], hs=+m[4]; return {side, my:side==='home'?hs:as, opp:side==='home'?as:hs, as, hs};
}
function coverOf(r,sc){   // cover margin for the spread pick (positive = covered by that much)
  const m=/^(.*\S)\s+([+-]?\d+(?:\.\d+)?)$/.exec(String(r.spreadPick||'').trim()); if(!m||!sc) return null;
  const nm=x=>String(x||'').toLowerCase().replace(/[^a-z0-9]/g,''), t=nm(m[1]), h=nm(r.home), a=nm(r.away);
  const side=t===h||h.startsWith(t)||t.startsWith(h)?'home':t===a||a.startsWith(t)||t.startsWith(a)?'away':null; if(!side) return null;
  const mine=side==='home'?sc.hs:sc.as, opp=side==='home'?sc.as:sc.hs; return {side, by:mine-opp+parseFloat(m[2]), txt:m[0]};
}
function funRows(rows){
  const beats=[], robs=[];
  for(const r of rows){ const sc=scoreOf(r); if(!sc) continue; const thin=THIN[r.lg]??2, d=sc.my-sc.opp, cv=coverOf(r,sc);
    if(r.res==='L'&&d<0&&-d<=thin) beats.push({r,kind:'su',by:-d,txt:`lost by ${-d}`});
    if(r.res==='W'&&d>0&&d<=thin) robs.push({r,kind:'su',by:d,txt:`won by ${d}`});
    if(cv&&r.ats==='L'&&cv.by<0&&cv.by>=-1) beats.push({r,kind:'ats',by:-cv.by,txt:`${cv.txt} missed by ${-cv.by}`});
    if(cv&&r.ats==='W'&&cv.by>0&&cv.by<=1) robs.push({r,kind:'ats',by:cv.by,txt:`${cv.txt} covered by ${cv.by}`}); }
  // straight-up heartbreaks first (closest, then the ones the model was surest about), then half-point spread misses
  const ord=(a,b)=>((a.kind==='su'?0:1)-(b.kind==='su'?0:1))||(a.by-b.by)||((b.r.win||0)-(a.r.win||0))||b.r.date.localeCompare(a.r.date);
  return {beats:beats.sort(ord), robs:robs.sort(ord)};
}
function badgesOf(rows){
  const g=rows.filter(r=>r.res==='W'||r.res==='L').sort((a,b)=>a.date.localeCompare(b.date)), out=[];
  let run=0, best=0, bestEnd=null; for(const r of g){ run=r.res==='W'?run+1:0; if(run>best){ best=run; bestEnd=r.date; } }
  if(best>=10) out.push({ic:'\u{1F525}',t:`${best} straight`,s:`longest winning run, through ${bestEnd}`});
  const up=g.filter(r=>r.res==='W'&&r.vegas!=null&&r.vegas<50).sort((a,b)=>a.vegas-b.vegas);
  if(up.length) out.push({ic:'\u{1F436}',t:`Called ${up.length} upset${up.length===1?'':'s'}`,s:`biggest: ${up[0].pick} at ${Math.round(up[0].vegas)}% (${up[0].away} @ ${up[0].home}, ${up[0].date})`});
  const wk=d=>{ const x=new Date(d+'T12:00:00'); x.setDate(x.getDate()-((x.getDay()+6)%7)); return x.toISOString().slice(0,10); };
  const W={}; for(const r of g) if(r.best||r.bestOld){ const k=wk(r.date), o=W[k]||(W[k]={w:0,l:0}); o[r.res==='W'?'w':'l']++; }
  const sn=Object.entries(W).filter(([,o])=>o.w>=5&&o.l===0);
  if(sn.length) out.push({ic:'\u{1F3AF}',t:`Sniper week ×${sn.length}`,s:`★ went ${sn[sn.length-1][1].w}-0 the week of ${sn[sn.length-1][0]}`});
  const N={}; for(const r of g){ const k=r.date+'|'+r.lg, o=N[k]||(N[k]={w:0,l:0,lg:r.lg,d:r.date}); o[r.res==='W'?'w':'l']++; }
  const pf=Object.values(N).filter(o=>o.w>=5&&o.l===0).sort((a,b)=>b.w-a.w||b.d.localeCompare(a.d));
  if(pf.length) out.push({ic:'\u{1F4AF}',t:`Perfect night ×${pf.length}`,s:`best: ${HLG[pf[0].lg]||pf[0].lg} ${pf[0].w}-0 on ${pf[0].d}`});
  return out;
}
function bankrollPts(rows){   // $10 on every ★: old ★ = moneyline at the no-vig Vegas price less a 4.5% vig; value ★ = spread at -110
  const g=rows.filter(r=>(r.res==='W'||r.res==='L')).sort((a,b)=>a.date.localeCompare(b.date));
  const old=[], val=[]; let o=0, v=0;
  for(const r of g){
    if(r.bestOld&&r.vegas!=null&&r.vegas>0&&r.vegas<100){ o+=r.res==='W'?10*(100/r.vegas-1)*(1-.045):-10; old.push([r.date,o]); }
    if(r.best&&(r.ats==='W'||r.ats==='L'||(r.lg==='ufc'&&r.res))){ const w=r.lg==='ufc'?r.res==='W':r.ats==='W'; v+=w?10*100/110:-10; val.push([r.date,v]); } }
  return {old,val};
}
function funHTML(rows,op){
  const f=funRows(rows), bd=badgesOf(rows), bk=bankrollPts(rows), $=v=>(v<0?'−$':'+$')+Math.abs(v).toFixed(0);
  const wkAgo=new Date(Date.now()-7*864e5).toISOString().slice(0,10), rob=f.robs.find(x=>x.r.date>=wkAgo);
  const line=x=>`<li><b>${esc(x.r.pick)}</b> <span class="muted">${esc(x.r.away)} @ ${esc(x.r.home)} · ${esc(x.r.final)} · ${esc(x.r.date)}</span><br><span class="${x.kind==='su'?'':'muted'}">${esc(x.txt)}${x.kind==='su'&&x.r.win?` · model said ${Math.round(x.r.win)}%`:''}${x.r.best||x.r.bestOld?' · ★':''}</span></li>`;
  const chart=(()=>{ const ser=[['old',bk.old,'var(--accent)'],['val',bk.val,'var(--good,#2e9e5b)']].filter(x=>x[1].length>1); if(!ser.length) return '';
    const all=ser.flatMap(x=>x[1].map(p=>p[1])).concat([0]), lo=Math.min(...all), hi=Math.max(...all), W=320, H=110, y=v=>hi===lo?H/2:8+(hi-v)/(hi-lo)*(H-16);
    return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;max-height:160px" aria-label="Pretend bankroll over the season"><line x1="0" x2="${W}" y1="${y(0).toFixed(1)}" y2="${y(0).toFixed(1)}" stroke="var(--line)" stroke-dasharray="3 3"/>${ser.map(([k,p,c])=>`<polyline fill="none" stroke="${c}" stroke-width="2" points="${p.map((q,i)=>`${(i/(p.length-1)*W).toFixed(1)},${y(q[1]).toFixed(1)}`).join(' ')}"/>`).join('')}</svg>`; })();
  const lo=bk.old.length?bk.old[bk.old.length-1][1]:null, lv=bk.val.length?bk.val[bk.val.length-1][1]:null;
  return `<details class="panel hdeet" data-hs="badges"${op('badges')}><summary><div><h3>\u{1F3C5} Badges</h3><p class="sub">${bd.length?bd.map(b=>b.ic+' '+esc(b.t)).join(' · '):'None earned yet'}</p></div></summary><div class="dbody">
    ${bd.length?`<ul class="fun-l">${bd.map(b=>`<li><span class="fun-ic">${b.ic}</span><b>${esc(b.t)}</b><br><span class="muted">${esc(b.s)}</span></li>`).join('')}</ul>`:'<p class="muted">10 straight, a called upset (model picked the Vegas underdog and won), a 5-0 ★ week, or a 5-0 night in one sport.</p>'}</div></details>
  <details class="panel hdeet" data-hs="bankroll"${op('bankroll')}><summary><div><h3>\u{1F4B8} Pretend bankroll</h3><p class="sub">$10 on every pick${lo!=null?` · ✓ likely ${$(lo)}`:''}${lv!=null?` · good price ★ ${$(lv)}`:''}</p></div></summary><div class="dbody">
    ${chart}<p class="muted" style="font-size:12px"><span style="color:var(--accent)">━</span> ✓ likely winners (moneyline at the no-vig Vegas price less a typical 4.5% vig, ${bk.old.length} picks) · <span style="color:var(--good,#2e9e5b)">━</span> value ★ since Dec 12 (spread at −110, ${bk.val.length} picks). Pretend money, for fun: the prices are estimates, not what a book paid.</p></div></details>
  <details class="panel hdeet" data-hs="beats"${op('beats')}><summary><div><h3>\u{1F616} Bad Beat Hall of Fame</h3><p class="sub">${f.beats.length?`${f.beats.length} heartbreakers`:'No bad beats yet'}${rob?` · \u{1F977} Robbery of the Week: ${esc(rob.r.pick)} ${esc(rob.txt)}`:''}</p></div></summary><div class="dbody">
    ${rob?`<h4 class="sh">\u{1F977} Robbery of the Week</h4><ul class="fun-l">${line(rob)}</ul>`:''}
    ${f.beats.length?`<h4 class="sh">Hall of Fame</h4><ul class="fun-l">${f.beats.slice(0,10).map(line).join('')}</ul>`:''}
    <p class="muted" style="font-size:12px">Lost by a whisker (a bucket in hoops, a field goal in football, one goal or run) or missed the cover by a point or less. Robberies are the same, the lucky way.</p></div></details>`;
}
function renderHistory(){
  const el=$('hist');
  if(!S.hRows) S.hRows=baseHistory();
  const all=S.hRows; const lgs=['all',...Object.keys(HLG).filter(k=>all.some(r=>r.lg===k))];
  const rows=S.hLg==='all'?all:all.filter(r=>r.lg===S.hLg);
  const tot=rec(rows), best=rec(rows.filter(r=>r.best)), rest=rec(rows.filter(r=>!r.best));
  const atsRows=rows.filter(r=>r.ats==='W'||r.ats==='L'), atsP=rows.filter(r=>r.ats==='P').length;
  const ats={w:atsRows.filter(r=>r.ats==='W').length,l:atsRows.filter(r=>r.ats==='L').length}; ats.pct=atsRows.length?ats.w/atsRows.length:null;
  const ouRows=rows.filter(r=>r.ou==='W'||r.ou==='L'); const ouR={w:ouRows.filter(r=>r.ou==='W').length,l:ouRows.filter(r=>r.ou==='L').length,n:ouRows.length}; ouR.pct=ouR.n?ouR.w/ouR.n:null;
  const clvStat=rs=>{const c=rs.filter(r=>r.clv!=null); const b=c.filter(r=>r.beat==='W').length, wl=c.filter(r=>r.beat==='W'||r.beat==='L').length; return {n:c.length,avg:c.length?c.reduce((s,r)=>s+r.clv,0)/c.length:0,beat:wl?b/wl:null,b,e:c.filter(r=>r.beat==='E').length,w:c.filter(r=>r.beat==='L').length};};
  const clvR=clvStat(rows);
  const sorted=[...rows].sort((a,b)=>b.date.localeCompare(a.date));
  const last10=rec(sorted.slice(0,10));
  const tile=(k,v,s)=>`<div class="tile"><div class="k">${k}</div><div class="v">${v}</div>${s?`<div class="s">${s}</div>`:''}</div>`;
  const vr=starRec(rows), old=rec(rows.filter(r=>r.bestOld));
  const tiles=tile('Overall',recCell(tot),pctTxt(tot.pct)+' · '+tot.n+' picks')+tile('★ Good price',vr.n?`${vr.w}\u2013${vr.l}`:'0\u20130',vr.n?pctTxt(vr.pct)+' ATS · break-even 52.4%':'ATS · started Dec 12')+tile('✓ Likely winners',recCell(old),pctTxt(old.pct)+' straight up')+tile('Last 10',recCell(last10),pctTxt(last10.pct))+(clvR.n?tile('Closing-line value',(clvR.avg>=0?'+':'')+clvR.avg.toFixed(2),`beat close ${pctTxt(clvR.beat)} · ${clvR.n} games`):'');
  const bRow=(label,rs)=>{ const r=rec(rs); if(!r.n) return `<tr><td>${label}</td><td>—</td><td>—</td><td>—</td><td class="barcell"></td></tr>`;
    const hit=r.pct*100, ex=r.exp*100, cls=hit>=ex-0.5?'good':'bad';
    return `<tr><td>${label}</td><td>${recCell(r)}</td><td class="pct ${cls}">${hit.toFixed(0)}%</td><td class="pct">${ex.toFixed(0)}%</td><td class="barcell"><div class="hbar" title="Hit ${hit.toFixed(1)}% vs expected ${ex.toFixed(1)}%"><i class="${cls}" style="width:${hit}%"></i><b style="left:calc(${Math.min(ex,99.5)}% - 1px)"></b></div></td></tr>`; };
  const bucketTable=(rs)=>`<div class="tbl"><table class="btable"><thead><tr><th>Model win %</th><th>Record</th><th>Hit</th><th>Expected</th><th></th></tr></thead><tbody>${BUCKETS.map(([lo,hi,lab])=>bRow(lab,rs.filter(r=>r.win>=lo&&r.win<hi))).join('')}</tbody></table></div><div class="legend"><span>Actual hit rate (green = beating the model's own %, red = below)</span><span class="exp">Expected, from the model's average win %</span></div>`;
  const sportTable=`<div class="tbl"><table class="btable"><thead><tr><th>Sport</th><th>All picks</th><th>Hit</th><th>★ Good price ATS</th><th>Hit</th></tr></thead><tbody>${Object.keys(HLG).filter(k=>all.some(r=>r.lg===k)).map(k=>{const a=rec(all.filter(r=>r.lg===k)),b=starRec(all.filter(r=>r.lg===k));return `<tr><td>${HLG[k]}</td><td>${recCell(a)}</td><td class="pct">${pctTxt(a.pct)}</td><td>${b.n?`${b.w}\u2013${b.l}`:'—'}</td><td class="pct">${b.n?pctTxt(b.pct):''}</td></tr>`}).join('')}</tbody></table></div>`;
  const rrow=r=>{const d=new Date(r.date+'T12:00:00'); return `<div class="rrow"><span class="d">${d.toLocaleDateString([], {month:'numeric',day:'numeric'})}</span><span class="m"><span class="lg">${HLG[r.lg]}</span>${esc(r.away)} @ ${esc(r.home)} · <b>${esc(r.pick)}</b>${r.best?' <span class="star">★</span>':''}</span><span class="w">${Math.round(r.win)}%</span><span class="res ${r.res}">${r.res}</span></div>`};
  const recentAll=sorted.slice(0,40);
  const recentTop=recentAll.slice(0,12).map(rrow).join('');
  const recentRest=recentAll.slice(12).map(rrow).join('');
  const span=sorted.length?`${new Date(sorted[sorted.length-1].date+'T12:00:00').toLocaleDateString([], {month:'short',day:'numeric'})} – ${new Date(sorted[0].date+'T12:00:00').toLocaleDateString([], {month:'short',day:'numeric'})}`:'';
  S.histOpen=S.histOpen||{};
  const op=k=>S.histOpen[k]?' open':'';
  el.innerHTML=`<div class="hchips" style="padding-top:14px">${lgs.map(k=>`<button class="fchip" type="button" data-hl="${k}" aria-pressed="${k===S.hLg}">${k==='all'?'All sports':HLG[k]}</button>`).join('')}</div>
  ${streakHTML(rows)}
  <div class="summary" style="padding:0">${tiles}</div>
  ${marketCardHTML()}
  ${timingHTML(op)}
  ${bpiHTML(op)}
  ${trendHTML(rows)}
  ${reportCardHTML(all)}
  ${S.hLg==='all'?sbRecordHTML():''}
  ${raceHTML(all)}
  <details class="panel hdeet" data-hs="calib"${op('calib')}><summary><div><h3>Win% calibration</h3><p class="sub">Does a 70% pick actually win about 70% of the time?</p></div></summary>
    <div class="dbody"><div class="hgrid">
      <div><h4 class="sh">Record by model win %</h4><p class="sub">Small groups swing a lot, so read the record next to the percent.</p>${bucketTable(rows)}</div>
      <div><h4 class="sh">✓ Likely winners by win %</h4><p class="sub">High-confidence straight-up picks, mostly favorites (they were the ★ through Dec 11).</p>${bucketTable(rows.filter(r=>r.bestOld))}</div>
    </div></div>
  </details>
  <details class="panel hdeet" data-hs="vegas"${op('vegas')}><summary><div><h3>Vegas &amp; closing line</h3><p class="sub">How the model stacks up against the market.</p></div></summary>
    <div class="dbody"><div class="hgrid">
      <div><h4 class="sh">Model vs Vegas</h4><p class="sub">Agree = the model's pick is also the Vegas favorite. Disagree = the model picked the Vegas underdog.</p>${vegasTable(rows)}</div>
      <div><h4 class="sh">Closing-line value</h4><p class="sub">${clvR.n?'Points (MLB and UFC: win-probability %) the line moved toward the model from pick time to close. Beating the close over time is the best sign the model has a real edge.':'No CLV graded yet for these picks. It fills in as the Season Tracker grades closing lines.'}</p>${clvR.n?clvTable(rows,clvStat):''}</div>
    </div></div>
  </details>
  ${(atsRows.length||ouR.n)?`<details class="panel hdeet" data-hs="atsinfo"${op('atsinfo')}><summary><div><h3>Spread &amp; totals (info only)</h3><p class="sub">Tracked for reference. No model has shown an edge here in backtests.</p></div></summary><div class="dbody"><div class="summary" style="padding:0">${atsRows.length?tile('Against spread',`${ats.w}\u2013${ats.l}${atsP?'\u2013'+atsP:''}`,pctTxt(ats.pct)+' · at pick number'):''}${ouR.n?tile('Over/under leans',`${ouR.w}\u2013${ouR.l}`,pctTxt(ouR.pct)):''}</div><p class="sub" style="margin-top:8px">Break-even at standard odds is 52.4%. Multi-season backtests: NFL 48%, NCAA football 48\u201350%, NBA 49%, NCAA basketball 50% against the spread; totals no better than the closing number. For spread skill, watch closing-line value above.</p></div></details>`:''}
  ${S.hLg==='all'?`<details class="panel hdeet" data-hs="bysport"${op('bysport')}><summary><div><h3>By sport</h3><p class="sub">Record broken out per league.</p></div></summary><div class="dbody">${sportTable}</div></details>`:''}
  ${funHTML(rows,op)}
  ${myPanelHTML()}
  <div class="panel"><h3>Recent picks</h3><p class="sub">${span}. Graded from ${S.histJson?'your Season Tracker sheet':'your Results sheets in Drive'}${S.hLive?`, plus ${S.hLive} finished game${S.hLive===1?'':'s'} graded live from ESPN`:''}${S.hBusy?' (checking ESPN for newer finals…)':''}.${S.histJson?' NFL uses the Wednesday picks, the same as the tracker.':' NFL Week 6 is left out because its results were rebuilt, not graded from saved picks.'}</p><div class="rlist">${recentTop||'<p class="muted">No graded picks yet.</p>'}${recentRest?`<details class="showmore"${op('recentmore')} data-hs="recentmore"><summary>Show ${recentAll.length-12} more</summary>${recentRest}</details>`:''}</div></div>`;
}

/* ---------- published data files (kept current by the scheduled publish task) ---------- */
// Dec 12 2026: history.json (~0.7 MB) loads only when a view needs it (Track record, sport pages, ★ picks, Home's "This week").
function loadHistJson(){
  if(S.histJson||S.histLoading) return; S.histLoading=true;
  fetch('data/history.json',{cache:'no-cache'}).then(r=>r.ok?r.json():null).catch(()=>null).then(h=>{ S.histLoading=false;
    if(h&&Array.isArray(h.rows)&&h.rows.length){ S.histJson=h; S.hRows=null; S._heatRows=null;
      if(LEAGUES[S.league]||S.league==='hist'||S.league==='stars'||S.league==='mv'||S.league==='home') render(); } });
}
async function loadData(){
  // Dec 4 2026: remember which files failed so the board can say "couldn't load" instead of "not posted yet".
  S.dataFail=S.dataFail||new Set();
  const get=u=>fetch(u,{cache:'no-cache',signal:AbortSignal.timeout?AbortSignal.timeout(20000):undefined}) /* a stalled file can't hold the page forever; revalidate with ETag: only changed files re-download */.then(r=>{ if(!r.ok) throw new Error(r.status); return r.json(); }).then(j=>{ S.dataFail.delete(u); return j; }).catch(e=>{ S.dataFail.add(u); console.warn('Could not load '+u,e); return null; });
  const [p,hj,nr,br,cr,kr,nd,kd,bd,fd,md,uh,ln,ij,ps,ev]=await Promise.all([get('data/picks.json'),Promise.resolve(null) /* history.json loads after first paint, below */,get('data/nfl_ranks.json'),get('data/nba_ranks.json'),get('data/cfb_ranks.json'),get('data/cbb_ranks.json'),get('data/nfl_dsplits.json'),get('data/cbb_dsplits.json'),get('data/nba_dsplits.json'),get('data/cfb_dsplits.json'),get('data/mlb_dsplits.json'),get('data/ufc_history.json'),
    get('data/lines.json'),get('data/injuries.json'),get('data/pick_seen.json'),get('data/model_eval.json')]);   // Dec 12 2026: one batch (was two in a row)
  if(uh&&Array.isArray(uh.rows)){ S.ufcHist=uh; S.hRows=null; S._heatRows=null; }
  loadKalshi();
  { if(ln&&ln.games) S.lines=ln.games; if(ij) S.inj=ij; if(ps&&ps.seen) S.pickSeen=ps.seen; if(ev&&ev.leagues) S.evalJson=ev; }
  if(nr&&nr.teams) S.nflRanks=nr; if(br&&br.teams) S.nbaRanks=br; if(cr&&cr.teams) S.cfbRanks=cr; if(kr&&kr.teams) S.cbbRanks=kr;
  S.dsp=S.dsp||{}; if(nd&&nd.teams) S.dsp.nfl=nd; if(kd&&kd.teams) S.dsp.cbb=kd; if(bd&&bd.teams) S.dsp.nba=bd; if(fd&&fd.teams) S.dsp.cfb=fd; if(md&&md.teams) S.dsp.mlb=md;
  // Dec 29 2026: college football's published score splits the Vegas total, so it disagreed with the model's own total on the same card. Same margin, the model's total.
  if(p&&p.leagues&&p.leagues.cfb) for(const g of p.leagues.cfb.games||[]) if(Array.isArray(g.proj)&&+g.fTotal>0){ const d=g.proj[1]-g.proj[0], T=+g.fTotal; if(Math.abs(d)<T) g.proj=[Math.round((T-d)*5)/10,Math.round((T+d)*5)/10]; }
  if(p&&p.leagues){ window.MODEL_PICKS=Object.assign({},window.MODEL_PICKS||{},p.leagues); }
  // Dec 4 2026: history.json (~0.5 MB) no longer blocks the first paint. The board shows right away;
  // purple "best payout" boxes and the History tab fill in a moment later when it lands.
  S.dataAt=Date.now();
  if(S.league!=='home') loadHistJson();   // Home only needs it for the folded "This week" box: loaded when that opens
  const u=(hj&&hj.updated)||(p&&p.updated); if(u){ try{ S.dataUpdated=new Date(u).toLocaleString([], {month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}); }catch(e){} }
  // Picks file failed: try again in 30s and redraw once it loads
  if(S.dataFail.has('data/picks.json')&&!S.picksRetry){ S.picksRetry=setTimeout(()=>{ S.picksRetry=null; loadData().then(()=>{ if(!S.dataFail.has('data/picks.json')&&LEAGUES[S.league]) render(); }); },30000); }
}

/* ---------- line check: type a spread / total for a model game, see model vs market ---------- */
// Spread SDs match the "cover %" the daily models publish (NFL 15.5, CFB 15.0, NBA 12.1 = 13.44x0.9, CBB 10.7).
// Total SDs = spread of actual minus model total in your graded history (Dec 2026): NFL 13.6, CFB 16.0, NBA 18.5, CBB 17.2.
const LC_SD={nfl:{m:15.5,t:13.6},cfb:{m:15.0,t:16.0},nba:{m:12.1,t:18.5},cbb:{m:10.7,t:17.2},mlb:{m:4.4,t:4.4}};
const LC_ATS={nfl:'48%',cfb:'48–50%',nba:'49%',cbb:'50%',mlb:'n/a'};
// Upcoming games only (today on). Model picks first; games the model hasn't picked yet are built from the
// line tracker (data/lines.json, refreshed every 15 min) + your power ratings, labelled "ratings only".
const LC_HFA={nfl:2.1,cfb:2.5,nba:2.1,cbb:3.6,mlb:0.3};
function lcRating(lg,abbr){
  const R=lg==='nfl'?S.nflRanks:lg==='nba'?S.nbaRanks:lg==='cfb'?S.cfbRanks:lg==='cbb'?S.cbbRanks:null; if(!R||!R.teams) return null;
  if(lg==='nfl'){ const t=R.teams[NFLV[abbr]||abbr]; return t?+t.rating:null; }
  if(lg==='nba'){ const t=R.teams[abbr]; return t?+t.power:null; }
  S._abbrIx=S._abbrIx||{}; if(!S._abbrIx[lg]){ const m={}; for(const v of Object.values(R.teams)) if(v&&v.abbr) m[v.abbr]=v; S._abbrIx[lg]=m; }
  const t=S._abbrIx[lg][abbr]; return t?+t.rating:null;
}
function lcGames(){
  const out=[]; const MP=window.MODEL_PICKS||{}; const now=new Date(), today=ymd(now);
  const isoDay=d=>{ const x=new Date(d); return isNaN(x)?'':x.getFullYear()+'-'+pad(x.getMonth()+1)+'-'+pad(x.getDate()); };
  const have=new Set();
  for(const lg of Object.keys(LEAGUES)){ const B=MP[lg]; if(!B||!B.games) continue;
    B.games.forEach((p,i)=>{ if(String(p.date).replace(/-/g,'')<today) return; if(p.line) p={...p,line:lineTx(lg,{...lcFakeG(p),id:p.id},p,p.date+'T18:00:00')}; out.push({lg,i,p,key:lg+'|'+(p.id||i)}); have.add(lg+'|'+nrm(p.away)+'|'+nrm(p.home)); }); }
  const L=S.lines||{};
  for(const k in L){ const r=L[k], lg=k.split('|')[0]; if(!LEAGUES[lg]||r.state==='post'||r.state==='in') continue;
    const day=isoDay(r.date); if(!day||day.replace(/-/g,'')<today||new Date(r.date)<now) continue;
    const names=(r.an||[r.away]).concat(r.hn||[r.home]);
    if([...have].some(h=>{ const [l,a,hh]=h.split('|'); return l===lg&&(r.an||[r.away]).some(n=>nrm(n)===a)&&(r.hn||[r.home]).some(n=>nrm(n)===hh); })) continue;
    const ra=lcRating(lg,r.away), rh=lcRating(lg,r.home); if(ra==null||rh==null) continue;
    const last=r.s&&r.s.length?r.s[r.s.length-1]:null, hs=last?last[1]:null, tot=last?last[2]:null;
    const M=rh-ra+(r.nt?0:(LC_HFA[lg]||0)), sd=(LC_SD[lg]||LC_SD.nfl).m;
    if(tot==null) continue;   // need a market total to build a projected score
    const proj=[+((tot-M)/2).toFixed(1),+((tot+M)/2).toFixed(1)], pick=M>=0?r.home:r.away;
    const line=hs==null?'':hs===0?'PK':hs<0?`${r.home} ${hs}`:`${r.away} -${hs}`;
    out.push({lg,i:k,key:'x|'+k,p:{away:r.away,home:r.home,date:day,pick,win:+(100*normCdf(Math.abs(M)/sd)).toFixed(1),proj,fTotal:+tot,total:+tot,line,ratingsOnly:true}});
  }
  return out.sort((a,b)=>String(a.p.date||'').localeCompare(String(b.p.date||''))||a.lg.localeCompare(b.lg)||(a.p.ratingsOnly?1:0)-(b.p.ratingsOnly?1:0));
}
function lcFakeG(p){ const t=n=>({abbr:n,name:n,short:n,loc:n,full:n}); return {home:t(p.home),away:t(p.away),odds:{}}; }
function lcBreak(o){ o=parseFloat(o); if(isNaN(o)||Math.abs(o)<100) return null; return o<0?-o/(-o+100):100/(o+100); }
function lcPct(x){ return x==null||isNaN(x)?'—':(100*x).toFixed(1)+'%'; }
function lcBar(x,be){ if(x==null||isNaN(x)) return ''; return `<div class="lc-bar" aria-hidden="true"><i style="width:${(100*x).toFixed(1)}%"></i>${be!=null?`<s style="left:calc(${(100*be).toFixed(1)}% - 1px)"></s>`:''}</div>`; }
function lcVerdict(x,be){ if(x==null||be==null) return ''; const d=100*(x-be); return `<span class="${d>=0?'good':'bad'}" style="font-size:12px">${d>=0?'+':''}${d.toFixed(1)} pts vs break-even</span>`; }
function lcCalc(){
  const L=S.lc, G=lcGames().find(x=>x.key===L.key); if(!G) return '';
  const p=G.p, g=lcFakeG(p), sd=LC_SD[G.lg]||LC_SD.nfl, be=lcBreak(L.odds);
  const M=modelMargin(g,p), mk=parseLine(p.line,g); const team=L.side==='home'?p.home:p.away;
  const out=[];
  const sp=parseFloat(L.spread);
  if(!isNaN(sp)&&M!=null){
    const mT=L.side==='home'?M:-M, kT=mk==null?null:(L.side==='home'?mk:-mk);
    const pm=normCdf((mT+sp)/sd.m), pk=kT==null?null:normCdf((kT+sp)/sd.m);
    const push=Number.isInteger(sp)?` <span class="muted">(landing exactly on ${Math.abs(sp)} is a push)</span>`:'';
    out.push(`<div class="lc-card"><h4>${esc(team)} ${sp>0?'+':''}${sp}${push}</h4>
      <div class="lc-row"><span>Model projects</span><b>${esc(mT>=0?team:(L.side==='home'?p.away:p.home))} by ${Math.abs(mT).toFixed(1)}</b></div>
      <div class="lc-row"><span>Model: covers</span><b>${lcPct(pm)}</b></div>${lcBar(pm,be)}${be!=null?`<div class="lc-row"><span></span>${lcVerdict(pm,be)}</div>`:''}
      ${pk!=null?`<div class="lc-row"><span>Market line (${esc(p.line)}): covers</span><b>${lcPct(pk)}</b></div>${lcBar(pk,be)}${be!=null?`<div class="lc-row"><span></span>${lcVerdict(pk,be)}</div>`:''}`:'<p class="lc-note">No market line saved with this pick.</p>'}
      <p class="lc-note">The market-line number is the more reliable read. In multi-season backtests this model went ${LC_ATS[G.lg]||'about 50%'} against the spread.</p></div>`);
  } else if(M==null) out.push('<div class="lc-card"><p class="lc-note" style="margin:0">This pick has no projected margin, so a spread can’t be checked.</p></div>');
  const tt=parseFloat(L.total);
  if(!isNaN(tt)&&p.fTotal!=null){
    const f=+p.fTotal, mt=p.total!=null&&p.total!==''?+p.total:null;
    const po=normCdf((f-tt)/sd.t), pko=mt==null?null:normCdf((mt-tt)/sd.t);
    const dir=L.ou==='under'?'Under':'Over', fl=x=>x==null?null:(dir==='Over'?x:1-x);
    const H=(S.histJson&&S.histJson.rows)||[]; const lk={nfl:'NFL',cfb:'NCAA',nba:'NBA',cbb:'NCAAB',mlb:'MLB'}[G.lg];
    const gap=mt==null?null:Math.abs(f-mt), bk=gap==null?null:gap<2?[0,2]:gap<4?[2,4]:[4,99];
    let hist='';
    if(bk){ const rs=H.filter(r=>String(r.lg).toUpperCase()===lk&&r.fTotal!==''&&r.mTotal!==''&&r.fTotal!=null&&r.mTotal!=null&&(r.ou==='✓'||r.ou==='✗')).filter(r=>{const d=Math.abs(+r.fTotal-+r.mTotal); return d>=bk[0]&&d<bk[1];});
      const w=rs.filter(r=>r.ou==='✓').length; if(rs.length) hist=`<div class="lc-row"><span>Your graded ${esc(HLG[G.lg]||lk)} leans with a ${bk[0]}–${bk[1]<99?bk[1]:'+'} pt model/market gap</span><b>${w}–${rs.length-w} (${lcPct(w/rs.length)})</b></div>`; }
    out.push(`<div class="lc-card"><h4>${dir} ${tt}</h4>
      <div class="lc-row"><span>Model total</span><b>${f.toFixed(1)}</b></div>
      <div class="lc-row"><span>Model: ${dir.toLowerCase()} hits</span><b>${lcPct(fl(po))}</b></div>${lcBar(fl(po),be)}${be!=null?`<div class="lc-row"><span></span>${lcVerdict(fl(po),be)}</div>`:''}
      ${pko!=null?`<div class="lc-row"><span>Market total (${mt}): ${dir.toLowerCase()} hits</span><b>${lcPct(fl(pko))}</b></div>${lcBar(fl(pko),be)}${be!=null?`<div class="lc-row"><span></span>${lcVerdict(fl(pko),be)}</div>`:''}`:''}
      ${hist}<p class="lc-note">Model totals have never beaten the closing total in a backtest, so lean on the market number.</p></div>`);
  } else if(p.fTotal==null) out.push('<div class="lc-card"><p class="lc-note" style="margin:0">No model total for this game.</p></div>');
  if(!out.length) return '<p class="lc-note">Type a spread or a total above.</p>';
  return out.join('')+`<p class="lc-note">Probabilities assume a normal spread of outcomes: ±${sd.m} pts on the margin and ±${sd.t} on the total for ${esc(HLG[G.lg]||G.lg.toUpperCase())}. The bar marker is break-even at ${esc(String(L.odds))}${be!=null?` (${lcPct(be)})`:''}. Statistical estimate only, not betting advice.</p>`;
}
function renderLines(){
  const box=$('hist'); S.lc=S.lc||{lg:'all',key:null,side:'away',spread:'',total:'',ou:'over',odds:'-110'}; const L=S.lc;
  const all=lcGames();
  if(!L.key||!all.some(x=>x.key===L.key)){
    L.key=null; const lgs=['all',...Object.keys(LEAGUES).filter(k=>all.some(x=>x.lg===k))];
    const rows=(L.lg==='all'?all:all.filter(x=>x.lg===L.lg)).slice(0,150);
    box.innerHTML=`<div class="panel"><h3 style="margin:0 0 4px">Line check</h3><p class="sub" style="margin:0 0 10px">Pick a game, then type a spread or an over/under to see how the model and the market price it.</p>
      <div class="hchips" style="margin-bottom:10px">${lgs.map(k=>`<button class="fchip" type="button" data-lclg="${k}" aria-pressed="${k===L.lg}">${k==='all'?'All':esc(HLG[k]||LEAGUES[k].label)}</button>`).join('')}</div>
      <div class="lc-list">${rows.length?rows.map(x=>{const p=x.p; const d=p.date?new Date(p.date+'T12:00:00').toLocaleDateString([], {weekday:'short',month:'numeric',day:'numeric'}):'';
        return `<button class="lc-g" type="button" data-lc="${esc(x.key)}"><b>${esc(p.away)} @ ${esc(p.home)}</b><em>${esc(HLG[x.lg]||x.lg.toUpperCase())} · ${esc(d)}</em><span class="muted">${p.ratingsOnly?'Ratings only · favors ':'Pick '}${esc(p.pick)} ${p.win}%${p.line?` · ${esc(p.line)}`:''}${p.total?` · O/U ${p.total}`:''}</span><span></span></button>`;}).join(''):'<p class="muted">No upcoming games yet. They appear as soon as today’s picks publish or the line tracker sees the games.</p>'}</div></div>`;
    return;
  }
  const G=all.find(x=>x.key===L.key), p=G.p;
  box.innerHTML=`<div class="panel"><p style="margin:0 0 8px;display:flex;justify-content:space-between"><button class="linkbtn" type="button" data-lcback="1">\u2190 All games</button></p>
    <h3 style="margin:0">${esc(p.away)} @ ${esc(p.home)}</h3><p class="sub" style="margin:2px 0 10px">${esc(HLG[G.lg]||G.lg.toUpperCase())} · ${p.ratingsOnly?'ratings-only projection (no model pick yet) favors':'model pick'} ${esc(p.pick)} ${p.win}%${p.vegas!=null?` (Vegas ${p.vegas}%)`:''}${p.line?` · market ${esc(p.line)}`:''}${p.total?` · O/U ${p.total}`:''}</p>
    <div class="prop"><div class="lc-in">
      <label for="lcSide">Spread on</label><span style="display:flex;gap:6px"><select id="lcSide"><option value="away"${L.side==='away'?' selected':''}>${esc(p.away)}</option><option value="home"${L.side==='home'?' selected':''}>${esc(p.home)}</option></select><input id="lcSpread" type="number" step="0.5" inputmode="decimal" placeholder="e.g. +3.5" value="${esc(L.spread)}"></span>
      <label for="lcTotal">Total</label><span style="display:flex;gap:6px"><select id="lcOU"><option value="over"${L.ou==='over'?' selected':''}>Over</option><option value="under"${L.ou==='under'?' selected':''}>Under</option></select><input id="lcTotal" type="number" step="0.5" inputmode="decimal" placeholder="e.g. 47.5" value="${esc(L.total)}"></span>
      <label for="lcOdds">Odds</label><input id="lcOdds" type="text" inputmode="numeric" value="${esc(L.odds)}" placeholder="-110">
    </div></div>
    <div class="lc-res" id="lcRes">${lcCalc()}</div>${linePathHTML(G.lg,linesFor(G.lg,p.id,{abbr:p.away,name:p.away},{abbr:p.home,name:p.home}))}</div>`;
}
document.addEventListener('click',e=>{
  if(S.league!=='lines') return;
  const t=e.target.closest('[data-lc],[data-lcback],[data-lclg]'); if(!t) return;
  S.lc=S.lc||{};
  if(t.dataset.lclg){ S.lc.lg=t.dataset.lclg; renderLines(); return; }
  if(t.dataset.lcback){ S.lc.key=null; renderLines(); return; }
  const key=t.dataset.lc, G=lcGames().find(x=>x.key===key); if(!G) return;
  const p=G.p, g=lcFakeG(p); let side='away', spread='';
  const m=/^(.*\S)\s+([+-]?\d+(?:\.\d+)?)$/.exec(String(p.line||''));
  if(m){ const sd=sideOf(m[1],g); if(sd){ side=sd; spread=m[2]; } }
  Object.assign(S.lc,{key,side,spread,total:p.total!=null?String(p.total):'',ou:'over'}); renderLines(); window.scrollTo(0,0);
});
document.addEventListener('input',e=>{
  if(S.league!=='lines'||!S.lc) return; const id=e.target.id;
  const map={lcSide:'side',lcSpread:'spread',lcTotal:'total',lcOU:'ou',lcOdds:'odds'}; if(!map[id]) return;
  S.lc[map[id]]=e.target.value; const r=$('lcRes'); if(r) r.innerHTML=lcCalc();
});

/* ================= dashboard extras (Dec 2026): data from the "Live Lines & Alerts" and "Season Sim & Ratings" Actions ================= */

/* ---------- menu: four groups, icon + label + one-line purpose ---------- */
const MENU_ICON={nfl:'\u{1F3C8}',cfb:'\u{1F3C8}',nba:'\u{1F3C0}',cbb:'\u{1F3C0}',mlb:'⚾',cbase:'⚾',nhl:'\u{1F3D2}',epl:'⚽',mls:'⚽'};
function menuHTML(){ return nxMenuHTML(); }
const XLG={nfl:'NFL',cfb:'College FB',nba:'NBA',cbb:'College BB',mlb:'MLB'};
function linesFor(lg,id,away,home){
  const L=S.lines||{}; if(id&&L[lg+'|'+id]) return L[lg+'|'+id];
  for(const k in L){ if(!k.startsWith(lg+'|')) continue; const r=L[k];
    const hit=(names,t)=>(names||[]).some(n=>[t.abbr,t.name,t.short,t.loc,t.full].some(v=>v&&nrm(v)===nrm(n)));
    if(hit(r.an||[r.away],away)&&hit(r.hn||[r.home],home)) return r; }
  return null;
}
/* Dec 27 2026 (the owner: "make this more readable"): charts stretch to the width of the page, so their words are HTML laid over
   the drawing. Text inside a stretched svg comes out squashed. Lines use non-scaling strokes for the same reason. */
const chLab=(x,y,t,c)=>`<span class="ch-l${c?' '+c:''}" style="left:${x.toFixed(1)}%;top:${y.toFixed(1)}%">${t}</span>`;
function stepSVG(series,fmt){
  // series: [{pts:[[t,v]],cls}] -> step chart; the value is written at the start, at each change and at the end
  const all=series.flatMap(s=>s.pts); if(all.length<1) return '';
  let t0=Math.min(...all.map(p=>p[0])), t1=Math.max(...all.map(p=>p[0])); if(t1===t0) t1=t0+3600;
  t1=Math.max(t1,Math.floor(Date.now()/1000)); let v0=Math.min(...all.map(p=>p[1])), v1=Math.max(...all.map(p=>p[1])); if(v1-v0<1){v0-=0.5;v1+=0.5;}
  const x=t=>(t-t0)/(t1-t0)*100, two=series.filter(q=>q.pts.length).length>1, y=v=>30+(v1-v)/(v1-v0)*58;
  const path=pts=>{ let d=''; pts.forEach((p,i)=>{ d+=i?` H${x(p[0]).toFixed(2)} V${y(p[1]).toFixed(2)}`:`M${x(p[0]).toFixed(2)} ${y(p[1]).toFixed(2)}`; }); return d+` H${x(t1).toFixed(2)}`; };
  const dt=t=>new Date(t*1000).toLocaleString([], {weekday:'short',month:'short',day:'numeric',hour:'numeric'});
  let labs=''; const ends=[];
  for(const s of series){ const c=s.pts.filter((p,i)=>!i||p[1]!==s.pts[i-1][1]); if(!c.length) continue; const end=c[c.length-1]; let last=-99;
    ends.push({y:y(end[1]),v:end[1],cls:s.cls});
    if(!two) c.forEach((p,i)=>{ const px=x(p[0]); if(p===end&&i||i&&(px-last<18||px>84||c.length>12)) return; last=px; labs+=chLab(px,y(p[1]),esc(fmt(p[1])),i?'':'st'); }); }
  ends.sort((a,b)=>a.y-b.y); if(ends.length>1&&ends[1].y-ends[0].y<20){ const m=(ends[0].y+ends[1].y)/2; ends[0].ly=m-10; ends[1].ly=m+10; }
  for(const e of ends) labs+=`<i class="ch-d ${e.cls}" style="left:100%;top:${e.y.toFixed(1)}%"></i>`+chLab(100,e.ly??e.y,esc(fmt(e.v)),'en '+e.cls);
  return `<div class="ch"><div class="ch-p"><svg class="lp-svg" viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label="Line history">${series.map(s=>s.pts.length?`<path class="${s.cls}" d="${path(s.pts)}"/>`:'').join('')}</svg>${labs}</div><div class="ch-x"><span>${dt(t0)}</span><span>Now</span></div></div>`;
}
function linePathHTML(lg,r){
  if(!r||!r.s||!r.s.length) return '';
  const sp=r.s.filter(p=>p[1]!=null).map(p=>[p[0],p[1]]), tt=r.s.filter(p=>p[2]!=null).map(p=>[p[0],p[2]]);
  const n1=v=>(+v).toFixed(1).replace(/\.0$/,''), f=v=>+v===0?'Even':(v>0?'+':'−')+n1(Math.abs(v)), since=t=>new Date(t*1000).toLocaleString([], {weekday:'short',month:'short',day:'numeric'});
  const box=(a,name,fm,cls,say)=>{ if(!a.length) return ''; const o=a[0][1], c=a[a.length-1][1], moved=a.some(p=>p[1]!==o);
    return `<div class="lm"><div class="lm-h"><span>${name}</span><b class="mono">${o!==c?`${fm(o)} <i>→</i> `:''}${fm(c)}</b><em>${o!==c?say(o,c):moved?'moved, now back where it started':'no change since '+since(a[0][0])}</em></div>${moved?stepSVG([{pts:a,cls}],fm):''}</div>`; };
  return `<div class="lm-w"><h4>Line movement</h4>
    ${box(sp,esc(r.home)+' spread',f,'ln',(o,c)=>`${n1(Math.abs(c-o))} ${Math.abs(c-o)===1?'point':'points'} toward ${esc(c<o?r.home:r.away)}`)}
    ${box(tt,'Total',n1,'ln2',(o,c)=>`${c>o?'up':'down'} ${n1(Math.abs(c-o))}`)}
    <p class="lc-note">Checked every 15 minutes. Starts when the tracker first saw this game, which may be after the line opened.</p></div>`;
}
async function loadRatingsHist(){
  if(S.rHist||S.rHistBusy) return; S.rHistBusy=true;
  try{ const r=await fetch('data/ratings_hist.json',{cache:'no-cache'}); if(r.ok) S.rHist=await r.json(); }catch(e){} S.rHistBusy=false;
  S.open.forEach(id=>{ try{ repaint(id); }catch(e){} });
}
function ratingTrendHTML(g){
  const lg=S.league; if(!['nfl','nba','cfb','cbb'].includes(lg)) return '';
  if(!S.rHist){ loadRatingsHist(); return ''; }
  const H=S.rHist[lg]; if(!H) return '';
  const key=t=>lg==='nfl'?(NFLV[t.abbr]||t.abbr):(lg==='cfb'||lg==='cbb')?String(t.id):t.abbr;
  const A=H[key(g.away)]||[], Hh=H[key(g.home)]||[]; if(A.length<2&&Hh.length<2) return '';
  const ts=d=>new Date(d+'T12:00:00').getTime()/1000;
  const sA=A.slice(-60).map(r=>[ts(r[0]),r[1]]), sH=Hh.slice(-60).map(r=>[ts(r[0]),r[1]]);
  const ch=a=>a.length>1?(a[a.length-1][1]-a[0][1]):0, f=v=>(v>0?'+':'')+(+v).toFixed(1);
  return `<div><h4>Power rating trend</h4><div class="lp-leg"><span><i></i>${esc(g.home.abbr)} ${sH.length?f(sH[sH.length-1][1]):''} (${f(ch(sH))} since ${sH.length?new Date(sH[0][0]*1000).toLocaleDateString([], {month:'short',day:'numeric'}):''})</span><span><i class="b"></i>${esc(g.away.abbr)} ${sA.length?f(sA[sA.length-1][1]):''} (${f(ch(sA))})</span></div>${stepSVG([{pts:sH,cls:'ln'},{pts:sA,cls:'ln2'}],f)}<p class="lc-note">Points better than an average team on a neutral field, from your model, saved daily.</p></div>`;
}
function stalePicks(g,p){
  if(!p||g.state!=='pre'||!S.inj||!S.pickSeen) return [];
  const lg=S.league, I=S.inj[lg]; if(!I||!I.players) return [];
  const lk=lg==='nba'&&S.nbaLate&&S.nbaLate.games&&S.nbaLate.games[p.id], lt=lk&&lk.locked?Date.parse(String(S.nbaLate.updated).replace(' ','T'))/1000:0, seen=Math.max(S.pickSeen[`${lg}|${p.id||''}|${p.away}|${p.home}|${p.date}`]||0,lt||0); if(!seen) return [];   // Jan 1 2027: the 5:47 PM lock already knows that news
  const out=[];
  for(const v of Object.values(I.players)){
    if(v.team!==g.home.abbr&&v.team!==g.away.abbr) continue;
    if(!/out|doubtful|injured reserve/i.test(v.status)) continue;
    if((lg==='nfl'||lg==='cfb')&&!['QB','RB','WR','TE'].includes(String(v.pos).toUpperCase())) continue;
    if(v.since<=seen) continue;
    out.push({ic:'⚠️',t:'Changed after the pick',d:`${v.name} (${v.team}${v.pos?' '+v.pos:''}) now ${v.status}`,cls:'stale',n:v.name});
  }
  return out.slice(0,3);
}
function upsetWatch(g,p){
  if(!p||!p.best||g.state!=='in') return null; const s=S.sum[g.id]; if(!s||!s.wp||!s.wp.length) return null;
  const h=s.wp[s.wp.length-1], sd=sideOf(p.pick,g); if(!sd) return null; const pw=sd==='home'?h:1-h;
  return pw<0.30?{ic:'\u{1F6A8}',t:'Upset watch',d:`★ ${p.pick} down to ${Math.round(pw*100)}% live`,cls:'upset'}:null;
}
/* ---------- weekly report card (History) ---------- */
function weekRows(all){
  const end=new Date(); end.setHours(0,0,0,0); const start=new Date(end.getTime()-7*864e5);
  const iso=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
  const a=iso(start), b=iso(new Date(end.getTime()-864e5));
  return {a,b,rows:all.filter(r=>r.date>=a&&r.date<=b)};
}
function reportCardHTML(all){
  const {a,b,rows}=weekRows(all); if(!rows.length) return '';
  const w=rows.filter(r=>r.res==='W').length, bs=starRows(rows), bw=bs.filter(r=>r.res==='W').length;
  const c=rows.filter(r=>r.clv!=null); let clv=c.length?c.reduce((s,r)=>s+r.clv,0)/c.length:null; if(clv!=null&&Math.abs(clv)<0.005) clv=0;
  const by={}; rows.forEach(r=>{ by[r.lg]=by[r.lg]||[0,0]; by[r.lg][r.res==='W'?0:1]++; });
  const key=r=>r.vegas!=null?r.vegas:r.win; const wins=rows.filter(r=>r.res==='W'), losses=rows.filter(r=>r.res==='L');
  const best=wins.length?wins.reduce((x,y)=>key(x)<=key(y)?x:y):null, worst=losses.length?losses.reduce((x,y)=>x.win>=y.win?x:y):null;
  S.rcData={a,b,w,l:rows.length-w,bw,bl:bs.length-bw,clv,by,best,worst,badges:badgesOf(rows),robbery:(funRows(rows).robs[0]||null)};
  const fd=d=>new Date(d+'T12:00:00').toLocaleDateString([], {month:'short',day:'numeric'});
  const op=S.histOpen&&S.histOpen.rcard?' open':'';
  return `<details class="panel hdeet" data-hs="rcard"${op}><summary><div><h3>Week in review</h3><p class="sub">${fd(a)} – ${fd(b)} · ${w}–${rows.length-w} straight up</p></div></summary><div class="dbody rc-card">
    <div><span class="big">${w}–${rows.length-w}</span> <span class="muted">${Math.round(100*w/rows.length)}% · ${rows.length} picks</span></div>
    ${bs.length?`<div>★ Good price <b>${bw}–${bs.length-bw}</b> ATS</div>`:''}${clv!=null?`<div>Closing-line value <b>${clv>=0?'+':''}${clv.toFixed(2)}</b></div>`:''}
    <div class="muted">${Object.entries(by).map(([k,v])=>`${esc(HLG[k]||k.toUpperCase())} ${v[0]}–${v[1]}`).join(' · ')}</div>
    ${best?`<div>Best call: <b>${esc(best.pick)}</b> ${Math.round(best.win)}%${best.vegas!=null?` (Vegas ${Math.round(best.vegas)}%)`:''} · ${esc(best.away)} @ ${esc(best.home)}</div>`:''}
    ${worst?`<div>Worst miss: <b>${esc(worst.pick)}</b> ${Math.round(worst.win)}% · ${esc(worst.away)} @ ${esc(worst.home)}</div>`:''}
    ${S.rcData.robbery?`<div>\u{1F977} Robbery of the week: <b>${esc(S.rcData.robbery.r.pick)}</b> ${esc(S.rcData.robbery.txt)} · ${esc(S.rcData.robbery.r.away)} @ ${esc(S.rcData.robbery.r.home)}</div>`:''}
    ${S.rcData.badges.length?`<div>\u{1F3C5} ${S.rcData.badges.map(b=>b.ic+' '+esc(b.t)).join(' · ')}</div>`:''}
    <p style="margin:6px 0 0"><button class="btn" type="button" data-rcimg="1">Save as image</button></p></div></details>`;
}
function reportCardPNG(){
  const d=S.rcData; if(!d) return; const c=document.createElement('canvas'); const W=1080,H=1080; c.width=W; c.height=H; const x=c.getContext('2d');
  const css=getComputedStyle(document.documentElement); const acc=(css.getPropertyValue('--accent')||'#b8730a').trim()||'#b8730a';
  x.fillStyle='#10161f'; x.fillRect(0,0,W,H); x.fillStyle=acc; x.fillRect(0,0,W,14);
  const fd=s=>new Date(s+'T12:00:00').toLocaleDateString([], {month:'short',day:'numeric'});
  const T=(t,y,sz,col,wt)=>{ x.fillStyle=col||'#e8edf3'; x.font=`${wt||600} ${sz}px system-ui,-apple-system,Segoe UI,sans-serif`; x.fillText(t,80,y,W-160); };   // maxWidth squeezes long lines instead of cutting them off
  T('MODEL GAME CENTER',110,34,acc,800); T('Week in review · '+fd(d.a)+' – '+fd(d.b),160,36,'#9fb0c3',500);
  T(`${d.w}–${d.l}`,330,150,'#ffffff',800); T(`${Math.round(100*d.w/(d.w+d.l))}% straight up`,390,40,'#9fb0c3',500);
  let y=490; if(d.bw+d.bl){ T(`★ Good price ${d.bw}–${d.bl}`,y,48); y+=70; }
  if(d.clv!=null){ T(`Closing-line value ${d.clv>=0?'+':''}${d.clv.toFixed(2)}`,y,40,'#cfd8e3',500); y+=64; }
  T(Object.entries(d.by).map(([k,v])=>`${HLG[k]||k.toUpperCase()} ${v[0]}–${v[1]}`).join('   '),y,34,'#9fb0c3',500); y+=80;
  if(d.best){ T(`Best call: ${d.best.pick} ${Math.round(d.best.win)}%  (${d.best.away} @ ${d.best.home})`,y,32,'#7ee2a8',600); y+=56; }
  if(d.worst){ T(`Worst miss: ${d.worst.pick} ${Math.round(d.worst.win)}%  (${d.worst.away} @ ${d.worst.home})`,y,32,'#f3a1a1',600); y+=56; }
  if(d.robbery){ T(`Robbery of the week: ${d.robbery.r.pick} ${d.robbery.txt}`,y,30,'#cfd8e3',500); y+=52; }
  if(d.badges&&d.badges.length){ T('Badges: '+d.badges.slice(0,3).map(b=>b.t).join(' · '),y,30,'#f5c96b',600); }
  T('Statistical model · not betting advice',H-70,26,'#6b7c90',500);
  const a=document.createElement('a'); a.download=`week-in-review-${d.b}.png`; a.href=c.toDataURL('image/png'); document.body.appendChild(a); a.click(); a.remove();
}
/* ---------- Season odds + Bracket tabs ---------- */
async function loadExtras(force){
  if(S.xLoaded&&!force) return; if(S.xLoaded&&Date.now()-S.xLoaded<10*60e3) return;
  const get=u=>fetch(u,{cache:'no-cache'}).then(r=>r.ok?r.json():null).catch(()=>null);
  const [sim,bk,cfp]=await Promise.all([get('data/season_sim.json'),get('data/cbb_bracket.json'),get('data/cfp_bracket.json')]); if(cfp) S.cfp=cfp;
  if(sim) S.sim=sim; if(bk) S.bk=bk; S.xLoaded=Date.now();
  if(sim&&sim.updated){ try{ S.simUpd=new Date(sim.updated).toLocaleString([], {month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}); }catch(e){} }
}
const odP=v=>`<span class="od-p ${v>=60?'hi':v>=20?'mid':''}">${v>=99.95?'>99.9':v<0.05&&v>0?'<0.1':(+v).toFixed(v>=10||v===0?0:1)}%</span>`;
/* NFL playoff path (Dec 27 2026): odds to reach each round and win the Super Bowl, with the change since this week's games began (season_sim.py) */
const odSeg=()=>`<div class="hchips" style="margin-bottom:8px">${[['path','Playoff path'],['what','What if'],['div','By division']].map(([k,n])=>`<button class="fchip" type="button" data-odv="${k}" aria-pressed="${(['div','what'].includes(S.odV)?S.odV:'path')===k}">${n}</button>`).join('')}</div>`;
function nflPathHTML(d,X){ const conf=['AFC','NFC'].includes(S.odC)?S.odC:'all', C=[['playoff','Playoffs'],['divRd','Div. round'],['confGm','Conf. final'],['sb','Super Bowl'],['title','Win it all']];
  const T=d.teams.filter(t=>conf==='all'||t.div.startsWith(conf)).sort((a,b)=>b.title-a.title||b.sb-a.sb||b.playoff-a.playoff||b.wins-a.wins), live=T.filter(t=>t.playoff>=.05), out=T.filter(t=>t.playoff<.05);
  const P=v=>v>=99.95?'100%':v<.05?'0%':v<1?'<1%':v>99?'>99%':Math.round(v)+'%', cell=(t,k)=>{ const c=(t.chg||{})[k]; return `<td><span class="pp-c" style="--p:${Math.round(t[k])}%"><b>${P(t[k])}</b>${c!=null&&Math.abs(c)>=1?`<small class="${c>0?'good':'bad'}">${c>0?'▲':'▼'}${Math.abs(c).toFixed(0)}</small>`:''}</span></td>`; };
  const wk=d.chgWeek, wn=wk>18?({19:'the wild card round',20:'the divisional round',21:'the conference finals',22:'the Super Bowl'})[wk]||'this round':'Week '+wk;
  return `<div class="hchips" style="margin-bottom:8px">${[['all','All'],['AFC','AFC'],['NFC','NFC']].map(([k,n])=>`<button class="fchip" type="button" data-odc="${k}" aria-pressed="${k===conf}">${n}</button>`).join('')}</div>
    <p class="sub">${(d.runs||X.runs).toLocaleString()} simulated seasons and playoffs${wk?`. Arrows: points gained or lost since ${wn} began`:''}</p>
    <table class="btable ppath"><thead><tr><th>Team</th>${C.map(c=>`<th>${c[1]}</th>`).join('')}</tr></thead><tbody>${live.map(t=>`<tr><td><button class="pr-t" type="button" data-team="nfl|${PR_NFL[t.team]||''}|${({LA:'LAR',WAS:'WSH'})[t.team]||t.team}|${esc(NFLN[t.team]||t.team)}"><img src="${nflLogo(t.team)}" alt="" loading="lazy" onerror="this.style.visibility='hidden'"><b><span class="pp-l">${esc(NFLN[t.team]||t.team)}</span><span class="pp-s">${({LA:'LAR',WAS:'WSH'})[t.team]||t.team}</span></b></button></td>${C.map(c=>cell(t,c[0])).join('')}</tr>`).join('')}</tbody></table>
    ${out.length?`<p class="lc-note"><b>Out:</b> ${out.map(t=>esc(NFLN[t.team]||t.team)).join(', ')}</p>`:''}
    <p class="lc-note">Better seeds host, the bracket reseeds after each round, and the Super Bowl is at a neutral site. The #1 seeds skip the wild card round, so they count as reaching the divisional round. ${esc(d.note)}</p>`; }
document.addEventListener('click',e=>{ const t=e.target.closest('[data-odv],[data-odc]'); if(!t) return; if(t.dataset.odv) S.odV=t.dataset.odv; else S.odC=t.dataset.odc; renderOdds(); });
/* Dec 27 2026: NFL what-if simulator. Loads whatif.js the first time it opens, like Player props. */
let WF_JS=null;
function wfLoad(){
  if(window.__GC_WF) return Promise.resolve();
  if(!WF_JS) WF_JS=new Promise((res,rej)=>{
    window.__GC=Object.assign(window.__GC||{},{S,store,esc,getJSON,API,NFLN,nflLogo});
    const s=document.createElement('script'); s.src='whatif.js?v='+encodeURIComponent(BUILD);
    s.onload=()=>window.__GC_WF?res():rej(new Error('whatif.js loaded without the page'));
    s.onerror=()=>rej(new Error('whatif.js could not load')); document.head.appendChild(s);
  }).catch(e=>{ WF_JS=null; throw e; });
  return WF_JS;
}
function whatIfHTML(){
  if(window.__GC_WF){ setTimeout(()=>window.__GC_WF.load(),0); return window.__GC_WF.html(); }
  wfLoad().then(()=>{ if(S.league==='odds'&&S.odV==='what') renderOdds(); }).catch(()=>{ const b=$('wfBox'); if(b) b.innerHTML='<p class="muted">The simulator couldn’t load. Check the signal and tap ↻.</p>'; });
  return '<div id="wfBox"><p class="muted">Loading the simulator…</p></div>';
}
function renderOdds(){
  const box=$('hist'), X=S.sim; S.odLg=S.odLg||'nfl';
  if(!X){ box.innerHTML='<div class="panel"><p class="muted" style="margin:0">Season odds appear after the nightly "Season Sim & Ratings" run.</p></div>'; return; }
  const lgs=['nfl','nba','cbb'].filter(k=>X[k]); if(!lgs.includes(S.odLg)) S.odLg=lgs[0];
  const chips=`<div class="hchips" style="margin-bottom:8px">${lgs.map(k=>`<button class="fchip" type="button" data-odlg="${k}" aria-pressed="${k===S.odLg}">${XLG[k]}</button>`).join('')}</div>`;
  let body='';
  if(S.odLg==='nfl'&&X.nfl.teams[0].title!=null&&S.odV==='what') body=odSeg()+whatIfHTML();
  else if(S.odLg==='nfl'&&X.nfl.teams[0].title!=null&&S.odV!=='div') body=odSeg()+nflPathHTML(X.nfl,X);
  else if(S.odLg==='nfl'){ const d=X.nfl; const divs=[...new Set(d.teams.map(t=>t.div))].sort();
    body=(d.teams[0].title!=null?odSeg():'')+`<p class="sub">${d.season} · ${d.gamesLeft} games left · ${(d.runs||X.runs).toLocaleString()} simulations</p>`+divs.map(v=>`<h4 class="od-h">${esc(v)}</h4><table class="od-tbl"><thead><tr><th>Team</th><th>W now</th><th>Proj W</th><th>Division</th><th>Playoffs</th><th>#1 seed</th></tr></thead><tbody>${d.teams.filter(t=>t.div===v).sort((a,b)=>b.wins-a.wins).map(t=>`<tr><td><b>${esc(t.team)}</b></td><td>${t.w}</td><td>${t.wins}</td><td>${odP(t.divWin)}</td><td>${odP(t.playoff)}</td><td>${odP(t.seed1)}</td></tr>`).join('')}</tbody></table>`).join('')+`<p class="lc-note">${esc(d.note)}</p>`; }
  else if(S.odLg==='nba'){ const d=X.nba;
    body=`<p class="sub">${esc(d.season)} · ${d.gamesLeft} games left · ${X.runs.toLocaleString()} simulations</p>`+['East','West'].map(c=>`<h4 class="od-h">${c}</h4><table class="od-tbl"><thead><tr><th>Team</th><th>W-L</th><th>Proj W</th><th>Top 6</th><th>Play-in</th><th>#1 seed</th></tr></thead><tbody>${d.teams.filter(t=>t.conf===c).sort((a,b)=>b.wins-a.wins).map(t=>`<tr><td><b>${esc(t.team)}</b></td><td>${t.w}-${t.l}</td><td>${t.wins}</td><td>${odP(t.top6)}</td><td>${odP(t.playin)}</td><td>${odP(t.seed1)}</td></tr>`).join('')}</tbody></table>`).join('')+`<p class="lc-note">${esc(d.note)}</p>`; }
  else { const d=X.cbb; const confs=d.conferences.map(c=>c.conf); S.odConf=confs.includes(S.odConf)?S.odConf:confs[0];
    const c=d.conferences.find(x=>x.conf===S.odConf);
    body=`<p class="sub">${esc(d.season)} · conference regular-season title</p><p style="margin:6px 0"><select id="odConf">${confs.map(x=>`<option${x===S.odConf?' selected':''}>${esc(x)}</option>`).join('')}</select></p>
      <table class="od-tbl"><thead><tr><th>Team</th><th>Conf W-L</th><th>Proj conf W</th><th>Title (incl. tie)</th><th>Outright</th></tr></thead><tbody>${c.teams.map(t=>`<tr><td><b>${esc(t.team)}</b></td><td>${t.cw}-${t.cl}</td><td>${t.projW} of ${t.confGames}</td><td>${odP(t.title)}</td><td>${odP(t.outright)}</td></tr>`).join('')}</tbody></table><p class="lc-note">${esc(d.note)}</p>`; }
  box.innerHTML=`<div class="panel"><h3 style="margin:0 0 6px">Season odds</h3>${chips}${body}<p class="lc-note">Statistical simulation from your model ratings, not betting advice. College football: the regular season is over, so no sim this year.</p></div>`;
}
function myBk(){ try{ return JSON.parse(store.get('bkMine')||'{}')||{}; }catch(e){ return {}; } }
/* Dec 27 2026 (the owner): the bracket that was on Home is this page now, one button per sport (hmBracket), in the same newspaper type.
   College football adds the CFP picks and advance odds under it; college basketball your own picks and each region's odds. */
function renderBracket(){
  const box=$('hist'), r=$('hbrail'), x=r?r.scrollLeft:0, lg=S.hb.lg;
  box.innerHTML=`<div class="nxh bkp">${hmBracket()}${lg==='cfb'?bkCFP():lg==='cbb'?bkCBB():''}</div>`;
  const q=$('hbrail'); if(q&&x) q.scrollLeft=x;
}
const bkSec=(t,h)=>`<section class="nx-card" aria-label="${t}"><div class="nx-sh"><h2>${t}</h2></div>${h}</section>`;
function bkCBB(){
  const B=S.bk; if(!B||!B.teams) return ''; const T={}; B.teams.forEach(t=>T[t.id]=t); const mine=myBk(), reg=B.regions.includes(S.hb.reg)?S.hb.reg:S.hb.reg==='Final Four'?'':B.regions[0];
  const L=reg?B.teams.filter(t=>t.region===reg).sort((a,b)=>b.f4-a.f4):[...B.teams].sort((a,b)=>b.champ-a.champ).slice(0,32);
  const rows=L.map(t=>`<tr><td><button class="linkbtn" type="button" data-bkpick="${esc(t.id)}"><b>${t.seed}</b> ${esc(t.team)}</button>${reg?'':` <span class="muted">${esc(t.region)}</span>`}${mine.champ===t.id?' <b class="bk-y">Champion</b>':mine['f4_'+t.region]===t.id?' <b class="bk-y">Final Four</b>':''}</td><td>${odP(t.s16)}</td><td>${odP(t.e8)}</td><td>${odP(t.f4)}</td><td>${odP(t.champ)}</td></tr>`).join('');
  const f4=B.regions.map(r=>mine['f4_'+r]).filter(Boolean).map(id=>T[id]).filter(Boolean), all=f4.length===4?f4.reduce((p,t)=>p*t.f4/100,1):null, ch=mine.champ&&T[mine.champ];
  return bkSec(reg?`${esc(reg)} odds`:'Title odds',`<p class="hx-note">Tap a team for your Final Four, tap it again for your champion.</p><table class="od-tbl"><thead><tr><th>Team</th><th>Sweet 16</th><th>Elite 8</th><th>Final 4</th><th>Title</th></tr></thead><tbody>${rows}</tbody></table>`)
    +bkSec('Your bracket',`${f4.length?`<p>Final Four: ${f4.map(t=>`<b>${esc(t.team)}</b> (${t.f4}%)`).join(', ')}</p>`:'<p class="nx-mu">No Final Four picks yet.</p>'}${all!=null?`<p>Chance all four make it: <b>${(100*all).toFixed(2)}%</b></p>`:''}${ch?`<p>Champion: <b>${esc(ch.team)}</b>, model gives ${ch.champ}%</p>`:''}${f4.length?'<button class="nx-btn" type="button" data-bkclear="1">Clear my picks</button>':''}<p class="hx-note">${B.projected?'Your model’s projected field. The real bracket replaces it in March. ':''}Statistical estimate, not betting advice.</p>`);
}
function bkCFP(){
  const C=S.cfp; if(!C||!C.teams) return ''; const mine=cfpMine(), me=C.teams.find(t=>t.id===mine);
  return `<section class="nx-card" aria-label="CFP picks">${cfpPicksHTML()}</section>`+bkSec('Advance odds',`<p class="hx-note">Seeds 1–4 have byes. Tap a team to make it your champion.</p><table class="od-tbl"><thead><tr><th>Team</th><th>QF</th><th>Semis</th><th>Final</th><th>Title</th></tr></thead><tbody>${C.teams.map(t=>`<tr><td><button class="linkbtn" type="button" data-cfp="${esc(t.id)}"><b>${t.seed}</b> ${esc(t.team)}</button> <span class="muted">${esc(t.rec||'')}</span>${mine===t.id?' <b class="bk-y">Champion</b>':''}</td><td>${t.bye?'bye':odP(t.qf)}</td><td>${odP(t.sf)}</td><td>${odP(t.final)}</td><td>${odP(t.champ)}</td></tr>`).join('')}</tbody></table>${me?`<p>Your champion: <b>${esc(me.team)}</b>, model gives ${me.champ}%.</p><button class="nx-btn" type="button" data-cfp="">Clear my pick</button>`:''}<p class="hx-note">${esc(C.note)}</p>`);
}
document.addEventListener('click',e=>{
  const t=e.target.closest('[data-odlg],[data-bkpick],[data-bkclear],[data-rcimg]'); if(!t) return;
  if(t.dataset.rcimg){ reportCardPNG(); return; }
  if(t.dataset.odlg){ S.odLg=t.dataset.odlg; renderOdds(); return; }
  if(t.dataset.bkclear){ store.set('bkMine','{}'); renderBracket(); return; }
  if(t.dataset.bkpick&&S.bk){ const tm=S.bk.teams.find(x=>x.id===t.dataset.bkpick); if(!tm) return; const m=myBk();
    const k='f4_'+tm.region;
    if(m[k]===tm.id){ if(m.champ===tm.id) delete m.champ; else m.champ=tm.id; } else m[k]=tm.id;   // 1st tap = Final Four pick, 2nd tap = champion, 3rd tap clears champion
    store.set('bkMine',JSON.stringify(m)); renderBracket(); }
});
document.addEventListener('change',e=>{ if(e.target&&e.target.id==='odConf'){ S.odConf=e.target.value; renderOdds(); } });

/* ---------- 🎲 Game sim: 10,000 runs of one game in the browser ---------- */
// Margin ~ Normal(model margin + your adjustment, league spread SD); total ~ Normal(model total, league total SD).
// Scores = (total ± margin)/2 rounded; regulation ties go to overtime, won by the better-projected side 50/50 + its edge.
function gsRng(seed){ let a=seed>>>0; return ()=>{ a|=0; a=a+0x6D2B79F5|0; let t=Math.imul(a^a>>>15,1|a); t=t+Math.imul(t^t>>>7,61|t)^t; return ((t^t>>>14)>>>0)/4294967296; }; }
function gsRun(G,adj,seed){
  const p=G.p, g=lcFakeG(p), sd=LC_SD[G.lg]||LC_SD.nfl, N=10000, rnd=gsRng(seed);
  const M0=modelMargin(g,p); if(M0==null) return null;
  const M=M0+(+adj||0), T=p.fTotal!=null?+p.fTotal:(Array.isArray(p.proj)?(+p.proj[0])+(+p.proj[1]):null); if(T==null||isNaN(T)) return null;
  const nrm=()=>{ let u=0,v=0; while(!u) u=rnd(); while(!v) v=rnd(); return Math.sqrt(-2*Math.log(u))*Math.cos(2*Math.PI*v); };
  const mk=parseLine(p.line,g), mt=p.total!=null&&p.total!==''?+p.total:null;
  const R={N,M,T,hw:0,ot:0,margins:new Int16Array(N),scores:new Map(),cover:0,push:0,over:0,opush:0,big:{h10:0,a10:0,h20:0,a20:0},totals:[]};
  const otEdge=0.5+Math.max(-0.15,Math.min(0.15,M/40));   // overtime: slight edge to the projected winner
  for(let i=0;i<N;i++){
    const m=M+sd.m*nrm(), t=Math.max(2,T+sd.t*nrm());
    let h=Math.round((t+m)/2), a=Math.round((t-m)/2); if(h<0) h=0; if(a<0) a=0;
    if(h===a){ R.ot++; const ex=G.lg==='nfl'||G.lg==='cfb'?3:G.lg==='mlb'?1:5+Math.round(rnd()*6); if(rnd()<otEdge){ h+=ex; } else { a+=ex; } }
    const d=h-a; R.margins[i]=d; if(d>0) R.hw++;
    if(d>=10) R.big.h10++; if(d<=-10) R.big.a10++; if(d>=20) R.big.h20++; if(d<=-20) R.big.a20++;
    const k=a+'-'+h; R.scores.set(k,(R.scores.get(k)||0)+1);
    if(mk!=null){ const e=d-mk; if(e>0) R.cover++; else if(e===0) R.push++; }
    if(mt!=null){ const s=h+a; if(s>mt) R.over++; else if(s===mt) R.opush++; }
    R.totals.push(h+a);
  }
  R.mk=mk; R.mt=mt; R.totals.sort((x,y)=>x-y); return R;
}
function gsHist(R,G){
  const p=G.p, lo=-40, hi=40, bw=G.lg==='mlb'?1:G.lg==='nfl'||G.lg==='cfb'?3:4, bins=[];
  for(let x=lo;x<hi;x+=bw) bins.push({x,n:0});
  for(const d of R.margins){ const c=Math.max(lo,Math.min(hi-1,d)); bins[Math.floor((c-lo)/bw)].n++; }
  const mx=Math.max(...bins.map(b=>b.n)), W=320, H=150, pb=1, bwpx=W/bins.length;
  const X=v=>(v-lo)/(hi-lo)*W;
  return `<svg class="gs-hist" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Simulated final margins">${bins.map((b,i)=>{const h=(H-pb-6)*b.n/mx; return `<rect class="${b.x+bw/2>0?'h':'a'}" x="${(i*bwpx+0.5).toFixed(1)}" y="${(H-pb-h).toFixed(1)}" width="${(bwpx-1).toFixed(1)}" height="${h.toFixed(1)}"/>`;}).join('')}
    <line x1="${X(0)}" x2="${X(0)}" y1="0" y2="${H-pb}"/>${R.mk!=null&&R.mk>lo&&R.mk<hi?`<line x1="${X(R.mk)}" x2="${X(R.mk)}" y1="0" y2="${H-pb}" class="mk" stroke-dasharray="5 3"/>`:''}
</svg><div class="ch-x"><span>${esc(p.away)} by ${-lo}+</span><span>tie</span><span>${esc(p.home)} by ${hi}+</span></div>`;
}

/* ================= round 3 (Dec 2026): live projection, race, CFP, team pages, matchup, app install ================= */
const REG={nfl:{per:4,min:15},cfb:{per:4,min:15},nba:{per:4,min:12},cbb:{per:2,min:20}};
function liveProjHTML(g,p){
  if(!p||g.state!=='in'||!Array.isArray(p.proj)) return '';
  const lg=S.league, R=REG[lg]; let f=null;
  const cm=/(\d+):(\d+)/.exec(g.clock||''), left=cm?(+cm[1])+(+cm[2])/60:null;
  if(lg==='mlb'){ const inn=g.period||1; f=Math.max(0,(9-inn+0.5)/9); }
  else if(R&&g.period){ const tot=R.per*R.min; if(g.period<=R.per) f=((R.per-g.period)*R.min+(left!=null?left:R.min/2))/tot; else f=(left!=null?left:2)/tot; }
  if(f==null) return '';
  const hs=+g.home.score||0, as=+g.away.score||0, pa=+p.proj[0], ph=+p.proj[1]; if(isNaN(pa)||isNaN(ph)) return '';
  const H=hs+ph*f, A=as+pa*f, sd=(LC_SD[lg]||LC_SD.nfl).m*Math.sqrt(Math.max(f,0.01));
  const hp=normCdf((H-A)/sd);
  return `<div class="lpj">\u{1F52E} Model live projection: <b>${esc(g.away.abbr)} ${Math.round(A)} – ${esc(g.home.abbr)} ${Math.round(H)}</b> <span class="muted">· ${esc(hp>=0.5?g.home.abbr:g.away.abbr)} ${Math.round(100*Math.max(hp,1-hp))}% · pregame pace for the time left</span></div>`;
}
/* ---------- Model vs Vegas season race (History) ---------- */
function raceHTML(all){
  const rows=all.filter(r=>r.vegas!=null&&!isNaN(r.vegas)&&r.vegas!==50&&(r.res==='W'||r.res==='L')).sort((a,b)=>a.date.localeCompare(b.date)); if(rows.length<10) return '';
  const lgs=[...new Set(rows.map(r=>r.lg))]; const cols=['#F5B544','#5CC8FF','#3DDC97','#C4B5FD','#FF8A8A','#F9A8D4','#E8EDF5'];
  const series={}, tab=[];
  for(const lg of lgs){ let d=0; const pts=[]; const rs=rows.filter(r=>r.lg===lg); let mw=0, vw=0;
    for(const r of rs){ const mOk=r.res==='W', vOk=r.vegas>50?mOk:!mOk; mw+=mOk; vw+=vOk; d+=(mOk?1:0)-(vOk?1:0); pts.push([r.date,d]); }
    series[lg]=pts; tab.push({lg,n:rs.length,m:mw,v:vw,d}); }
  const dates=[...new Set(rows.map(r=>r.date))].sort(), W=320,H=150,pl=0,pb=0; const di=Object.fromEntries(dates.map((x,i)=>[x,i]));
  const allv=Object.values(series).flatMap(p=>p.map(x=>x[1])).concat([0]); const lo=Math.min(...allv), hi=Math.max(...allv,lo+1);
  const X=i=>pl+i/Math.max(1,dates.length-1)*(W-pl-4), Y=v=>4+(hi-v)/(hi-lo)*(H-pb-8);
  const lines=lgs.map((lg,k)=>{ const last={}; series[lg].forEach(([d,v])=>last[d]=v); const pts=Object.entries(last).map(([d,v])=>`${X(di[d]).toFixed(1)},${Y(v).toFixed(1)}`).join(' ');
    return `<polyline fill="none" stroke="${cols[k%cols.length]}" stroke-width="2" points="${pts}"/>`; }).join('');
  const op=S.histOpen&&S.histOpen.race?' open':'';
  return `<details class="panel hdeet" data-hs="race"${op}><summary><div><h3>Model vs Vegas race</h3><p class="sub">Running score of games where they disagreed. Above zero = the model is ahead.</p></div></summary><div class="dbody">
    <div class="ch-ax"><div class="ch-y">${chLab(0,Y(hi)/H*100,(hi>0?'+':'')+hi)}${Y(0)-Y(hi)>16&&Y(lo)-Y(0)>16?chLab(0,Y(0)/H*100,'0'):''}${chLab(0,Y(lo)/H*100,lo)}</div><div class="ch-p rc"><svg class="rc-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Model lead over the Vegas favorite by sport"><line class="z" x1="0" x2="${W}" y1="${Y(0)}" y2="${Y(0)}"/>${lines}</svg></div></div>
    <div class="lp-leg">${lgs.map((lg,k)=>`<span><i style="background:${cols[k%cols.length]}"></i>${esc(HLG[lg]||lg.toUpperCase())}</span>`).join('')}</div>
    <table class="od-tbl" style="margin-top:8px"><thead><tr><th>Sport</th><th>Games</th><th>Model</th><th>Vegas fav</th><th>Lead</th></tr></thead><tbody>${tab.map(t=>`<tr><td>${esc(HLG[t.lg]||t.lg.toUpperCase())}</td><td>${t.n}</td><td>${(100*t.m/t.n).toFixed(1)}%</td><td>${(100*t.v/t.n).toFixed(1)}%</td><td><b class="${t.d>0?'good':t.d<0?'bad':''}">${t.d>0?'Model +':t.d<0?'Vegas +':'Even '}${Math.abs(t.d)||''}</b></td></tr>`).join('')}</tbody></table></div></details>`;
}
/* ---------- College Football Playoff view (Bracket tab) ---------- */
function cfpMine(){ try{ return store.get('cfpMine')||''; }catch(e){ return ''; } }
/* Dec 18 2026 (the owner: "update the dashboard with CFP picks"): round-by-round CFP picks.
   First round = the picks sheet (line, market-blended win %, ★, flags). Later rounds = model ratings at a neutral site.
   ESPN's postseason scoreboard supplies kickoff, live/final scores and real winners; later rounds use whoever actually won. */
const CFP_SD=15.25, CFP_HFA=3.5, CFP_FR=[[8,9],[5,12],[6,11],[7,10]];
async function loadCfpEv(force){
  if(S.cfpEvBusy) return; if(S.cfpEvAt&&!force&&Date.now()-S.cfpEvAt<90e3) return; S.cfpEvBusy=true;
  try{ const d=await getJSON(API+'football/college-football/scoreboard?seasontype=3&week=1&groups=80&limit=300',15000);
    S.cfpEv=(d.events||[]).map(e=>{ const c=(e.competitions||[])[0]||{}, hd=(((c.notes||[])[0])||{}).headline||'';
      if(!/college football playoff/i.test(hd)) return null;
      const st=(c.status||e.status||{}).type||{}, tm={};
      (c.competitors||[]).forEach(x=>{ const id=String((x.team||{}).id||''); if(id&&id[0]!=='-') tm[id]={score:x.score!=null?(typeof x.score==='object'?x.score.displayValue:x.score):'',win:!!x.winner,ha:x.homeAway}; });
      return {date:new Date(e.date),head:hd,state:st.state||'pre',done:!!st.completed,detail:st.shortDetail||'',tm,odds:(((c.odds||[])[0])||{}).details||'',tv:((((c.broadcasts||[])[0])||{}).names||[])[0]||''};
    }).filter(Boolean);
  }catch(e){ S.cfpEvErr=e.message; }
  S.cfpEvAt=Date.now(); S.cfpEvBusy=false;
  if(S.league==='bracket'&&S.hb.lg==='cfb') renderBracket(); else if(S.league==='cfb'){ const el=document.getElementById('cfpStrip'); if(el) el.outerHTML=cfpStrip(); }
}
function cfpModel(){
  const C=S.cfp; if(!C||!C.teams||C.teams.length!==12) return null;
  const bySeed={}, byId={}; C.teams.forEach(t=>{ bySeed[t.seed]=t; byId[String(t.id)]=t; });
  const ev=S.cfpEv||[], P=(picksBlock('cfb')||{}).games||[];
  const evFor=(a,b)=>ev.find(e=>e.tm[a]&&e.tm[b])||null;
  const pw=(a,b,home)=>{ const ra=+byId[a].rating||0, rb=+byId[b].rating||0, mu=ra-rb+(home?CFP_HFA:0); return {mu,p:0.5*(1+erfJS(mu/CFP_SD/Math.SQRT2))}; };
  const pickFor=(a,b)=>P.find(p=>{ const h=nrm(p.home), w=nrm(p.away), A=nrm(byId[a].team), B=nrm(byId[b].team); return (h===A&&w===B)||(h===B&&w===A); })||null;
  // a "side" = probability distribution over team ids
  const game=(round,dA,dB,homeA)=>{
    const top=d=>Object.entries(d).sort((x,y)=>y[1]-x[1])[0][0];
    const a=top(dA), b=top(dB), E=evFor(a,b); let win=null;
    if(E&&E.done){ win=Object.keys(E.tm).find(k=>E.tm[k].win)||null; }
    const out={};   // winner distribution
    if(win){ out[win]=1; }
    else for(const [x,px] of Object.entries(dA)) for(const [y,py] of Object.entries(dB)){ const q=pw(x,y,homeA).p; out[x]=(out[x]||0)+px*py*q; out[y]=(out[y]||0)+px*py*(1-q); }
    const m=pw(a,b,homeA), sh=round==='First round'?pickFor(a,b):null;
    const pick=sh?(nrm(sh.pick)===nrm(byId[a].team)?a:b):(m.p>=0.5?a:b);
    const pA=sh&&sh.win!=null?(pick===a?+sh.win:100-sh.win)/100:m.p;
    return {round,a,b,pa:dA[a],pb:dB[b],sureA:dA[a]>0.999,sureB:dB[b]>0.999,pA,mu:m.mu,pick,sh,E,win,out,homeA};
  };
  const one=id=>({[id]:1});
  const fr=CFP_FR.map(([h,l])=>game('First round',one(String(bySeed[h].id)),one(String(bySeed[l].id)),true));
  const qf=[1,4,3,2].map((s,i)=>game('Quarterfinal',one(String(bySeed[s].id)),fr[i].out,false));   // fr order 8/9,5/12,6/11,7/10 -> seeds 1,4,3,2
  const sf=[game('Semifinal',qf[0].out,qf[1].out,false),game('Semifinal',qf[3].out,qf[2].out,false)];
  const fin=game('Title game',sf[0].out,sf[1].out,false);
  const rounds=[['First round',fr],['Quarterfinals',qf],['Semifinals',sf],['Title game',[fin]]];
  let w=0,l=0; rounds.forEach(([,gs])=>gs.forEach(g=>{ if(g.win){ if(g.win===g.pick) w++; else l++; } }));
  return {byId,rounds,champ:fin.out,rec:[w,l]};
}
function erfJS(x){ const t=1/(1+0.3275911*Math.abs(x)), y=1-(((((1.061405429*t-1.453152027)*t)+1.421413741)*t-0.284496736)*t+0.254829592)*t*Math.exp(-x*x); return x>=0?y:-y; }
function cfpGameHTML(g,byId){
  const T=id=>byId[id], E=g.E, live=E&&E.state==='in', fin=g.win!=null;
  const when=E?(fin?'Final':live?esc(E.detail):`${nxDay(E.date)} ${nxTime(E.date)}${E.tv?' · '+esc(E.tv):''}`):'';
  const row=(id,p,sure,side)=>{ const t=T(id), sc=E&&E.tm[id]?E.tm[id].score:'', me=g.pick===id, won=fin&&g.win===id;
    const pct=side==='a'?g.pA:1-g.pA;
    return `<div class="cfp-t${me?' cfp-pk':''}${fin&&!won?' cfp-lost':''}"><b class="cfp-s">${t.seed}</b><span class="cfp-n">${esc(t.team)}${sure?'':` <em>proj · ${Math.round(p*100)}%</em>`}</span>`
      +`${me?'<span class="cfp-tag">PICK</span>':''}<span class="cfp-p">${fin||live?`<b>${esc(sc)}</b>`:Math.round(pct*100)+'%'}</span></div>`; };
  const sh=g.sh, P=T(g.pick);
  let foot=sh?`${sh.best?'★ ':''}Pick <b>${esc(P.abbr||P.team)}</b>${sh.line?` · line ${esc(sh.line)}`:''} · model by ${Math.abs(+sh.margin||g.mu).toFixed(1)}${sh.agrees===false?' · disagrees with Vegas':''}`
    :`Pick <b>${esc(P.abbr||P.team)}</b> · model by ${Math.abs(g.mu).toFixed(1)}${g.homeA?'':' (neutral)'}${E&&E.odds?` · line ${esc(E.odds)}`:''}`;
  if(fin) foot+=g.win===g.pick?' · <span class="cfp-ok">✓ hit</span>':' · <span class="cfp-no">✗ miss</span>';
  const flag=sh&&sh.why&&/QB FLAG:([^.]*\.[^.]*\.)/.exec(sh.why);
  return `<div class="cfp-m">${when?`<div class="cfp-hd">${when}</div>`:''}${row(g.a,g.pa,g.sureA,'a')}${row(g.b,g.pb,g.sureB,'b')}<div class="cfp-ft">${foot}</div>${flag?`<div class="cfp-flag">⚠ ${esc(flag[1].trim())}</div>`:''}</div>`;
}
function cfpPicksHTML(){
  if(!S.cfpEvAt) loadCfpEv();
  const M=cfpModel(); if(!M) return '';
  const [w,l]=M.rec, ch=Object.entries(M.champ).sort((x,y)=>y[1]-x[1]).slice(0,3);
  return `<div class="cfp-picks"><div class="cfp-top"><h4 style="margin:0">CFP picks</h4>${w+l?`<span class="cfp-rec">${w}–${l}</span>`:''}</div>
    <p class="sub" style="margin:2px 0 8px">First round = this week's picks sheet (line + market-checked win %). Later rounds = your ratings, neutral site; "proj" teams aren't decided yet. Updates as games finish.</p>
    ${M.rounds.map(([lab,gs])=>`<h4 class="od-h">${lab}</h4><div class="cfp-grid">${gs.map(g=>cfpGameHTML(g,M.byId)).join('')}</div>`).join('')}
    <div class="lc-card" style="margin-top:10px"><h4>Title chances now</h4>${ch.map(([id,p])=>`<div class="lc-row"><span><b>${M.byId[id].seed}</b> ${esc(M.byId[id].team)}</span><b>${(p*100).toFixed(p>=0.1?0:1)}%</b></div>`).join('')}</div></div>`;
}
function cfpStrip(){
  if(NOODDS||S.league!=='cfb') return '';
  if(!S.cfp){ loadExtras().then(()=>{ const el=document.getElementById('cfpStrip'); if(el) el.outerHTML=cfpStrip(); }); return '<div id="cfpStrip"></div>'; }
  if(!S.cfpEvAt) loadCfpEv();
  const M=cfpModel(); if(!M) return '<div id="cfpStrip"></div>';
  const live=M.rounds.flatMap(([,gs])=>gs).filter(g=>!g.win&&g.sureA&&g.sureB).slice(0,4);
  if(!live.length) return '<div id="cfpStrip"></div>';
  const [w,l]=M.rec;
  return `<button id="cfpStrip" class="cfp-strip" type="button" data-cfpgo="1"><span class="cfp-st">\u{1F3C6} CFP picks${w+l?` · ${w}–${l}`:''}</span>${live.map(g=>{ const t=M.byId[g.pick], p=g.pick===g.a?g.pA:1-g.pA; return `<span class="cfp-chip">${g.sh&&g.sh.best?'★':''}${esc(t.abbr||t.team)} ${Math.round(p*100)}%</span>`; }).join('')}<span class="cfp-go">Bracket ›</span></button>`;
}
document.addEventListener('click',e=>{ const t=e.target.closest('[data-cfpgo]'); if(!t) return;
  S.hb.lg='cfb'; S.league='bracket'; S.token++; clearTimeout(S.timer); render(); openView(); window.scrollTo(0,0); });
/* ---------- College baseball ratings (Dec 24 2026, scripts/cbase_daily.py) ---------- */
function cbaseRanks(){ if(!S.cbaseAt||Date.now()-S.cbaseAt>30*60e3){ S.cbaseAt=Date.now(); fetch('data/cbase/ranks.json',{cache:'no-cache'}).then(r=>r.ok?r.json():null).then(j=>{ if(j&&j.teams){ S.cbaseR=j; if(S.league==='cbase') render(); else if(S.league==='team') renderTeam(); } }).catch(()=>{}); } return S.cbaseR||null; }
function cbaseTop(){
  const R=cbaseRanks(); if(!R) return '';
  const t=Object.entries(R.teams).sort((a,b)=>a[1].rank-b[1].rank).slice(0,25);
  return `<section class="panel"><h3 style="margin:0 0 4px">⚾ Model power rankings</h3><p class="sub" style="margin:0 0 8px">${R.pre?`Preseason: last year’s final ratings. ${esc(R.pre)}`:'Updated every morning.'} Rating = runs better than an average team.</p>
    <div class="tbl"><table class="btable cb-top"><thead><tr><th>#</th><th>Team</th><th>Rating</th><th>${R.pre?'Last year':'Record'}</th></tr></thead><tbody>${t.map(([id,v])=>`<tr><td>${v.rank}</td><td><button class="linkbtn" type="button" data-team="cbase|${esc(id)}|${esc(v.abbr)}|${esc(v.team)}">${esc(v.team)}</button></td><td>${v.rating>0?'+':''}${v.rating.toFixed(1)}</td><td>${esc(v.rec)}</td></tr>`).join('')}</tbody></table></div></section>`;
}
/* ---------- Power ratings (Dec 27 2026, idea from ScapeGOAT's ratings page) ----------
   Every team's rating from your own models (data/<league>_ranks.json) with the change over a week from data/ratings_hist.json. */
const PR_NFL={ARI:22,ATL:1,BAL:33,BUF:2,CAR:29,CHI:3,CIN:4,CLE:5,DAL:6,DEN:7,DET:8,GB:9,HOU:34,IND:11,JAX:30,KC:12,LA:14,LAC:24,LV:13,MIA:15,MIN:16,NE:17,NO:18,NYG:19,NYJ:20,PHI:21,PIT:23,SEA:26,SF:25,TB:27,TEN:10,WAS:28};
const PR_NBA={ATL:[1,'Hawks'],BKN:[17,'Nets'],BOS:[2,'Celtics'],CHA:[30,'Hornets'],CHI:[4,'Bulls'],CLE:[5,'Cavaliers'],DAL:[6,'Mavericks'],DEN:[7,'Nuggets'],DET:[8,'Pistons'],GS:[9,'Warriors'],HOU:[10,'Rockets'],IND:[11,'Pacers'],LAC:[12,'Clippers'],LAL:[13,'Lakers'],MEM:[29,'Grizzlies'],MIA:[14,'Heat'],MIL:[15,'Bucks'],MIN:[16,'Timberwolves'],NO:[3,'Pelicans'],NY:[18,'Knicks'],OKC:[25,'Thunder'],ORL:[19,'Magic'],PHI:[20,'76ers'],PHX:[21,'Suns'],POR:[22,'Trail Blazers'],SA:[24,'Spurs'],SAC:[23,'Kings'],TOR:[28,'Raptors'],UTAH:[26,'Jazz'],WSH:[27,'Wizards']};
const PR_FROM={nba:'2026-12-24',cfb:'2026-12-24',cbb:'2026-12-24'};   // these moved to the upgraded models that day: older ratings are on another scale, so changes never reach back past it
const prCut=lg=>{ const c=ymd(new Date(Date.now()-7*864e5)).replace(/^(\d{4})(\d\d)(\d\d)$/,'$1-$2-$3'), f=PR_FROM[lg]||''; return f>c?f:c; };
function prRows(lg){ const R=teamRanks(lg), H=(S.rHist||{})[lg]||{}; if(!R||!R.teams) return null;
  const cut=prCut(lg), from=PR_FROM[lg]||'';
  return Object.entries(R.teams).map(([k,v])=>{ const nfl=lg==='nfl', nba=lg==='nba', h=(H[k]||[]).filter(r=>r[0]>=from&&r[0]<=cut).pop(), r=+(nba?v.power:v.rating);
    return {k,r,rank:nfl?v.power:v.rank,d:h?r-h[1]:null,dr:h&&h[2]!=null?h[2]-(nfl?v.power:v.rank):null,off:nfl?v.off:v.offRank,def:nfl?v.def:v.defRank,now:nba?v.powerNow:null,rec:v.rec||(v.w!=null?v.w+'-'+v.l:''),
      id:nfl?PR_NFL[k]:nba?(PR_NBA[k]||[])[0]:k, abbr:nfl?(({LA:'LAR',WAS:'WSH'})[k]||k):nba?k:v.abbr, name:nfl?NFLN[k]:nba?(PR_NBA[k]||[])[1]||k:v.team,
      logo:nfl?nflLogo(k):nba?`https://a.espncdn.com/i/teamlogos/nba/${lgDir()}/${k.toLowerCase()}.png`:`https://a.espncdn.com/i/teamlogos/ncaa/${lgDir()}/${k}.png`}; })
    .filter(x=>isFinite(x.r)&&x.rank).sort((a,b)=>a.rank-b.rank||b.r-a.r); }
function renderRanks(){
  const box=$('hist'), lgs=['nfl','cfb','nba','cbb'], sg=v=>(v>0?'+':v<0?'−':'')+Math.abs(v).toFixed(1); const since=l=>prCut(l)===PR_FROM[l]?'Since '+new Date(PR_FROM[l]+'T12:00').toLocaleDateString([], {month:'short',day:'numeric'}):''; S.prLg=lgs.includes(S.prLg)?S.prLg:'nfl'; const lg=S.prLg, rows=prRows(lg);
  const chips=`<div class="hchips" style="margin-bottom:10px">${lgs.map(k=>`<button class="fchip" type="button" data-prlg="${k}" aria-pressed="${k===lg}">${esc(LEAGUES[k].label)}</button>`).join('')}</div>`;
  if(!rows||!rows.length){ box.innerHTML=`<div class="panel"><h3 style="margin:0 0 6px">Power ratings</h3>${chips}<p class="muted">${S.rHist?'These ratings aren’t available right now.':'Loading…'}</p></div>`; return; }
  const btn=t=>`<button class="pr-t" type="button" data-team="${lg}|${esc(t.id||'')}|${esc(t.abbr||'')}|${esc(t.name||'')}"><img src="${esc(t.logo)}" alt="" loading="lazy" onerror="this.style.visibility='hidden'"><span><b>${esc(t.name||t.abbr)}</b>${t.rec?`<small>${esc(t.rec)}</small>`:''}</span></button>`;
  const pool=rows.filter(t=>t.d!=null&&(lg!=='cbb'||t.rank<=100)&&Math.abs(t.d)>=.05).sort((a,b)=>b.d-a.d), up=pool.filter(t=>t.d>0).slice(0,3), dn=pool.filter(t=>t.d<0).slice(-3).reverse();
  const mv=(h,l,c)=>`<div class="pr-m"><h4>${h}</h4>${l.length?l.map(t=>`<div>${btn(t)}<b class="mono ${c}">${sg(t.d)}</b></div>`).join(''):'<p class="muted">No change yet.</p>'}</div>`;
  const big=rows.length>40, cap=S.prAll?999:50, od=lg==='nfl'||lg==='cbb', nba=lg==='nba';
  const ch=t=>t.d==null?'<td class="muted">new</td>':`<td class="${t.d>=.05?'good':t.d<=-.05?'bad':'muted'}">${Math.abs(t.d)<.05?'0.0':sg(t.d)}${t.dr?`<small>${t.dr>0?'▲':'▼'}${Math.abs(t.dr)}</small>`:''}</td>`;
  box.innerHTML=`<div class="panel pr"><h3 style="margin:0 0 6px">Power ratings</h3>${chips}<div class="pr-ms">${mv('Risers',up,'good')}${mv('Fallers',dn,'bad')}</div>
    <table class="btable"><thead><tr><th>#</th><th>Team</th><th>Rating</th><th>${since(lg)||'7 days'}</th>${od?'<th>Off</th><th>Def</th>':nba?'<th>With injuries</th>':''}</tr></thead><tbody>${rows.slice(0,cap).map(t=>`<tr><td>${t.rank}</td><td>${btn(t)}</td><td><b>${sg(t.r)}</b></td>${ch(t)}${od?`<td>${t.off||''}</td><td>${t.def||''}</td>`:nba?`<td>${t.now==null?'':sg(t.now)}</td>`:''}</tr>`).join('')}</tbody></table>
    ${big&&rows.length>50?`<button class="nx-btn" type="button" data-prall="1">${S.prAll?'Show the top 50':`Show all ${rows.length}`}</button>`:''}
    <p class="lc-note">Points better than an average team on a neutral field, from your own models. ${since(lg)?`${since(lg)} = change in the rating since your upgraded model took over; it becomes a 7-day change once there’s a week of history.`:'7 days = change in the rating over a week.'} The arrow is places moved.${od?' Off and Def are ranks.':''}${lg==='cbb'?' Risers and fallers come from the top 100.':''}</p></div>`; }
document.addEventListener('click',e=>{ const t=e.target.closest('[data-prlg],[data-prall]'); if(!t) return; if(t.dataset.prlg){ S.prLg=t.dataset.prlg; S.prAll=false; } else S.prAll=!S.prAll; renderRanks(); });
/* ---------- Team pages ---------- */
function teamRanks(lg){ return lg==='nfl'?S.nflRanks:lg==='nba'?S.nbaRanks:lg==='cfb'?S.cfbRanks:lg==='cbb'?S.cbbRanks:lg==='cbase'?cbaseRanks():null; }
function teamRankRow(lg,T){ const R=teamRanks(lg); if(!R||!R.teams) return null;
  if(lg==='nfl') return R.teams[NFLV[T.abbr]||T.abbr]||null; if(lg==='nba') return R.teams[T.abbr]||null;
  return R.teams[String(T.id)]||Object.values(R.teams).find(v=>v.abbr===T.abbr)||null; }
/* Dec 28 2026 (the owner: "add each team's full w-l schedule when you click their name on game cards. For baseball do the last 20 games").
   ESPN's plain schedule is one part of a season: only the bowl game in bowl season, next year's games for baseball in winter, and
   only results for soccer. So the rest of the season is fetched too and the parts are put together. */
const TS_BB=lg=>lg==='mlb'||lg==='cbase', TS_SOC=lg=>lg==='epl'||lg==='mls';
async function teamSched(lg,id){
  const base=API+LEAGUES[lg].path+'/teams/'+id+'/schedule', d=await getJSON(base,20000), parts=[d], part=(y,t)=>getJSON(base+`?season=${y}&seasontype=${t}`,20000).catch(()=>null), post=e=>((((e.competitions||[])[0]||{}).status||{}).type||{}).completed;
  if(TS_SOC(lg)) parts.push(await getJSON(base+'?fixture=true',20000).catch(()=>null));
  else{ const s=d.season||{}, q=d.requestedSeason||{}, y=+s.year;
    if(y){ const want=[2]; if(+s.type>=3) want.push(3); parts.push(...await Promise.all(want.filter(t=>!(+q.year===y&&+q.type===t)).map(t=>part(y,t))));
      if(!parts.some(p=>p&&(p.events||[]).some(post))) parts.push(...await Promise.all([part(y-1,2),part(y-1,3)])); } }   // nothing played yet: last season's results
  const seen=new Set(), out=[];
  for(const p of parts) for(const e of (p&&p.events)||[]){ if(seen.has(e.id)) continue; seen.add(e.id);
    const c=(e.competitions||[])[0]||{}, cs=c.competitors||[], me=cs.find(x=>String((x.team||{}).id)===String(id)), op=cs.find(x=>x!==me); if(!me||!op) continue;
    const st=((c.status||e.status||{}).type)||{}, sc=x=>x.score==null?null:typeof x.score==='object'?+x.score.value:+x.score, my=sc(me), th=sc(op), done=!!st.completed&&my!=null&&th!=null, t=op.team||{}, rk=+((op.curatedRank||{}).current)||0, dt=new Date(e.date), tbd=c.timeValid===false;
    if(tbd) dt.setTime(+dt+12*36e5);
    if(st.state==='post'&&!done) continue;   // postponed or called off
    out.push({id:String(e.id),date:dt,tbd,done,live:st.state==='in',home:me.homeAway==='home',neutral:!!c.neutralSite,opp:{id:String(t.id||''),abbr:t.abbreviation||'',name:t.shortDisplayName||t.displayName||''},rk:(lg==='cfb'||lg==='cbb')&&rk<=25?rk:0,
      my,their:th,res:!done?'':my===th?(me.winner?'W':op.winner?'L':TS_SOC(lg)?'D':'T'):my>th?'W':'L',ot:(String(st.shortDetail||'').match(/\/(.+)$/)||[])[1]||'',po:+((e.seasonType||{}).type)===3,note:((c.notes||[])[0]||{}).headline||'',yr:+((e.season||{}).year)||0}); }
  out.sort((x,y)=>x.date-y.date); return {list:out,logo:(((d.team||{}).logos||[])[0]||{}).href||(d.team||{}).logo||''};
}
/* W-L, W-L-OTL (hockey), W-D-L (soccer) or W-L-T */
function tsRec(lg,L){ const n=f=>L.filter(f).length, w=n(x=>x.res==='W'), l=n(x=>x.res==='L'), t=n(x=>x.res==='T'||x.res==='D'), ol=lg==='nhl'?n(x=>x.res==='L'&&x.ot&&!x.po):0; return lg==='nhl'?`${w}–${l-ol}${L.some(x=>!x.po)?'–'+ol:''}`:TS_SOC(lg)?`${w}–${t}–${l}`:`${w}–${l}${t?'–'+t:''}`; }
function teamSchedHTML(lg,all,myR){
  const past=all.filter(x=>x.done), next=all.filter(x=>!x.done&&(x.live||x.date>Date.now()-864e5)), bb=TS_BB(lg), pro=lg==='nfl'||lg==='nba'||lg==='nhl', L=bb?past.slice(-20):past, reg=pro?L.filter(x=>!x.po):L, po=pro?L.filter(x=>x.po):[];
  if(!all.length) return '<p class="muted">ESPN has no schedule for this team yet.</p>';
  const when=x=>x.date.toLocaleDateString([], {weekday:'short'})+' '+x.date.toLocaleDateString([], {month:'numeric',day:'numeric'}), opp=x=>`<span class="ts-o"><i>${x.neutral?'vs':x.home?'vs':'@'}</i> ${x.rk?`<em>${x.rk}</em> `:''}<button type="button" class="ts-t" data-team="${esc(lg)}|${esc(x.opp.id)}|${esc(x.opp.abbr)}|${esc(x.opp.name)}">${esc(x.opp.name||x.opp.abbr||'TBD')}</button>`;
  const old=past.length&&next.length&&past[past.length-1].yr&&next[0].yr>past[past.length-1].yr||past.length&&!next.length&&Date.now()-past[past.length-1].date>60*864e5, tab=S.tsTab||(past.length?'r':'n'), cnt=bb?Math.min(20,past.length):past.length;
  const btn=(k,t,n)=>`<button type="button" data-tstab="${k}" aria-pressed="${tab===k}">${t} <span>${n}</span></button>`;
  let h=`<div class="ts-tabs" role="group" aria-label="Schedule">${btn('r',bb?`Last ${cnt||20} games`:'Results',bb?'':cnt)}${btn('n','Coming up',next.length)}</div>`;
  if(tab==='r'){
    if(!L.length) return h+'<p class="muted">No games played yet.</p>';
    let k=0; for(let i=L.length-1;i>=0&&L[i].res===L[L.length-1].res;i--) k++;
    const f=(t,v)=>v?`<span>${t} <b>${v}</b></span>`:'', hm=reg.filter(x=>x.home&&!x.neutral), aw=reg.filter(x=>!x.home&&!x.neutral), nu=reg.filter(x=>x.neutral), run=[]; reg.forEach((x,i)=>{ run[x.id]=tsRec(lg,reg.slice(0,i+1)); }); po.forEach((x,i)=>{ run[x.id]=tsRec(lg,po.slice(0,i+1)); });
    const yr=old?`<p class="ts-n">Last season.${next.length?` The new one starts ${next[0].date.toLocaleDateString([], {month:'long',day:'numeric'})}.`:''}</p>`:'';
    h+=yr+`<div class="ts-s"><strong>${reg.length?tsRec(lg,reg):tsRec(lg,po)}</strong>${TS_SOC(lg)?'<span>win–draw–loss</span>':lg==='nhl'?'<span>win–loss–OT loss</span>':''}${reg.length?f('Home',hm.length&&tsRec(lg,hm))+f('Away',aw.length&&tsRec(lg,aw))+f('Neutral',nu.length&&tsRec(lg,nu)):''}${reg.length&&po.length?f('Playoffs',tsRec(lg,po)):''}${old?'':f('Streak',L[L.length-1].res+k)}</div>`;
    h+=`<div class="ts-l">${L.slice().reverse().map(x=>`<div class="ts-g"><span class="ts-d">${when(x)}</span>${opp(x)}${x.note?`<small>${esc(x.note)}</small>`:''}</span><b class="ts-r ${x.res==='W'?'good':x.res==='L'?'bad':'muted'}">${x.res} ${x.my}–${x.their}${x.ot?`<small>${esc(/^\d+$/.test(x.ot)&&!bb?x.ot+'OT':x.ot)}</small>`:''}</b>${bb?'':`<span class="ts-w">${run[x.id]}</span>`}</div>`).join('')}</div>`;
  }else{
    if(!next.length) return h+'<p class="muted">No games left on the schedule.</p>';
    const sd=(LC_SD[lg]||LC_SD.nfl).m, N=bb&&S.tsAll!==true?next.slice(0,20):next; let any=false;
    const rows=N.map(x=>{ const o=lcRating(lg,x.opp.abbr); let pc=''; if(myR!=null&&o!=null){ any=true; pc=Math.round(100*normCdf((myR-o+(x.neutral?0:(x.home?1:-1)*(LC_HFA[lg]||0)))/sd))+'%'; }
      return `<div class="ts-g up"><span class="ts-d">${when(x)}</span>${opp(x)}<small>${x.live?'Live now':x.tbd?'Time not set':x.date.toLocaleTimeString([], {hour:'numeric',minute:'2-digit'})}${x.note?', '+esc(x.note):''}</small></span><b class="ts-r">${pc}</b></div>`; }).join('');
    h+=(any?'<p class="ts-n">The percent is your model’s chance to win.</p>':'')+`<div class="ts-l">${rows}</div>${N.length<next.length?`<button type="button" class="nx-btn" data-tsall="1">Show all ${next.length}</button>`:''}`;
  }
  return h;
}
document.addEventListener('click',e=>{ const t=e.target.closest('[data-tstab],[data-tsall]'); if(!t) return; if(t.dataset.tstab){ S.tsTab=t.dataset.tstab; S.tsAll=false; } else S.tsAll=true; const y=window.scrollY; renderTeam(); window.scrollTo(0,y); });
async function loadTeam(){
  const T=S.team; if(!T){ renderTeam(); return; }
  if(S.teamCtx&&S.teamCtx.key===T.lg+'|'+T.id){ renderTeam(); return; }
  const X=S.teamCtx={key:T.lg+'|'+T.id,busy:true}; renderTeam(); if(!S.rHist) loadRatingsHist().then(()=>{ if(S.league==='team') renderTeam(); });
  try{ const d=await teamSched(T.lg,T.id); X.sched=d.list; X.logo=d.logo; }catch(e){ X.err=e.message; }
  X.busy=false; if(S.team===T&&S.teamCtx===X&&S.league==='team') renderTeam();
}
function renderTeam(){
  const box=$('hist'), T=S.team; if(!T){ box.innerHTML='<div class="panel"><p class="muted">Tap a team name on any game card to open its page.</p></div>'; return; }
  if($('upd').textContent!==T.name) $('upd').textContent=T.name;
  const X=S.teamCtx||{}, lg=T.lg, row=teamRankRow(lg,T), myR=row?+(lg==='nba'?row.power:row.rating):null;
  const back=(history.state||{}).d?'':`<p style="margin:0 0 8px"><button class="linkbtn" type="button" data-tback="1">← Back</button></p>`;
  const out=[];
  if(row) out.push(`<div class="lc-row"><span>Power rating</span><b>${myR>0?'+':''}${myR.toFixed(1)}${row.rank!=null?` · #${row.rank}`:(lg==='nfl'&&row.power?` · #${row.power}`:'')}${row.rec?` · ${esc(row.rec)}`:(row.w!=null?` · ${row.w}-${row.l}`:'')}</b></div>`);
  const sch=X.busy?'<p class="muted">Loading schedule…</p>':X.sched?teamSchedHTML(lg,X.sched,myR):X.err?`<p class="muted">The schedule wouldn’t load (${esc(X.err)}). <button class="linkbtn" type="button" data-tsre="1">Try again</button></p>`:'';
  // rating trend
  const H=S.rHist&&S.rHist[lg]; const key=lg==='nfl'?(NFLV[T.abbr]||T.abbr):lg==='nba'?T.abbr:String(T.id);
  const hs=H&&H[key]?H[key].slice(-60).map(r=>[new Date(r[0]+'T12:00:00').getTime()/1000,r[1]]):[];
  if(hs.length>1) out.push(`<div><h4>Rating trend</h4>${stepSVG([{pts:hs,cls:'ln'}],v=>(v>0?'+':'')+(+v).toFixed(1))}</div>`);
  // season odds
  const SIM=S.sim&&S.sim[lg];
  if(SIM&&lg==='nfl'){ const t=SIM.teams.find(x=>x.team===(NFLV[T.abbr]||T.abbr)); if(t) out.push(`<div><h4>Season odds</h4><div class="lc-row"><span>Projected wins</span><b>${t.wins}</b></div><div class="lc-row"><span>Division · Playoffs · #1 seed</span><b>${t.divWin}% · ${t.playoff}% · ${t.seed1}%</b></div>${t.title!=null?`<div class="lc-row"><span>Conf. final · Super Bowl · Win it all</span><b>${t.confGm}% · ${t.sb}% · ${t.title}%</b></div>`:''}</div>`); }
  if(SIM&&lg==='nba'){ const t=SIM.teams.find(x=>x.team===T.abbr); if(t) out.push(`<div><h4>Season odds</h4><div class="lc-row"><span>Projected wins</span><b>${t.wins}</b></div><div class="lc-row"><span>Top 6 · Play-in · #1 seed</span><b>${t.top6}% · ${t.playin}% · ${t.seed1}%</b></div></div>`); }
  if(SIM&&lg==='cbb'){ for(const c of SIM.conferences){ const t=c.teams.find(x=>x.id===String(T.id)); if(t){ out.push(`<div><h4>${esc(c.conf)} title odds</h4><div class="lc-row"><span>Conference ${t.cw}-${t.cl} · proj ${t.projW} of ${t.confGames}</span><b>${t.title}%</b></div></div>`); break; } } }
  if(lg==='cfb'&&S.cfp){ const t=S.cfp.teams.find(x=>x.id===String(T.id)); if(t) out.push(`<div><h4>Playoff odds</h4><div class="lc-row"><span>#${t.seed} seed · semis · title</span><b>${t.sf}% · ${t.champ}%</b></div></div>`); }
  // injuries
  const I=S.inj&&S.inj[lg]&&S.inj[lg].players; const inj=I?Object.values(I).filter(v=>v.team===T.abbr):[];
  if(inj.length) out.push(`<div><h4>Injury report</h4>${inj.slice(0,12).map(v=>`<div class="tm-g"><span class="muted">${esc(v.pos||'')}</span><span>${esc(v.name)}</span><b>${esc(v.status)}</b></div>`).join('')}</div>`);
  // model record with this team
  const hr=(S.hRows||baseHistory()).filter(r=>r.lg===lg); const nmz=[T.abbr,T.name].map(nrm);
  const inG=hr.filter(r=>nmz.includes(nrm(r.away))||nmz.includes(nrm(r.home))), on=inG.filter(r=>nmz.includes(nrm(r.pick))), ag=inG.filter(r=>!nmz.includes(nrm(r.pick)));
  const wl=a=>{ const w=a.filter(r=>r.res==='W').length; return `${w}–${a.length-w}`; };
  if(inG.length) out.push(`<div><h4>Model record in ${esc(T.name)} games</h4><div class="lc-row"><span>Picking ${esc(T.name)}</span><b>${wl(on)}</b></div><div class="lc-row"><span>Picking against</span><b>${wl(ag)}</b></div></div>`);
  box.innerHTML=`<div class="panel">${back}<div class="tm-head">${X.logo?`<img src="${esc(dkLogo(X.logo))}" alt="">`:''}<div><h3 style="margin:0">${esc(T.name)}</h3><p class="sub" style="margin:0">${esc(HLG[lg]||lg.toUpperCase())} <button class="linkbtn" type="button" data-fav="${esc(lg)}|${esc(T.id)}|${esc(T.abbr||'')}|${esc(T.name||'')}">${S.fav[lg+'|'+T.id]?'⭐ Following':'☆ Follow'}</button></p></div></div><div class="ts-c"><section aria-label="Schedule">${sch}</section><div class="lc-res">${out.join('')}</div></div><p class="lc-note">Win % from your power ratings and home edge. Statistical estimate, not betting advice.</p></div>`;
}
/* ---------- Matchup: any two teams ---------- */
document.addEventListener('click',e=>{
  const t=e.target.closest('[data-team],[data-tback],[data-cfp],[data-tsre]'); if(!t) return;
  if(t.dataset.tsre){ S.teamCtx=null; loadTeam(); return; }
  if(t.dataset.team){ e.stopPropagation(); const [lg,id,abbr,...nm]=t.dataset.team.split('|'); if(!id||!LEAGUES[lg]) return;
    const st=history.state||{}, y=window.scrollY, T={lg,id,abbr,name:nm.join('|')}; if(S.league!=='team') S.teamBack=S.league;
    try{ history.replaceState(Object.assign({},st,{ty:y}),'',location.hash); history.pushState({r:st.r,d:(st.d||0)+1,tm:T,tb:S.teamBack},'',location.hash); }catch(e){}   // the phone's Back button returns to the card, or to the last team
    S.team=T; S.teamCtx=null; S.tsTab=''; S.tsAll=false; S.league='team'; render(); openView(); navBackBtn(); window.scrollTo(0,0); return; }
  if(t.dataset.tback&&(history.state||{}).tm){ history.back(); return; }
  if(t.dataset.tback){ S.league=S.teamBack&&S.teamBack!=='team'?S.teamBack:(store.get('league')||'nfl'); render(); openView(); return; }
  if(t.dataset.cfp!=null&&t.dataset.cfp!==undefined&&t.hasAttribute('data-cfp')){ const v=t.dataset.cfp; store.set('cfpMine',cfpMine()===v?'':v); renderBracket(); return; }
},true);
if('serviceWorker' in navigator){ window.addEventListener('load',()=>{ navigator.serviceWorker.register('sw.js').catch(()=>{}); }); }

/* ---------- System status: GitHub Actions results + data freshness ---------- */
// Data files and how old they can get before they're worth a look (hours). inSeason() skips leagues that are off.
const ST_FILES=[
  ['Model picks (all sports)','data/picks.json',30],['Graded results / history','data/history.json',30],
  ['Live lines tracker','data/lines.json',1.5],['Early lines','data/early/board.json',1.5],['NFL early projections','data/early/nfl.json',30,'nfl'],['Injury tracker','data/injuries.json',1.5],
  ['Season odds','data/season_sim.json',26],['NFL what-if data','data/nfl_whatif.json',26,'nfl'],['NCAA bracket odds','data/cbb_bracket.json',26],['CFP bracket odds','data/cfp_bracket.json',26,'cfb'],['NFL, NBA, MLB brackets','data/brackets.json',26],
  ['Rating history','data/ratings_hist.json',26],
  ['NFL power ratings','data/nfl_ranks.json',8*24,'nfl'],['College FB ratings','data/cfb_ranks.json',8*24,'cfb'],
  ['NBA ratings','data/nba_ranks.json',30,'nba'],['College BB ratings','data/cbb_ranks.json',30,'cbb'],
  ['NFL defensive splits','data/nfl_dsplits.json',80,'nfl'],['NBA defensive splits','data/nba_dsplits.json',30,'nba'],['College BB defensive splits','data/cbb_dsplits.json',30,'cbb'],
  ['College FB defensive splits','data/cfb_dsplits.json',8*24,'cfb'],['MLB defensive splits','data/mlb_dsplits.json',30,'mlb'],
  ['UFC model','data/ufc.json',8*24],['College baseball ratings','data/cbase/ranks.json',30,'cbase'],
];
function stInSeason(lg){ const mo=new Date().getMonth()+1; return ({nfl:mo>=9||mo<=2,cfb:mo>=8||mo===1,nba:mo>=10||mo<=6,cbb:mo>=11||mo<=4,mlb:mo>=3&&mo<=10,cbase:mo>=2&&mo<=6})[lg]??true; }
/* Dec 18 2026: ESPN feed watch (scripts/espn_watch.py via Live Lines) on the Status page */
function espnWatchRows(){ const W=S.espnW; if(!W) return '';
  const fails=Object.entries(W.failing||{}), age=Date.parse(W.updated);
  const head=`<h4 style="margin:14px 0 2px">ESPN feeds</h4>`;
  if(!fails.length) return head+`<div class="st-row"><span class="st-dot ok"></span><span>Scoreboards, game details and odds look normal</span><span>${isNaN(age)?'':esc(stAge(age))}</span></div>`;
  return head+fails.map(([k,v])=>`<div class="st-row"><span class="st-dot bad"></span><b>${esc(k.replace('.',' ').toUpperCase())}</b><span>${esc(v)}</span></div>`).join(''); }
async function loadStatus(){
  fetch('data/espn_watch.json',{cache:'no-cache'}).then(r=>r.ok?r.json():null).then(d=>{ if(d){ S.espnW=d; if(S.league==='status'&&S.stData) renderStatus(); } }).catch(()=>{});
  if(S.stBusy) return; if(S.stAt&&Date.now()-S.stAt<60e3){ renderStatus(); return; }
  S.stBusy=true; renderStatus();
  const files=await Promise.all(ST_FILES.map(async([name,path,maxH,lg])=>{
    try{ const r=await fetch(path,{cache:'no-cache'}); if(!r.ok) return {name,path,maxH,lg,err:r.status===404?'missing':'HTTP '+r.status};
      const d=await r.json(); const t=Date.parse(d.updated||d.asof||''); return {name,path,maxH,lg,t:isNaN(t)?null:t}; }catch(e){ return {name,path,maxH,lg,err:'unreadable'}; } }));
  // Dec 27 2026: daily files have nothing new to add when nobody plays (Christmas, the All-Star break). A file that looks old
  // is timed from the first game that finished after it was made; no games since = fine.
  await Promise.all(files.filter(f=>f.t&&['nba','cbb','mlb','cbase'].includes(f.lg)&&f.maxH<=30&&['warn','bad'].includes(stFileLevel(f))).map(async f=>{
    try{ const L=LEAGUES[f.lg], days=[]; for(let t=f.t-12*36e5;t<Date.now()+12*36e5&&days.length<=12;t+=864e5){ const d=ymd(new Date(t)); if(d<=ymd(new Date())) days.push(d); }
      if(days.length>12) return;   // ESPN refuses date ranges for college, so one call a day
      const R=await Promise.all(days.map(d=>getJSON(API+L.path+'/scoreboard?'+new URLSearchParams({...(L.params||{}),dates:d}),15000))); if(R.some(j=>!Array.isArray(j.events))) return;
      const T=R.flatMap(j=>j.events).filter(e=>((e.status||{}).type||{}).completed).map(e=>Date.parse(e.date)+3*36e5).filter(t=>t>f.t); f.since=T.length?Math.min(...T):null; f.quiet=!T.length; }catch(e){} }));
  // Dec 12 2026: data/gh_status.json (written every 15 min by Live Lines & Alerts) has the latest run of EVERY
  // workflow in both repos. The old GitHub call only saw the newest 60 runs, mostly live lines and Pages builds.
  // Dec 12 2026 (stats review): the status file is written by a Clock-started job, so if the Clock dies the file just
  // stops updating and every job looks fine. A file older than 45 min is now flagged red as its own problem.
  let runs=null, runErr=null, sbRuns=null; S.stStale=null;
  try{ const r=await fetch('data/gh_status.json',{cache:'no-cache'}); if(r.ok){ const d=await r.json(); const t=Date.parse(d.updated);
      if(!isNaN(t)&&Date.now()-t>45*6e4) S.stStale=t;
      if(Date.now()-t<3*36e5){ const map=x=>({name:x.name,file:x.file,status:x.status,concl:x.concl,t:Date.parse(x.t),url:x.url,event:x.event,manual:x.manual,none:!x.t});
        runs=(d.repos.dashboard||[]).map(map); sbRuns=(d.repos['streak-board']||[]).map(map); S.stSnap=t; } } }catch(e){}
  if(!runs) try{ const r=await fetch('https://api.github.com/repos/kfarris85/dashboard/actions/runs?per_page=60',{cache:'no-cache'});
    if(r.ok){ const d=await r.json(); const seen={}; runs=[];
      for(const x of d.workflow_runs||[]){ if(seen[x.name]) continue; seen[x.name]=1; runs.push({name:x.name,status:x.status,concl:x.conclusion,t:Date.parse(x.updated_at||x.created_at),url:x.html_url,event:x.event}); } }
    else runErr=r.status===403?'GitHub rate limit, try again in a bit':'HTTP '+r.status; }catch(e){ runErr='offline'; }
  S.stData={files,runs,runErr,sbRuns}; S.stAt=Date.now(); S.stBusy=false;
  const lv=[...files.map(stFileLevel),...(runs||[]).map(stRunLevel),...(sbRuns||[]).map(stRunLevel),...(S.stStale?['bad']:[])];
  S.stWorst=lv.includes('bad')?'bad':lv.includes('warn')?'warn':'ok';
  renderStatus();
}
function stAge(t){ if(!t) return 'no timestamp'; const h=(Date.now()-t)/36e5; return h<1?Math.max(1,Math.round(h*60))+' min ago':h<48?h.toFixed(h<10?1:0)+' h ago':Math.round(h/24)+' days ago'; }
function stFileLevel(f){ if(f.lg&&!stInSeason(f.lg)) return 'off'; if(f.err) return f.err==='missing'?'warn':'bad'; if(!f.t) return 'warn'; if(f.quiet) return 'ok'; const h=(Date.now()-(f.since||f.t))/36e5; return h<=f.maxH?'ok':h<=f.maxH*2?'warn':'bad'; }
// longest normal gap between runs (hours, Central time) - past it the job is overdue. Off-season jobs and hand-run tools aren't timed.
const ST_MAXH={'Live Lines & Alerts':1,'Dashboard Data Publish':13,'Dashboard Clock':7,'Streak Board Clock':7,'NBA Model':26,'NHL Model':26,'College Basketball Model':26,'College Baseball Model':26,'MLB Model':26,
  'Player Splits':26,'Season Sim & Ratings':26,'Defensive Splits Publish':14,'Kalshi lines':10,'Board export':10,'Track record':26,'Second Opinion + Bowl Watch':26};
const ST_LG={'NBA Model':'nba','NHL Model':'nhl','College Basketball Model':'cbb','College Baseball Model':'cbase','MLB Model':'mlb'};
function stOverdue(r){ const mx=ST_MAXH[r.name]; if(!mx||!r.t||r.manual||(ST_LG[r.name]&&!stInSeason(ST_LG[r.name]))) return false;
  const h=(Date.now()-r.t)/36e5; return r.status==='completed'?h>mx:h>mx+1; }   // a Clock run lasts ~6 h, then hands off
function stRunLevel(r){ if(r.none||r.manual) return 'ok'; if(stOverdue(r)) return 'warn'; if(r.status!=='completed') return 'ok'; return r.concl==='success'?'ok':r.concl==='cancelled'||r.concl==='skipped'?'warn':'bad'; }
function renderStatus(){
  const box=$('hist'), X=S.stData;
  if(!X){ box.innerHTML='<div class="panel"><p class="muted" style="margin:0">Checking…</p></div>'; return; }
  const lab={ok:'All good',warn:'Worth a look',bad:'Something failed'}[S.stWorst]||'';
  // every Clock-started job is a "workflow_dispatch" run, so that word no longer means "run by hand"
  const runRow=r=>{ const lv=stRunLevel(r), od=stOverdue(r);
    const what=r.none?'never run':r.status!=='completed'?'running now':r.concl==='success'?'succeeded':r.concl;
    return `<div class="st-row"><span class="st-dot ${lv}"></span><b>${esc(r.name)}</b>${r.url?`<a href="${esc(r.url)}" target="_blank" rel="noopener">${esc(what)}</a>`:`<span class="muted">${esc(what)}</span>`}<span class="muted">${r.t?'Last run '+esc(stAge(r.t)):''}${od?' · <b class="warn-t">overdue</b>':''}${r.manual?' · started by hand only':''}</span></div>`; };
  const byName=(a,b)=>(stRunLevel(b)==='bad')-(stRunLevel(a)==='bad')||(stRunLevel(b)==='warn')-(stRunLevel(a)==='warn')||!!a.manual-!!b.manual||a.name.localeCompare(b.name);
  const runRows=X.runs?[...X.runs].sort(byName).map(runRow).join(''):`<p class="muted">Couldn’t check GitHub Actions (${esc(X.runErr||'unknown')}).</p>`;
  const sbRows=X.sbRuns&&X.sbRuns.length?`<h4 style="margin:14px 0 2px">Streak Board jobs</h4>${[...X.sbRuns].sort(byName).map(runRow).join('')}`:'';
  const fileRows=X.files.map(f=>{ const lv=stFileLevel(f); return `<div class="st-row"><span class="st-dot ${lv==='off'?'':lv}"></span><span>${esc(f.name)}</span><span>${lv==='off'?'<span class="muted">off-season</span>':esc(f.err||stAge(f.t))+(f.quiet?' · no games since':'')}</span></div>`; }).join('');
  box.innerHTML=`<div class="panel"><h3 style="margin:0 0 6px">System status</h3>
    <div class="st-sum"><span class="st-dot ${S.stWorst}"></span>${esc(lab)}</div>
    <p class="sub" style="margin:0 0 6px">Green = fine. Yellow = older than usual (some files only change when there’s something new). Red = a run failed or data is well past due.</p>
    <h4 style="margin:12px 0 2px">Automatic jobs (GitHub Actions)</h4>${S.stStale?`<p class="sub" style="margin:0 0 4px"><b class="bad">⚠️ The job status file hasn’t updated in ${esc(stAge(S.stStale).replace(' ago',''))}.</b> It’s written every 15 min by Live Lines, which the Clock starts, so the Clock may be down. The job list below may be out of date.</p>`:''}${S.stSnap?`<p class="sub" style="margin:0 0 4px">Every job’s latest run as of ${esc(stAge(S.stSnap))}.</p>`:''}${runRows}${sbRows}
    ${espnWatchRows()}<h4 style="margin:14px 0 2px">Data the dashboard reads</h4>${fileRows}
    <p class="lc-note">Your Claude scheduled tasks (NFL, NBA, college football reports and the monthly review) run outside GitHub; their output shows up here as the picks, history and ratings files.</p></div>`;
  const t=document.querySelector('[data-l="status"] .st-dot'); if(t) t.className='st-dot '+S.stWorst;
}
function openView(){ if(S.league==='new'){ loadNew(); return; } if(S.league==='war'){ renderWar(); return; } if(S.league==='props'){ renderProps(); loadProps(); return; } if(S.league==='arena'){ renderArena(); loadArena(true); return; } if(S.league!=='home') loadHistJson(); if(S.league==='home'){ loadHome(); return; } if(S.league==='status'){ loadStatus(); return; } if(S.league==='team'){ loadExtras().then(loadTeam); return; } if(S.league==='lines'){ renderLines(); return; } if(S.league==='ranks'){ renderRanks(); Promise.all([loadData(),loadRatingsHist()]).then(()=>{ if(S.league==='ranks') renderRanks(); }); return; } if(S.league==='odds'||S.league==='bracket'){ loadExtras(true).then(()=>{ if(S.league==='odds') renderOdds(); else if(S.league==='bracket') renderBracket(); }); return; } if(S.league==='ufc') loadUFC(); else if(S.league==='pga') loadPGA(); else if(S.league==='hist') loadHistory(); else if(S.league==='stars') loadStars(); else if(S.league==='mv') loadMV(); else loadBoard(); }

/* ---------- line movement since the pick ---------- */
function homeSpreadFrom(txt,g){
  txt=String(txt||'').trim(); if(!txt) return null; if(/^(even|pk|pick)/i.test(txt)) return 0;
  const m=/^(.*\S)\s+([+-]?\d+(?:\.\d+)?)$/.exec(txt); if(!m) return null;
  const s=sideOf(m[1],g); if(!s) return null; const n=parseFloat(m[2]);
  if(Math.abs(n)>=60) return null;   // hockey/soccer: ESPN's "details" is a moneyline (BOS -166), not a spread
  return s==='home'?n:-n;
}
function lineMove(g,p){
  const o=g.odds||{}; const out={};
  const then=homeSpreadFrom(p.line,g), now=homeSpreadFrom(o.details,g);
  let side=null; if(p.spreadPick){ const m=/^(.*\S)\s+[+-]?\d/.exec(p.spreadPick); side=m?sideOf(m[1],g):null; } if(!side) side=sideOf(p.pick,g);
  if(then!=null&&now!=null&&side){ const d=now-then; out.spread={then,now,toward:side==='home'?-d:d}; }
  const tot=parseFloat(o.overUnder); if(p.total&&!isNaN(tot)&&p.lean){ const d=tot-p.total; out.total={then:p.total,now:tot,toward:/over/i.test(p.lean)?d:-d}; }
  return out;
}
function moveHTML(g,p){
  if(g.state==='post') return '';
  const m=lineMove(g,p); const bits=[];
  const fmt=x=>(x>0?'+':'')+x;
  if(m.spread&&Math.abs(m.spread.toward)>=1.5){ const good=m.spread.toward>0; bits.push(`<span class="mv ${good?'good':'bad'}">Spread moved ${Math.abs(m.spread.toward)} pts ${good?'toward':'against'} the model (home ${fmt(m.spread.then)} → ${fmt(m.spread.now)})</span>`); }
  if(false&&m.total&&Math.abs(m.total.toward)>=2){ const good=m.total.toward>0; bits.push(`<span class="mv ${good?'good':'bad'}">Total moved ${Math.abs(m.total.toward)} ${good?'toward':'against'} the ${esc(p.lean)} (${m.total.then} → ${m.total.now})</span>`); }
  return bits.length?`<div class="mvs">${bits.join('')}</div>`:'';
}

/* ---------- Dec 4 2026: miss review · rest & travel · what moved · upset picks ---------- */
// 1. Miss review: why a pick lost, from the model's projection and the ESPN box score.
const pnum=v=>{ const n=parseFloat(String(v==null?'':v).replace(/[^0-9.\-]/g,'')); return isNaN(n)?null:n; };
const effPct=v=>{ const m=/(\d+)\s*[-\/]\s*(\d+)/.exec(String(v||'')); return m&&+m[2]?100*m[1]/m[2]:null; };
const sndNum=v=>{ const m=/\d+\s*-\s*(\d+)/.exec(String(v||'')); return m?+m[1]:null; };
function boxOf(s,t){ const x=((s&&s.stats)||[]).find(z=>String(z.id)===String(t.id)||z.abbr===t.abbr); const o={}; if(x) x.stats.forEach(r=>{ o[r.k]=r.v; }); return o; }
function missCand(g){ if(g.state!=='post') return false; const p=findPick(g); return !!p&&grade(g,p).su==='loss'; }
function missData(g,p){
  if(!p||g.state!=='post'||grade(g,p).su!=='loss') return null;
  const sd=sideOf(p.pick,g); if(!sd) return null;
  const me=sd==='home'?g.home:g.away, op=sd==='home'?g.away:g.home, oside=sd==='home'?'away':'home';
  const ms=parseFloat(me.score), os=parseFloat(op.score); if(isNaN(ms)||isNaN(os)) return null;
  const lg=S.league, bb=lg==='nba'||lg==='cbb', fb=lg==='nfl'||lg==='cfb';
  const nm=t=>t.abbr||t.short||t.name||'';
  const d={lostBy:os-ms,me:nm(me),op:nm(op),swings:[],notes:[]};
  const M=modelMargin(g,p); if(M!=null){ d.projBy=sd==='home'?M:-M; d.offBy=d.projBy+d.lostBy; }
  if(Array.isArray(p.proj)&&p.proj.length===2){ const pa=+p.proj[0], ph=+p.proj[1];
    if(!isNaN(pa)&&!isNaN(ph)){ d.proj={me:sd==='home'?ph:pa,op:sd==='home'?pa:ph}; d.meVs=ms-d.proj.me; d.opVs=os-d.proj.op; } }
  const s=S.sum[g.id]; const A=boxOf(s,me), B=boxOf(s,op); d.hasBox=Object.keys(A).length>0;
  // each swing: a stat where the other team was better, weighted by how much it usually moves a result
  const add=(lab,a,b,scale,lower,fmt)=>{ if(a==null||b==null) return; const gap=lower?a-b:b-a; if(gap>0) d.swings.push({lab,w:gap/scale,a,b,txt:`${lab} ${fmt?fmt(a):a}\u2013${fmt?fmt(b):b}`}); };
  const pc=v=>Math.round(v)+'%';
  if(bb){
    add('3-pt %',pnum(A.threePointFieldGoalPct),pnum(B.threePointFieldGoalPct),4,false,pc);
    add('FG %',pnum(A.fieldGoalPct),pnum(B.fieldGoalPct),3,false,pc);
    add('turnovers',pnum(A.totalTurnovers??A.turnovers),pnum(B.totalTurnovers??B.turnovers),3,true);
    add('off. rebounds',pnum(A.offensiveRebounds),pnum(B.offensiveRebounds),3,false);
    add('free throws made',pnum(String(A['freeThrowsMade-freeThrowsAttempted']||'').split('-')[0]),pnum(String(B['freeThrowsMade-freeThrowsAttempted']||'').split('-')[0]),4,false);
  } else if(fb){
    add('turnovers',pnum(A.turnovers),pnum(B.turnovers),1,true);
    add('total yards',pnum(A.totalYards),pnum(B.totalYards),60,false);
    add('rushing yards',pnum(A.rushingYards),pnum(B.rushingYards),50,false);
    add('3rd-down %',effPct(A.thirdDownEff),effPct(B.thirdDownEff),15,false,pc);
    add('penalty yards',sndNum(A.totalPenaltiesYards),sndNum(B.totalPenaltiesYards),30,true);
  } else if(isBB(lg)){
    add('hits',pnum(A.hits),pnum(B.hits),3,false); add('home runs',pnum(A.homeRuns),pnum(B.homeRuns),1,false); add('errors',pnum(A.errors),pnum(B.errors),1,true);
  }
  d.swings.sort((x,y)=>y.w-x.w);
  const sw=k=>d.swings.find(x=>x.lab===k);
  // verdict: close finish, bad bounces (turnovers / hot shooting), or the model misread the matchup
  const close=bb?d.lostBy<=3:fb?d.lostBy<=3:d.lostBy<=1;
  const to=sw('turnovers'), three=sw('3-pt %'), yards=sw('total yards'), fg=sw('FG %');
  const luck=(fb&&to&&to.a-to.b>=2)||(bb&&to&&to.a-to.b>=6)||(bb&&three&&three.b-three.a>=12);
  const misread=(fb&&yards&&yards.b-yards.a>=120)||(bb&&fg&&fg.b-fg.a>=10)||(d.offBy!=null&&d.offBy>=(bb?18:fb?20:5));
  d.verdict=close?'Close finish':luck&&!misread?'Bad bounces':misread?'Model misread this one':'Lost the key stats';
  d.cls=close||luck&&!misread?'soft':'hard';
  if(luck&&fb&&to) d.notes.push(`Turnovers ${to.a}\u2013${to.b}: that alone is usually worth ${Math.round((to.a-to.b)*4)} points.`);
  if(luck&&bb&&three&&three.b-three.a>=12) d.notes.push(`${d.op} shot ${pc(three.b)} from three to ${pc(three.a)}. Shooting swings like that mostly even out.`);
  if(bb&&to&&to.a-to.b>=6) d.notes.push(`${d.me} turned it over ${to.a} times to ${to.b}.`);
  if(misread&&d.offBy!=null) d.notes.push(`The model was off by ${Math.round(d.offBy)} points on the margin, more than normal game-to-game noise.`);
  if(d.proj&&d.meVs!=null){ const big=Math.abs(d.meVs)>=Math.abs(d.opVs)?'me':'op';
    d.notes.push(big==='me'?`${d.me} scored ${Math.abs(Math.round(d.meVs))} ${d.meVs<0?'fewer':'more'} than projected.`:`${d.op} scored ${Math.abs(Math.round(d.opVs))} ${d.opVs>0?'more':'fewer'} than projected.`); }
  const rA=restInfo(g,me), rB=restInfo(g,op);
  if(rA&&rA.tags.length) d.notes.push(`${d.me} was playing ${rA.tags.join(', ')}.`);
  if(rB&&rB.rest>=2&&rA&&rA.b2b) d.notes.push(`${d.op} had ${rB.rest} days of rest.`);
  if(p.vegas!=null&&p.vegas!=='') d.notes.push(+p.vegas>=50?`Vegas also had ${p.pick} (${p.vegas}%), so the market missed it too.`:`Vegas had ${d.op} (${100-p.vegas}%) \u2014 the model went against the market and lost.`);
  return d;
}
function missShortHTML(g,p){
  const d=missData(g,p); if(!d) return '';
  const top=d.swings.slice(0,2).map(x=>esc(x.txt)).join(' \u00b7 ');
  return `<div class="miss ${d.cls}"><b>Why it missed: ${esc(d.verdict)}</b><span>Lost by ${d.lostBy}${d.offBy!=null?` \u00b7 off by ${Math.round(d.offBy)}`:''}${top?` \u00b7 ${top}`:d.hasBox?'':' \u00b7 box score in Details'}</span></div>`;
}
function missDetailHTML(g,p){
  const d=missData(g,p); if(!d) return '';
  const rows=[];
  if(d.projBy!=null) rows.push(`Model had <b>${esc(p.pick)}</b> by ${Math.abs(d.projBy).toFixed(1)}${d.proj?` (${Math.round(d.proj.me)}\u2013${Math.round(d.proj.op)})`:''}; they lost by <b>${d.lostBy}</b>.`);
  d.notes.forEach(n=>rows.push(esc(n)));
  if(d.swings.length) rows.push(`Stats that went ${esc(d.op)}'s way: ${d.swings.slice(0,4).map(x=>esc(x.txt)).join(' \u00b7 ')} <span class="muted">(${esc(d.me)} first)</span>`);
  else if(!d.hasBox) rows.push('<span class="muted">Box score still loading.</span>');
  return `<div><h4>Why it missed \u00b7 ${esc(d.verdict)}</h4><ul class="miss-l">${rows.map(r=>`<li>${r}</li>`).join('')}</ul></div>`;
}

// 2. Rest & travel (NBA, college hoops): back-to-backs, 3 games in 4 nights, and time-zone jumps,
// from the 3 previous days' scoreboards.
const TZ_OF=(()=>{ const z={}; const set=(o,l)=>l.split(' ').forEach(s=>z[s]=o);
  set(-5,'CT DE DC FL GA IN KY ME MD MA MI NH NJ NY NC OH PA RI SC VT VA WV ON QC PR');
  set(-6,'AL AR IL IA KS LA MN MS MO NE ND OK SD TN TX WI MB');
  set(-7,'AZ CO ID MT NM UT WY AB'); set(-8,'CA NV OR WA BC'); set(-9,'AK'); set(-10,'HI'); return z; })();
const venueTz=v=>{ const a=v&&v.address; if(!a) return null; const st=String(a.state||'').toUpperCase(); if(TZ_OF[st]!=null) return TZ_OF[st]; const full=Object.keys(STATES).find(k=>STATES[k].toUpperCase()===st); return full&&TZ_OF[full]!=null?TZ_OF[full]:(/toronto/i.test(a.city||'')?-5:null); };
S.restSb=S.restSb||{};
async function loadRest(tok){
  const lg=S.league; if(lg!=='nba'&&lg!=='cbb'||!S.date) return;
  const key=lg+'|'+S.date; if(S.rest&&S.rest[key]) return;
  const L=LEAGUES[lg], base=parseYmd(S.date), map={};
  try{
    await Promise.all([1,2,3].map(async k=>{
      const day=ymd(new Date(base.getTime()-k*864e5)), ck=lg+'|'+day;
      if(!S.restSb[ck]){ const q=new URLSearchParams(L.params||{}); q.set('dates',day); const d=await getJSON(API+L.path+'/scoreboard?'+q,15000); S.restSb[ck]=(d.events||[]).map(norm); }
      for(const e of S.restSb[ck]) for(const t of [e.home,e.away]) if(t.id) (map[t.id]=map[t.id]||[]).push({k,tz:venueTz(e.venue)});
    }));
  }catch(e){ return; }
  S.rest=S.rest||{}; S.rest[key]=map;
  if(tok===S.token&&S.league===lg) render();
}
function restInfo(g,t){
  const R=S.rest&&S.rest[S.league+'|'+S.date]; if(!R||!t||!t.id) return null;
  const gs=(R[t.id]||[]).sort((a,b)=>a.k-b.k);
  const b2b=gs.some(x=>x.k===1), n4=gs.length, rest=gs.length?gs[0].k-1:3;
  const tags=[]; if(b2b) tags.push('the 2nd night of a back-to-back'); if(n4>=2) tags.push(`its ${n4+1}rd game in 4 nights`.replace('4rd','4th'));
  let trip=null; const now=venueTz(g.venue), prev=gs.length?gs[0].tz:null;
  if(now!=null&&prev!=null&&Math.abs(now-prev)>=2&&gs[0].k<=2){ trip=now>prev?'West \u2192 East':'East \u2192 West'; tags.push(`after a ${trip} trip`); }
  return {b2b,n4,rest,trip,tags};
}
function restHTML(g){
  if(g.state==='post'||(S.league!=='nba'&&S.league!=='cbb')) return '';
  const chips=[];
  for(const t of [g.away,g.home]){ const r=restInfo(g,t); if(!r) continue; const nm=esc(t.abbr||t.short||'');
    if(r.b2b) chips.push(`<span class="rs bad" title="Played yesterday">\u{1F634} ${nm} back-to-back${r.n4>=2?' (3 in 4)':''}</span>`);
    else if(r.n4>=2) chips.push(`<span class="rs" title="Third game in four nights">\u{1F634} ${nm} 3 in 4 nights</span>`);
    if(r.trip) chips.push(`<span class="rs" title="Time-zone change since the last game">\u2708\uFE0F ${nm} ${r.trip}</span>`);
  }
  const ra=restInfo(g,g.away), rh=restInfo(g,g.home);
  if(ra&&rh){ const edge=ra.b2b&&rh.rest>=2?g.home:rh.b2b&&ra.rest>=2?g.away:null; const er=edge===g.home?rh:ra;
    if(edge) chips.push(`<span class="rs good" title="Rested team against a team on a back-to-back">\u{1F4AA} Rest edge ${esc(edge.abbr||edge.short||'')} (${er.rest>=3?'3+':er.rest} days off)</span>`); }
  return chips.length?`<div class="rest">${chips.join('')}</div>`:'';
}

// 3. What moved since your last visit: line moves on model picks, new picks, key injuries, finals.
// The board's state is saved when you leave the page; the next visit compares against it.
S.prevSnap=S.prevSnap||{}; S.curSnap=S.curSnap||{};
function snapOf(){
  const lg=S.league, out={t:Date.now(),g:{},inj:{}}; const teams=new Set();
  for(const g of S.events){ const p=findPick(g);
    out.g[g.id]={d:ymd(g.date),m:parseLine((g.odds||{}).details,g),st:g.state,pk:p?p.pick:null,b:p&&p.best?1:0};
    if(p){ teams.add(g.home.abbr); teams.add(g.away.abbr); } }
  const I=S.inj&&S.inj[lg]&&S.inj[lg].players;
  if(I) for(const [k,v] of Object.entries(I)){ if(!teams.has(v.team)) continue; if((lg==='nfl'||lg==='cfb')&&!KEY_OFF_POS.includes(String(v.pos).toUpperCase())) continue; out.inj[k]=v.status; }
  return out;
}
function snapTake(){
  const lg=S.league; if(!LEAGUES[lg]||!S.events.length) return;
  if(!(lg in S.prevSnap)){ let v=null; try{ v=JSON.parse(store.get('snap_'+lg)||'null'); }catch(e){} S.prevSnap[lg]=v; }
  S.curSnap[lg]=snapOf();
}
function snapSave(){
  const cut=ymd(new Date(Date.now()-3*864e5));
  for(const [lg,cur] of Object.entries(S.curSnap)){ if(!cur) continue;
    let old=null; try{ old=JSON.parse(store.get('snap_'+lg)||'null'); }catch(e){}
    const g=Object.assign({},old&&old.g||{},cur.g); for(const k of Object.keys(g)) if(!g[k].d||g[k].d<cut) delete g[k];
    store.set('snap_'+lg,JSON.stringify({t:cur.t,g,inj:Object.assign({},old&&old.inj||{},cur.inj)})); }
}
window.addEventListener('pagehide',snapSave);
document.addEventListener('visibilitychange',()=>{ if(document.hidden) snapSave(); });
function movedItems(){
  const lg=S.league, prev=S.prevSnap[lg]; if(!prev||!prev.g||Date.now()-prev.t<10*6e4) return null;
  const items=[]; let newPicks=0; const newBest=[]; const fin={w:0,l:0,bw:0,bl:0};
  for(const g of S.events){ const o=prev.g[g.id]; if(!o) continue; const p=findPick(g); if(!p) continue;
    if(!o.pk){ newPicks++; if(p.best) newBest.push(p.value?p.value.side:p.pick); }
    else if(p.best&&!o.b) newBest.push(p.value?p.value.side:p.pick);
    const m=parseLine((g.odds||{}).details,g); const sd=sideOf(p.pick,g);
    if(g.state==='pre'&&o.m!=null&&m!=null&&sd&&Math.abs(m-o.m)>=1){ const tw=(m-o.m)*(sd==='home'?1:-1);
      items.push({cls:tw>0?'good':'bad',w:Math.abs(tw)+(p.best?5:0),h:`${p.best?'\u2605 ':''}${esc(p.pick)}: line moved ${Math.abs(tw).toFixed(1)} ${tw>0?'toward':'against'} the pick <span class="muted">(${fmtSpread(o.m,g.away.abbr,g.home.abbr)} \u2192 ${fmtSpread(m,g.away.abbr,g.home.abbr)})</span>`}); }
    if(o.st!=='post'&&g.state==='post'){ const gr=grade(g,p), r=gr.su; if(r==='win') fin.w++; else if(r==='loss') fin.l++;
      if(p.best){ if(gr.ats==='win') fin.bw++; else if(gr.ats==='loss') fin.bl++; } }   // ★ value picks are graded against the spread
  }
  const I=S.inj&&S.inj[lg]&&S.inj[lg].players, cur=S.curSnap[lg];
  if(I&&cur&&prev.inj) for(const k of Object.keys(cur.inj)){ const now=cur.inj[k], was=prev.inj[k]; if(now===was||!/out|doubtful|questionable|injured reserve/i.test(now)) continue;
    const v=I[k]; items.push({cls:'bad',w:/out|injured/i.test(now)?4:2,h:`\u26A0\uFE0F ${esc(v.name)} (${esc(v.team)}${v.pos?' '+esc(v.pos):''}) ${was?`${esc(was)} \u2192 `:'now '}<b>${esc(now)}</b>`}); }
  items.sort((a,b)=>b.w-a.w);
  const head=[];
  if(fin.w+fin.l) head.push({cls:fin.w>=fin.l?'good':'bad',h:`Picks that went final: <b>${fin.w}\u2013${fin.l}</b>${fin.bw+fin.bl?` (\u2605 ${fin.bw}\u2013${fin.bl})`:''}`});
  if(newPicks) head.push({cls:'',h:`${newPicks} new model pick${newPicks===1?'':'s'} posted`});
  if(newBest.length) head.push({cls:'good',h:`New \u2605 good-price pick${newBest.length===1?'':'s'}: ${newBest.slice(0,4).map(esc).join(', ')}${newBest.length>4?` +${newBest.length-4}`:''}`});
  const all=head.concat(items.slice(0,6)); return all.length?{t:prev.t,all,more:Math.max(0,items.length-6)}:null;
}
function movedHTML(){
  const m=movedItems(); if(!m) return '';
  const d=new Date(m.t), today=ymd(d)===ymd(new Date());
  const when=(today?'':d.toLocaleDateString([], {weekday:'short'})+' ')+d.toLocaleTimeString([], {hour:'numeric',minute:'2-digit'});
  return `<section class="moved"><div class="mvd-h"><b>Since your last visit \u00b7 ${esc(when)}</b><button class="mvx" type="button" data-moved="1" aria-label="Hide what moved">\u2715</button></div><ul>${m.all.map(x=>`<li class="${x.cls}">${x.h}</li>`).join('')}${m.more?`<li class="muted">+${m.more} more</li>`:''}</ul></section>`;
}
document.addEventListener('click',e=>{ if(!e.target.closest('[data-moved]')) return; S.prevSnap[S.league]=S.curSnap[S.league]||null;
  const m=document.querySelector('.moved'); if(m){ m.classList.add('out'); setTimeout(render,160); } else render(); });

// 4. Upset picks: the model gives a 7+ point underdog over a 40% chance. Flagged on the card,
// with any line move toward the underdog since the pick (phone alert comes from live_tracker.py).
const UPSET_PTS=7, UPSET_WIN=40;
function upsetPick(g,p){
  if(!p||g.state!=='pre'||p.win==null) return null; const sd=sideOf(p.pick,g); if(!sd) return null;
  const now=parseLine((g.odds||{}).details,g), then=parseLine(p.line,g); const mk=now!=null?now:then; if(mk==null) return null;
  const dog=mk>0?'away':mk<0?'home':null; if(!dog) return null;
  const pts=Math.max(Math.abs(mk),then!=null&&Math.sign(then)===Math.sign(mk)?Math.abs(then):0); if(pts<UPSET_PTS) return null;
  const pw=p.pm!=null?+p.pm:+p.win; const win=dog===sd?pw:100-pw; if(!(win>UPSET_WIN)) return null;   // the model's own %, not the market-anchored one
  const toward=now!=null&&then!=null?(then-now)*(dog==='home'?-1:1):0; // + = market moving toward the underdog
  const t=dog==='home'?g.home:g.away;
  return {team:t.abbr||t.short||t.name,pts,win:Math.round(win),toward,isPick:dog===sd};
}
function upsetPickHTML(g,p){
  const u=upsetPick(g,p); if(!u) return '';
  return `<div class="up-note">\u{1F436} Upset ${u.isPick?'pick':'watch'} \u00b7 model gives <b>${esc(u.team)} +${u.pts}</b> a <b>${u.win}%</b> chance${u.toward>=1?` \u00b7 line moved ${u.toward.toFixed(1)} toward them`:u.toward<=-1?` \u00b7 line moved ${Math.abs(u.toward).toFixed(1)} away from them`:''}</div>`;
}

/* ---------- prop check ---------- */
function propCalc(){
  const c=S.pctx; const out=$('propOut'); if(!c||!out) return;
  const i=+$('propStat').value, line=parseFloat($('propLine').value);
  const vals=c.rows.map(r=>({r,v:parseFloat(String(r.stats[i]==null?'':r.stats[i]).replace(/,/g,''))})).filter(x=>!isNaN(x.v));
  if(!vals.length){ out.innerHTML='<p class="muted" style="margin:0">No games with this stat.</p>'; return; }
  const sw=vals.reduce((s,x)=>s+c.w(x.r),0); const wavg=vals.reduce((s,x)=>s+c.w(x.r)*x.v,0)/sw;
  const avg=vals.reduce((s,x)=>s+x.v,0)/vals.length;
  propChart(c,i,vals,line,wavg);
  const box=(k,v,s,cls)=>`<div class="tile"><div class="k">${k}</div><div class="v ${cls||''}" style="font-size:22px">${v}</div>${s?`<div class="s">${s}</div>`:''}</div>`;
  let html=box('Opp-weighted avg',wavg.toFixed(1),`straight ${avg.toFixed(1)}`);
  if(isNaN(line)){ out.innerHTML=html+'<p class="muted" style="margin:0;align-self:center">Enter a line to see hit rates.</p>'; return; }
  const hit=xs=>{const n=xs.length, o=xs.filter(x=>x.v>line).length; return {n,o,pct:n?o/n:null};};
  const all=hit(vals), last5=hit(vals.slice(0,5));
  const g=x=>{const t=c.opp(x.r); return t&&c.def?dGrade(t.rank,c.def.n):null;};
  const tough=hit(vals.filter(x=>'AB'.includes(g(x)||'-'))), soft=hit(vals.filter(x=>'DF'.includes(g(x)||'-')));
  const fmt=h=>h.n?`${h.o} of ${h.n}`:'no games';
  const cls=h=>h.pct==null?'':h.pct>=0.6?'good':h.pct<=0.4?'bad':'';
  html+=box('Over '+line,pctTxt(all.pct),fmt(all),cls(all))+box('Last 5',pctTxt(last5.pct),fmt(last5),cls(last5))+box('vs tough D (A–B)',pctTxt(tough.pct),fmt(tough),cls(tough))+box('vs soft D (D–F)',pctTxt(soft.pct),fmt(soft),cls(soft));
  html+=`<div class="tile"><div class="k">Edge vs line</div><div class="v ${wavg>line?'good':'bad'}" style="font-size:22px">${(wavg-line>=0?'+':'')+(wavg-line).toFixed(1)}</div><div class="s">weighted avg − line</div></div>`;
  out.innerHTML=html;
}
function propChart(c,i,vals,line,wavg,labOverride,elId){
  const el=$(elId||'propChart'); if(!el) return;
  const games=[...vals].reverse(); /* oldest → newest, left to right */
  const hasLine=!isNaN(line);
  const max=Math.max(...games.map(x=>x.v),hasLine?line:0,1)*1.12;
  const lab=labOverride!=null?labOverride:($('propStat')&&$('propStat').selectedOptions[0]?$('propStat').selectedOptions[0].textContent:'');
  const over=hasLine?vals.filter(x=>x.v>line).length:null;
  const last5=vals.slice(0,5); const l5avg=last5.reduce((s,x)=>s+x.v,0)/last5.length;
  const fmtV=v=>Number.isInteger(v)?v:v.toFixed(1);
  const bars=games.map(x=>{const cls=!hasLine?'':x.v>line?'over':x.v<line?'under':'push'; const hpct=Math.max(2,x.v/max*100);
    return `<div class="pc-col"><div class="pc-bar ${cls}" style="height:${hpct}%" title="${esc(lab)} ${fmtV(x.v)}"></div></div>`;}).join('');
  const labels=games.map(x=>{const r=x.r; const t=c.opp(r); const gr=t&&c.def?dGrade(t.rank,c.def.n):'';
    const opp=(r.atVs==='@'?'@':'')+(r.opp&&r.opp.abbreviation||'');
    const dt=r.date?new Date(r.date).toLocaleDateString([], {month:'numeric',day:'numeric'}):'';
    return `<div class="pc-lab"><b>${fmtV(x.v)}</b><span>${esc(opp)}</span><span class="muted">${esc(dt)}</span>${gr?`<span class="pc-gr ${'AB'.includes(gr)?'good':'DF'.includes(gr)?'bad':''}">${gr} D</span>`:''}</div>`;}).join('');
  el.innerHTML=`<div class="pchart">
    <div class="pc-head"><div><span class="pc-big">${hasLine?fmtV(line):'—'}</span> <span class="pc-stat">${esc(lab)}</span></div><div class="pc-over">${hasLine?`${over} of ${vals.length} over`:'Enter a line'}</div></div>
    <div class="pc-scroll"><div class="pc-inner"><div class="pc-plot">${hasLine?`<div class="pc-line" style="bottom:${line/max*100}%"><span>${fmtV(line)}</span></div>`:''}${bars}</div><div class="pc-labels">${labels}</div></div></div>
    <div class="pc-foot"><b>${l5avg.toFixed(1)}</b> avg last ${last5.length} · <b>${wavg.toFixed(1)}</b> opp-weighted · ${vals.length} games</div></div>`;
  const sc=el.querySelector('.pc-scroll'); if(sc) sc.scrollLeft=sc.scrollWidth;
}
document.addEventListener('input',e=>{ if(e.target&&(e.target.id==='propLine'||e.target.id==='propStat')) propCalc(); });
document.addEventListener('change',e=>{ if(e.target&&e.target.id==='propStat') propCalc(); });

/* ---------- ★ Today: every Best Pick across sports ---------- */
/* ---------- Multiview: pin games from any sport into one live page ---------- */
S.mv=(()=>{ try{ const a=JSON.parse(store.get('mv')||'[]'); const cut=ymd(new Date(Date.now()-36*36e5)); return Array.isArray(a)?a.filter(x=>x&&x.lg&&x.id&&LEAGUES[x.lg]&&x.d>=cut):[]; }catch(e){ return []; } })();
S.mvEv={};
function mvSave(){ store.set('mv',JSON.stringify(S.mv)); S.mvDirty=true; mvSyncSoon(); }
/* Dec 15 2026 (the owner): Multiview -> Android widget. The list (teams, start time, model pick; no scores) is posted to a
   public ntfy.sh topic that only this dashboard and the widget use. Anyone with the topic name could read the game
   list, nothing else. Posted when the list changes, when team names fill in, and every 6 h so ntfy's 12 h cache keeps it. */
const MV_SYNC='https://ntfy.sh/mgc-mv-4rjygvdfruerc6';
function mvGame(x){ const c=[[S.mvEv[x.lg+'|'+x.id],g=>g.mvAt||0],[x.lg===S.league?S.events.find(g=>g.id===x.id):null,()=>+S.last||0],[((S.home&&S.home.ev&&S.home.ev[x.lg])||[]).find(g=>g.id===x.id),()=>S.home.at[x.lg]||0]].filter(a=>a[0]); return c.length?c.sort((a,b)=>b[1](b[0])-a[1](a[0]))[0][0]:null; }   // the newest copy: Multiview's own stops when you leave the page
function mvSyncSoon(){ clearTimeout(S.mvSyncT); S.mvSyncT=setTimeout(mvSync,1500); }
async function mvSync(){
  try{
    if(!S.mv.length&&!S.mvDirty) return;   // Jan 1 2027: a device with nothing picked was wiping the widget's list on every visit
    const games=S.mv.map(x=>{ const g=mvGame(x), L=LEAGUES[x.lg]; const o={lg:x.lg,id:x.id,d:x.d,p:L&&L.path};
      if(g){ const tm=t=>({id:String(t.id||''),ab:t.abbr||t.short||'',nm:t.short||t.name||t.abbr||'',c:t.color||''});
        o.t=+g.date; o.a=tm(g.away); o.h=tm(g.home); const pk=findPick(g,x.lg); if(pk&&pk.pick){ o.pk=pk.pick; o.pw=Math.round(+pk.win)||null; } }
      return o; });
    const body=JSON.stringify({v:1,games}), last=store.get('mvsync')||'', lastAt=+store.get('mvsyncat')||0;
    if(body===last&&Date.now()-lastAt<6*36e5) return;
    const r=await fetch(MV_SYNC,{method:'POST',body:JSON.stringify({v:1,at:Date.now(),games})});
    if(r.ok){ S.mvDirty=false; store.set('mvsync',body); store.set('mvsyncat',String(Date.now())); }
  }catch(e){}
}
setTimeout(mvSyncSoon,8000);
function mvHas(lg,id){ return S.mv.some(x=>x.lg===lg&&x.id===id); }
function mvBtn(lg,g){ const on=mvHas(lg,g.id); return `<button class="mvbtn" type="button" data-mv="${lg}|${g.id}|${ymd(g.date)}" aria-pressed="${on}" title="${on?'Remove from':'Add to'} Multiview">${on?'✓ Multiview':'+ Multiview'}</button>`; }
document.addEventListener('click',e=>{
  const t=e.target.closest('[data-mv],[data-mvx],[data-mvclear]'); if(!t) return;
  e.stopPropagation();
  if(t.dataset.mvclear){ S.mv=t.dataset.mvclear==='all'?[]:S.mv.filter(x=>{const g=S.mvEv[x.lg+'|'+x.id]; return !(g&&g.state==='post');}); mvSave(); render(); return; }
  const [lg,id,d]=(t.dataset.mv||t.dataset.mvx).split('|');
  if(mvHas(lg,id)) S.mv=S.mv.filter(x=>!(x.lg===lg&&x.id===id)); else S.mv.push({lg,id,d:d||ymd(new Date())});
  mvSave();
  if(S.league==='mv'){ renderMV(); loadMV(true); } else if(S.league==='home') renderHome(); else { const g=S.events.find(x=>x.id===id); if(g) repaint(id); } $('tabs').innerHTML=menuHTML(); nxChrome(); setCurLbl();
});
/* Jan 1 2027: Multiview keeps ESPN's pace too (nextDue). Each sport and each game's details land on their own, an older copy never replaces a
   newer one, and the heartbeat can't be stopped by an error or a sleeping phone. */
const MVG={}, MVS={};   // one entry per scoreboard (sport and day) and per game: nx = next ask, fl = when the request out now was sent (after 6 s it is asked again), got = the newest answer's send time
async function mvBoard(lg,d){
  const k=lg+'|'+d, o=MVG[k]||(MVG[k]={nx:0,ok:0}); if(o.fl&&Date.now()-o.fl<6000) return; const t0=o.fl=Date.now(), L=LEAGUES[lg], ask=dt=>{ const q=new URLSearchParams(L.params||{}); q.set('dates',dt); return getJSON(API+L.path+'/scoreboard?'+q,20000); };
  const take=data=>{ const at=data.savedAt||t0; for(const ev of (data.events||[]).filter(e=>mvHas(lg,e.id)).map(norm)){ const was=S.mvEv[lg+'|'+ev.id]; if(was&&(was.mvAt||0)>at) continue; ev.mvAt=at; liveFix(ev); S.mvEv[lg+'|'+ev.id]=ev; } };
  try{ const data=await ask(d); take(data); if(t0>=(o.got||0)){ o.got=t0; o.nx=nextDue(data); } if(!data.savedAt) S.mvLast=Date.now();
    if(S.mv.some(x=>x.lg===lg&&x.d===d&&!(data.events||[]).some(e=>e.id===x.id))){ const nd=parseYmd(d); nd.setDate(nd.getDate()+1); take(await ask(ymd(nd))); }   // a late game can sit on ESPN's next-day scoreboard
  }catch(e){ o.nx=Math.max(o.nx,Date.now()+5000); }
  if(o.fl===t0) o.fl=0; mvDraw();
}
async function mvSum(x,g){   // play by play: situation and win chance
  const k=x.lg+'|'+x.id, o=MVS[k]||(MVS[k]={nx:0}); if(o.fl&&Date.now()-o.fl<6000) return; const t0=o.fl=Date.now();
  try{ const d=await getJSON(API+LEAGUES[x.lg].path+'/summary?event='+g.id,15000), sm=await parseSum(d,x.lg); if(t0<(o.got||0)) return; o.got=t0; o.nx=nextDue(d); sm.nx=o.nx; S.sum[g.id]=sm; const c=S.mvEv[k]; if(c) liveFix(c); }catch(e){ o.nx=Date.now()+5000; }
  if(o.fl===t0) o.fl=0; mvDraw();
}
let mvDrawT=null; function mvDraw(){ if(mvDrawT) return; mvDrawT=setTimeout(()=>{ mvDrawT=null; if(Date.now()-homePress<3000){ mvDraw(); return; } if(S.league==='mv') renderMV(); },150); }
function mvTick(force){
  if(document.hidden||S.league!=='mv') return; const now=Date.now(), soon=now+15*60000, by={};
  for(const x of S.mv){ const g=S.mvEv[x.lg+'|'+x.id], hot=!g||g.state==='in'||(g.state==='pre'&&g.date<soon&&now-g.date<3*36e5); by[x.lg+'|'+x.d]=by[x.lg+'|'+x.d]||hot;
    if(g&&g.state==='in'&&now>=((MVS[x.lg+'|'+x.id]||{}).nx||0)) mvSum(x,g); }
  for(const k in by){ const o=MVG[k]; if(!o||force||(by[k]?now>=o.nx:now-(o.ok||0)>=120000)){ const [lg,d]=k.split('|'); (MVG[k]=o||{nx:0}).ok=now; mvBoard(lg,d); } }
}
function loadMV(force){ setTimeout(mvSyncSoon,4000); mvTick(force); }
setInterval(mvTick,500,false);
function mvWake(){ if(document.hidden) return; const old=Date.now()-3000; for(const m of [MVG,MVS]) for(const k in m){ if(m[k].fl&&m[k].fl<old) m[k].fl=0; } mvTick(); }
document.addEventListener('visibilitychange',mvWake); window.addEventListener('pageshow',mvWake); window.addEventListener('online',mvWake);
function mvTile(x){
  const g=S.mvEv[x.lg+'|'+x.id];
  const headLoad=`<div class="g-top"><span class="g-tr"><span class="mv-lg">${esc(HLG[x.lg]||x.lg)}</span><span class="status">Loading…</span></span><button class="mvx" type="button" data-mvx="${x.lg}|${x.id}" aria-label="Remove from Multiview">✕</button></div>`;
  if(!g) return `<article class="game mv-tile">${headLoad}<div class="sk" style="margin:12px">Loading game…</div></article>`;
  // Build with the same pieces as card() so Multiview tiles carry the full model/projections/weather/injury readout.
  // Temporarily swap S.league so findPick/modelHTML read from this pin's league.
  const savedLg=S.league; S.league=x.lg;
  const p=findPick(g,x.lg); const o=g.odds||{};
  const status=g.state==='pre'?fmtKick(g.date):g.state==='in'?'Live'+(g.detail?' \u00b7 '+g.detail:''):g.detail;
  const line=kalshiLine(g,x.lg)||[o.details&&o.details!=='EVEN'?'Line '+o.details:o.details,o.overUnder?'O/U '+o.overUnder:''].filter(Boolean).join(' · ');
  const head=`<div class="g-top"><span class="status">${esc(status)}</span><span class="g-tr"><span class="mv-lg">${esc(HLG[x.lg]||x.lg)}</span>${g.tv?`<span class="muted">${esc(g.tv)}</span>`:''}<button class="mvx" type="button" data-mvx="${x.lg}|${x.id}" aria-label="Remove from Multiview">✕</button></span></div>`;
  const html=`<article class="game mv-tile s-${g.state}${g.state!=='post'&&topPlay(p)?' top':g.state!=='post'&&valuePlay(p,x.lg)?' val':''}" data-mvid="${x.id}">
    ${head}
    <div class="teams">${trow(g.away,g,p)}${trow(g.home,g,p)}</div>
    ${mvCardLive(x,g)}${sitHTML(g)}${wpHTML(g)}${liveProjHTML(g,p)}${alertsHTML(g)}${bowlHTML(g,S.league,p)}${modelHTML(g,p)}
    <div class="meta">${line?`<span>${esc(line)}</span>`:''}${wxText(g)}${injCount(g)}</div>
  </article>`;
  S.league=savedLg;
  return html;
}
/* Dec 13 2026 (the owner, after the SuperFan Sports app): Multiview rows/cards get a live strip per game.
   Football: mini field with team-color end zones, this drive's arrow from its start to the ball, the ball, the yellow
   line to gain, red-zone tint and a TOUCHDOWN / FIELD GOAL tag. Baseball: diamond with runners + count + outs.
   Basketball / hockey / soccer: ESPN win % bar in team colors. Then the last play on one line, and a footer with
   TV · weather · the model pick. Stats only. */
const MV_FX=a=>(8+Math.max(0,Math.min(100,a))*0.84).toFixed(2)+'%';
function mvFoot(g){
  const W=S.wx&&S.wx[g.id], wx=g.indoor?'Indoors':W?`${W.temp}°F ${wxWet(W)||W.sky||''}`.trim():g.wx&&g.wx.t!=null?`${g.wx.t}°F ${g.wx.d||''}`.trim():'';
  return [g.tv?`<span class="m2-tv">${esc(g.tv.split(',')[0])}</span>`:'',wx?`<span class="m2-wx">${esc(wx)}</span>`:''].filter(Boolean).join('');
}
function mvStrip(x,g){
  if(g.state!=='in') return '';
  const k=AR_KIND[x.lg], si=g.situation||{}, lp=si.lastPlay||{}, A=g.away, H=g.home, aid=String(A.id);
  if(k==='fb'){
    let ball=null; if(si.yardLine!=null&&!isNaN(+si.yardLine)) ball=100-(+si.yardLine);
    else { const pm=/^([A-Za-z&.]+)\s+(\d+)$/.exec(String(si.possessionText||'').trim()); if(pm&&si.possession){ const pt=String(si.possession)===aid?A:H, own=fbOwnSide(pm[1],pt,pt===A?H:A), ytez=own?100-(+pm[2]):+pm[2]; ball=String(si.possession)===aid?100-ytez:ytez; } else if(/^50$/.test(String(si.possessionText||'').trim())) ball=50; }
    const poss=si.possession!=null?String(si.possession):null, dir=poss===aid?1:-1, PT=poss?(poss===aid?A:H):null, col=PT?ledCol(PT):'#e2e8f0';
    let arr=''; const dv=lp.drive, lpt=lp.team&&String(lp.team.id);
    if(ball!=null&&dv&&dv.start&&dv.start.yardLine!=null&&poss&&lpt===poss){ const s0=100-(+dv.start.yardLine), lo=Math.min(s0,ball), w=Math.abs(ball-s0);
      if(w>=1) arr=`<i class="m2-arr ${dir>0?'r':'l'}" style="left:${MV_FX(lo)};width:${(w*0.84).toFixed(2)}%;--c:${col}"></i>`; }
    const fd=ball!=null&&si.distance!=null&&si.down>0?(/goal/i.test(si.downDistanceText||si.shortDownDistanceText||'')?(dir>0?100:0):ball+dir*(+si.distance)):null;
    const rz=!!si.isRedZone&&poss;
    const ty=String(lp.type&&lp.type.text||''), tag=+lp.scoreValue>0||/touchdown|field goal/i.test(ty)?(/touchdown/i.test(ty)?'TOUCHDOWN':/field goal/i.test(ty)?'FIELD GOAL':/safety/i.test(ty)?'SAFETY':''):'';
    const ez=(t,side)=>`<span class="m2-ez ${side}" style="background:${arCol(t.color)}">${esc(t.abbr||'')}</span>`;
    let lines=''; for(let a=10;a<100;a+=10) lines+=`<i class="m2-yl${a===50?' mid':''}" style="left:${MV_FX(a)}"></i>`;
    return { html:`<div class="m2-fld${rz?' rz':''}" role="img" aria-label="${esc((si.downDistanceText||'')+(PT?' · '+PT.abbr+' ball':''))}">${ez(A,'l')}${ez(H,'r')}${lines}${rz?`<i class="m2-rzz" style="left:${dir>0?MV_FX(80):MV_FX(0)};width:${(20*0.84).toFixed(2)}%"></i>`:''}${arr}${fd!=null?`<i class="m2-fd" style="left:${MV_FX(fd)}"></i>`:''}${ball!=null?`<i class="m2-ball" style="left:${MV_FX(ball)}"></i>`:''}</div>`, tag };
  }
  if(k==='bs'){
    const b=n=>si[n]?'on':'', dots=(n,m,c)=>Array.from({length:m},(_,i)=>`<i class="${i<(n||0)?c:''}"></i>`).join('');
    const who=[si.batter&&si.batter.athlete&&('AB '+(si.batter.athlete.shortName||'')),si.pitcher&&si.pitcher.athlete&&('P '+(si.pitcher.athlete.shortName||''))].filter(Boolean).join(' · ');
    return { html:`<div class="m2-bs"><svg viewBox="0 0 40 30" aria-label="Runners: ${[si.onFirst&&'1st',si.onSecond&&'2nd',si.onThird&&'3rd'].filter(Boolean).join(', ')||'bases empty'}"><rect x="15" y="2" width="10" height="10" transform="rotate(45 20 7)" class="${b('onSecond')}"/><rect x="27" y="12" width="10" height="10" transform="rotate(45 32 17)" class="${b('onFirst')}"/><rect x="3" y="12" width="10" height="10" transform="rotate(45 8 17)" class="${b('onThird')}"/></svg><div class="m2-cnt"><span>B ${dots(si.balls,4,'b')}</span><span>S ${dots(si.strikes,3,'s')}</span><span>O ${dots(si.outs,3,'o')}</span></div>${who?`<span class="m2-who">${esc(who)}</span>`:''}</div>`, tag:'' };
  }
  const pr=lp.probability; if(pr&&pr.homeWinPercentage!=null){ const h=Math.round(+pr.homeWinPercentage*100), a=100-h;
    return { html:`<div class="m2-wp"><span class="mono">${esc(A.abbr||'')} ${a}%</span><div class="m2-wpb"><i style="width:${a}%;background:${ledCol(A)}"></i><i style="width:${h}%;background:${ledCol(H)}"></i></div><span class="mono">${h}% ${esc(H.abbr||'')}</span></div>`, tag:'' }; }
  return { html:'', tag:'' };
}
function mvLastTxt(g){ const lp=(g.situation||{}).lastPlay; const t=lp&&lp.text; return g.state==='in'&&t?t:''; }
function mvRow2(x,o){
  const k=x.lg+'|'+x.id, g=(o&&o.g)||S.mvEv[k], open=S.mvOpen.has(k), OA=o&&o.home?'data-mvhopen':'data-mvopen';
  if(o&&o.g&&!S.mvEv[k]) S.mvEv[k]=o.g;
  const X=`<button class="mvx" type="button" data-mvx="${x.lg}|${x.id}" aria-label="Remove from Multiview">✕</button>`;
  if(!g) return `<div class="mvr m2"><div class="mvr-h m2h"><div class="m2-t"><div class="muted">Loading ${esc(HLG[x.lg]||x.lg)} game…</div></div></div>${X}</div>`;
  const savedLg=S.league; S.league=x.lg; const p=findPick(g,x.lg); S.league=savedLg;
  const si=g.state==='in'?(g.situation||{}):{}, kd=AR_KIND[x.lg], post=g.state==='post';
  const tr=t=>{ const lose=post&&t.winner===false&&(g.home.winner===true||g.away.winner===true), isP=p&&teamIs(p.pick,t), hasB=kd==='fb'&&si.possession!=null&&String(si.possession)===String(t.id);
    return `<div class="m2-tr${lose?' lose':''}">${t.logo?`<img src="${esc(t.logo)}" alt="" loading="lazy">`:`<span class="m2-ab" style="background:${arCol(t.color)}">${esc((t.abbr||'').slice(0,3))}</span>`}<span class="nm">${t.rank&&t.rank<=25?`<small>${t.rank}</small> `:''}${esc(t.short||t.name||t.abbr||'')}${hasB?'<i class="m2-pos" title="Has the ball"></i>':''}${isP?'<i class="pk" title="Model pick"></i>':''}</span><span class="m2-rec">${esc(t.record||'')}</span><b class="sc mono">${g.state==='pre'?'':esc(t.score??'')}</b></div>`; };
  const day=g.state==='pre'&&ymd(g.date)!==ymd(new Date())?g.date.toLocaleDateString([], {weekday:'short'})+' ':'';
  const clk=g.state==='in'?(/half/i.test(g.detail||'')?'Halftime':liveClock(g)):g.state==='pre'?day+g.date.toLocaleTimeString([], {hour:'numeric',minute:'2-digit'}):(/final/i.test(g.detail||'')?g.detail:'Final');
  const sub=g.state==='in'&&kd==='fb'&&si.shortDownDistanceText?[si.shortDownDistanceText,si.possessionText?'at '+si.possessionText:'']:g.state==='in'&&kd==='bs'&&si.outs!=null?[`${si.outs} out${si.outs===1?'':'s'}`]:[];
  const strip=mvStrip(x,g)||{html:'',tag:''}, last=mvLastTxt(g);
  // model chip
  let m='';
  if(p){ const pk=esc(p.pick&&(sideOf(p.pick,g)?(g[sideOf(p.pick,g)].abbr):p.pick));
    if(g.state==='in'){ const sw=sweat(g,p); m=sw?`<span class="m2-pick ${sw.cls||''}"><b>${pk}</b> ${Math.round(sw.wp*100)}%<em>${esc(sw.lab)}</em></span>`:`<span class="m2-pick"><b>${pk}</b> ${p.win}%</span>`; }
    else if(post){ const r=grade(g,p).su; m=`<span class="m2-pick ${r==='win'?'w':r==='loss'?'l':''}"><b>${pk}</b> ${r==='win'?'✓ hit':r==='loss'?'✗ miss':r==='push'?'push':''}</span>`; }
    else m=`<span class="m2-pick"><b>${pk}</b> ${p.win}%${p.best?' ★':''}${p.spreadPick?`<em>${esc(nxAbbrPick(p.spreadPick,g))}</em>`:''}</span>`; }
  const cls=`mvr m2 s-${g.state}${!post&&topPlay(p)?' top':!post&&valuePlay(p,x.lg)?' val':''}${si.isRedZone?' rzg':''}`;
  return `<div class="${cls}"><div class="mvr-h m2h" role="button" tabindex="0" ${OA}="${k}" aria-expanded="${open}">
    <div class="m2-t">${tr(g.away)}${tr(g.home)}</div>
    <div class="m2-st"><span class="m2-lg">${esc(HLG[x.lg]||x.lg)}</span><b class="${g.state==='in'?'lv':''}">${esc(clk)}</b>${sub.map(s=>`<span>${esc(s)}</span>`).join('')}${strip.tag?`<span class="m2-tag">${strip.tag}</span>`:''}</div>
    ${strip.html?`<div class="m2-strip">${strip.html}</div>`:''}
    ${last?`<p class="m2-last">${esc(last)}</p>`:''}
    <div class="m2-ft">${mvFoot(g)}${m}</div>
  </div>${X}${open?`<div class="mvr-x">${mvTile(x)}</div>`:''}</div>`;
}
function mvCardLive(x,g){
  const kd=AR_KIND[x.lg], st0=mvStrip(x,g)||{html:'',tag:''}, st=kd==='fb'||kd==='bs'?st0:{html:'',tag:''}, last=mvLastTxt(g), si=g.situation||{};   // cards already carry a live win % bar
  if(!st.html&&!last) return '';
  const dd=AR_KIND[x.lg]==='fb'&&si.downDistanceText?`<span class="m2-dd">${esc(si.downDistanceText)}</span>`:'';
  return `<div class="m2-card">${dd||st.tag?`<div class="m2-ch">${dd}${st.tag?`<span class="m2-tag">${st.tag}</span>`:''}</div>`:''}${st.html?`<div class="m2-strip">${st.html}</div>`:''}${last?`<p class="m2-last">${esc(last)}</p>`:''}</div>`;
}
S.mvView=(()=>{ try{ return store.get('mvView')||'rows'; }catch(e){ return 'rows'; } })();
S.mvOpen=new Set();
function mvRow(x){ return mvRow2(x); }
document.addEventListener('click',e=>{
  const v=e.target.closest('[data-mvview]'); if(v){ S.mvView=v.dataset.mvview; try{ store.set('mvView',S.mvView); }catch(_){} renderMV(); return; }
  const h=e.target.closest('[data-mvopen]'); if(!h||e.target.closest('.mvx')) return;
  const k=h.dataset.mvopen; if(S.mvOpen.has(k)) S.mvOpen.delete(k); else S.mvOpen.add(k); renderMV();
});
document.addEventListener('keydown',e=>{ const h=e.target.closest&&e.target.closest('[data-mvopen]'); if(h&&(e.key==='Enter'||e.key===' ')){ e.preventDefault(); h.click(); } });
function renderMV(){
  const el=$('hist');
  if(!S.mv.length){ el.innerHTML=`<div class="empty" style="margin-top:14px"><b>No games in Multiview yet.</b><br>Tap <b>+ Multiview</b> on any game card.</div>`; return; }
  const rank={in:0,pre:1,post:2};
  // live games first, and among those the tightest ones (closest to a coin flip for the model's pick)
  const tight=x=>{const g=S.mvEv[x.lg+'|'+x.id]; if(!g||g.state!=='in') return 9;
    const sw=sweat(g,findPick(g,x.lg)); if(sw) return Math.abs(sw.wp-0.5);
    const hs=parseFloat(g.home.score), as=parseFloat(g.away.score);
    return (isNaN(hs)||isNaN(as))?8:Math.min(7,Math.abs(hs-as)/40);};
  const list=[...S.mv].sort((a,b)=>{const A=S.mvEv[a.lg+'|'+a.id],B=S.mvEv[b.lg+'|'+b.id];
    return ((A?rank[A.state]:1)-(B?rank[B.state]:1))||(tight(a)-tight(b))||((A?A.date:0)-(B?B.date:0));});
  const anyPost=S.mv.some(x=>{const g=S.mvEv[x.lg+'|'+x.id]; return g&&g.state==='post';});
  el.innerHTML=`<div class="mv-tools"><span class="sub" style="margin:0">${S.mv.length} game${S.mv.length>1?'s':''} · live first, tightest on top</span>${anyPost?'<button class="fchip" type="button" data-mvclear="post">Clear finished</button>':''}<button class="fchip" type="button" data-mvclear="all">Clear all</button><span class="mvseg" style="margin-left:auto"><button type="button" data-mvview="rows" aria-pressed="${S.mvView!=='cards'}">☰ Rows</button><button type="button" data-mvview="cards" aria-pressed="${S.mvView==='cards'}">▦ Cards</button></span></div>${S.mvView==='cards'?`<div class="mv-grid">${list.map(mvTile).join('')}</div>`:`<div class="mvl">${list.map(mvRow).join('')}</div>`}`;
}

/* ================= extras: your picks · streaks · sweat · alerts · recap · slip ================ */
/* Everything here runs in the page and saves to this browser only. */

/* ---- 1. You vs the Model ---- */
S.my=(()=>{try{const o=JSON.parse(store.get('mypicks')||'{}');return (o&&typeof o==='object')?o:{};}catch(e){return {};}})();
function mySave(){ S._myCache=null; store.set('mypicks',JSON.stringify(S.my)); }
const myKey=(lg,id)=>lg+'|'+id;
function myGet(lg,id){ return S.my[myKey(lg,id)]||null; }
function myToggle(lg,g,side){
  const k=myKey(lg,g.id), cur=S.my[k];
  if(cur&&cur.res) return;
  if(cur&&cur.side===side) delete S.my[k];
  else S.my[k]={lg,side,d:ymd(g.date),away:g.away.abbr||g.away.short||'',home:g.home.abbr||g.home.short||'',team:((side==='home'?g.home:g.away).abbr)||'',fav:favSide(g)};
  mySave();
}
// the Vegas favorite at pick time: ESPN's favorite flag, else the shorter moneyline, else the spread
function favSide(g){ const o=g.odds||{}, h=o.homeTeamOdds||{}, a=o.awayTeamOdds||{};
  if(h.favorite===true) return 'home'; if(a.favorite===true) return 'away';
  const hm=parseFloat(h.moneyLine), am=parseFloat(a.moneyLine); if(!isNaN(hm)&&!isNaN(am)&&hm!==am) return hm<am?'home':'away';
  const hs=homeSpreadFrom(o.details,g); return hs==null||hs===0?null:hs<0?'home':'away'; }
/* grade a saved pick the moment we see a final, and keep the result */
function myCheck(lg,g){
  const m=myGet(lg,g.id); if(!m) return null;
  if(!m.res&&g.state==='post'){
    const hs=parseFloat(g.home.score), as=parseFloat(g.away.score);
    if(!isNaN(hs)&&!isNaN(as)){
      const mine=m.side==='home'?hs:as, opp=m.side==='home'?as:hs;
      m.res=mine>opp?'W':mine<opp?'L':'P';
      if(m.fav&&hs!==as) m.vres=(m.fav==='home')===(hs>as)?'W':'L';
      m.final=(g.away.abbr||'')+' '+as+'-'+(g.home.abbr||'')+' '+hs;
      const p=findPick(g,lg);
      if(p){ const sd=sideOf(p.pick,g), r=grade(g,p);
        m.mres=r.su==='win'?'W':r.su==='loss'?'L':'P'; m.agree=sd?(sd===m.side):null; m.mpick=p.pick; }
      mySave();
    }
  }
  return m;
}
function myStats(){
  if(S._myCache) return S._myCache;
  const vals=Object.values(S.my);
  const all=vals.filter(m=>m.res==='W'||m.res==='L');
  const cnt=rs=>({w:rs.filter(r=>r.res==='W').length,l:rs.filter(r=>r.res==='L').length,n:rs.length});
  const mod=rs=>{const x=rs.filter(r=>r.mres==='W'||r.mres==='L'); return {w:x.filter(r=>r.mres==='W').length,l:x.filter(r=>r.mres==='L').length,n:x.length};};
  const fade=all.filter(m=>m.agree===false);
  const veg=rs=>{const x=rs.filter(r=>r.vres==='W'||r.vres==='L'); return {w:x.filter(r=>r.vres==='W').length,l:x.filter(r=>r.vres==='L').length,n:x.length};};
  // weekly trophy (Mon-Sun): most wins on your picked games, you vs the model's pick in the same games
  const wk=d=>{ const x=new Date(+d.slice(0,4),+d.slice(4,6)-1,+d.slice(6,8)); x.setDate(x.getDate()-((x.getDay()+6)%7)); return ymd(x); };
  const weeks={}; for(const m of all){ (weeks[wk(m.d)]=weeks[wk(m.d)]||[]).push(m); }
  const thisWk=wk(ymd(new Date())), troph={you:0,model:0,tie:0};
  const wkRes=Object.entries(weeks).map(([w,rs])=>{ const y=cnt(rs), md=mod(rs), who=y.w>md.w?'you':md.w>y.w?'model':'tie'; if(w!==thisWk) troph[who]++; return {w,you:y,model:md,vegas:veg(rs),who}; });
  S._myCache={n:all.length,pending:vals.filter(m=>!m.res).length,you:cnt(all),model:mod(all),vegas:veg(all),
    agree:cnt(all.filter(m=>m.agree===true)),fade:cnt(fade),fadeModel:mod(fade),week:wkRes.find(x=>x.w===thisWk)||null,trophies:troph};
  return S._myCache;
}
function myPanelHTML(){
  const st=myStats(); const pct=r=>r.n?Math.round(r.w/r.n*100)+'%':'—';
  const rc=r=>r.n?r.w+'-'+r.l:'—';
  if(!st.n&&!st.pending) return `<div class="panel"><h3>You vs the model</h3><p class="sub">Tap <b>+</b> next to a team on an upcoming game to make your own pick.</p></div>`;
  return `<div class="panel"><h3>You vs the model</h3><p class="sub">Your own picks, graded the same way as the model's. ${st.pending?st.pending+' still waiting on a final.':''}</p>
  <p class="sub">🏆 Weekly trophies: <b>You ${st.trophies.you}</b> · Model ${st.trophies.model}${st.trophies.tie?` · ${st.trophies.tie} tied`:''}${st.week?` · this week ${st.week.you.w}–${st.week.you.l} vs the model's ${st.week.model.w}–${st.week.model.l}`:''}</p>
  <div class="tbl"><table class="btable"><thead><tr><th></th><th>You</th><th>Hit</th><th>Model, same games</th><th>Hit</th></tr></thead><tbody>
  <tr><td>All your picks</td><td>${rc(st.you)}</td><td class="pct">${pct(st.you)}</td><td>${rc(st.model)}</td><td class="pct">${pct(st.model)}</td></tr>
  <tr><td>Vegas favorite, same games</td><td>${rc(st.vegas)}</td><td class="pct">${pct(st.vegas)}</td><td>—</td><td>—</td></tr>
  <tr><td>Agreed with the model</td><td>${rc(st.agree)}</td><td class="pct">${pct(st.agree)}</td><td>—</td><td>—</td></tr>
  <tr><td>Went against it</td><td>${rc(st.fade)}</td><td class="pct">${pct(st.fade)}</td><td>${rc(st.fadeModel)}</td><td class="pct">${pct(st.fadeModel)}</td></tr>
  </tbody></table></div></div>`;
}

/* ---- 2. streaks and heat check ---- */
function heatRows(){
  if(S._heatRows) return S._heatRows;
  let rows=[];
  try{ rows=((S.hRows&&S.hRows.length)?S.hRows:baseHistory()).filter(r=>r.res==='W'||r.res==='L'); }catch(e){ rows=[]; }
  S._heatRows=rows; return rows;
}
// Dec 12 2026: ★ = value pick (a model-vs-line gap that has paid), graded against the spread at the pick-time number.
function starRows(rows){ return rows.filter(r=>r.best&&(r.ats==='W'||r.ats==='L'||(r.lg==='ufc'&&(r.res==='W'||r.res==='L')))).map(r=>Object.assign({},r,{res:r.lg==='ufc'?r.res:r.ats})); }   // UFC ★ is a moneyline bet
function starRec(rows){ const s=starRows(rows), w=s.filter(r=>r.res==='W').length; return {w,l:s.length-w,n:s.length,pct:s.length?w/s.length:null}; }
function streakOf(rows){
  const s=[...rows].sort((a,b)=>a.date<b.date?-1:a.date>b.date?1:0);
  let run=0,sign=0,best=0,worst=0;
  for(const r of s){ const w=r.res==='W'?1:-1; if(w===sign) run++; else {sign=w;run=1;}
    if(sign>0) best=Math.max(best,run); else worst=Math.max(worst,run); }
  return {run,sign,best,worst,n:s.length};
}
function streakHTML(rows){
  if(!rows||!rows.length) return '';
  const a=streakOf(rows), b=streakOf(starRows(rows));
  const word=s=>s.sign>0?'win':'loss';
  const box=(k,v,cls,sub)=>`<div class="stk ${cls||''}"><div class="k">${k}</div><div class="v">${v}</div>${sub?`<div class="k" style="margin-top:3px;text-transform:none;letter-spacing:0">${sub}</div>`:''}</div>`;
  return `<div class="streaks">
   ${box('Current run',a.run?`${a.run} ${word(a)}${a.run>1?'es':''}`.replace('losses','losses').replace('wines','wins'):'—',a.sign>0?'hot':a.sign<0?'cold':'')}
   ${box('Longest win streak',a.best||'—','', 'all picks')}
   ${box('\u2605 Value picks run (ATS)',b.run?`${b.run} ${word(b)}${b.run>1?'es':''}`.replace('wines','wins'):'—',b.sign>0?'hot':b.sign<0?'cold':'','longest '+(b.best||0))}
  </div>`;
}


/* ---- the model's own line: what the spread would be if the model set it ----
   Shown next to the real line, never instead of it. Positive margin = home team favored. */
function modelMargin(g,p){
  if(!p) return null;
  if(Array.isArray(p.proj)&&p.proj.length===2&&p.proj[0]!=null&&p.proj[1]!=null){
    const a=parseFloat(p.proj[0]), h=parseFloat(p.proj[1]);
    if(!isNaN(a)&&!isNaN(h)) return h-a;
  }
  // college football publishes one margin, from the pick's point of view
  if(p.margin!=null&&!isNaN(p.margin)){ const sd=sideOf(p.pick,g); if(!sd) return null;
    return sd==='home'?Math.abs(+p.margin):-Math.abs(+p.margin); }
  return null;
}
function parseLine(txt,g){
  const t=String(txt||'').trim(); if(!t) return null;
  if(/^(pk|pick|even)$/i.test(t)) return 0;
  const m=t.match(/^(.*\S)\s+([+-]?\d+(?:\.\d+)?)$/); if(!m) return null;
  const n=parseFloat(m[2]); if(isNaN(n)||Math.abs(n)>=60) return null;   // a moneyline (hockey/soccer "BOS -166"), not a spread
  const sd=sideOf(m[1],g); if(!sd) return null;
  return sd==='home'?-n:n;
}
function fmtSpread(M,away,home){
  const a=Math.abs(M);
  if(a<0.05) return 'PK';
  return esc(M>0?home:away)+' -'+a.toFixed(1);
}
function modelLine(g,p){
  if(LEAGUES[S.league]&&LEAGUES[S.league].soccer) return null;   // Dec 16 2026: soccer is priced 3-way (home/draw/away), no point spread
  const M=modelMargin(g,p); if(M==null) return null;
  const away=(p&&p.away)||g.away.abbr||g.away.short||'', home=(p&&p.home)||g.home.abbr||g.home.short||'';
  let mk=parseLine(p&&lineTx(S.league,g,p),g); if(mk==null) mk=parseLine((g.odds||{}).details,g);
  return {M,market:mk,txt:fmtSpread(M,away,home),mtxt:mk==null?null:fmtSpread(mk,away,home),
          diff:mk==null?null:M-mk,away,home};
}

/* ---- 3. sweat meter ---- */
function sweat(g,p){
  if(!p||g.state!=='in') return null;
  const sd=sideOf(p.pick,g); if(!sd) return null;
  const hs=parseFloat(g.home.score), as=parseFloat(g.away.score);
  const s=S.sum[g.id]; let wp=null, exact=false;
  if(s&&s.wp&&s.wp.length){ const h=s.wp[s.wp.length-1]; if(h!=null){ wp=sd==='home'?h:1-h; exact=true; } }
  let marg=null;
  if(!isNaN(hs)&&!isNaN(as)) marg=sd==='home'?hs-as:as-hs;
  if(wp==null){ if(marg==null) return null; wp=1/(1+Math.exp(-marg/7)); }
  // if ESPN's number is stale and flatly contradicts a big lead, trust the scoreboard
  if(exact&&marg!=null&&Math.abs(marg)>=12&&((marg>0&&wp<.5)||(marg<0&&wp>.5))){ wp=1/(1+Math.exp(-marg/7)); exact=false; }
  const t=wp>=.92?['Cruising','sw-ok']:wp>=.72?['Comfortable','sw-ok']:wp>=.45?['Sweating','sw-warn']:wp>=.18?['In trouble','sw-bad']:['Need a miracle','sw-bad'];
  return {wp,marg,lab:t[0],cls:t[1],side:sd,exact};
}
function sweatChip(g,p){
  const sw=sweat(g,p); if(!sw) return '';
  return `<span class="sweat ${sw.cls}" title="Live chance the model's pick holds up${sw.exact?'':' (estimated from the score)'}">${esc(sw.lab)} \u00b7 ${Math.round(sw.wp*100)}%</span>`;
}

/* ---- 4. upset alerts ---- */
function favOf(g){
  const o=g.odds||{}; const m=String(o.details||'').trim().match(/^(.*\S)\s+([+-]?\d+(?:\.\d+)?)$/);
  if(!m) return null; const n=parseFloat(m[2]); if(!(n<0)) return null;
  const sd=sideOf(m[1],g); return sd?{side:sd,size:Math.abs(n)}:null;
}
function isLate(g){
  const d=String(g.detail||'').toLowerCase();
  return /halftime|2nd half|3rd quarter|4th quarter|overtime|\bot\b|\b(7th|8th|9th|10th|11th|12th)\b/.test(d);
}
function buildAlerts(evs,lg){
  const out=[]; const nm=t=>esc(t.abbr||t.short||t.name||'');
  for(const g of evs){
    if(g.state!=='in') continue;
    const hs=parseFloat(g.home.score), as=parseFloat(g.away.score); if(isNaN(hs)||isNaN(as)) continue;
    const late=isLate(g), p=findPick(g,lg);
    if(p&&p.best){ const sw=sweat(g,p);
      if(sw&&sw.wp<.42&&(sw.marg==null||sw.marg<=2)&&(late||sw.wp<.30))
        out.push({sev:2+(1-sw.wp),cls:'al-bad',id:g.id,txt:`\u2605 ${esc(p.pick)} is in trouble \u2014 ${nm(g.away)} ${as}, ${nm(g.home)} ${hs} \u00b7 ${esc(g.detail)}`});
    }
    const f=favOf(g);
    if(f&&f.size>=5&&late){
      const dogT=f.side==='home'?g.away:g.home, favT=f.side==='home'?g.home:g.away;
      const ds=f.side==='home'?as:hs, fs=f.side==='home'?hs:as;
      if(ds>fs) out.push({sev:1+Math.min(f.size,20)/20,cls:'al-up',id:g.id,txt:`Upset alert \u2014 ${nm(dogT)} ${ds}, ${nm(favT)} ${fs} (${f.size}-point dog in front) \u00b7 ${esc(g.detail)}`});
    }
  }
  const seen=new Set();
  return out.sort((a,b)=>b.sev-a.sev).filter(x=>{ if(seen.has(x.id)) return false; seen.add(x.id); return true; }).slice(0,4);
}
function renderAlerts(){
  const el=$('alerts'); if(!el) return;
  const a=buildAlerts(S.events,S.league);
  el.innerHTML=a.map(x=>`<button class="alert ${x.cls}" type="button" data-jump="${x.id}">${x.txt}</button>`).join('');
}

/* ---- 5. last night's recap ---- */
function recapData(){
  const rows=heatRows(); if(!rows.length) return null;
  const today=ymd(new Date());
  const d=[...new Set(rows.map(r=>r.date))].filter(x=>x<today).sort().pop(); if(!d) return null;
  const rs=rows.filter(r=>r.date===d); if(!rs.length) return null;
  const w=rs.filter(r=>r.res==='W').length;
  const b=starRows(rs), bw=b.filter(r=>r.res==='W').length;
  const at=rs.filter(r=>r.ats==='W'||r.ats==='L'), aw=at.filter(r=>r.ats==='W').length;
  const key=r=>(r.vegas!=null&&!isNaN(r.vegas))?r.vegas:r.win;
  const wins=rs.filter(r=>r.res==='W'), losses=rs.filter(r=>r.res==='L');
  const best=wins.length?wins.reduce((x,y)=>key(x)<=key(y)?x:y):null;
  const worst=losses.length?losses.reduce((x,y)=>x.win>=y.win?x:y):null;
  const lgs=[...new Set(rs.map(r=>r.lg))].map(lg=>{const z=rs.filter(r=>r.lg===lg); return {lg,w:z.filter(r=>r.res==='W').length,n:z.length};});
  return {d,n:rs.length,w,l:rs.length-w,b:b.length,bw,ats:[aw,at.length-aw],best,worst,lgs};
}
function recapHTML(){
  const r=recapData(); if(!r) return '';
  if(store.get('recapOff')===r.d) return '';
  const line=(lab,x)=>x?`<li><span class="rc-k">${lab}</span><b>${esc(x.pick)}</b> ${x.win}%${x.vegas!=null?` <span class="muted">(Vegas ${x.vegas}%)</span>`:''} <span class="muted">\u00b7 ${esc(x.away)} @ ${esc(x.home)}${x.final?' \u00b7 '+esc(x.final):''}</span></li>`:'';
  const day=new Date(r.d+'T12:00:00').toLocaleDateString([], {weekday:'long',month:'short',day:'numeric'});
  const yd=new Date(Date.now()-864e5); const ttl=r.d.replace(/-/g,'')===ymd(yd)?'Yesterday':new Date(r.d+'T12:00:00').toLocaleDateString([], {weekday:'short',month:'short',day:'numeric'});
  return `<details class="recap"${S.rcOpen?' open':''}><summary><span>${ttl}</span> <b>${r.w}\u2013${r.l}</b><small>${r.lgs.map(x=>`${HLG[x.lg]||x.lg} ${x.w}\u2013${x.n-x.w}`).join(', ')}</small></summary>
  <div class="rc-row"><span class="muted">${esc(day)}, straight up${r.b?` \u00b7 \u2605 ${r.bw}\u2013${r.b-r.bw}`:''}</span></div>
  <ul class="rc-list">${line('Best call',r.best)}${line('Worst miss',r.worst)}</ul>
  <button class="rc-x" type="button" data-recap="${r.d}">Hide until the next one</button></details>`;
}

/* ---- 6. parlay slip (play money) ---- */
 if(!S.stEv) S.stEv={}; if(!S.mvEv) S.mvEv={};
/* a price the book is actually offering, typed in American form */
/* no 1-in-500 legs: books cut them off too */
/* either side of a game can go on the slip. The model prices its own pick, so the
   other side is that number flipped; a side the model says nothing about carries no
   price until you type your book's odds next to it. */
// Dec 4 2026: the Play-money slip is switched off. Its tab is gone, so every "add to slip" button is
// hidden too. The slip code stays in place; set SLIP_OFF=false (and restore the menu item) to bring it back.
S.plog=S.plog||{};
/* pull each prop player's game log once: it settles the leg and lets two props on
   the same player be judged on how often they have actually landed together */
/* how often two props on the same player have landed in the SAME game */


/* ---- shared click handling for everything above ---- */
document.addEventListener('click',e=>{
  const t=e.target.closest('[data-my],[data-recap],[data-jump]');
  if(!t) return;
  e.stopPropagation();
  if(t.dataset.my){ const [lg,id,side]=t.dataset.my.split('|');
    const g=(S.events||[]).find(x=>x.id===id)||S.mvEv[lg+'|'+id]||S.stEv[lg+'|'+id];
    if(g){ myToggle(lg,g,side); if(S.league==='mv') renderMV(); else if(S.league==='stars') renderStars(); else repaint(id); } return; }
  if(t.dataset.recap){ store.set('recapOff',t.dataset.recap); if(S.league==='stars') renderStars(); else render(); return; }
  if(t.dataset.jump){ const id=t.dataset.jump; if(!S.open.has(id)){ S.open.add(id); const g=S.events.find(x=>x.id===id); repaint(id);
      if(g){ const tok=S.token; Promise.all([loadSummary(g),loadWx(g)]).then(()=>{ if(tok===S.token){ repaint(id); renderAlerts(); } }); } }
    const el=document.querySelector('[data-id="'+id+'"]'); if(el) el.scrollIntoView({behavior:'smooth',block:'center'}); return; }
});

/* ===== Props workbench (player prop research tab) ===== */


/* next (or current) game for a team: today's scoreboard first, then the team schedule */

async function propRoster(lg,teamId){
  if(!teamId) return null;
  const k=lg+'|'+teamId; const c=S.ros[k]; if(c&&Date.now()-c.t<4*3600000) return c.v;
  try{
    const d=await getJSON(API+LEAGUES[lg].path+'/teams/'+teamId+'/roster',15000);
    const out=[];
    const push=a=>{ if(!a||!a.displayName) return; const inj=(a.injuries||[])[0]||null;
      out.push({name:a.displayName,pos:val(a,'position','abbreviation')||val(a,'position','displayName')||'',num:String(a.jersey||'').replace('#',''),
        st:inj?(inj.status||val(inj,'type','description')||''):'',note:inj?(val(inj,'details','type')||inj.longComment||inj.shortComment||''):''}); };
    (d.athletes||[]).forEach(g=>{ if(g&&Array.isArray(g.items)) g.items.forEach(push); else push(g); });
    const v=out.length?out:null; S.ros[k]={t:Date.now(),v}; return v;
  }catch(e){ return null; }
}


/* chance this player goes over (or under) a line.
   Two readings: how often he has actually done it, and a normal curve around his
   opponent-weighted average using his own game-to-game spread. Blended, because a
   10-game hit rate alone is jumpy and a normal curve alone ignores his real shape. */
function normCdf(z){ const t=1/(1+0.2316419*Math.abs(z));
  const d=0.3989423*Math.exp(-z*z/2);
  let pr=d*t*(0.3193815+t*(-0.3565638+t*(1.781478+t*(-1.821256+t*1.330274))));
  return z>0?1-pr:pr; }

/* the three stats that matter for this player's sport and position */

/* the grade to show for a given stat: the per-category split when the model has one */



/* default line = just above his median, so the page is live the moment it opens */
/* repaint only the parts that depend on the stat + line, so typing or dragging keeps focus */
/* =====================================================================================
   Player props v2 (Dec 4 2026): combined stats, alternate-line ladder, range of outcomes,
   trend & role, full splits, auto-written insights, defense by position, with/without
   teammates, live tracking and a saved-props watchlist. Built on ESPN game logs plus the
   daily "Player Splits" job (data/<lg>_dvp.json, data/<lg>_played.json; NBA and NFL).
   ===================================================================================== */

/* daily Player Splits data (NBA + NFL) */
S.pdata=S.pdata||{};

/* small helpers */


/* Lines: alternate-line ladder */
/* Lines: range of outcomes */

/* Splits: every split with hit rate at the current line */

/* Trend & role: game-by-game with a rolling average, plus his opportunity (minutes, shots, targets, carries) */

/* Matchup: team defense effect (existing), defense by position, his history vs this opponent */

/* Teammates: his numbers with and without each regular teammate */

/* Quick read: the handful of facts worth knowing before betting it */

/* Live: his current number in tonight's game, against your line */
S.liveBox=S.liveBox||{};

/* ---------- saved-props watchlist (this device) ---------- */

/* =====================================================================================
   Dec 12 2026: dashboard <-> Streak Board. Both sites live on kfarris85.github.io, so they share this
   browser's localStorage: saved props mirror both ways ('mgc_watch' here, 'sb.my' on the Streak Board),
   and the Streak Board's export (streak-board/data/streaks.json, every 2 h: every prop on its board)
   feeds the Player props page, the Prop spotlight and the Parlay builder. Streak Board legs it sends
   to the parlay arrive with sb:{ch,price,fair} and get their curve here (sbLegFix).
   ===================================================================================== */

/* the Streak Board's whole board, for this page */
S.sbs=null; S.sbsT=0;
/* Player props page: his Streak Board lines */
/* Prop spotlight: his Streak Board line next to the mismatch */
/* Parlay: Streak Board props as legs. The leg's curve is set so the dashboard's normal-curve math gives the
   Streak Board's own chance at its line (and sensible estimates if you move the line). */
/* History: the Streak Board's own track record */
S.sbTrack=null;
function sbRecordHTML(){
  if(S.sbTrack===null){ S.sbTrack=0; fetch(SB_URL+'data/track.json',{cache:'no-cache'}).then(r=>r.ok?r.json():null).then(j=>{ S.sbTrack=j||{}; if(S.league==='hist') renderHistory(); }).catch(()=>{ S.sbTrack={}; }); return ''; }
  const T=S.sbTrack; if(!T||!T.picks||!T.picks.length) return '';
  const by={}; for(const x of T.picks){ if((x.res!=='hit'&&x.res!=='miss')||x.book!=='Kalshi'||x.d<'20261223') continue; const b=by[x.lg]||(by[x.lg]={h:0,n:0}); b.n++; if(x.res==='hit') b.h++; }
  const all=Object.values(by).reduce((a,b)=>({h:a.h+b.h,n:a.n+b.n}),{h:0,n:0}), pc=(h,n)=>n?Math.round(100*h/n)+'%':'—';
  if(!all.n) return '';
  const lgs=Object.entries(by).sort((a,b)=>b[1].n-a[1].n).map(([lg,b])=>`<span class="pill">${esc(HLG[lg]||lg)} ${b.h}–${b.n-b.h} · ${pc(b.h,b.n)}</span>`).join('');
  return `<div class="panel sbrec"><div class="hm-h"><h3>\u{1F525} Streak Board record</h3><a class="muted" href="${SB_URL}#record">Full record ›</a></div>
    <p class="sub">Its top 25 props each morning on a Kalshi line, graded at the final. New record since Dec 23.</p>
    <div class="sbrec-n"><b>${all.h}–${all.n-all.h}</b><span>${pc(all.h,all.n)} hit</span></div>
    <div class="sbrec-l">${lgs}</div></div>`;
}


/* ---------- Home (Dec 4 2026): today, this week and the big updates across every sport ---------- */
const HOME_LG=['nfl','cfb','nba','cbb','mlb','cbase','nhl','epl','mls'];
function inSeason(lg){ const mo=new Date().getMonth()+1; return !({nfl:mo>=3&&mo<=8,cfb:mo>=2&&mo<=7,nba:mo>=7&&mo<=9,cbb:mo>=5&&mo<=10,mlb:mo>=11||mo<=2,cbase:mo<2||mo>6})[lg]; }
S.home=S.home||{ev:{},news:{},t:0,at:{},tr:{},fl:{},nx:{},rq:{},yd:{}};
/* Dec 27 2026 (the owner: "some games are behind" in the ticker). Home used to reload every sport together: every 45 s with a game live, 5 min
   without, nothing on screen until the slowest sport answered, and a reload that came due while the phone was in a pocket was skipped and
   never set again. Now each sport keeps its own clock and shows as soon as it lands: 12 s with a game live or about to start (the sport
   pages' pace; ESPN's own copy is up to 10 s old), 2 min with games still to come, 5 min otherwise. One heartbeat drives it, so it can't die.
   Jan 1 2027: with a game live, the next request goes out when ESPN's next copy is due (nextDue), and the Arena uses these same scores. */
const homeSoon=g=>g.state==='pre'&&g.date-Date.now()<90000&&Date.now()-g.date<3*36e5;
function homeEvery(lg){ const ev=S.home.ev[lg]; if(!ev) return 15000; if(ev.some(g=>(g.state==='in'||homeSoon(g))&&cbKeep(lg,g))) return 12000; return ev.some(g=>g.state==='in')?60000:ev.some(g=>g.state==='pre')?120000:300000; }
function homeAge(){ const L=HOME_LG.filter(l=>S.home.at[l]), hot=L.filter(l=>S.home.ev[l].some(g=>g.state==='in')), a=(hot.length?hot:L).map(l=>S.home.at[l]); if(a.length) S.home.t=Math.min(...a); }   // "Updated" = the oldest live sport on screen
let homeDrawT=null, homePress=0;   // a redraw between finger down and finger up would swallow the tap
addEventListener('pointerdown',()=>{ homePress=Date.now(); },true); ['pointerup','pointercancel'].forEach(k=>addEventListener(k,()=>{ setTimeout(()=>{ homePress=0; },60); },true));
const pressed=()=>Date.now()-homePress<3000;
function homeDraw(){ if(homeDrawT) return; homeDrawT=setTimeout(()=>{ homeDrawT=null; if(Date.now()-homePress<3000){ homeDraw(); return; } homeAge(); spFill(); if(S.league==='home'||S.league==='arena') S.last=new Date(S.home.t||Date.now()); if(S.league==='home') renderHome(); else if(S.league==='arena'){ renderTicker(); if(window.__GC_AR) window.__GC_AR.arLand(); } },120); }
function homeDue(lg,now){ const H=S.home, e=homeEvery(lg); return now>=(e===12000&&H.nx[lg]||(H.tr[lg]||0)+e); }
function homeLg(lg){ const H=S.home; if(H.fl[lg]) return H.fl[lg].p; const o={t:Date.now()}; H.fl[lg]=o; H.tr[lg]=o.t; o.p=homeLoad(lg,o.t).then(()=>{ if(H.fl[lg]===o) H.fl[lg]=null; }); return o.p; }
async function homeLoad(lg,t0){
  const H=S.home;
  try{ const L=LEAGUES[lg], d0=new Date(), y=new Date(d0); y.setDate(y.getDate()-1);
    const late=L.nav==='day'&&S.league==='arena'&&d0.getHours()<6, days=L.nav!=='day'?[null]:late?[ymd(y),ymd(d0)]:[ymd(d0)];   // Dec 22 2026: until 6 AM the Arena also asks for yesterday (ESPN refuses a date range), so a game still going past midnight stays
    const ask=dt=>{ const q=new URLSearchParams(L.params||{}); if(dt) q.set('dates',dt); return getJSON(API+L.path+'/scoreboard?'+q,15000); };
    const rs=await Promise.all(days.map((dt,i)=>i<days.length-1?ask(dt).catch(()=>null):ask(dt))), d=rs[rs.length-1]; if(lg==='cbb'&&!D1) await d1Load;
    const ok=rs.filter(Boolean), at=Math.min(...ok.map(r=>r.savedAt||t0)); H.nx[lg]=Math.min(...ok.map(nextDue));
    if(at>=(H.at[lg]||0)&&t0>=(H.rq[lg]||0)){   // an older copy never replaces a newer one: not a saved one, not an answer that got stuck on the way
      const seen=new Set(), raw=ok.flatMap(r=>r.events||[]).filter(e=>!seen.has(e.id)&&seen.add(e.id)), ev=d1Only(lg,raw.map(norm)); ev.forEach(liveFix);
      if(ok.length<rs.length) for(const g of H.ev[lg]||[]) if(g.state==='in'&&!seen.has(g.id)) ev.push(g);   // yesterday's list missed this once: keep its live games
      H.ev[lg]=ev; H.at[lg]=at; H.rq[lg]=t0; H.yd[lg]=late; if(lg==='nfl'||lg==='cfb') H['wk_'+lg]=d.week&&d.week.number; }
  }catch(e){ H.nx[lg]=Date.now()+5000; }
  homeDraw();
}
const homeMiss=()=>S.home.t&&!S.homeFlight?HOME_LG.filter(l=>inSeason(l)&&!S.home.at[l]):[], homeDown=()=>homeMiss().length>0&&!Object.keys(S.home.at).length;   // sports that never loaded: a dead signal isn't "No games today"
const liveLg=()=>S.league==='home'||S.league==='arena';
function homeTick(){ if(document.hidden||!liveLg()||!S.home.t) return; const now=Date.now(); for(const lg of HOME_LG) if(inSeason(lg)&&homeDue(lg,now)) homeLg(lg); }
function liveAll(){ S.home.nx={}; S.home.tr={}; homeTick(); }
setInterval(homeTick,250);
/* back from a pocket or a dead spot: requests that were cut off may never answer, so let go of them and ask again */
function homeWake(){ if(document.hidden) return; const old=Date.now()-3000; for(const l in S.home.fl) if(S.home.fl[l]&&S.home.fl[l].t<old) S.home.fl[l]=null; if(S.ar&&S.ar.req&&S.ar.req.t<old) S.ar.req=null; homeTick(); }
document.addEventListener('visibilitychange',homeWake); window.addEventListener('pageshow',homeWake); window.addEventListener('online',homeWake);
async function loadHome(force){
  if(S.homeFlight) return; if(!force&&S.home.t&&Date.now()-S.home.t<12000){ if(S.league==='home') renderHome(); return; }
  S.homeFlight=true; const tok=S.token; if(!S.home.t&&S.league==='home') renderHome();
  if(!S.dataAt) loadData().then(()=>{ if(S.league==='home') renderHome(); });
  await Promise.all(HOME_LG.filter(inSeason).map(homeLg)); S.hmIn=true; S.homeFlight=false; homeAge(); if(!S.home.t) S.home.t=Date.now(); S.last=new Date(S.home.t);
  if(tok===S.token&&S.league==='home') renderHome();
  else if(S.league==='stars'&&S.stMode==='opp') renderOpp();   // Dec 23 2026: opened straight to Best bets, it stayed on "Loading"
}
function homeGames(all){ const out=[]; for(const lg of HOME_LG) for(const g of (S.home.ev[lg]||[])) if(all||cbKeep(lg,g)) out.push({lg,g,p:findPick(g,lg)}); return out; }
function homeRow(x){
  const {lg,g,p}=x; const t=g.state==='pre'?g.date.toLocaleTimeString([], {hour:'numeric',minute:'2-digit'}):g.state==='in'?(g.detail||'Live'):'Final';
  const day=g.state==='pre'&&ymd(g.date)!==ymd(new Date())?g.date.toLocaleDateString([], {weekday:'short'})+' ':'';
  const sc=g.state==='pre'?'':` <span class="hm-sc">${esc(g.away.score)}–${esc(g.home.score)}</span>`;
  const r=p&&g.state==='post'?grade(g,p).su:null;
  const tags=[p&&bowlHold(g,lg,p)?'<span class="hm-tag warn">⏸ opt-outs?</span>':'',p&&p.best?'<span class="hm-tag star">★</span>':'',p&&p.bestOld?'<span class="hm-tag good">✓ Likely</span>':'',p&&g.state!=='post'&&topPlay(p)?'<span class="hm-tag good">Top play</span>':'',p&&g.state!=='post'&&valuePlay(p,lg)?'<span class="hm-tag pur">Best payout</span>':'',p&&upsetPick(g,p)?'<span class="hm-tag warn">\u{1F436} Upset</span>':'',r?`<span class="hm-tag ${r==='win'?'good':'bad'}">${r==='win'?'W':'L'}</span>`:''].join('');
  return `<button class="hm-row${g.state==='in'?' live':''}" type="button" data-hgo="${lg}|${g.id}|${ymd(g.date)}"><span class="hm-lg">${esc(HLG[lg])}</span><span class="hm-m"><b>${esc(g.away.abbr||g.away.short)} @ ${esc(g.home.abbr||g.home.short)}</b>${sc}${p?`<span class="hm-pk">${x.up&&upsetPick(g,p)?(u=>`Model gives ${esc(u.team)} +${u.pts} a ${u.win}% chance`)(upsetPick(g,p)):(p.best&&p.value&&!x.bp?`\u2605 ${esc(p.value.side)} · ${p.value.gap} pts off the line`:`Pick: ${esc(p.pick)} ${p.win}%`)}</span>`:''}</span><span class="hm-r">${tags}<span class="hm-t">${esc(day+t)}</span></span></button>`;
}
// Dec 12 2026: Game of the Night - the one to put on: closest call the model sees, boosted for ranked/winning teams, a ★, or a pro league
// Dec 12 2026: You vs the Model on Home - this week's head-to-head and the trophy count (picks live on this device)
// grade picks whose game isn't on screen: one ESPN scoreboard call per sport and day, at most every 10 minutes
/* ---------- Home: Prop spotlight (Dec 4 2026) ----------
   For today's NBA games and this week's NFL games: where one team's offense rates well above the
   other team's defense (NFL: your model's offense/defense ranks; NBA: points scored vs points allowed),
   find that team's regulars at the position the defense handles worst (from the daily Player Splits
   data), project the stat from his own game log, and show the chance he clears a line near his median. */

/* ---------- Parlay builder (Dec 4 2026) ----------
   Legs: moneyline, spread (ATS), total (O/U) from every sport's games, plus player props sent from the
   Player props tab. Main lines use the real DraftKings prices ESPN carries; moved (alternate) lines are
   priced from a normal curve around the market's number with standard -110 vig. The model's chance for
   each leg comes from your model (win %, projected margin and total, player game logs). "Best value"
   moves each line to where the model's chance beats the price the most while keeping it at 55%+.
   Quick pick builds a 3/5/7-leg lineup from the strongest legs, one per game. Saved on this device. */
// -110 / -110
// books charge more on alternate lines than on the main number
const amToProb=o=>{ o=parseFloat(o); if(isNaN(o)||o===0) return null; return o<0?-o/(-o+100):100/(o+100); };
const amTxt=o=>o==null||isNaN(o)?'—':(o>0?'+':'')+o;
const amToDec=o=>o==null?null:(o>0?1+o/100:1+100/-o);
const pbNum=v=>{ const m=/-?\d+(\.\d+)?/.exec(String(v==null?'':v).replace(/^[ou]/i,'')); return m?parseFloat(m[0]):null; };
/* market numbers for one game (ESPN / DraftKings) */
function pbMarket(g){
  const o=g.odds||{}, ml=o.moneyline||{}, ps=o.pointSpread||{}, tt=o.total||{};
  const c=x=>x&&(x.close||x.open)||{};
  const homeLine=pbNum(c(ps.home).line), total=pbNum(c(tt.over).line)!=null?pbNum(c(tt.over).line):(o.overUnder!=null?+o.overUnder:null);
  const hl=homeLine!=null?homeLine:(()=>{ const mk=parseLine(o.details,g); return mk==null?null:-mk; })();
  return {mlHome:pbNum(c(ml.home).odds),mlAway:pbNum(c(ml.away).odds),homeLine:hl,homeOdds:pbNum(c(ps.home).odds)||-110,awayOdds:pbNum(c(ps.away).odds)||-110,
    total,overOdds:pbNum(c(tt.over).odds)||-110,underOdds:pbNum(c(tt.under).odds)||-110};
}
function pbGames(){ const out=[]; for(const lg of HOME_LG) for(const g of (S.home.ev[lg]||[])) if(g.state==='pre') out.push({lg,g}); return out.sort((a,b)=>a.g.date-b.g.date); }
/* build a leg for a game */
/* probability a leg hits at its line: under the model (m) or the market (mc) */
/* best value line for one leg: highest expected return with the model at 55%+ */
/* Quick pick: strongest legs across today's slate (NFL/CFB: this week), one per game */
/* Dec 12 2026: sweat meter - once a leg's game starts, each leg shows how it stands right now (ESPN scores, every minute; no alerts) */
/* Player props tab -> parlay leg (uses his game log for the model %) */

/* ---------- Score ticker (Dec 4 2026) ----------
   A slim strip in the header. Home: every sport; a sport page: that sport. Live games first, then today's
   upcoming, then today's finals. College shows only live, ranked or model-pick games. It drifts slowly,
   stops while you touch or hover it, swipes by hand, and sits still when Reduce Motion is on.
   Hidden when no game is live or on today. */
S.tkSeen=S.tkSeen||{};
function tickerItems(){
  const today=ymd(new Date()); let src=[];
  if(S.league==='home'||S.league==='arena') src=HOME_LG.flatMap(lg=>(S.home.ev[lg]||[]).map(g=>({lg,g})));
  else if(LEAGUES[S.league]) src=S.events.map(g=>({lg:S.league,g}));
  else return [];
  src=src.filter(({lg,g})=>cbKeep(lg,g));
  /* Dec 13 2026 (the owner): live games only; with nothing live, the next scheduled games. No finals. */
  const keep=({lg,g,p})=>!(lg==='cfb'||lg==='cbb'||lg==='cbase')||g.state==='in'||p||(g.away.rank>0&&g.away.rank<=25)||(g.home.rank>0&&g.home.rank<=25);
  const live=src.filter(({g})=>g.state==='in').map(x=>Object.assign(x,{p:findPick(x.g,x.lg)}));
  if(live.length) return live.sort((a,b)=>a.g.date-b.g.date).slice(0,40);
  const now=Date.now();
  return src.filter(({g})=>g.state==='pre'&&g.date.getTime()>now-3*36e5).map(x=>Object.assign(x,{p:findPick(x.g,x.lg)})).filter(keep).sort((a,b)=>a.g.date-b.g.date).slice(0,20);
}
function tickerItemHTML({lg,g,p}){
  if(S.ledTk) return ledItemHTML({lg,g,p});
  const multi=S.league==='home', sc=`${g.away.score}-${g.home.score}`, key=lg+'|'+g.id;
  const r=p&&g.state!=='pre'?grade(g,p).su:null, pk=p?sideOf(p.pick,g):null;
  const tm=(t,side)=>`<span class="tk-t${pk===side?' pk':''}">${esc(t.abbr||t.short||'')}${g.state!=='pre'?` <b>${esc(t.score??'')}</b>`:''}</span>`;
  const st=g.state==='in'?`<span class="tk-s live">${esc(g.state==='in'?liveClock(g):'')}</span>`:g.state==='post'?`<span class="tk-s">F${/OT/.test(g.detail||'')?'/OT':''}</span>`
    :`<span class="tk-s">${esc((ymd(g.date)===ymd(new Date())?'':g.date.toLocaleDateString([], {weekday:'short'})+' ')+g.date.toLocaleTimeString([], {hour:'numeric',minute:'2-digit'}))}</span>`;
  const mark=g.state==='in'&&r?`<i class="tk-dot ${r==='win'?'good':r==='loss'?'bad':''}" title="Model pick ${r==='win'?'ahead':r==='loss'?'behind':'tied'}"></i>`
    :g.state==='post'&&r?`<b class="tk-res ${r==='win'?'good':'bad'}">${r==='win'?'✓':'✗'}</b>`:p&&p.best&&g.state==='pre'?'<b class="tk-star">★</b>':'';
  const attr=AR_LG.includes(lg)?`data-arena="${lg}|${g.id}"`:multi?`data-hgo="${lg}|${g.id}|${ymd(g.date)}"`:`data-tkjump="${g.id}"`;   // Dec 13 2026 (the owner): ticker taps open the Arena
  return `<button class="tk-i${g.state==='in'?' in':''}" type="button" data-tk="${key}" data-sc="${g.state==='pre'?'':sc}" ${attr} title="${esc((g.away.full||'')+' at '+(g.home.full||''))}">${multi?`<span class="tk-lg">${esc(HLG[lg])}</span>`:''}${tm(g.away,'away')}${tm(g.home,'home')}${st}${mark}</button>`;
}
const tkReduced=()=>false; // Dec 4 2026: drift even with Reduce Motion / Remove animations on (Android battery saver turns it on); it is slow and stops on touch
/* Dec 13 2026: scoreboard ticker (started as an LED look after the owner's Glance Scroll reference; nx23 made it HD). Black panel,
   team abbreviations in team colors brightened for a dark sign, white scores, amber clocks, a red-zone flag, the model
   pick's dot, and a dot-mask over the whole strip so logos and letters read as LED pixels. On in the new design (Menu
   turns it off). Same data, order, drift and taps as the old ticker. */
S.ledTk=store.get('ledtk')!=='off';
function ledCol(t){
  const ok=c=>c&&/^[0-9a-f]{6}$/i.test(c);
  /* Jan 2 2027: true contrast on the near-black panel (4.5 to 1). His first color if it reads, else the second, else the first one lightened just enough */
  const lin=v=>{ v/=255; return v<=.04045?v/12.92:((v+.055)/1.055)**2.4; }, rgb=c=>[0,2,4].map(i=>parseInt(c.substr(i,2),16)), reads=a=>(.2126*lin(a[0])+.7152*lin(a[1])+.0722*lin(a[2])+.05)/.0527>=4.5;
  const L=[t.color,t.alt].filter(ok), hit=L.find(c=>reads(rgb(c))); if(hit) return '#'+hit;
  let a=rgb(L[0]||'9aa4b2'); for(let k=.05;k<1&&!reads(a);k+=.05) a=rgb(L[0]||'9aa4b2').map(v=>Math.round(v+(255-v)*k));
  return '#'+a.map(v=>v.toString(16).padStart(2,'0')).join('');
}
function ledItemHTML({lg,g,p}){
  const multi=S.league==='home'||S.league==='arena', key=lg+'|'+g.id, sc=`${g.away.score}-${g.home.score}`;
  const r=p&&g.state!=='pre'?grade(g,p).su:null, pk=p?sideOf(p.pick,g):null, si=g.state==='in'?(g.situation||{}):{};
  const row=(t,side)=>`<span class="lt-r">${t.logo?`<img src="${esc(t.logo)}" alt="" loading="lazy">`:'<i class="lt-nl"></i>'}<b class="lt-ab" style="color:${ledCol(t)}">${esc(t.abbr||t.short||'')}</b>${pk===side&&g.state==='pre'?'<i class="lt-pk" title="Model pick"></i>':''}<b class="lt-sc">${g.state==='pre'?'':esc(t.score??'')}</b></span>`;
  const clk=g.state==='in'?(/half/i.test(g.detail||'')?'HALF':liveClock(g)):g.state==='post'?('FINAL'+(/OT/.test(g.detail||'')?'/OT':'')):
    ((ymd(g.date)===ymd(new Date())?'':g.date.toLocaleDateString([], {weekday:'short'})+' ')+g.date.toLocaleTimeString([], {hour:'numeric',minute:'2-digit'}));
  const sub=g.state==='in'&&si.shortDownDistanceText?si.shortDownDistanceText+(si.possessionText?' '+si.possessionText:''):g.state==='in'&&si.outs!=null?`${si.balls}-${si.strikes} ${si.outs} OUT`:g.state==='pre'&&p&&p.spreadPick?nxAbbrPick(p.spreadPick,g):g.tv&&g.state==='pre'?g.tv:'';
  const rz=g.state==='in'&&si.isRedZone;
  const mark=g.state==='in'&&r?`<i class="lt-dot ${r==='win'?'good':r==='loss'?'bad':''}" title="Model pick ${r==='win'?'ahead':r==='loss'?'behind':'tied'}"></i>`:g.state==='post'&&r?`<b class="lt-res ${r==='win'?'good':'bad'}">${r==='win'?'✓':'✗'}</b>`:'';
  const attr=AR_LG.includes(lg)?`data-arena="${lg}|${g.id}"`:multi?`data-hgo="${lg}|${g.id}|${ymd(g.date)}"`:`data-tkjump="${g.id}"`;   // Dec 13 2026 (the owner): ticker taps open the Arena
  return `<button class="tk-i lt${g.state==='in'?' in':''}${rz?' rz':''}" type="button" data-tk="${key}" data-sc="${g.state==='pre'?'':sc}" ${attr} title="${esc((g.away.full||'')+' at '+(g.home.full||''))}"><span class="lt-gm">${row(g.away,'away')}${row(g.home,'home')}</span><span class="lt-st">${multi?`<span class="lt-lg">${esc(HLG[lg])}</span>`:''}<b class="${g.state==='in'?'lv':''}">${esc(String(clk).toUpperCase())}</b>${rz?'<span class="lt-rz">RED ZONE</span>':sub?`<span>${esc(String(sub).toUpperCase())}</span>`:''}</span>${mark}</button>`;
}
function ledApply(){ const b=$('ticker'); if(b) b.classList.toggle('led',!!S.ledTk); }
document.addEventListener('click',e=>{ const t=e.target.closest('[data-ledtk]'); if(!t) return; S.ledTk=!S.ledTk; store.set('ledtk',S.ledTk?'on':'off'); S.tkHtml=''; ledApply(); renderTicker(); t.setAttribute('aria-pressed',String(S.ledTk)); const l=t.querySelector('.ms'); if(l) l.textContent=S.ledTk?'On':'Off'; });
/* Dec 27 2026 (the owner: "each time a team goes by on screen it's updated"). Games are now patched one at a time in the moving strip, so
   it never jumps, and tkWatch() looks at what is coming: a live game about to scroll in gets its sport's scores fetched again first (if the
   last ones are over 7 s old). A score that changed since that game was last on screen flashes when it comes into view. The Arena never
   redrew the strip at all, so its scores stood still there until the page changed. */
function renderTicker(){
  ledApply();
  const box=$('ticker'), tr=$('tktrack'); if(!box||!tr) return;
  const items=tickerItems(), wt=!items.length&&S.league==='home'&&!S.hmIn; box.classList.toggle('wt',wt); if(wt){ if(box.hidden){ box.hidden=false; syncBarH(); } return; } if(!items.length){ if(!box.hidden){ box.hidden=true; syncBarH(); } tr.innerHTML=''; S.tkHtml=''; return; }
  if(box.hidden){ box.hidden=false; syncBarH(); }
  const H=items.map(tickerItemHTML), keys=(S.ledTk?'L':'P')+S.league+items.map(x=>x.lg+'|'+x.g.id).join(), B=()=>[...tr.querySelectorAll('[data-tk]')];
  const at=box.scrollLeft, a=B().find(b=>b.offsetLeft+b.offsetWidth>at), an=a&&{k:a.dataset.tk,d:!!a.closest('.tk-dup'),off:a.offsetLeft-at};   // the game at the left edge stays where it is
  if(keys!==S.tkHtml||!tr.firstChild){ const sep='<span class="tk-sep" aria-hidden="true"></span>', one=H.join(sep); tr.innerHTML=tkReduced()?one:one+sep+`<span class="tk-dup" aria-hidden="true">${one}</span>`; S.tkHtml=keys; S.tkOld=H; }   // second copy makes the loop seamless
  else { const E=B(), n=H.length; H.forEach((h,i)=>{ if(h===S.tkOld[i]) return; for(const e of [E[i],E[i+n]]) if(e){ const t=document.createElement('div'); t.innerHTML=h; const b=t.firstChild; if(e.classList.contains('chg')) b.classList.add('chg'); e.replaceWith(b); } }); S.tkOld=H; }
  const dup=tr.querySelector('.tk-dup');
  if(dup&&dup.offsetLeft-tr.offsetLeft<=box.clientWidth){ dup.previousElementSibling&&dup.previousElementSibling.remove(); dup.remove(); }   // everything fits on screen: no loop copy, no drift
  else if(!dup&&!tkReduced()&&tr.scrollWidth>box.clientWidth) S.tkHtml='';   // grew past the screen: the next draw adds the loop copy
  if(an){ const b=B().find(b=>b.dataset.tk===an.k&&!!b.closest('.tk-dup')===an.d); box.scrollLeft=b?b.offsetLeft-an.off:at; S.tkPos=box.scrollLeft; }
  tickerRun(); tkWatch();
}
function tkFresh(lg){   // a game is about to scroll in: get its scores again if ESPN should have a newer copy by now
  const now=Date.now();
  if(LEAGUES[S.league]&&S.league===lg){ if(!S.busy&&now>(S.next||0)+1500){ clearTimeout(S.timer); loadBoard(); } }
  else if(now>=(S.home.nx[lg]||0)&&now-(S.home.tr[lg]||0)>=3000) homeLg(lg);
}
function tkWatch(){
  const box=$('ticker'), tr=$('tktrack'); if(!box||box.hidden||document.hidden||!tr) return; const W=box.getBoundingClientRect(); if(!W.width) return;
  for(const b of tr.querySelectorAll('[data-tk]')){ const r=b.getBoundingClientRect(), sc=b.dataset.sc, k=b.dataset.tk;
    if(sc&&S.tkWas&&r.left<W.right+170&&r.right>W.left) tkFresh(k.split('|')[0]);
    if(r.right>W.left+24&&r.left<W.right-24&&sc){ if(S.tkSeen[k]!=null&&S.tkSeen[k]!==sc){ b.classList.remove('chg'); void b.offsetWidth; b.classList.add('chg'); setTimeout(()=>b.classList.remove('chg'),2600); } S.tkSeen[k]=sc; } }
  S.tkWas=true;
}
setInterval(()=>{ if(S.league==='arena'&&!document.hidden&&!pressed()) renderTicker(); else tkWatch(); },500);
/* gentle drift via scrollLeft, so a finger can still swipe it; pauses on touch/hover and for 5s after */
function tickerRun(){
  if(S.tkRaf||tkReduced()) return; let last=performance.now();
  const step=t=>{ const box=$('ticker'); if(!box||box.hidden){ S.tkRaf=null; return; }
    const dt=Math.min(64,t-last); last=t;
    const dup=box.querySelector('.tk-dup');
    if(S.tkHold&&Date.now()-(S.tkHoldAt||0)>8000) S.tkHold=false; // a lost touchend must not freeze it
    if(dup&&!document.hidden&&!S.tkHold&&Date.now()>(S.tkHoldUntil||0)){ const loop=dup.offsetLeft-$('tktrack').offsetLeft;
      S.tkPos=(S.tkPos!=null&&Math.abs(S.tkPos-box.scrollLeft)<2?S.tkPos:box.scrollLeft)+dt*0.03; // ~30px per second (kept fractional)
      if(S.tkPos>=loop) S.tkPos-=loop; box.scrollLeft=S.tkPos; }
    S.tkRaf=requestAnimationFrame(step); };
  S.tkRaf=requestAnimationFrame(step);
}
(function(){ const box=$('ticker'); if(!box) return;
  const hold=()=>{ S.tkHold=true; S.tkHoldAt=Date.now(); }, release=()=>{ S.tkHold=false; S.tkHoldUntil=Date.now()+5000; };
  box.addEventListener('pointerenter',e=>{ if(e.pointerType==='mouse') hold(); }); box.addEventListener('pointerleave',e=>{ if(e.pointerType==='mouse'){ S.tkHold=false; } });
  box.addEventListener('touchstart',hold,{passive:true}); box.addEventListener('touchend',release,{passive:true}); box.addEventListener('touchcancel',release,{passive:true}); box.addEventListener('pointercancel',release);
  box.addEventListener('wheel',()=>{ S.tkHoldUntil=Date.now()+5000; },{passive:true});
  box.addEventListener('focusin',hold); box.addEventListener('focusout',release);
})();
// on a sport page, a ticker tap opens that game's card and brings it into view
document.addEventListener('click',e=>{ const t=e.target.closest('[data-tkjump]'); if(!t) return; const id=t.dataset.tkjump;
  if(!document.querySelector(`[data-id="${id}"]`)){ wkShow(id); render(); }
  if(!S.open.has(id)){ S.open.add(id); const g=S.events.find(x=>x.id===id); repaint(id); if(g){ const tok=S.token; Promise.all([loadSummary(g),loadWx(g)]).then(()=>{ if(tok===S.token) repaint(id); }); } }
  const el=document.querySelector(`[data-id="${id}"]`); if(el) el.scrollIntoView({block:'start'}); });

// Tap a game on Home: open that sport on the game's day with the card expanded
document.addEventListener('click',e=>{
  const t=e.target.closest('[data-hgo]'); if(!t) return; const [lg,id,d]=t.dataset.hgo.split('|'); openGame(lg,id,d); });
function openGame(lg,id,d){ S.league=lg; store.set('league',lg); S.token++; clearTimeout(S.timer); S.events=[]; S.evTok=-1; S.week=null; S.wkDay=null; S.seasontype=null; S.weekNum=null;
  S.date=LEAGUES[lg].nav==='day'?d:null; S.open=new Set([id]); S.pendingScroll=id; render(); openView();
}
// Home: folded sections stay open across refreshes once opened
document.addEventListener('toggle',e=>{ const d=e.target; if(d&&d.classList&&d.classList.contains('hm-fold')){ S.homeFold=S.homeFold||{}; S.homeFold[d.dataset.fold]=d.open; if(d.open&&/This week/.test(d.dataset.fold||'')) loadHistJson(); } },true);
// The title goes Home from anywhere
document.addEventListener('click',e=>{ if(!e.target.closest('.brand h1')) return; if(S.league==='home') return; goHome(); });

S.stMode=['best','opp'].includes(store.get('stMode'))?store.get('stMode'):'value';
/* Jan 2 2027: the picks for the next 3 days on each tab. The page opens on the first tab that has some; a tab he taps stays, even at 0 */
function stList(m){ const MP=window.MODEL_PICKS||{}, a=new Date(); a.setHours(0,0,0,0); const b=new Date(a); b.setDate(b.getDate()+3);
  return Object.keys(LEAGUES).flatMap(lg=>((MP[lg]||{}).games||[]).filter(p=>{ if(!(m==='best'?p.bestOld:p.best)||!p.date) return false; const d=new Date(p.date+'T12:00:00'); return d>=a&&d<=b; }).map(p=>({lg,p}))); }
function stAuto(){ if(!S.stTap&&S.stMode==='value'&&!stList('value').length&&stList('best').length){ S.stMode='best'; S.stars=null; } }
function stChips(){ const n=m=>{ const k=stList(m).length; return ` <span class="st-n">${k}</span>`; }, b=(m,t)=>`<button class="fchip" type="button" data-stm="${m}" aria-pressed="${S.stMode===m}">${t}</button>`;
  return `<div class="hchips st-c" style="margin-bottom:8px">${b('best','Likely winners'+n('best'))}${b('value','Good price'+n('value'))}${b('opp','Price check')}</div>`; }
const stWhy=()=>`<p class="st-w">${S.stMode==='best'?'<b>Likely winners</b> are the teams your model gives the best shot to win. Most are favorites, so the price is often poor.':S.stMode==='value'?'<b>Good price (★)</b> means the line itself looks off, by a rule that has beaten the spread over a long stretch of graded picks. They’re rare.':'<b>Price check</b> holds today’s picks up against the moneyline, using how often picks like them have really won.'}</p>`;
document.addEventListener('toggle',e=>{ const d=e.target, k=d&&d.dataset&&d.dataset.stf; if(k){ const o=(S.stOpen=S.stOpen||{}); if(o[k]===d.open||(!(k in o)&&d.open===!!d.querySelector('.games'))) return; o[k]=d.open; if(S.league==='stars'){ renderStars(); const x=document.querySelector(`[data-stf="${k}"]>summary`); if(x) x.focus({preventScroll:true}); } } else if(k===undefined&&d&&d.classList&&d.classList.contains('recap')) S.rcOpen=d.open; },true);
document.addEventListener('click',e=>{ if(e.target.closest('[data-stall]')){ S.stAll=true; renderStars(); } });
document.addEventListener('click',e=>{ const t=e.target.closest('[data-stm]'); if(!t) return; S.stMode=t.dataset.stm; S.stTap=true; store.set('stMode',S.stMode); S.stars=null;
  if(!t.dataset.l&&S.league==='stars'){ renderStars(); loadStars(); } },true);
async function loadStars(){
  stAuto(); const list=stList(S.stMode);
  if(S.stFlight) return;
  const first=!S.stEv||!S.stars; S.stars=list; if(!S.stEv) S.stEv={}; renderStars();
  const tasks=[...new Set(list.map(x=>x.lg+'|'+x.p.date.replace(/-/g,'')))]; if(!tasks.length){ S.stLast=Date.now(); return; }
  S.stBusy=first; S.stFlight=true; if(first) renderStars(); const tok=S.token;
  await Promise.all(tasks.map(async t=>{ const [lg,d]=t.split('|'); const L=LEAGUES[lg]; const q=new URLSearchParams(L.params||{}); q.set('dates',d);
    try{ const data=await getJSON(API+L.path+'/scoreboard?'+q,15000); for(const ev of (data.events||[]).map(norm)) S.stEv[lg+'|'+ev.id]=ev; }catch(e){} }));
  S.stBusy=false; S.stFlight=false; S.stLast=Date.now(); if(tok===S.token&&S.league==='stars') renderStars();
  // Keep ★ Today live: every 30s while a ★ game is live or about to start, else every 2 min
  clearTimeout(S.stTimer);
  if(S.league==='stars'){ const soon=Date.now()+10*60000;
    const hot=Object.values(S.stEv).some(e=>e&&(e.state==='in'||(e.state==='pre'&&e.date<soon))&&(S.stars||[]).some(({p})=>p.id?p.id===e.id:(teamIs(p.away,e.away)&&teamIs(p.home,e.home))));
    S.stTimer=setTimeout(()=>{ if(S.league==='stars') loadStars(); }, hot?30000:120000); }
}
/* =====================================================================================
   Dec 12 2026: 🎯 Best bets - today's model picks ranked by expected return on the moneyline, after checking
   each one against the model's own track record at that win %. Raw model %s run hot, so the chance used is
   the model's %, pulled toward what picks at that % in that league actually did (more history = bigger pull).
   Edge = that chance minus the moneyline's no-vig chance; EV = chance x decimal odds - 1 at the real price.
   Moneyline only: spreads and totals have graded near break-even in every backtest.
   ===================================================================================== */
const BO_WIN=5, BO_K=25, BO_MINN=15, BO_HOURS=36;
function boHistIdx(){
  const H=S.histJson; if(!H||!H.rows) return null; if(S._boIdx&&S._boIdx.src===H) return S._boIdx;
  const HL={ncaab:'cbb',ncaa:'cfb',ncaaf:'cfb'}, rows=H.rows.filter(r=>(r.result==='✓'||r.result==='✗')&&r.win!=null&&!isNaN(+r.win)).map(r=>({lg:(l=>HL[l]||l)(String(r.lg||'').toLowerCase()),w:+r.win,v:r.vegas==null||r.vegas===''?null:+r.vegas,ok:r.result==='✓'}));
  return S._boIdx={src:H,rows};
}
// b = how much of the model's gap from Vegas has actually shown up in results, fit by least squares on the graded picks
// (won - vegas% = b x (model% - vegas%)), per league, shrunk toward the all-sports b, clipped to 0..1. Dec 12 2026: about 0 everywhere.
function boFit(lg){
  const I=boHistIdx(); if(!I) return null; I.fit=I.fit||{};
  if(I.fit[lg]) return I.fit[lg];
  const f=rs=>{ let num=0,den=0; for(const x of rs){ if(x.v==null) continue; const d=(x.w-x.v)/100; num+=((x.ok?1:0)-x.v/100)*d; den+=d*d; } return {b:den?num/den:0,n:rs.filter(x=>x.v!=null).length}; };
  const all=I.fit._all||(I.fit._all=f(I.rows)), me=f(I.rows.filter(x=>x.lg===lg)), K=150;
  const b=Math.min(1,Math.max(0,(me.n*me.b+K*Math.max(0,all.b))/(me.n+K)));
  return I.fit[lg]={b,n:me.n,raw:me.b,allB:all.b};
}
function boHist(lg,w,v){   // record of this league's picks within ±5 pts of this win %, and of picks this far off Vegas
  const I=boHistIdx(); if(!I) return null;
  // r = total of (won - model %) over the group: how far the model over- or under-shot picks like this one
  const near=(xs,f)=>{ const m=xs.filter(f); return {n:m.length,w:m.filter(x=>x.ok).length,r:m.reduce((a,x)=>a+(x.ok?1:0)-x.w/100,0)}; };
  let at=near(I.rows,r=>r.lg===lg&&Math.abs(r.w-w)<=BO_WIN), scope=HLG[lg]||lg.toUpperCase();
  if(at.n<BO_MINN){ at=near(I.rows,r=>Math.abs(r.w-w)<=BO_WIN); scope='all sports'; }
  const d=v!=null?w-v:null, vs=d==null?null:near(I.rows,r=>r.lg===lg&&r.v!=null&&Math.abs((r.w-r.v)-d)<=3);
  return {at,scope,vs,d};
}
function boOpps(){
  const now=Date.now(), out=[];
  for(const {lg,g} of pbGames()){
    if(g.date-now>BO_HOURS*36e5) continue;
    const p=findPick(g,lg); if(!p||p.win==null) continue;
    const side=sideOf(p.pick,g); if(!side) continue;
    const m=pbMarket(g), price=side==='home'?m.mlHome:m.mlAway, other=side==='home'?m.mlAway:m.mlHome; if(price==null) continue;
    if(price>1000||price<-2000) continue;   // a bad or extreme line: nothing to learn from history there
    const q1=amToProb(price), q2=amToProb(other), nv=q1!=null&&q2!=null?q1/(q1+q2):q1; if(nv==null) continue;
    const w=+(p.pmRaw!=null?p.pmRaw:p.pm!=null?p.pm:p.win), v=p.vegas==null||p.vegas===''?null:+p.vegas, Hh=boHist(lg,w,v);   // history holds raw model % if(!Hh) return null;   // history not loaded yet
    // history-adjusted chance: start from the market's no-vig chance and add only the share of the model's disagreement
    // that has actually shown up in this league's results (boFit). Raw model %s ran 10-19 pts hot when they disagreed with Vegas.
    const F=boFit(lg), hr=Hh.at.n?Hh.at.w/Hh.at.n:null;
    const cal=Math.min(.97,Math.max(.03,nv+F.b*(w/100-nv)));
    const dec=amToDec(price), ev=cal*dec-1, edge=cal-nv;
    out.push({lg,g,p,side,price,nv,w,v,H:Hh,hr,cal,ev,edge,F});
  }
  return out.sort((a,b)=>b.ev-a.ev);
}
function boGrade(o){ return !(o.ev>0&&o.edge>0)?'–':o.ev>=.08&&o.H.at.n>=30?'A':o.ev>=.04?'B':'C'; }
function boMatchup(o){
  const d=S.def&&S.def[o.lg]; if(!d||d.v!==3){ if(!S.defLoading&&!(S.boDefTried||{})[o.lg]){ S.boDefTried=Object.assign(S.boDefTried||{},{[o.lg]:1}); S.defLoading=true;
      defense(o.lg).then(()=>{ S.defLoading=false; boRerender(); }).catch(()=>{ S.defLoading=false; }); } return ''; }
  const me=o.g[o.side], op=o.g[o.side==='home'?'away':'home'], A=d.teams[me.id], B=d.teams[op.id]; if(!A||!B) return '';
  const u=isBB(o.lg)?'runs':o.lg==='nhl'?'goals':o.lg==='epl'||o.lg==='mls'?'goals':'pts', f=x=>x==null?'—':(+x).toFixed(1);
  const r=(t,k,n)=>t[k]?` <span class="muted">#${t[k]}/${n}</span>`:'';
  const offEdge=A.oRank&&B.rank?(A.oRank/d.nO)-(B.rank/d.n):null, defEdge=B.oRank&&A.rank?(A.rank/d.n)-(B.oRank/d.nO):null;
  const say=[]; if(offEdge!=null&&offEdge<=-.25) say.push(`${esc(me.abbr)} offense has the edge`); if(defEdge!=null&&defEdge<=-.25) say.push(`${esc(me.abbr)} defense has the edge`);
  if(offEdge!=null&&offEdge>=.25) say.push(`${esc(op.abbr)} defense is the tougher side`);
  return `<div class="bo-mu"><div><span>${esc(me.abbr)} scores</span><b>${f(A.pf)}</b>${r(A,'oRank',d.nO)}</div><div><span>${esc(op.abbr)} allows</span><b>${f(B.pa)}</b>${r(B,'rank',d.n)}</div>
    <div><span>${esc(op.abbr)} scores</span><b>${f(B.pf)}</b>${r(B,'oRank',d.nO)}</div><div><span>${esc(me.abbr)} allows</span><b>${f(A.pa)}</b>${r(A,'rank',d.n)}</div></div>
    <p class="bo-say">${u} per game${say.length?' · '+say.join(' · '):''}</p>`;
}
function boRerender(){ if(S.league==='stars'&&S.stMode==='opp') renderOpp(); else if(S.league==='home') renderHome(); }
function boCard(o,i){
  const pc=x=>Math.round(x*100)+'%', g=o.g, t=g.date.toLocaleString([], ymd(g.date)===ymd(new Date())?{hour:'numeric',minute:'2-digit'}:{weekday:'short',hour:'numeric',minute:'2-digit'});
  const at=o.H.at, vs=o.H.vs, gr=boGrade(o);
  const hist=at.n?`${esc(o.H.scope)} picks at ${Math.max(50,Math.round(o.w-BO_WIN))}–${Math.round(o.w+BO_WIN)}%: <b>${at.w}–${at.n-at.w}</b> (${pc(at.w/at.n)})`:'No graded picks at this % yet';
  const vsl=vs&&vs.n>=10&&o.H.d!=null?` · ${Math.abs(o.H.d)<1?'agreeing with Vegas':o.H.d>0?`${Math.round(o.H.d)}+ pts above Vegas`:`${Math.round(-o.H.d)} pts below Vegas`}: ${vs.w}–${vs.n-vs.w}`:'';
  return `<div class="bo-c"><div class="bo-h"><span class="bo-n">${i+1}</span><span class="hm-lg">${esc(HLG[o.lg]||o.lg)}</span>
      <button class="bo-t" type="button" data-hgo="${o.lg}|${g.id}|${ymd(g.date)}"><b>${esc(o.p.pick)} ${amTxt(o.price)}</b><small class="muted">${esc(g.away.abbr||g.away.short)} @ ${esc(g.home.abbr||g.home.short)} · ${esc(t)}${o.p.best?' · ★':''}${o.p.bestOld?' · ✓ Likely':''}</small></button>
      <span class="bo-g g${gr}" title="A: +8% expected return with 30+ similar picks graded · B: +4% · C: positive but thin">${gr}</span></div>
    <div class="bo-s"><div><b>${Math.round(o.w)}%</b><span>model</span></div><div><b class="${o.cal>o.nv?'good':''}">${pc(o.cal)}</b><span>history-adjusted</span></div>
      <div><b>${pc(o.nv)}</b><span>market (no vig)</span></div><div><b class="${o.ev>0?'good':'bad'}">${o.ev>0?'+':''}${Math.round(o.ev*100)}%</b><span>expected return</span></div></div>
    <p class="bo-hist">${hist}${vsl}</p><p class="bo-hist">History says ${esc(HLG[o.lg]||o.lg)} model gaps from Vegas show up in results at <b>${Math.round(o.F.b*100)}%</b> strength (${o.F.n} graded picks)${o.F.b<.05?' · so the market’s number is the best guess':''}.</p>${boMatchup(o)}</div>`;
}
function oppIntro(){
  const I=boHistIdx(); let t='';
  if(I){ const rs=I.rows.filter(x=>x.v!=null), g=(lo,hi)=>{ const m=rs.filter(x=>x.w-x.v>=lo&&x.w-x.v<hi); return m.length?{n:m.length,a:m.filter(x=>x.ok).length/m.length,w:m.reduce((s,x)=>s+x.w,0)/m.length/100,v:m.reduce((s,x)=>s+x.v,0)/m.length/100}:null; };
    const row=(lab,x)=>x?`<tr><td>${lab}</td><td>${x.n}</td><td><b>${Math.round(x.a*100)}%</b></td><td>${Math.round(x.w*100)}%</td><td>${Math.round(x.v*100)}%</td></tr>`:'';
    t=`<div class="tbl"><table class="btable"><thead><tr><th>Model vs Vegas</th><th>Picks</th><th>Won</th><th>Model</th><th>Vegas</th></tr></thead><tbody>${row('10+ pts higher',g(10,99))}${row('5–10 higher',g(5,10))}${row('2–5 higher',g(2,5))}${row('About even',g(-2,2))}${row('Lower than Vegas',g(-99,-2))}</tbody></table></div>`; }
  return `<p class="sub" style="margin:0 0 8px">Today’s moneyline picks (next ${BO_HOURS} h), ranked by expected return at the real price. The chance used starts from the market’s no-vig number and adds only as much of the model’s disagreement as has actually shown up in its graded picks. When the model and Vegas disagree, Vegas has been closer:</p>${t}
    <p class="lc-note" style="margin:6px 0 0">Vegas % is the no-vig chance where a moneyline exists. College hoops games mostly have only a spread, so their Vegas % is converted from the spread; over ${I?I.rows.filter(x=>x.lg==='cbb'&&x.v!=null).length.toLocaleString():'—'} graded college picks it ran about ${(()=>{ const r=I?I.rows.filter(x=>x.lg==='cbb'&&x.v!=null):[]; return r.length?(r.reduce((a,x)=>a+x.v,0)/r.length-100*r.filter(x=>x.ok).length/r.length).toFixed(1):'—'; })()} pts above results.${(()=>{ const r=I?I.rows.filter(x=>x.v!=null):[]; if(!r.length) return ''; const br=f=>r.reduce((a,x)=>a+(f(x)-(x.ok?1:0))**2,0)/r.length;
      return ` Accuracy over all ${r.length.toLocaleString()} graded picks with a Vegas number (Brier score, lower = better): model ${br(x=>x.w/100).toFixed(3)}, Vegas ${br(x=>x.v/100).toFixed(3)}, half-and-half ${br(x=>(x.w+x.v)/200).toFixed(3)}.`; })()}</p>
    ${(()=>{ const L=(S.evalJson&&S.evalJson.leagues)||{}, NM={nfl:'NFL',cfb:'College FB',nba:'NBA',cbb:'College hoops',nhl:'NHL',ufc:'UFC',mlb:'MLB',cbase:'College baseball'};
      const it=Object.keys(NM).filter(k=>L[k]&&L[k].cal).map(k=>{ const c=L[k].cal; return c.applied?`${NM[k]}: corrected (×${c.b.toFixed(2)})`:c.n>=c.min_n?`${NM[k]}: checked, already accurate`:`${NM[k]}: ${c.n}/${c.min_n}`; });
      return it.length?`<p class="lc-note" style="margin:6px 0 0"><b>Win % self-check</b> (Dec 16): once a model has ${(Object.values(L).find(x=>x.cal)||{cal:{min_n:300}}).cal.min_n} graded picks, its win % is rescaled to match what it actually wins, but only if that beats the raw % on its newest 30% of picks. It never changes who the model picks. ${it.join(' · ')}.</p>`:''; })()}
    <p class="sub" style="margin:8px 0 0">So most days nothing clears the bar here. That’s the honest answer, and it updates by itself as more picks are graded. A rule has to prove it beats the line before it shows in ★ Good price. Spreads and totals left out (near break-even). Statistical output, not betting advice.</p>`; }
/* situations (scripts/situations.py, every publish): proven spots tag today's picks; the rest is shown as tested */
S.sit=null;
function loadSit(){ if(S.sit!==null) return; S.sit=0; fetch('data/situations.json',{cache:'no-cache'}).then(r=>r.ok?r.json():null).then(j=>{ S.sit=j||{}; boRerender(); }).catch(()=>{ S.sit={}; }); }
function sitMatch(rule,lg,p){
  if(rule.lg!=='all'&&rule.lg!==lg) return null; const sp=rule.spec; if(!sp) return null;
  if(rule.market==='ats'){ const m=/^(.*\S)\s+([+-]?\d+(?:\.\d+)?)$/.exec(p.spreadPick||''); if(!m) return null; const t=m[1], n=parseFloat(m[2]);
    if(sp.dog!=null&&(n>0?1:0)!==sp.dog) return null; if(sp.home!=null&&((t===p.home)?1:0)!==sp.home) return null; if(sp.same!=null&&((t===p.pick)?1:0)!==sp.same) return null;
    if(sp.smin!=null&&!(Math.abs(n)>=sp.smin&&Math.abs(n)<sp.smax)) return null; return p.spreadPick; }
  if(rule.market==='tot'){ if(!p.lean||p.fTotal==null||p.total==null) return null; const gp=Math.abs(+p.fTotal-+p.total);
    if(sp.lean&&p.lean!==sp.lean) return null; if(sp.gmin!=null&&!(gp>=sp.gmin&&gp<sp.gmax)) return null; return p.lean+' '+p.total; }
  return null;
}
function sitTestHTML(){   // Dec 14 2026: renamed; it shadowed the live sitHTML(g) on every game card
  loadSit(); const J=S.sit; if(!J||!J.rows) return '';
  const pc=x=>x==null?'—':x.toFixed(1)+'%', lgN=l=>l==='all'?'All':HLG[l]||l;
  let today='';
  if(J.proven&&J.proven.length){ const hits=[];
    for(const {lg,g} of pbGames()){ const p=findPick(g,lg); if(!p) continue; for(const r of J.proven){ const m=sitMatch(r,lg,p); if(m) hits.push({lg,g,r,m}); } }
    today=`<h4 style="margin:10px 0 4px">Today’s picks in a proven spot</h4>${hits.length?`<div class="hm-list">${hits.slice(0,12).map(h=>`<button class="hm-row" type="button" data-hgo="${h.lg}|${h.g.id}|${ymd(h.g.date)}"><span class="hm-lg">${esc(HLG[h.lg])}</span><span class="hm-m"><b>${esc(h.m)}</b><span class="muted">${esc(h.g.away.abbr||'')} @ ${esc(h.g.home.abbr||'')} · ${esc(h.r.label)} (${h.r.w}–${h.r.n-h.r.w}, ${pc(h.r.pct)})</span></span></button>`).join('')}</div>`:'<p class="muted" style="margin:0">None on today’s slate.</p>'}`; }
  const show=J.rows.filter(r=>r.status).slice(0,12);
  const rng=r=>r.ci?`<small class="muted" style="display:block">${Math.round(r.ci[0])}–${Math.round(r.ci[1])}%</small>`:'';
  const row=r=>`<tr><td>${r.status==='proven'?'✅ ':''}${esc(lgN(r.lg))} · ${esc(r.label)} <small class="muted">${r.market==='ats'?'spread':r.market==='open'?'backfill · look-ahead':'total'}</small></td><td>${r.w}–${r.n-r.w}</td><td><b>${pc(r.pct)}</b>${rng(r)}</td><td>${r.z.toFixed(2)}</td><td>${pc(r.half1)} / ${pc(r.half2)}</td></tr>`;
  return `<details class="panel hdeet"${J.proven&&J.proven.length?' open':''}><summary><div><h3>Situations tested (${J.tested})</h3><p class="sub">${J.proven&&J.proven.length?`<b>${J.proven.length} proven</b> · `:'None proven yet · '}spreads and totals in specific spots, vs the ${J.break_even}% break-even</p></div></summary><div class="dbody">
    <p class="sub" style="margin:0 0 6px">Every graded pick, split by things known before the game: underdog or favorite, home or road, spread size, rest days and back-to-backs, neutral site, ranked teams, and the size and side of the model’s total gap. With this many tests a few look good by luck, so a spot only counts as proven with ${esc(J.bar)}. These held up in both halves but aren’t proven:</p>
    ${today}<div class="tbl"><table class="btable"><thead><tr><th>Situation</th><th>Record</th><th>Win</th><th>z</th><th>1st / 2nd half</th></tr></thead><tbody>${show.map(row).join('')||'<tr><td colspan="5" class="muted">Nothing above break-even in both halves.</td></tr>'}</tbody></table></div>
    <p class="lc-note">z = how far above the ${J.break_even}% break-even, in standard errors (1.0 happens by luck about 1 time in 6; 2.33 about 1 in 100). Small number under Win = the 95% range for the true rate. With ${J.tested} spots tested, the best one would show a z of about ${J.luck_z!=null?J.luck_z.toFixed(1):'2.5'} from luck alone, so nothing near that means anything. Rechecked every 30 min as games are graded.</p></div></details>`;
}
/* Dec 12 2026 deep dive: the college hoops model's edge may live at the OPENING line (posted ~3-5 PM CT the day before).
   Stats review (same night): the backfill compared the 8 AM game-day model to the night-before opener, so it had a look-ahead;
   it's shown labeled and can't be proven. The real test is the pre-registered night-before log (situations.json opener_live,
   rule locked Dec 12): 3+ pts off, graded at the number when the alert goes out, vs 52.38%, final look at 1,160 games,
   early count only at z >= 3.0, CLV t-stat as the early signal. */
S.earlyF=S.earlyF||{};
function loadEarly(d){ if(S.earlyF[d]!==undefined) return; S.earlyF[d]=null; fetch(`data/cbb/early/${d}.json`,{cache:'no-cache'}).then(r=>r.ok?r.json():{}).then(j=>{ S.earlyF[d]=j||{}; boRerender(); }).catch(()=>{ S.earlyF[d]={}; }); }
function earlyHTML(){
  const J=S.sit, O=J&&J.opener?J.opener.filter(r=>r.lg==='cbb'):[], L=(J&&J.opener_live)||[], PR=(J&&J.prereg)||null; const isoD=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate()), days=[isoD(new Date()),isoD(new Date(Date.now()+864e5))]; days.forEach(loadEarly);   // Dec 19 2026: files are YYYY-MM-DD (ymd() gave YYYYMMDD, so these never loaded)
  const pc=x=>x==null?'—':Math.round(x)+'%', rg=r=>r.ci?`<small class="muted" style="display:block">${Math.round(r.ci[0])}–${Math.round(r.ci[1])}%</small>`:'';
  const ST={proven:'✅ proven',failed:'❌ failed',clv_positive:'📈 beats close',collecting:'collecting',exploratory:'shown only'};
  const clvC=r=>r.clv_avg==null?'—':`${r.clv_avg>0?'+':''}${r.clv_avg.toFixed(2)} pts${r.clv_t!=null?`<small class="muted" style="display:block">t ${r.clv_t.toFixed(1)}</small>`:''}`;
  const T3=L.find(r=>r.tested);
  const live=L.length?`<div class="tbl"><table class="btable"><thead><tr><th>Night-before</th><th>At alert #</th><th>CLV</th><th>Status</th></tr></thead><tbody>${L.map(r=>`<tr><td>${r.tested?'<b>':''}${esc(r.label.replace(' the night-before line',''))}${r.tested?'</b> · the test':''}</td><td>${r.n?`<b>${r.w}–${r.n-r.w}</b> (${pc(r.pct)})${rg(r)}`:'<span class="muted">none graded yet</span>'}</td><td>${clvC(r)}</td><td>${esc(ST[r.status]||r.status)}</td></tr>`).join('')}</tbody></table></div>
    ${PR&&T3?`<p class="lc-note">Test locked ${esc(PR.locked)} before any result: model side ${PR.gap}+ pts off, graded at the ${esc(PR.graded_at)}, vs ${PR.baseline}%. Final look at ${PR.final_n.toLocaleString()} games (${T3.to_final.toLocaleString()} to go); it counts early only at z ≥ ${PR.interim_z} (100+ games), because checking every day makes luck look real. CLV = closing-line value, how far the line moved toward the side after the alert. It’s the faster signal: a t of ${PR.clv_t}+ on ${PR.clv_min}+ games means it beats the close.</p>`:''}`:'';
  const tbl=O.length?`<details class="hdeet" style="margin-top:8px"><summary><div><h4 style="margin:0">Backfill (look-ahead, reference only)</h4><p class="sub" style="margin:0">8 AM game-day model vs the night-before opener</p></div></summary><div class="dbody"><div class="tbl"><table class="btable"><thead><tr><th>Off by</th><th>Opener</th><th>Close</th><th>Line moved</th></tr></thead><tbody>${O.map(r=>`<tr><td>${esc(r.label.replace('Model side vs the opening line, ',''))}</td><td><b>${r.w}–${r.n-r.w}</b> (${pc(r.pct)})${rg(r)}</td><td>${pc(r.close_pct)}</td><td>${r.moved_toward}↗ ${r.moved_away}↘</td></tr>`).join('')}</tbody></table></div>
    <p class="lc-note">The 8 AM model already knew the previous night’s results and news that the opener didn’t, so some of this is the model seeing what moved the line. vs ${J.break_even}% break-even the 3+ row is z ${O[0]?O[0].z.toFixed(1):'—'}. Kept for reference; it can’t be proven.</p></div></details>`:'';
  const items=[]; for(const d of days){ const E=S.earlyF[d]; for(const g of (E&&E.games)||[]) items.push(g); }
  const now=Date.now();
  const rows=items.map(g=>{ const m=/^(.*\S)\s+([+-]?\d+(?:\.\d+)?)$/.exec(g.side||''); const L=S.lines&&S.lines['cbb|'+g.id]; if(!m) return '';
    const team=m[1], was=parseFloat(m[2]), last=L&&L.s&&L.s.length?L.s[L.s.length-1][1]:null, cur=last==null?null:(team===g.home?last:-last);
    const st=L&&L.date&&Date.parse(L.date)<now?'<span class="muted">started</span>':cur==null?'<span class="muted">no line now</span>':cur===was?'<b class="good">still at the early number</b>':cur<was?`<b class="bad">now ${cur>0?'+':''}${cur}</b> <span class="muted">(moved ${(was-cur).toFixed(1)} toward the model)</span>`:`<b class="good">now ${cur>0?'+':''}${cur}</b> <span class="muted">(moved ${(cur-was).toFixed(1)} the other way: better number)</span>`;
    return `<div class="st-row"><span class="hm-lg">CBB</span><b>${esc(g.side)}</b><span class="muted" style="text-align:right">${esc(g.tip)} ${esc(g.date.slice(5))}</span><span class="muted">${esc(g.away)} @ ${esc(g.home)} · model ${g.gap} pts off the early line · ${st}</span></div>`; }).join('');
  const tw=O[0]?Math.round(100*O[0].moved_toward/Math.max(1,O[0].moved_toward+O[0].moved_away)):null;
  return `<div class="panel"><h3 style="margin:0 0 4px">⏰ Lead to test: college hoops early</h3>
    <p class="sub" style="margin:0 0 8px">The one place the model shows signs of an edge${tw!=null?`: in the backfill, lines it was 3+ pts off moved toward it ${tw}% of the time`:''}. That backfill had a look-ahead, so the real test starts with the night-before runs (5:41 and 8:41 PM CT). Graded at the number in the alert, not the opener, since that’s what can actually be bet. Not proven:</p>${live}${tbl}
    <h4 style="margin:12px 0 2px">Early ★ (only once a rule is proven)</h4>${rows||'<p class="muted" style="margin:0">None. Since Dec 23 a spread ★ needs 150+ graded picks and 95% confidence. The night-before picks are still logged and graded in the table above.</p>'}
    <p class="lc-note">“Still at the early number” = the value is still there. A line that has moved toward the model means the market agreed and the extra value is gone. Early numbers have lower limits and move fast. Statistical output, not betting advice.</p></div>`;
}
/* Dec 23 2026: ideas being tested, no stars (scripts/watch.py -> data/watch/summary.json) */
S.watch=null;
function loadWatch(){ if(S.watchAt&&Date.now()-S.watchAt<15*60e3) return; S.watchAt=Date.now(); fetch('data/learn/state.json',{cache:'no-cache'}).then(r=>r.ok?r.json():null).then(j=>{ if(j){ S.learn=j; boRerender(); } }).catch(()=>{}); fetch('data/watch/summary.json',{cache:'no-cache'}).then(r=>r.ok?r.json():null).then(j=>{ if(j){ S.watch=j; boRerender(); } }).catch(()=>{}); }
function watchHTML(){
  const W=S.watch; if(!W||!W.tests) return '';
  const r=x=>x&&x.w+x.l?`<b>${x.w}–${x.l}</b> (${x.pct}%)`:'<span class="muted">none yet</span>';
  return `<div class="panel"><h3 style="margin:0 0 4px">🧪 Being tested (no stars)</h3>
    <p class="sub" style="margin:0 0 8px">Ideas that looked good on past games and now have to do it live. Each needs ${esc(W.bar)} against the 52.4% break-even.</p>
    <div class="mk-list">${W.tests.map(t=>`<div class="mk-row"><div><b>${esc(t.name)}</b></div>
      <div>Since ${esc((t.start||W.start).slice(5))}: ${r(t.now)}${t.passed?' ✅ passed':''}${t.next&&t.next.length?` · up next: <b>${t.next.map(esc).join(', ')}</b>`:''}</div>
      ${t.past?`<div class="muted">Past: ${r(t.past)} · ${esc(t.past_note)}</div>`:''}${t.check&&t.check.w+t.check.l?`<div class="muted">Check: ${r(t.check)} · ${esc(t.check_note)}</div>`:''}${t.note?`<div class="muted">${esc(t.note)}</div>`:''}</div>`).join('')}</div>
    ${totalsHTML(W.totals)}${modelsHTML(W.models)}
    <p class="lc-note">Statistical output, not betting advice.</p></div>`;
}
function totalsHTML(T){   // Dec 27 2026: closing-line value on game totals (scripts/totals_watch.py)
  if(!T||!T.length) return ''; const cl=x=>x.clv==null?'—':`${x.clv>0?'+':''}${x.clv.toFixed(2)}`, tr=(t,x,n)=>`<tr><td>${esc(n)}</td><td>${x.n?`${x.toward}–${x.away}`:'—'}</td><td>${cl(x)}</td><td>${x.w+x.l?`${x.w}–${x.l} (${x.pct}%)`:'—'}</td></tr>`;
  return `<h3 style="margin:14px 0 4px">↕️ Over/unders: does the line move the model’s way?</h3><div class="tbl"><table class="btable"><thead><tr><th>Totals</th><th>With–vs</th><th>Avg</th><th>O/U</th></tr></thead><tbody>${T.map(t=>tr(t,t.all,HLG[t.lg]||t.lg)+(t.big.w+t.big.l?tr(t,t.big,`${t.gap}+ off`):'')).join('')}</tbody></table></div>
    <p class="lc-note">With–vs = games where the total then moved toward or away from the model, and Avg is how far. O/U is the model’s side at the number when the pick was saved; break-even is 52.4%. Every game counts, including ones with no lean shown. NHL closing totals start Dec 27.</p>`;
}
function modelsHTML(M){   // Dec 23 2026: upgraded models running beside the live ones
  if(!M||!M.length) return '';
  const f=(m,v)=>m.unit==='pts'?Number(v).toFixed(2):Number(v).toFixed(3);
  // Dec 24 2026: scripts/learn.py picks the model in use, and changes it by itself when the other one clearly wins
  const LM=(S.learn&&S.learn.models)||{}, lu=m=>{ const L=LM[m.id]; if(!L) return m.live?'now live':'side by side'; return (L.use==='new'?'now live':L.auto?'old one live':'side by side')+(L.stretch&&L.stretch!==1?` · margins x${L.stretch}`:''); };
  const line=(m,a)=>`upgraded <b>${f(m,a[0])}</b>, ${m.live?'old':'live'} ${f(m,a[1])}, Vegas ${f(m,a[2])}`;
  const grp=(u,t)=>{ const x=M.filter(m=>m.unit===u); return x.length?`<p class="sub" style="margin:10px 0 4px">${t}</p><div class="mk-list">${x.map(m=>`<div class="mk-row"><div><b>${esc(m.name)}</b> <span class="muted">${lu(m)}</span></div>
    <div>Since 12-23, ${m.n} game${m.n===1?'':'s'}: ${m.n?line(m,m.now):'<span class="muted">none graded yet</span>'}</div>
    <div class="muted">Past: ${line(m,m.past)} · ${Number(m.past_n).toLocaleString()} games, ${esc(m.span)}</div></div>`).join('')}</div>`:''; };
  return `<h3 style="margin:14px 0 4px">🔧 Upgraded models vs the old ones</h3>${grp('pts','Average miss in points. Lower is better.')}${grp('ll','Win-chance error (log loss). Lower is better; small gaps matter.')}${learnHTML()}`;
}
function learnHTML(){
  const L=S.learn; if(!L||!L.models) return '';
  const c=(L.log||[]).slice(0,4);
  return `<p class="sub" style="margin:10px 0 4px">Self-learning: checked daily. College hoops, NBA, NHL and NFL switch models by themselves after ${esc(L.bar)}; the others email you.${L.models.nfl?` NFL: ${L.models.nfl.n||0} of ${L.models.nfl.need||150} games.`:''}${L.follow&&L.follow.n?` Games switched to the Vegas favorite: ${L.follow.favorite}–${L.follow.model}.`:' When the model goes against Vegas, the pick is the favorite (since Dec 25).'}</p>${c.length?`<div class="mk-list">${c.map(x=>`<div class="mk-row"><div class="muted">${esc(x.date.slice(5,10))}</div><div>${esc(x.text)}</div></div>`).join('')}</div>`:'<p class="muted" style="margin:0">No changes yet.</p>'}`;
}
/* Dec 24 2026: picks that beat the Coinbase price after the fee, and what they'd have returned (scripts/bets.py keeps the record) */
function loadBets(){ if(S.betsAt&&Date.now()-S.betsAt<5*60e3) return; S.betsAt=Date.now(); fetch('data/bets.json',{cache:'no-cache'}).then(r=>r.ok?r.json():null).then(j=>{ if(j){ S.bets=j; boRerender(); } }).catch(()=>{}); const u=S.kal&&S.kal.updated; loadKalshi().then(()=>{ if(S.kal&&S.kal.updated!==u) boRerender(); }); }
function betsHTML(){
  if(NOODDS) return ''; loadBets();
  let priced=0,big=0; const L=[];
  for(const {lg,g} of pbGames()){ const p=findPick(g,lg), k=p&&kalBuy(g,p,lg); if(!k) continue; priced++; if(k.e>=8) big++; else if(k.e>0) L.push({lg,g,p,k}); }
  L.sort((a,b)=>b.k.e-a.k.e);
  const J=S.bets, B=(J&&J.bets)||[], d=B.filter(b=>b.ret!=null), w=d.filter(b=>b.won).length, r=d.reduce((a,b)=>a+b.ret,0)*10, M=v=>(v<0?'−$':'+$')+Math.abs(v).toFixed(2);
  const row=o=>`<button class="hm-row" type="button" data-hgo="${o.lg}|${o.g.id}|${ymd(o.g.date)}"><span class="hm-lg">${esc(HLG[o.lg]||o.lg)}</span><span class="hm-m"><b>${esc(o.p.pick)} at ${kbC(o.k.c)}</b><span class="muted">${esc(o.g.away.abbr||'')} @ ${esc(o.g.home.abbr||'')} · ${o.g.date.toLocaleString([],{weekday:'short',hour:'numeric',minute:'2-digit'})} · pick ${Math.round(o.p.win)}%, needs ${Math.round(o.k.need)}%</span></span><span>${kbE(o.k.e)}</span></button>`;
  return `<div class="panel" id="bets"><h3 style="margin:0 0 4px">💵 Worth a bet</h3><p style="margin:0 0 6px"><b>Record so far:</b> ${!J?'loading…':d.length?`${w}–${d.length-w}, <b class="${r>=0?'good':'bad'}">${M(r)}</b> if you’d put $10 on each (${r>=0?'+':'−'}${Math.abs(r/d.length*10).toFixed(1)}%)`:'none finished yet'}</p><p class="sub" style="margin:0 0 8px">Picks whose win % beats the Coinbase price plus the ${CB_FEE}¢ fee. ${priced?`${L.length} of ${priced} priced picks clear it right now.`:'No prices on upcoming picks yet.'}${big?` ${big} left out: a gap of 8+ is usually news the model hasn’t seen.`:''}</p>
    ${L.length?`<div class="hm-list">${L.slice(0,12).map(row).join('')}</div>`:priced?'<p class="muted" style="margin:0">Nothing today. Skipping is the right play when the price is already fair.</p>':''}
    <p class="sub" style="margin:8px 0 0">${B.length>d.length?`${B.length-d.length} waiting on a result. `:''}${d.length<100?'Too few to prove anything until about 100. ':''}Paper record since ${J&&J.since?esc(J.since.slice(5)):'12-24'}, at the first price that cleared.</p></div>`;
}
/* Dec 26 2026: early lines. scripts/early_lines.py prices every game within 15 min of its line posting (data/early/board.json). */
function loadEL(){ if(S.elAt&&Date.now()-S.elAt<5*60e3) return; S.elAt=Date.now(); fetch('data/early/board.json',{cache:'no-cache'}).then(r=>r.ok?r.json():null).then(j=>{ if(j){ S.elB=j; boRerender(); } }).catch(()=>{}); }
const EL_BIG=lg=>lg==='nhl'?5:3;
function earlyLinesHTML(){
  if(NOODDS) return ''; loadEL(); const J=S.elB; if(!J) return '';
  const now=Date.now(), G=(J.games||[]).filter(g=>Date.parse(g.start)>now), lgs=['nfl','cfb','nba','cbb','nhl'].filter(l=>G.some(g=>g.lg===l)), sg=v=>v===0?'PK':(v>0?'+':'')+v, f=S.elLg&&lgs.includes(S.elLg)?S.elLg:'all';
  const L=G.filter(g=>f==='all'||g.lg===f).sort((a,b)=>(a.news||0)-(b.news||0)||b.gap/EL_BIG(b.lg)-a.gap/EL_BIG(a.lg)), big=L.filter(g=>!g.news&&g.gap>=EL_BIG(g.lg)), N=S.elAll?L.length:Math.min(L.length,8);
  const fav=(g,m)=>Math.abs(m)<.05?'even':m>0?`${g.home} by ${m.toFixed(1)}`:`${g.away} by ${(-m).toFixed(1)}`;
  const row=g=>{ const h=g.lg==='nhl', d=new Date(g.start), mv=g.moved, soon=d-now<6*864e5, op=g.open==null||h||g.open===g.line?null:(g.side===g.home?g.open:-g.open);
    const move=!mv?'':mv>0?`<b class="bad">${mv.toFixed(1)} gone</b> since first priced`:`<b class="good">${(-mv).toFixed(1)} better</b> than first priced`;
    const bits=[`${esc(g.away)} @ ${esc(g.home)}`,d.toLocaleString([],soon?{weekday:'short',hour:'numeric',minute:'2-digit'}:{month:'numeric',day:'numeric',hour:'numeric',minute:'2-digit'})], b2=[h?`model ${(g.side===g.home?g.proj:100-g.proj).toFixed(0)}%, market ${g.num.toFixed(0)}%`:`model ${esc(fav(g,g.proj))}`];
    if(op!=null) b2.push(`opened ${sg(op)}`); if(g.total!=null&&g.proj_total!=null) b2.push(`total ${g.total}, model ${g.proj_total}`); if(move) b2.push(move); if(g.news) b2.push('big gap, usually news the model can’t see'); if(g.note) b2.push(`<b class="bad">${esc(g.note)}</b>`);
    return `<button class="hm-row" type="button" data-hgo="${g.lg}|${esc(g.id)}|${ymd(d)}"><span class="hm-lg">${esc(HLG[g.lg]||g.lg)}</span><span class="hm-m"><b>${esc(g.side)}${h?'':' '+sg(g.num)}${g.fresh?' <span class="good" style="font-size:11px">NEW</span>':''}</b><span class="muted">${bits.join(' · ')}</span><span class="muted">${b2.join(' · ')}</span></span><span${g.news?' class="muted"':''} style="text-align:right"><b>${g.gap.toFixed(1)}</b><small class="muted" style="display:block">${h?'% off':'pts off'}</small></span></button>`; };
  const R=J.record||{}, P=J.past||{}, rec=(x)=>x&&x.n?`${x.w}–${x.l}`:'', cl=x=>`${x.clv>0?'+':''}${x.clv.toFixed(2)}`;
  const tr=['nfl','cfb','nba','cbb','nhl'].flatMap(l=>{ const a=R[l]&&R[l].big, b=P[l], o=[]; if(b) o.push(`<tr><td>${HLG[l]} <small class="muted">replay</small></td><td>${b.toward}–${b.away}</td><td>${cl(b)}</td><td>${rec(b)}</td></tr>`); if(a) o.push(`<tr><td>${HLG[l]} <small class="muted">live</small></td><td>${a.toward}–${a.away}</td><td>${cl(a)}</td><td>${rec(a)}</td></tr>`); return o; }).join('');
  const up=new Date(J.updated);
  return `<div class="panel" id="earlyLines"><h3 style="margin:0 0 4px">⏰ Early lines</h3><p class="sub" style="margin:0 0 8px">Every game is priced within 15 minutes of its line posting. ${big.length} of ${L.length} ${big.length===1?'is':'are'} 3+ points off the line now${lgs.includes('nhl')&&(f==='all'||f==='nhl')?' (NHL: 5+ %)':''}. Updated ${up.toLocaleTimeString([],{hour:'numeric',minute:'2-digit'})}.</p>
    ${lgs.length>1?`<div class="hchips" style="margin-bottom:8px">${['all',...lgs].map(l=>`<button class="fchip" type="button" data-ellg="${l}" aria-pressed="${l===f}">${l==='all'?'All':HLG[l]}</button>`).join('')}</div>`:''}
    ${L.length?`<div class="hm-list">${L.slice(0,N).map(row).join('')}</div>${L.length>8?`<button class="linkbtn" type="button" data-elall="1" style="margin-top:6px">${S.elAll?'Show fewer':`Show all ${L.length}`}</button>`:''}`:'<p class="muted" style="margin:0">No lines up yet.</p>'}
    ${tr?`<details class="hdeet" style="margin-top:8px"><summary><div><h4 style="margin:0">Does getting in early pay?</h4><p class="sub" style="margin:0">Not proven. Early numbers beat the close in college hoops, but the bets are near break-even.</p></div></summary><div class="dbody"><div class="tbl"><table class="btable"><thead><tr><th>3+ off</th><th>With–vs</th><th>Avg</th><th>Record</th></tr></thead><tbody>${tr}</tbody></table></div>
    <p class="lc-note">With–vs = games where the line then moved toward or away from the model, and Avg is how far. Replay = your archived lines, Dec 2–25. Graded at the first number, never changed after. Break-even at −110 is 52.4%. NHL counts 5+ % and grades the winner, not a price.</p></div></details>`:''}
    <p class="lc-note">These use the model’s newest saved ratings, so late injuries and lineups may be missing. Your official picks, stars and records don’t change. Statistical output, not betting advice.</p></div>`;
}
document.addEventListener('click',e=>{ const t=e.target.closest('[data-ellg],[data-elall]'); if(!t) return; if(t.dataset.ellg){ S.elLg=t.dataset.ellg; S.elAll=false; } else S.elAll=!S.elAll; boRerender(); });
function renderOpp(){
  const el=$('hist'); if(!el) return;
  const chips=stChips();
  if(!S.home.t){ loadHome(); el.innerHTML=chips+'<div class="panel"><p class="muted">Loading today’s games and prices…</p></div>'; return; }
  if(!S.histJson){ loadHistJson(); el.innerHTML=chips+'<div class="panel"><p class="muted">Loading the model’s track record…</p></div>'; return; }
  const all=boOpps()||[], pos=all.filter(o=>o.ev>0&&o.edge>0), rest=all.filter(o=>!(o.ev>0&&o.edge>0)).sort((a,b)=>(b.w/100-b.nv)-(a.w/100-a.nv));
  const body=pos.length?`<div class="bo-l">${pos.slice(0,12).map(boCard).join('')}</div>`:'<div class="panel"><p class="muted" style="margin:0">No moneyline on today’s slate clears the bar once the model is checked against its history. Every pick is below, with its history and matchup.</p></div>';
  const close=rest.length?`<details class="panel hdeet"${pos.length?'':' open'}><summary><div><h3>${pos.length?'Didn’t make the cut':'Today’s picks, checked'} (${rest.length})</h3><p class="sub">Sorted by the model’s edge over the price. Its history says that edge mostly doesn’t show up.</p></div></summary><div class="dbody"><div class="bo-l">${rest.slice(0,15).map((o,i)=>boCard(o,pos.length+i)).join('')}</div></div></details>`:'';
  loadSit(); loadWatch(); el.innerHTML=chips+stWhy()+earlyLinesHTML()+betsHTML()+watchHTML()+earlyHTML()+`<div class="panel"><h3 style="margin:0 0 4px">🎯 Moneyline check</h3>${oppIntro()}</div>`+body+sitTestHTML()+close;
}
function renderStars(){
  stAuto(); if(S.stMode==='opp') return renderOpp();
  const el=$('hist'); const list=S.stars||[];
  const rows=list.map(({lg,p})=>{
    const ev=Object.values(S.stEv||{}).find(e=>e&&(p.id?e.id===p.id:(teamIs(p.away,e.away)&&teamIs(p.home,e.home))));
    const when=ev?ev.date:new Date(p.date+'T12:00:00'); return {lg,p,ev,when};
  }).sort((a,b)=>a.when-b.when);

  // Top-of-page summary: count, live, SU/ATS records on finished ★ picks
  let liveCount=0, bestFinished=0, bestWon=0, atsDone=0, atsWon=0;
  for(const {p,ev} of rows){
    if(!ev) continue;
    if(ev.state==='in') liveCount++;
    else if(ev.state==='post'){
      const r=grade(ev,p);
      if(r.su==='win'||r.su==='loss'){bestFinished++; if(r.su==='win') bestWon++;}
      if(r.ats==='win'||r.ats==='loss'){atsDone++; if(r.ats==='win') atsWon++;}
    }
  }
  const BM=S.stMode==='best';
  const tiles=stChips()+stWhy();

  // Group by calendar day
  const dayKey=(d)=>ymd(d);
  const todayKey=ymd(new Date()); const tomKey=ymd(new Date(Date.now()+864e5));
  const byDay=new Map();
  for(const r of rows){ const k=dayKey(r.when); if(!byDay.has(k)) byDay.set(k,[]); byDay.get(k).push(r); }
  const dayLabel=(k)=>{ if(k===todayKey) return 'Today'; if(k===tomKey) return 'Tomorrow'; const d=parseYmd(k); return d.toLocaleDateString([], {weekday:'long',month:'short',day:'numeric'}); };

  // Reuse the full game card() renderer league tabs use, by briefly swapping S.league per card
  const savedLg=S.league; let body='';
  const sortedKeys=[...byDay.keys()].sort();
  /* Jan 2 2027: games still to play first. Live, finished and later days fold; the first group with games opens when nothing is left to play today */
  const draw=items=>{ let h=''; for(const {lg,p,ev} of items){
      if(ev){ S.league=lg; h+=card(ev); }
      else{
        // Pick exists but ESPN event isn't posted yet — simple placeholder in the same card frame
        const kick=new Date(p.date+'T12:00:00').toLocaleDateString([], {weekday:'short',month:'numeric',day:'numeric'});
        h+=`<article class="game s-pre star-stub">
          <div class="g-top"><span class="status">${esc(kick)}</span><span class="g-tr"><span class="m-tag">${HLG[lg]||lg.toUpperCase()}</span></span></div>
          <div class="teams">
            <div class="trow"><span class="logo-ph"></span><div class="tname"><b>${esc(p.away)}</b></div><div class="score"></div></div>
            <div class="trow"><span class="logo-ph"></span><div class="tname"><b>${esc(p.home)}</b></div><div class="score"></div></div>
          </div>
          <div class="model"><div class="m-head"><span class="m-tag">Model</span>${p.best?`<span class="star">\u2605 Good price${p.value?': '+esc(p.value.side):''}</span>`:''}${p.bestOld?'<span class="bp-tag">✓ Likely winner</span>':''}</div>
            <div class="mgrid">
              <span class="mk">Pick</span><span class="mval"><b>${esc(p.pick)}</b> ${p.win}%${p.conf?` <span class="muted">· ${esc(p.conf)} confidence</span>`:''}</span><span></span>
              ${p.line?`<span class="mk">Line</span><span class="mval">${esc(lineTx(lg,lcFakeG(p),p,p.date+'T18:00:00'))}</span><span></span>`:''}
              ${p.vegas!=null?`<span class="mk">Vegas</span><span class="mval">${p.vegas}% on pick</span><span></span>`:''}
            </div>
            ${p.why?`<details class="why-d" style="margin-top:4px"><summary>Model's reasoning</summary><p class="why">${esc(p.why)}</p></details>`:''}
          </div>
          <div class="meta"><span>Live score loads once ESPN posts the game</span></div>
        </article>`;
      }
    } return `<div class="games stars-games">${h}</div>`; };
  const td=byDay.get(todayKey)||[], of=f=>td.filter(f), pre=of(x=>!x.ev||x.ev.state==='pre'), lv=of(x=>x.ev&&x.ev.state==='in'), fin=of(x=>x.ev&&x.ev.state==='post'), later=sortedKeys.filter(k=>k!==todayKey), gm=n=>`${n} game${n===1?'':'s'}`;
  const rec=BM?(bestFinished?`${bestWon}\u2013${bestFinished-bestWon} today`:gm(fin.length)):atsDone?`${atsWon}\u2013${atsDone-atsWon} vs the spread`:gm(fin.length);
  let first=!pre.length; const fold=(k,t,n,items)=>{ if(!items.length) return ''; const open=(S.stOpen||{})[k]??first; first=false; return `<details class="st-f" data-stf="${k}"${open?' open':''}><summary><b>${t}</b><span>${n}</span></summary>${open?draw(items):''}</details>`; };
  if(pre.length){ const all=S.stAll||pre.length<=10; body+=`<div class="st-h"><h2>Still to play today</h2><span>${gm(pre.length)}</span></div>${draw(all?pre:pre.slice(0,8))}${all?'':`<button class="st-m" type="button" data-stall="1">Show all ${pre.length}</button>`}`; }
  body+=fold('live','Live now',gm(lv.length),lv)+fold('fin','Finished',rec,fin)+later.map(k=>fold(k,dayLabel(k),gm(byDay.get(k).length),byDay.get(k))).join('');
  S.league=savedLg;

  const intro=S.stBusy?'<div class="stars-intro"><div class="sub muted">Loading live scores…</div></div>':'';
  el.innerHTML=recapHTML()+tiles+intro+(rows.length?body:`<div class="empty">No ${BM?'likely winners':'good-price picks (★)'} in the next 3 days${BM?' yet. They appear as soon as a model run publishes them':'. A spread ★ now needs a rule with 150+ graded picks that beats break-even with 95% confidence, and none has cleared it. Every pick is still logged and graded'}.</div>`);
}

/* ---------- UFC (fight cards + model from data/ufc.json, live status from ESPN) ---------- */
/* ---------- PGA Tour leaderboard (Dec 5 2026, scores only) ----------
   ESPN's golf scoreboard: one event, every player with total to par, round scores and hole-by-hole for each round. */
const PGA_SB=API+'golf/pga/scoreboard';
async function loadPGA(){
  if(S.pgFlight) return; S.pgFlight=true; const tok=S.token; S.pgBusy=!S.pga; if(S.league==='pga') renderPGA();
  fetch('data/pga/odds.json',{cache:'no-cache'}).then(r=>r.ok?r.json():null).then(o=>{ if(o){ S.pgOdds=o; if(S.league==='pga') renderPGA(); } }).catch(()=>{});
  try{ S.pga=await getJSON(PGA_SB,15000); S.pgErr=null; }catch(e){ S.pgErr=S.pga?'Couldn’t refresh from ESPN — showing the last update.':'Can’t reach ESPN for the leaderboard right now.'; }
  finally{ S.pgFlight=false; S.pgBusy=false; S.pgLast=Date.now(); }
  if(tok!==S.token||S.league!=='pga') return; renderPGA();
  const ev=S.pga&&S.pga.events&&S.pga.events[0], st=ev&&((ev.competitions||[])[0]||{}).status, live=st&&st.type&&st.type.state==='in';
  clearTimeout(S.pgTimer); S.pgTimer=setTimeout(()=>{ if(S.league==='pga') loadPGA(); }, live?45000:300000);
}
const toPar=v=>{ if(v==null||v==='') return null; if(/^E$/i.test(v)) return 0; const n=parseFloat(String(v).replace('+','')); return isNaN(n)?null:n; };
const parTxt=n=>n==null?'—':n===0?'E':(n>0?'+'+n:String(n));
function renderPGA(){ return renderPGA2(); }
document.addEventListener('toggle',e=>{ const d=e.target; if(d&&d.dataset&&d.dataset.sx){ S.sxOpen=S.sxOpen||{}; S.sxOpen[d.dataset.sx]=d.open; } },true);
document.addEventListener('click',e=>{ const b=e.target.closest('[data-pg]'); if(!b) return; S.pgOpen=S.pgOpen===b.dataset.pg?null:b.dataset.pg; renderPGA(); });
/* Dec 13 2026 (the owner: "do this"): PGA tab, new design.
   Header with the leader card · model odds bars (win + top 10) · race chart of the top 10 through the event ·
   leaderboard rows (position, movement since the round began, total, today with a holes-done ring, odds, rounds,
   an 18-square strip of this round) · projected cut line in rounds 1–2, missed-cut divider after · starred players
   pinned on top · tap a player for a real scorecard (par row, circles/squares, out/in, every round) · a live feed
   built from hole changes between refreshes. ESPN's hole scoreType is that hole vs par (not running), holes are listed
   in the order played (back-nine starters begin at 10), and the pars can differ by round (multi-course events). */
S.pgPin=new Set((()=>{ try{ return JSON.parse(store.get('pgpin')||'[]'); }catch(e){ return []; } })());
S.pgFeed=S.pgFeed||[]; S.pgPrev=S.pgPrev||null; S.pgRd=S.pgRd||{};
function pg2Prep(ev){
  const c=(ev.competitions||[])[0]||{}, st=c.status||{}, per=+st.period||1, state=(st.type||{}).state;
  const parV={};   // round → hole → {par: count}
  const rows=(c.competitors||[]).map(x=>{
    const A=x.athlete||{}, ls=(x.linescores||[]).filter(l=>l&&l.period!=null);
    const rounds={};
    for(const l of ls){ const hs=(l.linescores||[]).filter(h=>h&&h.value!=null).map(h=>({h:+h.period,s:+h.value,r:toPar(h.scoreType&&h.scoreType.displayValue)}));
      rounds[+l.period]={v:l.value!=null&&hs.length>=18?Math.round(l.value):null,dv:toPar(l.displayValue),holes:hs};
      for(const z of hs) if(z.r!=null&&z.h){ const pv=z.s-z.r, m=(parV[l.period]||(parV[l.period]={}))[z.h]||((parV[l.period][z.h])={}); m[pv]=(m[pv]||0)+1; } }
    const cur=rounds[per]||{holes:[]}, today=cur.holes.length?cur.holes.reduce((a,z)=>a+(z.r||0),0):null;
    const nR=Object.keys(rounds).length;
    return {id:String(x.id),name:A.displayName||'',short:A.shortName||A.displayName||'',flag:(A.flag||{}).href||'',tot:toPar(x.score),order:+x.order||999,
      rounds,per,today,thru:cur.holes.length,start:cur.holes.length?cur.holes[0].h:null,nR};
  });
  const pars={}; for(const r in parV){ pars[r]={}; for(const h in parV[r]){ const m=parV[r][h]; pars[r][h]=+Object.keys(m).sort((a,b)=>m[b]-m[a])[0]; } }
  // missed cut: after round 2, players without a round-3 score sink below the line
  const mc=r=>per>=3&&r.nR<3;
  rows.sort((a,b)=>mc(a)-mc(b)||(a.tot??999)-(b.tot??999)||a.order-b.order);
  const posOf=(list,val)=>{ const first=list.findIndex(z=>z===val); const n=list.filter(z=>z===val).length; return (n>1?'T':'')+(first+1); };
  const live=rows.filter(r=>!mc(r)), totals=live.map(r=>r.tot);
  rows.forEach(r=>{ r.mc=mc(r); r.pos=r.tot==null?'—':r.mc?'MC':posOf(totals,r.tot); r.posN=r.mc||r.tot==null?999:totals.indexOf(r.tot)+1; });
  // movement since the round started
  if(per>1){ const prev=live.map(r=>r.tot==null?null:r.tot-(r.today||0)).slice().sort((a,b)=>(a??999)-(b??999));
    live.forEach(r=>{ if(r.tot==null) return; const pt=r.tot-(r.today||0), pp=prev.indexOf(pt)+1; r.move=r.thru?pp-r.posN:0; }); }
  return {rows,per,state,status:st,pars,c};
}
const PG_RD=['','Round 1','Round 2','Round 3 · Moving day','Final round'];
const pgRel=d=>d==null?'':d<=-2?'eag':d===-1?'bir':d===1?'bog':d>=2?'dbl':'par';
function pg2Strip(r){
  const cur=(r.rounds[r.per]||{holes:[]}).holes, by={}; for(const z of cur) by[z.h]=z;
  return `<span class="pg2-strip" aria-hidden="true">${Array.from({length:18},(_,i)=>{ const z=by[i+1]; return `<i class="${z?pgRel(z.r):''}${i===8?' t':''}"></i>`; }).join('')}</span>`;
}
function pg2Ring(n){ const f=Math.min(1,n/18), C=2*Math.PI*8; return `<svg class="pg2-ring" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="8" class="bg"/><circle cx="10" cy="10" r="8" class="fg" stroke-dasharray="${(f*C).toFixed(2)} ${C.toFixed(2)}" transform="rotate(-90 10 10)"/></svg>`; }
function pg2Card(r,D){
  const rd=S.pgRd[r.id]||r.per, R=r.rounds[rd]||{holes:[]}, P=D.pars[rd]||{}, by={}; for(const z of R.holes) by[z.h]=z;
  const tabs=[1,2,3,4].filter(n=>r.rounds[n]).map(n=>`<button type="button" data-pgrd="${esc(r.id)}|${n}" aria-pressed="${n===rd}">R${n}</button>`).join('');
  const half=(a,b,lab)=>{ let ps=0,ss=0,sc=0; const hs=[]; for(let h=a;h<=b;h++){ hs.push(h); if(P[h]) ps+=P[h]; if(by[h]){ ss+=by[h].s; sc++; } } return {hs,ps,ss,sc,lab}; };
  const F=half(1,9,'Out'), B=half(10,18,'In');
  const cell=h=>{ const z=by[h]; return z?`<td><span class="pg2-sc ${pgRel(z.r)}">${z.s}</span></td>`:'<td></td>'; };
  const tbl=`<div class="pg2-tw"><table class="pg2-tbl"><thead><tr><th>Hole</th>${F.hs.map(h=>`<th>${h}</th>`).join('')}<th class="t">Out</th>${B.hs.map(h=>`<th>${h}</th>`).join('')}<th class="t">In</th><th class="t">Tot</th></tr></thead>
    <tbody><tr class="par"><th>Par</th>${F.hs.map(h=>`<td>${P[h]||''}</td>`).join('')}<td class="t">${F.ps||''}</td>${B.hs.map(h=>`<td>${P[h]||''}</td>`).join('')}<td class="t">${B.ps||''}</td><td class="t">${F.ps+B.ps||''}</td></tr>
    <tr><th>${esc(r.short)}</th>${F.hs.map(cell).join('')}<td class="t">${F.sc?F.ss:''}</td>${B.hs.map(cell).join('')}<td class="t">${B.sc?B.ss:''}</td><td class="t">${F.sc+B.sc?F.ss+B.ss:''}</td></tr></tbody></table></div>`;
  const rel=R.holes.length?R.holes.reduce((a,z)=>a+(z.r||0),0):null, cnt=k=>R.holes.filter(z=>pgRel(z.r)===k).length;
  return `<div class="pg2-card"><div class="pg2-ch"><div class="ar-seg" role="group" aria-label="Round">${tabs}</div><span class="mono">${R.holes.length?`${parTxt(rel)} · ${R.holes.length===18?'F':'thru '+R.holes.length}`:'not started'}</span></div>${tbl}
    <div class="pg2-cl"><span><i class="pg2-sc eag">3</i>Eagle ${cnt('eag')}</span><span><i class="pg2-sc bir">3</i>Birdie ${cnt('bir')}</span><span><i class="pg2-sc par">4</i>Par ${cnt('par')}</span><span><i class="pg2-sc bog">5</i>Bogey ${cnt('bog')}</span><span><i class="pg2-sc dbl">6</i>Double+ ${cnt('dbl')}</span></div></div>`;
}
/* Dec 14 2026: season stats from ESPN for the open player (data/pga_stats.json, scripts/team_sources.py pgastats). */
function pgStatsHTML(r){ const c=S.pgStats||(S.pgStats={d:null,at:0}); if(Date.now()-c.at>6e5){ c.at=Date.now();
    getJSON('data/pga_stats.json?t='+Math.floor(Date.now()/6e5)).then(j=>{ if(j&&j.players){ c.d=j.players; if(S.league==='pga') renderPGA(); } }).catch(()=>{}); }
  const x=c.d&&c.d[r.id]; if(!x) return '';
  const it=(lab,k,f,lowBetter)=>x[k]==null?'':`<span><small>${lab}</small><b class="mono">${f(x[k])}</b>${x[k+'Rk']?`<i>#${x[k+'Rk']}</i>`:''}</span>`;
  const p1=v=>(+v).toFixed(1), pc=v=>(+v).toFixed(1)+'%';
  return `<div class="pg2-card pg2-st"><div class="pg-hd">${x.season||''} season · ESPN</div><div class="pg2-stg">${[
    it('Scoring avg','avg',p1),it('Birdies / round','bird',v=>(+v).toFixed(2)),it('Driving distance','dist',v=>(+v).toFixed(0)+' yds'),it('Driving accuracy','fwy',pc),
    it('Greens in reg.','gir',pc),it('Putts per GIR','pgir',v=>(+v).toFixed(3)),it('Sand saves','sand',pc),
    x.ev!=null?`<span><small>Events · cuts · top 10s · wins</small><b class="mono">${x.ev} · ${x.cuts??'—'} · ${x.top10??'—'} · ${x.wins??0}</b></span>`:''].join('')}</div></div>`; }
function pg2Row(r,D,O){
  const open=S.pgOpen===r.id, pin=S.pgPin.has(r.id), o=O&&O.players[r.id], pc=v=>v==null?'—':v>=99.5?'>99%':v<0.5&&v>0?'<1%':Math.round(v)+'%';
  const mv=r.move?`<span class="pg2-mv ${r.move>0?'up':'dn'}" title="${r.move>0?'Up':'Down'} ${Math.abs(r.move)} since the round started">${r.move>0?'▲':'▼'}${Math.abs(r.move)}</span>`:'<span class="pg2-mv"></span>';
  const td=r.thru?`<span class="pg2-td">${pg2Ring(r.thru)}<span><b class="mono ${r.today<0?'under':r.today>0?'over':''}">${parTxt(r.today)}</b><small>${r.thru>=18?'F':'thru '+r.thru}${r.start===10&&r.thru<18?'*':''}</small></span></span>`:`<span class="pg2-td"><small>${r.mc?'cut':'—'}</small></span>`;
  const rds=[1,2,3,4].map(n=>{ const x=r.rounds[n]; return `<i>${x&&x.v!=null?x.v:''}</i>`; }).join('');
  return `<div class="pg2-row${open?' open':''}${pin?' pin':''}${r.bub?' bub':''}${r.mc?' mc':''}${r.posN===1?' lead':''}" data-pg="${esc(r.id)}" role="button" tabindex="0" aria-expanded="${open}">
    <span class="pg2-pos mono">${esc(r.pos)}</span>${mv}
    <span class="pg2-nm">${r.flag?`<img src="${esc(r.flag)}" alt="" loading="lazy">`:''}<b>${esc(innerWidth<520?r.short:r.name)}</b><button type="button" class="pg2-star${pin?' on':''}" data-pgpin="${esc(r.id)}" aria-pressed="${pin}" aria-label="${pin?'Unpin':'Pin'} ${esc(r.name)}">${pin?'★':'☆'}</button></span>
    <b class="pg2-tot mono ${r.tot<0?'under':r.tot>0?'over':''}">${parTxt(r.tot)}</b>${td}
    ${O?`<span class="pg2-od">${o?`<b class="mono">${pc(o.win)}</b><small>${pc(o.top10)} top 10</small>`:'<small>—</small>'}</span>`:''}
    <span class="pg2-rd mono">${rds}</span>${pg2Strip(r)}
  </div>${open?pg2Card(r,D)+pgStatsHTML(r):''}`;
}
function pg2Race(D){
  const top=D.rows.filter(r=>!r.mc&&r.tot!=null).slice(0,10); if(!top.length) return '';
  const series=top.map(r=>{ const pts=[0]; let c=0; for(let n=1;n<=4;n++){ const R=r.rounds[n]; if(!R) break; for(const z of R.holes){ c+=z.r||0; pts.push(c); } } return {r,pts}; });
  const N=Math.max(18,...series.map(s=>s.pts.length-1)), lo=Math.min(0,...series.flatMap(s=>s.pts)), hi=Math.max(2,...series.flatMap(s=>s.pts));
  const W=600,H=220, X=i=>i/N*W, Y=v=>8+(v-lo)/(hi-lo||1)*(H-16);
  const COL=['#F5B544','#5CC8FF','#22C55E','#F472B6','#A78BFA','#FB923C','#2DD4BF','#E879F9','#94A3B8','#FACC15'];
  let grid=''; for(let k=18;k<N;k+=18) grid+=`<line x1="${X(k).toFixed(1)}" y1="0" x2="${X(k).toFixed(1)}" y2="${H}" class="rl"/>`;
  const zero=`<line x1="0" y1="${Y(0).toFixed(1)}" x2="${W}" y2="${Y(0).toFixed(1)}" class="z"/>`;
  const lines=series.map((s,i)=>`<path d="${s.pts.map((v,j)=>(j?'L':'M')+X(j).toFixed(1)+','+Y(v).toFixed(1)).join('')}" style="stroke:${COL[i]}" class="${i===0?'ld':''}"/>`).join('');
  const labs=series.map((s,i)=>({i,y:Y(s.pts[s.pts.length-1])/H*100,x:X(s.pts.length-1)/W*100,t:`${s.r.short.split(' ').slice(-1)[0]} ${parTxt(s.r.tot)}`}));
  labs.sort((a,b)=>a.y-b.y); for(let k=1;k<labs.length;k++) if(labs[k].y-labs[k-1].y<6.5) labs[k].y=labs[k-1].y+6.5;
  const rl=[]; for(let k=0;k<Math.ceil(N/18);k++) rl.push(`<span style="left:${(X(k*18+9)/W*100).toFixed(1)}%">R${k+1}</span>`);
  return `<section class="nx-card pg2-race"><div class="ar-h"><span>Race · top 10 to par, hole by hole</span><em>lower is better</em></div>
    <div class="pg2-rc"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Top 10 players' scores to par through the event">${grid}${zero}${lines}</svg>${labs.map(l=>`<span class="pg2-rl" style="top:${Math.min(97,l.y).toFixed(1)}%;color:${COL[l.i]}">${esc(l.t)}</span>`).join('')}</div>
    <div class="pg2-rx">${rl.join('')}</div></section>`;
}
function pg2Odds(O,D){
  if(!O) return ''; const L=Object.entries(O.players).map(([id,v])=>({id,...v})).sort((a,b)=>b.win-a.win).slice(0,10); if(!L.length) return '';
  const mx=Math.max(...L.map(v=>v.win),1), k=v=>v>=80?5:v>=60?4:v>=40?3:v>=25?2:v>=10?1:0, pc=v=>v>=99.5?'>99%':v<0.5&&v>0?'<1%':Math.round(v)+'%';
  return `<section class="nx-card pg2-odds"><div class="ar-h"><span>Model odds${O.live?' · live':' · before round 1'}</span><em>win · top 10</em></div>${L.map(v=>`<div class="pg2-or"><span class="nm">${esc(v.name.split(' ').slice(-1)[0])}</span><div class="bars"><i class="w" style="width:${(v.win/mx*100).toFixed(1)}%"></i><i class="t" style="width:${Math.min(100,v.top10).toFixed(1)}%;background:${NX_RAMP[k(v.top10)]}"></i></div><b class="mono">${pc(v.win)}</b><small class="mono">${pc(v.top10)}</small></div>`).join('')}
    <p class="pg2-note">${O.sims?esc(O.sims)+' ':''}Simulations from each player's strokes-vs-field rating${O.updated?` · run ${new Date(O.updated).toLocaleTimeString([], {hour:'numeric',minute:'2-digit'})}`:''}. Stats only.</p></section>`;
}
function pg2FeedUpd(D){
  const now=Date.now(), cur={};
  for(const r of D.rows){ const R=r.rounds[r.per]; if(R) cur[r.id]={n:R.holes.length,last:R.holes[R.holes.length-1],r}; }
  if(S.pgPrev&&S.pgPrev.per===D.per){ for(const id in cur){ const c=cur[id], p=S.pgPrev.m[id]; if(!p||c.n<=p.n) continue;
      const R=c.r.rounds[c.r.per]; for(const z of R.holes.slice(p.n)) if(z.r&&z.r!==0) S.pgFeed.unshift({t:now,id,name:c.r.name,h:z.h,k:pgRel(z.r),tot:c.r.tot,pos:c.r.pos}); } S.pgFeed=S.pgFeed.slice(0,40); }
  else if(!S.pgFeed.length){ // first look: the latest notable hole for the top 25
    for(const r of D.rows.slice(0,25)){ const c=cur[r.id]; if(c&&c.last&&c.last.r&&c.r.thru<18) S.pgFeed.push({t:0,id:r.id,name:r.name,h:c.last.h,k:pgRel(c.last.r),tot:r.tot,pos:r.pos}); } }
  S.pgPrev={per:D.per,m:Object.fromEntries(Object.entries(cur).map(([k,v])=>[k,{n:v.n}]))};
}
function pg2Feed(D){
  if(D.state!=='in'||!S.pgFeed.length) return '';
  const W={eag:'eagles',bir:'birdies',bog:'bogeys',dbl:'makes double+ on'};
  return `<section class="nx-card pg2-feed"><div class="ar-h"><span>On the course</span><em>${S.pgFeed.some(f=>f.t)?'newest first':'latest hole'}</em></div>${S.pgFeed.slice(0,10).map(f=>`<div class="pg2-fe ${f.k}"><i class="pg2-sc ${f.k}"></i><p><b>${esc(f.name.split(' ').slice(-1)[0])}</b> ${W[f.k]||'plays'} ${f.h} → <b class="mono">${parTxt(f.tot)}</b>, ${esc(f.pos)}</p>${f.t?`<em class="mono">${new Date(f.t).toLocaleTimeString([], {hour:'numeric',minute:'2-digit'})}</em>`:''}</div>`).join('')}</section>`;
}
function renderPGA2(){
  const el=$('hist'), Dj=S.pga;
  if(!Dj){ el.innerHTML=`<div class="empty" style="margin-top:14px">${S.pgErr?esc(S.pgErr):'Loading the PGA Tour leaderboard…'}</div>`; return; }
  const ev=(Dj.events||[])[0];
  if(!ev){ const cal=((Dj.leagues||[])[0]||{}).calendar||[], nx=cal.filter(c=>new Date(c.endDate)>new Date()).slice(0,4);
    el.innerHTML=`<section class="nx-card pg2-none"><h2>No PGA Tour event this week</h2>${nx.length?`<div class="pg2-cal">${nx.map(c=>`<div><b>${esc(c.label)}</b><span>${new Date(c.startDate).toLocaleDateString([], {timeZone:'America/New_York',month:'short',day:'numeric'})} – ${new Date(c.endDate).toLocaleDateString([], {timeZone:'America/New_York',month:'short',day:'numeric'})}</span></div>`).join('')}</div>`:''}</section>`; return; }
  const D=pg2Prep(ev), t=D.status.type||{}, live=D.state==='in', fin=D.state==='post';
  const OD=S.pgOdds&&String(S.pgOdds.event_id)===String(ev.id)?S.pgOdds:null;
  pg2FeedUpd(D);
  // projected cut (rounds 1–2)
  const cutN=(OD&&OD.cut)||65; let cutAt=-1;
  if(D.per<=2&&!fin){ const L=D.rows.filter(r=>r.tot!=null); if(L.length>cutN){ const cs=L[cutN-1].tot; cutAt=D.rows.findIndex(r=>r.tot!=null&&r.tot>cs)-1; D.rows.forEach(r=>{ if(r.tot!=null&&Math.abs(r.tot-cs)<=1) r.bub=true; }); D.cutScore=cs; } }
  const lead=D.rows[0], ties=D.rows.filter(r=>r.tot===lead.tot&&!r.mc).length;
  const tv=[...new Set(((D.c.broadcasts)||[]).flatMap(b=>b.names||[]))].join(', ');
  const d1=new Date(ev.date), d2=new Date(ev.endDate||ev.date);
  const hd=`<section class="pg2-hd"><div class="pg2-ht"><span class="pg2-tag">${esc(fin?'Final':D.state==='pre'?'Up next':PG_RD[D.per]||('Round '+D.per))}</span>${live?'<span class="pg2-lv">Live</span>':''}<h2>${esc(ev.name)}</h2><p>${d1.toLocaleDateString([], {timeZone:'America/New_York',month:'short',day:'numeric'})} – ${d2.toLocaleDateString([], {timeZone:'America/New_York',month:'short',day:'numeric'})}${tv?` · ${esc(tv)}`:''} ${D.rows.length?` · ${D.rows.length} players`:''}${S.pgErr?` · <span class="muted">${esc(S.pgErr)}</span>`:''}</p></div>
    ${lead?`<div class="pg2-lc"><span class="k">${fin?'Winner':ties>1?`Leaders (${ties} tied)`:'Leader'}</span><div class="pg2-ln">${lead.flag?`<img src="${esc(lead.flag)}" alt="" loading="lazy">`:''}<b>${esc(lead.name)}</b></div><div class="pg2-ls"><b class="mono ${lead.tot<0?'under':''}">${parTxt(lead.tot)}</b><span>${lead.thru?`Today ${parTxt(lead.today)} · ${lead.thru>=18?'finished':(18-lead.thru)+' to play'}`:fin?'':'not started'}</span></div></div>`:''}</section>`;
  if(!D.rows.length){ el.innerHTML=`<div class="pg2">${hd}<div class="empty">The field isn’t posted yet. Play starts ${d1.toLocaleDateString([], {timeZone:'America/New_York',weekday:'long',month:'short',day:'numeric'})}; the leaderboard shows up here once ESPN lists the players.</div></div>`; return; }
  const pins=D.rows.filter(r=>S.pgPin.has(r.id));
  const head=`<div class="pg2-row pg2-head"><span class="pg2-pos">Pos</span><span class="pg2-mv"></span><span class="pg2-nm">Player</span><span class="pg2-tot">Total</span><span class="pg2-td">Today</span>${OD?'<span class="pg2-od">Win</span>':''}<span class="pg2-rd mono"><i>R1</i><i>R2</i><i>R3</i><i>R4</i></span></div>`;
  let body=''; D.rows.forEach((r,i)=>{ if(i>0&&r.mc&&!D.rows[i-1].mc) body+=`<div class="pg2-cut mc"><span>Missed the cut</span></div>`; body+=pg2Row(r,D,OD); if(i===cutAt) body+=`<div class="pg2-cut"><span>Projected cut · ${parTxt(D.cutScore)} (top ${cutN} & ties)</span></div>`; });
  el.innerHTML=`<div class="pg2">${hd}
    <div class="pg2-grid"><div class="pg2-main">${pins.length?`<section class="nx-card pg2-pins"><div class="ar-h"><span>Your players</span><em>★ to pin</em></div><div class="pg2-board${OD?' odds':''}">${pins.map(r=>pg2Row(r,D,OD)).join('')}</div></section>`:''}
      <section class="nx-card pg2-lb"><div class="ar-h"><span>Leaderboard</span><em>tap a player for the scorecard · * started on 10</em></div><div class="pg2-leg"><span><i class="eag"></i>Eagle</span><span><i class="bir"></i>Birdie</span><span><i class="par"></i>Par</span><span><i class="bog"></i>Bogey</span><span><i class="dbl"></i>Double+</span><span>▲▼ moves this round</span></div><div class="pg2-board${OD?' odds':''}">${head}${body}</div></section></div>
      <div class="pg2-side">${pg2Feed(D)}${pg2Odds(OD,D)}${pg2Race(D)}</div></div>
    <p class="pg2-note">Scores update every 45 seconds during play; model odds every 2 hours. Stats only.</p></div>`;
}
document.addEventListener('click',e=>{
  const pn=e.target.closest('[data-pgpin]'); if(pn){ e.stopPropagation(); const id=pn.dataset.pgpin; if(S.pgPin.has(id)) S.pgPin.delete(id); else S.pgPin.add(id); store.set('pgpin',JSON.stringify([...S.pgPin])); renderPGA(); return; }
  const rd=e.target.closest('[data-pgrd]'); if(rd){ e.stopPropagation(); const [id,n]=rd.dataset.pgrd.split('|'); S.pgRd[id]=+n; renderPGA(); return; }
},true);
document.addEventListener('keydown',e=>{ const r=e.target.closest&&e.target.closest('.pg2-row[data-pg]'); if(r&&(e.key==='Enter'||e.key===' ')&&e.target===r){ e.preventDefault(); r.click(); } });
const UFC_SB=API+'mma/ufc/scoreboard';
const etYmd=d=>{ const p=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(d); const g=t=>p.find(x=>x.type===t).value; return g('year')+g('month')+g('day'); };
async function loadUFC(){
  if(S.ufFlight) return; S.ufFlight=true; const tok=S.token; S.ufBusy=!S.ufc; if(S.league==='ufc') renderUFC();
  try{
    const r=await fetch('data/ufc.json',{cache:'no-cache'}).then(r=>r.ok?r.json():null).catch(()=>null); if(r&&r.events) S.ufc=r;
    const dates=new Set([''].concat(((S.ufc&&S.ufc.events)||[]).map(e=>etYmd(new Date(e.date)))));
    const live=S.ufLive||{}; let err=null;
    await Promise.all([...dates].map(async d=>{ try{ const j=await getJSON(UFC_SB+(d?'?dates='+d:''),15000);
      for(const ev of j.events||[]) for(const c of ev.competitions||[]){ const st=c.status||{}, t=st.type||{};
        live[String(c.id)]={state:t.state,detail:t.shortDetail||t.detail||'',period:st.period,clock:st.displayClock,date:new Date(c.date),ev:ev.name,
          win:Object.fromEntries((c.competitors||[]).map(x=>[String(x.id),x.winner]))}; } }catch(e){ err=e; } }));
    S.ufLive=live; S.ufErr=err&&!Object.keys(live).length?'Can’t reach ESPN for live fight status right now. Picks below are from the last model run.':null;
  } finally { S.ufFlight=false; S.ufBusy=false; S.ufLast=Date.now(); }
  if(tok!==S.token||S.league!=='ufc') return; renderUFC();
  clearTimeout(S.ufTimer); const soon=Date.now()+15*60000;
  const hot=Object.values(S.ufLive||{}).some(x=>x.state==='in'||(x.state==='pre'&&x.date<soon&&Date.now()-x.date<6*36e5));
  S.ufTimer=setTimeout(()=>{ if(S.league==='ufc') loadUFC(); }, hot?30000:180000);
}
function ufState(f){ const L=(S.ufLive||{})[f.id]; return L?L:{state:f.state,detail:'',win:{[f.a.id]:f.a.winner,[f.b.id]:f.b.winner}}; }
function ufPick(f){ return f.locked&&f.locked.pick?Object.assign({},f,f.locked):f; }
function ufRes(f){ const L=ufState(f), P=ufPick(f); if(L.state!=='post'||!P.pick) return null;
  const pid=P.pickId||(P.pick===f.a.name?f.a.id:f.b.id); const w=L.win||{};
  if(w[f.a.id]!==true&&w[f.b.id]!==true) return 'push'; return w[pid]===true?'win':'loss'; }
function ufVisible(f){ const P=ufPick(f);
  if(S.q&&![f.a.name,f.b.name,f.wc].some(x=>String(x||'').toLowerCase().includes(S.q))) return false;
  switch(S.ufFilter||'all'){ case 'best': return !!P.best; case 'value': return !!f.value; case 'dis': return P.agrees===false||(P.vegas!=null&&P.vegas<50); case 'live': return ufState(f).state==='in'; default: return true; } }
function ufTape(f){
  const a=f.a,b=f.b; const g={away:{abbr:a.short||a.name},home:{abbr:b.short||b.name}};
  const n=v=>v==null||v===''||isNaN(v)?null:+v;
  const rec=x=>{ const m=/^(\d+)-(\d+)/.exec(String(x.rec||'')); return m&&(+m[1]+ +m[2])?(+m[1])/(+m[1]+ +m[2]):null; };
  const inch=x=>{ const m=/(\d+)'\s*(\d+)/.exec(String(x.hdisp||'')); return m?(+m[1])*12+(+m[2]):null; };
  const R=(lab,av,hv,at,ht,o)=>Object.assign({lab,av,hv,a:at!=null?at:(av==null?null:String(av)),h:ht!=null?ht:(hv==null?null:String(hv))},o||{});
  const f2=(v,d,s)=>v==null?null:(+v).toFixed(d)+(s||'');
  const rows=[
    R('Record',rec(a),rec(b),esc(a.rec||'—'),esc(b.rec||'—')),
    R('UFC fights',n(a.nufc),n(b.nufc)),
    R('Age',n(a.age),n(b.age),null,null,{lower:true}),
    R('Height',inch(a),inch(b),esc(a.hdisp||'—'),esc(b.hdisp||'—'),{nob:true}),
    R('Reach',n(a.reach),n(b.reach),a.reach!=null?a.reach+'"':null,b.reach!=null?b.reach+'"':null),
    R('Sig strikes / min',n(a.lpm),n(b.lpm),f2(a.lpm,2),f2(b.lpm,2)),
    R('Strike accuracy',n(a.acc),n(b.acc),f2(a.acc,0,'%'),f2(b.acc,0,'%')),
    R('Takedowns / 15',n(a.td),n(b.td),f2(a.td,2),f2(b.td,2)),
    R('Sub attempts / 15',n(a.sub),n(b.sub),f2(a.sub,2),f2(b.sub,2)),
    R('KO/TKO rate',n(a.ko),n(b.ko),f2(a.ko,0,'%'),f2(b.ko,0,'%'),{nob:true}),
    R('Decision rate',n(a.dec),n(b.dec),f2(a.dec,0,'%'),f2(b.dec,0,'%'),{nob:true})];
  const l3=x=>(x.last3&&x.last3.length)?x.last3.map(r=>`<span class="l3 ${/^w/i.test(r)?'W':/^l/i.test(r)?'L':''}">${esc(r)}</span>`).join(''):'—';
  const txt=(lab,x,y)=>(x||y)?`<span class="ut-a">${x||'—'}</span><span class="ut-l">${lab}</span><span class="ut-b">${y||'—'}</span>`:'';
  return `<div class="detail"><div><h4>Tale of the tape</h4>${vsHTML(g,rows)}
    <div class="ut-txt">${txt('Last 3',l3(a),l3(b))}${txt('Stance',esc(a.stance||''),esc(b.stance||''))}${txt('Camp',esc(a.camp||''),esc(b.camp||''))}</div>
    <p class="vs-note">ESPN career stats, pulled toward the UFC average for fighters with few UFC fights. — = no UFC stats yet.</p></div></div>`;
}
function ufRow(t,f,P,L){
  const lost=L.state==='post'&&L.win&&L.win[t.id]===false&&Object.values(L.win).some(v=>v===true);
  const isPick=P.pick&&P.pick===t.name; const side=t.id===f.a.id?'a':'b';
  const img=t.head?`<img src="${esc(t.head)}" alt="" loading="lazy" onerror="this.onerror=null;this.src='${esc(t.flag||'')}'">`:t.flag?`<img src="${esc(t.flag)}" alt="" loading="lazy">`:'<span></span>';
  const right=L.state==='post'?(L.win&&L.win[t.id]===true?'<span class="uf-w">W</span>':''):(f.ml&&f.ml[side]?`<span class="uf-ml">${esc(f.ml[side])}</span>`:'');
  return `<div class="trow ${lost?'lose':''}">${img}<div class="tname"><b>${esc(t.name)}</b><span class="rec">${esc(t.rec||'')}${t.country?' · '+esc(t.country):''}</span>${isPick?'<span class="pk">Model pick</span>':''}</div><div class="score">${right}</div></div>`;
}
function ufCard(f){
  const L=ufState(f), P=ufPick(f), open=(S.ufOpen||new Set()).has(f.id), res=ufRes(f);
  const status=L.state==='pre'?fmtKick(new Date(f.date)):L.state==='in'?(L.detail||'Live'):(f.final||L.detail||'Final');
  const tag=[f.main?'Main event':f.co?'Co-main':'',f.wc,f.rounds+' rds'].filter(Boolean).join(' · ');
  const ou=f.ou; let model='';
  if(P.pick){
    const last=P.pick.split(' ').slice(-1)[0];
    const disagree=!f.value&&P.vegas!=null&&P.vegas<50;
    const head=`<div class="m-head"><span class="m-tag">Model</span>${P.best?(P.v>=2?'<span class="star" title="Line + model blend 4+ pts above the no-vig line (testing rule)">★ Good price</span>':'<span class="star">★ Best pick</span>'):''}${f.value?'<span class="mres win" title="Model price is 8–20 pts above the no-vig line">Value</span>':''}${disagree?'<span class="dis">Model disagrees</span>':''}${res?`<span class="m-sw"><span class="mres ${res}">Model ${res==='win'?'W':res==='loss'?'L':'push'}</span></span>`:''}</div>`;
    const rows=[['Pick',`<b>${esc(last)}</b> ${Math.round(P.win)}%${P.pm!=null&&P.vegas!=null?` <span class="muted">· stats model ${Math.round(P.pm)}%</span>`:f.conf&&L.state==='pre'?` <span class="muted">· ${esc(f.conf)}</span>`:''}`]];
    if(f.method&&f.method!=='Any way'&&L.state!=='post') rows.push(['Method',`by ${esc(f.method)}`]);
    if(ou&&ou.line) rows.push(['Rounds',`<b>${esc(ou.lean)} ${ou.line}</b>`]);
    const t=[];
    if(P.vegas!=null) t.push({lab:'Win %',m:+P.win,k:+P.vegas,min:0,max:100,pad:8,mt:`${Math.round(P.win)}%`,kt:`${Math.round(P.vegas)}%`});
    if(ou&&ou.line&&ou.p!=null&&ou.mkt!=null) t.push({lab:`Past ${ou.line}`,m:+ou.p,k:+ou.mkt,min:0,max:100,pad:8,mt:`${ou.p}%`,kt:`${ou.mkt}%`});
    model=`<div class="model">${head}<div class="mgrid">${rows.map(([k,v])=>`<span class="mk">${k}</span><span class="mval">${v}</span><span></span>`).join('')}</div>${L.state!=='post'?trackHTML(t):''}${f.why&&L.state==='pre'?`<details class="why-d" style="margin-top:4px"><summary>Model's reasoning</summary><p class="why">${esc(f.why)}</p></details>`:''}</div>`;
  } else model='<div class="model"><p class="muted" style="margin:0;font-size:13px">No model pick yet (fighter data still loading on ESPN).</p></div>';
  return `<article class="game s-${L.state||'pre'} uf-fight" data-ufid="${esc(f.id)}">
  <div class="g-top"><span class="status">${esc(status)}</span><span class="g-tr"><span>${esc(tag)}</span></span></div>
  <div class="teams">${ufRow(f.a,f,P,L)}${ufRow(f.b,f,P,L)}</div>
  ${model}
  ${ou&&ou.line?`<div class="meta"><span>O/U ${ou.line} rds ${esc(ou.over||'')}/${esc(ou.under||'')}${f.book?` · ${esc(f.book)}`:''}</span></div>`:''}
  <button class="more" type="button" data-ufm="${esc(f.id)}" aria-expanded="${open}">${open?'Hide tale of the tape':'Tale of the tape'}</button>
  ${open?ufTape(f):''}
  </article>`;
}
function renderUFC(){
  const el=$('hist'); const U=S.ufc;
  if(!U){ el.innerHTML=`<div class="empty" style="margin-top:14px">${S.ufBusy?'Loading UFC cards…':'No UFC model data published yet. It fills in after the first “UFC Model Publish” run on GitHub.'}</div>`; return; }
  const all=U.events.flatMap(e=>e.fights); const P=all.map(ufPick);
  const live=all.filter(f=>ufState(f).state==='in').length; const best=P.filter(p=>p.best).length;
  const fin=all.map(f=>({f,r:ufRes(f),b:ufPick(f).best})).filter(x=>x.r==='win'||x.r==='loss');
  const w=fin.filter(x=>x.r==='win').length, bf=fin.filter(x=>x.b), bw=bf.filter(x=>x.r==='win').length;
  const hr=ufcHistRows(); const hw=hr.filter(r=>r.res==='W').length;
  const tiles=`<div class="strip">${stripHTML([[all.length,'fights'],[live||null,'live','live'],[best||null,'\u2605 value','star'],[fin.length?`${w}\u2013${fin.length-w}`:null,'these cards',fin.length?(w*2>fin.length?'good':w*2<fin.length?'bad':''):''],[bf.length?`${bw}\u2013${bf.length-bw}`:null,'\u2605 these cards'],[hr.length?`${hw}\u2013${hr.length-hw}`:null,'all-time',hr.length?(hw*2>hr.length?'good':hw*2<hr.length?'bad':''):'']])}</div>`;
  const fl=['all','live','best'].includes(S.ufFilter)?S.ufFilter:'all'; const chips=[['all','All'],['live','Live'],['best','★ Good price']].map(([k,v])=>`<button class="fchip" type="button" data-uf="${k}" aria-pressed="${k===fl}">${v}</button>`).join('');
  let body='';
  for(const e of U.events){ const fs=e.fights.filter(ufVisible); if(!fs.length) continue; const d=new Date(e.date); const lv=fs.filter(f=>ufState(f).state==='in').length;
    body+=`<div class="day-head"><span class="day-name">${esc(e.name)}</span><span class="day-meta">${d.toLocaleDateString([], {weekday:'short',month:'short',day:'numeric'})}${lv?` · ${lv} live`:''}</span></div><p class="sub muted" style="margin:-4px 2px 10px">${[e.venue,e.city,e.tv].filter(Boolean).map(esc).join(' · ')}</p><div class="games">${fs.map(ufCard).join('')}</div>`; }
  const upd=U.updated?new Date(U.updated).toLocaleString([], {month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}):'';
  el.innerHTML=`${S.ufErr?`<div class="err" style="margin-top:14px">${esc(S.ufErr)}</div>`:''}${tiles}<div class="hchips">${chips}</div>
  ${body||`<div class="empty">${all.length?'No fights match this filter.':'No UFC cards in the next 10 days.'}</div>`}
  <div class="note foot"><span>Model run ${esc(upd)} · ESPN / DraftKings${U.model?` · ${esc(String(U.model).split(':')[0])}`:''}</span></div>`;
}
function ufcHistRows(){ const H=S.ufcHist; if(!H||!Array.isArray(H.rows)) return [];
  return H.rows.filter(r=>r.result==='✓'||r.result==='✗').map(r=>({lg:'ufc',date:r.date,away:r.away,home:r.home,pick:r.pick,win:+r.win,vegas:r.vegas==null||r.vegas===''?null:+r.vegas,best:r.v>=2&&!!r.best,bestOld:!r.v&&!!r.best,final:r.final||'',
    res:r.result==='✓'?'W':'L',ats:null,ou:ynMap(r.ou),lean:r.lean||'',clv:r.clv===''||r.clv==null||isNaN(+r.clv)?null:+r.clv,beat:ynMap(r.beat),spreadPick:'',src:'ufc'})); }
document.addEventListener('click',e=>{
  const t=e.target.closest('[data-uf],[data-ufm]'); if(!t) return;
  if(t.dataset.uf){ S.ufFilter=t.dataset.uf; renderUFC(); return; }
  const id=t.dataset.ufm; S.ufOpen=S.ufOpen||new Set(); if(S.ufOpen.has(id)) S.ufOpen.delete(id); else S.ufOpen.add(id);
  const all=(S.ufc&&S.ufc.events||[]).flatMap(e=>e.fights); const f=all.find(x=>x.id===id); const el=document.querySelector('[data-ufid="'+id+'"]'); if(f&&el) el.outerHTML=ufCard(f);
});

/* ===== Dec 13 2026: new design, soft launch (html.nx). ?new=1 turns it on for this browser, ?new=0 turns it off.
   The owner approved the "blend" mockup: sidebar menu, league tabs across the top, Home = featured game + game tables,
   record & system tucked in the menu. Also: live mode, line-move badges, My teams pinned, search across both sites,
   Multiview "Add games". Classic design is untouched when the flag is off. ===== */
const NX_LG=['nfl','cfb','nba','cbb','nhl','epl','mls','mlb','cbase'];
const NXI={
  star:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l2.700 5.800 6.300.8-4.600 4.300 1.200 6.200L12 17l-5.600 3.100 1.200-6.200L3 9.600l6.300-.8z"/></svg>',
  arena:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="2.5" y="6" width="19" height="12" rx="1.5"/><path d="M6 6v12M18 6v12M12 6v12"/></svg>',
  home:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M3 11l9-7 9 7v9H3z"/></svg>',
  mv:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="4" width="8" height="7" rx="1.5"/><rect x="13" y="4" width="8" height="7" rx="1.5"/><rect x="3" y="13" width="8" height="7" rx="1.5"/><rect x="13" y="13" width="8" height="7" rx="1.5"/></svg>',
  trophy:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M7 6H4v1a3 3 0 0 0 3 3M17 6h3v1a3 3 0 0 1-3 3M12 14v4M8 20h8"/></svg>',
  games:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/></svg>',
  props:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="7" r="3.5"/><path d="M3 20c0-3.6 2.6-6 6-6 1.2 0 2.3.3 3.2.8M14 20l3-3.5 2 1.8L22 14"/></svg>',
  war:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/></svg>',
  streak:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M5 19V9M10 19V5M15 19v-7M20 19V8"/></svg>',
  bracket:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 4h6v6H3M3 14h6v6H3M9 7h6v10H9M15 12h6"/></svg>',
  menu:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>',
  chev:'<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>',
  go:'<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>'
};
/* Dec 15 2026 (the owner): ESPN writes the yard line with a short code that can differ from the team abbreviation
   ("BUF 41" for BUFF, "UNT 30" for UNT). Match it to the closer of the two teams, not exact text only. */
function fbOwnSide(tok,own,opp){ const t=String(tok||'').toUpperCase(), a=String(own&&own.abbr||'').toUpperCase(), b=String(opp&&opp.abbr||'').toUpperCase();
  if(t===a) return true; if(t===b) return false; const cp=(x,y)=>{ let i=0; while(i<x.length&&i<y.length&&x[i]===y[i]) i++; return i; }; return cp(t,a)>=cp(t,b); }
function nxLastLg(){ const l=store.get('nxlast'); return LEAGUES[l]&&inSeason(l)?l:(NX_LG.find(inSeason)||'nfl'); }
/* menu */
function nxMenuHTML(){
  const it=(l,ic,label,sub,extra)=>`<button class="tab" role="tab" type="button" data-l="${l}" aria-selected="${S.league===l}">${ic}<span class="ml">${label}</span>${extra||''}${sub?`<span class="ms">${sub}</span>`:''}</button>`;
  const tag=t=>`<span class="nx-tag">${t}</span>`, ic=k=>`<span class="nx-ic">${NXI[k]}</span>`, blank='<span class="nx-ic"></span>';
  const mvN=S.mv?S.mv.length:0, arN=AR_LG.reduce((n,l)=>n+((S.home&&S.home.ev&&S.home.ev[l])||[]).filter(g=>g.state==='in'&&cbKeep(l,g)).length,0);
  const lg=NX_LG.map(k=>it(k,tag(HLG[k]||k.toUpperCase()),esc(LEAGUES[k].label),inSeason(k)?'':'Off-season')).join('');
  const sbh=document.documentElement.classList.contains('sbh'), ph=window.innerWidth<1000;   // Jan 1 2027: on a phone Tools sit above the sports, which have their own button in the bar
  return `<button type="button" class="nx-sbh" data-sbh="1" aria-label="${sbh?'Pin the menu open':'Hide the menu'}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${sbh?'M6 5 L13 12 L6 19 M13 5 L20 12 L13 19':'M18 5 L11 12 L18 19 M11 5 L4 12 L11 19'}" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>${sbh?'Pin menu':'Hide menu'}<kbd>[</kbd></button>`
    +(NOODDS?'':`<div class="nx-sw"><button type="button" data-l="home"${S.league!=='war'?' class="on"':''}>Game Center</button><button type="button" data-l="war"${S.league==='war'?' class="on"':''}>War Room</button><a href="${SB_URL}">Streak Board</a></div>`)   /* Jan 1 2027 (the owner): Streak Board is back next to War Room */
    +it('home',ic('home'),'Home','')
    +it('mv',ic('mv'),'Multiview','',mvN?`<span class="nx-n">${mvN}</span>`:'')
    +it('arena',ic('arena'),'Arena','',arN?`<span class="nx-n lv" title="${arN} live">${arN}</span>`:'')
    +(NOODDS?'':it('props',ic('props'),'Player props',''))   /* Dec 27 2026 (the owner): replaces Fantasy */
    +it('bracket',ic('bracket'),'Brackets','')
    +it('new',ic('star'),'What’s New','',wnBadge())
    +(ph?nxTools(it,blank):'')+`<div class="mgrp">Sports</div>`+lg+it('ufc',tag('UFC'),'UFC','')+it('pga',tag('PGA'),'PGA Tour','')
    +(ph?'':nxTools(it,blank));
}
/* Dec 27 2026 (the owner: "make the tools a collapsible submenu"): everything under Tools folds, switches included. It remembers whether
   you left it open, and opens by itself while you're on one of its pages. The dot is System status, so a problem shows when it's folded. */
const NX_TL=['stars','lines','odds','ranks','hist','status'];
function nxTools(it,blank){
  const dot=`<span class="nx-dot ${S.stWorst==='bad'?'bad':S.stWorst==='warn'?'warn':''}" title="System status"></span>`, sw=(d,on,l,v)=>`<button type="button" class="nx-tg" data-${d}="1" aria-pressed="${on}"><span>${l}</span><span class="ms">${v}</span></button>`;
  const open=(store.get('nxtl')||(window.innerWidth<1000?'1':''))==='1'||(NX_TL.includes(S.league)&&S.nxTlShut!==S.league);
  return `<details class="nx-rs nx-tl"${open?' open':''}><summary>Tools${dot}<span class="nx-chev">${NXI.chev}</span></summary>`
    +(NOODDS?'':it('stars',blank,'Today’s best','')+it('lines',blank,'Line check',''))+it('odds',blank,'Season odds','')+it('ranks',blank,'Power ratings','')+(NOODDS?'':it('hist',blank,'Track record',''))+it('status',blank,'System status','',dot)
    +sw('retro',Retro.on(),'Retro look',Retro.label())+sw('ledtk',!!S.ledTk,'Scoreboard ticker',S.ledTk?'On':'Off')+(Awake.can?sw('awake',Awake.on(),'Keep screen on',Awake.label()):'')+sw('noodds',!NOODDS,'Betting odds &amp; picks',NOODDS?'Off':'On')+`</details>`;
}
document.addEventListener('click',e=>{ const s=e.target.closest('.nx-tl>summary'); if(!s) return; const open=!s.parentNode.open; store.set('nxtl',open?'1':'0'); S.nxTlShut=open?null:S.league;
  if(open) setTimeout(()=>s.scrollIntoView({block:'start',behavior:'smooth'}),30); });   // its list starts at the bottom of a phone screen
document.addEventListener('click',e=>{
  const t=e.target.closest('[data-nxpick],[data-nxmenu]'); if(!t) return;
  if(t.dataset.nxpick){ S.nxPick=!S.nxPick; renderMV(); return; }
  if(t.dataset.nxmenu){ setMenu($('tabs').hidden); return; }
});
/* league tabs across the header + phone tab bar */
/* Jan 1 2027: the header names the page you're on (it said Model Game Center everywhere). The small line under it hides when it would only repeat the name. */
const PG_T={home:'Model Game Center',mv:'Multiview',arena:'Arena',props:'Player props',bracket:'Brackets',war:'War Room',new:'What’s New',stars:'Today’s best',lines:'Line check',odds:'Season odds',ranks:'Power ratings',hist:'Track record',status:'System status',ufc:'UFC',pga:'PGA Tour'};
function pgTitle(){ const h=document.querySelector('.brand h1'), u=$('upd'); if(!h) return; const t=S.league==='team'?(S.team&&S.team.name)||'Team':PG_T[S.league]||(LEAGUES[S.league]||{}).label||PG_T.home;
  if(h.textContent!==t){ h.textContent=t; h.title=S.league==='home'?'':'Go to Home'; document.title=S.league==='home'?'Model Game Center':t+' · Game Center'; }
  const k=s=>s.toLowerCase().replace(/[’']/g,''), dup=k(u.textContent)===k(t); if(u.hidden!==dup) u.hidden=dup; }
new MutationObserver(pgTitle).observe($('upd'),{childList:true,characterData:true,subtree:true});
function nxChrome(){
  pgTitle();
  if(LEAGUES[S.league]) store.set('nxlast',S.league);
  let strip=$('nxlg'); if(!strip){ const mrow=document.querySelector('.bar .mrow'); if(!mrow) return; strip=document.createElement('nav'); strip.id='nxlg'; strip.className='nxlg'; strip.setAttribute('aria-label','Sports'); mrow.before(strip); }
  const lv=lg=>(S.home&&S.home.ev&&(S.home.ev[lg]||[]).some(g=>g.state==='in'))||(S.league===lg&&S.events.some(g=>g.state==='in'));
  const b=(l,txt)=>`<button type="button" data-l="${l}" aria-current="${S.league===l}">${txt}${LEAGUES[l]&&lv(l)?'<span class="lv" title="Live now"></span>':''}</button>`;
  const h=b('home','Home')+NX_LG.filter(inSeason).map(k=>b(k,esc(LEAGUES[k].label))).join('')+b('ufc','UFC')+b('pga','PGA');
  if(strip.__h!==h){ strip.innerHTML=h; strip.__h=h; }
  let bb=$('nxbb'); if(!bb){ bb=document.createElement('nav'); bb.id='nxbb'; bb.className='nxbb'; bb.setAttribute('aria-label','Main'); document.body.appendChild(bb); }
  const last=nxLastLg(), mvN=S.mv?S.mv.length:0, arN=AR_LG.reduce((n,l)=>n+((S.home&&S.home.ev&&S.home.ev[l])||[]).filter(g=>g.state==='in'&&cbKeep(l,g)).length,0);   // Dec 13: Arena in the phone bar
  const bh=`<button type="button" data-l="home" aria-current="${S.league==='home'}">${NXI.home}Home</button>`
    +`<button type="button" data-nxsport="1" aria-haspopup="dialog" aria-current="${!!LEAGUES[S.league]||['ufc','pga','team'].includes(S.league)}">${NXI.trophy}Sports</button>`   /* Dec 15 2026 (the owner): always "Sports" with a trophy */
    +`<button type="button" data-l="arena" aria-current="${S.league==='arena'}">${NXI.arena}Arena${arN?`<span class="nx-n lv">${arN}</span>`:''}</button>`
    +(NOODDS?'':`<button type="button" data-l="war" aria-current="${S.league==='war'}">${NXI.war}War Room</button>`)   /* Dec 27 2026 (the owner): Home, Sports, Arena, War Room, Brackets, Menu */
    +`<button type="button" data-l="bracket" aria-current="${S.league==='bracket'}">${NXI.bracket}Brackets</button>`
    +`<button type="button" data-nxmenu="1" aria-current="${!LEAGUES[S.league]&&!['home','ufc','pga','arena','war','bracket','team'].includes(S.league)}">${NXI.menu}Menu${wnDot()}</button>`;
  if(bb.__h!==bh){ bb.innerHTML=bh; bb.__h=bh; }
  // Dec 27 2026: desktop with the menu hidden keeps this slim rail on screen, however far down the page is
  let rl=$('nxrail'); if(!rl){ rl=document.createElement('nav'); rl.id='nxrail'; rl.className='nxrail'; rl.setAttribute('aria-label','Main'); document.body.appendChild(rl); }
  const ri=(l,ic,t,n,c)=>`<button type="button" data-l="${l}" aria-current="${S.league===l}">${NXI[ic]}${t}${n?`<span class="nx-n${c||''}">${n}</span>`:''}</button>`, rt=(l,t)=>`<button type="button" class="t" data-l="${l}" aria-current="${S.league===l}" aria-label="${esc((LEAGUES[l]||{}).label||t)}" title="${esc((LEAGUES[l]||{}).label||t)}">${t}${LEAGUES[l]&&lv(l)?'<i title="Live now"></i>':''}</button>`;
  const rh=`<button type="button" data-nxmenu="1" title="Open the full menu. Press [ to pin it.">${NXI.menu}Menu</button>`+ri('home','home','Home')+ri('arena','arena','Arena',arN,' lv')+(NOODDS?'':ri('war','war','War Room'))+ri('bracket','bracket','Brackets')+ri('mv','mv','Multiview',mvN)+(NOODDS?'':ri('props','props','Props'))
    +`<div class="rt">${NX_LG.filter(inSeason).map(k=>rt(k,HLG[k])).join('')}${rt('ufc','UFC')}${rt('pga','PGA')}</div>`;
  if(rl.__h!==rh){ const y=rl.scrollTop; rl.innerHTML=rh; rl.__h=rh; rl.scrollTop=y; }
}
/* line-move badge: how far the spread has moved since it opened, and whether it moved toward the model's side */
function nxMove(lg,g,p){
  if(!p||g.state==='post'||!S.lines) return '';
  const r=S.lines[lg+'|'+g.id]; if(!r||!r.s) return '';
  const v=r.s.map(x=>x[1]).filter(x=>x!=null); if(v.length<2) return '';
  const a=v[0], b=v[v.length-1]; if(Math.sign(a)!==Math.sign(b)&&Math.abs(a-b)>6) return '';
  const d=b-a; if(Math.abs(d)<1) return '';
  const sp=String(p.spreadPick||'').replace(/\s*[+\-−]?\d+(\.\d+)?\s*$/,'').trim(); const sd=sp?sideOf(sp,g):null; if(!sd) return '';
  const to=(sd==='home')===(d<0), n=Math.abs(d).toFixed(1).replace(/\.0$/,'');
  return `<span class="nx-mv ${to?'to':'away'}${to&&lg==='cbb'&&Math.abs(d)>=2?' hot':''}" title="Spread moved ${n} since it opened (${a>0?'+':''}${a} → ${b>0?'+':''}${b}, home)">${to?'↗':'↘'} ${n} ${to?'toward':'away from'} model</span>`;
}
const nxAbbrPick=(sp,g)=>{ const m=/^(.*?)\s*([+\-\u2212]?\d+(?:\.\d+)?)\s*$/.exec(String(sp)); if(!m) return sp; const sd=sideOf(m[1],g); const t=sd?g[sd]:null; return (t&&t.abbr?t.abbr:m[1])+' '+m[2]; };
/* Dec 13 2026: color scale for the model's cover %: red (worst) to green (best); break-even 52.4% is where it turns amber */
const nxHeat=c=>{ c=parseFloat(c); if(isNaN(c)) return ''; const k=c<50?0:c<52.4?1:c<55?2:c<60?3:c<65?4:5; return `<span class="nx-heat h${k}" title="Model's chance to cover. Break-even is 52.4%; spreads have hit 50.9% overall.">${Math.round(c)}%</span>`; };
/* Dec 13 2026: moneyline beside the cover % (the owner approved the mockup). The model's OWN win % (pm) for the team it
   favors, next to Vegas's no-vig % (vegas). Since Dec 12 the site's "win %" follows Vegas (model_eval), so the model's
   number is shown as a projection, not an edge. Colors: <50, 50-55, 55-60, 60-70, 70-80, 80+. */
const nxWk=w=>w<50?0:w<55?1:w<60?2:w<70?3:w<80?4:5;
const nxHeatW=w=>`<span class="nx-heat h${nxWk(w)}" title="Model's chance to win (moneyline)">${Math.round(w)}%</span>`;
function nxML(g,p){
  if(!p||!p.pick) return null; const sd=sideOf(p.pick,g); if(!sd) return null;
  const n=v=>v!=null&&v!==''&&!isNaN(+v)?+v:null, m=n(p.win)!=null?n(p.win):n(p.pm); if(m==null) return null;   // Dec 20 2026: same % as the card headline
  const v=n(p.vegas), t=g[sd], o=sd==='home'?g.away:g.home;
  return {sd,ab:t.abbr||t.short||'',o:o.abbr||o.short||'',m,v,d:v==null?null:Math.round(m-v)};
}
const nxFav=(lg,g)=>isFav(lg,g.home)||isFav(lg,g.away);
/* Home */
function nxScope(){
  const now=Date.now(), today=ymd(new Date());
  return homeGames().filter(x=>{ const L=LEAGUES[x.lg]; if(!L) return false; if(L.nav==='day') return ymd(x.g.date)===today;
    return x.g.state==='in'||(x.g.state==='pre'&&x.g.date-now<5*864e5)||(x.g.state==='post'&&ymd(x.g.date)===today); });
}
const nxTime=d=>d.toLocaleTimeString([], {hour:'numeric',minute:'2-digit'});
const nxDay=d=>ymd(d)===ymd(new Date())?'':d.toLocaleDateString([], {weekday:'short'})+' ';
/* Dec 13 2026: Home "Today" grid (the owner approved the mockup). Summary chips, sport tabs, ★ your games (My teams +
   Multiview) first, then tiles by kickoff window colored red -> green by the model's cover %. Tiles show the pick
   before kickoff, score + covering while live, score + ✓/✗ at the final. Tap = open that game's row on its sport page. */
const NX_RAMP=['#9F1239','#B4441A','#A16207','#65770F','#2F7D32','#22C55E'];

/* Dec 15 2026: the Arena's code lives in arena.js and loads the first time the Arena opens (it was ~14% of the
   page and only matters on that one page). State, the sport list and colors stay here because Home and Multiview use
   them too. Everything the Arena needs from the Game Center is handed over in window.__GC. */
S.ar=S.ar||{sum:{},sel:store.get('arsel')||'',f:store.get('arf')||'all',t:0,open:{}};
async function sumLoad(lg,id,state){   // one game's plays, for the Arena and Home's stories; its score and clock go to liveFix
  const d=await getJSON(API+LEAGUES[lg].path+'/summary?event='+id,15000), sm=window.__GC_AR.arParse(d,lg); sm.nx=nextDue(d); sm.hdr=sumHdr(d); sm.fin=((sm.hdr&&sm.hdr.state)||state)==='post';
  if(sm.hdr) S.hd[id]={t:sm.t,hdr:sm.hdr}; S.ar.sum[lg+'|'+id]=sm; const g=(S.home.ev[lg]||[]).find(e=>e.id===id); if(g) liveFix(g); return sm; }
const AR_LG=['nfl','cfb','nba','cbb','nhl','epl','mls','mlb','cbase'];
const AR_KIND={nfl:'fb',cfb:'fb',nba:'bb',cbb:'bb',nhl:'hk',epl:'sc',mls:'sc',mlb:'bs',cbase:'bs'};
const arCol=c=>c&&/^[0-9a-f]{6}$/i.test(c)?'#'+c:'var(--panel2)';
let AR_JS=null;
document.addEventListener('click',e=>{ const t=e.target.closest('[data-noodds]'); if(!t) return;
  try{ localStorage.setItem('mgc_noodds',NOODDS?'0':'1'); }catch(_){}
  const h=!NOODDS&&ODDS_PAGES.includes(S.league)?'#/home':location.hash; location.replace(location.pathname+'?v='+Date.now()+h); });
/* Dec 27 2026: Player props page (replaces the Fantasy tab). Loads props.js the first time it opens, like the Arena. */
let PROPS_JS=null;
function propsLoad(){
  if(window.__GC_PROPS) return Promise.resolve();
  if(!PROPS_JS) PROPS_JS=new Promise((res,rej)=>{
    window.__GC=Object.assign(window.__GC||{},{S,store,ymd,inSeason,LEAGUES,getJSON,API,WEBAPI,esc,nxDay,nxTime,liveClock,HLG,navSync,$,setMenu,render,openView,BUILD,NOODDS,PROXY,SB_URL});
    const s=document.createElement('script'); s.src='props.js?v='+encodeURIComponent(BUILD);
    s.onload=()=>window.__GC_PROPS?res():rej(new Error('props.js loaded without the page'));
    s.onerror=()=>rej(new Error('props.js could not load')); document.head.appendChild(s);
  }).catch(e=>{ PROPS_JS=null; throw e; });
  return PROPS_JS;
}
function renderProps(){
  if(S.league==='props') navSync();
  if(window.__GC_PROPS) return window.__GC_PROPS.renderProps();
  const el=$('hist'); if(el&&!el.querySelector('.pp-wrap')) el.innerHTML='<div class="pp-wrap"><div class="nx-sh"><h2>Player props</h2></div><div class="nx-empty">Loading player props…</div></div>';
  propsLoad().then(()=>{ if(S.league==='props') window.__GC_PROPS.renderProps(); }).catch(()=>{ if(S.league==='props'&&el) el.innerHTML='<div class="pp-wrap"><div class="nx-sh"><h2>Player props</h2></div><div class="nx-empty">Player props couldn’t load. Check the signal and tap ↻.</div></div>'; });
}
function loadProps(force){ return propsLoad().then(()=>window.__GC_PROPS.loadProps(force)).catch(()=>{}); }
function arenaLoad(){
  if(window.__GC_AR) return Promise.resolve();
  if(!AR_JS) AR_JS=new Promise((res,rej)=>{
    window.__GC={cbKeep,d1Only,S,store,ymd,inSeason,LEAGUES,getJSON,API,norm,esc,nxDay,nxTime,teamIs,nrm,findPick,nxML,sideOf,nxHeat,nxAbbrPick,nxHeatW,liveClock,HLG,ledCol,navSync,$,setMenu,render,openView,AR_LG,AR_KIND,arCol,gameElapsed,BUILD,NOODDS,fpHead,fpRun,fpNm,FP_ONE,hhWp,hxWin,ycModel,nxFav,hxClock,homeLg,homeDue,sumLoad,pressed,gameOff,hkOT};
    const s=document.createElement('script'); s.src='arena.js?v='+encodeURIComponent(BUILD);
    s.onload=()=>window.__GC_AR?res():rej(new Error('arena.js loaded without the Arena'));
    s.onerror=()=>rej(new Error('arena.js could not load')); document.head.appendChild(s);
  }).catch(e=>{ AR_JS=null; throw e; });
  return AR_JS;
}
function renderArena(){
  if(window.__GC_AR) return window.__GC_AR.renderArena();
  const el=$('hist'); if(el&&!el.querySelector('.ar-wrap')) el.innerHTML='<div class="ar-wrap"><div class="nx-sh"><h2>Arena</h2></div><div class="nx-empty">Loading Arena…</div></div>';
  arenaLoad().then(()=>{ if(S.league==='arena') window.__GC_AR.renderArena(); }).catch(()=>{ if(S.league==='arena'&&el) el.innerHTML='<div class="ar-wrap"><div class="nx-sh"><h2>Arena</h2></div><div class="nx-empty">The Arena couldn’t load. Check the signal and tap ↻.</div></div>'; });
}
function loadArena(force){ return arenaLoad().then(()=>window.__GC_AR.loadArena(force)).catch(()=>{}); }
document.addEventListener('click',e=>{
  const t=e.target.closest('[data-arena]'); if(!t) return;
  const v=t.dataset.arena; S.ar.sel=v; store.set('arsel',v); S.ar.more=false; S.ar.rzOn=null; S.ar.rzPick=true; S.ar.sf='both'; S.ar.sp=0;
  const lg=v.split('|')[0]; if(S.ar.f!=='all'&&S.ar.f!==lg){ S.ar.f=lg; store.set('arf',lg); }
  setMenu(false); S.league='arena'; store.set('league','arena'); S.token++; clearTimeout(S.timer); S.events=[]; S.evTok=-1; S.open.clear(); render(); openView(); window.scrollTo(0,0);
});
document.addEventListener('click',e=>{ const h=e.target.closest('[data-mvhopen]'); if(!h||e.target.closest('.mvx')) return; const k=h.dataset.mvhopen; if(S.mvOpen.has(k)) S.mvOpen.delete(k); else S.mvOpen.add(k); if(S.league==='home') renderHome(); });
document.addEventListener('keydown',e=>{ const h=e.target.closest&&e.target.closest('[data-mvhopen]'); if(h&&(e.key==='Enter'||e.key===' ')){ e.preventDefault(); h.click(); } });
document.addEventListener('click',e=>{ if(!e.target.closest('[data-nxaddmv]')) return; S.nxPick=true; S.league='mv'; store.set('league','mv'); render(); openView(); });
/* Dec 27 2026: the top game ("Center stage + momentum", mockup 1). It leads Home when fewer than two games are live anywhere; with two or
   more, the board's lanes take over. Which game (hhPick): 1 the live game, one of your teams first unless it's a blowout, then the
   closest score, counting more the later it is; 2 nothing live: your team's next game today, or the next to start; 3 all done:
   today's closest finish. */
S.hh=S.hh||{cur:'',at:0,try:{},busy:false};
const hhKey=x=>x.lg+'|'+x.g.id;
const HH_U={fb:7,bb:6,hk:1,sc:1,bs:1.5}, HH_W={nfl:1.4,cfb:1.2,nba:1.1,mlb:1.1,cbb:1,nhl:1,epl:.8,mls:.7,cbase:.7};
function gameElapsed(g,lg){   // share of the game played, 0 to 1 (the Arena uses it too)
  const k=AR_KIND[lg]; if(g.state==='post') return 1; if(g.state!=='in') return 0;
  const per=g.period||1, m=/(\d+):(\d+)/.exec(g.clock||''), left=m?(+m[1]+(+m[2])/60):0;
  const P={nfl:[4,15],cfb:[4,15],nba:[4,12],cbb:[2,20],nhl:[3,20]}[lg];
  if(P){ if(per>P[0]) return 1; return Math.max(0,Math.min(1,((per-1)*P[1]+(P[1]-left))/(P[0]*P[1]))); }
  if(k==='sc'){ const mm=/(\d+)/.exec(String(g.clock||'')); return mm?Math.min(1,+mm[1]/90):(/half/i.test(g.detail||'')?0.5:0); }
  if(k==='bs'){ const top=/top|mid/i.test(g.detail||''); return Math.min(1,((per-1)*2+(top?0.5:1.5))/18); }
  return 0;
}
const hhGap=x=>{ const a=parseFloat(x.g.away.score), h=parseFloat(x.g.home.score); return isNaN(a)||isNaN(h)?9:Math.abs(a-h)/HH_U[AR_KIND[x.lg]]; };
const hhRk=x=>[x.g.away,x.g.home].some(t=>t.rank&&t.rank<=25)?1.15:1;
const hhScore=x=>Math.exp(-hhGap(x)*(.35+.5*gameElapsed(x.g,x.lg)))*(.55+.45*gameElapsed(x.g,x.lg))*HH_W[x.lg]*hhRk(x);
function hhPick(xs){
  const H=S.hh, today=ymd(new Date()), now=Date.now();
  const live=xs.filter(x=>x.g.state==='in');
  if(live.length){
    const tier=x=>nxFav(x.lg,x.g)&&hhGap(x)<2.5?1:0, L=live.slice().sort((a,b)=>tier(b)-tier(a)||fpScore(b)-fpScore(a)), best=L[0], cur=live.find(x=>hhKey(x)===H.cur);
    let x=best; if(cur&&cur!==best&&tier(cur)===tier(best)&&(now-H.at<3*6e4||fpScore(best)<fpScore(cur)*1.25)) x=cur;
    if(hhKey(x)!==H.cur){ H.cur=hhKey(x); H.at=now; }
    const min=Math.min(...live.map(hhGap));
    return {x,why:tier(x)?'Your team is on':hhGap(x)<=min?(live.length>1?'Closest game right now':'Live now'):'Best game right now'};
  }
  const pre=xs.filter(x=>x.g.state==='pre').sort((a,b)=>a.g.date-b.g.date||HH_W[b.lg]*hhRk(b)-HH_W[a.lg]*hhRk(a)), td=pre.filter(x=>ymd(x.g.date)===today), mine=td.find(x=>nxFav(x.lg,x.g));
  if(td.length) return {x:mine||td[0],why:mine?'Your team plays next':'Up next'};
  const fin=xs.filter(x=>x.g.state==='post').sort((a,b)=>hhGap(a)-hhGap(b)||HH_W[b.lg]-HH_W[a.lg]);
  if(fin.length) return {x:fin[0],why:'Closest finish today'};
  return pre.length?{x:pre.find(x=>nxFav(x.lg,x.g))||pre[0],why:'Next game'}:null;
}
/* ball position from the scoreboard, 0 = away goal line, 100 = home goal line (the away team always goes right) */
function hhBall(x){
  const g=x.g, si=g.state==='in'?(g.situation||{}):{}; if(AR_KIND[x.lg]!=='fb'||!si.possession) return null;
  const s=String(si.possessionText||'').trim(); if(s==='50') return 50; const pm=/^([A-Za-z&.]+)\s+(\d+)$/.exec(s); if(!pm) return null;
  const aw=String(si.possession)===String(g.away.id), own=fbOwnSide(pm[1],aw?g.away:g.home,aw?g.home:g.away), y=own?100-(+pm[2]):+pm[2]; return aw?100-y:y;
}
/* home team's win % through the game, from ESPN's summary, plus the scoreboard's newer number when there is one */
function hhWp(x){
  const sm=S.ar.sum[hhKey(x)], v=sm&&sm.wp?sm.wp.map(w=>w.h):[]; const p=x.g.state==='in'&&((x.g.situation||{}).lastPlay||{}).probability;
  if(p&&p.homeWinPercentage!=null&&v.length&&(S.home.at[x.lg]||0)>sm.t){ let h=+p.homeWinPercentage; if(h<=1) h*=100; if(!isNaN(h)) v.push(h); }
  return v;
}
const hhCol=g=>{ const lum=c=>{ const n=parseInt(c,16); return (.2126*(n>>16&255)+.7152*(n>>8&255)+.0722*(n&255))/255; }, pick=t=>{ for(const c of [t.color,t.alt]) if(c&&/^[0-9a-f]{6}$/i.test(c)&&lum(c)>.1&&lum(c)<.85) return '#'+c; return null; };
  let a=pick(g.away)||'#2F6FE0', h=pick(g.home)||'#EA7317'; const q=c=>parseInt(c.slice(1),16), d=(x,y)=>{ x=q(x); y=q(y); return Math.abs((x>>16)-(y>>16))+Math.abs((x>>8&255)-(y>>8&255))+Math.abs((x&255)-(y&255)); };
  if(d(a,h)<120) h=g.home.alt&&/^[0-9a-f]{6}$/i.test(g.home.alt)&&lum(g.home.alt)>.1&&d(a,'#'+g.home.alt)>=120?'#'+g.home.alt:d(a,'#EA7317')<120?'#2F6FE0':'#EA7317'; return {a,h}; };
/* Dec 27 2026 (the owner: "I like 6"): Home is a sports page: old newspaper type and columns on the
   dashboard's navy, the lead story on the leading team's color (mockups B and D mixed). The lead game's headline and its biggest play drawn on the
   field, three more stories, the rest of the games as rows, a Next up box. Tabs: Live, Today, then each sport with games.
   Headlines are picked by rules from the score, the clock, the scoring order and ESPN's win chance, never made up. */
S.bd=S.bd||{tab:'live'};
const bdFav=(a,b)=>nxFav(b.lg,b.g)-nxFav(a.lg,a.g);
/* the play that moved ESPN's win chance most lately (whole game for a final) */
function fpSwing(x){
  const AR=window.__GC_AR, sm=S.ar.sum[hhKey(x)]; if(!AR||!sm||x.g.state==='pre'||!sm.wp||sm.wp.length<2) return null;
  const w=hxWin(x.g), st=x.g.state+(w||''), ab=w?x.g[w].abbr:''; if(sm.fpS&&sm.fpS.st===st) return sm.fpS.v; const n=sm.wp.length, v=sm.wp.map(w=>w.h), top=a=>a.sort((p,q)=>q.d-p.d);
  let L=x.g.state==='post'?top(AR.swings(x,sm,v)):top(AR.swings(x,sm,v,n-(AR_KIND[x.lg]==='bb'?80:40))); if(!L.length||L[0].d<6) L=top(AR.swings(x,sm,v));
  if(ab){ const own=a=>a.filter(q=>q.ab===ab&&q.d>=5), z=own(L); L=z.length?z:own(top(AR.swings(x,sm,v))).concat(L); if(L[0]&&L[0].ab===ab) L=own(L); }   // the picture backs up the headline: a play that helped the team ahead
  const F={}; if(sm.k==='fb') for(const d of (sm.drives||[]).concat(sm.cur?[sm.cur]:[])) for(const p of d.plays) F[p.id]=p;
  const dr=q=>{ const p=F[q.id]; return p&&p.s&&p.s.ytez>=0&&(Math.abs(p.sy)>=10||p.sc)&&!p.to&&/pass|rush/i.test(p.ty)&&!/incomplet|intercept|penalty/i.test(p.ty); };
  const b=L[0]&&L[0].d>=5?L.find(q=>dr(q)&&q.d>=Math.max(5,L[0].d*.5))||L[0]:null, r=b?{m:b,p:dr(b)?F[b.id]:null,new:n-b.i<=(AR_KIND[x.lg]==='bb'?40:20)}:null;   // the play named in the story is the one drawn on the field
  sm.fpS={st,v:r}; return r;
}
const fpScore=x=>{ const s=fpSwing(x); return hhScore(x)*(s&&s.new?1+Math.min(.6,s.m.d/40):1); };
function bdData(xs){
  const today=ymd(new Date()), live=xs.filter(x=>x.g.state==='in'), td=xs.filter(x=>x.g.state==='in'||ymd(x.g.date)===today), lgs=HOME_LG.filter(l=>xs.some(x=>x.lg===l));
  let t=S.bd.tab; if(t!=='live'&&t!=='today'&&!lgs.includes(t)) t='live'; if(t==='live'&&!live.length) t=td.length?'today':lgs[0]||'today'; if(t==='today'&&!td.length&&lgs.length) t=lgs[0];
  const sport=t!=='live'&&t!=='today', L=t==='live'?live:t==='today'?td:xs.filter(x=>x.lg===t), lead=hhPick(L), lk=lead?hhKey(lead.x):'', rest=L.filter(x=>hhKey(x)!==lk), H=S.hh, now=Date.now();
  const rank=s=>rest.filter(x=>x.g.state===s).sort((a,b)=>bdFav(a,b)||(s==='in'?fpScore(b)-fpScore(a):hhGap(a)-hhGap(b)));
  const want=[...rank('in'),...rank('post')].slice(0,3).map(hhKey), old=H.sec, ok=old&&old.t===t&&old.k.length===want.length&&now-old.at<18e4&&old.k.every(k=>rest.some(x=>hhKey(x)===k&&x.g.state===old.st[k]));   // stories hold their place for 3 minutes
  if(!ok) H.sec={t,k:want,at:now,st:Object.fromEntries(rest.map(x=>[hhKey(x),x.g.state]))};
  const sec=H.sec.k.map(k=>rest.find(x=>hhKey(x)===k)), has=new Set(H.sec.k), of=s=>rest.filter(x=>x.g.state===s&&!has.has(hhKey(x)));
  const pre=(sport?of('pre'):xs.filter(x=>x.g.state==='pre'&&ymd(x.g.date)===today&&hhKey(x)!==lk)).sort((a,b)=>a.g.date-b.g.date||hxInt(b)-hxInt(a));
  const next=pre.find(x=>nxFav(x.lg,x.g))||pre.slice().sort((a,b)=>a.g.date-b.g.date||HH_W[b.lg]*hhRk(b)-HH_W[a.lg]*hhRk(a))[0]||null;
  return {t,sport,lead,sec,next,live:of('in').sort((a,b)=>bdFav(a,b)||fpScore(b)-fpScore(a)),pre:t==='live'?[]:pre.filter(x=>x!==next),post:of('post').sort((a,b)=>bdFav(a,b)||b.g.date-a.g.date),
    tabs:[['live','Live',live.length],['today','Today',td.length],...lgs.map(l=>[l,HLG[l]||l.toUpperCase(),xs.filter(x=>x.lg===l).length,LEAGUES[l].nav!=='day'?'this week':l==='cbb'&&cbScope()==='top'?'Top 25':''])]};
}
const ofX=a=>(Math.max(0,Math.min(100,a))).toFixed(1)+'%';
function ofSurf(x,c){   // what the lane's field, court, rink or pitch shows
  const {lg,g}=x, k=AR_KIND[lg], si=g.state==='in'?(g.situation||{}):{}, sm=S.ar.sum[hhKey(x)], aid=String(g.away.id), po=String(si.possession||'');
  if(k==='fb'){ const b=hhBall(x), d=sm&&sm.k==='fb'&&sm.cur, f=d&&d.tid===po&&(d.plays.find(q=>q.s&&!/kickoff/i.test(q.ty))||{}).s; let h='';
    if(b==null) return ''; if(po===aid?b>=80:b<=20) h+=`<i class="of-r" style="${po===aid?'right':'left'}:0"></i>`;
    if(f){ const s=f.team===aid?100-f.ytez:f.ytez; if(Math.abs(b-s)>=1) h+=`<i class="of-d" style="left:${ofX(Math.min(s,b))};width:${ofX(Math.abs(b-s))};background:${po===aid?c.a:c.h}"></i><i class="of-o" style="left:${ofX(s)}"></i>`; }
    return h+`<i class="of-b" style="left:${ofX(b)}"></i>`; }
  const base=k==='bs'?'':'<i class="q1"></i><i class="q2"></i><i class="q3"></i>';
  if(k==='bs') return g.state==='in'?`<span class="of-bs"><i class="${si.onThird?'on':''}"></i><i class="${si.onSecond?'on':''}"></i><i class="${si.onFirst?'on':''}"></i></span>`:'';
  const AR=window.__GC_AR; return base+(AR&&g.state!=='pre'?AR.shots(x,sm).map(s=>`<i class="of-x ${s.k}${s.l?' l':''}" style="left:${ofX(s.x)};top:${ofX(s.y)};--c:${s.h?c.h:c.a}"></i>`).join(''):'');
}
/* who led when: lead changes, the biggest hole each side was in, and when the current lead began (share of the game) */
function fpRun(x){
  const {lg,g}=x, sm=S.ar.sum[hhKey(x)], k=AR_KIND[lg], el=gameElapsed(g,lg), cur=(+g.home.score||0)-(+g.away.score||0), R={ch:0,hole:{home:0,away:0},at:0,held:{home:false,away:false}};
  const P=!sm?[]:k==='fb'?(sm.drives||[]).concat(sm.cur?[sm.cur]:[]).flatMap(d=>d.plays):sm.plays||[]; let s=0;
  const add=(d,e)=>{ if(-d>R.hole.home) R.hole.home=-d; if(d>R.hole.away) R.hole.away=d; const n=Math.sign(d); if(n!==s){ if(n){ const sd=n>0?'home':'away'; if(s||R.held.home||R.held.away) R.ch++; R.back=R.held[sd]; R.held[sd]=true; } R.at=e; s=n; } };
  for(const p of P){ const a=+p.as, h=+p.hs; if(p.as==null||p.hs==null||isNaN(a)||isNaN(h)) continue; add(h-a,k==='bs'?Math.min(1,((p.inn-1)*2+(/top/i.test(p.half)?.5:1.5))/18):gameElapsed({state:'in',period:p.q||1,clock:p.clk},lg)); }
  add(cur,el); R.known=P.length>0; return R;
}
const fpNm=t=>t.short||t.name||t.abbr||'', FP_ONE={cfb:1,cbb:1,cbase:1};   // "Texas leads", "Dolphins lead"
function fpHead(x){
  const {lg,g,p}=x, u=HH_U[AR_KIND[lg]], A=fpNm(g.away), H=fpNm(g.home), v=(a,b)=>FP_ONE[lg]?b:a, w=hxWin(g), a=+g.away.score||0, h=+g.home.score||0, el=gameElapsed(g,lg), pickOf=L=>L[(+g.id||0)%L.length];
  if(g.state==='pre') return g.neutral?`${A}, ${H} meet`:`${A} ${v('visit','visits')} ${H}`;
  const off=gameOff(g); if(off) return `${A}, ${H} ${off}`;
  if(!w){ if(g.state==='post') return `${A}, ${H} finish level`; if(!a&&!h) return el<.12?`${A}, ${H} underway`:`${A}, ${H} still scoreless`;
    const R=fpRun(x), sd=R.hole.home>=2*u&&R.hole.home>R.hole.away?'home':R.hole.away>=2*u?'away':null; return sd?`${fpNm(g[sd])} ${v('climb','climbs')} all the way back`:el>=.75?`${A}, ${H} all square late`:`${A}, ${H} all tied up`; }
  const W=fpNm(g[w]), o=w==='home'?'away':'home', T=fpNm(g[o]), gap=Math.abs(a-h)/u, zero=!(w==='home'?a:h), R=fpRun(x), hole=R.hole[w]/u;
  if(g.state==='post'){ const m=NOODDS?null:ycModel(g,p), c=m?(m.sd===w?m.pct:100-m.pct):null;
    if(c!=null&&c<40) return `${W} ${v('stun','stuns')} ${T}`; if(R.known&&hole>=2) return `${W} ${v('storm','storms')} back to beat ${T}`; if(zero) return `${W} ${v('blank','blanks')} ${T}`;
    if(/OT|SO/.test(g.detail||'')) return `${W} ${v('outlast','outlasts')} ${T}`; if(gap<=1) return `${W} ${v('hold','holds')} off ${T}`; if(gap>=3) return `${W} ${v('roll','rolls')} past ${T}`; return `${W} ${v('beat','beats')} ${T}`; }
  if(R.known&&el-R.at<.12&&el>.2){ if(hole>=2) return `${W} ${v('storm','storms')} back in front`; if(R.back) return `${W} ${v('steal','steals')} it back`; return `${W} ${v('grab','grabs')} the lead`; }
  if(zero&&el>=.45&&gap>=1) return `${W} ${v('blank','blanks')} ${T} so far`;
  if(gap>=3) return el<.5?`${W} ${v('jump','jumps')} all over ${T}`:pickOf([`${W} ${v('blow','blows')} it open`,`${W} ${v('run','runs')} away with it`,`${W} ${v('roll','rolls')} on`]);
  if(R.known&&R.hole[o]/u>=2.5&&gap<=1.2) return `${T} ${v('close','closes')} in on ${W}`;
  if(gap<=1.15) return el>=.75?`${W} ${v('cling','clings')} to the lead`:`${W} ${v('edge','edges')} in front`;
  return el>=.75?`${W} in control late`:pickOf([`${W} ${v('take','takes')} charge`,`${W} ${v('pull','pulls')} ahead`]);
}
const fpLine=g=>{ const w=hxWin(g), F=w==='home'?g.home:g.away, B=w==='home'?g.away:g.home; return `${fpNm(F)} ${F.score}, ${fpNm(B)} ${B.score}`; };
function fpMine(x){   // your pick, in words
  const ml=NOODDS?null:nxML(x.g,x.p), w=hxWin(x.g); if(!ml) return ''; const n=esc(fpNm(x.g[ml.sd]));
  return x.g.state==='pre'?`Your pick: <b>${n}, ${Math.round(ml.m)}%</b>`:x.g.state==='post'?`Your pick: <b>${n}</b> ${!w?'':w===ml.sd?'<b class="good">✓</b>':'<b class="bad">✗</b>'}`:`Your pick: <b>${n}, ${!w?'tied':w===ml.sd?'ahead':'behind'}</b>`;
}
function fpNow(x){   // what is happening this minute
  const {lg,g}=x, si=g.state==='in'?(g.situation||{}):{}, k=AR_KIND[lg];
  if(k==='fb'&&si.possession&&(si.downDistanceText||si.shortDownDistanceText)){ const T=String(si.possession)===String(g.away.id)?g.away:g.home; return `${fpNm(T)} ball, ${si.downDistanceText||si.shortDownDistanceText}`; }
  if(k==='bs'&&si.outs!=null) return `${si.balls}-${si.strikes}, ${si.outs} out${si.outs===1?'':'s'}`; return '';
}
const fpLast=x=>{ const AR=window.__GC_AR, t=String(((x.g.situation||{}).lastPlay||{}).text||(AR&&AR.lastText(x,S.ar.sum[hhKey(x)]))||'').replace(/^\([^)]*\)\s*/,''); return t.length>110?t.slice(0,108).replace(/\s\S*$/,'')+'…':t; };
function fpWave(x,v){   // ink line, home team above the middle
  const N=v.length; if(N<2) return ''; const X=i=>i/(N-1)*99, Y=h=>50-(h-50)*.9, st=Math.max(1,Math.floor(N/200)), P=[]; for(let i=0;i<N;i+=st) P.push(i); if(P[P.length-1]!==N-1) P.push(N-1);
  return `<span class="fp-w" role="img" aria-label="Chance to win through the game: ${esc((v[N-1]>=50?x.g.home:x.g.away).abbr||'')} ${Math.round(Math.max(v[N-1],100-v[N-1]))}% now"><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><line x1="0" y1="50" x2="100" y2="50"/><polyline points="${P.map(i=>X(i).toFixed(2)+','+Y(v[i]).toFixed(1)).join(' ')}"/></svg><i style="top:${Y(v[N-1]).toFixed(1)}%"></i></span>`;
}
/* The lead's picture. Football: the big play itself (a pass arcs, a run stays on the grass), with this drive under it while live.
   Every other sport: the court, rink or pitch with the latest shots. */
function fpArt(x,c){
  const {lg,g}=x, k=AR_KIND[lg], sm=S.ar.sum[hhKey(x)], css=`--tca:${c.a};--tch:${c.h}`;
  if(g.state==='pre'){ const t=(T,col)=>`<span style="background:${col}">${T.logo?`<img src="${esc(T.logo)}" alt="">`:`<b>${esc(T.abbr||'')}</b>`}</span>`; return `<span class="fp-vs">${t(g.away,c.a)}<i>${esc(nxTime(g.date))}</i>${t(g.home,c.h)}</span>`; }
  if(k!=='fb') return `<span class="of-f ${k} fp-c" style="${css}">${ofSurf(x,c)}</span>`;
  const aid=String(g.away.id), sw=fpSwing(x);
  const nums=[10,20,30,40,50,60,70,80,90].map(a=>`<i class="n" style="left:${((a+10)/1.2).toFixed(2)}%">${a<=50?a:100-a}</i>`).join('');
  let art='', head=0; if(sw&&sw.p){ const p=sw.p, aw=p.s.team===aid, s=aw?100-p.s.ytez:p.s.ytez, e=Math.max(-4,Math.min(104,s+(aw?1:-1)*p.sy)), dir=e>=s?1:-1, pass=/pass/i.test(p.ty), dist=Math.abs(e-s), top=pass?Math.min(28,5+dist*.38):0, mx=(s+e)/2+10, col=aw?c.a:c.h; head=Math.max(8,top-10); const y=head+13;
    const n=Math.abs(p.sy), lab=/touchdown/i.test(p.ty)||p.sc?`${n}-yard touchdown`:`${n}-yard ${pass?'pass':'run'}`;
    art=`<svg viewBox="0 0 120 ${head+28}" aria-hidden="true">${pass?`<path class="sh" d="M${s+10} ${y}Q${mx} ${y-1} ${e+10} ${y}"/><path class="pa" d="M${s+10} ${y}Q${mx} ${y-2*top} ${e+10} ${y}"/><ellipse cx="${mx}" cy="${y-top}" rx="3" ry="1.9" transform="rotate(${dir*-12} ${mx} ${y-top})"/>`:`<path class="ru" d="M${s+10} ${y}L${e+10-dir*3} ${y}"/><path class="hd" d="M${e+10} ${y}l${-dir*3.6} -2.4v4.800z"/>`}<circle cx="${s+10}" cy="${y}" r="1.7" fill="${col}"/>${pass?`<circle class="en" cx="${e+10}" cy="${y}" r="1.7"/>`:''}</svg><b class="fp-y ${(s+e)/2>50?'l':'r'}">${lab}</b>`; }
  const st=ofSurf(x,c), field=in_=>`<span class="fp-f" style="${css}">${nums}${in_}</span>`;
  if(art) return `<span class="fp-a" style="aspect-ratio:120/${(head+28).toFixed(1)};--fh:${(2800/(head+28)).toFixed(1)}%">${field('')}${art}</span>`;
  return `<span class="fp-a flat">${field(`<span class="fp-in">${st}</span>`)}</span>`;
}
/* the lead's background: the leader's color (nobody ahead: your team, else your pick, else the home side). A team's real color before its gray or white, darkened until white type reads easily on it */
function fpFlood(x,c){
  const g=x.g, w=hxWin(g), fa=isFav(x.lg,g.away), fh=isFav(x.lg,g.home), ml=NOODDS?null:nxML(g,x.p), sd=g.state!=='pre'&&w||(fa!==fh?(fa?'away':'home'):ml?ml.sd:'home'), T=g[sd];
  const rgb=h=>{ const n=parseInt(h,16); return [n>>16&255,n>>8&255,n&255]; }, real=[T.color,T.alt].find(h=>/^[0-9a-f]{6}$/i.test(h||'')&&Math.max(...rgb(h))-Math.min(...rgb(h))>=45);
  let q=rgb(real||(sd==='home'?c.h:c.a).slice(1)); const t=q.map(v=>Math.round(v*.3+255*.7));
  const lum=a=>a.map(v=>{ v/=255; return v<=.03928?v/12.92:Math.pow((v+.055)/1.055,2.4); }).reduce((s,v,i)=>s+v*[.2126,.7152,.0722][i],0); for(let i=0;i<40&&lum(q)>.075;i++) q=q.map(v=>v*.94); for(let i=0;i<20&&lum(q)<.03;i++) q=q.map(v=>v+(255-v)*.03);   // a navy or black still stands off the page
  return `--fl:rgb(${q.map(Math.round).join(',')});--tint:rgb(${t.join(',')})`;
}
function fpLead(P,sport){
  const {x,why}=P, {lg,g,p}=x, c=hhCol(g), pre=g.state==='pre', live=g.state==='in', v=pre?[]:hhWp(x), n=v.length, sw=fpSwing(x), hl=fpHead(x), len=hl.length, word=Math.max(...hl.split(' ').map(s=>s.length));
  const go=pre||!AR_LG.includes(lg)?`data-hgo="${lg}|${g.id}|${ymd(g.date)}"`:`data-arena="${lg}|${g.id}"`, hp=n>1?Math.max(1,Math.min(99,Math.round(v[n-1]))):null, now=fpNow(x), last=fpLast(x), w=g.state!=='post'&&S.wx[g.id]?wxWarn(g,lg):null;
  const st=live?hxClock(lg,g):pre?nxDay(g.date)+nxTime(g.date):g.detail||'Final', ln=!NOODDS&&p&&p.line?lineTx(lg,g,p):'', line=ln?`${ln}${p.total?`, total ${p.total}`:''}`:'';
  const wh=sw?fpNm(sw.m.ab===g.home.abbr?g.home:g.away):'', big=sw?`${live&&sw.new?'The big play just now':'Key play'}: <b>${esc(sw.m.txt)}</b>. It lifted ${FP_ONE[lg]||AR_KIND[lg]==='sc'?'':'the '}${esc(wh)}${/s$/.test(wh)?'’':'’s'} chances by ${sw.m.d} points.`:'';
  const txt=pre?[line?`Line: <b>${esc(line)}</b>.`:'',g.tv?`On ${esc(g.tv)}.`:'',w?`${esc(w.lab)}.`:''].filter(Boolean).join(' '):[big,now?`<b>${esc(now)}.</b>`:!sw&&last?esc(last):''].filter(Boolean).join(' ');
  const drv=live&&AR_KIND[lg]==='fb'&&hhBall(x)!=null&&sw&&sw.p?`<span class="fp-d" style="--tca:${c.a};--tch:${c.h}"><span class="of-f fb">${ofSurf(x,c)}</span></span>`:'';
  return `<article class="fp-l" style="${fpFlood(x,c)}"><button class="fp-hb" type="button" ${go}><span class="fp-k"><b>${why}</b><span>${sport?'':esc(HLG[lg]||'')+' · '}${live?`<em>${esc(st)}</em>`:esc(st)}</span></span><span class="fp-h1" role="heading" aria-level="2" style="font-size:min(100px,${Math.min(13.4,165/(len*.5),94/(word*.56)).toFixed(1)}cqw)">${esc(hl)}</span><span class="fp-ray">${fpArt(x,c)}</span></button>
    <div class="fp-t${n>1||drv?'':' one'}"><div><h3>${esc(pre?`${fpNm(g.away)} at ${fpNm(g.home)}`:fpLine(g))}</h3>${txt?`<p>${txt}</p>`:''}<p>${fpMine(x)}</p></div>${n>1||drv?`<div>${n>1?`${fpWave(x,v)}<span class="fp-p"><span>${esc(fpNm(g.away))} ${100-hp}%</span><span>${esc(fpNm(g.home))} ${hp}%</span></span>`:''}${drv}</div>`:''}</div></article>`;
}
const fpSq=(t,col)=>`<i style="background:${col}"></i>${t.rank&&t.rank<=25?`<small>${t.rank}</small>`:''}${esc(t.abbr||'')} ${esc(t.score||'0')}`;
function fpStory(x,sport){
  const {lg,g}=x, c=hhCol(g), v=hhWp(x), sw=fpSwing(x), now=fpNow(x), last=fpLast(x), go=!AR_LG.includes(lg)?`data-hgo="${lg}|${g.id}|${ymd(g.date)}"`:`data-arena="${lg}|${g.id}"`;
  const s=sw&&(sw.new||!now)?`${esc(sw.m.txt)}: ${esc(sw.m.ab)} +${sw.m.d}% to win.`:now?esc(now)+'.':esc(last);
  return `<button class="fp-s" type="button" ${go}><span class="fp-h2" role="heading" aria-level="3">${esc(fpHead(x))}</span>${s?`<span>${s}</span>`:''}<span>${fpMine(x)}</span>${v.length>1?fpWave(x,v):''}<span class="fp-sc">${fpSq(g.away,c.a)}${fpSq(g.home,c.h)}<em>${sport?'':esc(HLG[lg]||'')+' '}${esc(g.state==='in'?hxClock(lg,g):g.detail||'Final')}</em></span></button>`;
}
/* Dec 31 2026: Retro look only. Home's rows as trading cards: team colors, the score (the model's projected score until the game starts), time and pick. Same buttons as fpRow. */
function fpStk(x,sport){
  const {lg,g}=x, pre=g.state==='pre', w=hxWin(g), on=mvHas(lg,g.id), wx=g.state!=='post'&&S.wx[g.id]?wxWarn(g,lg):null, rk=t=>t.rank&&t.rank<=25?`<small>${t.rank}</small> `:'';
  const st=pre?nxDay(g.date)+nxTime(g.date):g.state==='post'?g.detail||'Final':hxClock(lg,g), sub=[fpMine(x),x.p&&x.p.best&&x.p.value&&!NOODDS?'<b class="bad">★ Good price</b>':'',wx?esc(wx.lab):''].filter(Boolean).join(' · ');
  const P=x.p, pj=pre&&P&&Array.isArray(P.proj)&&P.proj[0]!=null&&P.proj[1]!=null?wcPair(lg,P.proj[0],P.proj[1]):null;
  const tm=(t,s)=>`<span class="sg-t ${s}${w&&w!==(s==='a'?'away':'home')?' lo':''}"><span>${rk(t)}${esc(fpNm(t))}</span>${pre?(pj?`<b>${esc(String(pj[s==='a'?0:1]))}</b>`:''):`<b>${esc(t.score||'0')}</b>`}</span>`;
  return `<div class="sg ${g.state}" style="${wcBand(lg,g)}"><button type="button" ${pre||!AR_LG.includes(lg)?`data-hgo="${lg}|${g.id}|${ymd(g.date)}"`:`data-arena="${lg}|${g.id}"`}><span class="sg-b">${tm(g.away,'a')}${tm(g.home,'h')}</span><span class="sg-f"><em class="${g.state}">${sport?'':esc(HLG[lg]||'')+' '}${esc(st)}</em><small>${sub||(pre&&!NOODDS?'No pick yet':'&nbsp;')}</small></span></button><button class="fp-m" type="button" data-mv="${lg}|${g.id}|${ymd(g.date)}" aria-pressed="${on}" aria-label="${on?'Remove from':'Add to'} Multiview" title="${on?'Remove from':'Add to'} Multiview">${on?'✓':'+'}</button></div>`;
}
function fpRow(x,sport){
  if(document.documentElement.classList.contains('retro')) return fpStk(x,sport);
  const {lg,g,p}=x, pre=g.state==='pre', w=hxWin(g), on=mvHas(lg,g.id), rk=t=>t.rank&&t.rank<=25?`<small>${t.rank}</small> `:'', F=w==='home'?g.home:g.away, B=w==='home'?g.away:g.home, wx=g.state!=='post'&&S.wx[g.id]?wxWarn(g,lg):null;
  const nm=pre?`${rk(g.away)}${esc(fpNm(g.away))} at ${rk(g.home)}${esc(fpNm(g.home))}`:`<b>${rk(F)}${esc(fpNm(F))} ${esc(F.score||'0')}</b>, ${rk(B)}${esc(fpNm(B))} ${esc(B.score||'0')}`, st=pre?nxDay(g.date)+nxTime(g.date):g.state==='post'?g.detail||'Final':hxClock(lg,g);
  const sub=[sport?'':esc(HLG[lg]||''),fpMine(x),p&&p.best&&p.value&&!NOODDS?'<b class="bad">★ Good price</b>':'',wx?esc(wx.lab):''].filter(Boolean).join(' · ');
  return `<div class="fp-r"><button type="button" ${pre||!AR_LG.includes(lg)?`data-hgo="${lg}|${g.id}|${ymd(g.date)}"`:`data-arena="${lg}|${g.id}"`}><span><span>${nm}</span>${sub?`<small>${sub}</small>`:''}</span><em class="${g.state}">${esc(st)}</em></button><button class="fp-m" type="button" data-mv="${lg}|${g.id}|${ymd(g.date)}" aria-pressed="${on}" aria-label="${on?'Remove from':'Add to'} Multiview" title="${on?'Remove from':'Add to'} Multiview">${on?'✓':'+'}</button></div>`;
}
function fpNext(x){   // the black box: your team's next game today, or the next one to start
  const {lg,g,p}=x, R=lg==='nfl'&&S.sim&&S.sim.root, q=R&&(R.games||[]).find(y=>y.id===g.id), lab={playoff:'playoff',divWin:'division',seed1:'#1 seed'}, two=isFav(lg,g.away)&&isFav(lg,g.home);
  const st=q?[['home',q.home,0],['away',q.away,1]].filter(z=>isFav(lg,g[z[0]])&&q.fx[z[1]]).map(([,t,i])=>{ const [k,v]=Object.entries(q.fx[t]).sort((a,b)=>Math.abs(b[1][0]-b[1][1])-Math.abs(a[1][0]-a[1][1]))[0]; return `${NFLN[t]||t} ${lab[k]} odds: ${hmPct(v[i])} with a win, ${hmPct(v[1-i])} with a loss.`; }):[];
  const line=!NOODDS&&p&&p.line?`Line: ${lineTx(lg,g,p)}${p.total?`, total ${p.total}`:''}.`:'', mine=fpMine(x);
  return `<button class="fp-n" type="button" data-hgo="${lg}|${g.id}|${ymd(g.date)}"><span>${two?'Your teams meet':nxFav(lg,g)?'Your team, next up':'Next up'}, ${esc(nxDay(g.date)+nxTime(g.date))}${g.tv?`, ${esc(g.tv)}`:''}</span><span class="fp-h2" role="heading" aria-level="3">${esc(fpHead(x))}</span><span>${st.map(esc).join(' ')||esc(line)}${mine?` ${mine}`:''}</span></button>`;
}
/* Dec 31 2026 (the owner, mockup C with A): the three best records by winners picked, under the date on Home. Tap for every sport's standing. Only sports
   with 100+ graded picks this season and one in the last 60 days count, so a 4-1 start can't lead. "vs Vegas" = points better than taking the favorite, same games. */
const MR_MIN=100, MR_NM={nfl:'NFL',cfb:'College football',nba:'NBA',cbb:'College hoops',nhl:'NHL',mlb:'MLB',cbase:'College baseball',epl:'Premier League',mls:'MLS',ufc:'UFC'};
function mrData(){
  const H=S.histJson; if(!H) return []; if(S.mrFor===H) return S.mrRows; const by={}, now=Date.now();
  for(const r of H.rows){ if(!/^[✓✗]$/.test(r.result||'')) continue; const k=String(r.lg).toLowerCase(), lg=({ncaa:'cfb',ncaab:'cbb'})[k]||k; (by[lg]=by[lg]||[]).push(r); }
  S.mrFor=H; return S.mrRows=Object.entries(by).map(([lg,a])=>{
    const sn=a.reduce((m,r)=>String(r.season)>m?String(r.season):m,''), x=a.filter(r=>String(r.season)===sn).sort((p,q)=>p.date<q.date?-1:p.date>q.date?1:0), ok=r=>r.result==='✓', w=x.filter(ok).length, t=x.slice(-10), tw=t.filter(ok).length;
    const v=x.filter(r=>r.vegas!=null&&r.vegas!==''&&+r.vegas!==50), d=v.length>=50?100*(v.filter(ok).length-v.filter(r=>ok(r)===(+r.vegas>50)).length)/v.length:null;
    return {lg,w,l:x.length-w,n:x.length,p:100*w/x.length,t:`${tw}–${t.length-tw}`,d,last:x[x.length-1].date};
  }).filter(r=>r.n>=MR_MIN&&now-new Date(r.last+'T12:00:00')<60*864e5).sort((p,q)=>q.p-p.p);
}
function mrHTML(){
  if(NOODDS) return ''; const R=mrData(); if(!R.length) return ''; const T=R.slice(0,3), pc=r=>r.p.toFixed(1)+'%', rec=r=>`${r.w.toLocaleString('en-US')}–${r.l.toLocaleString('en-US')}`, nm=r=>esc(MR_NM[r.lg]||HLG[r.lg]||r.lg.toUpperCase()), vs=r=>{ const d=Math.round(r.d*10)/10; return d>0?'+'+d.toFixed(1):d<0?'−'+(-d).toFixed(1):'even'; };
  return `<button type="button" class="mr-s" style="--n:${T.length}" data-mr="1" aria-expanded="${!!S.mrOpen}" aria-controls="mrp" aria-label="Best model records: ${T.map(r=>`${nm(r)} ${pc(r)}`).join(', ')}">${T.map((r,i)=>`<span><em>${i+1}. ${esc(HLG[r.lg]||r.lg.toUpperCase())}</em><b>${pc(r)}</b><i>${rec(r)}</i></span>`).join('')}</button>
  <div class="mr-p" id="mrp"${S.mrOpen?'':' hidden'}><div class="mr-h"><h2>Best model records</h2><span>Winners picked</span></div><ol>${R.map((r,i)=>`<li><em>${i+1}</em><span><b>${nm(r)}</b><small>Last 10: ${r.t}${r.d==null?'':` · vs Vegas ${vs(r)}`}</small></span><span class="r"><b>${pc(r)}</b><small>${rec(r)}</small></span></li>`).join('')}</ol>
  <p>This season, sports with ${MR_MIN}+ graded picks. “vs Vegas” is points better or worse than just taking the favorite in the same games.</p><button type="button" class="nx-btn" data-l="hist">Full track record →</button></div>`;
}
document.addEventListener('click',e=>{ if(!e.target.closest('[data-mr]')) return; S.mrOpen=!S.mrOpen; renderHome(); const b=document.querySelector('.mr-s'); if(b) b.focus({preventScroll:true}); });
/* Jan 2 2027: the model's three likeliest winners still to play today, up top on Home. The ★ line says so when nothing clears the value bar */
function hmBest(){
  if(NOODDS) return ''; const t=ymd(new Date()), pre=homeGames().filter(x=>x.g.state==='pre'&&ymd(x.g.date)===t).map(x=>({x,m:nxML(x.g,x.p)})).filter(q=>q.m);
  if(!pre.length) return ''; const star=q=>q.x.p.best?1:0, L=pre.sort((a,b)=>star(b)-star(a)||b.m.m-a.m.m).slice(0,3), v=pre.filter(star).length;
  return `<section class="fp-b lkw" aria-label="Likely winners today"><div class="lkw-h"><h2>Likely winners today</h2><button class="lkw-all" type="button" data-l="stars" data-stm="${v?'value':'best'}">See all</button></div>${L.map(({x,m})=>`<button class="lkw-r" type="button" data-hgo="${x.lg}|${x.g.id}|${ymd(x.g.date)}"><span><b>${x.p.best?'★ ':''}${esc(fpNm(x.g[m.sd]))}</b><small>${esc(HLG[x.lg]||x.lg)}, ${m.sd==='home'?'vs':'at'} ${esc(fpNm(x.g[m.sd==='home'?'away':'home']))}, ${esc(nxTime(x.g.date))}</small></span><strong>${Math.round(m.m)}%</strong></button>`).join('')}<p>${v?`${v} ★ good-price pick${v===1?'':'s'} today.`:'No ★ good-price picks today.'} Likely to win isn’t the same as a good price.</p></section>`;
}
function fpHTML(B){
  const AR=window.__GC_AR; if(!AR) arenaLoad().then(()=>{ if(S.league==='home') renderHome(); }).catch(()=>{});
  S.hh.shown=[...B.sec,...B.live.slice(0,9)].map(hhKey); const d=new Date();
  const chips=`<div class="hx-chips bd-t" id="hxchips" role="group" aria-label="Games to show">${B.tabs.map(([k,l,c,w])=>`<button type="button" class="hx-chip${k==='live'&&c?' lv':''}" data-bdt="${k}" aria-pressed="${B.t===k}"${c?'':' disabled'}>${esc(l)} <span>${c}</span>${w?`<small>${w}</small>`:''}</button>`).join('')}</div>`;
  const rows=(t,a)=>a.length?`<section class="fp-b" aria-label="${t}"><h2>${t}</h2>${t==='Up next'&&Retro.on()?'<p class="sg-nt">Scores shown are the model’s projections.</p>':''}<div class="fp-g">${a.map(x=>fpRow(x,B.sport)).join('')}</div></section>`:'';
  return `<section class="fp-top" aria-label="Front page"><div class="fp-np">The Game Center</div><div class="fp-mh"><span>${d.toLocaleDateString([], {weekday:'long',month:'long',day:'numeric'})}</span><span>${d.toLocaleTimeString([], {hour:'numeric',minute:'2-digit'})} edition</span></div>${mrHTML()}${chips}</section>${B.sport?'':hmBest()}
  <div class="fp-w1">${B.lead?fpLead(B.lead,B.sport):''}${B.sec.length||B.next?`<div class="fp-3" style="--n:${Math.min(3,B.sec.length+(B.next?1:0))}">${B.sec.map(x=>fpStory(x,B.sport)).join('')}${B.next?fpNext(B.next):''}</div>`:''}</div>
  ${rows('Also playing',B.live)}${rows('Up next',B.pre)}${rows('Finals',B.post)}${B.sport?`<button class="nx-btn fp-full" type="button" data-l="${B.t}">Full ${esc(HLG[B.t]||'')} page →</button>`:''}`;
}
/* ESPN's game summary carries the wave, the plays and the shots: the lead story as soon as ESPN has a new copy (about every 10 s) while live, each other live game about every 90 s (2 minutes when
   ESPN has no win chance for that sport), a final once. One request at a time; the scoreboard moves scores, the ball and the newest win %. */
async function hhTick(){
  const H=S.hh; if(H.busy||document.hidden||S.league!=='home'||!S.home.t||!window.__GC_AR) return;
  const now=Date.now(), xs=nxScope(), P=(k=>k&&xs.find(x=>hhKey(x)===k))(H.lead), age=y=>{ const k=hhKey(y), sm=S.ar.sum[k]; return Math.max(sm?sm.t:0,H.try[k]||0); };
  let x=null; if(P&&P.g.state!=='pre'&&(P.g.state==='in'?now>=Math.max((S.ar.sum[hhKey(P)]||{}).nx||0,(H.try[hhKey(P)]||0)+8000):now-age(P)>=6e5)) x=P;
  if(!x) x=(H.shown||[]).map(k=>xs.find(y=>hhKey(y)===k)).filter(Boolean).sort((p,q)=>age(p)-age(q)).find(y=>{ const sm=S.ar.sum[hhKey(y)]; return y.g.state==='post'?!(sm&&sm.fin)&&now-age(y)>=6e4:now-age(y)>=(sm&&(sm.wp||[]).length<2?12e4:9e4); });
  if(!x) return; const k=hhKey(x); H.busy=true; H.try[k]=now;
  try{ await sumLoad(x.lg,x.g.id,x.g.state); homeDraw(); }catch(e){} H.busy=false;
}
setInterval(hhTick,1000);
document.addEventListener('click',e=>{ const t=e.target.closest('[data-bdt]'); if(!t) return; S.bd.tab=t.dataset.bdt; S.hxReset=true; renderHome(); hhTick(); });
/* Dec 22 2026 (the owner: "Make me a more interactive home screen, I want to keep the multiview"): Home =
   Today (a grid of game cards from every sport with sport chips and Live / Up next / Final; tap = open the game,
   + = add to Multiview), then My teams, Who to root for, the playoff bracket and Last night (they replaced Your call and Edges the same day).
   Dec 27 2026 (the owner): My Multiview came off Home; it still has its own tab. */
const hxWin=g=>{ const a=parseFloat(g.away.score), h=parseFloat(g.home.score); return isNaN(a)||isNaN(h)||a===h?null:h>a?'home':'away'; };
const hxInt=x=>(x.p&&x.p.best?4:0)+(x.p&&x.p.pick?2:0)+((x.g.away.rank&&x.g.away.rank<=25)||(x.g.home.rank&&x.g.home.rank<=25)?1:0);
/* Dec 27 2026: the cards on Home are narrow, so ESPN's "5:50 - 2nd" (cut off at "2n") is written Q2 5:50 */
function hxClock(lg,g){
  const d=String(g.detail||''), P=lg==='nhl'?'P':lg==='cbb'?'H':'Q', per=t=>/ot/i.test(t)?t.toUpperCase():P+parseInt(t,10); let m;
  if(/half ?time|^half$/i.test(d)) return 'Half';
  if((m=/^([\d:.]+)\s*-\s*(\d(?:st|nd|rd|th)|\d*OT)\b/i.exec(d))) return per(m[2])+' '+m[1];
  if((m=/^end (?:of )?(?:the )?(\d(?:st|nd|rd|th)|\d*OT)\b/i.exec(d))) return 'End '+per(m[1]);
  return liveClock(g);
}
function hxWx(xs){   // Dec 24 2026: bad-weather flags on Home, today's outdoor games only
  const z=xs.filter(x=>(LEAGUES[x.lg]||{}).wx&&!x.g.indoor&&x.g.state!=='post').slice(0,24); if(!z.length||S.hxWxAt&&Date.now()-S.hxWxAt<10*6e4) return; S.hxWxAt=Date.now();
  Promise.all(z.map(x=>loadWx(x.g,x.lg))).then(r=>{ if(r.some(Boolean)&&S.league==='home') renderHome(); });
}
const ycModel=(g,p)=>{ const ml=nxML(g,p); if(!ml) return null; const o=ml.sd==='home'?'away':'home'; return ml.m>=50?{sd:ml.sd,pct:Math.round(ml.m)}:{sd:o,pct:Math.round(100-ml.m)}; };
/* Dec 22 2026 (the owner: something different below Today; "I don't like your call or edge", then picked these three):
   My teams (followed teams: rating, trend since early Nov, season odds, next game), Last night (biggest upset, comeback,
   closest finish, blowout) and Who to root for (this week's NFL games that move your teams' playoff odds). */
S.hm3=S.hm3||{info:{},at:{},edit:false,addLg:'nfl',lists:{}};
if(!store.get('favseed')){ store.set('favseed','1');   // his five, followed once; unfollowing one sticks
  [['nfl','2','BUF','Bills'],['nfl','25','SF','49ers'],['nfl','12','KC','Chiefs'],['nfl','8','DET','Lions'],['mlb','18','HOU','Astros']].forEach(([lg,id,abbr,name])=>{ if(!S.fav[lg+'|'+id]) S.fav[lg+'|'+id]={lg,id,abbr,name}; });
  store.set('fav',JSON.stringify(S.fav)); }
const NFLN={ARI:'Cardinals',ATL:'Falcons',BAL:'Ravens',BUF:'Bills',CAR:'Panthers',CHI:'Bears',CIN:'Bengals',CLE:'Browns',DAL:'Cowboys',DEN:'Broncos',DET:'Lions',GB:'Packers',HOU:'Texans',IND:'Colts',JAX:'Jaguars',KC:'Chiefs',LA:'Rams',LAC:'Chargers',LV:'Raiders',MIA:'Dolphins',MIN:'Vikings',NE:'Patriots',NO:'Saints',NYG:'Giants',NYJ:'Jets',PHI:'Eagles',PIT:'Steelers',SEA:'Seahawks',SF:'49ers',TB:'Buccaneers',TEN:'Titans',WAS:'Commanders'};
const lgDir=()=>'500-dark';
const nflLogo=t=>`https://a.espncdn.com/i/teamlogos/nfl/${lgDir()}/${({LA:'lar',WAS:'wsh'})[t]||t.toLowerCase()}.png`;
const hmPct=v=>v>=99.5&&v<100?'99+%':v>0&&v<1?'under 1%':Math.round(v)+'%';
function hmLoad(){   // everything here loads once and fills in when it lands
  const again=()=>{ if(S.league==='home') renderHome(); }, H=S.hm3, now=Date.now();
  if(!H.x){ H.x=1; loadExtras().then(again); loadHistJson(); if(!S.rHist) loadRatingsHist().then(again); }
  for(const t of Object.values(S.fav)){ const k=t.lg+'|'+t.id, L=LEAGUES[t.lg]; if(!L||now-(H.at[k]||0)<30*60e3) continue; H.at[k]=now;
    getJSON(API+L.path+'/teams/'+t.id+'/schedule',15000).then(j=>{ const x=j.team||{}, E=(j.events||[]).map(norm).filter(g=>g.home.id&&g.away.id), up=E.find(g=>g.state==='in'||g.state==='pre'&&g.date>now-6*36e5), last=E.filter(g=>g.state==='post').pop();   // the plain /teams/<id> page refuses web pages; this one doesn't
      const e=last&&(!up||(up.state==='pre'&&now-last.date<14*36e5))?last:up;   // a fresh result stays up overnight, then the next game
      H.info[k]={name:x.shortDisplayName||t.name||x.name||'',logo:x.logo||((x.logos||[])[0]||{}).href||'',rec:x.recordSummary||'',stand:x.standingSummary||'',ev:e||null}; again(); }).catch(()=>{ H.at[k]=now-29*60e3; }); }
  const y=new Date(); y.setDate(y.getDate()-1); const d=ymd(y);
  if(!H.ln||H.ln.d!==d||(H.ln.open&&now-H.ln.at>10*60e3)){ const ln={d,at:now,ev:H.ln&&H.ln.d===d?H.ln.ev:null,open:true}; H.ln=ln;
    Promise.all(HOME_LG.filter(inSeason).map(lg=>{ const L=LEAGUES[lg], q=new URLSearchParams(L.params||{}); q.set('dates',d);
      return getOnce(API+L.path+'/scoreboard?'+q,15000).then(j=>(j.events||[]).map(e=>({lg,g:norm(e)})).filter(x=>ymd(x.g.date)===d)).catch(()=>null); }))
      .then(a=>{ if(H.ln!==ln) return; const ev=a.filter(Boolean).flat(); if(ev.length||!ln.ev) ln.ev=ev; ln.open=a.some(x=>!x)||ev.some(x=>x.g.state==='in'); again(); }); }
}
function hmSpark(lg,t){
  const H=S.rHist&&S.rHist[lg]; if(!H) return null; const a=H[lg==='nfl'?(NFLV[t.abbr]||t.abbr):lg==='nba'?t.abbr:String(t.id)]; if(!a||a.length<2) return null;
  const v=a.slice(-60).map(r=>+r[1]), n=v.length, lo=Math.min(...v), hi=Math.max(...v), sp=Math.max(hi-lo,3), mid=(hi+lo)/2;
  const cut=new Date(Date.now()-14*864e5).toISOString().slice(0,10), b=(a.find(r=>r[0]>=cut)||a[0])[1], d=v[n-1]-b;
  const pts=v.map((y,i)=>`${(1+i/(n-1)*70).toFixed(1)},${(13-(y-mid)/sp*22).toFixed(1)}`).join(' ');
  return {now:v[n-1],d,svg:`<svg class="mt-sp ${d>=.5?'up':d<=-.5?'dn':''}" viewBox="0 0 72 26" aria-hidden="true"><polyline points="${pts}"/></svg>`};
}
function hmOdds(lg,t){
  const X=S.sim&&S.sim[lg];
  if(lg==='nfl'&&X){ const o=X.teams.find(x=>x.team===(NFLV[t.abbr]||t.abbr)); if(!o) return ''; return o.playoff<=0?'Out of the playoffs':o.divWin>=99.5?`Division ${hmPct(o.divWin)} · #1 seed ${hmPct(o.seed1)}`:`Playoffs ${hmPct(o.playoff)} · division ${hmPct(o.divWin)}`; }
  if(lg==='nba'&&X){ const o=X.teams.find(x=>x.team===t.abbr); return o?`Top 6 ${hmPct(o.top6)} · about ${Math.round(o.wins)} wins`:''; }
  if(lg==='cbb'&&X){ for(const c of X.conferences){ const o=c.teams.find(x=>x.id===String(t.id)); if(o) return `${esc(c.conf)} title ${hmPct(o.title)}`; } return ''; }
  if(lg==='cfb'&&S.cfp&&!S.cfp.projected){ const o=S.cfp.teams.find(x=>x.id===String(t.id)); return o?`Playoff #${o.seed} seed · title ${hmPct(o.champ)}`:''; }
  return '';
}
function hmNext(lg,t,I){
  const g=(S.home.ev[lg]||[]).find(x=>(x.home.id===t.id||x.away.id===t.id)&&(x.state==='in'||ymd(x.date)===ymd(new Date())))||(I&&I.ev); if(!g) return I?(inSeason(lg)?'No game scheduled':'Offseason'):'';
  const hm=g.home.id===t.id, me=hm?g.home:g.away, op=hm?g.away:g.home, sc=x=>x&&typeof x.score==='object'&&x.score?x.score.displayValue:x.score, a=+sc(me), b=+sc(op), vs=(hm?'vs ':'@ ')+esc(op.abbr||op.short||'');
  if(g.state==='in') return `<span class="nx-live">${esc(liveClock(g))}</span> ${a}–${b} ${vs}`;
  if(g.state==='post') return Date.now()-g.date>30*864e5?'Offseason':`<b class="${a>b?'good':a<b?'bad':''}">${a>b?'W':a<b?'L':'T'}</b> ${a}–${b} ${vs}`;
  const far=g.date-Date.now()>6*864e5; return `${esc(far?g.date.toLocaleDateString([], {month:'short',day:'numeric'})+' ':nxDay(g.date)||'Today ')}${esc(nxTime(g.date))} ${vs}`;
}
const hmRace=t=>{ const X=t.lg==='nfl'&&S.sim&&S.sim.nfl, o=X&&X.teams.find(x=>x.team===(NFLV[t.abbr]||t.abbr)); if(!o||o.playoff==null||o.title==null) return '';
  return `<span class="mt-b">${[['Playoffs',o.playoff],['Super Bowl',o.sb],['Win it all',o.title]].filter(z=>z[1]!=null).map(([l,v])=>`<span><i>${l}</i><b>${hmPct(v)}</b><s><u style="width:${Math.max(0,Math.min(100,v)).toFixed(0)}%"></u></s></span>`).join('')}</span>`; };
function hmTeams(){
  const F=Object.values(S.fav).filter(t=>LEAGUES[t.lg]), H=S.hm3, ed=H.edit, ord=k=>HOME_LG.indexOf(k);
  const rk=t=>{ const r=teamRankRow(t.lg,t); return r?+(t.lg==='nba'?r.power:r.rating):-99; };
  F.sort((a,b)=>(!inSeason(a.lg))-(!inSeason(b.lg))||ord(a.lg)-ord(b.lg)||rk(b)-rk(a));
  const rows=F.map(t=>{ const k=t.lg+'|'+t.id, I=H.info[k], sp=hmSpark(t.lg,t), od=hmOdds(t.lg,t)||(I&&esc(I.stand))||'', nm=esc((I&&I.name)||t.name||t.abbr||''), logo=dkLogo(I&&I.logo)||(t.lg==='nfl'?nflLogo(NFLV[t.abbr]||t.abbr):'');
    return `<div class="mt-r"><button class="mt-o" type="button" data-team="${esc(k)}|${esc(t.abbr||'')}|${esc(t.name||'')}">${logo?`<img src="${esc(logo)}" alt="" loading="lazy">`:'<span class="mt-nl"></span>'}<span class="mt-m"><span class="mt-n"><b>${nm}</b>${I&&I.rec?`<em>${esc(I.rec)}</em>`:''}</span>${od?`<span>${od}</span>`:''}<span class="mt-g">${hmNext(t.lg,t,I)}</span>${hmRace(t)}</span></button>${ed?`<button class="mt-x" type="button" data-fav="${esc(k)}|${esc(t.abbr||'')}|${esc(t.name||'')}" aria-label="Remove ${nm}">✕</button>`:sp?`<span class="mt-t" title="Your model's power rating since early November">${sp.svg}<span class="mono">${sp.now>0?'+':''}${sp.now.toFixed(1)}</span></span>`:''}</div>`; }).join('');
  let add=''; if(ed){ const L=H.lists[H.addLg]; if(!L) hmList(H.addLg);
    add=`<div class="mt-add"><select id="mtlg" aria-label="Sport">${['nfl','cfb','nba','cbb','mlb','cbase','nhl'].map(l=>`<option value="${l}"${l===H.addLg?' selected':''}>${HLG[l]}</option>`).join('')}</select><select id="mtteam" aria-label="Add a team"><option value="">${L?'Add a team…':'Loading…'}</option>${(L||[]).filter(x=>!S.fav[H.addLg+'|'+x.id]).map(x=>`<option value="${esc(H.addLg+'|'+x.id+'|'+x.abbr+'|'+x.name)}">${esc(x.name)}</option>`).join('')}</select></div>`; }
  return `<section class="nx-card mt" aria-label="My teams"><div class="nx-sh"><h2>My teams</h2><button class="go" type="button" data-mtedit="1">${ed?'Done':'Edit'}</button><span class="s">Rating trend and season odds from your model. Green or red = last 2 weeks.</span></div>${rows||'<p class="nx-mu">Tap Edit to add your teams.</p>'}${add}</section>`;
}
function hmList(lg){
  const H=S.hm3; if(H['b_'+lg]) return; H['b_'+lg]=1;
  const put=a=>{ H.lists[lg]=a.sort((x,y)=>x.name.localeCompare(y.name)); if(S.league==='home') renderHome(); };
  if(lg==='cfb'||lg==='cbb'||lg==='cbase'){ const go=()=>{ const R=teamRanks(lg); if(R&&R.teams) put(Object.entries(R.teams).map(([id,v])=>({id,abbr:v.abbr||'',name:v.team||v.abbr||id}))); else H['b_'+lg]=0; }; setTimeout(go,0); return; }
  getJSON(ESPNV2+LEAGUES[lg].path+'/standings',15000).then(j=>{ const out=[], walk=n=>{ if(!n) return; ((n.standings||{}).entries||[]).forEach(e=>{ const t=e.team||{}; if(t.id) out.push({id:String(t.id),abbr:t.abbreviation||'',name:t.displayName||t.name||''}); }); (n.children||[]).forEach(walk); }; walk(j); if(!out.length) throw new Error('no teams'); put(out); }).catch(()=>{ setTimeout(()=>{ H['b_'+lg]=0; },15000); });
}
/* Dec 22 2026 (the owner): playoff brackets, one button per sport (on Home until Dec 27 2026, now the Brackets page). NFL, NBA and MLB come from data/brackets.json (scripts/brackets.py,
   nightly); college football from cfpModel() (live scores included); college basketball from cbb_bracket.json, one region at a time.
   All five are turned into the same shape: rounds of games, each {t:[id,id], proj:[bool,bool], p: % for the first team, pick, w, s:[..], st}. */
const HB_LG=['nfl','cfb','cbb','nba','mlb'];
S.hb=S.hb||{lg:HB_LG.includes(store.get('hbk'))?store.get('hbk'):'nfl',reg:''};
function hbLoad(){ if(S.hb.at&&Date.now()-S.hb.at<30*60e3) return; S.hb.at=Date.now();
  fetch('data/brackets.json',{cache:'no-cache'}).then(r=>r.ok?r.json():null).catch(()=>null).then(j=>{ if(j) S.hb.d=j; else S.hb.at=Date.now()-29*60e3; if(S.league==='bracket') renderBracket(); }); }
const dkLogo=u=>String(u||'').replace(/\/teamlogos\/(nfl|nba|mlb)\/500\//,'/teamlogos/$1/'+lgDir()+'/');   // ESPN's versions for dark backgrounds
function hbData(lg){
  const ncaa=id=>`https://a.espncdn.com/i/teamlogos/ncaa/500/${id}.png`;
  if(lg==='cfb'){ if(!S.cfp) return null; loadCfpEv(); const M=cfpModel(); if(!M) return null;
    const teams={}; for(const [id,t] of Object.entries(M.byId)) teams[id]={abbr:t.abbr,name:t.team,seed:t.seed,logo:ncaa(id)};
    const G=g=>({t:[g.a,g.b],proj:[!g.sureA,!g.sureB],p:Math.round(g.pA*100),pick:g.pick===g.a?0:1,w:g.win?(g.win===g.a?0:1):null,s:g.E&&g.E.state!=='pre'?[g.a,g.b].map(k=>g.E.tm[k]?g.E.tm[k].score:''):null,
      st:g.E?(g.E.state==='pre'?`${g.E.date.toLocaleDateString([], {month:'short',day:'numeric'})} ${nxTime(g.E.date)}`:g.E.detail):'',live:g.E&&g.E.state==='in'});
    const R=M.rounds.map(([name,gs])=>({name,games:gs.map(G)})); [1,2].forEach(i=>{ const a=R[i].games; if(i===1) R[i].games=[a[0],a[1],a[3],a[2]]; }); R[0].games=[0,1,3,2].map(i=>R[0].games[i]);
    const f=R[3].games[0]; return {mode:f.w!=null?'final':'live',sub:S.cfp.projected?'Projected field':'Official field',lines:1,rounds:R,teams,champ:f.t[f.w??f.pick],note:S.cfp.projected?'Field is your model’s top 12 for now.':''}; }
  if(lg==='cbb'){ const B=S.bk; if(!B||!B.teams) return null; const teams={}; B.teams.forEach(t=>{ teams[t.id]={name:t.team,abbr:t.team,seed:t.seed,rt:t.rating,logo:ncaa(t.id)}; });
    const tabs=[...B.regions,'Final Four'], reg=tabs.includes(S.hb.reg)?S.hb.reg:tabs[0], ri=B.regions.indexOf(reg);
    const line=k=>k<0?B.slots:B.modelPicks[k], thr=B.through||B.modelPicks, won=(a,b)=>(B.results||[]).find(r=>a in r&&b in r), game=(a,b,win,pj)=>{ const r=won(a,b); return {t:[a,b],proj:[pj,pj],p:Math.round(50*(1+erfJS((teams[a].rt-teams[b].rt)/10.7/Math.SQRT2))),pick:win===a?0:1,w:r?(r.win===a?0:1):null,s:r?[r[a],r[b]]:null,st:r?'Final':''}; };
    const rd=(k,name)=>{ const src=k?thr[k-1]:B.slots, w=line(k), n=64>>k, per=ri<0?n:n/4, o=ri<0?0:ri*per, out=[]; for(let i=o;i<o+per;i+=2) out.push(game(src[i],src[i+1],w[i/2],k>0)); return {name,games:out}; };
    const rounds=ri<0?[rd(4,'Final Four'),rd(5,'Title game')]:[rd(0,'First round'),rd(1,'Second round'),rd(2,'Sweet 16'),rd(3,'Elite 8')];
    return {mode:'projected',sub:B.projected?'Your model’s projected field':'Official field',lines:1,tabs,reg,rounds,teams,champ:ri<0?thr[5][0]:thr[3][ri],champLab:ri<0?'':`${reg} winner`,note:B.projected?'Not the official field, which comes out in March.':''}; }
  const d=S.hb.d&&S.hb.d[lg]; if(!d) return null;
  return {...d,lines:lg!=='nfl',sub:d.mode==='projected'?'If the season ended today':d.mode==='live'?`${esc(d.season)} playoffs`:`${esc(d.season)} results`};
}
function hmBracket(){
  hbLoad(); const lg=S.hb.lg, B=hbData(lg), T=B&&B.teams;
  const seg=`<div class="nx-seg hx-seg" role="group" aria-label="Playoff bracket">${HB_LG.map(l=>`<button type="button" data-hbk="${l}" aria-pressed="${l===lg}">${HLG[l]}</button>`).join('')}</div>`;
  if(!B) return `<section class="nx-card hbk" aria-label="Playoff bracket"><div class="nx-sh"><h2>Playoff brackets</h2></div>${seg}<p class="nx-mu">${S.xLoaded&&S.hb.d?'This bracket shows up after the next nightly update.':'Loading…'}</p></section>`;
  const side=(g,i)=>{ const id=g.t[i], t=T[id], win=g.w!=null, on=win?g.w===i:g.pick===i, sc=g.s&&(win||g.live||g.st==='Series')?g.s[i]:null, p=g.p==null||NOODDS?'':(i?100-g.p:g.p)+'%';
    return `<button type="button" class="hb-t${on?(win?' won':' pk'):''}${win&&!on?' lost':''}${g.proj&&g.proj[i]?' pj':''}${S.fav[lg+'|'+id]?' fv':''}" data-team="${lg}|${esc(id)}|${esc(t.abbr)}|${esc(t.name)}"><i>${t.seed}</i><img src="${esc(dkLogo(t.logo))}" alt="" loading="lazy"><b>${esc(t.name.length>(lg==='cfb'?13:10)&&lg!=='cbb'?t.abbr:t.name)}</b><span class="mono">${sc!=null?esc(sc):p}</span></button>`; };
  const cols=B.rounds.map((r,ri)=>{ const gs=r.games.map((g,i)=>{ const c=g.c&&g.c!==((r.games[i-1]||{}).c)?`<span class="hb-c">${esc(g.c)}</span>`:'';
      const box=g.bye?`<div class="hb-m">${side({...g,pick:0,p:null},0)}<span class="hb-by">First-round bye</span></div>`:`<div class="hb-m${g.live?' live':''}">${side(g,0)}${side(g,1)}</div>`;
      return `<div class="hb-g">${box.replace(/^(<div class="[^"]*">)/,`$1${c}`)}${g.st&&g.st!=='Final'&&g.st!=='Series'?`<span class="hb-st">${esc(g.st)}</span>`:''}</div>`; }).join('');   // the label and the time sit outside the box so the lines still meet its middle
    const nx=B.rounds[ri+1], k=nx?r.games.length/nx.games.length:0;
    return `<div class="hb-r${B.lines&&k===2?' j2':B.lines&&k===1?' j1':''}${B.lines&&ri?' in':''}"><h4>${esc(r.name)}</h4><div class="hb-gs">${gs}</div></div>`; }).join('');
  const c=T[B.champ], fin=B.mode==='final'&&!B.champLab;
  const champ=c?`<button type="button" class="hb-ch" data-team="${lg}|${esc(B.champ)}|${esc(c.abbr)}|${esc(c.name)}"><img src="${esc(dkLogo(c.logo))}" alt=""><span><small>${fin?'Champion':lg==='mlb'?'Best record':B.champLab?`Model’s ${esc(B.champLab)}`:'Model’s champion'}</small><b>${esc(c.name)}</b></span></button>`:'';
  const sub=B.tabs?`<div class="hx-chips">${B.tabs.map(r=>`<button type="button" class="hx-chip" data-hbr="${esc(r)}" aria-pressed="${r===B.reg}">${esc(r)}</button>`).join('')}</div>`:'';
  const note=[fin?'':lg==='mlb'?'Faded teams are projected: the better record advances.':'Faded teams are projected: your model’s favorite advances.',B.note||''].filter(Boolean).join(' ');
  return `<section class="nx-card hbk" aria-label="Playoff bracket"><div class="nx-sh"><h2>Playoff brackets</h2><span class="s">${B.sub}</span></div>${seg}${sub}${champ}<div class="hb-w${B.rounds[0].games[0].c||lg==='cfb'?' tall':''}" id="hbrail">${cols}</div><p class="hx-note">${note}</p></section>`;
}
document.addEventListener('click',e=>{ const t=e.target.closest('[data-hbk],[data-hbr]'); if(!t) return;
  if(t.dataset.hbk){ S.hb.lg=t.dataset.hbk; store.set('hbk',S.hb.lg); } else S.hb.reg=t.dataset.hbr;
  const r=$('hbrail'); if(r) r.scrollLeft=0; renderBracket(); });
/* Last night: the finals that stood out. Upset = the winner your model gave the smallest chance. */
function hmNight(){
  const L=S.hm3.ln; if(!L||!L.ev) return ''; const fin=L.ev.filter(x=>x.g.state==='post'&&hxWin(x.g)); if(!fin.length) return '';
  const pct={}; for(const r of ((S.histJson&&S.histJson.rows)||[]).slice(-600)){ const id=String(r.key||'').split('|')[1]; if(id&&r.win!=null&&/[✓✗]/.test(r.result||'')) pct[id]=r.result==='✓'?+r.win:100-r.win; }
  const X=fin.map(({lg,g})=>{ const w=hxWin(g), W=g[w], O=g[w==='home'?'away':'home'], ws=+W.score, os=+O.score, bk=lg==='nba'||lg==='cbb', big=bk||lg==='nfl'||lg==='cfb';
    let c=pct[g.id]; if(c==null){ const p=findPick(g,lg), m=ycModel(g,p); if(m) c=m.sd===w?m.pct:100-m.pct; }
    let dn=0, at=0, a=0, b=0; const n=Math.min((W.ls||[]).length,(O.ls||[]).length); for(let i=0;i<n-1;i++){ a+=+W.ls[i]||0; b+=+O.ls[i]||0; if(b-a>dn){ dn=b-a; at=i+1; } }
    return {lg,g,W,O,ws,os,m:ws-os,c,big,bk,dn,at,home:w==='home',ot:/OT/i.test(g.detail||''),fav:nxFav(lg,g),pr:({nfl:0,cfb:1,nba:2,cbb:3})[lg]??4}; });
  const used=new Set(), out=[], add=(lab,x,why)=>{ if(!x||used.has(x.g.id)) return; used.add(x.g.id);
    const tm=(t,s,lo)=>`<span class="ln-t${lo?' lo':''}">${t.logo?`<img src="${esc(t.logo)}" alt="" loading="lazy">`:'<i></i>'}<b>${t.rank&&t.rank<=25?`<em>${t.rank}</em> `:''}${esc(t.short||t.abbr||'')}</b><span class="mono">${s}</span></span>`;
    out.push(`<button class="ln-r" type="button" data-hgo="${x.lg}|${x.g.id}|${ymd(x.g.date)}"><span class="ln-h"><b>${lab}</b><span class="hx-lg">${esc(HLG[x.lg])}</span></span>${tm(x.W,x.ws)}${tm(x.O,x.os,1)}<span class="ln-w">${why}</span></button>`); };
  X.filter(x=>x.fav).slice(0,3).forEach(x=>{ const w=isFav(x.lg,x.W); add('Your team',x,w?`${esc(x.W.short||'')} won by ${x.m}`:`${esc(x.O.short||'')} lost by ${x.m}`); });
  const free=f=>X.filter(x=>!used.has(x.g.id)&&f(x));
  if(!NOODDS){ const u=free(x=>x.c!=null&&x.c<45).sort((a,b)=>a.c-b.c)[0]; if(u) add('Biggest upset',u,`Your model gave them a ${Math.max(1,Math.round(u.c))}% chance`); }
  const cb=free(x=>x.big&&x.dn>=10).sort((a,b)=>b.dn-a.dn||a.pr-b.pr)[0]; if(cb) add('Biggest comeback',cb,`Down ${cb.dn} ${cb.lg==='cbb'?'at the half':cb.at===2?'at the half':`after the ${['1st','2nd','3rd'][cb.at-1]||'4th'}`}`);
  const cl=free(x=>x.big&&x.m<=(x.bk?5:7)).sort((a,b)=>a.m-b.m||b.ot-a.ot||a.pr-b.pr)[0]; if(cl) add('Closest finish',cl,`Won by ${cl.m}${cl.ot?' in overtime':''}`);
  const bl=free(x=>x.big&&x.m>=20&&(x.lg!=='cbb'||(x.c!=null&&x.c<90))).sort((a,b)=>b.m-a.m)[0]; if(bl) add('Biggest blowout',bl,`Won by ${bl.m}${bl.home||bl.g.neutral?'':' on the road'}`);
  if(!out.length) return '';
  const d=new Date(L.d.slice(0,4),L.d.slice(4,6)-1,L.d.slice(6)).toLocaleDateString([], {weekday:'long',month:'short',day:'numeric'});
  return `<section class="nx-card ln" aria-label="Last night"><div class="nx-sh"><h2>Last night</h2><span class="s">${d} · ${fin.length} finals</span></div><div class="ln-g">${out.join('')}</div></section>`;
}
document.addEventListener('click',e=>{ const t=e.target.closest('[data-mtedit]'); if(!t) return; S.hm3.edit=!S.hm3.edit; renderHome(); });
document.addEventListener('change',e=>{ if(e.target.id==='mtlg'){ S.hm3.addLg=e.target.value; renderHome(); }
  else if(e.target.id==='mtteam'&&e.target.value){ const [lg,id,ab,...nm]=e.target.value.split('|'); if(!S.fav[lg+'|'+id]) favToggle(lg,id,ab,nm.join('|')); renderHome(); } });
/* ---------- the back page (Dec 27 2026, the owner picked these four): box scores, standings, the wire, the picks desk ---------- */
S.bp=S.bp||{st:{},wire:{},all:false,div:false,lg:store.get('stlg')||''};
const BP_ST={nfl:3,nba:2,nhl:3,mlb:3,epl:3,mls:2};   // ESPN's "level": 3 = divisions, 2 = conferences
/* one line per player ESPN lists as a leader: football by category for the game, other sports each team's best */
function bpLines(x){
  const g=x.g, nm=a=>a?a.shortName||a.displayName||'':'', out=[], tm=id=>String(id)===String(g.home.id)?g.home.abbr:String(id)===String(g.away.id)?g.away.abbr:'';
  const val=c=>{ const l=(c.leaders||[])[0]||{}, v=String(l.displayValue||''); return /^\d+(\.\d+)?$/.test(v)?`${v} ${String(c.shortDisplayName||c.displayName||'').toLowerCase()}`:v.toLowerCase(); };
  if(AR_KIND[x.lg]==='fb') for(const c of (g.leaders||[]).slice(0,3)){ const l=(c.leaders||[])[0]; if(l&&l.athlete) out.push([tm((l.athlete.team||l.team||{}).id)||'',nm(l.athlete),val(c)]); }
  else for(const t of [g.away,g.home]){ const L=(t.lead||[]).filter(c=>((c.leaders||[])[0]||{}).athlete), c=L.find(c=>c.name==='rating'&&/[a-z]/i.test(((c.leaders||[])[0]||{}).displayValue||''))||L.find(c=>c.name==='points')||L.find(c=>c.name!=='rating'); if(c&&!/^0\b/.test(c.leaders[0].displayValue||'')) out.push([t.abbr,nm(c.leaders[0].athlete),val(c)]); }
  return out;
}
function bpBox(){
  const today=ymd(new Date()), td=homeGames().filter(x=>x.g.state==='post'&&ymd(x.g.date)===today), yd=((S.hm3.ln||{}).ev||[]).filter(x=>x.g.state==='post'), L=(td.length?td:yd).filter(x=>x.lg!=='cbb'||nxFav(x.lg,x.g)||x.g.home.rank<=25||x.g.away.rank<=25); if(!L.length) return '';
  const pr=x=>({nfl:0,nba:1,cfb:2,nhl:3,mlb:1})[x.lg]??4; L.sort((a,b)=>nxFav(b.lg,b.g)-nxFav(a.lg,a.g)||pr(a)-pr(b)||hhGap(a)-hhGap(b)); const n=S.bp.all?L.length:5;
  const box=x=>{ const g=x.g, w=hxWin(g), k=Math.min(Math.max((g.away.ls||[]).length,(g.home.ls||[]).length),x.lg==='mlb'||x.lg==='cbase'?0:6), reg=(LEAGUES[x.lg]||{}).reg||(x.lg==='nhl'?3:4);
    const row=(t,sd)=>`<tr class="${w===sd?'w':''}"><td>${esc(fpNm(t))}</td>${Array.from({length:k},(_,i)=>`<td>${esc((t.ls||[])[i]??'')}</td>`).join('')}<td><b>${esc(t.score||'0')}</b></td></tr>`;
    return `<button class="bp-b" type="button" data-hgo="${x.lg}|${g.id}|${ymd(g.date)}" aria-label="${esc(fpLine(g))}"><table><thead><tr><th>${esc(HLG[x.lg]||'')}${/OT|SO/.test(g.detail||'')?' '+esc((g.detail.match(/\d*OT|SO/)||[''])[0]):''}</th>${Array.from({length:k},(_,i)=>`<th>${(LEAGUES[x.lg]||{}).soccer?i<2?i+1:'ET':i<reg?i+1:'OT'}</th>`).join('')}<th>T</th></tr></thead><tbody>${row(g.away,'away')}${row(g.home,'home')}</tbody></table>${bpLines(x).map(([t,p,v])=>`<span><b>${esc(p)}</b>${t?`, ${esc(t)}`:''}, ${esc(v)}</span>`).join('')}</button>`; };
  const d=new Date(); if(!td.length) d.setDate(d.getDate()-1);
  return `<section class="nx-card bp-box" aria-label="Box scores"><div class="nx-sh"><h2>Box scores</h2><span class="s">${d.toLocaleDateString([], {weekday:'long',month:'short',day:'numeric'})}</span></div>${L.slice(0,n).map(box).join('')}${L.length>5?`<button class="nx-btn" type="button" data-bpall="1">${S.bp.all?'Show fewer':`All ${L.length} box scores`}</button>`:''}</section>`;
}
function bpStLoad(lg){
  const c=S.bp.st[lg], now=Date.now(); if(c&&(c.busy||now-c.at<(c.g?30*6e4:6e4))) return; const o=S.bp.st[lg]={at:now,busy:true,g:c&&c.g};
  const get=q=>getJSON(ESPNV2+LEAGUES[lg].path+'/standings'+q,15000).then(j=>{ const G=[], walk=(n,p)=>{ if(!n) return; const E=((n.standings||{}).entries||[]); if(E.length) G.push({name:n.name||n.abbreviation||'',t:E.map(e=>{ const t=e.team||{}, s={}, v={}; (e.stats||[]).forEach(q=>{ const k=q.name||q.type; if(k){ s[k]=q.displayValue; v[k]=+q.value; } }); return {id:String(t.id||''),abbr:t.abbreviation||'',name:t.shortDisplayName||t.name||t.displayName||'',s,v}; })}); (n.children||[]).forEach(q=>walk(q)); }; walk(j);
    if(!G.length) throw new Error('empty'); o.g=G; });
  get('?level='+BP_ST[lg]).catch(()=>get('')).catch(()=>{}).finally(()=>{ o.busy=false; if(S.league==='home') renderHome(); });
}
function bpStand(){
  const L=Object.keys(BP_ST), mine=Object.values(S.fav).filter(t=>BP_ST[t.lg]&&inSeason(t.lg)), lg=L.includes(S.bp.lg)?S.bp.lg:(mine[0]||{}).lg||'nfl'; bpStLoad(lg);
  const D=(S.bp.st[lg]||{}).g, k=AR_KIND[lg], num=x=>isFinite(x)?x:0;
  const cols=lg==='nfl'?[['W','wins'],['L','losses'],['T','ties'],['Pct','winPercent'],['Strk','streak']]:lg==='nhl'?[['W','wins'],['L','losses'],['OT','otLosses'],['Pts','points']]:k==='sc'?[['W','wins'],['D','ties'],['L','losses'],['GD','pointDifferential'],['Pts','points']]:[['W','wins'],['L','losses'],['Pct','winPercent'],['GB','gamesBehind']];
  const seg=`<div class="nx-seg hx-seg" role="group" aria-label="Standings">${L.map(l=>`<button type="button" data-bpst="${l}" aria-pressed="${l===lg}">${HLG[l]}</button>`).join('')}</div>`; let body='<p class="nx-mu">'+((S.bp.st[lg]||{}).busy?'Loading…':'Standings aren’t available right now.')+'</p>', more='';
  if(D){ const key=k==='sc'||lg==='nhl'?t=>num(t.v.points)*1e4+num(t.v.pointDifferential)+num(t.v.wins)/100:t=>num(t.v.winPercent)*1e4+num(t.v.wins), F=D.filter(g=>g.t.some(t=>S.fav[lg+'|'+t.id])), use=F.length&&!S.bp.div?F:D;
    const has=c=>!(c[1]==='ties'&&lg==='nfl')||use.some(g=>g.t.some(t=>t.v.ties>0)), C=cols.filter(has);
    body=use.map(g=>`<table class="bp-t"><thead><tr><th>${esc(g.name.replace(/^(American|National) Football Conference/,m=>m[0]==='A'?'AFC':'NFC').replace(/ (Division|Conference)$/,'').replace(/^(A|N)\w+ League /,'$1L ').replace(/^\d{4}-\d{2,4} (English )?/,''))}</th>${C.map(c=>`<th>${c[0]}</th>`).join('')}</tr></thead><tbody>${g.t.slice().sort((a,b)=>key(b)-key(a)).map(t=>`<tr class="${S.fav[lg+'|'+t.id]?'me':''}"><td><button type="button" data-team="${lg}|${esc(t.id)}|${esc(t.abbr)}|${esc(t.name)}">${esc(t.name)}</button></td>${C.map(c=>`<td>${esc(t.s[c[1]]??'')}</td>`).join('')}</tr>`).join('')}</tbody></table>`).join('');
    if(F.length&&F.length<D.length) more=`<button class="nx-btn" type="button" data-bpdiv="1">${S.bp.div?'Just my teams’':'Every'} ${lg==='nba'||lg==='mls'?'conference':'division'}${S.bp.div?'s':''}</button>`; }
  return `<section class="nx-card bp-st" aria-label="Standings"><div class="nx-sh"><h2>Standings</h2></div>${seg}${body}${more}</section>`;
}
/* The wire: ESPN's stories about followed teams. Roundups that tag half the league are left out; league news fills a thin day. */
function bpWire(){
  const W=S.bp.wire, now=Date.now(), F=Object.values(S.fav).filter(t=>LEAGUES[t.lg]&&LEAGUES[t.lg].path).slice(0,10), src=F.map(t=>({k:t.lg+'|'+t.id,lg:t.lg,id:t.id,ab:t.abbr})).concat([...new Set(F.map(t=>t.lg).filter(inSeason))].map(lg=>({k:lg,lg})));
  for(const s of src){ if(W[s.k]&&now-W[s.k].at<(W[s.k].a?15*6e4:3*6e4)) continue; const o=W[s.k]={at:now,a:W[s.k]&&W[s.k].a};
    getJSON(API+LEAGUES[s.lg].path+'/news?limit='+(s.id?12:15)+(s.id?'&team='+s.id:''),15000).then(j=>{ o.a=(j.articles||[]).map(a=>({id:String(a.id||a.headline),h:a.headline||'',d:new Date(a.published||a.lastModified),u:((a.links||{}).web||{}).href||'',ty:a.type||'',pr:!!a.premium,tm:[...new Set((a.categories||[]).filter(c=>c.type==='team'&&c.teamId).map(c=>String(c.teamId)))]})).filter(a=>a.h&&/^https:\/\/([a-z]+\.)*espn\.com\//.test(a.u)&&a.ty!=='Media'); if(S.league==='home') renderHome(); }).catch(()=>{}); }
  const seen=new Set(), A=[], put=(a,ab)=>{ if(seen.has(a.id)||now-a.d>5*864e5) return; seen.add(a.id); A.push({...a,ab}); };
  for(const s of src.filter(s=>s.id)) for(const a of (W[s.k]||{}).a||[]) if(a.tm.length<=3&&a.tm.includes(String(s.id))) put(a,s.ab);
  A.sort((a,b)=>b.d-a.d); const top=A.splice(0,A.length).slice(0,7); if(top.length<5) for(const s of src.filter(s=>!s.id)) for(const a of (W[s.k]||{}).a||[]) put(a,HLG[s.lg]);
  const all=top.concat(A.sort((a,b)=>b.d-a.d).slice(0,Math.max(0,6-top.length))); if(!all.length) return '';
  const ago=d=>{ const m=Math.max(1,Math.round((now-d)/6e4)); return m<60?m+' min':m<1440?Math.round(m/60)+' hr':d.toLocaleDateString([], {weekday:'short'}); };
  return `<section class="nx-card bp-w" aria-label="The wire"><div class="nx-sh"><h2>The wire</h2><span class="s">Your teams, from ESPN</span></div><ul>${all.map(a=>`<li><a href="${esc(a.u)}" target="_blank" rel="noopener"><b>${esc(a.ab||'')}</b><span>${esc(a.h)}${a.pr?' <em>ESPN+</em>':''}</span><i>${ago(a.d)}</i></a></li>`).join('')}</ul></section>`;
}
/* The picks desk: how the model's winners did yesterday and all season (history.json), and the pick that stands out today */
function bpDesk(){
  if(NOODDS) return ''; const H=((S.histJson||{}).rows||[]).filter(r=>/[✓✗]/.test(r.result||'')), lgOf=r=>({ncaa:'cfb',ncaab:'cbb'})[String(r.lg).toLowerCase()]||String(r.lg).toLowerCase(), iso=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`, y=new Date(); y.setDate(y.getDate()-1);
  const wk=new Date(); wk.setDate(wk.getDate()-7); const rec=a=>{ const w=a.filter(x=>x.ok).length; return {w,l:a.length-w,n:a.length}; }, pc=r=>r.n?Math.round(100*r.w/r.n)+'%':'';
  const live=L=>L.filter(x=>x.g.state==='post'&&hxWin(x.g)).map(x=>{ const m=nxML(x.g,x.p||findPick(x.g,x.lg)); return m&&{id:x.g.id,lg:x.lg,ok:hxWin(x.g)===m.sd,win:m.m}; }).filter(Boolean);
  const Y=H.filter(r=>r.date===iso(y)).map(r=>({id:String(r.key||'').split('|')[1],lg:lgOf(r),ok:r.result==='✓',win:+r.win})), ids=new Set(Y.map(x=>x.id)); for(const x of live((S.hm3.ln||{}).ev||[])) if(!ids.has(x.id)) Y.push(x);
  const T=live(homeGames().filter(x=>ymd(x.g.date)===ymd(new Date()))), all=H.map(r=>({lg:lgOf(r),ok:r.result==='✓',date:r.date})), s=rec(all), w7=rec(all.filter(x=>x.date>=iso(wk)));
  if(!s.n) return ''; const line=(l,r)=>r.n?`<tr><td>${l}</td><td>${r.w}–${r.l}</td><td>${pc(r)}</td></tr>`:'';
  const by=HOME_LG.map(l=>[l,rec(all.filter(x=>x.lg===l))]).filter(q=>q[1].n>=20);
  const pre=homeGames().filter(x=>x.g.state==='pre'&&ymd(x.g.date)===ymd(new Date())).map(x=>({x,m:nxML(x.g,x.p)})).filter(q=>q.m), val=pre.filter(q=>q.x.p.best&&q.x.p.value)[0], gap=pre.filter(q=>q.m.d>=3).sort((a,b)=>b.m.d-a.m.d)[0], top=val||gap;   // the surest picks are up top now (hmBest)
  const pick=top?`<button class="bp-p" type="button" data-hgo="${top.x.lg}|${top.x.g.id}|${ymd(top.x.g.date)}"><span>${val?'★ Good price':'Where your model disagrees most'}, ${esc(nxTime(top.x.g.date))}</span><b>${esc(fpNm(top.x.g[top.m.sd]))}</b><span>${Math.round(top.m.m)}% to win${top.m.v!=null?`; the market says ${Math.round(top.m.v)}%`:''}. ${esc(fpNm(top.x.g.away))} at ${esc(fpNm(top.x.g.home))}.</span></button>`:'';
  return `<section class="nx-card bp-d" aria-label="The picks desk"><div class="nx-sh"><h2>The picks desk</h2><button class="go" type="button" data-l="hist">Track record</button></div>${pick}<table class="bp-t"><thead><tr><th>Picks to win</th><th>W–L</th><th>Right</th></tr></thead><tbody>${line('Today so far',rec(T))}${line('Yesterday',rec(Y))}${line('Last 7 days',w7)}${line('<b>This season</b>',s)}${by.map(([l,r])=>line(HLG[l],r)).join('')}</tbody></table><p class="hx-note">Winners only, no point spread. Most picks are favorites, so a high rate here isn’t the same as beating the odds.</p></section>`;
}
document.addEventListener('click',e=>{ const t=e.target.closest('[data-bpall],[data-bpst],[data-bpdiv]'); if(!t) return; if(t.dataset.bpall) S.bp.all=!S.bp.all; else if(t.dataset.bpdiv) S.bp.div=!S.bp.div; else { S.bp.lg=t.dataset.bpst; S.bp.div=false; store.set('stlg',S.bp.lg); } renderHome(); });
/* ---------- the weekly issue (Dec 27 2026, the owner: "I like the team zine. Add it to the home screen"): last week's picks as a
   small magazine. scripts/weekly_issue.py boils the week down to data/weekly.json after every publish; a new issue starts
   on Sunday once Saturday is graded. znCard() is the cover on Home, znRead() the full-screen pages: one at a time on a
   phone, two side by side on an open Fold or a computer. Swipe, tap, arrow keys; Back closes it. ---------- */
const ZN={i:0,open:false,wide:false,at:0,d:null};
function znLoad(){ const now=Date.now(); if(now-ZN.at<2*36e5) return; ZN.at=now;
  fetch('data/weekly.json',{cache:'no-cache'}).then(r=>r.ok?r.json():null).catch(()=>null).then(j=>{ if(!j||!j.all){ ZN.at=now-2*36e5+6e4; return; } ZN.d=j; ZN.P=null; if(S.league==='home') renderHome(); }); }
const znOK=()=>{ const d=ZN.d; return !NOODDS&&d&&d.all.n>=20&&d.cover&&Date.now()-new Date(d.end+'T12:00:00')<11*864e5; };   // off with the odds switch, in a week with few picks, and when the file is stale
const znDay=s=>new Date(s+'T12:00:00').toLocaleDateString([], {month:'short',day:'numeric'});
function znBall(lg){   // the cover art follows the sport of the story
  const k='#16130F', id='zn'+(ZN.uid=(ZN.uid||0)+1), oval=lg==='NFL'||lg==='CFB', puck=lg==='NHL', base=lg==='MLB'||lg==='Baseball';
  const shape=a=>oval?`<path d="M8 200C60 66 340 66 392 200C340 334 60 334 8 200Z" ${a}/>`:`<circle cx="200" cy="200" r="190" ${a}/>`;
  const art=oval?`<path d="M64 128C84 172 84 228 64 272M336 128C316 172 316 228 336 272"/><path d="M130 200H270M150 180V220M175 180V220M200 180V220M225 180V220M250 180V220" stroke="#fff"/>`
    :puck?`<circle cx="200" cy="200" r="140"/><circle cx="200" cy="200" r="58"/>`:base?`<path d="M74 58C136 140 136 260 74 342M326 58C264 140 264 260 326 342M112 128l-30 14M122 172l-34 6M122 228l-34-6M112 272l-30-14M288 128l30 14M278 172l34 6M278 228l34-6M288 272l30-14"/>`
    :`<path d="M12 172C110 210 290 210 388 172M200 10C182 120 182 280 200 390M66 66c74 70 74 198 0 268M334 66c-74 70-74 198 0 268"/>`;
  return `<svg viewBox="0 0 400 400" class="zb" aria-hidden="true"><defs><pattern id="${id}d" width="13" height="13" patternUnits="userSpaceOnUse" patternTransform="rotate(28)"><circle cx="6.5" cy="6.5" r="4.4" fill="${k}"/></pattern><radialGradient id="${id}g" cx="34%" cy="30%" r="78%"><stop offset=".45" stop-color="#000"/><stop offset="1" stop-color="#fff"/></radialGradient><mask id="${id}m">${shape(`fill="url(#${id}g)"`)}</mask></defs>${shape('fill="#FF5A36"')}${shape(`fill="url(#${id}d)" mask="url(#${id}m)" opacity=".8"`)}<g fill="none" stroke="${k}" stroke-width="9">${art}${shape('')}</g></svg>`;
}
function znPages(){
  const d=ZN.d, c=d.cover, h=d.hero, mx=Math.max(1,...d.days.map(x=>x.n)), the=g=>g.one?esc(g.l):'the '+esc(g.l), pl=(n,w)=>`${n} ${w}${n===1?'':'s'}`;
  const rows=(L,f)=>L.map(r=>`<li${(r.w+r.l).length>30||r.pick.length>17?' class="s"':''}><b>${esc(r.w)} ${r.ws}, ${esc(r.l)} ${r.ls}</b><span>${f(r)}</span></li>`).join(''), T=(L,f)=>L.map(o=>`<span><b>${esc(o.t)}</b>${esc(o.lg)}, ${f(o.n)}</span>`).join('');
  const A=[
    `<div class="z z1">${znBall(c.lg)}<div class="zm">Game Center <b>Weekly</b></div><p class="zi">${znDay(d.a)} to ${znDay(d.end)}</p><div class="zs${c.ws>99&&c.ls>99?' lg':''}"><span>${c.ws}</span><i>${c.ls}</i></div><h2>${esc(c.w)} blow up the pick</h2><p class="zt">The model had ${the(c)} at ${c.win}%. ${c.one?'It':'They'} lost by ${c.ws-c.ls}.</p></div>`,
    `<div class="z z2"><p>Winners picked right</p><strong>${d.all.w}</strong><p class="of">out of ${d.all.n}</p><div class="zp"><i style="width:${d.all.p}%"></i></div><p class="zt">That’s ${d.all.p}%.${d.prev.n?` The week before was ${d.prev.p}%.`:''}</p></div>`,
    `<div class="z z3"><h2>Day by day</h2><div class="zd">${d.days.map(x=>`<div><b>${x.n?x.w+'–'+x.l:''}</b><i style="height:${x.n?Math.max(4,x.n/mx*100):0}%"><u style="height:${x.p}%"></u></i><span>${new Date(x.d+'T12:00:00').toLocaleDateString([], {weekday:'short'})}</span></div>`).join('')}</div><table>${d.lg.map(r=>`<tr><th>${esc(r.lg)}</th><td>${r.w}–${r.l}</td><td>${r.p}%</td></tr>`).join('')}</table></div>`,
    h?`<div class="z z4"><p class="k">Call of the week</p><h2>${esc(h.pick)}, over the odds</h2><div class="zv"><div><b>${h.win}%</b><span>the model</span></div><div class="mk"><b>${h.veg}%</b><span>the market</span></div></div><p class="zf">${h.ws}–${h.ls}</p><p class="zt">Beat ${the(h)} on ${znDay(h.date)}.</p></div>`:'',
    d.hit.length>1?`<div class="z z5"><h2>It also liked these more than Vegas did</h2><ul>${rows(d.hit,r=>`${esc(r.pick)}: model ${r.win}%, market ${r.veg}%`)}</ul></div>`:'',
    d.miss.length>1?`<div class="z z6"><h2>We’d like these back</h2><ul>${rows(d.miss,r=>`Picked ${esc(r.pick)} at ${r.win}%`)}</ul></div>`:'',
    d.trust.length&&d.fool.length?`<div class="z z7"><section><h2>Easy to read</h2><div>${T(d.trust,n=>n+'–0')}</div></section><section><h2>Fooled us</h2><div>${T(d.fool,n=>'0–'+n)}</div></section><p class="zt">How the model did in each team’s games.</p></div>`:'',
    `<div class="z z8"><p class="k">Against the spread</p><strong>${d.ats.w}–${d.ats.l}</strong><p class="zt">${d.ats.w+d.ats.l?`${d.ats.p}% right. At normal odds you need 52.4% to break even, so betting them all would have ${d.ats.p>=52.4?'made money':d.ats.p>=50?'lost a little':'lost money'}.`:'No spread picks this week.'}</p><p class="zn">Next issue Sunday</p></div>`].map((p,i)=>[p,i]).filter(q=>q[0]);
  if(A.length%2){ const i=A.findIndex(q=>q[1]===4); A.splice(i>0?i:A.length-2,1); }   // spreads need an even number of pages
  return A.map(q=>q[0]);
}
function znCard(){
  znLoad(); if(!znOK()) return ''; if(ZN.card&&ZN.card.d===ZN.d) return ZN.card.h; const d=ZN.d;
  const h=`<section class="nx-card zn-c" aria-label="The weekly issue"><button type="button" class="zn-cv" data-zn="0" aria-label="Open this week’s issue"><i></i><i></i><span class="zp0">${znPages()[0]}</span></button><div><div class="nx-sh"><h2>The weekly issue</h2></div><p>${znDay(d.a)} to ${znDay(d.end)}. ${d.all.w} winners, ${d.all.l} misses, and one pick that blew up.</p><button type="button" class="zn-go" data-zn="0">Read it</button></div></section>`;
  ZN.card={d,h}; return h;
}
function znRead(){
  let el=$('znr'); if(!el){ el=document.createElement('div'); el.id='znr'; el.setAttribute('role','dialog'); el.setAttribute('aria-modal','true'); el.setAttribute('aria-label','The weekly issue'); document.body.append(el); }
  const P=ZN.open?ZN.P:(ZN.P=znPages()), wide=innerWidth>=640&&innerWidth/innerHeight>.62; ZN.wide=wide; ZN.n=P.length; const L=wide?Array.from({length:Math.ceil(P.length/2)},(_,i)=>[P[i*2],P[i*2+1]]):P.map(p=>[p,'']);
  el.innerHTML=`<button type="button" class="zn-x" data-znx="1" aria-label="Close">✕</button><div class="zn-b ${wide?'w':''}">${L.map(([f,b],i)=>`<div class="lf" data-lf="${i}"><div class="pg f">${f}</div><div class="pg b">${b||''}</div></div>`).join('')}</div><div class="zn-nv"><button type="button" data-znd="-1">Back</button><div>${P.map((_,i)=>`<i data-d="${i}"></i>`).join('')}</div><button type="button" data-znd="1">Next page</button></div>`;
  document.documentElement.classList.add('zn-on'); if(!ZN.open){ try{ history.pushState(Object.assign({},history.state,{zn:1}),'',location.hash); }catch(e){} } ZN.open=true; znSync(); el.querySelector('[data-znd="1"]').focus({preventScroll:true});
}
function znSync(){
  const el=$('znr'), w=ZN.wide, N=w?ZN.n/2:ZN.n-1, k=w?Math.ceil(ZN.i/2):ZN.i, L=[...el.querySelectorAll('.lf')]; L.forEach((l,i)=>{ l.classList.toggle('t',i<k); l.style.zIndex=i<k?i+1:L.length*2-i; });
  const b=el.querySelector('.zn-b'); b.style.setProperty('--sh',w?(k===0?'-25%':k===L.length?'25%':'0%'):'0%'); const on=w?[k*2-1,k*2]:[ZN.i]; el.querySelectorAll('[data-d]').forEach((d,i)=>d.classList.toggle('on',on.includes(i))); el.querySelector('[data-znd="-1"]').disabled=k===0; const nx=el.querySelector('[data-znd="1"]'); nx.textContent=k===N?'Close':k===0?'Open':'Next page';
}
function znGo(d){ const w=ZN.wide; let k=(w?Math.ceil(ZN.i/2):ZN.i)+d; const mx=w?ZN.n/2:ZN.n-1; if(k>mx) return znClose(); k=Math.max(0,k); ZN.i=w?Math.min(ZN.n-1,k*2):k; znSync(); }
function znShut(){ ZN.open=false; document.documentElement.classList.remove('zn-on'); const e=$('znr'); if(e) e.remove(); const c=document.querySelector('.zn-go'); if(c) c.focus({preventScroll:true}); }
function znClose(){ if((history.state||{}).zn) history.back(); else znShut(); }   // the phone's Back button and Close do the same thing
window.addEventListener('popstate',e=>{ if(ZN.open){ e.stopImmediatePropagation(); znShut(); } },true);
document.addEventListener('click',e=>{ const t=e.target.closest('[data-zn],[data-znx],[data-znd]'); if(t){ if(t.dataset.zn!=null){ ZN.i=0; znRead(); } else if(t.dataset.znx) znClose(); else znGo(+t.dataset.znd); return; } const p=ZN.open&&!ZN.sw&&e.target.closest('.zn-b'); if(p){ const r=p.getBoundingClientRect(); znGo(e.clientX<r.left+r.width*.35?-1:1); } });
document.addEventListener('keydown',e=>{ if(!ZN.open) return; if(e.key==='Escape') znClose(); if(e.key==='ArrowRight'){ e.preventDefault(); znGo(1); } if(e.key==='ArrowLeft'){ e.preventDefault(); znGo(-1); } });
document.addEventListener('touchstart',e=>{ if(ZN.open){ ZN.x=e.touches[0].clientX; ZN.sw=false; } },{passive:true}); document.addEventListener('touchend',e=>{ if(!ZN.open||ZN.x==null) return; const d=e.changedTouches[0].clientX-ZN.x; ZN.x=null; if(Math.abs(d)>40){ ZN.sw=true; setTimeout(()=>ZN.sw=false,350); znGo(d<0?1:-1); } },{passive:true});
addEventListener('resize',()=>{ if(ZN.open&&(innerWidth>=640&&innerWidth/innerHeight>.62)!==ZN.wide) znRead(); });
/* Jan 2 2027: until every sport has answered (or 3 seconds, if some have; 9 if none), Home shows its own outline at full size, so nothing jumps when the games land */
function homeWait(){ if(S.hmIn) return false; const t=Date.now(); S.hmT0=S.hmT0||t; const w=t-S.hmT0; if(homeDown()||w>9000||w>3000&&nxScope().length){ S.hmIn=true; return false; } if(!S.hmTm) S.hmTm=setTimeout(()=>{ S.hmTm=0; if(S.league==='home'&&!S.hmIn) renderHome(); },(w>3000?9050:3050)-w); return true; }
function homeOutline(){ const d=new Date(), b=(w,h)=>`<i class="ol" style="width:${w};height:${h}px"></i>`, L=HOME_LG.filter(inSeason);
  return `<section class="fp-top" role="status" aria-label="Loading today’s games"><div class="fp-np">The Game Center</div><div class="fp-mh"><span>${d.toLocaleDateString([], {weekday:'long',month:'long',day:'numeric'})}</span><span>${b('90px',14)}</span></div>${mrHTML()||(NOODDS?'':`<div class="mr-s" style="--n:3">${`<span>${b('54px',13)}${b('66px',23)}${b('58px',12)}</span>`.repeat(3)}</div>`)}<div class="hx-chips bd-t">${['Live','Today',...L.map(l=>HLG[l]||l.toUpperCase())].map((t,i)=>{ const l=L[i-2], w=l&&(LEAGUES[l].nav!=='day'||l==='cbb'&&cbScope()==='top'); return `<span class="hx-chip">${esc(t)} <span>${b('14px',11)}</span>${w?`<small>${b('48px',12)}</small>`:''}</span>`; }).join('')}</div></section>${NOODDS?'':`<section class="fp-b lkw"><div class="lkw-h"><h2>Likely winners today</h2></div>${`<div class="lkw-r"><span>${b('110px',19)}${b('160px',15)}</span>${b('44px',24)}</div>`.repeat(3)}</section>`}<div class="ol ol-l"></div>`; }
function nxHomeTop(){
  hmLoad();
  const xs=nxScope();
  if(homeWait()) return homeOutline();
  hxWx(xs); const B=xs.length?bdData(xs):null; S.hh.shown=[]; S.hh.lead=B&&B.lead?hhKey(B.lead.x):'';
  let h=B?fpHTML(B):mrHTML()+(homeMiss().length?errHTML(homeDown()?'Can’t reach ESPN right now. Check your signal. Trying again on its own.':'Some sports didn’t load. Trying again on its own.'):`<div class="nx-empty">${S.home.t&&!S.homeFlight?'No games today.':'Loading today’s games…'}</div>`);
  let cols=hmTeams()+hmNight()+`<div class="bp"><div>${bpBox()}${bpDesk()}</div><div>${bpStand()}${bpWire()}</div></div>`;
  h+=znCard();
  h+=`<div class="nx-cols">${cols}</div>`;
  return h+`<p class="nx-mu" style="text-align:center;font-size:12px">${NOODDS?'Scores, stats and news from ESPN. Betting odds and picks are off (Menu → Betting odds &amp; picks).':'Statistical model output, not betting advice. Scores and news from ESPN.'}</p>`;
}
function renderHome(){ if(S.league==='home'){ nxChrome(); wrLoad(); }
  const el=$('hist'); if(!el) return;
  renderTicker();
  let top=$('nxh'); if(!top||!el.contains(top)){ el.innerHTML='<div class="nxh" id="nxh"></div>'; top=$('nxh'); }
  const h=nxHomeTop(); if(top.__h!==h){ const keep=!S.hxReset, sl=['hxchips'].map(id=>{ const e=$(id); return e?e.scrollLeft:0; });
    top.innerHTML=h; top.__h=h; S.hxReset=false;
    ['hxchips'].forEach((id,i)=>{ const e=$(id); if(e&&sl[i]) e.scrollLeft=sl[i]; }); }   // Dec 22 2026: live refreshes keep the rails where you swiped them
}
S.nxQ=new Set();
/* Dec 13 2026: Line check and Game sim inside each game's quick panel, set up for that game
   (same math as the Line check and Game sim pages: normal margin/total, LC_SD spreads, 10,000 sims). */
S.nxTool=S.nxTool||{}; S.nxLC=S.nxLC||{}; S.nxSimAdj=S.nxSimAdj||{};
function nxLCInit(g,p){
  if(S.nxLC[g.id]) return S.nxLC[g.id];
  let side='home', spread='';
  const m=/^(.*\S)\s+([+-]?\d+(?:\.\d+)?)$/.exec(String((p&&p.spreadPick)||(p&&p.line)||''));
  if(m){ const sd=sideOf(m[1],g); if(sd){ side=sd; spread=m[2]; } }
  return S.nxLC[g.id]={side,spread,total:p&&p.total!=null&&p.total!==''?String(p.total):'',ou:p&&p.lean&&/under/i.test(p.lean)?'under':'over',odds:'-110'};
}
function nxLCResult(g,p){
  const lg=S.league, sd=LC_SD[lg]; if(!sd||!p) return '';
  const L=nxLCInit(g,p), be=lcBreak(L.odds), M=modelMargin(g,p), ln=lineTx(lg,g,p), mk=parseLine(ln,g);
  const nm=s=>esc(g[s].short||g[s].abbr||''), out=[];
  const row=(lab,x)=>`<div class="nt-r"><span>${lab}</span><b>${lcPct(x)}</b></div>${lcBar(x,be)}`;
  const sp=parseFloat(L.spread);
  if(!isNaN(sp)&&M!=null){ const mT=L.side==='home'?M:-M, kT=mk==null?null:(L.side==='home'?mk:-mk);
    const pm=normCdf((mT+sp)/sd.m), pk=kT==null?null:normCdf((kT+sp)/sd.m);
    out.push(`<div class="nt-blk"><h5>${nm(L.side)} ${sp>0?'+':''}${sp}</h5>${row('Model: covers',pm)}${be!=null?`<div class="nt-v">${lcVerdict(pm,be)}</div>`:''}${pk!=null?row(`At the market line (${esc(ln)})`,pk):''}</div>`); }
  const tt=parseFloat(L.total);
  if(!isNaN(tt)&&p.fTotal!=null){ const f=+p.fTotal, mt=p.total!=null&&p.total!==''?+p.total:null, dir=L.ou==='under'?'Under':'Over', fl=x=>x==null?null:(dir==='Over'?x:1-x);
    const po=normCdf((f-tt)/sd.t), pko=mt==null?null:normCdf((mt-tt)/sd.t);
    out.push(`<div class="nt-blk"><h5>${dir} ${tt} <span>model total ${f.toFixed(1)}</span></h5>${row(`Model: ${dir.toLowerCase()} hits`,fl(po))}${be!=null?`<div class="nt-v">${lcVerdict(fl(po),be)}</div>`:''}${pko!=null?row(`At the market total (${mt})`,fl(pko)):''}</div>`); }
  if(!out.length) return '<p class="nt-n">Type a spread or a total.</p>';
  return out.join('')+`<p class="nt-n">Bar marker = break-even at ${esc(L.odds)}. Assumes ±${sd.m} pts on the margin, ±${sd.t} on the total. In backtests this model went ${LC_ATS[lg]||'about 50%'} against the spread, so lean on the market number.</p>`;
}
function nxLCHTML(g,p){
  const L=nxLCInit(g,p), id=g.id, seg=(k,v,lab)=>`<button type="button" data-nxlcset="${id}|${k}|${v}" aria-pressed="${L[k]===v}">${lab}</button>`;
  return `<div class="nt-in"><div class="nt-f"><div class="nx-seg">${seg('side','away',esc(g.away.abbr||'Away'))}${seg('side','home',esc(g.home.abbr||'Home'))}</div><input type="number" step="0.5" inputmode="decimal" aria-label="Spread" placeholder="e.g. -3.5" value="${esc(L.spread)}" data-nxlc="${id}|spread"></div>
  <div class="nt-f"><div class="nx-seg">${seg('ou','over','Over')}${seg('ou','under','Under')}</div><input type="number" step="0.5" inputmode="decimal" aria-label="Total" placeholder="e.g. 47.5" value="${esc(L.total)}" data-nxlc="${id}|total"></div>
  <div class="nt-f"><label for="nxo${id}">Odds</label><input id="nxo${id}" type="text" inputmode="numeric" aria-label="Odds" value="${esc(L.odds)}" data-nxlc="${id}|odds"></div></div>
  <div id="nxlcr${id}">${nxLCResult(g,p)}</div>`;
}
function nxSimHTML(g,p){
  const lg=S.league; if(!LC_SD[lg]) return '';
  const adj=+S.nxSimAdj[g.id]||0, ln=lineTx(lg,g,p), G={lg,p:{...p,line:ln,away:g.away.short||p.away,home:g.home.short||p.home}};
  const R=gsRun(G,adj,1); if(!R) return '<p class="nt-n">This pick has no projected score, so it can’t be simulated.</p>';
  const pc=x=>(100*x/R.N).toFixed(1)+'%', q=f=>R.totals[Math.min(R.N-1,Math.floor(f*R.N))], top=[...R.scores.entries()].sort((a,b)=>b[1]-a[1]).slice(0,3);
  const A=esc(g.away.abbr||g.away.short), H=esc(g.home.abbr||g.home.short), unit=lg==='mlb'?'runs':'pts', mlb=lg==='mlb';
  return `<div class="nt-big"><div><span>${A} win</span><b>${pc(R.N-R.hw)}</b></div><div><span>${H} win</span><b>${pc(R.hw)}</b></div></div>
  ${gsHist(R,G)}
  <div class="nt-tbl">${R.mk!=null?`<div><span>${esc(ln)} covers</span><b>${pc(R.mk<0?R.N-R.cover-R.push:R.cover)}</b></div>`:''}${R.mt!=null?`<div><span>Over ${R.mt}</span><b>${pc(R.over)}</b></div>`:''}<div><span>Overtime${mlb?' (extras)':''}</span><b>${pc(R.ot)}</b></div><div><span>Middle 80% of totals</span><b>${q(0.1)}–${q(0.9)} ${unit}</b></div>${top.map(([k,n])=>{const [a,h]=k.split('-'); return `<div><span>${A} ${a} – ${H} ${h}</span><b>${pc(n)}</b></div>`;}).join('')}</div>
  <label class="nt-sl"><span>What-if: <b>${adj?`${adj>0?H:A} +${Math.abs(adj)} ${unit}`:'none'}</b></span><input type="range" min="${mlb?-3:-10}" max="${mlb?3:10}" step="${mlb?0.25:0.5}" value="${adj}" data-nxsim="${g.id}" aria-label="Shift the projected margin"></label>
  <p class="nt-n">${R.N.toLocaleString()} games from the model’s projection (${esc(R.M>=0?H:A)} by ${Math.abs(R.M).toFixed(1)}, total ${R.T.toFixed(1)}). Slide to add points to one side, e.g. a star ruled out. Injuries aren’t simulated.${g.state==='in'?' Uses the pregame projection, not the live score.':''}</p>`;
}
function nxToolsHTML(g,p){ if(NOODDS) return '';
  if(!p||!LC_SD[S.league]||g.state==='post') return '';
  const t=S.nxTool[g.id]||'', b=(k,lab)=>`<button type="button" data-nxtool="${g.id}|${k}" aria-pressed="${t===k}">${lab}</button>`;
  return `<div class="nt"><div class="nx-seg nt-tabs">${b('lc','Line check')}${b('sim','Simulate game')}</div>${t==='lc'?`<div class="nt-body">${nxLCHTML(g,p)}</div>`:t==='sim'?`<div class="nt-body">${nxSimHTML(g,p)}</div>`:''}</div>`;
}
document.addEventListener('click',e=>{
  const t=e.target.closest('[data-nxtool],[data-nxlcset]'); if(!t) return;
  if(t.dataset.nxtool){ const [id,k]=t.dataset.nxtool.split('|'); S.nxTool[id]=S.nxTool[id]===k?'':k; repaint(id); return; }
  const [id,k,v]=t.dataset.nxlcset.split('|'); const g=S.events.find(x=>x.id===id); if(!g) return; const L=nxLCInit(g,findPick(g)); L[k]=v;
  if(k==='side'){ const p=findPick(g), mk=parseLine(p&&p.line,g); if(mk!=null) L.spread=String(v==='home'?-mk:mk); }
  repaint(id);
});
document.addEventListener('input',e=>{
  const t=e.target;
  if(t.dataset&&t.dataset.nxlc){ const [id,k]=t.dataset.nxlc.split('|'); const g=S.events.find(x=>x.id===id); if(!g) return; const p=findPick(g);
    nxLCInit(g,p)[k]=t.value; const box=$('nxlcr'+id); if(box) box.innerHTML=nxLCResult(g,p); return; }
  if(t.dataset&&t.dataset.nxsim){ S.nxSimAdj[t.dataset.nxsim]=+t.value; clearTimeout(S.nxSimT); S.nxSimT=setTimeout(()=>repaint(t.dataset.nxsim),120); }
});
const cardClassic=card;
/* Dec 13 2026: List / Cards switch on sport pages (like the Streak Board). Remembered per device; first visit = List on phones, Cards on wider screens. */
// Dec 20 2026 (the owner: "Take off the list view."): Matchup is the only view. Games War Room has no ratings for still show as a compact row.
S.nxView='match'; store.set('nxview','match');
/* Dec 19 2026 (the owner: "I love the game cards, can you integrate them to the dashboard?"): Matchup view = the War Room card.
   Ratings come from one small file War Room publishes (data/cards.json, 4x a day): each team's power rank, colors, and points
   (goals) better than average in each area. Sports or teams that aren't in it fall back to the List row. Everyone starts on
   this view once; List and Cards are a tap away and remembered as before. */
const WR_URL='https://kfarris85.github.io/war-room/';
const WR={data:null,at:0,busy:false};
function wrLoad(){ if(WR.busy||Date.now()-WR.at<6e5) return; WR.busy=true;
  getJSON(WR_URL+'data/cards.json?t='+Math.floor(Date.now()/6e5)).then(d=>{ if(d&&d.lg){ WR.data=d; if(LEAGUES[S.league]) render(); } }).catch(()=>{}).then(()=>{ WR.at=Date.now(); WR.busy=false; }); }
function wrEdges(lg,g){ wrLoad(); const D=WR.data&&WR.data.lg[lg], A=D&&g.away&&D.t[g.away.id], H=D&&g.home&&D.t[g.home.id]; if(!A||!H) return null;
  const u=D.u.map(([ab,label],i)=>A[3][i]==null||H[3][i]==null?null:{ab,label,d:H[3][i]-A[3][i]}).filter(Boolean); if(!u.length) return null;
  return {u,D,A,H,tot:u.reduce((s,x)=>s+x.d,0),max:Math.max(...u.map(x=>Math.abs(x.d)))}; }
const wrHref=(lg,g)=>`#/war/${lg}/${g.id}`,   // Dec 22 2026: opens War Room inside the dashboard
 wrHas=(lg,g)=>!!(WR.data&&WR.data.lg[lg]&&g.away&&g.home&&WR.data.lg[lg].t[g.away.id]&&WR.data.lg[lg].t[g.home.id]);
/* Dec 22 2026 (the owner: "integrate the war room into this repo so that it feels like its part of the dashboard"; he picked
   "Embed the live War Room"). War Room stays its own site, built in another chat, and shows here in a frame on the same
   origin (kfarris85.github.io), so the other chat's updates appear right away. The dashboard header, menu, bottom bar
   and theme sit around it; its own title and theme button are hidden, it runs dark like the dashboard, the address
   bar keeps the game you're on (#/war/cbb/<id>), and its links back to the dashboard stay in this page.
   Update (same day): War Room added an embed=1 mode on its side (no title or theme button, theme from mgc_theme, "Back"), so the page-hacking workarounds here were removed. */
S.warSub=S.warSub||'';
function warFit(){ const f=$('wrframe'); if(!f||S.league!=='war') return; const nav=$('nxbb'), cs=nav&&getComputedStyle(nav), nh=cs&&cs.display!=='none'&&cs.position==='fixed'?nav.offsetHeight:0;
  f.style.height=Math.max(420,Math.floor(window.innerHeight-(f.getBoundingClientRect().top+window.scrollY)-nh))+'px'; }
window.addEventListener('resize',()=>{ if(S.league==='war') warFit(); });
function warSkin(){   // Dec 22 2026: War Room's embed=1 mode now hides its title and theme button and reads mgc_theme itself; this only wires links and the address bar
  const f=$('wrframe'); let d=null; try{ d=f&&f.contentDocument; }catch(e){} if(!d||!d.body||d.__mgc) return; d.__mgc=1;
  d.addEventListener('click',e=>{ const q=S.warFrom; if(q&&e.target.closest&&e.target.closest('[data-back]')&&String(S.warSub||'').startsWith(q.lg+'/'+q.id)){ e.preventDefault(); e.stopPropagation(); history.back(); return; }   // opened from a game bar: Back returns to that page
    const a=e.target.closest&&e.target.closest('a[href]'); if(!a) return; let u; try{ u=new URL(a.getAttribute('href'),d.baseURI); }catch(_){ return; }
    if(u.origin!==location.origin||!/^\/dashboard\/?/.test(u.pathname)) return; e.preventDefault();
    const ql=u.searchParams.get('lg'), qg=u.searchParams.get('g'); if(ql&&qg&&LEAGUES[ql]) openGame(ql,qg,u.searchParams.get('d')); else goHome(); },true);
  try{ const w=f.contentWindow; w.addEventListener('hashchange',()=>{ S.warSub=S.warLoaded=(w.location.hash||'').replace(/^#\/?/,''); if(S.league==='war'){ try{ history.replaceState(history.state,'',navRoute()); }catch(_){} } }); }catch(_){}
}
/* Jan 1 2027: the PC copy is a file, so it can't reach into War Room the way warSkin() does. The two pages trade messages: this one sends the tapped game with its
   weather and price; War Room sends Back, the details link and where it is. Only messages from the War Room frame itself count, and every value is checked. */
function warTell(){ const f=$('wrframe'); if(!f) return; let d=null; try{ d=f.contentDocument; }catch(e){} if(d) return;
  const q=S.warFrom; try{ f.contentWindow.postMessage({mgc:'hi',x:q&&String(S.warSub||'').startsWith(q.lg+'/'+q.id)?q.x:null},new URL(WR_URL).origin); }catch(e){} }
window.addEventListener('message',e=>{ const f=$('wrframe'), m=e.data; if(!f||e.source!==f.contentWindow||e.origin!==new URL(WR_URL).origin||!m||S.league!=='war') return;
  if(m.mgc==='back'){ if(S.warFrom) history.back(); }
  else if(m.mgc==='open'){ if(Object.hasOwn(LEAGUES,String(m.lg))&&/^\d+$/.test(m.g)) openGame(m.lg,m.g,/^\d{8}$/.test(m.d)?m.d:null); else goHome(); }
  else if(m.mgc==='at'&&/^(#\/?[\w\/.-]*)?$/.test(m.h)){ S.warSub=S.warLoaded=m.h.replace(/^#\/?/,''); try{ history.replaceState(history.state,'',navRoute()); }catch(_){} } });
function renderWar(){
  const el=$('hist'); if(!el) return;
  let f=$('wrframe'); const want=S.warSub||'';
  if(!f||!el.contains(f)){ S.warLoaded=want;
    el.innerHTML=`<div class="wr-wrap"><iframe id="wrframe" class="wr-frame" title="War Room" src="${WR_URL}?from=dash&amp;embed=1${want?'#/'+esc(want):''}" allow="fullscreen"></iframe></div>`;
    f=$('wrframe'); f.addEventListener('load',()=>{ warSkin(); warFit(); warTell(); }); }
  else if(want!==S.warLoaded){ S.warLoaded=want; f.contentWindow.location.replace(WR_URL+'?from=dash&embed=1#/'+want); warTell(); }
  else { warSkin(); warTell(); }
  requestAnimationFrame(warFit); setTimeout(warFit,350);
}
function goWar(sub){ setMenu(false); S.warSub=sub||''; if(S.league==='war'){ renderWar(); navSync(); return; }
  S.league='war'; store.set('league','war'); S.token++; clearTimeout(S.timer); S.events=[]; S.evTok=-1; S.open.clear(); render(); openView(); window.scrollTo(0,0); }
document.addEventListener('click',e=>{ const a=e.target.closest('a[href^="#/war"]'); if(!a) return; e.preventDefault(); e.stopPropagation(); S.warFrom=null; if(a.dataset.wg) warFrom(a.dataset.wg); goWar(a.getAttribute('href').replace(/^#\/war\/?/,'')); },true);
const wrAmt=(v,D)=>Math.abs(v).toFixed(D.edge==='points'?1:2);   // goals and MLB runs are small numbers
if(S.nxView==='match'&&LEAGUES[S.league]) setTimeout(wrLoad,0);
/* team colors that read on the dark cards and never look alike (same rules as War Room) */
const wrLin=c=>c<=.04045?c/12.92:((c+.055)/1.055)**2.4, wrGam=c=>c<=.0031308?12.92*c:1.055*c**(1/2.4)-.055;
function wrLab(h){ const [r,g,b]=[0,2,4].map(i=>wrLin(parseInt(h.substr(i,2),16)/255)), l=Math.cbrt(.4122214708*r+.5363325363*g+.0514459929*b), m=Math.cbrt(.2119034982*r+.6806995451*g+.1073969566*b), s=Math.cbrt(.0883024619*r+.2817188376*g+.6299787005*b);
  return [.2104542553*l+.793617785*m-.0040720468*s,1.9779984951*l-2.428592205*m+.4505937099*s,.0259040371*l+.7827717662*m-.808675766*s]; }
function wrHex([L,a,b]){ const l=(L+.3963377774*a+.2158037573*b)**3, m=(L-.1055613458*a-.0638541728*b)**3, s=(L-.0894841775*a-1.291485548*b)**3;
  return [4.0767416621*l-3.3077115913*m+.2309699292*s,-1.2684380046*l+2.6097574011*m-.3413193965*s,-.0041960863*l-.7034186147*m+1.707614701*s].map(v=>Math.round(255*Math.min(1,Math.max(0,wrGam(Math.max(0,v))))).toString(16).padStart(2,'0')).join(''); }
const wrCol={};
function wrColors(lg,g,E){ const key=lg+'|'+g.id; if(wrCol[key]) return wrCol[key];
  const ok=c=>/^[0-9a-f]{6}$/i.test(c||''), dist=(p,q)=>{ const x=wrLab(p), y=wrLab(q); return 100*Math.hypot(x[0]-y[0],x[1]-y[1],x[2]-y[2]); };
  const fit=c=>{ const x=wrLab(c); x[0]=Math.max(x[0],.64); return wrHex(x); };
  const cs=(t,m)=>{ const l=[t.color||m[1],t.alt||m[2]].filter(ok).filter(x=>wrLab(x)[0]<.96); return l.length?l:['7a8798']; };
  let best=null; cs(g.home,E.H).forEach((h,i)=>cs(g.away,E.A).forEach((a,j)=>{ const p=fit(a), q=fit(h), d=dist(p,q), s=Math.min(d,24)-(i*5+j*3); if(!best||s>best.s) best={s,d,a:p,h:q}; }));
  if(best.d<15){ const x=wrLab(best.a); x[0]=.88; x[1]*=.35; x[2]*=.35; best.a=wrHex(x); if(dist(best.a,best.h)<15){ const y=wrLab(best.h); y[0]=.64; best.h=wrHex(y); } }
  return wrCol[key]=`--wa:#${best.a};--wh:#${best.h}`; }
/* Jan 1 2027 (the owner: "the game center cards and war room are very similar looking"; he picked "Win bars" from three mockups): the closed card is one bar,
   split by each team's chance to win, with the percent before the game and the score after. A tap opens War Room's page for the game; sports and teams
   War Room doesn't cover open the card's own details. Spread, total, stakes, weather and price in full are on War Room's page. */
const wcWhite=h=>{ const l=[0,2,4].map(i=>wrLin(parseInt(h.substr(i,2),16)/255)); return 1.05/(.2126*l[0]+.7152*l[1]+.0722*l[2]+.05); };
const wcBd={};
function wcBand(lg,g){ const key=lg+'|'+g.id; if(wcBd[key]) return wcBd[key];
  const ok=c=>/^[0-9a-f]{6}$/i.test(c||''), dist=(p,q)=>{ const x=wrLab(p), y=wrLab(q); return 100*Math.hypot(x[0]-y[0],x[1]-y[1],x[2]-y[2]); };
  const fit=c=>{ const x=wrLab(c); x[0]=Math.max(.33,Math.min(x[0],.6)); let h=wrHex(x); while(wcWhite(h)<4.7){ x[0]-=.015; h=wrHex(x); } return h; };
  const cs=t=>{ const l=[t.color,t.alt].filter(ok).filter(x=>wrLab(x)[0]<.93); return l.length?l:['4b5563']; };
  let best=null; cs(g.home).forEach((h,i)=>cs(g.away).forEach((a,j)=>{ const p=fit(a), q=fit(h), d=dist(p,q), v=Math.min(d,18)-(i+j?6:0)-(d>=18?0:18-d); if(!best||v>best.v) best={v,d,a:p,h:q}; }));
  if(best.d<10) best.a=dist('3d4452',best.h)<10?'5a6373':'3d4452';
  return wcBd[key]=`--ba:#${best.a};--bh:#${best.h}`; }
const wcDec=lg=>!['nfl','cfb','nba','cbb'].includes(lg);
function wcPair(lg,a,h){ a=+a; h=+h; const f=d=>[a.toFixed(d),h.toFixed(d)]; if(wcDec(lg)) return f(1); const r=f(0); return r[0]===r[1]&&Math.abs(a-h)>=.1?f(1):r; }
function wcOU(p){ const n=v=>v==null||v===''||isNaN(+v)?null:+v, f=n(p&&p._ft0)!=null?n(p._ft0):n(p&&p.fTotal), t=n(p&&p.total); return f==null||t==null?null:{f,t,side:!p.lean?'':f>t?'Over':f<t?'Under':''}; }   // Jan 1 2027: a side only where the model publishes one
const wcAb=t=>esc(t.abbr||t.short||'');
/* the model's own side: split = it likes the other team and the pick follows Vegas */
function pkAlone(g,p){ const sd=sideOf(p.pick,g), n=v=>v==null||v===''||isNaN(+v)?null:+v; if(!sd) return null; const nm=k=>g[k].short||g[k].name||g[k].abbr;
  if(p.followed&&p.modelPick){ const m=sideOf(p.modelPick,g); return m?{split:m!==sd,n:nm(m),w:n(p.modelWin)}:null; }
  const v=n(p.vegas); return {split:false,vs:v!=null&&p.draw==null&&Math.round(v)<50?Math.round(100-v):null,n:nm(sd==='home'?'away':'home')}; }
/* Jan 2 2027: the line to show is the newest one the tracker has (every 15 minutes, and it stops moving at kickoff), not the one saved with the
   pick, which for college football can be hours older. The pick, its spread side and its grade keep the saved line. */
function lineTx(lg,g,p,when){ const r=linesFor(lg,g.id,g.away,g.home), day=r&&(when||g.date); if(!r||!r.s||day&&Math.abs(new Date(r.date)-new Date(day))>36*36e5) return p&&p.line||'';
  const h=r.s.map(x=>x[1]).filter(v=>v!=null).pop(); if(h==null) return p&&p.line||'';
  const sw=g.home&&teamIs(r.home,g.away)&&!teamIs(r.home,g.home)?-h:h; return !sw?'PK':sw<0?`${g.home.abbr||r.home} ${sw}`:`${g.away.abbr||r.away} ${-sw}`; }
function wcLine(lg,g,p){ const r=linesFor(lg,g.id,g.away,g.home), last=r&&r.s?r.s.map(x=>x[1]).filter(v=>v!=null).pop():null, pl=p?parseLine(p.line,g):null, q=pl==null?null:-pl, e=g.state==='pre'?homeSpreadFrom((g.odds||{}).details,g):null;
  const h=[e,last,q].find(v=>v!=null); return {h:h==null?null:h,o:r&&r.o?r.o[0]:null}; }
const wcSp=(g,h)=>!h?'Even':h<0?`${wcAb(g.home)} ${h}`:`${wcAb(g.away)} ${-h}`;
function nxRowCard(g){
  const lg=S.league, p=NOODDS?null:findPick(g), pre=g.state==='pre', live=g.state==='in', post=g.state==='post', n=v=>v==null||v===''||isNaN(+v)?null:+v;
  const as=parseFloat(g.away.score), hs=parseFloat(g.home.score), sc=!pre&&!isNaN(as)&&!isNaN(hs), sd=p&&p.pick?sideOf(p.pick,g):null, win=sd?n(p.win)!=null?n(p.win):n(p.pm):null, dr=sd&&pre?n(p.draw):null, nm=t=>esc(t.short||t.name||t.abbr||'');
  /* each side's share: the pick's % before the game, ESPN's live % while it's on, the pregame split again once it's over */
  let h=win==null?null:sd==='home'?win:100-win-(n(p.draw)||0), now=null;
  if(live&&!NOODDS&&lg!=='epl'&&lg!=='mls'){ const sm=S.sum[g.id], lp=((g.situation||{}).lastPlay||{}).probability; now=lp&&n(lp.homeWinPercentage)!=null?+lp.homeWinPercentage:sm&&sm.wp&&sm.wp.length?sm.wp[sm.wp.length-1]:null; if(now!=null&&now<=1) now*=100; if(now!=null) h=now; }
  const a=h==null?null:now!=null?100-h:sd==='away'?win:100-h-(n(p.draw)||0), lo=sc&&now==null?(as<hs?'away':hs<as?'home':''):a!=null&&Math.round(a)!==Math.round(h)?(a<h?'away':'home'):'';
  const seg=(t,k,v)=>`<span class="wb-s ${k[0]}${lo===k?' lo':''}" style="flex-grow:${v==null?50:Math.max(1,v).toFixed(1)}"><span class="wb-l">${t.logo?`<img src="${esc(t.logo)}" alt="" loading="lazy">`:''}</span><b>${t.rank&&t.rank<=25?`<i>${t.rank}</i>`:''}<span class="wb-ab">${wcAb(t)}</span><span class="wb-nm">${nm(t)}</span>${isFav(lg,t)?'<i class="wb-fv">★</i>':''}</b><em>${sc?esc(t.score):pre&&v!=null?Math.round(v)+'%':''}</em></span>`;
  /* one note: how the pick did, the live chance, the model's other side, or the spread and total */
  const sp=()=>{ const L=wcLine(lg,g,p), o=p?wcOU(p):null, star=p&&p.best; return [p&&p.spreadPick?(star?'<i class="wb-st">★</i> ':'Leans ')+esc(nxAbbrPick(star&&p.value&&p.value.side||p.spreadPick,g)):L.h!=null&&!NOODDS?'Line '+wcSp(g,L.h):'',o?`${o.side?o.side[0]+' ':''}${o.t}`:''].filter(Boolean).join(', '); };
  let nt=''; const al=sd?pkAlone(g,p):null, r=p&&!pre?grade(g,p):{};
  if(post) nt=sd&&r.su==='win'?`<span class="good">✓ Picked ${nm(g[sd])}</span>`:sd&&r.su==='loss'?`<span class="bad">✗ Picked ${nm(g[sd])}</span>`:'';
  else if(live&&now!=null){ const q=now>=50?'home':'away', w=Math.round(now>=50?now:100-now); nt=`${wcAb(g[q])} ${w}% now${win!=null?`, was ${Math.round(q===sd?win:100-win)}%`:''}`; }
  else if(pre&&al&&al.split) nt=`<span class="wb-al">Model alone: ${esc(al.n)}</span>`;
  else nt=sp()||(pre&&!NOODDS?'No model pick yet':'');
  const st=live?`<b class="lv">${esc(liveClock(g))}</b>`:post?`<b>${esc(g.detail||'Final')}</b>`:`<b>${esc(fmtKick(g.date).replace(/^[A-Za-z]{3}, \d+\/\d+, /,''))}</b>`, war=wrHas(lg,g);
  const say=`${g.away.short||g.away.name||g.away.abbr} at ${g.home.short||g.home.name||g.home.abbr}. ${war?'Open in War Room':'Show details'}`;
  if(pre&&p&&p.early&&nt) nt='<i class="wb-er">Early</i> '+nt;
  const body=`<span class="wb-h"><span class="wb-t">${st}${g.tv&&!post?` ${esc(g.tv)}`:''}</span><span class="wb-n">${nt}</span></span><span class="wb-b">${seg(g.away,'away',a)}${dr?`<span class="wb-s d" style="flex-grow:${dr}"><b>Draw</b><em>${Math.round(dr)}%</em></span>`:''}${seg(g.home,'home',h)}</span>${g.note?`<span class="wb-e">${esc(g.note)}</span>`:''}`;
  return `<article class="game nx-row wb s-${g.state}" data-id="${g.id}" style="${wcBand(lg,g)}">${war?`<a class="wb-a" href="${wrHref(lg,g)}" data-wg="${g.id}" title="${esc(say)}">${body}</a>`:`<button class="wb-a" type="button" data-more="${g.id}" aria-expanded="false" title="${esc(say)}">${body}</button>`}</article>`; }
card=function(g){ wrLoad(); return !S.open.has(g.id)?nxRowCard(g):cardClassic(g); };   // Dec 20 2026: an open game shows its details card

/* A tap on a bar: remember the day, week and filter for the way back, and hand War Room the weather and the Coinbase price, which only this site has */
/* Jan 1 2027 (the owner): a game tapped on Home opens in War Room too, live ones included. Sports War Room doesn't cover keep the details card or the Arena; the ticker still opens the Arena */
document.addEventListener('click',e=>{ if(S.league!=='home') return; const t=e.target.closest('.nxh [data-hgo],.nxh [data-arena]'); if(!t) return;
  const [lg,id]=(t.dataset.hgo||t.dataset.arena).split('|'), x=homeGames().concat((S.hm3.ln&&S.hm3.ln.ev)||[]).find(y=>y.lg===lg&&String(y.g.id)===id); if(!x||!wrHas(lg,x.g)) return;
  e.preventDefault(); e.stopPropagation(); S.warFrom=null; warFrom(id,lg,x.g); goWar(`${lg}/${id}`); },true);
function warFrom(id,L,G){ const lg=L||S.league, g=G||S.events.find(x=>x.id===id); if(!g) return; S.warFrom={lg,id,events:S.events,evTok:S.evTok,date:S.date,week:S.week,wkDay:S.wkDay,wkCur:S.wkCur,seasontype:S.seasontype,weekNum:S.weekNum,filter:S.filter};
  const x={lg,id,at:Date.now()}, w=S.wx[id], p=findPick(g,lg), kb=kalBuy(g,p,lg), ml=kb&&nxML(g,p);
  if((LEAGUES[lg]||{}).wx&&g.state!=='post') x.wx=g.indoor?'Indoors':w?[`${w.temp}°`,(/Storm|Ice|Snow|Rain/.exec(wxWet(w))||[w.sky||''])[0].toLowerCase(),`wind ${w.wind} mph${w.gust>w.wind+5?`, gusts ${w.gust}`:''}`].filter(Boolean).join(', '):'';
  if(kb&&ml) x.cb=`${ml.ab} ${kbC(kb.c)}${kb.e>0?`, edge +${kb.e.toFixed(1)}`:', no edge'}`;
  S.warFrom.x=x; try{ localStorage.setItem('mgc_wrx',JSON.stringify(x)); }catch(e){} }
function warBack(lg){ const f=S.warFrom; S.warFrom=null; if(!f||f.lg!==lg) return false; for(const k of ['events','date','week','wkDay','wkCur','seasontype','weekNum','filter']) S[k]=f[k]; S.evTok=S.token; return true; }

/* Dec 28 2026 (the owner: "it used to show how many games for the day and how many live"): the counts came from Home's scores, so the sheet had
   none until Home had been opened, and old ones after that. The sheet now loads the scores itself and keeps them current while it's open. */
function spCount(l){ const ev=S.home.ev[l]; if(!ev) return S.home.tr[l]&&!S.home.fl[l]?'Scores not loading':'Checking…';
  const t=ymd(new Date()), z=ev.filter(g=>g.state==='in'||ymd(g.date)===t), lv=z.filter(g=>g.state==='in').length; if(!z.length) return 'No games today';
  return `${lv?`<em class="nx-live">${lv} live</em> `:''}${z.length} today${l==='cbb'?`, ${z.filter(g=>cbKeep('cbb',g)).length} Top 25`:''}${z.every(g=>g.state==='post')?', all final':''}`; }
const spOpen=()=>{ const s=$('nxsheet'); return s&&!s.hidden&&s.classList.contains('on'); };
function spFill(){ if(!$('nxsheet')||$('nxsheet').hidden) return; document.querySelectorAll('#nxsheet [data-spn]').forEach(e=>{ const h=spCount(e.dataset.spn); if(e.__h!==h){ e.innerHTML=h; e.__h=h; } }); }
function spTick(){ const now=Date.now(); for(const l of NX_LG) if(HOME_LG.includes(l)&&inSeason(l)&&now-(S.home.tr[l]||0)>=Math.min(60000,homeEvery(l))) homeLg(l).then(spFill); }
setInterval(()=>{ if(spOpen()&&!document.hidden) spTick(); },3000);
/* Dec 13 2026: the sport button in the phone tab bar opens a sport picker (the league tabs across the top are gone) */
function nxSportSheet(open){
  let sh=$('nxsheet');
  S.spOn=!!open; if(open) ovPush(); else ovDrop(); if(!open){ if(sh){ sh.classList.remove('on'); setTimeout(()=>{ if(sh&&!sh.classList.contains('on')) sh.hidden=true; },200); } return; }
  if(!sh){ sh=document.createElement('div'); sh.id='nxsheet'; sh.className='nx-sheet'; document.body.appendChild(sh); }
  const row=(l,tag,name,sub)=>`<button type="button" class="nx-sp${S.league===l?' on':''}" data-l="${l}"><span class="nx-tag">${tag}</span><span class="m"><b>${esc(name)}</b><span${sub==null?` data-spn="${l}"`:''}>${sub==null?spCount(l):esc(sub)}</span></span></button>`;
  const lgs=NX_LG.map(l=>row(l,esc(HLG[l]||l.toUpperCase()),LEAGUES[l].label,inSeason(l)?null:'Off-season')).join('');
  sh.innerHTML=`<div class="nx-sh-bg" data-nxclose="1"></div><div class="nx-sh-pan" role="dialog" aria-modal="true" aria-label="Pick a sport"><div class="nx-sh-hd"><span class="grab" aria-hidden="true"></span><h2>Sports</h2><button type="button" class="nx-sh-x" data-nxclose="1" aria-label="Close">✕</button></div><div class="nx-sh-gr">${lgs}${row('ufc','UFC','UFC','Fight cards')}${row('pga','PGA','PGA Tour','Leaderboard')}</div></div>`;
  sh.hidden=false; requestAnimationFrame(()=>{ if(S.spOn) sh.classList.add('on'); }); spTick();
}
document.addEventListener('click',e=>{
  if(e.target.closest('[data-nxsport]')){ nxSportSheet(true); return; }
  if(e.target.closest('#nxsheet [data-nxclose]')||e.target.closest('#nxsheet [data-l]')) nxSportSheet(false);
});
document.addEventListener('keydown',e=>{ if(e.key==='Escape'&&$('nxsheet')&&!$('nxsheet').hidden) nxSportSheet(false); });
/* Multiview: add games right from the Multiview page */
function nxPickerHTML(){
  const xs=nxScope().filter(x=>x.g.state!=='post').sort((a,b)=>a.g.date-b.g.date);
  let h=`<div class="nx-pick" id="nxpick"><h3>Add games</h3><p style="margin:0;font-size:12.5px;color:var(--muted)">Tap to add or remove. You can also use + Multiview on Home, on any game card, or on a game’s details.</p>`;
  if(!S.home.t) return h+'<p style="color:var(--muted)">Loading today’s games…</p></div>';
  if(!xs.length) return h+'<p style="color:var(--muted)">No games left today. Open a sport and use + Multiview on a later game.</p></div>';
  for(const lg of NX_LG){ const z=xs.filter(x=>x.lg===lg); if(!z.length) continue;
    h+=`<div class="nx-pg">${esc(LEAGUES[lg].label)}</div>`+z.map(({g})=>{ const on=mvHas(lg,g.id); return `<button class="nx-pk" type="button" data-mv="${lg}|${g.id}|${ymd(g.date)}" aria-pressed="${on}"><span class="bx" aria-hidden="true">${on?'✓':''}</span><span>${esc(g.away.short||g.away.abbr)} at ${esc(g.home.short||g.home.abbr)}</span><span class="tm">${g.state==='in'?'Live':esc(nxDay(g.date)+nxTime(g.date))}</span></button>`; }).join(''); }
  return h+'</div>';
}
const renderMVClassic=renderMV;
renderMV=function(){
  renderMVClassic();
  const el=$('hist'), open=S.nxPick||!S.mv.length;
  el.insertAdjacentHTML('afterbegin',`<div class="nx-mvbar"><button class="nx-btn pri" type="button" data-nxpick="1" aria-expanded="${open}" aria-controls="nxpick">${open?'Done adding':'+ Add games'}</button></div>${open?nxPickerHTML():''}`);
  if(open&&!S.home.t&&!S.nxHomeReq){ S.nxHomeReq=true; loadHome().then(()=>{ S.nxHomeReq=false; if(S.league==='mv') renderMV(); }); }
};
/* search: games in every sport today + Streak Board props, not just this page */
function nxFind(q){
  if(!q||q.length<3) return '';
  if(!S.sbTop.data) loadStreakTop();
  const games=homeGames(true).filter(x=>x.lg!==S.league&&matchGame(x.g,q)).slice(0,6);
  const d=S.sbTop.data, props=d?Object.entries(d.games).flatMap(([k,rs])=>rs.map(r=>({k,r}))).filter(({r})=>(r.name+' '+r.team).toLowerCase().includes(q)).slice(0,6):[];
  let h='';
  if(games.length) h+=`<div class="nx-x"><h3>Games in other sports</h3>${games.map(({lg,g})=>`<button class="nx-xr" type="button" data-hgo="${lg}|${g.id}|${ymd(g.date)}"><b>${esc(HLG[lg])}</b> ${esc(g.away.short||g.away.abbr)} at ${esc(g.home.short||g.home.abbr)}<span class="s">${g.state==='in'?'Live':g.state==='post'?'Final':esc(nxDay(g.date)+nxTime(g.date))}</span></button>`).join('')}</div>`;
  if(props.length) h+=`<div class="nx-x"><h3>On the Streak Board</h3>${props.map(({r})=>`<a class="nx-xr" href="${SB_URL}?q=${encodeURIComponent(r.name)}#board"><b>${esc(r.name)}</b> ${r.side==='over'?'O':'U'} ${r.line} ${esc(r.mk)}<span class="s">${r.streak} straight ↗</span></a>`).join('')}</div>`;
  return h;
}

loadData().then(()=>{ render(); openView(); });
render();
})();

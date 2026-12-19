(function(){
'use strict';
const NX=document.documentElement.classList.contains('nx');   // Dec 13 2026: new design (soft launch)
const PROXY=location.hostname==='localhost'||location.hostname==='127.0.0.1';
/* Dec 16 2026 (Kyle): odds-off switch. When on, every line, Kalshi price, model pick, cover % and edge is hidden
   site-wide and the betting pages leave the menu. Stats, scores, win probability and the Fantasy tab stay. */
const NOODDS=(()=>{ try{ return localStorage.getItem('mgc_noodds')==='1'; }catch(e){ return false; } })();
const ODDS_PAGES=['stars','lines','gsim','props','parlay','hist','bets','slip'];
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
function goHome(){ setMenu(false); S.league='home'; S.token++; clearTimeout(S.timer); S.events=[]; S.open.clear(); render(); openView(); window.scrollTo(0,0); }
setInterval(()=>{ if(document.hidden) return; const t=typeof ageTxt==='function'?ageTxt():''; const st=S.last&&Date.now()-S.last>45000; document.querySelectorAll('[data-age]').forEach(e=>{ e.textContent=t; e.classList.toggle('stale',!!st); }); },1000); setInterval(()=>{ if(!document.hidden) checkBuild(); },300000);
document.addEventListener('visibilitychange',()=>{ if(!document.hidden){ checkBuild(); if(typeof LEAGUES!=='undefined'&&LEAGUES[S.league]&&S.events&&S.events.some(g=>g.state!=='post')&&Date.now()-(S.last||0)>8000) loadBoard(); } });
const API=PROXY?'/api/espn/':'https://site.api.espn.com/apis/site/v2/sports/';
const GEO=PROXY?'/api/geo?':'https://geocoding-api.open-meteo.com/v1/search?';
const WX=PROXY?'/api/wx?':'https://api.open-meteo.com/v1/forecast?';
const WEBAPI=PROXY?'/api/espnweb/':'https://site.web.api.espn.com/apis/';
const LG_BY_ID={'28':'nfl','23':'cfb','46':'nba','41':'cbb','10':'mlb'};
const ESPNV2=PROXY?'/api/espnv2/':'https://site.api.espn.com/apis/v2/sports/';
const LEAGUES={
  nfl:{label:'NFL',path:'football/nfl',web:'nfl',nav:'week',wx:true,stats:['totalYards','netPassingYards','rushingYards','firstDowns','thirdDownEff','turnovers','totalPenaltiesYards','possessionTime']},
  cfb:{label:'College FB',path:'football/college-football',web:'college-football',nav:'week',wx:true,params:{groups:'80',limit:'400'},stats:['totalYards','netPassingYards','rushingYards','firstDowns','thirdDownEff','turnovers','totalPenaltiesYards','possessionTime']},
  nba:{label:'NBA',path:'basketball/nba',web:'nba',nav:'day',wx:false,stats:['fieldGoalsMade-fieldGoalsAttempted','fieldGoalPct','threePointFieldGoalsMade-threePointFieldGoalsAttempted','threePointFieldGoalPct','totalRebounds','assists','turnovers','steals','blocks']},
  cbb:{label:'College BB',path:'basketball/mens-college-basketball',web:'mens-college-basketball',nav:'day',wx:false,params:{groups:'50',limit:'400'},stats:['fieldGoalsMade-fieldGoalsAttempted','fieldGoalPct','threePointFieldGoalsMade-threePointFieldGoalsAttempted','threePointFieldGoalPct','totalRebounds','assists','turnovers','steals','blocks']},
  mlb:{label:'MLB',path:'baseball/mlb',web:'mlb',nav:'day',wx:true,stats:['hits','runs','errors','homeRuns','strikeouts','walks']},
  // Dec 5 2026: scores-only tabs (no model yet). Everything comes straight from ESPN in the browser.
  nhl:{label:'NHL',path:'hockey/nhl',web:'nhl',nav:'day',wx:false,reg:3,stats:['shotsTotal','powerPlayGoals','powerPlayOpportunities','powerPlayPct','faceoffPercent','hits','blockedShots','takeaways','giveaways','penaltyMinutes']},
  epl:{label:'Premier League',path:'soccer/eng.1',web:'soccer',gp:'match',nav:'day',wx:false,reg:2,soccer:true,stats:['possessionPct','totalShots','shotsOnTarget','wonCorners','foulsCommitted','yellowCards','redCards','offsides','saves']},
  mls:{label:'MLS',path:'soccer/usa.1',web:'soccer',gp:'match',nav:'day',wx:false,reg:2,soccer:true,stats:['possessionPct','totalShots','shotsOnTarget','wonCorners','foulsCommitted','yellowCards','redCards','offsides','saves']}
};
const STATES={AL:'Alabama',AK:'Alaska',AZ:'Arizona',AR:'Arkansas',CA:'California',CO:'Colorado',CT:'Connecticut',DE:'Delaware',DC:'District of Columbia',FL:'Florida',GA:'Georgia',HI:'Hawaii',ID:'Idaho',IL:'Illinois',IN:'Indiana',IA:'Iowa',KS:'Kansas',KY:'Kentucky',LA:'Louisiana',ME:'Maine',MD:'Maryland',MA:'Massachusetts',MI:'Michigan',MN:'Minnesota',MS:'Mississippi',MO:'Missouri',MT:'Montana',NE:'Nebraska',NV:'Nevada',NH:'New Hampshire',NJ:'New Jersey',NM:'New Mexico',NY:'New York',NC:'North Carolina',ND:'North Dakota',OH:'Ohio',OK:'Oklahoma',OR:'Oregon',PA:'Pennsylvania',RI:'Rhode Island',SC:'South Carolina',SD:'South Dakota',TN:'Tennessee',TX:'Texas',UT:'Utah',VT:'Vermont',VA:'Virginia',WA:'Washington',WV:'West Virginia',WI:'Wisconsin',WY:'Wyoming'};
const WMO={0:'Clear',1:'Mostly clear',2:'Partly cloudy',3:'Overcast',45:'Fog',48:'Fog',51:'Drizzle',53:'Drizzle',55:'Drizzle',56:'Freezing drizzle',57:'Freezing drizzle',61:'Light rain',63:'Rain',65:'Heavy rain',66:'Freezing rain',67:'Freezing rain',71:'Light snow',73:'Snow',75:'Heavy snow',77:'Snow',80:'Showers',81:'Showers',82:'Heavy showers',85:'Snow showers',86:'Snow showers',95:'Thunderstorms',96:'Thunderstorms',99:'Thunderstorms'};

const store={get(k){try{return localStorage.getItem('mgc_'+k)}catch(e){return null}},set(k,v){try{localStorage.setItem('mgc_'+k,v)}catch(e){}}};
const S={league:(LEAGUES[store.get('league')]||['hist','stars','mv','slip','props','lines','odds','bracket','gsim','match','status','ufc','pga','bets','arena','fan'].includes(store.get('league')))?store.get('league'):'nfl',hLg:'all',hRows:null,hLive:0,hBusy:false,filter:'all',date:null,week:null,seasontype:null,events:[],open:new Set(),sum:{},wx:{},geo:{},err:null,last:null,timer:null,tick:null,next:0,token:0,weekNum:null,moneyline:null,props:{lg:null,id:null,name:'',img:'',q:'',stat:null,lines:{},top:[],find:null,ctx:null,ctxKey:null,busy:false,err:null}};
S.league='home'; // Dec 4 2026: the dashboard opens on Home …
/* Dec 14 2026 (Kyle): … unless the address says which page. Every page change writes #/<page> (Arena adds the game),
   so a refresh stays put, the browser / phone back gesture steps back through pages, and links can be bookmarked. */
const NAV_OK=l=>(!NOODDS||!ODDS_PAGES.includes(l))&&(!!LEAGUES[l]||['home','hist','stars','mv','slip','props','lines','odds','bracket','gsim','match','status','ufc','pga','bets','arena','parlay','fan'].includes(l));
function navParse(h){ const m=/^#\/([a-z0-9]+)(?:\/(.+))?$/.exec(h||''); return m?{lg:m[1],sub:m[2]?decodeURIComponent(m[2]):null}:null; }
if(NOODDS&&ODDS_PAGES.includes(S.league)) S.league='home';
{ const r=navParse(location.hash); if(r&&NAV_OK(r.lg)){ S.league=r.lg; if(r.lg==='arena'&&r.sub) store.set('arsel',r.sub); } }
// Deep link (Dec 12 2026): ?lg=nba&g=<ESPN id>[&d=YYYYMMDD] opens that sport with the game's card open (used by the Streak Board).
const DEEP=(()=>{ try{ const q=new URLSearchParams(location.search), lg=q.get('lg'), g=q.get('g'); return lg&&g&&LEAGUES[lg]?{lg,g,d:q.get('d')}:null; }catch(e){ return null; } })();
{ try{ const q=new URLSearchParams(location.search), lg=q.get('lg'); if(lg&&!q.get('g')&&['home','stars','hist','bets','parlay'].includes(lg)){ S.league=lg; history.replaceState(null,'',location.pathname); } }catch(e){} }
if(DEEP){ S.league=DEEP.lg; S.open.add(DEEP.g); S.pendingScroll=DEEP.g; if(DEEP.d&&LEAGUES[DEEP.lg].nav==='day'&&/^\d{8}$/.test(DEEP.d)) S.date=DEEP.d; try{ history.replaceState(null,'',location.pathname); }catch(e){} }
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pad=n=>String(n).padStart(2,'0');
const ymd=d=>d.getFullYear()+pad(d.getMonth()+1)+pad(d.getDate());
const parseYmd=s=>new Date(+s.slice(0,4),+s.slice(4,6)-1,+s.slice(6,8));
const fmtKick=d=>d.toLocaleString([], {weekday:'short',month:'numeric',day:'numeric',hour:'numeric',minute:'2-digit'});

/* Dec 18 2026 (weakness review #4): every ESPN scoreboard that loads is also kept on this device (Cache API, by URL).
   If ESPN fails (error, timeout, or a scoreboard with no events list), the last good copy is used and the page says so.
   ESPN feed shape changes are watched on GitHub (scripts/espn_watch.py) and alert the phone. */
const SB_CACHE='gc-sb-backup', isSB=u=>/espn\.com\/.*\/scoreboard/i.test(u);
async function sbSave(key,j){ try{ if(!('caches' in window)) return; const c=await caches.open(SB_CACHE);
  await c.put(key,new Response(JSON.stringify({t:Date.now(),j}),{headers:{'Content-Type':'application/json'}})); }catch(e){} }
async function sbLoad(key){ try{ if(!('caches' in window)) return null; const c=await caches.open(SB_CACHE), r=await c.match(key); if(!r) return null;
  const o=await r.json(); return o&&o.j&&Date.now()-o.t<36*36e5?o:null; }catch(e){ return null; } }
/* Dec 19 2026 (Kyle: "why is ESPN not responding"): ESPN was up. One missed request out of seven or so put the warning up, and
   nothing retried for up to 2 min. Now a miss is retried once on the spot; if that fails too, the saved copy is used, the page
   keeps trying on its own (8 s, 15 s, then every 30 s, plus right away when the phone wakes or its signal returns), and the
   message says what actually happened: offline, one sport's scores, or ESPN as a whole. Failures are tracked per feed, so one
   feed loading no longer hides that another is still on its saved copy. */
const SB={fail:new Map(),okAt:0,n:0,t:null};
const sbLabel=key=>{ const m=/\/sports\/([a-z]+\/[a-z0-9.-]+)\/scoreboard/i.exec(key), k=m&&Object.keys(LEAGUES).find(x=>LEAGUES[x].path===m[1]); return k?LEAGUES[k].label:m&&/pga/.test(m[1])?'PGA Tour':m&&/ufc/.test(m[1])?'UFC':''; };
async function getOnce(url,ms){ const ctl=new AbortController(); const t=setTimeout(()=>ctl.abort(),ms);
  // Never serve a cached copy: live scores must be fresh on every poll (phones cache aggressively)
  if(/espn/i.test(url)) url+=(url.includes('?')?'&':'?')+'_='+Date.now();
  try{ const r=await fetch(url,{signal:ctl.signal,cache:'no-store'}); if(!r.ok){ const e=new Error('HTTP '+r.status); e.http=r.status; throw e; } return await r.json(); }
  finally{ clearTimeout(t); } }
async function getJSON(url,ms=12000){
  if(!isSB(url)) return getOnce(url,ms);
  const load=async()=>{ const j=await getOnce(url,ms); if(!Array.isArray(j&&j.events)) throw new Error('ESPN scoreboard came back without games'); return j; };
  try{ let j; try{ j=await load(); }catch(e){ if(e.name==='AbortError'||(e.http&&e.http<500&&e.http!==429)) throw e; await new Promise(r=>setTimeout(r,1200)); j=await load(); }
    sbSave(url,j); SB.okAt=Date.now(); if(SB.fail.delete(url)&&!SB.fail.size) SB.n=0; sbBanner(); return j; }
  catch(err){ const o=await sbLoad(url); if(!o) throw err;
    if(!document.hidden){ SB.fail.set(url,{t:o.t,at:Date.now(),why:err.message}); sbBanner(); sbAgain(); }   // a page in the background loses its requests; that says nothing about ESPN
    o.j.savedAt=o.t; return o.j; }
}
function sbAgain(){ if(SB.t) return; SB.t=setTimeout(()=>{ SB.t=null; sbRetry(); },[8000,15000][SB.n++]||30000); }
function sbRetry(){ sbBanner(); if(document.hidden||!SB.fail.size) return; if(LEAGUES[S.league]){ if(S.busy) sbAgain(); else loadBoard(); } else if(S.league==='home') loadHome(true); }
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
    :Date.now()-SB.okAt<6e4&&list?`${list} scores didn’t load just now, so you’re seeing the copy from ${ago} ago. Trying again.`
    :`Couldn’t reach ESPN just now, usually a weak signal. These scores were saved ${ago} ago. Trying again.`;
  if(el.textContent!==tx) el.textContent=tx; }catch(e){} }

/* ---------- normalize ESPN ---------- */
// Dec 4 2026: ESPN squeezes some small-school names into vowel-less stubs ("Jarvis Chrstn").
// When that happens, use the school's full location name if it's short enough to fit the card.
function shortName(t){ const s=t.shortDisplayName||'', l=t.location||'';
  return s&&l&&l.length<=18&&s.split(/\s+/).some(w=>w.length>=4&&!/[aeiouy]/i.test(w))?l:s; }
function team(x){ if(!x) return {}; const t=x.team||{};
  return {ls:(x.linescores||[]).map(l=>l.value!=null?l.value:l.displayValue),color:t.color,alt:t.alternateColor,hits:x.hits,errors:x.errors,id:t.id,abbr:t.abbreviation,name:t.name,loc:t.location,short:shortName(t),full:t.displayName,logo:t.logo||(t.logos&&t.logos[0]&&t.logos[0].href),score:x.score,record:x.records&&x.records[0]&&x.records[0].summary,rank:x.curatedRank&&x.curatedRank.current,winner:x.winner}; }
function norm(ev){
  const c=(ev.competitions&&ev.competitions[0])||{}; const cs=c.competitors||[];
  const home=cs.find(x=>x.homeAway==='home')||cs[0], away=cs.find(x=>x.homeAway==='away')||cs[1];
  const st=(ev.status&&ev.status.type)||(c.status&&c.status.type)||{};
  return {id:String(ev.id),date:new Date(ev.date),state:st.state,detail:st.shortDetail||st.detail||'',home:team(home),away:team(away),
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
const WX_PER_MPH=-0.32, WX_KNOT=5;
function wxApply(g,p,lg){
  lg=lg||S.league;
  if(!p||(lg!=='nfl'&&lg!=='cfb')) return p;
  if(!('_ft0' in p)){ p._ft0=p.fTotal; p._lean0=p.lean; }
  const w=S.wx[g.id], raw=p._ft0;
  const adj=(w&&!g.indoor&&g.state!=='post'&&raw!=null&&raw!=='')?WX_PER_MPH*Math.max(0,Math.min(w.wind,30)-WX_KNOT):0;
  if(Math.abs(adj)>=.5){
    p.fTotal=Math.round((+raw+adj)*10)/10;
    if(p._lean0&&p.total!=null&&p.total!=='') p.lean=p.fTotal>+p.total?'Over':p.fTotal<+p.total?'Under':p._lean0;   // only re-lean if the model publishes a lean (CFB leans are off)
    p._wx={adj:Math.round(adj*10)/10,wind:w.wind,raw:+raw};
  } else { p.fTotal=raw; p.lean=p._lean0; p._wx=null; }
  return p;
}
const wxNote=p=>p&&p._wx?` <span class="muted">(weather: wind ${p._wx.wind} mph, formula ${p._wx.raw} → ${p.fTotal})</span>`:'';
function findPick(g,lg){ return NOODDS?null:wxApply(g,findPick0(g,lg),lg); }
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

/* ---------- MoneyLine real sportsbook data (data/moneyline.json, free-tier budget-capped) ---------- */
const ML_LG={nfl:'nfl',cfb:'ncaa_football',nba:'nba',cbb:'ncaa_basketball',mlb:'mlb'};
function mlRec(p){
  const ml=S.moneyline; if(!p||!ml||!ml.games) return null;
  return ml.games.find(m=>m.matched&&m.lg===S.league&&m.away===p.away&&m.home===p.home)||null;
}
function mlMarket(odds,type){
  // one representative price per market, preferring the book with the
  // freshest lastUpdate; mainPoint (when present) is the cross-book consensus line
  if(!odds||!odds.bookmakers||!odds.bookmakers.length) return null;
  let best=null;
  for(const bk of odds.bookmakers){
    const mk=(bk.markets||[]).find(x=>x.marketType===type); if(!mk) continue;
    if(!best||new Date(mk.lastUpdate||0)>new Date(best.mk.lastUpdate||0)) best={bk,mk};
  }
  return best;
}
function mlLineHTML(g,p){
  const rec=mlRec(p); if(!rec||!rec.odds) return '';
  const o=rec.odds; const away=o.awayTeamName||p.away, home=o.homeTeamName||p.home;
  const ml=mlMarket(o,'moneyline'), sp=mlMarket(o,'spread'), tot=mlMarket(o,'total');
  const outFor=(mkt,name)=>mkt&&mkt.mk.outcomes.find(x=>x.name===name);
  const bits=[];
  if(sp){ const mp=sp.mk.mainPoint; const aOut=outFor(sp,away); const favHome=mp!=null?mp<0===((aOut&&aOut.point||0)>0):null;
    bits.push(`<span class="chip">Spread ${mp!=null?(mp>0?'+':'')+mp+' '+esc(mp<0?home:away):esc(sp.bk.bookmakerName)}</span>`); }
  if(tot){ const mp=tot.mk.mainPoint; if(mp!=null) bits.push(`<span class="chip">O/U ${mp}</span>`); }
  if(ml){ const h=outFor(ml,home), a=outFor(ml,away);
    const fmt=x=>x==null?'':(x>0?'+':'')+x;
    if(h&&a) bits.push(`<span class="chip">ML ${esc(g.away.abbr||away)} ${fmt(a.price)} / ${esc(g.home.abbr||home)} ${fmt(h.price)}</span>`); }
  if(!bits.length) return '';
  const books=new Set(o.bookmakers.map(b=>b.bookmakerName)).size;
  return `<div><h4>Live sportsbook line <span class="muted" style="text-transform:none;letter-spacing:0;font-weight:500">· ${books} book${books===1?'':'s'}</span></h4><div class="chips">${bits.join('')}</div></div>`;
}
function mlBadge(p){ return mlRec(p)&&mlRec(p).odds?'<span class="mv good" title="Real sportsbook line available in details">📡 Live line</span>':''; }
/* ---------- data loads ---------- */
// NBA late update (Dec 12 2026): the 5:47 PM CT re-price with the newest injury news. Display only; 3 PM picks stay graded.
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
  return `<div class="late-upd${flip?' flip':''}"><b>Update ${esc(t)}:</b> ${esc(L.winner)} ${Math.round(L.win)}% <span class="muted">(3 PM: ${esc(L.was.winner)} ${Math.round(L.was.win)}%)${why?' · '+esc(why):''} · display only, the 3 PM pick is graded</span></div>`;
}
async function loadBoard(){
  loadKalshi();   // refreshes at most every 3 min
  loadNbaLate();
  if(!LEAGUES[S.league]) return;
  const tok=++S.token; const L=LEAGUES[S.league]; const q=new URLSearchParams(L.params||{});
  if(L.nav==='day'){ if(!S.date) S.date=ymd(new Date()); q.set('dates',S.date); }
  else if(S.week){ q.set('week',S.week); if(S.seasontype) q.set('seasontype',S.seasontype); }
  S.busy=true; $('upd').textContent='Updating…'; $('upd').classList.add('busy');
  try{
    const d=await getJSON(API+L.path+'/scoreboard?'+q).finally(()=>{ S.busy=false; });
    if(tok!==S.token) return;
    S.events=(d.events||[]).map(norm).sort((a,b)=>a.date-b.date);
    S.events.forEach(liveFix);
    S.weekNum=d.week&&d.week.number!=null?d.week.number:S.weekNum;
    if(!S.seasontype&&d.season) S.seasontype=d.season.type;
    if(S.week==null) S.wkCur=wkKey();
    if(S.pendingScroll) wkShow(S.pendingScroll);
    S.err=null; S.last=new Date(d.savedAt||Date.now());   // a saved copy keeps its own age, so the header doesn't say "just now"
    snapTake(); loadRest(tok);
  }catch(e){ if(tok!==S.token) return; S.err='Can’t reach ESPN right now ('+(e.name==='AbortError'?'timed out':e.message)+'). '+(PROXY?'Check your internet connection. Retrying automatically.':'Close this tab and open the dashboard with "Start Dashboard.bat" in the same folder.'); }
  render(); schedule(); enrich(tok);
  // arrived from Home: scroll to the game that was tapped (its card opens expanded)
  if(S.pendingScroll&&tok===S.token){ const el=document.querySelector('[data-id="'+S.pendingScroll+'"]'); if(el){ el.scrollIntoView({block:'start'}); S.pendingScroll=null; } }
}
function schedule(){
  clearTimeout(S.timer); const now=Date.now(); const live=S.events.some(g=>g.state==='in');
  // a game at (or past) its start time that ESPN still shows as "pre" is about to go live: check often
  const starting=S.events.some(g=>g.state==='pre'&&g.date-now<90000&&now-g.date<3*36e5);
  const nextStart=Math.min(...S.events.filter(g=>g.state==='pre'&&g.date>now).map(g=>g.date-now),Infinity);
  const ms=S.err?30000:(live||starting)?12000:Math.max(20000,Math.min(120000,nextStart+5000)); S.next=now+ms;
  S.timer=setTimeout(loadBoard,ms);
}
function sumTTL(g){return g.state==='in'?12000:g.state==='pre'?600000:1800000}
async function loadSummary(g){
  const c=S.sum[g.id]; if(c&&Date.now()-c.t<sumTTL(g)) return false;
  try{ const d=await getJSON(API+LEAGUES[S.league].path+'/summary?event='+g.id,15000); S.sum[g.id]=await parseSum(d,S.league); return true; }catch(e){ return false; }
}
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
  } else if(lg==='mlb'){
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
  { const hc=d.header&&d.header.competitions&&d.header.competitions[0];
    if(hc){ const st=(hc.status||{}); o.hdr={state:st.type&&st.type.state,detail:(st.type&&(st.type.shortDetail||st.type.detail))||'',period:+st.period||0,clock:st.displayClock||'',
      sc:Object.fromEntries((hc.competitors||[]).map(c=>[String(c.id||(c.team&&c.team.id)),{score:c.score,ls:(c.linescores||[]).map(l=>l.value!=null?l.value:l.displayValue)}]))}; } }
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
async function geo(city,st){
  const k=city+'|'+st; if(k in S.geo) return S.geo[k];
  try{ const d=await getJSON(GEO+'count=10&language=en&format=json&countryCode=US&name='+encodeURIComponent(city));
    const full=STATES[st]||st; const rs=d.results||[]; const r=rs.find(x=>x.admin1===full)||rs[0];
    S.geo[k]=r?{lat:r.latitude,lon:r.longitude}:null; }catch(e){ S.geo[k]=null; }
  return S.geo[k];
}
async function loadWx(g){
  if(!LEAGUES[S.league].wx||g.indoor||g.state==='post') return false;
  const a=g.venue&&g.venue.address; if(!a||!a.city) return false;
  const when=g.state==='in'?new Date():g.date; if(when-Date.now()>15*864e5) return false;
  const hour=new Date(Math.round(when/36e5)*36e5).toISOString().slice(0,13)+':00';
  const key=g.id+'|'+hour; if(S.wx[g.id]&&S.wx[g.id].key===key) return false;
  const p=await geo(a.city,a.state); if(!p) return false;
  try{ const day=hour.slice(0,10);
    const d=await getJSON(`${WX}latitude=${p.lat}&longitude=${p.lon}&hourly=temperature_2m,precipitation_probability,wind_speed_10m,wind_gusts_10m,weather_code&temperature_unit=fahrenheit&wind_speed_unit=mph&timezone=GMT&start_date=${day}&end_date=${day}`);
    const i=(d.hourly&&d.hourly.time||[]).indexOf(hour); if(i<0) return false;
    const h=d.hourly; S.wx[g.id]={key,temp:Math.round(h.temperature_2m[i]),rain:h.precipitation_probability[i],wind:Math.round(h.wind_speed_10m[i]),gust:Math.round(h.wind_gusts_10m[i]),sky:WMO[h.weather_code[i]]||'',code:h.weather_code[i]};
    return true; }catch(e){ return false; }
}
async function enrich(tok){
  const evs=S.events; const small=evs.length<=16;
  const jobs=[];
  for(const g of evs){
    const big=evs.length>40, key=!big||S.open.has(g.id)||(g.away.rank>0&&g.away.rank<=25)||(g.home.rank>0&&g.home.rank<=25)||!!findPick(g)||(S.filter!=='all'&&visible(g));
    if((g.state==='in'&&key)||S.open.has(g.id)||small||missCand(g)) jobs.push(()=>loadSummary(g).then(ch=>ch&&tok===S.token&&repaint(g.id)));
    if(evs.length<=40||S.open.has(g.id)) jobs.push(()=>loadWx(g).then(ch=>{ if(ch&&tok===S.token){ repaint(g.id); renderAlerts(); } }));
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
/* Dec 19 2026 (Kyle: "todays games on the page and the other games by using the week selector"): week sports (NFL, college football)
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
  switch(S.filter){case 'live':return g.state==='in';case 'top':return (g.away.rank>0&&g.away.rank<=25)||(g.home.rank>0&&g.home.rank<=25);case 'best':return !!(p&&p.best);case 'bp':return !!(p&&p.bestOld);case 'fav':return isFav(S.league,g.away)||isFav(S.league,g.home);case 'dis':return !!(p&&p.agrees===false);case 'picked':return !!p;default:return true;} }
/* Dec 14 2026: page history (see NAV_OK above) */
function navScr(){ if(!S.navScroll){ try{ S.navScroll=JSON.parse(sessionStorage.getItem('mgc_navscroll')||'{}'); }catch(e){ S.navScroll={}; } } return S.navScroll; }
function navRoute(){ return '#/'+S.league+(S.league==='arena'&&S.ar&&S.ar.sel?'/'+encodeURIComponent(S.ar.sel):''); }
function navBackBtn(){ const b=$('navback'); if(!b) return; const d=(history.state&&history.state.d)||0; b.hidden=!d; document.documentElement.classList.toggle('navb',!!d); }
function navSync(){
  if(S.navLock||S.league==='team') return; const r=navRoute(), st=history.state||{};
  if(location.hash===r){ if(!st.r){ try{ history.replaceState({r,d:0},'',r); }catch(e){} } navBackBtn(); return; }
  const same=st.r&&st.r.split('/')[1]===r.split('/')[1];
  try{ if(!S.navInit||same) history.replaceState({r,d:st.d||0},'',r);
    else { navScr()[location.hash]=window.scrollY; try{ sessionStorage.setItem('mgc_navscroll',JSON.stringify(S.navScroll)); }catch(e){} history.pushState({r,d:(st.d||0)+1},'',r); window.scrollTo(0,0); requestAnimationFrame(()=>window.scrollTo(0,0)); } }catch(e){}   // Dec 15 2026 (Kyle): a new page opens at its top
  S.navInit=true; navBackBtn();
}
window.addEventListener('popstate',()=>{
  const r=navParse(location.hash); if(!r||!NAV_OK(r.lg)) return;
  S.navLock=true; setMenu(false);
  if(r.lg==='arena'&&r.sub&&S.ar){ S.ar.sel=r.sub; store.set('arsel',r.sub); }
  if(r.lg!==S.league){ S.league=r.lg; store.set('league',S.league); S.token++; clearTimeout(S.timer); S.events=[]; S.date=null; S.week=null; S.wkDay=null; S.seasontype=null; S.weekNum=null; S.open.clear(); render(); openView(); }
  else if(r.lg==='arena'){ renderArena(); loadArena(true); }
  S.navLock=false; navBackBtn();
  const y=navScr()[location.hash]||0; window.scrollTo(0,0); if(y) [80,400,900,1600].forEach(t=>setTimeout(()=>{ if(Math.abs(window.scrollY-y)>40&&document.documentElement.scrollHeight>y) window.scrollTo(0,y); },t));   // content may still be loading
});
document.addEventListener('click',e=>{ if(e.target.closest('#navback')){ e.preventDefault(); history.back(); } });
function render(){
  navSync();
  { const fc=document.querySelector('[data-f="fav"]'); if(fc) fc.hidden=!Object.keys(S.fav||{}).length; if(S.league==='cfb'||S.league==='home'||S.league==='stars') loadBowl(); }
  const _tb=$('tabs');
  $('tabs').innerHTML=menuHTML();
  if(NX){ nxChrome(); nxViewToggle(); }
  setCurLbl();
  const isH=S.league==='home'||S.league==='parlay'||S.league==='ufc'||S.league==='pga'||S.league==='hist'||S.league==='stars'||S.league==='mv'||S.league==='slip'||S.league==='props'||S.league==='lines'||S.league==='odds'||S.league==='bracket'||S.league==='gsim'||S.league==='match'||S.league==='team'||S.league==='status'||S.league==='bets'||S.league==='arena'||S.league==='fan';
  ['row2','navbox','summary','note','err','games','alerts'].forEach(id=>{$(id).hidden=isH}); $('hist').hidden=!isH; renderTicker(); syncBarH(); // header height changes between Home and a sport
  wkBar();
  if(isH){ if(S.league==='home') renderHome(); else if(S.league==='parlay') renderParlay(); else if(S.league==='ufc') renderUFC(); else if(S.league==='pga') renderPGA(); else if(S.league==='stars') renderStars(); else if(S.league==='mv') renderMV(); else if(S.league==='slip') renderSlip(); else if(S.league==='props') renderProps(); else if(S.league==='lines') renderLines(); else if(S.league==='gsim') renderGsim(); else if(S.league==='match') renderMatch(); else if(S.league==='team') renderTeam(); else if(S.league==='status') renderStatus(); else if(S.league==='odds') renderOdds(); else if(S.league==='bracket') renderBracket(); else if(S.league==='bets') renderBets(); else if(S.league==='arena') renderArena(); else if(S.league==='fan') renderFan(); else renderHistory(); return; }
  const L=LEAGUES[S.league];
  $('navlbl').title=''; $('navlbl').textContent=L.nav==='day'?parseYmd(S.date||ymd(new Date())).toLocaleDateString([], {weekday:'short',month:'short',day:'numeric'}):(S.weekNum!=null?'Week '+S.weekNum:'This week');
  document.querySelectorAll('.fchip').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.f===S.filter)));
  $('err').innerHTML=S.err?`<div class="err">${esc(S.err)}</div>`:'';
  // summary
  const evs=S.events; const live=evs.filter(g=>g.state==='in').length; const rec={su:[0,0],ats:[0,0],tot:[0,0]}; let picked=0,best=0,bestW=0,bestDone=0;
  for(const g of evs){const p=findPick(g); if(!p) continue; picked++; if(p.best) best++;
    if(g.state==='post'){const r=grade(g,p); for(const k of ['su','ats','tot']){ if(r[k]==='win') rec[k][0]++; else if(r[k]==='loss') rec[k][1]++; }
      if(p.best&&(r.ats==='win'||r.ats==='loss')){bestDone++; if(r.ats==='win') bestW++;}}}
  $('summary').innerHTML=stripHTML([[evs.length,(evs.length===1?'game':'games')+(L.nav==='week'?(wkLong()?' this bowl season':wkNow()?' this week':' that week'):'')],[live||null,'live','live'],[picked||null,'model picks'],[evs.filter(g=>{ const p=findPick(g); return p&&p.bestOld&&g.state!=='post'; }).length||null,'✓ best picks','good'],[evs.filter(g=>g.state!=='post'&&topPlay(findPick(g))).length||null,'top plays','good'],[evs.filter(g=>g.state!=='post'&&valuePlay(findPick(g),S.league)).length||null,'best payouts','pur'],[best||null,'\u2605 value','star'],
    [recTxt(rec.su),'straight up',recCls(rec.su)],[recTxt(rec.ats),'ATS',recCls(rec.ats)],[recTxt(rec.tot),'totals',recCls(rec.tot)],[bestDone?`${bestW}\u2013${bestDone-bestW}`:null,'\u2605 ATS',bestDone?(bestW*2>bestDone?'good':bestW*2<bestDone?'bad':''):'']]);
  const P=picksBlock();
  // Dec 4 2026: ESPN and the picks sheet can number weeks differently (CFB: ESPN Week 14 = sheet "Week 15").
  // When this week's games carry picks from a sheet with another number, show both so they line up.
  if(L.nav==='week'&&S.weekNum!=null&&picked&&P){ const wm=/Week\s*(\d+)/i.exec(P.sheet||''); if(wm&&+wm[1]!==S.weekNum){ $('navlbl').innerHTML=`Week ${S.weekNum}<small style="display:block;font-size:10px;font-weight:500;letter-spacing:0;opacity:.7">sheet: Week ${wm[1]}</small>`; $('navlbl').title=`ESPN calls this Week ${S.weekNum}; the model sheet calls it Week ${wm[1]}`; } }
  $('note').innerHTML=NOODDS?'<span>ESPN · Open-Meteo</span>':P&&P.games&&P.games.length?`<span><a href="${esc(P.url)}" target="_blank" rel="noopener">${esc(P.sheet)}</a> · ESPN · Open-Meteo</span>`:`<span>No model picks loaded for ${esc(L.label)} · ESPN · Open-Meteo</span>`;
  // live first, then green top plays, purple best payouts, other ★ picks, the rest, finals last; kickoff order within each
  // Dec 2 2026: Kyle wants tip-time order. Live first, then upcoming by start time, finals last; green/purple boxes still mark the standouts.
  const grp=g=>g.state==='in'?0:g.state==='post'?2:1;
  // Dec 17 2026 (Kyle): My teams no longer pinned to the top (the My teams filter stays). List view groups games by day:
  // days in order, and within a day live first, then upcoming by start time, finals last.
  const listV=NX&&S.nxView!=='cards', dk=g=>ymd(g.date);
  const day=wkSel(), shown=evs.filter(g=>(day==='all'||gDay(g)===day)&&visible(g)).sort((a,b)=>(listV&&dk(a)!==dk(b)?a.date-b.date:0)||grp(a)-grp(b)||a.date-b.date);
  renderAlerts();
  // Dec 4 2026: patch the board instead of rebuilding it, so a refresh only touches cards that changed
  // (taps mid-refresh no longer land on a card that's being thrown away).
  patchGames([['moved',movedHTML()],['pnote',pendingNote(evs)],['lvstrip',lvStrip(evs)],['ssnote',ssNote(evs)],['cfpstrip',cfpStrip()]].concat(shown.length?(listV?nxDayParts(shown):shown.map(g=>['g'+g.id,card(g)])):[['empty',`<div class="empty">${evs.length?'No games match this filter.':S.err?'Waiting for ESPN…':`No ${esc(L.label)} games on this ${L.nav==='day'?'date':'week'}. Use the arrows to look ahead or back.`}</div>`]]));
}
// Dec 4 2026: when today's games have no model picks yet, say when they usually land instead of looking broken.
const PICK_ETA={nba:{t:16.5,txt:'after the 3:07 PM model run — usually on the board by about 4:15–4:45 PM'},
  cbb:{t:11,txt:'around 9:30–10:30 AM'},nhl:{t:15,txt:'around 2–3 PM'},mlb:{t:11.5,txt:'late morning'},
  nfl:{t:null,txt:'Wednesday morning, with a Saturday update'},cfb:{t:null,txt:'Thursday morning'}};
function pendingNote(evs){
  if(NOODDS) return '';
  const e=PICK_ETA[S.league]; if(!e) return '';
  const up=evs.filter(g=>g.state==='pre'); if(!up.length||evs.some(g=>findPick(g))) return '';
  if(S.dataFail&&S.dataFail.has('data/picks.json')) return `<div class="pnote late"><b>Couldn’t load model picks</b><span>The picks file didn’t download (connection or site problem), so this isn’t the model running late. Retrying every 30 seconds; scores, lines and weather below are still live.</span></div>`;
  if(LEAGUES[S.league]&&LEAGUES[S.league].nav==='day'&&S.date&&S.date!==ymd(new Date())) return '';
  const ct=new Date(new Date().toLocaleString('en-US',{timeZone:'America/Chicago'})); const h=ct.getHours()+ct.getMinutes()/60;
  const late=e.t!=null&&h>e.t+1.25;
  return `<div class="pnote${late?' late':''}"><b>${late?'Model picks are running late':'Model picks aren’t in yet'}</b><span>${late?'They normally post '+esc(e.txt)+'. Check <i>System status</i> in the menu, or ask Claude to run the model.':'They post '+esc(e.txt)+'. Scores, lines and weather below are live now.'}</span></div>`;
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
const amDec=a=>a>0?1+a/100:1+100/(-a);
const toAm=p=>p>=.5?Math.round(-100*p/(1-p)):Math.round(100*(1-p)/p);
const fmtAm=a=>a==null||isNaN(a)?'—':(a>0?'+':'')+a;
const sgnN=n=>n==null||isNaN(n)?'':Math.abs(n)<0.05?'PK':(n>0?'+':'')+(+n);
const halfUp=x=>Math.ceil(x*2-1e-9)/2, halfDn=x=>Math.floor(x*2+1e-9)/2;
const usd=v=>{ v=+v||0; const a=Math.abs(v); return (v<0?'−':'')+'$'+(a>=1000||Math.abs(a-Math.round(a))<0.005?Math.round(a).toLocaleString():a.toFixed(2)); };
function oddsIn(txt){   // "-110", "+150", "62c", "62¢", "1.91" (decimal) -> American
  const s=String(txt==null?'':txt).trim().toLowerCase(); if(!s) return null;
  const m=/^(\d{1,2}(?:\.\d+)?)\s*(c|¢|cents?)$/.exec(s); if(m){ const p=+m[1]/100; return p>0&&p<1?toAm(p):null; }
  const v=parseFloat(s.replace(/[^0-9+\-.]/g,'')); if(isNaN(v)) return null;
  if(Math.abs(v)>=100) return Math.round(v);
  if(v>1&&v<30) return v>=2?Math.round((v-1)*100):Math.round(-100/(v-1));
  return null;
}
const sideNum=txt=>{ const m=/^(.*\S)\s+([+-]?\d+(?:\.\d+)?)$/.exec(String(txt||'').trim()); return m?{team:m[1],n:parseFloat(m[2])}:null; };
const bankroll=()=>{ const v=+store.get('bankroll'); return v>0?v:null; };

/* ---- 2. good-down-to prices ---- */
function valueLimit(p){   // ★ value pick: the worst number where the model is still the rule's gap off the line
  const v=p&&p.value, s=v&&sideNum(v.side); if(!s||v.gap==null) return null;
  return {team:s.team,n:s.n,worst:halfUp(s.n-(+v.gap-(v.min!=null?+v.min:5)))};
}
function leanLimit(p,lg){ // college total lean (pace model 6+ off the total)
  if(lg!=='cbb'||!p||p.fTotal==null||p.total==null) return null; const f=+p.fTotal, t=+p.total;
  if(isNaN(f)||isNaN(t)||Math.abs(f-t)<6) return null;
  return f>t?{over:true,t,worst:halfDn(f-6)}:{over:false,t,worst:halfUp(f+6)};
}
// straight-up chance for the pick: the card's win % is already the market's no-vig % nudged by only as much
// model as has earned it (model_eval w_use), so it's the honest number to price against
const estP=p=>p&&p.win!=null&&!isNaN(+p.win)?Math.min(.995,Math.max(.005,+p.win/100)):null;
function ruleEst(lg){   // the ★ rule's ATS hit rate, shrunk toward break-even (100 games of 52.4%)
  const R=S.evalJson&&S.evalJson.rules&&S.evalJson.rules[lg];
  const src=R&&R.live&&(R.live.w+R.live.l)>=20?R.live:R&&R.ats; const w=src?+src.w||0:0, l=src?+src.l||0:0;
  return {p:(w+.5238*100)/(w+l+100),status:R?R.status:'testing'};
}
/* ---- 3. stake sizer: quarter Kelly, capped at 2% (proven rules) or 0.5% (testing) ---- */
const KELLY=.25, CAP={proven:.02,testing:.005}, LEAN_PCT=.0025;
function stakeFor(q,am,status){
  if(q==null||am==null||isNaN(am)) return null; const b=amDec(am)-1, f=(b*q-(1-q))/b, bk=bankroll();
  if(!(f>0)) return {pct:0,amt:0,txt:'no edge at this price'};
  const pct=Math.min(f*KELLY,status==='proven'?CAP.proven:CAP.testing), amt=bk?Math.max(1,Math.round(bk*pct)):null;
  return {pct,amt,txt:(amt!=null?'$'+amt:(pct*100).toFixed(2)+'% of bankroll')+(status==='proven'?'':' (testing size)')};
}
const leanStake=()=>{ const bk=bankroll(); return {pct:LEAN_PCT,amt:bk?Math.max(1,Math.round(bk*LEAN_PCT)):null,txt:(bk?'$'+Math.max(1,Math.round(bk*LEAN_PCT)):'0.25% of bankroll')+' (testing size)'}; };
function curSideLine(g,team){ const h=homeSpreadFrom((g.odds||{}).details,g), s=sideOf(team,g); return h==null||!s?null:s==='home'?h:-h; }
function mlOf(g,s){ const o=g.odds||{}, t=o[s+'TeamOdds']; let v=t&&t.moneyLine!=null?+t.moneyLine:null;
  if(v==null&&o.moneyline&&o.moneyline[s]){ const c=o.moneyline[s].close||o.moneyline[s].open; v=c?parseFloat(c.odds):null; } return v==null||isNaN(v)?null:v; }
function priceRows(g,p,lg){   // extra rows for the model block
  const rows=[]; if(!p||g.state==='post') return rows;
  const vl=p.best&&valueLimit(p);
  if(vl){ const cur=curSideLine(g,vl.team), ok=cur==null?null:cur>=vl.worst-1e-9, r=ruleEst(lg), sk=stakeFor(r.p,-110,r.status);
    rows.push(['Good to',`<b>${esc(vl.team)} ${sgnN(vl.worst)}</b> or better${cur!=null?` <span class="${ok?'good':'bad'}">· now ${sgnN(cur)} ${ok?'✓':'✗ past it'}</span>`:''}${sk?` <span class="muted">· stake ${esc(sk.txt)}</span>`:''}`,'']); }
  const ll=leanLimit(p,lg);
  if(ll){ const cur=(g.odds||{}).overUnder!=null?+g.odds.overUnder:null, ok=cur==null?null:ll.over?cur<=ll.worst:cur>=ll.worst, sk=leanStake();
    rows.push(['Total',`<b>${ll.over?'Over':'Under'}</b> good to <b>${ll.worst}</b>${cur!=null?` <span class="${ok?'good':'bad'}">· now ${cur} ${ok?'✓':'✗'}</span>`:''} <span class="muted">· stake ${esc(sk.txt)}</span>`,'']); }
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
function favHome(all){
  if(!Object.keys(S.fav).length) return '';
  const X=all.filter(x=>isFav(x.lg,x.g.away)||isFav(x.lg,x.g.home)).sort((a,b)=>(a.g.state==='post')-(b.g.state==='post')||a.g.date-b.g.date);
  if(!X.length) return '';
  return `<section class="hm-sec"><div class="hm-h"><h3>⭐ Your teams</h3><span class="muted">${X.length} game${X.length===1?'':'s'} on the board</span></div><div class="hm-list">${X.slice(0,6).map(homeRow).join('')}</div></section>`;
}

/* ---- 1. bet log ---- */
S.bets=(()=>{ try{ const a=JSON.parse(store.get('bets')||'[]'); return Array.isArray(a)?a:[]; }catch(e){ return []; } })();
function betsSave(){ store.set('bets',JSON.stringify(S.bets)); }
window.addEventListener('storage',e=>{ if(e.key==='mgc_bets'){ try{ const a=JSON.parse(e.newValue||'[]'); if(Array.isArray(a)) S.bets=a; }catch(_){} if(S.league==='bets') renderBets(); } });
S.betG=S.betG||{};
function betOpts(lg,g,p){
  const A=g.away.abbr||g.away.short, H=g.home.abbr||g.home.short, o=g.odds||{};
  const so=s=>{ const t=o[s+'TeamOdds'], v=t&&t.spreadOdds!=null?+t.spreadOdds:null; return v&&!isNaN(v)&&Math.abs(v)>=100?v:-110; };
  const hs=homeSpreadFrom(o.details,g), tot=o.overUnder!=null&&!isNaN(+o.overUnder)?+o.overUnder:null, out=[];
  out.push({kind:'ml',side:'away',odds:mlOf(g,'away'),label:`${A} ML`},{kind:'ml',side:'home',odds:mlOf(g,'home'),label:`${H} ML`});
  if(hs!=null) out.push({kind:'ats',side:'away',line:-hs,odds:so('away'),label:`${A} ${sgnN(-hs)}`},{kind:'ats',side:'home',line:hs,odds:so('home'),label:`${H} ${sgnN(hs)}`});
  if(tot!=null) out.push({kind:'ou',side:'over',line:tot,odds:-110,label:`Over ${tot}`},{kind:'ou',side:'under',line:tot,odds:-110,label:`Under ${tot}`});
  let def=-1;
  if(p){
    const vl=p.best&&valueLimit(p);
    if(vl){ const s=sideOf(vl.team,g); let o2=out.find(x=>x.kind==='ats'&&x.side===s);
      if(!o2&&s){ o2={kind:'ats',side:s,line:vl.n,odds:-110,label:`${s==='home'?H:A} ${sgnN(vl.n)}`}; out.push(o2); }
      if(o2){ o2.src='value'; o2.limit=vl.worst; o2.tag='★ value'; def=out.indexOf(o2); } }
    const ll=leanLimit(p,lg);
    if(ll){ const o3=out.find(x=>x.kind==='ou'&&x.side===(ll.over?'over':'under')); if(o3){ o3.src='lean'; o3.limit=ll.worst; o3.tag='total lean'; if(def<0) def=out.indexOf(o3); } }
    const ps=teamIs(p.pick,g.home)?'home':'away', o4=out.find(x=>x.kind==='ml'&&x.side===ps);
    if(o4){ o4.src=p.bestOld?'best':'pick'; o4.tag=p.bestOld?'✓ best pick':'model pick'; if(def<0) def=out.indexOf(o4); }
  }
  return {opts:out,def:Math.max(0,def)};
}
function betSuggest(sp,o,odds){
  if(!o) return null;
  if(o.src==='value'){ const r=ruleEst(sp.lg); return stakeFor(r.p,odds,r.status); }
  if(o.src==='lean') return leanStake();
  if(o.kind==='ml'&&sp.p){ const q=estP(sp.p); if(q==null) return null; const pickHome=teamIs(sp.p.pick,sp.g.home); return stakeFor(o.side===(pickHome?'home':'away')?q:1-q,odds,'testing'); }
  return null;
}
function openBetSheet(sp){ S.bs=sp; S.bsSel=sp.def||0; const o=sp.opts&&sp.opts[S.bsSel];
  S.bsF={line:o&&o.line!=null?String(o.line):'',odds:o&&o.odds!=null?fmtAm(o.odds):'',stake:'',where:store.get('betWhere')||'Kalshi',note:'',desc:sp.desc||''};
  const sg=o&&betSuggest(sp,o,o.odds); if(sg&&sg.amt) S.bsF.stake=String(sg.amt); drawBetSheet(); }
const WHERE=['Kalshi','DraftKings','FanDuel','BetMGM','Caesars','ESPN BET','Other'];
function drawBetSheet(){
  let el=document.getElementById('betSheet');
  if(!el){ el=document.createElement('div'); el.id='betSheet'; el.className='bsheet'; document.body.appendChild(el); el.addEventListener('click',bsClick); el.addEventListener('input',bsInput); el.addEventListener('change',bsInput); }
  const sp=S.bs; if(!sp){ el.hidden=true; el.innerHTML=''; document.body.classList.remove('bs-open'); return; }
  el.hidden=false; document.body.classList.add('bs-open');
  const F=S.bsF, o=sp.opts&&sp.opts[S.bsSel], sg=o?betSuggest(sp,o,oddsIn(F.odds)):null;
  el.innerHTML=`<div class="bs-card" role="dialog" aria-modal="true" aria-label="Log a bet"><div class="hm-h"><h3>\u{1F9FE} Log a bet</h3><button class="mini ghost" type="button" data-bsclose="1" aria-label="Close">✕</button></div>
    ${sp.g?`<p class="muted" style="margin:0 0 8px">${esc(HLG[sp.lg]||sp.lg.toUpperCase())} · ${esc(sp.g.away.short||sp.g.away.abbr)} @ ${esc(sp.g.home.short||sp.g.home.abbr)} · ${sp.g.date.toLocaleString([], {weekday:'short',hour:'numeric',minute:'2-digit'})}</p>`:''}
    ${sp.opts?`<div class="bs-opts">${sp.opts.map((x,i)=>`<button type="button" class="fchip" aria-pressed="${i===S.bsSel}" data-bsopt="${i}">${esc(x.label)}${x.tag?` <small>${esc(x.tag)}</small>`:''}</button>`).join('')}</div>`
      :`<label class="bs-f">What<input type="text" data-bsf="desc" value="${esc(F.desc)}" placeholder="e.g. Jokic over 26.5 pts, or a 3-leg parlay"></label>`}
    <div class="bs-grid">
      ${o&&o.kind!=='ml'?`<label class="bs-f">Line<input type="text" inputmode="decimal" data-bsf="line" value="${esc(F.line)}"></label>`:''}
      <label class="bs-f">Odds<input type="text" inputmode="text" data-bsf="odds" value="${esc(F.odds)}" placeholder="-110, +150 or 62c"></label>
      <label class="bs-f">Stake $<input type="text" inputmode="decimal" data-bsf="stake" value="${esc(F.stake)}" placeholder="${sg&&sg.amt?sg.amt:''}"></label>
      <label class="bs-f">Where<select data-bsf="where">${WHERE.map(w=>`<option${w===F.where?' selected':''}>${w}</option>`).join('')}</select></label>
    </div>
    <label class="bs-f">Note<input type="text" data-bsf="note" value="${esc(F.note)}" placeholder="optional"></label>
    <div class="bs-out">${bsOutHTML()}</div>
    <div class="bs-act"><button class="btn" type="button" data-bssave="1"${bsReady()?'':' disabled'}>Save bet</button><button class="btn ghost" type="button" data-bsclose="1">Cancel</button></div>
    <p class="muted" style="font-size:12px;margin:8px 0 0">Saved on this device only (My bets has export / import to move them).</p></div>`;
}
function bsReady(){ const sp=S.bs, F=S.bsF, o=sp&&sp.opts&&sp.opts[S.bsSel]; return !!sp&&oddsIn(F.odds)!=null&&parseFloat(F.stake)>0&&(!!o||!!sp.legs||!!F.desc.trim()); }
function bsOutHTML(){
  const sp=S.bs, F=S.bsF, o=sp.opts&&sp.opts[S.bsSel], odds=oddsIn(F.odds), stake=parseFloat(F.stake), line=parseFloat(F.line);
  const sg=o?betSuggest(sp,o,odds):null, win=odds!=null&&stake>0?stake*(amDec(odds)-1):null;
  let lim='';
  if(o&&o.limit!=null&&!isNaN(line)){ const ok=o.kind==='ou'?(o.side==='over'?line<=o.limit:line>=o.limit):line>=o.limit-1e-9;
    lim=`<p class="${ok?'good':'bad'}">${ok?'✓':'✗'} ${o.tag}: good to ${o.kind==='ou'?o.limit:sgnN(o.limit)}${ok?'':', this number is past it: the model says pass'}</p>`; }
  return `${odds==null&&F.odds?'<p class="bad">Odds: type -110, +150, 1.91 or 62c (Kalshi cents).</p>':''}${win!=null?`<p>To win <b>${usd(win)}</b> · ${(100/amDec(odds)).toFixed(1)}% implied</p>`:''}
    ${sg?`<p class="muted">Suggested stake: ${esc(sg.txt)}${bankroll()?'':' · set your bankroll on My bets to get dollars'}</p>`:''}${lim}`;
}
function bsInput(e){ const f=e.target.dataset&&e.target.dataset.bsf; if(!f) return; S.bsF[f]=e.target.value; if(f==='where') store.set('betWhere',e.target.value);
  // only the read-out and the Save button change while typing, so the keyboard stays up
  const out=document.querySelector('#betSheet .bs-out'); if(out) out.innerHTML=bsOutHTML(); const sv=document.querySelector('#betSheet [data-bssave]'); if(sv) sv.disabled=!bsReady(); }
function bsClick(e){
  const t=e.target.closest('button'); if(e.target.id==='betSheet'){ S.bs=null; drawBetSheet(); return; } if(!t) return;
  if(t.dataset.bsclose){ S.bs=null; drawBetSheet(); return; }
  if(t.dataset.bsopt!=null){ S.bsSel=+t.dataset.bsopt; const o=S.bs.opts[S.bsSel]; S.bsF.line=o.line!=null?String(o.line):''; S.bsF.odds=o.odds!=null?fmtAm(o.odds):''; const sg=betSuggest(S.bs,o,o.odds); S.bsF.stake=sg&&sg.amt?String(sg.amt):S.bsF.stake; drawBetSheet(); return; }
  if(t.dataset.bssave){ const sp=S.bs, F=S.bsF, o=sp.opts&&sp.opts[S.bsSel], odds=oddsIn(F.odds), stake=parseFloat(F.stake); if(odds==null||!(stake>0)) return;
    const b={id:Date.now().toString(36)+Math.random().toString(36).slice(2,6),at:Date.now(),odds,stake:Math.round(stake*100)/100,where:F.where,note:F.note.trim()};
    if(sp.legs){ Object.assign(b,{kind:'parlay',legs:sp.legs,desc:F.desc.trim()||sp.desc,src:'parlay',t:(ts=>ts.length?Math.min(...ts):null)(sp.legs.map(L=>L.t).filter(x=>x>0)),manual:sp.legs.some(L=>!['ml','ats','ou'].includes(L.kind))}); }
    else if(o){ const line=parseFloat(F.line); Object.assign(b,{kind:o.kind,side:o.side,line:o.kind==='ml'?null:(isNaN(line)?o.line:line),lg:sp.lg,gid:sp.g.id,t:+sp.g.date,d:ymd(sp.g.date),away:sp.g.away.abbr||sp.g.away.short,home:sp.g.home.abbr||sp.g.home.short,
      team:o.kind==='ou'?null:(o.side==='home'?sp.g.home.abbr||sp.g.home.short:sp.g.away.abbr||sp.g.away.short),src:o.src||'other',limit:o.limit!=null?o.limit:null}); }
    else Object.assign(b,{kind:'other',desc:F.desc.trim(),src:'other',manual:true});
    S.bets.push(b); betsSave(); S.bs=null; drawBetSheet(); flashMsg('Bet logged · My bets'); if(S.league==='bets') renderBets(); }
}
function flashMsg(t){ let n=document.getElementById('flash'); if(!n){ n=document.createElement('div'); n.id='flash'; n.className='flash'; document.body.appendChild(n); } n.textContent=t; n.classList.add('on'); clearTimeout(S.flashT); S.flashT=setTimeout(()=>n.classList.remove('on'),2200); }
function betTitle(b){ return b.kind==='ml'?`${b.team} ML`:b.kind==='ats'?`${b.team} ${sgnN(b.line)}`:b.kind==='ou'?`${b.side==='over'?'Over':'Under'} ${b.line}`:b.kind==='parlay'?`${b.legs.length}-leg parlay`:(b.desc||'Bet'); }
function betLegRes(L,g){ const hs=parseFloat(g.home.score), as=parseFloat(g.away.score); if(isNaN(hs)||isNaN(as)) return null;
  const me=L.side==='home'?hs-as:as-hs, m=L.kind==='ml'?me:L.kind==='ats'?me+(+L.line):L.kind==='ou'?(L.side==='over'?hs+as-(+L.line):(+L.line)-(hs+as)):null;
  return m==null?null:m>0?'W':m<0?'L':'P'; }
function betClose(b){   // closing number from the 15-minute line log: spreads and totals
  const r=S.lines&&S.lines[b.lg+'|'+b.gid]; if(!r||!r.s||!b.t) return null; const pre=r.s.filter(x=>x[0]*1000<b.t), last=pre[pre.length-1]; if(!last) return null;
  if(b.kind==='ats'&&last[1]!=null){ const c=b.side==='home'?last[1]:-last[1]; return {close:c,clv:Math.round((b.line-c)*10)/10}; }
  if(b.kind==='ou'&&last[2]!=null){ const c=last[2]; return {close:c,clv:Math.round((b.side==='over'?c-b.line:b.line-c)*10)/10}; }
  return null; }
const betPnl=b=>!b.res||b.res==='P'||b.res==='V'?0:b.res==='W'?b.stake*(amDec(b.odds)-1):-b.stake;
function gradeBets(force){
  if(!force&&S.betGradeAt&&Date.now()-S.betGradeAt<5*60e3) return; S.betGradeAt=Date.now();
  const today=ymd(new Date()), want={};
  const need=(lg,gid,t)=>{ if(!LEAGUES[lg]||!gid||!t||t>Date.now()) return; const d=ymd(new Date(t)); if(d<=today) (want[lg+'|'+d]=want[lg+'|'+d]||new Set()).add(String(gid)); };
  for(const b of S.bets){ if(b.res&&(b.kind==='parlay'||b.clv!=null||!b.lg)) continue; if(b.kind==='parlay'){ if(!b.manual) b.legs.forEach(L=>{ if(!L.res) need(L.lg,L.gid,L.t); }); } else if(!b.manual) need(b.lg,b.gid,b.t); }
  const keys=Object.keys(want).slice(0,10); if(!keys.length) return;
  const G={};
  Promise.all(keys.map(k=>{ const [lg,d]=k.split('|'), L=LEAGUES[lg], q=new URLSearchParams(L.params||{}); q.set('dates',d);
    return getJSON(API+L.path+'/scoreboard?'+q,15000).then(j=>{ for(const e of (j.events||[])){ const g=norm(e); if(want[k].has(g.id)) G[lg+'|'+g.id]=g; } }).catch(()=>{}); }))
  .then(()=>{ let ch=0;
    for(const b of S.bets){
      if(b.kind==='parlay'){ if(b.res||b.manual) continue; for(const L of b.legs){ const g=G[L.lg+'|'+L.gid]; if(!L.res&&g&&g.state==='post'){ const r=betLegRes(L,g); if(r){ L.res=r; ch++; } } }
        const R=b.legs.map(L=>L.res); if(R.includes('L')){ b.res='L'; ch++; } else if(R.every(r=>r==='W')){ b.res='W'; ch++; } else if(R.every(r=>r)){ b.needCheck=1; ch++; } continue; }
      const g=G[b.lg+'|'+b.gid]; if(!g||b.manual) continue;
      if(!b.res&&g.state==='post'){ const r=betLegRes(b,g); if(r){ b.res=r; b.final=`${g.away.abbr} ${g.away.score}–${g.home.abbr} ${g.home.score}`; ch++; } }
      if(b.clv==null&&(g.state==='in'||g.state==='post')){ const c=betClose(b); if(c){ b.close=c.close; b.clv=c.clv; ch++; } }
    }
    if(ch){ betsSave(); if(S.league==='bets') renderBets(); } });
}
function betStats(L){ let w=0,l=0,p=0,staked=0,pnl=0; const clv=[]; for(const b of L){ if(b.res==='V'||!b.res) continue; staked+=+b.stake||0; pnl+=betPnl(b); if(b.res==='W') w++; else if(b.res==='L') l++; else p++; if(b.clv!=null) clv.push(b.clv); }
  return {w,l,p,staked,pnl,roi:staked?pnl/staked:null,clv:clv.length?clv.reduce((a,c)=>a+c,0)/clv.length:null,nclv:clv.length,beat:clv.filter(c=>c>0).length}; }
function betRow(b){
  const s=b.res, pn=betPnl(b), when=b.t?new Date(b.t).toLocaleString([], {weekday:'short',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}):new Date(b.at).toLocaleDateString([], {month:'short',day:'numeric'});
  const legs=b.kind==='parlay'?`<br><span class="muted">${b.legs.map(L=>`${L.res==='W'?'✅':L.res==='L'?'❌':L.res==='P'?'➖':'·'} ${esc(L.label)}`).join(' · ')}</span>`:'';
  return `<li class="bet${s?' r'+s:''}"><div class="bet-l"><b>${esc(betTitle(b))}</b> <span class="muted">${fmtAm(b.odds)} · ${usd(b.stake)}${b.where?' · '+esc(b.where):''}${b.src&&b.src!=='other'?' · '+({value:'★ value',best:'✓ best',lean:'total lean',pick:'model pick',parlay:'parlay',prop:'prop'}[b.src]||esc(b.src)):''}</span><br>
    <span class="muted">${b.lg?esc(HLG[b.lg]||b.lg.toUpperCase())+' · ':''}${b.away&&b.home?esc(b.away)+' @ '+esc(b.home)+' · ':''}${esc(when)}${b.final?' · '+esc(b.final):''}${b.clv!=null?` · CLV <b class="${b.clv>0?'good':b.clv<0?'bad':''}">${b.clv>0?'+':''}${b.clv}</b>`:''}${b.needCheck?' · <b class="bad">a leg pushed: set the result</b>':''}${b.note?' · '+esc(b.note):''}</span>${legs}</div>
    <div class="bet-r">${s?`<b class="${pn>0?'good':pn<0?'bad':''}">${{W:'Won',L:'Lost',P:'Push',V:'Void'}[s]}${pn?' '+(pn>0?'+':'')+usd(pn):''}</b>`:`<span class="muted">to win ${usd(b.stake*(amDec(b.odds)-1))}</span>`}</div>
    <span class="bet-btns">${(!s||b.manual||b.needCheck)?['W','L','P','V'].map(x=>`<button class="mini${s===x?' on':''}" type="button" data-betres="${b.id}|${x}">${{W:'Won',L:'Lost',P:'Push',V:'Void'}[x]}</button>`).join(''):''}<button class="mini ghost" type="button" data-betdel="${b.id}" aria-label="Delete this bet">\u{1F5D1}</button></span></li>`;
}
function renderBets(){
  gradeBets();
  const el=$('hist'); if(!el) return;
  const B=S.bets, open=B.filter(b=>!b.res).sort((a,b)=>(a.t||a.at)-(b.t||b.at)), done=B.filter(b=>b.res).sort((a,b)=>(b.t||b.at)-(a.t||a.at));
  const st=betStats(done), bk=bankroll(), risk=open.reduce((a,b)=>a+(+b.stake||0),0);
  const tile=(v,l,c)=>`<div><b class="${c||''}">${v}</b><span>${l}</span></div>`;
  const grp=(key,lab)=>{ const M={}; for(const b of done){ const k=key(b); (M[k]=M[k]||[]).push(b); } return Object.entries(M).map(([k,L])=>{ const s=betStats(L); return `<tr><td>${esc(lab(k))}</td><td>${s.w}–${s.l}${s.p?'–'+s.p:''}</td><td class="${s.pnl>0?'good':s.pnl<0?'bad':''}">${s.pnl>0?'+':''}${usd(s.pnl)}</td><td>${s.roi==null?'—':(s.roi*100).toFixed(1)+'%'}</td></tr>`; }).join(''); };
  const srcLab={value:'★ value picks',best:'✓ best picks',lean:'Total leans',pick:'Other model picks',parlay:'Parlays',prop:'Player props',other:'Your own calls'};
  const pts=[]; let run=0; done.slice().reverse().forEach(b=>{ run+=betPnl(b); pts.push(run); });
  const chart=pts.length>1?(()=>{ const lo=Math.min(0,...pts), hi=Math.max(0,...pts), W=320, Hh=100, y=v=>hi===lo?Hh/2:6+(hi-v)/(hi-lo)*(Hh-12);
    return `<svg viewBox="0 0 ${W} ${Hh}" style="width:100%;height:auto;max-height:150px" aria-label="Profit over time"><line x1="0" x2="${W}" y1="${y(0).toFixed(1)}" y2="${y(0).toFixed(1)}" stroke="var(--line)" stroke-dasharray="3 3"/><polyline fill="none" stroke="${run>=0?'var(--good,#2e9e5b)':'var(--bad,#c0392b)'}" stroke-width="2" points="${pts.map((v,i)=>`${(i/(pts.length-1)*W).toFixed(1)},${y(v).toFixed(1)}`).join(' ')}"/></svg>`; })():'';
  el.innerHTML=`<div class="panel"><div class="hm-h"><h3>\u{1F9FE} My bets</h3><button class="btn" type="button" data-blogother="1">+ Log a bet</button></div>
    <p class="sub" style="margin:2px 0 10px">Real bets you log from a game card (⋯ or “+ Log bet”), the parlay builder or the Streak Board. Spreads, totals and moneylines grade themselves; props and parlays with props you mark yourself.</p>
    <div class="pb-sum">${tile(`${st.w}–${st.l}${st.p?'–'+st.p:''}`,'record')}${tile((st.pnl>0?'+':'')+usd(st.pnl),'profit',st.pnl>0?'good':st.pnl<0?'bad':'')}${tile(st.roi==null?'—':(st.roi>0?'+':'')+(st.roi*100).toFixed(1)+'%','ROI on '+usd(st.staked),st.roi>0?'good':st.roi<0?'bad':'')}${tile(st.clv==null?'—':(st.clv>0?'+':'')+st.clv.toFixed(2),st.nclv?`avg CLV, beat close ${st.beat}/${st.nclv}`:'avg CLV (spreads/totals)',st.clv>0?'good':st.clv<0?'bad':'')}</div>
    ${chart}
    <div class="bk-row"><label>Bankroll $<input id="bkIn" type="text" inputmode="decimal" value="${bk?bk:''}" placeholder="e.g. 1000"></label><button class="btn ghost" type="button" data-bkset="1">Save</button><span class="muted">${bk?`Stake sizer: ★ value up to ${usd(bk*CAP.testing)} while the rule is testing (${usd(bk*CAP.proven)} once proven) · ${open.length} open, ${usd(risk)} at risk`:'Set it and the stake sizer gives dollars instead of percents.'}</span></div></div>
  ${open.length?`<div class="panel"><h3>Open (${open.length})</h3><ul class="bets">${open.map(betRow).join('')}</ul></div>`:''}
  ${done.length?`<div class="panel"><h3>By pick type</h3><table class="bt-t"><tr><th></th><th>W–L</th><th>Profit</th><th>ROI</th></tr>${grp(b=>b.src||'other',k=>srcLab[k]||k)}</table>
    <h3 style="margin-top:12px">By sport</h3><table class="bt-t"><tr><th></th><th>W–L</th><th>Profit</th><th>ROI</th></tr>${grp(b=>b.lg||'other',k=>HLG[k]||(k==='other'?'Other':k.toUpperCase()))}</table></div>
  <div class="panel"><h3>Settled</h3><ul class="bets">${done.slice(0,S.betsShown||40).map(betRow).join('')}</ul>${done.length>(S.betsShown||40)?`<button class="hm-more" type="button" data-betsmore="1">Show more</button>`:''}</div>`:''}
  ${!B.length?'<div class="panel"><p class="muted" style="margin:0">No bets yet. Open any game, tap “+ Log bet” (or ⋯ → Log a bet), pick the side and the price you got.</p></div>':''}
  <details class="panel hdeet"><summary><div><h3>Move bets between devices</h3><p class="sub">Copy on one, paste on the other. Import adds, never deletes.</p></div></summary><div class="dbody">
    <textarea id="betIO" rows="4" style="width:100%" placeholder="Paste exported bets here"></textarea>
    <p><button class="btn ghost" type="button" data-bexp="1">Copy my bets</button> <button class="btn ghost" type="button" data-bimp="1">Import pasted bets</button></p>
    <p class="muted" style="font-size:12px">Gambling winnings are taxable. This log is a good start for your CPA, not a tax record.</p></div></details>`;
}
document.addEventListener('click',e=>{
  const t=e.target.closest('[data-logbet],[data-betres],[data-betdel],[data-fav],[data-bowlok],[data-bkset],[data-bexp],[data-bimp],[data-blogother],[data-betsmore],[data-pblog]'); if(!t) return;
  const d=t.dataset;
  if(d.logbet){ const R=S.betG[d.logbet]; if(!R) return; e.preventDefault(); const [lg]=d.logbet.split('|'), o=betOpts(lg,R.g,R.p); openBetSheet({lg,g:R.g,p:R.p,opts:o.opts,def:o.def}); const a=t.closest('details[data-act]'); if(a) a.open=false; return; }
  if(d.blogother){ openBetSheet({lg:'',desc:''}); return; }
  if(d.pblog){ const T=pbTotals(); if(!S.pb.legs.length||T.am==null) return; openBetSheet({lg:'',desc:`${S.pb.legs.length}-leg parlay: `+S.pb.legs.map(pbLabel).join(' + '),legs:S.pb.legs.map(L=>({lg:L.lg,gid:L.gid,kind:L.kind,side:L.side,line:L.line,t:L.t,label:pbLabel(L)}))});
    S.bsF.odds=fmtAm(Math.round(T.am)); S.bsF.stake=String(+S.pb.stake||''); drawBetSheet(); return; }
  if(d.betres){ const [id,r]=d.betres.split('|'), b=S.bets.find(x=>x.id===id); if(!b) return; b.res=b.res===r&&b.manual?null:r; b.manual=true; delete b.needCheck; betsSave(); renderBets(); return; }
  if(d.betdel){ const b=S.bets.find(x=>x.id===d.betdel); if(!b||!confirm(`Delete “${betTitle(b)}” (${usd(b.stake)})? This can't be undone.`)) return; S.bets=S.bets.filter(x=>x!==b); betsSave(); renderBets(); return; }
  if(d.betsmore){ S.betsShown=(S.betsShown||40)+40; renderBets(); return; }
  if(d.bkset){ const v=parseFloat(($('bkIn')||{}).value); if(v>0) store.set('bankroll',String(Math.round(v*100)/100)); else store.set('bankroll',''); renderBets(); return; }
  if(d.bexp){ const ta=$('betIO'), txt=JSON.stringify(S.bets); if(ta) ta.value=txt; try{ navigator.clipboard.writeText(txt).then(()=>flashMsg('Bets copied')); }catch(_){ flashMsg('Copy the text in the box'); } return; }
  if(d.bimp){ const ta=$('betIO'); let a=null; try{ a=JSON.parse(ta.value); }catch(_){} if(!Array.isArray(a)){ flashMsg('That doesn’t look like exported bets'); return; }
    const have=new Set(S.bets.map(b=>b.id)); let n=0; for(const b of a) if(b&&b.id&&b.odds!=null&&b.stake!=null&&!have.has(b.id)){ S.bets.push(b); n++; } betsSave(); flashMsg(`${n} bet${n===1?'':'s'} imported`); renderBets(); return; }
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
    <p class="muted" style="font-size:12px">CLV = how many points the line moved your way between the pick and the close. Your own bets' CLV is on My bets.</p></div></details>`;
}
function loadBpi(){ if(S.bpiAt&&Date.now()-S.bpiAt<15*60e3) return; S.bpiAt=Date.now();
  fetch('data/bpi/summary.json',{cache:'no-cache'}).then(r=>r.ok?r.json():null).then(j=>{ if(j){ S.bpiSum=j; if(S.league==='hist') renderHistory(); } }).catch(()=>{}); }
function bpiHTML(op){
  loadBpi(); const B=S.bpiSum; if(!B) return '';
  const r=x=>x&&x.w+x.l?`${x.w}–${x.l} <span class="muted">(${x.pct}%)</span>`:'<span class="muted">none graded yet</span>';
  return `<details class="panel hdeet" data-hs="bpi"${op('bpi')}><summary><div><h3>\u{1F9ED} Second opinion: ESPN</h3><p class="sub">Do picks do better when ESPN's own model (BPI / FPI) agrees? ${B.logged} picks logged since Dec 12.</p></div></summary><div class="dbody">
    <table class="bt-t"><tr><th></th><th>ESPN agrees</th><th>ESPN disagrees</th></tr>
      <tr><td>✓ Best picks (straight up)</td><td>${r(B.best.agree)}</td><td>${r(B.best.disagree)}</td></tr>
      <tr><td>★ Value picks (vs spread)</td><td>${r(B.value.agree)}</td><td>${r(B.value.disagree)}</td></tr></table>
    <p class="muted" style="font-size:12px">${esc(B.how||'')} If the “agrees” column keeps winning more over a few hundred picks, it becomes a filter. Until then it's a note on the card (open a game's details to see it).</p></div></details>`;
}
function modelHTML(g,p){
  if(!p) return ''; const r=grade(g,p); S.betG[S.league+'|'+g.id]={g,p};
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
  { const kp=kalshiPickPct(g,p);   // Kalshi replaces the Vegas number on the card when Kalshi lists the game
    if(kp!=null) rows.push(['Kalshi',`${kp}% on pick${p.agrees===false?' · <span class="dis">Model disagrees with Vegas</span>':''}`,'']);
    else if(p.vegas!=null||p.agrees===false) rows.push(['Vegas',`${p.vegas!=null?`${p.vegas}% on pick`:''}${p.agrees===false?`${p.vegas!=null?' · ':''}<span class="dis">Model disagrees</span>`:''}`,'']); }
  return `<div class="model"><div class="m-head"><span class="m-tag">Model</span>${bowlHold(g,S.league,p)?'<span class="hold-tag">⏸ on hold</span>':`${p.best?'<span class="star">\u2605 Value pick</span>':''}${p.bestOld?'<span class="bp-tag" title="High-confidence straight-up pick (the ★ before Dec 12)">✓ Best pick</span>':''}`}${espnChip(g,p)}<span class="m-sw">${sweatChip(g,p)}</span></div>
  <div class="mgrid">${rows.map(([k,v,x,cls])=>`<span class="mk">${k}</span><span class="mval ${cls||''}">${v}</span><span>${x||''}</span>`).join('')}</div>${g.state!=='post'?topHTML(S.league,p)+valueHTML(S.league,p)+upsetPickHTML(g,p):missShortHTML(g,p)}${moveHTML(g,p)}${g.state!=='post'&&LEAGUES[S.league]?`<div class="m-log"><button class="linkbtn" type="button" data-logbet="${S.league}|${g.id}">+ Log bet</button></div>`:''}</div>`;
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
  return `<span>${w.temp}°F ${esc(w.sky)} · Wind ${w.wind} mph${w.gust>w.wind+5?` (gusts ${w.gust})`:''} · Rain ${w.rain}%</span>`;
}
// Bad-weather warning for outdoor games — picks the single most relevant
// condition to flag (storms/snow/ice beat wind/rain/temp) so the badge stays
// scannable rather than listing every threshold that happens to be crossed.
function wxWarn(g){
  if(LEAGUES[S.league].wx===false||g.indoor) return null;
  const w=S.wx[g.id]; if(!w) return null;
  const c=w.code;
  if(c===95||c===96||c===99) return {lab:'⚡ Storms',det:`Thunderstorms in the forecast · ${w.temp}°F`};
  if([71,73,75,77,85,86].includes(c)) return {lab:'❄️ Snow',det:`${w.sky} expected · ${w.temp}°F`};
  if([56,57,66,67].includes(c)) return {lab:'🧊 Ice',det:`Freezing precipitation · ${w.temp}°F`};
  if(w.wind>=15||w.gust>=25) return {lab:'💨 High wind',det:`Wind ${w.wind} mph${w.gust>w.wind+5?` (gusts ${w.gust})`:''}${(S.league==='nfl'||S.league==='cfb')&&w.wind>WX_KNOT?` · about ${(-WX_PER_MPH*(Math.min(w.wind,30)-WX_KNOT)).toFixed(1)} pts off the total`:''}`};
  if(w.rain>=50) return {lab:'🌧️ Rain likely',det:`${w.rain}% chance of rain`};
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
  // Dec 4 2026: with the slip off, Multiview was the only thing in the ⋯ menu, so show it as a plain button
  S.betG[lg+'|'+g.id]=S.betG[lg+'|'+g.id]||{g,p:findPick(g,lg)};
  if(SLIP_OFF){ const open=S.actOpen&&S.actOpen.has(lg+'|'+g.id);   // Dec 12 2026: ⋯ menu is back: Multiview, log a bet, follow teams
    return `<details class="act" data-act="${lg}|${g.id}"${open?' open':''}><summary aria-label="More actions">\u22ef</summary><div class="act-pop">${mvBtn(lg,g)}<button class="act-b" type="button" data-logbet="${lg}|${g.id}">\u{1F9FE} Log a bet</button>${favBtns(lg,g)}</div></details>`; }
  const sb=slipBtn(lg,g), inMv=mvHas(lg,g.id), inSlip=!SLIP_OFF&&['away','home'].some(s=>slipHas(lg,g.id,s));
  const tags=`${inMv?'<span class="act-tag">\u25A6</span>':''}${inSlip?'<span class="act-tag">\u{1F3AB}</span>':''}`;
  const open=S.actOpen&&S.actOpen.has(lg+'|'+g.id);
  return `${tags}<details class="act" data-act="${lg}|${g.id}"${open?' open':''}><summary aria-label="More actions">\u22ef</summary><div class="act-pop">${mvBtn(lg,g)}${sb?`<div class="act-sl"><span class="act-h">Add to slip</span>${sb}</div>`:''}</div></details>`;
}
/* ---------- live score accuracy + change tracking (Dec 4 2026) ---------- */
const secLeft=c=>{ const m=/(\d+):(\d+(?:\.\d+)?)/.exec(c||''); if(m) return +m[1]*60+ +m[2]; const x=parseFloat(c); return isNaN(x)?null:x; };
function progress(st,per,clock,pts){ const sl=secLeft(clock); return [st==='post'?2:st==='in'?1:0,per||0,sl==null?0:-sl,pts||0]; }
const ahead=(a,b)=>{ for(let i=0;i<a.length;i++){ if(a[i]!==b[i]) return a[i]>b[i]; } return false; };
S.lastSc=S.lastSc||{}; S.chg=S.chg||{};
function liveFix(g){
  if(g.state==='pre') return;
  const h=S.sum[g.id]&&S.sum[g.id].hdr;
  if(h&&h.state&&g.state!=='post'){
    const hs=h.sc[String(g.home.id)], as=h.sc[String(g.away.id)];
    if(hs&&as){ const tot=(+hs.score||0)+(+as.score||0), cur=(+g.home.score||0)+(+g.away.score||0);
      if(ahead(progress(h.state,h.period,h.clock,tot),progress(g.state,g.period,g.clock,cur))){
        g.state=h.state; g.period=h.period; g.clock=h.clock; g.detail=h.detail||g.detail;
        g.home.score=hs.score; g.away.score=as.score; if(hs.ls.length) g.home.ls=hs.ls; if(as.ls.length) g.away.ls=as.ls; g.src='summary'; } } }
  const prev=S.lastSc[g.id], a=+g.away.score||0, hh=+g.home.score||0;
  if(prev&&g.state==='in'&&a+hh<prev.a+prev.h&&!prev.held){   // a one-poll dip is usually a stale feed copy: hold the higher score once
    prev.held=true; g.away.score=String(prev.a); g.home.score=String(prev.h); return; }
  if(prev&&(a!==prev.a||hh!==prev.h)&&g.state==='in'){
    if(a>prev.a) S.chg[g.id]={side:'away',d:a-prev.a,t:Date.now()}; else if(hh>prev.h) S.chg[g.id]={side:'home',d:hh-prev.h,t:Date.now()}; }
  S.lastSc[g.id]={a,h:hh};
}
function perLabel(g){
  const lg=S.league, p=g.period; if(!p) return '';
  if(lg==='cbb') return p<=2?'H'+p:(p===3?'OT':(p-2)+'OT');
  if(lg==='nba'||lg==='nfl'||lg==='cfb') return p<=4?'Q'+p:(p===5?'OT':(p-4)+'OT');
  if(lg==='nhl') return p<=3?'P'+p:(p===4?'OT':'SO');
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
  const lg=S.league, reg=(LEAGUES[lg]&&LEAGUES[lg].reg)||(lg==='cbb'?2:lg==='mlb'?9:4), cols=g.state==='in'?Math.max(n,reg):n;
  const lab=i=>lg==='mlb'?String(i+1):(LEAGUES[lg]&&LEAGUES[lg].soccer)?(i<2?(i?'2H':'1H'):(i<4?'ET':'PK')):lg==='nhl'&&i>=3?(i===3?'OT':'SO'):i<reg?String(i+1):(i===reg?'OT':(i-reg+1)+'OT');
  const cur=g.state==='in'?n-1:-1;
  const cell=(v,i)=>`<td class="${i===cur?'cur':''}">${v==null||v===''?'':esc(v)}</td>`;
  const row=t=>`<tr><th>${esc(t.abbr||'')}</th>${Array.from({length:cols},(_,i)=>cell((t.ls||[])[i],i)).join('')}<td class="tot">${esc(t.score??'')}</td></tr>`;
  return `<div class="ls-wrap"><table class="ls"><thead><tr><th></th>${Array.from({length:cols},(_,i)=>`<td class="${i===cur?'cur':''}">${lab(i)}</td>`).join('')}<td class="tot">${lg==='mlb'?'R':'T'}</td></tr></thead><tbody>${row(g.away)}${row(g.home)}</tbody></table></div>`;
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
    if(kTeamIs(k.a,g.away)&&kTeamIs(k.h,g.home)){ hit={pa:k.pa,ph:k.ph,pd:k.pd,sp:k.sp,tot:k.tot}; break; }
    if(kTeamIs(k.a,g.home)&&kTeamIs(k.h,g.away)){ hit={pa:k.ph,ph:k.pa,pd:k.pd,sp:k.sp,tot:k.tot}; break; } }
  if(hit&&hit.sp){ const t=kTeamIs(hit.sp,g.home)?g.home:kTeamIs(hit.sp,g.away)?g.away:null; hit.spTeam=t?t.abbr:(hit.sp.c||hit.sp.n); }
  S.kalIx[ck]=hit; return hit;
}
function kalshiPickPct(g,p,lg){ const k=kalshiFor(g,lg); if(!k||!p) return null; const s=sideOf(p.pick,g); const v=s==='home'?k.ph:s==='away'?k.pa:null; return v==null?null:Math.round(v); }
function kalshiLine(g,lg){ if(NOODDS) return '';
  const k=kalshiFor(g,lg); if(!k) return '';
  const fav=k.ph!=null&&k.pa!=null?(k.ph>=k.pa?g.home:g.away):null, fp=fav?Math.round(Math.max(k.ph,k.pa)):null;
  return ['Kalshi '+(fav?`${fav.abbr} ${fp}%`:'')+(k.pd!=null?` · draw ${Math.round(k.pd)}%`:''),k.sp?`${k.spTeam} -${k.sp.x}`:'',k.tot?`O/U ${k.tot.x}`:''].filter(Boolean).join(' · ');
}
function card(g){
  if(S.open.has(g.id)) return cardOpen(g);   // Dec 14 2026 (Kyle): cleaner expanded card
  const p=findPick(g); const open=S.open.has(g.id); const o=g.odds||{};
  const status=g.state==='pre'?fmtKick(g.date):g.state==='in'?liveClock(g):g.detail;
  const line=kalshiLine(g)||[o.details&&o.details!=='EVEN'?'Line '+o.details:o.details,o.overUnder?'O/U '+o.overUnder:''].filter(Boolean).join(' · ');
  const top=g.state!=='post'&&topPlay(p), val=g.state!=='post'&&!top&&valuePlay(p,S.league);
  return `<article class="game s-${g.state}${top?' top':''}${val?' val':''}" data-id="${g.id}">
  <div class="g-top"><span class="status">${g.state==='in'?`<b class="lv-clk">${esc(status)}</b><span class="lv-age" data-age="1">${ageTxt()}</span>`:esc(status)}</span><span class="g-tr"><span>${esc(g.tv)}</span>${actMenu(S.league,g)}</span></div>
  <div class="teams">${trow(g.away,g,p)}${trow(g.home,g,p)}</div>
  ${restHTML(g)}${lineScoreHTML(g)}${liveStripHTML(g)}${sitHTML(g)}${wpHTML(g)}${liveProjHTML(g,p)}${alertsHTML(g)}${bowlHTML(g,S.league,p)}${modelHTML(g,p)}${lateHTML(g,p)}
  <div class="meta">${line?`<span>${esc(line)}</span>`:''}${lineSpark(g)}${NX?nxMove(S.league,g,p):''}${wxText(g)}${injCount(g)}${p?mlBadge(p):''}</div>
  ${NX?nxToolsHTML(g,p):''}
  <button class="more" type="button" data-more="${g.id}" aria-expanded="${open}">${open?'Hide details':'Details'}</button>
  ${open?detail(g,p):''}
  </article>`;
}
/* Dec 14 2026 (Kyle): the expanded card, cleaned up (mockup option A). One verdict up top (pick, model vs
   market, edge or no edge), then tabs that each fit about one phone screen. The old model block, line charts,
   power trend, rest notes and the rest sit under "Full model detail" so nothing is lost. Stats only. */
S.xoMore=S.xoMore||{};
function xoMkt(g,p){ const k=kalshiPickPct(g,p); return k!=null?{v:k,n:'Kalshi'}:p&&p.vegas!=null?{v:Math.round(+p.vegas),n:'Vegas'}:null; }
/* Dec 18 2026 (Kyle's weakness review #6): models with few graded picks get an "early" badge so they don't read as solid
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
  return `<div class="pnote lv-strip"><b>Line value: picks beat the closing line ${c.beat_pct}% of the time (${c.beat}–${c.lost}${ap})${sig?' ✓':''}</b><span>${sig?'That’s more than luck: the model spots where the line is heading, so the earlier you bet, the better.':'Not enough moved lines yet to call it more than luck.'}${a&&a.w+a.l?` Against the spread: ${a.w}–${a.l} (${a.pct}%), break-even is 52.4%.`:''}</span></div>`; }
function ssNote(evs){ if(!S.evalJson||NOODDS||!evs||!evs.some(g=>findPick(g))) return ''; const lg=S.league, n=ssN(lg); if(n>=SS_MIN) return '';
  return `<div class="pnote ss-note"><b>${n?`Early model · ${n} graded pick${n===1?'':'s'}`:'New model · no graded picks yet'}</b><span>Win % and confidence aren’t proven yet. College hoops has ${ssN('cbb').toLocaleString()} graded picks for comparison; treat these as rough until about ${SS_MIN}.</span></div>`; }
function xoVerdict(g,p){
  if(!p) return '';
  const r=grade(g,p), m=xoMkt(g,p), mod=p.pm!=null?Math.round(+p.pm):Math.round(+p.win), gap=m?mod-m.v:null, post=g.state==='post';
  let chip;
  if(g.state!=='pre'&&r.su) chip=r.su==='win'?['good',post?'✓ Hit':'Ahead']:r.su==='loss'?['bad',post?'✗ Miss':'Behind']:['','Even'];
  else if(p.agrees===false) chip=['warn','Split'];
  else if(gap!=null&&gap>=3) chip=['good',`Model +${gap}`];
  else chip=['','No edge'];
  let sub='';
  if(p.agrees===false) sub=`Model picks ${esc(p.pick)}; ${m?m.n:'the market'} favors the other side.`;
  else if(m&&Math.abs(gap)<3) sub=`Model and ${m.n} agree (${mod}% vs ${m.v}%).`;
  else if(m&&gap>0) sub=`Model is ${gap} pts higher than ${m.n} on ${esc(p.pick)} (${mod}% vs ${m.v}%).`;
  else if(m) sub=`${m.n} is ${-gap} pts higher than the model on ${esc(p.pick)} (${m.v}% vs ${mod}%).`;
  const tag=bowlHold(g,S.league,p)?' <span class="xo-tag">⏸ on hold</span>':p.best?` <span class="xo-tag">${p.value&&p.value.kind==='alert'?'★ Line alert':'★ Value'}</span>`:'';
  return `<div class="xo-v"><div class="xo-vh"><span><b>${esc(p.pick)}</b> ${p.win}%${p.conf?` · ${esc(p.conf)}`:''}${tag}${ssBadge(S.league)}</span><span class="xo-chip ${chip[0]}">${chip[1]}</span></div>${sub?`<div class="xo-sub">${sub}</div>`:''}</div>`;
}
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
  const more=[p?modelHTML(g,p):'',p?modelDetailHTML(g,p):'',p?infoATSHTML(g,p):'',p?mlLineHTML(g,p):'',sbPropsHTML(g),linePathHTML(S.league,linesFor(S.league,g.id,g.away,g.home)),ratingTrendHTML(g),restHTML(g),bowlHTML(g,S.league,p),lateHTML(g,p),g.state!=='post'?`<div class="meta">${lineSpark(g)}${wxText(g)}</div>`:''].filter(Boolean).join('');
  if(more) out.push(`<details class="xo-more" data-xomore="${g.id}"${S.xoMore[g.id]?' open':''}><summary>Full model detail</summary><div class="xo-mb">${more}</div></details>`);
  return out;
}
document.addEventListener('toggle',e=>{ const d=e.target; if(d&&d.dataset&&d.dataset.xomore) S.xoMore[d.dataset.xomore]=d.open; },true);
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
  const t=S.nxTool[g.id]||'', canT=p&&LC_SD[S.league]&&g.state!=='post';
  const acts=g.state==='post'||!p?'':`<div class="xo-act">${canT?`<button type="button" data-nxtool="${g.id}|lc" aria-pressed="${t==='lc'}">Line check</button><button type="button" data-nxtool="${g.id}|sim" aria-pressed="${t==='sim'}">Simulate</button>`:''}<button type="button" data-logbet="${S.league}|${g.id}">Log bet</button></div>${canT&&t==='lc'?`<div class="nt-body">${nxLCHTML(g,p)}</div>`:canT&&t==='sim'?`<div class="nt-body">${nxSimHTML(g,p)}</div>`:''}`;
  const v=g.venue, w=S.wx[g.id];
  const place=[v&&v.fullName,v&&v.address&&[v.address.city,v.address.state].filter(Boolean).join(', ')].filter(Boolean).map(esc).join(' · ');
  const wxl=w&&!g.indoor?`${w.temp}°F ${esc(w.sky)}, wind ${w.wind} mph`:'';
  const venue=`<div class="venue-l">\u{1F4CD} <b>${place||'Venue TBA'}</b>${g.indoor?' · Indoors':''}${g.neutral?' · Neutral site':''}${wxl?` · ${wxl}`:''} · <a href="https://www.espn.com/${L.web}/${L.gp||'game'}/_/gameId/${g.id}" target="_blank" rel="noopener">ESPN</a></div>`;
  return `<article class="game xo s-${g.state}${top?' top':''}${val?' val':''}" data-id="${g.id}">
  <div class="g-top"><span class="status">${g.state==='in'?`<b class="lv-clk">${esc(status)}</b><span class="lv-age" data-age="1">${ageTxt()}</span>`:esc(status)}</span><span class="g-tr"><span>${esc(g.tv)}</span>${actMenu(S.league,g)}</span></div>
  <div class="teams">${trow(g.away,g,p)}${trow(g.home,g,p)}</div>
  ${lineScoreHTML(g)}${liveStripHTML(g)}${sitHTML(g)}${wpHTML(g)}
  ${xoVerdict(g,p)}${(wrLoad(),wrHas(S.league,g))?`<div class="wc-x"><a class="nx-btn" href="${wrHref(S.league,g)}">Full matchup ›</a></div>`:''}${g.state!=='post'?muHTML(g,false):''}
  <div class="detail xo-d${S.justOpen===g.id?' d-in':''}">${bar}<div class="dpane">${pane}</div>${acts}${venue}</div>
  <button class="more" type="button" data-more="${g.id}" aria-expanded="true">Hide details</button>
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
  return `<div class="ats-info"><h4>Spread &amp; total \u00b7 info only</h4><ul>${rows.join('')}</ul><p class="sub">Not a pick: every model ran about 48\u201350% against the spread (52.4% breaks even). A college total lean shows only when the pace model is 6+ pts off the number \u2014 a testing rule, 151\u2013104 in this season\u2019s backtest. The line-movement note on the card is the better read.</p></div>`;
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
function injAlertRow(x){
  return `<div class="al-row ${x.sev>=2?'bad':''}"><span>${x.sev===3?'\u{1F691}':x.sev===2?'⚠️':'❓'}</span><b>${esc(`${x.abbr} ${x.pos} ${x.sev===3?'out':x.sev===2?'doubtful':'questionable'}`)}</b><span class="al-d">${esc(x.name+(x.what?` · ${x.what}`:''))}</span></div>`;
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
  const wxl=w&&!g.indoor?`${w.temp}°F ${esc(w.sky)}, wind ${w.wind}${w.gust>w.wind+5?` (gusts ${w.gust})`:''} mph, rain ${w.rain}%`:'';
  const venue=`<div class="venue-l">\u{1F4CD} <b>${place||'Venue TBA'}</b>${g.indoor?' · Indoors':''}${g.neutral?' · Neutral site':''}${wxl?` · ${wxl}`:''} · <a href="https://www.espn.com/${L.web}/${L.gp||'game'}/_/gameId/${g.id}" target="_blank" rel="noopener">ESPN</a></div>`;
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
  const li=rows.slice(0,3).map(r=>`<li><b>${esc(r.name)}</b> <span>${esc(r.team)}</span><br><span class="sl">${esc(r.mk)} <b>${r.side==='over'?'o':'u'}${r.line}</b> · hit ${Math.round(r.r10*100)}% L10 · ${r.streak} straight${r.model===1?' · ✓ model':''} · ${r.book&&r.price!=null?`${esc(r.book)} ${am(r.price)}`:r.book?`${esc(r.book)} line · live, no price`:`fair ${am(r.fair)} (est. line)`}</span></li>`).join('');
  return `<div><h4>Streak props · this game</h4><ul class="sbl">${li}</ul><a class="sb-more" href="${SB_URL}?game=${encodeURIComponent(S.league+'|'+g.id)}#board" target="_blank" rel="noopener">All props for this game on the Streak Board ↗</a></div>`;
}
/* Dec 14 2026 (Kyle): Fox Sports as a second source for pre-game team stats (data/fox_stats.json, built on GitHub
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
/* Dec 14 2026 (Kyle: "too many items under the game cards"): Fox Sports no longer gets its own table. ESPN and Fox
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
function foxStatsHTML(g,s){
  if(!['nfl','cfb','nba','cbb','nhl'].includes(S.league)) return '';
  loadFox(); const f=foxFind(S.league,g); if(!f) return '';
  const x=f.x, M=FOX_ESPN[S.league]||{};
  const es={a:{},h:{}};
  if(s&&s.stats&&s.stats.length===2){ for(const t of s.stats){ const side=String(t.id)===String(g.away.id)||t.abbr===g.away.abbr?'a':'h'; for(const st of t.stats) es[side][st.k]=st.v; } }
  const n=v=>{ const z=parseFloat(String(v).replace(/,/g,'')); return isNaN(z)?null:z; };
  const same=(p,q)=>{ const a=n(p), b=n(q); if(a==null||b==null) return null; return Math.abs(a-b)<=Math.max(0.06,Math.abs(b)*0.006); };
  let agree=0, diff=0;
  const ev=(side,k)=>{ if(!k) return null; if(k.includes('-')){ const [p,q]=k.split('-'), A=n(es[side][p]), B=n(es[side][q]); return A==null||B==null?null:(A-B).toFixed(1); } return es[side][k]??null; };
  const byDef=lab=>(S.league==='nfl'||S.league==='cfb')&&/PASS YARDS/.test(lab);   // Fox net of sacks, ESPN gross: different on purpose
  let defn=0;
  const rows=x.stats.map(([lab,l,r])=>{ const fa=f.flip?r:l, fh=f.flip?l:r, k=M[lab], ea=ev('a',k), eh=ev('h',k), dz=byDef(lab);
    const ca=ea!=null?same(ea,fa):null, ch=eh!=null?same(eh,fh):null;
    if(!dz) [ca,ch].forEach(c=>{ if(c===true) agree++; else if(c===false) diff++; }); else if(ea!=null||eh!=null) defn++;
    const cell=(fv,ev,c)=>`<td><b class="mono">${esc(fv)}</b>${ev!=null?` <span class="fx-${dz&&!c?'def':c?'ok':'no'}" title="ESPN ${esc(ev)}">${c?'✓':'ESPN '+esc(ev)+(dz?' gross':'')}</span>`:''}</td>`;
    return `<tr><th>${esc(FOX_LAB[lab]||lab)}${/PASS YARDS/.test(lab)&&(S.league==='nfl'||S.league==='cfb')?' <small>(net of sacks)</small>':''}</th>${cell(fa,ea,ca)}${cell(fh,eh,ch)}</tr>`; }).join('');
  const st=x.standing&&x.standing.length===2?`<tr class="fx-st"><th>Standing</th><td>${esc(f.flip?x.standing[1]:x.standing[0])}</td><td>${esc(f.flip?x.standing[0]:x.standing[1])}</td></tr>`:'';
  const chk=agree+diff+defn?`<p class="fx-chk">${diff?`<b class="fx-no">${diff} number${diff===1?' differs':'s differ'} from ESPN</b>`:'<b class="fx-ok">✓ ESPN and Fox agree</b>'}${agree?` · ${agree} match${agree===1?'es':''}`:''}${defn?'. Passing yards: Fox takes sack yards out (the NFL’s official team number), ESPN’s pre-game number doesn’t, so those rows differ on purpose.':''}</p>`:'';
  return `<div class="fx"><h4>Season stats · Fox Sports <a href="${esc(x.url)}" target="_blank" rel="noopener">game page ↗</a></h4><table class="fx-t"><thead><tr><th></th><th>${esc(g.away.abbr||'')}</th><th>${esc(g.home.abbr||'')}</th></tr></thead><tbody>${rows}${st}</tbody></table>${chk}</div>`;
}
/* Dec 14 2026 (Kyle: "add all 3"): more team-stat sources in game details → Game tab, built on GitHub by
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
function torvikHTML(g){
  const C=loadSrc('cbbd'), T0=C?null:loadSrc('torvik'), D=C||T0; if(!D) return ''; const A=D.teams[String(g.away.id)], H=D.teams[String(g.home.id)]; if(!A&&!H) return '';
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
/* Dec 14 2026 (Kyle: "add sources for the best team stats"): NFL from nflverse play-by-play (data/nflverse.json) and NBA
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
/* Dec 14 2026 (Kyle: "Add MLS"): expected goals from American Soccer Analysis (data/asa_mls.json, scripts/team_sources.py). */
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
    if(p){ out.push(missDetailHTML(g,p)); out.push(modelDetailHTML(g,p)); out.push(infoATSHTML(g,p)); out.push(mlLineHTML(g,p)); out.push(sbPropsHTML(g)); }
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
  const topTitle=(lg=>lg==='nfl'||lg==='cfb'?'Starting QB · RB · WR · TE':lg==='nba'||lg==='cbb'?'2 offense · 2 defense':lg==='mlb'?'Starting pitcher · top 4 hitters':'Top players')(S.league);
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

/* ---------- hamburger menu (sport + tool tabs) ---------- */
function curLabel(){
  const L=LEAGUES[S.league]; if(L) return (MENU_ICON[S.league]||'')+' '+L.label;
  return {home:'\u{1F3E0} Home',parlay:'\u{1F9FE} Parlay',ufc:'\u{1F94A} UFC',pga:'⛳ PGA Tour',mv:'\u25A6 Multiview',arena:'\u25B6 Arena',fan:'\u{1F3C8} Fantasy',stars:'\u2605 Today',slip:slipTabLabel(),props:'\u25CE Props',lines:'\u2696 Line check',gsim:'\u{1F3B2} Game sim',match:'\u2694 Matchup',team:'Team',status:'\u{1F9EA} System status',odds:'\u{1F4C8} Season odds',bracket:'\u{1F3C6} Bracket',hist:'\u{1F4CA} Track record',bets:'\u{1F9FE} My bets'}[S.league]||'Menu';
}
function setCurLbl(){ const el=$('curlbl'); if(el) el.innerHTML=curLabel(); }
function setMenu(open){ const m=$('tabs'), b=$('menubtn'); if(!m||!b) return; m.hidden=!open; const sc=$('scrim'); if(sc) sc.hidden=!open; b.setAttribute('aria-expanded',String(open)); b.setAttribute('aria-label',open?'Close menu':'Open menu'); }
/* Dec 13 2026: desktop sidebar hide / pin (button at the top of the menu, or the [ key) */
if(store.get('sbh')==='1') document.documentElement.classList.add('sbh');
function sbhToggle(){ const on=!document.documentElement.classList.contains('sbh'); document.documentElement.classList.toggle('sbh',on); store.set('sbh',on?'1':'0'); setMenu(false); const m=$('tabs'); if(m&&typeof nxMenuHTML==='function'&&NX) m.innerHTML=nxMenuHTML(); }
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
  const t=e.target.closest('[data-l],[data-f],[data-more],[data-hl]'); if(!t) return;
  if(t.dataset.hl){ S.hLg=t.dataset.hl; renderHistory(); return; }
  if(t.dataset.l){ setMenu(false); if(t.dataset.l===S.league) return; S.league=t.dataset.l; store.set('league',S.league); S.token++; clearTimeout(S.timer); S.events=[]; S.date=null; S.week=null; S.wkDay=null; S.seasontype=null; S.weekNum=null; S.open.clear(); render(); openView(); }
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
  S.events=[]; S.wkDay=null; S.open.clear(); render(); loadBoard();
}
$('prev').onclick=()=>step(-1); $('next').onclick=()=>step(1);
$('today').onclick=()=>{S.wkDay=null;S.date=null;S.week=null;S.seasontype=null;S.events=[];S.open.clear();render();loadBoard();};
$('refresh').onclick=()=>{ if(S.league==='fan'){ loadFan(true); return; } if(S.league==='arena'){ loadArena(true); return; } if(S.league==='home'){ loadData().then(()=>loadHome(true)); return; } if(S.league==='status'){ S.stAt=0; loadStatus(); return; } if(S.league==='team'){ S.teamCtx=null; loadTeam(); return; } if(S.league==='match'){ renderMatch(); return; } if(S.league==='gsim'){ loadData().then(renderGsim); return; } if(S.league==='lines'){ loadData().then(renderLines); return; } if(S.league==='odds'||S.league==='bracket'){ S.xLoaded=0; openView(); return; } if(S.league==='ufc'){ loadUFC(); return; } if(S.league==='props'){ S.props.ctx=null;S.props.ctxKey=null;loadProps();return; } if(S.league==='hist'){S.hRows=null;loadData().then(loadHistory);return;} if(S.league==='stars'){loadData().then(loadStars);return;} if(S.league==='mv'){loadMV(true);return;} S.sum={};loadBoard();};
function wake(){ if(document.hidden) return; if(LEAGUES[S.league]&&(!S.last||Date.now()-S.last>20000)) loadBoard(); else if(S.league==='ufc'&&(!S.ufLast||Date.now()-S.ufLast>20000)) loadUFC(); else if(S.league==='pga'&&(!S.pgLast||Date.now()-S.pgLast>20000)) loadPGA(); else if(S.league==='stars'&&(!S.stLast||Date.now()-S.stLast>20000)) loadStars(); else if(S.league==='mv'&&(!S.mvLast||Date.now()-S.mvLast>15000)) loadMV(); else if(S.league==='slip'&&(!S.slipLast||Date.now()-S.slipLast>30000)) loadSlip(); }
document.addEventListener('visibilitychange',wake);
window.addEventListener('focus',wake);
window.addEventListener('pageshow',e=>{ if(e.persisted) wake(); });
setInterval(()=>{ if(document.hidden) return; if(LEAGUES[S.league]&&!S.busy&&S.last&&Date.now()-S.last>(S.events.some(g=>g.state==='in'||(g.state==='pre'&&g.date-Date.now()<90000&&Date.now()-g.date<3*36e5))?45000:150000)) loadBoard(); else if(S.league==='stars'&&S.stLast&&Date.now()-S.stLast>150000) loadStars(); else if(S.league==='mv'&&S.mvLast&&Date.now()-S.mvLast>(S.mvHot?45000:200000)) loadMV(); else if(S.league==='slip'&&S.slipLast&&Date.now()-S.slipLast>180000&&(S.slip.open.length||S.slip.legs.length)) loadSlip(); },15000);
setInterval(()=>{ if(S.league==='parlay'){ const u=$('upd'), tx=S.homeFlight?'Updating lines…':'Parlay builder'; if(u.textContent!==tx) u.textContent=tx; u.classList.toggle('busy',!!S.homeFlight); u.classList.remove('live'); return; } if(S.league==='home'){ const u=$('upd'); const a=S.home.t?Math.round((Date.now()-S.home.t)/1000):null; const tx=S.homeFlight?'Updating…':a==null?'Loading…':'Updated '+(a<60?'just now':Math.floor(a/60)+' min ago'); if(u.textContent!==tx) u.textContent=tx; u.classList.toggle('busy',!!S.homeFlight); u.classList.remove('live'); return; } if(S.league==='status'){ $('upd').textContent=S.stAt?'Checked '+new Date(S.stAt).toLocaleTimeString([], {hour:'numeric',minute:'2-digit'}):'System status'; return; } if(S.league==='match'||S.league==='team'){ $('upd').textContent=S.league==='team'&&S.team?S.team.name:'Matchup'; return; } if(S.league==='gsim'){ $('upd').textContent='Game simulator'; return; } if(S.league==='odds'||S.league==='bracket'){ $('upd').textContent=S.simUpd?'Simulated '+S.simUpd:'Season odds'; return; } if(S.league==='lines'){ $('upd').textContent=S.dataUpdated?'Picks updated '+S.dataUpdated:'Line check'; return; } if(S.league==='ufc'){ $('upd').textContent=S.ufBusy?'Loading fights…':(S.ufLast?'Updated '+new Date(S.ufLast).toLocaleTimeString([], {hour:'numeric',minute:'2-digit'}):'UFC'); return; } if(S.league==='hist'){ $('upd').textContent=S.hBusy?'Grading recent picks…':(S.dataUpdated?'Data updated '+S.dataUpdated:'Pick history'); return; } if(S.league==='stars'){ $('upd').textContent=S.stBusy?'Loading scores…':'★ Best Picks'; return; } if(S.league==='slip'){ $('upd').textContent='Play-money slip'; return; } if(S.league==='props'){ $('upd').textContent=S.props.busy?'Loading player…':'Player props'; return; } if(S.league==='mv'){ $('upd').textContent=S.mvLast?'Updated '+new Date(S.mvLast).toLocaleTimeString([], {hour:'numeric',minute:'2-digit',second:'2-digit'})+(S.mvHot?' · live every 20s':''):'Multiview'; return; } if(!S.last) return; const s=Math.max(0,Math.round((S.next-Date.now())/1000));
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
function splitCat(lg,pos,label){
  const L=String(label||'').toUpperCase(), p=String(pos||'').toUpperCase();
  if(lg==='nba'||lg==='cbb') return ({PTS:'pts',REB:'reb',AST:'ast','3PT':'tpm','3PM':'tpm',FG:'fgm',FGA:'fgm',FT:'ftm',STL:'stl',BLK:'blk',TO:'stl','PRA':'pts','P+R':'pts','P+A':'pts','R+A':'reb','STL+BLK':'stl'})[L]||null;
  if(lg==='mlb'){
    const pit=/PITCH|^P$|^SP$|^RP$/.test(p);
    return pit?({H:'off_hits',R:'off_runs',ER:'off_runs',HR:'off_hr',BB:'off_bb',K:'off_k',SO:'off_k'})[L]||null
              :({H:'hits_allowed',HR:'hr_allowed',R:'runs_allowed',RBI:'runs_allowed',BB:'bb_allowed',K:'k_per9',SO:'k_per9'})[L]||null;
  }
  if(lg==='nfl'||lg==='cfb'){
    const rush=/RUNNING ?BACK|FULLBACK|^RB$|^FB$/.test(p);
    // Dec 4 2026: game-log columns are now named by what they count (Props v2)
    const NAMED={'RUSH YDS':'rush_yds','CAR':'rush_yds','PASS YDS':'pass_yds','REC YDS':'pass_yds','PASS TD':'pass_td','REC TD':'pass_td','RUSH TD':'rush_td','ATT':'cmp','TGTS':lg==='cfb'?'rec':'cmp'};
    if(NAMED[L]) return NAMED[L];
    if(L==='YDS') return rush?'rush_yds':'pass_yds';
    if(L==='TD') return rush?'rush_td':'pass_td';
    if(L==='REC') return lg==='cfb'?'rec':'cmp';
    if(L==='CMP') return 'cmp';
    if(L==='CAR') return 'rush_yds';
    if(lg==='nfl'&&L==='SACK') return 'sack';
    if(lg==='nfl'&&(L==='INT'||L==='FUM')) return 'takeaway';
  }
  return null;
}
/* the grade for one stat against one defense, from the model's own per-category split */
function statGrade(lg,t,pos,label){
  const D=S.dsp&&S.dsp[lg]; if(!D||!t) return null;
  const cat=splitCat(lg,pos,label); if(!cat) return null;
  const key=lg==='nfl'?t.abbr:String(t.id||'');
  const e=D.teams[key]; const meta=D.cats&&D.cats[cat];
  if(!e||!e[cat]||!meta) return null;
  const r=e[cat].rank, n=D.n;
  const f=x=>Math.abs(x)>=10?(+x).toFixed(1):(+x).toFixed(2);
  return {g:dGrade(meta.lowerBetter?r:(n-r+1),n),rank:r,n,src:(HLG[lg]||String(lg).toUpperCase())+' model · '+meta.label,
    detail:`${f(e[cat].v)} vs a league average of ${f(meta.lg)}, over ${e.g} games`+(D.adjusted===false?' \u00b7 season rates, not schedule-adjusted':''),adj:true,stat:true,cat};
}
/* one grade per defense, from the best source available for that league */
function dGradeT(t,d){
  if(!t||!d) return null;
  if(t.m&&t.m.n) return {g:dGrade(t.m.rank,t.m.n),rank:t.m.rank,n:t.m.n,src:t.m.src,detail:t.m.detail,adj:true};
  if(t.aRank&&d.paceOn) return {g:dGrade(t.aRank,d.n),rank:t.aRank,n:d.n,src:'pace-adjusted',detail:`${t.pa.toFixed(1)} allowed per game at ${(t.pace*100).toFixed(0)}% of league pace`,adj:true};
  return {g:dGrade(t.rank,d.n),rank:t.rank,n:d.n,src:'points allowed',detail:`${t.pa.toFixed(1)} allowed per game`,adj:false};
}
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
  if(lg==='mlb'&&(role==='sp'||role==='pitcher')) return {anchor:[],cols:[['IP',['innings']],['ER',['earnedRuns']],['K',['strikeouts']],['BB',['walks']]]};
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
  const lg=S.league; const R=lg==='nba'?S.nbaRanks:lg==='cfb'?S.cfbRanks:lg==='cbb'?S.cbbRanks:null; if(!R||!R.teams) return '';
  const get=t=>(lg==='cfb'||lg==='cbb')?R.teams[String(t.id)]:R.teams[t.abbr]; const A=get(g.away), H=get(g.home); if(!A&&!H) return '';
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
    name='college football';
    rows=[rankRow('Power',A,H,'rank',n,t=>sg(t.rating))];
  }
  let gap='';
  if(A&&H){ const a=lg==='nba'?A.powerNow:A.rating, h=lg==='nba'?H.powerNow:H.rating; if(a!=null&&h!=null){ const d=h-a; gap=`<p class="vs-say"><b>${esc(d>=0?g.home.abbr:g.away.abbr)}</b> rates <b>${Math.abs(d).toFixed(1)} pts</b> better${lg==='nba'?' tonight':''}, before home field.</p>`; } }
  return `<div><h4>Your ${name} model · rank of ${n}</h4>${vsHTML(g,rows)}${gap}<p class="vs-note">${asof?`${asof} run. `:''}Longer bar = better. Small number = points vs an average team.</p></div>`;
}
/* Dec 18 2026 (Kyle: "add back the defensive and offensive matchups on the game cards"): each offense unit vs the
   other team's matching defense unit. Ranks are computed over every team in the source file (1 = best for that unit).
   Bar leans toward whoever has the edge: offense rank percentile minus defense rank percentile. */
const MU_SPEC={
  nfl:{src:'nflverse',by:'id',o:'offense',d:'defense',cred:'nflverse EPA',rows:[
    ['Pass',t=>t.off.pass,1,t=>t.def.pass,0,'EPA per dropback',1],['Run',t=>t.off.rush,1,t=>t.def.rush,0,'EPA per carry',1],
    ['Pass pro',t=>t.off.sack,0,t=>t.def.sack,1,'sack rate',0],['3rd down',t=>t.off.d3,1,t=>t.def.d3,0,'conversion %',0]]},
  cfb:{src:'cfbd',by:'id',o:'offense',d:'defense',cred:'CollegeFootballData EPA',rows:[
    ['Pass',t=>t.off.pass,1,t=>t.def.pass,0,'EPA per pass',1],['Run',t=>t.off.rush,1,t=>t.def.rush,0,'EPA per rush',1],
    ['Big plays',t=>t.off.expl,1,t=>t.def.expl,0,'explosiveness',0],['Finishing',t=>t.off.ppo,1,t=>t.def.ppo,0,'points per scoring chance',0]]},
  nba:{src:'nba4',by:'id',o:'offense',d:'defense',cred:'hoopR box scores',rows:[
    ['Scoring',t=>t.ortg,1,t=>t.drtg,0,'pts per 100',1],['Shooting',t=>t.efg,1,t=>t.efgD,0,'effective FG%',1],
    ['Turnovers',t=>t.tov,0,t=>t.tovD,1,'turnover rate',0],['Off. boards',t=>t.orb,1,t=>t.orbD,0,'off. rebound rate',0],['Free throws',t=>t.ftr,1,t=>t.ftrD,0,'FT per FGA',0]]},
  cbb:{src:'cbbd',by:'id',o:'offense',d:'defense',cred:'CollegeBasketballData',rows:[
    ['Scoring',t=>t.adjoe,1,t=>t.adjde,0,'adj. pts per 100',1],['Shooting',t=>t.ff&&t.ff.efg,1,t=>t.ff&&t.ff.efgD,0,'effective FG%',1],
    ['Turnovers',t=>t.ff&&t.ff.tov,0,t=>t.ff&&t.ff.tovD,1,'turnover rate',0],['Off. boards',t=>t.ff&&t.ff.orb,1,t=>t.ff&&t.ff.orbD,0,'off. rebound rate',0]]},
  nhl:{src:'moneypuck',by:'abbr',o:'offense',d:'defense',cred:'MoneyPuck',rows:[
    ['5-on-5 chances',t=>t.xgf60,1,t=>t.xga60,0,'xG per 60',1],['Danger shots',t=>t.hdf60,1,t=>t.hda60,0,'high-danger shots per 60',1],
    ['Power play',t=>t.ppxg60,1,t=>t.pkxga60,0,'PP xG vs PK xG allowed per 60',0]]},
  epl:{src:'soccer/epl/ratings',by:'id',o:'attack',d:'defense',cred:'your Premier League model',rows:[
    ['Goals',t=>t.att,1,t=>t.def,1,'model attack / defense rating',1]]},
  mls:{src:'soccer/mls/ratings',by:'id',o:'attack',d:'defense',cred:'your MLS model',rows:[
    ['Goals',t=>t.att,1,t=>t.def,1,'model attack / defense rating',1]]}
};
function muRank(D,key,get,hi){
  const c=D.__mu||(D.__mu={}); if(c[key]) return c[key];
  const xs=[], seen=new Set(); for(const [id,t] of Object.entries(D.teams)){ if(t&&t.cur===false) continue; const sig=JSON.stringify(t); if(seen.has(sig)) continue; seen.add(sig); let v=null; try{ v=get(t); }catch(e){} if(v!=null&&isFinite(v)) xs.push([id,+v]); }
  xs.sort((a,b)=>hi?b[1]-a[1]:a[1]-b[1]); const r={n:xs.length,rk:{}}; xs.forEach(([id],i)=>r.rk[id]=i+1); return c[key]=r;
}
function muHTML(g,compact){
  const lg=S.league, sp=MU_SPEC[lg]; if(!sp||!g||!g.away||!g.home) return '';
  const D=loadSrc(sp.src); if(!D||!D.teams) return '';
  const key=t=>sp.by==='abbr'?(D.teams[t.abbr]?t.abbr:MP_ALIAS[t.abbr]):String(t.id);
  const ka=key(g.away), kh=key(g.home), A=D.teams[ka], H=D.teams[kh]; if(!A||!H) return '';
  const pct=(r,n)=>n>1?(n-r)/(n-1):.5, fm=(v,s)=>v==null?'':s?(Math.abs(v)<5?(v>0?'+':'')+v.toFixed(2):v.toFixed(1)):(Math.abs(v)<5?v.toFixed(2):v.toFixed(1));
  const rows=compact?sp.rows.slice(0,2):sp.rows; let best=null;
  const side=(off,od,dn,ko,kd)=>{   // off = 'a'|'h' (team with the ball)
    const To=D.teams[ko], Td=D.teams[kd]; const oc=off==='a'?'away':'home', dc=off==='a'?'home':'away';
    const body=rows.map(([lab,go,ohi,gd,dhi,unit,signed],i)=>{
      const Ro=muRank(D,'o'+i,go,ohi), Rd=muRank(D,'d'+i,gd,dhi), ro=Ro.rk[ko], rd=Rd.rk[kd]; if(!ro||!rd) return '';
      const x=pct(ro,Ro.n)-pct(rd,Rd.n), ax=Math.abs(x), who=ax<0.15?'':x>0?od:dn, wc=x>0?oc:dc;
      if(ax>=0.15&&(!best||ax>best.ax)) best={ax,lab,who,ro,rd,od,dn,x,n:Ro.n};
      const L=x>=0?50:50+x*50, W=Math.max(2,ax*50);
      let vo=null,vd=null; try{ vo=go(To); vd=gd(Td); }catch(e){}
      const tip=`${od.abbr} ${sp.o} ${lab.toLowerCase()}: #${ro} of ${Ro.n} (${fm(vo,signed)} ${unit}) vs ${dn.abbr} ${sp.d}: #${rd} of ${Rd.n} (${fm(vd,signed)})`;
      return `<div class="mu-r" title="${esc(tip)}"><span class="mu-l">${esc(lab)}</span><span class="mu-k mu-${oc}">#${ro}${compact?'':`<small>${esc(fm(vo,signed))}</small>`}</span>`
        +`<span class="mu-b"><i class="mu-${wc}" style="left:${L.toFixed(1)}%;width:${W.toFixed(1)}%"></i><b></b></span>`
        +`<span class="mu-k mu-${dc}">#${rd}${compact?'':`<small>${esc(fm(vd,signed))}</small>`}</span>`
        +`<span class="mu-e${who?' mu-'+wc:''}">${who?`${esc(who.abbr)}${ax>=0.45?' ++':''}`:'even'}</span></div>`;
    }).join('');
    return body?`<div class="mu-g"><div class="mu-h"><span class="mu-${oc}">${esc(od.abbr)} ${sp.o}</span><span>vs</span><span class="mu-${dc}">${esc(dn.abbr)} ${sp.d}</span></div>${body}</div>`:'';
  };
  const a=side('a',g.away,g.home,ka,kh), h=side('h',g.home,g.away,kh,ka); if(!a&&!h) return '';
  const say=best?`<p class="mu-say">Biggest edge: <b>${esc(best.who.abbr)}</b> · `+(best.x>0?`${esc(best.od.abbr)} ${esc(best.lab.toLowerCase())} ${sp.o} #${best.ro} vs ${esc(best.dn.abbr)} ${sp.d} #${best.rd}`:`${esc(best.dn.abbr)} ${esc(best.lab.toLowerCase())} ${sp.d} #${best.rd} vs ${esc(best.od.abbr)} ${sp.o} #${best.ro}`)+'</p>':'<p class="mu-say">No big unit edges, evenly matched.</p>';
  let nMax=0; for(const k in D.__mu) nMax=Math.max(nMax,D.__mu[k].n);
  return `<div class="mu${compact?' mu-c':''}">${compact?'':'<h4>Matchups</h4>'}${a}${h}${say}${compact?'':`<p class="vs-note">Rank of ${nMax} by ${esc(sp.cred)}, season to date (1 = best unit). Small number = the stat. Bar leans to the side with the edge; ++ = big edge.</p>`}</div>`;
}
function rankHTML(g){
  return modelRankHTML(g)+powerOnlyHTML(g)+scoreRankHTML(g);
}
function scoreRankHTML(g){
  const lg=S.league; const d=S.def&&S.def[lg];
  if(!d||d.v!==3){ if(!S.defLoading){ S.defLoading=true; defense(lg).then(()=>{ S.defLoading=false; S.open.forEach(id=>repaint(id)); }).catch(()=>{ S.defLoading=false; S.defFail=lg; }); }
    return S.defFail===lg?'':'<div><h4>Scoring ranks</h4><p class="muted">Loading…</p></div>'; }
  const A=d.teams[g.away.id], H=d.teams[g.home.id];
  if(!A&&!H) return '';
  const unit=lg==='mlb'?'runs':'pts';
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
  if(lg==='mlb') o.sp=bp.map(t=>{const c=(t.statistics||[]).find(x=>x.type==='pitching'||(x.labels||[]).includes('IP')); if(!c) return null;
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
  const unit=lg==='mlb'?'runs':'pts';
  const avg=n>1?`<li>Avg score: ${esc(ab[A])} ${(pts[A]/n).toFixed(1)} – ${esc(ab[H])} ${(pts[H]/n).toFixed(1)} ${unit}</li>`:'';
  const dt=d=>new Date(d).toLocaleDateString('en-US',{month:'short',day:'numeric'});
  const row=m=>{const a=m.c.find(c=>c.ha==='away')||m.c[0], h=m.c.find(c=>c.ha==='home')||m.c[1]; const t=c=>c.win?`<b>${esc(c.abbr)} ${esc(c.score)}</b>`:`${esc(c.abbr)} ${esc(c.score)}`;
    return `<li><span class="muted">${dt(m.date)}</span> ${t(a)} ${m.neutral?'vs':'@'} ${t(h)}${m.neutral?' <span class="muted">(neutral)</span>':''}</li>`;};
  const shown=r.meets.slice(-5).reverse(); const lm=r.meets[n-1]; const L=r.last||{}; const extra=[];
  if(L.line&&L.line!=='EVEN'&&lg!=='mlb'){ const ats=h2hATS(L.line,lm); extra.push(`<li>Last meeting line: ${esc(L.line)}${ats?` · <b>${esc(ats)}</b>`:''}</li>`); }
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
  box.innerHTML=`<div class="panel">${out.join('')}</div>`;
  if($('propOut')) propCalc();
}
document.addEventListener('click',e=>{
  const t=e.target.closest('[data-player],[data-pname],[data-pteam],[data-pclose]'); if(!t) return;
  if(t.dataset.player){ const [lg,id,name,img]=t.dataset.player.split('|'); openPlayer({lg,id,name,img}); }
  else if(t.dataset.pname){ // open the player in the Props tab (exact ESPN id when Details has it, else a name search in this league)
    const n=t.dataset.pname, id=t.dataset.pid, lg=t.dataset.plg||S.league;
    S.league='props'; store.set('league','props'); S.token++; clearTimeout(S.timer); S.events=[]; S.date=null; S.week=null; S.wkDay=null; S.seasontype=null; S.weekNum=null; S.open.clear();
    render(); window.scrollTo(0,0);
    if(id&&LEAGUES[lg]) propOpen({lg,id:String(id),name:n,img:''}); else propFind(n,LEAGUES[lg]?lg:null); }
  else if(t.dataset.pteam){ const [lg,tm]=t.dataset.pteam.split('|'); $('sres').hidden=true;
    if(S.league!==lg){ S.league=lg; store.set('league',lg); S.token++; clearTimeout(S.timer); S.events=[]; S.date=null; S.week=null; S.wkDay=null; S.seasontype=null; S.weekNum=null; S.open.clear(); setQuery(tm); loadBoard(); }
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
const HLG={nfl:'NFL',cfb:'CFB',nba:'NBA',cbb:'CBB',mlb:'MLB',nhl:'NHL',epl:'EPL',mls:'MLS',ufc:'UFC'};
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
        if(!p) continue;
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
  return `<div class="tbl"><table class="btable"><thead><tr><th></th><th>Straight up</th><th>Hit</th><th>ATS</th><th>Hit</th></tr></thead><tbody>${row('Agree with Vegas',rs.filter(r=>r.vegas>=50))}${row('Disagree',rs.filter(r=>r.vegas<50))}${row('★ Best picks',rs.filter(r=>r.best),rs.filter(r=>r.best&&r.lg!=='nhl'))}</tbody></table></div>${rs.some(r=>r.best&&r.lg==='nhl')?'<p class="sub" style="margin:6px 0 0">★ ATS leaves out NHL: the puck-line pick is usually the other team +1.5, not the ★ team.</p>':''}`;
}
function clvTable(rows,clvStat){
  const lgs=Object.keys(HLG).filter(k=>rows.some(r=>r.lg===k&&r.clv!=null));
  const row=(lab,x)=>{const c=clvStat(x); if(!c.n) return ''; return `<tr><td>${lab}</td><td>${c.n}</td><td class="pct ${c.avg>0?'good':c.avg<0?'bad':''}">${(c.avg>=0?'+':'')+c.avg.toFixed(2)}</td><td>${c.b}–${c.e}–${c.w}</td><td class="pct">${pctTxt(c.beat)}</td></tr>`;};
  return `<div class="tbl"><table class="btable"><thead><tr><th></th><th>Games</th><th>Avg CLV</th><th>B–E–W</th><th>Beat %</th></tr></thead><tbody>${lgs.map(k=>row(HLG[k],rows.filter(r=>r.lg===k))).join('')}${row('★ Best picks',rows.filter(r=>r.best))}${row('Other picks',rows.filter(r=>!r.best))}</tbody></table></div><p class="sub" style="margin:6px 0 0">B–E–W = beat, even, worse than the close. Beat % leaves out games where the line didn't move.</p>`;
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
  const y=v=>H-18-(v-lo)/(hi-lo)*(H-30);
  const lineFor=k=>pts.map((p,i)=>p[k]!=null?`${x(i).toFixed(1)},${y(p[k]).toFixed(1)}`:null).filter(Boolean).join(' ');
  const first=pts[0], last=pts[pts.length-1];
  const seasonPct=sorted.length?sorted.filter(r=>r.res==='W').length/sorted.length:null;
  const delta=(last.actual!=null&&seasonPct!=null)?(last.actual-seasonPct)*100:null;
  const trendTxt=delta==null?'':Math.abs(delta)<1.5?'right at the season average':delta>0?`\u{1F525} running ${delta.toFixed(0)} pts above season avg`:`\u{1F9CA} running ${Math.abs(delta).toFixed(0)} pts below season avg`;
  const fmtD=d=>new Date(d+'T12:00:00').toLocaleDateString([],{month:'numeric',day:'numeric'});
  const lastTxt=last.actual!=null?`${(last.actual*100).toFixed(0)}%`:'';
  const firstTxt=first.actual!=null?`${(first.actual*100).toFixed(0)}%`:'';
  return `<div class="panel"><h3>Trend</h3><p class="sub">Actual hit rate vs the model's own predicted win %, rolled over its last ${win} graded dates. Shows whether the model's running hot or cold lately, not just the season average.</p>
  <svg class="trendsvg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
    <polyline class="exp" points="${lineFor('expected')}"/>
    <polyline class="act" points="${lineFor('actual')}"/>
    <text class="tpt" x="2" y="${Math.max(12,y(first.actual)-8)}">${firstTxt}</text>
    <text class="tpt" x="${W-2}" y="${Math.max(12,y(last.actual)-8)}" text-anchor="end">${lastTxt}</text>
  </svg>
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
    const ats=a?`ATS ${a.w}–${a.l} (${a.pct}%)`:'';
    const mv=c&&c.beat_pct!=null?`line moved toward pick <b class="${c.z>=1.96?'good':''}">${c.beat_pct}%</b> (${c.beat}–${c.lost})`:'';
    const tl=e.totals?` · total leans since Dec 12: ${e.totals.w}–${e.totals.l}`:'';
    const lv=r&&r.live&&(r.live.w+r.live.l)?` <span class="muted">· live ★ since Dec 12: ${r.live.w}–${r.live.l} (${r.live.pct}%)</span>`:'';
    const verdict=r&&r.status==='off'?`<b class="bad">★ switched off</b> <span class="muted">· ${esc(r.off_reason||'')}</span>`:r?`<b class="good">★ ${r.gap_min}+ pts off the line: ${r.ats.w}–${r.ats.l} ATS (${r.status})</b>${lv}${r.past?` <span class="muted">· past seasons, ${r.past.gap_min}+ pt gap at the close: ${r.past.pct}% (${r.past.w+r.past.l} games)</span>`:''}`:(c&&c.z>=1.96?'Line moves its way, but no ATS edge yet':'<span class="muted">Market-level: no edge shown yet</span>');
    const el=e.early_line&&e.early_line.ats?(x=>`<div class="muted">Earlier line, ${esc(x.line)}: ATS ${x.ats.w}–${x.ats.l} (${x.ats.pct}%)${x.clv&&x.clv.beat_pct!=null?` · moved toward pick ${x.clv.beat_pct}%`:''}${x.by_gap&&x.by_gap['5']?` · 5+ pt gap ${x.by_gap['5'].w}–${x.by_gap['5'].l}`:''}</div>`)(e.early_line):'';
    const bt=e.backtest&&e.backtest.ats?`<div class="muted">Past seasons (walk-forward, ${esc(e.backtest.line||'close')}): ATS ${e.backtest.ats.pct}% over ${e.backtest.games.toLocaleString()} games${e.backtest.su_model!=null?` · right ${e.backtest.su_model}% vs Vegas fav ${e.backtest.su_vegas}%`:''}</div>`:'';
    return `<div class="mk-row"><div><b>${esc(HLG[k]||k.toUpperCase())}</b> <span class="muted">· ${e.n} games · right ${fmt(e.acc_model,1)}% vs Vegas fav ${fmt(e.acc_market,1)}%</span></div>
      <div class="muted">Win % ${prob}${ats?' · '+ats:''}${mv?' · '+mv:''}${tl}</div>${el}${bt}<div>${verdict}</div></div>`; };
  const op=S.histOpen&&S.histOpen.mkt===false?'':' open';
  return `<details class="panel hdeet" data-hs="mkt"${op}><summary><div><h3>Model vs market</h3><p class="sub">The real scorecard. Break-even against the spread is ${E.break_even}%.</p></div></summary><div class="dbody">
    <div class="mk-list">${order.map(row).join('')}</div>
    <p class="sub" style="margin-top:8px">Win % vs market compares how well-calibrated the percentages are (log loss) against the no-vig Vegas %. Every pick's % on the board is now the market's % nudged by the model only as much as its record earns (${order.filter(k=>k!=='ufc').map(k=>`${HLG[k]||k} ${Math.round(100*(E.leagues[k].w_use||0))}%`).join(', ')}; UFC: the line plus 26% of the model's lean, fit on 2,765 past fights). ★ marks only a model-vs-line gap that has beaten the spread at the pick-time number (UFC: 4+ pts over the line, graded straight up), and it only counts as proven when this season plus past seasons' backtests clear break-even too; "testing" until it has 150+ games and clears break-even with 95% confidence. Updated ${esc(String(E.updated||'').slice(0,10))}.</p></div></details>`;
}
/* ---------- Dec 12 2026: the fun stuff - badges, pretend bankroll, Bad Beat Hall of Fame, Robbery of the Week ---------- */
const THIN={nba:2,cbb:2,nfl:3,cfb:3,nhl:1,mlb:1,ufc:0};   // "lost by a whisker": a bucket, a field goal, one goal or run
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
  <details class="panel hdeet" data-hs="bankroll"${op('bankroll')}><summary><div><h3>\u{1F4B8} Pretend bankroll</h3><p class="sub">$10 on every pick${lo!=null?` · ✓ best ${$(lo)}`:''}${lv!=null?` · value ★ ${$(lv)}`:''}</p></div></summary><div class="dbody">
    ${chart}<p class="muted" style="font-size:12px"><span style="color:var(--accent)">━</span> ✓ best picks (moneyline at the no-vig Vegas price less a typical 4.5% vig, ${bk.old.length} picks) · <span style="color:var(--good,#2e9e5b)">━</span> value ★ since Dec 12 (spread at −110, ${bk.val.length} picks). Pretend money, for fun: the prices are estimates, not what a book paid.</p></div></details>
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
  const tiles=tile('Overall',recCell(tot),pctTxt(tot.pct)+' · '+tot.n+' picks')+tile('★ Value picks',vr.n?`${vr.w}\u2013${vr.l}`:'0\u20130',vr.n?pctTxt(vr.pct)+' ATS · break-even 52.4%':'ATS · started Dec 12')+tile('✓ Best picks',recCell(old),pctTxt(old.pct)+' straight up')+tile('Last 10',recCell(last10),pctTxt(last10.pct))+(clvR.n?tile('Closing-line value',(clvR.avg>=0?'+':'')+clvR.avg.toFixed(2),`beat close ${pctTxt(clvR.beat)} · ${clvR.n} games`):'');
  const bRow=(label,rs)=>{ const r=rec(rs); if(!r.n) return `<tr><td>${label}</td><td>—</td><td>—</td><td>—</td><td class="barcell"></td></tr>`;
    const hit=r.pct*100, ex=r.exp*100, cls=hit>=ex-0.5?'good':'bad';
    return `<tr><td>${label}</td><td>${recCell(r)}</td><td class="pct ${cls}">${hit.toFixed(0)}%</td><td class="pct">${ex.toFixed(0)}%</td><td class="barcell"><div class="hbar" title="Hit ${hit.toFixed(1)}% vs expected ${ex.toFixed(1)}%"><i class="${cls}" style="width:${hit}%"></i><b style="left:calc(${Math.min(ex,99.5)}% - 1px)"></b></div></td></tr>`; };
  const bucketTable=(rs)=>`<div class="tbl"><table class="btable"><thead><tr><th>Model win %</th><th>Record</th><th>Hit</th><th>Expected</th><th></th></tr></thead><tbody>${BUCKETS.map(([lo,hi,lab])=>bRow(lab,rs.filter(r=>r.win>=lo&&r.win<hi))).join('')}</tbody></table></div><div class="legend"><span>Actual hit rate (green = beating the model's own %, red = below)</span><span class="exp">Expected, from the model's average win %</span></div>`;
  const sportTable=`<div class="tbl"><table class="btable"><thead><tr><th>Sport</th><th>All picks</th><th>Hit</th><th>★ Value ATS</th><th>Hit</th></tr></thead><tbody>${Object.keys(HLG).filter(k=>all.some(r=>r.lg===k)).map(k=>{const a=rec(all.filter(r=>r.lg===k)),b=starRec(all.filter(r=>r.lg===k));return `<tr><td>${HLG[k]}</td><td>${recCell(a)}</td><td class="pct">${pctTxt(a.pct)}</td><td>${b.n?`${b.w}\u2013${b.l}`:'—'}</td><td class="pct">${b.n?pctTxt(b.pct):''}</td></tr>`}).join('')}</tbody></table></div>`;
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
      <div><h4 class="sh">✓ Best picks by win %</h4><p class="sub">High-confidence straight-up picks, mostly favorites (they were the ★ through Dec 11).</p>${bucketTable(rows.filter(r=>r.bestOld))}</div>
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
  const get=u=>fetch(u,{cache:'no-cache'}) /* revalidate with ETag: only changed files re-download */.then(r=>{ if(!r.ok) throw new Error(r.status); return r.json(); }).then(j=>{ S.dataFail.delete(u); return j; }).catch(e=>{ S.dataFail.add(u); console.warn('Could not load '+u,e); return null; });
  const [p,hj,nr,br,cr,kr,nd,kd,bd,fd,md,ml,uh,ln,ij,ps,ev]=await Promise.all([get('data/picks.json'),Promise.resolve(null) /* history.json loads after first paint, below */,get('data/nfl_ranks.json'),get('data/nba_ranks.json'),get('data/cfb_ranks.json'),get('data/cbb_ranks.json'),get('data/nfl_dsplits.json'),get('data/cbb_dsplits.json'),get('data/nba_dsplits.json'),get('data/cfb_dsplits.json'),get('data/mlb_dsplits.json'),get('data/moneyline.json'),get('data/ufc_history.json'),
    get('data/lines.json'),get('data/injuries.json'),get('data/pick_seen.json'),get('data/model_eval.json')]);   // Dec 12 2026: one batch (was two in a row)
  if(uh&&Array.isArray(uh.rows)){ S.ufcHist=uh; S.hRows=null; S._heatRows=null; }
  loadKalshi();
  { if(ln&&ln.games) S.lines=ln.games; if(ij) S.inj=ij; if(ps&&ps.seen) S.pickSeen=ps.seen; if(ev&&ev.leagues) S.evalJson=ev; }
  if(nr&&nr.teams) S.nflRanks=nr; if(br&&br.teams) S.nbaRanks=br; if(cr&&cr.teams) S.cfbRanks=cr; if(kr&&kr.teams) S.cbbRanks=kr;
  if(ml&&ml.games) S.moneyline=ml;
  S.dsp=S.dsp||{}; if(nd&&nd.teams) S.dsp.nfl=nd; if(kd&&kd.teams) S.dsp.cbb=kd; if(bd&&bd.teams) S.dsp.nba=bd; if(fd&&fd.teams) S.dsp.cfb=fd; if(md&&md.teams) S.dsp.mlb=md;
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
    B.games.forEach((p,i)=>{ if(String(p.date).replace(/-/g,'')<today) return; out.push({lg,i,p,key:lg+'|'+(p.id||i)}); have.add(lg+'|'+nrm(p.away)+'|'+nrm(p.home)); }); }
  const L=S.lines||{};
  for(const k in L){ const r=L[k], lg=k.split('|')[0]; if(!LEAGUES[lg]||r.state==='post'||r.state==='in') continue;
    const day=isoDay(r.date); if(!day||day.replace(/-/g,'')<today||new Date(r.date)<now) continue;
    const names=(r.an||[r.away]).concat(r.hn||[r.home]);
    if([...have].some(h=>{ const [l,a,hh]=h.split('|'); return l===lg&&(r.an||[r.away]).some(n=>nrm(n)===a)&&(r.hn||[r.home]).some(n=>nrm(n)===hh); })) continue;
    const ra=lcRating(lg,r.away), rh=lcRating(lg,r.home); if(ra==null||rh==null) continue;
    const last=r.s&&r.s.length?r.s[r.s.length-1]:null, hs=last?last[1]:null, tot=last?last[2]:null;
    const M=rh-ra+(LC_HFA[lg]||0), sd=(LC_SD[lg]||LC_SD.nfl).m;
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
  box.innerHTML=`<div class="panel"><p style="margin:0 0 8px;display:flex;justify-content:space-between"><button class="linkbtn" type="button" data-lcback="1">\u2190 All games</button><button class="linkbtn" type="button" data-gsgo="${esc(L.key)}">\u{1F3B2} Simulate this game</button></p>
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
const MENU_ICON={nfl:'\u{1F3C8}',cfb:'\u{1F3C8}',nba:'\u{1F3C0}',cbb:'\u{1F3C0}',mlb:'⚾',nhl:'\u{1F3D2}',epl:'⚽',mls:'⚽'};
function menuHTML(){
  if(NX) return nxMenuHTML();
  const mo=new Date().getMonth()+1;
  const off={nfl:mo>=3&&mo<=8,cfb:mo>=2&&mo<=7,nba:mo>=7&&mo<=9,cbb:mo>=5&&mo<=10,mlb:mo>=11||mo<=2,nhl:mo>=7&&mo<=9,epl:mo>=6&&mo<=7,mls:mo<=2};
  const item=(l,icon,label,sub,extra)=>`<button class="tab${['nfl','cfb','nba','cbb','mlb','nhl','epl','mls','ufc','pga'].includes(l)?'':' hist-tab'}" role="tab" type="button" data-l="${l}" aria-selected="${S.league===l}"><span class="mi">${icon}</span><span class="ml">${label}${extra||''}</span>${sub?`<span class="ms">${sub}</span>`:''}</button>`;
  const grp=(t,sub)=>`<div class="mgrp">${t}${sub?`<em>${sub}</em>`:''}</div>`;
  const slipN=S.slip&&S.slip.legs?S.slip.legs.length:0, mvN=S.mv?S.mv.length:0;
  return item('home','\u{1F3E0}','Home','Today, this week & big updates')
    +grp('Games','scores, picks & details')
    +Object.entries(LEAGUES).map(([k,v])=>item(k,MENU_ICON[k]||'',v.label,off[k]?'Off-season':'',heatIcon(k))).join('')
    +item('ufc','\u{1F94A}','UFC','')
    +item('pga','⛳','PGA Tour','Live leaderboard')
    +item('stars','★','Today’s best','★ value picks + ✓ best picks')
    +item('mv','▦','Multiview','Several games at once',mvN?` <span class="mvn">${mvN}</span>`:'')
    +grp('Analyze','check a number before a game')
    +item('lines','⚖','Line check','Test a spread or total')
    +item('gsim','\u{1F3B2}','Game sim','Play a game 10,000 times')
    +item('match','⚔','Matchup','Any two teams')
    +item('props','◎','Player props','Game logs vs a prop line')
    +item('parlay','\u{1F9FE}','Parlay builder','ML, spreads, totals & props',S.pb&&S.pb.legs.length?` <span class="mvn">${S.pb.legs.length}</span>`:'')
    +`<a class="tab hist-tab" role="tab" href="https://kfarris85.github.io/streak-board/" target="_blank" rel="noopener"><span class="mi">\u{1F525}</span><span class="ml">Streak board ↗</span><span class="ms">Player prop streaks · opens in a new tab</span></a>`
    +grp('Season','the bigger picture')
    +item('odds','\u{1F4C8}','Season odds','Playoffs, seeds, titles')
    +item('bracket','\u{1F3C6}','Brackets','CFP & March Madness')
    +grp('Track','how the picks are doing')
    +item('hist','\u{1F4CA}','Track record','Results & model vs Vegas')
    +item('bets','\u{1F9FE}','My bets','Real bets, profit, ROI')
    /* Dec 4 2026: Play-money slip tab removed from the menu (SLIP_OFF) */
    +item('status','\u{1F9EA}','System status','Are the models & data running?',S.stWorst?` <span class="st-dot ${S.stWorst}"></span>`:'')
    +`<button class="tab hist-tab" type="button" data-nxon="1"><span class="mi">✨</span><span class="ml">Try the new design</span><span class="ms">Preview · switch back any time</span></button>`;
}
const XLG={nfl:'NFL',cfb:'College FB',nba:'NBA',cbb:'College BB',mlb:'MLB'};
function linesFor(lg,id,away,home){
  const L=S.lines||{}; if(id&&L[lg+'|'+id]) return L[lg+'|'+id];
  for(const k in L){ if(!k.startsWith(lg+'|')) continue; const r=L[k];
    const hit=(names,t)=>(names||[]).some(n=>[t.abbr,t.name,t.short,t.loc,t.full].some(v=>v&&nrm(v)===nrm(n)));
    if(hit(r.an||[r.away],away)&&hit(r.hn||[r.home],home)) return r; }
  return null;
}
function stepSVG(series,fmt){
  // series: [{pts:[[t,v]],cls}] -> step chart with first/last labels
  const all=series.flatMap(s=>s.pts); if(all.length<1) return '';
  const W=320,H=96,pl=36,pr=8,pt=8,pb=18; let t0=Math.min(...all.map(p=>p[0])), t1=Math.max(...all.map(p=>p[0])); if(t1===t0) t1=t0+3600;
  t1=Math.max(t1,Math.floor(Date.now()/1000)); let v0=Math.min(...all.map(p=>p[1])), v1=Math.max(...all.map(p=>p[1])); if(v1-v0<1){v0-=0.5;v1+=0.5;}
  const x=t=>pl+(t-t0)/(t1-t0)*(W-pl-pr), y=v=>pt+(v1-v)/(v1-v0)*(H-pt-pb);
  const path=pts=>{ let d=''; pts.forEach((p,i)=>{ d+=i?` H${x(p[0]).toFixed(1)} V${y(p[1]).toFixed(1)}`:`M${x(p[0]).toFixed(1)} ${y(p[1]).toFixed(1)}`; }); return d+` H${x(t1).toFixed(1)}`; };
  const dt=t=>new Date(t*1000).toLocaleString([], {month:'numeric',day:'numeric',hour:'numeric'});
  return `<svg class="lp-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Line history"><line class="gr" x1="${pl}" x2="${W-pr}" y1="${y(v1)}" y2="${y(v1)}"/><line class="gr" x1="${pl}" x2="${W-pr}" y1="${y(v0)}" y2="${y(v0)}"/>
    <text x="2" y="${y(v1)+4}">${fmt(v1)}</text><text x="2" y="${y(v0)+4}">${fmt(v0)}</text><text x="${pl}" y="${H-3}">${dt(t0)}</text><text x="${W-pr}" y="${H-3}" text-anchor="end">now</text>
    ${series.map(s=>s.pts.length?`<path class="${s.cls}" d="${path(s.pts)}"/>`:'').join('')}</svg>`;
}
function linePathHTML(lg,r){
  if(!r||!r.s||!r.s.length) return '';
  const sp=r.s.filter(p=>p[1]!=null).map(p=>[p[0],p[1]]), tt=r.s.filter(p=>p[2]!=null).map(p=>[p[0],p[2]]);
  const f=v=>(v>0?'+':'')+(+v).toFixed(1);
  const sum=(a,lab,fm)=>a.length?`${lab} ${fm(a[0][1])} → ${fm(a[a.length-1][1])}`:'';
  return `<div><h4>Line movement · tracked every 15 min</h4>
    ${sp.length?`<p class="sub" style="margin:0 0 2px">${esc(r.home)} spread: ${sum(sp,'',f)}${sp.length>1&&sp[sp.length-1][1]!==sp[0][1]?` (${Math.abs(sp[sp.length-1][1]-sp[0][1]).toFixed(1)} pts toward ${esc(sp[sp.length-1][1]<sp[0][1]?r.home:r.away)})`:' (no change)'}</p>${stepSVG([{pts:sp,cls:'ln'}],f)}`:''}
    ${tt.length?`<p class="sub" style="margin:6px 0 2px">Total: ${sum(tt,'',v=>(+v).toFixed(1))}${tt.length>1&&tt[tt.length-1][1]!==tt[0][1]?` (${tt[tt.length-1][1]>tt[0][1]?'up':'down'} ${Math.abs(tt[tt.length-1][1]-tt[0][1]).toFixed(1)})`:' (no change)'}</p>${stepSVG([{pts:tt,cls:'ln2'}],v=>(+v).toFixed(1))}`:''}
    <p class="lc-note">First point = when the tracker first saw this game, not necessarily the true opening line.</p></div>`;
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
  const seen=S.pickSeen[`${lg}|${p.id||''}|${p.away}|${p.home}|${p.date}`]; if(!seen) return [];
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
    ${bs.length?`<div>★ Value picks <b>${bw}–${bs.length-bw}</b> ATS</div>`:''}${clv!=null?`<div>Closing-line value <b>${clv>=0?'+':''}${clv.toFixed(2)}</b></div>`:''}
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
  let y=490; if(d.bw+d.bl){ T(`★ Value picks ${d.bw}–${d.bl}`,y,48); y+=70; }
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
function renderOdds(){
  const box=$('hist'), X=S.sim; S.odLg=S.odLg||'nfl';
  if(!X){ box.innerHTML='<div class="panel"><p class="muted" style="margin:0">Season odds appear after the nightly "Season Sim & Ratings" run.</p></div>'; return; }
  const lgs=['nfl','nba','cbb'].filter(k=>X[k]); if(!lgs.includes(S.odLg)) S.odLg=lgs[0];
  const chips=`<div class="hchips" style="margin-bottom:8px">${lgs.map(k=>`<button class="fchip" type="button" data-odlg="${k}" aria-pressed="${k===S.odLg}">${XLG[k]}</button>`).join('')}</div>`;
  let body='';
  if(S.odLg==='nfl'){ const d=X.nfl; const divs=[...new Set(d.teams.map(t=>t.div))].sort();
    body=`<p class="sub">${d.season} · ${d.gamesLeft} games left · ${X.runs.toLocaleString()} simulations</p>`+divs.map(v=>`<h4 class="od-h">${esc(v)}</h4><table class="od-tbl"><thead><tr><th>Team</th><th>W now</th><th>Proj W</th><th>Division</th><th>Playoffs</th><th>#1 seed</th></tr></thead><tbody>${d.teams.filter(t=>t.div===v).sort((a,b)=>b.wins-a.wins).map(t=>`<tr><td><b>${esc(t.team)}</b></td><td>${t.w}</td><td>${t.wins}</td><td>${odP(t.divWin)}</td><td>${odP(t.playoff)}</td><td>${odP(t.seed1)}</td></tr>`).join('')}</tbody></table>`).join('')+`<p class="lc-note">${esc(d.note)}</p>`; }
  else if(S.odLg==='nba'){ const d=X.nba;
    body=`<p class="sub">${esc(d.season)} · ${d.gamesLeft} games left · ${X.runs.toLocaleString()} simulations</p>`+['East','West'].map(c=>`<h4 class="od-h">${c}</h4><table class="od-tbl"><thead><tr><th>Team</th><th>W-L</th><th>Proj W</th><th>Top 6</th><th>Play-in</th><th>#1 seed</th></tr></thead><tbody>${d.teams.filter(t=>t.conf===c).sort((a,b)=>b.wins-a.wins).map(t=>`<tr><td><b>${esc(t.team)}</b></td><td>${t.w}-${t.l}</td><td>${t.wins}</td><td>${odP(t.top6)}</td><td>${odP(t.playin)}</td><td>${odP(t.seed1)}</td></tr>`).join('')}</tbody></table>`).join('')+`<p class="lc-note">${esc(d.note)}</p>`; }
  else { const d=X.cbb; const confs=d.conferences.map(c=>c.conf); S.odConf=confs.includes(S.odConf)?S.odConf:confs[0];
    const c=d.conferences.find(x=>x.conf===S.odConf);
    body=`<p class="sub">${esc(d.season)} · conference regular-season title</p><p style="margin:6px 0"><select id="odConf">${confs.map(x=>`<option${x===S.odConf?' selected':''}>${esc(x)}</option>`).join('')}</select></p>
      <table class="od-tbl"><thead><tr><th>Team</th><th>Conf W-L</th><th>Proj conf W</th><th>Title (incl. tie)</th><th>Outright</th></tr></thead><tbody>${c.teams.map(t=>`<tr><td><b>${esc(t.team)}</b></td><td>${t.cw}-${t.cl}</td><td>${t.projW} of ${t.confGames}</td><td>${odP(t.title)}</td><td>${odP(t.outright)}</td></tr>`).join('')}</tbody></table><p class="lc-note">${esc(d.note)}</p>`; }
  box.innerHTML=`<div class="panel"><h3 style="margin:0 0 6px">Season odds</h3>${chips}${body}<p class="lc-note">Statistical simulation from your model ratings, not betting advice. College football: the regular season is over, so no sim this year.</p></div>`;
}
function myBk(){ try{ return JSON.parse(store.get('bkMine')||'{}')||{}; }catch(e){ return {}; } }
function renderBracket(){
  const box=$('hist'), B=S.bk; const which=S.bkWhich||(S.cfp?'cfp':'ncaa');
  const tog=`<div class="hchips" style="margin:0 0 10px"><button class="fchip" type="button" data-bkw="cfp" aria-pressed="${which==='cfp'}">\u{1F3C8} College Football Playoff</button><button class="fchip" type="button" data-bkw="ncaa" aria-pressed="${which==='ncaa'}">\u{1F3C0} March (NCAA)</button></div>`;
  if(which==='cfp'){ renderCFP(tog); return; }
  setTimeout(()=>{ const h=box.querySelector('.panel'); if(h&&!h.querySelector('[data-bkw]')) h.insertAdjacentHTML('afterbegin',tog); },0);
  if(!B||!B.teams){ box.innerHTML='<div class="panel"><p class="muted" style="margin:0">The bracket appears after the nightly "Season Sim & Ratings" run.</p></div>'; return; }
  const T={}; B.teams.forEach(t=>T[t.id]=t); const mine=myBk(); S.bkReg=S.bkReg||B.regions[0];
  const chips=`<div class="hchips" style="margin-bottom:8px">${B.regions.map(r=>`<button class="fchip" type="button" data-bkreg="${esc(r)}" aria-pressed="${r===S.bkReg}">${esc(r)}</button>`).join('')}<button class="fchip" type="button" data-bkreg="odds" aria-pressed="${S.bkReg==='odds'}">Title odds</button></div>`;
  let body='';
  if(S.bkReg==='odds'){
    const rows=[...B.teams].sort((a,b)=>b.champ-a.champ).slice(0,32);
    body=`<p class="sub">Tap a team to make it your champion or your Final Four pick for its region.</p><table class="od-tbl"><thead><tr><th>Team</th><th>R32</th><th>S16</th><th>E8</th><th>F4</th><th>Title</th></tr></thead><tbody>${rows.map(t=>`<tr><td><button class="linkbtn" type="button" data-bkpick="${esc(t.id)}"><b>${t.seed}</b> ${esc(t.team)}</button> <span class="muted">${esc(t.region)}</span>${mine.champ===t.id?' \u{1F3C6}':''}${mine['f4_'+t.region]===t.id?' ✔':''}</td><td>${odP(t.r32)}</td><td>${odP(t.s16)}</td><td>${odP(t.e8)}</td><td>${odP(t.f4)}</td><td>${odP(t.champ)}</td></tr>`).join('')}</tbody></table>`;
  } else {
    const ri=B.regions.indexOf(S.bkReg), base=ri*16;
    const col=(ids,lab)=>`<div class="bk-col"><div class="muted" style="font-size:11px">${lab}</div>${ids.map(id=>{const t=T[id]; return `<div class="bk-t${mine['f4_'+S.bkReg]===id||mine.champ===id?' bk-me':''}"><b>${t.seed}</b>${esc(t.team)}</div>`;}).join('')}</div>`;
    const r0=B.slots.slice(base,base+16);
    const pk=k=>B.modelPicks[k].slice(ri*(8>>k),ri*(8>>k)+(8>>k));
    body=`<p class="sub">Model picks the higher-rated team every game. Highlighted = your picks.</p><div class="bk-reg">${col(r0,'Round of 64')}${col(pk(0),'Round of 32')}${col(pk(1),'Sweet 16')}${col(pk(2),'Elite 8')}${col(pk(3),'Final Four')}</div>
      <table class="od-tbl" style="margin-top:10px"><thead><tr><th>${esc(S.bkReg)}</th><th>S16</th><th>F4</th><th>Title</th></tr></thead><tbody>${r0.map(id=>T[id]).sort((a,b)=>b.f4-a.f4).map(t=>`<tr><td><button class="linkbtn" type="button" data-bkpick="${esc(t.id)}"><b>${t.seed}</b> ${esc(t.team)}</button></td><td>${odP(t.s16)}</td><td>${odP(t.f4)}</td><td>${odP(t.champ)}</td></tr>`).join('')}</tbody></table>`;
  }
  const f4=B.regions.map(r=>mine['f4_'+r]).filter(Boolean).map(id=>T[id]).filter(Boolean);
  const allF4=f4.length===4?f4.reduce((p,t)=>p*t.f4/100,1):null, ch=mine.champ&&T[mine.champ];
  const you=`<div class="lc-card" style="margin-top:10px"><h4>Your bracket</h4>${f4.length?`<div>Final Four: ${f4.map(t=>`<b>${esc(t.team)}</b> (${t.f4}%)`).join(', ')}</div>`:'<div class="muted">No Final Four picks yet.</div>'}
    ${allF4!=null?`<div>Chance all four make it: <b>${(100*allF4).toFixed(2)}%</b></div>`:''}${ch?`<div>Champion: <b>${esc(ch.team)}</b> · model gives ${ch.champ}%</div>`:''}
    <p style="margin:6px 0 0"><button class="linkbtn" type="button" data-bkclear="1">Clear my picks</button></p></div>`;
  box.innerHTML=`<div class="panel"><h3 style="margin:0 0 4px">NCAA tournament${B.projected?' · projected field':''}</h3>${chips}${body}${you}<p class="lc-note">${esc(B.note)}</p></div>`;
}
document.addEventListener('click',e=>{
  const t=e.target.closest('[data-odlg],[data-bkreg],[data-bkpick],[data-bkclear],[data-rcimg]'); if(!t) return;
  if(t.dataset.rcimg){ reportCardPNG(); return; }
  if(t.dataset.odlg){ S.odLg=t.dataset.odlg; renderOdds(); return; }
  if(t.dataset.bkreg){ S.bkReg=t.dataset.bkreg; renderBracket(); return; }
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
  const mx=Math.max(...bins.map(b=>b.n)), W=320, H=150, pb=18, bwpx=W/bins.length;
  const X=v=>(v-lo)/(hi-lo)*W;
  return `<svg class="gs-hist" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Simulated final margins">${bins.map((b,i)=>{const h=(H-pb-6)*b.n/mx; return `<rect class="${b.x+bw/2>0?'h':'a'}" x="${(i*bwpx+0.5).toFixed(1)}" y="${(H-pb-h).toFixed(1)}" width="${(bwpx-1).toFixed(1)}" height="${h.toFixed(1)}"/>`;}).join('')}
    <line x1="${X(0)}" x2="${X(0)}" y1="0" y2="${H-pb}"/>${R.mk!=null&&R.mk>lo&&R.mk<hi?`<line x1="${X(R.mk)}" x2="${X(R.mk)}" y1="0" y2="${H-pb}" class="mk" stroke-dasharray="5 3"/>`:''}
    <text x="2" y="${H-4}">${esc(p.away)} by ${-lo}+</text><text x="${W/2}" y="${H-4}" text-anchor="middle">tie</text><text x="${W-2}" y="${H-4}" text-anchor="end">${esc(p.home)} by ${hi}+</text></svg>`;
}
function renderGsim(){
  const box=$('hist'); S.gs=S.gs||{lg:'all',key:null,adj:0,seed:1}; const Gs=S.gs, all=lcGames();
  if(!Gs.key||(Gs.key!=='custom'&&!all.some(x=>x.key===Gs.key))||(Gs.key==='custom'&&!Gs.custom)){
    Gs.key=null; const lgs=['all',...Object.keys(LEAGUES).filter(k=>all.some(x=>x.lg===k))];
    const rows=(Gs.lg==='all'?all:all.filter(x=>x.lg===Gs.lg)).slice(0,150);
    box.innerHTML=`<div class="panel"><h3 style="margin:0 0 4px">Game sim</h3><p class="sub" style="margin:0 0 10px">Pick a game and play it 10,000 times from the model's projection.</p>
      <div class="hchips" style="margin-bottom:10px">${lgs.map(k=>`<button class="fchip" type="button" data-gslg="${k}" aria-pressed="${k===Gs.lg}">${k==='all'?'All':esc(HLG[k]||LEAGUES[k].label)}</button>`).join('')}</div>
      <div class="lc-list">${rows.length?rows.map(x=>{const p=x.p; const d=p.date?new Date(p.date+'T12:00:00').toLocaleDateString([], {weekday:'short',month:'numeric',day:'numeric'}):'';
        return `<button class="lc-g" type="button" data-gs="${esc(x.key)}"><b>${esc(p.away)} @ ${esc(p.home)}</b><em>${esc(HLG[x.lg]||x.lg.toUpperCase())} · ${esc(d)}</em><span class="muted">${p.ratingsOnly?'Ratings only · favors ':'Pick '}${esc(p.pick)} ${p.win}%${p.proj?` · proj ${p.proj[0]}–${p.proj[1]}`:''}</span><span></span></button>`;}).join(''):'<p class="muted">No upcoming games yet. They appear as soon as today’s picks publish or the line tracker sees the games.</p>'}</div></div>`;
    return;
  }
  const G=Gs.key==='custom'?Gs.custom:all.find(x=>x.key===Gs.key), p=G.p; const R=gsRun(G,Gs.adj,Gs.seed); const MLB=G.lg==='mlb';
  const pc=x=>(100*x/R.N).toFixed(1)+'%';
  let body='';
  if(!R) body='<p class="muted">This pick has no projected score, so it can’t be simulated.</p>';
  else {
    const top=[...R.scores.entries()].sort((a,b)=>b[1]-a[1]).slice(0,6);
    const q=f=>R.totals[Math.min(R.N-1,Math.floor(f*R.N))];
    const unit=G.lg==='mlb'?'runs':'pts', side=R.M>=0?p.home:p.away;
    body=`<div class="gs-big"><div><span class="muted">${esc(p.away)} win</span><b>${pc(R.N-R.hw)}</b></div><div><span class="muted">${esc(p.home)} win</span><b>${pc(R.hw)}</b></div></div>
      <div class="lc-card" style="margin-top:10px"><h4>Final margin, ${R.N.toLocaleString()} games</h4>${gsHist(R,G)}<p class="lc-note">Gray line = tie${R.mk!=null?', red dashed = market spread':''}. Projection: ${esc(side)} by ${Math.abs(R.M).toFixed(1)}, total ${R.T.toFixed(1)}.</p></div>
      <div class="lc-card"><h4>Outcomes</h4><table class="gs-tbl">
        <tr><td>Goes to overtime${G.lg==='mlb'?' (extras)':''}</td><td>${pc(R.ot)}</td></tr>
        <tr><td>${esc(p.home)} by 10+ · by 20+</td><td>${pc(R.big.h10)} · ${pc(R.big.h20)}</td></tr>
        <tr><td>${esc(p.away)} by 10+ · by 20+</td><td>${pc(R.big.a10)} · ${pc(R.big.a20)}</td></tr>
        ${R.mk!=null?`<tr><td>${esc(p.line)} covers${R.push?' (push '+pc(R.push)+')':''}</td><td>${pc(R.mk<0?R.N-R.cover-R.push:R.cover)}</td></tr>`:''}
        ${R.mt!=null?`<tr><td>Over ${R.mt}${R.opush?' (push '+pc(R.opush)+')':''}</td><td>${pc(R.over)}</td></tr>`:''}
        <tr><td>Middle 80% of totals</td><td>${q(0.1)}–${q(0.9)} ${unit}</td></tr></table></div>
      <div class="lc-card"><h4>Most common final scores</h4><table class="gs-tbl">${top.map(([k,n])=>{const [a,h]=k.split('-'); return `<tr><td>${esc(p.away)} ${a} – ${esc(p.home)} ${h}</td><td>${pc(n)}</td></tr>`;}).join('')}</table>
        <p class="lc-note">${G.lg==='nfl'||G.lg==='cfb'?'Football scores bunch on 3s and 7s in real life; this sim spreads them evenly, so treat single scores as rough.':'Any one exact score is rare; the ranges above are the useful part.'}</p></div>`;
  }
  const lab=v=>`${v>0?esc(p.home)+' +':v<0?esc(p.away)+' +':''}${Math.abs(v)}`;
  box.innerHTML=`<div class="panel"><p style="margin:0 0 8px"><button class="linkbtn" type="button" data-gsback="1">← All games</button></p>
    <h3 style="margin:0">${esc(p.away)} @ ${esc(p.home)}</h3><p class="sub" style="margin:2px 0 10px">${esc(HLG[G.lg]||G.lg.toUpperCase())} · ${p.ratingsOnly?'ratings favor':'model pick'} ${esc(p.pick)} ${p.win}%${p.line?` · market ${esc(p.line)}`:''}${p.total?` · O/U ${p.total}`:''}</p>
    ${p.ratingsOnly?`<p class="lc-note" style="margin:-6px 0 10px">${p.customNote?esc(p.customNote):'No model pick yet for this game. Margin comes from your power ratings plus home edge; the total is the market’s. Injuries aren’t included.'}</p>`:''}
    <div class="prop"><label for="gsAdj"><b>What-if adjustment:</b> <span id="gsAdjL">${Gs.adj?lab(Gs.adj)+' pts':'none'}</span></label>
      <input id="gsAdj" class="gs-sl" style="width:100%;max-width:none" type="range" min="${MLB?-3:-10}" max="${MLB?3:10}" step="${MLB?0.25:0.5}" value="${Gs.adj}" aria-label="Shift the projected margin">
      <p class="lc-note" style="margin:0">${MLB?'Slide to add runs to one side, e.g. a starting-pitcher change (an ace vs a spot starter is roughly 0.5–1 run).':'Slide to add points to one side, e.g. a star ruled out (about 3–5 in the NBA, 3–7 for an NFL QB).'}</p>
      <p style="margin:4px 0 0"><button class="btn" type="button" data-gsre="1">\u{1F3B2} Run again</button></p></div>
    <div class="lc-res">${body}</div><p class="lc-note">Built from the model projection with league spreads of ±${(LC_SD[G.lg]||LC_SD.nfl).m} pts on the margin and ±${(LC_SD[G.lg]||LC_SD.nfl).t} on the total. Statistical simulation, not betting advice.</p></div>`;
}
document.addEventListener('click',e=>{
  const t=e.target.closest('[data-gs],[data-gsback],[data-gslg],[data-gsre],[data-gsgo]'); if(!t) return;
  S.gs=S.gs||{lg:'all',key:null,adj:0,seed:1};
  if(t.dataset.gsgo){ S.gs.key=t.dataset.gsgo; S.gs.adj=0; S.league='gsim'; store.set('league','gsim'); render(); openView(); window.scrollTo(0,0); return; }
  if(S.league!=='gsim') return;
  if(t.dataset.gslg){ S.gs.lg=t.dataset.gslg; renderGsim(); return; }
  if(t.dataset.gsback){ S.gs.key=null; renderGsim(); return; }
  if(t.dataset.gsre){ S.gs.seed=(S.gs.seed||1)+1; renderGsim(); return; }
  if(t.dataset.gs){ S.gs.key=t.dataset.gs; S.gs.adj=0; S.gs.seed=1; renderGsim(); window.scrollTo(0,0); }
});
document.addEventListener('change',e=>{ if(S.league==='gsim'&&e.target&&e.target.id==='gsAdj'){ S.gs.adj=+e.target.value; renderGsim(); } });
document.addEventListener('input',e=>{ if(S.league==='gsim'&&e.target&&e.target.id==='gsAdj'){ const v=+e.target.value, G=lcGames().find(x=>x.key===S.gs.key); const l=$('gsAdjL'); if(l&&G) l.textContent=v?`${v>0?G.p.home:G.p.away} +${Math.abs(v)} pts`:'none'; } });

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
  const lgs=[...new Set(rows.map(r=>r.lg))]; const cols=['#b8730a','#2563eb','#16a34a','#9333ea','#dc2626','#0891b2'];
  const series={}, tab=[];
  for(const lg of lgs){ let d=0; const pts=[]; const rs=rows.filter(r=>r.lg===lg); let mw=0, vw=0;
    for(const r of rs){ const mOk=r.res==='W', vOk=r.vegas>50?mOk:!mOk; mw+=mOk; vw+=vOk; d+=(mOk?1:0)-(vOk?1:0); pts.push([r.date,d]); }
    series[lg]=pts; tab.push({lg,n:rs.length,m:mw,v:vw,d}); }
  const dates=[...new Set(rows.map(r=>r.date))].sort(), W=320,H=150,pl=28,pb=16; const di=Object.fromEntries(dates.map((x,i)=>[x,i]));
  const allv=Object.values(series).flatMap(p=>p.map(x=>x[1])).concat([0]); const lo=Math.min(...allv), hi=Math.max(...allv,lo+1);
  const X=i=>pl+i/Math.max(1,dates.length-1)*(W-pl-4), Y=v=>4+(hi-v)/(hi-lo)*(H-pb-8);
  const lines=lgs.map((lg,k)=>{ const last={}; series[lg].forEach(([d,v])=>last[d]=v); const pts=Object.entries(last).map(([d,v])=>`${X(di[d]).toFixed(1)},${Y(v).toFixed(1)}`).join(' ');
    return `<polyline fill="none" stroke="${cols[k%cols.length]}" stroke-width="2" points="${pts}"/>`; }).join('');
  const op=S.histOpen&&S.histOpen.race?' open':'';
  return `<details class="panel hdeet" data-hs="race"${op}><summary><div><h3>Model vs Vegas race</h3><p class="sub">Running score of games where they disagreed. Above zero = the model is ahead.</p></div></summary><div class="dbody">
    <svg class="rc-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><line class="z" x1="${pl}" x2="${W}" y1="${Y(0)}" y2="${Y(0)}"/>${lines}<text x="2" y="${Y(hi)+4}">${hi>0?'+':''}${hi}</text><text x="2" y="${Y(lo)+4}">${lo}</text><text x="2" y="${Y(0)+4}">0</text></svg>
    <div class="lp-leg">${lgs.map((lg,k)=>`<span><i style="background:${cols[k%cols.length]}"></i>${esc(HLG[lg]||lg.toUpperCase())}</span>`).join('')}</div>
    <table class="od-tbl" style="margin-top:8px"><thead><tr><th>Sport</th><th>Games</th><th>Model</th><th>Vegas fav</th><th>Lead</th></tr></thead><tbody>${tab.map(t=>`<tr><td>${esc(HLG[t.lg]||t.lg.toUpperCase())}</td><td>${t.n}</td><td>${(100*t.m/t.n).toFixed(1)}%</td><td>${(100*t.v/t.n).toFixed(1)}%</td><td><b class="${t.d>0?'good':t.d<0?'bad':''}">${t.d>0?'Model +':t.d<0?'Vegas +':'Even '}${Math.abs(t.d)||''}</b></td></tr>`).join('')}</tbody></table></div></details>`;
}
/* ---------- College Football Playoff view (Bracket tab) ---------- */
function cfpMine(){ try{ return store.get('cfpMine')||''; }catch(e){ return ''; } }
/* Dec 18 2026 (Kyle: "update the dashboard with CFP picks"): round-by-round CFP picks.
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
  if(S.league==='bracket'&&(S.bkWhich||'cfp')==='cfp') renderBracket(); else if(S.league==='cfb'){ const el=document.getElementById('cfpStrip'); if(el) el.outerHTML=cfpStrip(); }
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
  S.bkWhich='cfp'; S.league='bracket'; S.token++; clearTimeout(S.timer); render(); openView(); window.scrollTo(0,0); });
function renderCFP(tog){
  const box=$('hist'), C=S.cfp;
  if(!C||!C.teams){ box.innerHTML=`<div class="panel">${tog}<p class="muted" style="margin:0">CFP odds appear after the nightly "Season Sim & Ratings" run.</p></div>`; return; }
  const T={}; C.teams.forEach(t=>T[t.id]=t); const mine=cfpMine();
  const nm=id=>T[id]?`<b>${T[id].seed}</b> ${esc(T[id].team)}`:esc(id);
  const m=C.model||{};
  box.innerHTML=`<div class="panel">${tog}<h3 style="margin:0 0 4px">College Football Playoff${C.projected?' · projected field':''}</h3>
    ${cfpPicksHTML()}<h4 class="od-h" style="margin-top:14px">Advance odds</h4><p class="sub">Seeds 1–4 have byes. Tap a team to make it your champion.</p>
    <table class="od-tbl"><thead><tr><th>Team</th><th>QF</th><th>Semis</th><th>Final</th><th>Title</th></tr></thead><tbody>${C.teams.map(t=>`<tr><td><button class="linkbtn" type="button" data-cfp="${esc(t.id)}"><b>${t.seed}</b> ${esc(t.team)}</button> <span class="muted">${esc(t.rec||'')}</span>${mine===t.id?' \u{1F3C6}':''}</td><td>${t.bye?'bye':odP(t.qf)}</td><td>${odP(t.sf)}</td><td>${odP(t.final)}</td><td>${odP(t.champ)}</td></tr>`).join('')}</tbody></table>
    <div class="lc-card" style="margin-top:10px"><h4>Model bracket</h4>
      <div class="muted" style="font-size:12px">First round</div><div>${(m.firstRound||[]).map(nm).join(' · ')}</div>
      <div class="muted" style="font-size:12px;margin-top:6px">Semifinalists</div><div>${(m.quarterWin||[]).map(nm).join(' · ')}</div>
      <div class="muted" style="font-size:12px;margin-top:6px">Title game</div><div>${(m.final||[]).map(nm).join(' vs ')}</div>
      <div style="margin-top:6px">\u{1F3C6} Champion: ${m.champ?nm(m.champ):'—'}</div></div>
    ${mine&&T[mine]?`<div class="lc-card"><h4>Your champion</h4><div><b>${esc(T[mine].team)}</b> · model gives ${T[mine].champ}% <button class="linkbtn" type="button" data-cfp="">clear</button></div></div>`:''}
    <p class="lc-note">${esc(C.note)}</p></div>`;
}
/* ---------- Team pages ---------- */
function teamRanks(lg){ return lg==='nfl'?S.nflRanks:lg==='nba'?S.nbaRanks:lg==='cfb'?S.cfbRanks:lg==='cbb'?S.cbbRanks:null; }
function teamRankRow(lg,T){ const R=teamRanks(lg); if(!R||!R.teams) return null;
  if(lg==='nfl') return R.teams[NFLV[T.abbr]||T.abbr]||null; if(lg==='nba') return R.teams[T.abbr]||null;
  return R.teams[String(T.id)]||Object.values(R.teams).find(v=>v.abbr===T.abbr)||null; }
async function loadTeam(){
  const T=S.team; if(!T){ renderTeam(); return; }
  if(S.teamCtx&&S.teamCtx.key===T.lg+'|'+T.id){ renderTeam(); return; }
  S.teamCtx={key:T.lg+'|'+T.id,busy:true}; renderTeam(); if(!S.rHist) loadRatingsHist().then(()=>{ if(S.league==='team') renderTeam(); });
  let sched=null, logo='';
  try{ const d=await getJSON(API+LEAGUES[T.lg].path+'/teams/'+T.id+'/schedule',15000);
    logo=(((d.team||{}).logos||[])[0]||{}).href||((d.team||{}).logo)||'';
    sched=(d.events||[]).map(e=>{ const c=(e.competitions||[])[0]||{}; const cs=c.competitors||[]; const me=cs.find(x=>String((x.team||{}).id)===String(T.id)), op=cs.find(x=>x!==me);
      const st=((c.status||e.status||{}).type||{}); const sc=x=>x&&x.score!=null?(typeof x.score==='object'?x.score.displayValue||x.score.value:x.score):'';
      return {date:e.date, done:!!st.completed, home:me&&me.homeAway==='home', neutral:!!c.neutralSite, opp:op?{id:String((op.team||{}).id||''),abbr:(op.team||{}).abbreviation||'',name:(op.team||{}).shortDisplayName||(op.team||{}).displayName||''}:null, my:sc(me), their:sc(op), win:me&&me.winner};
    }).filter(x=>x.opp); }catch(e){ S.teamCtx.err=e.message; }
  if(S.team!==T) return; Object.assign(S.teamCtx,{busy:false,sched,logo}); renderTeam();
}
function renderTeam(){
  const box=$('hist'), T=S.team; if(!T){ box.innerHTML='<div class="panel"><p class="muted">Tap a team name on any game card to open its page.</p></div>'; return; }
  const X=S.teamCtx||{}, lg=T.lg, row=teamRankRow(lg,T), myR=row?+(lg==='nba'?row.power:row.rating):null;
  const back=`<p style="margin:0 0 8px"><button class="linkbtn" type="button" data-tback="1">← Back</button></p>`;
  const out=[];
  if(row) out.push(`<div class="lc-row"><span>Power rating</span><b>${myR>0?'+':''}${myR.toFixed(1)}${row.rank!=null?` · #${row.rank}`:(lg==='nfl'&&row.power?` · #${row.power}`:'')}${row.rec?` · ${esc(row.rec)}`:(row.w!=null?` · ${row.w}-${row.l}`:'')}</b></div>`);
  // rating trend
  const H=S.rHist&&S.rHist[lg]; const key=lg==='nfl'?(NFLV[T.abbr]||T.abbr):lg==='nba'?T.abbr:String(T.id);
  const hs=H&&H[key]?H[key].slice(-60).map(r=>[new Date(r[0]+'T12:00:00').getTime()/1000,r[1]]):[];
  if(hs.length>1) out.push(`<div><h4>Rating trend</h4>${stepSVG([{pts:hs,cls:'ln'}],v=>(v>0?'+':'')+(+v).toFixed(1))}</div>`);
  // season odds
  const SIM=S.sim&&S.sim[lg];
  if(SIM&&lg==='nfl'){ const t=SIM.teams.find(x=>x.team===(NFLV[T.abbr]||T.abbr)); if(t) out.push(`<div><h4>Season odds</h4><div class="lc-row"><span>Projected wins</span><b>${t.wins}</b></div><div class="lc-row"><span>Division · Playoffs · #1 seed</span><b>${t.divWin}% · ${t.playoff}% · ${t.seed1}%</b></div></div>`); }
  if(SIM&&lg==='nba'){ const t=SIM.teams.find(x=>x.team===T.abbr); if(t) out.push(`<div><h4>Season odds</h4><div class="lc-row"><span>Projected wins</span><b>${t.wins}</b></div><div class="lc-row"><span>Top 6 · Play-in · #1 seed</span><b>${t.top6}% · ${t.playin}% · ${t.seed1}%</b></div></div>`); }
  if(SIM&&lg==='cbb'){ for(const c of SIM.conferences){ const t=c.teams.find(x=>x.id===String(T.id)); if(t){ out.push(`<div><h4>${esc(c.conf)} title odds</h4><div class="lc-row"><span>Conference ${t.cw}-${t.cl} · proj ${t.projW} of ${t.confGames}</span><b>${t.title}%</b></div></div>`); break; } } }
  if(lg==='cfb'&&S.cfp){ const t=S.cfp.teams.find(x=>x.id===String(T.id)); if(t) out.push(`<div><h4>Playoff odds</h4><div class="lc-row"><span>#${t.seed} seed · semis · title</span><b>${t.sf}% · ${t.champ}%</b></div></div>`); }
  // schedule
  if(X.busy) out.push('<p class="muted">Loading schedule…</p>');
  else if(X.sched){
    const up=X.sched.filter(x=>!x.done).slice(0,6), past=X.sched.filter(x=>x.done).slice(-5).reverse(), sd=(LC_SD[lg]||LC_SD.nfl).m;
    const when=d=>new Date(d).toLocaleDateString([], {weekday:'short',month:'numeric',day:'numeric'});
    if(up.length) out.push(`<div><h4>Next games · model win %</h4>${up.map(x=>{ const o=lcRating(lg,x.opp.abbr); let pc='';
      if(myR!=null&&o!=null){ const M=myR-o+(x.neutral?0:(x.home?1:-1)*(LC_HFA[lg]||0)); pc=Math.round(100*normCdf(M/sd))+'%'; }
      return `<div class="tm-g"><span class="muted">${when(x.date)}</span><span>${x.home?'vs':'@'} <b>${esc(x.opp.name||x.opp.abbr)}</b></span><b>${pc||'—'}</b></div>`; }).join('')}</div>`);
    if(past.length) out.push(`<div><h4>Recent results</h4>${past.map(x=>`<div class="tm-g"><span class="muted">${when(x.date)}</span><span>${x.home?'vs':'@'} ${esc(x.opp.name||x.opp.abbr)}</span><b class="${x.win?'good':'bad'}">${x.win?'W':'L'} ${esc(x.my)}-${esc(x.their)}</b></div>`).join('')}</div>`);
  } else if(X.err) out.push(`<p class="muted">Schedule wouldn’t load (${esc(X.err)}).</p>`);
  // injuries
  const I=S.inj&&S.inj[lg]&&S.inj[lg].players; const inj=I?Object.values(I).filter(v=>v.team===T.abbr):[];
  if(inj.length) out.push(`<div><h4>Injury report</h4>${inj.slice(0,12).map(v=>`<div class="tm-g"><span class="muted">${esc(v.pos||'')}</span><span>${esc(v.name)}</span><b>${esc(v.status)}</b></div>`).join('')}</div>`);
  // model record with this team
  const hr=(S.hRows||baseHistory()).filter(r=>r.lg===lg); const nmz=[T.abbr,T.name].map(nrm);
  const inG=hr.filter(r=>nmz.includes(nrm(r.away))||nmz.includes(nrm(r.home))), on=inG.filter(r=>nmz.includes(nrm(r.pick))), ag=inG.filter(r=>!nmz.includes(nrm(r.pick)));
  const wl=a=>{ const w=a.filter(r=>r.res==='W').length; return `${w}–${a.length-w}`; };
  if(inG.length) out.push(`<div><h4>Model record in ${esc(T.name)} games</h4><div class="lc-row"><span>Picking ${esc(T.name)}</span><b>${wl(on)}</b></div><div class="lc-row"><span>Picking against</span><b>${wl(ag)}</b></div></div>`);
  box.innerHTML=`<div class="panel">${back}<div class="tm-head">${X.logo?`<img src="${esc(X.logo)}" alt="">`:''}<div><h3 style="margin:0">${esc(T.name)}</h3><p class="sub" style="margin:0">${esc(HLG[lg]||lg.toUpperCase())} <button class="linkbtn" type="button" data-fav="${esc(lg)}|${esc(T.id)}|${esc(T.abbr||'')}|${esc(T.name||'')}">${S.fav[lg+'|'+T.id]?'⭐ Following':'☆ Follow'}</button></p></div></div><div class="lc-res">${out.join('')}</div><p class="lc-note">Win % from your power ratings and home edge. Statistical estimate, not betting advice.</p></div>`;
}
/* ---------- Matchup: any two teams ---------- */
const LG_AVG_TOTAL={nba:229,cfb:53,nfl:45};
function mxTeams(lg){ const R=teamRanks(lg); if(!R||!R.teams) return [];
  return Object.entries(R.teams).map(([k,v])=>({key:k,abbr:lg==='nfl'||lg==='nba'?k:(v.abbr||k),name:v.team||k,rating:+(lg==='nba'?v.power:v.rating),v})).filter(t=>!isNaN(t.rating)).sort((a,b)=>a.name.localeCompare(b.name)); }
function renderMatch(){
  const box=$('hist'); S.mx=S.mx||{lg:'cbb',a:'',h:'',site:'neutral'}; const M=S.mx;
  const lgs=['nfl','nba','cfb','cbb'].filter(k=>teamRanks(k)&&teamRanks(k).teams); if(!lgs.includes(M.lg)) M.lg=lgs[0]||'nba';
  const tm=mxTeams(M.lg); if(!tm.find(t=>t.key===M.a)) M.a=(tm.sort((a,b)=>b.rating-a.rating)[1]||{}).key||''; if(!tm.find(t=>t.key===M.h)) M.h=(tm.sort((a,b)=>b.rating-a.rating)[0]||{}).key||'';
  tm.sort((a,b)=>a.name.localeCompare(b.name));
  const opt=sel=>tm.map(t=>`<option value="${esc(t.key)}"${t.key===sel?' selected':''}>${esc(t.name)} (${t.rating>0?'+':''}${t.rating.toFixed(1)})</option>`).join('');
  box.innerHTML=`<div class="panel"><h3 style="margin:0 0 4px">Who would win?</h3><p class="sub" style="margin:0 0 10px">Pick any two teams, even if they never play, and simulate it 10,000 times.</p>
    <div class="hchips" style="margin-bottom:10px">${lgs.map(k=>`<button class="fchip" type="button" data-mxlg="${k}" aria-pressed="${k===M.lg}">${XLG[k]||k}</button>`).join('')}</div>
    <div class="prop mx-sel"><label for="mxA">Team 1</label><select id="mxA">${opt(M.a)}</select>
      <label for="mxH">Team 2</label><select id="mxH">${opt(M.h)}</select>
      <label for="mxSite">Where</label><select id="mxSite"><option value="neutral"${M.site==='neutral'?' selected':''}>Neutral site</option><option value="h"${M.site==='h'?' selected':''}>At Team 2</option><option value="a"${M.site==='a'?' selected':''}>At Team 1</option></select></div>
    <p style="margin:10px 0 0"><button class="btn" type="button" data-mxgo="1">\u{1F3B2} Simulate</button></p><p class="lc-note">Uses your power ratings. Injuries and rest aren’t included.</p></div>`;
}
function mxGo(){
  const M=S.mx, lg=M.lg, tm=mxTeams(lg); let A=tm.find(t=>t.key===M.a), Hh=tm.find(t=>t.key===M.h); if(!A||!Hh||A===Hh) return;
  if(M.site==='a'){ const x=A; A=Hh; Hh=x; }   // home team always second in a game record
  const hfa=M.site==='neutral'?0:(LC_HFA[lg]||0), mg=Hh.rating-A.rating+hfa;
  let T=LG_AVG_TOTAL[lg]||140, note='';
  if(lg==='cbb'&&A.v.off!=null&&Hh.v.off!=null){ T=142+(+A.v.off)+(+Hh.v.off)+(+A.v.def)+(+Hh.v.def); note='Total from your offense/defense ratings around a 71-point average.'; }
  else if(lg==='nfl'&&A.v.ppg!=null&&Hh.v.ppg!=null){ T=((+A.v.ppg)+(+Hh.v.papg)+(+Hh.v.ppg)+(+A.v.papg))/2; note='Total from each team’s points scored and allowed per game.'; }
  else note='Total is the league average (no scoring ratings for this league).';
  const sd=(LC_SD[lg]||LC_SD.nfl).m;
  S.gs=Object.assign(S.gs||{},{key:'custom',adj:0,seed:1,custom:{lg,key:'custom',p:{away:A.abbr,home:Hh.abbr,date:'',pick:mg>=0?Hh.abbr:A.abbr,win:+(100*normCdf(Math.abs(mg)/sd)).toFixed(1),proj:[+((T-mg)/2).toFixed(1),+((T+mg)/2).toFixed(1)],fTotal:+T.toFixed(1),total:null,line:'',ratingsOnly:true,
    customNote:`${M.site==='neutral'?'Neutral site. ':''}Hypothetical matchup from your power ratings${hfa?` with ${hfa} pts home edge`:''}. ${note} Injuries aren’t included.`}}});
  S.league='gsim'; store.set('league','gsim'); render(); openView(); window.scrollTo(0,0);
}
document.addEventListener('click',e=>{
  const t=e.target.closest('[data-team],[data-tback],[data-cfp],[data-bkw],[data-mxlg],[data-mxgo]'); if(!t) return;
  if(t.dataset.team){ e.stopPropagation(); const [lg,id,abbr,...nm]=t.dataset.team.split('|'); if(!id||!LEAGUES[lg]) return;
    S.teamBack=S.league; S.team={lg,id,abbr,name:nm.join('|')}; S.teamCtx=null; S.league='team'; render(); openView(); window.scrollTo(0,0); return; }
  if(t.dataset.tback){ S.league=S.teamBack&&S.teamBack!=='team'?S.teamBack:(store.get('league')||'nfl'); render(); openView(); return; }
  if(t.dataset.cfp!=null&&t.dataset.cfp!==undefined&&t.hasAttribute('data-cfp')){ const v=t.dataset.cfp; store.set('cfpMine',cfpMine()===v?'':v); renderBracket(); return; }
  if(t.dataset.bkw){ S.bkWhich=t.dataset.bkw; renderBracket(); return; }
  if(t.dataset.mxlg){ S.mx.lg=t.dataset.mxlg; S.mx.a=''; S.mx.h=''; renderMatch(); return; }
  if(t.dataset.mxgo){ mxGo(); return; }
},true);
document.addEventListener('change',e=>{ const id=e.target&&e.target.id; if(!S.mx) return; if(id==='mxA') S.mx.a=e.target.value; else if(id==='mxH') S.mx.h=e.target.value; else if(id==='mxSite') S.mx.site=e.target.value; });
if('serviceWorker' in navigator){ window.addEventListener('load',()=>{ navigator.serviceWorker.register('sw.js').catch(()=>{}); }); }

/* ---------- System status: GitHub Actions results + data freshness ---------- */
// Data files and how old they can get before they're worth a look (hours). inSeason() skips leagues that are off.
const ST_FILES=[
  ['Model picks (all sports)','data/picks.json',30],['Graded results / history','data/history.json',30],
  ['Live lines tracker','data/lines.json',1.5],['Injury tracker','data/injuries.json',1.5],
  ['Season odds','data/season_sim.json',26],['NCAA bracket odds','data/cbb_bracket.json',26],['CFP bracket odds','data/cfp_bracket.json',26,'cfb'],
  ['Rating history','data/ratings_hist.json',26],
  ['NFL power ratings','data/nfl_ranks.json',8*24,'nfl'],['College FB ratings','data/cfb_ranks.json',8*24,'cfb'],
  ['NBA ratings','data/nba_ranks.json',30,'nba'],['College BB ratings','data/cbb_ranks.json',30,'cbb'],
  ['NFL defensive splits','data/nfl_dsplits.json',80,'nfl'],['NBA defensive splits','data/nba_dsplits.json',30,'nba'],['College BB defensive splits','data/cbb_dsplits.json',30,'cbb'],
  ['College FB defensive splits','data/cfb_dsplits.json',8*24,'cfb'],['MLB defensive splits','data/mlb_dsplits.json',30,'mlb'],
  ['Sportsbook odds (MoneyLine)','data/moneyline.json',30],['UFC model','data/ufc.json',8*24],
];
function stInSeason(lg){ const mo=new Date().getMonth()+1; return ({nfl:mo>=9||mo<=2,cfb:mo>=8||mo===1,nba:mo>=10||mo<=6,cbb:mo>=11||mo<=4,mlb:mo>=3&&mo<=10})[lg]??true; }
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
function stFileLevel(f){ if(f.lg&&!stInSeason(f.lg)) return 'off'; if(f.err) return f.err==='missing'?'warn':'bad'; if(!f.t) return 'warn'; const h=(Date.now()-f.t)/36e5; return h<=f.maxH?'ok':h<=f.maxH*2?'warn':'bad'; }
// longest normal gap between runs (hours, Central time) - past it the job is overdue. Off-season jobs and hand-run tools aren't timed.
const ST_MAXH={'Live Lines & Alerts':1,'Dashboard Data Publish':13,'Dashboard Clock':7,'Streak Board Clock':7,'NBA Model':26,'NHL Model':26,'College Basketball Model':26,
  'Player Splits':26,'Season Sim & Ratings':26,'MoneyLine Odds Publish':26,'Defensive Splits Publish':14,'Kalshi lines':10,'Board export':10,'Track record':26,'Second Opinion + Bowl Watch':26};
const ST_LG={'NBA Model':'nba','NHL Model':'nhl','College Basketball Model':'cbb'};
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
  const fileRows=X.files.map(f=>{ const lv=stFileLevel(f); return `<div class="st-row"><span class="st-dot ${lv==='off'?'':lv}"></span><span>${esc(f.name)}</span><span>${lv==='off'?'<span class="muted">off-season</span>':esc(f.err||stAge(f.t))}</span></div>`; }).join('');
  box.innerHTML=`<div class="panel"><h3 style="margin:0 0 6px">System status</h3>
    <div class="st-sum"><span class="st-dot ${S.stWorst}"></span>${esc(lab)}</div>
    <p class="sub" style="margin:0 0 6px">Green = fine. Yellow = older than usual (some files only change when there’s something new). Red = a run failed or data is well past due.</p>
    <h4 style="margin:12px 0 2px">Automatic jobs (GitHub Actions)</h4>${S.stStale?`<p class="sub" style="margin:0 0 4px"><b class="bad">⚠️ The job status file hasn’t updated in ${esc(stAge(S.stStale).replace(' ago',''))}.</b> It’s written every 15 min by Live Lines, which the Clock starts, so the Clock may be down. The job list below may be out of date.</p>`:''}${S.stSnap?`<p class="sub" style="margin:0 0 4px">Every job’s latest run as of ${esc(stAge(S.stSnap))}.</p>`:''}${runRows}${sbRows}
    ${espnWatchRows()}<h4 style="margin:14px 0 2px">Data the dashboard reads</h4>${fileRows}
    <p class="lc-note">Your Claude scheduled tasks (NFL, NBA, college football reports and the monthly review) run outside GitHub; their output shows up here as the picks, history and ratings files.</p></div>`;
  const t=document.querySelector('[data-l="status"] .st-dot'); if(t) t.className='st-dot '+S.stWorst;
}
function openView(){ if(S.league==='fan'){ renderFan(); loadFan(); return; } if(S.league==='arena'){ renderArena(); loadArena(true); return; } if(S.league!=='home') loadHistJson(); if(S.league==='home'){ loadHome(); return; } if(S.league==='parlay'){ renderParlay(); loadHome(); loadSpotlight().then(()=>{ if(S.league==='parlay') renderParlay(); }); return; } if(S.league==='status'){ loadStatus(); return; } if(S.league==='gsim'){ renderGsim(); return; } if(S.league==='match'){ renderMatch(); return; } if(S.league==='team'){ loadExtras().then(loadTeam); return; } if(S.league==='lines'){ renderLines(); return; } if(S.league==='bets'){ renderBets(); gradeBets(true); return; } if(S.league==='odds'||S.league==='bracket'){ loadExtras(true).then(()=>{ if(S.league==='odds') renderOdds(); else if(S.league==='bracket') renderBracket(); }); return; } if(S.league==='ufc') loadUFC(); else if(S.league==='pga') loadPGA(); else if(S.league==='props') loadProps(); else if(S.league==='hist') loadHistory(); else if(S.league==='stars') loadStars(); else if(S.league==='mv') loadMV(); else if(S.league==='slip') loadSlip(); else loadBoard(); }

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
  } else if(lg==='mlb'){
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
  if(newBest.length) head.push({cls:'good',h:`New \u2605 best pick${newBest.length===1?'':'s'}: ${newBest.slice(0,4).map(esc).join(', ')}${newBest.length>4?` +${newBest.length-4}`:''}`});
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
function mvSave(){ store.set('mv',JSON.stringify(S.mv)); mvSyncSoon(); }
/* Dec 15 2026 (Kyle): Multiview -> Android widget. The list (teams, start time, model pick; no scores) is posted to a
   public ntfy.sh topic that only this dashboard and the widget use. Anyone with the topic name could read the game
   list, nothing else. Posted when the list changes, when team names fill in, and every 6 h so ntfy's 12 h cache keeps it. */
const MV_SYNC='https://ntfy.sh/mgc-mv-4rjygvdfruerc6';
function mvGame(x){ return S.mvEv[x.lg+'|'+x.id]||(x.lg===S.league?S.events.find(g=>g.id===x.id):null)||((S.home&&S.home.ev&&S.home.ev[x.lg])||[]).find(g=>g.id===x.id)||null; }
function mvSyncSoon(){ clearTimeout(S.mvSyncT); S.mvSyncT=setTimeout(mvSync,1500); }
async function mvSync(){
  try{
    const games=S.mv.map(x=>{ const g=mvGame(x), L=LEAGUES[x.lg]; const o={lg:x.lg,id:x.id,d:x.d,p:L&&L.path};
      if(g){ const tm=t=>({id:String(t.id||''),ab:t.abbr||t.short||'',nm:t.short||t.name||t.abbr||'',c:t.color||''});
        o.t=+g.date; o.a=tm(g.away); o.h=tm(g.home); const pk=findPick(g,x.lg); if(pk&&pk.pick){ o.pk=pk.pick; o.pw=Math.round(+pk.win)||null; } }
      return o; });
    const body=JSON.stringify({v:1,games}), last=store.get('mvsync')||'', lastAt=+store.get('mvsyncat')||0;
    if(body===last&&Date.now()-lastAt<6*36e5) return;
    const r=await fetch(MV_SYNC,{method:'POST',body:JSON.stringify({v:1,at:Date.now(),games})});
    if(r.ok){ store.set('mvsync',body); store.set('mvsyncat',String(Date.now())); }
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
  if(NX){ if(S.league==='mv'){ renderMV(); loadMV(true); } else if(S.league==='home') renderHome(); else { const g=S.events.find(x=>x.id===id); if(g) repaint(id); } $('tabs').innerHTML=menuHTML(); nxChrome(); setCurLbl(); return; }   // Dec 13 2026: new design
  if(S.league==='mv') renderMV(); else { const g=S.events.find(x=>x.id===id); if(g) repaint(id); }
  $('tabs').querySelector('[data-l="mv"]').innerHTML='▦ Multiview'+(S.mv.length?` <span class="mvn">${S.mv.length}</span>`:''); setCurLbl();
});
async function loadMV(force){ setTimeout(mvSyncSoon,4000);
  if(S.mvFlight&&!force) return; S.mvFlight=true; clearTimeout(S.mvTimer);
  const groups=[...new Set(S.mv.map(x=>x.lg+'|'+x.d))];
  await Promise.all(groups.map(async k=>{ const [lg,d]=k.split('|'); const L=LEAGUES[lg]; const q=new URLSearchParams(L.params||{}); q.set('dates',d);
    try{ const data=await getJSON(API+L.path+'/scoreboard?'+q,20000); for(const ev of (data.events||[]).map(norm)) if(mvHas(lg,ev.id)) S.mvEv[lg+'|'+ev.id]=ev; }catch(e){} }));
  // a late game can sit on ESPN's next-day scoreboard: look there for anything still missing
  const miss=[...new Set(S.mv.filter(x=>!S.mvEv[x.lg+'|'+x.id]).map(x=>x.lg+'|'+x.d))];
  await Promise.all(miss.map(async k=>{ const [lg,d]=k.split('|'); const L=LEAGUES[lg]; const nd=parseYmd(d); nd.setDate(nd.getDate()+1); const q=new URLSearchParams(L.params||{}); q.set('dates',ymd(nd));
    try{ const data=await getJSON(API+L.path+'/scoreboard?'+q,20000); for(const ev of (data.events||[]).map(norm)) if(mvHas(lg,ev.id)) S.mvEv[lg+'|'+ev.id]=ev; }catch(e){} }));
  if(S.league==='mv') renderMV();
  // live games: refresh the play-by-play summary for situation + win probability
  const live=S.mv.map(x=>[x,S.mvEv[x.lg+'|'+x.id]]).filter(([x,g])=>g&&g.state==='in');
  await Promise.all(live.map(async([x,g])=>{ try{ const d=await getJSON(API+LEAGUES[x.lg].path+'/summary?event='+g.id,15000); S.sum[g.id]=Object.assign(await parseSum(d,x.lg),{t:Date.now()}); }catch(e){} }));
  S.mvFlight=false; S.mvLast=Date.now();
  const soon=Date.now()+15*60000;
  S.mvHot=S.mv.some(x=>{const g=S.mvEv[x.lg+'|'+x.id]; return g&&(g.state==='in'||(g.state==='pre'&&g.date<soon));});
  if(S.league==='mv'){ renderMV(); S.mvTimer=setTimeout(()=>{ if(S.league==='mv'&&!document.hidden) loadMV(); }, S.mvHot?20000:120000); }
}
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
    ${NX?mvCardLive(x,g):''}${sitHTML(g)}${wpHTML(g)}${liveProjHTML(g,p)}${alertsHTML(g)}${bowlHTML(g,S.league,p)}${modelHTML(g,p)}
    <div class="meta">${line?`<span>${esc(line)}</span>`:''}${wxText(g)}${injCount(g)}${p?mlBadge(p):''}</div>
    ${(()=>{const sb=slipBtn(x.lg,g);return sb?`<div class="g-acts">${sb}</div>`:'';})()}
  </article>`;
  S.league=savedLg;
  return html;
}
/* Dec 13 2026 (Kyle, after the SuperFan Sports app): Multiview rows/cards get a live strip per game.
   Football: mini field with team-color end zones, this drive's arrow from its start to the ball, the ball, the yellow
   line to gain, red-zone tint and a TOUCHDOWN / FIELD GOAL tag. Baseball: diamond with runners + count + outs.
   Basketball / hockey / soccer: ESPN win % bar in team colors. Then the last play on one line, and a footer with
   TV · weather · the model pick. Stats only. */
const MV_FX=a=>(8+Math.max(0,Math.min(100,a))*0.84).toFixed(2)+'%';
function mvFoot(g){
  const W=S.wx&&S.wx[g.id], wx=g.indoor?'Indoors':W?`${W.temp}°F ${W.sky||''}`.trim():g.wx&&g.wx.t!=null?`${g.wx.t}°F ${g.wx.d||''}`.trim():'';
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
function mvRow(x){
  if(NX) return mvRow2(x);
  const k=x.lg+'|'+x.id, g=S.mvEv[k], open=S.mvOpen.has(k);
  const X=`<button class="mvx" type="button" data-mvx="${x.lg}|${x.id}" aria-label="Remove from Multiview">✕</button>`;
  if(!g) return `<div class="mvr"><div class="mvr-h"><div class="mvr-st"><b>${esc(HLG[x.lg]||x.lg)}</b>…</div><div class="muted">Loading…</div><div></div>${X}</div></div>`;
  const savedLg=S.league; S.league=x.lg;
  const p=findPick(g,x.lg);
  const st=g.state==='pre'?g.date.toLocaleTimeString([], {hour:'numeric',minute:'2-digit'}):g.state==='in'?(g.detail||'Live'):(/final/i.test(g.detail)?g.detail.replace(/^Final\/?/i,'Final '):g.detail||'Final');
  const day=g.state==='pre'&&ymd(g.date)!==ymd(new Date())?g.date.toLocaleDateString([], {weekday:'short'})+' ':'';
  const tr=t=>{const lose=g.state==='post'&&t.winner===false&&(g.home.winner===true||g.away.winner===true); const isP=p&&teamIs(p.pick,t);
    return `<div class="${lose?'lose':''}">${t.logo?`<img src="${esc(t.logo)}" alt="" loading="lazy">`:'<span></span>'}<span class="nm">${t.rank&&t.rank<=25?`<span class="muted">${t.rank} </span>`:''}${esc(t.abbr||t.short||t.name)}${isP?'<i class="pk" title="Model pick"></i>':''}</span><span class="sc">${g.state==='pre'?'':esc(t.score??'')}</span></div>`;};
  let m='';
  if(p){ const pk=esc(p.pick&&(sideOf(p.pick,g)?(g[sideOf(p.pick,g)].abbr):p.pick));
    if(g.state==='in'){ const sw=sweat(g,p);
      m=sw?`<b>${pk}</b> ${Math.round(sw.wp*100)}%<div class="bar"><i class="${sw.cls}" style="width:${Math.round(sw.wp*100)}%"></i></div><span class="sub2">${esc(sw.lab)}</span>`:`<b>${pk}</b> ${p.win}%<div class="bar"><i style="width:${p.win}%"></i></div>`; }
    else if(g.state==='post'){ const r=grade(g,p).su; m=`<b>${pk}</b> ${p.win}%<span class="sub2"><span class="res ${r||''}">${r==='win'?'✓ Hit':r==='loss'?'✗ Miss':r==='push'?'Push':''}</span></span>`; }
    else { const o=g.odds||{}; m=`<b>${pk}</b> ${p.win}%${p.best?' ★':''}<div class="bar"><i style="width:${p.win}%"></i></div><span class="sub2">${esc(kalshiLine(g,x.lg).split(' · ').slice(1).join(' · ')||(o.details&&o.details!=='EVEN'?'Line '+o.details:'')||(p.vegas!=null?'Vegas '+p.vegas+'%':''))}</span>`; }
  } else { const o=g.odds||{}; m=`<span class="sub2">${esc(o.details||'No model pick')}</span>`; }
  const cls=`mvr s-${g.state}${g.state!=='post'&&topPlay(p)?' top':g.state!=='post'&&valuePlay(p,x.lg)?' val':''}`;
  S.league=savedLg;
  return `<div class="${cls}"><div class="mvr-h" role="button" tabindex="0" data-mvopen="${k}" aria-expanded="${open}"><div class="mvr-st"><b>${esc(HLG[x.lg]||x.lg)}</b><span>${esc(day+st)}</span></div><div class="mvr-t">${tr(g.away)}${tr(g.home)}</div><div class="mvr-m">${m}</div>${X}</div>${open?`<div class="mvr-x">${mvTile(x)}</div>`:''}</div>`;
}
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
function leagueHeat(lg){
  const rows=heatRows().filter(r=>r.lg===lg); if(rows.length<15) return null;
  const cut=ymd(new Date(Date.now()-14*864e5));
  const recent=rows.filter(r=>r.date>=cut); if(recent.length<8) return null;
  const season=rows.filter(r=>r.res==='W').length/rows.length;
  const w=recent.filter(r=>r.res==='W').length, pct=w/recent.length, d=pct-season;
  return {n:recent.length,w,l:recent.length-w,pct,season,d,hot:d>=.07,cold:d<=-.09};
}
function heatIcon(lg){
  const h=leagueHeat(lg); if(!h||(!h.hot&&!h.cold)) return '';
  return `<span class="heat" title="Last 14 days: ${h.w}-${h.l} (${Math.round(h.pct*100)}%) vs ${Math.round(h.season*100)}% for the season">${h.hot?'\u{1F525}':'\u{1F9CA}'}</span>`;
}
function streakHTML(rows){
  if(!rows||!rows.length) return '';
  const a=streakOf(rows), b=streakOf(starRows(rows));
  const word=s=>s.sign>0?'win':'loss';
  const box=(k,v,cls,sub)=>`<div class="stk ${cls||''}"><div class="k">${k}</div><div class="v">${v}</div>${sub?`<div class="k" style="margin-top:3px;text-transform:none;letter-spacing:0">${sub}</div>`:''}</div>`;
  const hot=Object.keys(HLG).map(k=>[k,leagueHeat(k)]).filter(x=>x[1]&&(x[1].hot||x[1].cold))
    .sort((x,y)=>Math.abs(y[1].d)-Math.abs(x[1].d))[0];
  return `<div class="streaks">
   ${box('Current run',a.run?`${a.run} ${word(a)}${a.run>1?'es':''}`.replace('losses','losses').replace('wines','wins'):'—',a.sign>0?'hot':a.sign<0?'cold':'')}
   ${box('Longest win streak',a.best||'—','', 'all picks')}
   ${box('\u2605 Value picks run (ATS)',b.run?`${b.run} ${word(b)}${b.run>1?'es':''}`.replace('wines','wins'):'—',b.sign>0?'hot':b.sign<0?'cold':'','longest '+(b.best||0))}
   ${hot?box(hot[1].hot?'Hottest sport':'Coldest sport',(HLG[hot[0]]||hot[0])+' '+(hot[1].hot?'\u{1F525}':'\u{1F9CA}'),hot[1].hot?'hot':'cold',`${hot[1].w}-${hot[1].l} in 14 days, ${(hot[1].d>0?'+':'')+Math.round(hot[1].d*100)} pts vs season`):''}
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
  let mk=parseLine(p&&p.line,g); if(mk==null) mk=parseLine((g.odds||{}).details,g);
  return {M,market:mk,txt:fmtSpread(M,away,home),mtxt:mk==null?null:fmtSpread(mk,away,home),
          diff:mk==null?null:M-mk,away,home};
}
function lineDetail(g,p){
  const L=modelLine(g,p); if(!L) return '';
  let sent;
  if(L.market==null) sent='No market line to compare it with yet.';
  else if(Math.abs(L.diff)<0.05) sent='Dead on the market number.';
  else sent=`That is ${Math.abs(L.diff).toFixed(1)} point${Math.abs(L.diff)<0.95||Math.abs(L.diff)>=1.05?'s':''} more on <b>${esc(L.diff>0?L.home:L.away)}</b> than the market, which has <b>${L.mtxt}</b>.`+(L.M*L.market<0?' The two sides disagree on who should be favored.':'');
  return `<p class="muted" style="margin-top:4px">Model line: <b>${L.txt}</b>. ${sent} This is the model's own number, not a bet \u2014 against the real spread it has graded about 50%.</p>`;
}
function lineChip(g,p){
  const L=modelLine(g,p); if(!L) return '';
  let delta='', cls='';
  if(L.diff!=null){
    const d=Math.abs(L.diff);
    delta=d<0.05?'\u00b7 same as the market':`\u00b7 ${d.toFixed(1)} pt${d<0.95||d>=1.05?'s':''} toward ${esc(L.diff>0?L.home:L.away)}`;
    // highlight only a real disagreement: the model makes the other team the favorite
    if(L.M*L.market<0) cls='ml-big';
  }
  const tip=`If the model set the line it would be ${L.txt.replace(/<[^>]*>/g,'')}.`+(L.mtxt?` The market has ${L.mtxt.replace(/<[^>]*>/g,'')}.`:'');
  return `<span class="chip mline ${cls}" title="${esc(tip)}">Model line <b>${L.txt}</b>${delta?`<span class="mldelta">${delta}</span>`:''}</span>`;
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
  return `<section class="recap"><div class="rc-head"><b>Last time out \u00b7 ${esc(day)}</b><button class="mvx" type="button" data-recap="${r.d}" aria-label="Hide this recap">\u2715</button></div>
  <div class="rc-row"><span class="rc-big">${r.w}\u2013${r.l}</span><span class="muted">straight up${r.b?` \u00b7 \u2605 ${r.bw}\u2013${r.b-r.bw}`:''}</span></div>
  <ul class="rc-list">${line('Best call',r.best)}${line('Worst miss',r.worst)}</ul>
  <div class="rc-lgs">${r.lgs.map(x=>`<span>${esc(HLG[x.lg]||x.lg)} ${x.w}\u2013${x.n-x.w}</span>`).join('')}</div></section>`;
}

/* ---- 6. parlay slip (play money) ---- */
const SLIP_START=1000, HOLD=0.025;
S.slip=(()=>{const d={bank:SLIP_START,legs:[],open:[],done:[]};
  try{const o=JSON.parse(store.get('slip')||'null'); return (o&&typeof o==='object')?Object.assign(d,o):d;}catch(e){return d;}})();
S.slipEv={}; if(!S.stEv) S.stEv={}; if(!S.mvEv) S.mvEv={};
function slipSave(){ store.set('slip',JSON.stringify(S.slip)); }
function slipHas(lg,id,side){ return S.slip.legs.some(l=>l.lg===lg&&l.id===id&&(side==null||l.side===side)); }
function slipHasLeg(lg,id){ return slipHas(lg,id); }
function propLegId(P,lab,dir){ return 'p:'+P.id+':'+lab+':'+dir; }
/* a price the book is actually offering, typed in American form */
function americanDec(txt){
  const v=parseFloat(String(txt==null?'':txt).replace(/[^0-9+\-.]/g,''));
  if(isNaN(v)||v===0||Math.abs(v)<100) return null;
  return v>0?1+v/100:1+100/(-v);
}
const clampP=v=>Math.max(.02,Math.min(.97,v));   /* no 1-in-500 legs: books cut them off too */
function legDec(l){
  const book=americanDec(l.odds);
  if(book) return book;              // his book's real number, vig included
  const raw=(l.vegas!=null&&!isNaN(l.vegas))?l.vegas/100:(l.win!=null?l.win/100:null);
  if(raw==null||raw<=0) return null;
  return 1/Math.min(.96,clampP(raw)*(1+HOLD));
}
function legModelP(l){ return l.win!=null?clampP(l.win/100):null; }
function amer(dec){ if(dec==null) return '\u2014'; return dec>=2?'+'+Math.round((dec-1)*100):String(Math.round(-100/(dec-1))); }
/* either side of a game can go on the slip. The model prices its own pick, so the
   other side is that number flipped; a side the model says nothing about carries no
   price until you type your book's odds next to it. */
function slipSide(lg,g,side){
  const p=findPick(g,lg), m=myGet(lg,g.id);
  const t=side==='home'?g.home:g.away;
  const pick=t.abbr||t.name||side;
  let win=null,vegas=null,src='you';
  if(p){ const sd=sideOf(p.pick,g);
    if(sd===side){ win=p.win; vegas=p.vegas; }
    else if(sd){ win=p.win!=null?100-p.win:null; vegas=p.vegas!=null?100-p.vegas:null; }
    src=(m&&m.side===side)?'you':(sd===side?'model':'fade');
  }
  return {side,pick,win,vegas,src};
}
function slipPick(lg,g){   /* kept for the model's own side */
  const p=findPick(g,lg); const sd=p?sideOf(p.pick,g):null;
  return sd?slipSide(lg,g,sd):null;
}
function slipToggle(lg,g,side){
  if(slipHas(lg,g.id,side)){ S.slip.legs=S.slip.legs.filter(l=>!(l.lg===lg&&l.id===g.id&&l.side===side)); slipSave(); return; }
  const k=slipSide(lg,g,side); if(!k) return;
  if(S.slip.legs.length>=10) return;
  S.slip.legs.push({lg,id:g.id,d:ymd(g.date),away:g.away.abbr||'',home:g.home.abbr||'',pick:k.pick,side:k.side,win:k.win,vegas:k.vegas,src:k.src,odds:''});
  slipSave();
}
// Dec 4 2026: the Play-money slip is switched off. Its tab is gone, so every "add to slip" button is
// hidden too. The slip code stays in place; set SLIP_OFF=false (and restore the menu item) to bring it back.
const SLIP_OFF=true;
function slipBtn(lg,g){
  if(SLIP_OFF||g.state!=='pre') return '';
  return ['away','home'].map(side=>{
    const k=slipSide(lg,g,side), on=slipHas(lg,g.id,side);
    const d=legDec({win:k.win,vegas:k.vegas});
    return `<button class="slipbtn${k.src==='model'?' mdl':''}" type="button" data-slip="${lg}|${g.id}|${side}" aria-pressed="${on}" title="${on?'Remove':'Add'} ${esc(k.pick)}${k.src==='model'?' (the model\u2019s side)':''}">${on?'\u2713 ':'+ '}${esc(k.pick)}${d?' <span class="so">'+amer(d)+'</span>':''}</button>`;
  }).join('');
}
function slipPlace(stake){
  const legs=S.slip.legs; if(!legs.length) return;
  const decs=legs.map(legDec); if(decs.some(d=>d==null)) return;
  const st=Math.max(1,Math.min(S.slip.bank,Math.round(+stake||0)));
  if(!(st>=1)) return;
  const copy=legs.map((l,i)=>Object.assign({},l,{dec:decs[i]}));
  S.slip.bank=Math.round((S.slip.bank-st)*100)/100;
  S.slip.open.push({t:Date.now(),stake:st,legs:copy});
  S.slip.legs=[]; slipSave();
}
function slipSettle(){
  let changed=false;
  for(const b of S.slip.open.slice()){
    let allDone=true, lost=false;
    for(const l of b.legs){
      if(!l.res&&l.kind==='prop'){ if(settlePropLeg(l)) changed=true; }
      if(!l.res&&l.kind!=='prop'){
        const g=S.slipEv[l.lg+'|'+l.id];
        if(g&&g.state==='post'){
          const hs=parseFloat(g.home.score), as=parseFloat(g.away.score);
          if(!isNaN(hs)&&!isNaN(as)){
            const mine=l.side==='home'?hs:as, opp=l.side==='home'?as:hs;
            l.res=mine>opp?'W':mine<opp?'L':'P';
            l.final=(g.away.abbr||'')+' '+as+'-'+(g.home.abbr||'')+' '+hs;
            changed=true;
          }
        }
      }
      if(!l.res) allDone=false; else if(l.res==='L') lost=true;
    }
    if(lost||allDone){
      const dec=b.legs.filter(l=>l.res&&l.res!=='P').reduce((a,l)=>a*(l.dec||1),1);
      b.won=!lost; b.settled=Date.now();
      b.payout=b.won?Math.round(b.stake*dec*100)/100:0;
      if(b.won) S.slip.bank=Math.round((S.slip.bank+b.payout)*100)/100;
      S.slip.done.unshift(b); if(S.slip.done.length>40) S.slip.done.length=40;
      S.slip.open=S.slip.open.filter(x=>x!==b);
      changed=true;
    }
  }
  if(changed) slipSave();
  return changed;
}
S.plog=S.plog||{};
function plogKey(l){ return l.lg+'|'+l.pid; }
/* pull each prop player's game log once: it settles the leg and lets two props on
   the same player be judged on how often they have actually landed together */
async function loadPropLogs(legs){
  const need=[...new Set(legs.filter(l=>l.kind==='prop'&&l.pid).map(plogKey))].filter(k=>!S.plog[k]);
  await Promise.all(need.map(async k=>{
    const [lg,pid]=k.split('|'); const L=LEAGUES[lg]; if(!L) return;
    const [sport,league]=L.path.split('/');
    try{ const d=await getJSON(WEBAPI+'common/v3/sports/'+sport+'/'+league+'/athletes/'+pid+'/gamelog',16000);
      const g=parseGameLog(d); if(g&&g.rows.length) S.plog[k]=g;
    }catch(e){}
  }));
}
function legStatVal(l,row,labels){
  const i=labels.indexOf(l.stat); if(i<0) return null;
  const v=parseFloat(String(row.stats[i]==null?'':row.stats[i]).replace(/,/g,''));
  return isNaN(v)?null:v;
}
function settlePropLeg(l){
  if(l.res||l.kind!=='prop') return false;
  const g=S.plog[plogKey(l)]; if(!g) return false;
  const row=g.rows.find(r=>String(r.id)===String(l.gid)); if(!row) return false;
  const v=legStatVal(l,row,g.labels); if(v==null) return false;
  l.actual=v;
  l.res=v===l.line?'P':((v>l.line)===(l.dir==='over')?'W':'L');
  l.final=l.stat+' '+v+(row.opp?' vs '+(row.opp.abbreviation||''):'');
  return true;
}
/* how often two props on the same player have landed in the SAME game */
function jointRate(a,b){
  if(a.kind!=='prop'||b.kind!=='prop'||a.pid!==b.pid) return null;
  const g=S.plog[plogKey(a)]; if(!g) return null;
  const hit=(l,row)=>{ const v=legStatVal(l,row,g.labels); if(v==null||v===l.line) return null;
    return (v>l.line)===(l.dir==='over'); };
  let n=0,both=0,pa=0,pb=0;
  for(const r of g.rows){ const x=hit(a,r), y=hit(b,r); if(x==null||y==null) continue;
    n++; if(x) pa++; if(y) pb++; if(x&&y) both++; }
  if(n<4) return null;
  const indep=(pa/n)*(pb/n);
  return {n,both,joint:both/n,indep,lift:indep>0?(both/n)/indep:null};
}
function gameKeyOf(l){ return l.kind==='prop'?(l.gid?l.lg+'|'+l.gid:null):l.lg+'|'+l.id; }
function slipConflicts(legs){
  const out=[];
  const add=(sev,t,d)=>out.push({sev,t,d});
  for(let i=0;i<legs.length;i++) for(let j=i+1;j<legs.length;j++){
    const a=legs[i],b=legs[j];
    if(a.kind==='prop'&&b.kind==='prop'&&a.pid===b.pid&&a.stat===b.stat){
      if(a.dir!==b.dir) add('hard','Both sides of the same prop',`${a.player} ${a.stat} over and under are both on. They cannot both land \u2014 this slip can never win.`);
      else add('hard','The same prop twice',`${a.player} ${a.stat} ${a.dir} ${a.line} is on here twice.`);
      continue;
    }
    if(a.kind!=='prop'&&b.kind!=='prop'&&a.lg===b.lg&&a.id===b.id){
      add('hard','Both sides of one game',`${a.pick} and ${b.pick} are the same game. One of them has to lose.`);
      continue;
    }
    if(a.kind==='prop'&&b.kind==='prop'&&a.pid===b.pid){
      const jr=jointRate(a,b);
      add('soft','Two props on the same player',
        `${a.player}: ${a.stat} and ${b.stat}. These move together, so multiplying their odds is wrong.`+
        (jr?` In his log both landed in <b>${jr.both} of ${jr.n}</b> games (${(jr.joint*100).toFixed(0)}%), against ${(jr.indep*100).toFixed(0)}% if they were independent \u2014 ${jr.lift>1.1?'better':jr.lift<0.9?'worse':'about the same as'} than the parlay math assumes.`:' Not enough shared games in his log to measure it.'));
      continue;
    }
    const ka=gameKeyOf(a), kb=gameKeyOf(b);
    if(ka&&kb&&ka===kb){
      // a prop and that game's side, or two props from one game
      const sideLeg=a.kind!=='prop'?a:(b.kind!=='prop'?b:null), pl=a.kind==='prop'?a:b;
      if(sideLeg&&pl.at&&pl.opp){
        const backingOpp=(sideLeg.pick||'').toUpperCase().includes(String(pl.opp).toUpperCase());
        if(backingOpp&&pl.dir==='over')
          add('soft','Pulling against yourself',`You have ${pl.player} over ${pl.line} ${pl.stat} and ${sideLeg.pick} in the same game. Players usually go over when their own side is doing well, so these two fight each other.`);
        else add('soft','Same game as another leg',`${pl.pick} and ${sideLeg.pick} are the same game, so they rise and fall together. The combined odds below assume they do not.`);
      } else {
        add('soft','Two legs from one game',`${a.pick} and ${b.pick} come from the same game. Books price these as a same-game parlay for a reason \u2014 the straight multiplication below overstates how long the price should be.`);
      }
    }
  }
  // many legs, one game
  const byGame={};
  legs.forEach(l=>{const k=gameKeyOf(l); if(k) byGame[k]=(byGame[k]||0)+1;});
  const worst=Object.entries(byGame).sort((a,b)=>b[1]-a[1])[0];
  if(worst&&worst[1]>=3) add('soft','Three or more legs in one game',`${worst[1]} of your ${legs.length} legs are the same game. Treat the combined number as a rough ceiling, not a price.`);
  const unpriced=legs.filter(l=>legDec(l)==null);
  if(unpriced.length)
    add('hard','A leg has no price',`${unpriced.map(l=>esc(l.pick)).join(', ')} \u2014 the model says nothing about ${unpriced.length>1?'these sides':'this side'} and no book odds are typed in, so there is nothing to pay out on. Put your book\u2019s number in the odds box next to ${unpriced.length>1?'them':'it'}.`);
  const modelOnly=legs.filter(l=>l.kind==='prop'&&!americanDec(l.odds)&&legDec(l)!=null);
  if(modelOnly.length)
    add('soft','Some props are priced off the model',`${modelOnly.length} prop${modelOnly.length>1?'s have':' has'} no book odds typed in, so ${modelOnly.length>1?'their':'its'} edge shows as zero. Put your book\u2019s price in to see whether there is anything there.`);
  const fades=legs.filter(l=>l.src==='fade');
  if(fades.length)
    add('soft','Against the model',`${fades.map(l=>esc(l.pick)).join(', ')} \u2014 the model likes the other side ${fades.length>1?'of those games':'of that game'}. Fine if that is the bet you want, but the price shown is the model\u2019s number flipped, not an independent read.`);
  const seen=new Set(), dedup=[];
  for(const c of out){ const k=c.sev+'|'+c.t+'|'+c.d; if(!seen.has(k)){ seen.add(k); dedup.push(c); } }
  return dedup.sort((a,b)=>(a.sev==='hard'?0:1)-(b.sev==='hard'?0:1));
}

async function loadSlip(){
  if(S.slipFlight) return; S.slipFlight=true;
  renderSlip();
  const need=[], props=[];
  for(const b of S.slip.open) for(const l of b.legs){ if(l.kind==='prop') props.push(l); else if(!l.res) need.push(l.lg+'|'+l.d); }
  for(const l of S.slip.legs){ if(l.kind==='prop') props.push(l); else need.push(l.lg+'|'+l.d); }
  await loadPropLogs(props);
  await Promise.all([...new Set(need)].map(async k=>{
    const [lg,d]=k.split('|'); const L=LEAGUES[lg]; if(!L) return;
    const q=new URLSearchParams(L.params||{}); q.set('dates',d.replace(/-/g,''));
    try{ const data=await getJSON(API+L.path+'/scoreboard?'+q,20000);
      for(const ev of (data.events||[]).map(norm)) S.slipEv[lg+'|'+ev.id]=ev; }catch(e){}
  }));
  slipSettle(); S.slipFlight=false; S.slipLast=Date.now();
  if(S.league==='slip') renderSlip();
}
function renderSlip(){
  const el=$('hist'); const sl=S.slip;
  const money=n=>(n<0?'-':'')+'$'+Math.abs(n).toFixed(2).replace(/\.00$/,'');
  const decs=sl.legs.map(legDec);
  const ok=sl.legs.length>0&&decs.every(d=>d!=null);
  const dec=ok?decs.reduce((a,b)=>a*b,1):null;
  const modelP=sl.legs.every(l=>l.win!=null)?sl.legs.reduce((a,l)=>a*legModelP(l),1):null;
  const mktP=dec?1/dec:null;
  const edge=(modelP!=null&&mktP!=null)?(modelP/mktP-1):null;
  const stake=S.slipStake!=null?S.slipStake:Math.min(50,Math.max(1,Math.floor(sl.bank)));
  const legHTML=sl.legs.map((l,i)=>{
    const d=decs[i], book=americanDec(l.odds);
    const mp=legModelP(l), ed=(mp!=null&&d)?(mp-1/d):null;
    const where=l.kind==='prop'
      ? `${esc(l.at||'')} ${esc(l.opp||'')} \u00b7 ${esc(HLG[l.lg]||l.lg)}${l.n?` \u00b7 ${l.hits} of ${l.n} in his log`:''}`
      : `${esc(l.away)} @ ${esc(l.home)} \u00b7 ${esc(HLG[l.lg]||l.lg)}${l.src==='you'?' \u00b7 your pick':''}`;
    return `<div class="leg"><div><span class="lp">${esc(l.pick)}</span> <span class="muted">${where}</span></div>
      <div class="lrow"><span class="lo">${l.win!=null?l.win+'% \u00b7 ':''}${amer(d)}${ed!=null?` \u00b7 <b class="${ed>0?'good':'bad'}">${ed>0?'+':''}${(ed*100).toFixed(1)}%</b>`:''}${book?'':' <span class="muted">est</span>'}</span>
      <input class="legodds" type="text" data-legodds="${i}" value="${esc(l.odds||'')}" placeholder="odds" aria-label="Book odds for ${esc(l.pick)}">
      <button class="mvx" type="button" data-slipx="${esc(l.lg)}|${esc(l.id)}|${esc(l.side||'')}" aria-label="Remove leg">\u2715</button></div></div>`;
  }).join('');
  const conflicts=slipConflicts(sl.legs);
  const blocked=conflicts.some(c=>c.sev==='hard');
  const betHTML=(b,open)=>{
    const dd=b.legs.filter(l=>!l.res||l.res!=='P').reduce((a,l)=>a*(l.dec||1),1);
    return `<div class="bet ${b.settled?(b.won?'won':'lost'):''}">
      <div class="bt"><span>${b.legs.length}-leg \u00b7 ${money(b.stake)} to win ${money(Math.round(b.stake*dd*100)/100-b.stake)}</span>
      <span>${b.settled?(b.won?`<span class="lw">Won ${money(b.payout)}</span>`:'<span class="ll">Lost</span>'):'<span class="muted">Open</span>'}</span></div>
      <ul>${b.legs.map(l=>`<li>${l.res?`<span class="${l.res==='W'?'lw':l.res==='L'?'ll':''}">${l.res}</span> `:'\u00b7 '}${esc(l.pick)} <span class="muted">${esc(l.away)} @ ${esc(l.home)}${l.final?' \u00b7 '+esc(l.final):''}</span></li>`).join('')}</ul></div>`;
  };
  const roi=sl.done.length?sl.done.reduce((a,b)=>a+(b.payout-b.stake),0):0;
  el.innerHTML=`<div class="slip-wrap">
    <div class="panel"><h3>Play-money bankroll</h3>
      <div class="slip-bank"><span class="b">${money(sl.bank)}</span><span class="muted">started at ${money(SLIP_START)}${sl.done.length?` \u00b7 ${sl.done.length} settled \u00b7 ${roi>=0?'+':''}${money(roi)} all time`:''}</span></div>
      <p class="sub" style="margin-top:8px">Pretend money. Legs use your typed odds, else Vegas + 2.5%.</p>
    </div>
    <div class="panel"><h3>Current slip${sl.legs.length?` \u00b7 ${sl.legs.length} leg${sl.legs.length>1?'s':''}`:''}</h3>
      ${sl.legs.length?legHTML:'<p class="sub">Empty. Tap <b>+ Slip</b> on a game card or add a prop from <b>Props</b>.</p>'}
      ${sl.legs.length?`<div class="slip-sum">
        <div><div class="k">Payout odds</div><div class="v">${amer(dec)}</div></div>
        <div><div class="k">Market chance</div><div class="v">${mktP!=null?(mktP*100).toFixed(1)+'%':'\u2014'}</div></div>
        <div><div class="k">Model chance</div><div class="v">${modelP!=null?(modelP*100).toFixed(1)+'%':'\u2014'}</div></div>
        <div><div class="k">Model vs market</div><div class="v ${edge!=null?(edge>0?'good':'bad'):''}">${edge!=null?((edge>0?'+':'')+(Math.abs(edge)>9?'900':(edge*100).toFixed(0))+'%'):'\u2014'}</div></div>
      </div>
      ${Math.abs(edge||0)>1?'<p class="sub" style="margin:8px 0 0">That gap is huge because a leg is a long shot. Long shots are where model and market disagree most, and where the model has been least reliable \u2014 read it as noise, not a signal.</p>':''}
      ${conflicts.length?`<h4 style="margin:12px 0 2px">What to watch</h4>${conflicts.map(c=>`<div class="conf ${c.sev}"><span>${c.sev==='hard'?'\u26d4':'\u26a0\ufe0f'}</span><span><b class="ct">${esc(c.t)}</b>${c.d}</span></div>`).join('')}`:(sl.legs.length>1?'<p class="sub" style="margin:10px 0 0">No conflicts: every leg is a different game, so multiplying the odds is fair here.</p>':'')}
      <div class="slip-go"><input id="stake" type="text" inputmode="numeric" autocomplete="off" value="${stake}" aria-label="Stake">
        <button class="btn" type="button" data-slipgo="1"${ok&&sl.bank>=1&&!blocked?'':' disabled'}>Place ${money(stake)}</button>
        <span class="muted">to win ${dec?money(Math.round(stake*dec*100)/100-stake):'\u2014'}</span>
        <button class="btn ghost" type="button" data-slipclear="1">Clear</button></div>`:''}
    </div>
    ${sl.open.length?`<div class="panel"><h3>Open bets</h3><div style="display:flex;flex-direction:column;gap:8px">${sl.open.map(b=>betHTML(b,true)).join('')}</div></div>`:''}
    ${sl.done.length?`<div class="panel"><h3>Settled</h3><div style="display:flex;flex-direction:column;gap:8px">${sl.done.slice(0,10).map(b=>betHTML(b,false)).join('')}</div>
      <div style="margin-top:10px"><button class="btn ghost" type="button" data-slipreset="1">Reset bankroll</button></div></div>`:''}
  </div>`;
  if(S.slipFocus!=null){ const n=document.querySelector(`[data-legodds="${S.slipFocus}"]`);
    if(n){ n.focus(); const c=S.slipFocusAt==null?n.value.length:Math.min(S.slipFocusAt,n.value.length);
      try{ n.setSelectionRange(c,c); }catch(e){} } }
  const si=document.getElementById('stake');
  if(si) si.oninput=()=>{ const at=si.selectionStart; const raw=si.value.replace(/[^0-9]/g,'');
    S.slipStake=Math.max(1,Math.round(+raw||0)); renderSlip();
    const n=document.getElementById('stake');
    if(n){ n.focus(); const c=(at==null||isNaN(at))?n.value.length:Math.min(at,n.value.length);
      try{ n.setSelectionRange(c,c); }catch(e){} } };
}

/* ---- shared click handling for everything above ---- */
document.addEventListener('click',e=>{
  const t=e.target.closest('[data-my],[data-slip],[data-slipx],[data-slipgo],[data-slipclear],[data-slipreset],[data-recap],[data-jump],[data-pp],[data-ppback],[data-ppgo],[data-ppstat],[data-ppdir],[data-ppslip],[data-ppstep],[data-ppf],[data-ppbar]');
  if(!t) return;
  e.stopPropagation();
  if(t.dataset.my){ const [lg,id,side]=t.dataset.my.split('|');
    const g=(S.events||[]).find(x=>x.id===id)||S.mvEv[lg+'|'+id]||S.stEv[lg+'|'+id];
    if(g){ myToggle(lg,g,side); if(S.league==='mv') renderMV(); else if(S.league==='stars') renderStars(); else repaint(id); } return; }
  if(t.dataset.slip){ const [lg,id,side]=t.dataset.slip.split('|');
    const g=(S.events||[]).find(x=>x.id===id)||S.mvEv[lg+'|'+id]||S.stEv[lg+'|'+id];
    if(g){ slipToggle(lg,g,side||'away'); if(S.league==='mv') renderMV(); else if(S.league==='stars') renderStars(); else repaint(id);
      const tb=$('tabs').querySelector('[data-l="slip"]'); if(tb) tb.innerHTML=slipTabLabel(); setCurLbl(); } return; }
  if(t.dataset.slipx){ const [lg,id,side]=t.dataset.slipx.split('|');
    S.slip.legs=S.slip.legs.filter(l=>!(l.lg===lg&&l.id===id&&(side==null||side===''||l.side===side||l.kind==='prop'))); slipSave(); renderSlip(); render(); return; }
  if(t.dataset.slipgo){ const si=document.getElementById('stake'); slipPlace(si?si.value:50); S.slipStake=null; renderSlip(); loadSlip(); render(); return; }
  if(t.dataset.slipclear){ S.slip.legs=[]; slipSave(); renderSlip(); render(); return; }
  if(t.dataset.slipreset){ S.slip.bank=SLIP_START; S.slip.done=[]; S.slip.open=[]; S.slip.legs=[]; slipSave(); renderSlip(); render(); return; }
  if(t.dataset.recap){ store.set('recapOff',t.dataset.recap); if(S.league==='stars') renderStars(); else render(); return; }
  if(t.dataset.pp){ const [lg,id,name,img]=t.dataset.pp.split('|'); propOpen({lg,id,name,img}); return; }
  if(t.dataset.ppback){ propBack(); return; }
  if(t.dataset.ppstat){ S.props.stat=+t.dataset.ppstat; S.props.odds=''; S.props.sel=null; renderProps(); return; }
  if(t.dataset.ppstep){ const P=S.props, cur=parseFloat(propLineOf(P.stat)); const nv=Math.max(0,(isNaN(cur)?0:cur)+0.5*(+t.dataset.ppstep)); P.lines[P.stat]=String(nv); propPaint(); return; }
  if(t.dataset.ppf){ S.props.f=t.dataset.ppf; propPaint(); return; }
  if(t.dataset.ppbar){ S.props.sel=S.props.sel===t.dataset.ppbar?null:t.dataset.ppbar; propPaint(); return; }
  if(t.dataset.ppdir){ S.props.dir=t.dataset.ppdir; propPaint(); return; }
  if(t.dataset.ppslip){ propSlipToggle(); propPaint();
    const tb=$('tabs').querySelector('[data-l="slip"]'); if(tb) tb.innerHTML=slipTabLabel(); setCurLbl(); return; }
  if(t.dataset.ppgo){ const v=($('ppq')&&$('ppq').value||'').trim(); if(v.length>=2) propFind(v); return; }
  if(t.dataset.jump){ const id=t.dataset.jump; if(!S.open.has(id)){ S.open.add(id); const g=S.events.find(x=>x.id===id); repaint(id);
      if(g){ const tok=S.token; Promise.all([loadSummary(g),loadWx(g)]).then(()=>{ if(tok===S.token){ repaint(id); renderAlerts(); } }); } }
    const el=document.querySelector('[data-id="'+id+'"]'); if(el) el.scrollIntoView({behavior:'smooth',block:'center'}); return; }
});
function slipTabLabel(){ const n=S.slip.legs.length; return '\u{1F3AB} Slip'+(n?` <span class="mvn">${n}</span>`:''); }

/* ===== Props workbench (player prop research tab) ===== */
let pSeq=0;
function propRecent(){ try{ return JSON.parse(store.get('props')||'[]')||[]; }catch(e){ return []; } }
function propRemember(f){ const l=propRecent().filter(x=>!(x.lg===f.lg&&String(x.id)===String(f.id))); l.unshift({lg:f.lg,id:String(f.id),name:f.name,img:f.img||''}); store.set('props',JSON.stringify(l.slice(0,8))); }
function propOpen(f){ const P=S.props; P.lg=f.lg; P.id=String(f.id); P.name=f.name; P.img=f.img||''; P.ctx=null; P.ctxKey=null; P.stat=null; P.lines={}; P.top=[]; P.find=null; P.err=null; propRemember(f); loadProps(); }
function propBack(){ const P=S.props; P.id=null; P.ctx=null; P.ctxKey=null; P.err=null; P.busy=false; clearTimeout(S.propLiveT); renderProps(); watchRefresh(); }

async function propFind(q,prefLg){
  const my=++pSeq; const P=S.props; P.q=q; P.busy=true; P.find=null; P.err=null; P.id=null; P.ctx=null; renderProps();
  let found=[],err=null;
  try{
    const d=await getJSON(WEBAPI+'common/v3/search?limit=20&type=player&query='+encodeURIComponent(q),12000);
    const seen=new Set();
    (function walk(o){ if(!o||typeof o!=='object') return; if(Array.isArray(o)){o.forEach(walk);return;}
      const m=/l:(\d+)~a:(\d+)/.exec(o.uid||'');
      if(m&&o.displayName&&LG_BY_ID[m[1]]&&!seen.has(m[2])){ seen.add(m[2]);
        found.push({id:m[2],lg:LG_BY_ID[m[1]],name:o.displayName,sub:o.subtitle||o.description||'',img:(o.image&&(o.image.default||o.image.href))||(o.headshot&&o.headshot.href)||''}); }
      for(const k in o) if(o[k]&&typeof o[k]==='object') walk(o[k]); })(d);
  }catch(e){ err=e.name==='AbortError'?'timed out':e.message; }
  if(my!==pSeq||S.league!=='props') return;
  P.busy=false; P.find=found; P.err=err;
  if(found.length===1){ propOpen(found[0]); return; }
  if(prefLg){ const m=found.filter(f=>f.lg===prefLg&&nrm(f.name)===nrm(q)); if(m.length===1){ propOpen(m[0]); return; } }
  renderProps();
}

/* next (or current) game for a team: today's scoreboard first, then the team schedule */
async function propNext(lg,teamId){
  if(!teamId) return null;
  const L=LEAGUES[lg]; const tid=String(teamId);
  const pick=(evId,evDate,cs,state,detail)=>{
    const me=cs.find(x=>String((x.team||x).id)===tid); if(!me) return null;
    const op=cs.find(x=>x!==me); if(!op) return null;
    const t=op.team||op;
    return {id:evId,t:Date.parse(evDate||'')||0,home:me.homeAway==='home',state,detail,
      opp:{id:String(t.id||''),abbr:t.abbreviation||'',name:t.shortDisplayName||t.displayName||t.name||t.location||''}};
  };
  try{
    const q=new URLSearchParams(Object.assign({},L.params||{})).toString();
    const d=await getJSON(API+L.path+'/scoreboard'+(q?'?'+q:''),15000);
    for(const e of (d.events||[])){
      const c=(e.competitions||[])[0]||{}; const st=((c.status||e.status||{}).type||{});
      if(st.completed) continue;
      const g=pick(e.id,e.date||c.date,c.competitors||[],st.state||'pre',(c.status||e.status||{}).displayClock?((c.status||e.status||{}).type||{}).shortDetail:(st.shortDetail||''));
      if(g) return g;
    }
  }catch(e){}
  try{
    const d=await getJSON(API+L.path+'/teams/'+tid+'/schedule',15000);
    const now=Date.now()-4*36e5; let best=null;
    for(const e of (d.events||[])){
      const c=(e.competitions||[])[0]||{}; const st=((c.status||e.status||{}).type||{});
      if(st.completed) continue;
      const g=pick(e.id,e.date||c.date,c.competitors||[],st.state||'pre',st.shortDetail||'');
      if(g&&g.t>=now&&(!best||g.t<best.t)) best=g;
    }
    return best;
  }catch(e){ return null; }
}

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

async function loadProps(){
  const P=S.props; if(!P.id){ renderProps(); watchRefresh(); return; }
  const key=P.lg+'|'+P.id;
  if(P.ctx&&P.ctxKey===key){ renderProps(); return; }
  const my=++pSeq; P.busy=true; P.err=null; P.ctx=null; renderProps();
  const L=LEAGUES[P.lg]; const [sport,league]=L.path.split('/');
  const base=WEBAPI+'common/v3/sports/'+sport+'/'+league+'/athletes/'+P.id;
  if(!S.nflRanks||!S.cbbRanks){ try{ await loadData(); }catch(e){} }
  const [info,glr,dfr]=await Promise.allSettled([getJSON(base,12000),getJSON(base+'/gamelog',16000),defense(P.lg)]);
  if(my!==pSeq||S.league!=='props') return;
  const a=(info.status==='fulfilled'&&(info.value.athlete||info.value))||{};
  const gl=glr.status==='fulfilled'?parseGameLog(glr.value):null;
  const def=dfr.status==='fulfilled'?dfr.value:null;
  const teamId=val(a,'team','id');
  const next=await propNext(P.lg,teamId);
  if(my!==pSeq||S.league!=='props') return;
  const [roster,myRoster]=await Promise.all([next&&next.opp&&next.opp.id?propRoster(P.lg,next.opp.id):null,teamId?propRoster(P.lg,teamId):null,propData(P.lg)]);
  if(my!==pSeq||S.league!=='props') return;
  P.busy=false; P.ctxKey=key;
  if(!gl||!gl.rows.length||!gl.labels.length){ P.err=glr.status==='rejected'?('ESPN game log wouldn’t load ('+esc(glr.reason&&glr.reason.message||'error')+').'):'ESPN has no game log for this player yet.'; renderProps(); return; }
  const aug=propAugment(P.lg,gl); // Props v2: named football columns, combined stats, rest days, margins
  const opp=r=>def&&r.opp&&def.teams[r.opp.id];
  const w=r=>{const t=opp(r); return t?def.avg/t.pa:1;};
  P.ctx={a,gl,def,opp,w,labels:gl.labels,rows:gl.rows,keys:aug.keys,names:gl.names,teamId:teamId?String(teamId):'',next,roster,myRoster,
    team:val(a,'team','displayName')||'',pos:val(a,'position','displayName')||val(a,'position','abbreviation')||'',posAbbr:val(a,'position','abbreviation')||'',
    head:val(a,'headshot','href')||P.img||'',inj:(a.injuries||[])[0]||null};
  const num=gl.labels.map((l,i)=>({l,i})).filter(c=>gl.rows.filter(r=>/^-?\d+(\.\d+)?$/.test(String(r.stats[c.i]==null?'':r.stats[c.i]).replace(/,/g,''))).length>=Math.ceil(gl.rows.length*0.6));
  P.ctx.num=num;
  P.top=propTop(P.lg,P.ctx.pos,num);
  if(P.stat==null||!num.some(c=>c.i===P.stat)) P.stat=(['PTS','Pass YDS','Rush YDS','Rec YDS','REC','YDS','H','K','REB','AST'].map(x=>num.find(c=>c.l===x)).find(Boolean)||num[0]||{i:null}).i;
  if(P.top.length&&!P.top.some(c=>c.i===P.stat)) P.stat=P.top[0].i;
  if(P.pending){ const col=num.find(x=>x.l===P.pending.lab); if(col){ P.stat=col.i; P.lines[col.i]=String(P.pending.line); P.dir=P.pending.dir; } P.pending=null; } // opened from a saved prop
  renderProps();
  propLiveStart();
}

function propVals(i){
  const c=S.props.ctx; if(!c||i==null) return [];
  return c.rows.map(r=>({r,v:parseFloat(String(r.stats[i]==null?'':r.stats[i]).replace(/,/g,''))})).filter(x=>!isNaN(x.v));
}
function propHit(xs,line){
  const n=xs.length; if(!n) return {n:0,o:0,pct:null,avg:null};
  const avg=xs.reduce((s,x)=>s+x.v,0)/n;
  if(isNaN(line)) return {n,o:0,pct:null,avg};
  const o=xs.filter(x=>x.v>line).length, u=xs.filter(x=>x.v<line).length;
  return {n,o,u,p:n-o-u,pct:o/n,avg};
}
/* chance this player goes over (or under) a line.
   Two readings: how often he has actually done it, and a normal curve around his
   opponent-weighted average using his own game-to-game spread. Blended, because a
   10-game hit rate alone is jumpy and a normal curve alone ignores his real shape. */
function normCdf(z){ const t=1/(1+0.2316419*Math.abs(z));
  const d=0.3989423*Math.exp(-z*z/2);
  let pr=d*t*(0.3193815+t*(-0.3565638+t*(1.781478+t*(-1.821256+t*1.330274))));
  return z>0?1-pr:pr; }
function propProb(vals,line,dir,wfn){
  const n=vals.length; if(!n||isNaN(line)) return null;
  const over=vals.filter(x=>x.v>line).length, push=vals.filter(x=>x.v===line).length;
  const dec=n-over-push;
  const hit=(n-push)>0?over/(n-push):null;          // observed, pushes removed
  const sw=wfn?vals.reduce((s,x)=>s+wfn(x.r),0):n;
  const mu=wfn?vals.reduce((s,x)=>s+wfn(x.r)*x.v,0)/sw:vals.reduce((s,x)=>s+x.v,0)/n;
  const m0=vals.reduce((s,x)=>s+x.v,0)/n;
  const sd=Math.sqrt(vals.reduce((s,x)=>s+(x.v-m0)*(x.v-m0),0)/Math.max(1,n-1))||1;
  const curve=1-normCdf((line-mu)/sd);
  // the hit rate earns its weight as the sample grows; at 10 games it is about half
  const w=Math.min(0.6,n/20);
  let p=hit!=null?(w*hit+(1-w)*curve):curve;
  if(dir==='under') p=1-p;
  return {p:clampP(p),n,over,push,hit:hit==null?null:(dir==='under'?1-hit:hit),curve:dir==='under'?1-curve:curve,mu,sd};
}
function propTile(k,big,sub,cls,title){
  return `<div class="tile"${title?` title="${esc(title)}"`:''}><div class="k">${esc(k)}</div><div class="v ${cls||''}" style="font-size:21px">${big}</div>${sub?`<div class="s">${sub}</div>`:''}</div>`;
}

/* the three stats that matter for this player's sport and position */
function propTop(lg,pos,num){
  const p=String(pos||'').toUpperCase(); let want;
  if(lg==='nba'||lg==='cbb') want=['PTS','REB','AST'];
  else if(lg==='mlb') want=/PITCH|^P$|^SP$|^RP$/.test(p)?['IP','K','ER']:['H','RBI','HR'];
  else if(/QUARTERBACK|^QB$/.test(p)) want=['Pass YDS','Pass TD','CMP'];
  else if(/RUNNING ?BACK|FULLBACK|^RB$|^FB$/.test(p)) want=['Rush YDS','Rush+Rec YDS','CAR'];
  else if(/RECEIVER|TIGHT ?END|^WR$|^TE$/.test(p)) want=['REC','Rec YDS','Rec TD'];
  else if(/KICKER|PUNTER|^PK$|^K$|^P$/.test(p)) want=['FG','PTS','XP'];
  else if(/BACK|LINEBACKER|SAFETY|CORNER|END|TACKLE|^LB$|^CB$|^S$|^DE$|^DT$/.test(p)) want=['TOT','SOLO','SACK'];
  else want=['Rec YDS','Rush YDS','REC'];
  if(lg==='nba'||lg==='cbb') want=want.concat(['PRA','3PM']);
  const out=[];
  for(const l of want){ const c=num.find(x=>x.l===l); if(c&&!out.includes(c)) out.push(c); }
  for(const c of num){ if(out.length>=3) break; if(!out.includes(c)) out.push(c); }
  return out.slice(0,(lg==='nba'||lg==='cbb')?5:3);
}
function propLineOf(i){ const v=S.props.lines&&S.props.lines[i]; return v==null?'':v; }
function propMini(col,active){
  const ln=parseFloat(propLineOf(col.i));
  const vals=propVals(col.i);
  const h=propHit(vals,ln), l5=propHit(vals.slice(0,5),ln);
  const last=vals.slice(0,10).reverse();
  const mx=Math.max(...last.map(x=>x.v),isNaN(ln)?0:ln,1);
  const bars=last.map(x=>`<i class="${isNaN(ln)?'':x.v>ln?'over':x.v<ln?'under':'push'}" style="height:${Math.max(10,x.v/mx*100).toFixed(0)}%" title="${esc(x.v)}"></i>`).join('');
  const big=!h.n?'\u2014':(h.pct==null?h.avg.toFixed(1):pctTxt(h.pct));
  const cls=h.pct==null?'':h.pct>=.6?'good':h.pct<=.4?'bad':'';
  const sub=!h.n?'no games':(h.pct==null?`avg \u00b7 L5 ${l5.avg!=null?l5.avg.toFixed(1):'\u2014'}`:`${h.o} of ${h.n} \u00b7 avg ${h.avg.toFixed(1)}`);
  const c=S.props.ctx;
  const og=c&&c.next&&c.next.opp&&c.def?c.def.teams[c.next.opp.id]:null;
  const G=og?gradeFor(og,col.l):null, ogr=G&&G.g;
  let matchup='';
  if(G){
    const band=vals.filter(x=>{const q=gradeFor(c.opp(x.r),col.l); return q&&q.g===ogr;});
    const bh=propHit(band,ln);
    const gc='AB'.includes(ogr)?'bad':'DF'.includes(ogr)?'good':'';
    const tail=!bh.n?`no grade-${ogr} games yet`:(bh.pct==null?`${bh.avg.toFixed(1)} avg in ${bh.n}`:`${bh.o} of ${bh.n} over`);
    matchup=`<div class="mu" title="${esc((c.next.opp.name||c.next.opp.abbr)+': #'+G.rank+' of '+G.n+' by '+G.src+(G.detail?' ('+G.detail+')':'')+'. A = toughest 20%, F = easiest 20%. His '+col.l+' vs grade-'+ogr+' defenses: '+tail+'.')}"><span>${c.next.home?'vs':'@'} ${esc(c.next.opp.abbr||c.next.opp.name)} <b class="${gc}">${ogr}</b> <span class="muted">#${G.rank}</span></span><span class="muted">${esc(tail)}</span></div>`;
  }
  return `<div class="pmc${active?' on':''}"><button class="pmbtn" type="button" data-ppstat="${col.i}" style="all:unset;cursor:pointer;display:grid;gap:4px"><span class="nm">${esc(col.l)}</span><span class="big ${cls}">${big}</span><span class="sm">${esc(sub)}</span></button><div class="spark">${bars}</div>${matchup}<input type="text" inputmode="decimal" autocomplete="off" placeholder="line" value="${esc(propLineOf(col.i))}" data-ppml="${col.i}" aria-label="${esc(col.l)} line"></div>`;
}

/* the grade to show for a given stat: the per-category split when the model has one */
function gradeFor(t,label){
  const P=S.props, c=P.ctx; if(!t||!c) return null;
  return statGrade(P.lg,t,c.pos,label)||dGradeT(t,c.def);
}

function propSlipToggle(){
  const P=S.props, c=P.ctx; if(!c||!c.next) return;
  const i=P.stat, lab=(c.num.find(x=>x.i===i)||{l:''}).l;
  const line=parseFloat(propLineOf(i)); if(isNaN(line)) return;
  const dir=P.dir||'over', id=propLegId(P,lab,dir);
  if(slipHas(P.lg,id)){ S.slip.legs=S.slip.legs.filter(l=>!(l.lg===P.lg&&l.id===id)); slipSave(); return; }
  if(S.slip.legs.length>=10) return;
  const pr=propProb(propVals(i),line,dir,c.w); if(!pr) return;
  S.slip.legs.push({kind:'prop',lg:P.lg,id,pid:String(P.id),gid:String(c.next.id||''),
    d:c.next.t?ymd(new Date(c.next.t)):'',
    player:c.a.displayName||P.name,pos:c.pos||'',stat:lab,line,dir,
    pick:`${c.a.displayName||P.name} ${dir==='over'?'o':'u'}${line} ${lab}`,
    away:c.next.home?(c.next.opp.abbr||''):(c.team?String(c.team).split(' ').pop():''),
    home:c.next.home?(c.team?String(c.team).split(' ').pop():''):(c.next.opp.abbr||''),
    opp:c.next.opp.abbr||'',at:c.next.home?'vs':'@',
    win:Math.round(pr.p*1000)/10,n:pr.n,hits:pr.over,odds:P.odds||'',src:'you'});
  slipSave();
}

function renderProps(){
  const P=S.props, box=$('hist');
  const search=`<div class="prop"><div class="row"><input id="ppq" type="search" placeholder="Player name — Mahomes, Doncic, Judge…" value="${esc(P.q||'')}" aria-label="Player search" style="flex:1;min-width:160px;width:auto"><button class="btn" type="button" data-ppgo="1">Search</button></div></div>`;
  if(!P.id){
    const rec=propRecent();
    let body=search;
    if(P.busy) body+=`<p class="muted">Searching players…</p>`;
    else if(P.find&&P.find.length) body+=`<h3>Players</h3><div class="plist">${P.find.map(f=>`<button class="pbtn" type="button" data-pp="${f.lg}|${f.id}|${esc(f.name)}|${esc(f.img)}">${f.img?`<img src="${esc(f.img)}" alt="" loading="lazy">`:'<span class="ph"></span>'}<span><b>${esc(f.name)}</b><span>${esc(f.sub)}</span></span><em>${esc(HLG[f.lg]||'')}</em></button>`).join('')}</div>`;
    else if(P.find) body+=`<p class="muted">No NFL, college football, NBA, college basketball or MLB players match “${esc(P.q||'')}”.</p>`;
    else if(P.err) body+=`<p class="muted">Player search couldn’t reach ESPN (${esc(P.err)}).</p>`;
    else body+=`<p class="muted">Search any NFL, CFB, NBA, CBB or MLB player.</p>`;
    if(S.watch.length) body+=`<h4 style="margin:12px 0 6px">⭐ Saved props</h4>${watchRowsHTML()}`;
    if(rec.length) body+=`<h4 style="margin:10px 0 6px">Recent</h4><div class="plist">${rec.map(f=>`<button class="pbtn" type="button" data-pp="${f.lg}|${f.id}|${esc(f.name)}|${esc(f.img)}">${f.img?`<img src="${esc(f.img)}" alt="" loading="lazy">`:'<span class="ph"></span>'}<span><b>${esc(f.name)}</b><span class="muted">tap to reopen</span></span><em>${esc(HLG[f.lg]||'')}</em></button>`).join('')}</div>`;
    box.innerHTML=`<div class="panel">${body}</div>`;
    return;
  }
  if(P.busy){ box.innerHTML=`<div class="panel"><p class="muted" style="margin:0">Loading ${esc(P.name)}…</p></div>`; return; }
  const c=P.ctx;
  if(!c){ box.innerHTML=`<div class="panel"><p style="margin:0 0 10px">${esc(P.err||'Couldn’t load this player.')}</p><p style="margin:0"><button class="linkbtn" type="button" data-ppback="1">← Another player</button></p></div>`; return; }
  const L=LEAGUES[P.lg];
  const line=parseFloat(propLineOf(P.stat));
  const i=P.stat, lab=(c.num.find(x=>x.i===i)||{l:''}).l;
  const vals=propVals(i);
  const og=c.next&&c.next.opp&&c.def?c.def.teams[c.next.opp.id]:null;
  const G=og?gradeFor(og,lab):null, ogr=G&&G.g;
  const gradeOf=r=>{const q=gradeFor(c.opp(r),lab); return q&&q.g;};

  /* header */
  const injTxt=c.inj?(c.inj.status||val(c.inj,'type','description')||''):'';
  let out=`<div class="phead">${c.head?`<img src="${esc(c.head)}" alt="">`:''}<div><h3 style="margin:0">${esc(c.a.displayName||P.name)}</h3>
    <p class="sub" style="margin:2px 0 0">${esc([c.pos,c.team,HLG[P.lg]].filter(Boolean).join(' · '))}${injTxt?` · <span class="st-out">${esc(injTxt)}</span>`:''}</p></div></div>`;
  if(c.next){
    const when=c.next.state==='in'?'LIVE now':(c.next.t?new Date(c.next.t).toLocaleString([], {weekday:'short',month:'numeric',day:'numeric',hour:'numeric',minute:'2-digit'}):'next game');
    out+=`<p class="sub" style="margin:0">Next: <b>${c.next.home?'vs':'@'} ${esc(c.next.opp.abbr||c.next.opp.name)}</b> · ${esc(when)}${G?` · ${esc(lab)} D <b class="${'AB'.includes(ogr)?'bad':'DF'.includes(ogr)?'good':''}">${ogr}</b> <span class="muted">#${G.rank}/${G.n}</span>`:''}</p>`;
  }
  out+=`<p style="margin:0"><button class="linkbtn" type="button" data-ppback="1">← Another player</button> · <a href="https://www.espn.com/${L.web}/player/_/id/${esc(P.id)}" target="_blank" rel="noopener">ESPN profile</a></p>`;

  if(!c.num.length||i==null){ box.innerHTML=`<div class="panel">${out}<p class="muted">ESPN’s game log for this player has no numeric columns to work a prop against.</p></div>`; return; }

  /* stat chips: the position's key stats first, then every other numeric column */
  const order=[...(P.top||[]),...c.num.filter(x=>!(P.top||[]).includes(x))];
  const avgOf=ix=>{ const v=propVals(ix); return v.length?v.reduce((s,x)=>s+x.v,0)/v.length:null; };
  out+=`<div class="pp-stats" role="tablist" aria-label="Stat">${order.map(x=>{ const a=avgOf(x.i); return `<button type="button" role="tab" aria-selected="${x.i===i}" class="pp-st${x.i===i?' on':''}" data-ppstat="${x.i}"><span>${esc(x.l)}</span><b>${a==null?'—':a.toFixed(1)}</b></button>`; }).join('')}</div>`;

  /* line control: over/under, stepper, and a slider across his range */
  const ln=propEnsureLine(i); const [lo,hi]=propRange(i); const dir=P.dir||'over';
  out+=`<div class="pp-ctl"><span class="seg"><button type="button" data-ppdir="over" class="${dir==='over'?'on':''}">Over</button><button type="button" data-ppdir="under" class="${dir==='under'?'on':''}">Under</button></span>
    <div class="pp-step"><button type="button" data-ppstep="-1" aria-label="Lower the line">−</button><input id="ppLine" type="text" inputmode="decimal" autocomplete="off" value="${esc(ln)}" aria-label="${esc(lab)} line"><button type="button" data-ppstep="1" aria-label="Raise the line">+</button></div>
    <span class="pp-stat-l">${esc(lab)}</span>
    <input id="ppRange" type="range" min="${lo}" max="${hi}" step="0.5" value="${esc(ln)}" aria-label="Drag to set the ${esc(lab)} line"></div>`;
  out+=`<div id="ppOut"></div>`;

  /* opponent injuries, tucked away */
  if(c.next&&c.roster){
    const hurt=c.roster.filter(x=>x.st&&!/^active$/i.test(x.st));
    out+=`<details class="pp-more"><summary>${esc(c.next.opp.abbr||c.next.opp.name)} injuries <span class="ipill ${hurt.length?'out':''}">${hurt.length} listed</span></summary>${hurt.length?`<ul class="pp-inj">${hurt.map(x=>`<li><b>${esc(x.name)}</b> <span class="muted">${esc(x.pos)}</span> <span class="st-out">${esc(x.st)}</span>${x.note?` <span class="muted">${esc(x.note)}</span>`:''}</li>`).join('')}</ul>`:'<p class="muted" style="margin:6px 0 0">No injury designations on ESPN’s roster.</p>'}</details>`;
  }
  out+=`<details class="pp-more"><summary>What this tab can’t show</summary><p class="sub" style="margin:6px 0 0">Built off ESPN’s public feeds: game logs, standings, rosters and injuries. No historical prop lines, pitch-by-pitch, shot or target locations, play types or target share.</p></details>`;

  box.innerHTML=`<div class="panel">${out}</div>`;
  propPaint();
}

/* default line = just above his median, so the page is live the moment it opens */
function propEnsureLine(i){
  const P=S.props; const cur=propLineOf(i); if(cur!==''&&!isNaN(parseFloat(cur))) return cur;
  const v=propVals(i).map(x=>x.v).sort((a,b)=>a-b); if(!v.length) return '';
  const m=v.length%2?v[(v.length-1)/2]:(v[v.length/2-1]+v[v.length/2])/2;
  const ln=String(Math.floor(m)+0.5); P.lines[i]=ln; return ln;
}
function propRange(i){
  const v=propVals(i).map(x=>x.v); if(!v.length) return [0,10];
  return [Math.max(0,Math.floor(Math.min(...v))),Math.ceil(Math.max(...v))+0.5];
}
/* repaint only the parts that depend on the stat + line, so typing or dragging keeps focus */
function propPaint(){
  const P=S.props, c=P.ctx, host=$('ppOut'); if(!c||!host) return;
  const i=P.stat, lab=(c.num.find(x=>x.i===i)||{l:''}).l;
  const line=parseFloat(propLineOf(i)), hasLine=!isNaN(line), dir=P.dir||'over';
  const rg=$('ppRange'); if(rg&&document.activeElement!==rg&&hasLine) rg.value=line;
  const li=$('ppLine'); if(li&&document.activeElement!==li) li.value=propLineOf(i);
  document.querySelectorAll('[data-ppdir]').forEach(b=>b.classList.toggle('on',b.dataset.ppdir===dir));
  const vals=propVals(i);
  const og=c.next&&c.next.opp&&c.def?c.def.teams[c.next.opp.id]:null;
  const G=og?gradeFor(og,lab):null, ogr=G&&G.g;
  const gradeOf=r=>{const q=gradeFor(c.opp(r),lab); return q&&q.g;};
  const act=document.activeElement, actSel=act&&act.tagName==='INPUT'?[act.id,act.dataset.ppml,act.selectionStart]:null;
  const top=$('ppTop'); if(top) top.innerHTML='';
  const fmtV=v=>Number.isInteger(v)?v:(+v).toFixed(1);

  /* filters: tap one to narrow the chart and the hit rate */
  const F=[['all','All',vals],['l5','Last 5',vals.slice(0,5)],['l10','Last 10',vals.slice(0,10)],
    ['home','Home',vals.filter(x=>x.r.atVs!=='@')],['away','Away',vals.filter(x=>x.r.atVs==='@')]];
  if(c.next&&c.next.opp&&c.next.opp.id) F.push(['opp','vs '+(c.next.opp.abbr||c.next.opp.name),vals.filter(x=>x.r.opp&&String(x.r.opp.id)===String(c.next.opp.id))]);
  if(c.def){ F.push(['tough','Tough D (A–B)',vals.filter(x=>'AB'.includes(gradeOf(x.r)||'-'))],['soft','Soft D (D–F)',vals.filter(x=>'DF'.includes(gradeOf(x.r)||'-'))]);
    if(ogr) F.push(['gr',`Grade-${ogr} D`,vals.filter(x=>gradeOf(x.r)===ogr)]); }
  const Fs=F.filter(f=>f[0]==='all'||f[2].length);
  const fk=Fs.some(f=>f[0]===P.f)?P.f:'all'; const cur=Fs.find(f=>f[0]===fk); const sel=cur[2]; const inSel=new Set(sel.map(x=>x.r.id));
  const won=x=>dir==='over'?x.v>line:x.v<line;
  const hitN=xs=>hasLine?xs.filter(won).length:null;
  const h=hitN(sel), pct=hasLine&&sel.length?h/sel.length:null;
  const hcls=pct==null?'':pct>=.6?'good':pct<=.4?'bad':'';

  /* headline: hit count, model probability ring, fair odds */
  const pr=hasLine?propProb(vals,line,dir,c.w):null;
  const fair=pr?(pr.p>=.5?'-'+Math.round(100*pr.p/(1-pr.p)):'+'+Math.round(100*(1-pr.p)/pr.p)):'—';
  let out=propLiveHTML(c,i,lab,line,dir)+`<div class="pp-head"><div class="pp-big"><b class="${hcls}">${hasLine?`${h}/${sel.length}`:'—'}</b><span>${hasLine?`${dir} ${fmtV(line)} ${esc(lab)} · ${esc(cur[1].toLowerCase())}`:'set a line'}</span></div>
    ${pr?`<div class="pp-ring" style="--p:${(pr.p*100).toFixed(0)}" title="Blend of his hit rate and a curve around his opponent-weighted average"><b>${(pr.p*100).toFixed(0)}%</b><span>model</span></div><div class="pp-fair"><b>${fair}</b><span>fair odds</span></div>`:''}</div>`;

  /* chart: every game oldest → newest; tap a bar for that game */
  const games=[...vals].reverse();
  const max=Math.max(...games.map(x=>x.v),hasLine?line:0,1)*1.1, H=120;
  const bars=games.map(x=>{ const cls=!hasLine?'':x.v===line?'push':won(x)?'hit':'miss';
    return `<button type="button" class="pp-bar${inSel.has(x.r.id)?'':' dim'}${P.sel===x.r.id?' sel':''}" data-ppbar="${esc(x.r.id)}" aria-label="${esc((x.r.opp&&x.r.opp.abbreviation)||'')} ${fmtV(x.v)}"><em>${fmtV(x.v)}</em><i class="${cls}" style="height:${Math.max(3,x.v/max*H).toFixed(0)}px"></i></button>`; }).join('');
  const labs=games.map(x=>`<span>${esc((x.r.atVs==='@'?'@':'')+((x.r.opp&&x.r.opp.abbreviation)||''))}</span>`).join('');
  const wide=games.length>14?` style="min-width:${games.length*26}px"`:'';
  out+=`<div class="pp-chart"><div${wide}><div class="pp-bars">${hasLine?`<div class="pp-line" style="bottom:${(line/max*H).toFixed(0)}px"><span>${fmtV(line)}</span></div>`:''}${bars}</div><div class="pp-labs">${labs}</div></div></div>`;

  /* tapped game */
  const sg=P.sel&&vals.find(x=>x.r.id===P.sel);
  if(sg){ const r=sg.r, t=c.opp(r), q=gradeFor(t,lab), dt=r.date?new Date(r.date).toLocaleDateString([], {weekday:'short',month:'numeric',day:'numeric'}):'';
    const statLine=c.labels.map((l,k)=>r.stats[k]!=null&&r.stats[k]!==''?`${esc(l)} <b>${esc(r.stats[k])}</b>`:'').filter(Boolean).join(' · ');
    out+=`<div class="pp-game"><div><b>${esc(dt)}</b> ${esc(r.atVs||'')} ${esc((r.opp&&r.opp.abbreviation)||'')} · ${esc([r.res,r.score].filter(Boolean).join(' '))}${q?` · D <b class="${'AB'.includes(q.g)?'bad':'DF'.includes(q.g)?'good':''}">${q.g}</b> <span class="muted">#${q.rank}</span>`:''}${hasLine?` · <b class="${sg.v===line?'':won(sg)?'good':'bad'}">${sg.v===line?'push':won(sg)?'hit':'miss'}</b>`:''}</div><div class="muted">${statLine}</div></div>`; }

  /* filter chips */
  out+=`<div class="pp-filt">${Fs.map(([k,l,xs])=>{ const n=hitN(xs); const pc=hasLine&&xs.length?n/xs.length:null; const cl=pc==null?'':pc>=.6?'good':pc<=.4?'bad':'';
    return `<button type="button" class="pp-f${k===fk?' on':''} ${cl}" data-ppf="${k}">${esc(l)}<b>${hasLine?`${n}/${xs.length}`:(xs.reduce((s,x)=>s+x.v,0)/xs.length).toFixed(1)}</b></button>`; }).join('')}</div>`;

  /* quick read */
  const sw=vals.reduce((s,x)=>s+c.w(x.r),0)||1, wavg=vals.reduce((s,x)=>s+c.w(x.r)*x.v,0)/sw;
  const avg=vals.length?vals.reduce((s,x)=>s+x.v,0)/vals.length:0, l5=vals.slice(0,5), l5a=l5.length?l5.reduce((s,x)=>s+x.v,0)/l5.length:null;
  const sg1=x=>(x>=0?'+':'')+x.toFixed(1);
  out+=`<div class="strip" style="padding-block:10px 0">${stripHTML([[wavg.toFixed(1),'opp-weighted avg'],[l5a!=null?sg1(l5a-avg):null,'last 5 vs season',l5a!=null?(l5a>=avg?'good':'bad'):''],
    [hasLine?sg1(wavg-line):null,'avg vs line',hasLine?((wavg>line)===(dir==='over')?'good':'bad'):''],[G?`#${G.rank}`:null,`${esc(c.next&&c.next.opp?c.next.opp.abbr:'')} ${esc(lab)} D`,G?('AB'.includes(ogr)?'bad':'DF'.includes(ogr)?'good':''):'']])}</div>`;

  /* add to slip */
  if(c.next&&hasLine&&pr){
    const odds=P.odds||''; const dd=americanDec(odds); const edge=dd?(pr.p-1/dd):null;
    const on=slipHasLeg(P.lg,propLegId(P,lab,dir));
    out+=`<div class="slipadd"><b>${esc(lab)} ${dir==='over'?'o':'u'}${fmtV(line)}</b>
      <input type="text" inputmode="text" id="ppOdds" data-ppodds placeholder="book odds" value="${esc(odds)}" aria-label="Book odds for this prop">
      ${SLIP_OFF?'':`<button class="btn${on?' ghost':''}" type="button" data-ppslip="1">${on?'✓ On slip':'+ Slip'}</button>`}
      ${(()=>{ const sv=watchHas(P.lg,P.id,lab,line,dir); return `<button class="btn${sv?' ghost':''}" type="button" data-ppsave="1">${sv?'★ Saved':'☆ Save prop'}</button>`; })()}
      ${(()=>{ const inP=S.pb.legs.some(x=>x.id===['prop',P.lg,P.id,lab,dir].join('|')); return `<button class="btn${inP?' ghost':''}" type="button" data-ppparlay="1">${inP?'✓ In parlay':'+ Parlay'}</button>`; })()}
      ${edge!=null?`<b class="${edge>0?'good':'bad'}">${edge>0?'+':''}${(edge*100).toFixed(1)}% edge</b>`:'<span class="muted">add book odds to see the edge</span>'}</div>`;
    if(pr.n<8) out+=`<p class="vs-note">Only ${pr.n} games in the log, so the model % leans on the curve.</p>`;
  }
  out+=sbPlayerHTML(P.lg,P.id,(c.keys||[])[i],c.a.displayName||P.name);

  /* does the defense grade move this stat for him? (Props v2: shown inside the Matchup sub-tab) */
  const out0=out; out='';
  const tgh=vals.filter(x=>'AB'.includes(gradeOf(x.r)||'-')), sft=vals.filter(x=>'DF'.includes(gradeOf(x.r)||'-'));
  if(tgh.length>=2&&sft.length>=2){
    const m=xs=>xs.reduce((s,x)=>s+x.v,0)/xs.length; const ta=m(tgh), sa=m(sft);
    const mu=avg, sd=Math.sqrt(vals.reduce((s,x)=>s+(x.v-mu)*(x.v-mu),0)/vals.length), rel=sd>0?Math.abs(sa-ta)/sd:0;
    const verdict=sa<ta?'no real effect (backwards at this sample)':rel<0.25?'barely matters':rel<0.6?'nudges it':'matters';
    const mx=Math.max(sa,ta,hasLine?line:0,1)*1.1; const row=(l,v,n,cls)=>`<span class="muted">${l}</span><div class="pp-sbar"><i class="${cls}" style="width:${(v/mx*100).toFixed(0)}%"></i>${hasLine?`<s style="left:${(line/mx*100).toFixed(0)}%"></s>`:''}</div><b>${v.toFixed(1)} <small class="muted">${n}g</small></b>`;
    out+=`<div class="pp-sens"><h4>Defense effect on ${esc(lab)} · <span class="${rel>=0.6&&sa>ta?'good':''}">${verdict}</span></h4><div class="pp-sgrid">${row('vs soft D',sa,sft.length,'good')}${row('vs tough D',ta,tgh.length,'bad')}</div></div>`;
  }
  const sensHTML=out; out='';

  /* game log with defense grades */
  out+=`<details class="pp-more" open><summary>Full game log</summary><div class="tbl" style="max-height:360px;overflow:auto"><table class="btable"><thead><tr><th>Game</th><th>Opp D</th>${c.labels.map(l=>`<th>${esc(l)}</th>`).join('')}</tr></thead><tbody>${c.rows.map(r=>{
    const t=c.opp(r), q=gradeFor(t,lab), g=q&&q.g, dt=r.date?new Date(r.date).toLocaleDateString([], {month:'numeric',day:'numeric'}):'';
    const v=i==null?null:parseFloat(String(r.stats[i]==null?'':r.stats[i]).replace(/,/g,''));
    const mark=isNaN(line)||isNaN(v)?'':(v>line?'good':v<line?'bad':'');
    return `<tr><td>${esc([dt,[r.atVs,r.opp&&r.opp.abbreviation].filter(Boolean).join(' '),[r.res,r.score].filter(Boolean).join(' ')].filter(Boolean).join(' · '))}</td><td${q?` title="#${q.rank} of ${q.n} by ${esc(q.src)}${q.detail?' · '+esc(q.detail):''}"`:''}>${q?`<b class="${'AB'.includes(g)?'good':'DF'.includes(g)?'bad':''}">${g}</b> <span class="muted">#${q.rank}</span>`:'—'}</td>${c.labels.map((l,k)=>`<td${k===i&&mark?` class="${mark}"`:''}>${esc(r.stats[k]==null?'':r.stats[k])}</td>`).join('')}</tr>`;}).join('')}</tbody></table></div>
    <p class="sub" style="margin:6px 0 0">Grade source: ${G&&G.stat?esc(G.src)+' \u2014 the defense\u2019s rank in this exact category, not its overall rank':esc(c.def&&c.def.mN?`your model\u2019s opponent-adjusted defensive rating for ${c.def.mN} of ${c.def.n} teams, ESPN standings for the rest`:(c.def&&c.def.paceOn?'ESPN standings, points allowed per game divided by each team\u2019s own pace':'ESPN standings, points allowed per game'))}. A = toughest 20%, F = easiest 20%.${G&&G.stat?'':' It rates a defense overall, not against this one stat.'}</p></details>`;
  const logHTML=out;
  out=out0+propV2({c,i,lab,vals,line,hasLine,dir,pr,G,ogr,gradeOf,sensHTML,logHTML});
  host.innerHTML=out;
  const putCaret=(el,at)=>{ if(!el) return; el.focus();
    const n=(at==null||isNaN(at))?el.value.length:at;
    try{ el.setSelectionRange(n,n); }catch(e){} };
  if(actSel&&actSel[0]==='ppOdds') putCaret($('ppOdds'),actSel[2]);
}
/* =====================================================================================
   Player props v2 (Dec 4 2026): combined stats, alternate-line ladder, range of outcomes,
   trend & role, full splits, auto-written insights, defense by position, with/without
   teammates, live tracking and a saved-props watchlist. Built on ESPN game logs plus the
   daily "Player Splits" job (data/<lg>_dvp.json, data/<lg>_played.json; NBA and NFL).
   ===================================================================================== */
const FB_LBL={passingYards:'Pass YDS',passingTouchdowns:'Pass TD',rushingYards:'Rush YDS',rushingTouchdowns:'Rush TD',receivingYards:'Rec YDS',receivingTouchdowns:'Rec TD',
  yardsPerRushAttempt:'Rush AVG',yardsPerReception:'Rec AVG',longRushing:'Rush LNG',longReception:'Rec LNG',yardsPerPassAttempt:'Pass AVG',longPassing:'Pass LNG',passingAttempts:'ATT'};
const pnum2=v=>{ const s=String(v==null?'':v).replace(/,/g,''); return /^-?\d+(\.\d+)?$/.test(s)?+s:NaN; };
function propAugment(lg,gl){
  const L=gl.labels, N=gl.names=(gl.names||[]).slice(0,L.length); while(N.length<L.length) N.push('');
  const fb=lg==='nfl'||lg==='cfb', bb=lg==='nba'||lg==='cbb';
  if(fb) N.forEach((n,i)=>{ if(FB_LBL[n]) L[i]=FB_LBL[n]; });
  const keys=N.map(n=>[n]);
  const ixN=n=>N.indexOf(n), ixL=l=>L.indexOf(l);
  const part=(r,i,k)=>{ const m=/^(\d+)[-\/](\d+)$/.exec(String(r.stats[i]==null?'':r.stats[i])); return m?+m[k+1]:NaN; };
  const specs=[];
  const sum=(label,idx,ks)=>{ if(idx.every(i=>i>=0)) specs.push({label,keys:ks,f:r=>idx.reduce((s,i)=>s+pnum2(r.stats[i]),0)}); };
  if(bb){
    const t3=ixN('threePointFieldGoalsMade-threePointFieldGoalsAttempted'), fg=ixN('fieldGoalsMade-fieldGoalsAttempted');
    if(t3>=0) specs.push({label:'3PM',keys:['threePointFieldGoalsMade'],f:r=>part(r,t3,0)});
    if(fg>=0) specs.push({label:'FGA',keys:['fieldGoalsAttempted'],f:r=>part(r,fg,1)});
    const p=ixN('points'), rb=ixN('totalRebounds'), a=ixN('assists'), st=ixN('steals'), bk=ixN('blocks');
    sum('PRA',[p,rb,a],['points','totalRebounds','assists']); sum('P+R',[p,rb],['points','totalRebounds']); sum('P+A',[p,a],['points','assists']);
    sum('R+A',[rb,a],['totalRebounds','assists']); sum('STL+BLK',[st,bk],['steals','blocks']);
  } else if(fb){
    const ry=ixN('rushingYards'), cy=ixN('receivingYards'), py=ixN('passingYards'), rt=ixN('rushingTouchdowns'), ct=ixN('receivingTouchdowns'), car=ixN('rushingAttempts'), rec=ixN('receptions');
    sum('Rush+Rec YDS',[ry,cy],['rushingYards','receivingYards']); sum('Pass+Rush YDS',[py,ry],['passingYards','rushingYards']);
    sum('Rush+Rec TD',[rt,ct],['rushingTouchdowns','receivingTouchdowns']); sum('Touches',[car,rec],['rushingAttempts','receptions']);
  } else if(lg==='mlb'){
    const h=ixL('H'), r=ixL('R'), rbi=ixL('RBI'), d2=ixL('2B'), d3=ixL('3B'), hr=ixL('HR');
    if(h>=0&&r>=0&&rbi>=0) specs.push({label:'H+R+RBI',keys:[N[h],N[r],N[rbi]],f:x=>pnum2(x.stats[h])+pnum2(x.stats[r])+pnum2(x.stats[rbi])});
    if(h>=0&&d2>=0&&d3>=0&&hr>=0) specs.push({label:'TB',keys:null,f:x=>pnum2(x.stats[h])+pnum2(x.stats[d2])+2*pnum2(x.stats[d3])+3*pnum2(x.stats[hr])});
  }
  for(const s of specs){ L.push(s.label); N.push('derived:'+s.label); keys.push(s.keys);
    for(const r of gl.rows){ const v=s.f(r); r.stats.push(isNaN(v)?'':String(Math.round(v*10)/10)); } }
  // rest days and final margin for every game
  const asc=[...gl.rows].sort((a,b)=>new Date(a.date||0)-new Date(b.date||0));
  asc.forEach((r,k)=>{ r.rest=k?Math.max(0,Math.round((new Date(r.date)-new Date(asc[k-1].date))/864e5)-1):null;
    const m=/(\d+)\s*-\s*(\d+)/.exec(String(r.score||'')); r.margin=m?Math.abs(+m[1]-+m[2]):null; });
  return {keys};
}

/* daily Player Splits data (NBA + NFL) */
S.pdata=S.pdata||{};
async function propData(lg){
  if(lg!=='nba'&&lg!=='nfl') return null; const c=S.pdata[lg]; if(c&&Date.now()-c.t<36e5) return c;
  const get=u=>fetch(u,{cache:'no-cache'}).then(r=>r.ok?r.json():null).catch(()=>null);
  const [dvp,played]=await Promise.all([get(`data/${lg}_dvp.json`),get(`data/${lg}_played.json`)]);
  return (S.pdata[lg]={t:Date.now(),dvp,played});
}
const DVP_CATS={nba:{PTS:['pts'],REB:['reb'],AST:['ast'],'3PM':['tpm'],STL:['stl'],BLK:['blk'],PRA:['pts','reb','ast'],'P+R':['pts','reb'],'P+A':['pts','ast'],'R+A':['reb','ast'],'STL+BLK':['stl','blk']},
  nfl:{'Pass YDS':['pass_yds'],'Pass TD':['pass_td'],CMP:['cmp'],CAR:['car'],'Rush YDS':['rush_yds'],'Rush TD':['rush_td'],REC:['rec'],'Rec YDS':['rec_yds'],'Rec TD':['rec_td'],TGTS:['tgt'],
       'Rush+Rec YDS':['rush_yds','rec_yds'],'Rush+Rec TD':['rush_td','rec_td'],'Touches':['car','rec'],'Pass+Rush YDS':['pass_yds','rush_yds']}};
function posBucket(lg,abbr,pos){ const a=String(abbr||'').toUpperCase(), p=String(pos||'').toUpperCase();
  if(lg==='nba'){ if(a==='C'||/CENTER/.test(p)) return 'C'; if(/G/.test(a)||/GUARD/.test(p)) return 'G'; if(/F/.test(a)||/FORWARD/.test(p)) return 'F'; return null; }
  if(lg==='nfl'){ if(['QB','RB','WR','TE'].includes(a)) return a; if(a==='FB') return 'RB'; if(/QUARTERBACK/.test(p)) return 'QB'; if(/RUNNING/.test(p)) return 'RB'; if(/RECEIVER/.test(p)) return 'WR'; if(/TIGHT/.test(p)) return 'TE'; }
  return null; }
const BUCKET_NAME={G:'guards',F:'forwards',C:'centers',QB:'quarterbacks',RB:'running backs',WR:'wide receivers',TE:'tight ends'};
function dvpCalc(D,oppId,b,cats){
  if(!D||!D.teams||!D.teams[oppId]||!cats) return null;
  const ids=Object.keys(D.teams).filter(t=>D.teams[t][b]); const v=t=>cats.reduce((s,c)=>s+((D.teams[t][b][c]||{}).v||0),0);
  const order=[...ids].sort((x,y)=>v(x)-v(y)); const lg=ids.reduce((s,t)=>s+v(t),0)/(ids.length||1);
  return {v:v(oppId),lg,rank:order.indexOf(String(oppId))+1,n:ids.length,gp:D.teams[oppId].gp};
}

/* small helpers */
const fmt1=v=>v==null||isNaN(v)?'—':(Number.isInteger(v)?String(v):(+v).toFixed(1));
const pctile=(arr,p)=>{ const v=[...arr].sort((a,b)=>a-b); if(!v.length) return null; const k=(v.length-1)*p, lo=Math.floor(k), hi=Math.ceil(k); return v[lo]+(v[hi]-v[lo])*(k-lo); };
const fairOdds=p=>p>=.5?'-'+Math.round(100*p/(1-p)):'+'+Math.round(100*(1-p)/p);
const hitCls=pc=>pc==null?'':pc>=.6?'good':pc<=.4?'bad':'';

function propV2(o){
  const P=S.props, {c,i,lab,vals,line,hasLine,dir}=o; const sub=P.sub||'lines';
  const tabs=[['lines','Lines'],['splits','Splits'],['trend','Trend & role'],['matchup','Matchup'],['mates','Teammates'],['log','Game log']];
  const body=sub==='lines'?propLadder(o)+propRangeHTML(o):sub==='splits'?propSplitsHTML(o):sub==='trend'?propTrendHTML(o):sub==='matchup'?propMatchupHTML(o):sub==='mates'?propMatesHTML(o):o.logHTML;
  const ins=propInsights(o);
  return `${ins.length?`<div class="pp-ins"><h4>Quick read</h4><ul>${ins.slice(0,5).map(x=>`<li class="${x.c||''}">${x.h}</li>`).join('')}</ul></div>`:''}
  <div class="pp-sub" role="tablist">${tabs.map(([k,l])=>`<button type="button" role="tab" aria-selected="${k===sub}" data-ppsub="${k}">${l}</button>`).join('')}</div>
  <div class="pp-pane">${body||'<p class="muted">Nothing to show here for this player yet.</p>'}</div>`;
}

/* Lines: alternate-line ladder */
function propLadder(o){
  const {c,vals,line,hasLine,dir}=o; const v=vals.map(x=>x.v); if(v.length<3) return '';
  const lo=Math.floor(pctile(v,.05)), hi=Math.ceil(pctile(v,.95)); const span=Math.max(1,hi-lo);
  const step=[1,2,5,10,25].find(s=>span/s<=11)||50;
  const set=new Set(); for(let x=Math.floor(lo/step)*step;x<=hi;x+=step) set.add(x+0.5);
  if(hasLine) set.add(line);
  const lines=[...set].sort((a,b)=>a-b);
  const rate=(xs,L)=>{ const n=xs.length; if(!n) return null; const h=xs.filter(x=>dir==='over'?x.v>L:x.v<L).length; return {h,n,pc:h/n}; };
  const cell=r=>r?`<td class="${hitCls(r.pc)}">${Math.round(r.pc*100)}% <small>${r.h}/${r.n}</small></td>`:'<td>—</td>';
  const rows=lines.map(L=>{ const pr=propProb(vals,L,dir,c.w); const cur=hasLine&&L===line;
    return `<tr class="${cur?'cur':''}" data-ppset="${L}" title="Tap to use ${L} as the line"><th>${dir==='over'?'o':'u'} ${fmt1(L)}</th>${cell(rate(vals.slice(0,5),L))}${cell(rate(vals.slice(0,10),L))}${cell(rate(vals,L))}<td class="${hitCls(pr&&pr.p)}"><b>${pr?Math.round(pr.p*100)+'%':'—'}</b></td><td>${pr?fairOdds(pr.p):'—'}</td></tr>`; }).join('');
  return `<div><h4>Alternate lines · ${esc(o.lab)} ${dir}</h4><div class="tbl"><table class="btable pp-lad"><thead><tr><th>Line</th><th>Last 5</th><th>Last 10</th><th>Season</th><th>Model</th><th>Fair odds</th></tr></thead><tbody>${rows}</tbody></table></div>
    <p class="lc-note">Tap a row to set it as your line. Model % blends his hit rate with a curve around his opponent-weighted average; fair odds are that % with no vig.</p></div>`;
}
/* Lines: range of outcomes */
function propRangeHTML(o){
  const {vals,line,hasLine,dir,c}=o; const v=vals.map(x=>x.v); if(v.length<4) return '';
  const f=pctile(v,.1), m=pctile(v,.5), ce=pctile(v,.9); const pr=hasLine?propProb(vals,line,dir,c.w):null; const proj=pr?pr.mu:v.reduce((s,x)=>s+x,0)/v.length;
  const lo=Math.min(...v), hi=Math.max(...v), span=Math.max(1,hi-lo); const bw=[1,2,5,10,25].find(s=>span/s<=14)||50;
  const start=Math.floor(lo/bw)*bw, nb=Math.floor((hi-start)/bw)+1; const cnt=Array(nb).fill(0); v.forEach(x=>cnt[Math.min(nb-1,Math.floor((x-start)/bw))]++);
  const W=320,H=110,pb=18, mx=Math.max(...cnt,1), bwpx=W/nb, X=x=>(x-start)/(nb*bw)*W;
  const bars=cnt.map((n,k)=>{ const x0=start+k*bw, mid=x0+bw/2; const cls=!hasLine?'':(dir==='over'?mid>line:mid<line)?'hit':'miss';
    return `<rect class="${cls}" x="${(k*bwpx+1).toFixed(1)}" y="${(H-pb-n/mx*(H-pb-8)).toFixed(1)}" width="${(bwpx-2).toFixed(1)}" height="${(n/mx*(H-pb-8)).toFixed(1)}"><title>${x0}–${x0+bw-(bw>1?1:0)}: ${n} game${n===1?'':'s'}</title></rect>`; }).join('');
  const mark=(x,cls,t)=>x==null?'':`<line class="${cls}" x1="${X(x).toFixed(1)}" x2="${X(x).toFixed(1)}" y1="4" y2="${H-pb}"/><text x="${Math.min(W-4,Math.max(4,X(x))).toFixed(1)}" y="${H-4}" text-anchor="middle">${t}</text>`;
  return `<div><h4>Range of outcomes</h4><div class="pp-rng"><div><b>${fmt1(f)}</b><span>Floor<br><small>bad night (10th pct)</small></span></div><div><b>${fmt1(m)}</b><span>Median</span></div><div><b>${fmt1(ce)}</b><span>Ceiling<br><small>big night (90th pct)</small></span></div><div><b class="acc">${fmt1(proj)}</b><span>Projection<br><small>opponent-weighted</small></span></div></div>
    <svg class="pp-hist" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="How often he lands in each range">${bars}${hasLine?mark(line,'ln',`line ${fmt1(line)}`):''}${mark(m,'md','')}</svg></div>`;
}

/* Splits: every split with hit rate at the current line */
function propSplitRows(o){
  const {c,vals,gradeOf}=o; const bb=['nba','cbb'].includes(S.props.lg), fb=['nfl','cfb'].includes(S.props.lg);
  const R=[]; const add=(l,xs,grp)=>{ if(xs.length) R.push({l,xs,grp}); };
  add('Season',vals,'Recent'); if(vals.length>5) add('Last 5',vals.slice(0,5),'Recent'); if(vals.length>10) add('Last 10',vals.slice(0,10),'Recent'); if(vals.length>20) add('Last 20',vals.slice(0,20),'Recent');
  add('Home',vals.filter(x=>x.r.atVs!=='@'),'Venue'); add('Away',vals.filter(x=>x.r.atVs==='@'),'Venue');
  add('Team won',vals.filter(x=>/^W/i.test(x.r.res||'')),'Result'); add('Team lost',vals.filter(x=>/^L/i.test(x.r.res||'')),'Result');
  if(bb){ add('Back-to-back (0 days rest)',vals.filter(x=>x.r.rest===0),'Rest'); add('1 day rest',vals.filter(x=>x.r.rest===1),'Rest'); add('2+ days rest',vals.filter(x=>x.r.rest>=2),'Rest'); }
  if(fb){ add('Short week (≤4 days)',vals.filter(x=>x.r.rest!=null&&x.r.rest<=4),'Rest'); add('Normal week',vals.filter(x=>x.r.rest>=5&&x.r.rest<=8),'Rest'); add('Off a bye',vals.filter(x=>x.r.rest>=9),'Rest'); }
  const close=bb?10:fb?8:2, blow=bb?15:fb?17:5;
  add(`Close games (≤${close})`,vals.filter(x=>x.r.margin!=null&&x.r.margin<=close),'Game script'); add(`Blowouts (${blow}+)`,vals.filter(x=>x.r.margin!=null&&x.r.margin>=blow),'Game script');
  add('vs tough D (A–B)',vals.filter(x=>'AB'.includes(gradeOf(x.r)||'-')),'Defense'); add('vs average D (C)',vals.filter(x=>gradeOf(x.r)==='C'),'Defense'); add('vs soft D (D–F)',vals.filter(x=>'DF'.includes(gradeOf(x.r)||'-')),'Defense');
  if(c.next&&c.next.opp) add('vs '+(c.next.opp.abbr||c.next.opp.name),vals.filter(x=>x.r.opp&&String(x.r.opp.id)===String(c.next.opp.id)),'Opponent');
  return R;
}
function propSplitsHTML(o){
  const {line,hasLine,dir}=o; const R=propSplitRows(o); let grp='';
  const rows=R.map(s=>{ const n=s.xs.length, avg=s.xs.reduce((a,x)=>a+x.v,0)/n, med=pctile(s.xs.map(x=>x.v),.5);
    const h=hasLine?s.xs.filter(x=>dir==='over'?x.v>line:x.v<line).length:null, pc=h==null?null:h/n;
    const head=s.grp!==grp?`<tr class="grp"><td colspan="5">${esc(s.grp)}</td></tr>`:''; grp=s.grp;
    return `${head}<tr><th>${esc(s.l)}</th><td>${n}</td><td><b>${fmt1(Math.round(avg*10)/10)}</b></td><td>${fmt1(Math.round(med*10)/10)}</td><td class="${hitCls(pc)}">${h==null?'—':`${h}/${n} <small>${Math.round(pc*100)}%</small>`}</td></tr>`; }).join('');
  return `<div><h4>Splits · ${esc(o.lab)}${hasLine?` ${dir} ${fmt1(line)}`:''}</h4><div class="tbl"><table class="btable pp-spl"><thead><tr><th></th><th>G</th><th>Avg</th><th>Median</th><th>Hit</th></tr></thead><tbody>${rows}</tbody></table></div>
    <p class="lc-note">Green = hit 60%+ at your line, red = 40% or less. Small samples (under ~5 games) swing a lot.</p></div>`;
}

/* Trend & role: game-by-game with a rolling average, plus his opportunity (minutes, shots, targets, carries) */
function propOppCol(c){
  const lg=S.props.lg, N=c.names||[], b=posBucket(lg,c.posAbbr,c.pos);
  const pick=(...ns)=>{ for(const n of ns){ const k=N.indexOf(n); if(k>=0&&c.num.some(x=>x.i===k)) return {i:k,l:c.labels[k]}; } return null; };
  if(lg==='nba'||lg==='cbb') return pick('minutes');
  if(lg==='nfl'||lg==='cfb') return b==='QB'?pick('passingAttempts'):b==='RB'?(pick('derived:Touches')||pick('rushingAttempts')):pick('receivingTargets','receptions');
  return pick('atBats');
}
function trendSVG(pts,line,cls){
  if(pts.length<2) return '';
  const W=320,H=120,pl=26,pr=6,pt=8,pb=16; const vs=pts.map(p=>p.v).concat(line!=null&&!isNaN(line)?[line]:[]);
  const v0=Math.min(0,...vs), v1=Math.max(...vs)*1.08||1; const x=k=>pl+k/(pts.length-1)*(W-pl-pr), y=v=>pt+(v1-v)/(v1-v0)*(H-pt-pb);
  const roll=pts.map((p,k)=>{ const w=pts.slice(Math.max(0,k-4),k+1); return w.reduce((s,q)=>s+q.v,0)/w.length; });
  const avg=pts.reduce((s,p)=>s+p.v,0)/pts.length;
  const path=roll.map((v,k)=>`${k?'L':'M'}${x(k).toFixed(1)} ${y(v).toFixed(1)}`).join(' ');
  const dots=pts.map((p,k)=>`<circle class="${p.c||''}" cx="${x(k).toFixed(1)}" cy="${y(p.v).toFixed(1)}" r="3"><title>${esc(p.t)}: ${fmt1(p.v)}</title></circle>`).join('');
  const hl=(v,c2,t)=>`<line class="${c2}" x1="${pl}" x2="${W-pr}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}"/><text x="2" y="${(y(v)+3).toFixed(1)}">${t}</text>`;
  return `<svg class="pp-trend ${cls||''}" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Game by game with a 5-game rolling average">${hl(avg,'avg',fmt1(Math.round(avg*10)/10))}${line!=null&&!isNaN(line)?hl(line,'ln',fmt1(line)):''}<path class="roll" d="${path}"/>${dots}</svg>`;
}
function propTrendHTML(o){
  const {c,vals,line,hasLine,dir}=o; const games=[...vals].reverse();
  const lbl=x=>(x.r.date?new Date(x.r.date).toLocaleDateString([], {month:'numeric',day:'numeric'})+' ':'')+((x.r.atVs==='@'?'@':'vs ')+((x.r.opp&&x.r.opp.abbreviation)||''));
  const pts=games.map(x=>({v:x.v,t:lbl(x),c:!hasLine?'':(dir==='over'?x.v>line:x.v<line)?'hit':'miss'}));
  let out=`<div><h4>${esc(o.lab)} game by game</h4>${trendSVG(pts,hasLine?line:null)}<div class="lp-leg"><span><i></i>5-game rolling average</span><span><i class="b"></i>season average</span>${hasLine?'<span><i class="ln"></i>your line</span>':''}</div></div>`;
  const oc=propOppCol(c);
  if(oc){ const ov=propVals(oc.i); if(ov.length>=3){ const og=[...ov].reverse(); const seas=ov.reduce((s,x)=>s+x.v,0)/ov.length, l5=ov.slice(0,5), l5a=l5.reduce((s,x)=>s+x.v,0)/l5.length, ch=seas?(l5a-seas)/seas:0;
    const verdict=Math.abs(ch)<0.1?'steady':ch>0?'growing':'shrinking';
    out+=`<div><h4>Role · ${esc(oc.l)} per game · <span class="${verdict==='growing'?'good':verdict==='shrinking'?'bad':''}">${verdict}</span></h4>${trendSVG(og.map(x=>({v:x.v,t:lbl(x)})),null,'role')}
      <p class="lc-note">Last 5: <b>${fmt1(Math.round(l5a*10)/10)}</b> vs season <b>${fmt1(Math.round(seas*10)/10)}</b> (${ch>=0?'+':''}${Math.round(ch*100)}%). A stat line only holds up when the opportunity behind it does.</p></div>`; } }
  return out;
}

/* Matchup: team defense effect (existing), defense by position, his history vs this opponent */
function propMatchupHTML(o){
  const {c,lab,dir}=o; const lg=S.props.lg; let out='';
  if(c.next&&c.next.opp){
    const D=S.pdata[lg]&&S.pdata[lg].dvp, b=posBucket(lg,c.posAbbr,c.pos), cats=(DVP_CATS[lg]||{})[lab];
    if(D&&b&&cats){
      const me=dvpCalc(D,c.next.opp.id,b,cats);
      if(me&&me.rank){ const soft=me.rank>me.n*2/3, tough=me.rank<=me.n/3; const good=dir==='over'?soft:tough, bad=dir==='over'?tough:soft;
        const rows=(D.buckets||[]).map(bk=>{ const r=dvpCalc(D,c.next.opp.id,bk,cats); if(!r) return ''; const s2=r.rank>r.n*2/3,t2=r.rank<=r.n/3;
          return `<tr class="${bk===b?'cur':''}"><th>${bk}${bk===b?' <small>(him)</small>':''}</th><td><b>${fmt1(Math.round(r.v*10)/10)}</b></td><td>${fmt1(Math.round(r.lg*10)/10)}</td><td class="${(dir==='over'?s2:t2)?'good':(dir==='over'?t2:s2)?'bad':''}">#${r.rank} of ${r.n}</td></tr>`; }).join('');
        out+=`<div><h4>${esc(c.next.opp.abbr||c.next.opp.name)} vs ${BUCKET_NAME[b]||b} · ${esc(lab)} allowed</h4>
          <p class="pp-dvp ${good?'good':bad?'bad':''}">${esc(c.next.opp.abbr||c.next.opp.name)} allows <b>${fmt1(Math.round(me.v*10)/10)}</b> ${esc(lab)} per game to ${BUCKET_NAME[b]||b} (league average ${fmt1(Math.round(me.lg*10)/10)}), <b>#${me.rank} of ${me.n}</b> where 1 is stingiest. ${good?`Good for the ${dir}.`:bad?`Tough for the ${dir}.`:'About average.'}</p>
          <div class="tbl"><table class="btable pp-spl"><thead><tr><th>Position</th><th>Allowed</th><th>League</th><th>Rank</th></tr></thead><tbody>${rows}</tbody></table></div>
          <p class="lc-note">From every ${lg==='nba'?'NBA':'NFL'} box score this season (${me.gp} ${esc(c.next.opp.abbr||'')} games), updated daily. Green = good for your ${dir}.</p></div>`; }
    } else if(lg==='nba'||lg==='nfl') out+=`<p class="muted">Defense-by-position numbers aren’t available for ${esc(lab)} yet.</p>`;
    else out+=`<p class="muted">Defense by position covers the NBA and NFL; college and MLB use the team defense grade above.</p>`;
    const vs=o.vals.filter(x=>x.r.opp&&String(x.r.opp.id)===String(c.next.opp.id));
    if(vs.length) out+=`<div><h4>His games vs ${esc(c.next.opp.abbr||'')} this season</h4><ul class="miss-l">${vs.map(x=>`<li>${x.r.date?esc(new Date(x.r.date).toLocaleDateString([], {month:'short',day:'numeric'})):''} · <b>${fmt1(x.v)}</b> ${esc(lab)}${o.hasLine?` · <span class="${(dir==='over'?x.v>o.line:x.v<o.line)?'good':'bad'}">${(dir==='over'?x.v>o.line:x.v<o.line)?'hit':'miss'}</span>`:''} <span class="muted">${esc([x.r.res,x.r.score].filter(Boolean).join(' '))}</span></li>`).join('')}</ul></div>`;
  } else out+='<p class="muted">No upcoming game found, so there’s no matchup to show.</p>';
  return out+o.sensHTML;
}

/* Teammates: his numbers with and without each regular teammate */
function propMatesRows(o){
  const {c,vals}=o; const lg=S.props.lg; const Pd=S.pdata[lg]&&S.pdata[lg].played; if(!Pd||!c.teamId) return null;
  const G=Pd.games||{}, team=c.teamId, me=String(S.props.id);
  const outTonight=new Set((c.myRoster||[]).filter(x=>/out|doubtful/i.test(x.st||'')).map(x=>nrm(x.name)));
  const q=new Set((c.myRoster||[]).filter(x=>/quest|day/i.test(x.st||'')).map(x=>nrm(x.name)));
  const mates=Object.entries(Pd.players||{}).filter(([aid,e])=>e.t===team&&aid!==me&&e.g>=3).sort((a,b)=>b[1].m-a[1].m).slice(0,10);
  const known=vals.filter(x=>G[x.r.id]&&G[x.r.id].t&&G[x.r.id].t[team]);
  return mates.map(([aid,e])=>{ const w=known.filter(x=>G[x.r.id].t[team].includes(aid));
    // only count "without" games inside his stretch with the team (not before he arrived or after he left)
    const ds=w.map(x=>G[x.r.id].d).sort(), first=ds[0], last=ds[ds.length-1];
    const wo=known.filter(x=>!G[x.r.id].t[team].includes(aid)&&(!first||(G[x.r.id].d>=first&&G[x.r.id].d<=last)||(outTonight.has(nrm(e.n))&&G[x.r.id].d>last)));
    const st=outTonight.has(nrm(e.n))?'out':q.has(nrm(e.n))?'q':''; return {aid,e,w,wo,st}; }).filter(m=>m.wo.length||m.st);
}
function propMatesHTML(o){
  const {line,hasLine,dir}=o; const lg=S.props.lg;
  if(lg!=='nba'&&lg!=='nfl') return '<p class="muted">With/without splits cover the NBA and NFL (from the daily Player Splits job).</p>';
  const M=propMatesRows(o); if(M==null) return '<p class="muted">Teammate data hasn’t loaded yet. It comes from the daily Player Splits job.</p>';
  if(!M.length) return '<p class="muted">Every regular teammate has played in all of his games, so there’s no without split yet.</p>';
  const avg=xs=>xs.length?xs.reduce((s,x)=>s+x.v,0)/xs.length:null;
  const hit=xs=>hasLine&&xs.length?xs.filter(x=>dir==='over'?x.v>line:x.v<line).length:null;
  M.sort((a,b)=>(b.st==='out')-(a.st==='out')||b.wo.length-a.wo.length);
  const rows=M.map(m=>{ const aw=avg(m.w), ao=avg(m.wo), d=aw!=null&&ao!=null?ao-aw:null, h=hit(m.wo);
    return `<tr class="${m.st==='out'?'cur':''}"><th>${esc(m.e.n||'?')} <small class="muted">${esc(m.e.p||'')} · ${fmt1(m.e.m)} ${lg==='nba'?'min':'touches'}</small>${m.st==='out'?' <span class="hm-tag bad">out tonight</span>':m.st==='q'?' <span class="hm-tag warn">questionable</span>':''}</th>
      <td>${fmt1(aw==null?null:Math.round(aw*10)/10)} <small>${m.w.length}g</small></td><td><b>${fmt1(ao==null?null:Math.round(ao*10)/10)}</b> <small>${m.wo.length}g</small></td>
      <td class="${d==null?'':d>0?'good':d<0?'bad':''}">${d==null?'—':(d>0?'+':'')+d.toFixed(1)}</td><td class="${hitCls(h==null?null:h/m.wo.length)}">${h==null?'—':`${h}/${m.wo.length}`}</td></tr>`; }).join('');
  return `<div><h4>${esc(o.lab)} with and without teammates</h4><div class="tbl"><table class="btable pp-spl"><thead><tr><th>Teammate</th><th>With</th><th>Without</th><th>Change</th><th>Hit w/o</th></tr></thead><tbody>${rows}</tbody></table></div>
    <p class="lc-note">${lg==='nba'?'"Without" = games the teammate didn’t play.':'"Without" = games the teammate recorded no passing, rushing or receiving stat (usually out, sometimes just not used).'} Few games without = a noisy number.</p></div>`;
}

/* Quick read: the handful of facts worth knowing before betting it */
function propInsights(o){
  const {c,vals,line,hasLine,dir,lab}=o; const out=[]; if(!vals.length) return out;
  const won=x=>dir==='over'?x.v>line:x.v<line;
  if(hasLine){
    let k=0; while(k<vals.length&&won(vals[k])) k++; let m=0; while(m<vals.length&&!won(vals[m])&&vals[m].v!==line) m++;
    if(k>=3) out.push({w:k,c:'good',h:`<b>Hit ${k} straight</b> (${dir} ${fmt1(line)})`}); else if(m>=3) out.push({w:m,c:'bad',h:`<b>Missed ${m} straight</b> (${dir} ${fmt1(line)})`});
    const l10=vals.slice(0,10), h10=l10.filter(won).length; if(l10.length>=8&&(h10>=7||h10<=3)) out.push({w:Math.abs(h10-5),c:h10>=7?'good':'bad',h:`${dir==='over'?'Over':'Under'} in <b>${h10} of his last ${l10.length}</b>`});
  }
  if(c.next&&c.next.opp){ const vs=vals.filter(x=>x.r.opp&&String(x.r.opp.id)===String(c.next.opp.id));
    if(vs.length>=2&&hasLine){ const h=vs.filter(won).length; out.push({w:1.5,c:h/vs.length>=.6?'good':h/vs.length<=.4?'bad':'',h:`${h} of ${vs.length} ${dir==='over'?'overs':'unders'} vs <b>${esc(c.next.opp.abbr||'')}</b> this season`}); }
    const last=vals[0]&&vals[0].r.date&&c.next.t?Math.round((c.next.t-new Date(vals[0].r.date))/864e5)-1:null;
    if(last!=null&&['nba','cbb'].includes(S.props.lg)&&last===0){ const b2b=vals.filter(x=>x.r.rest===0); if(b2b.length) out.push({w:2,c:'',h:`Next game is a <b>back-to-back</b>: ${fmt1(Math.round(b2b.reduce((s,x)=>s+x.v,0)/b2b.length*10)/10)} ${esc(lab)} on no rest (${b2b.length}g) vs ${fmt1(Math.round(vals.reduce((s,x)=>s+x.v,0)/vals.length*10)/10)} season`}); }
    const D=S.pdata[S.props.lg]&&S.pdata[S.props.lg].dvp, b=posBucket(S.props.lg,c.posAbbr,c.pos), cats=(DVP_CATS[S.props.lg]||{})[lab];
    if(D&&b&&cats){ const r=dvpCalc(D,c.next.opp.id,b,cats); if(r&&r.rank){ if(r.rank>r.n-5) out.push({w:2.5,c:dir==='over'?'good':'bad',h:`${esc(c.next.opp.abbr||'')} allows the <b>${r.n-r.rank+1===1?'most':ordinal(r.n-r.rank+1)+' most'}</b> ${esc(lab)} to ${BUCKET_NAME[b]||b}`}); else if(r.rank<=5) out.push({w:2.5,c:dir==='over'?'bad':'good',h:`${esc(c.next.opp.abbr||'')} allows the <b>${r.rank===1?'fewest':ordinal(r.rank)+' fewest'}</b> ${esc(lab)} to ${BUCKET_NAME[b]||b}`}); } }
  }
  const M=['nba','nfl'].includes(S.props.lg)?propMatesRows(o):null;
  (M||[]).filter(m=>m.st==='out'&&m.wo.length>=2).slice(0,2).forEach(m=>{ const aw=m.w.length?m.w.reduce((s,x)=>s+x.v,0)/m.w.length:null, ao=m.wo.reduce((s,x)=>s+x.v,0)/m.wo.length;
    out.push({w:3,c:aw!=null&&ao>aw?'good':'bad',h:`<b>${esc(m.e.n)}</b> is out tonight: ${fmt1(Math.round(ao*10)/10)} ${esc(lab)} without him (${m.wo.length}g) vs ${fmt1(aw==null?null:Math.round(aw*10)/10)} with`}); });
  const oc=propOppCol(c); if(oc){ const ov=propVals(oc.i); if(ov.length>=8){ const s=ov.reduce((a,x)=>a+x.v,0)/ov.length, l5=ov.slice(0,5).reduce((a,x)=>a+x.v,0)/Math.min(5,ov.length), ch=s?(l5-s)/s:0;
    if(Math.abs(ch)>=0.15) out.push({w:2,c:ch>0?'good':'bad',h:`Role ${ch>0?'up':'down'}: <b>${fmt1(Math.round(l5*10)/10)} ${esc(oc.l)}</b> last 5 vs ${fmt1(Math.round(s*10)/10)} season`}); } }
  return out.sort((a,b)=>b.w-a.w);
}
const ordinal=n=>n+(['th','st','nd','rd'][(n%100-20)%10]||['th','st','nd','rd'][n%100]||'th');

/* Live: his current number in tonight's game, against your line */
S.liveBox=S.liveBox||{};
function boxStatMap(js,pid){
  const m={}; for(const b of ((js&&js.boxscore&&js.boxscore.players)||[])) for(const st of (b.statistics||[])){ const keys=st.keys||[];
    for(const a of (st.athletes||[])){ if(String((a.athlete||{}).id)!==String(pid)) continue; const s=a.stats||[];
      keys.forEach((k,j)=>{ const v=String(s[j]==null?'':s[j]); const parts=k.split(/[-\/]/), vp=v.split(/[-\/]/);
        if(parts.length>1&&vp.length===parts.length) parts.forEach((p,q)=>{ m[p]=(m[p]||0)+(parseFloat(vp[q])||0); });
        else { const n=parseFloat(v); if(!isNaN(n)) m[k]=(m[k]||0)+n; } }); } }
  if(m.rebounds!=null&&m.totalRebounds==null) m.totalRebounds=m.rebounds;
  return m;
}
function boxValue(map,keys){ if(!keys||!keys.length||keys.some(k=>!k)) return null; let s=0; for(const k of keys){ if(map[k]==null) return keys.length>1?null:0; s+=map[k]; } return s; }
async function liveFetch(lg,gid,ttl){
  const c=S.liveBox[gid]; if(c&&Date.now()-c.t<ttl) return c.js;
  try{ const js=await getJSON(API+LEAGUES[lg].path+'/summary?event='+gid,15000); S.liveBox[gid]={t:Date.now(),js}; return js; }catch(e){ return c?c.js:null; }
}
function boxState(js){ const st=(((js&&js.header&&js.header.competitions)||[])[0]||{}).status||{}; const ty=st.type||{}; return {state:ty.state||'pre',detail:ty.shortDetail||ty.detail||'',done:!!ty.completed}; }
function propLiveStart(){
  clearTimeout(S.propLiveT); const P=S.props, c=P.ctx; if(!c||!c.next||c.next.state!=='in') return;
  liveFetch(P.lg,c.next.id,20000).then(()=>{ if(S.league==='props'&&S.props.ctx===c){ propPaint(); S.propLiveT=setTimeout(propLiveStart,30000); } });
}
function propLiveHTML(c,i,lab,line,dir){
  if(!c.next||c.next.state!=='in') return ''; const js=(S.liveBox[c.next.id]||{}).js; if(!js) return '<div class="pp-live"><b>\u{1F534} Live now</b><span class="muted">loading his line…</span></div>';
  const map=boxStatMap(js,S.props.id), v=boxValue(map,(c.keys||[])[i]), st=boxState(js);
  if(v==null) return `<div class="pp-live"><b>\u{1F534} Live · ${esc(st.detail)}</b><span class="muted">No ${esc(lab)} in the box score yet.</span></div>`;
  const hasL=!isNaN(line), pc=hasL?Math.min(100,v/Math.max(line,0.5)*100):0, ok=hasL&&(dir==='over'?v>line:v<line);
  return `<div class="pp-live"><b>\u{1F534} Live · ${esc(st.detail)}</b><span><b class="big">${fmt1(v)}</b> ${esc(lab)}${hasL?` · ${dir==='over'?(ok?'<b class="good">over ✓</b>':`needs ${fmt1(Math.floor(line)+1-v)} more`):(ok?'<b class="good">under so far</b>':'<b class="bad">over the line</b>')}`:''}</span>${hasL?`<div class="pp-pbar"><i class="${ok?'good':''}" style="width:${pc.toFixed(0)}%"></i><s style="left:100%"></s></div>`:''}</div>`;
}

/* ---------- saved-props watchlist (this device) ---------- */
S.watch=(()=>{ try{ const v=JSON.parse(store.get('watch')||'[]'); return Array.isArray(v)?v:[]; }catch(e){ return []; } })();
const watchSave=()=>store.set('watch',JSON.stringify(S.watch));
const watchId=(lg,pid,lab,line,dir)=>[lg,pid,lab,line,dir].join('|');
function watchHas(lg,pid,lab,line,dir){ return S.watch.some(w=>w.id===watchId(lg,pid,lab,line,dir)); }
function watchToggle(){
  const P=S.props, c=P.ctx; if(!c) return; const i=P.stat, lab=(c.num.find(x=>x.i===i)||{l:''}).l, line=parseFloat(propLineOf(i)), dir=P.dir||'over'; if(isNaN(line)) return;
  const id=watchId(P.lg,P.id,lab,line,dir);
  if(S.watch.some(w=>w.id===id)){ sbTwinDel(S.watch.find(w=>w.id===id)); S.watch=S.watch.filter(w=>w.id!==id); }
  else { const pr=propProb(propVals(i),line,dir,c.w);
    S.watch.push({id,lg:P.lg,pid:String(P.id),name:c.a.displayName||P.name,img:c.head||P.img||'',lab,keys:(c.keys||[])[i]||null,line,dir,
      gid:c.next?String(c.next.id||''):'',t:c.next?c.next.t:0,opp:c.next&&c.next.opp?(c.next.opp.abbr||c.next.opp.name):'',at:c.next?(c.next.home?'vs':'@'):'',p:pr?Math.round(pr.p*100):null,saved:Date.now()}); sbTwinAdd(S.watch[S.watch.length-1]); }
  S.watch=S.watch.filter(w=>!w.t||Date.now()-w.t<4*864e5); watchSave(); propPaint();
}
S.watchState=S.watchState||{};
async function watchRefresh(){
  if(!S.watch.length) return; const gids=[...new Set(S.watch.filter(w=>w.gid).map(w=>w.lg+'|'+w.gid))];
  await Promise.all(gids.map(async k=>{ const [lg,gid]=k.split('|'); const cur=S.watchState[k]; const ttl=cur&&cur.state==='in'?20000:cur&&cur.done?864e5:5*6e4;
    const js=await liveFetch(lg,gid,ttl); if(js) S.watchState[k]=Object.assign(boxState(js),{js}); }));
  if(S.league==='props'&&!S.props.id) renderProps(); else if(S.league==='home') renderHome();
  clearTimeout(S.watchT); if(Object.values(S.watchState).some(s=>s.state==='in')) S.watchT=setTimeout(watchRefresh,30000);
}
function watchRowsHTML(){
  if(!S.watch.length) return '';
  const rows=[...S.watch].sort((a,b)=>(a.t||0)-(b.t||0)).map(w=>{ const st=S.watchState[w.lg+'|'+w.gid]; let right='', cls='', bar='';
    if(st&&st.state!=='pre'){ const v=boxValue(boxStatMap(st.js,w.pid),w.keys);
      if(v!=null){ const ok=w.dir==='over'?v>w.line:v<w.line; const done=st.done;
        cls=done?(ok?'won':'lost'):''; right=`<b class="${ok?'good':done?'bad':''}">${fmt1(v)}</b> <span class="muted">${done?(ok?'hit':v===w.line?'push':'miss'):esc(st.detail)}</span>`;
        if(!done) bar=`<div class="pp-pbar"><i class="${ok?'good':''}" style="width:${Math.min(100,v/Math.max(w.line,.5)*100).toFixed(0)}%"></i></div>`; }
      else { const gx=sbGraded(w); right=gx?`<b class="${gx.res==='hit'?'good':gx.res==='miss'?'bad':''}">${gx.val==null?'':fmt1(gx.val)}</b> <span class="muted">${gx.res}</span>`:`<span class="muted">${esc(st.detail)}</span>`; if(gx) cls=gx.res==='hit'?'won':gx.res==='miss'?'lost':''; } }
    else right=`<span class="muted">${w.t?esc(new Date(w.t).toLocaleString([], {weekday:'short',hour:'numeric',minute:'2-digit'})):''}${w.p!=null?` · model ${w.p}%`:''}</span>`;
    return `<div class="w-row ${cls}"><button class="w-open" type="button" data-wopen="${esc(w.id)}"><b>${w.sbk?'<span title="Also on your Streak Board picks">\u{1F525}</span> ':''}${esc(w.name)}</b> <span>${w.dir==='over'?'o':'u'}${fmt1(w.line)} ${esc(w.lab)}</span><small class="muted">${esc(HLG[w.lg]||'')} ${esc(w.at)} ${esc(w.opp)}</small>${bar}</button><span class="w-r">${right}</span><button class="mvx" type="button" data-wrm="${esc(w.id)}" aria-label="Remove">✕</button></div>`; }).join('');
  return `<div class="w-list">${rows}</div>`;
}
document.addEventListener('click',e=>{
  const t=e.target.closest('[data-ppsub],[data-ppset],[data-ppsave],[data-wrm],[data-wopen]'); if(!t) return;
  const P=S.props;
  if(t.dataset.ppsub){ P.sub=t.dataset.ppsub; propPaint(); return; }
  if(t.dataset.ppset){ P.lines[P.stat]=t.dataset.ppset; propPaint(); return; }
  if(t.dataset.ppsave){ watchToggle(); return; }
  if(t.dataset.wrm){ sbTwinDel(S.watch.find(w=>w.id===t.dataset.wrm)); S.watch=S.watch.filter(w=>w.id!==t.dataset.wrm); watchSave(); if(S.league==='home') renderHome(); else renderProps(); return; }
  if(t.dataset.wopen){ const w=S.watch.find(x=>x.id===t.dataset.wopen); if(!w) return;
    P.pending={lab:w.lab,line:w.line,dir:w.dir};
    if(S.league!=='props'){ S.league='props'; S.token++; clearTimeout(S.timer); S.events=[]; render(); }
    propOpen({lg:w.lg,id:w.pid,name:w.name,img:w.img}); }
});

/* =====================================================================================
   Dec 12 2026: dashboard <-> Streak Board. Both sites live on kfarris85.github.io, so they share this
   browser's localStorage: saved props mirror both ways ('mgc_watch' here, 'sb.my' on the Streak Board),
   and the Streak Board's export (streak-board/data/streaks.json, every 2 h: every prop on its board)
   feeds the Player props page, the Prop spotlight and the Parlay builder. Streak Board legs it sends
   to the parlay arrive with sb:{ch,price,fair} and get their curve here (sbLegFix).
   ===================================================================================== */
const SB_MAP={bb:{pts:['PTS',['points']],reb:['REB',['totalRebounds']],ast:['AST',['assists']],tpm:['3PM',['threePointFieldGoalsMade']],
    pra:['PRA',['points','totalRebounds','assists']],pr:['P+R',['points','totalRebounds']],pa:['P+A',['points','assists']],ra:['R+A',['totalRebounds','assists']]},
  fb:{pass_yds:['Pass YDS',['passingYards']],pass_td:['Pass TD',['passingTouchdowns']],rush_yds:['Rush YDS',['rushingYards']],rec:['REC',['receptions']],
    rec_yds:['Rec YDS',['receivingYards']],rr_yds:['Rush+Rec YDS',['rushingYards','receivingYards']],atd:['Rush+Rec TD',['rushingTouchdowns','receivingTouchdowns']]}};
const sbFam=lg=>lg==='nba'||lg==='cbb'?'bb':lg==='nfl'||lg==='cfb'?'fb':null;
function sbMkOf(lg,keys){ const m=SB_MAP[sbFam(lg)]; if(!m||!keys) return null; const j=JSON.stringify(keys); for(const k in m) if(JSON.stringify(m[k][1])===j) return k; return null; }
function sbMyRead(){ try{ const v=JSON.parse(localStorage.getItem('sb.my')||'[]'); return Array.isArray(v)?v:[]; }catch(e){ return []; } }
function sbMyWrite(a){ try{ localStorage.setItem('sb.my',JSON.stringify(a.slice(0,400))); }catch(e){} }
function sbTwinAdd(w){
  const mk=sbMkOf(w.lg,w.keys); if(!mk||!w.gid||!w.t) return;
  const k=[w.lg,w.gid,w.pid,mk,w.dir].join('|'); w.sbk=k; const a=sbMyRead(); if(a.some(x=>x.k===k)) return;
  a.unshift({k,lg:w.lg,gid:w.gid,pid:w.pid,name:w.name,team:'',opp:w.opp||'',home:w.at==='vs',t:new Date(w.t).toISOString(),mk,mkl:w.lab,side:w.dir,line:w.line,
    book:'',price:null,fair:null,r10:null,streak:null,saved:Date.now(),res:null,val:null,dw:w.id});
  sbMyWrite(a);
}
function sbTwinDel(w){ if(!w) return; const a=sbMyRead(), b=a.filter(x=>x.res||!((w.sbk&&x.k===w.sbk)||x.dw===w.id)); if(b.length!==a.length) sbMyWrite(b); }
function sbImport(){   // open Streak Board picks from the last 4 days -> this list
  let ch=false; const now=Date.now();
  for(const x of sbMyRead()){
    if(x.res) continue; const t=+new Date(x.t); if(!t||now-t>4*864e5) continue;
    if(S.watch.some(w=>w.sbk===x.k||(x.dw&&w.id===x.dw))) continue;
    const m=(SB_MAP[sbFam(x.lg)]||{})[x.mk], lab=m?m[0]:x.mkl, id=watchId(x.lg,String(x.pid),lab,x.line,x.side);
    const same=S.watch.find(w=>w.id===id); if(same){ same.sbk=x.k; ch=true; continue; }
    S.watch.push({id,lg:x.lg,pid:String(x.pid),name:x.name,img:'',lab,keys:m?m[1]:null,line:x.line,dir:x.side,gid:String(x.gid),t,opp:x.opp||'',at:x.home?'vs':'@',
      p:null,saved:x.saved||now,sbk:x.k,src:'sb'}); ch=true; }
  if(ch) watchSave(); return ch;
}
function sbGraded(w){ if(!w.sbk) return null; const x=sbMyRead().find(y=>y.k===w.sbk); return x&&x.res?x:null; }
sbImport();
addEventListener('storage',e=>{ if(e.key!=='sb.my'&&e.key!=='mgc_watch') return;   // the Streak Board changed it in another tab
  try{ const v=JSON.parse(localStorage.getItem('mgc_watch')||'[]'); if(Array.isArray(v)) S.watch=v; }catch(_){}
  sbImport(); if(S.league==='home') renderHome(); else if(S.league==='props'){ if(S.props.id) propPaint(); else renderProps(); } });

/* the Streak Board's whole board, for this page */
S.sbs=null; S.sbsT=0;
async function loadStreaks(){
  if(S.sbsBusy) return S.sbs; if(S.sbs&&Date.now()-S.sbsT<10*6e4) return S.sbs; S.sbsBusy=true;
  try{ const r=await fetch(SB_URL+'data/streaks.json',{cache:'no-cache'}); if(r.ok){ S.sbs=await r.json(); S.sbsT=Date.now(); } }catch(e){}
  S.sbsBusy=false; if(!S.sbs) S.sbs={players:{},failed:1}; return S.sbs;
}
function sbRowsOf(lg,pid){ const P=S.sbs&&S.sbs.players&&S.sbs.players[lg+'|'+pid]; if(!P) return null;
  return {P,rows:P.P.map(a=>({mk:a[0],lb:a[1],side:a[2],line:a[3],r10:a[4],streak:a[5],ch:a[6],price:a[7],book:a[8],fair:a[9]}))}; }
const sbOdds=r=>r.price!=null?`${esc(r.book||'Kalshi')} ${amTxt(r.price)}`:r.fair!=null?`fair ${amTxt(r.fair)}`:'';
const sbLink=name=>`${SB_URL}?q=${encodeURIComponent(name||'')}#board`;
/* Player props page: his Streak Board lines */
function sbPlayerHTML(lg,pid,keys,name){
  if(!sbFam(lg)&&lg!=='nhl'&&lg!=='mlb') return '';
  if(!S.sbs){ if(!S.sbsBusy) loadStreaks().then(()=>{ if(S.league==='props'&&S.props.id) propPaint(); }); return ''; }
  const R=sbRowsOf(lg,pid), head=`<h4>\u{1F525} Streak Board <span class="muted" style="text-transform:none;letter-spacing:0;font-weight:500">· today’s board</span></h4>`;
  if(!R) return `<div class="sbp">${head}<p class="muted" style="margin:0">Not on today’s Streak Board (no game in the next day, or not enough games at the line yet). <a href="${sbLink(name)}" target="_blank" rel="noopener">Search the Streak Board ↗</a></p></div>`;
  const cur=sbMkOf(lg,keys);
  const rows=R.rows.sort((a,b)=>(b.mk===cur)-(a.mk===cur)||b.ch-a.ch).map(r=>`<li class="${r.mk===cur?'on':''}"><span><b>${r.side==='over'?'o':'u'}${fmt1(r.line)} ${esc(r.lb)}</b>
      <small class="muted">${r.r10==null?'':Math.round(r.r10*100)+'% last 10'}${r.streak>=2?` · \u{1F525} ${r.streak} straight`:''}</small></span>
      <span class="sbp-r"><b class="${r.ch>=.6?'good':''}">${Math.round(r.ch*100)}%</b><small class="muted">${sbOdds(r)}</small></span></li>`).join('');
  return `<div class="sbp">${head}<ul class="sbp-l">${rows}</ul><a class="sb-more" href="${sbLink(name)}" target="_blank" rel="noopener">Open ${esc(name||'him')} on the Streak Board ↗</a></div>`;
}
/* Prop spotlight: his Streak Board line next to the mismatch */
function sbSpotTag(x){
  if(!S.sbs||!S.sbs.players) return ''; const R=sbRowsOf(x.lg,x.aid); if(!R||!R.rows.length) return '';
  const m=SB_MAP[sbFam(x.lg)]||{}, want=Object.keys(m).find(k=>m[k][0]===x.lab);
  const r=R.rows.find(r=>r.mk===want)||R.rows.slice().sort((a,b)=>b.ch-a.ch)[0];
  return `<span class="spot-sb">\u{1F525} Streak Board: ${r.side==='over'?'o':'u'}${fmt1(r.line)} ${esc(r.lb)} · ${r.r10==null?'':Math.round(r.r10*100)+'% L10 · '}${r.streak>=2?r.streak+' straight · ':''}<b>${Math.round(r.ch*100)}%</b></span>`;
}
/* Parlay: Streak Board props as legs. The leg's curve is set so the dashboard's normal-curve math gives the
   Streak Board's own chance at its line (and sensible estimates if you move the line). */
function probit(p){ p=Math.min(.999,Math.max(.001,p)); const a=[-39.69683028665376,220.9460984245205,-275.9285104469687,138.357751867269,-30.66479806614716,2.506628277459239],
  b=[-54.47609879822406,161.5858368580409,-155.6989798598866,66.80131188771972,-13.28068155288572],c=[-.007784894002430293,-.3223964580411365,-2.400758277161838,-2.549732539343734,4.374664141464968,2.938163982698783],
  d=[.007784695709041462,.3224671290700398,2.445134137142996,3.754408661907416], pl=.02425;
  if(p<pl){ const q=Math.sqrt(-2*Math.log(p)); return (((((c[0]*q+c[1])*q+c[2])*q+c[3])*q+c[4])*q+c[5])/((((d[0]*q+d[1])*q+d[2])*q+d[3])*q+1); }
  if(p>1-pl){ const q=Math.sqrt(-2*Math.log(1-p)); return -(((((c[0]*q+c[1])*q+c[2])*q+c[3])*q+c[4])*q+c[5])/((((d[0]*q+d[1])*q+d[2])*q+d[3])*q+1); }
  const q=p-.5, r=q*q; return (((((a[0]*r+a[1])*r+a[2])*r+a[3])*r+a[4])*r+a[5])*q/(((((b[0]*r+b[1])*r+b[2])*r+b[3])*r+b[4])*r+1); }
function sbLegFix(L){
  if(!L||!L.sb||L.m!=null) return L; const {ch,price,fair}=L.sb, line=L.main;
  const sd=L.sd||Math.max(.6,Math.abs(line)*.35), pO=L.side==='over'?ch:1-ch;   // chance the stat goes over
  const q=price!=null?amToProb(price):null, qO=q==null?.5:(L.side==='over'?q:1-q);
  return Object.assign(L,{sd,m:line+sd*probit(pO),mc:line+sd*probit(Math.min(.97,Math.max(.03,qO))),mainOdds:price!=null?price:-115,vals:null});
}
function sbLeg(lg,pid,P,r){
  return sbLegFix({id:['prop',lg,String(pid),r.lb,r.side].join('|'),kind:'prop',lg,gid:String(P.g),t:+new Date(P.t),away:P.a,home:P.h,side:r.side,player:P.n,pid:String(pid),
    stat:r.lb,main:r.line,line:r.line,sb:{ch:r.ch,price:r.price,fair:r.fair}});
}
function sbParlayCands(minCh){
  const out=[], now=Date.now(); if(!S.sbs||!S.sbs.players) return out;
  for(const [k,P] of Object.entries(S.sbs.players)){ const t=+new Date(P.t); if(!(t>now)) continue; const [lg,pid]=k.split('|');
    for(const a of P.P){ const r={mk:a[0],lb:a[1],side:a[2],line:a[3],r10:a[4],streak:a[5],ch:a[6],price:a[7],book:a[8],fair:a[9]};
      if(r.ch==null||r.ch<minCh) continue; if(r.price!=null&&r.price<=-250) continue;   // heavy chalk adds almost nothing to a parlay
      out.push({lg,pid,P,r}); } }
  return out.sort((a,b)=>(b.r.price!=null)-(a.r.price!=null)||b.r.ch-a.r.ch);
}
function sbParlayHTML(){
  if(!S.sbs){ if(!S.sbsBusy) loadStreaks().then(()=>{ if(S.league==='parlay') renderParlay(); }); return ''; }
  const C=sbParlayCands(.6), seen=new Set(), pick=[];
  for(const c of C){ const k=c.lg+c.pid; if(seen.has(k)) continue; seen.add(k); pick.push(c); if(pick.length>=10) break; }
  if(!pick.length) return '';
  const rows=pick.map(({lg,pid,P,r})=>{ const L=sbLeg(lg,pid,P,r), on=S.pb.legs.some(x=>x.id===L.id);
    return `<button class="pb-sbr${on?' on':''}" type="button" data-pbsb="${esc(lg+'|'+pid+'|'+r.mk+'|'+r.side)}"><span class="hm-lg">${esc(HLG[lg]||lg)}</span>
      <span class="pb-sbm"><b>${esc(P.n)} ${r.side==='over'?'o':'u'}${fmt1(r.line)} ${esc(r.lb)}</b><small class="muted">${esc(P.a)} @ ${esc(P.h)} · ${r.r10==null?'':Math.round(r.r10*100)+'% L10 · '}${r.streak>=2?'\u{1F525} '+r.streak+' straight · ':''}${sbOdds(r)}</small></span>
      <b class="${r.ch>=.65?'good':''}">${Math.round(r.ch*100)}%</b></button>`; }).join('');
  return `<div class="panel pb-board"><div class="hm-h"><h3>\u{1F525} Streak Board props</h3><span class="muted">60%+ chance · Kalshi-priced first</span></div><div class="pb-sbl">${rows}</div>
    <p class="lc-note">Chance is the Streak Board’s (minutes × rate on hoops, hit rates and projection elsewhere). Est. lines are priced at -115 — type your book’s odds in the leg. <a href="${SB_URL}#board" target="_blank" rel="noopener">Open the Streak Board ↗</a></p></div>`;
}
document.addEventListener('click',e=>{ const t=e.target.closest('[data-pbsb]'); if(!t) return;
  const [lg,pid,mk,side]=t.dataset.pbsb.split('|'), R=sbRowsOf(lg,pid); if(!R) return; const r=R.rows.find(x=>x.mk===mk&&x.side===side); if(!r) return;
  S.pbMsg=''; pbAdd(sbLeg(lg,pid,R.P,r)); });
/* History: the Streak Board's own track record */
S.sbTrack=null;
function sbRecordHTML(){
  if(S.sbTrack===null){ S.sbTrack=0; fetch(SB_URL+'data/track.json',{cache:'no-cache'}).then(r=>r.ok?r.json():null).then(j=>{ S.sbTrack=j||{}; if(S.league==='hist') renderHistory(); }).catch(()=>{ S.sbTrack={}; }); return ''; }
  const T=S.sbTrack; if(!T||!T.picks||!T.picks.length) return '';
  const by={}; for(const x of T.picks){ if(x.res!=='hit'&&x.res!=='miss') continue; const b=by[x.lg]||(by[x.lg]={h:0,n:0}); b.n++; if(x.res==='hit') b.h++; }
  const all=Object.values(by).reduce((a,b)=>({h:a.h+b.h,n:a.n+b.n}),{h:0,n:0}), sm=T.summary||{}, pc=(h,n)=>n?Math.round(100*h/n)+'%':'—';
  const lgs=Object.entries(by).sort((a,b)=>b[1].n-a[1].n).map(([lg,b])=>`<span class="pill">${esc(HLG[lg]||lg)} ${b.h}–${b.n-b.h} · ${pc(b.h,b.n)}</span>`).join('');
  return `<div class="panel sbrec"><div class="hm-h"><h3>\u{1F525} Streak Board record</h3><a class="muted" href="${SB_URL}#record" target="_blank" rel="noopener">Full record ↗</a></div>
    <p class="sub">Its top 25 props each morning (default filters), graded at the final.</p>
    <div class="sbrec-n"><b>${all.h}–${all.n-all.h}</b><span>${pc(all.h,all.n)} hit</span>${sm.priced?`<b>${sm.priced_hits}–${sm.priced-sm.priced_hits}</b><span>at a real Kalshi price · ${pc(sm.priced_hits,sm.priced)}</span>`:''}</div>
    <div class="sbrec-l">${lgs}</div></div>`;
}

document.addEventListener('input',e=>{ const t=e.target; if(!t) return;
  if(t.id==='ppLine'){ S.props.lines[S.props.stat]=t.value; propPaint(); }
  else if(t.id==='ppRange'){ S.props.lines[S.props.stat]=String(t.value); propPaint(); }
  else if(t.id==='ppStat'){ S.props.stat=+t.value; S.props.odds=''; renderProps(); }
  else if(t.dataset&&t.dataset.ppml!=null){ S.props.lines[+t.dataset.ppml]=t.value; propPaint(); }
  else if(t.id==='ppOdds'){ S.props.odds=t.value; propPaint(); }
  else if(t.dataset&&t.dataset.legodds!=null){ const l=S.slip.legs[+t.dataset.legodds];
    if(l){ l.odds=t.value; S.slipFocus=+t.dataset.legodds; S.slipFocusAt=t.selectionStart;
      slipSave(); renderSlip(); S.slipFocus=null; S.slipFocusAt=null; } } });
document.addEventListener('keydown',e=>{ if(e.target&&e.target.id==='ppq'&&e.key==='Enter'){ const v=e.target.value.trim(); if(v.length>=2){ e.preventDefault(); propFind(v); e.target.blur(); } } });

/* ---------- Home (Dec 4 2026): today, this week and the big updates across every sport ---------- */
const HOME_LG=['nfl','cfb','nba','cbb','mlb','nhl','epl','mls'];
const HOME_NEWS={nfl:'football/nfl',cfb:'football/college-football',nba:'basketball/nba',cbb:'basketball/mens-college-basketball',mlb:'baseball/mlb',nhl:'hockey/nhl',epl:'soccer/eng.1',mls:'soccer/usa.1'};
function inSeason(lg){ const mo=new Date().getMonth()+1; return !({nfl:mo>=3&&mo<=8,cfb:mo>=2&&mo<=7,nba:mo>=7&&mo<=9,cbb:mo>=5&&mo<=10,mlb:mo>=11||mo<=2})[lg]; }
S.home=S.home||{ev:{},news:{},t:0};
async function loadHome(force){
  if(!S.pgOdds||Date.now()-(S.pgHomeAt||0)>10*60e3){ S.pgHomeAt=Date.now(); fetch('data/pga/odds.json',{cache:'no-cache'}).then(r=>r.ok?r.json():null).then(o=>{ if(o){ S.pgOdds=o; if(S.league==='home') renderHome(); } }).catch(()=>{}); }
  if(!S.earlyAt||Date.now()-S.earlyAt>10*60e3){ S.earlyAt=Date.now(); const dd=[0,1].map(k=>{ const d=new Date(); d.setDate(d.getDate()+k); return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate()); });   // college hoops early ★ (night-before line)
    Promise.all(dd.map(d=>fetch('data/cbb/early/'+d+'.json',{cache:'no-cache'}).then(r=>r.ok?r.json():null).catch(()=>null))).then(a=>{ S.early=a.filter(Boolean); if(S.league==='home') renderHome(); }); }
  if(!S.ufc&&!S.ufHomeTry){ S.ufHomeTry=true; fetch('data/ufc.json',{cache:'no-cache'}).then(r=>r.ok?r.json():null).then(u=>{ if(u&&u.events&&!S.ufc){ S.ufc=u; if(S.league==='home') renderHome(); } }).catch(()=>{}); }   // UFC ★ in Today's plays
  if(S.homeFlight) return; if(!force&&S.home.t&&Date.now()-S.home.t<60000){ if(S.league==='home') renderHome(); return; }
  S.homeFlight=true; const tok=S.token; if(!S.home.t&&S.league==='home') renderHome();
  if(!S.dataAt) loadData().then(()=>{ if(S.league==='home') renderHome(); });
  const jobs=[], news=[];   // Dec 12 2026: headlines no longer hold up the scores (they fill in when they land)
  for(const lg of HOME_LG){ if(!inSeason(lg)) continue; const L=LEAGUES[lg]; const q=new URLSearchParams(L.params||{}); if(L.nav==='day') q.set('dates',ymd(new Date()));
    jobs.push(getJSON(API+L.path+'/scoreboard?'+q,15000).then(d=>{ S.home.ev[lg]=(d.events||[]).map(norm); if(lg==='nfl'||lg==='cfb') S.home['wk_'+lg]=d.week&&d.week.number; }).catch(()=>{}));
    if(HOME_NEWS[lg]) news.push(getJSON(API+HOME_NEWS[lg]+'/news?limit=6',12000).then(d=>{ S.home.news[lg]=(d.articles||[]).filter(a=>a.headline&&a.links&&a.links.web&&!/^(preview|recap)$/i.test(a.type||'')).slice(0,6); /* skip auto-written game previews/recaps */ }).catch(()=>{})); }
  if(news.length) Promise.all(news).then(()=>{ if(tok===S.token&&S.league==='home'&&S.home.t) renderHome(); });
  await Promise.all(jobs); S.homeFlight=false; S.home.t=Date.now(); S.last=new Date();
  if(tok===S.token&&S.league==='home') renderHome();
  if(S.league==='parlay') renderParlay();
  watchRefresh(); // saved props: live numbers and grades
  loadSpotlight(); // prop spotlight: offense-vs-defense mismatches
  clearTimeout(S.homeTimer); const live=Object.values(S.home.ev).some(a=>a.some(g=>g.state==='in'));
  S.homeTimer=setTimeout(()=>{ if(S.league==='home'&&!document.hidden) loadHome(true); },live?45000:300000);
}
function homeGames(){ const out=[]; for(const lg of HOME_LG) for(const g of (S.home.ev[lg]||[])) out.push({lg,g,p:findPick(g,lg)}); return out; }
function homeRow(x){
  const {lg,g,p}=x; const t=g.state==='pre'?g.date.toLocaleTimeString([], {hour:'numeric',minute:'2-digit'}):g.state==='in'?(g.detail||'Live'):'Final';
  const day=g.state==='pre'&&ymd(g.date)!==ymd(new Date())?g.date.toLocaleDateString([], {weekday:'short'})+' ':'';
  const sc=g.state==='pre'?'':` <span class="hm-sc">${esc(g.away.score)}–${esc(g.home.score)}</span>`;
  const r=p&&g.state==='post'?grade(g,p).su:null;
  const tags=[p&&bowlHold(g,lg,p)?'<span class="hm-tag warn">⏸ opt-outs?</span>':'',p&&p.best?'<span class="hm-tag star">★</span>':'',p&&p.bestOld?'<span class="hm-tag good">✓ Best</span>':'',p&&g.state!=='post'&&topPlay(p)?'<span class="hm-tag good">Top play</span>':'',p&&g.state!=='post'&&valuePlay(p,lg)?'<span class="hm-tag pur">Best payout</span>':'',p&&upsetPick(g,p)?'<span class="hm-tag warn">\u{1F436} Upset</span>':'',r?`<span class="hm-tag ${r==='win'?'good':'bad'}">${r==='win'?'W':'L'}</span>`:''].join('');
  return `<button class="hm-row${g.state==='in'?' live':''}" type="button" data-hgo="${lg}|${g.id}|${ymd(g.date)}"><span class="hm-lg">${esc(HLG[lg])}</span><span class="hm-m"><b>${esc(g.away.abbr||g.away.short)} @ ${esc(g.home.abbr||g.home.short)}</b>${sc}${p?`<span class="hm-pk">${x.up&&upsetPick(g,p)?(u=>`Model gives ${esc(u.team)} +${u.pts} a ${u.win}% chance`)(upsetPick(g,p)):(p.best&&p.value&&!x.bp?`\u2605 ${esc(p.value.side)} · ${p.value.gap} pts off the line`:`Pick: ${esc(p.pick)} ${p.win}%`)}</span>`:''}</span><span class="hm-r">${tags}<span class="hm-t">${esc(day+t)}</span></span></button>`;
}
/* Dec 12 2026: "Today's plays" = only what has cleared a rule that's beaten the line: ★ value picks (model 5+ pts off the
   spread in college hoops), college total leans (pace model 6+ pts off the total, testing) and UFC ★ (4+ pts over the line). */
function todaysPlays(todays){
  const R=(S.evalJson&&S.evalJson.rules)||{}, out=[];
  for(const x of todays){ const {lg,g,p}=x; if(!p) continue;
    const t=g.state==='pre'?g.date.toLocaleTimeString([], {hour:'numeric',minute:'2-digit'}):g.state==='in'?(g.detail||'Live'):'Final';
    const r=g.state==='post'?grade(g,p):null;
    if(p.best&&p.value&&!bowlHold(g,lg,p)){ const ru=R[lg], al=p.value.kind==='alert', ol=al&&(loadSit(),S.sit)&&(S.sit.opener_live||[]).find(x=>x.id===p.value.rule);
      const rec=al?(ol?`line alert ${ol.w}–${ol.n-ol.w} ATS, +${ol.clv_avg} pts line value, testing`:'line alert, testing'):ru&&ru.ats?`rule ${ru.ats.w}–${ru.ats.l} ATS${ru.status==='testing'?', testing':''}`:'rule testing';
      const res=r&&r.ats?`<span class="hm-tag ${r.ats==='W'?'good':r.ats==='L'?'bad':''}">${r.ats==='W'?'✓ covered':r.ats==='L'?'✗':'push'}</span>`:'';
      out.push({t:g.date,h:`<button class="hm-row" type="button" data-hgo="${lg}|${g.id}|${ymd(g.date)}"><span class="hm-lg">${esc(HLG[lg])}</span><span class="hm-m"><b>★ ${esc(p.value.side)}</b> <span class="muted">${esc(g.away.abbr||g.away.short)} @ ${esc(g.home.abbr||g.home.short)} · ${esc(t)}</span><span class="hm-pk">Model ${p.value.gap} pts off the ${al?'night-before ':''}line · ${rec}</span></span><span class="hm-r">${res}</span></button>`}); }
    if(lg==='cbb'&&p.lean&&p.total&&p.fTotal!=null&&Math.abs(p.fTotal-p.total)>=6){ const d=Math.abs(p.fTotal-p.total).toFixed(1), ou=r&&r.ou;
      out.push({t:g.date,h:`<button class="hm-row" type="button" data-hgo="${lg}|${g.id}|${ymd(g.date)}"><span class="hm-lg">${esc(HLG[lg])}</span><span class="hm-m"><b>${esc(p.lean)} ${p.total}</b> <span class="muted">${esc(g.away.abbr||g.away.short)} @ ${esc(g.home.abbr||g.home.short)} · ${esc(t)}</span><span class="hm-pk">Pace model ${p.fTotal}, ${d} pts off the total · testing</span></span><span class="hm-r">${ou?`<span class="hm-tag ${ou==='W'?'good':ou==='L'?'bad':''}">${ou==='W'?'✓':ou==='L'?'✗':'push'}</span>`:''}</span></button>`}); } }
  const today=ymd(new Date()), have=new Set(todays.filter(x=>x.p&&x.p.best&&x.p.value).map(x=>String(x.g.id)));
  for(const f of (S.early||[])) for(const g of f.games||[]){ if(have.has(String(g.id))) continue;   // the 8 AM ★ already covers it
    const d=new Date(g.date+'T12:00:00'), tm=g.date===today.slice(0,4)+'-'+today.slice(4,6)+'-'+today.slice(6)?g.tip:d.toLocaleDateString([], {weekday:'short'})+' '+g.tip;
    out.push({t:new Date(g.date+'T'+(/PM/i.test(g.tip)?'20':'12')+':00:00'),h:`<button class="hm-row" type="button" data-hgo="cbb|${g.id}|${g.date.replace(/-/g,'')}"><span class="hm-lg">${esc(HLG.cbb)}</span><span class="hm-m"><b>★ ${esc(g.side)}</b> <span class="muted">${esc(g.away)} @ ${esc(g.home)} · ${esc(tm)}</span><span class="hm-pk">Early ★: model ${g.gap} pts off the night-before line (${esc(g.line)}) · testing</span></span><span class="hm-r"><span class="hm-tag">early</span></span></button>`}); }
  for(const e of ((S.ufc&&S.ufc.events)||[])) for(const f of e.fights||[]){ const P=f.locked&&f.locked.pick?Object.assign({},f,f.locked):f;
    if(!P.best||!(P.v>=2)||ymd(new Date(e.date))!==today) continue;
    out.push({t:new Date(e.date),h:`<button class="hm-row" type="button" data-l="ufc"><span class="hm-lg">UFC</span><span class="hm-m"><b>★ ${esc(P.pick)}</b> <span class="muted">${esc(f.a.name.split(' ').pop())} vs ${esc(f.b.name.split(' ').pop())}</span><span class="hm-pk">${Math.round(P.win)}% vs line ${Math.round(P.vegas)}% · rule testing</span></span><span class="hm-r"></span></button>`}); }
  return out.sort((a,b)=>a.t-b.t);
}
// Dec 12 2026: Game of the Night - the one to put on: closest call the model sees, boosted for ranked/winning teams, a ★, or a pro league
function gameOfNight(todays){
  const rec=t=>{ const m=/(\d+)-(\d+)/.exec(t.record||''); return m?+m[1]/((+m[1]+ +m[2])||1):0; };
  const rk=t=>t.rank>0&&t.rank<=25;
  const C=todays.filter(x=>x.p&&x.p.win!=null&&x.g.state!=='post'&&!(x.g.state==='pre'&&x.g.date<Date.now()-4*3600e3)).map(x=>{
    const {lg,g,p}=x, close=1-Math.abs(p.win-50)/50, why=[];
    let sc=close;
    if(rk(g.away)&&rk(g.home)){ sc+=.9; why.push(`#${g.away.rank} vs #${g.home.rank}`); }
    else if(rk(g.away)||rk(g.home)) sc+=.15;
    if(!['cbb','cfb'].includes(lg)&&rec(g.away)>=.6&&rec(g.home)>=.6){ sc+=.5; why.push('two winning teams'); }
    if(['nba','nfl','nhl','mlb'].includes(lg)) sc+=.2;
    if(p.best) { sc+=.25; why.push('★ pick'); }
    if(close>=.9) why.unshift(`model ${Math.round(Math.max(p.win,100-p.win))}–${Math.round(Math.min(p.win,100-p.win))}, a coin flip`);
    else why.unshift(`model leans ${p.pick} ${Math.round(p.win)}%`);
    return {x,sc,why};
  }).sort((a,b)=>b.sc-a.sc);
  if(!C.length) return '';
  const {x,why}=C[0], {lg,g}=x, live=g.state==='in';
  const tm=live?`<span class="hm-tag bad">LIVE</span> ${esc(g.away.abbr||g.away.short)} ${esc(g.away.score)}–${esc(g.home.abbr||g.home.short)} ${esc(g.home.score)} · ${esc(g.detail||'')}`:g.date.toLocaleTimeString([], {hour:'numeric',minute:'2-digit'})+(g.tv?` · ${esc(g.tv.split(", ")[0])}`:'');
  return `<button class="gotn" type="button" data-hgo="${lg}|${g.id}|${ymd(g.date)}"><span class="gotn-k">\u{1F3AC} Game of the Night</span>
    <span class="gotn-t">${esc(g.away.short||g.away.abbr)} @ ${esc(g.home.short||g.home.abbr)} <span class="hm-lg">${esc(HLG[lg]||lg)}</span></span>
    <span class="gotn-s">${tm}</span><span class="gotn-s muted">${esc(why.join(' · '))}</span></button>`;
}
// Dec 12 2026: You vs the Model on Home - this week's head-to-head and the trophy count (picks live on this device)
// grade picks whose game isn't on screen: one ESPN scoreboard call per sport and day, at most every 10 minutes
function gradeMyPending(){
  if(S.myGradeAt&&Date.now()-S.myGradeAt<10*60e3) return; S.myGradeAt=Date.now();
  const today=ymd(new Date()), want={};
  for(const m of Object.values(S.my||{})){ if(m.res||!LEAGUES[m.lg]||m.d>today) continue; (want[m.lg+'|'+m.d]=want[m.lg+'|'+m.d]||1); }
  const keys=Object.keys(want).slice(0,8); if(!keys.length) return;
  Promise.all(keys.map(k=>{ const [lg,d]=k.split('|'), L=LEAGUES[lg], q=new URLSearchParams(L.params||{}); q.set('dates',d);
    return getJSON(API+L.path+'/scoreboard?'+q,15000).then(j=>{ for(const e of (j.events||[])){ const g=norm(e); if(S.my[myKey(lg,g.id)]) myCheck(lg,g); } }).catch(()=>{}); }))
    .then(()=>{ S._myCache=null; if(S.league==='home') renderHome(); });
}
function youVsModelHome(){
  gradeMyPending();
  for(const lg of HOME_LG) for(const g of (S.home.ev[lg]||[])) if(S.my[myKey(lg,g.id)]) myCheck(lg,g);
  const st=myStats(); const n=Object.keys(S.my||{}).length;
  if(!n) return `<section class="hm-sec"><div class="hm-h"><h3>\u{1F3C6} You vs the Model</h3></div><p class="muted" style="margin:0">Tap <b>+</b> next to a team on any upcoming game to make your pick. Graded at the final against the model and the Vegas favorite, with a trophy each week.</p></section>`;
  const w=st.week, lead=w?(w.who==='you'?'You lead':w.who==='model'?'Model leads':'Tied'):'No graded picks this week yet';
  return `<section class="hm-sec"><div class="hm-h"><h3>\u{1F3C6} You vs the Model</h3><span class="muted">this week</span></div>
    <div class="hm-rec"><div><span class="hm-big ${w&&w.who==='you'?'good':w&&w.who==='model'?'bad':''}">${w?`${w.you.w}–${w.you.l}`:'—'}</span><span class="muted">you${w?` · model ${w.model.w}–${w.model.l} · Vegas fav ${w.vegas.w}–${w.vegas.l}`:''}</span></div>
    <div><span class="hm-big">${st.trophies.you}–${st.trophies.model}</span><span class="muted">trophies, you–model</span></div></div>
    <p class="muted" style="margin:0">${esc(lead)}${st.pending?` · ${st.pending} pick${st.pending===1?'':'s'} waiting on a final`:''} · <button class="hm-more" type="button" data-l="hist" style="display:inline;padding:0">Full record →</button></p></section>`;
}
function renderHomeClassic(el0){
  if(S.homeFold&&Object.entries(S.homeFold).some(([k,v])=>v&&/This week/.test(k))) loadHistJson();
  renderTicker();
  const el=el0||$('hist'); if(!el) return; const now=new Date(), today=ymd(now);
  const all=homeGames();
  const todays=all.filter(x=>ymd(x.g.date)===today);
  const live=all.filter(x=>x.g.state==='in');
  const stars=todays.filter(x=>x.p&&x.p.best).sort((a,b)=>a.g.date-b.g.date);
  const upsets=all.filter(x=>x.p&&x.g.state==='pre'&&upsetPick(x.g,x.p)).sort((a,b)=>a.g.date-b.g.date);
  const plays=todaysPlays(todays);
  // sport buttons
  const btn=lg=>{ const on=inSeason(lg), ev=S.home.ev[lg]||[], L=LEAGUES[lg];
    const scope=L.nav==='day'?ev.filter(g=>ymd(g.date)===today):ev; const lv=ev.filter(g=>g.state==='in').length;
    const st=ev.filter(g=>{ const p=findPick(g,lg); return p&&p.best&&g.state!=='post'; }).length;
    const sub=!on?'Off-season':!S.home.t?'Loading…':scope.length?`${scope.length} game${scope.length===1?'':'s'} ${L.nav==='day'?'today':S.home['wk_'+lg]?`· Wk ${S.home['wk_'+lg]}`:'this week'}`:`No games ${L.nav==='day'?'today':'this week'}`;
    return `<button class="hm-sport${on?'':' off'}" type="button" data-l="${lg}"><span class="hm-si">${MENU_ICON[lg]||''}</span><span class="hm-sn">${esc(L.label)}</span><span class="hm-ss">${esc(sub)}</span>${lv?`<span class="hm-live">${lv} live</span>`:st?`<span class="hm-st">${st} ★</span>`:''}</button>`; };
  const sports=`<div class="hm-sports">${HOME_LG.map(btn).join('')}<button class="hm-sport" type="button" data-l="ufc"><span class="hm-si">\u{1F94A}</span><span class="hm-sn">UFC</span><span class="hm-ss">Fight cards &amp; picks</span></button><button class="hm-sport" type="button" data-l="pga"><span class="hm-si">⛳</span><span class="hm-sn">PGA Tour</span><span class="hm-ss">${(()=>{ const o=S.pgOdds; if(!o||!o.event) return 'Leaderboard &amp; win odds'; const ld=Object.values(o.players||{}).sort((a,b)=>(b.win||0)-(a.win||0))[0]; return esc(o.event)+(o.live?` · <b class="hm-livet">R${o.round||''} live</b>`:'')+(ld&&ld.name?` · ${esc(ld.name.split(' ').pop())} ${Math.round(ld.win)}% to win`:''); })()}</span></button>`
    // Dec 4 2026: quick links to the two most-used tools
    +`<button class="hm-sport tool" type="button" data-l="mv"><span class="hm-si">▦</span><span class="hm-sn">Multiview</span><span class="hm-ss">${S.mv&&S.mv.length?`${S.mv.length} game${S.mv.length===1?'':'s'} added`:'Several games at once'}</span></button>`
    +`<button class="hm-sport tool" type="button" data-l="parlay"><span class="hm-si">\u{1F9FE}</span><span class="hm-sn">Parlay builder</span><span class="hm-ss">${S.pb&&S.pb.legs.length?`${S.pb.legs.length} leg${S.pb.legs.length===1?'':'s'} in progress`:'Odds, model % &amp; quick picks'}</span></button>`
    +`<button class="hm-sport tool" type="button" data-l="props"><span class="hm-si">◎</span><span class="hm-sn">Player props</span><span class="hm-ss">Lines, splits &amp; matchups</span>${S.watch&&S.watch.length?`<span class="hm-st">${S.watch.length} saved</span>`:''}</button>`
    +`<a class="hm-sport tool" href="https://kfarris85.github.io/streak-board/" target="_blank" rel="noopener"><span class="hm-si">\u{1F525}</span><span class="hm-sn">Streak board ↗</span><span class="hm-ss">Player props, streaks &amp; value</span></a></div>`;
  // this week: graded record from the history files (last 7 days)
  let wk='';
  const rows=typeof heatRows==='function'?heatRows():[];
  if(rows.length){ const {rows:w}=weekRows(rows); if(w.length){ const W=w.filter(r=>r.res==='W').length, b=starRows(w), bw=b.filter(r=>r.res==='W').length;
    const by=HOME_LG.concat(['ufc']).map(lg=>{ const z=w.filter(r=>r.lg===lg); if(!z.length) return ''; const zw=z.filter(r=>r.res==='W').length; return `<span class="sp ${zw*2>z.length?'good':zw*2<z.length?'bad':''}"><b>${zw}–${z.length-zw}</b>${esc(HLG[lg]||lg)}</span>`; }).join('');
    wk=`<div class="hm-rec"><div><span class="hm-big ${W*2>=w.length?'good':'bad'}">${W}–${w.length-W}</span><span class="muted">all picks · last 7 days (${Math.round(100*W/w.length)}%)</span></div>${b.length?`<div><span class="hm-big ${bw*2>=b.length?'good':'bad'}">${bw}–${b.length-bw}</span><span class="muted">★ value picks ATS</span></div>`:''}</div><div class="strip" style="padding-block:6px 0">${by}</div>`; } }
  else if(S.histLoading||!S.histJson) wk='<p class="muted">Loading the track record…</p>';
  // big games this week: ranked vs ranked (college), winning teams meeting (NFL), and ★ picks still to play
  const rec=t=>{ const m=/(\d+)-(\d+)/.exec(t.record||''); return m?+m[1]/((+m[1]+ +m[2])||1):0; };
  const big=all.filter(x=>x.g.state!=='post'&&((x.lg==='cfb'||x.lg==='cbb')?(x.g.away.rank>0&&x.g.away.rank<=25&&x.g.home.rank>0&&x.g.home.rank<=25):(x.lg==='nfl'?(rec(x.g.away)>=.6&&rec(x.g.home)>=.6):false)))
    .sort((a,b)=>a.g.date-b.g.date).slice(0,8);
  // big updates: key injuries in the last 3 days, big line moves, headlines
  const cut=Date.now()/1000-3*86400, inj=[];
  const teamsWithPicks=new Set(all.filter(x=>x.p&&x.g.state!=='post').flatMap(x=>[x.lg+'|'+x.g.home.abbr,x.lg+'|'+x.g.away.abbr]));
  for(const lg of ['nfl','cfb','nba','cbb']){ const I=S.inj&&S.inj[lg]&&S.inj[lg].players; if(!I) continue;
    // the tracker's first run stamped every existing injury with the same time: those are old news, not changes
    const base=Math.min(...Object.values(I).map(v=>v.since||Infinity));
    for(const v of Object.values(I)){ if(!(v.since>cut)||v.since<=base+3600||!/out|doubtful|injured reserve/i.test(v.status)) continue;
      if((lg==='nfl'||lg==='cfb')&&!KEY_OFF_POS.includes(String(v.pos).toUpperCase())) continue;
      const rel=teamsWithPicks.has(lg+'|'+v.team); if(!rel&&(lg==='cfb'||lg==='cbb')) continue;
      inj.push({lg,v,rel,w:(rel?10:0)+(String(v.pos).toUpperCase()==='QB'?5:0)+v.since/1e9}); } }
  inj.sort((a,b)=>b.w-a.w);
  const moves=[];
  for(const [k,r] of Object.entries(S.lines||{})){ const [lg,id]=k.split('|'); if(!HLG[lg]||!r.s||r.s.length<2) continue; if(new Date(r.date)<now) continue;
    const ss=r.s.filter(s=>s[1]!=null); if(ss.length<2) continue; const a=ss[0][1], b=ss[ss.length-1][1]; if(Math.sign(a)!==Math.sign(b)&&Math.abs(a-b)>6) continue; // home/away swap, not a move
    const d=b-a; if(Math.abs(d)<2) continue;
    const x=all.find(y=>y.lg===lg&&y.g.id===id); const p=x&&x.p; const tw=d<0?r.home:r.away;
    let vs=''; if(p&&x){ const sd=sideOf(p.pick,x.g); if(sd){ const good=(sd==='home')===(d<0); vs=`<span class="hm-tag ${good?'good':'bad'}">${good?'toward':'against'} model</span>`; } }
    moves.push({w:Math.abs(d),h:`<span class="hm-lg">${esc(HLG[lg])}</span><span class="hm-m"><b>${esc(r.away)} @ ${esc(r.home)}</b><span class="hm-pk">moved ${Math.abs(d).toFixed(1)} toward ${esc(tw)} (home ${a>0?'+':''}${a} → ${b>0?'+':''}${b})</span></span><span class="hm-r">${vs}</span>`,go:x?`${lg}|${id}|${ymd(x.g.date)}`:''}); }
  moves.sort((a,b)=>b.w-a.w);
  const news=HOME_LG.flatMap(lg=>(S.home.news[lg]||[]).slice(0,2).map(a=>({lg,a}))).sort((x,y)=>new Date(y.a.published)-new Date(x.a.published)).slice(0,8);
  const ago=t=>{ const m=Math.round((Date.now()-new Date(t))/6e4); return m<60?m+' min ago':m<1440?Math.round(m/60)+' hr ago':Math.round(m/1440)+' d ago'; };
  const sec=(title,sub,body)=>body?`<section class="hm-sec"><div class="hm-h"><h3>${title}</h3>${sub?`<span class="muted">${sub}</span>`:''}</div>${body}</section>`:'';
  S.homeFold=S.homeFold||{};   // folded sections remember being opened until the page reloads
  const fold=(title,sub,body)=>body?`<details class="hm-sec hm-fold" data-fold="${esc(title)}"${S.homeFold[title]?' open':''}><summary><h3>${title}</h3>${sub?`<span class="muted">${sub}</span>`:''}</summary>${body}</details>`:'';
  const list=(xs,n,more)=>xs.length?`<div class="hm-list">${xs.slice(0,n).map(homeRow).join('')}</div>${xs.length>n&&more?more:''}`:'';
  const loading=!S.home.t?'<p class="muted">Loading today’s games…</p>':'';
  const first=!!S.home.t&&!S.homeShown; if(S.home.t) S.homeShown=true; // fade in once, not on every refresh
  el.innerHTML=`<div class="home${first?' first':''}">
  <div class="hm-hero"><div><div class="hm-date">${esc(now.toLocaleDateString([], {weekday:'long',month:'long',day:'numeric'}))}</div>
    <div class="hm-sum">${S.home.t?`${todays.length} game${todays.length===1?'':'s'} today across the sports${live.length?` · <b class="hm-livet">${live.length} live now</b>`:''}${plays.length?` · <b>${plays.length} play${plays.length===1?'':'s'}</b>`:''}`:'Loading…'}</div></div><a class="hm-sbtn" href="https://kfarris85.github.io/streak-board/" target="_blank" rel="noopener">\u{1F525} Streak board ↗</a></div>
  ${gameOfNight(todays)}
  ${sports}
  ${favHome(all)}
  ${sec('\u{1F3AF} Today’s plays',plays.length?'only rules that have beaten the line':'',plays.length?`<div class="hm-list hm-plays">${plays.slice(0,10).map(x=>x.h).join('')}</div><button class="hm-more" type="button" data-l="stars">All ★ picks →</button>`:(loading||'<p class="muted">Nothing cleared a rule that has paid today. College hoops picks post around 9:30–10:30 AM.</p>'))}
  ${(()=>{ const bp=todays.filter(x=>x.p&&x.p.bestOld).sort((a,b)=>(a.g.state==='post')-(b.g.state==='post')||a.g.date-b.g.date);
     if(!bp.length) return ''; const done=bp.filter(x=>x.g.state==='post').map(x=>grade(x.g,x.p).su), w=done.filter(r=>r==='win').length, l=done.filter(r=>r==='loss').length;
     return sec('✓ Best picks',`most likely winners, straight up${w+l?` · today ${w}–${l}`:''}`,`<div class="hm-list">${bp.slice(0,8).map(x=>homeRow(Object.assign({bp:1},x))).join('')}</div>${bp.length>8?`<button class="hm-more" type="button" data-l="stars" data-stm="best">All ${bp.length} best picks →</button>`:''}`); })()}
  ${S.home.t?oppHomeHTML():''}
  ${live.length?sec('\u{1F534} Live now','',list(live.sort((a,b)=>a.g.date-b.g.date),6,'')):''}
  ${youVsModelHome()}
  ${spotlightHTML()}
  ${S.watch.length?sec('⭐ Saved props','tracked live, graded at the final',watchRowsHTML()):''}
  ${upsets.length?fold('\u{1F436} Upset watch','model gives a 7+ pt underdog over 40%',list(upsets.map(x=>Object.assign({up:1},x)),5,'')):''}
  ${fold('\u{1F4CA} This week','graded picks',wk||'<p class="muted">No graded picks in the last 7 days.</p>')}
  ${big.length?fold('\u{1F525} Big games this week','ranked vs ranked · winning NFL teams',list(big,8,'')):''}
  ${fold('\u{1F4E3} Big updates','injuries, line moves & headlines',
    (inj.length?`<h4 class="hm-sub">Key injuries (last 3 days)</h4><div class="hm-list">${inj.slice(0,6).map(({lg,v,rel})=>`<div class="hm-row static"><span class="hm-lg">${esc(HLG[lg])}</span><span class="hm-m"><b>${esc(v.name)}</b> <span class="muted">${esc(v.team)}${v.pos?' '+esc(v.pos):''}</span><span class="hm-pk">${esc(v.status)} · ${ago(v.since*1000)}</span></span><span class="hm-r">${rel?'<span class="hm-tag warn">affects a pick</span>':''}</span></div>`).join('')}</div>`:'')
    +(moves.length?`<h4 class="hm-sub">Biggest line moves</h4><div class="hm-list">${moves.slice(0,5).map(m=>m.go?`<button class="hm-row" type="button" data-hgo="${m.go}">${m.h}</button>`:`<div class="hm-row static">${m.h}</div>`).join('')}</div>`:'')
    +(news.length?`<h4 class="hm-sub">Headlines</h4><div class="hm-news">${news.map(({lg,a})=>`<a class="hm-nw" href="${esc(a.links.web.href)}" target="_blank" rel="noopener"><span class="hm-lg">${esc(HLG[lg])}</span><span><b>${esc(a.headline)}</b><span class="muted"> · ${ago(a.published)}</span></span></a>`).join('')}</div>`:'')
    ||'<p class="muted">Nothing big yet.</p>')}
  <p class="lc-note" style="text-align:center">Statistical model output, not betting advice. Scores and news from ESPN.</p>
  </div>`;
}
/* ---------- Home: Prop spotlight (Dec 4 2026) ----------
   For today's NBA games and this week's NFL games: where one team's offense rates well above the
   other team's defense (NFL: your model's offense/defense ranks; NBA: points scored vs points allowed),
   find that team's regulars at the position the defense handles worst (from the daily Player Splits
   data), project the stat from his own game log, and show the chance he clears a line near his median. */
const SPOT_STATS={nba:{G:['PTS','3PM','AST','PRA'],F:['PTS','REB','PRA'],C:['REB','PTS','PRA']},
  nfl:{QB:['Pass YDS'],RB:['Rush YDS','Rush+Rec YDS'],WR:['Rec YDS','REC'],TE:['Rec YDS','REC']}};
S.spot=S.spot||{t:0,list:null};
async function loadSpotlight(force){
  if(S.spotBusy||(!force&&S.spot.list&&Date.now()-S.spot.t<30*60000)) return;
  S.spotBusy=true; let list=[];
  try{
    const cands=[];
    for(const lg of ['nba','nfl']){
      if(!inSeason(lg)) continue;
      const pd=await propData(lg); if(!pd||!pd.dvp||!pd.played) continue;
      const evs=(S.home.ev[lg]||[]).filter(g=>g.state==='pre'&&(lg==='nfl'||ymd(g.date)===ymd(new Date())));
      if(!evs.length) continue;
      let rk=null, kind='';
      if(lg==='nfl'&&S.nflRanks&&S.nflRanks.teams){ const T=S.nflRanks.teams, n=S.nflRanks.n||32; kind='model'; rk=t=>{ const x=T[NFLV[t.abbr]||t.abbr]; return x&&x.off&&x.def?{off:x.off,def:x.def,n}:null; }; }
      else { try{ const d=await defense(lg); const n=Object.keys(d.teams).length; kind='ppg'; rk=t=>{ const x=d.teams[t.id]; return x&&x.oRank&&x.rank?{off:x.oRank,def:x.rank,n}:null; }; }catch(e){} }
      if(!rk) continue;
      const outSet=new Set(Object.values((S.inj&&S.inj[lg]&&S.inj[lg].players)||{}).filter(v=>/out|doubtful|injured reserve/i.test(v.status)).map(v=>nrm(v.name)));
      for(const g of evs) for(const [me,op] of [[g.home,g.away],[g.away,g.home]]){
        const a=rk(me), b=rk(op); if(!a||!b) continue;
        const offPct=1-(a.off-1)/(a.n-1), defWeak=(b.def-1)/(b.n-1);   // 1 = best offense / leakiest defense
        if(offPct<0.5||defWeak<0.6) continue; const mis=(offPct+defWeak)/2; if(mis<0.65) continue; // defense in the bottom 40%
        let ply=Object.entries(pd.played.players).filter(([aid,e])=>e.t===String(me.id)&&e.g>=3&&!outSet.has(nrm(e.n))&&(lg==='nba'?e.m>=26:(e.p==='QB'||e.m>=6)));
        const qbs=ply.filter(([,e])=>e.p==='QB').sort((x,y)=>y[1].g-x[1].g); ply=ply.filter(([,e])=>e.p!=='QB').concat(qbs.slice(0,1)); // starting QB only
        for(const [aid,e] of ply){ const bk=posBucket(lg,e.p,''); if(!bk) continue;
          for(const lab of ((SPOT_STATS[lg]||{})[bk]||[])){ const r=dvpCalc(pd.dvp,String(op.id),bk,DVP_CATS[lg][lab]); if(!r||!r.lg) continue;
            const edge=r.v/r.lg-1; if(edge<0.06||r.rank<r.n*0.6) continue;
            cands.push({lg,g,me,op,aid,e,bk,lab,edge,dRank:r.rank,dN:r.n,mis,offR:a.off,defR:b.def,teamN:a.n,kind,score:mis+edge*2+(lg==='nba'?e.m/48:Math.min(1,e.m/20))*0.3}); } }
      }
    }
    const best=new Map(); cands.sort((x,y)=>y.score-x.score).forEach(c=>{ if(!best.has(c.lg+c.aid)) best.set(c.lg+c.aid,c); });
    const top=[...best.values()].slice(0,10);
    await Promise.all(top.map(async c=>{ try{
      const [sport,league]=LEAGUES[c.lg].path.split('/');
      const gl=parseGameLog(await getJSON(WEBAPI+'common/v3/sports/'+sport+'/'+league+'/athletes/'+c.aid+'/gamelog',15000));
      if(!gl||gl.rows.length<4) return; propAugment(c.lg,gl);
      const i=gl.labels.indexOf(c.lab); if(i<0) return;
      const v=gl.rows.map(r=>pnum2(r.stats[i])).filter(x=>!isNaN(x)); if(v.length<4) return;
      const avg=v.reduce((s,x)=>s+x,0)/v.length, l5=v.slice(0,5).reduce((s,x)=>s+x,0)/Math.min(5,v.length);
      const sd=Math.sqrt(v.reduce((s,x)=>s+(x-avg)*(x-avg),0)/Math.max(1,v.length-1))||1;
      const proj=(0.65*avg+0.35*l5)*(1+Math.min(0.25,c.edge)*0.6);       // form, nudged by the matchup (shrunk)
      const line=Math.floor(pctile(v,.5))+0.5;                            // reference line: just above his median
      if(line<1.5) return;                                                // skip "over 0.5" type lines
      const hits=v.filter(x=>x>line).length, curve=1-normCdf((line-proj)/sd), w=Math.min(0.6,v.length/20);
      const p=w*(hits/v.length)+(1-w)*curve;                              // same blend as the props tab: real hit rate + curve
      list.push(Object.assign(c,{avg,l5,proj,line,p,hits,n:v.length,sd,vals:v.slice(0,82)}));
    }catch(e){} }));
    const perTeam=new Set();
    list=list.filter(x=>x.p>=0.53).sort((a,b)=>b.p-a.p).filter(x=>{ const k=x.lg+x.g.id+x.me.id; if(perTeam.has(k)) return false; perTeam.add(k); return true; }).slice(0,6); // one per team
  }catch(e){ list=[]; }
  S.spot={t:Date.now(),list}; S.spotBusy=false;
  if(S.league==='home') renderHome();
}
function spotlightHTML(){
  if(!['nba','nfl'].some(inSeason)) return '';
  if(!S.sbs&&!S.sbsBusy) loadStreaks().then(()=>{ if(S.league==='home') renderHome(); });   // Dec 13 2026: not while a load is running (that re-rendered Home in a tight loop and froze the page)
  const L=S.spot.list, sec=b=>`<section class="hm-sec"><div class="hm-h"><h3>\u{1F3AF} Prop spotlight</h3><span class="muted">strong offense vs weak defense</span></div>${b}</section>`;
  if(!L) return sec('<p class="muted">Looking for offense-vs-defense mismatches…</p>');
  if(!L.length) return sec('<p class="muted">No big offense-vs-defense mismatches on today’s NBA or this week’s NFL slate.</p>');
  const rows=L.map(x=>{ const when=x.g.date.toLocaleString([], ymd(x.g.date)===ymd(new Date())?{hour:'numeric',minute:'2-digit'}:{weekday:'short',hour:'numeric',minute:'2-digit'});
    const why=`${esc(x.me.abbr)} ${x.kind==='model'?'offense':'scoring'} #${x.offR} vs ${esc(x.op.abbr)} ${x.kind==='model'?'defense':'points allowed'} #${x.defR} of ${x.teamN} · ${esc(x.op.abbr)} allows ${Math.round(x.edge*100)}% more ${esc(x.lab)} than average to ${BUCKET_NAME[x.bk]||x.bk} (#${x.dRank} of ${x.dN})`;
    return `<button class="hm-row spot" type="button" data-spot="${x.lg}|${x.aid}|${esc(x.e.n)}|${esc(x.lab)}|${x.line}"><span class="hm-lg">${esc(HLG[x.lg])}</span>
      <span class="hm-m"><b>${esc(x.e.n)} <span class="muted">${esc(x.me.abbr)} ${x.me===x.g.home?'vs':'@'} ${esc(x.op.abbr)}</span></b>
      <span class="spot-p">Projects <b>${fmt1(Math.round(x.proj*10)/10)} ${esc(x.lab)}</b> · over ${fmt1(x.line)} <b class="${x.p>=.6?'good':''}">${Math.round(x.p*100)}%</b> <span class="muted">(hit ${x.hits}/${x.n} this season)</span></span>
      <span class="spot-w">${why}</span>${sbSpotTag(x)}</span><span class="hm-r"><span class="hm-t">${esc(when)}</span></span></button>`; }).join('');
  return sec(`<div class="hm-list">${rows}</div><p class="lc-note">Projection = his season and last-5 average, nudged by how much this defense gives up to his position. The line is a reference just above his median, not a sportsbook line — check your book’s number. Tap one to open it in Player props.</p>`);
}
document.addEventListener('click',e=>{ const t=e.target.closest('[data-spot]'); if(!t) return; const [lg,id,name,lab,line]=t.dataset.spot.split('|');
  S.props.pending={lab,line:parseFloat(line),dir:'over'}; S.league='props'; store.set('league','props'); S.token++; clearTimeout(S.timer); S.events=[]; render(); window.scrollTo(0,0); propOpen({lg,id,name,img:''}); });

/* ---------- Parlay builder (Dec 4 2026) ----------
   Legs: moneyline, spread (ATS), total (O/U) from every sport's games, plus player props sent from the
   Player props tab. Main lines use the real DraftKings prices ESPN carries; moved (alternate) lines are
   priced from a normal curve around the market's number with standard -110 vig. The model's chance for
   each leg comes from your model (win %, projected margin and total, player game logs). "Best value"
   moves each line to where the model's chance beats the price the most while keeping it at 55%+.
   Quick pick builds a 3/5/7-leg lineup from the strongest legs, one per game. Saved on this device. */
const PB_SD={nfl:{m:13.5,t:13},cfb:{m:15.5,t:16},nba:{m:12.5,t:18},cbb:{m:11,t:15},mlb:{m:4.2,t:4.5}};
const PB_VIG=1.0476; // -110 / -110
const PB_VIG_ALT=1.07; // books charge more on alternate lines than on the main number
const amToProb=o=>{ o=parseFloat(o); if(isNaN(o)||o===0) return null; return o<0?-o/(-o+100):100/(o+100); };
const probToAm=q=>{ if(!(q>0&&q<1)) return null; return q>=.5?-Math.round(100*q/(1-q)):Math.round(100*(1-q)/q); };
const amTxt=o=>o==null||isNaN(o)?'—':(o>0?'+':'')+o;
const amToDec=o=>o==null?null:(o>0?1+o/100:1+100/-o);
const decToAm=d=>d>=2?Math.round((d-1)*100):-Math.round(100/(d-1));
const pbNum=v=>{ const m=/-?\d+(\.\d+)?/.exec(String(v==null?'':v).replace(/^[ou]/i,'')); return m?parseFloat(m[0]):null; };
addEventListener('storage',e=>{ if(e.key==='mgc_parlay'&&S.pb){ try{ const v=JSON.parse(e.newValue||'null'); if(v&&Array.isArray(v.legs)){ S.pb.legs=v.legs; if(S.league==='parlay') renderParlay(); } }catch(_){} } });
S.pb=(()=>{ try{ const v=JSON.parse(store.get('parlay')||'null'); if(v&&Array.isArray(v.legs)) return Object.assign({stake:10,f:'all'},v); }catch(e){} return {legs:[],stake:10,f:'all'}; })();
const pbSave=()=>store.set('parlay',JSON.stringify({legs:S.pb.legs,stake:S.pb.stake,f:S.pb.f}));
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
function pbFind(lg,gid){ return (S.home.ev[lg]||[]).find(g=>g.id===gid)||null; }
/* build a leg for a game */
function pbMakeLeg(lg,g,kind,side){
  const p=findPick(g,lg), m=pbMarket(g), sd=PB_SD[lg]||PB_SD.nba, ab=t=>t.abbr||t.short||'';
  const L={id:[lg,g.id,kind,side].join('|'),kind,lg,gid:g.id,t:+g.date,away:ab(g.away),home:ab(g.home),side,sd:kind==='ou'?sd.t:sd.m};
  if(kind==='ml'){ const pk=p?sideOf(p.pick,g):null; L.mP=p&&pk?(side===pk?p.win/100:1-p.win/100):null; L.mainOdds=side==='home'?m.mlHome:m.mlAway; L.mlOpp=side==='home'?m.mlAway:m.mlHome; if(L.mainOdds==null) return null; }
  else if(kind==='ats'){ if(m.homeLine==null) return null; L.mc=-m.homeLine; const M=p?modelMargin(g,p):null; L.m=M; L.main=side==='home'?m.homeLine:-m.homeLine; L.line=L.main; L.mainOdds=side==='home'?m.homeOdds:m.awayOdds; }
  else if(kind==='ou'){ if(m.total==null) return null; L.mc=m.total; L.m=p&&p.lean&&p.fTotal!=null?+p.fTotal:null; /* model total only counts where the model publishes a lean (off for NBA, CBB, CFB: no edge) */ L.main=m.total; L.line=m.total; L.mainOdds=side==='over'?m.overOdds:m.underOdds; }
  return L;
}
/* probability a leg hits at its line: under the model (m) or the market (mc) */
function pbP(L,center,line){
  if(center==null) return null; const z=v=>normCdf(v);
  if(L.kind==='ats') return L.side==='home'?1-z((-line-center)/L.sd):z((line-center)/L.sd);
  if(L.kind==='ou'||L.kind==='prop'){ let pO;
    if(L.kind==='prop'&&center===L.m&&Array.isArray(L.vals)&&L.vals.length){ const n=L.vals.length, hit=L.vals.filter(v=>v>line).length/n, w=Math.min(0.6,n/20); pO=w*hit+(1-w)*(1-z((line-center)/L.sd)); }
    else pO=1-z((line-center)/L.sd);
    return L.side==='over'?pO:1-pO; }
  return null;
}
function pbEval(L,line){
  line=line==null?L.line:line; let mP, price;
  if(L.kind==='ml'){ price=L.mainOdds; mP=L.mP;
    // trust the model 60% against the market's no-vig chance: raw model %s are more confident than results support,
    // and the overconfidence compounds across parlay legs
    const q1=amToProb(L.mainOdds), q2=amToProb(L.mlOpp); const nv=q1!=null&&q2!=null?q1/(q1+q2):q1;
    if(mP!=null&&nv!=null) mP=nv+0.6*(mP-nv); }
  else { const atMain=Math.abs(line-L.main)<1e-9, qm=pbP(L,L.mc,line); price=atMain&&L.mainOdds!=null?L.mainOdds:probToAm(Math.min(.97,qm*PB_VIG_ALT)); mP=pbP(L,L.m,line);
    // spreads and totals have graded near break-even for your models, so trust them halfway: blend 50/50 with the market
    if(mP!=null&&(L.kind==='ats'||L.kind==='ou')) mP=qm+0.5*(mP-qm); }
  if(L.odds&&line===L.line&&!isNaN(parseFloat(L.odds))) price=parseFloat(L.odds); // your book's price, if typed
  const dec=amToDec(price), q=amToProb(price);
  return {price,dec,mP,q,ev:mP!=null&&dec?mP*dec-1:null};
}
function pbLabel(L){
  const tm=L.side==='home'?L.home:L.away, sg=v=>(v>0?'+':'')+fmt1(v);
  return L.kind==='ml'?`${esc(tm)} moneyline`:L.kind==='ats'?`${esc(tm)} ${sg(L.line)}`:L.kind==='ou'?`${L.side==='over'?'Over':'Under'} ${fmt1(L.line)}`:`${esc(L.player)} ${L.side==='over'?'over':'under'} ${fmt1(L.line)} ${esc(L.stat)}`;
}
function pbStep(L){ return L.kind==='prop'?(L.main>=60?5:L.main>=20?1:0.5):1; }
/* best value line for one leg: highest expected return with the model at 55%+ */
function pbBestLine(L,minP,near){
  if(L.kind==='ml'||L.m==null) return L.line; minP=minP||0.55; const st=pbStep(L);
  // "near" (Best return): stay within 6 points / 25% of the main line - farther out, the estimated prices and the model are least reliable
  const span=near?(L.kind==='prop'?Math.max(st*2,L.main*0.25):6):(L.kind==='prop'?Math.max(st*6,L.main*0.5):12);
  let best=null;
  for(let x=L.main-span;x<=L.main+span+1e-9;x+=st){ const line=Math.round(x*2)/2; if(L.kind==='prop'&&line<0.5) continue;
    const e=pbEval(Object.assign({},L,{odds:''}),line); if(e.mP==null||e.mP<minP||e.ev==null) continue;
    if(!best||e.ev>best.ev+1e-9) best={line,ev:e.ev}; }
  return best?best.line:L.line;
}
function pbTotals(){
  const legs=S.pb.legs.map(L=>Object.assign({L},pbEval(L)));
  const ok=legs.filter(x=>x.dec); const dec=ok.reduce((d,x)=>d*x.dec,1);
  const mP=ok.every(x=>x.mP!=null)?ok.reduce((p,x)=>p*x.mP,1):null;
  return {legs,dec,am:ok.length?decToAm(dec):null,mP,q:ok.length?1/dec:null,ev:mP!=null&&ok.length?mP*dec-1:null};
}
function pbAdd(L){
  if(!L) return; const legs=S.pb.legs;
  const same=legs.findIndex(x=>x.id===L.id); if(same>=0){ legs.splice(same,1); pbSave(); renderParlay(); return; }   // tapping again removes it
  // one side per market per game: picking the other side replaces it
  const clash=legs.findIndex(x=>x.lg===L.lg&&x.gid===L.gid&&x.kind===L.kind&&(L.kind!=='prop'||x.pid===L.pid&&x.stat===L.stat));
  if(clash>=0) legs.splice(clash,1);
  if(legs.length>=12) return; legs.push(L); pbSave(); renderParlay();
}
/* Quick pick: strongest legs across today's slate (NFL/CFB: this week), one per game */
function pbQuick(n){
  const cands=[]; if(!S.sbs&&!S.sbsBusy) loadStreaks().then(()=>{ if(S.league==='parlay') pbQuick(n); });
  for(const {lg,g} of pbGames()){ const p=findPick(g,lg); if(!p) continue; const opts=[];
    const pk=sideOf(p.pick,g); if(pk) opts.push(pbMakeLeg(lg,g,'ml',pk));
    for(const s of ['home','away']) opts.push(pbMakeLeg(lg,g,'ats',s));
    for(const s of ['over','under']) opts.push(pbMakeLeg(lg,g,'ou',s));
    let best=null;
    for(const L of opts.filter(Boolean)){
      if(L.kind!=='ml'&&L.m==null) continue;          // main lines only, at real DraftKings prices (no estimated alt prices)
      const e=pbEval(L); if(e.mP==null||e.ev==null||e.ev<=0) continue; if(e.mP<(L.kind==='ml'?0.55:0.54)) continue;
      const sc=e.ev+e.mP*0.5; if(!best||sc>best.sc) best={L,sc}; }
    if(best) cands.push(best);
  }
  for(const x of (S.spot&&S.spot.list)||[]){ // prop spotlight picks, priced at -115 at their reference line
    if(cands.some(c=>c.L.lg===x.lg&&c.L.gid===x.g.id)) continue;
    const L={id:['prop',x.lg,x.aid,x.lab,'over'].join('|'),kind:'prop',lg:x.lg,gid:x.g.id,t:+x.g.date,away:x.g.away.abbr,home:x.g.home.abbr,side:'over',player:x.e.n,pid:x.aid,stat:x.lab,
      main:x.line,line:x.line,mainOdds:-115,mc:x.line,m:x.proj,sd:x.sd||Math.max(1,x.avg*0.35),vals:x.vals||null};
    const e=pbEval(L); if(e.mP!=null&&e.mP>=0.58&&e.ev>0) cands.push({L,sc:e.ev+e.mP*0.5}); }
  { const used=new Set(); for(const {lg,pid,P,r} of sbParlayCands(.62)){   // Streak Board props, one per player, at a real price or -115
      if(used.has(lg+pid)||cands.some(c=>c.L.lg===lg&&c.L.gid===String(P.g))) continue;
      const L=sbLeg(lg,pid,P,r), e=pbEval(L); if(e.mP!=null&&e.ev>0){ used.add(lg+pid); cands.push({L,sc:e.ev+e.mP*0.5}); } } }
  cands.sort((a,b)=>b.sc-a.sc);
  S.pbPrev=S.pb.legs.slice(); S.pb.legs=cands.slice(0,n).map(c=>c.L); S.pbMsg=cands.length<n?`Only ${cands.length} leg${cands.length===1?'':'s'} cleared the bar on today’s slate.`:`Built a ${n}-leg parlay from the model’s strongest legs (one per game).`;
  pbSave(); renderParlay();
}
function pbLegHTML(x,k){
  const L=x.L, adj=L.kind!=='ml', when=new Date(L.t).toLocaleString([], {weekday:'short',hour:'numeric',minute:'2-digit'});
  const evc=x.ev==null?'':x.ev>0.02?'good':x.ev<-0.02?'bad':'';
  return `<div class="pb-leg"><div class="pb-lt"><span class="hm-lg">${esc(HLG[L.lg]||'')}</span><div><b>${pbLabel(L)}</b><small class="muted">${esc(L.away)} @ ${esc(L.home)} · ${esc(when)}${L.kind==='prop'?' · player prop':''}</small></div>
      <button class="mvx" type="button" data-pbrm="${k}" aria-label="Remove leg">✕</button></div>
    <div class="pb-lb">${adj?`<div class="pp-step pb-step"><button type="button" data-pbstep="${k}|-1" aria-label="Lower line">−</button><span>${fmt1(L.line)}</span><button type="button" data-pbstep="${k}|1" aria-label="Raise line">+</button></div>${L.line!==L.main?`<button class="linkbtn" type="button" data-pbmain="${k}">main ${fmt1(L.main)}</button>`:''}`:'<span></span>'}
      <span class="pb-odds"><b>${amTxt(x.price)}</b><small>${L.line!==L.main&&adj&&!L.odds?'est.':'odds'}</small></span>
      <span class="pb-mp"><b class="${x.mP!=null&&x.mP>=.6?'good':''}">${x.mP==null?'—':Math.round(x.mP*100)+'%'}</b><small>model</small></span>
      <span class="pb-ev ${evc}"><b>${x.ev==null?'—':(x.ev>0?'+':'')+Math.round(x.ev*100)+'%'}</b><small>value</small></span>
      <input class="pb-book" type="text" inputmode="text" placeholder="your odds" value="${esc(L.odds||'')}" data-pbodds="${k}" aria-label="Your book's odds for this leg"></div></div>`;
}
/* Dec 12 2026: sweat meter - once a leg's game starts, each leg shows how it stands right now (ESPN scores, every minute; no alerts) */
S.pbLive=S.pbLive||{};
const pbSweatable=L=>['ml','ats','ou'].includes(L.kind)&&LEAGUES[L.lg]&&!/mma|golf/.test(LEAGUES[L.lg].path);
function pbSweatLoad(){
  if(S.pbSweatAt&&Date.now()-S.pbSweatAt<45e3) return; S.pbSweatAt=Date.now();
  const want={}; for(const L of S.pb.legs) if(pbSweatable(L)&&L.gid&&L.t&&L.t<=Date.now()+60e3) want[L.lg+'|'+ymd(new Date(L.t))]=1;
  const keys=Object.keys(want); if(!keys.length) return;
  Promise.all(keys.map(k=>{ const [lg,d]=k.split('|'), L=LEAGUES[lg], q=new URLSearchParams(L.params||{}); q.set('dates',d);
    return getJSON(API+L.path+'/scoreboard?'+q,15000).then(j=>{ for(const e of (j.events||[])){ const g=norm(e); S.pbLive[lg+'|'+g.id]=g; } }).catch(()=>{}); }))
    .then(()=>{ if(S.league==='parlay'&&!(document.activeElement&&document.activeElement.id==='pbStake')) renderParlay(); });
}
function pbLegState(L){
  if(L.kind==='prop') return L.res?{st:/^w/i.test(L.res)?'won':/^l/i.test(L.res)?'lost':'push',fin:true}:{st:'na'};
  if(!pbSweatable(L)) return {st:'na'};
  const g=S.pbLive[L.lg+'|'+L.gid]; if(!g||g.state==='pre') return {st:'pre'};
  const hs=parseFloat(g.home.score)||0, as=parseFloat(g.away.score)||0, me=L.side==='home'?hs-as:as-hs;
  const m=L.kind==='ml'?me:L.kind==='ats'?me+(+L.line):(L.side==='over'?hs+as-L.line:L.line-(hs+as));
  const fin=g.state==='post';
  return {st:fin?(m>0?'won':m<0?'lost':'push'):(m>0?'ahead':m<0?'behind':'even'),m,g,fin};
}
function pbSweatHTML(){
  const legs=S.pb.legs; if(!legs.length||!legs.some(L=>L.t&&L.t<=Date.now())) return '';
  pbSweatLoad();
  const X=legs.map(L=>({L,s:pbLegState(L)})), done=X.filter(x=>x.s.st==='won'||x.s.st==='push').length, lost=X.some(x=>x.s.st==='lost');
  const live=X.filter(x=>['ahead','behind','even'].includes(x.s.st)).length;
  clearTimeout(S.pbSweatT); if(live||X.some(x=>x.s.st==='pre'&&x.L.t<=Date.now())) S.pbSweatT=setTimeout(()=>{ if(S.league==='parlay'&&!document.hidden&&!(document.activeElement&&document.activeElement.id==='pbStake')) renderParlay(); },60e3);
  const col={won:'var(--good,#2e9e5b)',push:'var(--muted)',lost:'var(--bad,#c0392b)',ahead:'#e0a526',even:'#e0a526',behind:'#d2691e',pre:'var(--line)',na:'var(--line)'};
  const f=v=>(v>0?'+':'')+(Math.round(v*10)/10);
  const lab=x=>{ const s=x.s, L=x.L;
    if(L.kind==='prop') return s.fin?(s.st==='won'?'✓ hit':s.st==='lost'?'✗ missed':'push'):'player prop: live stats on the Player props tab';
    if(s.st==='na') return '—'; if(s.st==='pre') return 'not started';
    const sc=`${esc(s.g.away.abbr||L.away)} ${esc(s.g.away.score)}–${esc(s.g.home.abbr||L.home)} ${esc(s.g.home.score)}`, clk=s.fin?'Final':esc(s.g.detail||'Live');
    const how=L.kind==='ou'?(L.side==='over'?(s.m>0?`over by ${f(s.m)}`:`needs ${Math.floor(-s.m)+1} more`):(s.m>0?`${f(s.m)} under the total`:'past the total')):L.kind==='ats'?(s.m>0?`covering by ${f(s.m)}`:s.m<0?`short by ${f(-s.m)}`:'right on the number'):(s.m>0?`up ${s.m}`:s.m<0?`down ${-s.m}`:'tied');
    return `${sc} · ${clk} · ${s.fin?(s.st==='won'?'✓ hit':s.st==='lost'?'✗ missed':'push'):how}`; };
  const legTxt=L=>pbLabel(L)+(L.kind==='ou'||L.kind==='prop'?` <span class="muted">${esc(L.away)} @ ${esc(L.home)}</span>`:'');
  const head=lost?'\u{1F480} busted':done===legs.length?'\u{1F911} cashed!':`${done} of ${legs.length} in${live?` · ${live} live`:''}`;
  return `<div class="panel pb-sweat"><div class="hm-h"><h3>\u{1F4A6} Sweat meter</h3><span class="muted">${head}</span></div>
    <div class="sw-bar">${X.map(x=>`<i style="background:${col[x.s.st]}" title="${esc(x.s.st)}"></i>`).join('')}</div>
    <ul class="fun-l">${X.map(x=>`<li><b>${legTxt(x.L)}</b><br><span class="muted">${lab(x)}</span></li>`).join('')}</ul>
    <p class="muted" style="font-size:12px;margin:4px 0 0">Green = hit, gold = on track, orange = behind, red = missed. Live ESPN scores, refreshed every minute while this page is open. No alerts.</p></div>`;
}
function renderParlay(){
  const el=$('hist'); if(!el) return; S.pb.legs.forEach(sbLegFix); const T=pbTotals(), legs=S.pb.legs;
  const sameGame=new Set(), seen=new Set(); legs.forEach(L=>{ const k=L.lg+L.gid; if(seen.has(k)) sameGame.add(k); seen.add(k); });
  const stake=+S.pb.stake||10, pay=T.dec*stake;
  const head=`<div class="panel pb-top"><div class="hm-h"><h3>\u{1F9FE} Your parlay</h3><span class="muted">${legs.length} leg${legs.length===1?'':'s'}</span></div>
    ${S.pbMsg?`<p class="pb-msg">${esc(S.pbMsg)}${S.pbPrev&&S.pbPrev.length?' <button class="linkbtn" type="button" data-pbundo="1">Undo</button>':''}</p>`:''}
    ${legs.length?`<div class="pb-legs">${T.legs.map(pbLegHTML).join('')}</div>`:'<p class="muted" style="margin:6px 0">Tap any line below to add it, or use Quick pick. Player props come from the Player props tab (“+ Parlay”).</p>'}
    ${sameGame.size?'<p class="pb-warn">⚠️ Two legs from the same game: they tend to win or lose together, so the real chance isn’t the simple product, and books price same-game parlays differently.</p>':''}
    ${legs.length?`<div class="pb-sum"><div><b>${amTxt(T.am)}</b><span>parlay odds</span></div><div><b>$${pay.toFixed(2)}</b><span>pays on $<input id="pbStake" type="text" inputmode="decimal" value="${esc(String(S.pb.stake))}" aria-label="Stake"></span></div>
      <div><b class="${T.mP!=null&&T.mP>T.q?'good':''}">${T.mP==null?'—':(T.mP*100).toFixed(T.mP<.1?1:0)+'%'}</b><span>model chance<br><small>book implies ${T.q?(T.q*100).toFixed(T.q<.1?1:0):'—'}%</small></span></div>
      <div><b class="${T.ev==null?'':T.ev>0?'good':'bad'}">${T.ev==null?'—':(T.ev>0?'+':'')+Math.round(T.ev*100)+'%'}</b><span>expected return</span></div></div>`:''}
    <div class="pb-act">${legs.length?'<button class="btn" type="button" data-pblog="1">\u{1F9FE} Log this parlay</button>':''}${legs.some(L=>L.kind!=='ml')?'<button class="btn" type="button" data-pbbest="1" title="Each line moved to its best value while the model keeps a 55%+ chance">✨ Best value lines</button><button class="btn" type="button" data-pbroi="1" title="Each line moved to the highest expected return (ROI): the model keeps a 40%+ chance and lines stay within 6 points (props 25%) of the main number">\u{1F4B0} Best return (ROI)</button>':''}
      <span class="pb-qp"><b>Quick pick</b><button class="btn ghost" type="button" data-pbquick="3">3</button><button class="btn ghost" type="button" data-pbquick="5">5</button><button class="btn ghost" type="button" data-pbquick="7">7</button></span>
      ${legs.length?'<button class="linkbtn" type="button" data-pbclear="1">Clear</button>':''}</div>
    <p class="lc-note">Main lines use DraftKings prices from ESPN; moved lines show an <i>est.</i> price (normal curve, with the extra margin books charge on alternate lines). Quick pick uses main lines only — type your book’s odds in a leg to use them. Best value keeps every leg at 55%+; Best return goes for the highest expected ROI with each leg at 40%+ and within 6 points (props 25%) of the main line, so it pays more but hits less. (Unlimited, ROI always points to long-shot alt lines, where these price estimates are least trustworthy.) Model % is your model blended with the market (moneylines 60/40; spreads and totals 50/50, since they’ve graded near break-even), because raw model %s are more confident than results support and that overconfidence multiplies across legs; legs without a model pick show —. Legs are treated as independent. Statistical output, not betting advice.</p></div>`;
  // the board: every upcoming game with tap-to-add lines
  const F=S.pb.f||'all', games=pbGames().filter(x=>F==='all'||x.lg===F);
  const has=id=>legs.some(L=>L.id===id);
  const cell=(lg,g,kind,side,top,bot,hint)=>{ const id=[lg,g.id,kind,side].join('|'); return `<button class="pb-c${has(id)?' on':''}${hint?' hint':''}" type="button" data-pbadd="${lg}|${g.id}|${kind}|${side}"><b>${top}</b><small>${bot}</small></button>`; };
  const rows=games.filter(({g})=>{ const m=pbMarket(g); return m.mlHome!=null||m.homeLine!=null||m.total!=null; }).map(({lg,g})=>{ const m=pbMarket(g), p=findPick(g,lg), pk=p?sideOf(p.pick,g):null, sg=v=>(v>0?'+':'')+fmt1(v);
    const tm=t=>esc(t.abbr||t.short||''), ouLean=p&&p.lean&&p.fTotal!=null&&m.total!=null?(p.fTotal>m.total?'over':'under'):null;   // no hint where the model's totals lean is switched off
    const atsLean=(()=>{ const M=p?modelMargin(g,p):null; if(M==null||m.homeLine==null) return null; return M+m.homeLine>0?'home':'away'; })();
    return `<div class="pb-g"><div class="pb-gh"><span class="hm-lg">${esc(HLG[lg])}</span><b>${tm(g.away)} @ ${tm(g.home)}</b><small class="muted">${esc(g.date.toLocaleString([], {weekday:'short',hour:'numeric',minute:'2-digit'}))}${p?` · model: ${esc(p.pick)} ${p.win}%${p.best?' ★':''}`:''}</small></div>
      <div class="pb-cells">
        ${m.mlAway!=null?cell(lg,g,'ml','away',tm(g.away)+' ML',amTxt(m.mlAway),pk==='away'):''}${m.mlHome!=null?cell(lg,g,'ml','home',tm(g.home)+' ML',amTxt(m.mlHome),pk==='home'):''}
        ${m.homeLine!=null?cell(lg,g,'ats','away',tm(g.away)+' '+sg(-m.homeLine),amTxt(m.awayOdds),atsLean==='away')+cell(lg,g,'ats','home',tm(g.home)+' '+sg(m.homeLine),amTxt(m.homeOdds),atsLean==='home'):''}
        ${m.total!=null?cell(lg,g,'ou','over','O '+fmt1(m.total),amTxt(m.overOdds),ouLean==='over')+cell(lg,g,'ou','under','U '+fmt1(m.total),amTxt(m.underOdds),ouLean==='under'):''}
      </div></div>`; }).join('');
  const chips=['all',...HOME_LG.filter(inSeason)].map(k=>`<button class="fchip" type="button" aria-pressed="${F===k}" data-pbf="${k}">${k==='all'?'All':esc(LEAGUES[k].label)}</button>`).join('');
  el.innerHTML=head+pbSweatHTML()+sbParlayHTML()+`<div class="panel pb-board"><div class="hm-h"><h3>Add legs</h3><span class="muted">gold outline = the model’s side</span></div><div class="filters" style="margin:6px 0 10px">${chips}</div>
    ${!S.home.t?'<p class="muted">Loading games…</p>':rows||'<p class="muted">No upcoming games with lines in this sport.</p>'}</div>`;
}
document.addEventListener('click',e=>{
  const t=e.target.closest('[data-pbadd],[data-pbrm],[data-pbstep],[data-pbmain],[data-pbbest],[data-pbroi],[data-pbquick],[data-pbclear],[data-pbundo],[data-pbf],[data-ppparlay]'); if(!t) return;
  const P=S.pb, d=t.dataset;
  if(d.pbadd){ const [lg,gid,kind,side]=d.pbadd.split('|'); const g=pbFind(lg,gid); if(g){ S.pbMsg=''; pbAdd(pbMakeLeg(lg,g,kind,side)); } return; }
  if(d.pbrm!=null){ P.legs.splice(+d.pbrm,1); S.pbMsg=''; pbSave(); renderParlay(); return; }
  if(d.pbstep){ const [k,dir]=d.pbstep.split('|'); const L=P.legs[+k]; if(L){ L.line=Math.round((L.line+(+dir)*pbStep(L))*2)/2; L.odds=''; pbSave(); renderParlay(); } return; }
  if(d.pbmain!=null){ const L=P.legs[+d.pbmain]; if(L){ L.line=L.main; L.odds=''; pbSave(); renderParlay(); } return; }
  if(d.pbbest||d.pbroi){ // Best value: model kept at 55%+.  Best return: highest expected ROI, model 40%+, lines within 6 pts / 25%
    const roi=!!d.pbroi, before=pbTotals(); S.pbPrev=P.legs.map(L=>Object.assign({},L)); let moved=0;
    P.legs.forEach(L=>{ if(L.kind==='ml') return; const b=pbBestLine(L,roi?0.40:0.55,roi); if(b!==L.line){ L.line=b; L.odds=''; moved++; } });
    const after=pbTotals(), pc=x=>x==null?'—':(x*100).toFixed(x<.1?1:0)+'%', rv=x=>x==null?'—':(x>0?'+':'')+Math.round(x*100)+'%';
    S.pbMsg=!moved?(roi?'Your lines are already at the highest expected return the model sees (or the model has no read on them).':'Your lines are already at the best value the model sees (or the model has no read on them).')
      :`${roi?'Best return':'Best value'}: moved ${moved} line${moved===1?'':'s'}. Expected return ${rv(before.ev)} → ${rv(after.ev)}, odds ${amTxt(before.am)} → ${amTxt(after.am)}, model chance ${pc(before.mP)} → ${pc(after.mP)}.`;
    if(!moved) S.pbPrev=null; pbSave(); renderParlay(); return; }
  if(d.pbquick){ pbQuick(+d.pbquick); return; }
  if(d.pbclear){ S.pbPrev=P.legs.slice(); P.legs=[]; S.pbMsg='Cleared.'; pbSave(); renderParlay(); return; }
  if(d.pbundo){ if(S.pbPrev){ P.legs=S.pbPrev; S.pbPrev=null; S.pbMsg=''; pbSave(); renderParlay(); } return; }
  if(d.pbf){ P.f=d.pbf; pbSave(); renderParlay(); return; }
  if(d.ppparlay){ pbFromProps(); return; }
});
document.addEventListener('input',e=>{ const t=e.target; if(!t) return;
  if(t.id==='pbStake'){ S.pb.stake=t.value; pbSave(); const T=pbTotals(); const b=t.closest('div').querySelector('b'); if(b) b.textContent='$'+(T.dec*(+t.value||0)).toFixed(2); }
});
document.addEventListener('change',e=>{ const t=e.target; if(t&&t.dataset&&t.dataset.pbodds!=null){ const L=S.pb.legs[+t.dataset.pbodds]; if(L){ L.odds=t.value.trim(); pbSave(); renderParlay(); } } });
/* Player props tab -> parlay leg (uses his game log for the model %) */
function pbFromProps(){
  const P=S.props, c=P.ctx; if(!c||!c.next) return; const i=P.stat, lab=(c.num.find(x=>x.i===i)||{l:''}).l, line=parseFloat(propLineOf(i)), dir=P.dir||'over'; if(isNaN(line)) return;
  const vals=propVals(i), pr=propProb(vals,line,dir,c.w); if(!pr) return;
  const me=val(c.a,'team','abbreviation')||String(c.team||'').split(' ').pop(), opp=c.next.opp.abbr||c.next.opp.name||'';
  const L={id:['prop',P.lg,P.id,lab,dir].join('|'),kind:'prop',lg:P.lg,gid:String(c.next.id||''),t:c.next.t||Date.now(),away:c.next.home?opp:me,home:c.next.home?me:opp,side:dir,
    player:c.a.displayName||P.name,pid:String(P.id),stat:lab,main:line,line,mainOdds:P.odds&&!isNaN(parseFloat(P.odds))?parseFloat(P.odds):-115,mc:line,m:pr.mu,sd:pr.sd||1,vals:vals.map(x=>x.v).slice(0,82),odds:''};
  const k=S.pb.legs.findIndex(x=>x.id===L.id); if(k>=0) S.pb.legs.splice(k,1); else S.pb.legs.push(L);
  pbSave(); propPaint();
}

/* ---------- Score ticker (Dec 4 2026) ----------
   A slim strip in the header. Home: every sport; a sport page: that sport. Live games first, then today's
   upcoming, then today's finals. College shows only live, ranked or model-pick games. It drifts slowly,
   stops while you touch or hover it, swipes by hand, and sits still when Reduce Motion is on.
   Hidden when no game is live or on today. */
S.tkLast=S.tkLast||{};
function tickerItems(){
  const today=ymd(new Date()); let src=[];
  if(S.league==='home'||S.league==='arena') src=HOME_LG.flatMap(lg=>(S.home.ev[lg]||[]).map(g=>({lg,g})));
  else if(LEAGUES[S.league]) src=S.events.map(g=>({lg:S.league,g}));
  else return [];
  /* Dec 13 2026 (Kyle): live games only; with nothing live, the next scheduled games. No finals. */
  const keep=({lg,g,p})=>!(lg==='cfb'||lg==='cbb')||g.state==='in'||p||(g.away.rank>0&&g.away.rank<=25)||(g.home.rank>0&&g.home.rank<=25);
  const live=src.filter(({g})=>g.state==='in').map(x=>Object.assign(x,{p:findPick(x.g,x.lg)}));
  if(live.length) return live.sort((a,b)=>a.g.date-b.g.date).slice(0,40);
  const now=Date.now();
  return src.filter(({g})=>g.state==='pre'&&g.date.getTime()>now-3*36e5).map(x=>Object.assign(x,{p:findPick(x.g,x.lg)})).filter(keep).sort((a,b)=>a.g.date-b.g.date).slice(0,20);
}
function tickerItemHTML({lg,g,p}){
  if(NX&&S.ledTk) return ledItemHTML({lg,g,p});
  const multi=S.league==='home', sc=`${g.away.score}-${g.home.score}`, key=lg+'|'+g.id;
  const chg=g.state!=='pre'&&S.tkLast[key]!=null&&S.tkLast[key]!==sc; S.tkLast[key]=sc;
  const r=p&&g.state!=='pre'?grade(g,p).su:null, pk=p?sideOf(p.pick,g):null;
  const tm=(t,side)=>`<span class="tk-t${pk===side?' pk':''}">${esc(t.abbr||t.short||'')}${g.state!=='pre'?` <b>${esc(t.score??'')}</b>`:''}</span>`;
  const st=g.state==='in'?`<span class="tk-s live">${esc(g.state==='in'?liveClock(g):'')}</span>`:g.state==='post'?`<span class="tk-s">F${/OT/.test(g.detail||'')?'/OT':''}</span>`
    :`<span class="tk-s">${esc((ymd(g.date)===ymd(new Date())?'':g.date.toLocaleDateString([], {weekday:'short'})+' ')+g.date.toLocaleTimeString([], {hour:'numeric',minute:'2-digit'}))}</span>`;
  const mark=g.state==='in'&&r?`<i class="tk-dot ${r==='win'?'good':r==='loss'?'bad':''}" title="Model pick ${r==='win'?'ahead':r==='loss'?'behind':'tied'}"></i>`
    :g.state==='post'&&r?`<b class="tk-res ${r==='win'?'good':'bad'}">${r==='win'?'✓':'✗'}</b>`:p&&p.best&&g.state==='pre'?'<b class="tk-star">★</b>':'';
  const attr=AR_LG.includes(lg)?`data-arena="${lg}|${g.id}"`:multi?`data-hgo="${lg}|${g.id}|${ymd(g.date)}"`:`data-tkjump="${g.id}"`;   // Dec 13 2026 (Kyle): ticker taps open the Arena
  return `<button class="tk-i${g.state==='in'?' in':''}${chg?' chg':''}" type="button" ${attr} title="${esc((g.away.full||'')+' at '+(g.home.full||''))}">${multi?`<span class="tk-lg">${esc(HLG[lg])}</span>`:''}${tm(g.away,'away')}${tm(g.home,'home')}${st}${mark}</button>`;
}
const tkReduced=()=>false; // Dec 4 2026: drift even with Reduce Motion / Remove animations on (Android battery saver turns it on); it is slow and stops on touch
/* Dec 13 2026: scoreboard ticker (started as an LED look after Kyle's Glance Scroll reference; nx23 made it HD). Black panel,
   team abbreviations in team colors brightened for a dark sign, white scores, amber clocks, a red-zone flag, the model
   pick's dot, and a dot-mask over the whole strip so logos and letters read as LED pixels. On in the new design (Menu
   turns it off). Same data, order, drift and taps as the old ticker. */
S.ledTk=store.get('ledtk')!=='off';
function ledCol(t){
  const ok=c=>c&&/^[0-9a-f]{6}$/i.test(c);
  const lum=c=>{ const n=parseInt(c,16); return (0.2126*(n>>16&255)+0.7152*(n>>8&255)+0.0722*(n&255))/255; };
  let best=null; for(const c of [t.color,t.alt]) if(ok(c)&&lum(c)>=0.22){ best=c; break; }
  if(!best){ const c=ok(t.color)?t.color:ok(t.alt)?t.alt:'9aa4b2'; const n=parseInt(c,16), mix=v=>Math.round(v+(255-v)*0.55);
    best=[mix(n>>16&255),mix(n>>8&255),mix(n&255)].map(v=>v.toString(16).padStart(2,'0')).join(''); }
  return '#'+best;
}
function ledItemHTML({lg,g,p}){
  const multi=S.league==='home'||S.league==='arena', key=lg+'|'+g.id, sc=`${g.away.score}-${g.home.score}`;
  const chg=g.state!=='pre'&&S.tkLast[key]!=null&&S.tkLast[key]!==sc; S.tkLast[key]=sc;
  const r=p&&g.state!=='pre'?grade(g,p).su:null, pk=p?sideOf(p.pick,g):null, si=g.state==='in'?(g.situation||{}):{};
  const row=(t,side)=>`<span class="lt-r">${t.logo?`<img src="${esc(t.logo)}" alt="" loading="lazy">`:'<i class="lt-nl"></i>'}<b class="lt-ab" style="color:${ledCol(t)}">${esc(t.abbr||t.short||'')}</b>${pk===side&&g.state==='pre'?'<i class="lt-pk" title="Model pick"></i>':''}<b class="lt-sc">${g.state==='pre'?'':esc(t.score??'')}</b></span>`;
  const clk=g.state==='in'?(/half/i.test(g.detail||'')?'HALF':liveClock(g)):g.state==='post'?('FINAL'+(/OT/.test(g.detail||'')?'/OT':'')):
    ((ymd(g.date)===ymd(new Date())?'':g.date.toLocaleDateString([], {weekday:'short'})+' ')+g.date.toLocaleTimeString([], {hour:'numeric',minute:'2-digit'}));
  const sub=g.state==='in'&&si.shortDownDistanceText?si.shortDownDistanceText+(si.possessionText?' '+si.possessionText:''):g.state==='in'&&si.outs!=null?`${si.balls}-${si.strikes} ${si.outs} OUT`:g.state==='pre'&&p&&p.spreadPick?nxAbbrPick(p.spreadPick,g):g.tv&&g.state==='pre'?g.tv:'';
  const rz=g.state==='in'&&si.isRedZone;
  const mark=g.state==='in'&&r?`<i class="lt-dot ${r==='win'?'good':r==='loss'?'bad':''}" title="Model pick ${r==='win'?'ahead':r==='loss'?'behind':'tied'}"></i>`:g.state==='post'&&r?`<b class="lt-res ${r==='win'?'good':'bad'}">${r==='win'?'✓':'✗'}</b>`:'';
  const attr=AR_LG.includes(lg)?`data-arena="${lg}|${g.id}"`:multi?`data-hgo="${lg}|${g.id}|${ymd(g.date)}"`:`data-tkjump="${g.id}"`;   // Dec 13 2026 (Kyle): ticker taps open the Arena
  return `<button class="tk-i lt${g.state==='in'?' in':''}${chg?' chg':''}${rz?' rz':''}" type="button" ${attr} title="${esc((g.away.full||'')+' at '+(g.home.full||''))}"><span class="lt-gm">${row(g.away,'away')}${row(g.home,'home')}</span><span class="lt-st">${multi?`<span class="lt-lg">${esc(HLG[lg])}</span>`:''}<b class="${g.state==='in'?'lv':''}">${esc(String(clk).toUpperCase())}</b>${rz?'<span class="lt-rz">RED ZONE</span>':sub?`<span>${esc(String(sub).toUpperCase())}</span>`:''}</span>${mark}</button>`;
}
function ledApply(){ const b=$('ticker'); if(b) b.classList.toggle('led',!!(NX&&S.ledTk)); }
document.addEventListener('click',e=>{ const t=e.target.closest('[data-ledtk]'); if(!t) return; S.ledTk=!S.ledTk; store.set('ledtk',S.ledTk?'on':'off'); S.tkHtml=''; ledApply(); renderTicker(); t.setAttribute('aria-pressed',String(S.ledTk)); const l=t.querySelector('.ms'); if(l) l.textContent=S.ledTk?'On':'Off'; });
function renderTicker(){
  ledApply();
  const box=$('ticker'), tr=$('tktrack'); if(!box||!tr) return;
  const items=tickerItems(); if(!items.length){ if(!box.hidden){ box.hidden=true; syncBarH(); } tr.innerHTML=''; S.tkHtml=''; return; }
  const one=items.map(tickerItemHTML).join('<span class="tk-sep" aria-hidden="true"></span>');
  const html=tkReduced()?one:one+`<span class="tk-sep" aria-hidden="true"></span><span class="tk-dup" aria-hidden="true">${one}</span>`; // second copy makes the loop seamless
  if(box.hidden){ box.hidden=false; syncBarH(); }
  if(html!==S.tkHtml){ const x=box.scrollLeft; tr.innerHTML=html; S.tkHtml=html;
    const dup=tr.querySelector('.tk-dup');  // everything fits on screen: no loop copy, no drift
    if(dup&&dup.offsetLeft-tr.offsetLeft<=box.clientWidth){ dup.previousElementSibling&&dup.previousElementSibling.remove(); dup.remove(); }
    box.scrollLeft=x; }
  tickerRun();
}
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
  const t=e.target.closest('[data-hgo]'); if(!t) return; const [lg,id,d]=t.dataset.hgo.split('|');
  S.league=lg; store.set('league',lg); S.token++; clearTimeout(S.timer); S.events=[]; S.week=null; S.wkDay=null; S.seasontype=null; S.weekNum=null;
  S.date=LEAGUES[lg].nav==='day'?d:null; S.open=new Set([id]); S.pendingScroll=id; render(); openView();
});
// Home: folded sections stay open across refreshes once opened
document.addEventListener('toggle',e=>{ const d=e.target; if(d&&d.classList&&d.classList.contains('hm-fold')){ S.homeFold=S.homeFold||{}; S.homeFold[d.dataset.fold]=d.open; if(d.open&&/This week/.test(d.dataset.fold||'')) loadHistJson(); } },true);
// The title goes Home from anywhere
document.addEventListener('click',e=>{ if(!e.target.closest('.brand h1')) return; if(S.league==='home') return; goHome(); });

S.stMode=['best','opp'].includes(store.get('stMode'))?store.get('stMode'):'value';
document.addEventListener('click',e=>{ const t=e.target.closest('[data-stm]'); if(!t) return; S.stMode=t.dataset.stm; store.set('stMode',S.stMode); S.stars=null;
  if(!t.dataset.l&&S.league==='stars'){ renderStars(); loadStars(); } },true);
async function loadStars(){
  const MP=window.MODEL_PICKS||{}; const today=new Date(); today.setHours(0,0,0,0);
  const lim=new Date(today); lim.setDate(lim.getDate()+3);
  const list=[];
  for(const lg of Object.keys(LEAGUES)){ const P=MP[lg]; if(!P||!P.games) continue;
    for(const p of P.games){ if(!(S.stMode==='best'?p.bestOld:p.best)||!p.date) continue; const d=new Date(p.date+'T12:00:00'); if(d<today||d>lim) continue; list.push({lg,p}); } }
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
  const u=o.lg==='mlb'?'runs':o.lg==='nhl'?'goals':o.lg==='epl'||o.lg==='mls'?'goals':'pts', f=x=>x==null?'—':(+x).toFixed(1);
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
      <button class="bo-t" type="button" data-hgo="${o.lg}|${g.id}|${ymd(g.date)}"><b>${esc(o.p.pick)} ${amTxt(o.price)}</b><small class="muted">${esc(g.away.abbr||g.away.short)} @ ${esc(g.home.abbr||g.home.short)} · ${esc(t)}${o.p.best?' · ★':''}${o.p.bestOld?' · ✓ Best':''}</small></button>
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
    ${(()=>{ const L=(S.evalJson&&S.evalJson.leagues)||{}, NM={nfl:'NFL',cfb:'College FB',nba:'NBA',cbb:'College hoops',nhl:'NHL',ufc:'UFC',mlb:'MLB'};
      const it=Object.keys(NM).filter(k=>L[k]&&L[k].cal).map(k=>{ const c=L[k].cal; return c.applied?`${NM[k]}: corrected (×${c.b.toFixed(2)})`:c.n>=c.min_n?`${NM[k]}: checked, already accurate`:`${NM[k]}: ${c.n}/${c.min_n}`; });
      return it.length?`<p class="lc-note" style="margin:6px 0 0"><b>Win % self-check</b> (Dec 16): once a model has ${(Object.values(L).find(x=>x.cal)||{cal:{min_n:300}}).cal.min_n} graded picks, its win % is rescaled to match what it actually wins, but only if that beats the raw % on its newest 30% of picks. It never changes who the model picks. ${it.join(' · ')}.</p>`:''; })()}
    <p class="sub" style="margin:8px 0 0">So most days nothing clears the bar here. That’s the honest answer, and it updates by itself as more picks are graded. The rules that <i>have</i> beaten the line are in ★ Value picks and Today’s plays. Spreads and totals left out (near break-even). Statistical output, not betting advice.</p>`; }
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
  const J=S.sit, O=J&&J.opener?J.opener.filter(r=>r.lg==='cbb'):[], L=(J&&J.opener_live)||[], PR=(J&&J.prereg)||null; const days=[ymd(new Date()),ymd(new Date(Date.now()+864e5))]; days.forEach(loadEarly);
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
    <h4 style="margin:12px 0 2px">Early ★ (model 5+ pts off the night-before line)</h4>${rows||'<p class="muted" style="margin:0">None posted yet. The night-before runs are 5:41 PM and 8:41 PM CT, and they send a phone alert.</p>'}
    <p class="lc-note">“Still at the early number” = the value is still there. A line that has moved toward the model means the market agreed and the extra value is gone. Early numbers have lower limits and move fast. Statistical output, not betting advice.</p></div>`;
}
function renderOpp(){
  const el=$('hist'); if(!el) return;
  const chips=`<div class="hchips" style="margin-bottom:8px"><button class="fchip" type="button" data-stm="value" aria-pressed="false">★ Value picks</button><button class="fchip" type="button" data-stm="best" aria-pressed="false">✓ Best picks</button><button class="fchip" type="button" data-stm="opp" aria-pressed="true">🎯 Best bets</button></div>`;
  if(!S.home.t){ loadHome(); el.innerHTML=chips+'<div class="panel"><p class="muted">Loading today’s games and prices…</p></div>'; return; }
  if(!S.histJson){ loadHistJson(); el.innerHTML=chips+'<div class="panel"><p class="muted">Loading the model’s track record…</p></div>'; return; }
  const all=boOpps()||[], pos=all.filter(o=>o.ev>0&&o.edge>0), rest=all.filter(o=>!(o.ev>0&&o.edge>0)).sort((a,b)=>(b.w/100-b.nv)-(a.w/100-a.nv));
  const body=pos.length?`<div class="bo-l">${pos.slice(0,12).map(boCard).join('')}</div>`:'<div class="panel"><p class="muted" style="margin:0">No moneyline on today’s slate clears the bar once the model is checked against its history. Every pick is below, with its history and matchup.</p></div>';
  const close=rest.length?`<details class="panel hdeet"${pos.length?'':' open'}><summary><div><h3>${pos.length?'Didn’t make the cut':'Today’s picks, checked'} (${rest.length})</h3><p class="sub">Sorted by the model’s edge over the price. Its history says that edge mostly doesn’t show up.</p></div></summary><div class="dbody"><div class="bo-l">${rest.slice(0,15).map((o,i)=>boCard(o,pos.length+i)).join('')}</div></div></details>`:'';
  loadSit(); el.innerHTML=chips+earlyHTML()+`<div class="panel"><h3 style="margin:0 0 4px">🎯 Moneyline check</h3>${oppIntro()}</div>`+body+sitTestHTML()+close;
}
function oppHomeHTML(){
  if(!S.histJson){ loadHistJson(); return ''; }
  const L=(boOpps()||[]).filter(o=>o.ev>0&&o.edge>0); if(!L.length) return '';
  return `<section class="hm-sec"><div class="hm-h"><h3>🎯 Best bets</h3><span class="muted">model checked against its own history</span></div><div class="bo-l">${L.slice(0,3).map(boCard).join('')}</div>
    ${L.length>3?`<button class="hm-more" type="button" data-l="stars" data-stm="opp">All ${L.length} best bets →</button>`:`<button class="hm-more" type="button" data-l="stars" data-stm="opp">How these are picked →</button>`}</section>`;
}
function renderStars(){
  if(S.stMode==='opp') return renderOpp();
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
  const modeChips=`<div class="hchips" style="margin-bottom:8px"><button class="fchip" type="button" data-stm="value" aria-pressed="${!BM}">★ Value picks</button><button class="fchip" type="button" data-stm="best" aria-pressed="${BM}">✓ Best picks</button><button class="fchip" type="button" data-stm="opp" aria-pressed="false">🎯 Best bets</button></div>`;
  const tiles=modeChips+`<div class="strip">${stripHTML(BM
    ?[[rows.length,'✓ best picks · next 3 days','good'],[liveCount||null,'live','live'],[bestFinished?`${bestWon}\u2013${bestFinished-bestWon}`:null,'straight up',bestFinished?(bestWon*2>bestFinished?'good':'bad'):'']]
    :[[rows.length,'\u2605 value picks · next 3 days','star'],[liveCount||null,'live','live'],[atsDone?`${atsWon}\u2013${atsDone-atsWon}`:null,'against the spread',atsDone?(atsWon*2>atsDone?'good':atsWon*2<atsDone?'bad':''):'']])}</div>`;

  // Group by calendar day
  const dayKey=(d)=>ymd(d);
  const todayKey=ymd(new Date()); const tomKey=ymd(new Date(Date.now()+864e5));
  const byDay=new Map();
  for(const r of rows){ const k=dayKey(r.when); if(!byDay.has(k)) byDay.set(k,[]); byDay.get(k).push(r); }
  const dayLabel=(k)=>{ if(k===todayKey) return 'Today'; if(k===tomKey) return 'Tomorrow'; const d=parseYmd(k); return d.toLocaleDateString([], {weekday:'long',month:'short',day:'numeric'}); };

  // Reuse the full game card() renderer league tabs use, by briefly swapping S.league per card
  const savedLg=S.league; let body='';
  const sortedKeys=[...byDay.keys()].sort();
  for(const k of sortedKeys){
    const items=byDay.get(k);
    const liveHere=items.filter(x=>x.ev&&x.ev.state==='in').length;
    body+=`<div class="day-head"><span class="day-name">${dayLabel(k)}</span><span class="day-meta">${items.length} ${BM?'best':'★'}${liveHere?` · ${liveHere} live`:''}</span></div><div class="games stars-games">`;
    for(const {lg,p,ev} of items){
      if(ev){ S.league=lg; body+=card(ev); }
      else{
        // Pick exists but ESPN event isn't posted yet — simple placeholder in the same card frame
        const kick=new Date(p.date+'T12:00:00').toLocaleDateString([], {weekday:'short',month:'numeric',day:'numeric'});
        body+=`<article class="game s-pre star-stub">
          <div class="g-top"><span class="status">${esc(kick)}</span><span class="g-tr"><span class="m-tag">${HLG[lg]||lg.toUpperCase()}</span></span></div>
          <div class="teams">
            <div class="trow"><span class="logo-ph"></span><div class="tname"><b>${esc(p.away)}</b></div><div class="score"></div></div>
            <div class="trow"><span class="logo-ph"></span><div class="tname"><b>${esc(p.home)}</b></div><div class="score"></div></div>
          </div>
          <div class="model"><div class="m-head"><span class="m-tag">Model</span>${p.best?`<span class="star">\u2605 Value pick${p.value?': '+esc(p.value.side):''}</span>`:''}${p.bestOld?'<span class="bp-tag">✓ Best pick</span>':''}</div>
            <div class="mgrid">
              <span class="mk">Pick</span><span class="mval"><b>${esc(p.pick)}</b> ${p.win}%${p.conf?` <span class="muted">· ${esc(p.conf)} confidence</span>`:''}</span><span></span>
              ${p.line?`<span class="mk">Line</span><span class="mval">${esc(p.line)}</span><span></span>`:''}
              ${p.vegas!=null?`<span class="mk">Vegas</span><span class="mval">${p.vegas}% on pick</span><span></span>`:''}
            </div>
            ${p.why?`<details class="why-d" style="margin-top:4px"><summary>Model's reasoning</summary><p class="why">${esc(p.why)}</p></details>`:''}
          </div>
          <div class="meta"><span>Live score loads once ESPN posts the game</span></div>
        </article>`;
      }
    }
    body+=`</div>`;
  }
  S.league=savedLg;

  const intro=S.stBusy?'<div class="stars-intro"><div class="sub muted">Loading live scores…</div></div>':'';
  el.innerHTML=recapHTML()+tiles+intro+(rows.length?body:`<div class="empty">No ${BM?'✓ best picks':'★ value picks'} in the next 3 days yet. They appear as soon as a model run publishes them.</div>`);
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
function pgaRows(ev){
  const c=(ev.competitions||[])[0]||{}; const per=+((c.status||{}).period)||1;
  const rows=(c.competitors||[]).map(x=>{
    const ls=x.linescores||[]; const cur=ls.find(l=>+l.period===per)||{}; const holes=cur.linescores||[];
    const today=holes.length?toPar(holes[holes.length-1].scoreType&&holes[holes.length-1].scoreType.displayValue):toPar(cur.displayValue);
    return {id:x.id,name:(x.athlete||{}).displayName||'',short:(x.athlete||{}).shortName||'',flag:((x.athlete||{}).flag||{}).href||'',
      tot:toPar(x.score),order:+x.order||999,rounds:[1,2,3,4].map(r=>{ const l=ls.find(z=>+z.period===r); return l&&l.value!=null?Math.round(l.value):null; }),
      today, thru:holes.length>=18?'F':holes.length?String(holes.length):'', holes, per};
  });
  rows.sort((a,b)=>(a.tot??999)-(b.tot??999)||a.order-b.order);
  rows.forEach((r,i)=>{ const tie=rows.filter(z=>z.tot===r.tot).length>1; const first=rows.findIndex(z=>z.tot===r.tot); r.pos=r.tot==null?'—':(tie?'T':'')+(first+1); });
  return {rows,per,status:c.status||{}};
}
function pgaCard(r,i){
  const open=S.pgOpen===r.id; const O=S.pgOdds&&S.pgOdds._ok&&S.pgOdds.players[r.id];
  const pc=v=>v==null?'—':v>=99.5?'>99%':v<0.5&&v>0?'<1%':Math.round(v)+'%';
  let card='';
  if(open&&r.holes.length){ let prev=0;
    card=`<div class="pg-card"><div class="pg-hd">Round ${r.per} · hole by hole</div><div class="pg-holes">${r.holes.map((h,k)=>{ const cum=toPar(h.scoreType&&h.scoreType.displayValue); const d=cum==null?null:cum-prev; if(cum!=null) prev=cum;
      return `<span class="pg-h ${d==null?'':d<=-2?'eag':d===-1?'bir':d===1?'bog':d>=2?'dbl':''}"><i>${k+1}</i>${esc(h.displayValue||'')}</span>`; }).join('')}</div>
      <p class="sub muted" style="margin:6px 0 0">Circle = birdie or better · square = bogey or worse</p></div>`; }
  else if(open) card=`<div class="pg-card muted">No holes played yet this round.</div>`;
  return `<button class="pg-row${i===0?' lead':''}${open?' open':''}" type="button" data-pg="${esc(r.id)}"><span class="pg-pos">${esc(r.pos)}</span>
    <span class="pg-nm">${r.flag?`<img src="${esc(r.flag)}" alt="" loading="lazy">`:''}<b>${esc(S.pgOdds&&S.pgOdds._ok&&innerWidth<520&&r.short?r.short:r.name)}</b></span>
    <span class="pg-tot ${r.tot<0?'under':r.tot>0?'over':''}">${parTxt(r.tot)}</span>
    <span class="pg-td">${r.thru?`${parTxt(r.today)}<small>${r.thru==='F'?'F':'thru '+r.thru}</small>`:'<small>—</small>'}</span>
    ${S.pgOdds&&S.pgOdds._ok?`<span class="pg-od">${O?`<b>${pc(O.win)}</b><small>${pc(O.top10)} top 10</small>`:'<small>—</small>'}</span>`:''}
    <span class="pg-rd">${r.rounds.map(v=>`<i>${v??''}</i>`).join('')}</span></button>${card}`;
}
function renderPGA(){
  if(NX) return renderPGA2();
  const el=$('hist'); const D=S.pga;
  if(!D){ el.innerHTML=`<div class="empty" style="margin-top:14px">${S.pgErr?esc(S.pgErr):'Loading the PGA Tour leaderboard…'}</div>`; return; }
  const ev=(D.events||[])[0];
  if(!ev){ const cal=((D.leagues||[])[0]||{}).calendar||[]; const nx=cal.find(c=>new Date(c.endDate)>new Date());
    el.innerHTML=`<div class="empty" style="margin-top:14px">No PGA Tour event this week.${nx?` Next: <b>${esc(nx.label)}</b>, ${new Date(nx.startDate).toLocaleDateString([], {month:'short',day:'numeric'})}.`:''}</div>`; return; }
  const {rows,status}=pgaRows(ev); const t=status.type||{}; const live=t.state==='in';
  const OD=S.pgOdds; if(OD) OD._ok=String(OD.event_id)===String(ev.id);
  const favs=OD&&OD._ok?Object.entries(OD.players).sort((a,b)=>b[1].win-a[1].win).slice(0,5):[];
  const oddsBox=favs.length?`<div class="pg-fav"><div class="pg-hd">Model odds to win${OD.live?' · live':' · before round 1'}</div><div class="pg-favs">${favs.map(([id,v])=>`<span><b>${esc(v.name.split(' ').slice(-1)[0])}</b> ${v.win>=1?Math.round(v.win):'<1'}%</span>`).join('')}</div>
    <p class="sub muted" style="margin:6px 0 0">10,000+ simulations of the rest of the tournament from each player's strokes-vs-field rating${OD.updated?` · run ${new Date(OD.updated).toLocaleTimeString([], {hour:'numeric',minute:'2-digit'})}`:''}.</p></div>`:'';
  const tv=((ev.competitions||[])[0]||{}).broadcasts||[]; const nets=[...new Set(tv.flatMap(b=>b.names||[]))].join(', ');
  const d1=new Date(ev.date), d2=new Date(ev.endDate||ev.date);
  el.innerHTML=`<div class="day-head"><span class="day-name">${esc(ev.name)}</span><span class="day-meta">${d1.toLocaleDateString([], {month:'short',day:'numeric'})}–${d2.toLocaleDateString([], {month:'short',day:'numeric'})}</span></div>
  <p class="sub" style="margin:-4px 2px 10px">${live?'<span class="pg-live">Live</span> ':''}${esc(t.detail||t.description||'')}${nets?` · ${esc(nets)}`:''} · ${rows.length} players${S.pgErr?` · <span class="muted">${esc(S.pgErr)}</span>`:''}</p>
  ${oddsBox}<div class="pg-board${OD&&OD._ok?' odds':''}"><div class="pg-row pg-head"><span class="pg-pos">Pos</span><span class="pg-nm">Player</span><span class="pg-tot">Total</span><span class="pg-td">Today</span>${OD&&OD._ok?'<span class="pg-od">Win</span>':''}<span class="pg-rd"><i>R1</i><i>R2</i><i>R3</i><i>R4</i></span></div>
  ${rows.map(pgaCard).join('')}</div>
  <p class="sub muted" style="margin:10px 2px 24px">Tap a player for the hole-by-hole card. Scores update every 45 seconds; model odds every 2 hours during play. Backtest on 93 events (2025–26): calibrated for top-10 and win odds, but not yet compared with sportsbook odds — informational, not betting advice.</p>`;
}
document.addEventListener('toggle',e=>{ const d=e.target; if(d&&d.dataset&&d.dataset.sx){ S.sxOpen=S.sxOpen||{}; S.sxOpen[d.dataset.sx]=d.open; } },true);
document.addEventListener('click',e=>{ const b=e.target.closest('[data-pg]'); if(!b) return; S.pgOpen=S.pgOpen===b.dataset.pg?null:b.dataset.pg; renderPGA(); });
/* Dec 13 2026 (Kyle: "do this"): PGA tab, new design.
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
    el.innerHTML=`<section class="nx-card pg2-none"><h2>No PGA Tour event this week</h2>${nx.length?`<div class="pg2-cal">${nx.map(c=>`<div><b>${esc(c.label)}</b><span>${new Date(c.startDate).toLocaleDateString([], {month:'short',day:'numeric'})} – ${new Date(c.endDate).toLocaleDateString([], {month:'short',day:'numeric'})}</span></div>`).join('')}</div>`:''}</section>`; return; }
  const D=pg2Prep(ev), t=D.status.type||{}, live=D.state==='in', fin=D.state==='post';
  const OD=S.pgOdds&&String(S.pgOdds.event_id)===String(ev.id)?S.pgOdds:null;
  pg2FeedUpd(D);
  // projected cut (rounds 1–2)
  const cutN=(OD&&OD.cut)||65; let cutAt=-1;
  if(D.per<=2&&!fin){ const L=D.rows.filter(r=>r.tot!=null); if(L.length>cutN){ const cs=L[cutN-1].tot; cutAt=D.rows.findIndex(r=>r.tot!=null&&r.tot>cs)-1; D.rows.forEach(r=>{ if(r.tot!=null&&Math.abs(r.tot-cs)<=1) r.bub=true; }); D.cutScore=cs; } }
  const lead=D.rows[0], ties=D.rows.filter(r=>r.tot===lead.tot&&!r.mc).length;
  const tv=[...new Set(((D.c.broadcasts)||[]).flatMap(b=>b.names||[]))].join(', ');
  const d1=new Date(ev.date), d2=new Date(ev.endDate||ev.date);
  const hd=`<section class="pg2-hd"><div class="pg2-ht"><span class="pg2-tag">${esc(fin?'Final':PG_RD[D.per]||('Round '+D.per))}</span>${live?'<span class="pg2-lv">Live</span>':''}<h2>${esc(ev.name)}</h2><p>${d1.toLocaleDateString([], {month:'short',day:'numeric'})} – ${d2.toLocaleDateString([], {month:'short',day:'numeric'})}${tv?` · ${esc(tv)}`:''} · ${D.rows.length} players${S.pgErr?` · <span class="muted">${esc(S.pgErr)}</span>`:''}</p></div>
    ${lead?`<div class="pg2-lc"><span class="k">${fin?'Winner':ties>1?`Leaders (${ties} tied)`:'Leader'}</span><div class="pg2-ln">${lead.flag?`<img src="${esc(lead.flag)}" alt="" loading="lazy">`:''}<b>${esc(lead.name)}</b></div><div class="pg2-ls"><b class="mono ${lead.tot<0?'under':''}">${parTxt(lead.tot)}</b><span>${lead.thru?`Today ${parTxt(lead.today)} · ${lead.thru>=18?'finished':(18-lead.thru)+' to play'}`:fin?'':'not started'}</span></div></div>`:''}</section>`;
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
const ufNum=(v,d=1,suf='')=>v==null||v===''||isNaN(v)?'—':(+v).toFixed(d)+suf;
function loadUfcStats(){ const c=S.ufStats||(S.ufStats={d:null,at:0}); if(Date.now()-c.at>6e5){ c.at=Date.now();
  getJSON('data/ufcstats.json?t='+Math.floor(Date.now()/6e5)).then(j=>{ if(j&&j.fighters){ c.d=j.fighters; if(S.league==='ufc') renderUFC(); } }).catch(()=>{}); } return c.d; }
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
  const U=loadUfcStats(), ua=U&&U[a.id], ub=U&&U[b.id];   // Dec 14 2026: UFCStats.com career numbers, the defensive side ESPN doesn't give
  if(ua||ub){ const u=(x,k)=>x&&x[k]!=null?+x[k]:null;
    rows.push(R('Strikes absorbed / min',u(ua,'sapm'),u(ub,'sapm'),f2(u(ua,'sapm'),2),f2(u(ub,'sapm'),2),{lower:true}),
      R('Strike differential',u(ua,'diff'),u(ub,'diff'),u(ua,'diff')==null?null:(u(ua,'diff')>0?'+':'')+u(ua,'diff').toFixed(2),u(ub,'diff')==null?null:(u(ub,'diff')>0?'+':'')+u(ub,'diff').toFixed(2)),
      R('Striking defense',u(ua,'sdef'),u(ub,'sdef'),f2(u(ua,'sdef'),0,'%'),f2(u(ub,'sdef'),0,'%')),
      R('Takedown defense',u(ua,'tddef'),u(ub,'tddef'),f2(u(ua,'tddef'),0,'%'),f2(u(ub,'tddef'),0,'%'))); }
  const l3=x=>(x.last3&&x.last3.length)?x.last3.map(r=>`<span class="l3 ${/^w/i.test(r)?'W':/^l/i.test(r)?'L':''}">${esc(r)}</span>`).join(''):'—';
  const txt=(lab,x,y)=>(x||y)?`<span class="ut-a">${x||'—'}</span><span class="ut-l">${lab}</span><span class="ut-b">${y||'—'}</span>`:'';
  return `<div class="detail"><div><h4>Tale of the tape</h4>${vsHTML(g,rows)}
    <div class="ut-txt">${txt('Last 3',l3(a),l3(b))}${txt('Stance',esc(a.stance||''),esc(b.stance||''))}${txt('Camp',esc(a.camp||''),esc(b.camp||''))}</div>
    <p class="vs-note">ESPN career stats, pulled toward the UFC average for fighters with few UFC fights${ua||ub?'; absorbed, differential and defense rows are raw career numbers from <a href="https://www.ufcstats.com" target="_blank" rel="noopener">UFCStats.com</a>':''}. — = no UFC stats yet.</p></div></div>`;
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
    const head=`<div class="m-head"><span class="m-tag">Model</span>${P.best?(P.v>=2?'<span class="star" title="Line + model blend 4+ pts above the no-vig line (testing rule)">★ Value pick</span>':'<span class="star">★ Best pick</span>'):''}${f.value?'<span class="mres win" title="Model price is 8–20 pts above the no-vig line">Value</span>':''}${disagree?'<span class="dis">Model disagrees</span>':''}${res?`<span class="m-sw"><span class="mres ${res}">Model ${res==='win'?'W':res==='loss'?'L':'push'}</span></span>`:''}</div>`;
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
  const fl=['all','live','best'].includes(S.ufFilter)?S.ufFilter:'all'; const chips=[['all','All'],['live','Live'],['best','★ Value picks']].map(([k,v])=>`<button class="fchip" type="button" data-uf="${k}" aria-pressed="${k===fl}">${v}</button>`).join('');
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
   Kyle approved the "blend" mockup: sidebar menu, league tabs across the top, Home = featured game + game tables,
   record & system tucked in the menu. Also: live mode, line-move badges, My teams pinned, search across both sites,
   light mode, Multiview "Add games". Classic design is untouched when the flag is off. ===== */
const NX_LG=['nfl','cfb','nba','cbb','nhl','epl','mls','mlb'];
const NXI={
  arena:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="2.5" y="6" width="19" height="12" rx="1.5"/><path d="M6 6v12M18 6v12M12 6v12"/></svg>',
  home:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M3 11l9-7 9 7v9H3z"/></svg>',
  mv:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="4" width="8" height="7" rx="1.5"/><rect x="13" y="4" width="8" height="7" rx="1.5"/><rect x="3" y="13" width="8" height="7" rx="1.5"/><rect x="13" y="13" width="8" height="7" rx="1.5"/></svg>',
  trophy:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M7 6H4v1a3 3 0 0 0 3 3M17 6h3v1a3 3 0 0 1-3 3M12 14v4M8 20h8"/></svg>',
  games:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/></svg>',
  fan:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.6 6.6 19.5l1.2-6L3.3 9.3l6.1-.7z"/></svg>',
  streak:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M5 19V9M10 19V5M15 19v-7M20 19V8"/></svg>',
  menu:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>',
  chev:'<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>',
  go:'<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>'
};
/* Dec 15 2026 (Kyle): ESPN writes the yard line with a short code that can differ from the team abbreviation
   ("BUF 41" for BUFF, "UNT 30" for UNT). Match it to the closer of the two teams, not exact text only. */
function fbOwnSide(tok,own,opp){ const t=String(tok||'').toUpperCase(), a=String(own&&own.abbr||'').toUpperCase(), b=String(opp&&opp.abbr||'').toUpperCase();
  if(t===a) return true; if(t===b) return false; const cp=(x,y)=>{ let i=0; while(i<x.length&&i<y.length&&x[i]===y[i]) i++; return i; }; return cp(t,a)>=cp(t,b); }
function nxTheme(){ try{ return localStorage.getItem('mgc_theme')||'dark'; }catch(e){ return 'dark'; } }
function nxLastLg(){ const l=store.get('nxlast'); return LEAGUES[l]&&inSeason(l)?l:(NX_LG.find(inSeason)||'nfl'); }
/* menu */
function nxMenuHTML(){
  const it=(l,ic,label,sub,extra)=>`<button class="tab" role="tab" type="button" data-l="${l}" aria-selected="${S.league===l}">${ic}<span class="ml">${label}</span>${extra||''}${sub?`<span class="ms">${sub}</span>`:''}</button>`;
  const tag=t=>`<span class="nx-tag">${t}</span>`, ic=k=>`<span class="nx-ic">${NXI[k]}</span>`, blank='<span class="nx-ic"></span>';
  const mvN=S.mv?S.mv.length:0, th=nxTheme(), arN=AR_LG.reduce((n,l)=>n+((S.home&&S.home.ev&&S.home.ev[l])||[]).filter(g=>g.state==='in').length,0);
  const lg=NX_LG.map(k=>it(k,tag(HLG[k]||k.toUpperCase()),esc(LEAGUES[k].label),inSeason(k)?'':'Off-season',heatIcon(k))).join('');
  const sbh=document.documentElement.classList.contains('sbh');
  return `<button type="button" class="nx-sbh" data-sbh="1" aria-label="${sbh?'Pin the menu open':'Hide the menu'}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${sbh?'M6 5 L13 12 L6 19 M13 5 L20 12 L13 19':'M18 5 L11 12 L18 19 M11 5 L4 12 L11 19'}" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>${sbh?'Pin menu':'Hide menu'}<kbd>[</kbd></button>`
    +(NOODDS?'':`<div class="nx-sw"><span class="on">Game Center</span><a href="${SB_URL}">Streak Board</a></div>`)
    +it('home',ic('home'),'Home','')
    +it('mv',ic('mv'),'Multiview','',mvN?`<span class="nx-n">${mvN}</span>`:'')
    +it('arena',ic('arena'),'Arena','',arN?`<span class="nx-n lv" title="${arN} live">${arN}</span>`:'')
    +it('fan',ic('fan'),'Fantasy','')
    +`<div class="mgrp">Sports</div>`+lg+it('ufc',tag('UFC'),'UFC','')+it('pga',tag('PGA'),'PGA Tour','')
    +`<div class="mgrp">Tools</div>`
    +(NOODDS?it('match',blank,'Matchup','')+it('odds',blank,'Season odds','')+it('bracket',blank,'Brackets','')+it('status',blank,'System status','',`<span class="nx-dot ${S.stWorst==='bad'?'bad':S.stWorst==='warn'?'warn':''}" title="System status"></span>`)
    :it('stars',blank,'Today’s best','')+it('lines',blank,'Line check','')+it('gsim',blank,'Game sim','')+it('match',blank,'Matchup','')
    +it('props',blank,'Player props','')+it('parlay',blank,'Parlay builder','',S.pb&&S.pb.legs.length?`<span class="nx-n">${S.pb.legs.length}</span>`:'')
    +it('odds',blank,'Season odds','')+it('bracket',blank,'Brackets','')
    +`<details class="nx-rs"${S.nxRs||['hist','bets','status'].includes(S.league)?' open':''}><summary>Record &amp; system<span class="nx-dot ${S.stWorst==='bad'?'bad':S.stWorst==='warn'?'warn':''}" title="System status"></span><span class="nx-chev">${NXI.chev}</span></summary>`
    +it('hist',blank,'Track record','')+it('bets',blank,'My bets','')+it('status',blank,'System status','')+`</details>`)
    +`<button type="button" class="nx-tg" data-ledtk="1" aria-pressed="${!!S.ledTk}"><span>Scoreboard ticker</span><span class="ms">${S.ledTk?'On':'Off'}</span></button>`
    +`<button type="button" class="nx-tg" data-noodds="1" aria-pressed="${!NOODDS}"><span>Betting odds &amp; picks</span><span class="ms">${NOODDS?'Off':'On'}</span></button>`
    +`<div class="nx-foot"><div class="nx-seg" role="group" aria-label="Theme">${[['dark','Dark'],['light','Light'],['auto','Auto']].map(([v,l])=>`<button type="button" data-nxtheme="${v}" aria-pressed="${th===v}">${l}</button>`).join('')}</div><a class="nx-link" href="classic.html">Old design (saved copy)</a></div>`;
}
document.addEventListener('toggle',e=>{ if(e.target&&e.target.classList&&e.target.classList.contains('nx-rs')) S.nxRs=e.target.open; },true);
document.addEventListener('click',e=>{
  const t=e.target.closest('[data-nxtheme],[data-nxoff],[data-nxon],[data-nxpick],[data-nxmenu]'); if(!t) return;
  if(t.dataset.nxtheme){ const v=t.dataset.nxtheme; try{ localStorage.setItem('mgc_theme',v); }catch(_){} document.documentElement.setAttribute('data-theme',v); render(); return; }
  if(t.dataset.nxoff||t.dataset.nxon){ store.set('nx',t.dataset.nxon?'1':'0'); location.replace(location.pathname+'?new='+(t.dataset.nxon?'1':'0')); return; }
  if(t.dataset.nxpick){ S.nxPick=!S.nxPick; renderMV(); return; }
  if(t.dataset.nxmenu){ setMenu($('tabs').hidden); return; }
});
/* league tabs across the header + phone tab bar */
function nxChrome(){
  if(LEAGUES[S.league]) store.set('nxlast',S.league);
  let strip=$('nxlg'); if(!strip){ const mrow=document.querySelector('.bar .mrow'); if(!mrow) return; strip=document.createElement('nav'); strip.id='nxlg'; strip.className='nxlg'; strip.setAttribute('aria-label','Sports'); mrow.before(strip); }
  const lv=lg=>(S.home&&S.home.ev&&(S.home.ev[lg]||[]).some(g=>g.state==='in'))||(S.league===lg&&S.events.some(g=>g.state==='in'));
  const b=(l,txt)=>`<button type="button" data-l="${l}" aria-current="${S.league===l}">${txt}${LEAGUES[l]&&lv(l)?'<span class="lv" title="Live now"></span>':''}</button>`;
  const h=b('home','Home')+NX_LG.filter(inSeason).map(k=>b(k,esc(LEAGUES[k].label))).join('')+b('ufc','UFC')+b('pga','PGA');
  if(strip.__h!==h){ strip.innerHTML=h; strip.__h=h; }
  let bb=$('nxbb'); if(!bb){ bb=document.createElement('nav'); bb.id='nxbb'; bb.className='nxbb'; bb.setAttribute('aria-label','Main'); document.body.appendChild(bb); }
  const last=nxLastLg(), mvN=S.mv?S.mv.length:0, arN=AR_LG.reduce((n,l)=>n+((S.home&&S.home.ev&&S.home.ev[l])||[]).filter(g=>g.state==='in').length,0);   // Dec 13: Arena in the phone bar
  const bh=`<button type="button" data-l="home" aria-current="${S.league==='home'}">${NXI.home}Home</button>`
    +`<button type="button" data-nxsport="1" aria-haspopup="dialog" aria-current="${!!LEAGUES[S.league]||S.league==='ufc'||S.league==='pga'}">${NXI.trophy}Sports</button>`   /* Dec 15 2026 (Kyle): always "Sports" with a trophy */
    +`<button type="button" data-l="mv" aria-current="${S.league==='mv'}">${NXI.mv}Multiview${mvN?`<span class="nx-n">${mvN}</span>`:''}</button>`
    +`<button type="button" data-l="arena" aria-current="${S.league==='arena'}">${NXI.arena}Arena${arN?`<span class="nx-n lv">${arN}</span>`:''}</button>`
    +(NOODDS?`<button type="button" data-l="fan" aria-current="${S.league==='fan'}">${NXI.fan}Fantasy</button>`:`<a href="${SB_URL}">${NXI.streak}Streaks</a>`)
    +`<button type="button" data-nxmenu="1" aria-current="false">${NXI.menu}Menu</button>`;
  if(bb.__h!==bh){ bb.innerHTML=bh; bb.__h=bh; }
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
/* Dec 13 2026: moneyline beside the cover % (Kyle approved the mockup). The model's OWN win % (pm) for the team it
   favors, next to Vegas's no-vig % (vegas). Since Dec 12 the site's "win %" follows Vegas (model_eval), so the model's
   number is shown as a projection, not an edge. Colors: <50, 50-55, 55-60, 60-70, 70-80, 80+. */
const nxWk=w=>w<50?0:w<55?1:w<60?2:w<70?3:w<80?4:5;
const NX_FILL=['#F87171','#FB923C','#FBBF24','#A3E635','#4ADE80','#22C55E'];
const nxHeatW=w=>`<span class="nx-heat h${nxWk(w)}" title="Model's chance to win (moneyline)">${Math.round(w)}%</span>`;
function nxML(g,p){
  if(!p||!p.pick) return null; const sd=sideOf(p.pick,g); if(!sd) return null;
  const n=v=>v!=null&&v!==''&&!isNaN(+v)?+v:null, m=n(p.pm)!=null?n(p.pm):n(p.win); if(m==null) return null;
  const v=n(p.vegas), t=g[sd], o=sd==='home'?g.away:g.home;
  return {sd,ab:t.abbr||t.short||'',o:o.abbr||o.short||'',m,v,d:v==null?null:Math.round(m-v)};
}
function nxMLBox(g,p,lg){
  const L=nxML(g,p); if(!L) return '';
  const row=(t,m,v)=>`<div class="ml-r"><b class="mono">${esc(t)}</b><span class="ml-bar"><i style="width:${Math.max(0,Math.min(100,m))}%;background:${NX_FILL[nxWk(m)]}"></i>${v!=null?`<u style="left:${Math.max(0,Math.min(100,v))}%"></u>`:''}</span><b class="mono">${Math.round(m)}%</b>${v!=null?`<em class="mono">V ${Math.round(v)}</em>`:''}</div>`;
  const sum=L.v==null?`Model gives ${L.ab} ${Math.round(L.m)}% to win. No Vegas moneyline yet.`
    :L.d>=1?`Model gives ${L.ab} ${Math.round(L.m)}%, ${L.d} points higher than Vegas (${Math.round(L.v)}%).`
    :L.d<=-1?`Model gives ${L.ab} ${Math.round(L.m)}%, ${-L.d} points lower than Vegas (${Math.round(L.v)}%).`
    :`Model and Vegas agree: ${L.ab} ${Math.round(L.m)}%.`;
  const e=S.evalJson&&S.evalJson.leagues&&S.evalJson.leagues[lg];
  const rec=e&&e.n>=10&&e.acc_model!=null?`Last ${e.n} ${esc(LEAGUES[lg]?LEAGUES[lg].label:lg.toUpperCase())} games: the model picked ${e.acc_model}% of winners, Vegas ${e.acc_market}%. ${e.logloss_model<=e.logloss_market?'The model’s % was the more accurate of the two.':'Vegas’s % was the more accurate of the two. No proven moneyline edge yet.'}`:'';
  return `<div class="nr-ml"><div class="ml-h"><span>Moneyline · win %</span><em>bar = model${L.v!=null?' · line = Vegas':''}</em></div>${row(L.ab,L.m,L.v)}${row(L.o,100-L.m,L.v==null?null:100-L.v)}<p>${esc(sum)}</p>${rec?`<p class="mu">${rec}</p>`:''}</div>`;
}
const nxFav=(lg,g)=>isFav(lg,g.home)||isFav(lg,g.away);
/* Home */
function nxScope(){
  const now=Date.now(), today=ymd(new Date());
  return homeGames().filter(x=>{ const L=LEAGUES[x.lg]; if(!L) return false; if(L.nav==='day') return ymd(x.g.date)===today;
    return x.g.state==='in'||(x.g.state==='pre'&&x.g.date-now<5*864e5)||(x.g.state==='post'&&ymd(x.g.date)===today); });
}
function nxFeatured(xs){
  const live=xs.filter(x=>x.g.state==='in'), gap=x=>{ const a=parseFloat(x.g.away.score), h=parseFloat(x.g.home.score); return isNaN(a)||isNaN(h)?99:Math.abs(a-h)/(x.lg==='nba'||x.lg==='cbb'?3:1); };
  if(live.length) return {x:live.sort((a,b)=>(nxFav(b.lg,b.g)-nxFav(a.lg,a.g))||gap(a)-gap(b))[0],why:'Live · closest game'};
  const up=xs.filter(x=>x.g.state==='pre').sort((a,b)=>a.g.date-b.g.date);
  const fav=up.find(x=>nxFav(x.lg,x.g)); if(fav) return {x:fav,why:'My team · up next'};
  const star=up.find(x=>x.p&&x.p.best); if(star) return {x:star,why:'★ Value pick · up next'};
  const strong=up.filter(x=>x.p&&x.p.conf==='Strong'&&x.g.date-up[0].g.date<6*36e5).sort((a,b)=>Math.abs(parseFloat((b.p.line||'').split(' ').pop())||0)-Math.abs(parseFloat((a.p.line||'').split(' ').pop())||0))[0];
  if(strong) return {x:strong,why:'Strongest pick · up next'};
  return up.length?{x:up[0],why:'Up next'}:null;
}
const nxTime=d=>d.toLocaleTimeString([], {hour:'numeric',minute:'2-digit'});
const nxDay=d=>ymd(d)===ymd(new Date())?'':d.toLocaleDateString([], {weekday:'short'})+' ';
function nxStatus(g,lg){ return g.state==='in'?`<span class="nx-live">${esc(liveClock(g))}</span>`:g.state==='post'?esc(g.detail||'Final'):esc(nxDay(g.date)+nxTime(g.date)); }
function nxSbRows(lg,g){ const d=S.sbTop&&S.sbTop.data; return (d&&d.games&&d.games[lg+'|'+g.id])||[]; }
function nxFeatHTML(f){
  if(!f) return `<div class="nx-feat"><div class="nx-k">Today</div><p class="mu" style="margin:10px 0 0;color:var(--muted)">${S.home.t?'No games left today.':'Loading today’s games…'}</p></div>`;
  const {x,why}=f, g=x.g, p=x.p, lg=x.lg, o=g.odds||{}, on=mvHas(lg,g.id), pre=g.state==='pre';
  const as=parseFloat(g.away.score), hs=parseFloat(g.home.score);
  const tm=(t,side,val)=>`<div class="nx-tm ${side==='home'?'h':''}${!pre&&!isNaN(as)&&!isNaN(hs)&&((side==='home'?hs<as:as<hs))?' lose':''}">${t.logo?`<img src="${esc(t.logo)}" alt="">`:''}<div style="min-width:0"><div class="ab">${esc(t.abbr||'')}${t.rank&&t.rank<=25?' · #'+t.rank:''}</div><div class="nm">${esc(t.short||t.name||'')}</div><div class="sc">${val}</div></div></div>`;
  const pa=pre&&p&&p.proj?p.proj[0]:g.away.score, ph=pre&&p&&p.proj?p.proj[1]:g.home.score;
  const line=o.details&&o.details!=='EVEN'?o.details:(p&&p.line)||'—';
  return `<section class="nx-feat" aria-label="Featured game"><div class="nx-fh"><span class="nx-k">${esc(HLG[lg]||'')} · ${esc(why)}</span>${g.state==='in'?`<span class="nx-live">${esc(liveClock(g))}</span>`:`<span class="nx-pill">${esc(pre?nxDay(g.date)+nxTime(g.date):g.detail||'Final')}</span>`}</div>
  <div class="nx-teams">${tm(g.away,'away',pa!=null&&pa!==''?esc(pa):'')}<span class="nx-at">${pre?'proj':'at'}</span>${tm(g.home,'home',ph!=null&&ph!==''?esc(ph):'')}</div>
  <div class="nx-stats"><div><span class="nx-k">Line</span><b>${esc(line)}</b></div><div><span class="nx-k">Spread pick</span><b style="color:var(--nx-sky)">${p&&p.spreadPick?esc(nxAbbrPick(p.spreadPick,g)):'—'}</b>${p&&p.cover?`<small>${nxHeat(p.cover)} to cover</small>`:''}</div><div><span class="nx-k">Total${p&&p.total?' '+esc(p.total):''}</span><b>${p&&p.lean?esc(p.lean):(o.overUnder?'O/U '+o.overUnder:'—')}</b>${p&&p.fTotal?`<small>model ${esc(p.fTotal)}</small>`:''}</div></div>
  <div class="nx-acts"><button class="nx-btn pri" type="button" data-hgo="${lg}|${g.id}|${ymd(g.date)}">Game details</button><button class="nx-btn" type="button" data-mv="${lg}|${g.id}|${ymd(g.date)}" aria-pressed="${on}">${on?'✓ In Multiview':'+ Multiview'}</button>${nxMove(lg,g,p)}</div></section>`;
}
function nxSideHTML(f){ if(NOODDS) return '';
  const rows=f?nxSbRows(f.x.lg,f.x.g):[]; const am=v=>v==null?'':(v>0?'+':'')+Math.round(v);
  if(!rows.length) return '';
  return `<section class="nx-side" aria-label="Streak props in this game"><div class="nx-fh"><h3 style="margin:0;font:700 15px/1.2 var(--f-display)">Streak props in this game</h3><a href="${SB_URL}?game=${encodeURIComponent(f.x.lg+'|'+f.x.g.id)}#board" style="font:600 12.5px/1 var(--f-body);color:var(--nx-sky)">All ↗</a></div>`
    +rows.slice(0,4).map(r=>`<div class="nx-pr"><div class="r1"><b>${esc(r.name)}</b><span class="m" style="font-family:var(--f-mono)">${r.side==='over'?'O':'U'} ${r.line}</span></div><div class="r2"><span>${esc(r.mk)} · ${r.streak} straight · L10 ${Math.round(r.r10*100)}%</span><span style="font-family:var(--f-mono)">${r.price!=null?am(r.price):r.fair!=null?'fair '+am(r.fair):''}</span></div></div>`).join('')+`</section>`;
}
function nxRow(x){
  const g=x.g, p=x.p, lg=x.lg, o=g.odds||{}, on=mvHas(lg,g.id), pre=g.state==='pre';
  const as=parseFloat(g.away.score), hs=parseFloat(g.home.score), sc=!pre&&!isNaN(as)&&!isNaN(hs);
  const tr=(t,me,op)=>`<span class="tr">${t.logo?`<img src="${esc(t.logo)}" alt="" loading="lazy">`:''}${t.rank&&t.rank<=25?`<span class="rk">${t.rank}</span>`:''}<span class="${sc?(me>op?'w':me<op?'l':''):''}">${esc(t.short||t.name||t.abbr||'')}</span>${isFav(lg,t)?'<span class="fv" title="My team">★</span>':''}${sc?`<span class="m" style="margin-left:auto;padding-left:10px">${esc(t.score)}</span>`:''}</span>`;
  const r=g.state==='post'&&p?grade(g,p):{};
  const line=o.details&&o.details!=='EVEN'?o.details:(p&&p.line)||'';
  const proj=pre&&p&&p.proj?`<div class="mu m">proj ${p.proj[0]}–${p.proj[1]}</div>`:'';
  return `<tr class="${g.state==='in'?'lv':''}"><td><div class="nx-mt">${tr(g.away,as,hs)}${tr(g.home,hs,as)}</div></td>
  <td>${nxStatus(g,lg)}${proj}</td>
  <td class="c-line m">${esc(line)}</td>
  <td>${p&&p.spreadPick?`<span class="nx-sp m">${esc(p.spreadPick)}</span>${p.cover?` ${nxHeat(p.cover)}`:''}${r.ats==='win'||r.ats==='loss'?`<span class="nx-res ${r.ats}">${r.ats==='win'?'✓':'✗'}</span>`:''}<br>${nxMove(lg,g,p)}`:'<span class="mu">No pick</span>'}</td>
  <td class="c-tot m">${p&&p.lean&&p.total?`${esc(p.lean[0])} ${esc(p.total)} <span class="mu">· ${esc(p.fTotal)}</span>`:(o.overUnder?esc(o.overUnder):'')}</td>
  <td class="c-conf">${p&&p.conf?`<span class="nx-pill ${esc(p.conf)}">${esc(p.conf)}</span>`:''}</td>
  <td class="r" style="white-space:nowrap"><button class="nx-mvb" type="button" data-mv="${lg}|${g.id}|${ymd(g.date)}" aria-pressed="${on}" aria-label="${on?'Remove from':'Add to'} Multiview">${on?'✓':'+'}<span class="t"> Multiview</span></button><button class="nx-db" type="button" data-hgo="${lg}|${g.id}|${ymd(g.date)}" aria-label="Game details">${NXI.go}</button></td></tr>`;
}
function nxTable(xs){
  return `<div class="nx-tw"><table class="nx-t"><thead><tr><th scope="col" style="width:30%">Matchup</th><th scope="col" style="width:14%">Time</th><th scope="col" class="c-line" style="width:11%">Line</th><th scope="col" style="width:18%">Spread pick</th><th scope="col" class="c-tot" style="width:12%">Total</th><th scope="col" class="c-conf" style="width:8%">Model</th><th scope="col" class="r" style="width:7%"><span style="position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)">Actions</span></th></tr></thead><tbody>${xs.map(nxRow).join('')}</tbody></table></div>`;
}
function nxMoveVal(lg,g,p){
  if(!p||g.state!=='pre'||!S.lines) return null;
  const r=S.lines[lg+'|'+g.id]; if(!r||!r.s) return null;
  const v=r.s.map(x=>x[1]).filter(x=>x!=null); if(v.length<2) return null;
  const a=v[0], b=v[v.length-1]; if(Math.sign(a)!==Math.sign(b)&&Math.abs(a-b)>6) return null;
  const sp=String(p.spreadPick||'').replace(/\s*[+\-−]?\d+(\.\d+)?\s*$/,'').trim(); const sd=sp?sideOf(sp,g):null; if(!sd) return null;
  return {d:Math.abs(b-a),to:(sd==='home')===(b-a<0)};
}
const nxMatch=g=>`${esc(g.away.short||g.away.abbr||'')} at ${esc(g.home.short||g.home.abbr||'')}`;
const nxWhen=g=>g.state==='in'?`<span class="nx-live">${esc(liveClock(g))}</span>`:g.state==='post'?esc(g.detail||'Final'):esc(nxDay(g.date)+nxTime(g.date));
function nxSec(title,sub,body,more){ return body?`<section class="nx-card"><div class="nx-sh"><h2>${title}</h2>${sub?`<span class="s">${sub}</span>`:''}${more||''}</div>${body}</section>`:''; }
/* Dec 13 2026: Home "Today" grid (Kyle approved the mockup). Summary chips, sport tabs, ★ your games (My teams +
   Multiview) first, then tiles by kickoff window colored red -> green by the model's cover %. Tiles show the pick
   before kickoff, score + covering while live, score + ✓/✗ at the final. Tap = open that game's row on its sport page. */
const NX_RAMP=['#9F1239','#B4441A','#A16207','#65770F','#2F7D32','#22C55E'];
const nxHk=c=>{ c=parseFloat(c); return isNaN(c)?-1:c<50?0:c<52.4?1:c<55?2:c<60?3:c<65?4:5; };
S.nxTodayLg=S.nxTodayLg||'all'; S.nxTodayMore=S.nxTodayMore||{}; S.nxTdMode=S.nxTdMode||store.get('nxtdm')||'cover';   // Dec 13: Cover % / Win % switch
function nxTodayGames(){
  const today=ymd(new Date());
  return homeGames().filter(x=>LEAGUES[x.lg]&&(ymd(x.g.date)===today||x.g.state==='in'));
}
function nxTile(x){
  const {lg,g,p}=x, W=S.nxTdMode==='win', ml=W?nxML(g,p):null, k=W?(ml?nxWk(ml.m):-1):(p&&p.cover?nxHk(p.cover):-1), pre=g.state==='pre', live=g.state==='in';
  const as=parseFloat(g.away.score), hs=parseFloat(g.home.score), sc=!pre&&!isNaN(as)&&!isNaN(hs), r=p&&sc?grade(g,p):{};
  const bg=k<0?'var(--panel2)':NX_RAMP[k], fg=k===5?'#0A0F1C':k<0?'var(--ink)':'#FFFFFF';
  const A=esc(g.away.abbr||g.away.short||''), H=esc(g.home.abbr||g.home.short||'');
  const pk=NOODDS?'':p&&p.spreadPick?esc(nxAbbrPick(p.spreadPick,g)):p&&p.pick?esc(p.pick):'No pick yet';
  const badge=live?esc(liveClock(g)):g.state==='post'?'Final':esc(nxTime(g.date).replace(/\s?[AP]M$/i,''));
  const res=live?(r.ats==='win'?'✓':r.ats==='loss'?'✗':r.ats==='push'?'=':''):(r.ats==='win'?'✓':r.ats==='loss'?'✗':r.ats==='push'?'push':'');
  if(W){ const mk=ml?esc(ml.ab):(p&&p.pick?esc(p.pick):'No pick yet'), su=r.su==='win'?'✓':r.su==='loss'?'✗':r.su==='push'?'=':'';
    const wb=sc?`<span class="tl-s"><span>${A}</span><b>${esc(g.away.score)}</b></span><span class="tl-s"><span>${H}</span><b>${esc(g.home.score)}</b></span><span class="tl-p">ML ${mk} ${su}</span>`
      :`<span class="tl-m">${A} @ ${H}</span><span class="tl-k">${mk}</span>${ml?`<span class="tl-w"><span class="tl-c">${Math.round(ml.m)}%</span>${ml.v!=null?`<span class="tl-v${ml.d>=5?' hi':''}">V ${Math.round(ml.v)}</span>`:''}</span>`:''}`;
    return `<button type="button" class="nx-tl s-${g.state}" data-nxtile="${lg}|${g.id}|${ymd(g.date)}" style="background:${bg};color:${fg}" aria-label="${A} at ${H}${ml?`, model gives ${esc(ml.ab)} ${Math.round(ml.m)} percent to win${ml.v!=null?', Vegas '+Math.round(ml.v):''}`:''}"><span class="tl-h"><span class="tl-lg">${esc(HLG[lg]||String(lg).toUpperCase())}</span><span class="tl-b">${badge}</span></span>${wb}</button>`; }
  const body=sc?`<span class="tl-s"><span>${A}</span><b>${esc(g.away.score)}</b></span><span class="tl-s"><span>${H}</span><b>${esc(g.home.score)}</b></span><span class="tl-p">${pk} ${res}</span>`
    :`<span class="tl-m">${A} @ ${H}</span><span class="tl-k">${pk}</span>${p&&p.cover?`<span class="tl-c">${Math.round(p.cover)}%</span>`:''}`;
  return `<button type="button" class="nx-tl s-${g.state}" data-nxtile="${lg}|${g.id}|${ymd(g.date)}" style="background:${bg};color:${fg}" aria-label="${A} at ${H}${p&&p.spreadPick?', pick '+esc(p.spreadPick)+(p.cover?' '+Math.round(p.cover)+' percent':''):''}"><span class="tl-h"><span class="tl-lg">${esc(HLG[lg]||String(lg).toUpperCase())}</span><span class="tl-b">${badge}</span></span>${body}</button>`;
}
function nxTodayHTML(){
  const all=nxTodayGames(); if(!S.home.t) return `<section class="nx-today"><div class="nx-sh"><h2>Today</h2></div><div class="nx-empty">Loading today’s games…</div></section>`;
  if(!all.length) return `<section class="nx-today"><div class="nx-sh"><h2>Today</h2></div><div class="nx-empty">No games today in the sports that are in season.</div></section>`;
  const lgs=NX_LG.filter(l=>all.some(x=>x.lg===l)); if(S.nxTodayLg!=='all'&&!lgs.includes(S.nxTodayLg)) S.nxTodayLg='all';
  const xs=S.nxTodayLg==='all'?all:all.filter(x=>x.lg===S.nxTodayLg);
  const W=!NOODDS&&S.nxTdMode==='win', mlOf=x=>{ const m=nxML(x.g,x.p); return m?m.m:0; };
  const live=xs.filter(x=>x.g.state==='in').length, nxt=xs.filter(x=>x.g.state==='pre').sort((a,b)=>a.g.date-b.g.date)[0], hot=xs.filter(x=>x.g.state!=='post'&&(W?mlOf(x)>=70:x.p&&x.p.cover>=60)).length;
  const chips=`<div class="td-chips"><div><b>${xs.length}</b><span>game${xs.length===1?'':'s'}</span></div><div class="${live?'lv':''}"><b>${live}</b><span>live</span></div><div><b>${nxt?esc(nxTime(nxt.g.date).replace(/\s?[AP]M$/i,'')):'—'}</b><span>next kickoff</span></div>${NOODDS?'':`<div><b class="hot">${hot}</b><span>${W?'win 70%+':'picks 60%+'}</span></div>`}</div>`;
  const tabs=`<div class="td-tabs" role="tablist">${['all',...lgs].map(l=>{ const n=l==='all'?all.length:all.filter(x=>x.lg===l).length, nop=!NOODDS&&l!=='all'&&!all.some(x=>x.lg===l&&x.p); return `<button type="button" role="tab" data-nxtd="${l}" aria-selected="${S.nxTodayLg===l}">${l==='all'?'All':esc(LEAGUES[l].label)} <span>${nop?'picks later':n}</span></button>`; }).join('')}</div>`;
  const mode=`<div class="td-mode" role="group" aria-label="Color tiles by"><span>Color by</span><div><button type="button" data-nxtdm="cover" aria-pressed="${!W}">Cover %</button><button type="button" data-nxtdm="win" aria-pressed="${W}">Win %</button></div></div>`;
  const legend=`<div class="td-leg"><span>${W?'Win %':'Cover %'}</span><i>${NX_RAMP.map(c=>`<b style="background:${c}"></b>`).join('')}</i><span>&lt;50 → ${W?'80+':'65+'}</span></div>`;
  const byC=NOODDS?(a,b)=>(a.g.state==='post')-(b.g.state==='post')||a.g.date-b.g.date:W?(a,b)=>mlOf(b)-mlOf(a)||a.g.date-b.g.date:(a,b)=>(b.p&&b.p.cover||0)-(a.p&&a.p.cover||0)||a.g.date-b.g.date;
  const mine=xs.filter(x=>nxFav(x.lg,x.g)), rest=xs.filter(x=>!mine.includes(x));   // Multiview games have their own section at the top of Home
  const win=x=>{ const h=x.g.date.getHours(); return h<12?0:h<15?1:h<18?2:3; }, WN=['Before noon','Noon to 3 PM','3 to 6 PM','Night'];
  const grp=(id,label,z,cls)=>{ if(!z.length) return ''; const lv=z.filter(x=>x.g.state==='in').length, more=S.nxTodayMore[id], cap=12, show=more?z:z.slice(0,cap);
    return `<div class="td-g"><div class="td-gh"><b class="${cls||''}${lv?' lv':''}">${label}${lv?` · ${lv} live`:''}</b><span>${z.length} game${z.length===1?'':'s'}</span></div><div class="td-grid">${show.map(nxTile).join('')}</div>${z.length>cap?`<button type="button" class="td-more" data-nxtdmore="${id}">${more?'Show fewer':`Show all ${z.length}`}</button>`:''}</div>`; };
  let h=grp('mine','★ Your games',mine.sort(byC),'mine');
  for(let w=0;w<4;w++) h+=grp('w'+w+S.nxTodayLg,WN[w],rest.filter(x=>win(x)===w).sort(byC));
  const arLive=AR_LG.reduce((n,l)=>n+((S.home.ev||{})[l]||[]).filter(g=>g.state==='in').length,0);
  return `<section class="nx-today" aria-label="Today"><div class="nx-sh"><h2>Today</h2>${arLive?`<button type="button" class="ar-pill" data-l="arena">▶ Arena · ${arLive} live</button>`:''}<span class="s">${esc(new Date().toLocaleDateString([], {weekday:'long',month:'short',day:'numeric'}))}</span></div>${chips}${tabs}${NOODDS?'':mode+legend}${h}<p class="nx-mu" style="font-size:11.5px">${NOODDS?'':W?'Win %: the model’s own chance for the team it favors. V = Vegas’s no-vig %, yellow when the model is 5+ points higher. Not a proven edge.':'Colors show the model’s own cover %, not a proven edge.'} Tap a game to open it.</p></section>`;
}
document.addEventListener('click',e=>{
  const t=e.target.closest('[data-nxtd],[data-nxtdmore],[data-nxtile],[data-nxtdm]'); if(!t) return;
  if(t.dataset.nxtdm){ S.nxTdMode=t.dataset.nxtdm; store.set('nxtdm',S.nxTdMode); renderHome(); return; }
  if(t.dataset.nxtd){ S.nxTodayLg=t.dataset.nxtd; renderHome(); return; }
  if(t.dataset.nxtdmore){ const k=t.dataset.nxtdmore; S.nxTodayMore[k]=!S.nxTodayMore[k]; renderHome(); return; }
  const [lg,id,d]=t.dataset.nxtile.split('|');
  S.league=lg; store.set('league',lg); S.token++; clearTimeout(S.timer); S.events=[]; S.week=null; S.wkDay=null; S.seasontype=null; S.weekNum=null;
  S.date=LEAGUES[lg].nav==='day'?d:null; S.open=new Set(); S.nxQ=new Set([id]); S.pendingScroll=id; render(); openView();
});

/* Dec 15 2026: the Arena's code lives in arena.js and loads the first time the Arena opens (it was ~14% of the
   page and only matters on that one page). State, the sport list and colors stay here because Home and Multiview use
   them too. Everything the Arena needs from the Game Center is handed over in window.__GC. */
S.ar=S.ar||{sum:{},sel:store.get('arsel')||'',f:store.get('arf')||'all',t:0,open:{},bAt:{}};
const AR_LG=['nfl','cfb','nba','cbb','nhl','epl','mls','mlb'];
const AR_KIND={nfl:'fb',cfb:'fb',nba:'bb',cbb:'bb',nhl:'hk',epl:'sc',mls:'sc',mlb:'bs'};
const arCol=c=>c&&/^[0-9a-f]{6}$/i.test(c)?'#'+c:'var(--panel2)';
let AR_JS=null;
document.addEventListener('click',e=>{ const t=e.target.closest('[data-noodds]'); if(!t) return;
  try{ localStorage.setItem('mgc_noodds',NOODDS?'0':'1'); }catch(_){}
  const h=!NOODDS&&ODDS_PAGES.includes(S.league)?'#/home':location.hash; location.replace(location.pathname+'?v='+Date.now()+h); });
/* Dec 16 2026: Fantasy tab (NFL, NBA, MLB). Loads fantasy.js the first time it opens, like the Arena. */
let FAN_JS=null;
function fanLoad(){
  if(window.__GC_FAN) return Promise.resolve();
  if(!FAN_JS) FAN_JS=new Promise((res,rej)=>{
    window.__GC=Object.assign(window.__GC||{},{S,store,ymd,inSeason,LEAGUES,getJSON,API,WEBAPI,esc,nxDay,nxTime,liveClock,HLG,navSync,$,setMenu,render,openView,BUILD,NOODDS,PROXY});
    const s=document.createElement('script'); s.src='fantasy.js?v='+encodeURIComponent(BUILD);
    s.onload=()=>window.__GC_FAN?res():rej(new Error('fantasy.js loaded without the Fantasy tab'));
    s.onerror=()=>rej(new Error('fantasy.js could not load')); document.head.appendChild(s);
  }).catch(e=>{ FAN_JS=null; throw e; });
  return FAN_JS;
}
function renderFan(){
  if(S.league==='fan') navSync();
  if(window.__GC_FAN) return window.__GC_FAN.renderFan();
  const el=$('hist'); if(el&&!el.querySelector('.fan-wrap')) el.innerHTML='<div class="fan-wrap"><div class="nx-sh"><h2>Fantasy</h2></div><div class="nx-empty">Loading Fantasy…</div></div>';
  fanLoad().then(()=>{ if(S.league==='fan') window.__GC_FAN.renderFan(); }).catch(()=>{ if(S.league==='fan'&&el) el.innerHTML='<div class="fan-wrap"><div class="nx-sh"><h2>Fantasy</h2></div><div class="nx-empty">Fantasy couldn’t load. Check the signal and tap ↻.</div></div>'; });
}
function loadFan(force){ return fanLoad().then(()=>window.__GC_FAN.loadFan(force)).catch(()=>{}); }
function arenaLoad(){
  if(window.__GC_AR) return Promise.resolve();
  if(!AR_JS) AR_JS=new Promise((res,rej)=>{
    window.__GC={S,store,ymd,inSeason,LEAGUES,getJSON,API,norm,esc,nxDay,nxTime,teamIs,nrm,findPick,nxML,sideOf,nxHeat,nxAbbrPick,nxHeatW,liveClock,HLG,ledCol,navSync,$,setMenu,render,openView,AR_LG,AR_KIND,arCol,BUILD};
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
  const v=t.dataset.arena; S.ar.sel=v; store.set('arsel',v); S.ar.more=false; S.ar.rzOn=null; S.ar.sf='both'; S.ar.sp=0;
  const lg=v.split('|')[0]; if(S.ar.f!=='all'&&S.ar.f!==lg){ S.ar.f=lg; store.set('arf',lg); }
  setMenu(false); S.league='arena'; store.set('league','arena'); S.token++; clearTimeout(S.timer); S.events=[]; S.open.clear(); render(); openView(); window.scrollTo(0,0);
});
/* Dec 13 2026: "My Multiview" leads Home (replaces the closest/featured game). Each game: sport + status, teams with
   score (or projection), the model's spread pick with its cover-% color and ✓/✗ (covering now while live). */
function nxMyMV(){
  const mv=S.mv||[];
  const items=mv.map(x=>{ const g=(S.home.ev[x.lg]||[]).find(e=>e.id===x.id)||S.mvEv[x.lg+'|'+x.id]; return g?{lg:x.lg,g,p:findPick(g,x.lg)}:null; });
  const key=mv.map(x=>x.lg+x.id).join(',');
  if(items.some(i=>!i)&&S.nxMvTried!==key){ S.nxMvTried=key; loadMV(true).then(()=>{ if(S.league==='home') renderHome(); }); }
  const hd=`<div class="nx-sh"><h2>My Multiview</h2><span class="s">${mv.length?`${mv.length} game${mv.length===1?'':'s'}`:''}</span><button class="go" type="button" data-l="mv">Open →</button></div>`;
  if(!mv.length) return `<section class="nx-mymv">${hd}<div class="nx-empty">No games picked yet. Add the games you want to follow and they’ll sit here at the top.<div style="margin-top:10px"><button class="nx-btn pri" type="button" data-nxaddmv="1">+ Add games</button></div></div></section>`;
  const ord=x=>x?(x.g.state==='in'?0:x.g.state==='pre'?1:2):3;
  /* Dec 13 2026 (Kyle): Home's Multiview uses the same live rows as the Multiview tab */
  const rows=items.map((x,i)=>x?{x:{lg:x.lg,id:x.g.id},g:x.g}:{x:mv[i],g:null}).sort((a,b)=>ord(a.g?a:null)-ord(b.g?b:null)||((a.g&&b.g)?a.g.date-b.g.date:0)).map(r=>mvRow2(r.x,{g:r.g,home:true})).join('');
  return `<section class="nx-mymv" aria-label="My Multiview">${hd}<div class="mvl mvl-home">${rows}</div></section>`;
}
document.addEventListener('click',e=>{ const h=e.target.closest('[data-mvhopen]'); if(!h||e.target.closest('.mvx')) return; const k=h.dataset.mvhopen; if(S.mvOpen.has(k)) S.mvOpen.delete(k); else S.mvOpen.add(k); if(S.league==='home') renderHome(); });
document.addEventListener('keydown',e=>{ const h=e.target.closest&&e.target.closest('[data-mvhopen]'); if(h&&(e.key==='Enter'||e.key===' ')){ e.preventDefault(); h.click(); } });
document.addEventListener('click',e=>{ if(!e.target.closest('[data-nxaddmv]')) return; S.nxPick=true; S.league='mv'; store.set('league','mv'); render(); openView(); });
/* Home: highlights only. Every game lives on its sport's page. */
function nxHomeTop(){
  if(!S.nxSbReq){ S.nxSbReq=true; loadStreakTop().then(()=>{ if(S.league==='home'&&S.sbTop.data) renderHome(); }); }
  const xs=nxScope(), f=nxFeatured(xs);
  const live=xs.filter(x=>x.g.state==='in').sort((a,b)=>a.g.date-b.g.date);
  const mine=xs.filter(x=>nxFav(x.lg,x.g)).sort((a,b)=>(a.g.state==='post')-(b.g.state==='post')||a.g.date-b.g.date);
  let h=nxMyMV()+nxTodayHTML();   // Dec 13 2026: My Multiview on top, the featured/closest game is gone
  let cols='';
  /* My teams now lead the Today grid (★ Your games) */
  const plays=NOODDS?[]:todaysPlays(xs).sort((a,b)=>a.t-b.t);
  if(NOODDS) cols+=nxSec('Fantasy','your players, matchups & streaks',`<p class="nx-mu">Start/sit, waiver risers, streaks and injury news for NFL, NBA and MLB.</p><button class="nx-btn pri" type="button" data-l="fan">Open Fantasy →</button>`);
  else cols+=nxSec('Today’s plays','rules that have beaten the line',plays.length?`<div class="hm-list">${plays.slice(0,5).map(x=>x.h).join('')}</div>`:`<p class="nx-mu">${S.home.t?'No plays today. Most days the model has no edge, and that’s the honest answer.':'Loading…'}</p>`,`<button class="go" type="button" data-l="stars">All →</button>`);
  const mv=xs.map(x=>({x,m:nxMoveVal(x.lg,x.g,x.p)})).filter(o=>o.m&&o.m.to&&o.m.d>=1.5).sort((a,b)=>(b.x.lg==='cbb')-(a.x.lg==='cbb')||b.m.d-a.m.d).slice(0,4);
  if(mv.length) cols+=nxSec('Line moving toward the model','spread since it opened',`<div class="nx-ls">${mv.map(({x:{lg,g,p},m})=>`<button class="nx-li" type="button" data-hgo="${lg}|${g.id}|${ymd(g.date)}"><span class="nx-tag">${esc(HLG[lg])}</span><span class="m"><b>${esc(p.spreadPick)}</b><span>${nxMatch(g)} · ${nxWhen(g)}</span></span><span class="r">${nxMove(lg,g,p)}</span></button>`).join('')}</div>`);
  const d=S.sbTop&&S.sbTop.data, am=v=>v==null?'':(v>0?'+':'')+Math.round(v);
  const props=d&&!NOODDS?Object.values(d.games).flat().sort((a,b)=>b.streak-a.streak||b.r10-a.r10).slice(0,4):[];
  if(props.length) cols+=nxSec('Longest prop streaks','from the Streak Board',`<div class="nx-ls">${props.map(r=>`<a class="nx-li" href="${SB_URL}?q=${encodeURIComponent(r.name)}#board"><span class="nx-tag">${esc(r.team)}</span><span class="m"><b>${esc(r.name)}</b><span>${r.side==='over'?'Over':'Under'} ${r.line} ${esc(r.mk)}</span></span><span class="r"><b class="mono">${r.streak}</b><span>straight</span></span></a>`).join('')}</div>`,`<a class="go" href="${SB_URL}">Board ↗</a>`);
  if(!NOODDS&&S.watch&&S.watch.length) cols+=nxSec('⭐ Saved props','live, graded at the final',watchRowsHTML());
  h+=`<div class="nx-cols">${cols}</div>`;
  if(!S.home.t) h+=`<div class="nx-empty">Loading today’s games…</div>`;
  return h+`<p class="nx-mu" style="text-align:center;font-size:12px">${NOODDS?'Scores, stats and news from ESPN. Betting odds and picks are off (Menu → Betting odds &amp; picks).':'Statistical model output, not betting advice. Scores and news from ESPN.'}</p>`;
}
function renderHome(){
  if(!NX) return renderHomeClassic($('hist'));
  const el=$('hist'); if(!el) return;
  renderTicker();
  let top=$('nxh'); if(!top||!el.contains(top)){ el.innerHTML='<div class="nxh" id="nxh"></div>'; top=$('nxh'); }
  const h=nxHomeTop(); if(top.__h!==h){ top.innerHTML=h; top.__h=h; }
}
/* Dec 13 2026: game cards, option A ("scoreboard rows"). Quick glance row -> tap for a quick panel (line, total,
   model, weather, reason, + Multiview) -> "Full details" opens the full card with its tabs (Model, Game, Players, Injuries...). */
S.nxQ=new Set();
function nxWx(g){
  const L=LEAGUES[S.league]; if(L&&L.wx===false) return {t:'Indoors',s:'No weather effect'};
  if(g.indoor) return {t:'Indoors',s:(g.venue&&g.venue.fullName?g.venue.fullName+' · ':'')+'no weather effect'};
  const w=S.wx[g.id]; const where=g.venue&&g.venue.fullName?g.venue.fullName:'';
  if(!w&&g.state!=='post'&&!(S.nxWxReq=S.nxWxReq||new Set()).has(g.id)){ S.nxWxReq.add(g.id); setTimeout(()=>loadWx(g).then(ch=>{ if(!ch) (S.nxWxNo=S.nxWxNo||new Set()).add(g.id); repaint(g.id); }).catch(()=>{ (S.nxWxNo=S.nxWxNo||new Set()).add(g.id); repaint(g.id); }),0); }
  if(!w) return {t:g.state==='post'?'—':S.nxWxNo&&S.nxWxNo.has(g.id)?'Forecast unavailable':'Loading forecast…',s:where};
  const p=findPick(g);
  return {t:`${w.temp}°F · ${w.sky||''}`,s:`Rain ${w.rain}% · wind ${w.wind} mph${w.gust>w.wind+5?`, gusts ${w.gust}`:''}${g.state==='in'?' · now':' · kickoff forecast'}${where?' · '+where:''}`,adj:p&&p._wx?`Wind takes ${Math.abs(p._wx.adj)} pts off the model total (${p._wx.raw} → ${p.fTotal})`:''};
}
function nxRowCard(g){
  const p=findPick(g), lg=S.league, q=S.nxQ.has(g.id), o=g.odds||{};
  const pre=g.state==='pre', as=parseFloat(g.away.score), hs=parseFloat(g.home.score), sc=!pre&&!isNaN(as)&&!isNaN(hs);
  const r=p&&!pre?grade(g,p):{};
  const st=g.state==='in'?`<span class="nr-st lv">${esc(liveClock(g))}</span><span class="nr-sub">live</span>`:g.state==='post'?`<span class="nr-st">${esc(g.detail||'Final')}</span><span class="nr-sub">${esc(nxTime(g.date))}</span>`:`<span class="nr-st">${esc(fmtKick(g.date).replace(/^[A-Za-z]{3}, \d+\/\d+, /,''))}</span><span class="nr-sub">${p&&p.proj?'proj':''}</span>`;
  const val=(t,side)=>{ if(sc) return esc(t.score); if(pre&&p&&p.proj) return `<span class="pj">${esc(side==='away'?p.proj[0]:p.proj[1])}</span>`; return ''; };
  const tr=(t,side,me,op)=>`<span class="nr-t${sc&&me<op?' lo':''}"><span class="ab">${t.logo?`<img src="${esc(t.logo)}" alt="" loading="lazy">`:esc(t.abbr||'')}</span><span class="nm">${t.rank&&t.rank<=25?`<span class="rk">${t.rank}</span>`:''}${esc(t.short||t.name||t.abbr||'')}${isFav(lg,t)?' <span class="fv">★</span>':''}</span><span class="sc mono">${val(t,side)}</span></span>`;
  let pk='', ps='', two='';
  const ml=nxML(g,p), mlSt=()=>!ml?'':pre?nxHeatW(ml.m)+(ml.v!=null?`<em class="${ml.d>=5?'hi':''}">V${Math.round(ml.v)}</em>`:''):g.state==='in'?`<span>${r.su==='win'?'ahead':r.su==='loss'?'behind':'tied'}</span>`:(r.su==='win'?'<span class="good">✓</span>':r.su==='loss'?'<span class="bad">✗</span>':'');
  if(p&&p.spreadPick){ pk=esc(nxAbbrPick(p.spreadPick,g)); const mv=nxMoveVal(lg,g,p);
    if(g.state==='post') { pk+=r.ats==='win'?' ✓':r.ats==='loss'?' ✗':''; ps=r.ats==='win'?'covered':r.ats==='loss'?'missed':r.ats==='push'?'push':''; }
    else if(g.state==='in') ps=r.ats==='win'?'covering':r.ats==='loss'?'not covering':'even';
    else ps=(p.cover?nxHeat(p.cover):'')+(mv&&mv.to&&mv.d>=1?(ml?`<em>↗${mv.d.toFixed(1).replace(/\.0$/,'')}</em>`:` · ↗ ${mv.d.toFixed(1).replace(/\.0$/,'')}`):'');
    if(ml) two=`<span class="nr-ln"><i>ML</i><b class="mono">${esc(ml.ab)}</b>${mlSt()}</span>`; }
  else if(p&&p.pick){ pk=esc(ml?ml.ab:p.pick); ps=ml?mlSt():(p.win?`${Math.round(p.win)}% to win`:''); if(ml) two='ml1'; }
  else { pk='—'; ps='no pick'; }
  const pc=g.state==='post'?(r.ats==='win'?'win':r.ats==='loss'?'loss':''):'';
  let quick='';
  if(q){ const w=nxWx(g), on=mvHas(lg,g.id), line=o.details&&o.details!=='EVEN'?o.details:(p&&p.line)||'—';
    const tot=p&&p.total?`${esc(p.lean||'')} ${esc(p.total)}`+(g.state==='post'&&r.tot?(r.tot==='win'?' ✓':r.tot==='loss'?' ✗':''):''):(o.overUnder?'O/U '+esc(o.overUnder):'—');
    const why=p&&p.why?String(p.why).split(/(?<=\.)\s+/).slice(0,2).join(' '):'';
    quick=`<div class="nr-q"><div class="nr-chips"><div><span>Line</span><b>${esc(line)}</b></div><div><span>Total${p&&p.fTotal?' · model '+esc(p.fTotal):''}</span><b>${tot}</b></div><div><span>Model${p?ssBadge(lg,true):''}</span><b class="cf ${esc(p&&p.conf||'')}">${esc(p&&p.conf||'—')}</b></div></div>
    <div class="nr-wx"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg><div><b>${esc(w.t)}</b><span>${esc(w.s)}</span>${w.adj?`<span>${esc(w.adj)}</span>`:''}</div></div>
    ${nxMLBox(g,p,lg)}${why?`<p class="nr-why">${esc(why)}</p>`:''}${g.state!=='post'?muHTML(g,true):''}${alertsHTML(g)}${p&&p.cover?`<div class="nr-leg" aria-label="Cover % colors"><span class="nx-heat h0">&lt;50</span><span class="nx-heat h1">50–52</span><span class="nx-heat h2">52–55</span><span class="nx-heat h3">55–60</span><span class="nx-heat h4">60–65</span><span class="nx-heat h5">65+</span><em>break-even 52.4%</em></div>`:''}
    ${nxToolsHTML(g,p)}<div class="nr-act"><button class="nx-btn" type="button" data-mv="${lg}|${g.id}|${ymd(g.date)}" aria-pressed="${on}">${on?'✓ In Multiview':'+ Multiview'}</button>${AR_LG.includes(lg)&&g.state!=='pre'?`<button class="nx-btn" type="button" data-arena="${lg}|${g.id}">▶ Arena</button>`:''}<button class="nx-btn pri" type="button" data-more="${g.id}">Full details ›</button></div></div>`; }
  const wE=S.nxView==='match'?wrEdges(lg,g):null;   // Dec 19 2026: Matchup view
  if(wE){ const ln=s=>`<span class="nr-ln">${s}</span>`, hp=/</.test(ps)?ps:ps?`<span>${esc(ps)}</span>`:'';
    const pick=NOODDS?'':!p?`<span class="wc-pk"><span class="wc-no">${pre?'No model pick yet':'No model pick'}</span></span>`:`<span class="wc-pk">${two==='ml1'?ln(`<i>ML</i><b class="mono">${pk}</b>${hp}`):ln(`<b class="mono wc-sp ${pc}">${pk}</b>${hp}`)+(two||'')}</span>`;
    return wrCard(g,{E:wE,q,st,va:val(g.away,'away'),vh:val(g.home,'home'),la:sc&&as<hs,lh:sc&&hs<as,pick,quick}); }
  return `<article class="game nx-row s-${g.state}${q?' nr-open':''}${two?' ml2':''}" data-id="${g.id}"><button class="nr-main" type="button" data-nxq="${g.id}" aria-expanded="${q}"><span class="nr-l">${st}</span><span class="nr-m">${tr(g.away,'away',as,hs)}${tr(g.home,'home',hs,as)}</span>${two&&two!=='ml1'?`<span class="nr-r two"><span class="nr-ln"><b class="mono ${pc}">${pk}</b>${/[<]/.test(ps)?ps:`<span>${esc(ps)}</span>`}</span>${two}</span>`:two==='ml1'?`<span class="nr-r two"><span class="nr-ln"><i>ML</i><b class="mono">${pk}</b>${ps}</span></span>`:`<span class="nr-r"><b class="mono ${pc}">${pk}</b><span>${ps.includes('nx-heat')?ps:esc(ps)}</span></span>`}</button>${quick}</article>`;
}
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
  const L=nxLCInit(g,p), be=lcBreak(L.odds), M=modelMargin(g,p), mk=parseLine(p.line,g);
  const nm=s=>esc(g[s].short||g[s].abbr||''), out=[];
  const row=(lab,x)=>`<div class="nt-r"><span>${lab}</span><b>${lcPct(x)}</b></div>${lcBar(x,be)}`;
  const sp=parseFloat(L.spread);
  if(!isNaN(sp)&&M!=null){ const mT=L.side==='home'?M:-M, kT=mk==null?null:(L.side==='home'?mk:-mk);
    const pm=normCdf((mT+sp)/sd.m), pk=kT==null?null:normCdf((kT+sp)/sd.m);
    out.push(`<div class="nt-blk"><h5>${nm(L.side)} ${sp>0?'+':''}${sp}</h5>${row('Model: covers',pm)}${be!=null?`<div class="nt-v">${lcVerdict(pm,be)}</div>`:''}${pk!=null?row(`At the market line (${esc(p.line)})`,pk):''}</div>`); }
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
  const adj=+S.nxSimAdj[g.id]||0, G={lg,p:{...p,away:g.away.short||p.away,home:g.home.short||p.home}};
  const R=gsRun(G,adj,1); if(!R) return '<p class="nt-n">This pick has no projected score, so it can’t be simulated.</p>';
  const pc=x=>(100*x/R.N).toFixed(1)+'%', q=f=>R.totals[Math.min(R.N-1,Math.floor(f*R.N))], top=[...R.scores.entries()].sort((a,b)=>b[1]-a[1]).slice(0,3);
  const A=esc(g.away.abbr||g.away.short), H=esc(g.home.abbr||g.home.short), unit=lg==='mlb'?'runs':'pts', mlb=lg==='mlb';
  return `<div class="nt-big"><div><span>${A} win</span><b>${pc(R.N-R.hw)}</b></div><div><span>${H} win</span><b>${pc(R.hw)}</b></div></div>
  ${gsHist(R,G)}
  <div class="nt-tbl">${R.mk!=null?`<div><span>${esc(p.line)} covers</span><b>${pc(R.mk<0?R.N-R.cover-R.push:R.cover)}</b></div>`:''}${R.mt!=null?`<div><span>Over ${R.mt}</span><b>${pc(R.over)}</b></div>`:''}<div><span>Overtime${mlb?' (extras)':''}</span><b>${pc(R.ot)}</b></div><div><span>Middle 80% of totals</span><b>${q(0.1)}–${q(0.9)} ${unit}</b></div>${top.map(([k,n])=>{const [a,h]=k.split('-'); return `<div><span>${A} ${a} – ${H} ${h}</span><b>${pc(n)}</b></div>`;}).join('')}</div>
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
S.nxView=store.get('nxview')||'match';
/* Dec 19 2026 (Kyle: "I love the game cards, can you integrate them to the dashboard?"): Matchup view = the War Room card.
   Ratings come from one small file War Room publishes (data/cards.json, 4x a day): each team's power rank, colors, and points
   (goals) better than average in each area. Sports or teams that aren't in it fall back to the List row. Everyone starts on
   this view once; List and Cards are a tap away and remembered as before. */
if(!store.get('nxview_m')){ S.nxView='match'; store.set('nxview','match'); store.set('nxview_m','1'); }
const WR_URL='https://kfarris85.github.io/war-room/';
const WR={data:null,at:0,busy:false};
function wrLoad(){ if(WR.busy||Date.now()-WR.at<6e5) return; WR.busy=true;
  getJSON(WR_URL+'data/cards.json?t='+Math.floor(Date.now()/6e5)).then(d=>{ if(d&&d.lg){ WR.data=d; if(LEAGUES[S.league]) render(); } }).catch(()=>{}).then(()=>{ WR.at=Date.now(); WR.busy=false; }); }
function wrEdges(lg,g){ wrLoad(); const D=WR.data&&WR.data.lg[lg], A=D&&g.away&&D.t[g.away.id], H=D&&g.home&&D.t[g.home.id]; if(!A||!H) return null;
  const u=D.u.map(([ab,label],i)=>A[3][i]==null||H[3][i]==null?null:{ab,label,d:H[3][i]-A[3][i]}).filter(Boolean); if(!u.length) return null;
  return {u,D,A,H,tot:u.reduce((s,x)=>s+x.d,0),max:Math.max(...u.map(x=>Math.abs(x.d)))}; }
const wrHref=(lg,g)=>`${WR_URL}?from=dash#/${lg}/${g.id}`, wrHas=(lg,g)=>!!(WR.data&&WR.data.lg[lg]&&g.away&&g.home&&WR.data.lg[lg].t[g.away.id]&&WR.data.lg[lg].t[g.home.id]);
const wrAmt=(v,D)=>Math.abs(v).toFixed(D.edge==='goals'?2:1);
const wrOrd=n=>n+(n%100>10&&n%100<14?'th':['th','st','nd','rd'][n%10]||'th');
if(S.nxView==='match'&&LEAGUES[S.league]) setTimeout(wrLoad,0);
/* team colors that read on this theme's card and never look alike (same rules as War Room) */
const wrLin=c=>c<=.04045?c/12.92:((c+.055)/1.055)**2.4, wrGam=c=>c<=.0031308?12.92*c:1.055*c**(1/2.4)-.055;
function wrLab(h){ const [r,g,b]=[0,2,4].map(i=>wrLin(parseInt(h.substr(i,2),16)/255)), l=Math.cbrt(.4122214708*r+.5363325363*g+.0514459929*b), m=Math.cbrt(.2119034982*r+.6806995451*g+.1073969566*b), s=Math.cbrt(.0883024619*r+.2817188376*g+.6299787005*b);
  return [.2104542553*l+.793617785*m-.0040720468*s,1.9779984951*l-2.428592205*m+.4505937099*s,.0259040371*l+.7827717662*m-.808675766*s]; }
function wrHex([L,a,b]){ const l=(L+.3963377774*a+.2158037573*b)**3, m=(L-.1055613458*a-.0638541728*b)**3, s=(L-.0894841775*a-1.291485548*b)**3;
  return [4.0767416621*l-3.3077115913*m+.2309699292*s,-1.2684380046*l+2.6097574011*m-.3413193965*s,-.0041960863*l-.7034186147*m+1.707614701*s].map(v=>Math.round(255*Math.min(1,Math.max(0,wrGam(Math.max(0,v))))).toString(16).padStart(2,'0')).join(''); }
const wrCol={};
function wrColors(lg,g,E){ const dk=nxTheme()!=='light', key=[lg,g.id,dk].join('|'); if(wrCol[key]) return wrCol[key];
  const ok=c=>/^[0-9a-f]{6}$/i.test(c||''), dist=(p,q)=>{ const x=wrLab(p), y=wrLab(q); return 100*Math.hypot(x[0]-y[0],x[1]-y[1],x[2]-y[2]); };
  const fit=c=>{ const x=wrLab(c); x[0]=dk?Math.max(x[0],.64):Math.min(x[0],.62); return wrHex(x); };
  const cs=(t,m)=>{ const l=[t.color||m[1],t.alt||m[2]].filter(ok).filter(x=>wrLab(x)[0]<.96); return l.length?l:['7a8798']; };
  let best=null; cs(g.home,E.H).forEach((h,i)=>cs(g.away,E.A).forEach((a,j)=>{ const p=fit(a), q=fit(h), d=dist(p,q), s=Math.min(d,24)-(i*5+j*3); if(!best||s>best.s) best={s,d,a:p,h:q}; }));
  if(best.d<15){ const x=wrLab(best.a); x[0]=dk?.88:.36; x[1]*=.35; x[2]*=.35; best.a=wrHex(x); if(dist(best.a,best.h)<15){ const y=wrLab(best.h); y[0]=dk?.64:.62; best.h=wrHex(y); } }
  return wrCol[key]=`--wa:#${best.a};--wh:#${best.h}`; }
/* the card face: teams on the left, one bar per area on the right (up = away team better, down = home), the gap in words, the model's pick */
function wrCard(g,x){ const lg=S.league, E=x.E, D=E.D, pts=D.edge==='goals'?'goals':'points', ab=t=>esc(t.abbr||t.short||'');
  const row=(t,m,val,lo)=>`<span class="wc-t${lo?' lo':''}"><span class="wc-l">${t.logo?`<img src="${esc(t.logo)}" alt="" loading="lazy">`:esc(t.abbr||'')}</span><span class="wc-n"><b>${t.rank&&t.rank<=25?`<i>${t.rank}</i>`:''}${esc(t.short||t.name||t.abbr||'')}${isFav(lg,t)?'<em>★</em>':''}</b><small>${[esc(t.record||''),m[0]?'power '+wrOrd(m[0]):''].filter(Boolean).join(', ')}</small></span><span class="wc-s mono">${val}</span></span>`;
  const big=[...E.u].sort((a,b)=>Math.abs(b.d)-Math.abs(a.d))[0], bt=big.d>0?g.home:g.away, low=s=>/^\d/.test(s)?s:s.toLowerCase();
  const say=`${Math.abs(E.tot)<D.even?'Dead even on season stats.':`<b>${ab(E.tot>0?g.home:g.away)} by ${wrAmt(E.tot,D)} ${pts}</b> on season stats.`} Biggest gap: ${esc(low(big.label))}, <b>${ab(bt)}\u00a0${wrAmt(big.d,D)}</b>`;
  const bars=E.u.map(u=>{ const p=Math.max(6,100*Math.abs(u.d)/E.max); return `<span><u>${u.d<0?`<s style="height:${p.toFixed(0)}%"></s>`:''}</u><u>${u.d>=0?`<s style="height:${p.toFixed(0)}%"></s>`:''}</u>${esc(u.ab)}</span>`; }).join('');
  return `<article class="game nx-row wc s-${g.state}${x.q?' nr-open':''}" data-id="${g.id}" style="${wrColors(lg,g,E)}"><button class="wc-main" type="button" data-nxq="${g.id}" aria-expanded="${x.q}"><span class="wc-h">${x.st}<span class="wc-tv">${esc(g.tv||'')}</span></span><span class="wc-m">${row(g.away,E.A,x.va,x.la)}${row(g.home,E.H,x.vh,x.lh)}</span><span class="wc-b" aria-hidden="true">${bars}</span><span class="wc-f">${say}</span></button><div class="wc-p">${x.pick}<a class="wc-go" href="${wrHref(lg,g)}" aria-label="Full matchup, ${ab(g.away)} at ${ab(g.home)}"><span>Full&nbsp;</span>Matchup ›</a></div>${x.quick}</article>`; }
card=function(g){ return NX&&S.nxView!=='cards'&&!S.open.has(g.id)?nxRowCard(g):cardClassic(g); };
function nxViewToggle(){
  const row=$('row2'); if(!row) return;
  let v=$('nxview'); if(!v){ v=document.createElement('div'); v.id='nxview'; v.className='nx-seg nx-vw'; v.setAttribute('role','group'); v.setAttribute('aria-label','View'); row.appendChild(v); }
  v.hidden=!(LEAGUES[S.league]&&S.league!=='ufc'&&S.league!=='pga');
  const h=[['match','Matchup'],['list','List'],['cards','Cards']].map(([k,l])=>`<button type="button" data-nxview="${k}" aria-pressed="${S.nxView===k}">${l}</button>`).join('');
  if(v.__h!==h){ v.innerHTML=h; v.__h=h; }
}
document.addEventListener('click',e=>{ const t=e.target.closest('[data-nxview]'); if(!t) return; S.nxView=t.dataset.nxview; store.set('nxview',S.nxView); render(); });
document.addEventListener('click',e=>{
  const t=e.target.closest('[data-nxq]'); if(!t) return;
  const id=t.dataset.nxq; if(S.nxQ.has(id)) S.nxQ.delete(id); else S.nxQ.add(id);
  repaint(id);
  const g=S.events.find(x=>x.id===id);
  if(g&&S.nxQ.has(id)&&!S.wx[id]) loadWx(g).then(ch=>{ if(!ch){ (S.nxWxNo=S.nxWxNo||new Set()).add(id); } repaint(id); }).catch(()=>{ (S.nxWxNo=S.nxWxNo||new Set()).add(id); repaint(id); });
});

/* Dec 13 2026: the sport button in the phone tab bar opens a sport picker (the league tabs across the top are gone) */
function nxSportSheet(open){
  let sh=$('nxsheet');
  if(!open){ if(sh){ sh.classList.remove('on'); setTimeout(()=>{ if(sh&&!sh.classList.contains('on')) sh.hidden=true; },200); } return; }
  if(!sh){ sh=document.createElement('div'); sh.id='nxsheet'; sh.className='nx-sheet'; document.body.appendChild(sh); }
  const td=S.home&&S.home.t?nxTodayGames():null;
  const row=(l,tag,name,sub,lv)=>`<button type="button" class="nx-sp${S.league===l?' on':''}" data-l="${l}"><span class="nx-tag">${tag}</span><span class="m"><b>${esc(name)}</b><span>${lv?`<em class="nx-live">${lv} live</em> · `:''}${esc(sub)}</span></span></button>`;
  const lgs=NX_LG.map(l=>{ const on=inSeason(l), z=td?td.filter(x=>x.lg===l):[], lv=z.filter(x=>x.g.state==='in').length, left=z.filter(x=>x.g.state!=='post').length;
    return row(l,esc(HLG[l]||l.toUpperCase()),LEAGUES[l].label,!on?'Off-season':!td?'':z.length?`${left} of ${z.length} today`:'No games today',lv); }).join('');
  sh.innerHTML=`<div class="nx-sh-bg" data-nxclose="1"></div><div class="nx-sh-pan" role="dialog" aria-modal="true" aria-label="Pick a sport"><div class="nx-sh-hd"><span class="grab" aria-hidden="true"></span><h2>Sports</h2><button type="button" class="nx-sh-x" data-nxclose="1" aria-label="Close">✕</button></div><div class="nx-sh-gr">${lgs}${row('ufc','UFC','UFC','Fight cards')}${row('pga','PGA','PGA Tour','Leaderboard')}</div></div>`;
  sh.hidden=false; requestAnimationFrame(()=>sh.classList.add('on'));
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
  renderMVClassic(); if(!NX) return;
  const el=$('hist'), open=S.nxPick||!S.mv.length;
  el.insertAdjacentHTML('afterbegin',`<div class="nx-mvbar"><button class="nx-btn pri" type="button" data-nxpick="1" aria-expanded="${open}" aria-controls="nxpick">${open?'Done adding':'+ Add games'}</button></div>${open?nxPickerHTML():''}`);
  if(open&&!S.home.t&&!S.nxHomeReq){ S.nxHomeReq=true; loadHome().then(()=>{ S.nxHomeReq=false; if(S.league==='mv') renderMV(); }); }
};
/* search: games in every sport today + Streak Board props, not just this page */
function nxFind(q){
  if(!NX||!q||q.length<3) return '';
  if(!S.sbTop.data) loadStreakTop();
  const games=homeGames().filter(x=>x.lg!==S.league&&matchGame(x.g,q)).slice(0,6);
  const d=S.sbTop.data, props=d?Object.entries(d.games).flatMap(([k,rs])=>rs.map(r=>({k,r}))).filter(({r})=>(r.name+' '+r.team).toLowerCase().includes(q)).slice(0,6):[];
  let h='';
  if(games.length) h+=`<div class="nx-x"><h3>Games in other sports</h3>${games.map(({lg,g})=>`<button class="nx-xr" type="button" data-hgo="${lg}|${g.id}|${ymd(g.date)}"><b>${esc(HLG[lg])}</b> ${esc(g.away.short||g.away.abbr)} at ${esc(g.home.short||g.home.abbr)}<span class="s">${g.state==='in'?'Live':g.state==='post'?'Final':esc(nxDay(g.date)+nxTime(g.date))}</span></button>`).join('')}</div>`;
  if(props.length) h+=`<div class="nx-x"><h3>On the Streak Board</h3>${props.map(({r})=>`<a class="nx-xr" href="${SB_URL}?q=${encodeURIComponent(r.name)}#board"><b>${esc(r.name)}</b> ${r.side==='over'?'O':'U'} ${r.line} ${esc(r.mk)}<span class="s">${r.streak} straight ↗</span></a>`).join('')}</div>`;
  return h;
}

loadData().then(()=>{ render(); openView(); });
render();
})();

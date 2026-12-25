/* Fantasy tab (Dec 16, 2026). Loaded lazily by app.js (fanLoad) like the Arena; helpers come from window.__GC.
   NFL, NBA and MLB: My team, Start/Sit, Waivers, Streaks, News. Data:
     data/fantasy_<lg>.json    per-player game logs in fantasy points, usage, defense vs position (scripts/fantasy_build.py)
     data/fantasy_league.json  connected ESPN / Yahoo leagues (rosters, matchups), when set up
     data/injuries.json        injury status changes
     ESPN scoreboard + summary live, for next opponent and live points.
   Stats only. No odds anywhere on this tab. */
(function(){
'use strict';
const G=window.__GC; const {S,store,esc,getJSON,API,$,LEAGUES,ymd}=G;
const FL=['nfl','nba','mlb'];
const LAB={nfl:'NFL',nba:'NBA',mlb:'MLB'};
const PATH={nfl:'football/nfl',nba:'basketball/nba',mlb:'baseball/mlb'};
const POSN={QB:'QBs',RB:'RBs',WR:'WRs',TE:'TEs',G:'guards',F:'forwards',C:'centers',B:'hitters',SP:'starting pitchers'};
const TABS=[['team','My team'],['ss','Start/Sit'],['wv','Waivers'],['st','Streaks'],['news','News']];
const POS_ORDER={nfl:['QB','RB','WR','TE'],nba:['G','F','C'],mlb:['B','SP']};
// default starting spots: NFL QB, 2 RB, 2 WR, TE, FLEX; NBA 10 with a game today; MLB 9 hitters + any SP
const SLOTS={nfl:{QB:1,RB:2,WR:2,TE:1,FLEX:1}};
const jget=(k,d)=>{ try{ const v=store.get(k); return v?JSON.parse(v):d; }catch(e){ return d; } };
const F=S.fan=S.fan||{lg:store.get('fanlg')||'nfl',tab:store.get('fantab')||'team',my:jget('fanmy',{nfl:[],nba:[],mlb:[]}),d:{},sb:{},box:{},inj:null,news:{},lgd:null,open:null,q:'',pos:'all',sf:'my',t:{},timer:null,mine:jget('fanteam',{}),loc:jget('fanleagues',[]),locD:{},locErr:{},lidDraft:''};
if(!Array.isArray(F.loc)) F.loc=[];
FL.forEach(l=>{ if(!Array.isArray(F.my[l])) F.my[l]=[]; });
if(!FL.includes(F.lg)) F.lg='nfl';
if(!TABS.some(t=>t[0]===F.tab)) F.tab='team';
const saveMy=()=>store.set('fanmy',JSON.stringify(F.my));
const r1=v=>Math.round(v*10)/10;
const fmt=v=>v==null||isNaN(v)?'—':(Math.round(v*10)/10).toFixed(1);
const ord=n=>n+(n%100>=11&&n%100<=13?'th':['th','st','nd','rd'][n%10]||'th');
const hourKey=()=>Math.floor(Date.now()/36e5);

/* ---------------- data ---------------- */
async function jfile(p){ const r=await fetch(p+'?t='+hourKey(),{cache:'no-cache'}); if(!r.ok) throw new Error('HTTP '+r.status); return r.json(); }
function teamAb(lg,tid){ const d=F.d[lg]; return (d&&d.teams&&d.teams[tid])||(F.sb[lg]&&F.sb[lg].ab[tid])||tid||''; }
async function loadData(lg){
  if(!F.d[lg]||Date.now()-(F.t['d'+lg]||0)>30*60000){ try{ F.d[lg]=await jfile(`data/fantasy_${lg}.json`); F.t['d'+lg]=Date.now(); }catch(e){ F.err=`Couldn’t load the ${LAB[lg]} player file.`; } }
}
async function loadInj(){ if(F.inj&&Date.now()-(F.t.inj||0)<10*60000) return; try{ F.inj=await jfile('data/injuries.json'); F.t.inj=Date.now(); }catch(e){} }
async function loadLeague(){ if(F.lgd!==null&&Date.now()-(F.t.lgd||0)<5*60000) return; try{ F.lgd=await jfile('data/fantasy_league.json'); }catch(e){ F.lgd=F.lgd||false; } F.t.lgd=Date.now(); }
// scoreboard: team id -> this week's (NFL) / today's or next day's (NBA, MLB) game
async function loadSB(lg){
  if(F.sb[lg]&&Date.now()-F.sb[lg].t<(F.sb[lg].live?25000:5*60000)) return;
  const urls=lg==='nfl'?[API+PATH.nfl+'/scoreboard']:[0,1].map(k=>{ const d=new Date(); d.setDate(d.getDate()+k); return API+PATH[lg]+'/scoreboard?dates='+ymd(d); });
  const by={}, ab={}; let live=false;
  for(const u of urls){
    let js; try{ js=await getJSON(u,12000); }catch(e){ continue; }
    for(const e of js.events||[]){
      const c=(e.competitions||[])[0]||{}, cs=c.competitors||[]; if(cs.length!==2) continue;
      const st=((e.status||{}).type)||{}, state=st.state||'pre'; if(state==='in') live=true;
      for(const t of cs){
        const o=cs.find(x=>x!==t), tid=String((t.team||{}).id||''); if(!tid) continue;
        ab[tid]=(t.team||{}).abbreviation||ab[tid];
        ab[String((o.team||{}).id||'')]=(o.team||{}).abbreviation||'';
        if(by[tid]) continue;   // today's game (even a final, for its points) wins over tomorrow's
        by[tid]={gid:String(e.id),opp:String((o.team||{}).id||''),home:t.homeAway==='home',date:new Date(e.date),state,clock:st.shortDetail||st.detail||'',me:t.score,them:o.score};
      }
    }
  }
  F.sb[lg]={by,ab,live,t:Date.now()};
}
async function loadNews(lg){ if(F.news[lg]&&Date.now()-F.news[lg].t<10*60000) return; try{ const js=await getJSON(API+PATH[lg]+'/news?limit=25',12000); F.news[lg]={a:(js.articles||[]).filter(a=>a.headline&&a.links&&a.links.web),t:Date.now()}; }catch(e){ F.news[lg]=F.news[lg]||{a:[],t:Date.now()}; } }

/* ---------------- live box scores -> fantasy points (same scoring as fantasy_build.py) ---------------- */
const num=v=>{ const x=parseFloat(String(v==null?'':v).split('/')[0].split('-')[0]); return isNaN(x)?0:x; };
const FP={
  nfl:r=>0.04*r.py+4*r.ptd+0.1*r.ry+6*r.rtd+0.5*r.rec+0.1*r.rcy+6*r.rctd,
  nba:r=>r.pts+1.2*r.reb+1.5*r.ast+3*r.stl+3*r.blk+0.5*r.tpm,
  mlb:r=>(r.r+r.h+3*r.hr+r.rbi+r.bb-r.k)+(r.outs+r.pk-2*r.er-r.ha)
};
function parseBox(lg,js){
  const out={};
  for(const b of ((js.boxscore||{}).players)||[]){
    for(const st of b.statistics||[]){
      const keys=st.keys||[], ix={}; keys.forEach((k,i)=>ix[k]=i); const nm=(st.name||st.type||'').toLowerCase();
      for(const a of st.athletes||[]){
        const id=String(((a.athlete||{}).id)||''), s=a.stats||[]; if(!id||!s.length) continue;
        const g=k=>k in ix?num(s[ix[k]]):0;
        const r=out[id]=out[id]||{py:0,ptd:0,ry:0,rtd:0,rec:0,rcy:0,rctd:0,car:0,tgt:0,cmp:0,pts:0,reb:0,ast:0,tpm:0,stl:0,blk:0,min:0,ab:0,h:0,r:0,rbi:0,hr:0,bb:0,k:0,outs:0,pk:0,er:0,ha:0};
        if(lg==='nfl'){
          if(nm==='passing'){ r.cmp+=g('completions/passingAttempts'); r.py+=g('passingYards'); r.ptd+=g('passingTouchdowns'); }
          else if(nm==='rushing'){ r.car+=g('rushingAttempts'); r.ry+=g('rushingYards'); r.rtd+=g('rushingTouchdowns'); }
          else if(nm==='receiving'){ r.rec+=g('receptions'); r.rcy+=g('receivingYards'); r.rctd+=g('receivingTouchdowns'); r.tgt+=g('receivingTargets'); }
        } else if(lg==='nba'){
          r.min=g('minutes'); r.pts=g('points'); r.reb=g('rebounds'); r.ast=g('assists'); r.tpm=g('threePointFieldGoalsMade-threePointFieldGoalsAttempted'); r.stl=g('steals'); r.blk=g('blocks');
        } else {
          if(nm.startsWith('bat')){ r.ab=g('atBats'); r.h=g('hits'); r.r=g('runs'); r.rbi=g('RBIs'); r.hr=g('homeRuns'); r.bb=g('walks'); r.k=g('strikeouts'); }
          else if(nm.startsWith('pitch')){ const ip=String(s[ix['fullInnings.partInnings']]||'0').split('.'); r.outs=(+ip[0]||0)*3+(+ip[1]||0); r.pk=g('strikeouts'); r.er=g('earnedRuns'); r.ha=g('hits'); }
        }
      }
    }
  }
  for(const id in out) out[id].fp=r1(FP[lg](out[id]));
  return out;
}
async function loadBoxes(lg,ids){
  const sb=F.sb[lg]; if(!sb) return;
  const d=F.d[lg]; const want=new Set();
  for(const id of ids){ const p=d&&d.players[id]; const t=p&&sb.by[p.t]; if(t&&(t.state==='in'||(t.state==='post'&&ymd(t.date)===ymd(new Date())))) want.add(t.gid); }
  await Promise.all([...want].map(async gid=>{
    const b=F.box[gid]; if(b&&(b.done||Date.now()-b.t<25000)) return;
    try{ const js=await getJSON(API+PATH[lg]+'/summary?event='+gid,12000); const st=(((js.header||{}).competitions||[{}])[0].status||{}).type||{};
      F.box[gid]={p:parseBox(lg,js),t:Date.now(),done:st.state==='post'}; }catch(e){}
  }));
}
function liveOf(lg,id){ const d=F.d[lg], p=d&&d.players[id], sb=F.sb[lg], t=p&&sb&&sb.by[p.t]; if(!t) return null; const b=F.box[t.gid]; if(!b) return null; return b.p[id]||{fp:0,zero:true}; }

/* ---------------- model: projection, matchup, injuries ---------------- */
function injOf(lg,p){
  if(!F.inj||!F.inj[lg]||!p) return null; const ab=teamAb(lg,p.t), pl=F.inj[lg].players||{};
  return pl[ab+'|'+p.n]||Object.values(pl).find(x=>x.name===p.n&&(!x.teamId||String(x.teamId)===String(p.t)))||null;
}
const OUT=/^(out|injured reserve|ir|suspended|pup|nfi)/i;
function matchup(lg,p){
  const d=F.d[lg], sb=F.sb[lg], gm=sb&&sb.by[p.t]; if(!gm) return {none:true};
  const dv=d.dvp&&d.dvp[gm.opp]&&d.dvp[gm.opp][p.p], la=d.lg&&d.lg[p.p], n=d.nteams||30;
  if(!dv||!la) return {gm,opp:teamAb(lg,gm.opp)};
  const most=n+1-dv[1], f=dv[0]/la;
  const grade=most<=6?['great','Great matchup']:most<=Math.round(n/3)?['good','Good matchup']:dv[1]<=6?['tough','Tough matchup']:dv[1]<=Math.round(n/3)?['meh','Below-avg matchup']:['avg','Average matchup'];
  return {gm,opp:teamAb(lg,gm.opp),allowed:dv[0],la,most,rank:dv[1],n,f,grade};
}
function proj(lg,p){
  const m=matchup(lg,p), inj=injOf(lg,p);
  if(m.none) return {v:0,m,inj,why:lg==='nfl'?'Bye or no game this week':'No game today or tomorrow'};
  if(inj&&OUT.test(inj.status||'')) return {v:0,m,inj,why:inj.status};
  const base=p.g>=5?0.6*p.l5+0.4*p.avg:p.avg;
  const adj=m.f?Math.max(0.85,Math.min(1.15,1+0.5*(m.f-1))):1;
  return {v:r1(base*adj),base:r1(base),adj,m,inj};
}

/* ---------------- streaks (fantasy thresholds + stat milestones, no lines) ---------------- */
function markets(lg,pos,cols){
  const c=k=>cols.indexOf(k), fp=c('fp');
  const M={
    nfl:[['fp20','20+ fantasy pts',['QB'],r=>r[fp]>=20],['fp15','15+ fantasy pts',['RB','WR'],r=>r[fp]>=15],['fp10','10+ fantasy pts',['TE','RB','WR'],r=>r[fp]>=10],
      ['py250','250+ pass yds',['QB'],r=>r[c('py')]>=250],['ptd2','2+ pass TD',['QB'],r=>r[c('ptd')]>=2],['ry60','60+ rush yds',['RB'],r=>r[c('ry')]>=60],
      ['rcy60','60+ rec yds',['WR','TE'],r=>r[c('rcy')]>=60],['rec5','5+ catches',['WR','TE','RB'],r=>r[c('rec')]>=5],['td','Any TD',['RB','WR','TE'],r=>r[c('rtd')]+r[c('rctd')]>=1]],
    nba:[['fp40','40+ fantasy pts',null,r=>r[fp]>=40],['pts20','20+ points',null,r=>r[c('pts')]>=20],['reb10','10+ rebounds',null,r=>r[c('reb')]>=10],
      ['ast6','6+ assists',null,r=>r[c('ast')]>=6],['tpm3','3+ threes',null,r=>r[c('tpm')]>=3],['stk3','3+ steals + blocks',null,r=>r[c('stl')]+r[c('blk')]>=3]],
    mlb:[['hit','A hit',['B'],r=>r[c('h')]>=1],['rr','Run or RBI',['B'],r=>r[c('r')]+r[c('rbi')]>=1],['fpb10','10+ fantasy pts',['B'],r=>r[fp]>=10],
      ['k6','6+ strikeouts',['SP'],r=>r[c('pk')]>=6],['qs','Quality start',['SP'],r=>r[c('outs')]>=18&&r[c('er')]<=3],['fps15','15+ fantasy pts',['SP'],r=>r[fp]>=15]]
  }[lg];
  return M.filter(m=>!m[2]||m[2].includes(pos));
}
function streaksFor(lg,id){
  const d=F.d[lg], p=d.players[id]; if(!p) return [];
  return markets(lg,p.p,d.cols).map(([k,lab,,f])=>{
    const G=p.G, hits=G.map(f); let s=0; for(let i=hits.length-1;i>=0&&hits[i];i--) s++;
    const l5=hits.slice(-5), l10=hits.slice(-10);
    return {k,lab,s,l5:l5.filter(Boolean).length,n5:l5.length,l10:l10.filter(Boolean).length,n10:l10.length,szn:hits.filter(Boolean).length,n:hits.length,hits};
  });
}

/* ---------------- league (ESPN / Yahoo, from data/fantasy_league.json) ---------------- */
/* Dec 18 2026 (the owner: per-device leagues): "Add league" on the Fantasy tab saves an ESPN league id on THIS device only
   (localStorage 'fanleagues') and reads it straight from ESPN's fantasy API in the browser. Works for leagues that are
   viewable to the public; private leagues answer 401 (a web page can't send ESPN's sign-in cookies) and still go through
   data/fantasy_cfg.json + the GitHub job. Same league shape as scripts/fantasy_league.py. */
const FGAME={nfl:'ffl',nba:'fba',mlb:'flb'};
const FSLOT={nfl:{0:'QB',2:'RB',3:'RB/WR',4:'WR',5:'WR/TE',6:'TE',7:'OP',16:'D/ST',17:'K',20:'Bench',21:'IR',23:'FLEX'},
  nba:{0:'PG',1:'SG',2:'SF',3:'PF',4:'C',5:'G',6:'F',11:'UTIL',12:'Bench',13:'IR'},
  mlb:{0:'C',1:'1B',2:'2B',3:'3B',4:'SS',5:'OF',6:'2B/SS',7:'1B/3B',12:'UTIL',13:'P',14:'SP',15:'RP',16:'Bench',17:'IL',19:'IF'}};
const FPOS={nfl:{1:'QB',2:'RB',3:'WR',4:'TE',5:'K',16:'D/ST'},nba:{1:'PG',2:'SG',3:'SF',4:'PF',5:'C'},mlb:{1:'SP',2:'C',3:'1B',4:'2B',5:'3B',6:'SS',7:'OF',8:'OF',9:'OF',10:'DH',11:'RP'}};
function fSeason(sp){ const n=new Date(), y=n.getFullYear(), m=n.getMonth()+1; return sp==='nba'?(m>=9?y+1:y):sp==='mlb'?(m>=2?y:y-1):(m>=3?y:y-1); }
async function espnLeague(sp,lid){
  const base=`https://lm-api-reads.fantasy.espn.com/apis/v3/games/${FGAME[sp]}/seasons/${fSeason(sp)}/segments/0/leagues/${encodeURIComponent(lid)}?`;
  const get=async q=>{ const r=await fetch(base+q,{credentials:'omit',cache:'no-store'}); if(!r.ok){ const e=new Error('HTTP '+r.status); e.status=r.status; throw e; } return r.json(); };
  const b=await get('view=mStatus&view=mSettings'), st=b.status||{}, per=b.scoringPeriodId||st.currentMatchupPeriod||1, mp=st.currentMatchupPeriod||per;
  const js=await get(`view=mTeam&view=mRoster&view=mMatchupScore&scoringPeriodId=${per}`);
  const wk=stats=>{ let a=null,p=null; (stats||[]).forEach(x=>{ if(x.scoringPeriodId!==per) return; if(x.statSourceId===0) a=x.appliedTotal; else if(x.statSourceId===1) p=x.appliedTotal; }); return [a==null?null:r1(a),p==null?null:r1(p)]; };
  const teams=(js.teams||[]).map(t=>{ const rec=((t.record||{}).overall)||{};
    return {id:String(t.id),name:t.name||[t.location,t.nickname].filter(Boolean).join(' ')||t.abbrev||'Team '+t.id,abbrev:t.abbrev||'',me:false,
      record:`${rec.wins||0}-${rec.losses||0}`+(rec.ties?'-'+rec.ties:''),
      roster:(((t.roster||{}).entries)||[]).map(e=>{ const pl=((e.playerPoolEntry||{}).player)||{}, [pts,proj]=wk(pl.stats);
        return {pid:String(e.playerId||pl.id||''),name:pl.fullName||'',pos:FPOS[sp][pl.defaultPositionId]||'',slot:FSLOT[sp][e.lineupSlotId]||String(e.lineupSlotId),pts,proj,status:pl.injuryStatus||''}; })}; });
  const pk=(x,a,b2)=>r1(x[a]!=null?x[a]:(x[b2]||0));
  const matchups=(js.schedule||[]).filter(m=>m.matchupPeriodId===mp&&m.away).map(m=>{ const h=m.home||{}, a=m.away||{};
    return {home:String(h.teamId),away:String(a.teamId),hs:pk(h,'totalPointsLive','totalPoints'),as:pk(a,'totalPointsLive','totalPoints'),hp:h.totalProjectedPointsLive,ap:a.totalProjectedPointsLive}; });
  return {src:'espn',id:String(lid),sport:sp,name:((b.settings||{}).name)||'ESPN league '+lid,week:mp,updated:new Date().toISOString(),teams,matchups,local:true};
}
async function loadLocal(lg,force){
  const mine=F.loc.filter(x=>x.sport===lg); if(!mine.length) return;
  const live=F.sb[lg]&&F.sb[lg].live;
  await Promise.all(mine.map(async x=>{ const k=x.sport+'|'+x.id, c=F.locD[k];
    if(!force&&c&&Date.now()-c.t<(live?30000:5*60000)) return;
    try{ F.locD[k]={t:Date.now(),L:await espnLeague(x.sport,x.id)}; delete F.locErr[k]; }
    catch(e){ F.locErr[k]=e.status===401||e.status===403?'private':e.status===404?'notfound':'down'; if(c) c.t=Date.now(); } }));
}
function leaguesFor(lg){
  const repo=F.lgd&&Array.isArray(F.lgd.leagues)?F.lgd.leagues.filter(x=>x.sport===lg):[];
  const loc=F.loc.filter(x=>x.sport===lg).map(x=>(F.locD[x.sport+'|'+x.id]||{}).L).filter(Boolean);
  const have=new Set(loc.map(L=>L.src+'|'+L.id));
  return loc.concat(repo.filter(L=>!have.has(L.src+'|'+L.id)));
}
/* Dec 18 2026: leagues set up in data/fantasy_cfg.json that can't be read yet (private ESPN without secrets, Yahoo not signed in) */
function pendingHTML(lg){
  const P=(F.lgd&&Array.isArray(F.lgd.pending)?F.lgd.pending:[]).filter(x=>x.sport===lg); if(!P.length) return '';
  return P.map(x=>{ const y=x.src==='yahoo', cid=store.get('yclient')||'';
    const help=y?`<div class="fan-addl"><input id="fanycid" autocomplete="off" placeholder="Yahoo app Client ID" value="${esc(cid)}"><button class="fchip" type="button" data-fanyauth="1">Sign in</button></div>
      <p class="nx-mu" style="margin:6px 0 0">1) Paste your Yahoo app's Client ID, tap Sign in, tap Agree. 2) Copy the code Yahoo shows. 3) <a href="https://github.com/kfarris85/dashboard/actions/workflows/yahoo-connect.yml" target="_blank" rel="noopener">Open “Yahoo connect” on GitHub</a> → Run workflow → paste the code. The league shows here a minute later.</p>`
      :`<p class="nx-mu" style="margin:6px 0 0">Add the ESPN_S2 and ESPN_SWID secrets in GitHub (repo → Settings → Secrets and variables → Actions). The league shows here within 15 minutes.</p>`;
    return `<section class="nx-card fan-lgc"><div class="fan-lh"><h3>${y?'Yahoo':'ESPN'} league ${esc(String(x.id).replace(/^[a-z]+\.l\./,''))}</h3><span class="nx-mu">waiting on setup</span></div><p class="nx-mu fan-lerr">${esc(x.why||'')}</p>${help}</section>`; }).join('');
}
function lidParse(v){ v=String(v||'').trim(); const m=/leagueId=(\d+)/i.exec(v)||/^(\d{3,12})$/.exec(v); return m?m[1]:null; }
function addLeagueBox(lg){
  const mine=F.loc.filter(x=>x.sport===lg);
  const errTxt={private:'is private. ESPN only shows private leagues to members, so this page can’t read it. The commissioner can turn on “Make league viewable to public” (League → Settings → Basic Settings), or the owner can connect it for everyone.',
    notfound:`wasn’t found for the ${LAB[lg]} ${fSeason(lg)} season. Check the number and that you’re on the right sport tab.`,down:'couldn’t be reached (ESPN or connection). It’ll retry.'};
  const rows=mine.map(x=>{ const k=x.sport+'|'+x.id, L=(F.locD[k]||{}).L, er=F.locErr[k];
    return `<div class="fan-lr"><span>${esc(x.id)}</span><b>${esc(L?L.name:er?'Not loaded':'Loading…')}</b><button class="linkbtn" type="button" data-fanlrm="${esc(k)}">Remove</button></div>${er?`<p class="nx-mu fan-lerr">League ${esc(x.id)} ${errTxt[er]}</p>`:''}`; }).join('');
  return `<section class="nx-card fan-lgc"><div class="fan-lh"><h3>Add a league</h3><span class="nx-mu">ESPN · saved on this device only</span></div>${rows}
    <div class="fan-addl"><input id="fanlid" inputmode="numeric" autocomplete="off" placeholder="${LAB[lg]} league ID or league link" value="${esc(F.lidDraft||'')}"><button class="fchip" type="button" data-fanladd="${lg}">Add</button></div>
    ${F.lidMsg?`<p class="nx-mu fan-lerr">${esc(F.lidMsg)}</p>`:''}
    <p class="nx-mu" style="margin:6px 0 0">Find it in the league's web address: <b>leagueId=</b>12345678. Then pick your team in the league card. Each phone keeps its own leagues and team.</p></section>`;
}
function myLeagueTeam(L){ const id=F.mine[L.src+'|'+L.id]; return id!=null?(L.teams||[]).find(t=>String(t.id)===String(id)):(L.teams||[]).find(t=>t.me)||null; }
function rostered(lg){ const s=new Set(); leaguesFor(lg).forEach(L=>(L.teams||[]).forEach(t=>(t.roster||[]).forEach(r=>r.pid&&s.add(String(r.pid))))); return s; }
function myIds(lg){
  const ids=new Set(F.my[lg].map(String));
  leaguesFor(lg).forEach(L=>{ const t=myLeagueTeam(L); if(t) (t.roster||[]).forEach(r=>r.pid&&ids.add(String(r.pid))); });
  return [...ids].filter(id=>F.d[lg]&&F.d[lg].players[id]||leaguesFor(lg).length);
}

/* ---------------- render pieces ---------------- */
function spark(G,lg){
  const xs=G.slice(-8).map(r=>r[2]); if(!xs.length) return '';
  const mx=Math.max(...xs,lg==='nba'?40:lg==='mlb'?15:15), W=xs.length*7;
  return `<svg class="fan-sp" viewBox="0 0 ${W} 22" width="${W}" height="22" aria-hidden="true">${xs.map((v,i)=>{ const h=Math.max(1.5,Math.min(22,v/mx*22)); return `<rect x="${i*7}" y="${22-h}" width="5" height="${h}" rx="1"/>`; }).join('')}</svg>`;
}
function injChip(inj){ if(!inj||!inj.status||/^active$/i.test(inj.status)) return ''; const s=inj.status||''; const c=OUT.test(s)?'bad':/doubt/i.test(s)?'bad':/quest|day-to-day|probable/i.test(s)?'warn':''; return `<span class="fan-inj ${c}" title="${esc(s)}">${esc(s.replace('Injured Reserve','IR').replace('Day-To-Day','DTD'))}</span>`; }
function gameTxt(lg,m){
  if(!m||m.none||!m.gm) return lg==='nfl'?'Bye / no game':'No game';
  const g=m.gm, at=(g.home?'vs ':'@ ')+(m.opp||'');
  if(g.state==='in') return `<span class="fan-lv">${esc(at)} · ${esc(g.clock)}</span>`;
  if(g.state==='post') return `${esc(at)} · ${esc(g.clock||'Final')}`;
  return `${esc(at)} · ${esc(G.nxDay(g.date)+G.nxTime(g.date))}`;
}
function playerRow(lg,id,opts={}){
  const d=F.d[lg], p=d&&d.players[id];
  if(!p){ const lr=opts.lr; return lr?`<div class="fan-pr na"><div class="fan-nm"><b>${esc(lr.name||'Player '+id)}</b><span>${esc(lr.pos||'')} · not in this season’s box scores</span></div>${lr.pts!=null?`<div class="fan-num"><b class="mono">${fmt(lr.pts)}</b><span>pts</span></div>`:''}</div>`:''; }
  const pj=proj(lg,p), m=pj.m, lv=liveOf(lg,id), open=F.open===lg+'|'+id;
  const live=lv&&m.gm&&(m.gm.state==='in'||m.gm.state==='post');
  const tag=opts.tag?`<span class="fan-tag ${opts.tag[0]}">${esc(opts.tag[1])}</span>`:opts.lr&&/bench|^ir$|^il$/i.test(opts.lr.slot||'')?`<span class="fan-tag">${esc(opts.lr.slot)}</span>`:'';
  const lr=opts.lr, lgPts=lr&&lr.pts!=null;
  const right=lgPts?`<div class="fan-num"><b class="mono ${live&&m.gm.state==='in'?'lvn':''}">${fmt(lr.pts)}</b><span>${esc(lr.slot||'')} · ${lr.proj!=null?'proj '+fmt(lr.proj):'league pts'}</span></div>`
    :live?`<div class="fan-num"><b class="mono ${m.gm.state==='in'?'lvn':''}">${fmt(lv.fp)}</b><span>${m.gm.state==='in'?'live':'final'} · proj ${fmt(pj.v)}</span></div>`
    :`<div class="fan-num"><b class="mono">${fmt(pj.v)}</b><span>proj · L5 ${fmt(p.l5)}</span></div>`;
  const rm=opts.rm?`<button type="button" class="fan-x" data-fanrm="${lg}|${id}" aria-label="Remove ${esc(p.n)}">✕</button>`:opts.add?`<button type="button" class="fan-add" data-fanadd="${lg}|${id}" aria-label="Add ${esc(p.n)} to my players">${F.my[lg].includes(id)?'✓':'+'}</button>`:'';
  return `<div class="fan-pr${open?' open':''}"><button type="button" class="fan-main" data-fanopen="${lg}|${id}" aria-expanded="${open}">
    <div class="fan-nm"><b>${esc(p.n)}</b>${injChip(pj.inj)}${tag}<span>${esc(p.p)} · ${esc(teamAb(lg,p.t))} · ${gameTxt(lg,m)}</span>${opts.why?`<span class="fan-why">${opts.why}</span>`:''}</div>
    ${spark(p.G,lg)}${right}</button>${rm}${open?playerDetail(lg,id):''}</div>`;
}
function matchupLine(lg,p,m){
  if(!m||m.none) return '';
  if(!m.most) return `<p class="fan-mu">vs ${esc(m.opp)} · no matchup data yet</p>`;
  return `<p class="fan-mu"><span class="fan-g ${m.grade[0]}">${m.grade[1]}</span> ${esc(m.opp)} allows ${fmt(m.allowed)} fantasy pts a game to ${POSN[p.p]||p.p} (${ord(m.most)}-most of ${m.n}; league avg ${fmt(m.la)}).</p>`;
}
function playerDetail(lg,id){
  const d=F.d[lg], p=d.players[id], pj=proj(lg,p), cols=d.cols, c=k=>cols.indexOf(k);
  const show={nfl:p.p==='QB'?[['cmp','Cmp'],['py','Pass yds'],['ptd','TD'],['ry','Rush yds']]:[['car','Car'],['ry','Rush'],['tgt','Tgt'],['rec','Rec'],['rcy','Rec yds'],['td','TD']],
    nba:[['min','Min'],['pts','Pts'],['reb','Reb'],['ast','Ast'],['tpm','3PM'],['stl','Stl'],['blk','Blk']],
    mlb:p.p==='SP'?[['outs','IP'],['pk','K'],['er','ER'],['ha','H']]:[['ab','AB'],['h','H'],['r','R'],['rbi','RBI'],['hr','HR'],['bb','BB'],['k','K']]}[lg];
  const val=(r,k)=>k==='td'?r[c('rtd')]+r[c('rctd')]:k==='outs'?Math.floor(r[c('outs')]/3)+'.'+r[c('outs')]%3:r[c(k)];
  const dt=md=>{ const s=String(md).padStart(4,'0'); return (+s.slice(0,2))+'/'+(+s.slice(2)); };
  const log=p.G.slice(-8).reverse().map(r=>`<tr><td>${dt(r[0])}</td><td>${esc(teamAb(lg,r[1]))}</td><td class="fp">${fmt(r[2])}</td>${show.map(([k])=>`<td>${val(r,k)}</td>`).join('')}</tr>`).join('');
  const st=streaksFor(lg,id).filter(x=>x.n10>=3).map(x=>`<li><b>${esc(x.lab)}</b><span class="mono">${x.s?`${x.s} straight · `:''}L5 ${x.l5}/${x.n5} · L10 ${x.l10}/${x.n10} · season ${x.szn}/${x.n}</span></li>`).join('');
  const use={nfl:p.p==='QB'?'completions':'touches (carries + targets)',nba:'minutes',mlb:p.p==='SP'?'outs recorded':'at-bats'}[lg];
  return `<div class="fan-det">${matchupLine(lg,p,pj.m)}
    <p class="fan-mu">Averages: season ${fmt(p.avg)} · last 5 ${fmt(p.l5)} · last 3 ${fmt(p.l3)} fantasy pts over ${p.g} games. Usage: ${fmt(p.u3)} ${use} last 3 vs ${fmt(p.u)} season.${pj.base!=null?` Projection = recent form ${fmt(pj.base)} × matchup ${pj.adj.toFixed(2)}.`:''}</p>
    ${pj.inj?`<p class="fan-mu">Injury: <b>${esc(pj.inj.status)}</b>${pj.inj.since?` since ${new Date(pj.inj.since*1000).toLocaleDateString([], {month:'short',day:'numeric'})}`:''}.</p>`:''}
    <div class="fan-tw"><table class="fan-t"><thead><tr><th>Date</th><th>Opp</th><th>FPts</th>${show.map(x=>`<th>${x[1]}</th>`).join('')}</tr></thead><tbody>${log}</tbody></table></div>
    ${st?`<h4>Hit rates</h4><ul class="fan-st">${st}</ul>`:''}</div>`;
}
/* Dec 18 2026 (the owner: "a simple way to do this"): paste the roster copied from the ESPN or Yahoo app; names are matched to
   the player file. No sign-in, works for private leagues and any site. Replaces this device's list by default. */
const impN=t=>' '+String(t||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/\b(jr|sr|ii|iii|iv)\b\.?/g,' ').replace(/[^a-z0-9]+/g,' ').replace(/\s+/g,' ').trim()+' ';
function impMatch(lg,text){
  const d=F.d[lg]; if(!d) return [];
  const T=impN(text), full={}, ini={};
  for(const [id,p] of Object.entries(d.players)){ const n=impN(p.n).trim(); if(!n) continue; const parts=n.split(' ');
    (full[n]=full[n]||[]).push(id); if(parts.length>1){ const k=parts[0][0]+' '+parts.slice(1).join(' '); (ini[k]=ini[k]||[]).push(id); } }
  const best=ids=>ids.slice().sort((a,b)=>(d.players[b].g||0)-(d.players[a].g||0)||(d.players[b].avg||0)-(d.players[a].avg||0))[0];
  const out=new Set();
  for(const [n,ids] of Object.entries(full)) if(T.includes(' '+n+' ')) out.add(best(ids));
  for(const [k,ids] of Object.entries(ini)){ if(ids.length!==1||out.has(ids[0])) continue;   // "J. Allen" style, only when it can mean one player
    if(T.includes(' '+k+' ')&&!Object.keys(full).some(n=>n.endsWith(' '+k.split(' ').slice(1).join(' '))&&n!==impN(d.players[ids[0]].n).trim()&&T.includes(' '+n+' '))) out.add(ids[0]); }
  return [...out];
}
function importBox(lg){
  const open=(!F.my[lg].length&&!leaguesFor(lg).length)||!!F.impMsg;
  return `<details class="fan-imp"${open?' open':''}><summary>Paste your whole roster</summary>
    <p class="nx-mu" style="margin:6px 0">In the ESPN or Yahoo app, open your team, select the roster text, copy it, and paste it here. Works for any league, private ones too. Kickers and defenses aren't tracked.</p>
    <textarea id="fanimp" rows="5" placeholder="Paste your roster here">${esc(F.impDraft||'')}</textarea>
    <label class="fan-impr"><input type="checkbox" id="fanimpr" ${F.impAdd?'':'checked'}> Replace the players already on this list</label>
    <button class="fchip" type="button" data-fanimp="${lg}">Add players</button>${F.impMsg?`<p class="nx-mu fan-impm">${esc(F.impMsg)}</p>`:''}</details>`;
}
function searchBox(lg){
  const q=F.q.trim().toLowerCase(); let res='';
  if(q.length>=2){ const d=F.d[lg]; const xs=d?Object.entries(d.players).filter(([,p])=>p.n.toLowerCase().includes(q)).sort((a,b)=>b[1].avg-a[1].avg).slice(0,8):[];
    res=xs.length?`<div class="fan-res">${xs.map(([id])=>playerRow(lg,id,{add:true})).join('')}</div>`:`<p class="nx-mu">No ${LAB[lg]} player matches “${esc(F.q)}”.</p>`; }
  return `<div class="fan-q"><input id="fanq" type="search" placeholder="Add a player: type a name" value="${esc(F.q)}" autocomplete="off" enterkeyhint="search" aria-label="Search ${LAB[lg]} players"></div>${res}`;
}
function leagueCard(lg){
  const Ls=leaguesFor(lg);
  if(!Ls.length) return pendingHTML(lg)+`<details class="nx-card fan-lgc fan-pub"><summary>Public ESPN league? Connect it for live matchup scores</summary>${addLeagueBox(lg)}</details>`;
  return Ls.map(L=>{
    const me=myLeagueTeam(L), key=L.src+'|'+L.id;
    const pick=`<label class="fan-sel">Your team <select data-fanteam="${esc(key)}"><option value="">Choose…</option>${(L.teams||[]).map(t=>`<option value="${esc(t.id)}"${me&&String(me.id)===String(t.id)?' selected':''}>${esc(t.name)}</option>`).join('')}</select></label>`;
    const upd=L.updated?new Date(L.updated).toLocaleTimeString([], {hour:'numeric',minute:'2-digit'}):'';
    let mu='';
    if(me){ const m=(L.matchups||[]).find(x=>String(x.home)===String(me.id)||String(x.away)===String(me.id));
      if(m){ const oppId=String(m.home)===String(me.id)?m.away:m.home, opp=(L.teams||[]).find(t=>String(t.id)===String(oppId));
        const mine=String(m.home)===String(me.id)?[m.hs,m.hp]:[m.as,m.ap], thr=String(m.home)===String(me.id)?[m.as,m.ap]:[m.hs,m.hp];
        const lead=(+mine[0]||0)-(+thr[0]||0);
        mu=`<div class="fan-mx"><div><span>${esc(me.name)}</span><b class="mono">${fmt(mine[0])}</b>${mine[1]!=null?`<em>proj ${fmt(mine[1])}</em>`:''}</div><div class="vs">${lead>0?'leading':lead<0?'trailing':'tied'}</div><div><span>${esc(opp?opp.name:'Opponent')}</span><b class="mono">${fmt(thr[0])}</b>${thr[1]!=null?`<em>proj ${fmt(thr[1])}</em>`:''}</div></div>`
          +(opp?`<details class="fan-opp"><summary>${esc(opp.name)}’s lineup</summary>${(opp.roster||[]).filter(r=>!/bench|ir/i.test(r.slot||'')).map(r=>`<div class="fan-lr"><span>${esc(r.slot||'')}</span><b>${esc(r.name||'')}</b><span class="mono">${r.pts!=null?fmt(r.pts):''}</span></div>`).join('')}</details>`:''); } }
    return `<section class="nx-card fan-lgc"><div class="fan-lh"><h3>${esc(L.name||'League')}</h3><span class="nx-mu">${esc(L.src==='yahoo'?'Yahoo':'ESPN')}${L.week?' · week '+esc(L.week):''}${upd?' · updated '+upd:''}${L.local?' · this device':''}</span></div>${pick}${mu}</section>`;
  }).join('')+pendingHTML(lg)+addLeagueBox(lg);
}
function tabTeam(lg){
  const ids=myIds(lg); const lr={};
  leaguesFor(lg).forEach(L=>{ const t=myLeagueTeam(L); if(t) (t.roster||[]).forEach(r=>{ lr[String(r.pid)]=r; }); });
  const d=F.d[lg]; const live=ids.filter(id=>{ const p=d&&d.players[id], m=p&&F.sb[lg]&&F.sb[lg].by[p.t]; return m&&m.state==='in'; });
  const tot=ids.reduce((s,id)=>{ if(lr[id]&&lr[id].pts!=null) return s+(/bench|^ir$|^il$/i.test(lr[id].slot||'')?0:+lr[id].pts); const v=liveOf(lg,id); return s+(v?v.fp:0); },0);
  const bench=id=>lr[id]&&/bench|^ir$|^il$/i.test(lr[id].slot||'')?1:0;
  const sorted=ids.slice().sort((a,b)=>{ if(bench(a)!==bench(b)) return bench(a)-bench(b); const pa=d&&d.players[a], pb=d&&d.players[b]; if(!pa||!pb) return !pa-!pb; return POS_ORDER[lg].indexOf(pa.p)-POS_ORDER[lg].indexOf(pb.p)||proj(lg,pb).v-proj(lg,pa).v; });
  const manual=new Set(F.my[lg].map(String));
  return leagueCard(lg)+`<section class="nx-card"><div class="fan-lh"><h3>My players</h3>${live.length?`<span class="fan-lv">${live.length} live · ${fmt(tot)} pts ${Object.keys(lr).length?(lg==='nfl'?'this week':'today (starters)'):'today'}</span>`:`<span class="nx-mu">${ids.length} player${ids.length===1?'':'s'}</span>`}</div>
    ${sorted.length?sorted.map(id=>playerRow(lg,id,{rm:manual.has(id),lr:lr[id]})).join(''):`<p class="nx-mu">Add the players on your roster to see projections, matchups, live points and streaks for them.</p>`}
    ${importBox(lg)}${searchBox(lg)}</section>`;
}
function tabSS(lg){
  const d=F.d[lg]; const ids=myIds(lg).filter(id=>d.players[id]);
  if(!ids.length) return `<div class="nx-empty">Add your players on My team first. Start/Sit ranks them by projection: recent form × how many fantasy points the opponent gives up to that position.</div>`;
  const rows=ids.map(id=>({id,p:d.players[id],pj:proj(lg,d.players[id])})).sort((a,b)=>b.pj.v-a.pj.v);
  const start=new Set();
  if(lg==='nfl'){ const need=Object.assign({},SLOTS.nfl); for(const r of rows){ if(!r.pj.v) continue; if(need[r.p.p]>0){ need[r.p.p]--; start.add(r.id); } }
    for(const r of rows){ if(need.FLEX>0&&!start.has(r.id)&&r.pj.v&&['RB','WR','TE'].includes(r.p.p)){ need.FLEX--; start.add(r.id); } } }
  else { const cap=lg==='nba'?10:12; rows.filter(r=>r.pj.v).slice(0,cap).forEach(r=>start.add(r.id)); }
  const why=r=>{ const m=r.pj.m; const bits=[]; if(r.pj.inj&&!OUT.test(r.pj.inj.status||'')&&!/^active$/i.test(r.pj.inj.status||'')) bits.push(esc(r.pj.inj.status));
    if(m.most) bits.push(`${esc(m.opp)} allows the ${ord(m.most)}-most to ${POSN[r.p.p]||r.p.p}`);
    const du=r.p.u3-r.p.u; if(Math.abs(du)>=(lg==='nba'?3:lg==='nfl'?2.5:0.6)) bits.push(`usage ${du>0?'up':'down'} (${fmt(r.p.u3)} L3 vs ${fmt(r.p.u)})`);
    if(!r.pj.v) bits.push(esc(r.pj.why||'')); return bits.join(' · '); };
  const sec=(t,xs,tag)=>xs.length?`<section class="nx-card"><h3>${t}</h3>${xs.map(r=>playerRow(lg,r.id,{why:why(r),tag:tag(r)})).join('')}</section>`:'';
  const tag=r=>r.pj.m&&r.pj.m.grade?[r.pj.m.grade[0],r.pj.m.grade[1].replace(' matchup','')]:null;
  return `<p class="nx-mu fan-note">${lg==='nfl'?'Lineup: QB, 2 RB, 2 WR, TE, FLEX.':lg==='nba'?'Top 10 with a game today or tomorrow.':'Top 12 with a game.'} Projection = 60% last 5 + 40% season average, nudged up to ±15% by the matchup. Players ruled out or on a bye project 0.</p>`
    +sec('Start',rows.filter(r=>start.has(r.id)),tag)+sec('Bench',rows.filter(r=>!start.has(r.id)),tag);
}
function posChips(lg){ return `<div class="fan-chips" role="group" aria-label="Position">${['all',...POS_ORDER[lg]].map(p=>`<button type="button" data-fanpos="${p}" aria-pressed="${F.pos===p}">${p==='all'?'All':p}</button>`).join('')}</div>`; }
function tabWV(lg){
  const d=F.d[lg]; const mine=new Set(myIds(lg)), ros=rostered(lg), hasL=leaguesFor(lg).length>0;
  const pool=Object.entries(d.players).filter(([id,p])=>!mine.has(id)&&!ros.has(id)&&(F.pos==='all'||p.p===F.pos)&&p.g>=2);
  const minU={nfl:{QB:15,RB:8,WR:5,TE:4},nba:{G:18,F:18,C:18},mlb:{B:3,SP:12}}[lg];
  const cut=lg==='nba'?42:lg==='mlb'?(F.pos==='SP'?17:14):20;   // leave out the stars nobody drops
  const ok=([,p])=>p.avg<cut&&!OUT.test((injOf(lg,p)||{}).status||'');
  const useUp=pool.filter(ok).filter(([,p])=>p.u3>=(minU[p.p]||0)&&p.u3>=p.u*1.2&&p.u3-p.u>=(lg==='nba'?4:lg==='nfl'?2:0.5)).sort((a,b)=>(b[1].u3-b[1].u)-(a[1].u3-a[1].u)).slice(0,8);
  const hot=pool.filter(ok).filter(([,p])=>p.g>=4&&p.l3>p.avg*1.25&&p.l3>=(lg==='nba'?22:lg==='nfl'?9:8)).sort((a,b)=>(b[1].l3-b[1].avg)-(a[1].l3-a[1].avg)).slice(0,8);
  const mu=pool.filter(ok).map(([id,p])=>({id,p,m:matchup(lg,p)})).filter(x=>x.m.most&&x.m.most<=5&&x.p.avg>=(lg==='nba'?18:lg==='nfl'?6:6)).sort((a,b)=>b.p.l5-a.p.l5).slice(0,8);
  const unit={nfl:'touches',nba:'min',mlb:'AB'}[lg];
  const sec=(t,s,xs)=>`<section class="nx-card"><div class="fan-lh"><h3>${t}</h3><span class="nx-mu">${s}</span></div>${xs.length?xs.join(''):'<p class="nx-mu">Nobody fits right now.</p>'}</section>`;
  return `${posChips(lg)}<p class="nx-mu fan-note">${hasL?'Players on a roster in your connected league are left out.':'No league connected, so these may already be on a roster in your league.'} Your players and anyone ruled out are left out.</p>`
    +sec('Usage going up','last 3 games vs season',useUp.map(([id,p])=>playerRow(lg,id,{add:true,why:`${fmt(p.u3)} ${p.p==='QB'?'cmp':p.p==='SP'?'outs':unit} last 3 vs ${fmt(p.u)} season`})))
    +sec('Hot lately','fantasy pts, last 3 vs season',hot.map(([id,p])=>playerRow(lg,id,{add:true,why:`${fmt(p.l3)} last 3 vs ${fmt(p.avg)} season`})))
    +sec(lg==='nfl'?'Good matchups this week':'Good matchups next game','opponent gives up a top-5 amount to the position',mu.map(x=>playerRow(lg,x.id,{add:true,why:`${esc(x.m.opp)} allows the ${ord(x.m.most)}-most to ${POSN[x.p.p]||x.p.p}`})));
}
function tabST(lg){
  const d=F.d[lg]; const mine=myIds(lg).filter(id=>d.players[id]);
  const scope=F.sf==='my'&&mine.length?mine:Object.keys(d.players).filter(id=>d.players[id].g>=5&&(F.pos==='all'||d.players[id].p===F.pos));
  const rows=[];
  for(const id of scope){ const p=d.players[id]; const xs=streaksFor(lg,id).filter(x=>x.s>=3||(F.sf==='my'&&x.n10>=5&&x.l10>=8)).sort((a,b)=>b.s-a.s||b.l10-a.l10);
    if(xs.length) rows.push({id,p,xs,top:xs[0]}); }
  rows.sort((a,b)=>b.top.s-a.top.s||b.top.l10-a.top.l10||b.p.avg-a.p.avg);
  const seg=`<div class="fan-chips" role="group" aria-label="Whose streaks"><button type="button" data-fansf="my" aria-pressed="${F.sf==='my'}">My players</button><button type="button" data-fansf="all" aria-pressed="${F.sf==='all'}">Everyone</button></div>`;
  const dots=h=>`<span class="fan-dots">${h.slice(-10).map(v=>`<i class="${v?'y':''}"></i>`).join('')}</span>`;
  const list=rows.slice(0,F.sf==='my'?40:30).map(({id,p,xs})=>{ const m=matchup(lg,p);
    return `<button type="button" class="fan-sr" data-fanopen="${lg}|${id}"><div class="fan-nm"><b>${esc(p.n)}</b><span>${esc(p.p)} · ${esc(teamAb(lg,p.t))}${m.opp?' · next '+(m.gm.home?'vs ':'@ ')+esc(m.opp):''}${m.grade?` · <span class="fan-g ${m.grade[0]}">${m.grade[1].replace(' matchup','')}</span>`:''}</span></div>
      <div class="fan-sks">${xs.slice(0,3).map(x=>`<div class="fan-sk"><b>${esc(x.lab)}</b>${dots(x.hits)}<span class="mono">${x.s?x.s+' straight · ':''}L10 ${x.l10}/${x.n10} · ${Math.round(x.szn/x.n*100)}% season</span></div>`).join('')}${xs.length>3?`<span class="nx-mu">+${xs.length-3} more · tap for all</span>`:''}</div></button>`; }).join('');
  return `${seg}${F.sf==='all'?posChips(lg):''}<p class="nx-mu fan-note">Active streaks of 3+ games at fantasy-point and stat milestones${F.sf==='my'?', plus anything your players hit in 8 of the last 10':''}. Dots are the last 10 games, newest on the right. Stats only.</p>`
    +(list?`<section class="nx-card fan-stl">${list}</section>`:`<div class="nx-empty">${F.sf==='my'&&!mine.length?'Add your players on My team, or switch to Everyone.':'No active streaks of 3+ games.'}</div>`)
    +(F.open&&F.open.startsWith(lg+'|')&&d.players[F.open.split('|')[1]]?`<section class="nx-card"><h3>Player</h3>${playerRow(lg,F.open.split('|')[1],{add:true})}</section>`:'');
}
function tabNews(lg){
  const d=F.d[lg]; const mine=new Set(myIds(lg)); const pl=(F.inj&&F.inj[lg]&&F.inj[lg].players)||{};
  const byName={}; if(d) for(const [id,p] of Object.entries(d.players)) byName[teamAb(lg,p.t)+'|'+p.n]=id;
  const all=Object.values(pl).map(x=>({x,id:byName[x.team+'|'+x.name]}));
  const my=all.filter(o=>o.id&&mine.has(o.id));
  const recent=all.filter(o=>o.x.since&&Date.now()/1000-o.x.since<4*86400&&!(o.id&&mine.has(o.id))&&(!o.id||!d||d.players[o.id].avg>=(lg==='nba'?20:6))).sort((a,b)=>b.x.since-a.x.since).slice(0,25);
  const when=s=>{ const h=(Date.now()/1000-s)/3600; return h<1?'just now':h<24?Math.round(h)+'h ago':Math.round(h/24)+'d ago'; };
  const row=o=>`<div class="fan-nr">${injChip(o.x)}<div class="fan-nm"><b>${esc(o.x.name)}</b><span>${esc(o.x.pos||'')} · ${esc(o.x.team||'')}${o.x.since?' · '+when(o.x.since):''}</span></div>${o.id?`<button type="button" class="fan-add" data-fanadd="${lg}|${o.id}" aria-label="Add ${esc(o.x.name)}">${F.my[lg].includes(o.id)?'✓':'+'}</button>`:''}</div>`;
  const N=(F.news[lg]&&F.news[lg].a)||[];
  const art=N.slice(0,12).map(a=>`<a class="fan-art" href="${esc(a.links.web.href)}" target="_blank" rel="noopener"><b>${esc(a.headline)}</b><span>${esc(a.published?new Date(a.published).toLocaleString([], {month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}):'')}</span></a>`).join('');
  return `<section class="nx-card"><h3>My players</h3>${my.length?my.map(row).join(''):`<p class="nx-mu">${mine.size?'None of your players are on the injury report.':'Add your players on My team to see their status here.'}</p>`}</section>`
    +(lg==='mlb'?'':`<section class="nx-card"><div class="fan-lh"><h3>Status changes</h3><span class="nx-mu">last 4 days, fantasy-relevant players</span></div>${recent.length?recent.map(row).join(''):'<p class="nx-mu">No changes in the last 4 days.</p>'}</section>`)
    +`<section class="nx-card"><h3>Headlines</h3>${art||'<p class="nx-mu">Loading ESPN headlines…</p>'}</section>`;
}

function renderFan(){
  if(S.league!=='fan') return;
  const el=$('hist'); const lg=F.lg, d=F.d[lg];
  const keep=el.querySelector('#fanq'), focus=keep&&document.activeElement===keep, cp=focus?keep.selectionStart:0;
  const lidIn=el.querySelector('#fanlid'), lidF=lidIn&&document.activeElement===lidIn, lidCp=lidF?lidIn.selectionStart:0;
  const head=`<div class="nx-sh fan-sh"><h2>Fantasy</h2><div class="fan-lgs" role="group" aria-label="Sport">${FL.map(l=>`<button type="button" data-fanlg="${l}" aria-pressed="${F.lg===l}">${LAB[l]}</button>`).join('')}</div></div>
    <div class="td-tabs fan-tabs" role="tablist">${TABS.map(([k,l])=>`<button type="button" role="tab" data-fantab="${k}" aria-selected="${F.tab===k}">${l}</button>`).join('')}</div>`;
  let body;
  if(!d) body=`<div class="nx-empty">${F.err?esc(F.err)+' Tap ↻ to try again.':'Loading '+LAB[lg]+' players…'}</div>`;
  else body=F.tab==='team'?tabTeam(lg):F.tab==='ss'?tabSS(lg):F.tab==='wv'?tabWV(lg):F.tab==='st'?tabST(lg):tabNews(lg);
  const off=lg==='mlb'&&!G.inSeason('mlb')?`<p class="nx-mu fan-note">MLB is in the offseason: numbers are from last season.</p>`:'';
  const foot=d?`<p class="nx-mu fan-foot">${leaguesFor(lg).length?'Roster points come from your league’s own scoring; everything else uses':'Scoring until a league is connected:'} ${esc(d.scoring||'')}. Box scores through ${esc(new Date(d.updated).toLocaleDateString([], {month:'short',day:'numeric'}))}; live points and schedule from ESPN. Stats only.</p>`:'';
  el.innerHTML=`<div class="fan-wrap">${head}${off}${body}${foot}</div>`;
  if(lidF){ const i=el.querySelector('#fanlid'); if(i){ i.focus(); try{ i.setSelectionRange(lidCp,lidCp); }catch(e){} } }
  if(focus){ const q=$('fanq'); if(q){ q.focus(); try{ q.setSelectionRange(cp,cp); }catch(e){} } }
}
async function loadFan(force){
  const lg=F.lg; F.err=null;
  if(force){ F.t={}; F.sb={}; F.box={}; F.news={}; F.lgd=null; }
  await Promise.all([loadData(lg),loadInj(),loadLeague(),loadSB(lg)]);
  await loadLocal(lg,force);
  renderFan();
  if(F.d[lg]){ await loadBoxes(lg,myIds(lg)); renderFan(); }
  if(F.tab==='news'){ await loadNews(lg); renderFan(); }
  clearTimeout(F.timer);
  const sb=F.sb[lg]; const anyLive=sb&&sb.live;
  F.timer=setTimeout(()=>{ if(S.league==='fan'&&!document.hidden) loadFan(); },anyLive?30000:5*60000);
}

/* ---------------- events ---------------- */
document.addEventListener('click',e=>{
  if(S.league!=='fan') return;
  const t=e.target.closest('[data-fanlg],[data-fantab],[data-fanopen],[data-fanadd],[data-fanrm],[data-fanpos],[data-fansf],[data-fanladd],[data-fanlrm],[data-fanyauth],[data-fanimp]'); if(!t) return;
  const ds=t.dataset;
  if(ds.fanimp){ const lg=ds.fanimp, ta=document.getElementById('fanimp'), txt=ta?ta.value:'', rep=(document.getElementById('fanimpr')||{}).checked!==false;
    if(!F.d[lg]){ F.impMsg='Player list still loading. Try again in a few seconds.'; renderFan(); return; }
    const got=impMatch(lg,txt);
    if(!got.length){ F.impMsg='No players found in that text. Copy the roster page itself (player names), then paste again.'; renderFan(); return; }
    const before=new Set(F.my[lg]); F.my[lg]=rep?got.slice():[...new Set(F.my[lg].concat(got))]; saveMy();
    const added=got.filter(id=>!before.has(id)).length;
    F.impMsg=`Found ${got.length} player${got.length===1?'':'s'}: ${got.slice(0,6).map(id=>F.d[lg].players[id].n).join(', ')}${got.length>6?'…':''}.`+(rep?'':` ${added} new.`)+' Wrong one? Tap it and remove it.';
    F.impDraft=''; renderFan(); loadBoxes(lg,myIds(lg)).then(renderFan); return; }
  if(ds.fanyauth){ const i=document.getElementById('fanycid'), cid=(i?i.value:'').trim(); if(!cid){ if(i) i.focus(); return; }
    store.set('yclient',cid); window.open('https://api.login.yahoo.com/oauth2/request_auth?client_id='+encodeURIComponent(cid)+'&redirect_uri=oob&response_type=code&language=en-us','_blank','noopener'); return; }
  if(ds.fanladd){ const lg=ds.fanladd, inp=document.getElementById('fanlid'), id=lidParse(inp?inp.value:F.lidDraft);
    if(!id){ F.lidMsg='Enter the number after leagueId= (or paste the whole league link).'; renderFan(); return; }
    if(F.loc.some(x=>x.sport===lg&&x.id===id)){ F.lidMsg='That league is already on this device.'; renderFan(); return; }
    F.loc.push({id,sport:lg}); store.set('fanleagues',JSON.stringify(F.loc)); F.lidDraft=''; F.lidMsg=''; renderFan();
    loadLocal(lg,true).then(()=>{ renderFan(); if(F.d[lg]) loadBoxes(lg,myIds(lg)).then(renderFan); }); return; }
  if(ds.fanlrm){ const [sp,id]=ds.fanlrm.split('|'); F.loc=F.loc.filter(x=>!(x.sport===sp&&x.id===id)); store.set('fanleagues',JSON.stringify(F.loc));
    delete F.locD[ds.fanlrm]; delete F.locErr[ds.fanlrm]; delete F.mine['espn|'+id]; store.set('fanteam',JSON.stringify(F.mine)); renderFan(); return; }
  if(ds.fanlg){ F.lg=ds.fanlg; store.set('fanlg',F.lg); F.open=null; F.q=''; F.pos='all'; renderFan(); loadFan(); return; }
  if(ds.fantab){ F.tab=ds.fantab; store.set('fantab',F.tab); F.open=null; renderFan(); if(F.tab==='news') loadNews(F.lg).then(renderFan); else if(F.tab==='team') loadBoxes(F.lg,myIds(F.lg)).then(renderFan); return; }
  if(ds.fanopen){ F.open=F.open===ds.fanopen?null:ds.fanopen; renderFan(); return; }
  if(ds.fanadd){ const [lg,id]=ds.fanadd.split('|'); const a=F.my[lg]; const i=a.indexOf(id); if(i>=0) a.splice(i,1); else a.push(id); saveMy(); renderFan(); loadBoxes(lg,myIds(lg)).then(renderFan); return; }
  if(ds.fanrm){ const [lg,id]=ds.fanrm.split('|'); F.my[lg]=F.my[lg].filter(x=>x!==id); saveMy(); if(F.open===ds.fanrm) F.open=null; renderFan(); return; }
  if(ds.fanpos){ F.pos=ds.fanpos; renderFan(); return; }
  if(ds.fansf){ F.sf=ds.fansf; F.open=null; renderFan(); return; }
});
document.addEventListener('input',e=>{ if(S.league!=='fan'||!e.target||e.target.id!=='fanq') return; F.q=e.target.value; renderFan(); });
document.addEventListener('input',e=>{ if(S.league==='fan'&&e.target&&e.target.id==='fanimp'){ F.impDraft=e.target.value; F.impMsg=''; } });
document.addEventListener('input',e=>{ if(S.league==='fan'&&e.target&&e.target.id==='fanlid'){ F.lidDraft=e.target.value; F.lidMsg=''; } });
document.addEventListener('keydown',e=>{ if(S.league==='fan'&&e.key==='Enter'&&e.target&&e.target.id==='fanlid'){ const b=document.querySelector('[data-fanladd]'); if(b) b.click(); } });
document.addEventListener('change',e=>{ const t=e.target; if(S.league==='fan'&&t&&t.id==='fanimpr'){ F.impAdd=!t.checked; return; } if(S.league!=='fan'||!t||!t.dataset||t.dataset.fanteam==null) return;
  if(t.value) F.mine[t.dataset.fanteam]=t.value; else delete F.mine[t.dataset.fanteam]; store.set('fanteam',JSON.stringify(F.mine)); renderFan(); loadBoxes(F.lg,myIds(F.lg)).then(renderFan); });
document.addEventListener('visibilitychange',()=>{ if(!document.hidden&&S.league==='fan'&&F.sb[F.lg]&&Date.now()-F.sb[F.lg].t>30000) loadFan(); });

window.__GC_FAN={renderFan,loadFan};
})();

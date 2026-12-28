/* Game Center: Arena (split out of index.html Dec 15 2026). Loaded by arenaLoad() in app.js the first time the Arena
   opens; gets the Game Center's shared state and helpers from window.__GC and hands back renderArena/loadArena. */
(function(){
'use strict';
/* Dec 15 2026 (the owner): ESPN writes the yard line with a short code that can differ from the team abbreviation
   ("BUF 41" for BUFF, "UNT 30" for UNT). Match it to the closer of the two teams, not exact text only. */
function fbOwnSide(tok,own,opp){ const t=String(tok||'').toUpperCase(), a=String(own&&own.abbr||'').toUpperCase(), b=String(opp&&opp.abbr||'').toUpperCase();
  if(t===a) return true; if(t===b) return false; const cp=(x,y)=>{ let i=0; while(i<x.length&&i<y.length&&x[i]===y[i]) i++; return i; }; return cp(t,a)>=cp(t,b); }
const {cbKeep,d1Only,S,store,ymd,inSeason,LEAGUES,getJSON,API,norm,esc,nxDay,nxTime,teamIs,nrm,findPick,nxML,sideOf,nxHeat,nxAbbrPick,nxHeatW,liveClock,HLG,ledCol,navSync,$,setMenu,render,openView,AR_LG,AR_KIND,arCol,BUILD}=window.__GC;
/* Dec 13 2026: Arena (the owner approved the mockup). Pick a game and watch it on its own surface, refreshed every 12 s
   while live. Football: ball spot, line to gain, red zone, the drive drawn play by play. Basketball: shot chart on a
   full court (each team on the half it shoots at). Hockey: rink with shots and goals. Soccer: pitch with shots,
   goals and corners. Baseball: spray chart on the diamond, runners and count, and the current at-bat's pitches in the
   strike zone. Every sport: scoreboard, the model's picks live, ESPN win % where ESPN has it, play by play.
   Data: ESPN scoreboard (situation) + game summary (drives / plays / commentary / winprobability), checked Dec 13 on
   real games: NFL drives (start/end spots), NBA + college shot coordinates (feet: x 0-50 across, y from the baseline),
   NHL coordinates (feet from center, teams switch ends each period), soccer commentary positions (0-100, the event's
   team attacking toward 100), MLB pitch and hit coordinates (ESPN's own chart pixels: called strikes sit in
   x 86-145, y 145-198; home plate near 125,208 and ~2.35 ft per pixel, fitted on a 374 ft home run).
   Orientation is a chart convention, not the real ends: the away team always attacks right. */
/* (moved to app.js: shared with Home and Multiview) */
/* (moved to app.js: shared with Home and Multiview) */
/* (moved to app.js: shared with Home and Multiview) */
const AR_START={fb:'Kickoff',bb:'Tip-off',hk:'Puck drop',sc:'Kickoff',bs:'First pitch'};
const AR_AC={a:'#5CC8FF',h:'#F5B544'}, AR_ICE={a:'#1D4ED8',h:'#EA580C'};
const AR_TURF=(()=>{ const X=a=>(10+a)*10; let s='<svg class="ar-turf" viewBox="0 0 1200 600" preserveAspectRatio="none" aria-hidden="true"><rect width="1200" height="600" fill="#256B2B"/>';
  for(let i=0;i<20;i++) s+=`<rect x="${X(i*5)}" y="0" width="50" height="600" fill="${i%2?'#2A7530':'#2E7D32'}"/>`;
  for(let a=5;a<100;a+=5) s+=`<line x1="${X(a)}" y1="0" x2="${X(a)}" y2="600" stroke="#fff" stroke-opacity="${a%10?'.3':'.62'}" stroke-width="${a%10?3:4}"/>`;
  for(let a=1;a<100;a++) if(a%5) s+=`<line x1="${X(a)}" y1="205" x2="${X(a)}" y2="222" stroke="#fff" stroke-opacity=".45" stroke-width="2"/><line x1="${X(a)}" y1="378" x2="${X(a)}" y2="395" stroke="#fff" stroke-opacity=".45" stroke-width="2"/>`;
  s+=`<line x1="${X(0)}" y1="0" x2="${X(0)}" y2="600" stroke="#fff" stroke-width="6"/><line x1="${X(100)}" y1="0" x2="${X(100)}" y2="600" stroke="#fff" stroke-width="6"/><rect x="2" y="2" width="1196" height="596" fill="none" stroke="#fff" stroke-width="5"/></svg>`;
  for(let a=10;a<100;a+=10){ const n=a<=50?a:100-a, l=((10+a)/1.2).toFixed(3); s+=`<span class="ar-num" style="top:7%;left:${l}%">${n}</span><span class="ar-num" style="bottom:7%;left:${l}%">${n}</span>`; }
  return s; })();
const arX=a=>((10+Math.max(0,Math.min(100,a)))/1.2).toFixed(3)+'%';
/* (moved to app.js: shared with Home and Multiview) */
const arKey=x=>x.lg+'|'+x.g.id;
function arList(lg){
  const now=Date.now(), today=ymd(new Date()), fb=AR_KIND[lg]==='fb';
  return ((S.home.ev||{})[lg]||[]).filter(g=>cbKeep(lg,g)).filter(g=>g.state==='in'||ymd(g.date)===today||(g.state==='pre'&&g.date-now<(fb?36:20)*36e5)||(g.state==='post'&&now-g.date<20*36e5)).map(g=>({lg,g}));
}
function arGames(f){
  f=f||S.ar.f; const r={in:0,pre:1,post:2};
  let xs=[]; for(const lg of AR_LG) if(f==='all'||f===lg) xs=xs.concat(arList(lg));
  if(!xs.length&&f!=='all'){ xs=((S.home.ev||{})[f]||[]).filter(g=>cbKeep(f,g)&&g.state==='post').sort((a,b)=>b.date-a.date).slice(0,6).map(g=>({lg:f,g})); }
  return xs.sort((a,b)=>(r[a.g.state]??3)-(r[b.g.state]??3)||(a.g.state==='post'?b.g.date-a.g.date:a.g.date-b.g.date)||AR_LG.indexOf(a.lg)-AR_LG.indexOf(b.lg));
}
function arSel(){
  const [lg,id]=String(S.ar.sel||'').split('|');
  if(lg&&id){ const g=((S.home.ev||{})[lg]||[]).find(e=>e.id===id); if(g) return {lg,g}; }
  const xs=arGames(); return xs[0]||arGames('all')[0]||null;
}
async function loadArena(force){
  if(S.ar.flight&&!force) return; S.ar.flight=true; clearTimeout(S.ar.timer);
  const sel0=arSel(), selLg=sel0?sel0.lg:(S.ar.f!=='all'?S.ar.f:null), now=Date.now();
  await Promise.all(AR_LG.filter(inSeason).filter(lg=>force&&!S.ar.bAt[lg]||lg===selLg||now-(S.ar.bAt[lg]||0)>(((S.home.ev||{})[lg]||[]).some(g=>g.state==='in'&&cbKeep(lg,g))?11000:60000)).map(lg=>{ const L=LEAGUES[lg], d0=new Date(), y=new Date(d0); y.setDate(y.getDate()-1);
    const days=L.nav!=='day'?[null]:d0.getHours()<6?[ymd(y),ymd(d0)]:[ymd(d0)];   // Dec 22 2026: until 6 AM also ask for yesterday (ESPN refuses a date range), so a game still going past midnight stays in the Arena
    return Promise.all(days.map(dt=>{ const q=new URLSearchParams(L.params||{}); if(dt) q.set('dates',dt); return getJSON(API+L.path+'/scoreboard?'+q,15000).then(d=>d.events||[],()=>null); })).then(rs=>{ if(!rs[rs.length-1]) return; const seen=new Set(), ev=[];
      for(const e of rs.flatMap(r=>r||[])) if(!seen.has(e.id)){ seen.add(e.id); ev.push(e); }
      S.home.ev[lg]=d1Only(lg,ev.map(norm)); S.ar.bAt[lg]=Date.now(); if(S.home.at) S.home.at[lg]=S.home.tr[lg]=Date.now(); }); }));
  arRZ(); const x=arSel(); if(S.league==='arena') renderArena();
  if(x&&x.g.state!=='pre'){ const k=arKey(x), c=S.ar.sum[k];
    if(!c||x.g.state==='in'||Date.now()-c.t>10*60e3){ try{ const d=await getJSON(API+LEAGUES[x.lg].path+'/summary?event='+x.g.id,15000); S.ar.sum[k]=arParse(d,x.lg); S.ar.err=false; }catch(e){ S.ar.err=true; } } }
  S.ar.flight=false; S.ar.t=Date.now();
  if(S.league==='arena'){ renderArena(); const y=arSel(), anyLive=AR_LG.some(l=>((S.home.ev||{})[l]||[]).some(g=>g.state==='in'));
    S.ar.timer=setTimeout(()=>{ if(S.league==='arena'&&!document.hidden) loadArena(); }, y&&y.g.state==='in'||anyLive?12000:60000); }
}
document.addEventListener('visibilitychange',()=>{ if(!document.hidden&&S.league==='arena'&&Date.now()-S.ar.t>12000) loadArena(true); });
const arWPs=d=>(d.winprobability||[]).map(w=>{ let h=+w.homeWinPercentage; if(h<=1) h*=100; return {id:String(w.playId),h}; }).filter(w=>!isNaN(w.h)).map((w,i,L)=>{ const a=L[i-1], b=L[i+1];   // Dec 27 2026: ESPN's one-play glitches (96, 68, 96) are not swings
  return a&&b&&Math.abs(w.h-a.h)>12&&Math.abs(w.h-b.h)>12&&Math.abs(a.h-b.h)<6?{id:w.id,h:(a.h+b.h)/2}:w; });
function arParse(d,lg){
  const k=AR_KIND[lg], base={t:Date.now(),k,wp:arWPs(d),leaders:arLeadersOf(d),sp:arSPOf(d),box:((d.boxscore&&d.boxscore.teams)||[]).map(t=>({tid:String((t.team&&t.team.id)||''),s:Object.fromEntries((t.statistics||[]).map(z=>[z.name,z.displayValue]))}))};
  const tm=p=>p.team&&p.team.id!=null?String(p.team.id):null, q=p=>p.period&&p.period.number, clk=p=>(p.clock&&p.clock.displayValue)||'';
  if(k==='fb'){
    const dr=d.drives||{}, prev=dr.previous||[], cur=dr.current&&dr.current.plays&&dr.current.plays.length?dr.current:null;
    const sp=o=>o&&o.yardsToEndzone!=null&&o.team?{ytez:+o.yardsToEndzone,team:String(o.team.id),down:o.down,dist:o.distance,dd:o.downDistanceText||'',sdd:o.shortDownDistanceText||'',pt:o.possessionText||''}:null;
    const mp=p=>({id:String(p.id||''),txt:p.text||'',ty:(p.type&&p.type.text)||'',sy:+p.statYardage||0,s:sp(p.start),e:sp(p.end),q:q(p),clk:clk(p),sc:!!p.scoringPlay,to:!!p.isTurnover,as:p.awayScore,hs:p.homeScore});
    const md=x=>({id:String(x.id),ab:x.team&&(x.team.abbreviation||x.team.shortDisplayName)||'',tid:x.team&&String(x.team.id),res:x.displayResult||x.shortDisplayResult||'',desc:x.description||'',score:!!x.isScore,plays:(x.plays||[]).map(mp)});
    const drives=prev.map(md), c=cur?Object.assign(md(cur),{live:true}):null;
    if(c&&drives.length&&drives[drives.length-1].id===c.id) drives.pop();
    const tmo=[], seen=new Set();   // team timeouts, one per team and clock reading (ESPN sometimes logs one twice)
    for(const x of cur?[...prev,cur]:prev) for(const p of x.plays||[]){ if(!/^timeout$/i.test((p.type&&p.type.text)||'')) continue;
      const by=(p.teamParticipants||[]).find(t=>t.timeout), id=String((by&&by.id)||(p.start&&p.start.team&&p.start.team.id)||''), key=[id,q(p),clk(p)].join('|');
      if(id&&!seen.has(key)){ seen.add(key); tmo.push({id,q:q(p),clk:clk(p)}); } }
    return Object.assign(base,{drives,cur:c,tmo});
  }
  if(k==='bb'||k==='hk'){
    const plays=(d.plays||[]).map(p=>{ const c=p.coordinate||{}, ok=c.x!=null&&c.y!=null&&Math.abs(c.x)<1000&&Math.abs(c.y)<1000;
      return {id:String(p.id||''),txt:p.text||'',ty:(p.type&&p.type.text)||'',team:tm(p),x:ok?+c.x:null,y:ok?+c.y:null,shot:!!p.shootingPlay,made:!!p.scoringPlay,val:+p.scoreValue||0,pa:+p.pointsAttempted||0,q:q(p),qd:(p.period&&p.period.displayValue)||'',clk:clk(p),as:p.awayScore,hs:p.homeScore,str:p.strength&&p.strength.text||''}; });
    return Object.assign(base,{plays});
  }
  if(k==='sc'){
    const ev=(d.commentary||[]).map((c,i)=>{ const p=c.play||{}; return {id:String(p.id||'c'+i),txt:c.text||p.text||'',ty:(p.type&&p.type.text)||'',tn:p.team&&(p.team.displayName||p.team.name)||'',x:p.fieldPositionX,y:p.fieldPositionY,x2:p.fieldPosition2X,y2:p.fieldPosition2Y,min:(c.time&&c.time.displayValue)||clk(p),q:q(p),seq:+c.sequence||i}; });
    return Object.assign(base,{ev});
  }
  if(k==='bs'){
    const plays=(d.plays||[]).map(p=>({id:String(p.id||''),txt:p.text||'',ty:(p.type&&p.type.text)||'',half:(p.period&&p.period.type)||'',inn:q(p),ab:p.atBatId?String(p.atBatId):'',pc:p.pitchCoordinate&&p.pitchCoordinate.x!=null?{x:+p.pitchCoordinate.x,y:+p.pitchCoordinate.y}:null,
      hc:p.hitCoordinate&&p.hitCoordinate.x!=null?{x:+p.hitCoordinate.x,y:+p.hitCoordinate.y}:null,pt:p.pitchType&&(p.pitchType.abbreviation||p.pitchType.text)||'',ptn:p.pitchType&&p.pitchType.text||'',v:p.pitchVelocity,n:p.atBatPitchNumber,
      rc:p.resultCount||null,pid:(((p.participants||[]).find(a=>a.type==='pitcher')||{}).athlete||{}).id||'',outs:p.outs,traj:p.trajectory||'',st:p.summaryType||'',sc:!!p.scoringPlay,as:p.awayScore,hs:p.homeScore}));
    return Object.assign(base,{plays});
  }
  return base;
}
/* ---------- football ---------- */
const arNoBar=ty=>/kickoff|punt|field goal|extra point|two-point|timeout|end period|end of|two-minute|coin toss|official/i.test(ty);
function arKind(p){ const t=p.ty; if(/touchdown/i.test(t)) return 'td'; if(p.to||/interception|fumble/i.test(t)) return 'to'; if(/sack/i.test(t)) return 'sack'; if(/incompletion/i.test(t)) return 'inc'; if(/penalty/i.test(t)) return 'pen'; if(/pass/i.test(t)) return 'pass'; if(/rush/i.test(t)) return 'run'; return 'oth'; }
function arFieldHTML(x,sm){
  const g=x.g, A=g.away, H=g.home, aid=String(A.id), si=g.state==='in'?(g.situation||{}):{};
  const abs=(ytez,tid)=>String(tid)===aid?100-ytez:ytez, dirOf=tid=>String(tid)===aid?1:-1;
  const dv=sm&&sm.k==='fb'?(sm.cur||sm.drives[sm.drives.length-1]||null):null;
  const plays=dv?dv.plays:[];
  const pl=plays.filter(p=>p.s&&!arNoBar(p.ty));
  const n=pl.length, gap=n>1?Math.min(10,72/(n-1)):0;
  const COL={run:'#F5B544',pass:'#5CC8FF',inc:'#94A3B8',sack:'#F87171',td:'#22C55E',to:'#C084FC',pen:'#FACC15',oth:'#94A3B8'};
  const bars=pl.map((p,j)=>{ const k=arKind(p), d=dirOf(p.s.team), f=abs(p.s.ytez,p.s.team);
    let t=k==='td'?(d>0?100:0):k==='inc'?f:f+d*p.sy; t=Math.max(0,Math.min(100,t));
    const lo=Math.min(f,t), w=Math.abs(t-f)/1.2, top=(14+j*gap).toFixed(1)+'%', last=j===n-1, fwd=(t-f)*d>=0;
    const lb=k==='inc'?'inc':k==='td'?'TD':k==='to'?'TO':(p.sy>0?'+':'')+p.sy, right=fwd===(d>0);
    return `<i class="ar-bar${k==='inc'?' inc':''}${last?' last':''}" style="top:${top};left:${arX(lo)};width:${w.toFixed(3)}%;background:${COL[k]}"></i><i class="ar-dot${last?' last':''}" style="top:${top};left:${arX(t)};border-color:${COL[k]};background:${k==='inc'?'transparent':COL[k]}"></i><span class="ar-yl${last?' last':''}" style="top:${top};left:calc(${arX(t)} ${right?'+':'-'} 7px);transform:translate(${right?'0':'-100%'},-50%)">${lb}</span>`; }).join('');
  let ball=null, fd=null, poss=null;
  const pm=/^([A-Za-z&.]+)\s+(\d+)$/.exec(String(si.possessionText||'').trim());
  if(si.possession&&(pm||/^50$/.test(String(si.possessionText||'').trim()))){
    poss=String(si.possession); const pt=poss===aid?A:H; const n2=pm?+pm[2]:50, own=pm&&fbOwnSide(pm[1],pt,pt===A?H:A);
    ball=abs(pm?(own?100-n2:n2):50,poss);
    if(si.distance!=null&&si.down>0) fd=/goal/i.test(si.downDistanceText||si.shortDownDistanceText||'')?(dirOf(poss)>0?100:0):ball+dirOf(poss)*(+si.distance);   // Dec 15 2026 (the owner): & Goal = line to gain on the goal line
  } else if(plays.length){ const lp=plays[plays.length-1], k=arKind(lp);
    if(lp.e){ poss=lp.e.team; ball=k==='td'?(dirOf(lp.s?lp.s.team:poss)>0?100:0):abs(lp.e.ytez,lp.e.team);
      if(lp.e.down>0&&lp.e.dist!=null&&k!=='td'&&g.state==='in') fd=/goal/i.test(lp.e.sdd||lp.e.dd||'')?(dirOf(poss)>0?100:0):ball+dirOf(poss)*(+lp.e.dist); } }
  // Dec 15 2026 (the owner): ESPN's situation drops down & distance during timeouts, reviews and TV breaks: fall back to the
  // down and distance after the drive's last real play, so the yellow line stays on the field.
  if(fd==null&&ball!=null&&poss&&g.state==='in') for(let i=plays.length-1;i>=0;i--){ if(/timeout|end of|official/i.test(plays[i].ty||'')) continue; const e=plays[i].e; if(!e||!(e.down>0)||e.dist==null) continue;   // timeouts carry no real down: skip them
    if(String(e.team)===poss) fd=/goal/i.test(e.sdd||e.dd||'')?(dirOf(poss)>0?100:0):abs(e.ytez,e.team)+dirOf(poss)*(+e.dist);
    break; }
  if(fd!=null) fd=Math.max(0,Math.min(100,fd));
  const rz=ball!=null&&poss&&g.state==='in'&&(dirOf(poss)>0?ball>=80:ball<=20);
  const ez=(t,side)=>`<div class="ar-ez ${side}" style="background:${arCol(t.color)}"><span>${esc(t.abbr||'')}</span></div>`;
  const aria=g.state==='pre'?'Field before kickoff':`${poss?(poss===aid?A.short:H.short):''} ball${ball!=null?' near the '+(ball<50?A.abbr:H.abbr)+' '+Math.round(ball<50?ball:100-ball):''}. Drive chart: ${n} plays.`;
  return `<div class="ar-field fb" role="img" aria-label="${esc(aria)}">${AR_TURF}${ez(A,'l')}${ez(H,'r')}
    ${rz?`<i class="ar-rz" style="left:${dirOf(poss)>0?arX(80):arX(0)};width:${(20/1.2).toFixed(3)}%"></i>`:''}${bars}
    ${ball!=null?`<i class="ar-los" style="left:${arX(ball)}"></i>`:''}${fd!=null?`<i class="ar-fd" style="left:${arX(fd)}"></i>`:''}${ball!=null?`<i class="ar-ball" style="left:${arX(ball)}"></i>`:''}${arPreOv(x)}</div>
    <div class="ar-leg"><span><i style="background:#3B82F6"></i>Line of scrimmage</span><span><i style="background:#FACC15"></i>Line to gain</span><span><i style="background:#5CC8FF"></i>Pass</span><span><i style="background:#F5B544"></i>Run</span><span><i style="background:#F87171"></i>Sack</span><span><i style="background:#C084FC"></i>Turnover</span><span class="mu">${esc(A.abbr||'')} drives → · ← ${esc(H.abbr||'')}</span></div>`;
}
const arPreOv=x=>x.g.state==='pre'?`<div class="ar-pre"><b>${AR_START[AR_KIND[x.lg]]} ${esc(nxDay(x.g.date)+nxTime(x.g.date))}</b><span>This fills in once the game starts.</span></div>`:'';
/* ---------- marker helpers (SVG) ---------- */
const arDot=(cx,cy,r,col,filled,extra,title)=>`<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${r}" style="fill:${filled?col:'none'};stroke:${filled?'#fff':col}" stroke-width="${filled?r*0.28:r*0.35}" ${extra||''}>${title?`<title>${esc(title)}</title>`:''}</circle>`;
const arTeamLeg=(g,ac,extra)=>`<div class="ar-leg"><span><i class="c" style="background:${ac.a}"></i>${esc(g.away.abbr||'')}</span><span><i class="c" style="background:${ac.h}"></i>${esc(g.home.abbr||'')}</span><span><i class="c f"></i>${extra&&extra[0]||'Made'}</span><span><i class="c o"></i>${extra&&extra[1]||'Missed'}</span>${extra&&extra[2]?`<span class="mu">${extra[2]}</span>`:''}</div>`;
/* ---------- basketball ---------- */
/* Dec 16 2026 (the owner): the court got a real look. Hardwood floor, painted keys and center circle in the home team's
   color, a team-colored apron with the shooting directions, made shots as filled discs and misses as an X in team
   colors, and a Hot zones view: paint, mid-range and 3s per team, shaded against the league's usual FG%. */
const arFT=p=>/free ?throw/i.test(p.ty)||/free throw/i.test(p.txt)||p.pa===1;   // college tags every free throw 'MadeFreeThrow', made or not
const arZone=(p,college)=>{ if(p.pa===3||/three point|3-pt|3pt/i.test(p.txt)) return 't'; const w=college?6:8; return Math.abs(p.x-25)<=w&&p.y<=19?'p':'m'; };
const AR_ZAVG={nba:{p:.58,m:.42,t:.36},cbb:{p:.55,m:.37,t:.34}};
function arZoneStats(shots,college){ const z={p:[0,0],m:[0,0],t:[0,0]}; for(const p of shots){ const k=arZone(p,college); z[k][1]++; if(p.made) z[k][0]++; } return z; }
function arCourtGeo(college){
  const ky=college?[190,120]:[170,160];
  const three=college?'M0 33.5 L99.3 33.5 A221.5 221.5 0 0 1 99.3 466.5 L0 466.5':'M0 30 L142 30 A237.5 237.5 0 0 1 142 470 L0 470';
  return {ky,three};
}
function arCourtSVG(college,logo){
  const {ky,three}=arCourtGeo(college);
  const half=`<rect x="0" y="${ky[0]}" width="190" height="${ky[1]}" class="pt"/><circle cx="190" cy="250" r="60" class="ftc"/><rect x="0" y="${ky[0]}" width="190" height="${ky[1]}"/><path d="${three}"/><path d="M52.5 210 A40 40 0 0 1 52.5 290"/><line x1="40" y1="220" x2="40" y2="280" class="bd"/><circle cx="52.5" cy="250" r="7.5" class="hp"/>`;
  const wood=`<defs><pattern id="arWood" width="940" height="56" patternUnits="userSpaceOnUse"><rect width="940" height="56" class="w0"/><rect y="0" width="940" height="14" class="w1"/><rect y="28" width="940" height="14" class="w2"/><path d="M0 14H940M0 28H940M0 42H940" class="ws"/><path d="M180 0V14M610 14V28M330 28V42M820 42V56M90 42V56M470 0V14" class="ws"/></pattern><radialGradient id="arSheen" cx="50%" cy="45%" r="65%"><stop offset="0" stop-color="#fff" stop-opacity=".16"/><stop offset="1" stop-color="#000" stop-opacity=".18"/></radialGradient><clipPath id="arCC"><circle cx="470" cy="250" r="58"/></clipPath></defs>`;
  return `${wood}<rect x="-44" y="-34" width="1028" height="568" rx="10" class="ap"/><rect x="0" y="0" width="940" height="500" fill="url(#arWood)"/><rect x="0" y="0" width="940" height="500" fill="url(#arSheen)"/><circle cx="470" cy="250" r="60" class="cc"/>${logo?`<image href="${esc(logo)}" x="422" y="202" width="96" height="96" clip-path="url(#arCC)" class="clg"/>`:''}<g class="ln">${half}<g transform="translate(940 500) rotate(180)">${half}</g><line x1="470" y1="0" x2="470" y2="500"/><circle cx="470" cy="250" r="60"/><rect x="0" y="0" width="940" height="500"/></g>`;
}
function arZonesSVG(x,shots){
  const g=x.g, college=x.lg==='cbb', aid=String(g.away.id), {ky,three}=arCourtGeo(college), avg=AR_ZAVG[college?'cbb':'nba'];
  const side=(tid,flip)=>{ const z=arZoneStats(shots.filter(p=>p.team===tid),college);
    const tone=(k)=>{ const [m,a]=z[k]; if(a<5) return 'zn'; const d=m/a-avg[k]; return d>=.05?'zh':d<=-.05?'zc':'zn'; };
    const inside=`${three} Z`, key=`M0 ${ky[0]}h190v${ky[1]}h-190Z`;
    const lab=(k,cx,cy,nm)=>{ const [m,a]=z[k]; return `<g class="zl" transform="translate(${cx} ${cy})${flip?' rotate(180)':''}"><rect x="-86" y="-62" width="172" height="124" rx="18"/><text y="-26" class="zn1">${nm}</text><text y="18" class="zn2">${m}/${a}</text><text y="50" class="zn3">${a?Math.round(m/a*100)+'%':'—'}</text></g>`; };
    const body=`<path d="M0 0H470V500H0Z ${inside}" fill-rule="evenodd" class="${tone('t')}"/><path d="${inside} ${key}" fill-rule="evenodd" class="${tone('m')}"/><path d="${key}" class="${tone('p')}"/>${lab('m',92,96,'MID')}${lab('p',105,250,'PAINT')}${lab('t',375,250,'3PT')}`;
    return flip?`<g transform="translate(940 500) rotate(180)">${body}</g>`:body; };
  const hid=String(g.home.id);
  return `<g class="zones">${S.ar.sf!=='a'?side(hid,false):''}${S.ar.sf!=='h'?side(aid,true):''}</g>`;
}
function arBBHTML(x,sm){
  const g=x.g, aid=String(g.away.id), zones=S.ar.bv==='z';
  const shots=sm&&sm.k==='bb'?sm.plays.filter(p=>p.shot&&p.x!=null&&!arFT(p)&&arF(p.team===aid?'a':'h',p.q)):[];
  const last=shots.length?shots[shots.length-1].id:null;
  const m=zones?'':shots.map(p=>{ const away=p.team===aid, X=away?940-p.y*10:p.y*10, Y=away?500-p.x*10:p.x*10, col=away?'var(--ca)':'var(--ch)', l=p.id===last, r=l?13:9.5, t=`<title>${esc(p.txt)}</title>`;
    const ring=l?`<circle cx="${X.toFixed(1)}" cy="${Y.toFixed(1)}" r="${r+9}" class="lr" style="stroke:${col}"/>`:'';
    if(p.made) return `<g${l?' class="ar-new"':''}>${ring}<circle cx="${X.toFixed(1)}" cy="${Y.toFixed(1)}" r="${r}" class="mk" style="fill:${col}"/>${t}</g>`;
    const s=r*0.78, d=`M${(X-s).toFixed(1)} ${(Y-s).toFixed(1)}L${(X+s).toFixed(1)} ${(Y+s).toFixed(1)}M${(X-s).toFixed(1)} ${(Y+s).toFixed(1)}L${(X+s).toFixed(1)} ${(Y-s).toFixed(1)}`;
    return `<g${l?' class="ar-new"':''}>${ring}<path d="${d}" class="mx0"/><path d="${d}" class="mx" style="stroke:${col}"/>${t}</g>`; }).join('');
  const lab=`<text x="235" y="524" class="tl">◀ ${esc(g.home.abbr||'')} shoots</text><text x="705" y="524" class="tl">${esc(g.away.abbr||'')} shoots ▶</text>`;
  const leg=`<div class="ar-leg"><span><i class="c" style="background:var(--ca)"></i>${esc(g.away.abbr||'')}</span><span><i class="c" style="background:var(--ch)"></i>${esc(g.home.abbr||'')}</span>${zones?`<span><i class="c zh"></i>Hot · above league avg</span><span><i class="c zc"></i>Cold · below</span><span><i class="c zg"></i>Near avg or few shots</span>`:`<span><i class="c f"></i>Made</span><span><b class="xk">✕</b>Missed</span>`}<span class="mu">Free throws not shown</span></div>`;
  return `<div class="ar-surf bb${zones?' zv':''}"><svg viewBox="-44 -34 1028 568" role="img" aria-label="${zones?'Hot zones':'Shot chart'}: ${shots.length} shots">${arCourtSVG(x.lg==='cbb',g.home.logo)}${zones?arZonesSVG(x,shots):m}${lab}</svg>${arPreOv(x)}</div>${leg}`;
}
function arBBStats(g,sm,college){
  if(!sm||sm.k!=='bb') return ''; const aid=String(g.away.id), hid=String(g.home.id);
  const st=tid=>{ const s=sm.plays.filter(p=>p.shot&&p.team===tid&&!arFT(p)), m=s.filter(p=>p.made), t3=s.filter(p=>p.pa===3||/three point/i.test(p.txt)), m3=t3.filter(p=>p.made), ft=sm.plays.filter(p=>p.team===tid&&arFT(p)), mft=ft.filter(p=>p.made);
    const z=arZoneStats(s.filter(p=>p.x!=null),college); return {fg:`${m.length}-${s.length}`,fgp:s.length?Math.round(m.length/s.length*100)+'%':'—',t3:`${m3.length}-${t3.length}`,ft:`${mft.length}-${ft.length}`,pt:`${z.p[0]}-${z.p[1]}`,md:`${z.m[0]}-${z.m[1]}`}; };
  const a=st(aid), h=st(hid);
  // current scoring run: points since the other team last scored
  let run=null; const sc=sm.plays.filter(p=>p.made&&p.val>0);
  if(sc.length){ const lt=sc[sc.length-1].team; let pts=0, opp=0, i=sc.length-1; while(i>=0&&sc[i].team===lt){ pts+=sc[i].val; i--; }
    if(pts>=6) run={t:lt===aid?g.away.abbr:g.home.abbr,pts}; }
  const row=(l,va,vh)=>`<tr><th>${l}</th><td class="mono">${va}</td><td class="mono">${vh}</td></tr>`;
  return `<section class="nx-card ar-st"><div class="ar-h"><span>Shooting (from the play by play)</span>${run?`<em class="hot">${esc(run.t)} ${run.pts}-0 run</em>`:''}</div><table><thead><tr><th></th><th>${esc(g.away.abbr||'')}</th><th>${esc(g.home.abbr||'')}</th></tr></thead><tbody>${row('Field goals',a.fg,h.fg)}${row('FG %',a.fgp,h.fgp)}${row('In the paint',a.pt,h.pt)}${row('Mid-range',a.md,h.md)}${row('3-pointers',a.t3,h.t3)}${row('Free throws',a.ft,h.ft)}</tbody></table></section>`;
}
/* ---------- hockey ---------- */
/* Dec 16 2026 (the owner): the rink got the basketball treatment. Boards in the home team's color, nets and painted creases,
   the home logo in center ice, shots in team colors (on goal = disc, missed = X, blocked = small faded ring, goal = star),
   and a Danger zones view: each team's attempts and goals from the slot ("home plate": goal posts, faceoff dots, top of
   the circles), the perimeter and the point. NHL coordinates are feet from center ice, goal lines at x = +-89. */
const arInSlot=(X,Y)=>X>=54&&X<=89&&Math.abs(Y)<=(X<=69?22:22-(X-69)*0.95);
const arHKZone=(X,Y)=>arInSlot(X,Y)?'s':X<54?'p':'r';
function arHKNorm(p,aid){ const away=p.team===aid; let X=p.x, Y=p.y; if((away&&X<0)||(!away&&X>0)){ X=-X; Y=-Y; } return {away,X,Y}; }   // away attacks right (X > 0), home left
function arRinkSVG(logo){
  const fo=(cx,cy)=>`<circle cx="${cx}" cy="${cy}" r="150" class="rd"/><circle cx="${cx}" cy="${cy}" r="10" class="rdf"/><path d="M${cx-28} ${cy-150}v-22M${cx+28} ${cy-150}v-22M${cx-28} ${cy+150}v22M${cx+28} ${cy+150}v22" class="rd"/>`;
  const nz=(cx,cy)=>`<circle cx="${cx}" cy="${cy}" r="10" class="rdf"/>`;
  const net=(x,dir)=>`<path d="M${x} 395 h${dir*-30} a12 12 0 0 ${dir>0?0:1} ${dir*-12} 12 v36 a12 12 0 0 ${dir>0?0:1} ${dir*12} 12 h${dir*30}" class="net"/>`;
  return `<defs><radialGradient id="arIce" cx="50%" cy="40%" r="70%"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#DCE7F1"/></radialGradient><clipPath id="arRC"><rect x="5" y="5" width="1990" height="840" rx="280"/></clipPath><clipPath id="arCI"><circle cx="1000" cy="425" r="140"/></clipPath></defs>
  <rect x="-40" y="-40" width="2080" height="930" rx="320" class="bdc"/><rect x="5" y="5" width="1990" height="840" rx="280" fill="url(#arIce)"/>${logo?`<image href="${esc(logo)}" x="880" y="305" width="240" height="240" clip-path="url(#arCI)" class="clg"/>`:''}
  <g class="rk"><line x1="110" y1="30" x2="110" y2="820" class="rd"/><line x1="1890" y1="30" x2="1890" y2="820" class="rd"/><line x1="750" y1="5" x2="750" y2="845" class="bl"/><line x1="1250" y1="5" x2="1250" y2="845" class="bl"/><line x1="1000" y1="5" x2="1000" y2="845" class="rdw"/><circle cx="1000" cy="425" r="150" class="bl2"/><circle cx="1000" cy="425" r="10" class="bld"/>${fo(310,205)}${fo(310,645)}${fo(1690,205)}${fo(1690,645)}${nz(800,205)}${nz(800,645)}${nz(1200,205)}${nz(1200,645)}<path d="M110 365 A60 60 0 0 1 110 485" class="cr"/><path d="M1890 365 A60 60 0 0 0 1890 485" class="cr"/>${net(110,1)}${net(1890,-1)}<rect x="5" y="5" width="1990" height="840" rx="280" class="bd"/></g>`;
}
function arHKZoneStats(ev,aid,tid){ const z={s:[0,0,0],r:[0,0,0],p:[0,0,0]};   // [attempts, on goal, goals]
  for(const p of ev){ if(p.team!==tid) continue; const {X,Y}=arHKNorm(p,aid), k=arHKZone(Math.abs(X),X<0?-Y:Y); z[k][0]++; if(/^(shot|goal)/i.test(p.ty)) z[k][1]++; if(/^goal/i.test(p.ty)) z[k][2]++; }
  return z; }
function arHKZonesSVG(x,ev){
  const g=x.g, aid=String(g.away.id), hid=String(g.home.id);
  const end=(tid,right)=>{ const z=arHKZoneStats(ev,aid,tid), tot=Math.max(1,z.s[0]+z.r[0]+z.p[0]), col=right?'var(--ca)':'var(--ch)';
    const P=(X,Y)=>`${((right?X:-X)+100)*10} ${(42.5-(right?Y:-Y))*10}`;
    const slot=`M${P(89,3)}L${P(69,22)}L${P(54,22)}L${P(54,-22)}L${P(69,-22)}L${P(89,-3)}Z`;
    const pt=right?`M1250 0H1540V850H1250Z`:`M460 0H750V850H460Z`, rest=right?`M1540 0H2000V850H1540Z`:`M0 0H460V850H0Z`;
    const op=k=>(0.18+0.6*z[k][0]/tot).toFixed(2);
    const lab=(k,X,Y,nm)=>{ const [a,s,gl]=z[k], c=P(X,Y).split(' '); return `<g class="zl" transform="translate(${c[0]} ${c[1]})"><rect x="-150" y="-100" width="300" height="200" rx="34"/><text y="-44" class="zn1">${nm}</text><text y="30" class="zn2">${a}</text><text y="82" class="zn3">${gl?`${gl} goal${gl>1?'s':''}`:`${s} on goal`}</text></g>`; };
    return `<g clip-path="url(#arRC)"><path d="${rest} ${slot}" fill-rule="evenodd" style="fill:${col};fill-opacity:${op('r')}"/><path d="${pt}" style="fill:${col};fill-opacity:${op('p')}"/><path d="${slot}" style="fill:${col};fill-opacity:${op('s')}" class="zs"/></g>${lab('s',73,0,'SLOT')}${lab('r',77,-29,'PERIMETER')}${lab('p',40,0,'POINT')}`; };
  return `<g class="zones">${S.ar.sf!=='a'?end(hid,false):''}${S.ar.sf!=='h'?end(aid,true):''}</g>`;
}
function arHKHTML(x,sm){
  const g=x.g, aid=String(g.away.id), zones=S.ar.hv==='z', ev=sm&&sm.k==='hk'?sm.plays.filter(p=>p.x!=null&&/^(shot|goal|missed|blocked)/i.test(p.ty)&&arF(p.team===aid?'a':'h',p.q)):[];
  const last=ev.length?ev[ev.length-1].id:null;
  const m=zones?'':ev.map(p=>{ const {away,X,Y}=arHKNorm(p,aid);
    const cx=(X+100)*10, cy=(42.5-Y)*10, col=away?'var(--ca)':'var(--ch)', goal=/^goal/i.test(p.ty), l=p.id===last, t=`<title>${esc(p.txt)}</title>`;
    const ring=l?`<circle cx="${cx}" cy="${cy}" r="${goal?40:30}" class="lr" style="stroke:${col}"/>`:'';
    let mk;
    if(goal){ const R=30, pts=Array.from({length:10},(_,i)=>{ const r=i%2?R*0.45:R, a=-Math.PI/2+i*Math.PI/5; return `${(cx+r*Math.cos(a)).toFixed(1)},${(cy+r*Math.sin(a)).toFixed(1)}`; }).join(' ');
      mk=`<circle cx="${cx}" cy="${cy}" r="34" class="gk" style="fill:${col}"/><polygon points="${pts}" class="gs"/>`; }
    else if(/^blocked/i.test(p.ty)) mk=`<circle cx="${cx}" cy="${cy}" r="11" class="bk" style="stroke:${col}"/>`;
    else if(/^missed/i.test(p.ty)){ const s=13, d=`M${cx-s} ${cy-s}L${cx+s} ${cy+s}M${cx-s} ${cy+s}L${cx+s} ${cy-s}`; mk=`<path d="${d}" class="mx0"/><path d="${d}" class="mx" style="stroke:${col}"/>`; }
    else mk=`<circle cx="${cx}" cy="${cy}" r="${l?20:16}" class="mk" style="fill:${col}"/>`;
    return `<g${l?' class="ar-new"':''}>${ring}${mk}${t}</g>`; }).join('');
  const lab=`<text x="500" y="890" class="tl">◀ ${esc(g.home.abbr||'')} shoots</text><text x="1500" y="890" class="tl">${esc(g.away.abbr||'')} shoots ▶</text>`;
  const leg=zones?`<span class="mu">Darker = more of that team's attempts. Big number = shot attempts.</span>`:`<span><i class="c f"></i>On goal</span><span><b class="xk">✕</b>Missed</span><span><i class="c o"></i>Blocked</span><span><b class="xk">★</b>Goal</span>`;
  return `<div class="ar-surf hk${zones?' zv':''}"><svg viewBox="-40 -40 2080 960" role="img" aria-label="${zones?'Danger zones':'Rink'}: ${ev.length} shot attempts">${arRinkSVG(g.home.logo)}${zones?arHKZonesSVG(x,ev):m}${lab}</svg>${arPreOv(x)}</div><div class="ar-leg"><span><i class="c" style="background:var(--ca)"></i>${esc(g.away.abbr||'')}</span><span><i class="c" style="background:var(--ch)"></i>${esc(g.home.abbr||'')}</span>${leg}</div>`;
}
function arHKStats(g,sm){
  if(!sm||sm.k!=='hk') return ''; const aid=String(g.away.id), hid=String(g.home.id);
  const c=(tid,re)=>sm.plays.filter(p=>p.team===tid&&re.test(p.ty)).length;
  const sog=t=>c(t,/^(shot|goal)/i), att=t=>c(t,/^(shot|goal|missed|blocked)/i), pim=t=>sm.plays.filter(p=>p.team===t&&!/^(shot|goal|missed|blocked|face off|hit|giveaway|takeaway|stoppage|period)/i.test(p.ty)&&/minutes|penalty|tripping|slashing|hooking|holding|interference|roughing|high-sticking|boarding|cross-checking|fighting|delay|too many/i.test(p.ty+' '+p.txt)).length;
  const slot=t=>{ const z=arHKZoneStats(sm.plays.filter(p=>p.x!=null&&/^(shot|goal|missed|blocked)/i.test(p.ty)),aid,t); return `${z.s[0]} (${z.s[2]} G)`; };
  const goals=sm.plays.filter(p=>/^goal/i.test(p.ty)), lg=goals[goals.length-1];
  const row=(l,va,vh)=>`<tr><th>${l}</th><td class="mono">${va}</td><td class="mono">${vh}</td></tr>`;
  return `<section class="nx-card ar-st"><div class="ar-h"><span>Shots (from the play by play)</span>${lg&&lg.str&&!/even/i.test(lg.str)?`<em>last goal: ${esc(lg.str)}</em>`:''}</div><table><thead><tr><th></th><th>${esc(g.away.abbr||'')}</th><th>${esc(g.home.abbr||'')}</th></tr></thead><tbody>${row('Shots on goal',sog(aid),sog(hid))}${row('Shot attempts',att(aid),att(hid))}${row('From the slot',slot(aid),slot(hid))}${row('Hits',c(aid,/^hit/i),c(hid,/^hit/i))}${row('Penalties',pim(aid),pim(hid))}</tbody></table></section>`;
}
/* ---------- soccer ---------- */
/* Dec 16 2026 (the owner): nets behind the goal lines, a home-colored border, the home crest in the center circle. Shot
   markers are sized by where they came from (6-yard box biggest, then the penalty box, then outside), corners are off
   by default (Corners switch), and every shot on target gets a faint line to the spot ESPN says it reached. ESPN
   gives only the side-to-side spot in the goal, not the height, so there is no goal-mouth view. */
const arSCZone=(x,y)=>x>=94.8&&y>=36.5&&y<=63.5?6:x>=84.3&&y>=20.4&&y<=79.6?18:0;   // ESPN 0-100 both ways, attacking toward x = 100
function arPitchSVG(logo){
  const half=`<rect x="0" y="138.5" width="165" height="403"/><rect x="0" y="248.5" width="55" height="183"/><circle cx="110" cy="340" r="3" class="f"/><path d="M165 266.9 A91.5 91.5 0 0 1 165 413.1"/><line x1="0" y1="303.4" x2="0" y2="376.6" class="gp"/><path d="M0 303.4 h-22 v73.2 h22" class="net"/><path d="M0 2 m0 10 a10 10 0 0 0 10 -10M0 678 m0 -10 a10 10 0 0 1 10 10"/>`;
  let st=''; for(let i=0;i<10;i++) st+=`<rect x="${i*105}" y="0" width="105" height="680" fill="${i%2?'#2A7530':'#2E7D32'}"/>`;
  return `<defs><clipPath id="arPC"><circle cx="525" cy="340" r="88"/></clipPath></defs><rect x="-36" y="-28" width="1122" height="736" rx="14" class="ap"/>${st}${logo?`<image href="${esc(logo)}" x="465" y="280" width="120" height="120" clip-path="url(#arPC)" class="clg"/>`:''}<g class="pl">${half}<g transform="translate(1050 680) rotate(180)">${half}</g><line x1="525" y1="0" x2="525" y2="680"/><circle cx="525" cy="340" r="91.5"/><circle cx="525" cy="340" r="3" class="f"/><rect x="2" y="2" width="1046" height="676"/></g>`;
}
function arSCHTML(x,sm){
  const g=x.g, isHome=tn=>teamIs(tn,g.home)||(!!tn&&(nrm(g.home.full)===nrm(tn))), isAway=tn=>teamIs(tn,g.away)||(!!tn&&(nrm(g.away.full)===nrm(tn))), cor=S.ar.scc==='on';
  const ev=sm&&sm.k==='sc'?sm.ev.filter(e=>e.x!=null&&e.y!=null&&(cor?/goal|shot|corner/i:/goal|shot/i).test(e.ty)&&!/disallow|cancel/i.test(e.ty)&&arF(isHome(e.tn)?'h':isAway(e.tn)?'a':'x',e.q)):[];
  const lastId=ev.filter(e=>!/corner/i.test(e.ty)).slice(-1).map(e=>e.id)[0];
  const m=ev.map(e=>{ let home=isHome(e.tn); if(!home&&!isAway(e.tn)) return ''; const og=/own goal/i.test(e.ty);   // ESPN files an own goal under the team it counts for
    const X=home?e.x*10.5:(100-e.x)*10.5, Y=home?e.y*6.8:(100-e.y)*6.8, col=home?'var(--ch)':'var(--ca)', goal=/goal/i.test(e.ty), on=goal||/on target/i.test(e.ty), l=e.id===lastId, t=`<title>${esc(e.txt)}</title>`;
    if(/corner/i.test(e.ty)) return `<path d="M${X.toFixed(1)} ${(Y-9).toFixed(1)} L${(X+8).toFixed(1)} ${(Y+6).toFixed(1)} L${(X-8).toFixed(1)} ${(Y+6).toFixed(1)} Z" style="fill:${col}" opacity=".75">${t}</path>`;
    const z=og?6:arSCZone(+e.x,+e.y), r=z===6?14:z===18?11:8;
    const end=on&&e.x2!=null?(()=>{ const X2=home?e.x2*10.5:(100-e.x2)*10.5, Y2=home?(e.y2??50)*6.8:(100-(e.y2??50))*6.8; return `<line x1="${X.toFixed(1)}" y1="${Y.toFixed(1)}" x2="${X2.toFixed(1)}" y2="${Y2.toFixed(1)}" class="${goal?'sl g':'sl'}"/>`; })():'';
    const ring=l?`<circle cx="${X.toFixed(1)}" cy="${Y.toFixed(1)}" r="${(goal?17:r)+9}" class="lr" style="stroke:${col}"/>`:'';
    let mk;
    if(goal) mk=`<circle cx="${X.toFixed(1)}" cy="${Y.toFixed(1)}" r="17" class="mk" style="fill:${col}"/><text x="${X.toFixed(1)}" y="${(Y+6).toFixed(1)}" class="gl">${og?'OG':'G'}</text>`;
    else if(/blocked/i.test(e.ty)){ const s=r*0.7, d=`M${(X-s).toFixed(1)} ${(Y-s).toFixed(1)}L${(X+s).toFixed(1)} ${(Y+s).toFixed(1)}M${(X-s).toFixed(1)} ${(Y+s).toFixed(1)}L${(X+s).toFixed(1)} ${(Y-s).toFixed(1)}`; mk=`<path d="${d}" class="mx0"/><path d="${d}" class="mx" style="stroke:${col}"/>`; }
    else mk=on?`<circle cx="${X.toFixed(1)}" cy="${Y.toFixed(1)}" r="${r}" class="mk" style="fill:${col}"/>`:`<circle cx="${X.toFixed(1)}" cy="${Y.toFixed(1)}" r="${r}" class="of" style="stroke:${col}"/>`;
    return `<g${l?' class="ar-new"':''}>${end}${ring}${mk}${t}</g>`; }).join('');
  const lab=`<text x="262" y="700" class="tl">◀ ${esc(g.away.abbr||'')} attacks</text><text x="788" y="700" class="tl">${esc(g.home.abbr||'')} attacks ▶</text>`;
  return `<div class="ar-surf sc"><svg viewBox="-36 -28 1122 736" role="img" aria-label="Pitch: ${ev.length} shots${cor?', goals and corners':' and goals'}">${arPitchSVG(g.home.logo)}${m}${lab}</svg>${arPreOv(x)}</div><div class="ar-leg"><span><i class="c" style="background:var(--ca)"></i>${esc(g.away.abbr||'')}</span><span><i class="c" style="background:var(--ch)"></i>${esc(g.home.abbr||'')}</span><span><i class="c f"></i>On target</span><span><i class="c o"></i>Off target</span><span><b class="xk">✕</b>Blocked</span>${cor?'<span>▲ Corner</span>':''}<span>G = goal</span><span class="mu">Bigger dot = closer in (6-yard box, then the penalty box)</span></div>`;
}
function arSCStats(g,sm){
  if(!sm||sm.k!=='sc') return '';
  const side=tn=>teamIs(tn,g.away)||nrm(g.away.full)===nrm(tn)?'a':teamIs(tn,g.home)||nrm(g.home.full)===nrm(tn)?'h':null;
  const c=(s,re)=>sm.ev.filter(e=>side(e.tn)===s&&re.test(e.ty)&&!/cancel|disallow/i.test(e.ty)).length;
  const row=(l,re)=>`<tr><th>${l}</th><td class="mono">${c('a',re)}</td><td class="mono">${c('h',re)}</td></tr>`;
  const box=t=>sm.ev.filter(e=>side(e.tn)===t&&/shot|goal/i.test(e.ty)&&!/own goal|cancel|disallow/i.test(e.ty)&&e.x!=null&&arSCZone(+e.x,+e.y)>0).length;
  return `<section class="nx-card ar-st"><div class="ar-h"><span>Match stats (from the commentary)</span></div><table><thead><tr><th></th><th>${esc(g.away.abbr||'')}</th><th>${esc(g.home.abbr||'')}</th></tr></thead><tbody>${row('Shots',/shot|^goal/i)}${row('On target',/on target|^goal/i)}<tr><th>Shots in the box</th><td class="mono">${box('a')}</td><td class="mono">${box('h')}</td></tr>${row('Corners',/corner/i)}<tr><th>Fouls</th><td class="mono">${sm.ev.filter(e=>side(e.tn)==='a'&&/^foul by/i.test(e.txt)).length}</td><td class="mono">${sm.ev.filter(e=>side(e.tn)==='h'&&/^foul by/i.test(e.txt)).length}</td></tr>${row('Yellow cards',/yellow/i)}${row('Red cards',/red card/i)}</tbody></table></section>`;
}
/* ---------- baseball ---------- */
const AR_PITCH={ball:'#4ADE80',strike:'#F87171',foul:'#FBBF24',play:'#5CC8FF'};
const arPK=ty=>/foul/i.test(ty)?'foul':/^ball|hit by pitch/i.test(ty)?'ball':/strike/i.test(ty)?'strike':'play';
function arBSHTML(x,sm){
  const g=x.g, si=g.state==='in'?(g.situation||{}):{}, P=sm&&sm.k==='bs'?sm.plays:[];
  // batted balls: the "Ball In Play" pitch record carries the result type and hit spot
  const bip=P.filter(p=>p.hc&&/ball in play/i.test(p.txt)&&arF(/top/i.test(p.half)?'a':'h',0)), lastB=bip.length?bip[bip.length-1].id:null;
  const hits=bip.map(p=>{ const away=/top/i.test(p.half), col=away?'var(--ca)':'var(--ch)', hit=/single|double|triple|home run/i.test(p.ty), hr=/home run/i.test(p.ty), l=p.id===lastB;
    return arDot(p.hc.x,p.hc.y,hr?7:l?6:4.5,col,hit,l?'class="ar-new"':'',`${p.ty}`)+(hr?`<text x="${p.hc.x}" y="${p.hc.y+2.6}" class="gl s">HR</text>`:''); }).join('');
  const on=b=>!!si[b];
  const base=(cx,cy,b)=>`<rect x="${cx-5}" y="${cy-5}" width="10" height="10" transform="rotate(45 ${cx} ${cy})" class="${on(b)?'bon':'b'}"/>`;
  const dia=`<svg viewBox="0 0 250 215" role="img" aria-label="Spray chart: ${bip.length} balls in play"><path d="M125 208 L1.3 84.3 A175 175 0 0 1 248.7 84.3 Z" class="og"/><circle cx="125" cy="181" r="44" class="dirt"/><path d="M125 208 L152 181 L125 154 L98 181 Z" class="ig"/><line x1="125" y1="208" x2="0" y2="83" class="fl"/><line x1="125" y1="208" x2="250" y2="83" class="fl"/><circle cx="125" cy="181" r="3.5" class="mound"/>${base(152,181,'onFirst')}${base(125,154,'onSecond')}${base(98,181,'onThird')}<path d="M121 206 L129 206 L129 209 L125 212 L121 209 Z" class="hp"/>${hits}</svg>`;
  // current at-bat pitches
  const pit=P.filter(p=>p.pc&&p.ab&&/^pitch \d/i.test(p.txt)); const ab=pit.length?pit[pit.length-1].ab:null, cur=ab?pit.filter(p=>p.ab===ab):[];
  const pmode=S.ar.zm==='p', lastP=pit[pit.length-1], pg=pmode&&lastP&&lastP.pid?pit.filter(p=>p.pid===lastP.pid):[];
  const pz=pmode?pg.map(p=>`<circle cx="${p.pc.x}" cy="${p.pc.y}" r="4.2" fill="${AR_PITCH[arPK(p.ty)]}" fill-opacity=".78" stroke="#0A0F1C" stroke-width=".8"><title>${esc(`${p.ptn||''} ${p.v?p.v+' mph':''} · ${p.ty}`)}</title></circle>`).join(''):cur.map((p,i)=>{ const k=arPK(p.ty); return `<circle cx="${p.pc.x}" cy="${p.pc.y}" r="7" fill="${AR_PITCH[k]}" stroke="#0A0F1C" stroke-width="1.2"><title>${esc(`${i+1}: ${p.ptn||''} ${p.v?p.v+' mph':''} · ${p.ty}`)}</title></circle><text x="${p.pc.x}" y="${p.pc.y+3}" class="pn">${i+1}</text>`; }).join('');
  let grid=''; for(let i=1;i<3;i++){ grid+=`<line x1="${87+i*61/3}" y1="146" x2="${87+i*61/3}" y2="200" class="zg"/><line x1="87" y1="${146+i*54/3}" x2="148" y2="${146+i*54/3}" class="zg"/>`; }
  const zone=`<svg viewBox="40 105 156 150" role="img" aria-label="Strike zone: ${pmode?pg.length+' pitches by this pitcher':cur.length+' pitches this at-bat'}"><rect x="40" y="105" width="156" height="150" class="zbg"/>${grid}<rect x="87" y="146" width="61" height="54" class="zb"/><path d="M104 240 L131 240 L131 245 L117.5 251 L104 245 Z" class="hp"/>${pz}</svg>`;
  const lp=cur[cur.length-1];
  const balls=si.balls!=null?si.balls:(lp&&lp.rc?lp.rc.balls:null), strikes=si.strikes!=null?si.strikes:(lp&&lp.rc?lp.rc.strikes:null), outs=si.outs!=null?si.outs:(lp?lp.outs:null);
  const dots=(n,max,cls)=>Array.from({length:max},(_,i)=>`<i class="${i<n?cls:''}"></i>`).join('');
  const cnt=g.state==='in'&&balls!=null?`<div class="ar-cnt"><span>B ${dots(balls,4,'b')}</span><span>S ${dots(strikes||0,3,'s')}</span><span>O ${dots(outs||0,3,'o')}</span></div>`:'';
  return `<div class="ar-bs"><div class="ar-surf bs">${dia}${arPreOv(x)}</div><div class="ar-zone">${zone}${cnt}${pmode?arMix(pg,si):cur.length?`<ol class="ar-pl">${cur.map((p,i)=>`<li><i style="background:${AR_PITCH[arPK(p.ty)]}">${i+1}</i><span>${esc(p.ptn||p.pt||'Pitch')}</span><b class="mono">${p.v?Math.round(p.v):''}</b><em>${esc(p.ty)}</em></li>`).join('')}</ol>`:''}</div></div>
    <div class="ar-leg"><span><i class="c" style="background:var(--ca)"></i>${esc(g.away.abbr||'')} hits</span><span><i class="c" style="background:var(--ch)"></i>${esc(g.home.abbr||'')} hits</span><span><i class="c f"></i>Hit</span><span><i class="c o"></i>Out</span><span>Pitches:</span><span><i class="c" style="background:${AR_PITCH.ball}"></i>Ball</span><span><i class="c" style="background:${AR_PITCH.strike}"></i>Strike</span><span><i class="c" style="background:${AR_PITCH.foul}"></i>Foul</span><span><i class="c" style="background:${AR_PITCH.play}"></i>In play</span></div>`;
}
/* ---------- shared pieces ---------- */
function arModel(g,lg){
  const p=findPick(g,lg); if(!p) return '';
  const as=parseFloat(g.away.score)||0, hs=parseFloat(g.home.score)||0, pre=g.state==='pre', fin=g.state==='post';
  const cells=[], m=/^(.*?)\s*([+\-−]?\d+(?:\.\d+)?)\s*$/.exec(String(p.spreadPick||''));
  if(m){ const sd=sideOf(m[1],g), n=parseFloat(m[2].replace('−','-'));
    let st=p.cover!=null?nxHeat(p.cover)+' to cover':'', cl='';
    if(sd&&!pre){ const mg=(sd==='home'?hs-as:as-hs)+n, v=Math.abs(mg).toFixed(1).replace(/\.0$/,'');
      st=mg>0?(fin?'covered by ':'covering by ')+v:mg<0?(fin?'missed by ':'not covering by ')+v:'push'; cl=mg>0?'good':mg<0?'bad':''; }
    cells.push(`<div><span>Spread</span><b class="mono ar-sky">${esc(nxAbbrPick(p.spreadPick,g))}</b><em class="${cl}">${st}</em></div>`); }
  const L=nxML(g,p);
  if(L){ const lead=L.sd==='home'?hs-as:as-hs;
    const st=pre?`model ${Math.round(L.m)}%${L.v!=null?` · Vegas ${Math.round(L.v)}%`:''}`:fin?(lead>0?'won':lead<0?'lost':'tied'):lead>0?`ahead by ${lead}`:lead<0?`behind by ${-lead}`:'tied';
    cells.push(`<div><span>Moneyline</span><b class="mono">${esc(L.ab)} ${nxHeatW(L.m)}${L.v!=null&&!pre?` <small>Vegas ${Math.round(L.v)}%</small>`:''}</b><em class="${!pre&&lead>0?'good':!pre&&lead<0?'bad':''}">${st}</em></div>`); }
  if(p.total&&p.lean){ const t=+p.total, now=as+hs, ov=/^o/i.test(p.lean), f1=v=>(+v).toFixed(1).replace(/\.0$/,'');
    const st=pre?(p.fTotal?`model ${esc(p.fTotal)}`:''):fin?(now===t?'push':(now>t)===ov?`hit (${now})`:`missed (${now})`):ov?(now>t?`over already (${now})`:`${now} so far · ${f1(Math.max(0,t-now))} to go`):(now>t?`over the line (${now})`:`${now} so far · ${f1(t-now)} of room`);
    cells.push(`<div><span>Total</span><b class="mono">${esc(p.lean)} ${esc(p.total)}</b><em>${st}</em></div>`); }
  return cells.length?`<section class="nx-card ar-model"><div class="ar-h"><span>Model picks${pre?'':' · live'}</span></div><div class="ar-cells">${cells.join('')}</div></section>`:'';
}
function arStatus(x,sm){
  const g=x.g, k=AR_KIND[x.lg]; if(g.state==='pre') return '';
  const si=g.state==='in'?(g.situation||{}):{};
  if(k==='fb'){ if(si.downDistanceText) return `${esc(si.downDistanceText)}${si.isRedZone?' <span class="ar-rzb">Red zone</span>':''}`;
    if(g.state==='post') return 'Final'; const dv=sm&&sm.k==='fb'&&(sm.cur||sm.drives[sm.drives.length-1]); const lp=dv&&dv.plays[dv.plays.length-1];
    return lp&&lp.e&&lp.e.sdd?esc(lp.e.sdd+(lp.e.pt?' at '+lp.e.pt:'')):''; }
  if(k==='bs'&&g.state==='in'){ const r=[si.onFirst&&'1st',si.onSecond&&'2nd',si.onThird&&'3rd'].filter(Boolean);
    const who=[si.batter&&si.batter.athlete&&('AB: '+(si.batter.athlete.shortName||si.batter.athlete.displayName)),si.pitcher&&si.pitcher.athlete&&('P: '+(si.pitcher.athlete.shortName||si.pitcher.athlete.displayName))].filter(Boolean).join(' · ');
    return si.balls!=null?esc(`${si.balls}-${si.strikes} · ${si.outs} out${si.outs===1?'':'s'} · ${r.length?'runners on '+r.join(', '):'bases empty'}`)+(who?`<span class="ar-sub">${esc(who)}</span>`:''):''; }
  if(g.state==='post') return 'Final';
  const last=si.lastPlay&&si.lastPlay.text;
  if(last) return `<span class="ar-sub">${esc(last.length>140?last.slice(0,137)+'…':last)}</span>`;
  return '';
}
function arPlayRow(p,cls){
  const k=arKind(p), y=arNoBar(p.ty)?'':k==='inc'?'0':k==='td'?'TD':k==='to'?'TO':(p.sy>0?'+':'')+p.sy;
  const yc=k==='td'?'td':k==='to'?'to':p.sy>0&&!arNoBar(p.ty)?'up':p.sy<0?'dn':'';
  return `<div class="ar-p ${cls||''}${k==='td'?' sc':''}"><i class="k-${k}"></i><div><div class="ar-pm mono"><span>${esc(p.s&&p.s.dd?p.s.dd:p.ty)}</span><span>${p.q?'Q'+p.q+' ':''}${esc(p.clk)}</span></div><p>${esc(p.txt)}</p></div>${y?`<b class="mono ${yc}">${y}</b>`:''}</div>`;
}
const arRow=(o)=>`<div class="ar-p ${o.cls||''}"><i style="background:${o.dot||'#94A3B8'}"></i><div><div class="ar-pm mono"><span>${esc(o.l||'')}</span><span>${esc(o.r||'')}</span></div><p>${esc(o.txt||'')}</p></div>${o.b?`<b class="mono ${o.bc||''}">${esc(o.b)}</b>`:''}</div>`;
function arFeed(x,sm){
  const g=x.g, k=AR_KIND[x.lg], live=g.state==='in', aid=String(g.away.id), cap=S.ar.more?400:40;
  const head=`<div class="ar-h"><span>Play by play</span><em>${live?'newest first · updates every 12 s':'newest first'}</em></div>`;
  if(!sm) return g.state==='pre'?`<section class="nx-card"><div class="nx-empty">Plays show here once the game starts.</div></section>`:`<section class="nx-card ar-feed"><div class="nx-empty">${S.ar.err?'Couldn’t load the play by play. It will try again shortly.':'Loading play by play…'}</div></section>`;
  const more=n=>n>cap&&!S.ar.more?`<button type="button" class="td-more" data-armore="1">Show all ${n}</button>`:'';
  if(k==='fb'){
    const dv=sm.cur||sm.drives[sm.drives.length-1]; const rest=sm.cur?sm.drives:sm.drives.slice(0,-1);
    const cur=dv?`<div class="ar-dh"><b>${esc(dv.ab)}</b> ${sm.cur?'drive in progress':esc(dv.res||'')}<span>${esc(dv.desc||'')}</span></div>${dv.plays.slice().reverse().map((p,i)=>arPlayRow(p,i===0?'new':'')).join('')}`:'';
    const old=rest.slice().reverse().slice(0,S.ar.more?99:10).map(d=>`<details class="ar-dr"${S.ar.open[d.id]?' open':''} data-ardr="${esc(d.id)}"><summary><b>${esc(d.ab)}</b><span class="${d.score?'sc':''}">${esc(d.res||'—')}</span><em>${esc(d.desc)}</em></summary>${d.plays.slice().reverse().map(p=>arPlayRow(p)).join('')}</details>`).join('');
    return `<section class="nx-card ar-feed">${head}${cur}${old?`<div class="ar-h ar-h2"><span>Earlier drives</span></div>${old}${rest.length>10&&!S.ar.more?`<button type="button" class="td-more" data-armore="1">Show all ${rest.length} drives</button>`:''}`:''}</section>`;
  }
  let rows=[];
  if(k==='bb'){ const ps=sm.plays.filter(p=>p.txt&&!/^(end of|start of)/i.test(p.txt)||p.made);
    rows=ps.slice(-cap).reverse().map((p,i)=>arRow({cls:(i===0?'new ':'')+(p.made&&p.val>=2?'sc':''),dot:p.team?(p.team===aid?AR_AC.a:AR_AC.h):'#94A3B8',l:`${p.qd||''} ${p.clk}`.trim(),r:`${g.away.abbr} ${p.as??''} – ${p.hs??''} ${g.home.abbr}`,txt:p.txt,b:p.made&&p.val?'+'+p.val:'',bc:'up'}));
    return `<section class="nx-card ar-feed">${head}${rows.join('')}${more(ps.length)}</section>`; }
  if(k==='hk'){ const ps=sm.plays.filter(p=>!/^(face off|stoppage|hit|giveaway|takeaway)/i.test(p.ty));
    rows=ps.slice(-cap).reverse().map((p,i)=>{ const goal=/^goal/i.test(p.ty); return arRow({cls:(i===0?'new ':'')+(goal?'sc':''),dot:p.team?(p.team===aid?AR_ICE.a:AR_ICE.h):'#94A3B8',l:`${p.qd||''} ${p.clk}`.trim(),r:goal?`${g.away.abbr} ${p.as??''} – ${p.hs??''} ${g.home.abbr}`:p.ty,txt:p.txt,b:goal?'GOAL':'',bc:'td'}); });
    return `<section class="nx-card ar-feed">${head}${rows.join('')}${more(ps.length)}</section>`; }
  if(k==='sc'){ const ps=sm.ev.slice().sort((a,b)=>a.seq-b.seq);
    const side=tn=>teamIs(tn,g.away)||nrm(g.away.full)===nrm(tn)?'a':teamIs(tn,g.home)||nrm(g.home.full)===nrm(tn)?'h':null;
    rows=ps.slice(-cap).reverse().map((e,i)=>{ const goal=/goal/i.test(e.ty)&&!/cancel|disallow/i.test(e.ty), card=/card/i.test(e.ty), s=side(e.tn);
      return arRow({cls:(i===0?'new ':'')+(goal?'sc':card?'cd':''),dot:s==='a'?AR_AC.a:s==='h'?AR_AC.h:'#94A3B8',l:e.min,r:e.ty,txt:e.txt,b:goal?'GOAL':/red card/i.test(e.ty)?'RED':/yellow/i.test(e.ty)?'YC':'',bc:goal?'td':/red/i.test(e.ty)?'dn':'yc'}); });
    return `<section class="nx-card ar-feed">${head}${rows.join('')}${more(ps.length)}</section>`; }
  if(k==='bs'){ const ps=sm.plays.filter(p=>p.ty==='Play Result'||(p.st==='N'&&p.txt&&!/^pitch \d/i.test(p.txt)&&!/^(start|end) /i.test(p.ty)));
    rows=ps.slice(-cap).reverse().map((p,i)=>arRow({cls:(i===0?'new ':'')+(p.sc?'sc':''),dot:/top/i.test(p.half)?AR_AC.a:AR_AC.h,l:`${/top/i.test(p.half)?'▲':'▼'} ${p.inn||''}`,r:`${g.away.abbr} ${p.as??''} – ${p.hs??''} ${g.home.abbr}`,txt:p.txt,b:p.sc?'RUN':'',bc:'td'}));
    return `<section class="nx-card ar-feed">${head}${rows.join('')}${more(ps.length)}</section>`; }
  return '';
}
function arWP(g,sm,lg){
  if(!sm||!sm.wp||sm.wp.length<2) return '';
  const p=findPick(g,lg), L=p?nxML(g,p):null, side=L?L.sd:'away', T=g[side];
  const v=sm.wp.map(w=>side==='home'?w.h:100-w.h), N=v.length, step=Math.max(1,Math.floor(N/240));
  const pts=[]; for(let i=0;i<N;i+=step) pts.push((i/(N-1)*300).toFixed(1)+','+(60-v[i]*0.6).toFixed(1)); pts.push('300,'+(60-v[N-1]*0.6).toFixed(1));
  return `<section class="nx-card ar-wp"><div class="ar-h"><span>Win % (ESPN) · ${esc(T.abbr||'')}</span><b class="mono">${Math.round(v[N-1])}%</b></div><svg viewBox="0 0 300 60" preserveAspectRatio="none" role="img" aria-label="${esc(T.short||T.abbr||'')} win probability over the game, now ${Math.round(v[N-1])} percent"><line x1="0" y1="30" x2="300" y2="30" class="mid"/><polyline points="${pts.join(' ')}"/></svg><div class="ar-wpx"><span>Start</span><span>50%</span><span>${g.state==='post'?'Final':'Now'}</span></div></section>`;
}
function arChip(x,on){
  const g=x.g, si=g.state==='in'?(g.situation||{}):{};
  const st=g.state==='in'?`<b class="lv">${esc(liveClock(g))}</b>`:g.state==='post'?'Final':esc(nxDay(g.date)+nxTime(g.date));
  let mini='', sub='';
  if(g.state==='in'&&AR_KIND[x.lg]==='fb'){ const pm=/^([A-Za-z&.]+)\s+(\d+)$/.exec(String(si.possessionText||'').trim()); const aid=String(g.away.id);
    if(si.possession&&pm){ const poss=String(si.possession), pt=poss===aid?g.away:g.home, own=fbOwnSide(pm[1],pt,poss===aid?g.home:g.away), ytez=own?100-(+pm[2]):+pm[2], b=poss===aid?100-ytez:ytez; mini=`<span class="ar-mini"><i style="left:${b}%"></i></span>`; }
    if(si.shortDownDistanceText) sub=si.shortDownDistanceText+(si.possessionText?' · '+si.possessionText:''); }
  if(g.state==='in'&&AR_KIND[x.lg]==='bs'&&si.outs!=null) sub=`${si.balls}-${si.strikes}, ${si.outs} out${si.outs===1?'':'s'}`;
  const sc=t=>g.state==='pre'?'':esc(t.score);
  return `<button type="button" class="ar-chip${on?' on':''}" data-arsel="${x.lg}|${g.id}" aria-pressed="${on}"><span class="ar-ct"><span>${esc(HLG[x.lg]||x.lg.toUpperCase())}</span>${st}</span><span class="ar-cs"><span>${esc(g.away.abbr||'')}</span><b class="mono">${sc(g.away)}</b></span><span class="ar-cs"><span>${esc(g.home.abbr||'')}</span><b class="mono">${sc(g.home)}</b></span>${mini}${sub?`<span class="ar-cd">${esc(sub)}</span>`:''}</button>`;
}
/* Dec 13 2026: Arena styled after ESPN's Gamecast (the owner's reference): big scoreboard header with logos, records,
   timeouts and the line score; a "Current drive" card with the field in perspective (team-name end zones, goal posts,
   yard numbers underneath, a message on the field), the last play with ESPN's win %; Play-by-play with Scoring plays /
   All plays; Game leaders (no headshots: a team-colored jersey number instead). */
const arLeadersOf=d=>(d.leaders||[]).map(t=>({tid:t.team&&String(t.team.id),cats:(t.leaders||[]).map(c=>{ const l=(c.leaders||[])[0]||{}, a=l.athlete||{}; return {k:c.name,lab:c.displayName||c.name,dv:l.displayValue||'',v:l.value,n:a.shortName||a.displayName||'',pos:(a.position&&a.position.abbreviation)||'',jn:a.jersey||''}; })}));
const arSPOf=d=>(d.scoringPlays||[]).map(p=>({id:String(p.id||''),ty:(p.type&&p.type.text)||'',txt:p.text||'',clk:(p.clock&&p.clock.displayValue)||'',q:p.period&&p.period.number,as:p.awayScore,hs:p.homeScore,tid:p.team&&String(p.team.id)}));
const AR_ORD=n=>n+(n%100>=11&&n%100<=13?'th':n%10===1?'st':n%10===2?'nd':n%10===3?'rd':'th');
const arPerName=(lg,q)=>{ const k=AR_KIND[lg]; if(k==='sc') return q===1?'1st half':q===2?'2nd half':'Extra time'; if(k==='hk') return q<=3?AR_ORD(q)+' period':q===4?'Overtime':'Shootout'; if(k==='bb'&&lg==='cbb') return q<=2?AR_ORD(q)+' half':'Overtime'; return q<=4?AR_ORD(q)+' quarter':'Overtime'; };
const arPerShort=(lg,q)=>{ const k=AR_KIND[lg]; if(k==='hk') return q<=3?AR_ORD(q):q===4?'OT':'SO'; if(k==='bb'&&lg==='cbb') return q<=2?AR_ORD(q):'OT'; return q<=4?AR_ORD(q):'OT'; };
function arLS(g,lg){
  const A=g.away.ls||[], H=g.home.ls||[], n=Math.max(A.length,H.length); if(!n||g.state==='pre') return '';
  const k=AR_KIND[lg], reg=k==='bs'?9:k==='sc'?2:k==='hk'?3:lg==='cbb'?2:4, cols=Math.max(n,g.state==='in'?reg:n);
  const lab=i=>k==='bs'?String(i+1):k==='sc'?(i===0?'1H':i===1?'2H':'ET'):i<reg?String(i+1):k==='hk'?(i===reg?'OT':'SO'):(i===reg?'OT':(i-reg+1)+'OT');
  const cur=g.state==='in'?n-1:-1;
  const row=t=>`<tr><th>${esc(t.abbr||'')}</th>${Array.from({length:cols},(_,i)=>`<td class="${i===cur?'cur':''}">${(t.ls||[])[i]??''}</td>`).join('')}<td class="tot">${esc(t.score??'')}</td></tr>`;
  const he=k==='bs'&&(g.away.hits!=null||g.home.hits!=null);
  const row2=t=>row(t).replace('</tr>',he?`<td class="tot">${t.hits??''}</td><td class="tot">${t.errors??''}</td></tr>`:'</tr>');
  return `<table class="ar-ls"><thead><tr><th></th>${Array.from({length:cols},(_,i)=>`<th>${lab(i)}</th>`).join('')}<th>${k==='bs'?'R':'T'}</th>${he?'<th>H</th><th>E</th>':''}</tr></thead><tbody>${row2(g.away)}${row2(g.home)}</tbody></table>`;
}
const arLogo=(t,cls)=>t.logo?`<img class="${cls||'ar-lg'}" src="${esc(t.logo)}" alt="" loading="lazy">`:`<span class="${cls||'ar-lg'} ar-lgf" style="background:${arCol(t.color)}">${esc((t.abbr||'').slice(0,3))}</span>`;
function arStatusTxt(g){ return g.state==='in'?(/half/i.test(g.detail||'')?'Halftime':liveClock(g)):g.state==='post'?(g.detail||'Final'):nxDay(g.date)+nxTime(g.date); }
/* Timeouts left, {a,h,of}. Dec 22 2026 (the owner: "not accurate on time outs remaining in CFB"): ESPN's college feed never gives them back at
   halftime (it said 0 and 0 in the 4th of ASU-WASH when ASU had 1 and WASH had 2), so college counts them from the plays: 3 a half; 1 in
   each of the first two overtimes, then 1 for the rest of the game. A "timeout" at exactly 2:00 of the 2nd or 4th is the automatic
   two-minute stoppage, which ESPN logs under the offense, so it isn't charged. The NFL still uses ESPN's own number. */
function arTos(x,sm){
  const g=x.g, si=g.situation||{}; if(AR_KIND[x.lg]!=='fb'||g.state!=='in') return null;
  if(x.lg!=='cfb') return {a:si.awayTimeouts,h:si.homeTimeouts,of:3};
  if(!sm||!sm.tmo) return null;   // no plays yet: show nothing rather than ESPN's number
  const half=/half/i.test(g.detail||''), P=half?3:g.period||1, of=P>4?1:3, inP=q=>P<=2?q<=2:P<=4?q===3||q===4:P<7?q===P:q>=7;
  const left=t=>Math.max(0,of-sm.tmo.filter(o=>o.id===String(t.id)&&inP(o.q)&&!((o.q===2||o.q===4)&&o.clk==='2:00')).length);
  return {a:left(g.away),h:left(g.home),of};
}
function arHeader(x,sm){
  const g=x.g, A=g.away, H=g.home, si=g.state==='in'?(g.situation||{}):{}, fb=AR_KIND[x.lg]==='fb', fin=g.state==='post';
  const lose=t=>fin&&g.away.score!==g.home.score&&(+t.score<+(t===A?H:A).score);
  const T=arTos(x,sm), to=n=>T&&n!=null?`<span class="ar-tos" aria-label="${n} timeout${n===1?'':'s'} left">${[0,1,2].slice(0,T.of).map(i=>`<i class="${i<n?'on':''}"></i>`).join('')}</span>`:'';
  const poss=t=>fb&&g.state==='in'&&si.possession&&String(si.possession)===String(t.id)?'<i class="ar-pos" title="Has the ball"></i>':'';
  const side=(t,cls,tos)=>`<div class="ar-hs ${cls}">${arLogo(t,'ar-hl')}<div class="ar-hn"><b><span class="lgn">${esc(t.full||t.short||'')}</span><span class="shn">${esc(t.abbr||t.short||'')}</span></b><span>${esc(t.record||'')}${t.rank&&t.rank<=25?` · #${t.rank}`:''}</span></div><div class="ar-hsc${lose(t)?' lo':''}"><b class="mono">${g.state==='pre'?'':esc(t.score)}${fin&&g.away.score!==g.home.score&&!lose(t)?`<i class="ar-win" aria-label="winner">${cls==='a'?'◂':'▸'}</i>`:''}</b>${tos}${poss(t)}</div></div>`;
  let gl='';
  if(AR_KIND[x.lg]==='sc'&&sm&&sm.k==='sc'){ const sideOf2=tn=>teamIs(tn,A)||nrm(A.full)===nrm(tn)?'a':teamIs(tn,H)||nrm(H.full)===nrm(tn)?'h':null; const a=[],h=[];
    for(const e of sm.ev.slice().sort((p,q)=>p.seq-q.seq)){ if(!/goal/i.test(e.ty)||/cancel|disallow/i.test(e.ty)) continue; const og=/own goal/i.test(e.ty); let sd=sideOf2(e.tn);
      const m=og?/own goal by ([^,]+)/i.exec(e.txt):/\.\s+([^.(]+?)\s+\(/.exec(e.txt); const nm=m?m[1].trim():''; (sd==='a'?a:sd==='h'?h:[]).push(`${esc(nm)} ${esc(String(e.min||'').replace(/'$/,''))}'${og?' OG':''}`); }
    if(a.length||h.length) gl=`<div class="ar-gls"><span class="a">${a.join(' · ')}</span><i>⚽</i><span class="h">${h.join(' · ')}</span></div>`; }
  const tc={a:ledCol(A),h:ledCol(H)}, wm=t=>t.logo?`<i class="ar-wm" style="background-image:url(&quot;${esc(t.logo)}&quot;)"></i>`:'';
  return `<section class="ar-hd tc" data-gk="${esc(arKey(x))}" style="--tca:${tc.a};--tch:${tc.h}"><span class="ar-wmw a">${wm(A)}</span><span class="ar-wmw h">${wm(H)}</span>${side(A,'a',to(T&&T.a))}<div class="ar-hc"><b class="${g.state==='in'?'lv':''}">${esc(arStatusTxt(g))}</b>${arLS(g,x.lg)}${g.tv?`<span class="ar-tv">${esc(g.tv)}</span>`:''}</div>${side(H,'h',to(T&&T.h))}${gl}</section>`;
}
/* Dec 27 2026 (the owner): the scoreboard stands on the field, court, rink, pitch or outfield wall. ?oldboard in the address brings the old header back. */
const AR_BD=!/[?&]oldboard\b/.test(location.search);
const arBdCol=t=>{ for(const c of [t.color,t.alt]) if(/^[0-9a-f]{6}$/i.test(c||'')){ const p=[0,2,4].map(i=>parseInt(c.slice(i,i+2),16)); if(Math.max(...p)-Math.min(...p)>=40) return '#'+c; } return ledCol(t); };   // a real color before black, white or silver
function arBdStrip(x,sm,msg){
  const g=x.g, k=AR_KIND[x.lg];
  if(k==='fb') return esc(msg||g.tv||'');
  if(k==='bs') return arStatus(x,sm)||esc(g.tv||'');
  if(k==='bb'&&sm&&sm.k==='bb'&&g.state==='in'){ const sc=sm.plays.filter(p=>p.made&&p.val>0); if(sc.length){ const lt=sc[sc.length-1].team; let n=0; for(let i=sc.length-1;i>=0&&sc[i].team===lt;i--) n+=sc[i].val; if(n>=6) return esc(`${lt===String(g.away.id)?g.away.abbr:g.home.abbr} on a ${n}-0 run`); } }
  if(k==='sc'&&sm&&sm.k==='sc'){ const L=sm.ev.slice().sort((a,b)=>a.seq-b.seq).filter(e=>/goal/i.test(e.ty)&&!/cancel|disallow/i.test(e.ty)).map(e=>{ const m=/own goal/i.test(e.ty)?/own goal by ([^,]+)/i.exec(e.txt):/\.\s+([^.(]+?)\s+\(/.exec(e.txt); return m?m[1].trim().split(' ').slice(-1)[0]+' '+String(e.min||'').replace(/'$/,'')+'’':''; }).filter(Boolean); if(L.length) return esc(L.join(', ')); }
  return esc(g.tv||'');
}
function arBoard(x,sm,msg){
  const g=x.g, A=g.away, H=g.home, k=AR_KIND[x.lg], si=g.state==='in'?(g.situation||{}):{}, fin=g.state==='post', T=arTos(x,sm), tc={a:arBdCol(A),h:arBdCol(H)}, hx=c=>[1,3,5].map(i=>parseInt(c.slice(i,i+2),16)||0), far=(p,q)=>hx(p).reduce((n,v,i)=>n+Math.abs(v-hx(q)[i]),0);
  if(far(tc.a,tc.h)<110) for(const [k2,t,o] of [['h',H,tc.a],['a',A,tc.h]]){ const c=arBdCol({color:t.alt,alt:t.color}); if(far(c,o)>=110){ tc[k2]=c; break; } }   // two navies: one team takes its second color
  const lose=t=>fin&&g.away.score!==g.home.score&&(+t.score<+(t===A?H:A).score);
  const to=n=>T&&n!=null?`<span class="ar-tos" aria-label="${n} timeout${n===1?'':'s'} left">${[0,1,2].slice(0,T.of).map(i=>`<i class="${i<n?'on':''}"></i>`).join('')}</span>`:'';
  const side=(t,c,n)=>`<div class="bd-s ${c}">${t.logo?`<i class="bd-wm" style="background-image:url(&quot;${esc(t.logo)}&quot;)"></i>`:''}<div class="bd-t">${arLogo(t,'bd-lg')}<span><b><span class="l">${esc(t.short||t.name||t.abbr||'')}</span><span class="m">${esc(t.abbr||t.short||'')}</span></b><em>${esc(t.record||'')}${t.rank&&t.rank<=25?` · #${t.rank}`:''}</em></span></div><div class="bd-n${lose(t)?' lo':''}"><b>${g.state==='pre'?'':esc(t.score)}</b><span>${k==='fb'&&g.state==='in'&&si.possession&&String(si.possession)===String(t.id)?'<i class="ar-pos" title="Has the ball"></i>':''}${to(n)}</span></div></div>`;
  const ls=arLS(g,x.lg), wide=k==='bs'||Math.max((A.ls||[]).length,(H.ls||[]).length)>4, st=arBdStrip(x,sm,msg);
  return `<div class="ar-bd" style="--tca:${tc.a};--tch:${tc.h}">${side(A,'a',T&&T.a)}<div class="bd-c"><b class="${g.state==='in'?'lv':''}">${esc(arStatusTxt(g))}</b>${wide?'':ls}</div>${side(H,'h',T&&T.h)}${wide&&ls?`<div class="bd-w">${ls}</div>`:''}${st?`<div class="bd-p">${st}</div>`:''}</div>`;
}
/* ---------- football field card ---------- */
const AR_TURF2=(()=>{ const X=a=>(10+a)*10; let s='<svg class="ar-turf" viewBox="0 0 1200 460" preserveAspectRatio="none" aria-hidden="true"><rect width="1200" height="460" class="t0"/>';
  for(let i=0;i<10;i++) if(i%2===0) s+=`<rect x="${X(i*10)}" y="0" width="100" height="460" class="t1"/>`;
  for(let a=10;a<100;a+=10) s+=`<line x1="${X(a)}" y1="0" x2="${X(a)}" y2="460" class="ln${a===50?' mid':''}"/>`;
  s+=`<line x1="${X(0)}" y1="10" x2="${X(100)}" y2="10" class="sd"/><line x1="${X(0)}" y1="450" x2="${X(100)}" y2="450" class="sd"/></svg>`;
  return s; })();
const AR_POST='<svg viewBox="0 0 30 90" aria-hidden="true"><path d="M15 90 V48 M3 48 H27 M3 48 V2 M27 48 V2" fill="none" stroke="#E7C11B" stroke-width="4" stroke-linecap="round"/><rect x="12" y="62" width="6" height="28" fill="#9CA3AF"/></svg>';
function arFieldCard(x,sm){
  const g=x.g, A=g.away, H=g.home, aid=String(A.id), si=g.state==='in'?(g.situation||{}):{};
  const abs=(ytez,tid)=>String(tid)===aid?100-ytez:ytez, dirOf=tid=>String(tid)===aid?1:-1;
  const dv=sm&&sm.k==='fb'?(sm.cur||sm.drives[sm.drives.length-1]||null):null;
  const plays=dv?dv.plays:[], pl=plays.filter(p=>p.s&&!arNoBar(p.ty)), n=pl.length, gap=n>1?Math.min(11,68/(n-1)):0;
  const COL={run:'#F59E0B',pass:'#0EA5E9',inc:'#94A3B8',sack:'#EF4444',td:'#16A34A',to:'#A855F7',pen:'#EAB308',oth:'#94A3B8'};
  let arc='';
  const bars=pl.map((p,j)=>{ const k=arKind(p), d=dirOf(p.s.team), f=abs(p.s.ytez,p.s.team);
    let t=k==='td'?(d>0?100:0):k==='inc'?f:f+d*p.sy; t=Math.max(0,Math.min(100,t));
    const lo=Math.min(f,t), w=Math.abs(t-f)/1.2, top=(16+j*gap).toFixed(1)+'%', last=j===n-1;
    if(last&&/pass/i.test(p.ty)&&k!=='sack'){ const yy=16+j*gap, tt=Math.max(0,Math.min(100,k==='inc'?f+d*12:t)); arc=`<svg class="ar-arc${k==='inc'?' inc':''}" viewBox="0 0 120 100" preserveAspectRatio="none" aria-hidden="true"><path d="M${(10+f).toFixed(2)} ${yy.toFixed(2)} Q${(10+(f+tt)/2).toFixed(2)} ${(yy-16).toFixed(2)} ${(10+tt).toFixed(2)} ${yy.toFixed(2)}" pathLength="100"/></svg>`; }
    return `<i class="ar-bar${k==='inc'?' inc':''}${last?' last':''}" style="top:${top};left:${arX(lo)};width:${w.toFixed(3)}%;background:${COL[k]}${last?`;transform-origin:${t>=f?'left':'right'} center`:''}"></i><i class="ar-dot${last?' last':''}" style="top:${top};left:${arX(t)};border-color:${COL[k]};background:${k==='inc'?'transparent':COL[k]}"></i>`; }).join('');
  let ball=null, fd=null, poss=null;
  const pm=/^([A-Za-z&.]+)\s+(\d+)$/.exec(String(si.possessionText||'').trim());
  if(si.possession&&(pm||/^50$/.test(String(si.possessionText||'').trim()))){
    poss=String(si.possession); const pt=poss===aid?A:H; const n2=pm?+pm[2]:50, own=pm&&fbOwnSide(pm[1],pt,pt===A?H:A);
    ball=abs(pm?(own?100-n2:n2):50,poss);
    if(si.distance!=null&&si.down>0) fd=/goal/i.test(si.downDistanceText||si.shortDownDistanceText||'')?(dirOf(poss)>0?100:0):ball+dirOf(poss)*(+si.distance);   // Dec 15 2026 (the owner): & Goal = line to gain on the goal line
  } else if(plays.length&&g.state==='in'){ let lp=null; for(let i=plays.length-1;i>=0&&!lp;i--) if(plays[i].e&&!/timeout|end of|end period|two-minute|official|coin toss/i.test(plays[i].ty||'')) lp=plays[i];   // Dec 22 2026: a timeout's spot is bogus (ESPN gave GASO's own 8 as TOL 8): place the ball from the last real play
    const k=lp&&arKind(lp);
    if(lp&&k!=='td'){ poss=lp.e.team; ball=abs(lp.e.ytez,lp.e.team); if(lp.e.down>0&&lp.e.dist!=null) fd=/goal/i.test(lp.e.sdd||lp.e.dd||'')?(dirOf(poss)>0?100:0):ball+dirOf(poss)*(+lp.e.dist); } }
  // Dec 15 2026 (the owner): ESPN's situation drops down & distance during timeouts, reviews and TV breaks: fall back to the
  // down and distance after the drive's last real play, so the yellow line stays on the field.
  if(fd==null&&ball!=null&&poss&&g.state==='in') for(let i=plays.length-1;i>=0;i--){ if(/timeout|end of|official/i.test(plays[i].ty||'')) continue; const e=plays[i].e; if(!e||!(e.down>0)||e.dist==null) continue;   // timeouts carry no real down: skip them
    if(String(e.team)===poss) fd=/goal/i.test(e.sdd||e.dd||'')?(dirOf(poss)>0?100:0):abs(e.ytez,e.team)+dirOf(poss)*(+e.dist);
    break; }
  if(fd!=null) fd=Math.max(0,Math.min(100,fd));
  const rz=ball!=null&&poss&&g.state==='in'&&(dirOf(poss)>0?ball>=80:ball<=20);
  const ez=(t,side)=>`<div class="ar-ez ${side}" style="background:${arCol(t.color)}"><span>${esc(String(t.name||t.abbr||'').toUpperCase())}</span></div>`;
  const pT=poss?(poss===aid?A:H):(dv&&dv.tid?(dv.tid===aid?A:H):null);
  const title=g.state==='pre'?'Kickoff':g.state==='post'?'Final drive':/half/i.test(g.detail||'')?'Upcoming drive':'Current drive';
  const half=/half/i.test(g.detail||'');
  const msg=g.state==='pre'?`Kickoff ${nxDay(g.date)+nxTime(g.date)}`:g.state==='post'?`Final · ${A.abbr} ${A.score}, ${H.abbr} ${H.score}`:half?'Halftime':si.downDistanceText||(dv&&!sm.cur?`${dv.ab} ${dv.res||''}`.trim():'');
  const clkTop=g.state==='in'?(half?'Halftime':`${arPerName(x.lg,g.period||1)}`):g.state==='post'?'Final':nxDay(g.date).trim()||'Today';
  const clkBig=g.state==='in'?(half?(g.clock||''):(g.clock||liveClock(g))):g.state==='post'?`${A.score} – ${H.score}`:nxTime(g.date);
  // last play + ESPN win %
  const lpTxt=si.lastPlay&&si.lastPlay.text?si.lastPlay.text:(plays.length?plays[plays.length-1].txt:'');
  const lpTy=si.lastPlay&&si.lastPlay.type&&si.lastPlay.type.text?si.lastPlay.type.text:(plays.length?plays[plays.length-1].ty:'');
  const w=sm&&sm.wp&&sm.wp.length?sm.wp[sm.wp.length-1].h:null, wT=w==null?null:(w>=50?H:A), wV=w==null?null:(w>=50?w:100-w);
  const last=lpTxt||wT?`<div class="ar-lp"><div><b>${esc((lpTy||'Last play').toUpperCase())}</b><p>${esc(lpTxt)}</p></div>${wT?`<span class="ar-wpb">Win %: ${arLogo(wT,'ar-xs')}<b class="mono">${wV.toFixed(1)}</b></span>`:''}</div>`:'';
  const yr=`<div class="ar-yr" aria-hidden="true"><span style="left:${arX(-5)}">${esc(A.abbr||'')}</span>${[10,20,30,40,50,60,70,80,90].map(a=>`<span style="left:${arX(a)}">${a<=50?a:100-a}</span>`).join('')}<span style="left:${arX(105)}">${esc(H.abbr||'')}</span></div>`;
  const aria=g.state==='pre'?'Field before kickoff':`${pT?pT.short+' ball':''}${ball!=null?' at the '+(ball<50?A.abbr:H.abbr)+' '+Math.round(ball<50?ball:100-ball):''}. ${n} plays drawn for this drive.`;
  if(ball!=null) S.ar.ballAt[arKey(x)]=ball;
  return `<section class="nx-card ar-fc${arNight(g)?' night':''}">
    <div class="ar-ct2">${pT?arLogo(pT,'ar-xs'):''}<h3>${esc(title)}</h3>${pT?`<span>${esc(pT.short||pT.abbr||'')}</span>`:''}</div>
    ${AR_BD?`<div class="ar-bw fb">${arBoard(x,sm,msg?msg+(rz?' · Red zone':''):'')}<u></u><u></u>`:`<div class="ar-clk"><span>${esc(clkTop)}</span><b class="mono">${esc(clkBig)}</b></div>`}
    <div class="ar-3d" role="img" aria-label="${esc(aria)}"><i class="ar-post l">${AR_POST}</i><i class="ar-post r">${AR_POST}</i>
      <div class="ar-plane">${AR_TURF2}${ez(A,'l')}${ez(H,'r')}${rz?`<i class="ar-rz" style="left:${dirOf(poss)>0?arX(80):arX(0)};width:${(20/1.2).toFixed(3)}%"></i>`:''}${bars}${ball!=null?`<i class="ar-los" style="left:${arX(ball)}"></i>`:''}${fd!=null?`<i class="ar-fd" style="left:${arX(fd)}"></i>`:''}${arc}${ball!=null?`<i class="ar-ball" style="left:${arX(ball)};--from:${S.ar.ballAt[arKey(x)]!=null?arX(S.ar.ballAt[arKey(x)]):arX(ball)}"></i>`:''}</div>
      ${msg&&!AR_BD?`<span class="ar-msg">${esc(msg)}${rz?' · Red zone':''}</span>`:''}</div>
    ${yr}${AR_BD?'</div>':''}
    <div class="ar-leg"><span><i style="background:#2563EB"></i>Scrimmage</span><span><i style="background:#FACC15"></i>Line to gain</span><span><i style="background:#0EA5E9"></i>Pass</span><span><i style="background:#F59E0B"></i>Run</span><span><i style="background:#EF4444"></i>Sack</span><span><i style="background:#A855F7"></i>Turnover</span></div>
    ${last}
  </section>`;
}
/* ---------- play-by-play: Scoring plays / All plays ---------- */
function arScoring(x,sm){
  const g=x.g, k=AR_KIND[x.lg], aid=String(g.away.id), hid=String(g.home.id);
  if(!sm) return null;
  let L=[];
  if(k==='fb'){ const drOf={}; for(const d of (sm.drives||[]).concat(sm.cur?[sm.cur]:[])) for(const p of d.plays) drOf[p.id]=d;
    L=(sm.sp||[]).map(p=>{ const d=drOf[p.id]; const ty=/touchdown/i.test(p.ty)?'Touchdown':/field goal/i.test(p.ty)?'Field Goal':/safety/i.test(p.ty)?'Safety':p.ty; return {q:p.q,head:arPerName(x.lg,p.q),ty,when:`${p.clk} - ${arPerShort(x.lg,p.q)}`,as:p.as,hs:p.hs,tid:p.tid,txt:p.txt,sub:d&&d.desc||''}; }); }
  else if(k==='hk') L=sm.plays.filter(p=>/^goal/i.test(p.ty)).map(p=>({q:p.q,head:arPerName(x.lg,p.q),ty:'Goal'+(p.str&&!/even/i.test(p.str)?' · '+p.str:''),when:`${p.clk} - ${arPerShort(x.lg,p.q)}`,as:p.as,hs:p.hs,tid:p.team,txt:p.txt,sub:''}));
  else if(k==='sc'){ const side=tn=>teamIs(tn,g.away)||nrm(g.away.full)===nrm(tn)?aid:teamIs(tn,g.home)||nrm(g.home.full)===nrm(tn)?hid:null;
    let a=0,h=0; L=sm.ev.slice().sort((p,q)=>p.seq-q.seq).filter(e=>/goal/i.test(e.ty)&&!/cancel|disallow/i.test(e.ty)).map(e=>{ let t=side(e.tn); if(t===aid) a++; else if(t===hid) h++; return {q:e.q||1,head:arPerName(x.lg,e.q||1),ty:/own goal/i.test(e.ty)?'Own goal':/penalty/i.test(e.ty)?'Goal · penalty':'Goal',when:e.min,as:a,hs:h,tid:t,txt:e.txt,sub:''}; }); }
  else if(k==='bs') L=sm.plays.filter(p=>p.sc&&(p.ty==='Play Result'||!/^pitch/i.test(p.txt))).map(p=>{ const top=/top/i.test(p.half); return {q:p.inn,head:`${top?'Top':'Bottom'} ${AR_ORD(p.inn||1)}`,ty:/home run/i.test(p.txt)?'Home run':'Run scores',when:`${top?'Top':'Bot'} ${AR_ORD(p.inn||1)}`,as:p.as,hs:p.hs,tid:top?aid:hid,txt:p.txt,sub:''}; });
  else return null;
  return L;
}
function arPBP(x,sm){
  const g=x.g, k=AR_KIND[x.lg], sc=arScoring(x,sm);
  const mode=sc?(S.ar.pbp||(g.state==='in'?'all':'scoring')):'all';
  const tog=sc?`<div class="ar-tog" role="group" aria-label="Plays to show"><button type="button" data-arpbp="scoring" aria-pressed="${mode==='scoring'}">Scoring plays</button><button type="button" data-arpbp="all" aria-pressed="${mode==='all'}">All plays</button></div>`:'';
  if(mode==='all'||!sc){ const f=arFeed(x,sm).replace('<span>Play by play</span>','<span></span>'); return f.replace(/^<section class="nx-card[^"]*">/,m=>m.replace('ar-feed','ar-feed ar-pbp')+`<div class="ar-ct2"><h3>Play-by-play</h3></div>${tog}`); }
  const tm=tid=>tid===String(g.away.id)?g.away:tid===String(g.home.id)?g.home:null;
  let h='', last=null;
  for(const p of sc){ if(p.head!==last){ h+=`<div class="ar-qh">${esc(p.head.toUpperCase())}</div>`; last=p.head; }
    const T=tm(p.tid);
    h+=`<div class="ar-sp">${T?arLogo(T,'ar-spl'):'<span class="ar-spl"></span>'}<div class="ar-spt"><b>${esc(p.ty)}</b><span>${esc(p.when)}</span></div><div class="ar-sps"><b class="mono">${p.as??''}</b><b class="mono">${p.hs??''}</b><span>${esc(g.away.abbr||'')}</span><span>${esc(g.home.abbr||'')}</span></div><p>${esc(p.txt)}</p>${p.sub?`<p class="mu">${esc(p.sub)}</p>`:''}</div>`; }
  return `<section class="nx-card ar-feed ar-pbp"><div class="ar-ct2"><h3>Play-by-play</h3></div>${tog}${h||'<div class="nx-empty">No scoring yet.</div>'}</section>`;
}
/* ---------- game leaders ---------- */
const AR_LCATS={fb:['passingYards','rushingYards','receivingYards'],bb:['points','rebounds','assists'],hk:['goals','assists','points'],sc:['totalShots','saves','accuratePasses'],bs:[]};
function arLeaders(x,sm){
  if(!sm||!sm.leaders||!sm.leaders.length) return '';
  const g=x.g, aid=String(g.away.id), hid=String(g.home.id), ta=sm.leaders.find(t=>t.tid===aid), th=sm.leaders.find(t=>t.tid===hid);
  if(!ta||!th) return '';
  const want=AR_LCATS[AR_KIND[x.lg]]||[];
  const rows=want.map(c=>{ const a=ta.cats.find(z=>z.k===c), h=th.cats.find(z=>z.k===c); if(!a&&!h) return ''; const lab=(a||h).lab.replace(/ Yards$/,'\nYards');
    const p=(z,t,side)=>z&&z.n?`<div class="ar-ldp ${side}"><span class="ar-jn" style="background:${arCol(t.color)}">${esc(z.jn||'')}</span><div><b>${esc(z.n)}${arIsHot(c,z.v,x.lg)?' <span class="ar-fire" title="Big game">🔥</span>':''} <small>${z.jn?'#'+esc(z.jn)+' ':''}${esc(z.pos)}</small></b><span>${esc(z.dv)}</span></div></div>`:`<div class="ar-ldp ${side}"></div>`;
    const v=z=>z&&z.v!=null?Math.round(z.v):(z&&z.dv&&/^\d+$/.test(z.dv)?z.dv:'—');
    return `<div class="ar-ld">${p(a,g.away,'a')}<b class="mono ar-lv">${v(a)}</b><span class="ar-lc">${esc(lab)}</span><b class="mono ar-lv">${v(h)}</b>${p(h,g.home,'h')}</div>`; }).join('');
  if(!rows) return '';
  return `<section class="nx-card ar-ldc"><div class="ar-ct2"><h3>Game leaders</h3></div><div class="ar-ldh"><span>${arLogo(g.away,'ar-xs')}${esc(g.away.abbr||'')}</span><span>${esc(g.home.abbr||'')}${arLogo(g.home,'ar-xs')}</span></div>${rows}</section>`;
}
/* Dec 27 2026 (the owner): the drive chart, play-by-play and game leaders are one card right under the field, with
   Game stats first. Every sport's team stats moved here from the side column; football got its own table from ESPN's box score. */
function arFBStats(g,sm){
  const B=(sm&&sm.box)||[], a=B.find(t=>t.tid===String(g.away.id)), h=B.find(t=>t.tid===String(g.home.id)); if(!a||!h) return '';
  const num=(v,k)=>{ v=String(v==null?'':v).trim(); const m=/^(\d+):(\d+)$/.exec(v); if(m) return +m[1]*60+ +m[2]; const f=/^(\d+)-(\d+)$/.exec(v); if(f&&k==='totalPenaltiesYards') return +f[2]; return f?(+f[2]?+f[1]/+f[2]:0):parseFloat(v)||0; };
  const rows=[['totalYards','Total yards'],['netPassingYards','Passing'],['rushingYards','Rushing'],['yardsPerPlay','Yards per play'],['firstDowns','First downs'],['thirdDownEff','3rd down'],['redZoneAttempts','Red zone'],['turnovers','Turnovers',1],['totalPenaltiesYards','Penalties',1],['possessionTime','Possession']].filter(([k])=>a.s[k]!=null&&h.s[k]!=null).map(([k,l,low])=>{
    const va=num(a.s[k],k), vh=num(h.s[k],k), t=va+vh, w=t?va/t*100:50, best=va===vh||k==='totalPenaltiesYards'?'':(low?va<vh:va>vh)?'a':'h';
    return `<div class="ar-cb"><b class="mono${best==='a'?' on':''}">${esc(a.s[k])}</b><span>${l}</span><b class="mono${best==='h'?' on':''}">${esc(h.s[k])}</b><i><u style="width:${w.toFixed(1)}%"></u><s></s></i></div>`; }).join('');
  const tc=arTC(g,'fb'); return rows?`<div class="ar-cbs" style="--tca:${tc.a};--tch:${tc.h}">${rows}</div>`:'';
}
function arGameCard(x,sm,stats){
  const bare=h=>h.replace(/^<section class="nx-card ?([^"]*)"/,'<div class="ar-in $1"').replace(/<\/section>\s*$/,'</div>');
  const ld=arLeaders(x,sm), T=[['stats','Game stats',(ld?bare(ld):'')+(stats?bare(stats):'')],['drives','Drives',bare(arDriveChart(x,sm))],['plays','Plays',bare(arPBP(x,sm))]].filter(t=>t[2]);
  if(!sm||T.length<2) return arPBP(x,sm);
  if(S.ar.gt===undefined) S.ar.gt=store.get('argt')||'stats';
  const on=T.some(t=>t[0]===S.ar.gt)?S.ar.gt:T[0][0];
  return `<section class="nx-card ar-gc" aria-label="Game details"><div class="ar-tog ar-gt" role="group" aria-label="Game details">${T.map(t=>`<button type="button" data-argt="${t[0]}" aria-pressed="${t[0]===on}">${t[1]}</button>`).join('')}</div>${T.find(t=>t[0]===on)[2]}</section>`;
}
document.addEventListener('click',e=>{ const t=e.target.closest('[data-argt]'); if(!t) return; S.ar.gt=t.dataset.argt; store.set('argt',S.ar.gt); renderArena(); });
document.addEventListener('click',e=>{ const t=e.target.closest('[data-arpbp]'); if(!t) return; S.ar.pbp=t.dataset.arpbp; renderArena(); });

/* Dec 13 2026: every sport gets the Gamecast treatment: team colors on the chart (fixed sky / amber on the dark court
   and pitch where navy or black team colors would vanish), the last play with ESPN's win % where ESPN has one, and for
   soccer a match timeline built from the commentary. */
function arHexLum(h){ const n=parseInt(h,16); const r=(n>>16&255)/255, g=(n>>8&255)/255, b=(n&255)/255; return 0.2126*r+0.7152*g+0.0722*b; }
function arTC(g,k){
  const pick=t=>{ for(const c of [t.color,t.alt]) if(c&&/^[0-9a-f]{6}$/i.test(c)){ const L=arHexLum(c); if(L>0.08&&L<0.8) return '#'+c; } return null; };
  let a=pick(g.away)||'#1D4ED8', h=pick(g.home)||'#EA580C';
  const d=(x,y)=>{ const p=parseInt(x.slice(1),16), q=parseInt(y.slice(1),16); return Math.abs((p>>16)-(q>>16))+Math.abs((p>>8&255)-(q>>8&255))+Math.abs((p&255)-(q&255)); };
  if(d(a,h)<120) h=a.toLowerCase()==='#ea580c'?'#1D4ED8':'#EA580C';
  return {a,h};
}
function arLastCard(x,sm){
  const g=x.g, k=AR_KIND[x.lg]; if(!sm||g.state==='pre') return '';
  let ty='', txt='';
  if(k==='bb'||k==='hk'){ const p=sm.plays.filter(z=>z.txt).slice(-1)[0]; if(p){ ty=k==='hk'?p.ty:(p.made?'Score':p.shot?'Shot':''); txt=`${p.qd||''} ${p.clk} · ${p.txt}`.trim(); } }
  else if(k==='sc'){ const e=sm.ev.slice().sort((a,b)=>a.seq-b.seq).slice(-1)[0]; if(e){ ty=e.ty; txt=`${e.min} · ${e.txt}`; } }
  else if(k==='bs'){ const p=sm.plays.filter(z=>z.ty==='Play Result'||(z.txt&&!/^pitch \d/i.test(z.txt))).slice(-1)[0]; if(p){ ty=`${/top/i.test(p.half)?'Top':'Bottom'} ${AR_ORD(p.inn||1)}`; txt=p.txt; } }
  const w=sm.wp&&sm.wp.length?sm.wp[sm.wp.length-1].h:null, wT=w==null?null:(w>=50?g.home:g.away), wV=w==null?null:(w>=50?w:100-w);
  if(!txt&&!wT) return '';
  return `<div class="ar-lp"><div><b>${esc((g.state==='post'?'Final · ':'')+(ty||'Last play').toUpperCase())}</b><p>${esc(txt)}</p></div>${wT?`<span class="ar-wpb">Win %: ${arLogo(wT,'ar-xs')}<b class="mono">${wV.toFixed(1)}</b></span>`:''}</div>`;
}
function arTimeline(x,sm){
  if(!sm||sm.k!=='sc'||!sm.ev.length) return '';
  const g=x.g, side=tn=>teamIs(tn,g.away)||nrm(g.away.full)===nrm(tn)?'a':teamIs(tn,g.home)||nrm(g.home.full)===nrm(tn)?'h':null;
  const mins=e=>{ const m=/(\d+)'?\s*(?:\+\s*(\d+))?/.exec(String(e.min||'')); return m?Math.min(+m[1]+(m[2]?+m[2]:0),99):null; };
  const B=19, cnt={a:Array(B).fill(0),h:Array(B).fill(0)}, marks=[];
  for(const e of sm.ev){ const t=side(e.tn), m=mins(e); if(m==null) continue; const b=Math.min(B-1,Math.floor(m/5));
    if(t&&/shot|attempt|corner|goal/i.test(e.ty)&&!/own goal/i.test(e.ty)) cnt[t][b]++;
    if(/goal/i.test(e.ty)&&!/cancel|disallow/i.test(e.ty)){ marks.push({m,s:t,k:'g'}); }
    else if(/red card/i.test(e.ty)) marks.push({m,s:t,k:'r'}); else if(/yellow/i.test(e.ty)) marks.push({m,s:t,k:'y'}); }
  const mx=Math.max(1,...cnt.a,...cnt.h), W=600, mid=70, X=m=>8+m/95*(W-16), bw=(W-16)/B-3;
  let bars=''; for(let i=0;i<B;i++){ const x0=8+i*(W-16)/B; const hh=cnt.h[i]/mx*54, ha=cnt.a[i]/mx*54;
    if(hh) bars+=`<rect x="${x0.toFixed(1)}" y="${(mid-2-hh).toFixed(1)}" width="${bw.toFixed(1)}" height="${hh.toFixed(1)}" rx="2" style="fill:var(--ch)"/>`;
    if(ha) bars+=`<rect x="${x0.toFixed(1)}" y="${mid+2}" width="${bw.toFixed(1)}" height="${ha.toFixed(1)}" rx="2" style="fill:var(--ca)"/>`; }
  const mk=marks.map(z=>{ const cx=X(z.m), cy=z.s==='h'?mid-10:mid+10;
    return z.k==='g'?`<circle cx="${cx.toFixed(1)}" cy="${cy}" r="7" fill="#fff" stroke="#0F172A" stroke-width="1.5"/><text x="${cx.toFixed(1)}" y="${cy+3}" class="tg">G</text>`:`<rect x="${(cx-3.5).toFixed(1)}" y="${cy-5}" width="7" height="10" rx="1" fill="${z.k==='r'?'#DC2626':'#FACC15'}"/>`; }).join('');
  const tc=arTC(g,'sc');
  return `<section class="nx-card ar-tl2" style="--tca:${tc.a};--tch:${tc.h}"><div class="ar-ct2"><h3>Match timeline</h3><span>shots &amp; corners per 5 min</span></div>
    <div class="ar-tlh"><span><i style="background:var(--ch)"></i>${esc(g.home.abbr||'')}</span></div>
    <svg viewBox="0 0 ${W} 140" role="img" aria-label="Match timeline: ${esc(g.home.abbr||'')} above, ${esc(g.away.abbr||'')} below, goals and cards marked"><line x1="8" y1="${mid}" x2="${W-8}" y2="${mid}" class="ax"/><line x1="${X(45)}" y1="6" x2="${X(45)}" y2="134" class="ht"/>${bars}${mk}<text x="8" y="138" class="tk">KO</text><text x="${X(45)}" y="138" class="tk" text-anchor="middle">HT</text><text x="${W-8}" y="138" class="tk" text-anchor="end">FT</text></svg>
    <div class="ar-tlh"><span><i style="background:var(--ca)"></i>${esc(g.away.abbr||'')}</span></div></section>`;
}
/* Dec 13 2026 (nx24): Arena extras (the owner: "more fun, more eye appealing" → do them all).
   Play animation (pass arc / run slide / ball travel), celebration burst + BIG PLAY banner, shot-map filters (team,
   period) + basketball shot zones + MLB pitcher's whole-game map and pitch mix, momentum chart (ESPN win %, team-color
   fill, scoring marks, biggest swing), model tracker (cover meter, projection vs now, scoring pace), team-color header
   with night lighting, football drive chart, hot-player badges + hot hand, Red Zone mode, score alerts (chime/vibrate).
   Stats only. No player photos (team-colored jersey badges stand in). */
S.ar.sf=S.ar.sf||'both'; S.ar.sp=S.ar.sp||0; S.ar.zm=S.ar.zm||'ab'; S.ar.seen=S.ar.seen||{}; S.ar.ballAt=S.ar.ballAt||{};
S.ar.rz=store.get('arrz')==='1'; S.ar.al=store.get('aral')==='1';
const AR_RM=()=>!!(window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches);
const arF=(side,q)=>(S.ar.sf==='both'||S.ar.sf===side)&&(!S.ar.sp||!q||q===S.ar.sp);
function arMaxQ(sm){ if(!sm) return 0; const L=sm.k==='sc'?sm.ev:sm.plays||[]; let m=0; for(const p of L) if(p.q>m) m=p.q; return m; }
function arFiltBar(x,sm){
  const g=x.g, k=AR_KIND[x.lg]; if(g.state==='pre'||!sm||k==='fb') return '';
  const tb=[['both','Both teams'],['a',g.away.abbr||'Away'],['h',g.home.abbr||'Home']].map(([v,l])=>`<button type="button" data-arsf="${v}" aria-pressed="${S.ar.sf===v}">${esc(l)}</button>`).join('');
  let pb='';
  if(k==='bb'||k==='hk'||k==='sc'){ const reg=k==='sc'?2:k==='hk'?3:x.lg==='cbb'?2:4, n=Math.max(arMaxQ(sm),1);
    const lab=q=>k==='sc'?(q===1?'1H':q===2?'2H':'ET'):k==='hk'?(q<=3?'P'+q:q===4?'OT':'SO'):x.lg==='cbb'?(q<=2?(q===1?'1H':'2H'):'OT'):(q<=4?'Q'+q:'OT');
    pb=[0,...Array.from({length:Math.min(n,reg+3)},(_,i)=>i+1)].map(q=>`<button type="button" data-arsp="${q}" aria-pressed="${S.ar.sp===q}">${q?lab(q):'All'}</button>`).join(''); }
  const bv=k==='bb'?`<div class="ar-seg" role="group" aria-label="Court shows"><button type="button" data-arbv="s" aria-pressed="${S.ar.bv!=='z'}">Shots</button><button type="button" data-arbv="z" aria-pressed="${S.ar.bv==='z'}">Hot zones</button></div>`:'';
  const hv=k==='hk'?`<div class="ar-seg" role="group" aria-label="Rink shows"><button type="button" data-arhv="s" aria-pressed="${S.ar.hv!=='z'}">Shots</button><button type="button" data-arhv="z" aria-pressed="${S.ar.hv==='z'}">Danger zones</button></div>`:k==='sc'?`<div class="ar-seg" role="group" aria-label="Corners"><button type="button" data-arscc="${S.ar.scc==='on'?'off':'on'}" aria-pressed="${S.ar.scc==='on'}">Corners</button></div>`:'';
  const zm=k==='bs'?`<div class="ar-seg" role="group" aria-label="Strike zone shows"><button type="button" data-arzm="ab" aria-pressed="${S.ar.zm!=='p'}">This at-bat</button><button type="button" data-arzm="p" aria-pressed="${S.ar.zm==='p'}">Pitcher's game</button></div>`:'';
  return `<div class="ar-fb"><div class="ar-seg" role="group" aria-label="Team">${tb}</div>${pb?`<div class="ar-seg" role="group" aria-label="Period">${pb}</div>`:''}${zm}${bv}${hv}</div>`;
}
document.addEventListener('click',e=>{ const t=e.target.closest('[data-arsf],[data-arsp],[data-arzm],[data-arbv],[data-arhv],[data-arscc]'); if(!t) return; if(t.dataset.arbv) S.ar.bv=t.dataset.arbv; if(t.dataset.arhv) S.ar.hv=t.dataset.arhv; if(t.dataset.arscc) S.ar.scc=t.dataset.arscc;
  if(t.dataset.arsf) S.ar.sf=t.dataset.arsf; if(t.dataset.arsp!=null) S.ar.sp=+t.dataset.arsp; if(t.dataset.arzm) S.ar.zm=t.dataset.arzm; renderArena(); });

/* ---------- basketball shot zones + hot hand ---------- */
function arBBZones(g,sm){
  if(!sm||sm.k!=='bb') return ''; const aid=String(g.away.id), hid=String(g.home.id);
  const zone=p=>{ if(p.pa===3||/three point/i.test(p.txt)) return 3; if(p.x==null) return /layup|dunk|tip|alley/i.test(p.txt+p.ty)?0:1; const d=Math.hypot(p.x-25,p.y-5.25); return d<=8?0:1; };
  const Z=[['Paint',0],['Mid-range',1],['3-pointers',3]];
  const st=(tid,z)=>{ const s=sm.plays.filter(p=>p.shot&&p.team===tid&&!arFT(p)&&zone(p)===z&&arF(tid===aid?'a':'h',p.q)), m=s.filter(p=>p.made).length; return {m,n:s.length,pc:s.length?m/s.length:null}; };
  const cell=(o,col)=>`<td><div class="ar-zb"><i style="width:${o.pc==null?0:Math.round(o.pc*100)}%;background:${col}"></i></div><span class="mono">${o.m}-${o.n}${o.pc!=null?` · ${Math.round(o.pc*100)}%`:''}</span></td>`;
  const tc={a:ledCol(g.away),h:ledCol(g.home)};
  // hot hand: players on a current streak of 3+ straight made field goals
  const streak={}; for(const p of sm.plays){ if(!p.shot||arFT(p)) continue; const m=/^(.+?)\s+(makes|misses)\b/i.exec(p.txt); if(!m) continue; const nm=m[1];
    const o=streak[nm]||(streak[nm]={n:0,team:p.team}); o.n=p.made?o.n+1:0; o.team=p.team; }
  const hot=Object.entries(streak).filter(([,o])=>o.n>=3).sort((a,b)=>b[1].n-a[1].n).slice(0,3);
  const hh=hot.length?`<div class="ar-hot">${hot.map(([n,o])=>`<span><b>🔥 ${esc(n)}</b> ${o.n} straight · ${esc(o.team===aid?g.away.abbr:g.home.abbr)}</span>`).join('')}</div>`:'';
  return `<section class="nx-card ar-st ar-zn"><div class="ar-h"><span>Shot zones${S.ar.sp||S.ar.sf!=='both'?' · filtered':''}</span></div><table><thead><tr><th></th><th>${esc(g.away.abbr||'')}</th><th>${esc(g.home.abbr||'')}</th></tr></thead><tbody>${Z.map(([l,z])=>`<tr><th>${l}</th>${cell(st(aid,z),tc.a)}${cell(st(hid,z),tc.h)}</tr>`).join('')}</tbody></table>${hh}</section>`;
}

/* ---------- momentum chart (ESPN win %) ---------- */
function arPlayIndex(sm){
  const M={}; if(!sm) return M;
  if(sm.k==='fb') for(const d of (sm.drives||[]).concat(sm.cur?[sm.cur]:[])) for(const p of d.plays) M[p.id]={q:p.q,clk:p.clk,txt:p.txt,sc:p.sc};
  if(sm.k==='bb'||sm.k==='hk') for(const p of sm.plays) M[p.id]={q:p.q,clk:p.clk,txt:p.txt,sc:sm.k==='hk'?/^goal/i.test(p.ty):false};
  if(sm.k==='bs') for(const p of sm.plays) M[p.id]={q:p.inn,clk:(/top/i.test(p.half)?'Top ':'Bot ')+AR_ORD(p.inn||1),txt:p.txt,sc:p.sc};
  return M;
}
function arMomentum(x,sm){
  if(!sm||!sm.wp||sm.wp.length<2) return '';
  const g=x.g, k=AR_KIND[x.lg], tc={a:ledCol(g.away),h:ledCol(g.home)}, W=600, H=150, mid=75, wp=sm.wp, N=wp.length, step=Math.max(1,Math.floor(N/300));
  const X=i=>(i/(N-1)*W), Y=h=>(mid-(h-50)*1.4);
  const idx=[]; for(let i=0;i<N;i+=step) idx.push(i); if(idx[idx.length-1]!==N-1) idx.push(N-1);
  const line=idx.map((i,j)=>(j?'L':'M')+X(i).toFixed(1)+','+Y(wp[i].h).toFixed(1)).join('');
  const area=`M0,${mid}${idx.map(i=>'L'+X(i).toFixed(1)+','+Y(wp[i].h).toFixed(1)).join('')}L${W},${mid}Z`;
  const M=arPlayIndex(sm);
  // period ticks + scoring marks
  let ticks='', lastQ=null, marks='';
  wp.forEach((w,i)=>{ const m=M[w.id]; if(!m) return; if(lastQ!=null&&m.q!==lastQ) ticks+=`<line x1="${X(i).toFixed(1)}" y1="4" x2="${X(i).toFixed(1)}" y2="${H-4}" class="pq"/>`; lastQ=m.q;
    if(m.sc&&k!=='bb') marks+=`<i class="smk" style="left:${(X(i)/W*100).toFixed(2)}%;top:${(Y(w.h)/H*100).toFixed(2)}%" title="${esc(m.txt||'')}"></i>`; });
  // biggest swing
  let bi=-1, bd=0; for(let i=1;i<N;i++){ const d=wp[i].h-wp[i-1].h; if(Math.abs(d)>Math.abs(bd)){ bd=d; bi=i; } }
  let swing='';
  if(bi>0&&Math.abs(bd)>=4){ const m=M[wp[bi].id]||{}, T=bd>0?g.home:g.away, per=m.q?(k==='bs'?m.clk:`${arPerShort(x.lg,m.q)} ${m.clk||''}`):'';
    marks+=`<i class="bsw" style="left:${(X(bi)/W*100).toFixed(2)}%;top:${(Y(wp[bi].h)/H*100).toFixed(2)}%"></i>`;
    swing=`<div class="ar-sw"><b>Biggest swing</b><span class="mono">+${Math.abs(bd).toFixed(0)}% ${esc(T.abbr||'')}</span>${per?`<span class="mono">${esc(per.trim())}</span>`:''}${m.txt?`<p>${esc(m.txt.length>120?m.txt.slice(0,117)+'…':m.txt)}</p>`:''}</div>`; }
  const now=wp[N-1].h, lead=now>=50?g.home:g.away, lv=now>=50?now:100-now;
  return `<section class="nx-card ar-mo" style="--tca:${tc.a};--tch:${tc.h}"><div class="ar-h"><span>Momentum · ESPN win %</span><b class="mono">${arLogo(lead,'ar-xs')} ${esc(lead.abbr||'')} ${lv.toFixed(0)}%</b></div>
    <div class="ar-moc"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Win probability over the game. ${esc(lead.abbr||'')} ${lv.toFixed(0)} percent now.">
      <defs><clipPath id="armoT"><rect x="0" y="0" width="${W}" height="${mid}"/></clipPath><clipPath id="armoB"><rect x="0" y="${mid}" width="${W}" height="${H-mid}"/></clipPath></defs>
      <path d="${area}" clip-path="url(#armoT)" class="fh"/><path d="${area}" clip-path="url(#armoB)" class="fa"/>
      ${ticks}<line x1="0" y1="${mid}" x2="${W}" y2="${mid}" class="m50"/><path d="${line}" class="ln"/>
    </svg>${marks}</div>
    <div class="ar-mol"><span class="h">${esc(g.home.abbr||'')} ↑</span><span>50%</span><span class="a">${esc(g.away.abbr||'')} ↓</span></div>${swing}</section>`;
}

/* ---------- model tracker ---------- */
const arElapsed=window.__GC.gameElapsed;   // lives in app.js: Home ranks games with it
function arTracker(x){
  const g=x.g, lg=x.lg, k=AR_KIND[lg], p=findPick(g,lg); if(!p||g.state==='pre') return '';
  const as=parseFloat(g.away.score)||0, hs=parseFloat(g.home.score)||0, f=arElapsed(g,lg), out=[];
  const m=/^(.*?)\s*([+\-−]?\d+(?:\.\d+)?)\s*$/.exec(String(p.spreadPick||''));
  if(m){ const sd=sideOf(m[1],g), n=parseFloat(m[2].replace('−','-'));
    if(sd){ const mg=(sd==='home'?hs-as:as-hs)+n, R={fb:14,bb:15,hk:2.5,sc:2,bs:4}[k]||10, pos=Math.max(0,Math.min(100,50+mg/R*50)), T=g[sd];
      out.push(`<div class="ar-tk"><div class="ar-tmh"><span>${esc(nxAbbrPick(p.spreadPick,g))}</span><b class="mono ${mg>0?'good':mg<0?'bad':''}">${mg>0?'covering by ':mg<0?'short by ':'right on the line'}${mg?Math.abs(mg).toFixed(1).replace(/\.0$/,''):''}</b></div><div class="ar-meter"><i class="z"></i><i class="pin ${mg>0?'good':mg<0?'bad':''}" style="left:${pos.toFixed(1)}%">${arLogo(T,'ar-mt')}</i></div><div class="ar-tmx"><span>not covering</span><span>line</span><span>covering</span></div></div>`); } }
  const pr=Array.isArray(p.proj)&&p.proj[0]!=null?p.proj:null, f1=v=>(+v).toFixed(k==='hk'||k==='sc'?1:0);
  const rows=[];
  if(pr) rows.push(`<div><span>Model projected</span><b class="mono">${esc(g.away.abbr)} ${f1(pr[0])} – ${f1(pr[1])} ${esc(g.home.abbr)}</b></div>`);
  rows.push(`<div><span>Now</span><b class="mono">${esc(g.away.abbr)} ${as} – ${hs} ${esc(g.home.abbr)}</b></div>`);
  if(g.state==='in'&&f>=0.12&&f<1&&(k==='fb'||k==='bb'||k==='hk')) rows.push(`<div><span>Scoring pace</span><b class="mono">${esc(g.away.abbr)} ${f1(as/f)} – ${f1(hs/f)} ${esc(g.home.abbr)}</b></div>`);
  const prog=g.state==='in'?`<div class="ar-prog" aria-label="${Math.round(f*100)} percent of the game played"><i style="width:${(f*100).toFixed(1)}%"></i></div><span class="ar-progl">${Math.round(f*100)}% of the game played</span>`:'';
  return `<section class="nx-card ar-trk"><div class="ar-h"><span>Model tracker</span><em>stats only</em></div>${out.join('')}<div class="ar-tr">${rows.join('')}</div>${prog}</section>`;
}

/* ---------- football drive chart ---------- */
function arDriveChart(x,sm){
  if(!sm||sm.k!=='fb') return '';
  const g=x.g, aid=String(g.away.id), all=(sm.drives||[]).concat(sm.cur?[sm.cur]:[]).reverse();   // Dec 14 2026 (the owner): newest drive on top
  const abs=(ytez,tid)=>String(tid)===aid?100-ytez:ytez;
  const cls=d=>{ const r=(d.res||'')+' '+(d.desc||''); if(d.live) return 'lv'; if(/(interception|fumble|blocked|punt|kickoff|safety).*touchdown|return touchdown/i.test(d.res||'')) return 'to'; if(/touchdown/i.test(r)) return 'td';   /* Dec 15 2026 (the owner): a pick-six or fumble-return TD is the OTHER team's score: show it as a turnover, not a TD drive */ if(/field goal/i.test(d.res||'')&&!/miss|block/i.test(d.res||'')) return 'fg'; if(/punt/i.test(r)) return 'pt'; if(/interception|fumble|turnover|blocked/i.test(r)) return 'to'; if(/downs|missed|safety/i.test(r)) return 'dn'; return 'ot'; };
  const rows=all.map(d=>{ const pl=d.plays.filter(p=>p.s&&!arNoBar(p.ty)); if(!pl.length) return '';
    const T=d.tid===aid?g.away:g.home, dir=d.tid===aid?1:-1, s=abs(pl[0].s.ytez,pl[0].s.team), c=cls(d);
    const lp=pl[pl.length-1]; let e=c==='td'?(dir>0?100:0):(lp.e?abs(lp.e.ytez,lp.e.team):s);
    if(c==='to'&&lp.s) e=Math.max(0,Math.min(100,abs(lp.s.ytez,lp.s.team)+dir*(lp.sy||0))); if(c==='to'&&/touchdown/i.test(d.res||'')) e=s+dir*2;   // a pick-six: the drive ends where the ball was lost
    const P=a=>6+a*0.88, lo=P(Math.min(s,e)), w=Math.max(.8,Math.abs(e-s)*0.88);
    return `<div class="ar-dcr ${c}"><span class="ar-dct">${arLogo(T,'ar-xs')}<b>${esc(T.abbr||d.ab)}</b></span><div class="ar-dcf"><i class="ez l"></i><i class="ez r"></i><i class="mid"></i><i class="br" style="left:${lo}%;width:${w}%"></i><i class="hd ${dir>0?'r':'l'}" style="left:${P(e)}%"></i></div><span class="ar-dcres"><b>${esc(d.live?'In progress':(d.res||'—'))}</b><em class="mono">${esc((d.desc||'').replace(/ yards?/,' yd').replace(/ plays?/,' pl'))}</em></span></div>`; }).join('');
  if(!rows) return '';
  return `<section class="nx-card ar-dc"><div class="ar-ct2"><h3>Drive chart</h3><span>${esc(g.away.abbr||'')} → · ← ${esc(g.home.abbr||'')}</span></div>${rows}<div class="ar-leg"><span><i style="background:#16A34A"></i>TD</span><span><i style="background:#EAB308"></i>FG</span><span><i style="background:#64748B"></i>Punt</span><span><i style="background:#A855F7"></i>Turnover</span><span><i style="background:#EF4444"></i>Downs / missed</span></div></section>`;
}

/* ---------- hot players (leader badges) ---------- */
const AR_HOT={passingYards:300,rushingYards:100,receivingYards:100,points:30,rebounds:15,assists:12,goals:2,totalShots:6,saves:7};
const arIsHot=(c,v,lg)=>{ let t=AR_HOT[c]; if(t==null||v==null) return false; if(lg==='cbb'&&c==='points') t=25; if(AR_KIND[lg]==='hk'&&c==='points') t=3; if(AR_KIND[lg]==='hk'&&c==='assists') t=3; return +v>=t; };

/* ---------- celebrations, big plays, alerts ---------- */
function arLastPid(sm){ if(!sm) return ''; if(sm.k==='fb'){ const d=sm.cur||sm.drives[sm.drives.length-1]; const p=d&&d.plays[d.plays.length-1]; return p?p.id:''; }
  const L=sm.k==='sc'?sm.ev:sm.plays; return L&&L.length?L[L.length-1].id:''; }
function arDetect(x,sm){
  const key=arKey(x), g=x.g, k=AR_KIND[x.lg], as=+g.away.score||0, hs=+g.home.score||0, lp=arLastPid(sm), prev=S.ar.seen[key], now=Date.now();
  S.ar.seen[key]={as,hs,lp:lp||(prev&&prev.lp)||'',t:now};
  if(!prev||g.state==='pre'||now-prev.t>120000) return null;
  const ev={};
  const da=as-prev.as, dh=hs-prev.hs;
  if(da>0||dh>0){ const side=dh>da?'h':'a', d=side==='h'?dh:da;
    if(k==='bb'){ const pm=prev.hs-prev.as, nm=hs-as; if(pm&&nm&&Math.sign(pm)!==Math.sign(nm)) ev.cele={side,txt:'LEAD CHANGE',sm:true}; }
    else { let txt=k==='hk'||k==='sc'?'GOAL':'SCORE';
      if(k==='fb') txt=d>=6?'TOUCHDOWN':d===3?'FIELD GOAL':d===2?'SAFETY':d===1?'EXTRA POINT':'SCORE';
      if(k==='bs'){ const r=sm&&sm.plays.filter(p=>p.ty==='Play Result'||p.sc).slice(-1)[0]; txt=r&&/home run|homered/i.test(r.txt)?'HOME RUN':d>1?`${d} RUNS SCORE`:'RUN SCORES'; }
      ev.cele={side,txt,sm:k==='fb'&&d<3}; } }
  if(lp&&prev.lp&&lp!==prev.lp){ ev.np=true;
    if(k==='fb'&&!ev.cele){ const d=sm.cur||sm.drives[sm.drives.length-1], p=d&&d.plays[d.plays.length-1];
      if(p&&arKind(p)==='to') ev.big='TURNOVER'; else if(p&&!arNoBar(p.ty)&&p.sy>=20) ev.big=`BIG PLAY · +${p.sy} YDS`; else if(p&&arKind(p)==='sack') ev.big='SACK'; } }
  return ev.cele||ev.np||ev.big?ev:null;
}
function arChime(big){
  try{ const C=S.ar.ac||(S.ar.ac=new (window.AudioContext||window.webkitAudioContext)()); if(C.state==='suspended') C.resume(); const t=C.currentTime;
    (big?[[659,0],[880,.13],[1175,.26]]:[[740,0],[988,.12]]).forEach(([f,d])=>{ const o=C.createOscillator(), gn=C.createGain(); o.type='triangle'; o.frequency.value=f; gn.gain.setValueAtTime(0.0001,t+d); gn.gain.exponentialRampToValueAtTime(0.22,t+d+0.02); gn.gain.exponentialRampToValueAtTime(0.0001,t+d+0.4); o.connect(gn); gn.connect(C.destination); o.start(t+d); o.stop(t+d+0.45); }); }catch(_){}
  try{ if(navigator.vibrate) navigator.vibrate(big?[120,60,120]:70); }catch(_){}
}
function arFX(x,ev){
  if(!ev) return; const g=x.g, tc=arTC(g,AR_KIND[x.lg]);
  if(ev.np){ const fc=document.querySelector('#hist .ar-fc'); if(fc&&!AR_RM()){ fc.classList.add('anim'); setTimeout(()=>fc.classList.remove('anim'),2200); } }
  if(ev.cele||ev.big){
    const side=ev.cele?ev.cele.side:null, T=side?(side==='h'?g.home:g.away):null, col=side?(side==='h'?tc.h:tc.a):'#334155';
    const o=document.createElement('div'); o.className='ar-cel'+(ev.cele&&!ev.cele.sm?' big':' sm'); o.setAttribute('role','status'); o.style.setProperty('--cc',col);
    let conf=''; if(ev.cele&&!ev.cele.sm&&!AR_RM()){ const cs=[col,'#ffffff','#FACC15',col]; for(let i=0;i<34;i++){ const a=Math.random()*Math.PI*2, r=120+Math.random()*220; conf+=`<i style="--dx:${(Math.cos(a)*r).toFixed(0)}px;--dy:${(Math.sin(a)*r-80).toFixed(0)}px;--rt:${(Math.random()*720-360).toFixed(0)}deg;background:${cs[i%4]};animation-delay:${(Math.random()*.12).toFixed(2)}s"></i>`; } }
    o.innerHTML=`<div class="ar-celc">${T?arLogo(T,'ar-cell'):''}<b>${esc(ev.cele?ev.cele.txt:ev.big)}</b>${T?`<span>${esc(T.short||T.abbr||'')}</span>`:''}</div>${conf}`;
    document.body.appendChild(o); setTimeout(()=>o.remove(),ev.cele&&!ev.cele.sm?2800:2000); }
  if(S.ar.al&&(ev.cele)) arChime(!ev.cele.sm);
}

/* ---------- Red Zone mode ---------- */
function arRZCands(){
  const c=[];
  for(const lg of ['nfl','cfb']) for(const g of ((S.home.ev||{})[lg]||[])) if(g.state==='in'&&g.situation&&g.situation.isRedZone) c.push({lg,g,w:Math.abs((+g.away.score||0)-(+g.home.score||0))});
  for(const g of ((S.home.ev||{}).mlb||[])) { const si=g.situation||{}; if(g.state==='in'&&g.period>=7&&(si.onSecond||si.onThird)&&Math.abs((+g.away.score||0)-(+g.home.score||0))<=2) c.push({lg:'mlb',g,w:10+Math.abs((+g.away.score||0)-(+g.home.score||0))}); }
  return c.sort((a,b)=>a.w-b.w);
}
function arRZ(){
  if(!S.ar.rz){ if(S.ar.rzOn){ S.ar.sel=S.ar.rzHome||S.ar.sel; S.ar.rzOn=null; } return; }
  const cs=arRZCands(), has=kk=>cs.some(c=>arKey(c)===kk);
  if(S.ar.rzSkip&&!has(S.ar.rzSkip)) S.ar.rzSkip=null;
  if(S.ar.rzOn){ if(has(S.ar.rzOn)) return; S.ar.sel=S.ar.rzHome||S.ar.sel; S.ar.rzOn=null; }
  const cur=arSel(); if(cur&&has(arKey(cur))) return;
  const c=cs.find(z=>arKey(z)!==S.ar.rzSkip); if(!c) return;
  S.ar.rzHome=cur?arKey(cur):S.ar.sel; S.ar.rzOn=arKey(c); S.ar.sel=arKey(c); S.ar.sf='both'; S.ar.sp=0;
  if(S.ar.al) arChime(false);
}
function arCtl(){
  return `<div class="ar-ctl"><button type="button" class="ar-tgl" data-arrz="1" aria-pressed="${S.ar.rz}" title="Jumps to a game with a scoring chance (NFL / college red zone, MLB runners in scoring position late and close), then back to your game"><i class="rz"></i>Red Zone mode</button><button type="button" class="ar-tgl" data-aral="1" aria-pressed="${S.ar.al}" title="Chime (and vibrate on Android) when the game you're watching scores"><i class="bl"></i>Score alerts</button></div>`;
}
function arRZBar(){
  if(!S.ar.rz) return '';
  if(!S.ar.rzOn) return `<div class="ar-rzbar idle"><i></i>Red Zone mode is on. Watching for scoring chances…</div>`;
  const [lg,id]=S.ar.rzOn.split('|'), g=((S.home.ev||{})[lg]||[]).find(e=>e.id===id); const [hl,hid]=String(S.ar.rzHome||'').split('|'), hg=((S.home.ev||{})[hl]||[]).find(e=>e.id===hid);
  return `<div class="ar-rzbar"><i></i><b>Red Zone</b><span>${g?esc(`${g.away.abbr} @ ${g.home.abbr}`):''}${lg==='mlb'||lg==='cbase'?' · runners in scoring position':''}</span>${hg?`<button type="button" data-arrzback="1">Back to ${esc(hg.away.abbr+' @ '+hg.home.abbr)}</button>`:''}</div>`;
}
document.addEventListener('click',e=>{ const t=e.target.closest('[data-arrz],[data-aral],[data-arrzback]'); if(!t) return;
  if(t.dataset.arrz){ S.ar.rz=!S.ar.rz; store.set('arrz',S.ar.rz?'1':'0'); arRZ(); renderArena(); loadArena(true); return; }
  if(t.dataset.aral){ S.ar.al=!S.ar.al; store.set('aral',S.ar.al?'1':'0'); if(S.ar.al) arChime(false); renderArena(); return; }
  if(t.dataset.arrzback){ S.ar.rzSkip=S.ar.rzOn; S.ar.sel=S.ar.rzHome||S.ar.sel; S.ar.rzOn=null; renderArena(); loadArena(true); }
});
const arNight=g=>!g.indoor&&(g.date.getHours()>=17||g.date.getHours()<4);
function arMix(pg,si){
  if(!pg.length) return '';
  const by={}; for(const p of pg){ const n=p.ptn||p.pt||'Pitch'; const o=by[n]||(by[n]={n:0,v:0,vn:0,s:0}); o.n++; if(p.v){ o.v+=+p.v; o.vn++; } if(arPK(p.ty)!=='ball') o.s++; }
  const L=Object.entries(by).sort((a,b)=>b[1].n-a[1].n), who=si&&si.pitcher&&si.pitcher.athlete?(si.pitcher.athlete.shortName||si.pitcher.athlete.displayName):'';
  return `<div class="ar-mix"><div class="ar-mixh">${who?esc(who)+' · ':''}${pg.length} pitches · mph</div>${L.map(([n,o])=>`<div class="ar-mixr" title="${Math.round(o.s/o.n*100)}% strikes"><span>${esc(n)}</span><b class="mono">${Math.round(o.n/pg.length*100)}%</b><em class="mono">${o.vn?Math.round(o.v/o.vn):''}</em><i style="width:${Math.round(o.n/pg.length*100)}%"></i></div>`).join('')}</div>`;
}
/* Dec 13 2026 (the owner): arrows step through the game picker; ←/→ keys do the same on desktop. */
function arStep(d){
  const x=arSel(); if(!x) return; let xs=arGames(); if(!xs.some(y=>arKey(y)===arKey(x))) xs=[x].concat(xs);
  const i=xs.findIndex(y=>arKey(y)===arKey(x)), j=Math.max(0,Math.min(xs.length-1,i+d)); if(j===i) return;
  const v=arKey(xs[j]); S.ar.sel=v; store.set('arsel',v); S.ar.more=false; S.ar.rzOn=null; S.ar.sf='both'; S.ar.sp=0; S.ar.center=true;
  if(j>=(S.ar.all?999:30)) S.ar.all=true; renderArena(); loadArena(true);
}
document.addEventListener('click',e=>{ const t=e.target.closest('[data-arstep]'); if(t&&!t.disabled) arStep(+t.dataset.arstep); });
document.addEventListener('keydown',e=>{ if(S.league!=='arena'||e.altKey||e.ctrlKey||e.metaKey||(e.key!=='ArrowLeft'&&e.key!=='ArrowRight')) return; const a=document.activeElement; if(a&&(/^(input|textarea|select)$/i.test(a.tagName)||a.isContentEditable)) return; e.preventDefault(); arStep(e.key==='ArrowLeft'?-1:1); });
function renderArena(){
  if(S.league==='arena') navSync();
  const el=$('hist');
  const any=AR_LG.some(l=>((S.home.ev||{})[l]||[]).length);
  if(!any){ el.innerHTML=`<div class="ar-wrap"><div class="nx-sh"><h2>Arena</h2></div><div class="nx-empty">${S.ar.t?'No games today in the sports Arena covers.':'Loading games…'}</div></div>`; return; }
  const x=arSel();
  const sp=AR_LG.filter(l=>arList(l).length), lvN=l=>arList(l).filter(y=>y.g.state==='in').length;
  if(S.ar.f!=='all'&&!sp.includes(S.ar.f)&&!(x&&x.lg===S.ar.f)) S.ar.f='all';
  const tabs=`<div class="td-tabs ar-tabs" role="tablist">${['all',...sp].map(l=>{ const n=l==='all'?AR_LG.reduce((s,k)=>s+lvN(k),0):lvN(l); return `<button type="button" role="tab" data-arf="${l}" aria-selected="${S.ar.f===l}">${l==='all'?'All':esc(HLG[l]||LEAGUES[l].label)}${n?` <span class="ar-tl">${n}</span>`:''}</button>`; }).join('')}</div>`;
  let xs=arGames(); const cap=S.ar.all?999:30, extra=xs.length-cap;
  if(x&&!xs.some(y=>arKey(y)===arKey(x))) xs=[x].concat(xs);
  const ix=x?xs.findIndex(y=>arKey(y)===arKey(x)):-1;
  const arw=(d,l,lab)=>`<button type="button" class="ar-arw" data-arstep="${d}" aria-label="${lab}"${(d<0?ix<=0:ix>=xs.length-1)?' disabled':''}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${l}" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg></button>`;
  const picker=`<div class="ar-pkw">${arw(-1,'M15 5 L8 12 L15 19','Previous game')}<nav class="ar-pick" aria-label="Pick a game">${xs.slice(0,cap).map(y=>arChip(y,!!x&&arKey(y)===arKey(x))).join('')}${extra>0?`<button type="button" class="ar-chip ar-mo" data-arall="1">+${extra} more</button>`:''}</nav>${arw(1,'M9 5 L16 12 L9 19','Next game')}${ix>=0&&xs.length>1?`<span class="ar-pkn mono">${ix+1}/${xs.length}</span>`:''}</div>`;
  if(!x){ el.innerHTML=`<div class="ar-wrap"><div class="nx-sh"><h2>Arena</h2></div>${tabs}${arCtl()}<div class="nx-empty">No games here right now.</div></div>`; return; }
  const g=x.g, k=AR_KIND[x.lg], sm=S.ar.sum[arKey(x)], ev=arDetect(x,sm);
  const TT={bb:'Shot chart',hk:'Shots on the rink',sc:'Shots on the pitch',bs:'Field and strike zone'};
  let surf;
  if(k==='fb') surf=arFieldCard(x,sm);
  else { const dd=k==='bs'?arStatus(x,sm):'', tc=arTC(g,k);
    if(AR_BD){ const body=k==='bb'?arBBHTML(x,sm):k==='hk'?arHKHTML(x,sm):k==='sc'?arSCHTML(x,sm):arBSHTML(x,sm), i=body.indexOf('<div class="ar-leg">');
      surf=`<section class="nx-card ar-fc ${k}" style="--tca:${tc.a};--tch:${tc.h}"><div class="ar-bw ${k}">${arBoard(x,sm)}${body.slice(0,i)}</div>${body.slice(i)}${arFiltBar(x,sm)}${arLastCard(x,sm)}</section>${k==='sc'?arTimeline(x,sm):''}`; }
    else surf=`<section class="nx-card ar-fc ${k}${(k==='sc'||k==='bs')&&arNight(g)?' night':''}" style="--tca:${tc.a};--tch:${tc.h}"><div class="ar-ct2"><h3>${TT[k]}</h3><span>${esc(arStatusTxt(g))}</span></div>${arFiltBar(x,sm)}${dd?`<div class="ar-ab">${dd}</div>`:''}${k==='bb'?arBBHTML(x,sm):k==='hk'?arHKHTML(x,sm):k==='sc'?arSCHTML(x,sm):arBSHTML(x,sm)}${arLastCard(x,sm)}</section>${k==='sc'?arTimeline(x,sm):''}`; }
  let info='';
  if(k==='bb') info=arBBStats(g,sm,x.lg==='cbb'); else if(k==='hk') info=arHKStats(g,sm); else if(k==='sc') info=arSCStats(g,sm);
  const pk0=el.querySelector('.ar-pick'), pkL=pk0?pk0.scrollLeft:0;
  el.innerHTML=`<div class="ar-wrap">${tabs}${arCtl()}${arRZBar()}${picker}${AR_BD?'':arHeader(x,sm)}
    <div class="ar ar2">
      <div class="ar-main">${surf}${arGameCard(x,sm,k==='fb'?arFBStats(g,sm):info)}</div>
      <div class="ar-side">${arModel(g,x.lg)}${arTracker(x)}${arMomentum(x,sm)}${k==='bb'?arBBZones(g,sm):''}</div>
    </div></div>`;
  const pk=el.querySelector('.ar-pick'), on=pk&&pk.querySelector('.ar-chip.on');
  if(pk){ pk.scrollLeft=pkL; if(on&&(S.ar.center||on.offsetLeft<pk.scrollLeft||on.offsetLeft+on.offsetWidth>pk.scrollLeft+pk.clientWidth)){ const L=on.offsetLeft-pk.offsetLeft-(pk.clientWidth-on.offsetWidth)/2; if(S.ar.center&&!AR_RM()) pk.scrollTo({left:L,behavior:'smooth'}); else pk.scrollLeft=L; } }
  S.ar.center=false;
  arFX(x,ev);
}

document.addEventListener('click',e=>{
  const t=e.target.closest('[data-arsel],[data-armore],[data-arf],[data-arall]'); if(!t) return;
  if(t.dataset.armore){ S.ar.more=true; renderArena(); return; }
  if(t.dataset.arall){ S.ar.all=true; renderArena(); return; }
  if(t.dataset.arf){ S.ar.f=t.dataset.arf; store.set('arf',S.ar.f); S.ar.all=false; const xs=arGames(); const cur=arSel(); if(S.ar.f!=='all'&&(!cur||cur.lg!==S.ar.f)&&xs[0]){ S.ar.sel=arKey(xs[0]); store.set('arsel',S.ar.sel); } renderArena(); loadArena(true); return; }
  const v=t.dataset.arsel||t.dataset.arena; S.ar.sel=v; store.set('arsel',v); S.ar.more=false; S.ar.rzOn=null; S.ar.sf='both'; S.ar.sp=0;
  if(t.dataset.arsel){ renderArena(); loadArena(true); return; }
  const lg=v.split('|')[0]; if(S.ar.f!=='all'&&S.ar.f!==lg){ S.ar.f=lg; store.set('arf',lg); }
  setMenu(false); S.league='arena'; store.set('league','arena'); S.token++; clearTimeout(S.timer); S.events=[]; S.open.clear(); render(); openView(); window.scrollTo(0,0);
});
document.addEventListener('toggle',e=>{ const d=e.target; if(d&&d.dataset&&d.dataset.ardr) S.ar.open[d.dataset.ardr]=d.open; },true);

function lastText(x,sm){ if(!sm) return ''; if(sm.k==='fb'){ const d=sm.cur||sm.drives[sm.drives.length-1], p=d&&d.plays[d.plays.length-1]; return p?p.txt:''; }
  const L=sm.k==='sc'?sm.ev.slice().sort((a,b)=>a.seq-b.seq):(sm.plays||[]).filter(p=>p.txt); return L&&L.length?L[L.length-1].txt||'':''; }
/* the three plays that moved the win chance most, in game order, in a few words */
function swings(x,sm,v,from){
  if(!sm||!sm.wp) return []; const M=arPlayIndex(sm), F={}, g=x.g, out=[]; if(sm.k==='fb') for(const d of (sm.drives||[]).concat(sm.cur?[sm.cur]:[])) for(const p of d.plays) F[p.id]=p;
  for(let i=Math.max(1,from||1);i<sm.wp.length;i++){ const d=sm.wp[i].h-sm.wp[i-1].h; if(Math.abs(d)>=4&&M[sm.wp[i].id]) out.push({i,dd:d}); }
  const pick=[]; for(const o of out.sort((a,b)=>Math.abs(b.dd)-Math.abs(a.dd))){ if(pick.length===3) break; if(pick.every(q=>Math.abs(q.i-o.i)/v.length>.045)) pick.push(o); }
  return pick.sort((a,b)=>a.i-b.i).map(o=>{ const id=sm.wp[o.i].id, m=M[id], p=F[id], T=o.dd>0?g.home:g.away; let t='';
    if(p){ const y=Math.abs(p.sy), ty=p.ty||''; t=/touchdown/i.test(ty)||/touchdown/i.test(p.txt)&&p.sc?(y?`${y}-yard touchdown`:'Touchdown'):/intercept/i.test(ty)?'Interception':/fumble/i.test(ty)&&p.to?'Lost fumble':/field goal/i.test(ty)?(/good/i.test(ty)?`${y||''}-yard field goal`.replace(/^-/,''):'Missed field goal'):/sack/i.test(ty)?'Sack':/incomplet/i.test(ty)?'Incomplete pass':/penalty/i.test(ty)?'Penalty':/pass/i.test(ty)?`${y}-yard pass`:/rush/i.test(ty)?`${y}-yard run`:/punt/i.test(ty)?'Punt':/kickoff/i.test(ty)?'Kickoff return':ty; }
    if(!t){ t=String(m.txt||'').replace(/^\([^)]*\)\s*/,''); if(t.length>44) t=t.slice(0,42).replace(/\s\S*$/,'')+'…'; }
    const per=m.q?(sm.k==='bs'?m.clk:`${arPerShort(x.lg,m.q)} ${m.clk||''}`).trim():''; return {i:o.i,id,txt:t+(per?`, ${per}`:''),ab:T.abbr||'',d:Math.round(Math.abs(o.dd))}; });
}
/* the latest shots for Home's lanes, in % of the court, rink or pitch; the away team goes right in every sport. k: g = scored, o = on target, m = missed */
function shots(x,sm){
  if(!sm) return []; const g=x.g, aid=String(g.away.id); let L=[];
  if(sm.k==='bb') L=sm.plays.filter(p=>p.shot&&p.x!=null&&!arFT(p)&&p.team).slice(-10).map(p=>{ const aw=p.team===aid; return {x:aw?100-p.y/.94:p.y/.94,y:aw?100-p.x*2:p.x*2,h:!aw,k:p.made?'g':'m'}; });
  else if(sm.k==='hk'||sm.k==='sc'){ const isH=tn=>teamIs(tn,g.home)||(!!tn&&nrm(g.home.full)===nrm(tn));
    const A=sm.k==='hk'?sm.plays.filter(p=>p.x!=null&&/^(shot|goal|missed)/i.test(p.ty)).map(p=>{ const {away,X,Y}=arHKNorm(p,aid); return {x:(X+100)/2,y:(42.5-Y)/.85,h:!away,k:/^goal/i.test(p.ty)?'g':/^shot/i.test(p.ty)?'o':'m'}; })
      :sm.ev.slice().sort((a,b)=>a.seq-b.seq).filter(e=>e.x!=null&&e.y!=null&&/goal|shot/i.test(e.ty)&&!/disallow|cancel/i.test(e.ty)).map(e=>{ const h=isH(e.tn); return {x:h?100-e.x:+e.x,y:h?100-e.y:+e.y,h,k:/goal/i.test(e.ty)?'g':/on target/i.test(e.ty)?'o':'m'}; });
    L=A.filter((s,i)=>s.k==='g'||i>=A.length-6); }   // every goal, plus the last six tries
  if(L.length) L[L.length-1].l=true; return L.map(s=>Object.assign(s,{x:Math.max(1.5,Math.min(98.5,s.x)),y:Math.max(8,Math.min(92,s.y))}));
}
window.__GC_AR={renderArena,loadArena,arParse,lastText,swings,shots};
})();

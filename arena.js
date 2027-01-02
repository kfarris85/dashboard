/* Game Center: Arena (split out of index.html Dec 15 2026). Loaded by arenaLoad() in app.js the first time the Arena
   opens; gets the Game Center's shared state and helpers from window.__GC and hands back renderArena/loadArena. */
(function(){
'use strict';
/* Dec 15 2026 (the owner): ESPN writes the yard line with a short code that can differ from the team abbreviation
   ("BUF 41" for BUFF, "UNT 30" for UNT). Match it to the closer of the two teams, not exact text only. */
function fbOwnSide(tok,own,opp){ const t=String(tok||'').toUpperCase(), a=String(own&&own.abbr||'').toUpperCase(), b=String(opp&&opp.abbr||'').toUpperCase();
  if(t===a) return true; if(t===b) return false; const cp=(x,y)=>{ let i=0; while(i<x.length&&i<y.length&&x[i]===y[i]) i++; return i; }; return cp(t,a)>=cp(t,b); }
const {cbKeep,d1Only,S,store,ymd,inSeason,LEAGUES,getJSON,API,norm,esc,nxDay,nxTime,teamIs,nrm,findPick,nxML,sideOf,nxHeat,nxAbbrPick,nxHeatW,liveClock,HLG,ledCol,navSync,$,setMenu,render,openView,AR_LG,AR_KIND,arCol,BUILD,NOODDS,fpHead,fpRun,fpNm,FP_ONE,hhWp,hxWin,ycModel,nxFav,hxClock,homeLg,homeDue,sumLoad,pressed,gameOff,hkOT}=window.__GC;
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
const arX=a=>((10+Math.max(0,Math.min(100,a)))/1.2).toFixed(3)+'%';
/* (moved to app.js: shared with Home and Multiview) */
const arKey=x=>x.lg+'|'+x.g.id;
function arList(lg){
  const now=Date.now(), today=ymd(new Date()), fb=AR_KIND[lg]==='fb';
  return ((S.home.ev||{})[lg]||[]).filter(g=>cbKeep(lg,g)).filter(g=>g.state==='in'||ymd(g.date)===today||(g.state==='pre'&&g.date-now<(fb?36:20)*36e5)||(g.state==='post'&&now-g.date<20*36e5)).map(g=>({lg,g}));
}
/* Dec 27 2026 (the owner picked layouts 1 and 3 mixed: the scoreboard's colors with the newspaper's story): one page for
   every sport. Tabs and switches, game filters, the games as newspaper columns, a headline, the board and field in one
   steel frame with its filters underneath, then the picks, the win chance, the leaders and the box. */
/* the game's two colors, used everywhere: arPair = the board (team colors as they are), arHues = the same two bright
   enough to read as numbers and thin bars on navy, arMarks = the marks on a court, rink, pitch or diamond */
const arRGB=c=>[1,3,5].map(i=>parseInt(String(c).slice(i,i+2),16)||0), arHex=v=>'#'+v.map(n=>Math.round(Math.max(0,Math.min(255,n))).toString(16).padStart(2,'0')).join(''), arFar=(p,q)=>{ const a=arRGB(p), b=arRGB(q); return a.reduce((n,v,i)=>n+Math.abs(v-b[i]),0); };
const arRL=v=>{ const f=v.map(n=>{ n/=255; return n<=.03928?n/12.92:Math.pow((n+.055)/1.055,2.4); }); return .2126*f[0]+.7152*f[1]+.0722*f[2]; };
function arPair(g){
  const A=g.away, H=g.home, ok=c=>/^#[0-9a-f]{6}$/i.test(c)?c:'#334155', tc={a:ok(arBdCol(A)),h:ok(arBdCol(H))};
  if(arFar(tc.a,tc.h)<110) for(const [k,t,o] of [['h',H,tc.a],['a',A,tc.h]]){ const c=ok(arBdCol({color:t.alt,alt:t.color})); if(arFar(c,o)>=110){ tc[k]=c; break; } }   // two navies: one team takes its second color
  return tc;
}
function arBright(c){   // same hue, lifted until it reads 5 to 1 on the page's navy
  const [r,g,b]=arRGB(c).map(n=>n/255), mx=Math.max(r,g,b), mn=Math.min(r,g,b), d=mx-mn; let h=0, l=(mx+mn)/2, s=d?d/(1-Math.abs(2*l-1)):0;
  if(d) h=mx===r?((g-b)/d+6)%6:mx===g?(b-r)/d+2:(r-g)/d+4; if(s>.2) s=Math.max(.6,Math.min(.9,s));
  const out=()=>{ const C=(1-Math.abs(2*l-1))*s, X=C*(1-Math.abs(h%2-1)), m=l-C/2, i=Math.floor(h)%6; return [[C,X,0],[X,C,0],[0,C,X],[0,X,C],[X,0,C],[C,0,X]][i].map(n=>(n+m)*255); };
  while(l<.95&&(arRL(out())+.05)/(.0051+.05)<5) l+=.02; return arHex(out());
}
function arHues(g){ const p=arPair(g), a=arBright(p.a); let h=arBright(p.h); if(arFar(a,h)<105) h=arFar(a,'#E8EDF5')<140?'#F5B544':'#E8EDF5'; return {a,h}; }
function arMarks(g,k){ const p=arPair(g), H=arHues(g);
  if(k==='sc'||k==='bs') return Object.fromEntries(['a','h'].map(s=>[s,arFar(H[s],'#2E7D32')<170?'#F8FAFC':H[s]]));
  const dk=c=>{ let v=arRGB(c); while(arRL(v)>.42) v=v.map(n=>n*.92); return arHex(v); }; return {a:dk(p.a),h:dk(p.h)}; }
const arVars=(g,k)=>{ const p=arPair(g), H=arHues(g), m=arMarks(g,k); return `--tca:${p.a};--tch:${p.h};--hia:${H.a};--hih:${H.h};--ca:${m.a};--ch:${m.h}`; };
/* who took the shot: hockey names the shooter, basketball starts the line with him ("X blocks Y 's layup" = Y's shot) */
const arWho=p=>{ const a=(p.participants||[]).find(q=>q.type==='shooter'||q.type==='scorer'); if(a&&a.athlete&&a.athlete.displayName) return a.athlete.displayName;
  const t=String(p.text||''), b=/\bblocks\s+(.+?)\s*['’]s\b/i.exec(t); if(b) return b[1]; const m=/^(.+?)\s+(?:makes|made|misses|missed)\b/i.exec(t); return m?m[1]:''; };
const arSecs=c=>{ const m=/^(\d+):(\d+)/.exec(String(c||'')); return m?+m[1]*60+ +m[2]:parseFloat(c)||0; };
const arClutch=(lg,p)=>{ if((p.q||0)<(lg==='cbb'?2:4)||arSecs(p.clk)>300) return false; const v=p.made?p.val||0:0, d=(+p.as||0)-(+p.hs||0); return Math.min(Math.abs(d),Math.abs(d-v),Math.abs(d+v))<=5; };   // last five minutes or overtime, within five before or after the shot
const arShotOk=(x,p,zn)=>{ const aid=String(x.g.away.id); if(!arF(p.team===aid?'a':'h',p.q)) return false; if(S.ar.pl&&p.who!==S.ar.pl) return false; const f=S.ar.sh||'all';
  if(AR_KIND[x.lg]==='hk') return S.ar.hv==='z'||f==='all'||(f==='on'?/^(shot|goal)/i:/^goal/i).test(p.ty);
  if(S.ar.clu&&!arClutch(x.lg,p)) return false; if(zn||S.ar.bv==='z') return true;
  return f==='all'||(f==='made'?p.made:f==='miss'?!p.made:p.pa===3||/three point/i.test(p.txt)); };
const arNone=(all,n,w)=>all&&!n?`<div class="ax-none"><b>No ${w} match these filters</b><button type="button" data-arclr="1">Clear filters</button></div>`:'';
function arReset(){ Object.assign(S.ar,{sf:'both',sp:0,sh:'all',pl:'',clu:false}); }
arReset(); if(S.ar.gm===undefined) S.ar.gm=store.get('argm')||'';
/* game filters: a league tab says which sport, these say which games */
const AR_TIGHT={fb:8,bb:6,hk:1,sc:1,bs:2};
const AR_GM=[['','All'],['live','Live'],['close','Close'],['mine','My teams'],['up','Upsets'],['post','Finals'],['pre','Later today']];
function arUpset(x){ if(x.g.state==='pre') return false; const w=hxWin(x.g), m=w&&ycModel(x.g,findPick(x.g,x.lg)); return !!m&&(m.sd===w?m.pct:100-m.pct)<50; }
function arGmOk(x){ const f=S.ar.gm, g=x.g; return !f||(f==='live'?g.state==='in':f==='close'?g.state==='in'&&Math.abs((+g.away.score||0)-(+g.home.score||0))<=AR_TIGHT[AR_KIND[x.lg]]:f==='mine'?nxFav(x.lg,g):f==='up'?arUpset(x):f==='post'?g.state==='post'&&!gameOff(g):g.state==='pre'&&ymd(g.date)===ymd(new Date())); }
function arGames(f){
  f=f||S.ar.f; const r={in:0,pre:1,post:2};
  let xs=[]; for(const lg of AR_LG) if(f==='all'||f===lg) xs=xs.concat(arList(lg));
  if(!xs.length&&f!=='all'){ xs=((S.home.ev||{})[f]||[]).filter(g=>cbKeep(f,g)&&g.state==='post').sort((a,b)=>b.date-a.date).slice(0,6).map(g=>({lg:f,g})); }
  return xs.sort((a,b)=>(r[a.g.state]??3)-(r[b.g.state]??3)||(a.g.state==='post'?b.g.date-a.g.date:a.g.date-b.g.date)||AR_LG.indexOf(a.lg)-AR_LG.indexOf(b.lg));
}
const arShown=()=>arGames().filter(arGmOk);
function arSel(){
  const [lg,id]=String(S.ar.sel||'').split('|');
  if(lg&&id){ const g=((S.home.ev||{})[lg]||[]).find(e=>e.id===id); if(g) return {lg,g}; }
  if(S.ar.def){ const [l,i]=S.ar.def.split('|'), g=((S.home.ev||{})[l]||[]).find(e=>e.id===i); if(g) return {lg:l,g}; }   // nothing picked: the game already on screen stays, even after it ends
  return arShown()[0]||arGames()[0]||arGames('all')[0]||null;
}
/* Jan 1 2027: the Arena no longer has its own loop. Scores are the ones the ticker and Home keep (homeLg: each sport lands on its own, and an
   older copy never replaces a newer one). The game on screen gets its plays on a clock of its own, set by ESPN's countdown. The
   heartbeat below starts both, so an error or a sleeping phone can't stop them. */
async function loadArena(force){
  const now=Date.now(), x=arSel(), on=x?x.lg:(S.ar.f!=='all'?S.ar.f:null), early=new Date().getHours()<6; S.ar.t0=S.ar.t0||now; arSum(force);
  await Promise.all(AR_LG.filter(inSeason).filter(lg=>!S.home.ev[lg]||(force&&lg===on)||homeDue(lg,now)||(early&&LEAGUES[lg].nav==='day'&&!S.home.yd[lg])).map(homeLg));
  S.ar.t=Date.now(); if(!S.home.t) S.home.t=S.ar.t; arLand();
}
/* a redraw between finger down and finger up would swallow the tap, so wait for the finger */
function arSoon(f){ if(S.league!=='arena') return; if(pressed()){ setTimeout(()=>arSoon(f),120); return; } f(); }
function arLand(){ if(pressed()){ arSoon(arLand); return; } if(S.league!=='arena') return; arRZ(); renderArena(); arSum(); }
async function arSum(force){
  const x=arSel(); if(!x||x.g.state==='pre') return; const k=arKey(x), c=S.ar.sum[k], now=Date.now(); if(S.ar.req&&S.ar.req.k===k) return;
  if(S.ar.bad&&S.ar.bad.k===k&&now<S.ar.bad.t) return;
  if(c&&!(force&&now-c.t>3000)&&now<(x.g.state==='in'?c.nx:c.fin?c.t+6e5:c.t+15000)) return;   // just ended: again until the plays say final too
  const o={k,t:now}; S.ar.req=o;
  try{ await sumLoad(x.lg,x.g.id,x.g.state); S.ar.err=false; S.ar.bad=null; }catch(e){ S.ar.err=true; S.ar.bad={k,t:Date.now()+4000}; }
  if(S.ar.req===o) S.ar.req=null; arSoon(renderArena);
}
setInterval(()=>{ if(S.league!=='arena'||document.hidden) return; if(S.ar.rzEnd&&Date.now()-S.ar.rzEnd>=12000) arLand(); else arSum(); },250);
function arAge(){   // the header: how old the score on screen really is
  const x=arSel(), now=Date.now(), at=x&&S.home.at[x.lg]; if(!at) return S.ar.t?'Arena':'Loading games…';
  const t=a=>a<2?'just now':a<60?a+' sec ago':Math.floor(a/60)+' min ago', a=Math.max(0,Math.round((now-at)/1000)); if(x.g.state!=='in') return 'Updated '+(a<60?'just now':t(a));
  const c=S.ar.sum[arKey(x)], p=c?Math.round((now-c.t)/1000):0; return 'Updated '+t(a)+(p>45&&p>a+20?' · plays '+t(p):'');
}
/* The scoreboard usually has a play 4 to 10 s before the plays feed, but not always. late = the plays already have a real one after the
   scoreboard's last play (or the scoreboard is an old copy): then the spot, the down and the last play come from the plays. */
function arSit(x,sm){
  const g=x.g, si=g.state==='in'?(g.situation||{}):{}; if(!sm||AR_KIND[x.lg]!=='fb') return si;
  if((S.home.at[x.lg]||0)<sm.t-20000) return {};
  const id=String((si.lastPlay&&si.lastPlay.id)||''), P=arAllDr(sm).flatMap(d=>d.plays), i=id?P.findIndex(p=>p.id===id):-1;
  return i>=0&&P.slice(i+1).some(p=>p.e&&!arNoBar(p.ty)&&!/timeout|end of|end period|two-minute|official|coin toss/i.test(p.ty||''))?{}:si;
}
const arWPs=d=>(d.winprobability||[]).map(w=>{ let h=+w.homeWinPercentage; if(h<=1) h*=100; return {id:String(w.playId),h}; }).filter(w=>!isNaN(w.h)).map((w,i,L)=>{ const a=L[i-1], b=L[i+1];   // Dec 27 2026: ESPN's one-play glitches (96, 68, 96) are not swings
  return a&&b&&Math.abs(w.h-a.h)>12&&Math.abs(w.h-b.h)>12&&Math.abs(a.h-b.h)<6?{id:w.id,h:(a.h+b.h)/2}:w; });
function arParse(d,lg){
  const k=AR_KIND[lg], base={t:Date.now(),k,wp:arWPs(d),leaders:arLeadersOf(d),sp:arSPOf(d),box:((d.boxscore&&d.boxscore.teams)||[]).map(t=>({tid:String((t.team&&t.team.id)||''),s:Object.fromEntries((t.statistics||[]).flatMap(z=>z.stats?z.stats.map(q=>[z.name+'.'+q.name,q.displayValue]):[[z.name,z.displayValue]]))}))};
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
      return {id:String(p.id||''),txt:p.text||'',ty:(p.type&&p.type.text)||'',team:tm(p),x:ok?+c.x:null,y:ok?+c.y:null,shot:!!p.shootingPlay,made:!!p.scoringPlay,val:+p.scoreValue||0,pa:+p.pointsAttempted||0,q:q(p),qd:(p.period&&p.period.displayValue)||'',clk:clk(p),as:p.awayScore,hs:p.homeScore,str:p.strength&&p.strength.text||'',who:arWho(p)}; });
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
    const who={}; for(const t of (d.boxscore&&d.boxscore.players)||[]) for(const s of t.statistics||[]) if(s.type==='pitching') for(const q of s.athletes||[]) if(q.athlete) who[String(q.athlete.id)]=q.athlete.shortName||q.athlete.displayName||'';
    return Object.assign(base,{plays,who});
  }
  return base;
}
/* ---------- football ---------- */
const arNoBar=ty=>/kickoff|punt|field goal|extra point|two-point|timeout|end period|end of|two-minute|coin toss|official/i.test(ty);
const arRetTD=p=>/touchdown/i.test(p.ty)&&(!!p.to||/interception|fumble return/i.test(p.ty));   // the defense took it back: not the offense's touchdown
function arKind(p){ const t=p.ty; if(/touchdown/i.test(t)) return arRetTD(p)?'to':'td'; if(/fumble/i.test(t)&&/\(own\)/i.test(t)&&!p.to){ const x=p.txt||''; return /sacked/i.test(x)?'sack':/\bpunts?\b|\bkicks?\b/i.test(x)?'oth':/\bpass\b/i.test(x)?'pass':'run'; }   // fell on his own fumble: no turnover
  if(p.to||/interception|fumble/i.test(t)) return 'to'; if(/sack/i.test(t)) return 'sack'; if(/incompletion/i.test(t)) return 'inc'; if(/penalty/i.test(t)) return 'pen'; if(/pass/i.test(t)) return 'pass'; if(/rush/i.test(t)) return 'run'; return 'oth'; }
const arPreOv=x=>x.g.state==='pre'?`<div class="ar-pre"><b>${AR_START[AR_KIND[x.lg]]} ${esc(nxDay(x.g.date)+nxTime(x.g.date))}</b><span>This fills in once the game starts.</span></div>`:'';
/* ---------- marker helpers (SVG) ---------- */
const arDot=(cx,cy,r,col,filled,extra,title)=>`<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${r}" style="fill:${filled?col:'none'};stroke:${filled?'#fff':col}" stroke-width="${filled?r*0.28:r*0.35}" ${extra||''}>${title?`<title>${esc(title)}</title>`:''}</circle>`;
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
  const all=sm&&sm.k==='bb'?sm.plays.filter(p=>p.shot&&p.x!=null&&!arFT(p)):[], shots=all.filter(p=>arShotOk(x,p));
  const last=shots.length?shots[shots.length-1].id:null;
  const m=zones?'':shots.map(p=>{ const away=p.team===aid, X=away?940-p.y*10:p.y*10, Y=away?500-p.x*10:p.x*10, col=away?'var(--ca)':'var(--ch)', l=p.id===last, r=l?13:9.5, t=`<title>${esc(p.txt)}</title>`;
    const ring=l?`<circle cx="${X.toFixed(1)}" cy="${Y.toFixed(1)}" r="${r+9}" class="lr" style="stroke:${col}"/>`:'';
    if(p.made) return `<g${l?' class="ar-new"':''}>${ring}<circle cx="${X.toFixed(1)}" cy="${Y.toFixed(1)}" r="${r}" class="mk" style="fill:${col}"/>${t}</g>`;
    const s=r*0.78, d=`M${(X-s).toFixed(1)} ${(Y-s).toFixed(1)}L${(X+s).toFixed(1)} ${(Y+s).toFixed(1)}M${(X-s).toFixed(1)} ${(Y+s).toFixed(1)}L${(X+s).toFixed(1)} ${(Y-s).toFixed(1)}`;
    return `<g${l?' class="ar-new"':''}>${ring}<path d="${d}" class="mx0"/><path d="${d}" class="mx" style="stroke:${col}"/>${t}</g>`; }).join('');
  const lab=`<text x="235" y="524" class="tl">◀ ${esc(g.home.abbr||'')} shoots</text><text x="705" y="524" class="tl">${esc(g.away.abbr||'')} shoots ▶</text>`;
  const leg=`<div class="ar-leg"><span><i class="c" style="background:var(--ca)"></i>${esc(g.away.abbr||'')}</span><span><i class="c" style="background:var(--ch)"></i>${esc(g.home.abbr||'')}</span>${zones?`<span><i class="c zh"></i>Hot · above league avg</span><span><i class="c zc"></i>Cold · below</span><span><i class="c zg"></i>Near avg or few shots</span>`:`<span><i class="c f"></i>Made</span><span><b class="xk">✕</b>Missed</span>`}<span class="mu">Free throws not shown</span></div>`;
  return `<div class="ar-surf bb${zones?' zv':''}"><svg viewBox="-44 -34 1028 568" role="img" aria-label="${zones?'Hot zones':'Shot chart'}: ${shots.length} shots">${arCourtSVG(x.lg==='cbb',g.home.logo)}${zones?arZonesSVG(x,shots):m}${lab}</svg>${arNone(all.length,shots.length,'shots')}${arPreOv(x)}</div>${leg}`;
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
  const g=x.g, aid=String(g.away.id), zones=S.ar.hv==='z', all=sm&&sm.k==='hk'?sm.plays.filter(p=>p.x!=null&&/^(shot|goal|missed|blocked)/i.test(p.ty)):[], ev=all.filter(p=>arShotOk(x,p));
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
  return `<div class="ar-surf hk${zones?' zv':''}"><svg viewBox="-40 -40 2080 960" role="img" aria-label="${zones?'Danger zones':'Rink'}: ${ev.length} shot attempts">${arRinkSVG(g.home.logo)}${zones?arHKZonesSVG(x,ev):m}${lab}</svg>${arNone(all.length,ev.length,'shots')}${arPreOv(x)}</div><div class="ar-leg"><span><i class="c" style="background:var(--ca)"></i>${esc(g.away.abbr||'')}</span><span><i class="c" style="background:var(--ch)"></i>${esc(g.home.abbr||'')}</span>${leg}</div>`;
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
  const ev=sm&&sm.k==='sc'?sm.ev.filter(e=>e.x!=null&&e.y!=null&&(scS(e)||cor&&/corner/i.test(e.ty))&&arF(isHome(e.tn)?'h':isAway(e.tn)?'a':'x',e.q)):[];
  const lastId=ev.filter(e=>!/corner/i.test(e.ty)).slice(-1).map(e=>e.id)[0];
  const m=ev.map(e=>{ let home=isHome(e.tn); if(!home&&!isAway(e.tn)) return ''; const og=/own goal/i.test(e.ty);   // ESPN files an own goal under the team it counts for
    const X=home?e.x*10.5:(100-e.x)*10.5, Y=home?e.y*6.8:(100-e.y)*6.8, col=home?'var(--ch)':'var(--ca)', goal=scG(e), on=scOn(e), l=e.id===lastId, t=`<title>${esc(e.txt)}</title>`;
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
  return `<div class="ar-bs"><div class="ar-surf bs">${dia}${arPreOv(x)}</div><div class="ar-zone">${zone}${cnt}${pmode?arMix(pg,(sm&&sm.who&&lastP&&sm.who[lastP.pid])||''):cur.length?`<ol class="ar-pl">${cur.map((p,i)=>`<li><i style="background:${AR_PITCH[arPK(p.ty)]}">${i+1}</i><span>${esc(p.ptn||p.pt||'Pitch')}</span><b class="mono">${p.v?Math.round(p.v):''}</b><em>${esc(p.ty)}</em></li>`).join('')}</ol>`:''}</div></div>
    <div class="ar-leg"><span><i class="c" style="background:var(--ca)"></i>${esc(g.away.abbr||'')} hits</span><span><i class="c" style="background:var(--ch)"></i>${esc(g.home.abbr||'')} hits</span><span><i class="c f"></i>Hit</span><span><i class="c o"></i>Out</span><span>Pitches:</span><span><i class="c" style="background:${AR_PITCH.ball}"></i>Ball</span><span><i class="c" style="background:${AR_PITCH.strike}"></i>Strike</span><span><i class="c" style="background:${AR_PITCH.foul}"></i>Foul</span><span><i class="c" style="background:${AR_PITCH.play}"></i>In play</span></div>`;
}
/* ---------- shared pieces ---------- */
function arStatus(x,sm){
  const g=x.g, k=AR_KIND[x.lg]; if(g.state==='pre') return '';
  const si=arSit(x,sm);
  if(k==='fb'){ if(si.downDistanceText) return `${esc(si.downDistanceText)}${si.isRedZone?' <span class="ar-rzb">Red zone</span>':''}`;
    if(g.state==='post') return arCap(gameOff(g)||'final'); const dv=sm&&sm.k==='fb'&&(sm.cur||sm.drives[sm.drives.length-1]); const lp=dv&&dv.plays[dv.plays.length-1];
    return lp&&lp.e&&lp.e.sdd?esc(lp.e.sdd+(lp.e.pt?' at '+lp.e.pt:'')):''; }
  if(k==='bs'&&g.state==='in'){ const r=[si.onFirst&&'1st',si.onSecond&&'2nd',si.onThird&&'3rd'].filter(Boolean);
    const who=[si.batter&&si.batter.athlete&&('AB: '+(si.batter.athlete.shortName||si.batter.athlete.displayName)),si.pitcher&&si.pitcher.athlete&&('P: '+(si.pitcher.athlete.shortName||si.pitcher.athlete.displayName))].filter(Boolean).join(' · ');
    return si.balls!=null?esc(`${si.balls}-${si.strikes} · ${si.outs} out${si.outs===1?'':'s'} · ${r.length?'runners on '+r.join(', '):'bases empty'}`)+(who?`<span class="ar-sub">${esc(who)}</span>`:''):''; }
  if(g.state==='post') return arCap(gameOff(g)||'final');
  const last=si.lastPlay&&si.lastPlay.text;
  if(last) return `<span class="ar-sub">${esc(last.length>140?last.slice(0,137)+'…':last)}</span>`;
  return '';
}
function arPlayRow(p,cls){
  const k=arKind(p), y=arNoBar(p.ty)?'':k==='inc'?'0':k==='td'?'TD':k==='to'?'TO':(p.sy>0?'+':'')+p.sy;
  const yc=k==='td'?'td':k==='to'?'to':p.sy>0&&!arNoBar(p.ty)?'up':p.sy<0?'dn':'';
  return `<div class="ar-p ${cls||''}${k==='td'||arRetTD(p)?' sc':''}"><i class="k-${k}"></i><div><div class="ar-pm mono"><span>${esc(p.s&&p.s.dd?p.s.dd:p.ty)}</span><span>${p.q?'Q'+p.q+' ':''}${esc(p.clk)}</span></div><p>${esc(p.txt)}</p></div>${y?`<b class="mono ${yc}">${y}</b>`:''}</div>`;
}
const arRow=(o)=>`<div class="ar-p ${o.cls||''}"><i style="background:${o.dot||'#94A3B8'}"></i><div><div class="ar-pm mono"><span>${esc(o.l||'')}</span><span>${esc(o.r||'')}</span></div><p>${esc(o.txt||'')}</p></div>${o.b?`<b class="mono ${o.bc||''}">${esc(o.b)}</b>`:''}</div>`;
function arFeed(x,sm){
  const g=x.g, k=AR_KIND[x.lg], live=g.state==='in', aid=String(g.away.id), cap=S.ar.more?400:40, hc=arHues(g);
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
    rows=ps.slice(-cap).reverse().map((p,i)=>arRow({cls:(i===0?'new ':'')+(p.made&&p.val>=2?'sc':''),dot:p.team?(p.team===aid?hc.a:hc.h):'#94A3B8',l:`${p.qd||''} ${p.clk}`.trim(),r:`${g.away.abbr} ${p.as??''} – ${p.hs??''} ${g.home.abbr}`,txt:p.txt,b:p.made&&p.val?'+'+p.val:'',bc:'up'}));
    return `<section class="nx-card ar-feed">${head}${rows.join('')}${more(ps.length)}</section>`; }
  if(k==='hk'){ const ps=sm.plays.filter(p=>!/^(face off|stoppage|hit|giveaway|takeaway)/i.test(p.ty));
    rows=ps.slice(-cap).reverse().map((p,i)=>{ const goal=/^goal/i.test(p.ty); return arRow({cls:(i===0?'new ':'')+(goal?'sc':''),dot:p.team?(p.team===aid?hc.a:hc.h):'#94A3B8',l:`${p.qd||''} ${p.clk}`.trim(),r:goal?`${g.away.abbr} ${p.as??''} – ${p.hs??''} ${g.home.abbr}`:p.ty,txt:p.txt,b:goal?'GOAL':'',bc:'td'}); });
    return `<section class="nx-card ar-feed">${head}${rows.join('')}${more(ps.length)}</section>`; }
  if(k==='sc'){ const ps=sm.ev.slice().sort((a,b)=>a.seq-b.seq);
    const side=tn=>teamIs(tn,g.away)||nrm(g.away.full)===nrm(tn)?'a':teamIs(tn,g.home)||nrm(g.home.full)===nrm(tn)?'h':null;
    rows=ps.slice(-cap).reverse().map((e,i)=>{ const goal=scG(e), card=/card/i.test(e.ty), s=side(e.tn);
      return arRow({cls:(i===0?'new ':'')+(goal?'sc':card?'cd':''),dot:s==='a'?hc.a:s==='h'?hc.h:'#94A3B8',l:e.min,r:e.ty,txt:e.txt,b:goal?'GOAL':/red card/i.test(e.ty)?'RED':/yellow/i.test(e.ty)?'YC':'',bc:goal?'td':/red/i.test(e.ty)?'dn':'yc'}); });
    return `<section class="nx-card ar-feed">${head}${rows.join('')}${more(ps.length)}</section>`; }
  if(k==='bs'){ const ps=sm.plays.filter(p=>p.ty==='Play Result'||(p.st==='N'&&p.txt&&!/^pitch \d/i.test(p.txt)&&!/^(start|end) /i.test(p.ty)));
    rows=ps.slice(-cap).reverse().map((p,i)=>arRow({cls:(i===0?'new ':'')+(p.sc?'sc':''),dot:/top/i.test(p.half)?hc.a:hc.h,l:`${/top/i.test(p.half)?'▲':'▼'} ${p.inn||''}`,r:`${g.away.abbr} ${p.as??''} – ${p.hs??''} ${g.home.abbr}`,txt:p.txt,b:p.sc?'RUN':'',bc:'td'}));
    return `<section class="nx-card ar-feed">${head}${rows.join('')}${more(ps.length)}</section>`; }
  return '';
}
/* Dec 13 2026: Arena styled after ESPN's Gamecast (the owner's reference): big scoreboard header with logos, records,
   timeouts and the line score; a "Current drive" card with the field in perspective (team-name end zones, goal posts,
   yard numbers underneath, a message on the field), the last play with ESPN's win %; Play-by-play with Scoring plays /
   All plays; Game leaders (no headshots: a team-colored jersey number instead). */
const arLeadersOf=d=>(d.leaders||[]).map(t=>({tid:t.team&&String(t.team.id),cats:(t.leaders||[]).map(c=>{ const l=(c.leaders||[])[0]||{}, a=l.athlete||{}; return {k:c.name,lab:c.displayName||c.name,dv:l.displayValue||'',v:l.value,n:a.shortName||a.displayName||'',pos:(a.position&&a.position.abbreviation)||'',jn:a.jersey||''}; })}));
const arSPOf=d=>(d.scoringPlays||[]).map(p=>({id:String(p.id||''),ty:(p.type&&p.type.text)||'',txt:p.text||'',clk:(p.clock&&p.clock.displayValue)||'',q:p.period&&p.period.number,as:p.awayScore,hs:p.homeScore,tid:p.team&&String(p.team.id)}));
/* Jan 2 2027: ESPN labels a goal from the spot 'Penalty - Scored', with no 'goal' in it. One test for a goal, a shot and a shot on target, used everywhere. Shootout kicks (period 5) aren't goals. */
const scX=e=>/disallow|cancel/i.test(e.ty), scG=e=>!scX(e)&&(/goal/i.test(e.ty)||/^penalty - scored/i.test(e.ty)&&e.q!==5), scS=e=>!scX(e)&&(scG(e)||/shot/i.test(e.ty)||/^penalty - (saved|missed)/i.test(e.ty)&&e.q!==5), scOn=e=>scG(e)||scS(e)&&/on target|penalty - saved/i.test(e.ty), scOG=e=>/own goal/i.test(e.ty);
const AR_ORD=n=>n+(n%100>=11&&n%100<=13?'th':n%10===1?'st':n%10===2?'nd':n%10===3?'rd':'th');
const arPerName=(lg,q,g)=>{ const k=AR_KIND[lg]; if(k==='sc') return q===1?'1st half':q===2?'2nd half':'Extra time'; if(k==='hk') return q<=3?AR_ORD(q)+' period':q===4?'Overtime':hkOT(g,q)==='SO'?'Shootout':AR_ORD(q-3)+' overtime'; if(k==='bb'&&lg==='cbb') return q<=2?AR_ORD(q)+' half':'Overtime'; return q<=4?AR_ORD(q)+' quarter':'Overtime'; };
const arPerShort=(lg,q,g)=>{ const k=AR_KIND[lg]; if(k==='hk') return q<=3?AR_ORD(q):hkOT(g,q); if(k==='bb'&&lg==='cbb') return q<=2?AR_ORD(q):'OT'; return q<=4?AR_ORD(q):'OT'; };
function arLS(g,lg){
  const A=g.away.ls||[], H=g.home.ls||[], n=Math.max(A.length,H.length); if(!n||g.state==='pre') return '';
  const k=AR_KIND[lg], reg=k==='bs'?9:k==='sc'?2:k==='hk'?3:lg==='cbb'?2:4, cols=Math.max(n,g.state==='in'?reg:n);
  const lab=i=>k==='bs'?String(i+1):k==='sc'?(i===0?'1H':i===1?'2H':'ET'):i<reg?String(i+1):k==='hk'?hkOT(g,i+1):(i===reg?'OT':(i-reg+1)+'OT');
  const cur=g.state==='in'?n-1:-1;
  const row=t=>`<tr><th>${esc(t.abbr||'')}</th>${Array.from({length:cols},(_,i)=>`<td class="${i===cur?'cur':''}">${(t.ls||[])[i]??''}</td>`).join('')}<td class="tot">${esc(t.score??'')}</td></tr>`;
  const he=k==='bs'&&(g.away.hits!=null||g.home.hits!=null);
  const row2=t=>row(t).replace('</tr>',he?`<td class="tot">${t.hits??''}</td><td class="tot">${t.errors??''}</td></tr>`:'</tr>');
  return `<table class="ar-ls"><thead><tr><th></th>${Array.from({length:cols},(_,i)=>`<th>${lab(i)}</th>`).join('')}<th>${k==='bs'?'R':'T'}</th>${he?'<th>H</th><th>E</th>':''}</tr></thead><tbody>${row2(g.away)}${row2(g.home)}</tbody></table>`;
}
const arLogo=(t,cls)=>t.logo?`<img class="${cls||'ar-lg'}" src="${esc(t.logo)}" alt="" loading="lazy">`:`<span class="${cls||'ar-lg'} ar-lgf" style="background:${arCol(t.color)}">${esc((t.abbr||'').slice(0,3))}</span>`;
function arStatusTxt(g){ return g.state==='in'?(/half/i.test(g.detail||'')?'Halftime':liveClock(g).replace(/ - /,', ')):g.state==='post'?(g.detail||'Final'):nxDay(g.date)+nxTime(g.date); }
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
/* Dec 27 2026 (the owner): the scoreboard stands on the field, court, rink, pitch or outfield wall. ?oldboard in the address brings the old header back. */
const arBdCol=t=>{ for(const c of [t.color,t.alt]) if(/^[0-9a-f]{6}$/i.test(c||'')){ const p=[0,2,4].map(i=>parseInt(c.slice(i,i+2),16)); if(Math.max(...p)-Math.min(...p)>=40) return '#'+c; } return ledCol(t); };   // a real color before black, white or silver
function arBdStrip(x,sm,msg){
  const g=x.g, k=AR_KIND[x.lg];
  if(k==='fb') return esc(msg||g.tv||'');
  if(k==='bs') return g.state==='in'&&arStatus(x,sm)||esc(g.tv||'');
  if(k==='bb'&&sm&&sm.k==='bb'&&g.state==='in'){ const sc=sm.plays.filter(p=>p.made&&p.val>0); if(sc.length){ const lt=sc[sc.length-1].team; let n=0; for(let i=sc.length-1;i>=0&&sc[i].team===lt;i--) n+=sc[i].val; if(n>=6) return esc(`${lt===String(g.away.id)?g.away.abbr:g.home.abbr} on a ${n}-0 run`); } }
  if(k==='sc'&&sm&&sm.k==='sc'){ const L=sm.ev.slice().sort((a,b)=>a.seq-b.seq).filter(scG).map(e=>{ const m=/own goal/i.test(e.ty)?/own goal by ([^,]+)/i.exec(e.txt):/\.\s+([^.(]+?)\s+\(/.exec(e.txt); return m?m[1].trim().split(' ').slice(-1)[0]+' '+String(e.min||'').replace(/'$/,'')+'’':''; }).filter(Boolean); if(L.length) return esc(L.join(', ')); }
  return esc(g.tv||'');
}
function arBoard(x,sm,msg){
  const g=x.g, A=g.away, H=g.home, k=AR_KIND[x.lg], si=arSit(x,sm), fin=g.state==='post', T=arTos(x,sm), tc=arPair(g);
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
/* ---------- play-by-play: Scoring plays / All plays ---------- */
function arScoring(x,sm){
  const g=x.g, k=AR_KIND[x.lg], aid=String(g.away.id), hid=String(g.home.id);
  if(!sm) return null;
  let L=[];
  if(k==='fb'){ const drOf={}; for(const d of (sm.drives||[]).concat(sm.cur?[sm.cur]:[])) for(const p of d.plays) drOf[p.id]=d;
    L=(sm.sp||[]).map(p=>{ const d=drOf[p.id]; const ty=/touchdown/i.test(p.ty)?'Touchdown':/field goal/i.test(p.ty)?'Field Goal':/safety/i.test(p.ty)?'Safety':p.ty; return {q:p.q,head:arPerName(x.lg,p.q,g),ty,when:`${p.clk} - ${arPerShort(x.lg,p.q,g)}`,as:p.as,hs:p.hs,tid:p.tid,txt:p.txt,sub:d&&d.desc||''}; }); }
  else if(k==='hk') L=sm.plays.filter(p=>/^goal/i.test(p.ty)).map(p=>({q:p.q,head:arPerName(x.lg,p.q,g),ty:'Goal'+(p.str&&!/even/i.test(p.str)?' · '+p.str:''),when:`${p.clk} - ${arPerShort(x.lg,p.q,g)}`,as:p.as,hs:p.hs,tid:p.team,txt:p.txt,sub:''}));
  else if(k==='sc'){ const side=tn=>teamIs(tn,g.away)||nrm(g.away.full)===nrm(tn)?aid:teamIs(tn,g.home)||nrm(g.home.full)===nrm(tn)?hid:null;
    let a=0,h=0; L=sm.ev.slice().sort((p,q)=>p.seq-q.seq).filter(scG).map(e=>{ let t=side(e.tn); if(t===aid) a++; else if(t===hid) h++; return {q:e.q||1,head:arPerName(x.lg,e.q||1),ty:/own goal/i.test(e.ty)?'Own goal':/penalty/i.test(e.ty)?'Goal · penalty':'Goal',when:e.min,as:a,hs:h,tid:t,txt:e.txt,sub:''}; }); }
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
/* Dec 27 2026 (the owner): the drive chart, play-by-play and game leaders are one card right under the field, with
   Game stats first. Every sport's team stats moved here from the side column; football got its own table from ESPN's box score. */

/* Dec 13 2026: every sport gets the Gamecast treatment: team colors on the chart (fixed sky / amber on the dark court
   and pitch where navy or black team colors would vanish), the last play with ESPN's win % where ESPN has one, and for
   soccer a match timeline built from the commentary. */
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
document.addEventListener('click',e=>{ const t=e.target.closest('[data-arsf],[data-arsp],[data-arzm],[data-arbv],[data-arhv],[data-arscc]'); if(!t) return; if(t.dataset.arsf) S.ar.pl=''; if(t.dataset.arbv) S.ar.bv=t.dataset.arbv; if(t.dataset.arhv) S.ar.hv=t.dataset.arhv; if(t.dataset.arscc) S.ar.scc=t.dataset.arscc;
  if(t.dataset.arsf) S.ar.sf=t.dataset.arsf; if(t.dataset.arsp!=null) S.ar.sp=+t.dataset.arsp; if(t.dataset.arzm) S.ar.zm=t.dataset.arzm; renderArena(); });

/* ---------- basketball shot zones + hot hand ---------- */
function arBBZones(g,sm,college){
  if(!sm||sm.k!=='bb') return ''; const aid=String(g.away.id), hid=String(g.home.id);
  const zone=p=>p.x==null?(p.pa===3||/three point/i.test(p.txt)?3:/layup|dunk|tip|alley/i.test(p.txt+p.ty)?0:1):({p:0,m:1,t:3})[arZone(p,college)];   // the same three areas the Hot zones view paints
  const Z=[['Paint',0],['Mid-range',1],['3-pointers',3]];
  const st=(tid,z)=>{ const s=sm.plays.filter(p=>p.shot&&p.team===tid&&!arFT(p)&&zone(p)===z&&arShotOk({g,lg:college?'cbb':'nba'},p,1)), m=s.filter(p=>p.made).length; return {m,n:s.length,pc:s.length?m/s.length:null}; };
  const cell=(o,col)=>`<td><div class="ar-zb"><i style="width:${o.pc==null?0:Math.round(o.pc*100)}%;background:${col}"></i></div><span class="mono">${o.m}-${o.n}${o.pc!=null?` · ${Math.round(o.pc*100)}%`:''}</span></td>`;
  const tc=arHues(g);
  return `<section class="nx-card ar-st ar-zn"><div class="ar-h"><span>Shot zones${S.ar.sp||S.ar.sf!=='both'||S.ar.pl||S.ar.clu?' · filtered':''}</span></div><table><thead><tr><th></th><th>${esc(g.away.abbr||'')}</th><th>${esc(g.home.abbr||'')}</th></tr></thead><tbody>${Z.map(([l,z])=>`<tr><th>${l}</th>${cell(st(aid,z),tc.a)}${cell(st(hid,z),tc.h)}</tr>`).join('')}</tbody></table></section>`;
}

/* ---------- momentum chart (ESPN win %) ---------- */
function arPlayIndex(sm){
  const M={}; if(!sm) return M;
  if(sm.k==='fb') for(const d of (sm.drives||[]).concat(sm.cur?[sm.cur]:[])) for(const p of d.plays) M[p.id]={q:p.q,clk:p.clk,txt:p.txt,sc:p.sc};
  if(sm.k==='bb'||sm.k==='hk') for(const p of sm.plays) M[p.id]={q:p.q,clk:p.clk,txt:p.txt,sc:sm.k==='hk'?/^goal/i.test(p.ty):false};
  if(sm.k==='bs') for(const p of sm.plays) M[p.id]={q:p.inn,clk:(/top/i.test(p.half)?'Top ':'Bot ')+AR_ORD(p.inn||1),txt:p.txt,sc:p.sc};
  return M;
}

/* ---------- model tracker ---------- */

/* ---------- football drive chart ---------- */

/* ---------- hot players (leader badges) ---------- */
const AR_HOT={passingYards:300,rushingYards:100,receivingYards:100,points:30,rebounds:15,assists:12,goals:2,totalShots:6,saves:7};
const arIsHot=(c,v,lg)=>{ let t=AR_HOT[c]; if(t==null||v==null) return false; if(lg==='cbb'&&c==='points') t=25; if(AR_KIND[lg]==='hk'&&c==='points') t=3; if(AR_KIND[lg]==='hk'&&c==='assists') t=3; return +v>=t; };

/* ---------- celebrations, big plays, alerts ---------- */
function arLastPid(sm){ if(!sm) return ''; if(sm.k==='fb'){ const d=sm.cur||sm.drives[sm.drives.length-1]; const p=d&&d.plays[d.plays.length-1]; return p?p.id:''; }
  const L=sm.k==='sc'?sm.ev:sm.plays; return L&&L.length?L[L.length-1].id:''; }
/* two more points: the conversion if that side just scored a touchdown, unless the plays already say safety */
function arTwo(sm,td){ const L=arAllDr(sm).flatMap(d=>d.plays).slice(-4), is=re=>L.some(p=>re.test(p.ty||'')); return is(/safety/i)?false:td||is(/touchdown|two-point|extra point/i); }
/* the score often lands before the plays do: only a play that is new and matches the board says how the run scored */
function arHR(g,sm,lp,as,hs){ const re=/home run|homered|grand slam/i, b=(g.situation||{}).lastPlay; if(b&&+b.scoreValue>0&&b.text) return re.test(b.text);
  const P=sm&&sm.k==='bs'?sm.plays:[], i=P.findIndex(p=>p.id===lp), r=(i>=0?P.slice(i+1):[]).filter(p=>p.sc&&+p.as===as&&+p.hs===hs).slice(-1)[0]; return !!r&&re.test(r.txt); }
function arDetect(x,sm){
  const key=arKey(x), g=x.g, k=AR_KIND[x.lg], as=+g.away.score||0, hs=+g.home.score||0, lp=arLastPid(sm), prev=S.ar.seen[key], now=Date.now(), up=prev&&as+hs>prev.as+prev.hs?(hs-prev.hs>as-prev.as?'h':'a'):'';
  /* ld = who led last (a tie keeps it); td = the side whose last score was a touchdown, so 2 more is the conversion */
  S.ar.seen[key]={as,hs,lp:lp||(prev&&prev.lp)||'',t:now,ld:hs>as?'h':as>hs?'a':(prev&&prev.ld)||'',td:up?(up==='h'?hs-prev.hs:as-prev.as)===6?up:'':(prev&&prev.td)||''};
  if(!prev||g.state==='pre'||now-prev.t>120000) return null;
  const ev={};
  const da=as-prev.as, dh=hs-prev.hs;
  if(da>0||dh>0){ const side=dh>da?'h':'a', d=side==='h'?dh:da;
    if(k==='bb'){ const ld=hs>as?'h':as>hs?'a':''; if(ld&&prev.ld&&ld!==prev.ld) ev.cele={side:ld,txt:'LEAD CHANGE',sm:true}; }
    else { let txt=k==='hk'||k==='sc'?'GOAL':'SCORE';
      if(k==='fb') txt=d>=6?'TOUCHDOWN':d===3?'FIELD GOAL':d===2?(arTwo(sm,prev.td===side)?'2-POINT CONVERSION':'SAFETY'):d===1?'EXTRA POINT':'SCORE';
      if(k==='bs'){ txt=arHR(g,sm,prev.lp,as,hs)?'HOME RUN':d>1?`${d} RUNS SCORE`:'RUN SCORES'; }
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
  if(!ev) return; const g=x.g, tc=arPair(g);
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
  for(const lg of ['nfl','cfb']) for(const g of ((S.home.ev||{})[lg]||[])) if(g.state==='in'&&g.situation&&g.situation.isRedZone&&!/half/i.test(g.detail||'')) c.push({lg,g,w:Math.abs((+g.away.score||0)-(+g.home.score||0))});
  for(const g of ((S.home.ev||{}).mlb||[])) { const si=g.situation||{}; if(g.state==='in'&&g.period>=7&&(si.onSecond||si.onThird)&&Math.abs((+g.away.score||0)-(+g.home.score||0))<=2) c.push({lg:'mlb',g,w:10+Math.abs((+g.away.score||0)-(+g.home.score||0))}); }
  return c.sort((a,b)=>a.w-b.w);
}
function arRZ(){
  if(!S.ar.rz){ if(S.ar.rzOn) arRZHome(); S.ar.rzPick=false; return; }
  const cs=arRZCands(), keys=cs.map(arKey), has=kk=>keys.includes(kk);
  S.ar.rzSkip=(S.ar.rzSkip||[]).filter(has);
  if(S.ar.rzPick){ S.ar.rzPick=false; S.ar.rzOn=null; S.ar.rzEnd=0; S.ar.rzSkip=keys; }   // he picked a game himself: the chances on now don't pull him off it, the next one can
  if(S.ar.rzOn){ if(has(S.ar.rzOn)){ S.ar.rzEnd=0; return; } S.ar.rzEnd=S.ar.rzEnd||Date.now(); if(Date.now()-S.ar.rzEnd<12000) return; arRZHome(); }   // stay long enough to see how it ended
  const cur=arSel(); if(cur&&has(arKey(cur))) return;
  const c=cs.find(z=>!S.ar.rzSkip.includes(arKey(z))); if(!c) return;
  S.ar.rzHome=cur?arKey(cur):S.ar.sel; S.ar.rzOn=arKey(c); S.ar.rzEnd=0; S.ar.sel=arKey(c); arReset();
  if(S.ar.al) arChime(false);
}
function arRZHome(){ S.ar.sel=S.ar.rzHome||S.ar.sel; S.ar.rzOn=null; S.ar.rzEnd=0; }
function arRZBar(){
  if(!S.ar.rz) return '';
  if(!S.ar.rzOn) return `<div class="ar-rzbar idle"><i></i>Red Zone mode is on. Watching for scoring chances…</div>`;
  const [lg,id]=S.ar.rzOn.split('|'), g=((S.home.ev||{})[lg]||[]).find(e=>e.id===id); const [hl,hid]=String(S.ar.rzHome||'').split('|'), hg=((S.home.ev||{})[hl]||[]).find(e=>e.id===hid);
  return `<div class="ar-rzbar"><i></i><b>Red Zone</b><span>${g?esc(`${g.away.abbr} @ ${g.home.abbr}`):''}${lg==='mlb'||lg==='cbase'?' · runners in scoring position':''}</span>${hg?`<button type="button" data-arrzback="1">Back to ${esc(hg.away.abbr+' @ '+hg.home.abbr)}</button>`:''}</div>`;
}
document.addEventListener('click',e=>{ const t=e.target.closest('[data-arrz],[data-aral],[data-arrzback]'); if(!t) return;
  if(t.dataset.arrz){ S.ar.rz=!S.ar.rz; S.ar.rzPick=false; S.ar.rzSkip=[]; store.set('arrz',S.ar.rz?'1':'0'); arRZ(); renderArena(); loadArena(true); return; }
  if(t.dataset.aral){ S.ar.al=!S.ar.al; store.set('aral',S.ar.al?'1':'0'); if(S.ar.al) arChime(false); renderArena(); return; }
  if(t.dataset.arrzback){ arRZHome(); S.ar.rzPick=true; renderArena(); loadArena(true); }
});
const arNight=g=>!g.indoor&&(g.date.getHours()>=17||g.date.getHours()<4);
function arMix(pg,who){
  if(!pg.length) return '';
  const by={}; for(const p of pg){ const n=p.ptn||p.pt||'Pitch'; const o=by[n]||(by[n]={n:0,v:0,vn:0,s:0}); o.n++; if(p.v){ o.v+=+p.v; o.vn++; } if(arPK(p.ty)!=='ball') o.s++; }
  const L=Object.entries(by).sort((a,b)=>b[1].n-a[1].n);
  return `<div class="ar-mix"><div class="ar-mixh">${who?esc(who)+' · ':''}${pg.length} pitches · mph</div>${L.map(([n,o])=>`<div class="ar-mixr" title="${Math.round(o.s/o.n*100)}% strikes"><span>${esc(n)}</span><b class="mono">${Math.round(o.n/pg.length*100)}%</b><em class="mono">${o.vn?Math.round(o.v/o.vn):''}</em><i style="width:${Math.round(o.n/pg.length*100)}%"></i></div>`).join('')}</div>`;
}
/* Dec 13 2026 (the owner): arrows step through the game picker; ←/→ keys do the same on desktop. */
document.addEventListener('click',e=>{ const t=e.target.closest('[data-arstep]'); if(t&&!t.disabled) arStep(+t.dataset.arstep); });
document.addEventListener('keydown',e=>{ if(S.league!=='arena'||e.altKey||e.ctrlKey||e.metaKey||(e.key!=='ArrowLeft'&&e.key!=='ArrowRight')) return; const a=document.activeElement; if(a&&(/^(input|textarea|select)$/i.test(a.tagName)||a.isContentEditable)) return; e.preventDefault(); arStep(e.key==='ArrowLeft'?-1:1); });

/* ---------- top of the page: sports, switches, game filters, the games ---------- */
function arTop(x){
  const sp=AR_LG.filter(l=>arList(l).length), lvN=l=>arList(l).filter(y=>y.g.state==='in').length;
  if(S.ar.f!=='all'&&!sp.includes(S.ar.f)&&!(x&&x.lg===S.ar.f)) S.ar.f='all';
  const tabs=`<div class="ax-tabs" role="tablist" aria-label="Sport" data-keep="tabs">${['all',...sp].map(l=>{ const n=l==='all'?AR_LG.reduce((s,k)=>s+lvN(k),0):lvN(l); return `<button type="button" role="tab" data-arf="${l}" aria-selected="${S.ar.f===l}">${l==='all'?'All':esc(HLG[l]||LEAGUES[l].label)}${n?` <span aria-label="${n} live">${n}</span>`:''}</button>`; }).join('')}</div>`;
  const sw=(a,on,l,t)=>`<button type="button" class="ax-sw" data-${a}="1" aria-pressed="${on}" title="${t}"><i></i>${l}</button>`;
  const gm=AR_GM.filter(([v])=>v!=='up'||!NOODDS);
  return `<div class="ax-top">${tabs}<div class="ax-sws">${sw('arrz',S.ar.rz,'Red zone','Jumps to a game with a scoring chance (NFL and college red zone, MLB runners in scoring position late and close), then back to your game')}${sw('aral',S.ar.al,'Score alerts',"Chime (and vibrate on Android) when the game you're watching scores")}</div>
    <div class="ax-gm" role="group" aria-label="Which games" data-keep="gm"><span>Games</span>${gm.map(([v,l])=>`<button type="button" data-argm="${v}" aria-pressed="${S.ar.gm===v}">${l}</button>`).join('')}</div></div>${arRZBar()}`;
}
function arCol1(y,on){
  const g=y.g, sc=t=>g.state==='pre'?'':` ${esc(t.score)}`, w=g.state==='post'?hxWin(g):null, st=g.state==='in'?(/^(fb|bb|hk)$/.test(AR_KIND[y.lg])?hxClock(y.lg,g):liveClock(g)):g.state==='post'?arCap(gameOff(g)||'final'):nxDay(g.date)+nxTime(g.date), rz=g.state==='in'&&g.situation&&g.situation.isRedZone&&!/half/i.test(g.detail||'');
  return `<button type="button" class="ax-c${on?' on':''}${g.state==='in'?' lv':''}" data-arsel="${y.lg}|${g.id}" aria-pressed="${on}"><b class="${w==='home'?'lo':''}">${esc(g.away.abbr||g.away.short||'')}${sc(g.away)}</b><b class="${w==='away'?'lo':''}">${esc(g.home.abbr||g.home.short||'')}${sc(g.home)}</b><span>${S.ar.f==='all'?esc(HLG[y.lg]||'')+' ':''}${esc(st)}${rz?' <i title="In the red zone">RZ</i>':''}</span></button>`;
}
function arPicker(x){
  let xs=arShown(); const none=!xs.length, cap=S.ar.all?999:30;
  if(x&&!xs.some(y=>arKey(y)===arKey(x))) xs=[x].concat(xs);
  const ix=x?xs.findIndex(y=>arKey(y)===arKey(x)):-1, vis=xs.slice(0,cap); if(ix>=cap) vis.push(xs[ix]);   // a game that just ended sorts past the cut: keep the one on screen in the list
  const GM={live:'No live games right now.',close:'No close games right now.',mine:Object.keys(S.fav||{}).length?'None of your teams play today.':'You don’t follow any teams yet. Open a game card and tap ☆ Follow.',up:'No upsets right now.',post:'No finals yet.',pre:'No more games today.'};
  const arw=(d,l,lab)=>`<button type="button" class="ax-arw" data-arstep="${d}" aria-label="${lab}"${(d<0?ix<=0:ix>=xs.length-1)?' disabled':''}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${l}" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg></button>`;
  return `<div class="ax-pk">${arw(-1,'M15 5 L8 12 L15 19','Previous game')}<nav class="ax-cols" aria-label="Pick a game">${vis.map(y=>arCol1(y,!!x&&arKey(y)===arKey(x))).join('')}${xs.length>vis.length?`<button type="button" class="ax-c mo" data-arall="1">+${xs.length-vis.length} more</button>`:''}</nav>${arw(1,'M9 5 L16 12 L9 19','Next game')}</div>${none&&S.ar.gm?`<p class="ax-msg">${GM[S.ar.gm]||'No games match.'}${x?' Still showing this one.':''} <button type="button" data-argm="">Show all games</button></p>`:''}`;
}
/* ---------- the story: a headline and one line under it, written from the score, the plays and the win chance ---------- */
function arRunOf(sm){ if(!sm||sm.k!=='bb') return null; const sc=sm.plays.filter(p=>p.made&&p.val>0); if(!sc.length) return null; const tid=sc[sc.length-1].team; let n=0; for(let i=sc.length-1;i>=0&&sc[i].team===tid;i--) n+=sc[i].val; return {tid,n}; }
const arThe=(lg,t)=>(FP_ONE[lg]||AR_KIND[lg]==='sc'?'':'the ')+fpNm(t), arCap=s=>s.charAt(0).toUpperCase()+s.slice(1);
function arHead(x,sm){
  const g=x.g, r=g.state==='in'?arRunOf(sm):null, w=hxWin(g);
  if(r&&r.n>=8&&w){ const T=r.tid===String(g.home.id)?'home':'away', one=FP_ONE[x.lg], a=fpNm(g[T]), gap=Math.abs((+g.home.score||0)-(+g.away.score||0));
    return T===w?(gap<=r.n?`${a} ${one?'surges':'surge'} ahead on ${r.n}-0 run`:`${a} ${one?'pulls':'pull'} away on ${r.n}-0 run`):`${a} ${one?'closes':'close'} in on ${r.n}-0 run`; }
  return fpHead(Object.assign({},x,{p:findPick(g,x.lg)}));
}
function arWhen(x){
  const g=x.g, k=AR_KIND[x.lg], d=String(g.detail||''), P=g.period||1;
  if(/half ?time|^half$|^ht$/i.test(d)) return 'at halftime';
  if(k==='bs'){ const m=/(top|bot\w*|mid\w*|end)\s+(\d+)/i.exec(d); return m?(/^top/i.test(m[1])?'in the top of the ':/^bot/i.test(m[1])?'in the bottom of the ':/^mid/i.test(m[1])?'in the middle of the ':'after the ')+AR_ORD(+m[2]):''; }
  if(k==='sc'){ const c=String(g.clock||d), m=/(\d+)/.exec(c); return /\+/.test(c)?'in stoppage time':m?`in the ${AR_ORD(+m[1])} minute`:''; }
  const per=arPerName(x.lg,P,g); if(/overtime|shootout/i.test(per)) return `in ${per==='Shootout'?'a shootout':per==='Overtime'?'overtime':'the '+per}`; if(/end/i.test(d)||/^0?:?0+(\.0)?$/.test(g.clock||'')) return `after the ${per}`;
  return g.clock&&/\d/.test(g.clock)?`with ${g.clock}${/^\d+(\.\d)?$/.test(g.clock)?' seconds':''} left in the ${per}`:`in the ${per}`;
}
function arSub(x,sm){
  const g=x.g, lg=x.lg, one=FP_ONE[lg], w=hxWin(g), m=NOODDS?null:ycModel(g,findPick(g,lg)), is=one?'is':'are';
  if(g.state==='pre'){ const t=g.date.tbd?'Start time to be set':`${(nxDay(g.date).trim()&&g.date.toLocaleDateString([], {weekday:'long'}))||'Today'} at ${nxTime(g.date)}`;
    return `${t}${g.tv?` on ${g.tv.split(',')[0]}`:''}.${m?` The model has ${arThe(lg,g[m.sd])} at ${m.pct}%.`:''}`; }
  const R=sm?fpRun(x):null, ch=R&&R.ch>=4?` The lead has changed hands ${R.ch} times.`:'';
  if(gameOff(g)) return `ESPN lists this game as ${gameOff(g)}.`;
  if(g.state==='post'){ const F=w?`${fpNm(g[w])} ${g[w].score}, ${fpNm(g[w==='home'?'away':'home'])} ${g[w==='home'?'away':'home'].score}.`:'It ended level.'; return F+ch.replace('has changed','changed')+(m?` The model had ${arThe(lg,g[m.sd])} at ${m.pct}%.`:''); }
  const v=hhWp(x), wn=arWhen(x), n=v&&v.length?v[v.length-1]:null, r=arRunOf(sm);
  if(n!=null){ const sd=n>=50?'home':'away', pc=Math.min(99,Math.round(n>=50?n:100-n)), T=arThe(lg,g[sd]);
    if(r&&r.n>=6){ const rs=r.tid===String(g.home.id)?'home':'away'; return arCap(rs===sd?`${T} ${one?'has':'have'} scored ${r.n} straight and ${is} ${pc}% to win ${wn}.`:`${arThe(lg,g[rs])} ${one?'has':'have'} scored ${r.n} straight, but ${T} ${is} still ${pc}% to win ${wn}.`)+(pc<80?ch:''); }
    return arCap(`${T} ${is} ${pc}% to win ${wn}.`)+ch; }
  if(!w) return `It is ${g.away.score}-${g.home.score} ${wn}.${ch}`;
  const o=w==='home'?'away':'home'; return arCap(`${arThe(lg,g[w])} ${one?'leads':'lead'} ${g[w].score}-${g[o].score} ${wn}.`)+ch;
}
/* ---------- the filters under the field ---------- */
function arFiltBar(x,sm){
  const g=x.g, k=AR_KIND[x.lg]; if(g.state==='pre'||!sm||k==='fb') return '';   // football: the field is always the current drive (the owner took the Show and Plays filters off, Dec 27 2026)
  const o=(a,v,on,l)=>`<button type="button" data-${a}="${v}" aria-pressed="${!!on}">${esc(l)}</button>`, G=(lab,h,c)=>`<div class="ax-fg${c?' '+c:''}" role="group" aria-label="${lab}"><span>${lab}</span><div>${h}</div></div>`;
  const tb=G('Team',[['both','Both'],['a',g.away.abbr||'Away'],['h',g.home.abbr||'Home']].map(([v,l])=>o('arsf',v,S.ar.sf===v,l)).join(''));
  if(k==='bs') return `<div class="ax-f">${tb}${G('Pitches',o('arzm','ab',S.ar.zm!=='p','This at-bat')+o('arzm','p',S.ar.zm==='p','Pitcher’s game'))}</div>`;
  const reg=k==='sc'?2:k==='hk'?3:x.lg==='cbb'?2:4, n=Math.min(Math.max(arMaxQ(sm),1),reg+3), lab=q=>k==='sc'?(q===1?'1st':q===2?'2nd':'Extra'):q<=reg?(x.lg==='cbb'?AR_ORD(q):String(q)):k==='hk'?hkOT(g,q):q===reg+1?'OT':(q-reg)+'OT';
  const pb=G(k==='sc'||x.lg==='cbb'?'Half':k==='hk'?'Period':'Quarter',[0,...Array.from({length:n},(_,i)=>i+1)].map(q=>o('arsp',q,S.ar.sp===q,q?lab(q):'All')).join(''));
  if(k==='sc') return `<div class="ax-f">${tb}${pb}${G('Corners',o('arscc','off',S.ar.scc!=='on','Hide')+o('arscc','on',S.ar.scc==='on','Show'))}</div>`;
  const z=k==='bb'?S.ar.bv==='z':S.ar.hv==='z', vw=G('View',k==='bb'?o('arbv','s',!z,'Shots')+o('arbv','z',z,'Hot zones'):o('arhv','s',!z,'Shots')+o('arhv','z',z,'Danger zones'));
  const shot=k==='bb'?p=>p.shot&&p.x!=null&&!arFT(p):p=>p.x!=null&&/^(shot|goal|missed|blocked)/i.test(p.ty), aid=String(g.away.id), by={};
  for(const p of sm.plays) if(shot(p)&&p.who&&(S.ar.sf==='both'||(p.team===aid?'a':'h')===S.ar.sf)){ const q=by[p.who]||(by[p.who]={n:0,m:0,t:p.team}); q.n++; if(k==='bb'?p.made:/^goal/i.test(p.ty)) q.m++; }
  if(S.ar.pl&&!by[S.ar.pl]) by[S.ar.pl]={n:0,m:0,t:''};
  const L=Object.entries(by).sort((a,b)=>b[1].n-a[1].n), og=(T,t)=>{ const h=L.filter(([,q])=>q.t===String(T.id)).map(([nm,q])=>`<option value="${esc(nm)}"${S.ar.pl===nm?' selected':''}>${esc(nm)} (${k==='bb'?`${q.m}-${q.n}`:q.m?`${q.n}, ${q.m} goal${q.m>1?'s':''}`:q.n})</option>`).join(''); return h?`<optgroup label="${esc(T.short||T.abbr||'')}">${h}</optgroup>`:''; };
  const sh=z?'':G('Shots',(k==='bb'?[['all','All'],['made','Made'],['miss','Missed'],['3','3s']]:[['all','All'],['on','On goal'],['goal','Goals']]).map(([v,l])=>o('arsh',v,(S.ar.sh||'all')===v,l)).join(''),'mo');
  const pl=L.length?G('Player',`<label class="ax-sel${S.ar.pl?' on':''}"><select data-arpl aria-label="Player"><option value="">Everyone</option>${og(g.away)}${og(g.home)}</select></label>`,'mo'):'', cl=k==='bb'?G('Clutch',o('arclu','0',!S.ar.clu,'Off')+o('arclu','1',S.ar.clu,'Last 5 min, close'),'mo'):'';
  const on=(!z&&(S.ar.sh||'all')!=='all')+!!S.ar.pl+!!S.ar.clu;
  return `<div class="ax-f${S.ar.mf?' open':''}">${tb}${vw}${pb}${sh}${pl}${cl}<button type="button" class="ax-mf" data-armf="1" aria-expanded="${!!S.ar.mf}">${S.ar.mf?'Fewer filters':`More filters: ${k==='bb'?'made or missed, 3s, player, clutch':'on goal, goals, player'}`}${on?` <b>${on} on</b>`:''}</button></div>`;
}
/* ---------- football: drives and the field ---------- */
const AR_PC={run:'#F59E0B',pass:'#38BDF8',inc:'#94A3B8',sack:'#EF4444',td:'#22C55E',to:'#C084FC',pen:'#F472B6',oth:'#94A3B8'};
const arAllDr=sm=>sm&&sm.k==='fb'?(sm.drives||[]).concat(sm.cur?[sm.cur]:[]):[];
const arDrCls=d=>{ const r=(d.res||'')+' '+(d.desc||''); if(d.live) return 'lv'; if(/(interception|fumble|blocked|punt|kickoff|safety).*touchdown|return touchdown/i.test(d.res||'')) return 'to'; if(/touchdown/i.test(r)) return 'td';   /* Dec 15 2026 (the owner): a pick-six or fumble-return TD is the OTHER team's score: show it as a turnover, not a TD drive */ if(/field goal/i.test(d.res||'')&&!/miss|block/i.test(d.res||'')) return 'fg'; if(/punt/i.test(r)) return 'pt'; if(/interception|fumble|turnover|blocked/i.test(r)) return 'to'; if(/downs|missed|safety/i.test(r)) return 'dn'; return 'ot'; };
function arDrSpan(g,d){   // where a drive started and ended, 0 = the away team's goal line
  const pl=d.plays.filter(p=>p.s&&!arNoBar(p.ty)); if(!pl.length) return null; const aid=String(g.away.id), abs=(y,t)=>String(t)===aid?100-y:y, dir=d.tid===aid?1:-1, s=abs(pl[0].s.ytez,pl[0].s.team), c=arDrCls(d), lp=pl[pl.length-1];
  let e=c==='td'?(dir>0?100:0):(lp.e?abs(lp.e.ytez,lp.e.team):s);
  if(c==='to'&&lp.s) e=Math.max(0,Math.min(100,abs(lp.s.ytez,lp.s.team)+dir*(lp.sy||0))); if(c==='to'&&/touchdown/i.test(d.res||'')) e=s+dir*2;   // a pick-six: the drive ends where the ball was lost
  return {d,dir,s,e,c,T:d.tid===aid?g.away:g.home};
}
function arFieldCard(x,sm){
  const g=x.g, A=g.away, H=g.home, aid=String(A.id), si=arSit(x,sm);
  const abs=(ytez,tid)=>String(tid)===aid?100-ytez:ytez, dirOf=tid=>String(tid)===aid?1:-1;
  const dv=sm&&sm.k==='fb'?(sm.cur||sm.drives[sm.drives.length-1]||null):null, plays=dv?dv.plays:[];
  const pl=plays.filter(p=>p.s&&!arNoBar(p.ty)), n=pl.length, gap=n>1?Math.min(11,68/(n-1)):0, thin=n>13;
  let arc='';
  const bars=pl.map((p,j)=>{ const k=arKind(p), d=dirOf(p.s.team), f=abs(p.s.ytez,p.s.team);
    let t=k==='td'?(d>0?100:0):arRetTD(p)?(d>0?0:100):k==='inc'?f:f+d*p.sy; t=Math.max(0,Math.min(100,t));
    const lo=Math.min(f,t), w=Math.abs(t-f)/1.2, top=(16+j*gap).toFixed(1)+'%', last=j===n-1, C=AR_PC[k];
    if(last&&/pass/i.test(p.ty)&&k!=='sack'&&!arRetTD(p)){ const yy=16+j*gap, tt=Math.max(0,Math.min(100,k==='inc'?f+d*12:t)); arc=`<svg class="ar-arc${k==='inc'?' inc':''}" viewBox="0 0 120 100" preserveAspectRatio="none" aria-hidden="true"><path d="M${(10+f).toFixed(2)} ${yy.toFixed(2)} Q${(10+(f+tt)/2).toFixed(2)} ${(yy-16).toFixed(2)} ${(10+tt).toFixed(2)} ${yy.toFixed(2)}" pathLength="100"/></svg>`; }
    return `<i class="ar-bar${k==='inc'?' inc':''}${last?' last':''}${thin?' th':''}" style="top:${top};left:${arX(lo)};width:${w.toFixed(3)}%;background:${C}${last?`;transform-origin:${t>=f?'left':'right'} center`:''}"></i><i class="ar-dot${last?' last':''}${thin?' th':''}" style="top:${top};left:${arX(t)};border-color:${C};background:${k==='inc'?'transparent':C}"></i>`; }).join('');
  let ball=null, fd=null, poss=null;
  const pm=/^([A-Za-z&.]+)\s+(\d+)$/.exec(String(si.possessionText||'').trim());
  if(si.possession&&(pm||/^50$/.test(String(si.possessionText||'').trim()))){
    poss=String(si.possession); const pt=poss===aid?A:H; const n2=pm?+pm[2]:50, own=pm&&fbOwnSide(pm[1],pt,pt===A?H:A);
    ball=abs(pm?(own?100-n2:n2):50,poss);
    if(si.distance!=null&&si.down>0) fd=/goal/i.test(si.downDistanceText||si.shortDownDistanceText||'')?(dirOf(poss)>0?100:0):ball+dirOf(poss)*(+si.distance);   // Dec 15 2026 (the owner): & Goal = line to gain on the goal line
  } else if(plays.length&&g.state==='in'){ let lp=null; for(let i=plays.length-1;i>=0&&!lp;i--) if(plays[i].e&&!/timeout|end of|end period|two-minute|official|coin toss/i.test(plays[i].ty||'')) lp=plays[i];   // Dec 22 2026: a timeout's spot is bogus (ESPN gave GASO's own 8 as TOL 8): place the ball from the last real play
    const k=lp&&arKind(lp);
    if(lp&&k!=='td'&&!arRetTD(lp)){ poss=lp.e.team; ball=abs(lp.e.ytez,lp.e.team); if(lp.e.down>0&&lp.e.dist!=null) fd=/goal/i.test(lp.e.sdd||lp.e.dd||'')?(dirOf(poss)>0?100:0):ball+dirOf(poss)*(+lp.e.dist); } }
  // Dec 15 2026 (the owner): ESPN's situation drops down & distance during timeouts, reviews and TV breaks: fall back to the
  // down and distance after the drive's last real play, so the yellow line stays on the field.
  if(fd==null&&ball!=null&&poss&&g.state==='in') for(let i=plays.length-1;i>=0;i--){ if(/timeout|end of|official/i.test(plays[i].ty||'')) continue; const e=plays[i].e; if(!e||!(e.down>0)||e.dist==null) continue;   // timeouts carry no real down: skip them
    if(String(e.team)===poss) fd=/goal/i.test(e.sdd||e.dd||'')?(dirOf(poss)>0?100:0):abs(e.ytez,e.team)+dirOf(poss)*(+e.dist);
    break; }
  const half=/half/i.test(g.detail||''); if(half) ball=fd=poss=null;   // ESPN leaves a made-up spot on the goal line at halftime
  if(fd!=null) fd=Math.max(0,Math.min(100,fd));
  const rz=ball!=null&&poss&&g.state==='in'&&(dirOf(poss)>0?ball>=80:ball<=20), P=arPair(g);
  const ez=(t,side,c)=>`<div class="ar-ez ${side}" style="background:${c}"><span>${esc(String(t.name||t.abbr||'').toUpperCase())}</span></div>`;
  const msg=g.state==='pre'?`Kickoff ${nxDay(g.date)+nxTime(g.date)}`:g.state==='post'?'':half?'Halftime':si.downDistanceText||(dv&&!sm.cur?`${dv.ab} ${dv.res||''}`.trim():'');
  const pT=poss?(poss===aid?A:H):null, aria=g.state==='pre'?'Field before kickoff':`${pT?pT.short+' ball':''}${ball!=null?' at the '+(ball<50?A.abbr:H.abbr)+' '+Math.round(ball<50?ball:100-ball):''}. ${n} plays drawn.`;
  const from=S.ar.ballAt[arKey(x)]; if(ball!=null) S.ar.ballAt[arKey(x)]=ball;
  const ytx=[10,20,30,40,50,60,70,80,90].map(a=>`<span class="ax-yn" style="left:${arX(a)}">${a<=50?a:100-a}</span>`).join('');
  const lg=[['run','Run'],['pass','Pass'],['inc','Incomplete'],['sack','Sack'],['td','Touchdown'],['to','Turnover'],['pen','Penalty']].filter(([c])=>pl.some(p=>arKind(p)===c)).map(([c,l])=>`<span><i style="background:${AR_PC[c]}"></i>${l}</span>`).join('');
  return {fr:`<div class="ar-bw fb">${arBoard(x,sm,msg?msg+(rz&&!/red zone/i.test(msg)?' · Red zone':''):'')}<u></u><u></u>
    <div class="ar-3d" role="img" aria-label="${esc(aria)}"><div class="ar-plane">${AR_TURF2}${ytx}${ez(A,'l',P.a)}${ez(H,'r',P.h)}${rz?`<i class="ar-rz" style="left:${dirOf(poss)>0?arX(80):arX(0)};width:${(20/1.2).toFixed(3)}%"></i>`:''}${bars}${ball!=null?`<i class="ar-los" style="left:${arX(ball)}"></i>`:''}${fd!=null?`<i class="ar-fd" style="left:${arX(fd)}"></i>`:''}${arc}${ball!=null?`<i class="ar-ball" style="left:${arX(ball)};--from:${from!=null?arX(from):arX(ball)}"></i>`:''}</div></div></div>`,
    leg:g.state==='pre'?'':`<div class="ar-leg">${ball!=null?`<span><i style="background:#3B82F6"></i>Ball</span>${fd!=null?'<span><i style="background:#FACC15"></i>First down</span>':''}`:''}${lg}<span class="mu">${esc(A.abbr||'')} drives → · ← ${esc(H.abbr||'')}</span></div>`};
}
function arDriveChart(x,sm){
  const g=x.g, P=a=>6+a*0.88, L=arAllDr(sm).map(d=>arDrSpan(g,d)).filter(Boolean).reverse(); if(!L.length) return '';   // Dec 14 2026 (the owner): newest drive on top
  return `<div class="ar-dc">${L.map(({d,dir,s,e,c,T})=>`<div class="ar-dcr ${c}"><span class="ar-dct">${arLogo(T,'ar-xs')}<b>${esc(T.abbr||d.ab)}</b></span><div class="ar-dcf"><i class="ez l"></i><i class="ez r"></i><i class="mid"></i><i class="br" style="left:${P(Math.min(s,e))}%;width:${Math.max(.8,Math.abs(e-s)*0.88)}%"></i><i class="hd ${dir>0?'r':'l'}" style="left:${P(e)}%"></i></div><span class="ar-dcres"><b>${esc(d.live?'In progress':(d.res||'—'))}</b><em class="mono">${esc((d.desc||'').replace(/ yards?/,' yd').replace(/ plays?/,' pl'))}</em></span></div>`).join('')}</div>`;
}
/* ---------- the last play ---------- */
function arLast(x,sm){
  const g=x.g, k=AR_KIND[x.lg]; if(g.state==='pre') return ''; let ty='', txt='';
  const lp=g.state==='in'&&g.situation&&g.situation.lastPlay;
  if(k==='fb'){ const si=arSit(x,sm), d=sm&&(sm.cur||sm.drives[sm.drives.length-1]), p=d&&(d.plays.filter(q=>!/^(end|timeout|two-minute|official)/i.test(q.ty)).slice(-1)[0]||d.plays[d.plays.length-1]), l=si.lastPlay&&si.lastPlay.text&&!/^(end|timeout|two-minute|official)/i.test((si.lastPlay.type&&si.lastPlay.type.text)||'')?si.lastPlay:null; txt=l?l.text:p?p.txt:''; ty=l?(l.type&&l.type.text)||'':p?p.ty:''; ty=/rush/i.test(ty)&&!/touchdown/i.test(ty)?'Run':/pass (reception|completion)/i.test(ty)?'Pass':/incomplet/i.test(ty)?'Incomplete':ty; }
  else if(!sm) return '';
  else if((k==='bb'||k==='hk')&&lp&&lp.id&&lp.text&&(S.home.at[x.lg]||0)>sm.t-5000&&!sm.plays.some(p=>p.id===String(lp.id))){ ty=+lp.scoreValue>0&&(k==='hk'||/makes|made/i.test(lp.text))?(k==='hk'?'Goal':'Score'):''; txt=lp.text; }   // the scoreboard has a play the plays feed doesn't yet
  else if(k==='bb'||k==='hk'){ const p=sm.plays.filter(z=>z.txt&&!/^(end of|game end|start of)/i.test(z.txt)).slice(-1)[0]; if(p){ ty=k==='hk'?p.ty:p.made?'Score':p.shot?'Miss':''; txt=`${p.txt}${p.clk?` (${p.qd?p.qd+', ':''}${p.clk})`:''}`; } }
  else if(k==='sc'){ const e=sm.ev.slice().sort((a,b)=>a.seq-b.seq).slice(-1)[0]; if(e){ ty=e.ty; txt=`${e.txt}${e.min?` (${e.min})`:''}`; } }
  else if(k==='bs'){ const p=sm.plays.filter(z=>z.ty==='Play Result'||(z.txt&&!/^pitch \d/i.test(z.txt)&&!/^(start|end)/i.test(z.ty))).slice(-1)[0]; if(p){ ty=`${/top/i.test(p.half)?'Top':'Bottom'} ${AR_ORD(p.inn||1)}`; txt=p.txt; } }
  return txt?`<p class="ax-last"><b>${esc(ty||'Last play')}.</b> ${esc(txt)}</p>`:'';
}
/* ---------- sections ---------- */
const arSec=(t,r,h,c)=>`<section class="ax-s ${c||''}"><div class="ax-h"><h3>${t}</h3>${r?`<span>${r}</span>`:''}</div>${h}</section>`, arEl=window.__GC.gameElapsed;   // lives in app.js: Home ranks games with it
function arPicks(x){
  const g=x.g, lg=x.lg, k=AR_KIND[lg], p=findPick(g,lg); if(!p||gameOff(g)) return '';
  const as=parseFloat(g.away.score)||0, hs=parseFloat(g.home.score)||0, pre=g.state==='pre', fin=g.state==='post', f=arEl(g,lg), R=[], f1=v=>(+v).toFixed(1).replace(/\.0$/,''), pr=Array.isArray(p.proj)&&p.proj[0]!=null&&p.proj[1]!=null?p.proj.map(Number):null, pace=g.state==='in'&&f>=.12&&f<1&&/^(fb|bb|hk)$/.test(k);
  const m=/^(.*?)\s*([+\-−]?\d+(?:\.\d+)?)\s*$/.exec(String(p.spreadPick||''));
  if(m){ const sd=sideOf(m[1],g), n=parseFloat(m[2].replace('−','-')), d=pr?pr[1]-pr[0]:null, md=d==null?'':Math.abs(d)<.5?'Model: even':`Model: ${esc((d>0?g.home:g.away).abbr||'')} by ${k==='hk'||k==='sc'||k==='bs'?f1(Math.abs(d)):Math.round(Math.abs(d))}`, cv=p.cover!=null?`${Math.round(p.cover)}% to cover`:''; let st=pre?cv:'', cl='';
    if(sd&&!pre){ const mg=(sd==='home'?hs-as:as-hs)+n; st=mg>0?`${fin?'covered':'covering'} by ${f1(mg)}`:mg<0?`${fin?'missed':'short'} by ${f1(-mg)}`:fin?'push':'right on the line'; cl=mg>0?'good':mg<0?'bad':''; }
    R.push([esc(nxAbbrPick(p.spreadPick,g)),[md,pre?'':cv].filter(Boolean).join(', '),st,cl]); }
  const L=nxML(g,p);
  if(L){ const ld=L.sd==='home'?hs-as:as-hs; R.push([`${esc(L.ab)} to win, ${Math.round(L.m)}%`,L.v!=null?`Vegas: ${Math.round(L.v)}%`:'',pre?'':fin?(ld>0?'won':ld<0?'lost':'tied'):ld>0?`ahead by ${ld}`:ld<0?`behind by ${-ld}`:'tied',pre||!ld?'':ld>0?'good':'bad']); }
  if(p.total&&p.lean){ const t=+p.total, now=as+hs, ov=/^o/i.test(p.lean), u=k==='hk'||k==='sc'?'goal':k==='bs'?'run':'point', pc=pace?now/f:null, so=`${now} ${u}${now===1?'':'s'} so far`;
    let st='', cl=''; if(fin){ st=now===t?'push':(now>t)===ov?`hit at ${now}`:`missed at ${now}`; cl=now===t?'':(now>t)===ov?'good':'bad'; }
    else if(!pre){ if(now>t){ st=ov?'already over':'over the line'; cl=ov?'good':'bad'; } else if(pc!=null){ st=`on pace for ${k==='hk'?f1(pc):Math.round(pc)}`; cl=(pc>t)===ov?'good':'bad'; } else st=ov?`${f1(t-now)} to go`:`${f1(t-now)} of room`; }
    R.push([`${esc(p.lean)} ${esc(p.total)}`,[p.fTotal?`Model: ${esc(p.fTotal)}`:'',pre||fin?'':so].filter(Boolean).join(', '),st,cl]); }
  if(!R.length) return '';
  return arSec('The picks','',`<div class="ax-rows">${R.map(([a,b,c,d])=>`<div><p><b>${a}</b>${b?`<span>${b}</span>`:''}</p><em class="${d}">${c}</em></div>`).join('')}</div>`,'pk');
}
function arSwing(x,sm){
  const v=x.g.state==='pre'?[]:hhWp(x); if(!sm||!v||v.length<2) return '';
  const g=x.g, k=AR_KIND[x.lg], N=v.length, now=v[N-1], hm=now>=50, T=hm?g.home:g.away, O=hm?g.away:g.home, val=i=>hm?v[i]:100-v[i], W=600, H=140, X=i=>i/(N-1)*W, Y=p=>5+(100-p)/100*(H-10), step=Math.max(1,Math.floor(N/300)), idx=[]; for(let i=0;i<N;i+=step) idx.push(i); if(idx[idx.length-1]!==N-1) idx.push(N-1);
  const pts=idx.map(i=>X(i).toFixed(1)+','+Y(val(i)).toFixed(1)), M=arPlayIndex(sm); let tk='', mk='', q=null;
  (sm.wp||[]).forEach((w,i)=>{ const m=M[w.id]; if(!m||i>=N) return; if(q!=null&&m.q!==q) tk+=`<line x1="${X(i).toFixed(1)}" y1="0" x2="${X(i).toFixed(1)}" y2="${H}" class="pq"/>`; q=m.q; if(m.sc&&k!=='bb') mk+=`<i class="s" style="left:${(X(i)/W*100).toFixed(2)}%;top:${(Y(val(i))/H*100).toFixed(2)}%" title="${esc(m.txt||'')}"></i>`; });
  const b=swings(x,sm,v).sort((p,r)=>r.d-p.d)[0]; if(b) mk+=`<i class="b" style="left:${(X(b.i)/W*100).toFixed(2)}%;top:${(Y(val(b.i))/H*100).toFixed(2)}%"></i>`;
  const lv=Math.min(99,Math.round(val(N-1)));
  let bt=b?b.txt:''; if(b&&k!=='fb'){ const m=M[b.id]||{}, f=String(m.txt||'').replace(/^\([^)]*\)\s*/,'').replace(/\.\s*$/,''); if(f&&f.length<=120) bt=f+(m.q?`, ${k==='bs'?m.clk.toLowerCase():`${arPerShort(x.lg,m.q,g)} ${m.clk||''}`.trim()}`:''); }
  return arSec('How it’s swinging',`${esc(T.abbr||'')} ${g.state==='post'?(hxWin(g)?'won':'tied'):lv+'%'}`,`<div class="ax-w" style="--l:var(--hi${hm?'h':'a'});--o:var(--hi${hm?'a':'h'})"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Win chance over the game, ${esc(T.abbr||'')} ${lv} percent now"><defs><clipPath id="axT"><rect width="${W}" height="${H/2}"/></clipPath><clipPath id="axB"><rect y="${H/2}" width="${W}" height="${H/2}"/></clipPath></defs>${tk}<path d="M0,${H/2}L${pts.join('L')}L${W},${H/2}Z" clip-path="url(#axT)" class="l"/><path d="M0,${H/2}L${pts.join('L')}L${W},${H/2}Z" clip-path="url(#axB)" class="o"/><line x1="0" y1="${H/2}" x2="${W}" y2="${H/2}" class="m"/><polyline points="${pts.join(' ')}"/></svg>${mk}<i class="e" style="top:${(Y(val(N-1))/H*100).toFixed(2)}%"></i><span class="t">${esc(T.abbr||'')}</span><span class="d">${esc(O.abbr||'')}</span></div>${b?`<p class="ax-n">Biggest swing: ${esc(bt)}, worth ${b.d} points to ${esc(b.ab)}.${k!=='bb'?' White dots are scores.':''}</p>`:`<p class="ax-n">No single play has moved it much.</p>`}`,'sw');
}
function arMinute(x,sm){   // soccer has no win chance from ESPN: shots and corners every five minutes instead
  if(!sm||sm.k!=='sc'||!sm.ev.length||x.g.state==='pre') return '';
  const g=x.g, side=tn=>teamIs(tn,g.away)||nrm(g.away.full)===nrm(tn)?'a':teamIs(tn,g.home)||nrm(g.home.full)===nrm(tn)?'h':null;
  const mins=e=>{ const m=/(\d+)'?\s*(?:\+\s*(\d+))?/.exec(String(e.min||'')); return m?Math.min(+m[1]+(m[2]?+m[2]:0),99):null; };
  const B=20, cnt={a:Array(B).fill(0),h:Array(B).fill(0)}, marks=[];
  for(const e of sm.ev){ const t=side(e.tn), m=mins(e); if(m==null) continue; const b=Math.min(B-1,Math.floor(m/5));
    if(t&&(scS(e)||/corner/i.test(e.ty))&&!scOG(e)) cnt[t][b]++;
    if(scG(e)) marks.push({m,s:t,k:'g'}); else if(/red card/i.test(e.ty)) marks.push({m,s:t,k:'r'}); else if(/yellow/i.test(e.ty)) marks.push({m,s:t,k:'y'}); }
  const mx=Math.max(1,...cnt.a,...cnt.h), W=600, mid=78, X=m=>4+m/100*(W-8), bw=(W-8)/B-4;
  let bars=''; for(let i=0;i<B;i++){ const x0=X(i*5), hh=cnt.h[i]/mx*62, ha=cnt.a[i]/mx*62; if(ha) bars+=`<rect x="${x0.toFixed(1)}" y="${(mid-3-ha).toFixed(1)}" width="${bw.toFixed(1)}" height="${ha.toFixed(1)}" style="fill:var(--hia)"/>`; if(hh) bars+=`<rect x="${x0.toFixed(1)}" y="${mid+3}" width="${bw.toFixed(1)}" height="${hh.toFixed(1)}" style="fill:var(--hih)"/>`; }
  const mk=marks.map(z=>{ const cx=X(z.m).toFixed(1), cy=z.s==='a'?mid-13:mid+13; return z.k==='g'?`<circle cx="${cx}" cy="${cy}" r="9.5" fill="#fff" stroke="#0A0F1C" stroke-width="2"/><text x="${cx}" y="${cy+4.5}" class="g">G</text>`:`<rect x="${cx-4.5}" y="${cy-7}" width="9" height="14" fill="${z.k==='r'?'#EF4444':'#FACC15'}" stroke="#0A0F1C" stroke-width="1.5"/>`; }).join('');
  return arSec('Minute by minute',`<i class="a">${esc(g.away.abbr||'')}</i> <i class="h">${esc(g.home.abbr||'')}</i>`,`<svg class="ax-mn" viewBox="0 0 ${W} 178" role="img" aria-label="Shots and corners every five minutes: ${esc(g.away.abbr||'')} above the line, ${esc(g.home.abbr||'')} below, goals and cards marked"><line x1="4" y1="${mid}" x2="${W-4}" y2="${mid}" class="b0"/><line x1="${X(45)}" y1="4" x2="${X(45)}" y2="152" class="ht"/>${bars}${mk}<text x="4" y="173">Kickoff</text><text x="${X(45)}" y="173" text-anchor="middle">Half</text><text x="${W-4}" y="173" text-anchor="end">Full time</text></svg><p class="ax-n">Shots and corners, five minutes at a time. G is a goal, the small cards are cards.</p>`,'sw');
}
function arLeadSec(x,sm){
  const g=x.g, k=AR_KIND[x.lg], aid=String(g.away.id), hid=String(g.home.id), S2=(sm&&sm.leaders)||[], ta=S2.find(t=>t.tid===aid), th=S2.find(t=>t.tid===hid); let hot='';
  if(sm&&sm.k==='bb'&&g.state==='in'){ const st={}; for(const p of sm.plays){ if(!p.shot||arFT(p)||!p.who) continue; const o=st[p.who]||(st[p.who]={n:0}); o.n=p.made?o.n+1:0; o.team=p.team; }   // three or more straight made shots
    const L=Object.entries(st).filter(([,o])=>o.n>=3).sort((a,b)=>b[1].n-a[1].n).slice(0,2); if(L.length) hot=`<p class="ax-n">Hot hand: ${L.map(([n,o])=>`${esc(n)} (${esc((o.team===aid?g.away:g.home).abbr||'')}) has made ${o.n} straight`).join(', ')}.</p>`; }
  if(!ta||!th) return hot?arSec('The leaders','',hot,'ld'):'';
  const v=z=>z&&z.v!=null?Math.round(z.v):(z&&z.dv&&/^\d+$/.test(z.dv)?z.dv:'—'), dv=z=>{ const d=z&&String(z.dv||'').trim(); return d&&d!==String(v(z))&&!/^\d+(\.\d+)?$/.test(d)?d:''; };
  const cell=(z,c,s)=>z&&z.n?`<div class="${s}"><b>${v(z)}${arIsHot(c,z.v,x.lg)?' <small title="Big game">🔥</small>':''}</b><span>${esc(z.n)}</span>${dv(z)?`<em>${esc(dv(z))}</em>`:''}</div>`:`<div class="${s}"><b>—</b></div>`;
  const rows=(AR_LCATS[k]||[]).map(c=>{ const a=ta.cats.find(z=>z.k===c), h=th.cats.find(z=>z.k===c); return a||h?`<div>${cell(a,c,'a')}<i>${esc((a||h).lab.replace(/ Yards$/,'').replace(/^Total /,'').replace(/^Accurate /,''))}</i>${cell(h,c,'h')}</div>`:''; }).join('');
  return rows||hot?arSec('The leaders',k==='fb'?'Yards':`<i class="a">${esc(g.away.abbr||'')}</i> <i class="h">${esc(g.home.abbr||'')}</i>`,`${rows?`<div class="ax-ld">${rows}</div>`:''}${hot}`,'ld'):'';
}
function arBox(x,sm){
  const g=x.g, k=AR_KIND[x.lg]; if(!sm||g.state==='pre') return ''; const aid=String(g.away.id), hid=String(g.home.id), B=t=>((sm.box||[]).find(z=>z.tid===t)||{s:{}}).s, a=B(aid), h=B(hid), R=[]; let note='';
  const num=v=>{ v=String(v==null?'':v).trim(); const c=/^(\d+):(\d+)$/.exec(v), f=/^(\d+)[-/](\d+)/.exec(v); return c?+c[1]*60+ +c[2]:f?(+f[2]?+f[1]/+f[2]:0):parseFloat(v)||0; };
  const row=(l,va,vh,na,nh)=>{ if(va==null||vh==null||va===''||vh==='') return; R.push([l,va,vh,na==null?num(va):na,nh==null?num(vh):nh]); }, st=(n,l,s)=>row(l,a[n]!=null&&s?a[n]+s:a[n],h[n]!=null&&s?h[n]+s:h[n]);
  if(k==='fb'){ st('totalYards','Total yards'); st('netPassingYards','Passing'); st('rushingYards','Rushing'); st('yardsPerPlay','Yards per play'); st('firstDowns','First downs'); st('thirdDownEff','3rd down'); st('redZoneAttempts','Red zone'); st('turnovers','Turnovers'); if(a.totalPenaltiesYards!=null&&h.totalPenaltiesYards!=null) row('Penalties',a.totalPenaltiesYards,h.totalPenaltiesYards,+String(a.totalPenaltiesYards).split('-')[1]||0,+String(h.totalPenaltiesYards).split('-')[1]||0); st('possessionTime','Possession'); }
  else if(k==='bb'){ const s=tid=>{ const q=sm.plays.filter(p=>p.shot&&p.team===tid&&!arFT(p)), t=q.filter(p=>p.pa===3||/three point/i.test(p.txt)), ft=sm.plays.filter(p=>p.team===tid&&arFT(p)), c=L=>[L.filter(p=>p.made).length,L.length], z=arZoneStats(q.filter(p=>p.x!=null),x.lg==='cbb'); return {fg:c(q),t:c(t),ft:c(ft),m:z.m,p:z.p}; }, A=s(aid), H=s(hid), w=q=>`${q[0]}-${q[1]}${q[1]?`, ${Math.round(q[0]/q[1]*100)}%`:''}`, r=q=>q[1]?q[0]/q[1]:0, add=(l,n)=>{ if(A[n][1]||H[n][1]) row(l,w(A[n]),w(H[n]),r(A[n]),r(H[n])); };
    add('Field goals','fg'); add('3-pointers','t'); add('Mid-range','m'); add('Shots in the paint','p'); add('Free throws','ft'); st('pointsInPaint','Points in the paint'); st('totalRebounds','Rebounds'); st('assists','Assists'); st('turnovers','Turnovers'); }
  else if(k==='hk'){ const E=sm.plays, c=(t,re)=>E.filter(p=>p.team===t&&re.test(p.ty)).length, zs=t=>arHKZoneStats(E.filter(p=>p.x!=null&&/^(shot|goal|missed|blocked)/i.test(p.ty)),aid,t).s, za=zs(aid), zh=zs(hid), pp=s=>s.powerPlayOpportunities!=null?`${s.powerPlayGoals||0}-${s.powerPlayOpportunities}`:null, gl=E.filter(p=>/^goal/i.test(p.ty)), lg=gl[gl.length-1];
    row('Shots on goal',c(aid,/^(shot|goal)/i),c(hid,/^(shot|goal)/i)); row('Shot attempts',c(aid,/^(shot|goal|missed|blocked)/i),c(hid,/^(shot|goal|missed|blocked)/i)); row('From the slot',za[0],zh[0]); row('Hits',c(aid,/^hit/i),c(hid,/^hit/i)); row('Power play',pp(a),pp(h)); st('faceoffPercent','Faceoffs won','%'); st('penaltyMinutes','Penalty minutes'); st('takeaways','Takeaways');
    if(lg&&lg.str&&!/even/i.test(lg.str)) note=`<p class="ax-n">Last goal: ${esc(lg.str.toLowerCase())}.</p>`; }
  else if(k==='sc'){ const side=tn=>teamIs(tn,g.away)||nrm(g.away.full)===nrm(tn)?'a':teamIs(tn,g.home)||nrm(g.home.full)===nrm(tn)?'h':null, c=(s,re)=>sm.ev.filter(e=>side(e.tn)===s&&(re.test?re.test(e.ty)&&!scX(e):re(e)&&!scOG(e))).length, bx=t=>sm.ev.filter(e=>side(e.tn)===t&&scS(e)&&!scOG(e)&&e.x!=null&&arSCZone(+e.x,+e.y)>0).length;
    const alt=(n,l,re)=>a[n]!=null&&h[n]!=null?st(n,l):row(l,c('a',re),c('h',re));
    st('possessionPct','Possession','%'); alt('totalShots','Shots',scS); alt('shotsOnTarget','On target',scOn); row('Shots in the box',bx('a'),bx('h')); alt('wonCorners','Corners',/corner/i); st('accuratePasses','Passes completed'); alt('foulsCommitted','Fouls',/^foul/i); alt('yellowCards','Yellow cards',/yellow/i); alt('redCards','Red cards',/red card/i); }
  else if(k==='bs'){ if(a['batting.hits']!=null) st('batting.hits','Hits'); else row('Hits',g.away.hits,g.home.hits); st('batting.extraBaseHits','Extra-base hits'); st('batting.homeRuns','Home runs'); st('batting.walks','Walks'); st('batting.strikeouts','Strikeouts'); st('batting.runnersLeftOnBase','Left on base'); st('pitching.pitches','Pitches thrown'); if(g.away.errors!=null) row('Errors',g.away.errors,g.home.errors); }
  if(!R.length) return '';
  return arSec('The box',`<i class="a">${esc(g.away.abbr||'')}</i> <i class="h">${esc(g.home.abbr||'')}</i>`,`<div class="ax-bx">${R.map(([l,va,vh,na,nh])=>{ const t=na+nh; return `<div><b>${esc(va)}</b><span>${l}</span><b>${esc(vh)}</b><i class="${t?'':'z'}"><u style="width:${(t?Math.max(2,Math.min(98,na/t*100)):50).toFixed(1)}%"></u><s></s></i></div>`; }).join('')}</div>${note}`,'bx');
}
function arTail(x,sm){   // the long lists stay folded until asked for (a computer has the room, so it opens one)
  const g=x.g, k=AR_KIND[x.lg]; if(g.state==='pre') return ''; if(!sm) return `<p class="ax-n">${S.ar.err?'Couldn’t load the plays. It will try again shortly.':'Loading the plays…'}</p>`;
  const B=[k==='fb'&&arAllDr(sm).length&&['drives','Every drive'],['plays','Every play'],k==='bb'&&['zones','Shot zones']].filter(Boolean);
  if(S.ar.gt===undefined) S.ar.gt=store.get('argt2'); if(S.ar.gt==null) S.ar.gt=innerWidth>=1100?'plays':'';
  const on=B.some(b=>b[0]===S.ar.gt)?S.ar.gt:'', bare=h=>h.replace(/^<section class="nx-card ?([^"]*)"/,'<div class="$1"').replace(/<\/section>\s*$/,'</div>');
  return `<div class="ax-bt">${B.map(([v,l])=>`<button type="button" data-argt="${v}" aria-expanded="${v===on}">${l}</button>`).join('')}</div>${on?`<div class="ax-in ${on}">${on==='drives'?arDriveChart(x,sm):on==='zones'?bare(arBBZones(g,sm,x.lg==='cbb')):bare(arPBP(x,sm))}</div>`:''}`;
}
document.addEventListener('click',e=>{ const t=e.target.closest('[data-argt]'); if(!t) return; const v=t.dataset.argt; S.ar.gt=S.ar.gt===v?'':v; store.set('argt2',S.ar.gt); renderArena(); });
document.addEventListener('click',e=>{ const t=e.target.closest('[data-arpbp]'); if(!t) return; S.ar.pbp=t.dataset.arpbp; renderArena(); });
document.addEventListener('click',e=>{ const t=e.target.closest('[data-arsh],[data-arclu],[data-armf],[data-arclr]'); if(!t) return; const d=t.dataset;
  if(d.arsh) S.ar.sh=d.arsh; if(d.arclu) S.ar.clu=d.arclu==='1'; if(d.armf) S.ar.mf=!S.ar.mf; if(d.arclr) arReset(); renderArena(); });
document.addEventListener('click',e=>{ const t=e.target.closest('[data-argm]'); if(!t) return; S.ar.gm=t.dataset.argm; store.set('argm',S.ar.gm); S.ar.all=false;
  const xs=arShown(), x=arSel(); if(xs.length&&!(x&&xs.some(y=>arKey(y)===arKey(x)))){ S.ar.sel=arKey(xs[0]); store.set('arsel',S.ar.sel); S.ar.rzOn=null; S.ar.rzPick=true; S.ar.more=false; arReset(); } S.ar.center=true; renderArena(); loadArena(true); });
/* a phone's player list closes if the page redraws under it: hold redraws while it is open */
const arPick0=e=>{ if(e.target.matches&&e.target.matches('[data-arpl]')) S.ar.hold=Date.now(); };
document.addEventListener('pointerdown',arPick0,true); document.addEventListener('focusin',arPick0);
document.addEventListener('focusout',e=>{ if(e.target.matches&&e.target.matches('[data-arpl]')) S.ar.hold=0; });
document.addEventListener('change',e=>{ if(!e.target.matches||!e.target.matches('[data-arpl]')) return; S.ar.pl=e.target.value; S.ar.hold=0; e.target.blur(); renderArena(); });
/* Dec 13 2026 (the owner): arrows step through the game picker; ←/→ keys do the same on desktop. */
function arStep(d){
  const x=arSel(); if(!x) return; let xs=arShown(); if(!xs.some(y=>arKey(y)===arKey(x))) xs=[x].concat(xs);
  const i=xs.findIndex(y=>arKey(y)===arKey(x)), j=Math.max(0,Math.min(xs.length-1,i+d)); if(j===i) return;
  const v=arKey(xs[j]); S.ar.sel=v; store.set('arsel',v); S.ar.more=false; S.ar.rzOn=null; S.ar.rzPick=true; arReset(); S.ar.center=true;
  if(j>=(S.ar.all?999:30)) S.ar.all=true; renderArena(); loadArena(true);
}
function renderArena(){
  if(S.league==='arena') navSync();
  const el=$('hist'), ae=document.activeElement; if(S.ar.hold&&Date.now()-S.ar.hold<45000&&ae&&ae.matches('[data-arpl]')) return;
  if(!el.querySelector('.ar-wrap')) S.ar.def='';   // just came in: start from the best game now
  const any=AR_LG.some(l=>((S.home.ev||{})[l]||[]).length);
  const s0=String(S.ar.sel||'').split('|'), wait=!S.ar.t&&Date.now()-(S.ar.t0||Date.now())<4000&&!((S.home.ev||{})[s0[0]]||[]).some(g=>g.id===s0[1]);   // first visit: don't show one game and then jump to another as the sports land
  if(!any||wait){ const miss=AR_LG.filter(l=>inSeason(l)&&!S.home.at[l]).length, [hl,sub]=!S.ar.t?['Loading games…','']:miss?['Scores didn’t load','Couldn’t reach ESPN, usually a weak signal. Trying again on its own.']:['No games today','Nothing on in the sports the Arena covers.'];   // a dead signal isn't "no games"
    el.innerHTML=`<div class="ar-wrap ax"><h2 class="ax-hl">${hl}</h2>${sub?`<p class="ax-sub">${sub}</p>`:''}</div>`; return; }
  const x=arSel(), top=arTop(x);
  if(!x){ el.innerHTML=`<div class="ar-wrap ax">${top}<h2 class="ax-hl">No games here right now</h2></div>`; return; }
  S.ar.def=arKey(x); const g=x.g, k=AR_KIND[x.lg], sm=S.ar.sum[arKey(x)], ev=arDetect(x,sm); if(S.ar.fk!==arKey(x)){ if(S.ar.fk) arReset(); S.ar.fk=arKey(x); }
  let fr, leg; if(k==='fb'){ const f=arFieldCard(x,sm); fr=f.fr; leg=f.leg; }
  else { const b=k==='bb'?arBBHTML(x,sm):k==='hk'?arHKHTML(x,sm):k==='sc'?arSCHTML(x,sm):arBSHTML(x,sm), i=b.indexOf('<div class="ar-leg">'); fr=`<div class="ar-bw ${k}">${arBoard(x,sm)}${b.slice(0,i)}</div>`; leg=g.state==='pre'?'':b.slice(i); }
  const secs=[arPicks(x),k==='sc'?arMinute(x,sm):arSwing(x,sm),arLeadSec(x,sm),arBox(x,sm)].filter(Boolean), tail=arTail(x,sm), V=arVars(g,k);
  const keep={}; el.querySelectorAll('[data-keep]').forEach(n=>keep[n.dataset.keep]=n.scrollLeft); const pk0=el.querySelector('.ax-cols'), pkL=pk0?pk0.scrollLeft:0;
  const fq=ae&&el.contains(ae)?[...ae.attributes].filter(a=>/^data-ar/.test(a.name)).map(a=>`[${a.name}="${CSS.escape(a.value)}"]`).join(''):'';
  const h=`<div class="ar-wrap ax" style="${V}">${top}${arPicker(x)}
    <div class="ax-g${secs.length?'':' solo'}"><div class="ax-hero"><h2 class="ax-hl">${esc(arHead(x,sm))}</h2><p class="ax-sub">${esc(arSub(x,sm))}</p>
      <section class="ar-fc ax-fc ${k}${(k==='sc'||k==='bs')&&arNight(g)?' night':''}" style="${V}" aria-label="The game"><div class="ax-fr">${fr}${arFiltBar(x,sm)}</div></section>${arLast(x,sm)}${leg}</div>
      ${secs.length?`<div class="ax-side">${secs.join('')}</div>`:''}${tail?`<div class="ax-tail">${tail}</div>`:''}</div></div>`;
  if(h===S.ar.html&&S.ar.node&&S.ar.node===el.firstElementChild&&!S.ar.center&&!ev) return; el.innerHTML=h; S.ar.html=h; S.ar.node=el.firstElementChild;   // nothing new: leave the page alone
  el.querySelectorAll('[data-keep]').forEach(n=>{ if(keep[n.dataset.keep]) n.scrollLeft=keep[n.dataset.keep]; });
  const pk=el.querySelector('.ax-cols'), on=pk&&pk.querySelector('.ax-c.on');
  if(pk){ pk.scrollLeft=pkL; const nw=!pk0||S.ar.pkSel!==arKey(x); S.ar.pkSel=arKey(x);   // only a new pick moves the list: it used to snap back while he was swiping it
    if(on&&(S.ar.center||nw&&(on.offsetLeft<pk.scrollLeft||on.offsetLeft+on.offsetWidth>pk.scrollLeft+pk.clientWidth))){ const L=on.offsetLeft-(pk.clientWidth-on.offsetWidth)/2; if(S.ar.center&&!AR_RM()) pk.scrollTo({left:L,behavior:'smooth'}); else pk.scrollLeft=L; } }
  S.ar.center=false; if(fq){ const n=el.querySelector(fq); if(n) n.focus({preventScroll:true}); }
  arFX(x,ev);
}

document.addEventListener('click',e=>{
  const t=e.target.closest('[data-arsel],[data-armore],[data-arf],[data-arall]'); if(!t) return;
  if(t.dataset.armore){ S.ar.more=true; renderArena(); return; }
  if(t.dataset.arall){ S.ar.all=true; renderArena(); return; }
  if(t.dataset.arf){ S.ar.f=t.dataset.arf; store.set('arf',S.ar.f); S.ar.all=false; const xs=arShown().concat(arGames()); const cur=arSel(); if(S.ar.f!=='all'&&(!cur||cur.lg!==S.ar.f)&&xs[0]){ S.ar.sel=arKey(xs[0]); store.set('arsel',S.ar.sel); S.ar.rzOn=null; S.ar.rzPick=true; } renderArena(); loadArena(true); return; }
  const v=t.dataset.arsel||t.dataset.arena; S.ar.sel=v; store.set('arsel',v); S.ar.more=false; S.ar.rzOn=null; S.ar.rzPick=true; arReset();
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
    const per=m.q?(sm.k==='bs'?m.clk:`${arPerShort(x.lg,m.q,g)} ${m.clk||''}`).trim():''; return {i:o.i,id,txt:t+(per?`, ${per}`:''),ab:T.abbr||'',d:Math.round(Math.abs(o.dd))}; });
}
/* the latest shots for Home's lanes, in % of the court, rink or pitch; the away team goes right in every sport. k: g = scored, o = on target, m = missed */
function shots(x,sm){
  if(!sm) return []; const g=x.g, aid=String(g.away.id); let L=[];
  if(sm.k==='bb') L=sm.plays.filter(p=>p.shot&&p.x!=null&&!arFT(p)&&p.team).slice(-10).map(p=>{ const aw=p.team===aid; return {x:aw?100-p.y/.94:p.y/.94,y:aw?100-p.x*2:p.x*2,h:!aw,k:p.made?'g':'m'}; });
  else if(sm.k==='hk'||sm.k==='sc'){ const isH=tn=>teamIs(tn,g.home)||(!!tn&&nrm(g.home.full)===nrm(tn));
    const A=sm.k==='hk'?sm.plays.filter(p=>p.x!=null&&/^(shot|goal|missed)/i.test(p.ty)).map(p=>{ const {away,X,Y}=arHKNorm(p,aid); return {x:(X+100)/2,y:(42.5-Y)/.85,h:!away,k:/^goal/i.test(p.ty)?'g':/^shot/i.test(p.ty)?'o':'m'}; })
      :sm.ev.slice().sort((a,b)=>a.seq-b.seq).filter(e=>e.x!=null&&e.y!=null&&scS(e)).map(e=>{ const h=isH(e.tn); return {x:h?100-e.x:+e.x,y:h?100-e.y:+e.y,h,k:scG(e)?'g':scOn(e)?'o':'m'}; });
    L=A.filter((s,i)=>s.k==='g'||i>=A.length-6); }   // every goal, plus the last six tries
  if(L.length) L[L.length-1].l=true; return L.map(s=>Object.assign(s,{x:Math.max(1.5,Math.min(98.5,s.x)),y:Math.max(8,Math.min(92,s.y))}));
}
window.__GC_AR={renderArena,loadArena,arLand,arAge,arParse,lastText,swings,shots};
})();

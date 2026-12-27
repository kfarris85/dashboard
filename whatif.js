/* NFL what-if simulator (Dec 27, 2026). Season odds > NFL > What if. Loaded lazily by app.js (wfLoad), like props.js.
   Tap winners for the games left; the season is replayed 20,000 times in a background worker on this device, so nothing leaves the page.
   Data: data/nfl_whatif.json, written nightly by season_sim.py (schedule, results, ratings, the model's win chances). Finals since then come from ESPN.
   core() is the same season sim as scripts/nfl_tiebreak.py: the league's tiebreakers through strength of schedule, then a random pick, then the bracket.
   Every run uses the same random numbers with and without your picks, so a change in the table comes from the picks and not from luck. */
(function(){
'use strict';
function core(D,picks,N){
  const T=D.teams.length, div=D.div, cf=div.map(d=>d>>2), G=D.games, EPS=1e-9, rat=D.rat;
  const rng=s=>()=>{ s=s+0x6D2B79F5|0; let t=Math.imul(s^s>>>15,1|s); t=t+Math.imul(t^t>>>7,61|t)^t; return ((t^t>>>14)>>>0)/4294967296; };
  const P=new Float64Array(T*T), W0=new Float64Array(T*T), gp=new Float64Array(T), left=[];
  for(const g of G){ P[g.h*T+g.a]++; P[g.a*T+g.h]++; gp[g.h]++; gp[g.a]++;
    const r=g.r!=null?g.r:picks[g.id]==='h'?1:picks[g.id]==='a'?0:null;
    left.push(g.r==null?[g.h,g.a,g.p,r]:null); if(g.r!=null){ W0[g.h*T+g.a]+=g.r; W0[g.a*T+g.h]+=1-g.r; } }
  const L=left.filter(Boolean), opp=[]; for(let i=0;i<T;i++){ opp.push([]); for(let j=0;j<T;j++) if(P[i*T+j]) opp[i].push(j); }
  const known=new Set((D.known||[]).map(x=>x[0]*T+x[1])), W=new Float64Array(T*T), w=new Float64Array(T), pct=new Float64Array(T), sov=new Float64Array(T), sos=new Float64Array(T), v=new Float64Array(T);
  let tieR;
  function best(S,dm){
    while(S.length>1){
      const n=S.length; let cut=false;
      for(let step=0;step<6;step++){
        let ok=true;
        if(step===0){
          if(dm||n===2){ for(let i=0;i<n;i++){ let g=0,x=0; for(let j=0;j<n;j++){ g+=P[S[i]*T+S[j]]; x+=W[S[i]*T+S[j]]; } if(!g) ok=false; else v[i]=x/g; } }
          else for(let i=0;i<n;i++){ let a=true,z=true; for(let j=0;j<n;j++){ if(i===j) continue; const g=P[S[i]*T+S[j]], x=W[S[i]*T+S[j]]; if(!g||x<g-EPS) a=false; if(!g||x>EPS) z=false; } v[i]=a?1:z?0:.5; }
        }else if(step===1||(step===3&&dm)){ const same=step===1&&dm?div:cf;
          for(let i=0;i<n;i++){ let g=0,x=0; const t=S[i]; for(const j of opp[t]) if(same[j]===same[t]){ g+=P[t*T+j]; x+=W[t*T+j]; } v[i]=g?x/g:0; }
        }else if(step===2){ const com=opp[S[0]].filter(j=>S.every(t=>P[t*T+j]>0));
          for(let i=0;i<n;i++){ let g=0,x=0; for(const j of com){ g+=P[S[i]*T+j]; x+=W[S[i]*T+j]; } if(g<(dm?1:4)) ok=false; else v[i]=x/g; }
        }else if(step===3) continue;
        else{ const q=step===4?sov:sos; for(let i=0;i<n;i++) v[i]=q[S[i]]; }
        if(!ok) continue;
        let b=-1; for(let i=0;i<n;i++) if(v[i]>b) b=v[i];
        const K=[]; for(let i=0;i<n;i++) if(v[i]>b-EPS) K.push(S[i]);
        if(K.length<n){ S=K; cut=true; break; }
      }
      if(!cut) return S[Math.floor(tieR()*S.length)];
    }
    return S[0];
  }
  const top=(A)=>{ let b=-1; for(const t of A) if(pct[t]>b) b=pct[t]; return A.filter(t=>pct[t]>b-EPS); };
  const C={}; for(const k of ['playoff','div','seed1','divRd','confGm','sb','title']) C[k]=new Array(T).fill(0);
  const wins=new Array(T).fill(0); let first=null;
  for(let k=0;k<N;k++){
    const r1=rng(k*7919+11), r3=rng(k*104729+13); tieR=rng(k*1299709+17); W.set(W0);
    for(const g of L){ const u=r1(), y=g[3]!=null?g[3]:u<g[2]?1:0; W[g[0]*T+g[1]]+=y; W[g[1]*T+g[0]]+=1-y; }
    for(let i=0;i<T;i++){ let x=0; for(const j of opp[i]) x+=W[i*T+j]; w[i]=x; wins[i]+=x; pct[i]=x/gp[i]; }
    for(let i=0;i<T;i++){ let a=0,b=0,c=0,d=0; for(const j of opp[i]){ const x=W[i*T+j],p=P[i*T+j]; a+=x*w[j]; b+=x*gp[j]; c+=p*w[j]; d+=p*gp[j]; } sov[i]=b?a/b:0; sos[i]=c/d; }
    const fin=[], sd=[];
    const nrm=()=>Math.sqrt(-2*Math.log(1-r3()))*Math.cos(6.283185307179586*r3());
    const win=(h,a,e)=>{ const z=nrm(); return known.has(h*T+a)?true:known.has(a*T+h)?false:rat[h]-rat[a]+e+D.sd*z>0; };
    for(let c=0;c<2;c++){
      const dv=[[],[],[],[]]; for(let i=0;i<T;i++) if(cf[i]===c) dv[div[i]&3].push(i);
      let W4=dv.map(A=>best(top(A),true)); const q=[], used=new Set(W4); W4.forEach(t=>C.div[t]++);
      while(W4.length){ const t=best(top(W4),false); q.push(t); W4=W4.filter(x=>x!==t); }
      for(let s=0;s<3;s++){ const M=[]; for(const A of dv) for(const t of A) if(!used.has(t)) M.push(t); const B=new Set(top(M)), H=[];
        for(const A of dv){ const x=A.filter(t=>B.has(t)); if(x.length) H.push(best(x,true)); } const t=best(H,false); q.push(t); used.add(t); }
      C.seed1[q[0]]++; q.forEach(t=>C.playoff[t]++); sd.push(q);
      const al=[0]; for(const i of [1,2,3]) al.push(win(q[i],q[7-i],D.hfa)?i:7-i); al.sort((x,y)=>x-y); al.forEach(i=>C.divRd[q[i]]++);
      const x=win(q[al[0]],q[al[3]],D.hfa)?al[0]:al[3], y=win(q[al[1]],q[al[2]],D.hfa)?al[1]:al[2]; C.confGm[q[x]]++; C.confGm[q[y]]++;
      const h=Math.min(x,y), a=Math.max(x,y); fin.push(win(q[h],q[a],D.hfa)?q[h]:q[a]); C.sb[fin[c]]++;
    }
    C.title[win(fin[0],fin[1],0)?fin[0]:fin[1]]++; if(!first) first=sd;
  }
  const o={n:N,left:L.length,first}; for(const k in C) o[k]=C[k].map(x=>100*x/N); o.wins=wins.map(x=>x/N); return o;
}
if(typeof module!=='undefined'&&module.exports){ module.exports={core}; return; }

const G=window.__GC, {S,store,esc,getJSON,API,NFLN,nflLogo}=G, RUNS=20000;
const F=S.wf=S.wf||{d:null,base:null,res:null,busy:false,again:false,err:'',conf:'all',wk:null,fin:0,t:0,picks:{}};
const lab=t=>({LA:'LAR',WAS:'WSH'})[t]||t, key=()=>'wf'+(F.d?F.d.season:'');
let wk=null;
function worker(){
  if(wk) return wk;
  wk=new Worker(URL.createObjectURL(new Blob([core.toString()+';onmessage=e=>{const m=e.data;postMessage({base:m.base?core(m.D,{},m.N):null,res:core(m.D,m.picks,m.N)})}'],{type:'text/javascript'})));
  wk.onmessage=e=>{ if(e.data.base) F.base=e.data.base; F.res=e.data.res; F.busy=false; F.err=''; if(F.again){ F.again=false; run(); } paint(); };
  wk.onerror=()=>{ F.busy=false; F.err='The simulator could not run in this browser.'; wk=null; paint(); };
  return wk;
}
function run(){ if(!F.d) return; if(F.busy){ F.again=true; return; } F.busy=true; worker().postMessage({D:F.d,picks:F.picks,N:RUNS,base:!F.base}); }
const open=()=>F.d.games.filter(g=>g.r==null), nP=()=>open().filter(g=>F.picks[g.id]).length;
function save(){ store.set(key(),JSON.stringify(F.picks)); }
async function finals(){   // results since the nightly file, one ESPN call per day that still has an open game
  const now=Date.now(), days=[...new Set(open().filter(g=>Date.parse(g.t)<now).map(g=>g.d.replace(/-/g,'')))]; let n=0;
  await Promise.all(days.map(async d=>{ try{ const j=await getJSON(`${API}football/nfl/scoreboard?dates=${d}`);
    for(const e of j.events||[]){ const c=(e.competitions||[])[0]||{}, st=((e.status||c.status||{}).type)||{}, g=F.d.games.find(x=>x.id===String(e.id)); if(!g||g.r!=null||!st.completed||/POSTPONED|CANCELED/.test(st.name||'')) continue;
      const s=w=>{ const x=(c.competitors||[]).find(q=>q.homeAway===w); return x&&x.score!=null&&x.score!==''?+x.score:NaN; }, m=s('home')-s('away'); if(!Number.isFinite(m)) continue; g.r=m>0?1:m<0?0:.5; n++; } }catch(e){} }));
  F.fin+=n; return n;
}
async function load(){
  if(F.load) return; if(F.d&&Date.now()-F.t<5*6e4){ if(!F.res) run(); return; } F.load=true;
  try{
    const r=await fetch('data/nfl_whatif.json',{cache:'no-cache'}); if(!r.ok) throw new Error('HTTP '+r.status); const d=await r.json();
    F.d=d; F.fin=0; F.t=Date.now(); try{ F.picks=JSON.parse(store.get(key())||'{}')||{}; }catch(e){ F.picks={}; }
    await finals(); const ids=new Set(open().map(g=>g.id)); for(const k of Object.keys(F.picks)) if(!ids.has(k)) delete F.picks[k];
    F.base=null; F.res=null; run();
  }catch(e){ F.err='The simulator couldn’t load. Check the signal and tap ↻.'; }
  F.load=false; paint();
}
const pc=v=>v>=99.95?'100%':v<.05?'0%':v<1?'<1%':v>99?'>99%':Math.round(v)+'%';
const img=t=>`<img src="${nflLogo(t)}" alt="" loading="lazy" onerror="this.style.visibility='hidden'">`;
function movers(){
  if(!nP()) return '<span class="muted">Tap a winner below to see who it helps and hurts.</span>'; if(!F.res||!F.base) return '';
  const M=F.d.teams.map((t,i)=>[t,F.res.playoff[i]-F.base.playoff[i]]).filter(x=>Math.abs(x[1])>=1).sort((a,b)=>Math.abs(b[1])-Math.abs(a[1])).slice(0,5);
  return M.length?`<span class="wf-lb">Playoff odds</span>`+M.map(([t,c])=>`<span class="wf-mv">${img(t)}<b>${lab(t)}</b> <b class="${c>0?'good':'bad'}">${c>0?'+':'−'}${Math.abs(c).toFixed(0)}</b></span>`).join(''):'<span class="muted">No team’s playoff odds moved by a full point.</span>';
}
function table(){
  if(!F.res||!F.base) return `<p class="muted">${F.err?esc(F.err):'Simulating 20,000 seasons…'}</p>`;
  const K=[['playoff','Playoffs'],['div','Division'],['seed1','#1 seed'],['title','Win it all']], A=F.d.teams.map((t,i)=>({t,i})).filter(x=>(F.conf==='all'||(F.d.div[x.i]>>2)===(F.conf==='AFC'?0:1))&&(F.base.playoff[x.i]>=.05||F.res.playoff[x.i]>=.05)).sort((a,b)=>F.base.playoff[b.i]-F.base.playoff[a.i]||F.base.title[b.i]-F.base.title[a.i]);
  return `<table class="btable ppath wf-t"><thead><tr><th>Team</th>${K.map(k=>`<th>${k[1]}</th>`).join('')}</tr></thead><tbody>${A.map(({t,i})=>`<tr><td><span class="pr-t">${img(t)}<b><span class="pp-l">${esc(NFLN[t]||t)}</span><span class="pp-s">${lab(t)}</span></b></span></td>${K.map(([k])=>{ const v=F.res[k][i], c=v-F.base[k][i]; return `<td><span class="pp-c" style="--p:${Math.round(v)}%"><b>${pc(v)}</b>${Math.abs(c)>=1?`<small class="${c>0?'good':'bad'}">${c>0?'▲':'▼'}${Math.abs(c).toFixed(0)}</small>`:''}</span></td>`; }).join('')}</tr>`).join('')}</tbody></table>`;
}
function games(){
  const O=open(), W=[...new Set(O.map(g=>g.w))].sort((a,b)=>a-b); if(!W.includes(F.wk)) F.wk=W[0];
  const side=(g,s)=>{ const t=F.d.teams[s==='h'?g.h:g.a], on=F.picks[g.id]===s, p=100*(s==='h'?g.p:1-g.p); return `<button type="button" class="wf-b" data-wfp="${esc(g.id)}|${s}" aria-pressed="${on}" aria-label="${esc(NFLN[t]||t)} win">${img(t)}<b>${lab(t)}</b><span>${p.toFixed(0)}%</span></button>`; };
  const when=g=>{ const d=new Date(g.t); return isNaN(d)?'':d.toLocaleString([],{weekday:'short',month:'numeric',day:'numeric',hour:'numeric',minute:'2-digit'}); };
  return `<div class="hchips">${W.map(w=>{ const n=O.filter(g=>g.w===w&&F.picks[g.id]).length; return `<button class="fchip" type="button" data-wfw="${w}" aria-pressed="${w===F.wk}">Week ${w}${n?` · ${n}`:''}</button>`; }).join('')}</div>
    <div class="wf-g">${O.filter(g=>g.w===F.wk).sort((a,b)=>a.t<b.t?-1:1).map(g=>`<div class="wf-r"><small class="muted">${esc(when(g))}</small><div>${side(g,'a')}<span class="muted">at</span>${side(g,'h')}</div></div>`).join('')}</div>`;
}
const hdr=()=>{ const h=document.querySelector('header.bar'), p=h&&getComputedStyle(h).position; return p==='sticky'||p==='fixed'?Math.round(h.getBoundingClientRect().height)+6:0; };   // the page header stays on top while scrolling
function html(){
  if(!F.d) return `<div id="wfBox"><p class="muted">${F.err?esc(F.err):'Loading the games left…'}</p></div>`;
  if(!open().length) return '<div id="wfBox"><p class="muted">Every regular-season game is final, so there’s nothing left to pick. Playoff path has the odds from here.</p></div>';
  const n=nP(), up=new Date(F.d.updated);
  return `<div id="wfBox" class="wf"><p class="sub">Pick winners for any of the ${open().length} games left. The rest are played out by the model, 20,000 times.</p>
    <div class="wf-top" aria-live="polite" style="--wf-top:${hdr()}px">${movers()}${F.busy?'<span class="muted">Updating…</span>':''}</div>
    <div class="wf-cols"><section><div class="wf-h"><h4>Games${n?` · ${n} picked`:''}</h4><span><button class="fchip" type="button" data-wfa="fav">Favorites win</button><button class="fchip" type="button" data-wfa="clear"${n?'':' disabled'}>Clear</button></span></div>${games()}</section>
    <section><div class="wf-h"><h4>Odds with your picks</h4><span>${['all','AFC','NFC'].map(c=>`<button class="fchip" type="button" data-wfc="${c}" aria-pressed="${c===F.conf}">${c==='all'?'All':c}</button>`).join('')}</span></div>${table()}</section></div>
    <p class="lc-note">Arrows compare with no picks. The % on each team is the model’s chance to win that game; “Favorites win” fills the week you’re on. Ratings from ${esc(up.toLocaleDateString([],{month:'short',day:'numeric'}))}${F.fin?`, plus ${F.fin} final${F.fin===1?'':'s'} since`:''}. Uses the NFL’s tiebreakers through strength of schedule, then a random pick. Small differences from Playoff path are normal: it runs more seasons.</p></div>`;
}
function paint(){ const b=document.getElementById('wfBox'); if(b&&S.league==='odds') b.outerHTML=html(); }
document.addEventListener('click',e=>{ const t=e.target.closest('[data-wfp],[data-wfw],[data-wfa],[data-wfc]'); if(!t||!F.d) return; const d=t.dataset;
  if(d.wfw) F.wk=+d.wfw; else if(d.wfc) F.conf=d.wfc;
  else{ if(d.wfp){ const [id,s]=d.wfp.split('|'); if(F.picks[id]===s) delete F.picks[id]; else F.picks[id]=s; }
    else if(d.wfa==='clear') F.picks={}; else for(const g of open()) if(g.w===F.wk&&!F.picks[g.id]) F.picks[g.id]=g.p>=.5?'h':'a';
    save(); run(); }
  const at=d.wfp?`[data-wfp="${d.wfp}"]`:null; paint(); if(at){ const b=document.querySelector(at); if(b) b.focus({preventScroll:true}); } });
window.__GC_WF={html,load};
})();

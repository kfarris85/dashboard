/* Player props page (Dec 27, 2026). Replaces the Fantasy tab. Loaded lazily by app.js (propsLoad) like the Arena;
   helpers come from window.__GC. Data, both written by the Streak Board repo:
     data/streaks.json        every prop on the board, every 2 h (cols: mk, label, side, line, r10, streak, chance, price, book, fair)
     data/mlog/<YYYYMMDD>.json the morning log of Kalshi-priced props: projection, and the test projection's chance (tp, over side)
   Nothing here makes a pick. The test projection is only shown; it has not beaten Kalshi's price. */
(function(){
'use strict';
const G=window.__GC; const {S,store,esc,$,LEAGUES,ymd,HLG,SB_URL}=G;
const ORDER=['nfl','nba','nhl','mlb','cfb','cbb'];
const SORTS=[['chance','Chance'],['hit','Hit rate'],['streak','Streak'],['time','Game time']];   // Jan 2 2027: chance leads; 10 for 10 lately isn't a 100% bet
const P=S.pp=S.pp||{d:null,log:{},t:0,err:false,lg:store.get('pplg')||'all',sort:store.get('ppsort')||'chance',mk:'',q:'',est:store.get('ppest')==='1',open:null,shown:25,timer:null,busy:false};
if(!SORTS.some(x=>x[0]===P.sort)) P.sort='chance';
const pct=v=>v==null?'—':Math.round(v*100)+'%';
const am=v=>v==null?'—':(v>0?'+':'')+Math.round(v);
const lab=lg=>HLG[lg]||String(lg).toUpperCase();
const when=t=>{ const d=new Date(t), same=ymd(d)===ymd(new Date()); return (same?'':d.toLocaleDateString([], {weekday:'short'})+' ')+d.toLocaleTimeString([], {hour:'numeric',minute:'2-digit'}); };
const fetchJ=async u=>{ const r=await fetch(u,{cache:'no-cache'}); if(!r.ok) throw new Error('HTTP '+r.status); return r.json(); };

/* every upcoming prop as a flat list; started games drop off, their lines are old */
function rows(){
  const out=[], now=Date.now();
  for(const [k,p] of Object.entries((P.d&&P.d.players)||{})){
    const [lg,pid]=k.split('|'); if(!(Date.parse(p.t)>now)) continue;
    for(const a of p.P){
      const [mk,label,side,line,r10,streak,chance,price,book,fair]=a;
      const L=P.log[lg+'|'+p.g+'|'+pid+'|'+mk]||null, tp=L&&L.tp!=null&&L.line===line?(side==='over'?L.tp:1-L.tp):null;
      out.push({k,lg,pid,n:p.n,tm:p.tm,g:p.g,t:Date.parse(p.t),a:p.a,h:p.h,mk,label,side,line,r10,streak,chance,price,book,fair,proj:L&&L.proj!=null?L.proj:null,tp});
    }
  }
  return out;
}
const CMP={hit:(a,b)=>b.r10-a.r10||b.streak-a.streak||a.t-b.t,streak:(a,b)=>b.streak-a.streak||b.r10-a.r10||a.t-b.t,chance:(a,b)=>(b.price!=null)-(a.price!=null)||b.chance-a.chance||b.r10-a.r10,time:(a,b)=>a.t-b.t||b.r10-a.r10||b.streak-a.streak};
const ou=x=>(x.side==='over'?'Over ':'Under ')+x.line;
function detail(all){
  const x=all[0], sorted=all.slice().sort((a,b)=>(!!b.book-!!a.book)||b.r10-a.r10);
  const hasP=sorted.some(r=>r.proj!=null), hasT=sorted.some(r=>r.tp!=null);
  return `<div class="pp-det"><div class="pp-tw"><table class="pp-t"><thead><tr><th>Prop</th><th>L10</th><th>Streak</th><th>Chance</th><th>Price</th>${hasP?'<th>Proj</th>':''}${hasT?'<th>Test</th>':''}</tr></thead><tbody>${
    sorted.map(r=>`<tr><td><b>${esc(r.label)}</b><br>${ou(r)}</td><td>${pct(r.r10)}</td><td>${r.streak||'—'}</td><td>${pct(r.chance)}</td><td>${r.book?`${am(r.price)}<br><span>${esc(r.book)}</span>`:'<span>no line</span>'}</td>${hasP?`<td>${r.proj==null?'—':(+r.proj).toFixed(1)}</td>`:''}${hasT?`<td>${pct(r.tp)}</td>`:''}</tr>`).join('')
  }</tbody></table></div><div class="pp-act"><button type="button" class="nx-btn" data-player="${esc([x.lg,x.pid,x.n,''].join('|'))}">Player card</button><a class="nx-btn" href="${SB_URL}?q=${encodeURIComponent(x.n)}#board">Streak Board ›</a></div></div>`;
}
function renderProps(){
  const el=$('hist'); if(!el||S.league!=='props') return;
  const act=document.activeElement, foc=act&&act.id==='ppq', cp=foc?act.selectionStart:0;
  const all=rows(), lgs=ORDER.filter(l=>all.some(r=>r.lg===l));
  const lg=lgs.includes(P.lg)?P.lg:'all';
  const inLg=all.filter(r=>(lg==='all'||r.lg===lg)&&(P.est||r.book));
  const mks=[...new Map(inLg.map(r=>[r.label,r.label])).keys()].sort(), mk=mks.includes(P.mk)?P.mk:'';
  const q=P.q.trim().toLowerCase();
  const hit=inLg.filter(r=>(!mk||r.label===mk)&&(!q||(r.n+' '+r.tm+' '+r.a+' '+r.h).toLowerCase().includes(q))).sort(CMP[P.sort]);
  const seen=new Set(), top=hit.filter(r=>!seen.has(r.k)&&seen.add(r.k));   // one row per player: his best prop for this sort
  const btn=(on,attr,txt)=>`<button type="button" ${attr} aria-pressed="${on}">${txt}</button>`;
  const age=P.d&&P.d.updated?(Date.now()-Date.parse(P.d.updated))/36e5:null;
  let h=`<div class="pp-wrap"><div class="nx-sh"><h2>Player props</h2><span class="nx-mu">${P.d?`${top.length} players · lines ${esc(when(P.d.updated))}`:''}</span></div>`;
  if(!P.d) h+=`<div class="nx-empty">${P.err?'Player props couldn’t load. Check the signal and tap ↻.':'Loading player props…'}</div>`;
  else{
    if(age>12) h+=`<p class="pp-old">These lines are ${Math.round(age)} hours old. Check the price before you use one.</p>`;
    h+=`<div class="pp-chips">${btn(lg==='all','data-pplg="all"','All')}${lgs.map(l=>btn(lg===l,`data-pplg="${l}"`,esc(lab(l)))).join('')}</div>
      <input id="ppq" class="pp-q" type="search" placeholder="Search player or team" aria-label="Search player or team" autocomplete="off" value="${esc(P.q)}">
      <div class="pp-sel"><label>Stat<select data-ppsel="mk"><option value="">All stats</option>${mks.map(m=>`<option${m===mk?' selected':''}>${esc(m)}</option>`).join('')}</select></label>
      <label>Sort by<select data-ppsel="sort">${SORTS.map(([k,t])=>`<option value="${k}"${k===P.sort?' selected':''}>${t}</option>`).join('')}</select></label></div>
      <div class="pp-chips">${btn(!P.est,'data-ppest="0"','Kalshi &amp; DraftKings lines')}${btn(P.est,'data-ppest="1"','Include estimated lines')}</div>`;
    h+=top.length?`<div class="nx-card pp-list">${top.slice(0,P.shown).map(r=>{ const o=P.open===r.k;
      return `<div class="pp-r"><button type="button" class="pp-main" data-ppopen="${esc(r.k)}" aria-expanded="${o}"><span class="pp-nm"><b>${esc(r.n)}</b><span>${esc(lab(r.lg))} · ${esc(r.a)} @ ${esc(r.h)} · ${esc(when(r.t))}</span><span class="pp-p">${ou(r)} ${esc(r.label)}${r.book?` <em>${am(r.price)} ${esc(r.book)}</em>`:' <em>est. line</em>'}</span></span><span class="pp-n"><b>${pct(r.chance)}</b><span>chance</span><span>L10 ${pct(r.r10)}${r.streak>1?` · ${r.streak} straight`:''}</span></span></button>${o?detail(all.filter(x=>x.k===r.k&&(P.est||x.book))):''}</div>`; }).join('')}</div>${top.length>P.shown?`<button type="button" class="nx-btn pp-more" data-ppmore="1">Show more (${top.length-P.shown} left)</button>`:''}`
      :`<div class="nx-empty">${all.length?'No props match. Clear the search or pick another stat.':'No upcoming props right now. New lines post through the day.'}</div>`;
    h+=`<p class="nx-mu pp-foot"><b>L10</b> = how often he cleared this line in his last 10. <b>Chance</b> leans on the betting price when there is one, so it isn’t an edge by itself. <b>Test</b> = the new projection’s chance, still being graded; it hasn’t beaten Kalshi’s price. Kalshi prices include the Coinbase fee. Stats only, not betting advice.</p>`;
  }
  el.innerHTML=h+'</div>';
  if(foc){ const i=$('ppq'); if(i){ i.focus(); try{ i.setSelectionRange(cp,cp); }catch(e){} } }
}
async function loadProps(force){
  if(P.busy) return; if(!force&&P.d&&Date.now()-P.t<10*6e4){ renderProps(); return; }
  P.busy=true;
  try{ const d=await fetchJ(SB_URL+'data/streaks.json?t='+Math.floor(Date.now()/3e5)); if(!d||!d.players) throw new Error('no players'); P.d=d; P.t=Date.now(); P.err=false; }catch(e){ P.err=true; }
  P.busy=false; renderProps();
  try{ const day=ymd(new Date()); const m=await fetchJ(SB_URL+'data/mlog/'+day+'.json'), L={}; for(const r of m.rows||[]) L[r.lg+'|'+r.gid+'|'+r.pid+'|'+r.mk]=r; P.log=L; renderProps(); }catch(e){}   // written mid-morning; the page works without it
  clearTimeout(P.timer); P.timer=setTimeout(()=>{ if(S.league==='props'&&!document.hidden) loadProps(true); },10*6e4);
}
document.addEventListener('click',e=>{
  if(S.league!=='props') return; const t=e.target.closest('[data-pplg],[data-ppest],[data-ppopen],[data-ppmore]'); if(!t) return; const ds=t.dataset;
  if(ds.pplg){ P.lg=ds.pplg; store.set('pplg',P.lg); P.mk=''; P.open=null; P.shown=25; }
  else if(ds.ppest){ P.est=ds.ppest==='1'; store.set('ppest',ds.ppest); P.open=null; P.shown=25; }
  else if(ds.ppopen) P.open=P.open===ds.ppopen?null:ds.ppopen;
  else P.shown+=25;
  renderProps();
});
document.addEventListener('input',e=>{ if(S.league!=='props'||!e.target||e.target.id!=='ppq') return; P.q=e.target.value; P.shown=25; renderProps(); });
document.addEventListener('change',e=>{ const k=e.target&&e.target.dataset&&e.target.dataset.ppsel; if(S.league!=='props'||!k) return; P[k]=e.target.value; if(k==='sort') store.set('ppsort',P.sort); P.open=null; P.shown=25; renderProps(); });
document.addEventListener('visibilitychange',()=>{ if(!document.hidden&&S.league==='props') loadProps(); });
window.__GC_PROPS={renderProps,loadProps};
})();

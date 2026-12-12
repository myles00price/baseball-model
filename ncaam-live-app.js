'use strict';
const $=id=>document.getElementById(id);
const E=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const n=x=>Number(x).toFixed(1).replace(/\.0$/,'');
const signed=x=>(x>0?'+':'')+n(x);
const chance=p=>p<.005?'&lt;1%':p>.995?'&gt;99%':Math.round(p*100)+'%';
const time=x=>new Date(x).toLocaleTimeString('en-US',{timeZone:'America/Los_Angeles',hour:'numeric',minute:'2-digit',second:'2-digit'});
let data=null,timer=null,busy=false,focused=null,historyMarket='spread',wasStale=false;
function stale(){return !data?.received_utc || Date.now()-Date.parse(data.received_utc)>120000 || Date.parse(data.received_utc)-Date.now()>5000;}
function contract(g,market){return g.contracts.find(c=>c.model===$('model').value&&c.market===market);}
function label(c){return c.selection+' '+(c.market==='spread'?signed(c.displayed_line):n(c.displayed_line));}
function resultText(r){return r==='W'?'WIN':r==='L'?'LOSS':'PUSH';}
function estimate(g,c){
 if(!c)return '<p class="held">No saved pre-tip reference. No hit estimate.</p>';
 const e=g.estimates[c.id];
 if(stale())return '<p class="held">Scores are stale. Estimate withheld.</p>';
 if(e?.status==='final')return `<div class="outcome ${E(e.result)}">${resultText(e.result)}</div><p class="meta">Official final against this fixed reference · display only</p>`;
 if(e?.status!=='experimental')return `<p class="held">${E(e?.reason||'Estimate unavailable')}</p>`;
 return `<div class="chance"><b>${chance(e.win)}</b><span>experimental hit estimate</span></div><progress max="1" value="${e.win}" aria-label="Experimental hit estimate ${Math.round(e.win*100)} percent"></progress><div class="meta">Push ${(e.push*100).toFixed(1)}% · Loss ${(e.loss*100).toFixed(1)}% · ${e.samples.toLocaleString()} scenarios</div>`;
}
function market(g,k){const c=contract(g,k);return `<section class="market"><div class="market-head"><b>${c?E(label(c)):k==='spread'?'Spread':'Total'}</b><span>${k==='spread'?'COVER':'TOTAL'}</span></div>${estimate(g,c)}${c?`<p class="meta">${E(c.book)} · fixed model reference, not an accepted ticket</p>`:''}</section>`;}
function render(){
 if(!data)return;
 $('day').textContent=data.date;
 $('error').hidden=!data.error;if(data.error)$('error').textContent=data.error;
 const covered=data.games.filter(g=>g.contracts.length).length;
 const states=k=>data.games.filter(g=>g.state===k).length;
 $('coverage').textContent=`${states('in')} in progress · ${states('pre')} upcoming · ${states('post')} finished · ${covered} games with frozen pre-tip references. Free scores refresh while visible.`;
 $('dispersion').textContent=`Dispersion source: ${data.dispersion.games.toLocaleString()} historical games (${data.dispersion.first_date} through ${data.dispersion.last_date}); this is pregame error data, not in-game calibration.`;
 const results={spread:{W:0,L:0,P:0},total:{W:0,L:0,P:0}};
 for(const g of data.games)for(const c of g.contracts)if(c.model===$('model').value&&g.estimates[c.id]?.status==='final')results[c.market][g.estimates[c.id].result]++;
 const hasResults=Object.values(results).some(r=>r.W+r.L+r.P>0);
 $('records').hidden=!hasResults;
 if(hasResults)$('records').innerHTML=`<strong>FROZEN REFERENCE RESULTS · ${$('model').value==='current'?'CURRENT MODEL':'RECONSTRUCTED REGRESSION'}</strong><div>${['spread','total'].map(k=>`${k==='spread'?'Spreads':'Totals'} <b>${results[k].W}–${results[k].L}</b> (${results[k].P} pushes)`).join(' &nbsp; · &nbsp; ')}</div><p>Completed games with pre-tip references only. Missing morning captures are excluded. Model selections, not accepted agent tickets.</p>`;
 const status=$('status').value,q=$('search').value.trim().toLowerCase(),only=$('covered').checked;
 const games=data.games.filter(g=>(status==='all'||g.state===status)&&(!only||g.contracts.some(c=>c.model===$('model').value))&&`${g.home} ${g.away}`.toLowerCase().includes(q));
 games.sort((a,b)=>Date.parse(a.tip_utc)-Date.parse(b.tip_utc));
 $('games').innerHTML=games.length?games.map(g=>`<article class="${g.game_id===focused?'selected':''}" data-game="${E(g.game_id)}"><div class="game-top"><span>${E(g.detail)}</span><span>${g.neutral?'NEUTRAL SITE':E(g.state==='pre'?time(g.tip_utc)+' PT':'NCAAM')}</span></div><div class="score-row"><span>${E(g.away)}</span><strong>${g.state==='pre'?'—':E(g.away_points??'—')}</strong></div><div class="score-row"><span>${E(g.home)}</span><strong>${g.state==='pre'?'—':E(g.home_points??'—')}</strong></div>${market(g,'spread')}${market(g,'total')}<div class="card-footer"><button type="button" data-focus="${E(g.game_id)}">View reference & history</button><a href="https://www.espn.com/mens-college-basketball/game/_/gameId/${encodeURIComponent(g.game_id)}" target="_blank" rel="noreferrer">ESPN game ↗</a></div></article>`).join(''):'<p class="empty">No games match these filters.</p>';
 renderDetail();tick();
}
function chart(g,c){
 const points=g.history.filter(r=>r.estimates[c.id]?.status==='experimental').map(r=>({time:r.received_utc,p:r.estimates[c.id].win}));
 if(points.length<2)return '<p class="meta">A history line appears after two distinct score/clock observations.</p>';
 const start=Date.parse(points[0].time),end=Date.parse(points.at(-1).time),span=Math.max(1,end-start);
 const path=points.map((p,i)=>`${i?'L':'M'}${(38+270*(Date.parse(p.time)-start)/span).toFixed(2)},${(18+120*(1-p.p)).toFixed(2)}`).join(' ');
 return `<svg class="chart" viewBox="0 0 340 185" role="img" aria-label="Experimental hit estimate percent by observation time Pacific"><title>Experimental hit estimate (%) by observation time (Pacific)</title>${[0,50,100].map(v=>`<line class="grid" x1="38" y1="${18+120*(1-v/100)}" x2="308" y2="${18+120*(1-v/100)}"/><text x="4" y="${22+120*(1-v/100)}">${v}%</text>`).join('')}<path class="curve" d="${path}"/><text x="38" y="157">${E(time(points[0].time))}</text><text x="308" y="157" text-anchor="end">${E(time(points.at(-1).time))}</text><text x="173" y="177" text-anchor="middle">Observation time (PT)</text></svg><p class="meta">${E(label(c))} · ${points.length} observations · unvalidated scenario fractions</p>`;
}
function renderDetail(){
 const g=data.games.find(g=>g.game_id===focused);if(!g)return;
 const c=contract(g,historyMarket);
 $('detail').innerHTML=`<p class="eyebrow">FROZEN REFERENCE</p><h2>${E(g.away)} ${g.neutral?'vs.':'at'} ${E(g.home)}</h2><p>${E(g.detail)} · scores retrieved ${E(time(data.received_utc))} PT</p><label>Reference market<select id="historyMarket" aria-label="Reference market"><option value="spread" ${historyMarket==='spread'?'selected':''}>Spread</option><option value="total" ${historyMarket==='total'?'selected':''}>Total</option></select></label>${c?`<div class="definition"><h3>${E(label(c))}</h3>${estimate(g,c)}<dl><dt>Sportsbook reference</dt><dd>${E(c.book)} · ${E(time(c.quote_saved_utc))} PT</dd><dt>Model forecast saved</dt><dd>${E(time(c.forecast_saved_utc))} PT</dd><dt>Frozen pregame score projection</dt><dd>${E(g.away)} ${n(c.away_projection)} · ${E(g.home)} ${n(c.home_projection)}</dd><dt>Reference ID</dt><dd>${E(c.id)}</dd></dl>${chart(g,c)}</div>`:'<p>No saved pre-tip reference for this market. Later lines cannot be backfilled as genuine picks.</p>'}<div class="definition"><h3>What changes the estimate?</h3><p>The observed score and time remaining. The original spread/total and pregame forecast stay fixed.</p><p>Possession, foul trouble and lineup changes are not included in this baseline. Final-two-minute and actual overtime estimates are withheld.</p><p>All estimates remain research only. No accepted tickets, agent cash or settlement records are changed.</p></div>`;
 $('historyMarket').addEventListener('change',e=>{historyMarket=e.target.value;renderDetail();});
}
function tick(){
 if(!data?.received_utc)return;
 const age=Math.max(0,Math.floor((Date.now()-Date.parse(data.received_utc))/1000));const old=stale();
 $('feedState').textContent=old?'SCORES STALE — ESTIMATES HELD':data.error?'UPDATE FAILED — LAST SNAPSHOT':document.hidden?'REFRESH PAUSED':'SCORE FEED CONNECTED';
 $('updated').textContent=`Retrieved ${time(data.received_utc)} PT · ${age}s ago`;
 document.body.classList.toggle('stale',old);
 if(old!==wasStale){wasStale=old;render();}
}
async function refresh(){
 clearTimeout(timer);if(busy||document.hidden)return;busy=true;$('refresh').disabled=true;
 let next=60;
 try{
  let incoming;
  if(globalThis.LiveScoresData)incoming=await globalThis.LiveScoresData.loadState();
  else throw Error('Live-score runtime unavailable');
  if(!incoming.received_utc)throw Error(incoming.error||'No score snapshot received');
  data=incoming;next=data.poll_after_seconds;
  if(!focused)focused=data.games.find(g=>g.state==='in'&&g.contracts.length)?.game_id||data.games[0]?.game_id;
  render();
 }catch(e){$('error').hidden=false;$('error').textContent='Score feed unavailable. '+String(e.message||e);tick();}
 finally{busy=false;$('refresh').disabled=false;if(next>0&&!document.hidden)timer=setTimeout(refresh,Math.max(60,next)*1000);}
}
for(const id of ['model','status','covered'])$(id).addEventListener('change',render);
$('search').addEventListener('input',render);$('refresh').addEventListener('click',refresh);
$('games').addEventListener('click',e=>{const b=e.target.closest('[data-focus]');if(b){focused=b.dataset.focus;render();}});
document.addEventListener('visibilitychange',()=>{if(document.hidden)clearTimeout(timer);else refresh();tick();});
setInterval(tick,1000);refresh();

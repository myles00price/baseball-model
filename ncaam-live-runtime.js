/* Static-site score/time research baseline. No keys, paid calls, bets or telemetry. */
(function(root){
 'use strict';
 const VERSION='score-clock-baseline-v0.1-browser',SAMPLES=8192;
 const finite=x=>x===null||x===undefined||x===''||typeof x==='boolean'?null:Number.isFinite(Number(x))?Number(x):null;
 const stamp=x=>typeof x==='string'&&/(Z|[+-]\d\d:\d\d)$/.test(x)&&Number.isFinite(Date.parse(x))?Date.parse(x):null;
 const day=x=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Los_Angeles',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(x));
 function random(seed){let a=2166136261;for(let i=0;i<seed.length;i++)a=Math.imul(a^seed.charCodeAt(i),16777619);return ()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return ((t^t>>>14)>>>0)/4294967296;};}
 function evaluate(c,g,cov,now=Date.now()){
  const held=reason=>({status:'held',reason,estimator:VERSION});
  const line=finite(c.line),ph=finite(c.home_projection),pa=finite(c.away_projection);
  if(!['spread','total'].includes(c.market)||![-1,1].includes(c.direction)||line===null||ph===null||pa===null||Math.min(ph,pa)<=0||Math.abs(line*2-Math.round(line*2))>1e-8)return held('Invalid or unsupported reference contract');
  if(g.hold_reason)return held(g.hold_reason);
  const received=stamp(g.received_utc);
  if(received===null||now-received>120000||received-now>5000)return held('Scores are stale or their retrieval time is invalid');
  const h=finite(g.home_points),a=finite(g.away_points);
  if(h===null||a===null||Math.min(h,a)<0||!Number.isInteger(h)||!Number.isInteger(a))return held('Missing or invalid scores');
  if(g.state==='post'){
   if(g.completed!==true||h===a)return held('Awaiting a consistent official final');
   const v=(c.market==='spread'?h-a+line:h+a-line)*c.direction;
   return {status:'final',result:Math.abs(v)<1e-8?'P':v>0?'W':'L',estimator:VERSION};
  }
  if(g.state!=='in')return held('Game has not started or is not in progress');
  if(![1,2].includes(g.period))return held('Overtime estimates are not validated');
  const clock=finite(g.clock_seconds);
  if(clock===null||clock<0||clock>1200)return held('Missing or invalid regulation clock');
  const rem=(g.period===1?1200:0)+clock;
  if(rem<=120)return held('Final two minutes: late-game estimates are withheld');
  if(!Array.isArray(cov)||cov.length!==2||cov.some(r=>!Array.isArray(r)||r.length!==2||r.some(v=>typeof v!=='number'||!Number.isFinite(v)))||Math.abs(cov[0][1]-cov[1][0])>1e-8||cov[0][0]<=0||cov[0][0]*cov[1][1]-cov[0][1]*cov[1][0]<=0)return held('Historical dispersion is unavailable or invalid');
  const v1=(cov[0][0]+cov[1][1]+2*cov[0][1])/4,v2=(cov[0][0]+cov[1][1]-2*cov[0][1])/4,cross=(cov[1][1]-cov[0][0])/4;
  const l11=Math.sqrt(v1),l21=cross/l11,l22=Math.sqrt(Math.max(0,v2-l21*l21)),rng=random(g.game_id+'|'+c.model+'|'+VERSION);
  function increment(minutes){const f=minutes/40,s=Math.sqrt(f),u=Math.max(1e-12,rng()),v=rng(),r=Math.sqrt(-2*Math.log(u)),z1=r*Math.cos(2*Math.PI*v),z2=r*Math.sin(2*Math.PI*v);return [Math.round(Math.max(0,ph*f+s*l11*z1)),Math.round(Math.max(0,pa*f+s*(l21*z1+l22*z2)))];}
  let w=0,p=0,l=0,hs=0,as=0;
  for(let i=0;i<SAMPLES;i++){
   let [fh,fa]=increment(rem/60);fh+=h;fa+=a;
   for(let ot=0;fh===fa&&ot<12;ot++){const [oh,oa]=increment(5);fh+=oh;fa+=oa;}
   if(fh===fa)return held('Unresolved simulated overtime; estimate withheld');
   const v=(c.market==='spread'?fh-fa+line:fh+fa-line)*c.direction;
   if(v>0)w++;else if(v<0)l++;else p++;hs+=fh;as+=fa;
  }
  return {status:'experimental',win:w/SAMPLES,push:p/SAMPLES,loss:l/SAMPLES,samples:SAMPLES,estimated_final_home:hs/SAMPLES,estimated_final_away:as/SAMPLES,remaining_regulation_seconds:rem,estimator:VERSION,reason:'Unvalidated score/time baseline; no possession, fouls or injury adjustment'};
 }
 function normalize(board,config,received){
  if(!Array.isArray(board?.events)||!board.events.length)throw Error('No score events received');
  const events=new Map(),conflicts=new Set(),out=[];
  for(const e of board.events){const gid=String(e.id||'');if(!gid)continue;if(events.has(gid)&&JSON.stringify(events.get(gid))!==JSON.stringify(e))conflicts.add(gid);events.set(gid,e);}
  for(const [gid,e] of events){
   const c=e.competitions?.[0],st=c?.status||e.status||{},typ=st.type||{},h=c?.competitors?.find(x=>x.homeAway==='home'),a=c?.competitors?.find(x=>x.homeAway==='away');
   const tip=c?.date||e.date,ts=stamp(tip);if(!h?.team||!a?.team||ts===null||day(ts)!==config.date)continue;
   const hi=String(h.team.id),ai=String(a.team.id);
   const g={game_id:gid,home:config.team_names[hi]||h.team.displayName,away:config.team_names[ai]||a.team.displayName,home_id:hi,away_id:ai,home_points:finite(h.score),away_points:finite(a.score),tip_utc:tip,neutral:c.neutralSite,state:typ.state,completed:typ.completed===true,status_name:typ.name,detail:typ.shortDetail||typ.description,period:st.period,clock_seconds:finite(st.clock),clock:st.displayClock,received_utc:received,source:'ESPN',source_day:config.date};
   if(hi===ai||conflicts.has(gid))g.hold_reason='Conflicting or duplicated game identity';out.push(g);
  }
  if(!out.length)throw Error('No usable games for this slate');return out;
 }
 function referenceProblem(ref,g){
  if(!ref)return 'No saved pre-tip model reference for this game';
  if(ref.home!==g.home||ref.away!==g.away)return 'Reference team identity does not match the score feed';
  if(ref.neutral!==g.neutral)return 'Reference venue does not match the score feed';
  const old=stamp(ref.tip_utc),tip=stamp(g.tip_utc);
  if(old===null||tip===null||day(old)!==day(tip))return 'Game moved or has no valid start time; reference needs review';
  if(ref.contracts.some(c=>stamp(c.quote_saved_utc)===null||stamp(c.forecast_saved_utc)===null||Math.max(stamp(c.quote_saved_utc),stamp(c.forecast_saved_utc))>=Math.min(old,tip)))return 'Reference was not saved before the confirmed game start';
  return null;
 }
 function corrected(prev,g){return !!prev&&(['home_points','away_points'].some(k=>g[k]!==null&&prev[k]!==null&&g[k]<prev[k])||g.period<prev.period||(g.period===prev.period&&g.clock_seconds!==null&&prev.clock_seconds!==null&&g.clock_seconds>prev.clock_seconds+3));}
 function createClient(env){
  let config=null,configChecked=0,previous=new Map(),histories=new Map();
  async function configLoad(){
   if(!config||env.now()-configChecked>=300000){const r=await env.fetch('ncaam-live-data.json',{cache:'no-store'});if(!r.ok)throw Error('Saved references unavailable');const fresh=await r.json();if(!fresh.date||!fresh.references||!fresh.team_names||!fresh.covariance)throw Error('Invalid reference data');if(config?.date!==fresh.date){previous.clear();histories.clear();}config=fresh;configChecked=env.now();}
   return config;
  }
  async function loadState(){
   const cfg=await configLoad(),key='ncaam-live-scores:'+cfg.date;
   async function scores(){
    let cached=null;try{cached=JSON.parse(env.storage?.getItem(key)||'null');}catch{}
    const received=stamp(cached?.received_utc),age=received===null?Infinity:env.now()-received;
    if(age>=0&&age<60000&&Array.isArray(cached.board?.events))return cached;
    try{
     const url='https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/scoreboard?dates='+cfg.date.replaceAll('-','')+'&groups=50&limit=400';
     const r=await env.fetch(url,{cache:'no-store'});if(!r.ok)throw Error('HTTP '+r.status);const board=await r.json();
     normalize(board,cfg,new Date(env.now()).toISOString());
     // Cache only compact public score fields; no forecasts, keys or visitor data.
     const compact={events:board.events.map(e=>({id:e.id,date:e.date,status:e.status,competitions:(e.competitions||[]).map(c=>({date:c.date,status:c.status,neutralSite:c.neutralSite,competitors:(c.competitors||[]).map(s=>({homeAway:s.homeAway,score:s.score,team:{id:s.team?.id,displayName:s.team?.displayName}}))}))}))};
     const saved={received_utc:new Date(env.now()).toISOString(),board:compact};try{env.storage?.setItem(key,JSON.stringify(saved));}catch{}return saved;
    }catch(error){if(cached&&received!==null&&age>=0&&Array.isArray(cached.board?.events))return {...cached,error:'Could not refresh scores; retaining the timestamped snapshot.'};throw error;}
   }
   const saved=env.locks?await env.locks.request(key,scores):await scores();
   const games=normalize(saved.board,cfg,saved.received_utc);
   for(const g of games){
    const ref=cfg.references[g.game_id],reason=referenceProblem(ref,g),prev=previous.get(g.game_id);
    if(reason)g.hold_reason=reason;
    else if(corrected(prev,g)||(prev?.hold_reason?.startsWith('Score or clock correction')&&stamp(g.received_utc)<=stamp(prev.received_utc)))g.hold_reason='Score or clock correction detected; waiting for confirmation';
    g.contracts=ref?.contracts||[];g.estimates={};
    for(const c of g.contracts)g.estimates[c.id]=evaluate(c,g,cfg.covariance[c.model],env.now());
    const past=histories.get(g.game_id)||[],sig=JSON.stringify([g.state,g.completed,g.period,g.clock_seconds,g.home_points,g.away_points,g.hold_reason]);
    if(!past.length||past.at(-1).signature!==sig)past.push({signature:sig,received_utc:g.received_utc,estimates:g.estimates});
    if(past.length>60)past.shift();histories.set(g.game_id,past);g.history=past;previous.set(g.game_id,g);
   }
   const active=games.some(g=>g.state==='in'),future=games.filter(g=>g.state==='pre');
   return {date:cfg.date,received_utc:saved.received_utc,games,poll_after_seconds:active?60:future.length?300:0,estimator:VERSION,experimental:true,source_mode:'browser-scoreboard',dispersion:cfg.dispersion,training:cfg.training,error:saved.error||null};
  }
  return {loadState};
 }
 const api={VERSION,finite,stamp,evaluate,normalize,referenceProblem,corrected,createClient};
 if(typeof module!=='undefined'&&module.exports)module.exports=api;
 else{root.NCAAMLive=api;let storage=null;try{storage=root.localStorage;}catch{}root.LiveScoresData=createClient({fetch:root.fetch.bind(root),now:()=>Date.now(),storage,locks:root.navigator?.locks});}
})(typeof window!=='undefined'?window:globalThis);

// NSE Signal Lab • Unfinished research bot V18 • replace Code.gs, save, run testV18. Existing v14Tick stays.
// Optional private review uses UPSTOX_ANALYTICS_TOKEN in Script properties. No token in chat or code.
// Owner /reversal on only after large Colab downloads stop. /reversal off restores owner legacy displays.
// Keep v14Tick and all Script properties. No new timer. Private candle reviews need the read-only token.
// Run testV18 once. Use /v18 to see the research status. /quiet on mutes scheduled tables for both chats. Keep an existing optional V15 CandleModel.gs if present.
// Owner-only /candles /candles SYMBOL /candlerank /candlehistory.
// /ml and /backtest stay independent. No trades are placed. Keep this project private.
// Keep the v14Tick name for backward compatibility. Use installV14 only for a missing timer.
// Poll every minute 09:05–15:49 IST weekdays and while a replay is active, otherwise every five minutes.
// Estimates in /runtime apply only after installation. The 65/75 min cutoffs do not guarantee quota.
// ML is observational. Original target hits and revised directional moves train separately.
// /mlrank reviews, /features reviews, /accuracy reviews, /mlhistory reviews use revised predictions.
// /compare uses same-scan subsets. /backtest always learns from scratch with no effect on live models.
// Open legacy signals keep their levels. Candle calibration starts with new scored entries. No orders are submitted.
// Weekday scans 09:30 to 15:30 IST every 30 minutes. Evening close report retained.
// NSE Signal Lab | Google Apps Script V8. Keep the project private.
// Set BOT_TOKEN in Project Settings > Script properties. Run setup ONCE.
// In your own bot chat, send the /pair line from the execution log.
// Run poll manually to check immediately, or wait for the adaptive timer.
// Only the owner can /allow one Telegram ID. That user sends /accept.
// Run stopTimer to disable. Stop previous bot instances first.
const DAY=86400000, STORE=()=>PropertiesService.getScriptProperties();
function setup(){
  const p=STORE(), me=telegram('getMe',{}), wh=telegram('getWebhookInfo',{});
  if(wh.url)throw Error('An existing webhook is active. Disconnect it before polling.');
  if(p.getProperty('bot') && p.getProperty('bot')!==String(me.id))throw Error('Use a separate Apps Script project for each bot.');
  p.setProperty('bot',String(me.id));
  const s=loadState();
  syncAlerts(s);
  changeTimer(cadence(Date.now(),!!s.job));
  if(s.job)STORE().setProperty('replayPending','1');
  console.log('NSE Signal Lab @'+me.username+' | open https://t.me/'+me.username);
  if(!s.owner){
    const pin=Utilities.getUuid().replace(/-/g,'').slice(0,20);
    p.setProperties({pin,until:String(Date.now()+1800000)});
    console.log('Send this privately to the bot within 30 minutes: /pair '+pin);
  }else console.log('Paired. Send /status.');
}
// Use a single timer. Changing cadence creates the successor before retiring the old one.
// A stopped timer cannot be restarted by an old execution returning from a slow scan.
const TIMER_KEY='v14Timer', USAGE_KEY='v14Runtime', REPLAY_LIMIT=65, PRELOAD_LIMIT=75;
function cadence(t,pending){
  const minute=Math.floor((t+19800000)%DAY/60000);
  return (pending||(weekday(t)&&minute>=545&&minute<950))?1:5;
}
function timerConfig(){
  return JSON.parse(STORE().getProperty(TIMER_KEY)||'{}');
}
function cleanTimers(keep){
  for(const tr of ScriptApp.getProjectTriggers()){
    if(['poll','backtestWorker','v14Tick'].includes(tr.getHandlerFunction())&&String(tr.getUniqueId())!==keep)
      ScriptApp.deleteTrigger(tr);
  }
}
function changeTimer(minutes,expected){
  const lock=LockService.getScriptLock();
  if(!lock.tryLock(3000))throw Error('Busy. Retry timer change.');
  try{
    const cfg=timerConfig();
    if(expected&&(cfg.id!==expected||cfg.minutes===minutes))return;
    const tr=ScriptApp.newTrigger('v14Tick').timeBased().everyMinutes(minutes).create();
    const id=String(tr.getUniqueId());
    try{STORE().setProperty(TIMER_KEY,JSON.stringify({id,minutes}));}
    catch(e){ScriptApp.deleteTrigger(tr);throw e;}
    cleanTimers(id);
  }finally{lock.releaseLock();}
}
function installV14(){
  const p=STORE();
  if(!p.getProperty('BOT_TOKEN')||!loadState().owner)throw Error('Use setup for a new, unpaired bot.');
  const pending=!!p.getProperty('replayPending')&&usedMinutes(Date.now())<REPLAY_LIMIT;
  changeTimer(cadence(Date.now(),pending));
  console.log('V18 timer installed. Send /runtime and /progress. Keep existing properties.');
}
function stopTimer(){
  const lock=LockService.getScriptLock();
  lock.waitLock(10000);
  try{STORE().deleteProperty(TIMER_KEY);cleanTimers('');}finally{lock.releaseLock();}
}
// Conservative estimate includes the partial hour at the start of the rolling day.
// Only completed v14Tick handlers are timed, excluding platform and accounting overhead.
function runtimeBins(t){
  const hour=Math.floor(t/3600000);
  return JSON.parse(STORE().getProperty(USAGE_KEY)||'[]').filter(r=>r[0]>=hour-24);
}
function usedMinutes(t){
  return runtimeBins(t).reduce((n,r)=>n+r[1],0)/60000;
}
function meter(start,pollMs,prepMs,jobMs){
  const lock=LockService.getScriptLock();
  if(!lock.tryLock(800))return;
  try{
    const end=Date.now(),hour=Math.floor(end/3600000),bins=runtimeBins(end);
    let row=bins.find(r=>r[0]===hour);
    if(!row){row=[hour,0,0,0,0,0];bins.push(row);}
    row[1]+=end-start;row[2]++;row[3]+=pollMs;row[4]+=prepMs;row[5]+=jobMs;
    STORE().setProperty(USAGE_KEY,JSON.stringify(bins));
  }finally{lock.releaseLock();}
}
function runtimeText(t){
  const cfg=timerConfig();
  if(!cfg.id)return 'No V14 timer registered. Run installV14 once from Apps Script.';
  const bins=runtimeBins(t),sum=i=>bins.reduce((n,r)=>n+r[i],0),mins=i=>(sum(i)/60000).toFixed(2);
  return ['V18 · timer every '+cfg.minutes+' min · '+sum(2)+' completed runs',
    'Approx. last 24 h: '+mins(1)+' min (includes partial start hour)',
    'Poll + scans '+mins(3)+' · preload + monitoring '+mins(4)+' · replay '+mins(5)+' min',
    'Replay pauses at 65 min and preload at 75 min. Scans stay enabled.',
    'Bot estimate only. Excludes platform overhead, other scripts and interrupted runs. Not Google quota remaining.'].join('\n');
}
function v14Tick(e){
  const start=Date.now(),cfg=timerConfig();
  if(!cfg.id||!e)return;
  // Some environments supply the identifier as a rounded number.
  if(String(e.triggerUid)!==cfg.id&&Number(e.triggerUid)!==Number(cfg.id))return;
  let pollMs=0,prepMs=0,jobMs=0;
  const used=usedMinutes(start);
  try{
    // Give current live work priority. Work on history only on short ticks.
    try{poll();}finally{pollMs=Date.now()-start;}
    if(pollMs<20000){
      const a=Date.now();
      try{monitorAlerts(a,used<PRELOAD_LIMIT);
        if(used<PRELOAD_LIMIT&&Date.now()-start<20000&&STORE().getProperty('alertUsers')!=='[]')prepare16(Date.now());
      }
      catch(err){console.warn('Background preparation unavailable');}
      finally{prepMs=Date.now()-a;}
    }
    const now=Date.now(),left=1800000-now%1800000;
    const nearScan=slot(now+left)===ist(now+left)&&left<120000;
    if(!nearScan&&now-start<20000&&used<REPLAY_LIMIT&&STORE().getProperty('replayPending')){
      try{backtestWorker();}finally{jobMs=Date.now()-now;}
    }
  }finally{
    try{
      const pending=used+(Date.now()-start)/60000<REPLAY_LIMIT&&!!STORE().getProperty('replayPending');
      const minutes=cadence(Date.now(),pending);
      if(minutes!==cfg.minutes)changeTimer(minutes,cfg.id);
    }finally{meter(start,pollMs,prepMs,jobMs);}
  }
}
function telegram(method,data){
  const token=(STORE().getProperty('BOT_TOKEN')||'').trim();
  if(!/^\d+:[\w-]+$/.test(token))throw Error('Set BOT_TOKEN in Script properties.');
  let res;
  try{
    res=JSON.parse(UrlFetchApp.fetch('https://api.telegram.org/bot'+token+'/'+method,
      {method:'post',contentType:'application/json',payload:JSON.stringify(data),timeoutSeconds:8,muteHttpExceptions:true,followRedirects:false}).getContentText());
  }catch(e){throw Error('Telegram unavailable. Check connectivity.');}
  if(!res.ok)throw Error('Telegram error '+res.error_code);
  return res.result;
}
// Split state into small chunks. Switch generations after writing all pieces.
function loadState(){
  const p=STORE(), id=p.getProperty('current');
  if(!id)return {offset:0,alerts:true,items:[],history:[],queue:[],watch:[]};
  const all=p.getProperties(), n=+all[id];
  const raw=Array.from({length:n},(_,i)=>all[id+'_'+i]).join('');
  return JSON.parse(Utilities.ungzip(Utilities.newBlob(Utilities.base64Decode(raw),'application/x-gzip')).getDataAsString());
}
function saveState(s){
  const p=STORE(), old=p.getProperty('current'),id=old==='A'?'B':'A';
  const raw=Utilities.base64Encode(Utilities.gzip(Utilities.newBlob(JSON.stringify(s),'text/plain')).getBytes());
  const chunks=raw.match(/.{1,7500}/g), block={[id]:String(chunks.length)};
  chunks.forEach((v,i)=>block[id+'_'+i]=v);
  p.setProperties(block);p.setProperty('current',id);
  syncAlerts(s);
  if(s.job)p.setProperty('replayPending','1');
  else if(p.getProperty('replayPending'))p.deleteProperty('replayPending');
  if(old){const n=+p.getProperty(old);for(let i=0;i<n;i++)p.deleteProperty(old+'_'+i);p.deleteProperty(old);}
}
function ist(t){return new Date(t+19800000).toISOString().slice(0,16).replace('T',' ');}
function slot(t){
  const d=new Date(t+19800000),m=d.getUTCHours()*60+d.getUTCMinutes();
  if([0,6].includes(d.getUTCDay()))return '';
  if(m>=1080)return ist(t).slice(0,10)+' close';
  if(m<570||m>=945)return '';
  return ist(t-t%1800000);
}
// Use a compact recipient list outside the scan lock.
function syncAlerts(s){
  const p=STORE(), v=JSON.stringify(s.alerts&&s.owner?[s.owner,s.guest].filter(Boolean):[]);
  if(p.getProperty('v16quiet')!==(s.quiet?'1':'0'))p.setProperty('v16quiet',s.quiet?'1':'0');
  if(p.getProperty('alertUsers')!==v)p.setProperty('alertUsers',v);
}
function monitorAlerts(now,preload=true){
  const p=STORE(),users=JSON.parse(p.getProperty('alertUsers')||'[]');
  if(!users.length)return;
  const base=now-now%1800000,age=now-base,key=slot(base);
  if(p.getProperty('v16quiet')!=='1'&&key===ist(base)&&age>=60000&&age<900000&&p.getProperty('armed')===key){
    for(const uid of users){
      if(p.getProperty('sent'+uid)===key||p.getProperty('warned'+uid)===key)continue;
      try{
        telegram('sendMessage',{chat_id:uid,text:'⚠ '+key+' IST scan delayed or unavailable. No confirmed new table yet. Check /delivery.',protect_content:true});
        p.setProperty('warned'+uid,key);
      }catch(e){console.warn('Delay notification failed');}
    }
  }
  const due=base+1800000,left=due-now;
  if(!preload||slot(due)!==ist(due)||left>900000||left<90000)return;
  const step=left>300000?'data':'indicators',id=ist(due)+step;
  p.setProperty('armed',ist(due));
  if(p.getProperty('prepared')===id)return;
  const guard=LockService.getUserLock();
  if(!guard.tryLock(100))return;
  try{
    if(p.getProperty('prepared')===id)return;
    timed('Preload '+id,()=>{
      expectedClose(due,true);
      const fo=futures(due,false);
      if(!readFactors(due)){if(step==='data')warmHistory(due);else prepareFactors(due);}
      if(fo.names.length&&(step==='data'||readFactors(due)))p.setProperty('prepared',id);
    });
  }finally{guard.releaseLock();}
}
function enqueue(s,to,text){
  if(!to)return;
  const lines=text.split('\n');
  let buf='';
  for(const line of lines){
    if(buf.length+line.length>3350){if(buf)s.queue.push([to,buf,Date.now()]);buf='';}
    buf+=line+'\n';
  }
  if(buf.trim())s.queue.push([to,buf,Date.now()]);
}
const nextSend={};
function flush(s,until){
  const next=nextSend,retry=[];
  for(const item of s.queue){
    const [uid,body,when,mode,kind,due,untilQuote]=item;
    if(item[7]==='Private18'&&(uid!==s.owner||(untilQuote&&(!s.reversalOn||s.quiet||!s.alerts||Date.now()>=untilQuote))))continue;
    if(s.quiet&&(kind==='Scheduled'||item[7]==='Scheduled'))continue;
    const note=status=>{
      if(!kind)return;
      if(!s.receipt)s.receipt={};
      s.receipt[uid]=kind+' · '+ist(Date.now())+' IST · '+status;
    };
    if(due&&Date.now()>=due+1800000){note('superseded');continue;}
    if(Date.now()-when>3600000){note('expired');continue;}
    if(uid!==s.owner&&uid!==s.guest)continue;
    if(Date.now()>until){retry.push(item);continue;}
    if(next[uid]>Date.now())Utilities.sleep(next[uid]-Date.now());
    try{
      const late=due&&Date.now()-due>=60000?'⚠ Delayed '+ist(due).slice(11)+' IST scan · check current prices.\n':'';
      const expired=untilQuote&&Date.now()>=untilQuote;
      if(expired&&body.startsWith('<b>Updated views'))continue;
      const message=item[7]==='Private18'&&!untilQuote&&Date.now()-when>10000?
        'Delayed private snapshot • check /updates for current status.\n'+body:
        body.startsWith('<b>Updated views')&&Date.now()-when>=1000?
        body.replace(/&lt;2m/g,'CHECK'):body;
      telegram('sendMessage',{chat_id:uid,text:expired?'⚠ Quotes expired before delivery. No fresh entries sent. Use /scan.':late+message,parse_mode:mode,protect_content:true});
      note(expired?'expired · warning sent':'accepted by Telegram');
      console.log('Telegram accepted '+(kind||'reply'));
      if(due){
        console.log('Telegram accepted '+ist(due)+' after '+Math.round((Date.now()-due)/1000)+' s');
        try{STORE().setProperty('sent'+uid,ist(due));}catch(e){console.warn('Receipt storage unavailable');}
      }
    }
    catch(e){
      const code=(String(e.message).match(/Telegram error (\d+)/)||[])[1];
      console.warn('Telegram send failed: '+(code||'connection'));
      const again=!['400','403'].includes(code);
      if(again)retry.push(item);
      note((code?'Telegram error '+code:'connection error')+(again?' · retry queued':''));
    }
    next[uid]=Date.now()+1100;
  }
  s.queue=retry;
}
function show(x){
  const pct=x.dir*(x.last/x.ref-1)*100;
  return x.name+' '+x.sym+' | ₹'+x.ref+' → ₹'+x.last+' ('+pct.toFixed(2)+'%) | SL '+x.stop+' TG '+x.target+' | mark '+ist(x.mark)+' | projected end '+ist(expiry(x));
}
function broadcast(s,msg){
  if(s.alerts){enqueue(s,s.owner,msg);enqueue(s,s.guest,msg);}
}
function retire(s,t){
  const out=s.items.filter(x=>x.end&&t>=x.end);
  s.items=s.items.filter(x=>!x.end||t<x.end);
  s.board=(s.board||[]).filter(x=>!x.end||t<x.end);
  if(out.length){
    for(const x of out){finishRevision(s,x,'Expired');recordResult(s,x,'Expired');}
    const lines=out.map(x=>'Expired '+show(x));
    s.history=lines.concat(s.history).slice(0,60);
    broadcast(s,'⌛ '+out.length+' expired after five trading sessions. See /history.');
  }
}
// Online, bounded logistic regression. Original target hits, revised directional
// moves and daily replays never share training data or coefficients.
const ML_FIELDS=['BUY vs SELL','absolute move','range','close location','relative strength','recent trend','volume','RVOL','RVOL missing','time','F&O','stop distance'];
function mlModel(){
  return {n:0,yes:0,w:Array(ML_FIELDS.length+1).fill(0),loss:0,baseLoss:0,correct:0,
    baseCorrect:0,skip:0,recent:[],groups:[[0,0,0],[0,0,0]]};
}
function mlVector(x,levels=x){
  const d=x.dir,p=x.ref,trend=x.trend||{},r=x.range,loc=d>0?(p-x.lo)/r:(x.hi-p)/r;
  const min=((x.mark+19800000)%DAY)/60000;
  const v=[1,d,(Math.abs(x.move)-2)/2,100*r/p/3-1,(loc-.875)*8,
    d*(trend.pct-50)/25-1.5,d*trend.recent/5,Math.log10(x.vol/500000),
    x.rv>0?Math.log2(x.rv):0,x.rv>0?0:1,(min-742.5)/187.5,x.market==='F'?1:0,
    100*Math.abs(levels.ref-levels.stop)/levels.ref-2];
  return v.map(a=>Number.isFinite(a)?Math.round(Math.max(-2,Math.min(2,a))*1000)/1000:0);
}
function predict(m,v){
  const z=m.w.reduce((s,w,i)=>s+w*v[i],0);
  return 1/(1+Math.exp(-Math.max(-12,Math.min(12,z))));
}
function snapshot(m,x,levels=x){
  const v=mlVector(x,levels);
  return {v,p:predict(m,v),base:(m.yes+1)/(m.n+2),n:m.n,at:x.mark};
}
// Evaluate predictions as they were made. Update current weights only on resolution.
function resolveML(m,x,label,price,tag,skip=false){
  const a=x.forecast;
  if(!a||!m)return;
  delete x.forecast;
  if(skip||!Number.isFinite(price)||price<=0){m.skip++;return;}
  const y=label?1:0,ret=100*x.dir*(price/x.ref-1);
  m.loss+=(a.p-y)**2;m.baseLoss+=(a.base-y)**2;
  m.correct+=Number((a.p>=.5)===!!y);m.baseCorrect+=Number((a.base>=.5)===!!y);
  if(a.group)for(let i=0;i<2;i++)if(a.group&(1<<i)){
    const g=m.groups[i];g[0]++;g[1]+=y;g[2]+=ret;
  }
  const rate=.08/Math.sqrt(1+m.n/250),err=y-predict(m,a.v);
  m.w=m.w.map((w,i)=>Math.max(-4,Math.min(4,w+rate*(err*a.v[i]-(i ? 0.012*w : 0)))));
  m.n++;m.yes+=y;
  m.recent.push([x.sym,a.at,Math.round(a.p*1000),tag,y,Math.round(ret*1000)]);
  if(m.recent.length>50)m.recent.shift();
}
// Compare equal sized subsets within each side and entry batch, without reordering alerts.
function markSubsets(rows){
  for(const dir of [1,-1]){
    const side=rows.filter(x=>x.dir===dir&&x.forecast&&x.forecast.n>0);
    const k=Math.floor(side.length/2);
    if(!k)continue;
    side.slice(0,k).forEach(x=>x.forecast.group=1);
    side.sort((a,b)=>b.forecast.p-a.forecast.p).slice(0,k).forEach(x=>x.forecast.group=(x.forecast.group||0)|2);
  }
}
function mlRate(k,n){return n?(100*k/n).toFixed(1)+'%':'—';}
function mlSummary(m){
  if(!m.n)return 'No resolved labels yet · excluded '+m.skip;
  return [m.n+' learned · positive '+mlRate(m.yes,m.n)+' · excluded '+m.skip,
    'Brier error ML '+(m.loss/m.n).toFixed(4)+' / prior rate '+(m.baseLoss/m.n).toFixed(4),
    'Accuracy at 0.5 ML '+mlRate(m.correct,m.n)+' / prior '+mlRate(m.baseCorrect,m.n)].join('\n');
}
function groupReport(m){
  return m.groups.map(([n,k,r],i)=>(i?'ML':'V13')+' top half: '+n+' closed · TG '+mlRate(k,n)+' · mean gross '+(n?(r/n).toFixed(3)+'%':'—')).join('\n');
}
function mlScore(a){
  return !a||!a.n?'learning':(100*a.p).toFixed(1)+'/100 (n='+a.n+')';
}
function mlText(s,cmd,arg){
  const live=s.ml||mlModel(),rev=s.mlRev||mlModel(),review=arg==='reviews',m=review?rev:live;
  const scope=review?'Revised · favourable move':'Original · target hit';
  if(cmd==='/mlrank'){
    const list=s.items.map(x=>({sym:x.sym,a:review?x.paper:x})).filter(x=>x.a&&x.a.forecast);
    list.sort((x,y)=>y.a.forecast.p-x.a.forecast.p);
    if(!list.length)return scope+'\nNo open V14 predictions yet.';
    return [scope+' · top 15 open snapshots',...list.slice(0,15).map(({sym,a})=>sym+' '+(a.dir===1?'B':'S')+' '+mlScore(a.forecast)+' '+ist(a.forecast.at).slice(5)),
    'IST at prediction. Experimental scores from different times, not live prices.'].join('\n');
  }
  if(cmd==='/mlhistory')return [scope+' · latest outcomes',...m.recent.slice(-12).reverse().map(([sym,t,p,tag,y,r])=>
    ist(t).slice(5)+' '+sym+' '+(p/10).toFixed(1)+' '+tag+' '+(r/1000).toFixed(2)+'%'),
    'Snapshot IST · score /100 · exit · gross move'].join('\n');
  if(cmd==='/features')return [scope+' · model weights, '+m.n+' labels',
    ...ML_FIELDS.map((name,i)=>[name,m.w[i+1]]).sort((a,b)=>Math.abs(b[1])-Math.abs(a[1])).map(([name,w])=>name+' '+w.toFixed(4)),
    'Scaled inputs. Signs reflect score direction, not causation.'].join('\n');
  if(cmd==='/compare')return ['Live paper comparison · original picks',groupReport(live),
    'Per scan and side, equal subsets at entry after learning starts. Settled picks only. Counts may differ while open. No fees or slippage.'].join('\n');
  if(cmd==='/accuracy')return [scope,mlSummary(m),'Lower Brier is better. Prior uses only earlier resolved labels. Add reviews for revised scores.'].join('\n');
  return ['V17 · V15 baseline · observation only · online logistic regression','Original · target before stop or expiry',mlSummary(live),
    'Revised · positive directional change until review or exit',mlSummary(rev),
    'Updates on eligible outcomes. Lower Brier is better. No orders or alert changes.',
    '/mlrank /accuracy /mlhistory /features (optional: reviews) · /compare'].join('\n');
}

// Private historical candle model. The optional CandleModel.gs file contains only
// a static tree bundle and validation metadata. Never fetch or evaluate code from chat.
const CANDLE_FIELDS=['side','change','body','range','upper','lower','position','logvol','rvol','minute','risk','recent'];
let candleCache;
function treeMargin(model,v){
  let z=0;
  for(let tree of model.trees){
    let depth=0;
    while(Array.isArray(tree)){
      if(++depth>5||tree.length!==4||!Number.isInteger(tree[0])||!Number.isFinite(tree[1])||
         tree[0]<0||tree[0]>=v.length)throw Error('Invalid split');
      tree=tree[Math.fround(v[tree[0]])<Math.fround(tree[1])?2:3];
    }
    if(!Number.isFinite(tree))throw Error('Invalid leaf');
    z+=tree;
  }
  return z;
}
function candleSigmoid(z){return 1/(1+Math.exp(-Math.max(-30,Math.min(30,z))));}
function candleModel(){
  if(candleCache!==undefined)return candleCache;
  if(typeof candlePackV15!=='function')return candleCache=null;
  try{
    const m=candlePackV15();
    if(m.version!==15||m.source!=='CSV'||!/^([0-9a-f]{12})$/.test(m.id)||
       !Array.isArray(m.trees)||m.trees.length!==40||m.fields.join()!==CANDLE_FIELDS.join()||
       ![m.cost,m.error,m.prior,m.researchError,m.n,m.valid,m.test,m.symbols].every(Number.isFinite)||
       m.n<80||m.valid<15||m.test<15||m.cost<0||!Number.isFinite(m.probe[1])||
       m.probe[0].length!==12||!m.probe[0].every(Number.isFinite)||
       Math.abs(candleSigmoid(treeMargin(m,m.probe[0]))-m.probe[1])>1e-5)throw Error('Model validation failed');
    return candleCache=m;
  }catch(e){return candleCache={invalid:true};}
}
function candleInputs(x){
  const p=x.ref,o=x.dayOpen,r=x.hi-x.lo;
  if(!x.trend||!(o>0&&r>0&&x.rv>0&&x.vol>0))return null;
  const minute=Math.floor(((x.mark+19800000)%DAY)/60000);
  // Training signals use completed bars at the half hour. Allow quote latency within 2 minutes.
  const slotMin=Math.round(minute/30)*30;
  if(slotMin<570||slotMin>900||Math.abs(slotMin-minute)>2)return null;
  const v=[x.dir,Math.abs(x.move),100*(p-o)/p,100*r/p,100*(x.hi-Math.max(o,p))/p,
    100*(Math.min(o,p)-x.lo)/p,(x.dir>0?p-x.lo:x.hi-p)/r,Math.log10(x.vol),x.rv,slotMin,
    100*Math.max(.01,Math.min(.03,r/p/2)),x.trend.recent];
  return v.every(Number.isFinite)?v:null;
}
function candleEstimate(s,x){
  const m=candleModel();if(!m||m.invalid||dateIST(x.mark)<=m.end)return;
  const v=candleInputs(x);if(!v)return;
  const a=s.candleStats&&s.candleStats.id===m.id?s.candleStats:null;
  const z=treeMargin(m,v),p=candleSigmoid(z);
  // Frozen tree benchmark plus a separately updated intercept and slope.
  x.c15={id:m.id,p,q:candleSigmoid(z+(a?a.bias+a.slope*z:0)),base:x.forecast.p,
    at:x.mark,cost:m.cost,n:a?a.n:0};
}
function learnCandle(s,x,status,price,skip){
  const a=x.c15;if(!a)return;
  delete x.c15;
  const m=candleModel();if(!m||m.invalid||m.id!==a.id)return;
  if(!s.candleStats||s.candleStats.id!==m.id)s.candleStats={
    id:m.id,n:0,skip:0,y:0,bias:0,slope:0,fixed:0,adapt:0,old:0,net:0,last:[]};
  const g=s.candleStats;
  if(skip||!Number.isFinite(price)||price<=0){g.skip++;return;}
  const y=Number(status==='Target'),z=Math.log(a.p/(1-a.p)),net=x.dir*(price/x.ref-1)*100-a.cost/100;
  g.fixed+=(a.p-y)**2;g.adapt+=(a.q-y)**2;g.old+=(a.base-y)**2;
  const error=y-candleSigmoid(z+g.bias+g.slope*z);
  const lr=.04/Math.sqrt(1+g.n/100);
  g.bias=Math.max(-1,Math.min(1,g.bias+lr*error));
  g.slope=Math.max(-.75,Math.min(.75,g.slope+lr*(error*z-.01*g.slope)));
  g.n++;g.y+=y;g.net+=net;
  g.last.unshift([x.sym,ist(a.at),a.q,status,net]);
  g.last=g.last.slice(0,15);
}
function candleMessage(s,cmd,arg){
  const m=candleModel();
  if(!m)return 'V15 ready. No candle pack installed. Train on real 5-minute CSVs in the notebook, paste CandleModel.txt into CandleModel.gs and run testV15. Existing learning continues.';
  if(m.invalid)return 'Candle pack rejected. Use a real CSV export from the V15 notebook, then run testV15. Ordinary scans continue.';
  const a=s.candleStats&&s.candleStats.id===m.id?s.candleStats:null;
  const fmt=p=>p.toFixed(4),score=p=>(p*100).toFixed(1);
  const picks=s.items.filter(x=>x.c15&&x.c15.id===m.id).sort((x,y)=>y.c15.q-x.c15.q);
  if(cmd==='/candlerank'||cmd==='/candles'&&arg){
    const rows=arg?picks.filter(x=>x.sym===arg.toUpperCase()):picks.slice(0,20);
    return ['V15 · private observations · entry time IST',
      ...rows.map(x=>x.sym+' '+(x.dir===1?'BUY':'SELL')+' '+score(x.c15.q)+'/100 · '+ist(x.c15.at)),
      rows.length?'Experimental frozen-at-entry scores. No order or change to alerts.':'No matching open scores. Requires a new half-hour signal after the data window, with RVOL.'].join('\n');
  }
  if(cmd==='/candlehistory')return !a||!a.last.length?'No scored outcomes yet.':
    ['Entry IST · score · outcome · net estimate',...a.last.map(([sym,t,p,why,r])=>sym+' '+t+' '+score(p)+' '+why+' '+r.toFixed(2)+'%')].join('\n');
  const lines=['V15 · private candle model '+m.id,'CSV window '+m.start+' to '+m.end+' · '+m.symbols+' training symbols',
    'Train / validation / test rows: '+m.n+' / '+m.valid+' / '+m.test,
    'Holdout Brier (lower better): live inputs '+fmt(m.error)+' · prior '+fmt(m.prior),
    'Offline '+m.research+' '+fmt(m.researchError),
    m.error>=m.prior?'Live-input model did not beat prior on holdout.':'Holdout improvement over prior. Live performance unproven.',
    'Open snapshots '+picks.length+' · scored '+(a?a.n:0)+' · skipped '+(a?a.skip:0)];
  if(a&&a.n)lines.push('Same live labels Brier: tree '+fmt(a.fixed/a.n)+' · adaptive '+fmt(a.adapt/a.n)+' · V14 '+fmt(a.old/a.n),
    'Hit rate '+mlRate(a.y,a.n)+' · mean move '+(a.net/a.n).toFixed(3)+'% after '+m.cost+' bps assumed cost.');
  return lines.concat(['Observation only. /candlerank /candles SYMBOL /candlehistory']).join('\n');
}
function testV15(){
  testV14();
  const m=candleModel();
  if(m&&m.invalid)throw Error('Invalid pack, a demo pack or a failed prediction check. Replace CandleModel.gs.');
  console.log(m?'V15 model check passed: '+m.id:'V15 base check passed. No candle model loaded yet.');
}

function command(s,m,t){
  if(!m||m.chat.type!=='private'||!m.from||m.chat.id!==m.from.id||m.from.is_bot||!m.text||!m.text.startsWith('/'))return;
  const uid=String(m.from.id), [word,arg]=m.text.trim().split(/\s+/),cmd=word.toLowerCase().split('@')[0];
  const p=STORE();
  if(!s.owner && cmd==='/pair' && arg && arg===p.getProperty('pin') && t<=+p.getProperty('until')){
    s.owner=uid;p.deleteProperty('pin');p.deleteProperty('until');
    enqueue(s,uid,'NSE Signal Lab · Unfinished research. Paired as owner. Use /status or /help.');return;
  }
  const owner=uid===s.owner;
  if(!owner&&uid!==s.guest){
    if(cmd==='/accept'&&s.owner&&uid===s.pending&&!s.guest){
      s.guest=uid;delete s.pending;enqueue(s,uid,'Accepted. Use /active or /status.');enqueue(s,s.owner,'Guest accepted.');
    }else if(cmd==='/id'||cmd==='/start'){
      try{telegram('sendMessage',{chat_id:uid,text:'Private bot. Your ID is '+uid+'. Only an invited user can /accept.'});}catch(e){}
    }
    return;
  }
  const send=text=>enqueue(s,uid,text);
  const stats=text=>s.queue.push([uid,'<pre>'+esc(text)+'</pre>',t,'HTML']);
  if(owner&&cmd==='/reversal'){
    if(arg==='on'){
      if(!secret18())return send('Add UPSTOX_ANALYTICS_TOKEN in private Script properties first. Do not send credentials here.');
      s.reversalOn=true;
    }else if(arg==='off'){
      for(const a of s.open18||[])if(s.book18)s.book18[direction18(a.d)].miss++;
      s.reversalOn=false;s.stops18=[];s.r18=null;s.revTicket=null;s.open18=[];
    }
    return send(status18(s));
  }
  if(owner&&cmd==='/v18')return send(status18(s));
  if(owner&&cmd==='/revstats')return private18(s,stats18(s));
  if(owner&&cmd==='/view')return private18(s,detail18(s,arg,t));
  if(owner&&s.reversalOn&&cmd==='/updates')return private18(s,viewPage18(s,arg,t));
  if(['/v17','/scores17','/learn17','/test17','/risk17'].includes(cmd))return send(show17(s,cmd,arg,t));
  if(owner&&cmd==='/quiet'){
    if(arg==='on'||arg==='off')s.quiet=arg==='on';
    return send('Scheduled tables and reviews for both chats '+(s.quiet?'muted':'unmuted')+'. Scans follow /alerts. Manual commands, errors and expiry notices remain. /quiet on or /quiet off');
  }
  if(['/v16','/edge','/walkforward','/paper','/costs','/stops','/rvol'].includes(cmd))return send(show16(s,cmd,arg));
  if(owner&&cmd==='/allow'){
    if(s.guest||s.pending)return send('Use /removeguest first.');
    if(!/^[1-9]\d{0,15}$/.test(arg||'')||arg===uid)return send('Use /allow followed by the guest’s own numeric ID.');
    s.pending=arg;return send('Reserved for '+arg+'. Ask them to send /accept.');
  }
  if((owner&&cmd==='/removeguest')||(!owner&&cmd==='/leave')){
    s.queue=s.queue.filter(a=>a[0]!==s.guest);
    if(s.receipt)delete s.receipt[s.guest];delete s.pending;delete s.guest;enqueue(s,s.owner,'Guest removed.');return;
  }
  if(owner&&['/candles','/candlerank','/candlehistory'].includes(cmd))return send(candleMessage(s,cmd,arg));
  if(owner&&cmd==='/runtime')return send(runtimeText(t));
  if(['/ml','/learning','/features','/mlhistory','/mlrank','/accuracy','/compare'].includes(cmd))return send(mlText(s,cmd,arg));
  if(cmd==='/filters')return send(s.filters||'Waiting for a completed scan.');
  if(cmd==='/progress')return send('v18 · '+describeScan(s,t)+'\nLast completed scan: '+(s.last||'none')+' IST.'+(owner?' /delivery for Telegram receipts.':''));
  if(cmd==='/status')return send('NSE Signal Lab · Research only\n'+(owner?'ADMIN':'GUEST')+' | 30 min · 09:30–15:30 IST | alerts '+(s.alerts?'on':'off')+(s.quiet?' | scheduled tables muted':'')+' | '+s.items.length+' active | last scan '+(s.last||'none')+' IST'+(owner?' | guest '+(s.guest?'accepted '+s.guest:s.pending?'pending '+s.pending:'none'):''));
  if(cmd==='/id')return send(uid);
  if(cmd==='/updates'||(owner&&cmd==='/legacyupdates')){
    const page=reviewPage(s,arg);
    if(!page)return send('No current tracked-stock reviews. Wait for the next intraday scan.');
    s.queue.push([uid,page.text,t,'HTML',null,0,page.until]);
    return;
  }
  if(cmd==='/tracked')return sendTracked(s,uid,arg);
  if(cmd==='/active'||cmd==='/top')return sendBoards(s,uid);
  if(cmd==='/levels'){
    const dirs=arg==='buy'?[1]:arg==='sell'?[-1]:[1,-1];
    for(const d of dirs)s.queue.push([uid,levels(s,d),t,'HTML']);
    return;
  }
  if(cmd==='/strength')return sendStrength(s,uid);
  if(cmd==='/volume'){
    for(const body of boards(s,true))s.queue.push([uid,body,t,'HTML',null,0,quoteExpiry(s)]);
    return;
  }
  if(cmd==='/stock'){
    const x=s.items.find(a=>a.sym===String(arg||'').toUpperCase());
    if(owner&&s.reversalOn&&s.r18&&s.r18.views.some(v=>v.sym===String(arg||'').toUpperCase()))
      return private18(s,(x?show(x)+volInfo(x)+'\n':'')+detail18(s,arg,t));
    return send(x?show(x)+volInfo(x)+reviewText(x)+(x.forecast?'\nExperimental ML at entry: '+mlScore(x.forecast):'')+(x.paper&&x.paper.forecast?'\nReview ML at snapshot: '+mlScore(x.paper.forecast):''):'No tracked signal. Example: /stock TECHM');
  }
  if(cmd==='/previous')return stats(s.previousReplay||'No saved pre-v13 replay.');
  if(cmd==='/priorstats')return stats(reportStats('Archived at migration · old reference method',s.legacySignals||[]));
  if(cmd==='/revised')return stats(revisionReport(s));
  if(cmd==='/live')return stats(reportStats('15d sampled signals · includes earlier targets · since '+s.since,s.live));
  if(cmd==='/results'||cmd==='/backtest'){
    if(s.job&&usedMinutes(t)>=REPLAY_LIMIT)return send('Replay paused to reserve runtime for scans. It will resume automatically.');
    if(s.job)return send('Replay running. '+s.job.count+' sessions processed. Check /results later.');
    if(cmd==='/results'||!owner)return stats(s.result||'Owner can run /backtest.');
    beginReplay(s,t);return send('Replaying 15 completed NSE trading sessions with next-open entries and adaptive targets (minimum 2%). Results will follow.');
  }
  if(cmd==='/history')return send(s.history.slice(0,30).join('\n')||'No retired ideas.');
  if(cmd==='/rules')return send('All EQ screened first. Up to 20 new names per side after live checks. /filters shows the first reason per excluded name. Strong BUY ≥70th percentile. Weak F&O SELL ≤30th percentile. See /strength. Volume is informational. EQ ₹50+, estimated turnover ₹5 cr+, 0.75–4% vs prior close, same-direction candle and strongest quarter of range. Underlying prices only. Stop 1–3% based on half-range, entry at refreshed LTP, target distance = larger of 2% of entry or 1.25× stop distance, rounded up to the next paise. BUY above entry, SELL below. Existing signals retain original levels. New daily extremes and sampled prices count. Ambiguous touches count as stop first. Repeat touches may be missed. /revised scores one review per stock until the next review or original exit. Expiry at the fifth NSE close. Intraday counts today. 15:30 and later are watch only. New spot quotes must be within 2 min. Overnight: require remaining reward ≥1× risk to prior levels before resetting SL and target. /tracked keeps original levels. /updates reassesses tracked names without a second entry or a new expiry. Dates are estimates until confirmed.');
  if(owner&&cmd==='/alerts'&&['on','off'].includes(arg)){s.alerts=arg==='on';return send('Alerts '+arg);}
  if(owner&&cmd==='/delivery'){
    const r=s.receipt||{};
    return send('Latest shared tables · Telegram acceptance only, no read receipt.\nOwner · '+(r[s.owner]||'no attempts yet')+'\nGuest · '+(s.guest?(r[s.guest]||'no attempts yet'):s.pending?'waiting for /accept':'not paired')+(s.share?'\nShare queued':''));
  }
  if(owner&&cmd==='/share'){
    if(!s.guest)return send(s.pending?'Invite pending. Friend must send /accept.':'No guest. Use /allow ID.');
    s.share=true;return send('Share queued.');
  }
  if(owner&&cmd==='/scan'){
    if(s.scanLease&&s.scanLease.until>t&&!s.scanLease.maintenance){
      s.scanLease.notify=true;
      return send(describeScan(s,t)+' Already running. Check /progress.');
    }
    s.manual=true;s.shareScan=true;return send('v18 · Scan requested. Use /progress to check its stage.');
  }
  if(owner&&['/watchlist','/add','/remove','/highlow'].includes(cmd)){
    const syms=m.text.toUpperCase().trim().split(/\s+/).slice(1).filter(x=>/^[A-Z0-9&.-]{1,25}$/.test(x));
    if(cmd==='/add')s.watch=Array.from(new Set(s.watch.concat(syms))).slice(0,30);
    if(cmd==='/remove')s.watch=s.watch.filter(x=>!syms.includes(x));
    if(cmd==='/highlow')return send((syms.length?syms:s.watch).slice(0,30).map(x=>x+' '+((s.ranges||{})[x]||'No saved range. Add to watchlist before next scan.')).join('\n')||'Add a symbol first.');
    return send('Watchlist: '+(s.watch.join(', ')||'empty'));
  }
  send('NSE Signal Lab · Unfinished research\n/v17 /scores17 /learn17 /test17 /risk17 /v16 /edge /paper /walkforward /stops /rvol /costs /ml /learning /accuracy /features /mlhistory /mlrank /compare /filters /updates /tracked /strength /volume /backtest /results /previous /live /revised /progress /status /active /levels /stock SYMBOL /history /rules'+(owner?' /v18 /reversal on|off /view SYMBOL /revstats /legacyupdates /quiet on|off /candles /candlerank /candlehistory /runtime /scan /share /delivery /alerts on|off /allow ID /removeguest /watchlist /add /remove /highlow':' /leave'));
}
function request(method,params,id){
  return {url:'https://mcp.nseindia.in/cmmkt/mcp',method:'post',contentType:'application/json',
    headers:{Accept:'application/json, text/event-stream','MCP-Protocol-Version':'2025-03-26'},
    payload:JSON.stringify({jsonrpc:'2.0',id,method,params}),timeoutSeconds:requestLimit(10),muteHttpExceptions:true};
}
function safeReason(err){
  const msg=String(err&&err.message||'');
  if(/^(HTTP [0-9]{3}|NSE tool error|Invalid NSE response|Scan deadline|Missing quote rows|Prefix capped|Stale or closed|Partial coverage [0-9]+ of [0-9]+)$/.test(msg))return msg;
  if(/quota|too many times|limit exceeded/i.test(msg))return 'Apps Script quota';
  if(/timed? ?out|timeout/i.test(msg))return 'Network timeout';
  return 'Request failed';
}
function unpack(resp){
  if(!resp)throw Error('Invalid NSE response');
  const code=resp.getResponseCode?resp.getResponseCode():200;
  if(code<200||code>=300)throw Error('HTTP '+code);
  const a=resp.getContentText().trim();
  const events=a.split('\n').filter(l=>l.startsWith('data:')).map(l=>l.slice(5).trim());
  for(const body of events.length?events:[a]){
    let obj;
    try{obj=JSON.parse(body);}catch(e){continue;}
    if(!obj)continue;
    const r=obj.result;
    if(obj.error||(r&&r.isError))throw Error('NSE tool error');
    if(!r)continue;
    if(r.structuredContent)return r.structuredContent;
    for(const part of r.content||[]){
      try{return JSON.parse(part.text);}catch(e){}
    }
  }
  throw Error('Invalid NSE response');
}
// Keep successes. When fetchAll throws without individual responses, retry in smaller groups.
function quoteBatches(jobs,label,required){
  const result=new Map();
  let seq=1000;
  for(const width of [8,3,1]){
    const pending=jobs.filter(j=>!result.has(j));
    if(!pending.length)break;
    if(width!==8){
      const wait=Math.max(...pending.map(j=>j.wait||0),width===3?500:1000);
      if(wait>5000||(scanRun&&Date.now()+wait+12000>=scanRun.until))break;
      Utilities.sleep(wait);
    }
    while(pending.length){
      const batch=pending.splice(0,width);
      stage(label+' '+batch.map(j=>j.key).join(',')+(width===8?'':' retry')+' · '+pending.length+' left');
      let replies;
      const req=batch.map(j=>request('tools/call',j.args,seq++));
      try{replies=UrlFetchApp.fetchAll(req);}
      catch(e){
        const cause=safeReason(e);
        for(const j of batch)j.reason=cause;
        if(cause==='Apps Script quota')throw e;
        console.warn(label+' '+cause);
        continue;
      }
      batch.forEach((j,i)=>{
        try{
          const data=unpack(replies[i]);
          const stocks=j.args.name==='cm_get_stock_quote'?[data.stock]:data.stocks;
          if(!Array.isArray(stocks)||stocks.some(x=>!x||!x.symbol))throw Error('Missing quote rows');
          result.set(j,stocks);
        }catch(e){
          j.reason=safeReason(e);
          if(j.reason==='HTTP 429'){
            const headers=replies[i].getHeaders?replies[i].getHeaders():{};
            const raw=headers['Retry-After']||headers['retry-after'];
            j.wait=raw?(Number.isFinite(+raw)?1000*Number(raw):Math.max(0,Date.parse(raw)-Date.now())):2000;
            if(!Number.isFinite(j.wait))j.wait=2000;
          }
          console.warn(label+' '+j.key+' '+j.reason);
        }
      });
      if(batch.some(j=>j.reason==='HTTP 429'&&!result.has(j)))break;
    }
  }
  const missing=jobs.filter(j=>!result.has(j));
  if(missing.length&&required){
    const first=missing.find(j=>j.reason)||missing[0];
    stage(label+' '+first.key+' · '+missing.length+' unresolved');
    throw Error(first.reason||'Missing quote rows');
  }
  return result;
}
// A separate poll can report progress even when UrlFetchApp is blocked.
let scanRun=null;
function requestLimit(maxSeconds){
  if(!scanRun)return maxSeconds;
  const remaining=Math.floor((scanRun.until-Date.now()-10000)/1000);
  if(remaining<1)throw Error('Scan deadline');
  return Math.min(maxSeconds,remaining);
}
function stage(name){
  if(!scanRun)return;
  if(Date.now()>=scanRun.until)throw Error('Scan deadline');
  scanRun.step=name;
  try{STORE().setProperty('scanStep',JSON.stringify({id:scanRun.id,name}));}catch(e){}
  console.log(name);
}
function describeScan(s,t){
  const job=s.scanLease;
  if(!job)return s.manual?'Scan queued.':s.lastScanMessage||'No scan running. See /status.';
  let info;
  try{info=JSON.parse(STORE().getProperty('scanStep')||'null');}catch(e){}
  const name=info&&info.id===job.id?info.name:'starting';
  return name+' · '+(job.manual?'Manual':'Background')+' scan · '+Math.max(0,Math.floor((t-job.start)/1000))+'s elapsed.';
}
function cashFeed(t){
  stage('Connecting to NSE');
  UrlFetchApp.fetchAll([request('initialize',{protocolVersion:'2025-03-26',capabilities:{},clientInfo:{name:'NSESignalLab',version:'1.0'}},1)]);
  UrlFetchApp.fetchAll([request('notifications/initialized',{})]);
  stage('NSE equity count');
  const count=unpack(UrlFetchApp.fetchAll([request('tools/call',{name:'cm_get_allstocks_status',arguments:{}},2)])[0]).segmentCounts.EQUITY;
  const raw=[],keys=Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789');
  while(keys.length){
    const jobs=keys.splice(0).map(key=>({key,args:{name:'cm_get_equity_stocks',arguments:{limit:500,symbolFilter:key}}}));
    const answers=quoteBatches(jobs,'Live quotes',true);
    for(const job of jobs){
      const k=job.key,stocks=answers.get(job);
      if(stocks.length>=500){
        if(k.length>=3)throw Error('Prefix capped');
        keys.push(...Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789&-.',c=>k+c));
        raw.push(...stocks.filter(x=>x.symbol===k));
      }else raw.push(...stocks);
    }
  }
  stage('Validating NSE coverage');
  const unique=new Map();
  for(const r of raw){
    const key=r.symbol+'|'+r.series,prev=unique.get(key);
    if(!prev||r.latestTimestamp>prev.latestTimestamp)unique.set(key,r);
  }
  if(!Number.isFinite(+count)||count<100||raw.length<count){
    console.warn('Coverage '+raw.length+'/'+count);
    throw Error('Partial coverage '+raw.length+' of '+count);
  }
  const coverage={total:raw.length,duplicates:raw.length-unique.size,expected:count,other:0,invalid:0,stale:0};
  const rows=new Map();
  const now=Math.max(t,Date.now());
  for(const r of unique.values()){
    if(r.series!=='EQ'){coverage.other++;continue;}
    const b=quoteBar(r);
    if(!b){coverage.invalid++;continue;}
    if(b[6]>now+60000||now-b[6]>900000){coverage.stale++;continue;}
    rows.set(r.symbol,b);
  }
  rows.coverage=coverage;
  if(rows.size<Math.max(100,count*.25))throw Error('Stale or closed');
  return rows;
}
function quoteBar(r){
  if(!r||r.series!=='EQ')return null;
  const ts=Date.parse(String(r.latestTimestamp).replace(' ','T')+'+05:30');
  const b=[r.openPrice,r.highPrice,r.lowPrice,r.lastTradedPrice,r.preClosePrice,r.volume].map(Number);
  return Number.isFinite(ts)&&valid(b)?b.concat(ts):null;
}
// Refresh every qualifying name, including reserves. Group dense prefixes into one NSE call.
function refreshQuotes(symbols){
  const groups=new Map(),out=new Map(),requests=[];
  for(const sym of symbols){
    const k=sym[0];
    if(!groups.has(k))groups.set(k,[]);
    groups.get(k).push(sym);
  }
  for(const [k,names] of groups){
    if(names.length>=3)requests.push({k,names});
    else for(const sym of names)requests.push({names:[sym]});
  }
  while(requests.length){
    const jobs=requests.splice(0).map(({k,names})=>({k,names,key:k||names[0],args:k?
      {name:'cm_get_equity_stocks',arguments:{limit:500,symbolFilter:k}}:
      {name:'cm_get_stock_quote',arguments:{symbol:names[0]}}}));
    const replies=quoteBatches(jobs,'Refreshing',false);
    for(const job of jobs){
      const stocks=replies.get(job)||[];
      for(const r of stocks){
        if(!job.names.includes(r.symbol))continue;
        const bar=quoteBar(r);
        if(bar&&(!out.has(r.symbol)||out.get(r.symbol)[6]<bar[6]))out.set(r.symbol,bar);
      }
      if(job.k&&stocks.length>=500)for(const sym of job.names)if(!out.has(sym))requests.push({names:[sym]});
    }
  }
  return out;
}
function valid(b){
  return b.every(v=>Number.isFinite(v)&&v>0)&&b[2]<=Math.min(b[0],b[3])&&b[1]>=Math.max(b[0],b[3]);
}
function archive(path){
  const res=UrlFetchApp.fetch('https://archives.nseindia.com/'+path,{timeoutSeconds:requestLimit(8),muteHttpExceptions:true});
  if(res.getResponseCode()!==200)throw Error('No report');
  return res;
}
function table(text){
  const data=Utilities.parseCsv(text.trim()),h=data.shift().map(x=>x.trim().toUpperCase());
  return {data,h};
}
// Share validated daily reports across volume, trend, recovery and replay.
const reports=new Map(), missed=new Set();
function timed(label,fn){
  const start=Date.now();
  console.log(label+' started');
  try{
    const value=fn();
    console.log(label+' completed in '+(Date.now()-start)+' ms');
    return value;
  }catch(e){
    console.warn(label+' failed after '+(Date.now()-start)+' ms');
    throw e;
  }
}
function reportPath(t){
  const [y,m,d]=dateIST(t).split('-');
  return 'products/content/sec_bhavdata_full_'+d+m+y+'.csv';
}
function prefetch(dates,indicators){
  const todo=[],cache=CacheService.getScriptCache();
  for(const t of dates){
    const day=dateIST(t);
    if(reports.has(day)||missed.has(day)||(indicators&&trendDays.has(day)&&dailyVolumes.has('vol5-'+day)))continue;
    if(indicators){
      try{
        const pairs=JSON.parse(cache.get('eqTV2-'+day));
        if(pairs&&pairs.length>=500){
          dailyVolumes.set('vol5-'+day,new Map(pairs.map(p=>[p[0],p[1]])));
          trendDays.set(day,new Map(pairs.map(p=>[p[0],p[2]])));
          continue;
        }
      }catch(e){}
    }
    todo.push(t);
  }
  console.log('Daily reports to fetch: '+todo.length);
  while(todo.length){
    const group=todo.splice(0,6);
    let responses;
    try{
      responses=timed('NSE '+group.map(dateIST).join(', '),()=>UrlFetchApp.fetchAll(group.map(t=>({
        url:'https://archives.nseindia.com/'+reportPath(t),timeoutSeconds:requestLimit(8),muteHttpExceptions:true
      }))));
    }catch(e){
      if(scanRun){
        for(const stamp of group)missed.add(dateIST(stamp));
        console.warn('Archive batch unavailable; skipping repeated live requests');
      }else console.warn('Retrying in background');
      continue;
    }
    group.forEach((t,i)=>{
      const r=responses[i],day=dateIST(t);
      if(r.getResponseCode()===404){missed.add(day);console.log('No report '+day);return;}
      if(r.getResponseCode()!==200){if(scanRun)missed.add(day);return;}
      try{parseReport(t,r);}catch(e){if(scanRun)missed.add(day);console.warn('Invalid report '+day);}
    });
  }
}
function warmHistory(t){
  const dates=[];
  for(let i=1;i<=14;i++)if(weekday(t-i*DAY))dates.push(t-i*DAY);
  prefetch(dates,true);
}
function closeFeed(t){
  const day=dateIST(t);
  if(reports.has(day))return reports.get(day);
  if(missed.has(day))throw Error('No report');
  return parseReport(t,archive(reportPath(t)));
}
function parseReport(t,report){
  const day=ist(t).slice(0,10),[y,m,d]=day.split('-');

  const {data,h}=table(report.getContentText());
  const stamp=d+'-'+'JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC'.split(' ')[+m-1]+'-'+y;
  const rows=new Map();
  for(const row of data){
    const get=k=>String(row[h.indexOf(k)]).trim();
    if(get('SERIES')!=='EQ'||get('DATE1').toUpperCase()!==stamp)continue;
    const b=['OPEN_PRICE','HIGH_PRICE','LOW_PRICE','CLOSE_PRICE','PREV_CLOSE','TTL_TRD_QNTY'].map(k=>+get(k));
    if(valid(b))rows.set(get('SYMBOL'),b.concat(Date.parse(day+'T15:30:00+05:30')));
  }
  if(rows.size<500)throw Error('Missing close');
  reports.set(day,rows);
  const pairs=Array.from(rows,([sym,b])=>[sym,b[5],Math.round(1e8*(b[3]/b[4]-1))]);
  dailyVolumes.set('vol5-'+day,new Map(pairs.map(p=>[p[0],p[1]])));
  trendDays.set(day,new Map(pairs.map(p=>[p[0],p[2]])));
  try{CacheService.getScriptCache().put('eqTV2-'+day,JSON.stringify(pairs),21600);}catch(e){}
  return rows;
}
function futures(t,closing,strict=false){
  const horizon=dateIST(expectedClose(t)), cache=CacheService.getScriptCache(),key='fo5s'+dateIST(t)+horizon+closing+strict;
  const started=Date.now();
  const hit=cache.get(key);
  if(hit)return JSON.parse(hit);
  if(!strict&&!closing){
    try{
      const saved=JSON.parse(STORE().getProperty('lastFoSnapshot')||'null');
      if(saved&&saved.key===key&&saved.result.names.length>=20)return saved.result;
    }catch(e){}
  }
  for(let i=closing?0:1;i<=(strict?0:6);i++){
    const day=ist(t-i*DAY).slice(0,10);
    if([0,6].includes(new Date(day).getUTCDay()))continue;
    if(scanRun&&!closing&&Date.now()-started>=15000)break;
    stage('F&O archive '+day);
    try{
      const zip=archive('content/fo/BhavCopy_NSE_FO_0_0_0_'+day.replace(/-/g,'')+'_F_0000.csv.zip').getBlob().setContentType('application/zip');
      const file=Utilities.unzip(zip).find(f=>/\.csv$/i.test(f.getName()));
      const lines=file.getDataAsString().split(/\r?\n/);
      const {data,h}=table([lines[0],...lines.slice(1).filter(x=>x.includes('STF'))].join('\n'));
      const names=new Set();
      for(const r of data){
        const get=k=>String(r[h.indexOf(k)]||'').trim();
        if(get('FININSTRMTP')==='STF'&&get('TRADDT')===day&&(get('FININSTRMACTLXPRYDT')||get('XPRYDT'))>horizon&&+get('TTLTRADGVOL')>0)
          names.add(get('TCKRSYMB')||get('TCKRSYM'));
      }
      if(names.size>=20){
        const result={day,names:Array.from(names)};
        if(!strict&&!closing){
          try{
            const snapshot=JSON.stringify({key,result});
            if(snapshot.length<8000)STORE().setProperty('lastFoSnapshot',snapshot);
          }catch(e){console.warn('F&O snapshot could not be saved');}
        }
        try{cache.put(key,JSON.stringify(result),21600);}catch(e){}
        return result;
      }
    }catch(e){continue;}
  }
  return {day:'unavailable',names:[]};
}
// One typed queue item per table. Only generated HTML is passed to Telegram.
function esc(v){
  return String(v).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
}
function num(n){
  return Number(n).toFixed(2);
}
// Ranking is applied only after the move, history and direction checks.
function passesTrend(x){
  return Math.abs(x.move)<=4+1e-9&&!!x.trend&&(x.dir===1?x.trend.tag==='Strong':x.market==='F'&&x.trend.tag==='Weak');
}
// v11: turnover in rupees, absolute daily move in percent, relative strength in percentiles.
const SCREEN_LIMITS=Object.freeze({turnover:50000000,minMove:0.75,buy:70,sell:30});
const MIN_REWARD_R=1, MAX_AGE_MS=120000;
// Use integer paise and round the distance up, away from the entry.
function targetAt(price,dir,stop){
  const entry=Math.round(price*100);
  const risk=Math.abs(entry-Math.round(stop*100));
  const distance=Math.max(Math.ceil(entry*2/100),Math.ceil(risk*5/4));
  return (entry+dir*distance)/100;
}
function levelsAt(price,dir,range){
  const risk=Math.max(price*.01,Math.min(.03*price,range/2));
  const stop=+(price-dir*risk).toFixed(2);
  return {ref:price,stop,target:targetAt(price,dir,stop)};
}
function enough(x,price,range){
  const risk=(price-x.stop)*x.dir,reward=(x.target-price)*x.dir;
  const nextRisk=Math.abs(price-levelsAt(price,x.dir,range).stop);
  return risk>0&&reward+1e-8>=MIN_REWARD_R*Math.max(risk,nextRisk);
}
function tableBlock(title,rows,spec){
  const cells=[spec.map(c=>c[0]),...rows.map(x=>spec.map(c=>String(c[1](x))))];
  const widths=spec.map((c,i)=>Math.max(...cells.map(r=>r[i].length)));
  return '<b>'+esc(title)+'</b>\n<pre>'+esc(cells.map(r=>r.map((v,i)=>i?v.padStart(widths[i]):v.padEnd(widths[i])).join(' ')).join('\n'))+'</pre>';
}
function label(x){return (x.dir<0?'S ':x.market==='F'?'F ':'E ')+x.sym;}
function reviewEnd(x){
  return Math.min(x.mark+MAX_AGE_MS,sessionClose(dateIST(x.mark)));
}
// A new extreme is evidence of a touch only after the reference snapshot.
// With no earlier snapshot (upgrade), use the mark alone for that first interval.
function observed(x,b){
  const [o,h,l,c,,,stamp]=b,d=x.dir;
  const next=dateIST(stamp)!==dateIST(x.mark);
  const loss=p=>(p-x.stop)*d<=0,win=p=>(p-x.target)*d>=0;
  if(next&&loss(o))return {status:'Stop',price:o};
  if(next&&win(o))return {status:'Target',price:o};
  const up=next||h>x.hi,down=next||l<x.lo;
  const sl=loss(c)||(d>0?down&&loss(l):up&&loss(h));
  const tg=win(c)||(d>0?up&&win(h):down&&win(l));
  return sl?{status:'Stop',price:x.stop,both:tg}:tg?{status:'Target',price:x.target}:null;
}
function finishRevision(s,x,status,price=x.last,ambiguous=false){
  const a=x.paper;
  if(!a)return;
  resolveML(s.mlRev,a,a.dir*(price-a.ref)>0,price,status,
    ambiguous||(status==='Expired'&&x.mark<x.end-MAX_AGE_MS));
  const totals=s.revisionTotals||(s.revisionTotals={});
  const r=totals[a.dir]||(totals[a.dir]={Target:0,Stop:0,Replaced:0,Expired:0,Closed:0,sum:0});
  r[status]++;r.sum+=100*a.dir*(price/a.ref-1);
  delete x.paper;
}
function revisionReport(s){
  const lines=['v18 · revised views only','Side  TG  SL  Next End Open'];
  for(const d of [1,-1]){
    const r=(s.revisionTotals||{})[d]||{};
    const a=[r.Target||0,r.Stop||0,r.Replaced||0,(r.Expired||0)+(r.Closed||0)];
    const n=a.reduce((v,k)=>v+k,0);
    lines.push((d===1?'BUY ':'SELL')+[...a,s.items.filter(x=>x.paper&&x.paper.dir===d).length].map(k=>String(k).padStart(4)).join(' '));
    lines.push('Mean gross change: '+(n?(r.sum/n).toFixed(3)+'%':'—'));
  }
  return lines.join('\n')+'\nOne BUY/SELL snapshot until next valid review (Next) or original exit (End). WAIT opens none. Sampled spot estimates, no costs. Since v13.';
}
function reviewText(x){
  if(!x.view)return '';
  return '\n'+(Date.now()>=reviewEnd(x)?'STALE · ':'')+'Snapshot '+ist(x.mark)+' IST · '+x.view.action+
    (x.view.stop?' · reference ₹'+num(x.last)+' · SL '+num(x.view.stop)+' · target '+num(x.view.target):' · '+x.view.reason)+
    '\nOriginal tracking unchanged. Quote stale after 2 min or close.';
}
function reviewPage(s,arg){
  const now=Date.now();
  const list=s.items.filter(x=>x.view).sort((a,b)=>Number(b.view.changed)-Number(a.view.changed)||a.sym.localeCompare(b.sym));
  if(!list.length)return null;
  const pages=Math.ceil(list.length/18),page=Math.min(pages,Math.max(1,parseInt(arg,10)||1));
  const rows=list.slice((page-1)*18,page*18);
  const text=tableBlock('Updated views · '+s.last+' IST · '+page+'/'+pages,rows,[
    ['Stock',x=>x.sym],['Was',x=>x.dir>0?'BUY':'SELL'],['View',x=>x.view.action],
    ['LTP',x=>num(x.last)],['SL',x=>x.view.stop?num(x.view.stop):'—'],
    ['Target',x=>x.view.target?num(x.view.target):'—'],['Vol',x=>compactVol(x.vol)],['RVOL',x=>volLabel(x)],
    ['Mark IST',x=>ist(x.mark).slice(5)],['Age',x=>now>=reviewEnd(x)?'STALE':'<2m']])+
    '\nHistorical snapshots. Stale after 2 minutes or close. Was = original. WAIT = no qualifying setup. /stock SYMBOL'+(page<pages?' · /updates '+(page+1):'');
  return {text,until:0};
}
function trackedBlock(rows){
  return tableBlock('Tracking only · original levels',rows,[['Side / stock',label],['Initial',x=>num(x.ref)],['Last',x=>num(x.last)],['SL',x=>num(x.stop)],['Target',x=>num(x.target)],['Vol',x=>compactVol(x.vol)],['RVOL',x=>volLabel(x)],['Mark IST',x=>ist(x.mark).slice(5)]]);
}
function boards(s,high=false){
  const list=(s.board||[]).filter(x=>passesTrend(x)&&(!high||x.rv>=1.5));
  const isFresh=x=>x.kind==='fresh'&&Date.now()-x.mark<=MAX_AGE_MS&&Date.now()<sessionClose(dateIST(x.mark));
  const fresh=list.filter(isFresh),watch=list.filter(x=>x.kind==='watch');
  const old=list.filter(x=>x.kind==='tracked'||(x.kind==='fresh'&&!isFresh(x))).concat((s.trackingRows||[]).filter(x=>s.items.some(y=>y.sym===x.sym)&&(!high||x.rv>=1.5))),n=fresh.filter(x=>x.dir===1).length;
  const title='V15 paper · '+(high?'RVOL ≥1.5× · ':'')+'Strong BUY '+n+' · Weak F&O SELL '+(fresh.length-n);
  const info=['<b>'+esc(title)+'</b>',esc(s.note||'Waiting for a scan'),esc(s.strMeta||'')];
  const stock=['Side / stock',label],vol=['Vol',x=>compactVol(x.vol)],rv=['RVOL',x=>x.rv?num(x.rv)+'x':'—'];
  if(fresh.length)info.push(tableBlock('New · target ≥2% · entry at quoted spot',fresh,[stock,['Entry',x=>num(x.ref)],['SL',x=>num(x.stop)],['Target',x=>num(x.target)],['IST',x=>ist(x.mark).slice(11)],vol,rv]));
  else info.push('No new entries.');
  if(watch.length)info.push(tableBlock('Watch only · recheck next session',watch,[stock,['Reference',x=>num(x.ref)],vol,rv]));
  if(old.length&&info.join('').length<2700)info.push(trackedBlock(old.slice(0,6)));
  if(s.filterSummary)info.push(esc(s.filterSummary));
  info.push('E EQ buy · F F&amp;O buy · S F&amp;O sell · ₹ spot\n/updates latest views · /tracked original · /strength · /volume · /stock SYMBOL');
  if(info.join('\n').length>3800){
    const all=fresh.length?fresh:watch;
    const pages=[];
    for(let i=0;i<all.length;i+=18){
      const head=info[0]+' · page '+(pages.length+1)+'/'+Math.ceil(all.length/18);
      pages.push([head,info[1],tableBlock(fresh.length?'New · target ≥2% · INR':'Watch only',all.slice(i,i+18),
        fresh.length?[stock,['Entry',x=>num(x.ref)],['SL',x=>num(x.stop)],['Target',x=>num(x.target)],['IST',x=>ist(x.mark).slice(11)],vol,rv]:[stock,['Reference',x=>num(x.ref)],vol,rv]),
        esc(s.filterSummary||''),'/filters · /tracked · /volume'].join('\n'));
    }
    return pages.length?pages:[info[0]+'\nNo new entries. /filters · /tracked'];
  }
  return [info.join('\n')];
}
function sendTracked(s,uid,page){
  const pages=Math.ceil(s.items.length/25);
  if(!pages)return enqueue(s,uid,'No active signals.');
  const i=Math.min(pages,Math.max(1,parseInt(page,10)||1));
  s.queue.push([uid,trackedBlock(s.items.slice((i-1)*25,i*25))+'\nPage '+i+'/'+pages+' · Last = latest sampled spot ₹'+(i<pages?' · /tracked '+(i+1):''),Date.now(),'HTML']);
}
function levels(s,dir){
  const a=(s.board||[]).filter(x=>x.kind!=='watch'&&x.dir===dir).slice(0,20);
  if(!a.length)return 'No ranked rows. Use /scan first.';
  const w=Math.max(6,...a.map(x=>x.sym.length));
  const lines=a.map(x=>x.sym.padEnd(w)+' '+num(x.stop).padStart(9)+' '+num(x.target).padStart(9)+' '+ist(expiry(x)).slice(5,16));
  return (dir===1?'🟢 BUY':'🔴 SELL')+' · tracked spot levels in ₹\n<pre>'+esc(['Symbol'.padEnd(w)+'      Stop    Target Est. end IST',...lines].join('\n'))+'</pre>\nOriginal signal levels stay fixed for up to 5 NSE sessions.';
}
function quoteExpiry(s){
  const marks=(s.board||[]).filter(x=>x.kind==='fresh').map(x=>Math.min(x.mark+MAX_AGE_MS,sessionClose(dateIST(x.mark))));
  return marks.length?Math.min(...marks):0;
}
function shareBoards(s,kind,due){
  if(s.quiet&&kind==='Scheduled')return;
  const batch=[];
  for(const uid of [s.owner,s.guest].filter(Boolean)){
    for(const body of boards(s))batch.push([uid,(kind==='Resend'?'Saved table · '+s.last+' IST\n':'')+body,Date.now(),'HTML',kind,due||0,quoteExpiry(s)]);
  }
  const page=reviewPage(s,1);
  if(page&&kind!=='Resend')for(const uid of [s.owner,s.guest].filter(Boolean)){
    if(uid===s.owner&&s.reversalOn&&committed18)continue;
    batch.push([uid,page.text,Date.now(),'HTML',null,0,page.until,kind]);
  }
  s.queue.unshift(...batch);
  if(!s.guest&&kind==='Scan')enqueue(s,s.owner,s.pending?'Guest pending. Friend must send /accept.':'No guest paired.');
}
function sendBoards(s,uid){
  for(const body of boards(s))s.queue.push([uid,body,Date.now(),'HTML',null,0,quoteExpiry(s)]);
}
function screen(s,t,rows,fo,closing){
  sessionSeen(s,t);
  const close=sessionClose(dateIST(t));
  retire(s,close-1);
  const factors=closing?null:readFactors(t);
  if(!factors)timed('Strength and volume history',()=>warmHistory(t));
  else console.log('Using precomputed historical indicators');
  const base=factors?sym=>{const a=factors.map.get(sym);return a?a[0]:null;}:volBase(t);s.partial=!closing;
  const known=new Set(fo.names),ranked=[],exits=[],today=ist(t).slice(0,10);
  if(s.day!==today){s.day=today;s.blocked=[];s.stops18=[];}
  s.items=s.items.filter(x=>{
    const b=rows.get(x.sym);
    if(!b||b[6]<x.mark||(!closing&&b[6]===x.mark)||b[6]>Date.now()||dateIST(b[6])!==today)return true;
    const hit=observed(x,b);
    if(x.paper){
      const result=observed(x.paper,b);
      if(result)finishRevision(s,x,result.status,result.price,result.both);
      else {x.paper.hi=b[1];x.paper.lo=b[2];x.paper.mark=b[6];}
    }
    x.hi=b[1];x.lo=b[2];
    x.last=b[3];x.mark=b[6];x.vol=b[5];x.avg=base(x.sym);x.rv=x.avg?x.vol/x.avg:null;
    if(!hit)return true;
    finishRevision(s,x,'Closed');
    if(hit.status==='Stop')rememberStop18(s,x,t);
    recordResult(s,x,hit.status,hit.price,hit.both);exits.push(hit.status+' ₹'+hit.price+(hit.both?' (both, SL first)':'')+' '+show(x));s.blocked.push(x.sym);return false;
  });
  s.history=exits.concat(s.history).slice(0,60);
  for(const x of s.items)if(x.end&&x.end<=t)s.blocked.push(x.sym);
  retire(s,t);
  const evaluated=closing?t:Math.max(t,Date.now());
  const watchOnly=closing||evaluated>=close;
  const pending=new Map((s.pendingSetups||[]).filter(x=>x.day<today).map(x=>[x.sym,x]));
  const existing=new Map(s.items.map(x=>[x.sym,x]));
  const blocked=new Set(s.blocked);
  const reasons=['Blocked today','Already tracked','Price below ₹50','Turnover below ₹5 cr','No range','Move below 0.75%','Move above 4%','Outside strongest quarter','Candle direction','Sell outside F&O','Overnight reward','Missing history','Trend mismatch','Refresh missing or older','Quote outside 2 min','Direction changed','Outside top 20'];
  const counts=Object.fromEntries(reasons.map(k=>[k,0]));
  let assessing=null;
  const reject=i=>{
    if(assessing)assessing.reason=reasons[i];
    else counts[reasons[i]]++;
    return null;
  };
  s.ranges={};s.trackingRows=[];
  for(const x of s.items)x.kind='tracked';
  function qualify(sym,b,original){
    const [o,h,l,c,p,v,mark]=b;
    if(c<50)return reject(2);
    if(c*v<SCREEN_LIMITS.turnover)return reject(3);
    if(h<=l)return reject(4);
    const move=100*(c/p-1),dir=move>0?1:-1;
    if(original&&dir!==original.dir)return reject(15);
    if(Math.abs(move)<SCREEN_LIMITS.minMove-1e-9)return reject(5);
    if(Math.abs(move)>4+1e-9)return reject(6);
    const loc=(dir>0?c-l:h-c)/(h-l);
    if(loc<.75)return reject(7);
    if((c-o)*dir<=0)return reject(8);
    if(dir<0&&!known.has(sym))return reject(9);
    const prior=assessing?null:pending.get(sym);
    if(!watchOnly&&prior&&prior.dir===dir&&(!enough(prior,o,prior.range)||!enough(prior,c,h-l)))return reject(10);
    const market=known.has(sym)?'F':'E',avg=base(sym);
    return {sym,dir,...levelsAt(c,dir,h-l),dayOpen:o,hi:h,lo:l,range:h-l,start:t,strategy:3,
      kind:watchOnly?'watch':'fresh',vol:v,avg,rv:avg?v/avg:null,last:c,mark,market,
      name:dir===1?(market==='F'?'EQ + F&O BUY':'EQ BUY'):'F&O SELL',
      move,score:Math.abs(move)*loc*Math.log10(c*v/1e7)};
  }
  function trendPass(x){
    if(!x.trend)return reject(11);
    if(!passesTrend(x))return reject(12);
    return true;
  }
  for(const [sym,b] of rows){
    if(s.watch.includes(sym))s.ranges[sym]='H '+b[1]+' L '+b[2]+' · '+ist(b[6]);
    if(blocked.has(sym)){reject(0);continue;}
    if(existing.has(sym)){
      reject(1);
      const x=existing.get(sym);
      if(x.mark===b[6]&&s.trackingRows.length<6)s.trackingRows.push({sym,dir:x.dir,ref:x.ref,stop:x.stop,target:x.target,last:x.last,mark:x.mark,market:x.market,vol:x.vol,rv:x.rv});
      continue;
    }
    const x=qualify(sym,b);
    if(x)ranked.push(x);
  }
  s.board=ranked;
  strength15(s,t,rows,factors);
  const pool=ranked.filter(trendPass);
  if(!watchOnly&&pool.length){
    const quotes=timed('NSE candidate refresh',()=>refreshQuotes(pool.map(x=>x.sym)));
    const now=Date.now();
    if(now>=close)throw Error('Market closed during scan');
    s.board=[];
    for(const initial of pool){
      const b=quotes.get(initial.sym);
      if(!b||b[6]<initial.mark){reject(13);continue;}
      if(dateIST(b[6])!==today||b[6]<close-375*60000||b[6]>now||now-b[6]>MAX_AGE_MS){reject(14);continue;}
      rows.set(initial.sym,b);
      const x=qualify(initial.sym,b,initial);
      if(x){x.start=now;s.board.push(x);}
    }
    strength15(s,t,rows,factors);
    s.board=s.board.filter(trendPass);
    const at=Date.now();
    s.board=s.board.filter(x=>at-x.mark<MAX_AGE_MS||reject(14));
  }else s.board=pool;
  // Reuse this scan's full-universe marks and trend inputs. Never mutate original levels.
  const newNames=s.board,review=[],nowView=Date.now();
  for(const x of s.items){
    const previous=x.view?x.view.action:(x.dir>0?'BUY':'SELL');
    delete x.view;
    const b=rows.get(x.sym);
    if(watchOnly||!b||x.mark!==b[6]||dateIST(x.mark)!==today||x.mark>nowView||nowView>=reviewEnd(x))continue;
    assessing={action:'WAIT',reason:'Trend mismatch',changed:previous!=='WAIT'};
    const candidate=qualify(x.sym,b);
    x.view=assessing;
    if(candidate)review.push({x,candidate,previous});
    assessing=null;
  }
  if(review.length){
    s.board=review.map(r=>r.candidate);
    strength15(s,t,rows,factors);
    for(const {x,candidate,previous} of review){
      if(!candidate.trend){x.view.reason='Missing history';continue;}
      if(!passesTrend(candidate))continue;
      const action=candidate.dir>0?'BUY':'SELL';
      x.view={action,stop:candidate.stop,target:candidate.target,changed:previous!==action};
    }
    s.board=newNames;
  }
  const reviewCandidates=new Map(review.map(r=>[r.x,r.candidate]));
  for(const x of s.items){
    if(!x.view||x.reviewStamp===x.mark)continue;
    x.reviewStamp=x.mark;
    finishRevision(s,x,'Replaced');
  }
  // Score every new review with the same model state after closing prior intervals.
  for(const [x,candidate] of reviewCandidates){
    if(!x.view.stop||x.paper||x.lastScored===x.mark)continue;
    x.lastScored=x.mark;
    x.paper={sym:x.sym,dir:candidate.dir,ref:x.last,mark:x.mark,hi:x.hi,lo:x.lo,stop:x.view.stop,target:x.view.target,
      forecast:snapshot(s.mlRev||(s.mlRev=mlModel()),candidate)};
  }
  const eligible=s.board.length;
  s.board.sort((a,b)=>b.score-a.score||a.sym.localeCompare(b.sym));
  s.board=[1,-1].flatMap(d=>s.board.filter(x=>x.dir===d).slice(0,20));
  counts[reasons[16]]=eligible-s.board.length;
  const coverage=rows.coverage;
  const excluded=Object.values(counts).reduce((a,b)=>a+b,0);
  if(excluded+s.board.length!==rows.size)throw Error('Filter totals inconsistent');
  const refreshMiss=counts[reasons[13]]+counts[reasons[14]];
  s.filterSummary=(watchOnly?'Watch only':'Rechecked '+pool.length+' · missing/stale '+refreshMiss)+' · selected '+s.board.length+' · /filters';
  const topReasons=reasons.filter(k=>counts[k]).sort((a,b)=>counts[b]-counts[a]).slice(0,3);
  const brief=s.filterSummary;
  if(topReasons.length)s.filterSummary+='\nMost excluded · '+topReasons.map(k=>k+' '+counts[k]).join(' · ');
  if(!watchOnly&&pool.length&&refreshMiss===pool.length)s.filterSummary+='\n⚠ No candidate had a usable refreshed quote.';
  if(fo.day==='unavailable')s.filterSummary+='\n⚠ F&O data unavailable. Sell eligibility unconfirmed.';
  s.filters=['v18 · 70/30 · Scan '+ist(t)+' IST · first exclusion per symbol',
    coverage?'Equity feed '+coverage.total+'/'+coverage.expected+' · duplicates '+coverage.duplicates+' · other series '+coverage.other+' · invalid '+coverage.invalid+' · outdated '+coverage.stale:'Closing report · validated EQ only',
    'EQ evaluated: '+rows.size,...reasons.map(k=>k+': '+counts[k]),
    'Excluded: '+excluded+' · '+(watchOnly?'watch':'new')+': '+s.board.length,
    brief].join('\n');
  if(watchOnly)s.pendingSetups=s.board.filter(x=>x.kind==='watch').map(x=>({...x,day:today}));
  else s.pendingSetups=Array.from(pending.values()).filter(x=>!existing.has(x.sym)&&!s.blocked.includes(x.sym));
  let ctx16=null,scored16=0,scored17=0;
  if(s.live&&!watchOnly&&s.board.length){
    try{ctx16=context16(t);}catch(e){console.warn('V16 context unavailable');}
  }
  for(const x of s.board)if(x.kind==='fresh'){
    x.forecast=snapshot(s.ml||(s.ml=mlModel()),x);
    if(ctx16)try{const f=score16(x,ctx16);if(f){x.v16=f;scored16++;}}catch(e){console.warn('V16 prediction skipped');}
    if(ctx16&&x.v16)try{const f=score17(s,x,ctx16);if(f){x.v17=f;scored17++;}}catch(e){console.warn('V17 prediction skipped');}
    try{candleEstimate(s,x);}catch(e){console.warn('Candle inference skipped');}
    s.items.push(x);
    if(s.live){x.logged=true;s.live.push([x.start,x.sym,x.dir,'Open']);}
  }
  if(s.live&&!watchOnly)s.status17=ist(t)+' IST · V17 scored '+scored17+'/'+s.board.filter(x=>x.kind==='fresh').length+
    (ctx16?' · context through '+ctx16.asof:s.board.length?' · prior data unavailable':' · no candidates');
  if(s.live&&!watchOnly)s.v16Status=ist(t)+' IST · scored '+scored16+'/'+s.board.filter(x=>x.kind==='fresh').length+
    (ctx16?' · context through '+ctx16.asof:s.board.length?' · prior data unavailable':' · no candidates');
  markSubsets(s.board.filter(x=>x.kind==='fresh'));
  syncEnds(s);
  s.foDay=fo.day;s.last=ist(t);
  if(s.live&&s.reversalOn&&!watchOnly){
    try{pending18=plan18(s,t,rows,fo);}catch(e){console.warn('Review preparation skipped');}
  }
  s.note=(watchOnly?'Watchlist · '+s.last+' IST':'Intraday · '+s.last+' IST')+'\n'+rows.size+' EQ · F&O '+fo.day+'\n'+exits.length+' exits · '+s.items.length+' tracked · /history';
  return boards(s);
}
function poll(){
  pending18=null;committed18=null;
  const value=timed('Telegram poll',pollCore);
  if(committed18)try{worker18(committed18);}catch(e){console.warn('Private review unavailable. Original scan committed.');}
  return value;
}
function pollCore(){
  const lock=LockService.getScriptLock();
  if(!lock.tryLock(3000)){console.log('Command lock busy; retry next poll');return;}
  let held=true;
  try{
    const t=Date.now(),s=loadState(),initial=JSON.stringify(s);
    if(s.tableVersion!==2){
      const keep=x=>x.dir===1||x.name==='F&O SELL';
      s.items=s.items.filter(keep);
      s.board=(s.board||[]).filter(keep);
      s.history=s.history.filter(v=>!v.includes('EQ EXIT '));
      s.live=[];s.since=ist(t);
      for(const x of s.items){
        x.logged=true;s.live.push([x.start,x.sym,x.dir,'Open']);
      }
      s.queue=[];s.tableVersion=2;
      if(s.owner)s.manual=true;
    }
    if(!s.filteredVersion){
      s.filteredVersion=1;
      s.board=(s.board||[]).filter(passesTrend);
      s.queue=s.queue.filter(q=>q[3]!=='HTML');
      delete s.result;
      if(s.job)beginReplay(s,t);
      if(s.owner)s.manual=true;
    }
    if(!s.strVersion){s.strVersion=1;if(s.owner)s.manual=true;}
    if(!s.volumeVersion){
      s.volumeVersion=1;
      if(s.owner)s.manual=true;
      if(s.job)beginReplay(s,t);
      delete s.result;
    }
    s.live=s.live.filter(r=>ist(r[0]).slice(0,10)>=ist(t-14*DAY).slice(0,10));
    if(!s.riskVersion){
      s.riskVersion=2;
      s.board=(s.board||[]).filter(passesTrend);
      s.queue=s.queue.filter(q=>!String(q[1]).includes('Entry = initial spot'));
      if(s.job)beginReplay(s,t);
      delete s.result;
      if(s.owner)s.manual=true;
    }
    if(!s.sessionVersion){
      s.sessionVersion=1;
      delete s.result;
      if(s.job)beginReplay(s,t);
      s.queue=s.queue.filter(q=>!String(q[1]).includes('120h')&&!String(q[1]).includes('120 hours'));
    }
    if(!s.entryV3){
      s.entryV3=true;
      // Historic close-only recommendations never represented confirmed entries.
      const past=s.items.filter(x=>x.start>=sessionClose(dateIST(x.start)));
      const latestDay=past.map(x=>dateIST(x.start)).sort().pop();
      s.pendingSetups=past.filter(x=>dateIST(x.start)===latestDay).map(x=>({...x,day:latestDay,range:2*Math.abs(x.ref-x.stop),kind:'watch'}));
      s.items=s.items.filter(x=>x.start<sessionClose(dateIST(x.start)));
      for(const x of s.items){x.kind='tracked';x.logged=false;}
      s.legacySignals=s.live;s.live=[];s.since=ist(t);s.board=[];s.note='Awaiting updated scan';s.strMeta='';
      s.queue=s.queue.filter(q=>q[3]!=='HTML');delete s.result;
      if(s.job)beginReplay(s,t);
    }
    if(s.scanLease&&!s.scanLease.start){
      // Earlier builds used a seven-minute lease with no progress data.
      s.scanLease.start=s.scanLease.until-420000;
      s.scanLease.until=Math.min(s.scanLease.until,s.scanLease.start+120000);
      s.scanLease.notify=true;
    }
    if(s.scanLease&&t>=s.scanLease.until){
      const expired=s.scanLease;
      s.lastScanMessage='⚠ '+describeScan(s,t)+' Timed out. No new table. Use /progress.';
      if(expired.manual||expired.notify||expired.auto)enqueue(s,s.owner,s.lastScanMessage);
      if(expired.auto){s.retryKey=expired.key;s.retry=t+60000;}
      delete s.scanLease;
    }else if(s.scanLease&&(s.scanLease.manual||s.scanLease.notify)&&!s.scanLease.notified&&t-s.scanLease.start>=55000){
      enqueue(s,s.owner,describeScan(s,t)+' Still working. Use /progress.');
      s.scanLease.notified=true;
    }
    if(!s.filterV6){
      s.filterV6=true;delete s.result;
      if(s.job)beginReplay(s,t);
    }
    if(!s.adaptiveTargetV10){
      // Keep all previously tracked levels. Reprice only unentered overnight setups.
      s.adaptiveTargetV10=true;
      for(const x of s.pendingSetups||[])x.target=targetAt(x.ref,x.dir,x.stop);
      for(const x of s.board||[]){
        if(x.kind==='watch')x.target=targetAt(x.ref,x.dir,x.stop);
        else x.kind='tracked';
      }
      s.queue=s.queue.filter(q=>q[3]!=='HTML'||!/(New at scan|1[.]25R|2% target)/.test(q[1]));
      delete s.result;
      if(s.job)beginReplay(s,t);
    }
    if(!s.wideV11){
      s.wideV11=true;
      // Keep existing trades intact and invalidate reports based on the previous filters.
      delete s.result;delete s.filters;delete s.filterSummary;
      s.board=[];s.trackingRows=[];s.strMeta='';s.note='v18 · awaiting new scan';
      s.queue=s.queue.filter(q=>q[3]!=='HTML'||!/(next-open replay|Strong BUY|15 calendar days incl)/.test(q[1]));
      if(s.job)beginReplay(s,t);
    }
    if(!s.v13){
      s.v13=true;
      if(s.result){s.previousReplay=s.result;delete s.result;}
      if(s.job)beginReplay(s,t);
      s.queue=s.queue.filter(q=>!String(q[1]).includes('15-day next-open replay'));
      for(const x of s.items)delete x.view;
    }
    if(!s.v14){
      s.v14=true;
      // Old entries lack original features. Do not reconstruct them from later quotes.
      s.ml=mlModel();s.mlRev=mlModel();
      if(s.job)beginReplay(s,t);
    }
    const updates=timed('Telegram getUpdates',()=>telegram('getUpdates',{offset:s.offset,limit:40,timeout:0,allowed_updates:['message']}));
    console.log('Telegram updates received: '+updates.length);
    const backlog=s.queue;s.queue=[];
    for(const u of updates){
      command(s,u.message,t);s.offset=u.update_id+1;
    }
    if(s.queue.length)timed('Command replies',()=>flush(s,Date.now()+8000));
    s.queue.push(...backlog.filter(q=>q[0]===s.owner||q[0]===s.guest));
    const key=slot(t);
    // Before half-hour scheduling the 09:30 key was stored as 9:30.
    if(s.slot&&s.slot.endsWith(' 9:30'))s.slot=s.slot.replace(' 9:30',' 09:30');
    const auto=!!(s.owner&&s.alerts&&key&&key!==s.slot&&(s.retryKey!==key||!s.retry||t>=s.retry));
    const manual=s.manual,shareScan=s.shareScan,share=s.share;
    const busy=s.scanLease&&s.scanLease.until>t;
    if(!busy&&s.scanLease)delete s.scanLease;
    if(share&&(busy||(!auto&&!manual))){
      if(s.guest&&s.last&&s.board)shareBoards(s,'Resend');
      else enqueue(s,s.owner,'No saved table or guest available.');
      s.share=false;
    }
    if(s.queue.length)timed('Pending replies',()=>flush(s,Date.now()+4000));
    const maintenance=!auto&&!manual&&s.items.length&&
      (s.sessionCheck!==dateIST(t)||s.items.some(x=>x.end&&x.end<=t));
    if(busy||(!auto&&!manual&&!maintenance)){
      if(busy)console.log('Scan in progress; Telegram poll serviced');
      if(updates.length||initial!==JSON.stringify(s))saveState(s);
      return;
    }
    const id=Utilities.getUuid(),minute=(t/60000+330)%1440,closing=minute>=1080;
    const due=auto&&!closing?t-t%1800000:0;
    if(due)STORE().setProperty('armed',key);
    const duration=closing||maintenance?300000:120000;
    s.scanLease={id,start:t,until:t+duration,manual:!!manual,auto,maintenance:!!maintenance,key};
    scanRun={id,step:'Starting',until:t+duration};
    s.manual=false;s.share=false;s.shareScan=false;
    saveState(s);
    lock.releaseLock();held=false;

    // No Telegram or state lock during NSE calls, indicator calculations or recovery.
    s.queue=[];
    let error='',ok=false;
    try{
      stage('Session history');
      if(maintenance){
        timed('Session recovery',()=>recoverSessions(s,t));
        retire(s,t);
        ok=true;
      }else if(!key&&!(manual&&minute>=555&&minute<570&&weekday(t))){
        error='Outside regular hours. Use /active for dated marks.';
      }else{
        timed('Session recovery',()=>recoverSessions(s,t));
        retire(s,sessionClose(dateIST(t))-1);
        stage('F&O eligibility');
        const fo=timed('F&O contracts',()=>futures(t,closing));
        if(!closing&&!readFactors(t)){
          stage('Preparing historical strength and volume');
          try{timed('Historical preparation',()=>prepareFactors(t));}catch(e){console.warn('Indicator cache unavailable. Using in-memory reports.');}
        }
        stage(closing?'Closing report':'Live prices');
        const rows=timed(closing?'Closing prices':'Live prices',()=>closing?closeFeed(t):cashFeed(Date.now()));
        console.log('Valid EQ rows: '+rows.size);
        stage('Ranking '+rows.size+' equities');
        timed('Screen',()=>screen(s,t,rows,fo,closing));
        if(t>=sessionClose(dateIST(t)))retire(s,t);
        ok=true;
      }
    }catch(e){
      error='⚠ v18 · '+scanRun.step+' · '+safeReason(e)+' · '+ist(Date.now())+' IST. No new table.';
    }
    const step=scanRun.step;scanRun=null;
    if(!lock.tryLock(10000)){console.warn('Scan commit timed out');return;}
    held=true;
    const latest=loadState();
    if(!latest.scanLease||latest.scanLease.id!==id||latest.owner!==s.owner)return;
    const notifyOwner=latest.scanLease.notify;
    if(ok&&!maintenance&&quoteExpiry(s)&&Date.now()>=quoteExpiry(s)){
      ok=false;error='Quotes expired during processing. No new entries. Retry /scan.';
    }
    if(Date.now()>=latest.scanLease.until){
      ok=false;
      error='⚠ Scan timed out during '+step+'. No new table. Retry /scan.';
    }
    if(!maintenance)latest.lastScanMessage=ok?'Scan completed '+ist(Date.now())+' IST · '+Math.round((Date.now()-t)/1000)+'s. See /delivery.':error;
    delete latest.scanLease;
    if(ok){
      // Retain concurrent changes to recipients, alerts, commands, watchlist and replay.
      for(const field of ['study17','status17','shadow16','v16Status','candleStats','ml','mlRev','revisionTotals','filters','filterSummary','trackingRows','pendingSetups','items','board','history','live','sessions','sessionCheck','partial','day','blocked','ranges','unavailable','strMeta','foDay','last','note']){
        if(field in s)latest[field]=s[field];
      }
      if(auto){latest.slot=key;latest.retry=0;}
      if(latest.reversalOn&&!maintenance){
        latest.stops18=s.stops18||[];
        latest.revTicket=id;
        if(pending18){
          committed18=pending18;committed18.id=id;
          committed18.notify=!!(auto||shareScan||notifyOwner||manual);
        }
      }
      if(latest.alerts)latest.queue.push(...s.queue.filter(q=>q[0]===latest.owner||q[0]===latest.guest));
      if(!maintenance&&((auto&&latest.alerts)||shareScan||share))shareBoards(latest,shareScan?'Scan':share?'Resend':'Scheduled',due);
      else if(manual||notifyOwner)sendBoards(latest,latest.owner);
    }else{
      if(auto){
        const firstFailure=latest.retryKey!==key;latest.retryKey=key;
        latest.retry=Date.now()+(closing||!firstFailure?15:1)*60000;
      }
      if(manual||notifyOwner||(latest.alerts&&latest.warn!==key))enqueue(latest,latest.owner,error);
      latest.warn=key;
      if(share&&latest.guest&&latest.last&&latest.board)shareBoards(latest,'Resend');
    }
    saveState(latest);
    if(latest.queue.length){
      timed('Telegram delivery',()=>flush(latest,Date.now()+8000));
      saveState(latest);
    }
  }finally{if(held)lock.releaseLock();}
}
// Each new signal is counted once. Store only the start, side and outcome for live statistics.
function recordResult(s,x,status,price=x.last,ambiguous=false){
  try{settle17(s,x,status,price,ambiguous||(status==='Expired'&&x.mark<x.end-MAX_AGE_MS));}
  catch(e){console.warn('V17 observation skipped');}
  try{settle16(s,x,status,price,ambiguous||(status==='Expired'&&x.mark<x.end-MAX_AGE_MS));}
  catch(e){console.warn('V16 observation skipped');}
  try{learnCandle(s,x,status,price,ambiguous||(status==='Expired'&&x.mark<x.end-MAX_AGE_MS));}
  catch(e){console.warn('Candle score unavailable');}
  resolveML(s.ml,x,status==='Target',price,status,ambiguous||(status==='Expired'&&x.mark<x.end-MAX_AGE_MS));
  if(!s.live || !x.logged)return;
  const row=s.live.find(r=>r[0]===x.start&&r[1]===x.sym);
  if(row)row[3]=status;
}
function reportStats(title,list){
  const out=[title,'Side   Total  TG  SL  Exp Open'];
  for(const d of [1,-1,0]){
    const a=list.filter(r=>!d||r[2]===d);
    const counts=['Target','Stop','Expired','Open'].map(k=>a.filter(r=>r[3]===k).length);
    out.push((d===1?'BUY':d===-1?'SELL':'ALL').padEnd(7)+[a.length,...counts].map(n=>String(n).padStart(4)).join(' '));
    const done=a.length-counts[3];
    const decided=counts[0]+counts[1];
    out.push('TG / (TG + SL) '+(decided?(100*counts[0]/decided).toFixed(1)+'%':'—'));
    out.push('Target rate '+(done?(100*counts[0]/done).toFixed(1)+'%':'—'));
  }
  return out.join('\n')+'\nTG = target, SL = stop. Rate includes expiries and excludes open picks. Spot marks only.';
}
function beginReplay(s,t){
  const day=ist(t).slice(0,10);
  const end=Date.parse(day+'T18:00:00+05:30')-(ist(t).slice(11,16)<'18:00'?DAY:0);
  s.job={id:Utilities.getUuid(),end,dates:[],count:0,missing:[],book:{items:[],history:[],watch:[],queue:[]},log:[]};
}
// Daily OHLC proxy. Only yesterday's setup and today's open enter the entry decision.
function replayDay(j,t,rows,fo){
  const model=j.ml||(j.ml=mlModel()),entries=[];
  const book=j.book,day=dateIST(t),openTime=sessionClose(day)-375*60000;
  // Each bit represents an independent portfolio of the same ranked shortlist.
  const active=new Map();
  for(const x of j.log)if(x.status==='Open')active.set(x.sym,(active.get(x.sym)||0)|x.mask);
  for(const setup of book.pendingSetups||[]){
    const mask=volumeMask(setup)&~(active.get(setup.sym)||0);
    if(!mask)continue;
    const b=rows.get(setup.sym);
    if(!b||b[0]<50||!enough(setup,b[0],setup.range)){
      if(mask&1)j.skipped=(j.skipped||0)+1;continue;
    }
    const trade={mask,sym:setup.sym,dir:setup.dir,vol:setup.vol,rv:setup.rv,start:openTime,status:'Open',
      ...levelsAt(b[0],setup.dir,setup.range)};
    if(mask&1){
      trade.forecast=snapshot(model,setup,trade);
      entries.push(trade);
    }
    j.log.push(trade);
  }
  markSubsets(entries);
  for(const x of j.log){
    if(x.status!=='Open')continue;
    const b=rows.get(x.sym);
    if(!b){x.missing=true;x.status='Missing';continue;}
    const [o,h,l,c]=b,d=x.dir;
    const stop=d===1?l<=x.stop:h>=x.stop,target=d===1?h>=x.target:l<=x.target;
    if((o-x.stop)*d<=0){x.status='Stop';x.last=o;}
    else if((o-x.target)*d>=0){x.status='Target';x.last=o;}
    else if(stop){x.status='Stop';x.last=x.stop;if(target)x.ambiguous=true;if(target&&(x.mask&1))j.both=(j.both||0)+1;}
    else if(target){x.status='Target';x.last=x.target;}
    else x.last=c;
  }
  screen(book,t,rows,fo,true);
  for(const gap of book.unavailable||[])if(!j.missing.includes(gap)&&![...closedDates].some(d=>d.slice(5)===gap))j.missing.push(gap);
  syncEnds({items:j.log,sessions:book.sessions});
  for(const x of j.log)if(x.status==='Open'&&x.end&&t>=x.end)x.status='Expired';
  for(const x of j.log)if(x.forecast&&x.status!=='Open')
    resolveML(model,x,x.status==='Target',x.last,x.status,x.ambiguous||x.missing);
  book.history=[];book.board=[];j.count++;
}
// Only hold the shared lock while reading and merging. Never overwrite live state.
function backtestWorker(){
  if(!STORE().getProperty('replayPending'))return;
  const worker=LockService.getUserLock(),lock=LockService.getScriptLock();
  if(!worker.tryLock(100))return;
  try{
    if(!lock.tryLock(500))return;
    let work;
    try{
      const s=loadState();
      if(!s.v14||!s.job||!s.entryV3||!s.filterV6||!s.adaptiveTargetV10||!s.wideV11)return;
      if(!s.job.id){s.job.id=Utilities.getUuid();saveState(s);}
      work={owner:s.owner,job:s.job,queue:[]};
    }finally{lock.releaseLock();}
    const id=work.job.id;
    timed('Backtest slice',()=>advance(work,Date.now()+45000));
    if(!lock.tryLock(2500)){console.log('Live scan busy; retry next tick');return;}
    try{
      const latest=loadState();
      if(!latest.job||latest.job.id!==id||latest.owner!==work.owner)return;
      if(work.job)latest.job=work.job;
      else{
        delete latest.job;
        latest.result=work.result;
        latest.queue.push(...work.queue);
      }
      saveState(latest);
    }finally{lock.releaseLock();}
  }finally{worker.releaseLock();}
}
function advance(s,until){
  const j=s.job;
  if(!j)return;
  // One seed close gives the first trading day a prior setup.
  if(!j.dates.length){
    expectedClose(j.end,true);
    for(let t=j.end;j.dates.length<16;t-=DAY){
      if(weekday(t)&&!closedDates.has(dateIST(t)))j.dates.unshift(t);
    }
    j.end=j.dates[15];
  }
  while(j.dates.length&&Date.now()<until){
    const t=j.dates[0],day=dateIST(t);
    let rows,fo;
    try{
      rows=closeFeed(t);fo=futures(t,true,true);
      if(fo.day!==day)throw Error('Missing F&O');
    }catch(e){
      if((j.retries=(j.retries||0)+1)<3)return;
      s.result='v18 · Incomplete backtest. Cannot verify EQ and F&O reports for '+day+'. '+j.count+'/15 sessions processed. Check the archive or trading calendar and retry /backtest.';
      delete s.job;enqueue(s,s.owner,s.result);return;
    }
    if(!j.seeded){
      screen(j.book,t,rows,fo,true);j.seeded=true;j.first=j.dates[1];
      j.book.board=[];
    }else replayDay(j,t,rows,fo);
    j.dates.shift();j.retries=0;
  }
  if(j.dates.length)return;
  const title='v18 · 15 trading sessions · '+dateIST(j.first)+' to '+dateIST(j.end)+' · next-open proxy';
  const baseLog=j.log.filter(x=>x.mask&1);
  const clean=baseLog.filter(x=>!x.missing);
  const mature=clean.filter(x=>x.end&&x.end<=j.end);
  const hit=mature.filter(x=>x.status==='Target').length;
  const stops=mature.filter(x=>x.status==='Stop').length;
  const right=mature.filter(x=>x.dir*(x.last-x.ref)>0).length;
  s.result=reportStats(title,clean.map(x=>[x.start,x.sym,x.dir,x.status]))+
    '\n'+j.count+' sessions · '+(baseLog.length-clean.length)+' incomplete picks excluded.'+
    (j.missing.length?'\n⚠ Partial. Holiday or unavailable data: '+j.missing.join(', '):'')+
    (mature.length?'\nFull 5-session window available: '+mature.length+'\nTarget hits: '+hit+' ('+(100*hit/mature.length).toFixed(1)+'%)\nStops: '+stops+' · TG / (TG + SL): '+(hit+stops?(100*hit/(hit+stops)).toFixed(1)+'%':'—')+'\nFavourable final marks: '+right+' ('+(100*right/mature.length).toFixed(1)+'%)':'')+
    volStats(j.log.filter(x=>!x.missing&&x.end&&x.end<=j.end))+
    '\nWalk-forward ML · separate daily model, settled base picks only\n'+mlSummary(j.ml)+'\n'+groupReport(j.ml)+
    '\nLower Brier is better. Missing and ambiguous labels excluded from ML.'+
    '\nSkipped setups: '+(j.skipped||0)+' · Both touched: '+(j.both||0)+
    '\nClose signal → next open proxy. Prior range sets SL. Daily OHLC, stop first if ambiguous. Only Net% subtracts estimated costs. Does not simulate intraday alerts.';
  delete s.job;
  s.queue.push([s.owner,'<pre>'+esc(s.result)+'</pre>',Date.now(),'HTML']);
}
// Prior completed sessions only. No extrapolation from partial intraday volume.
const dailyVolumes=new Map();
function volDay(t){
  const key='vol5-'+ist(t).slice(0,10);
  if(dailyVolumes.has(key))return dailyVolumes.get(key);
  let pairs;
  try{pairs=JSON.parse(CacheService.getScriptCache().get(key));}catch(e){}
  if(!pairs){
    pairs=Array.from(closeFeed(t),([sym,b])=>[sym,b[5]]);
    try{CacheService.getScriptCache().put(key,JSON.stringify(pairs),21600);}catch(e){}
  }
  const m=new Map(pairs);dailyVolumes.set(key,m);return m;
}
function volBase(t){
  const days=[];
  for(let i=1;i<=12&&days.length<5;i++){
    const date=t-i*DAY;
    if([0,6].includes(new Date(date+19800000).getUTCDay()))continue;
    try{days.push(volDay(date));}catch(e){continue;}
  }
  return sym=>{
    const v=days.map(m=>m.get(sym));
    return v.length===5&&v.every(x=>x>0)?v.reduce((x,y)=>x+y,0)/5:null;
  };
}
function compactVol(v){
  if(!v)return '—';
  return v>=1e7?(v/1e7).toFixed(2)+'Cr':v>=1e5?(v/1e5).toFixed(2)+'L':v>=1000?(v/1000).toFixed(1)+'K':String(v);
}
function volLabel(x){
  return x.rv?((x.rv>=1.5?'*':'')+x.rv.toFixed(2)+'x'):'—';
}
function volInfo(x){
  return x.vol?'\nShares: '+x.vol+' · Prior 5-session average: '+(x.avg?x.avg.toFixed(0):'—')+' · '+volLabel(x):'';
}
function volumeMask(x){
  const liquid=x.vol>=500000,high=x.rv>=1.5;
  return 1|(liquid?2:0)|(x.rv>=1?4:0)|(high?8:0)|(x.rv>=2?16:0)|(liquid&&high?32:0)|(x.rv&&x.rv<1.5?64:0);
}
function volStats(a){
  const out=['\nSignal-day filters · full windows','Filter       N   TG   Hit%  Gross%    Net%'];
  const names=['All','Vol≥5L','RVOL≥1x','RVOL≥1.5x','RVOL≥2x','5L & ≥1.5x','RVOL<1.5x'];
  for(let i=0;i<names.length;i++){
    const name=names[i],list=a.filter(x=>x.mask&(1<<i));
    const n=list.length,k=list.filter(x=>x.status==='Target').length;
    const avg=list.reduce((v,x)=>v+100*x.dir*(x.last/x.ref-1),0)/n;
    out.push(name.padEnd(11)+String(n).padStart(4)+String(k).padStart(5)+(n?(100*k/n).toFixed(1):'—').padStart(7)+(n?avg.toFixed(2):'—').padStart(8)+(n?(avg-cost16()).toFixed(2):'—').padStart(8));
  }
  out.push('Independent filters on same shortlist. Means per pick. Net uses /costs. Base missing RVOL: '+a.filter(x=>(x.mask&1)&&!x.rv).length);
  return out.join('\n');
}
// Descriptive relative strength: compound daily price moves, including current mark.
const trendDays=new Map();
function historyDays(t){
  const days=[],miss=[];
  for(let i=14;i>0;i--){
    const dt=t-i*DAY,day=ist(dt).slice(0,10);
    if([0,6].includes(new Date(day).getUTCDay()))continue;
    if(trendDays.has(day)){days.push(trendDays.get(day));continue;}
    const key='strength1'+day;
    let a;
    try{a=JSON.parse(CacheService.getScriptCache().get(key));}catch(e){}
    if(!a){
      try{a=Array.from(closeFeed(dt),([sym,b])=>[sym,Math.round(1e8*(b[3]/b[4]-1))]);}
      catch(e){miss.push(day.slice(5));continue;}
      try{CacheService.getScriptCache().put(key,JSON.stringify(a),21600);}catch(e){}
    }
    const daily=new Map(a);trendDays.set(day,daily);days.push(daily);
  }
  return {days,miss};
}
function priorFactors(days,sym){
  const v=days.map(d=>d.get(sym));
  if(v.some(x=>!Number.isFinite(x)))return null;
  const f=v.map(x=>1+x/1e8),prod=a=>a.reduce((p,x)=>p*x,1);
  return [prod(f),prod(f.slice(-4))];
}
function prepareFactors(t){
  warmHistory(t);
  const {days,miss}=historyDays(t),avg=volBase(t);
  if(days.length<6)return;
  const cache=CacheService.getScriptCache(),key='history3-'+dateIST(t),parts={},rows=[];
  const symbols=new Set();
  for(const d of days)for(const sym of d.keys())symbols.add(sym);
  for(const sym of symbols){
    const pair=priorFactors(days,sym);
    rows.push([sym,[avg(sym),...(pair||[])]]);
  }
  let n=0;
  for(let i=0;i<rows.length;i+=400)parts[key+'-'+n++]=JSON.stringify(rows.slice(i,i+400));
  cache.putAll(parts,21600);
  cache.put(key,JSON.stringify({n,count:days.length,miss}),21600);
}
function readFactors(t){
  try{
    const cache=CacheService.getScriptCache(),key='history3-'+dateIST(t),meta=JSON.parse(cache.get(key));
    if(!meta)return null;
    const keys=Array.from({length:meta.n},(_,i)=>key+'-'+i),parts=cache.getAll(keys);
    if(keys.some(k=>!parts[k]))return null;
    return {...meta,map:new Map(keys.flatMap(k=>JSON.parse(parts[k])))};
  }catch(e){return null;}
}
function strength15(s,t,rows,factors){
  const {days,miss}=factors||historyDays(t),count=factors?factors.count:days.length;
  const stats=new Map();
  s.unavailable=miss;
  if(scanRun&&count<6){stage('Insufficient NSE history · '+count+' sessions');throw Error('Insufficient history');}
  if(count>=6)for(const [sym,b] of rows){
    const a=factors?factors.map.get(sym):null;
    const pair=factors?(a&&a.length===3?a.slice(1):null):priorFactors(days,sym);
    if(!pair)continue;
    const [prior,recent]=pair,last=b[3]/b[4];
    stats.set(sym,{prior:100*(prior-1),total:100*(prior*last-1),recent:100*(recent*last-1)});
  }
  if(scanRun&&stats.size<100){stage('Insufficient NSE trend data');throw Error('Insufficient coverage');}
  const values=Array.from(stats.values(),x=>x.total).sort((a,b)=>a-b);
  s.strMeta=ist(t)+' IST · '+(count+1)+' sessions · '+values.length+' EQ'+(miss.length?'\nMissing or holiday: '+miss.join(', '):'');
  for(const x of s.board){
    const r=stats.get(x.sym);
    x.trend=null;
    if(!r||values.length<100)continue;
    let lo=0,hi=values.length;
    while(lo<hi){const mid=(lo+hi)>>1;if(values[mid]<r.total)lo=mid+1;else hi=mid;}
    r.pct=100*lo/values.length;
    r.tag=r.pct>=SCREEN_LIMITS.buy&&r.prior>0&&r.total>0&&r.recent>0?'Strong':
      r.pct<=SCREEN_LIMITS.sell&&r.prior<0&&r.total<0&&r.recent<0?'Weak':'Mixed';
    x.trend=r;
  }
}
function sendStrength(s,uid){
  if(!s.strMeta||!s.board.length)return enqueue(s,uid,'No qualifying rows. Use /top for scan status.');
  for(const d of [1,-1]){
    const a=s.board.filter(x=>x.dir===d);
    const lines=['Symbol      15d%    5s%  Pct Trend'];
    for(const x of a){
      const r=x.trend;
      lines.push(x.sym.padEnd(11)+(r?num(r.total).padStart(6)+' '+num(r.recent).padStart(6)+' '+String(Math.floor(r.pct)).padStart(4)+' '+r.tag:'Incomplete history'));
    }
    const msg=(d===1?'🟢 BUY':'🔴 F&O SELL')+' · '+s.strMeta+'\n'+lines.join('\n')+
      '\n15 calendar days incl. current mark. 5s = five sessions. Pct = % of comparable EQ beaten. Strong/weak requires percentile ≥70 for buys or ≤30 for sells and matching moves over both periods and before today. Spot only.';
    s.queue.push([uid,'<pre>'+esc(msg)+'</pre>',Date.now(),'HTML']);
  }
}
// Only dates with a confirmed NSE feed count toward expiry. The projected
// date is for display and contract selection, never used to retire a pick.
function dateIST(t){return ist(t).slice(0,10);}
function sessionClose(day){return Date.parse(day+'T15:30:00+05:30');}
function weekday(t){return ![0,6].includes(new Date(t+19800000).getUTCDay());}
let closedDates;
let calendarLoaded=false;
function expectedClose(start,preload=false){
  if(!closedDates||(preload&&!calendarLoaded)){
    closedDates=new Set(['2026-11-24','2026-12-25']);
    try{
      const cache=CacheService.getScriptCache(),key='nseDays'+dateIST(Date.now());
      let dates=JSON.parse(cache.get(key));
      if(!dates&&preload){
        const data=JSON.parse(UrlFetchApp.fetch('https://www.nseindia.com/api/holiday-master?type=trading',{timeoutSeconds:4,muteHttpExceptions:true}).getContentText());
        dates=data.CM.map(r=>new Date(r.tradingDate+' 12:00:00 GMT').toISOString().slice(0,10));
        cache.put(key,JSON.stringify(dates),21600);
      }
      calendarLoaded=!!(dates&&dates.length);
      (dates||[]).forEach(day=>closedDates.add(day));
    }catch(e){} // Fall back to weekday estimate. Confirm actual sessions from feed.
  }
  let count=0;
  for(let t=sessionClose(dateIST(start));;t+=DAY){
    if(t>start&&weekday(t)&&!closedDates.has(dateIST(t))&&++count===5)return t;
  }
}
function expiry(x){return x.end||expectedClose(x.start);}
function syncEnds(s){
  const sessions=(s.sessions||[]).map(sessionClose);
  for(const x of [...s.items,...(s.board||[])]){
    const dates=sessions.filter(t=>t>x.start);
    x.end=dates[4]||null;
  }
}
function sessionSeen(s,t){
  const d=dateIST(t);
  s.sessions=Array.from(new Set([...(s.sessions||[]),d])).sort();
  syncEnds(s);
}
function recoverSessions(s,t){
  if(!s.items.length){s.sessions=[];return;}
  const first=Math.min(...s.items.map(x=>x.start));
  s.sessions=(s.sessions||[]).filter(d=>sessionClose(d)>first);
  const seen=new Set(s.sessions);
  for(const x of s.items)for(const stamp of [x.mark,x.start])if(stamp&&weekday(stamp))seen.add(dateIST(stamp));
  if(s.sessionCheck!==dateIST(t)){
    const missing=[];
    for(let u=Math.max(sessionClose(dateIST(first)),sessionClose(dateIST(t))-30*DAY);u<sessionClose(dateIST(t));u+=DAY){
      if(u>first&&weekday(u)&&!seen.has(dateIST(u)))missing.push(u);
    }
    prefetch(missing,false);
    for(const u of missing){
      if(u<=first||!weekday(u)||seen.has(dateIST(u)))continue;
      try{closeFeed(u);seen.add(dateIST(u));}catch(e){}
    }
    s.sessionCheck=dateIST(t);
  }
  s.sessions=Array.from(seen).sort();
  syncEnds(s);
}

// Optional Apps Script check. No network, Telegram, timer or persistent state writes.
function testV14(){
  const check=(ok,label)=>{if(!ok)throw Error('V14 check failed: '+label);};
  const t=Date.parse('2026-12-28T09:30:00+05:30');
  check(cadence(t,false)===1&&cadence(t+8*3600000,false)===5&&cadence(t+8*3600000,true)===1,'cadence');
  const slots=new Set();
  for(let i=0;i<375;i++)slots.add(slot(t+i*60000));
  check(slots.size===13&&!slots.has('')&&slot(t+9*3600000).endsWith(' close'),'scan schedule');
  const x={sym:'TEST',ref:100,dir:1,mark:t,stop:99,target:102,hi:100,lo:98,
    range:2,market:'E',vol:900000,rv:1.2,move:1.2,trend:{pct:80,recent:2}};
  const m=mlModel();
  x.forecast=snapshot(m,x);
  check(x.forecast.p===.5,'initial prediction');
  resolveML(m,x,true,102,'Target');
  resolveML(m,x,true,102,'Target');
  check(m.n===1&&m.loss===.25&&snapshot(m,x).p>.5,'single update');
  x.forecast=snapshot(m,x);
  resolveML(m,x,false,99,'Stop',true);
  check(m.n===1&&m.skip===1,'ambiguous outcome');
  const msg='Base checks passed. Timer installation and real feeds require separate verification.';
  console.log(msg);return msg;
}

// V16 daily research model. The model never changes V15 ranks, stops or entries.
// Cache completed reports separately from the trading state. Missing inputs mean no prediction.
function cost16(){return V16_DATA.cost.reduce((a,b)=>a+b,0)/100;}
function context16(t,metaOnly=false){
  const cache=CacheService.getScriptCache(),key='v16:'+dateIST(t);
  const meta=JSON.parse(cache.get(key));
  if(!meta)return null;
  const keys=Array.from({length:meta.parts},(_,i)=>key+':'+i);
  const parts=cache.getAll(keys);
  if(keys.some(k=>!parts[k])){cache.remove(key);return null;}
  if(!metaOnly)meta.rows=new Map(keys.flatMap(k=>JSON.parse(parts[k])));
  return meta;
}
function index16(t,r){
  if(r.getResponseCode()!==200)throw Error('Index unavailable');
  const [y,m,d]=dateIST(t).split('-'),{data,h}=table(r.getContentText());
  const row=data.find(v=>v[0].trim().toLowerCase()==='nifty 50'&&v[1].trim()===[d,m,y].join('-'));
  const p=row&&Number(row[h.indexOf('CLOSING INDEX VALUE')]);
  if(!(p>0&&Number.isFinite(p)))throw Error('Index close missing');
  return p;
}
function prepare16(t){
  const minute=Math.floor((t+19800000)%DAY/60000);
  if(!weekday(t)||minute<545||minute>920||minute%30<4||minute%30>12)return;
  const key='v16:'+dateIST(t),cache=CacheService.getScriptCache();
  if(cache.get(key)||cache.get(key+'attempt'))return;
  const guard=LockService.getUserLock();
  if(!guard.tryLock(80))return;
  try{
    if(cache.get(key)||cache.get(key+'attempt'))return;
    cache.put(key+'attempt','1',1200);
    expectedClose(t,true);
    if(closedDates.has(dateIST(t)))return;
    const dates=[];
    for(let i=1;i<=30&&dates.length<14;i++){
      const a=t-i*DAY;
      if(weekday(a)&&!closedDates.has(dateIST(a)))dates.unshift(a);
    }
    if(dates.length!==14)return;
    prefetch(dates,false);
    if(!dates.every(a=>reports.has(dateIST(a))))return;
    const nt=[dates[13],dates[12],dates[8]];
    const replies=UrlFetchApp.fetchAll(nt.map(a=>({
      url:'https://archives.nseindia.com/content/indices/ind_close_all_'+dateIST(a).split('-').reverse().join('')+'.csv',
      muteHttpExceptions:true,timeoutSeconds:7
    })));
    const [last,p1,p5]=nt.map((a,i)=>index16(a,replies[i]));
    const groups=new Map(),rows=[];
    for(const [sym,group] of Object.entries(V16_DATA.sector)){
      const series=dates.map(a=>reports.get(dateIST(a)).get(sym));
      if(!series[8]||!series[13])continue;
      const r=100*(series[13][3]/series[8][3]-1);
      const g=groups.get(group)||[0,0];g[0]+=r;g[1]++;groups.set(group,g);
      if(series.every(Boolean))rows.push([sym,series.map(b=>[b[0],b[1],b[2],b[3],b[5]]),r]);
    }
    const selected=[];
    for(const [sym,bars,r] of rows){
      const g=groups.get(V16_DATA.sector[sym]);
      if(g[1]>=3)selected.push([sym,bars,(g[0]-r)/(g[1]-1)]);
    }
    if(!selected.length)return;
    let parts=0;
    for(let i=0;i<selected.length;i+=60)cache.put(key+':'+parts++,JSON.stringify(selected.slice(i,i+60).map(a=>[a[0],a.slice(1)])),21600);
    cache.put(key,JSON.stringify({parts,n1:100*(last/p1-1),n5:100*(last/p5-1),count:selected.length,asof:dateIST(nt[0])}),21600);
  }finally{guard.releaseLock();}
}
function vector16(b,d,n1,n5,sector){
  if(b.length!==15||!b.every(z=>z.length===5&&valid(z)))return null;
  const [o,h,l,c,v]=b[14],prev=b[13][3],po=b[13][0],p2=b[12][3],r=h-l;
  if(r<=0||(c-prev)*d<=0)return null;
  const tr=[];
  for(let i=1;i<15;i++){
    const a=b[i],p=b[i-1][3];
    if(Math.abs(a[3]/p-1)>=.30)return null;
    tr.push(Math.max(a[1]-a[2],Math.abs(a[1]-p),Math.abs(a[2]-p)));
  }
  const avg=a=>a.reduce((s,x)=>s+x,0)/a.length;
  const atr=avg(tr),shape=(h-Math.max(o,c))/r,tail=(Math.min(o,c)-l)/r;
  const engulf=c>o&&prev<po&&o<=prev&&c>=po?1:c<o&&prev>po&&o>=prev&&c<=po?-1:0;
  const seq=c>o&&prev>po&&p2>b[12][0]&&c>prev&&prev>p2?1:c<o&&prev<po&&p2<b[12][0]&&c<prev&&prev<p2?-1:0;
  const last10=b.slice(4,14),rv=v/avg(b.slice(9,14).map(a=>a[4]));
  const values=[100*Math.abs(c/prev-1),d>0?(c-l)/r:(h-c)/r,(c-o)/r,shape,tail,100*(o/prev-1),
    Math.log10(v),Math.min(rv,6),100*atr/c,100*r/c,100*(c/b[9][3]-1),100*(c/b[4][3]-1),
    n5,n1,sector,100*(prev/b[8][3]-1)-sector,engulf,seq,+(tail>.55&&shape<.15),+(shape>.55&&tail<.15),
    avg(tr.slice(-3))/atr,c>Math.max(...last10.map(a=>a[1]))?1:c<Math.min(...last10.map(a=>a[2]))?-1:0];
  return values.every(Number.isFinite)?values:null;
}
function predict16(d,v){
  const m=V16_DATA[d>0?'BUY':'SELL'];
  if(!v||v.length!==m.center.length)return null;
  const z=v.map((a,i)=>Math.max(-4,Math.min(4,(a-m.center[i])/m.scale[i])));
  const dot=w=>z.reduce((s,a,i)=>s+w[i+1]*a,w[0]);
  const p=candleSigmoid(dot(m.p)),ev=dot(m.gross)-cost16();
  return Number.isFinite(p+ev)?{p,ev,pass:p>=.35&&ev>=.10}:null;
}
function score16(x,ctx){
  const a=ctx&&ctx.rows.get(x.sym);
  if(!a)return null;
  const bars=a[0].concat([[x.dayOpen,x.hi,x.lo,x.ref,x.vol]]);
  const v=vector16(bars,x.dir,ctx.n1,ctx.n5,a[1]);
  const f=predict16(x.dir,v);
  if(f)Object.assign(f,{at:x.mark,base:x.forecast.p,atr:v[8],nifty:v[12],rel:v[15],sector:v[14]});
  return f;
}
function settle16(s,x,status,price,skip){
  const f=x.v16;if(!f||f.done||!s.live||!x.logged)return;
  f.done=true;
  const book=s.shadow16||(s.shadow16={}),side=x.dir>0?'BUY':'SELL';
  const m=book[side]||(book[side]={n:0,hit:0,net:0,kept:0,keptNet:0,loss:0,old:0,err:0,skip:0});
  if(skip||!(price>0)||!['Expired','Stop','Target'].includes(status)){m.skip++;return;}
  const y=+(status==='Target'),net=100*x.dir*(price/x.ref-1)-cost16();
  m.n++;m.hit+=y;m.net+=net;m.loss+=(y-f.p)**2;m.old+=(y-f.base)**2;m.err+=Math.abs(f.ev-net);
  if(f.pass){m.kept++;m.keptNet+=net;}
}
function show16(s,cmd,arg){
  const pack=V16_DATA,fmt=n=>Number.isFinite(n)?n.toFixed(3)+'%':'—';
  const label='Daily simulation · Jun 2023–Jun 2026 · mean net per signal · estimated costs '+fmt(cost16());
  if(cmd==='/costs')return 'Illustrative round trip in basis points (100 = 1%)\nBrokerage '+pack.cost[0]+' · charges and taxes '+pack.cost[1]+' · slippage '+pack.cost[2]+' · total '+fmt(cost16())+'\nFixed research estimates. Actual bills and fills may differ. Spot moves only.';
  if(cmd==='/walkforward')return [label,'12 tests of 3 months, each trained on the preceding 2 years. Daily next-open proxy, fixed universe. No historical F&O check.',
    ...pack.metrics.filter(r=>r.side!=='All').map(r=>r.side+' '+r.group+' · '+r.n+' · target '+(r.n?r.hit_pct.toFixed(1)+'%':'—')+' · net '+fmt(r.net_pct)),
    'Matched top halves · '+V16_EQUAL[0].n+' per ranking',
    ...V16_EQUAL.map(a=>a.ranking+' · '+fmt(a.net_pct)),
    'Neither side passed validation. Zero V16 recommendations. /stops /rvol /costs'].join('\n');
  if(cmd==='/stops'||cmd==='/rvol')return [label,cmd==='/stops'?'ATR14 multiple · stop clipped to 1–3%':'RVOL vs prior five sessions · original stop',
    ...V16_SENS.filter(r=>cmd==='/stops'?r.rvol==='all':r.rule==='base'&&r.rvol!=='all').map(r=>(cmd==='/stops'?r.rule:r.rvol)+' · '+r.n+' · TG '+r.hit_pct.toFixed(1)+'% · '+fmt(r.net_pct)),
    'All simulated signals pooled. No live changes.'].join('\n');
  if(cmd==='/paper'){
    const lines=['Settled entry forecasts · identical signals for both models · lower Brier is better'];
    for(const side of ['BUY','SELL']){
      const a=(s.shadow16||{})[side];
      if(!a||!a.n){lines.push(side+' awaiting outcomes · skipped '+(a?a.skip:0));continue;}
      lines.push(side+' '+a.n+' · hit '+mlRate(a.hit,a.n)+' · skipped '+a.skip,
        'Brier V16 '+(a.loss/a.n).toFixed(4)+' / V15 '+(a.old/a.n).toFixed(4)+' · net error (absolute) '+fmt(a.err/a.n),
        'Mean net '+fmt(a.net/a.n)+' · threshold subset '+a.kept+' · '+fmt(a.keptNet/a.kept));
    }
    return lines.concat('Spot estimates only. Ambiguous exits and stale expiries excluded.').join('\n');
  }
  if(cmd==='/edge'){
    const list=s.items.filter(x=>x.v16&&!x.v16.done&&(!arg||x.sym===arg.toUpperCase())).sort((a,b)=>b.v16.ev-a.v16.ev);
    const lines=['Paper only · no approved picks. Frozen entry estimates, NOT current prices. Partial day vs daily training.'];
    for(const x of list.slice(0,10)){
      const f=x.v16;
      lines.push(ist(f.at)+' IST '+x.sym+' '+(x.dir>0?'BUY':'SELL')+' · TG '+(f.p*100).toFixed(1)+'% · expected net '+fmt(f.ev));
      if(arg)lines.push('ATR '+fmt(f.atr)+' · prior 5 sessions Nifty '+fmt(f.nifty)+' · sector '+fmt(f.sector)+' · relative '+fmt(f.rel));
    }
    return lines.concat(list.length?'Up to 10 · /edge SYMBOL':'No covered active signals. /v16').join('\n');
  }
  return ['V16 · daily research only · V15 ranking retained','No validated V16 picks. Scheduled tables '+(s.quiet?'muted':s.alerts?'enabled':'disabled'),
    'Refit through '+pack.end+' · BUY '+pack.BUY.n+' · SELL '+pack.SELL.n+' · '+Object.keys(pack.sector).length+' mapped stocks',
    s.v16Status||'Awaiting an intraday scan. Scores require 14 prior reports and Nifty closes.',
    '/edge /paper /walkforward /costs /stops /rvol','V15 /ml continues learning. V16 coefficients stay fixed until retraining.'].join('\n');
}
function testV16(){
  testV15();
  for(const e of V16_CHECK){
    const v=vector16(e.bars,e.side,e.n1,e.n5,e.peer),f=predict16(e.side,v);
    if(!f||v.some((a,i)=>Math.abs(a-e.x[i])>1e-7)||Math.abs(f.p-e.p)>1e-7||Math.abs(f.ev-e.ev)>1e-7)throw Error('V16 feature or prediction mismatch');
  }
  const x={v16:{base:.5,p:.4,ev:.15,pass:true},ref:100,dir:1,logged:true},s={live:[]};
  settle16(s,x,'Target',102,false);settle16(s,x,'Target',102,false);
  if(s.shadow16.BUY.n!==1||Math.abs(s.shadow16.BUY.net-2+cost16())>1e-8)throw Error('V16 settlement mismatch');
  console.log('V16 offline checks passed. Use /v16 and /paper. No timer change required.');
}

const V16_EQUAL=[{"side":"All","ranking":"V15 rule proxy","n":9117,"hits":3509,"both":262,"hit_pct":38.4885378962,"gross_pct":-0.1203085594,"net_pct":-0.4603085594,"net50_pct":-0.6203085594},{"side":"All","ranking":"V16 target probability","n":9117,"hits":3574,"both":329,"hit_pct":39.2014917188,"gross_pct":-0.1056746425,"net_pct":-0.4456746425,"net50_pct":-0.6056746425},{"side":"All","ranking":"V16 expected net","n":9117,"hits":3439,"both":324,"hit_pct":37.720741472,"gross_pct":-0.0924091271,"net_pct":-0.4324091271,"net50_pct":-0.5924091271}];
const V16_DATA={"fields": ["move", "loc", "body", "upper", "lower", "gap", "vol", "rvol", "atr_pct", "range_pct", "mom5", "mom10", "nifty5", "nifty1", "sector5", "relative5", "engulf", "continuation", "hammer", "star", "contraction", "breakout"], "sector": {"360ONE": "Financial Services", "AADHARHFC": "Financial Services", "AARTIIND": "Chemicals", "AAVAS": "Financial Services", "ABB": "Capital Goods", "ABBOTINDIA": "Healthcare", "ABCAPITAL": "Financial Services", "ABDL": "Fast Moving Consumer Goods", "ABREL": "Realty", "ABSLAMC": "Financial Services", "ACC": "Construction Materials", "ACE": "Capital Goods", "ACMESOLAR": "Power", "ACUTAAS": "Healthcare", "ADANIENSOL": "Power", "ADANIENT": "Metals & Mining", "ADANIGREEN": "Power", "ADANIPORTS": "Services", "ADANIPOWER": "Power", "AEGISLOG": "Oil Gas & Consumable Fuels", "AEGISVOPAK": "Oil Gas & Consumable Fuels", "AFCONS": "Construction", "AFFLE": "Information Technology", "AIAENG": "Capital Goods", "AIIL": "Financial Services", "AJANTPHARM": "Healthcare", "ALKEM": "Healthcare", "AMBER": "Consumer Durables", "AMBUJACEM": "Construction Materials", "ANANDRATHI": "Financial Services", "ANANTRAJ": "Realty", "ANGELONE": "Financial Services", "ANTHEM": "Healthcare", "ANURAS": "Chemicals", "APARINDS": "Capital Goods", "APLAPOLLO": "Capital Goods", "APOLLOHOSP": "Healthcare", "APOLLOTYRE": "Automobile and Auto Components", "APTUS": "Financial Services", "ARE&M": "Automobile and Auto Components", "ASAHIINDIA": "Automobile and Auto Components", "ASHOKLEY": "Capital Goods", "ASIANPAINT": "Consumer Durables", "ASTERDM": "Healthcare", "ASTRAL": "Capital Goods", "ATGL": "Oil Gas & Consumable Fuels", "ATHERENERG": "Automobile and Auto Components", "ATUL": "Chemicals", "AUBANK": "Financial Services", "AUROPHARMA": "Healthcare", "AWL": "Fast Moving Consumer Goods", "AXISBANK": "Financial Services", "BAJAJ-AUTO": "Automobile and Auto Components", "BAJAJFINSV": "Financial Services", "BAJAJHFL": "Financial Services", "BAJAJHLDNG": "Financial Services", "BAJFINANCE": "Financial Services", "BALKRISIND": "Automobile and Auto Components", "BALRAMCHIN": "Fast Moving Consumer Goods", "BANDHANBNK": "Financial Services", "BANKBARODA": "Financial Services", "BANKINDIA": "Financial Services", "BATAINDIA": "Consumer Durables", "BDL": "Capital Goods", "BEL": "Capital Goods", "BELRISE": "Automobile and Auto Components", "BEML": "Capital Goods", "BERGEPAINT": "Consumer Durables", "BHARATFORG": "Automobile and Auto Components", "BHARTIARTL": "Telecommunication", "BHARTIHEXA": "Telecommunication", "BHEL": "Capital Goods", "BIOCON": "Healthcare", "BLS": "Consumer Services", "BLUESTARCO": "Consumer Durables", "BOSCHLTD": "Automobile and Auto Components", "BPCL": "Oil Gas & Consumable Fuels", "BRIGADE": "Realty", "BRITANNIA": "Fast Moving Consumer Goods", "BSE": "Financial Services", "BSOFT": "Information Technology", "CAMS": "Financial Services", "CANBK": "Financial Services", "CANFINHOME": "Financial Services", "CANHLIFE": "Financial Services", "CAPLIPOINT": "Healthcare", "CARBORUNIV": "Capital Goods", "CARTRADE": "Consumer Services", "CASTROLIND": "Oil Gas & Consumable Fuels", "CCL": "Fast Moving Consumer Goods", "CDSL": "Financial Services", "CEATLTD": "Automobile and Auto Components", "CEMPRO": "Construction", "CENTRALBK": "Financial Services", "CESC": "Power", "CGCL": "Financial Services", "CGPOWER": "Capital Goods", "CHAMBLFERT": "Chemicals", "CHENNPETRO": "Oil Gas & Consumable Fuels", "CHOICEIN": "Financial Services", "CHOLAFIN": "Financial Services", "CHOLAHLDNG": "Financial Services", "CIEINDIA": "Automobile and Auto Components", "CIPLA": "Healthcare", "CLEAN": "Chemicals", "COALINDIA": "Oil Gas & Consumable Fuels", "COCHINSHIP": "Capital Goods", "COFORGE": "Information Technology", "COHANCE": "Healthcare", "COLPAL": "Fast Moving Consumer Goods", "CONCOR": "Services", "CONCORDBIO": "Healthcare", "COROMANDEL": "Chemicals", "CPPLUS": "Capital Goods", "CRAFTSMAN": "Automobile and Auto Components", "CREDITACC": "Financial Services", "CRISIL": "Financial Services", "CROMPTON": "Consumer Durables", "CUB": "Financial Services", "CUMMINSIND": "Capital Goods", "CYIENT": "Information Technology", "DABUR": "Fast Moving Consumer Goods", "DALBHARAT": "Construction Materials", "DATAPATTNS": "Capital Goods", "DEEPAKFERT": "Chemicals", "DEEPAKNTR": "Chemicals", "DELHIVERY": "Services", "DEVYANI": "Consumer Services", "DIVISLAB": "Healthcare", "DIXON": "Consumer Durables", "DLF": "Realty", "DMART": "Consumer Services", "DOMS": "Fast Moving Consumer Goods", "DRREDDY": "Healthcare", "ECLERX": "Services", "EICHERMOT": "Automobile and Auto Components", "EIDPARRY": "Fast Moving Consumer Goods", "EIHOTEL": "Consumer Services", "ELECON": "Capital Goods", "ELGIEQUIP": "Capital Goods", "EMAMILTD": "Fast Moving Consumer Goods", "EMCURE": "Healthcare", "EMMVEE": "Capital Goods", "ENDURANCE": "Automobile and Auto Components", "ENGINERSIN": "Construction", "ENRIN": "Capital Goods", "ESCORTS": "Capital Goods", "ETERNAL": "Consumer Services", "EXIDEIND": "Automobile and Auto Components", "FACT": "Chemicals", "FEDERALBNK": "Financial Services", "FINCABLES": "Capital Goods", "FIRSTCRY": "Consumer Services", "FIVESTAR": "Financial Services", "FLUOROCHEM": "Chemicals", "FORCEMOT": "Automobile and Auto Components", "FORTIS": "Healthcare", "FSL": "Services", "GABRIEL": "Automobile and Auto Components", "GAIL": "Oil Gas & Consumable Fuels", "GALLANTT": "Capital Goods", "GESHIP": "Services", "GICRE": "Financial Services", "GILLETTE": "Fast Moving Consumer Goods", "GLAND": "Healthcare", "GLAXO": "Healthcare", "GLENMARK": "Healthcare", "GMDCLTD": "Metals & Mining", "GMRAIRPORT": "Services", "GODFRYPHLP": "Fast Moving Consumer Goods", "GODREJCP": "Fast Moving Consumer Goods", "GODREJIND": "Diversified", "GODREJPROP": "Realty", "GPIL": "Capital Goods", "GRANULES": "Healthcare", "GRAPHITE": "Capital Goods", "GRASIM": "Construction Materials", "GRAVITA": "Metals & Mining", "GROWW": "Financial Services", "GRSE": "Capital Goods", "GVT&D": "Capital Goods", "HAL": "Capital Goods", "HAVELLS": "Consumer Durables", "HBLENGINE": "Capital Goods", "HCLTECH": "Information Technology", "HDBFS": "Financial Services", "HDFCAMC": "Financial Services", "HDFCBANK": "Financial Services", "HDFCLIFE": "Financial Services", "HEROMOTOCO": "Automobile and Auto Components", "HEXT": "Information Technology", "HFCL": "Telecommunication", "HINDALCO": "Metals & Mining", "HINDCOPPER": "Metals & Mining", "HINDPETRO": "Oil Gas & Consumable Fuels", "HINDUNILVR": "Fast Moving Consumer Goods", "HINDZINC": "Metals & Mining", "HOMEFIRST": "Financial Services", "HONASA": "Fast Moving Consumer Goods", "HONAUT": "Capital Goods", "HSCL": "Chemicals", "HUDCO": "Financial Services", "HYUNDAI": "Automobile and Auto Components", "ICICIAMC": "Financial Services", "ICICIBANK": "Financial Services", "ICICIGI": "Financial Services", "IDBI": "Financial Services", "IDEA": "Telecommunication", "IDFCFIRSTB": "Financial Services", "IEX": "Financial Services", "IFCI": "Financial Services", "IGIL": "Services", "IGL": "Oil Gas & Consumable Fuels", "IIFL": "Financial Services", "IKS": "Information Technology", "INDHOTEL": "Consumer Services", "INDIACEM": "Construction Materials", "INDIAMART": "Consumer Services", "INDIANB": "Financial Services", "INDIGO": "Services", "INDUSINDBK": "Financial Services", "INDUSTOWER": "Telecommunication", "INFY": "Information Technology", "INOXWIND": "Capital Goods", "INTELLECT": "Information Technology", "IOB": "Financial Services", "IOC": "Oil Gas & Consumable Fuels", "IPCALAB": "Healthcare", "IRB": "Construction", "IRCON": "Construction", "IRCTC": "Consumer Services", "IREDA": "Financial Services", "IRFC": "Financial Services", "ITC": "Fast Moving Consumer Goods", "ITCHOTELS": "Consumer Services", "ITI": "Telecommunication", "J&KBANK": "Financial Services", "JAINREC": "Metals & Mining", "JBMA": "Automobile and Auto Components", "JINDALSAW": "Capital Goods", "JINDALSTEL": "Metals & Mining", "JIOFIN": "Financial Services", "JKCEMENT": "Construction Materials", "JKTYRE": "Automobile and Auto Components", "JMFINANCIL": "Financial Services", "JPPOWER": "Power", "JSL": "Metals & Mining", "JSWCEMENT": "Construction Materials", "JSWENERGY": "Power", "JSWINFRA": "Services", "JSWSTEEL": "Metals & Mining", "JUBLFOOD": "Consumer Services", "JUBLINGREA": "Chemicals", "JWL": "Capital Goods", "JYOTICNC": "Capital Goods", "KAJARIACER": "Consumer Durables", "KALYANKJIL": "Consumer Durables", "KARURVYSYA": "Financial Services", "KAYNES": "Capital Goods", "KEC": "Construction", "KEI": "Capital Goods", "KFINTECH": "Financial Services", "KIMS": "Healthcare", "KIRLOSENG": "Capital Goods", "KOTAKBANK": "Financial Services", "KPIL": "Construction", "KPITTECH": "Information Technology", "KPRMILL": "Textiles", "LALPATHLAB": "Healthcare", "LAURUSLABS": "Healthcare", "LEMONTREE": "Consumer Services", "LENSKART": "Consumer Services", "LGEINDIA": "Consumer Durables", "LICHSGFIN": "Financial Services", "LICI": "Financial Services", "LINDEINDIA": "Chemicals", "LLOYDSME": "Metals & Mining", "LODHA": "Realty", "LT": "Construction", "LTF": "Financial Services", "LTFOODS": "Fast Moving Consumer Goods", "LTM": "Information Technology", "LTTS": "Information Technology", "LUPIN": "Healthcare", "M&M": "Automobile and Auto Components", "M&MFIN": "Financial Services", "MAHABANK": "Financial Services", "MANAPPURAM": "Financial Services", "MANKIND": "Healthcare", "MARICO": "Fast Moving Consumer Goods", "MARUTI": "Automobile and Auto Components", "MAXHEALTH": "Healthcare", "MAZDOCK": "Capital Goods", "MCX": "Financial Services", "MEDANTA": "Healthcare", "MEESHO": "Consumer Services", "MFSL": "Financial Services", "MGL": "Oil Gas & Consumable Fuels", "MINDACORP": "Automobile and Auto Components", "MMTC": "Services", "MOTHERSON": "Automobile and Auto Components", "MOTILALOFS": "Financial Services", "MPHASIS": "Information Technology", "MRF": "Automobile and Auto Components", "MRPL": "Oil Gas & Consumable Fuels", "MSUMI": "Automobile and Auto Components", "MUTHOOTFIN": "Financial Services", "NAM-INDIA": "Financial Services", "NATCOPHARM": "Healthcare", "NATIONALUM": "Metals & Mining", "NAUKRI": "Consumer Services", "NAVA": "Power", "NAVINFLUOR": "Chemicals", "NBCC": "Construction", "NCC": "Construction", "NESTLEIND": "Fast Moving Consumer Goods", "NETWEB": "Information Technology", "NEULANDLAB": "Healthcare", "NH": "Healthcare", "NHPC": "Power", "NIACL": "Financial Services", "NLCINDIA": "Power", "NMDC": "Metals & Mining", "NSLNISP": "Metals & Mining", "NTPC": "Power", "NTPCGREEN": "Power", "NUVAMA": "Financial Services", "NUVOCO": "Construction Materials", "NYKAA": "Consumer Services", "OBEROIRLTY": "Realty", "OFSS": "Information Technology", "OIL": "Oil Gas & Consumable Fuels", "OLAELEC": "Automobile and Auto Components", "OLECTRA": "Automobile and Auto Components", "ONESOURCE": "Healthcare", "ONGC": "Oil Gas & Consumable Fuels", "PAGEIND": "Textiles", "PARADEEP": "Chemicals", "PATANJALI": "Fast Moving Consumer Goods", "PAYTM": "Financial Services", "PCBL": "Chemicals", "PERSISTENT": "Information Technology", "PETRONET": "Oil Gas & Consumable Fuels", "PFC": "Financial Services", "PGEL": "Consumer Durables", "PHOENIXLTD": "Realty", "PIDILITIND": "Chemicals", "PIIND": "Chemicals", "PINELABS": "Financial Services", "PIRAMALFIN": "Financial Services", "PNB": "Financial Services", "PNBHOUSING": "Financial Services", "POLICYBZR": "Financial Services", "POLYCAB": "Capital Goods", "POLYMED": "Healthcare", "POONAWALLA": "Financial Services", "POWERGRID": "Power", "POWERINDIA": "Capital Goods", "PPLPHARMA": "Healthcare", "PREMIERENE": "Capital Goods", "PRESTIGE": "Realty", "PTCIL": "Capital Goods", "PVRINOX": "Media Entertainment & Publication", "PWL": "Consumer Services", "RADICO": "Fast Moving Consumer Goods", "RAILTEL": "Telecommunication", "RAINBOW": "Healthcare", "RAMCOCEM": "Construction Materials", "RBLBANK": "Financial Services", "RECLTD": "Financial Services", "REDINGTON": "Services", "RELIANCE": "Oil Gas & Consumable Fuels", "RHIM": "Capital Goods", "RITES": "Construction", "RKFORGE": "Automobile and Auto Components", "RPOWER": "Power", "RRKABEL": "Capital Goods", "RVNL": "Construction", "SAGILITY": "Information Technology", "SAIL": "Metals & Mining", "SAILIFE": "Healthcare", "SAMMAANCAP": "Financial Services", "SARDAEN": "Metals & Mining", "SBICARD": "Financial Services", "SBILIFE": "Financial Services", "SBIN": "Financial Services", "SCHAEFFLER": "Automobile and Auto Components", "SCHNEIDER": "Capital Goods", "SCI": "Services", "SHREECEM": "Construction Materials", "SHRIRAMFIN": "Financial Services", "SHYAMMETL": "Capital Goods", "SIEMENS": "Capital Goods", "SIGNATURE": "Realty", "SJVN": "Power", "SOBHA": "Realty", "SOLARINDS": "Chemicals", "SONACOMS": "Automobile and Auto Components", "SRF": "Chemicals", "STARHEALTH": "Financial Services", "SUMICHEM": "Chemicals", "SUNDARMFIN": "Financial Services", "SUNPHARMA": "Healthcare", "SUNTV": "Media Entertainment & Publication", "SUPREMEIND": "Capital Goods", "SUZLON": "Capital Goods", "SWANCORP": "Chemicals", "SWIGGY": "Consumer Services", "SYNGENE": "Healthcare", "SYRMA": "Capital Goods", "TARIL": "Capital Goods", "TATACAP": "Financial Services", "TATACHEM": "Chemicals", "TATACOMM": "Telecommunication", "TATACONSUM": "Fast Moving Consumer Goods", "TATAELXSI": "Information Technology", "TATAINVEST": "Financial Services", "TATAPOWER": "Power", "TATASTEEL": "Metals & Mining", "TATATECH": "Information Technology", "TBOTEK": "Consumer Services", "TCS": "Information Technology", "TECHM": "Information Technology", "TECHNOE": "Construction", "TEGA": "Capital Goods", "TEJASNET": "Telecommunication", "TENNIND": "Automobile and Auto Components", "THERMAX": "Capital Goods", "TIINDIA": "Automobile and Auto Components", "TIMKEN": "Capital Goods", "TITAGARH": "Capital Goods", "TITAN": "Consumer Durables", "TMCV": "Capital Goods", "TMPV": "Automobile and Auto Components", "TORNTPHARM": "Healthcare", "TORNTPOWER": "Power", "TRENT": "Consumer Services", "TRIDENT": "Textiles", "TRITURBINE": "Capital Goods", "TTML": "Telecommunication", "TVSMOTOR": "Automobile and Auto Components", "UBL": "Fast Moving Consumer Goods", "UCOBANK": "Financial Services", "ULTRACEMCO": "Construction Materials", "UNIONBANK": "Financial Services", "UNITDSPR": "Fast Moving Consumer Goods", "UNOMINDA": "Automobile and Auto Components", "UPL": "Chemicals", "URBANCO": "Consumer Services", "USHAMART": "Capital Goods", "UTIAMC": "Financial Services", "VBL": "Fast Moving Consumer Goods", "VEDL": "Metals & Mining", "VIJAYA": "Healthcare", "VMM": "Consumer Services", "VOLTAS": "Consumer Durables", "VTL": "Textiles", "WAAREEENER": "Capital Goods", "WELCORP": "Capital Goods", "WELSPUNLIV": "Textiles", "WHIRLPOOL": "Consumer Durables", "WIPRO": "Information Technology", "WOCKPHARMA": "Healthcare", "YESBANK": "Financial Services", "ZEEL": "Media Entertainment & Publication", "ZENSARTECH": "Information Technology", "ZENTEC": "Capital Goods", "ZFCVINDIA": "Automobile and Auto Components", "ZYDUSLIFE": "Healthcare", "ZYDUSWELL": "Fast Moving Consumer Goods"}, "cost": [2, 22, 10], "gates": {"BUY": {"wins": 0, "pass_daily": false, "brier": 0.22649188221559224, "prior_brier": 0.22616157389567995}, "SELL": {"wins": 0, "pass_daily": false, "brier": 0.24436511211653758, "prior_brier": 0.24296533254665653}}, "end": "2026-06-09", "metrics": [{"side": "BUY", "group": "V15-style", "n": 9031, "hits": 3117, "both": 336, "hit_pct": 34.514450227, "gross_pct": -0.2383475787, "net_pct": -0.5783475787, "net50_pct": -0.7383475787}, {"side": "BUY", "group": "V16 candidate", "n": 0, "hits": 0, "both": 0, "hit_pct": null, "gross_pct": null, "net_pct": null, "net50_pct": null}, {"side": "SELL", "group": "V15-style", "n": 9626, "hits": 3937, "both": 310, "hit_pct": 40.8996467899, "gross_pct": 0.009680345, "net_pct": -0.330319655, "net50_pct": -0.490319655}, {"side": "SELL", "group": "V16 candidate", "n": 236, "hits": 100, "both": 9, "hit_pct": 42.3728813559, "gross_pct": 6.90956e-05, "net_pct": -0.3399309044, "net50_pct": -0.4999309044}, {"side": "All", "group": "V15-style", "n": 18657, "hits": 7054, "both": 646, "hit_pct": 37.8088653052, "gross_pct": -0.1103786237, "net_pct": -0.4503786237, "net50_pct": -0.6103786237}, {"side": "All", "group": "V16 candidate", "n": 236, "hits": 100, "both": 9, "hit_pct": 42.3728813559, "gross_pct": 6.90956e-05, "net_pct": -0.3399309044, "net50_pct": -0.4999309044}], "BUY": {"center": [2.1607239723021854, 0.8503060450816696, 0.5921228076499608, 0.1496939549183304, 0.2581832374317088, 0.13288393205015572, 6.089344728709655, 1.1910387748386606, 3.1695088467524366, 3.3515377317376998, 5.686128457161785, 8.77324907453027, 0.4041456148854681, 0.12512739490067804, 1.2227123222046432, 2.899372209233646, 0.11448362720403023, 0.3230478589420655, 0.044836272040302265, 0.0, 1.0681191274909496, 0.5240554156171284], "scale": [0.8870630766998585, 0.05579491527118406, 0.19652761894028453, 0.05579491527118406, 0.1887512950615305, 0.7211979776043083, 0.7449876374034766, 0.7782426673986093, 0.9637356262038158, 1.2539829671966842, 4.075041043931822, 5.395541897234525, 1.8497000913277821, 0.8273055977145943, 3.01282828109228, 4.0469622659193645, 0.3183977485885207, 0.4676408234692656, 0.20694439047683869, 1.0, 0.27096016381214993, 0.49942100174050263], "p": [-0.6430808821575922, 0.09712280284020229, -0.006606921838047393, -0.01816181892056042, 0.006606921838047995, 0.016957056548309483, -0.057445580408899084, -0.002350094718422941, -0.02106157450070148, 0.09116985348204718, 0.057542415657083394, 0.00442175517779132, -0.03618890645678803, -0.008000056430945044, 0.08220728727670269, 0.016234735464377363, 0.016097351580405837, -0.0020461893284020594, 0.03177875032101116, 0.021933441349848377, 0.0, 0.01895122969983614, -0.04493902784303723], "gross": [-0.20244070209337459, 0.0016020063390064657, 0.0035003390461630533, 0.002471152177165276, -0.00350033904616181, -0.0015382598186763213, -0.03364911612008743, -0.005716374516991778, -0.03329170749848423, 0.03652669302572795, 0.013406054565868417, -0.023457133862191077, -0.04245204682339067, -0.0042047445627161305, 0.10411852384674718, 0.02643688720512853, 0.030353727996668974, -0.024473840007226272, 0.019904830507058126, 0.014440119375361141, 0.0, 0.020550454152470553, -0.03247420193664494], "n": 7940, "prior": 0.34571788413098237}, "SELL": {"center": [2.039876189214027, 0.8587195642202975, -0.6581065703261555, 0.20061299389414206, 0.14128043577970248, 0.12799920074235324, 5.928553204053511, 1.0493754021389279, 3.5063378957378264, 3.388814287397137, -4.972314409779226, -7.476913753331478, -0.23610364379372703, -0.04400865537804114, -0.5836198375800766, -2.9132554643034054, -0.15692677896184257, -0.4037469920935029, 0.0, 0.030938466827088347, 0.9791347099852071, -0.518563080096253], "scale": [0.86412036316363, 0.05301990417767042, 0.17815242542474907, 0.17289195724305115, 0.05301990417767042, 0.6412551510042545, 0.7347384112881109, 0.7156408728282824, 1.2258601704021583, 1.2806829553324925, 3.3699808707118395, 4.136388439120306, 1.5910707429746018, 0.7773109123759604, 2.670465589302606, 3.3394279073281266, 0.36373172119916014, 0.4906478966315374, 1.0, 0.1731510268449988, 0.24774076661093714, 0.49965529323458596], "p": [-0.2695214560423348, 0.07259886752666712, 0.026421177277530593, 0.026739539608391347, 0.035655574856068704, -0.026421177277530218, 0.0596716260068508, -0.05953224932803135, -0.025129134585223225, 0.1145686907915168, -0.10965815389446572, -0.058769021841833, 0.09323746652643451, -0.10712448907947669, 0.05837457991700437, 0.09762938285137614, 0.05374609553190897, -0.07584552619613645, -0.032312608312105286, 0.0, -0.011413509310049134, 0.03688945646615848, -0.0055289332870782065], "gross": [0.09462950807458104, -0.0054596410194013715, 0.028863895478666142, 0.007224310074563846, 0.01629566452484795, -0.028863895478667388, 0.02771802710048495, -0.054021917243385946, -0.00064648495868959, 0.08055785560211903, -0.13665924777689561, -0.08064610387948129, 0.11614736427120197, -0.09728865343174087, 0.05280124977721995, 0.10781660992895933, 0.05928787005801039, -0.07601166167215274, -0.032449937645532244, 0.0, -0.021558125033042556, 0.02630696166891317, -0.00754612695608895], "n": 11636, "prior": 0.43374011687865244}};
const V16_SENS=[{"side":"All","rule":"base","rvol":"all","n":18657,"hits":7054,"both":646,"hit_pct":37.8088653052,"gross_pct":-0.1103786237,"net_pct":-0.4503786237,"net50_pct":-0.6103786237},{"side":"All","rule":"base","rvol":"<0.5","n":1911,"hits":717,"both":99,"hit_pct":37.5196232339,"gross_pct":-0.1075311405,"net_pct":-0.4475311405,"net50_pct":-0.6075311405},{"side":"All","rule":"base","rvol":"0.5-1","n":7348,"hits":2832,"both":279,"hit_pct":38.5410996189,"gross_pct":-0.0782671774,"net_pct":-0.4182671774,"net50_pct":-0.5782671774},{"side":"All","rule":"base","rvol":"1-1.5","n":5053,"hits":1908,"both":163,"hit_pct":37.7597466851,"gross_pct":-0.1105576289,"net_pct":-0.4505576289,"net50_pct":-0.6105576289},{"side":"All","rule":"base","rvol":"1.5-2","n":2253,"hits":824,"both":63,"hit_pct":36.5734576121,"gross_pct":-0.1729585923,"net_pct":-0.5129585923,"net50_pct":-0.6729585923},{"side":"All","rule":"base","rvol":"2+","n":2092,"hits":773,"both":42,"hit_pct":36.9502868069,"gross_pct":-0.1579404139,"net_pct":-0.4979404139,"net50_pct":-0.6579404139},{"side":"All","rule":"0.75","rvol":"all","n":18657,"hits":7299,"both":228,"hit_pct":39.1220453449,"gross_pct":-0.0477623054,"net_pct":-0.3877623054,"net50_pct":-0.5477623054},{"side":"All","rule":"1.0","rvol":"all","n":18657,"hits":6742,"both":134,"hit_pct":36.1365707241,"gross_pct":-0.0399616356,"net_pct":-0.3799616356,"net50_pct":-0.5399616356},{"side":"All","rule":"1.25","rvol":"all","n":18657,"hits":6388,"both":116,"hit_pct":34.2391595648,"gross_pct":-0.0419530794,"net_pct":-0.3819530794,"net50_pct":-0.5419530794}];
// Frozen synthetic inputs and expected outputs for offline regression checks.
const V16_CHECK=[{"d":1,"side":1,"bars":[[100,101.6,99.55,100.8,100000],[100.90902968936552,102.14127153406004,100.45902968936552,101.34127153406004,100800],[101.27650819877798,102.07650819877797,100.49359072954026,100.94359072954026,101600],[101.0587840056419,101.8587840056419,99.81679000836154,100.26679000836154,102400],[100.75023825328445,101.55023825328445,99.77732335659356,100.22732335659356,103200],[100.92875300773579,101.95568275610637,100.47875300773579,101.15568275610637,104000],[101.72440915126076,103.29254538058105,101.27440915126076,102.49254538058105,104800],[102.69989061910314,104.10301242257779,102.24989061910314,103.3030124225778,105600],[103.25255077263637,104.05255077263637,102.68615074558947,103.13615074558948,106400],[103.16848293966922,103.96848293966922,101.98957873016147,102.43957873016147,107200],[102.81918522237744,103.61918522237744,101.69792799911627,102.14792799911628,108000],[102.8200068554145,103.62354741380494,102.3700068554145,102.82354741380495,108800],[103.4643989573997,104.93948212438569,103.01439895739969,104.1394821243857,109600],[104.45411692577865,105.9800743509388,104.00411692577865,105.18007435093881,110400],[105.17342514898641,108.47342514898641,104.72342514898641,107.67342514898641,111200]],"n1":0.3,"n5":0.4,"sector":1,"peer":1,"x":[2.370554321656404,0.7866666666666674,0.6666666666666666,0.21333333333333257,0.12000000000000076,-0.006321731557457078,5.046104787246039,1.0220588235294117,1.816503734571339,3.4827535158384446,5.109203379888494,7.429213454998451,0.4,0.3,1,0.981772240454438,0,1,0,0,1.3364563724768026,1],"p":0.3334823402206753,"ev":-0.5326668131729356},{"d":-1,"side":-1,"bars":[[105.58902968936553,106.82127153406005,105.13902968936553,106.02127153406005,111000],[105.31650819877798,106.91650819877798,104.86650819877798,106.11650819877798,111800],[104.4587840056419,105.69102585033642,104.0087840056419,104.89102585033642,112600],[103.51023825328446,104.31023825328445,102.72732078404674,103.17732078404674,113400],[103.0487530077358,103.8487530077358,101.80675901045544,102.25675901045544,114200],[103.20440915126076,104.00440915126076,102.23149425456987,102.68149425456987,115000],[103.53989061910315,104.56682036747372,103.08989061910314,103.76682036747373,115800],[103.45255077263637,105.02068700195666,103.00255077263637,104.22068700195666,116600],[102.72848293966922,104.13160474314387,102.27848293966922,103.33160474314387,117400],[101.73918522237744,102.53918522237744,101.17278519533055,101.62278519533055,118200],[101.1000068554145,101.9000068554145,99.92110264590676,100.37110264590676,119000],[101.1043989573997,101.90439895739969,99.98314173413853,100.43314173413853,119800],[101.45411692577865,102.25765748416909,101.00411692577865,101.45765748416909,120600],[101.53342514898641,103.0085083159724,101.08342514898641,102.20850831597241,121400],[100.97520148810997,101.77520148810997,98.02520148810997,98.47520148810997,122200]],"n1":-0.3,"n5":0.30000000000000004,"sector":0.8,"peer":0.8,"x":[3.652638013580145,0.8799999999999992,-0.6666666666666666,0.21333333333333257,0.12000000000000076,-1.2066576923808858,5.087071205906535,1.020033388981636,2.174143542915139,3.80806532338274,-3.0973208431264387,-3.698100310375385,0.30000000000000004,-0.3,0.8,-1.8868856919073245,0,0,0,0,1.2350824408966528,-1],"p":0.4313271213451529,"ev":-0.29565915156873845}];

// V17 research extension. No additional network calls, tokens, orders or timers.
// Frozen two-year models and a separate live calibration experiment.
function vector17(b,d,n1,n5,sector){
  const a=vector16(b,d,n1,n5,sector);
  if(!a)return null;
  const closes=b.map(row=>row[3]),c=closes[14];
  const mean=x=>x.reduce((v,y)=>v+y,0)/x.length;
  let gain=0,abs=0,fast=closes[0],slow=fast,signal=0;
  const ups=[],dns=[],dx=[];
  for(let i=1;i<15;i++){
    const diff=closes[i]-closes[i-1];
    gain+=Math.max(0,diff);abs+=Math.abs(diff);
    fast+=(closes[i]-fast)/3;slow+=(closes[i]-slow)*2/11;signal+=.4*(fast-slow-signal);
    const u=b[i][1]-b[i-1][1],v=b[i-1][2]-b[i][2];
    ups.push(u>v&&u>0?u:0);dns.push(v>u&&v>0?v:0);
    if(i>=8){
      const x=mean(ups.slice(-7)),y=mean(dns.slice(-7));
      dx.push(x+y?100*Math.abs(x-y)/(x+y):0);
    }
  }
  const recent=closes.slice(1),avg=mean(recent),sd=Math.sqrt(mean(recent.map(x=>(x-avg)**2)));
  if(!sd||!abs)return null;
  a.push(100*gain/abs,100*(fast-slow)/c,100*(fast-slow-signal)/c,mean(dx),
    100*(c/mean(closes.slice(-5))-1),100*(c/avg-1),(c-avg)/sd,400*sd/avg,Math.abs(n5)>=1?Math.sign(n5):0);
  return a.every(Number.isFinite)?a:null;
}
function predict17(d,x){
  const side=d>0?'BUY':'SELL',m=PACK17.sides[side];
  if(!x||x.length!==m.mu.length)return null;
  const z=x.map((v,i)=>Math.fround(Math.min(4,Math.max(-4,(v-m.mu[i])/m.sd[i]))));
  function forest(f){
    if(f.kind!=='forest')throw Error('Unexpected V17 estimator');
    let sum=0;
    for(const t of f.trees){
      let node=t[0];
      while(node.length>1)node=t[z[node[0]]<=node[1]?node[2]:node[3]];
      sum+=node[0];
    }
    return sum/f.trees.length;
  }
  const raw=Math.min(.99999,Math.max(.00001,forest(m.prob)));
  const p=candleSigmoid(m.cal[0]+m.cal[1]*Math.log(raw/(1-raw))),ev=forest(m.ev);
  return Number.isFinite(p+ev)?{p,ev,pass:p>=.35&&ev>=.10}:null;
}
function score17(s,x,ctx){
  const a=ctx.rows.get(x.sym);if(!a||!x.v16)return null;
  const vec=vector17(a[0].concat([[x.dayOpen,x.hi,x.lo,x.ref,x.vol]]),x.dir,ctx.n1,ctx.n5,a[1]);
  const f=predict17(x.dir,vec);
  if(!f)return null;
  const side=x.dir>0?'BUY':'SELL',m=(s.study17||{})[side]||{};
  // Use only the calibration state from earlier exits. Future updates cannot edit this snapshot.
  const p2=candleSigmoid(Math.log(f.p/(1-f.p))+(m.bias||0));
  return {...f,p2,ev2:f.ev+(m.delta||0),at:x.mark,reg:vec[30]};
}
function settle17(s,x,status,price,skip){
  const f=x.v17;
  if(!f||f.done||!s.live||!x.logged)return;
  f.done=true;
  const book=s.study17||(s.study17={}),side=x.dir>0?'BUY':'SELL';
  const m=book[side]||(book[side]={n:0,skip:0,hit:0,net:0,l15:0,l16:0,l17:0,learn:0,
    mae:0,mae2:0,kept:0,keptNet:0,bias:0,delta:0,block:0,pSum:0,eSum:0,updates:0});
  if(skip||!x.v16||!Number.isFinite(price)||price<=0||!['Target','Stop','Expired'].includes(status)){m.skip++;return;}
  const y=+(status==='Target'),net=100*x.dir*(price/x.ref-1)-PACK17.cost;
  m.n++;m.hit+=y;m.net+=net;
  m.l15+=(x.v16.base-y)**2;m.l16+=(x.v16.p-y)**2;m.l17+=(f.p-y)**2;m.learn+=(f.p2-y)**2;
  m.mae+=Math.abs(f.ev-net);m.mae2+=Math.abs(f.ev2-net);
  if(f.pass){m.kept++;m.keptNet+=net;}
  // A mini-batch updates two intercepts per side. Never promote it to scheduled alerts.
  const cap=(v,k)=>Math.max(-k,Math.min(k,v));
  m.pSum+=y-f.p;m.eSum+=cap(net-f.ev,5);m.block++;
  if(m.block===20){
    m.bias=cap(m.bias+.6*(m.pSum/20-.2*m.bias),.6);
    m.delta=cap(.8*m.delta+.2*m.eSum/20,.6);
    m.pSum=0;m.eSum=0;m.block=0;m.updates++;
  }
}
function show17(s,cmd,arg,t){
  const pct=v=>Number.isFinite(v)?v.toFixed(3)+'%':'—';
  if(cmd==='/test17')return RESULTS17;
  if(cmd==='/risk17')return RISK17;
  if(cmd==='/learn17'){
    const lines=['V17 · paired outcomes since install · lower Brier is better'];
    for(const side of ['BUY','SELL']){
      const a=(s.study17||{})[side];
      if(!a||!a.n){lines.push(side+' awaiting outcomes · excluded '+(a?a.skip:0));continue;}
      const b=k=>(a[k]/a.n).toFixed(4);
      lines.push(side+' · '+a.n+' settled · '+a.skip+' excluded · target '+mlRate(a.hit,a.n),
        'Brier V15 '+b('l15')+' · V16 '+b('l16')+' · V17 '+b('l17')+' · adapted '+b('learn'),
        'Mean absolute net error · frozen '+pct(a.mae/a.n)+' · adapted '+pct(a.mae2/a.n),
        'Mean net '+pct(a.net/a.n)+' · threshold subset '+a.kept+' · '+pct(a.keptNet/a.kept),
        'Calibration updates '+a.updates+' · current batch '+a.block+'/20');
    }
    return lines.concat('Spot proxy. Missing, ambiguous and stale expiry outcomes excluded. No auto-promotion.').join('\n');
  }
  if(cmd==='/scores17'){
    const entries=s.items.filter(x=>x.v17&&!x.v17.done&&(!arg||x.sym===arg.toUpperCase())).sort((a,b)=>b.v17.ev-a.v17.ev);
    const lines=['Paper forecasts at entry · daily models using partial sessions · no approved picks'];
    for(const x of entries.slice(0,10)){
      const f=x.v17;
      lines.push(x.sym+' '+(x.dir>0?'BUY':'SELL')+' · '+ist(f.at)+' IST'+(t-f.at>MAX_AGE_MS||t>=sessionClose(dateIST(f.at))?' · STALE':''),
        'TG '+(100*f.p).toFixed(1)+'% · expected net '+pct(f.ev)+' · '+['bearish','sideways','bullish'][f.reg+1]);
      if(arg)lines.push('Adapted TG '+(100*f.p2).toFixed(1)+'% · adapted net '+pct(f.ev2));
    }
    return lines.concat(entries.length?'Up to 10 · /scores17 SYMBOL':'No covered open signals yet. /v17').join('\n');
  }
  return ['V17 · paper only · 0 approved recommendations',
    'Random Forest · 31 inputs · refit through '+PACK17.train_end+' · BUY '+PACK17.sides.BUY.n+' · SELL '+PACK17.sides.SELL.n,
    'Neither side passed validation. Legacy tables '+(s.quiet?'muted':s.alerts?'enabled':'off')+'.',
    s.status17||'Waiting for a new intraday scan. Existing positions keep their original forecasts.',
    'Online calibration every 20 eligible outcomes per side. Forest weights frozen.',
    '/scores17 /learn17 /test17 /risk17 · V16 reports remain separate'].join('\n');
}
function testV17(){
  testV16();
  const check=(cond,why)=>{if(!cond)throw Error('V17 check failed · '+why);};
  for(const a of CHECK17){
    const x=vector17(a.bars,a.d,a.n1,a.n5,a.sector),f=predict17(a.d,x);
    check(x&&x.length===31&&x.every((v,i)=>Math.abs(v-a.x[i])<1e-5),'indicators');
    check(f&&Math.abs(f.p-a.p)<1e-6&&Math.abs(f.ev-a.ev)<1e-6,'model');
  }
  check(!PACK17.sides.BUY.passed&&!PACK17.sides.SELL.passed,'paper lock');
  const s={live:[]};
  for(let i=0;i<21;i++){
    const x={v16:{base:.5,p:.5},v17:{p:.4,p2:.4,ev:.1,ev2:.1,pass:true},dir:1,ref:100,logged:true};
    settle17(s,x,'Target',102,i===20);settle17(s,x,'Target',102,false);
  }
  const m=s.study17.BUY;
  check(m.n===20&&m.updates===1&&m.skip===1&&m.bias>0&&m.delta>0&&Math.abs(m.net-33.2)<1e-6,'calibration');
  console.log('V17 offline checks passed. Send /v17 and /test17. Keep the current timer.');
}

const PACK17={"fields":["move","loc","body","upper","lower","gap","vol","rvol","atr_pct","range_pct","mom5","mom10","nifty5","nifty1","sector5","relative5","engulf","continuation","hammer","star","contraction","breakout","rsi14","macd","hist","adx7","sma5","sma14","bb_z","bb_width","regime"],"cost":0.34,"train_end":"2026-06-09","sides":{"BUY":{"name":"Forest","passed":false,"cal":[-0.47505098147972513,0.19852302246882866],"prior":0.3419027093596059,"n":6496,"mu":[2.3245915990154695,0.85268251515132,0.6105421678163694,0.14731748484867999,0.24214034733495057,0.15558926376223647,6.152202013630302,1.265450273156257,3.1714687754029995,3.4867809114759316,5.804633030457178,8.871458275603517,0.3512519271659515,0.10609461734781635,1.13815570692152,2.9199869151229048,0.1125307881773399,0.323121921182266,0.03940886699507389,0.0,1.0842945207135284,0.5552647783251231,68.6397101132857,1.5131169434235596,0.33582249735518616,50.84620317983581,2.866043707545884,5.965412293601095,1.790656342477795,13.756711859913386,0.14316502463054187],"sd":[0.8654542749924756,0.05612138671950863,0.1906872022282109,0.05612138671950863,0.18271672745754905,0.7415260634222202,0.7405990959143268,0.8098978798262567,0.9767667647782311,1.2680262651775445,4.130967078583044,5.483847374115489,1.8414956216022897,0.8009544935704815,3.006239312888287,4.109888842474425,0.3160183695444405,0.4676688414185271,0.1945656912131182,1.0,0.2713043243280331,0.4969364187465787,11.676798704145998,0.9372055694404315,0.3181582415211323,20.436404236127647,1.727031619715105,3.259557584405463,0.5234545080811569,7.361859801145924,0.7216369817006362],"prob":{"kind":"forest","trees":[[[9,-0.642403781414032,1,16],[29,-0.6583802700042725,2,9],[11,-0.954777181148529,3,6],[15,-0.3600504696369171,4,5],[0.23976608187134502],[0.3684210526315789],[6,0.4743906855583191,7,8],[0.10948905109489052],[0.2465753424657534],[3,-0.3091231882572174,10,13],[25,0.16004589200019836,11,12],[0.46107784431137727],[0.29],[29,-0.4059484601020813,14,15],[0.36904761904761907],[0.22889305816135083],[13,1.3042751550674438,17,24],[10,-0.6429094076156616,18,21],[28,-0.6627852916717529,19,20],[0.3544715447154472],[0.5021008403361344],[11,-0.5016422867774963,22,23],[0.2619047619047619],[0.3531896915927334],[1,0.2898465543985367,25,28],[7,-0.11004409193992615,26,27],[0.3157894736842105],[0.46715328467153283],[0.6]],[[9,-0.7190268933773041,1,14],[4,-0.14065930247306824,2,7],[14,-0.7894447445869446,3,4],[0.4154929577464789],[22,0.7764176726341248,5,6],[0.23809523809523808],[0.37777777777777777],[8,-0.6393369734287262,8,11],[12,-0.32493866980075836,9,10],[0.17721518987341772],[0.3193916349809886],[3,-0.1756880208849907,12,13],[0.2484076433121019],[0.10300429184549356],[13,1.4354227781295776,15,22],[10,-0.764228105545044,16,19],[3,0.9883079826831818,17,18],[0.463448275862069],[0.27876106194690264],[11,-0.6877398192882538,20,21],[0.26800670016750416],[0.34961525593844095],[14,0.7690668404102325,23,24],[0.6],[0.39869281045751637]],[[14,-1.7035711407661438,1,2],[0.5242290748898678],[9,-0.577957957983017,3,8],[25,-1.427226185798645,4,5],[0.39552238805970147],[13,-1.0612121224403381,6,7],[0.3836477987421384],[0.2294977749523204],[13,1.3042751550674438,9,12],[10,2.420904278755188,10,11],[0.3542520491803279],[0.5163934426229508],[22,-0.4548031985759735,13,14],[0.41333333333333333],[0.5638766519823789]],[[9,-0.7186527848243713,1,14],[26,-0.6900487840175629,2,7],[25,-0.40665608644485474,3,4],[0.10833333333333334],[29,-0.24926840513944626,5,6],[0.32653061224489793],[0.15979381443298968],[13,-0.148747056722641,8,11],[8,-0.7798694670200348,9,10],[0.07246376811594203],[0.27710843373493976],[14,-0.47467972338199615,12,13],[0.47107438016528924],[0.2803180914512923],[10,-0.5636353194713593,15,22],[26,-1.0071580410003662,16,19],[0,-0.24952243268489838,17,18],[0.3817204301075269],[0.20689655172413793],[23,0.16916005313396454,20,21],[0.47071583514099785],[0.31496062992125984],[9,-0.5249034762382507,23,26],[6,0.26739731431007385,24,25],[0.2828282828282828],[0.12213740458015267],[13,1.3042751550674438,27,28],[0.3410041841004184],[0.4807692307692308]],[[9,-0.6101913154125214,1,14],[7,-0.09502949938178062,2,9],[0,-0.5375139117240906,3,6],[7,-0.6662392914295197,4,5],[0.18962075848303392],[0.2947976878612717],[30,0.4944799095392227,7,8],[0.4176470588235294],[0.2777777777777778],[5,0.2992316484451294,10,13],[10,-0.4296535551548004,11,12],[0.3352601156069364],[0.1450381679389313],[0.13004484304932734],[13,1.3042751550674438,15,22],[2,0.12195305526256561,16,19],[6,0.21968423575162888,17,18],[0.4251968503937008],[0.33620689655172414],[14,-0.0668603666126728,20,21],[0.37114337568058076],[0.29120879120879123],[9,0.7376815378665924,23,26],[5,0.21224066615104675,24,25],[0.3482142857142857],[0.5845070422535211],[0.6991869918699187]],[[13,0.8949806392192841,1,14],[9,-0.7089318633079529,2,7],[4,-1.0607560873031616,3,4],[0.3333333333333333],[25,-1.0076818466186523,5,6],[0.32432432432432434],[0.2084534101825168],[10,-0.6863805949687958,8,11],[24,-0.7831411361694336,9,10],[0.349609375],[0.4989429175475687],[14,1.147832453250885,12,13],[0.32469352014010505],[0.45394736842105265],[1,0.32124246656894684,15,20],[6,0.12371141090989113,16,19],[3,0.6724696159362793,17,18],[0.23809523809523808],[0.3953488372093023],[0.47520661157024796],[22,-0.09540315717458725,21,22],[0.6275510204081632],[0.4484848484848485]],[[26,1.8901320099830627,1,16],[9,-0.6482001841068268,2,9],[15,-0.3821759521961212,3,6],[25,0.8778570890426636,4,5],[0.25183823529411764],[0.10294117647058823],[9,-0.7503662109375,7,8],[0.3124287343215507],[0.1625],[5,0.8300933241844177,10,13],[23,-0.9880976974964142,11,12],[0.46747967479674796],[0.3348108747044917],[4,1.4257749915122986,14,15],[0.5044843049327354],[0.3333333333333333],[29,1.0617755651474,17,18],[0.42696629213483145],[0.5853658536585366]],[[9,-0.5993747413158417,1,8],[25,-1.176257073879242,2,3],[0.3568075117370892],[24,-1.0965057611465454,4,5],[0.3246753246753247],[6,1.3688539862632751,6,7],[0.2052505966587112],[0.3333333333333333],[25,-1.0025273561477661,9,16],[7,-0.11823271214962006,10,13],[8,0.910060852766037,11,12],[0.6046511627906976],[0.3963963963963964],[17,0.37821221351623535,14,15],[0.4377224199288256],[0.26666666666666666],[5,-1.4226626753807068,17,20],[13,-0.5409710705280304,18,19],[0.30158730158730157],[0.5755813953488372],[10,1.9414148926734924,21,22],[0.32974266906044286],[0.484304932735426]],[[13,1.8957414031028748,1,12],[9,-0.6028012931346893,2,7],[10,-1.0670030117034912,3,4],[0.3551020408163265],[6,-0.8451107740402222,5,6],[0.15950920245398773],[0.25952380952380955],[11,-1.10130113363266,8,9],[0.5225806451612903],[10,-0.7370481789112091,10,11],[0.4125714285714286],[0.33932253313696614],[24,0.41815324127674103,13,14],[0.39316239316239315],[0.6422764227642277]],[[9,-0.6172337830066681,1,12],[3,0.0725630410015583,2,7],[11,0.06651857495307922,3,6],[23,-0.5629402697086334,4,5],[0.24477611940298508],[0.12111801242236025],[0.3037974683544304],[29,-0.9637593924999237,8,9],[0.4157303370786517],[15,0.34218890964984894,10,11],[0.24431818181818182],[0.3581395348837209],[10,-0.6711755692958832,13,20],[24,-0.48613882064819336,14,17],[6,0.3532855957746506,15,16],[0.4372623574144487],[0.2801556420233463],[3,-0.3857619911432266,18,19],[0.4675324675324675],[0.650887573964497],[24,0.6495804190635681,21,24],[25,-1.4725204706192017,22,23],[0.48175182481751827],[0.3096862210095498],[14,0.17192506045103073,25,26],[0.32934131736526945],[0.47831978319783197]],[[13,1.8957414031028748,1,10],[25,2.0103185176849365,2,9],[9,-0.5993747413158417,3,6],[3,0.6221021413803101,4,5],[0.23809523809523808],[0.3352059925093633],[23,-0.9824821054935455,7,8],[0.47547169811320755],[0.3573340471092077],[0.16826923076923078],[8,0.29208140075206757,11,12],[0.3841059602649007],[0.6285714285714286]],[[9,-0.7088700234889984,1,10],[25,-1.2024508714675903,2,3],[0.37755102040816324],[25,-0.4326438158750534,4,7],[8,-0.35189172625541687,5,6],[0.11969111969111969],[0.2727272727272727],[6,1.0907402038574219,8,9],[0.2542565266742338],[0.38961038961038963],[10,-0.6830777227878571,11,18],[24,-1.0210802555084229,12,15],[23,-0.4475705325603485,13,14],[0.4444444444444444],[0.28634361233480177],[24,-0.151250422000885,16,17],[0.5322862129144852],[0.3584905660377358],[13,1.7617722153663635,19,22],[3,0.7307111024856567,20,21],[0.3161676646706587],[0.3932702418506835],[0.5277777777777778]],[[26,1.223695695400238,1,16],[9,-0.6613567471504211,2,9],[24,0.2755596190690994,3,6],[27,-1.1054131388664246,4,5],[0.19615384615384615],[0.3069395017793594],[8,-0.5447531044483185,7,8],[0.07971014492753623],[0.23711340206185566],[25,-0.9630376100540161,10,13],[10,-0.6710250675678253,11,12],[0.570281124497992],[0.3874538745387454],[6,-1.4638136625289917,14,15],[0.4752475247524752],[0.3278740157480315],[10,2.16541063785553,17,22],[6,0.5738975405693054,18,21],[10,1.2260115146636963,19,20],[0.5561797752808989],[0.3233082706766917],[0.2671232876712329],[0.567741935483871]],[[5,-1.4810372591018677,1,4],[13,-0.1851203441619873,2,3],[0.3645833333333333],[0.717391304347826],[9,-0.6511048376560211,5,12],[5,0.8007842600345612,6,9],[5,0.5463351607322693,7,8],[0.25660964230171074],[0.10778443113772455],[6,0.22657793015241623,10,11],[0.2702702702702703],[0.45390070921985815],[11,2.5523730516433716,13,16],[10,-0.7049722075462341,14,15],[0.39293598233995586],[0.32309509746012993],[0.5378787878787878]],[[5,-0.4865676015615463,1,10],[15,-0.9500268697738647,2,3],[0.572463768115942],[25,-0.714095264673233,4,7],[26,-0.1499660760164261,5,6],[0.4076923076923077],[0.5851851851851851],[13,0.026193912141025066,8,9],[0.2719665271966527],[0.4825174825174825],[9,-0.7081618905067444,11,16],[22,1.11890310049057,12,15],[26,-0.4909956306219101,13,14],[0.1935933147632312],[0.277504105090312],[0.37073170731707317],[26,2.0792348384857178,17,20],[14,1.4156757593154907,18,19],[0.33540925266903915],[0.4664310954063604],[0.5704225352112676]],[[25,-1.005724847316742,1,12],[9,-0.7210951149463654,2,5],[26,-0.4776569604873657,3,4],[0.176056338028169],[0.375],[12,0.12786435335874557,6,9],[3,-0.7620889842510223,7,8],[0.5380710659898477],[0.3561643835616438],[28,0.5918584167957306,10,11],[0.6857142857142857],[0.43902439024390244],[9,-0.6112631559371948,13,18],[11,-1.0530020594596863,14,15],[0.33544303797468356],[2,-0.7416555881500244,16,17],[0.2874617737003058],[0.17818889970788704],[13,0.018375171348452568,19,22],[13,-1.5160760283470154,20,21],[0.43617021276595747],[0.30636160714285715],[27,-0.8741656839847565,23,24],[0.5328467153284672],[0.37484885126964934]],[[9,-0.6451464295387268,1,12],[0,-0.6948629021644592,2,7],[29,-1.1134355068206787,3,4],[0.35172413793103446],[8,-0.8981796503067017,5,6],[0.14322916666666666],[0.23578595317725753],[8,-0.06084691919386387,8,11],[24,-0.664605587720871,9,10],[0.4014084507042254],[0.20923913043478262],[0.40606060606060607],[13,1.3042751550674438,13,20],[10,-0.6895642578601837,14,17],[26,-0.9068787097930908,15,16],[0.3522012578616352],[0.5015015015015015],[10,1.9414148926734924,18,19],[0.3211920529801324],[0.5084033613445378],[23,-0.2909986525774002,21,22],[0.6644295302013423],[23,0.786686509847641,23,24],[0.36416184971098264],[0.5384615384615384]],[[9,-0.575180172920227,1,12],[26,0.09986384212970734,2,7],[13,-1.0612121224403381,3,4],[0.4244604316546763],[26,-0.2374042272567749,5,6],[0.2335216572504708],[0.36678200692041524],[13,0.003161582164466381,8,9],[0.09090909090909091],[25,-0.24888227880001068,10,11],[0.3125],[0.15503875968992248],[26,-1.2588186860084534,13,14],[0.21610169491525424],[8,0.4605293422937393,15,18],[12,-1.1689361333847046,16,17],[0.49523809523809526],[0.3226591001216052],[15,-0.6507702767848969,19,20],[0.48812664907651715],[0.3831385642737897]],[[9,-0.5969300270080566,1,10],[26,0.09986384212970734,2,7],[15,-0.9049652814865112,3,4],[0.15789473684210525],[25,-0.9365570545196533,5,6],[0.43951612903225806],[0.26654240447343897],[13,0.048540933057665825,8,9],[0.11038961038961038],[0.2384937238493724],[10,-0.5759115517139435,11,16],[24,-1.3310611844062805,12,13],[0.2978723404255319],[25,-1.0045536756515503,14,15],[0.5662650602409639],[0.41645244215938304],[26,0.08023647964000702,17,20],[8,0.4274245798587799,18,19],[0.22952853598014888],[0.3861607142857143],[13,1.3107833862304688,21,22],[0.35169029443838606],[0.4962962962962963]],[[13,1.3042751550674438,1,16],[9,-0.7719960510730743,2,9],[23,-0.6187242865562439,3,6],[20,-0.8635847568511963,4,5],[0.192],[0.3764367816091954],[23,-0.27008554339408875,7,8],[0.16333333333333333],[0.27380952380952384],[2,0.12206964194774628,10,13],[14,-1.0994871258735657,11,12],[0.2697841726618705],[0.40401903754627183],[12,-0.4078418165445328,14,15],[0.3888888888888889],[0.2956955708047411],[25,-0.9852656424045563,17,18],[0.6054421768707483],[25,-0.40016643702983856,19,20],[0.3],[0.46551724137931033]],[[9,-0.7883228063583374,1,10],[27,0.2211802452802658,2,7],[25,-1.287021279335022,3,4],[0.4098360655737705],[3,-0.33075904846191406,5,6],[0.14713216957605985],[0.22779369627507162],[0,-0.8827039897441864,8,9],[0.21804511278195488],[0.4166666666666667],[26,2.3118666410446167,11,16],[14,-1.6462412476539612,12,13],[0.5217391304347826],[23,-0.9820941984653473,14,15],[0.444007858546169],[0.3433778857837181],[0.5833333333333334]],[[9,-0.6687163710594177,1,8],[10,-1.079580307006836,2,3],[0.34552845528455284],[24,-0.9806310832500458,4,5],[0.14285714285714285],[23,-1.0098770260810852,6,7],[0.14673913043478262],[0.2632066728452271],[5,0.8250250816345215,9,14],[26,1.9953157901763916,10,13],[12,-0.20486735552549362,11,12],[0.39626168224299063],[0.31614827439284193],[0.5260663507109005],[25,0.3463924676179886,15,18],[5,1.030738353729248,16,17],[0.4172661870503597],[0.5800711743772242],[0.36681222707423583]],[[13,1.3042751550674438,1,14],[0,0.6873548030853271,2,9],[9,-0.6737493276596069,3,6],[0,-0.2020576372742653,4,5],[0.2647272727272727],[0.12886597938144329],[0,0.3825697600841522,7,8],[0.3708779443254818],[0.25663716814159293],[0,0.7783502638339996,10,11],[0.5159235668789809],[20,-0.1304754838347435,12,13],[0.30297397769516726],[0.40522875816993464],[9,-0.47457894682884216,15,16],[0.23178807947019867],[5,-0.09917362406849861,17,18],[0.6558441558441559],[0.45495495495495497]],[[9,-0.6511048376560211,1,10],[13,-1.0612121224403381,2,3],[0.40476190476190477],[6,0.37464439868927,4,7],[0,-0.19933431595563889,5,6],[0.3067357512953368],[0.14189189189189189],[6,1.4137499928474426,8,9],[0.15079365079365079],[0.319672131147541],[10,-0.6996568739414215,11,16],[4,-0.8978918194770813,12,13],[0.5655737704918032],[26,-1.0125675201416016,14,15],[0.2610619469026549],[0.47130434782608693],[13,1.8957414031028748,17,20],[29,-0.7449903190135956,18,19],[0.25626204238921],[0.36158578263841423],[0.56]],[[9,-0.7922570407390594,1,12],[5,-0.20982486009597778,2,5],[24,-0.625455230474472,3,4],[0.24786324786324787],[0.422360248447205],[0,-0.8874421715736389,6,9],[9,-1.4446623921394348,7,8],[0.10714285714285714],[0.22448979591836735],[3,0.42828430235385895,10,11],[0.2144702842377261],[0.38164251207729466],[13,1.8957414031028748,13,20],[25,-0.8314871788024902,14,17],[7,1.0397238731384277,15,16],[0.4414715719063545],[0.26993865030674846],[25,-0.6135033071041107,18,19],[0.24343675417661098],[0.354962962962963],[0.5238095238095238]],[[25,-1.0071637034416199,1,10],[25,-1.530237853527069,2,5],[29,-0.7796170115470886,3,4],[0.42105263157894735],[0.6746031746031746],[9,-0.573662281036377,6,7],[0.3045267489711934],[0,0.19316118210554123,8,9],[0.5234657039711191],[0.4005681818181818],[20,0.11719517782330513,11,18],[9,-0.6616393327713013,12,15],[20,-0.2109312042593956,13,14],[0.2588888888888889],[0.1326530612244898],[20,-0.39889875054359436,16,17],[0.36970172684458397],[0.27647058823529413],[10,-1.0951797366142273,19,20],[0.543046357615894],[5,0.8384983837604523,21,22],[0.3331336129418814],[0.4584615384615385]],[[9,-0.6224718987941742,1,10],[25,-1.035592257976532,2,5],[2,-0.19320812076330185,3,4],[0.24836601307189543],[0.4088397790055249],[26,-1.361515998840332,6,7],[0.3779527559055118],[4,-0.4298979341983795,8,9],[0.287378640776699],[0.18557919621749408],[26,-1.243342399597168,11,12],[0.19827586206896552],[10,-0.7762927711009979,13,16],[25,-0.702101081609726,14,15],[0.5745454545454546],[0.37849462365591396],[13,1.8957414031028748,17,18],[0.3624466571834993],[0.5454545454545454]],[[26,1.6654762029647827,1,14],[9,-0.6511048376560211,2,7],[25,-1.1707441210746765,3,4],[0.36324786324786323],[4,-0.4298979341983795,5,6],[0.2977624784853701],[0.21143473570658036],[13,1.4927111864089966,8,11],[6,-1.5006874203681946,9,10],[0.4829059829059829],[0.35067931299666755],[27,0.08985000848770142,12,13],[0.643312101910828],[0.4274193548387097],[2,0.22316824644804,15,16],[0.6190476190476191],[0.3691275167785235]],[[8,-0.6434242725372314,1,10],[0,0.6873548030853271,2,7],[13,-1.0449852347373962,3,4],[0.45161290322580644],[5,-0.47360706329345703,5,6],[0.36666666666666664],[0.23268921095008052],[14,0.016910959035158157,8,9],[0.5],[0.2894736842105263],[9,-0.5666626393795013,11,16],[13,0.5420145094394684,12,15],[5,0.7994892299175262,13,14],[0.30458715596330277],[0.46258503401360546],[0.18099547511312217],[13,1.4354227781295776,17,20],[26,-0.9212862253189087,18,19],[0.265625],[0.3918873617163929],[12,0.788030743598938,21,22],[0.6165413533834586],[0.4319526627218935]],[[13,1.8957414031028748,1,14],[9,-0.6116963624954224,2,9],[23,-1.0562003254890442,3,6],[6,-0.23421193659305573,4,5],[0.09166666666666666],[0.23809523809523808],[3,0.23073842376470566,7,8],[0.2178649237472767],[0.3409090909090909],[26,2.2570807933807373,10,13],[27,-1.271220862865448,11,12],[0.5703125],[0.35768570728119636],[0.5801526717557252],[15,-0.09506459534168243,15,16],[0.4305555555555556],[0.616]],[[13,0.8949806392192841,1,12],[12,1.0898072123527527,2,9],[9,-0.8571251332759857,3,6],[13,-0.6895807981491089,4,5],[0.14903846153846154],[0.25925925925925924],[12,-0.03468422684818506,7,8],[0.3779946761313221],[0.30505709624796085],[25,0.11049669235944748,10,11],[0.525691699604743],[0.30405405405405406],[5,-0.47231000661849976,13,14],[0.6125],[9,-0.5357964932918549,15,16],[0.26582278481012656],[13,1.1260721683502197,17,18],[0.5851851851851851],[0.3768844221105528]],[[9,-0.7190268933773041,1,16],[26,-0.4909956306219101,2,9],[26,-0.8061657547950745,3,6],[20,-0.978030800819397,4,5],[0.14210526315789473],[0.281767955801105],[1,-0.20951329171657562,7,8],[0.1925925925925926],[0.06857142857142857],[14,-0.1687512770295143,10,13],[5,0.2492758184671402,11,12],[0.30952380952380953],[0.4897959183673469],[11,-0.5571797788143158,14,15],[0.13970588235294118],[0.2912912912912913],[25,-1.0068575143814087,17,24],[8,0.5840918123722076,18,21],[17,0.37821221351623535,19,20],[0.4501347708894879],[0.2955665024630542],[25,-1.2882209420204163,22,23],[0.6747967479674797],[0.4789915966386555],[11,2.56824791431427,25,28],[17,0.37821221351623535,26,27],[0.3112263801407929],[0.38349514563106796],[0.5390070921985816]],[[9,-0.6116601526737213,1,10],[26,0.09921758621931076,2,7],[25,-1.287021279335022,3,4],[0.4122137404580153],[29,-0.6447622179985046,5,6],[0.19074074074074074],[0.2904761904761905],[10,0.25535643100738525,8,9],[0.09395973154362416],[0.2097560975609756],[25,-0.71668940782547,11,16],[13,1.2886765599250793,12,15],[13,0.45265187323093414,13,14],[0.4522673031026253],[0.3054393305439331],[0.6524390243902439],[3,0.8319456875324249,17,20],[10,-0.7639485597610474,18,19],[0.4319654427645788],[0.3061811212266411],[6,0.8924514651298523,21,22],[0.39880952380952384],[0.5773809523809523]],[[9,-0.6172337830066681,1,10],[20,-1.4954872131347656,2,3],[0.11764705882352941],[7,0.0759260281920433,4,7],[5,0.7969221472740173,5,6],[0.26875],[0.4044943820224719],[15,-0.5442640483379364,8,9],[0.2785714285714286],[0.15355805243445692],[12,2.274215579032898,11,18],[5,0.731715738773346,12,15],[23,-0.706441193819046,13,14],[0.4166666666666667],[0.335258152173913],[12,-0.8328316807746887,16,17],[0.6124031007751938],[0.40943396226415096],[0.5592105263157895]],[[9,-0.6108224391937256,1,16],[21,-0.11121094226837158,2,9],[15,-0.46649037301540375,3,6],[15,-0.7533584833145142,4,5],[0.3220338983050847],[0.1111111111111111],[1,-0.4370359033346176,7,8],[0.4661016949152542],[0.26646706586826346],[23,-0.6199581921100616,10,13],[7,0.07531315833330154,11,12],[0.37593984962406013],[0.19491525423728814],[5,0.8052547872066498,14,15],[0.15789473684210525],[0.28695652173913044],[25,-0.7165243029594421,17,24],[8,0.007277233526110649,18,21],[4,-0.7237447798252106,19,20],[0.44808743169398907],[0.2949061662198391],[14,0.040814273059368134,22,23],[0.4010152284263959],[0.5631768953068592],[27,-0.8762982785701752,25,28],[4,0.12895262986421585,26,27],[0.5637583892617449],[0.38461538461538464],[3,-0.661021500825882,29,30],[0.39330543933054396],[0.3207635009310987]],[[9,-0.6494406759738922,1,10],[14,-0.5631337761878967,2,5],[10,-0.7790945172309875,3,4],[0.2722772277227723],[0.4449760765550239],[12,1.171704888343811,6,9],[29,-0.9493404924869537,7,8],[0.3230088495575221],[0.21209016393442623],[0.36507936507936506],[23,-1.03391695022583,11,16],[29,-0.5753217935562134,12,15],[6,-0.5750797986984253,13,14],[0.39869281045751637],[0.6],[0.3381294964028777],[12,2.274215579032898,17,20],[17,0.37821221351623535,18,19],[0.33124076809453473],[0.39346696362286565],[0.5371428571428571]],[[13,1.4927111864089966,1,14],[24,0.6691733002662659,2,9],[9,-0.7754810452461243,3,6],[15,-0.38255320489406586,4,5],[0.1884328358208955],[0.2996005326231691],[23,-0.9824821054935455,7,8],[0.43558282208588955],[0.3215223097112861],[25,0.7598844468593597,10,13],[9,-0.5687918663024902,11,12],[0.27472527472527475],[0.4262125902992776],[0.26143790849673204],[9,0.4106202721595764,15,16],[0.4577777777777778],[0.6713286713286714]],[[26,1.2231236100196838,1,14],[9,-0.7921574413776398,2,7],[7,-0.9652759432792664,3,4],[0.10126582278481013],[26,0.2146499902009964,5,6],[0.3053435114503817],[0.15584415584415584],[10,-0.6156409382820129,8,11],[26,-1.0097252130508423,9,10],[0.2868632707774799],[0.45824847250509165],[13,1.8957414031028748,12,13],[0.3150684931506849],[0.5740740740740741],[29,0.22129930555820465,15,16],[0.5714285714285714],[27,1.682600498199463,17,18],[0.3217391304347826],[0.5377358490566038]],[[9,-0.5722042918205261,1,10],[5,0.99412602186203,2,9],[26,-0.021437887102365494,3,6],[0,-0.5381226539611816,4,5],[0.25748502994011974],[0.4019607843137255],[9,-0.7503662109375,7,8],[0.24675324675324675],[0.10294117647058823],[0.3811659192825112],[5,0.5858779549598694,11,18],[10,0.8169403970241547,12,15],[12,-1.5536814332008362,13,14],[0.4918918918918919],[0.3368068477856345],[8,0.45948366820812225,16,17],[0.3353115727002967],[0.5011933174224343],[7,-0.7456548511981964,19,20],[0.30578512396694213],[3,-0.12504950910806656,21,22],[0.39660056657223797],[0.522673031026253]],[[9,-0.7351429164409637,1,8],[5,-0.4556610733270645,2,3],[0.39344262295081966],[22,1.157517910003662,4,7],[25,-1.2923674583435059,5,6],[0.3728813559322034],[0.18053097345132743],[0.3522727272727273],[13,1.7617722153663635,9,14],[2,1.5636648535728455,10,13],[10,-0.6828217506408691,11,12],[0.42282507015902715],[0.34052343974690824],[0.5343511450381679],[29,-0.14841771870851517,15,16],[0.6640625],[0.4068965517241379]]]},"ev":{"kind":"forest","trees":[[[5,-1.264099895954132,1,6],[2,0.39646025002002716,2,3],[0.8882469943055177],[23,-0.0830792523920536,4,5],[0.008355335865040042],[-1.0552890107296324],[9,1.210461974143982,7,14],[0,1.4717541933059692,8,11],[9,-0.3024411201477051,9,10],[-0.549579061058842],[-0.7530548423444708],[25,-0.8009164929389954,12,13],[0.43257805568447355],[-0.5316179965972316],[20,0.8762163817882538,15,18],[20,0.1723126620054245,16,17],[-0.9012572313630559],[-2.0155971702558144],[-0.2070625734243077]],[[13,1.3042751550674438,1,14],[27,1.1036633849143982,2,9],[10,-1.0981597304344177,3,6],[20,-0.1909046694636345,4,5],[-0.5438439822765585],[0.03762573075596827],[15,-1.4820262789726257,7,8],[-1.4153331056923335],[-0.6181029883764172],[3,0.9039057791233063,10,13],[0,1.0202529430389404,11,12],[-0.9404930032558387],[-1.6826407703330455],[-0.3608182223046748],[9,0.6940893828868866,15,20],[1,0.18238578736782074,16,19],[13,1.9492486119270325,17,18],[-0.9322448746182884],[-0.24283982511530644],[0.16188078343896015],[0.7727561302166089]],[[14,-1.7035711407661438,1,2],[0.1772695215566109],[13,0.018375171348452568,3,10],[10,-0.6793513000011444,4,7],[5,-0.28857776522636414,5,6],[-0.0645154287791577],[-0.593729311233571],[9,1.417795717716217,8,9],[-0.7565221053985607],[-1.531648465469629],[5,-1.2307852506637573,11,12],[1.0522597688615236],[26,2.0137795209884644,13,14],[-0.5454549176371443],[0.3191726877213128]],[[13,1.3042751550674438,1,14],[9,0.9073401391506195,2,9],[9,0.5351263880729675,3,6],[23,1.1581067442893982,4,5],[-0.5906383283733787],[-0.9603172617355782],[8,0.34121251106262207,7,8],[-0.7299806224380405],[0.33027938658136874],[29,-0.3720315545797348,10,11],[-0.2597677344502723],[11,1.0577366948127747,12,13],[-1.3971690447522003],[-0.3872890373270131],[9,0.7118753492832184,15,18],[8,0.470931738615036,16,17],[-0.6498034815281282],[-0.013428721993377885],[0.7693562707586146]],[[13,1.3042751550674438,1,12],[6,-1.4682546854019165,2,5],[24,-0.4098598510026932,3,4],[0.02255211520976896],[-0.5544802386331875],[12,-0.12574845924973488,6,9],[20,0.5894423425197601,7,8],[-0.6384184287865747],[-0.2991609355810967],[20,-0.8560903966426849,10,11],[-0.4739212883791548],[-0.8484484643227159],[9,0.7376815378665924,13,16],[5,0.4955538213253021,14,15],[-0.6049845278922732],[0.18515137150132654],[1.3582163985818316]],[[13,0.7412621974945068,1,10],[24,1.954036831855774,2,9],[10,-0.6709116995334625,3,6],[25,-1.0038512349128723,4,5],[0.025356269670906324],[-0.5909067949727889],[3,0.5588068664073944,7,8],[-0.9070146126344303],[-0.5558253664984668],[0.08094174083427447],[5,-0.5087648034095764,11,12],[0.8345912196031721],[7,0.48460231721401215,13,16],[13,1.8957414031028748,14,15],[-0.6393320935127912],[-0.010726179532309834],[0.21523835833127872]],[[13,-0.28999441862106323,1,14],[9,0.7449436485767365,2,9],[13,-1.0099919438362122,3,6],[27,0.08389947563409805,4,5],[-0.4565772157723675],[0.163607967546235],[29,-0.007858765195123851,7,8],[-0.6672098550887516],[-1.1081920645826682],[27,-0.501526728272438,10,11],[-0.32981988284200053],[29,0.11364797875285149,12,13],[-1.8832865353373465],[-1.0522492279841362],[13,1.4927111864089966,15,20],[26,2.009850859642029,16,19],[5,-1.4648369550704956,17,18],[0.24156049728511764],[-0.5703482595116608],[0.18507446724862317],[23,-0.2771507352590561,21,22],[0.6096811147867932],[-0.5081528718128848]],[[13,1.3107833862304688,1,10],[26,2.346556782722473,2,9],[10,-0.642369955778122,3,6],[13,0.3950189799070358,4,5],[-0.29417990955885065],[-0.9411628073189398],[20,1.7815470099449158,7,8],[-0.7433947105537019],[-1.4039369408437101],[0.4300369298744522],[25,-0.988296240568161,11,12],[0.7859409682909074],[1,-0.03781274612993002,13,14],[-0.7348441859328699],[0.21369707941891655]],[[13,1.3042751550674438,1,10],[5,-2.2587941884994507,2,3],[-1.4139319645040063],[10,-0.7370869517326355,4,7],[26,-1.5497090220451355,5,6],[-1.2583437975772662],[-0.3633341527022131],[13,0.15523290634155273,8,9],[-0.8106491752024925],[-0.5327067021775296],[9,0.7554259300231934,11,16],[24,-0.050870053470134735,12,13],[0.08507181636936754],[13,1.9492486119270325,14,15],[-1.079507394653608],[-0.12243145546443482],[1.2726004520565113]],[[25,-1.5412596464157104,1,4],[8,-0.022662116214632988,2,3],[-0.504994732215072],[0.7130831169218884],[26,1.6660405397415161,5,12],[14,1.326539695262909,6,9],[10,-0.6662834584712982,7,8],[-0.424768961647926],[-0.7978705315656806],[8,0.5702553689479828,10,11],[-0.6149351126641024],[0.10533774193167068],[4,-0.021528405603021383,13,14],[-0.5429543540292097],[0.6126429771548214]],[[13,1.4927111864089966,1,16],[23,-0.9807400703430176,2,9],[7,-0.41846640408039093,3,6],[10,-0.9507790803909302,4,5],[-0.4666762707792582],[-1.1083906099590461],[9,-0.65434131026268,7,8],[-0.5974405954381853],[0.18066048632941534],[26,1.2434784173965454,10,13],[25,2.039697289466858,11,12],[-0.6811328466217788],[-1.322968545209256],[24,1.1720287799835205,14,15],[0.45331881849904315],[-0.5078619026836529],[0,0.1693764626979828,17,18],[-0.5778850730799485],[0.5358052469716812]],[[13,2.242832064628601,1,10],[9,2.233514904975891,2,9],[10,-0.6830777227878571,3,6],[24,-0.8887253999710083,4,5],[-0.637174565515903],[-0.24889650491975995],[9,1.3032655119895935,7,8],[-0.6572354148708469],[-1.2446301848544215],[0.2237442142394729],[0.5666538438117383]],[[13,0.22581921517848969,1,16],[10,-0.5782541930675507,2,9],[13,-0.28999441862106323,3,6],[13,-1.0643874406814575,4,5],[-0.23064338577112364],[-0.9258297678516259],[9,-0.33006221055984497,7,8],[-0.6989214251566809],[0.3637142663825273],[9,0.20293714106082916,10,13],[14,1.428095281124115,11,12],[-0.7198877189503263],[-0.0943356701323254],[4,0.0047726897755637765,14,15],[-1.3271569320136305],[-0.742676080481575],[13,0.2875267118215561,17,18],[0.16604810055494656],[5,-0.9395622611045837,19,20],[0.6097440227073057],[5,0.29065416753292084,21,22],[-0.41410179132301994],[-0.748322875371368]],[[5,-1.4795295000076294,1,4],[13,-0.16661494970321655,2,3],[-0.6978554188465174],[1.4203707362540159],[5,0.8384983837604523,5,12],[9,1.2636852264404297,6,9],[15,-1.1267960667610168,7,8],[-1.050881075111454],[-0.6670112022239177],[13,0.3225030452013016,10,11],[-1.6293549651730832],[-0.8052795252114059],[9,0.5496712028980255,13,16],[12,0.6381535232067108,14,15],[-0.6520614639962432],[-0.058597946439932706],[0.2224723980826451]],[[13,0.8849476873874664,1,10],[11,2.574487805366516,2,9],[23,1.1217311024665833,3,6],[22,1.232448697090149,4,5],[-0.6703359783207954],[-0.17486901611592967],[0,0.7872839868068695,7,8],[-0.814455655565353],[-1.5851931701101607],[0.2913483534877072],[9,0.6468587219715118,11,18],[24,-0.14226527512073517,12,15],[7,-0.33320337533950806,13,14],[-0.4591588795562572],[0.1555079545418141],[25,-0.8951722979545593,16,17],[-0.23402695408344845],[-0.856580708957523],[0.5969182421988833]],[[25,-1.005724847316742,1,12],[3,-0.7620889842510223,2,5],[8,-0.41368554532527924,3,4],[-0.3927341790206844],[0.6180783641429193],[14,-0.21410004049539566,6,9],[8,-0.4178408533334732,7,8],[-0.3071772229834225],[-0.9714087345262187],[24,0.08290700241923332,10,11],[-0.5694567173175029],[0.27666914021369093],[26,1.8001709580421448,13,20],[11,-1.0265806913375854,14,17],[7,-0.3333956450223923,15,16],[-0.6982665689645986],[0.12432888115861837],[13,0.17100105434656143,18,19],[-0.8581271610200367],[-0.5906048633465247],[6,0.15907137095928192,21,22],[0.7551850959520405],[-0.7763433847537157]],[[13,1.3042751550674438,1,12],[10,-0.6845682561397552,2,7],[7,-0.8521080613136292,3,4],[-0.9685523058225864],[25,-0.9417379796504974,5,6],[0.13303278020359516],[-0.3578450337295955],[26,2.3245725631713867,8,11],[22,-1.2373693585395813,9,10],[-0.2078308075834729],[-0.7968328589269005],[0.18387871954878438],[9,0.7376815378665924,13,18],[14,-0.12732171267271042,14,15],[0.17114536305217967],[8,0.2524256706237793,16,17],[-0.8064384793875353],[-0.2515381512364288],[0.8410471032763487]],[[27,2.219409704208374,1,14],[13,0.8849476873874664,2,9],[14,-1.6604709029197693,3,6],[23,-0.7561304867267609,4,5],[0.19431488280368622],[-0.6039623627227435],[14,-1.268952488899231,7,8],[-1.2196179170326504],[-0.7073960329010339],[25,-1.2275282740592957,10,11],[0.33868197551434515],[23,-0.2677789777517319,12,13],[-0.0718003901360668],[-0.7553353523882409],[-0.012112595246851786]],[[5,-1.7432888746261597,1,4],[10,-0.13241658359766006,2,3],[0.5815311849386609],[-0.3955860775697194],[6,-1.4703881740570068,5,8],[23,-0.10651126503944397,6,7],[-0.43235999033555356],[0.4041389090692328],[25,-1.00737065076828,9,12],[12,-0.716367781162262,10,11],[-0.9009445559526601],[-0.1589632411027874],[3,0.7241527736186981,13,14],[-0.8357458978768998],[-0.5244103616506357]],[[13,1.3042751550674438,1,8],[24,2.0292859077453613,2,7],[13,-1.8776742219924927,3,4],[-1.2523810855741908],[29,0.5533593893051147,5,6],[-0.5402884120006028],[-0.8497568129423438],[0.11265685327321494],[9,0.6667224764823914,9,12],[4,-0.3909417986869812,10,11],[-0.06311379773985451],[-0.5627749717244278],[0.883510803497894]],[[26,2.3118666410446167,1,14],[13,1.3107833862304688,2,9],[23,-0.9820941984653473,3,6],[9,-0.5131068825721741,4,5],[-0.7326236092885869],[0.039770941892038024],[5,-2.112350106239319,7,8],[-1.4296081169177786],[-0.6833177336351787],[9,0.6530309617519379,10,13],[4,-0.40325166285037994,11,12],[0.05847551300342442],[-0.7669809053826392],[0.9109226669270748],[0.6935978228771035]],[[26,1.9494199752807617,1,14],[5,1.0329877138137817,2,9],[13,1.3107833862304688,3,6],[10,-0.5130516290664673,4,5],[-0.5039476675099414],[-0.8027553156649491],[8,0.617330938577652,7,8],[-0.4979298542301254],[0.5821150455871211],[5,1.7038134336471558,10,13],[20,-0.01744156563654542,11,12],[0.379568727239058],[-0.34084323917604015],[-0.7227162032231722],[23,1.230578899383545,15,16],[-0.25979958427243866],[0.6479723858783543]],[[13,1.3042751550674438,1,10],[11,2.5606253147125244,2,9],[10,-0.2542959451675415,3,6],[24,-0.000513151113409549,4,5],[-0.5745185263659145],[-0.05988801840277417],[14,1.5542283654212952,7,8],[-0.8037149607829558],[-0.155964345254072],[0.2018850973645566],[5,-0.21440912783145905,11,12],[1.0566373837929321],[13,1.8957414031028748,13,14],[-0.771434869833983],[-0.21737207154321797]],[[13,1.4927111864089966,1,12],[13,-1.0099919438362122,2,7],[4,-1.0634284019470215,3,4],[0.5425083451388812],[9,1.146911382675171,5,6],[-0.18790172406878095],[-1.09258726773243],[26,2.079292058944702,8,11],[14,1.3418916463851929,9,10],[-0.6964217728266552],[-0.1988197865855931],[0.21959044067181177],[25,-0.9745397567749023,13,14],[0.8098377156992407],[-0.3089188505550865]],[[13,1.0027392506599426,1,14],[23,-0.9825833737850189,2,7],[9,0.3822621703147888,3,6],[22,-1.0432799458503723,4,5],[-0.7935327727808915],[-0.22776498986232033],[0.45138576962410865],[7,0.7503846287727356,8,11],[1,0.653816282749176,9,10],[-0.6858014424274148],[-0.3974658030385849],[4,-0.6121741533279419,12,13],[-1.2518762282838218],[-0.7855597691745206],[25,-1.2547602653503418,15,16],[0.6769088801048926],[23,-0.6037157475948334,17,18],[0.08564545631729746],[9,-0.47618572413921356,19,20],[-0.9129187539520386],[-0.3353344287312666]],[[25,-1.530237853527069,1,4],[29,-0.7796170115470886,2,3],[-0.28614836214003225],[0.7214895312661083],[10,-0.6863809525966644,5,12],[12,-1.1372627019882202,6,9],[20,0.1339845359325409,7,8],[-0.08977491810393663],[0.4907550591328939],[20,0.6695461869239807,10,11],[-0.5714413209714411],[0.1919296020435798],[0,1.8002195954322815,13,16],[9,1.0029656291007996,14,15],[-0.6408737347965547],[-1.0647032733615516],[0.01924334732509906]],[[25,-1.2247707843780518,1,10],[10,-0.5790250599384308,2,5],[26,-0.6250486969947815,3,4],[-0.3204440782945438],[0.7121265701512115],[7,0.309334471821785,6,9],[12,0.1048380434513092,7,8],[-0.4643211976768671],[0.422545434364992],[-1.0901706467524863],[3,0.7390422821044922,11,18],[3,0.4224846810102463,12,15],[13,1.3107833862304688,13,14],[-0.6782296558688882],[-0.07895033002505153],[8,-0.26404765248298645,16,17],[-0.5927301086320168],[-1.5368611850375773],[9,1.4975180625915527,19,22],[7,1.2206660509109497,20,21],[-0.4615046864577052],[-1.2334245533587636],[0.42086753273913574]],[[26,1.6654762029647827,1,12],[13,1.4927111864089966,2,9],[10,0.26808804273605347,3,6],[13,-1.689199686050415,4,5],[-1.1338176894370269],[-0.5058503350964405],[24,-0.057009678333997726,7,8],[-1.3248416340104388],[-0.774099068299046],[12,0.712743729352951,10,11],[0.8332197632335658],[-0.6160703241696177],[4,-0.17713463306427002,13,14],[-0.48323518893917666],[0.6113636188783946]],[[26,1.9434800148010254,1,10],[13,1.4354227781295776,2,7],[2,1.4741969108581543,3,6],[10,-0.578342467546463,4,5],[-0.4166517148523463],[-0.7748305565117778],[-0.014468471224947146],[1,0.16901766508817673,8,9],[-0.49040017511031947],[0.5035986487818229],[20,1.4591609835624695,11,12],[0.7537346949127877],[-0.6405883945654454]],[[13,1.7617722153663635,1,12],[14,1.4087224006652832,2,7],[26,2.2570807933807373,3,6],[10,-0.6137369573116302,4,5],[-0.4712157436805622],[-0.7399766883953902],[0.49850349425080337],[3,-0.4810146242380142,8,9],[-0.8107878785608066],[15,-0.6348046660423279,10,11],[-0.40578874950771054],[0.560236964701841],[12,0.788030743598938,13,14],[0.7440090256522368],[-0.43501355765736593]],[[13,0.8949806392192841,1,10],[26,2.1429508924484253,2,9],[15,0.508478581905365,3,6],[13,-1.013888657093048,4,5],[-0.17732154484947713],[-0.6273734422689288],[9,1.0520407557487488,7,8],[-0.766137706836539],[-1.424997358681857],[0.4065268225788122],[5,-0.47231000661849976,11,12],[0.7002245049767323],[14,-0.16902444511651993,13,14],[-0.03112491081611592],[12,1.4727182984352112,15,16],[-0.8847532313082426],[0.0024586550206489167]],[[11,2.574487805366516,1,16],[25,-1.0068575143814087,2,9],[7,0.2964046448469162,3,6],[13,-0.336193323135376,4,5],[-0.6619183015188282],[0.1846190852302647],[8,-0.09666747972369194,7,8],[-0.9327417752444246],[-0.2287901118635687],[7,-1.083328902721405,10,13],[9,-0.3391917645931244,11,12],[-0.8613555463015683],[-1.6245615321087696],[26,1.6660405397415161,14,15],[-0.7078479504872124],[-0.14689996946975],[0.15938919133131338]],[[25,-0.7149437963962555,1,10],[13,1.7617722153663635,2,9],[8,0.03909360058605671,3,6],[14,-1.191048800945282,4,5],[0.20426332756010848],[-0.7814668771006837],[7,-0.6218464076519012,7,8],[0.25711096979199377],[-0.4371606869330006],[0.634187032602108],[1,-0.8326062858104706,11,16],[20,0.895108699798584,12,15],[6,0.8301979601383209,13,14],[-0.7253355694492808],[0.12770194086968206],[0.3523782189167979],[10,-0.7606546878814697,17,20],[9,0.30235423147678375,18,19],[-0.6314513715314142],[0.20151400382936574],[13,0.07529317960143089,21,22],[-0.9995404874955487],[-0.6195466690682309]],[[13,1.3042751550674438,1,16],[7,-0.2107785940170288,2,9],[3,0.7769351303577423,3,6],[23,-0.23909491300582886,4,5],[-0.34995590524765663],[-0.7804668770150199],[7,-0.4139081835746765,7,8],[-0.40958129065037957],[0.2847657091226176],[5,1.0328896045684814,10,13],[27,-0.8536361753940582,11,12],[-0.4476931565982627],[-0.8840036762230948],[9,-0.13371317461133003,14,15],[-0.7028510141616549],[0.15771087125674804],[5,-0.21440980583429337,17,18],[0.9763868079720667],[4,0.02300955541431904,19,20],[-0.654140562867422],[-0.0022642291699221653]],[[23,-0.548707515001297,1,12],[0,1.171632468700409,2,9],[20,0.6792300045490265,3,6],[28,-1.545421063899994,4,5],[-1.002129772565444],[-0.5483063569822606],[10,-0.7534947097301483,7,8],[0.45907811323890624],[-0.5361626606600786],[9,0.573214054107666,10,11],[-0.34248036777955004],[1.0193389625218032],[13,1.8957414031028748,13,18],[12,-1.4362561106681824,14,15],[-1.264342968995634],[12,2.285384178161621,16,17],[-0.6941998216433142],[-0.08762553030319774],[0.00809315567002453]],[[25,-0.9637811183929443,1,8],[22,-1.3980875611305237,2,3],[0.6671662195822292],[13,1.2886765599250793,4,7],[20,-0.9749386310577393,5,6],[0.21517330828114586],[-0.5721082480005493],[0.3124530581825527],[27,2.5278555154800415,9,16],[28,1.1899483799934387,10,13],[29,2.0305018424987793,11,12],[-0.6830123198888817],[-1.5619305035717244],[22,-0.16166698187589645,14,15],[-0.6924517041265149],[-0.04605162972168329],[0.16634090131163576]],[[13,1.4927111864089966,1,14],[14,1.3036582469940186,2,9],[29,-0.3731165677309036,3,6],[28,0.012178939767181873,4,5],[-0.29313870863355485],[-0.721278403144849],[9,0.9768321812152863,7,8],[-0.6797129195279572],[-1.2024234579719868],[22,0.1719423532485962,10,13],[9,0.22123440355062485,11,12],[-0.25964505413359945],[0.7365190526600282],[-0.855551707602179],[9,0.4106202721595764,15,16],[-0.17901671853955217],[1.0758933002471183]],[[26,1.2231236100196838,1,12],[13,1.7617722153663635,2,9],[29,-0.9032498300075531,3,6],[22,-0.708253026008606,4,5],[-0.1077604122440769],[-0.5451150621087448],[26,-1.1188032627105713,7,8],[-1.1018423632662384],[-0.6645847319381606],[23,-0.3618026226758957,10,11],[0.6903893160512568],[-0.47466173595576155],[10,1.222311556339264,13,16],[8,0.41418902575969696,14,15],[-0.001003475350799171],[1.051976614735749],[7,-0.43095967173576355,17,18],[0.15005250486407906],[-0.8698388904018569]],[[13,1.3042751550674438,1,16],[10,-0.569868415594101,2,9],[0,0.7676518559455872,3,6],[28,0.37456417083740234,4,5],[-0.5704949242486218],[-0.05345749757844196],[12,-0.17378398030996323,7,8],[0.261861616507333],[-0.430859964030939],[15,-0.6151142120361328,10,13],[29,0.09575912356376648,11,12],[-1.272115568724883],[-0.6669345706928731],[24,0.06705138459801674,14,15],[-0.8301607926573953],[-0.4381348438775764],[5,-0.20983143895864487,17,18],[0.5653888808206573],[0,0.1693764626979828,19,20],[-0.7641225941954081],[-0.06612570190644006]],[[13,1.7617722153663635,1,16],[10,-0.6828217506408691,2,9],[26,-1.0610074996948242,3,6],[12,-0.11954795569181442,4,5],[-0.5058621716462424],[-1.138423581256974],[13,-1.0612121224403381,7,8],[0.35566101001788253],[-0.3932434960404321],[13,0.018375171348452568,10,13],[14,1.265216052532196,11,12],[-0.8925997520004713],[-0.06061253797178557],[9,1.4553980827331543,14,15],[-0.5626278837699348],[0.4282633590240176],[9,0.2715705782175064,17,18],[-0.5178408769003118],[0.7151296962098378]]]}},"SELL":{"name":"Forest","passed":false,"cal":[-0.49344463534450955,-0.04770206333700215],"prior":0.42646013926389087,"n":7037,"mu":[2.236754015607489,0.8649881803411268,-0.6816473720833588,0.18334080825776797,0.1350118196588733,0.12089028340586118,6.024244398823986,1.1389255590948455,3.6437845246051888,3.5657270911474077,-5.150527019506471,-7.619915265359337,-0.0926153206837521,0.0015714708226668968,-0.39007067949800595,-3.068975217060994,-0.1556060821372744,-0.4021600113684809,0.0,0.027426460139263892,0.993206565643007,-0.5218132727014353,33.484565960187,-1.5946513889937084,-0.3441171027675345,50.211470319769916,-2.676903227717736,-5.38401474728929,-1.6833900489702733,13.306887896350748,0.0],"sd":[0.8882211403045389,0.05312528553290869,0.17335780611955093,0.16771875516048415,0.05312528553290869,0.692057220651486,0.741661131162173,0.7837350307433577,1.3069747537596537,1.3430818619643783,3.6332746875927833,4.418648142276612,1.6731659409501831,0.7881515125660742,2.8263917027048397,3.5991314533618732,0.3624814882710043,0.49033390319718273,1.0,0.16332253189163232,0.2619793859568625,0.49952395451474874,12.495768531040186,1.2356882089616252,0.37031646950659086,19.60596296460211,1.7262136779487622,3.0837638960516203,0.5535113769460542,7.5240964184447865,0.7282442127243384],"prob":{"kind":"forest","trees":[[[16,-0.950100764632225,1,12],[5,0.14831874519586563,2,5],[15,0.3855605572462082,3,4],[0.34710743801652894],[0.5144230769230769],[25,0.20474662631750107,6,9],[11,0.4898010343313217,7,8],[0.5393939393939394],[0.6878048780487804],[5,0.5450182259082794,10,11],[0.5547445255474452],[0.3974358974358974],[23,-0.9174968004226685,13,20],[17,-0.1995374858379364,14,17],[7,0.1688186079263687,15,16],[0.459214501510574],[0.2727272727272727],[5,0.10951027646660805,18,19],[0.18226600985221675],[0.323943661971831],[26,-1.2572553753852844,21,24],[3,-0.20363874733448029,22,23],[0.657608695652174],[0.4634146341463415],[20,-1.022085964679718,25,26],[0.35014005602240894],[0.43358891911946573]],[[12,1.0733500719070435,1,14],[12,0.25069496035575867,2,7],[13,-2.011999785900116,3,4],[0.622093023255814],[9,-0.5606951415538788,5,6],[0.33270499528746467],[0.42048710601719197],[12,0.40870366990566254,8,11],[11,0.5675170123577118,9,10],[0.5333333333333333],[0.7315436241610739],[12,0.4219237267971039,12,13],[0.256198347107438],[0.46550652579241764],[25,0.8325037956237793,15,22],[27,0.4117414653301239,16,19],[29,-0.053298961371183395,17,18],[0.2],[0.36065573770491804],[26,0.9758511781692505,20,21],[0.49050632911392406],[0.3333333333333333],[0.2112676056338028]],[[9,-1.0671232342720032,1,10],[6,1.0783482193946838,2,9],[9,-1.2292805910110474,3,6],[14,0.10196974128484726,4,5],[0.3430232558139535],[0.5677966101694916],[2,-0.19884705543518066,7,8],[0.19298245614035087],[0.35],[0.19393939393939394],[11,-1.472758948802948,11,18],[10,-1.3653382062911987,12,15],[27,-2.5181676149368286,13,14],[0.3816793893129771],[0.20606060606060606],[29,1.7512648701667786,16,17],[0.35555555555555557],[0.4722222222222222],[13,-1.9203271269798279,19,20],[0.6134969325153374],[13,-0.3707498461008072,21,22],[0.3897662665824384],[0.46678728353579735]],[[13,-2.011999785900116,1,2],[0.6473988439306358],[9,-0.4201784282922745,3,10],[13,0.9503229260444641,4,7],[24,-0.7690898180007935,5,6],[0.23333333333333334],[0.414195430238211],[4,0.14151246845722198,8,9],[0.385],[0.18090452261306533],[11,-1.0390959978103638,11,14],[24,0.8370714783668518,12,13],[0.3449920508744038],[0.48412698412698413],[15,-1.3708462715148926,15,16],[0.6385542168674698],[0.4531015882529218]],[[9,-0.5627351701259613,1,14],[11,0.08204134926199913,2,9],[9,-0.9014076590538025,3,6],[10,0.3022647798061371,4,5],[0.5289256198347108],[0.304],[13,0.0893181748688221,7,8],[0.2978723404255319],[0.14285714285714285],[29,-1.1781718730926514,10,11],[0.5806451612903226],[22,0.24416877329349518,12,13],[0.4541607898448519],[0.35216346153846156],[12,1.0913931727409363,15,22],[14,-0.5094134509563446,16,19],[7,-0.48646335303783417,17,18],[0.5189873417721519],[0.38290598290598293],[7,-0.9271638989448547,20,21],[0.3308270676691729],[0.4968],[6,0.49716411530971527,23,26],[27,0.5853782296180725,24,25],[0.508695652173913],[0.30201342281879195],[0.2111801242236025]],[[22,2.118757963180542,1,14],[23,-1.4176691174507141,2,7],[13,-0.5070111304521561,3,4],[0.25],[22,-0.8500196635723114,5,6],[0.4627659574468085],[0.26666666666666666],[15,-1.3492997884750366,8,11],[12,0.4095498323440552,9,10],[0.717948717948718],[0.49101796407185627],[8,0.6067081093788147,12,13],[0.4264934057408844],[0.5010438413361169],[0.22556390977443608]],[[13,-2.011999785900116,1,2],[0.6257668711656442],[0,-0.3525131046772003,3,8],[1,-1.775519847869873,4,5],[0.25906735751295334],[12,0.2501664385199547,6,7],[0.3613109512390088],[0.43932748538011696],[11,-1.0591779947280884,9,12],[26,-1.501272976398468,10,11],[0.4772727272727273],[0.3113207547169811],[13,1.1559176445007324,13,14],[0.45977742448330683],[0.6007326007326007]],[[13,-2.011999785900116,1,2],[0.601123595505618],[16,-0.950100764632225,3,10],[14,-0.4486638307571411,4,7],[10,-0.14084669202566147,5,6],[0.503448275862069],[0.7348484848484849],[13,0.590069442987442,8,9],[0.4981549815498155],[0.3511450381679389],[11,-1.0692275762557983,11,14],[26,-1.2623271346092224,12,13],[0.43089430894308944],[0.2755741127348643],[23,0.6898598372936249,15,16],[0.43758461955050093],[0.3698529411764706]],[[13,-2.011999785900116,1,2],[0.6208791208791209],[20,-0.6161770224571228,3,10],[13,0.3894742876291275,4,7],[12,0.2501664385199547,5,6],[0.3516483516483517],[0.4672897196261682],[5,0.18627957999706268,8,9],[0.255125284738041],[0.41125541125541126],[2,-0.012404758483171463,11,14],[7,-0.5921326577663422,12,13],[0.5649606299212598],[0.4551333872271625],[14,-1.6799965500831604,15,16],[0.6102941176470589],[0.3970917225950783]],[[26,-1.1438549757003784,1,10],[22,-0.5189233422279358,2,5],[20,1.2344216108322144,3,4],[0.34146341463414637],[0.5271317829457365],[0,1.4702951908111572,6,9],[28,-0.7750333249568939,7,8],[0.7880794701986755],[0.5575757575757576],[0.4],[6,-1.9977794885635376,11,12],[0.25136612021857924],[24,-0.5890364646911621,13,16],[22,0.6556007862091064,14,15],[0.29065040650406504],[0.4235294117647059],[23,1.2277001738548279,17,18],[0.42828282828282827],[0.5963855421686747]],[[16,-0.950100764632225,1,10],[12,-1.0273024439811707,2,3],[0.6823529411764706],[1,0.5216831266880035,4,7],[15,0.7878223955631256,5,6],[0.40308370044052866],[0.6015037593984962],[7,-0.1312272697687149,8,9],[0.4979757085020243],[0.7346938775510204],[12,1.0567089915275574,11,18],[14,0.8886077404022217,12,15],[15,1.6259893774986267,13,14],[0.408871523787635],[0.6],[8,-0.005480412859469652,16,17],[0.6198347107438017],[0.43700787401574803],[6,-0.8045003414154053,19,20],[0.23157894736842105],[6,0.3662455379962921,21,22],[0.43515850144092216],[0.296875]],[[13,-2.011999785900116,1,2],[0.6263736263736264],[13,-1.0843130350112915,3,10],[14,-0.582768976688385,4,7],[22,-0.43913988769054413,5,6],[0.17058823529411765],[0.34911242603550297],[28,-0.46405233442783356,8,9],[0.31547619047619047],[0.4564102564102564],[20,-0.6563486456871033,11,14],[14,-0.8638822138309479,12,13],[0.5273972602739726],[0.36455059710873666],[22,-0.29301632940769196,15,16],[0.4886677722498618],[0.41963943229766015]],[[13,-2.011999785900116,1,2],[0.6596858638743456],[8,-0.3431362807750702,3,10],[13,-0.808249443769455,4,7],[2,0.02545503992587328,5,6],[0.3237410071942446],[0.18705035971223022],[9,-0.01061906898394227,8,9],[0.41167355371900827],[0.32593856655290104],[22,-1.7677737474441528,11,12],[0.2421875],[12,1.6632567644119263,13,14],[0.46387726638772664],[0.28865979381443296]],[[22,-1.0767348408699036,1,8],[7,-0.7055459916591644,2,3],[0.5727272727272728],[7,-0.37221141159534454,4,5],[0.20614035087719298],[22,-1.2075948119163513,6,7],[0.43018867924528303],[0.20300751879699247],[26,-1.1148229837417603,9,14],[5,0.1171402782201767,10,13],[25,-0.373296856880188,11,12],[0.5838150289017341],[0.3917910447761194],[0.6303501945525292],[27,-0.9285734593868256,15,18],[23,-1.2960450053215027,16,17],[0.36065573770491804],[0.2125],[12,-1.5101066827774048,19,20],[0.5629370629370629],[0.43354297693920335]],[[13,-0.4114685207605362,1,10],[24,0.8345282077789307,2,9],[23,0.47910842299461365,3,6],[22,-0.7186272442340851,4,5],[0.3072289156626506],[0.44128553770086526],[6,0.49811744689941406,7,8],[0.3538011695906433],[0.1834319526627219],[0.5205479452054794],[29,1.827910840511322,11,18],[4,-0.18085280805826187,12,15],[13,0.9782398343086243,13,14],[0.46611909650924027],[0.5889724310776943],[22,1.4182026386260986,16,17],[0.42917054986020503],[0.27898550724637683],[0.29004329004329005]],[[23,-1.5295206308364868,1,6],[20,-0.5442468822002411,2,3],[0.4296875],[9,1.0010693669319153,4,5],[0.1834319526627219],[0.33884297520661155],[13,-1.993880271911621,7,8],[0.6707317073170732],[13,-0.808249443769455,9,12],[8,-0.4563266634941101,10,11],[0.26430517711171664],[0.42765273311897106],[9,-1.0693272948265076,13,14],[0.35537190082644626],[0.45949367088607596]],[[3,2.7761049270629883,1,10],[13,-1.9493831992149353,2,3],[0.572972972972973],[13,-1.0282997488975525,4,7],[22,-0.8160694539546967,5,6],[0.225],[0.3892988929889299],[9,-0.864628940820694,8,9],[0.38072289156626504],[0.44646635632670334],[0.2302158273381295]],[[13,-1.9203271269798279,1,2],[0.6117021276595744],[0,-1.4885178804397583,3,6],[26,0.6243613064289093,4,5],[0.42424242424242425],[0.22746781115879827],[27,-1.0478071570396423,7,10],[15,-0.9893410503864288,8,9],[0.43342036553524804],[0.27230046948356806],[12,1.064168632030487,11,12],[0.44985731757032205],[0.36150845253576075]],[[4,-0.7934545576572418,1,10],[13,1.1497555375099182,2,9],[7,-0.5975860953330994,3,6],[5,0.42680419981479645,4,5],[0.6166666666666667],[0.4409448818897638],[20,0.7409143447875977,7,8],[0.4585635359116022],[0.32087227414330216],[0.672316384180791],[13,-1.7755576372146606,11,12],[0.6096256684491979],[12,1.5785203576087952,13,16],[26,-0.9085686802864075,14,15],[0.4759493670886076],[0.40072904009720534],[0.22857142857142856]],[[13,-2.011999785900116,1,2],[0.5978835978835979],[13,-1.0843130350112915,3,8],[13,-1.2461379766464233,4,7],[7,0.34551551938056946,5,6],[0.33225806451612905],[0.4726027397260274],[0.15736040609137056],[11,-1.0561370253562927,9,12],[13,-0.39102089405059814,10,11],[0.20408163265306123],[0.39008264462809916],[22,1.3802497386932373,13,14],[0.460366481367099],[0.35494880546075086]],[[13,-1.9493831992149353,1,2],[0.5696969696969697],[26,1.6288792490959167,3,10],[11,-0.8302124440670013,4,7],[25,0.620994359254837,5,6],[0.4168421052631579],[0.30574324324324326],[13,-1.0843130350112915,8,9],[0.3282442748091603],[0.4392103205629398],[0.24242424242424243]],[[15,1.6474247574806213,1,14],[13,-1.035858929157257,2,7],[13,-2.011999785900116,3,4],[0.5974842767295597],[13,-1.2461379766464233,5,6],[0.36147186147186144],[0.18828451882845187],[9,0.3067816346883774,8,11],[2,0.2434867024421692,9,10],[0.45064377682403434],[0.37686302342086586],[12,1.1026512384414673,12,13],[0.5006451612903225],[0.3333333333333333],[0.6022727272727273]],[[13,-1.9493831992149353,1,2],[0.6424581005586593],[13,-1.0565159320831299,3,10],[1,0.5820885002613068,4,7],[13,-1.2461379766464233,5,6],[0.4560810810810811],[0.22527472527472528],[14,-0.5210610330104828,8,9],[0.2631578947368421],[0.14173228346456693],[1,1.5991002321243286,11,14],[26,-0.9799097180366516,12,13],[0.495364238410596],[0.41538756715272446],[0.6078431372549019]],[[13,-1.7755576372146606,1,4],[9,0.40262170135974884,2,3],[0.7101449275362319],[0.4230769230769231],[9,-1.0177424550056458,5,10],[0,-0.8189178705215454,6,9],[14,0.7111729979515076,7,8],[0.3346534653465347],[0.4930875576036866],[0.25523012552301255],[5,-1.0983036160469055,11,14],[26,-0.9066084623336792,12,13],[0.4666666666666667],[0.29411764705882354],[12,1.0567089915275574,15,16],[0.4528936742934051],[0.3690176322418136]],[[9,-0.48882679641246796,1,14],[25,-0.7802397012710571,2,7],[24,0.6435184180736542,3,6],[23,0.8234227895736694,4,5],[0.4798387096774194],[0.3141592920353982],[0.5815217391304348],[13,0.46843528747558594,8,11],[7,-0.5275599360466003,9,10],[0.4740566037735849],[0.3673202614379085],[15,-0.3779049515724182,12,13],[0.1956521739130435],[0.32989690721649484],[11,0.049739373847842216,15,22],[7,-0.6656583845615387,16,19],[4,-0.641812264919281,17,18],[0.6266666666666667],[0.4178082191780822],[14,-0.4734934866428375,20,21],[0.3479960899315738],[0.43888354186718],[27,0.17136533558368683,23,26],[25,-0.5057320892810822,24,25],[0.43410852713178294],[0.6402266288951841],[20,-0.0708831436932087,27,28],[0.39178515007898895],[0.49195402298850577]],[[22,1.103987991809845,1,10],[13,-2.011999785900116,2,3],[0.5958904109589042],[13,-1.0843130350112915,4,7],[13,-1.3168432712554932,5,6],[0.4154727793696275],[0.2206405693950178],[9,-1.0461959838867188,8,9],[0.3608108108108108],[0.4468599033816425],[4,0.09432456642389297,11,16],[14,0.12633942812681198,12,13],[0.5668449197860963],[14,0.7520518600940704,14,15],[0.2716049382716049],[0.42],[13,0.4587980955839157,17,20],[11,0.9627699851989746,18,19],[0.2623762376237624],[0.4380165289256198],[0.1103448275862069]],[[6,-1.5857709050178528,1,4],[6,-1.9838600158691406,2,3],[0.4],[0.6244131455399061],[16,-0.950100764632225,5,12],[8,0.11401122808456421,6,9],[22,-0.21360522508621216,7,8],[0.5683229813664596],[0.3395225464190981],[25,0.30715714395046234,10,11],[0.6650485436893204],[0.5],[22,1.0831505060195923,13,16],[23,-0.8882337212562561,14,15],[0.35496688741721855],[0.4356361829025845],[7,-0.8205654621124268,17,18],[0.5078125],[0.3190546528803545]],[[2,1.9310248494148254,1,12],[12,1.4696686267852783,2,9],[22,1.645873248577118,3,6],[9,-0.4864368885755539,4,5],[0.3995061728395062],[0.4730935985717929],[6,-0.21016857773065567,7,8],[0.42142857142857143],[0.22966507177033493],[4,0.1346072405576706,10,11],[0.3768844221105528],[0.2204724409448819],[6,0.2563411146402359,13,14],[0.36],[0.23493975903614459]],[[25,1.1570812463760376,1,16],[7,-0.585261881351471,2,9],[1,0.6380378901958466,3,6],[11,-0.5105021297931671,4,5],[0.5301724137931034],[0.4190585533869116],[24,-0.2541188895702362,7,8],[0.4652777777777778],[0.649402390438247],[6,0.513599306344986,10,13],[5,-1.4994327425956726,11,12],[0.2537313432835821],[0.44825174825174824],[12,0.9422394931316376,14,15],[0.38976377952755903],[0.2675438596491228],[14,-0.07218749076128006,17,22],[29,0.07420122623443604,18,19],[0.4125874125874126],[11,-1.319105625152588,20,21],[0.3373493975903614],[0.19696969696969696],[20,0.21605326235294342,23,26],[27,-0.3732859641313553,24,25],[0.487012987012987],[0.2810810810810811],[0.5555555555555556]],[[3,1.9434793591499329,1,14],[2,0.8377963900566101,2,9],[14,-1.176334798336029,3,6],[15,0.7348761558532715,4,5],[0.5422535211267606],[0.4122137404580153],[14,-0.9249184727668762,7,8],[0.2898550724637681],[0.41593475533249685],[11,-0.9689978063106537,10,11],[0.3357664233576642],[0,-1.439306616783142,12,13],[0.36],[0.5709779179810726],[25,-0.43123480677604675,15,16],[0.22302158273381295],[29,0.2556694447994232,17,18],[0.42857142857142855],[0.3284671532846715]],[[12,1.5785203576087952,1,14],[16,-0.950100764632225,2,7],[11,1.0108064413070679,3,6],[11,0.6824744045734406,4,5],[0.4798439531859558],[0.6609195402298851],[0.37254901960784315],[9,-1.0544047355651855,8,11],[9,-1.1419522762298584,9,10],[0.37961335676625657],[0.18493150684931506],[11,-1.4889847040176392,12,13],[0.3286384976525822],[0.4286660777385159],[14,1.310702383518219,15,16],[0.21678321678321677],[0.3643410852713178]],[[13,-2.011999785900116,1,2],[0.6],[26,0.915928065776825,3,8],[26,0.8504077196121216,4,7],[13,-0.3707498461008072,5,6],[0.36965589155370177],[0.4497594869053982],[0.6466666666666666],[20,-1.043021023273468,9,10],[0.21982758620689655],[7,-0.6301332116127014,11,12],[0.4588607594936709],[0.30544747081712065]],[[26,-1.2724761366844177,1,8],[14,-0.007212212774902582,2,7],[11,-1.689719557762146,3,4],[0.31746031746031744],[15,-0.04142475128173828,5,6],[0.4258373205741627],[0.6054421768707483],[0.634020618556701],[27,-1.0551043152809143,9,14],[5,-0.19587888568639755,10,11],[0.1949685534591195],[9,0.7725816071033478,12,13],[0.5088757396449705],[0.20666666666666667],[13,-1.0843130350112915,15,18],[8,-0.49422720074653625,16,17],[0.21844660194174756],[0.3850746268656716],[20,-0.5326359272003174,19,20],[0.3927233814874264],[0.46818312697955655]],[[16,-0.950100764632225,1,8],[25,1.0627286434173584,2,7],[0,-1.0444262623786926,3,4],[0.34591194968553457],[22,-0.407806858420372,5,6],[0.6975308641975309],[0.4430147058823529],[0.6],[11,-1.0561227798461914,9,16],[15,-0.7022472023963928,10,13],[26,-1.2014611959457397,11,12],[0.4931506849315068],[0.2994652406417112],[26,-0.27211742103099823,14,15],[0.17889908256880735],[0.36885245901639346],[20,-0.29452618956565857,17,20],[22,1.4674877524375916,18,19],[0.4120734908136483],[0.28040540540540543],[8,-0.3428349196910858,21,22],[0.4070904645476773],[0.5021834061135371]],[[0,-1.487927258014679,1,4],[20,-0.5701486170291901,2,3],[0.2057142857142857],[0.3419354838709677],[15,1.7479467391967773,5,12],[1,0.08993342146277428,6,9],[13,-1.7471356391906738,7,8],[0.6071428571428571],[0.3880597014925373],[9,0.4380945861339569,10,11],[0.4744367417677643],[0.4076086956521739],[0.65]],[[13,-1.9493831992149353,1,2],[0.6055555555555555],[24,-2.315671443939209,3,4],[0.6197183098591549],[13,-1.0428608059883118,5,8],[8,0.06894082576036453,6,7],[0.27640449438202247],[0.42696629213483145],[0,-0.5585859417915344,9,10],[0.3787602552415679],[0.4402730375426621]],[[4,-0.08993342146277428,1,14],[13,-0.29005785286426544,2,9],[20,0.905371218919754,3,6],[12,-0.8871476054191589,4,5],[0.5182481751824818],[0.38095238095238093],[20,1.3912931680679321,7,8],[0.21774193548387097],[0.3617021276595745],[20,-1.373483955860138,10,11],[0.3291139240506329],[12,0.9284215569496155,12,13],[0.5215311004784688],[0.3981818181818182],[11,-0.9936499297618866,15,18],[9,0.43091779947280884,16,17],[0.3855932203389831],[0.27049180327868855],[1,0.01785324700176716,19,22],[15,-0.22243567556142807,20,21],[0.4930232558139535],[0.3989501312335958],[0.2028985507246377]],[[5,-0.15057893842458725,1,12],[27,-0.8890697360038757,2,7],[8,0.09820441156625748,3,4],[0.15827338129496402],[11,-1.3245978355407715,5,6],[0.285140562248996],[0.5039370078740157],[29,0.8237487375736237,8,11],[26,0.8878618478775024,9,10],[0.42291762540266914],[0.3125],[0.59375],[0,-1.5594466924667358,13,14],[0.27631578947368424],[6,-1.6977428793907166,15,16],[0.29365079365079366],[15,-1.0657389760017395,17,18],[0.5532407407407407],[0.45290903246544517]],[[0,-1.4877219200134277,1,4],[29,-0.5865618288516998,2,3],[0.2392638036809816],[0.38],[11,0.24044214934110641,5,12],[4,-0.7019887566566467,6,9],[28,-0.4621630162000656,7,8],[0.3918269230769231],[0.5338345864661654],[5,-2.0421513319015503,10,11],[0.22727272727272727],[0.38849520633597334],[25,0.39558011293411255,13,16],[15,1.4303857684135437,14,15],[0.43911290322580643],[0.6260162601626016],[26,0.08636652305722237,17,18],[0.7251908396946565],[0.5238095238095238]],[[12,0.25069496035575867,1,14],[15,0.7225612103939056,2,9],[25,0.6502021253108978,3,6],[26,-1.1671226620674133,4,5],[0.5025380710659898],[0.39031679617453674],[7,-0.6460875570774078,7,8],[0.4372093023255814],[0.2855421686746988],[6,-0.7795213460922241,10,11],[0.34328358208955223],[23,0.6993303894996643,12,13],[0.532051282051282],[0.3769633507853403],[9,-1.3700690269470215,15,16],[0.6335403726708074],[12,0.40870366990566254,17,20],[1,0.1738082319498062,18,19],[0.525974025974026],[0.7548387096774194],[15,-1.477719485759735,21,22],[0.29743589743589743],[0.4411764705882353]]]},"ev":{"kind":"forest","trees":[[[27,-1.0746285915374756,1,10],[25,0.39493605494499207,2,5],[5,0.22431422024965286,3,4],[-0.4949269886691184],[0.4451736987739925],[9,0.6834540963172913,6,9],[5,-0.1746879667043686,7,8],[-1.1162297383898487],[-0.2872916846616465],[-1.487627953126237],[26,-1.1739832162857056,11,14],[3,-0.20363874733448029,12,13],[0.7596256014489805],[-0.2859849318928263],[16,-0.950100764632225,15,18],[5,0.16407109797000885,16,17],[-0.2596298042942222],[0.3067849512029557],[8,1.710886001586914,19,20],[-0.261076441538623],[-1.0141482234386088]],[[27,-1.002309262752533,1,12],[25,0.39493605494499207,2,5],[14,-1.0724326968193054,3,4],[-0.6931892643816429],[0.24386649302963298],[9,0.538019061088562,6,9],[24,-0.1446811631321907,7,8],[-0.9925029937304575],[-0.17342890418979773],[25,1.2124417424201965,10,11],[-2.0614007563163304],[-0.9686998408824934],[24,-0.2557487189769745,13,18],[5,0.8883312046527863,14,17],[10,-1.2574489116668701,15,16],[0.4474112031413246],[-0.3701048466953089],[-1.1697850848194076],[4,-0.7543502748012543,19,22],[23,-0.46638958156108856,20,21],[0.927490897523449],[-0.029189809132027258],[11,0.31648769974708557,23,24],[-0.4026181837177625],[-0.11911589736505777]],[[23,-1.690101683139801,1,4],[20,-0.3462474197149277,2,3],[-0.1828648431989151],[-1.4041640595773344],[8,1.608508050441742,5,12],[22,-0.26750847697257996,6,9],[12,-1.6252061128616333,7,8],[-0.7078228791457073],[-0.006887454107570921],[9,1.4264312982559204,10,11],[-0.2271165226166019],[-1.315596501059588],[13,0.11244871839880943,13,14],[-0.22757971126318552],[-1.494599978626379]],[[13,-2.011999785900116,1,2],[0.48520813211697067],[27,-1.0411659479141235,3,10],[3,0.12482673302292824,4,7],[15,-0.6639690697193146,5,6],[-0.036377822144180796],[-0.9154444317224937],[15,-0.9630171656608582,8,9],[-0.47094477776787996],[-1.4670609151099383],[22,2.1699951887130737,11,14],[29,-1.0480793714523315,12,13],[0.15138360010419563],[-0.23242287589310556],[-0.9636139715423224]],[[12,1.0895785093307495,1,14],[14,-0.5094134509563446,2,7],[0,1.7220436930656433,3,6],[7,-0.4852673262357712,4,5],[0.05150287052683112],[-0.4913795566626044],[-1.3433292845933582],[0,1.3422438502311707,8,11],[11,-0.011850458104163408,9,10],[-0.36089285476397975],[-0.07941118798282133],[2,-0.8439942300319672,12,13],[-0.8419916151751757],[0.8166986858175896],[0,0.6619529724121094,15,20],[6,0.49716411530971527,16,19],[6,-0.8459298312664032,17,18],[-0.7011275606287876],[0.07869826183756326],[-0.8719419965797085],[-1.1914742209272284]],[[23,-1.4176691174507141,1,6],[25,0.22798782587051392,2,3],[-0.26734478166087855],[29,2.0488520860671997,4,5],[-1.472392880213314],[-0.6278645240522157],[22,1.1168288588523865,7,12],[15,-1.3708462715148926,8,9],[0.5776023558245758],[12,-1.6981512308120728,10,11],[-0.7729158956336794],[-0.15107455613309323],[11,-0.147444486618042,13,14],[-1.2921825335790191],[1,0.21688876301050186,15,16],[-0.6217690768429666],[-0.05224801564838412]],[[11,-1.0572316646575928,1,8],[0,1.3465293049812317,2,7],[26,-1.6506482362747192,3,4],[0.4394784600736312],[24,-0.20501765608787537,5,6],[-1.1154652178846205],[-0.25129745128164016],[-1.3614747435535466],[9,1.9884300231933594,9,16],[3,1.7271718382835388,10,13],[14,-0.40261878073215485,11,12],[-0.37275611874740017],[-0.11058602829633554],[8,-0.37124212086200714,14,15],[-0.13384243422665235],[-0.8648383523961838],[0.7469368698682559]],[[27,-0.8644717037677765,1,10],[28,-0.7328598499298096,2,5],[8,0.4400226026773453,3,4],[-0.5525587758733569],[0.947790834831818],[7,-0.6656669676303864,6,7],[-0.3370782976779255],[24,-0.07475180551409721,8,9],[-1.4199796159248717],[-0.5758928008135101],[15,1.6276915669441223,11,18],[24,0.10394543781876564,12,15],[15,0.671487957239151,13,14],[-0.2801750199241644],[-0.7632140459740279],[9,0.7762820422649384,16,17],[-0.15947840319470916],[0.4748846057382569],[0.619776300291415]],[[11,-1.698866367340088,1,6],[3,0.7382471859455109,2,5],[1,0.08819906041026115,3,4],[-0.9645872535682167],[-1.5902004712529865],[-0.1904651417305846],[26,-1.2256746292114258,7,12],[5,-0.26794710755348206,8,9],[-0.1131430749686006],[2,-0.5775370001792908,10,11],[-0.11308139956805574],[1.035819709587694],[27,-0.12713421136140823,13,16],[2,-0.6827111542224884,14,15],[0.028900321438058423],[-0.6734107501190313],[27,-0.057367268949747086,17,18],[0.6100672773644816],[-0.19010683683363683]],[[11,-0.8405916392803192,1,8],[13,-1.6687525510787964,2,3],[0.3493953294956832],[7,0.4421769827604294,4,7],[26,-1.3948036432266235,5,6],[0.06938785265448337],[-0.7593515918102209],[-1.3559864027488493],[26,-1.1401538252830505,9,14],[10,-1.1523998379707336,10,11],[-0.15621003867581942],[23,-0.15507317334413528,12,13],[0.4473272423968469],[0.891723249436735],[5,-0.293698251247406,15,18],[7,-0.15807870030403137,16,17],[-0.22503008510008674],[-0.7538122111553821],[2,-0.8159198760986328,19,20],[-0.3789060936705605],[-0.08116546454400381]],[[16,-0.950100764632225,1,12],[9,0.3310789316892624,2,9],[4,-0.3866684138774872,3,6],[20,-0.08571134507656097,4,5],[0.03685796023820126],[0.5729112211948566],[13,0.5885142982006073,7,8],[0.06465572614432345],[-0.7270643344794426],[3,-0.3941759765148163,10,11],[0.1692523572385431],[1.0676880306619607],[13,-2.011999785900116,13,14],[0.617039242661998],[11,0.025534543208777905,15,18],[22,1.1106142401695251,16,17],[-0.45169235911182004],[-1.3369673582970338],[20,1.0893211960792542,19,20],[-0.1495657019984852],[-0.6301556353316458]],[[0,1.7188120484352112,1,10],[13,-1.9493831992149353,2,3],[0.7368386588019884],[11,-0.842179149389267,4,7],[22,-0.0036083337909076363,5,6],[-0.49832409750037754],[-1.1769281131561868],[8,1.4045568704605103,8,9],[-0.18285515949992387],[-0.8513788958647478],[10,-0.25749996304512024,11,12],[-1.5674227924864543],[-0.42417129880649845]],[[13,-2.011999785900116,1,2],[0.5838289878666287],[22,-1.7902949452400208,3,4],[-1.0315430902776574],[13,-0.4114685207605362,5,8],[16,-0.950100764632225,6,7],[0.18436261609613447],[-0.5377984498582685],[22,1.940828561782837,9,10],[-0.1653890585507177],[-0.9781649794295677]],[[22,-1.0767348408699036,1,8],[20,1.0303463339805603,2,7],[22,-1.2047064304351807,3,6],[7,-0.37221141159534454,4,5],[-0.6190156023184566],[-0.09553981780451579],[-1.0935114428892116],[-1.2636197789621286],[9,1.546501636505127,9,16],[3,1.7918370962142944,10,13],[9,0.7587059438228607,11,12],[-0.1708389959016657],[0.2606703752270907],[0,-0.7431272864341736,14,15],[-0.3712440535680104],[-1.0883914019183638],[15,-0.504823237657547,17,18],[-0.0863905735735902],[-1.1066960730487765]],[[27,-1.0255029201507568,1,10],[15,-0.6717199385166168,2,7],[25,-0.0094010503962636,3,4],[0.39052298651340794],[7,-0.3008319139480591,5,6],[-1.121154049758065],[0.161192836147272],[0,0.3231223076581955,8,9],[-0.7186661026222038],[-1.5842812195273452],[9,-1.2348806262016296,11,16],[0,-1.2000198364257812,12,15],[7,-0.510065495967865,13,14],[0.1162440370955243],[-0.256591890565958],[0.5827966241244625],[1,0.9070488214492798,17,20],[8,1.4436916708946228,18,19],[-0.2840961616713874],[-0.853990694471532],[15,1.0693302154541016,21,22],[-0.05633892245401251],[0.8086105556778566]],[[11,-1.0565347075462341,1,10],[0,0.6915467381477356,2,7],[15,-0.3321997672319412,3,6],[1,0.22876589000225067,4,5],[-0.9987465740631426],[-0.29919209777745615],[0.13062462419322432],[12,-0.4762566238641739,8,9],[-0.8069462212884964],[-1.9207369782598414],[13,-1.993880271911621,11,12],[0.7225948320024955],[24,0.42560915648937225,13,16],[13,-1.0565159320831299,14,15],[-0.9150669303409988],[-0.19254757275776146],[2,1.6729936599731445,17,18],[-0.0040827285877546166],[-0.49053855219326564]],[[29,-0.39450377225875854,1,10],[2,1.5921713709831238,2,9],[2,0.8356815874576569,3,6],[8,-1.2312986254692078,4,5],[0.3003502193857837],[-0.20515735091501894],[11,0.8769771754741669,7,8],[0.7631660215486952],[0.03603759635731594],[-0.7286029396956539],[0,0.7652511596679688,11,16],[26,-1.3922600746154785,12,13],[0.5244564335548496],[4,-0.2666667699813843,14,15],[-0.15773329476167985],[-0.5031441188225503],[3,0.11221394315361977,17,20],[1,1.064267337322235,18,19],[-0.5606084096078523],[0.10237957136462562],[14,-0.6463733911514282,21,22],[-1.8879129911797294],[-0.7285913969068918]],[[11,-1.4748800992965698,1,6],[8,2.151659369468689,2,5],[9,0.5591099560260773,3,4],[-0.7267011424815915],[-1.5324787933063488],[-0.21981036325414674],[13,-1.9203271269798279,7,8],[0.6569332977015044],[13,-1.0428608059883118,9,12],[0,0.8886702954769135,10,11],[-0.3049827164690701],[-1.1095765371030617],[9,1.9884300231933594,13,14],[-0.20987854634486774],[0.6952710217476227]],[[4,-0.8543164134025574,1,14],[14,-0.6330155432224274,2,7],[0,0.7110922336578369,3,6],[6,0.14691071212291718,4,5],[-0.42846779740647656],[0.2852082041539012],[-0.8914123511643607],[23,0.09909366443753242,8,11],[28,-0.3012959361076355,9,10],[0.8589248562155979],[-0.10087826751571183],[14,0.2819330543279648,12,13],[0.336632647141676],[-0.37354898168221556],[11,-1.0021817088127136,15,20],[29,0.9066355526447296,16,17],[-1.2547359896931924],[3,0.4138820022344589,18,19],[-0.081436324011024],[-1.0667903645285068],[22,0.2546045631170273,21,24],[15,-1.0841866731643677,22,23],[0.3958095830450933],[-0.17944553646807546],[11,0.1713372841477394,25,26],[-0.7531560811536125],[-0.30196729245567394]],[[8,2.641991376876831,1,16],[11,-0.842179149389267,2,9],[13,0.0893181748688221,3,6],[6,0.26695989072322845,4,5],[-0.6915392976864534],[-1.374259408215384],[0,0.6654667258262634,7,8],[0.19903933887584593],[-0.9787687375288311],[22,1.3802497386932373,10,13],[3,-0.4127240628004074,11,12],[-0.24660562093080324],[-0.010920121703351304],[23,1.2286484837532043,14,15],[-0.9175564018413396],[0.08145592174283439],[-1.252223150124519]],[[11,-0.8302124440670013,1,10],[7,-0.8624050319194794,2,3],[0.048414239271321276],[5,0.13909585028886795,4,7],[11,-1.695711374282837,5,6],[-1.0825912450468136],[-0.36546346434571614],[27,-1.2812386751174927,8,9],[-0.6603779951508367],[-1.5373531602642156],[4,-1.3658884167671204,11,16],[26,0.27503810822963715,12,15],[23,0.024135511368513107,13,14],[0.17519965252796896],[-0.40177299062127053],[0.7638113342032432],[15,-0.11676573753356934,17,20],[28,-0.3327063024044037,18,19],[0.14989466353130632],[-0.2891330883142727],[6,-0.1764211505651474,21,22],[-0.16230927102742204],[-0.4803301530930046]],[[13,-1.0428608059883118,1,8],[13,-1.9203271269798279,2,3],[0.42138312319350163],[13,-1.2461379766464233,4,7],[4,0.788504034280777,5,6],[-0.7663600287991276],[-0.03206999382722507],[-1.422870508140077],[11,-1.0561370253562927,9,16],[22,-0.9535563290119171,10,13],[4,-0.23682893812656403,11,12],[0.3004755829919643],[-0.5509368811999857],[25,0.5004819482564926,14,15],[-0.3270894939696984],[-1.103469403679917],[12,1.0567089915275574,17,20],[15,-1.350853443145752,18,19],[0.6337766875016964],[-0.0962156422324574],[12,1.1092315912246704,21,22],[-1.202859938412006],[-0.3136167302662614]],[[13,-1.9493831992149353,1,2],[0.5875429981642998],[13,-1.0565159320831299,3,8],[9,1.1158707737922668,4,7],[0,-0.6053126454353333,5,6],[-0.17392046830771732],[-0.8479283580212063],[-1.7364027143841319],[4,-1.61482435464859,9,10],[0.6741559028643467],[11,-0.8347524702548981,11,12],[-0.5864577671832067],[-0.19890026131635316]],[[22,-1.1095651388168335,1,10],[9,0.3233701139688492,2,7],[7,-0.5947394967079163,3,4],[0.03230485411621294],[11,0.03658251650631428,5,6],[-0.766140572637914],[-0.03886072383798673],[0,0.8974149823188782,8,9],[-0.3804009316621553],[-1.3261955495783864],[13,-1.7181164622306824,11,14],[1,0.42174601554870605,12,13],[0.6531539496911851],[-0.15762201031782094],[12,1.0895785093307495,15,18],[12,0.25069496035575867,16,17],[-0.3186901878116766],[0.03612435964273351],[0,0.15315397828817368,19,20],[-0.2192695687885619],[-1.152180877481314]],[[11,0.0385381355881691,1,14],[0,0.8891875147819519,2,7],[24,-1.6329705715179443,3,4],[0.26930842913353265],[2,0.05579609237611294,5,6],[-0.19837380392930912],[-0.5570283025799541],[9,1.164412260055542,8,11],[22,-1.2329281568527222,9,10],[-1.256597410439472],[-0.2423366013059905],[1,-0.12822719663381577,12,13],[-0.5273091801432009],[-1.8310280942399597],[12,1.0567089915275574,15,22],[0,0.9777467846870422,16,19],[0,0.7608579397201538,17,18],[-0.10194312402146795],[-0.8243675866421448],[2,-0.3392091691493988,20,21],[-0.1092628824234605],[1.1837695018842447],[12,1.1576083302497864,23,24],[-0.9206335649176306],[1,0.7880200445652008,25,26],[-0.5442196805860671],[0.20878323240721877]],[[24,-0.4637768715620041,1,14],[26,-1.2153066396713257,2,7],[0,1.3741012215614319,3,6],[5,0.5343540906906128,4,5],[-0.14982318337245665],[0.8558578381658372],[-0.7942559745024411],[27,-0.7246282398700714,8,11],[15,-0.7990011870861053,9,10],[-0.6887131643998131],[-1.7463794242466724],[24,-0.5464511811733246,12,13],[-0.43005161592216373],[-1.154527009365284],[8,1.4002408981323242,15,22],[22,0.9841074049472809,16,19],[20,1.730904221534729,17,18],[-0.14692115690522384],[0.5234028205479174],[13,0.1622893586754799,20,21],[-0.196776005117377],[-0.851691567970539],[28,0.848742812871933,23,24],[-1.306402571986037],[-0.3709696394679752]],[[24,-0.04570721462368965,1,10],[10,-2.4740642309188843,2,3],[0.33364236912437123],[9,1.4726977348327637,4,7],[11,-1.011029601097107,5,6],[-0.8391395184485383],[-0.27660272290522797],[26,-1.005001187324524,8,9],[-0.4737245060765166],[-1.7160195286718785],[12,0.15556883811950684,11,16],[11,-1.3051312565803528,12,13],[-1.0222313245545498],[29,0.6811005771160126,14,15],[-0.34025220690399227],[0.26558282761981855],[28,-0.342705637216568,17,20],[2,-0.6937518119812012,18,19],[0.9032054655069389],[0.006857060016847536],[12,1.0567089915275574,21,22],[0.053351397763289315],[-0.3762495335946312]],[[3,2.27580726146698,1,8],[8,2.647750735282898,2,7],[13,-2.011999785900116,3,4],[0.5385446040470928],[9,1.9939968585968018,5,6],[-0.25446075960217723],[0.851355948345315],[-0.9808629232974271],[27,-0.05483026057481766,9,10],[-1.3612675543897772],[-0.5631037819368941]],[[23,-0.9738830924034119,1,8],[15,-2.2024106979370117,2,3],[0.34282968213741843],[20,-0.814319521188736,4,5],[-0.0451744538074607],[2,0.3571936637163162,6,7],[-0.7319950237287202],[-1.46263814184918],[26,-0.99678635597229,9,14],[2,-0.8142879903316498,10,11],[-0.6248511659205488],[26,-1.4976921081542969,12,13],[-0.34708004582003626],[0.7214182814243102],[12,1.0567089915275574,15,18],[24,0.104878019541502,16,17],[-0.3952256054313653],[-0.10536988218365574],[9,0.46664413809776306,19,20],[-0.4041531383062858],[-1.7020458431634173]],[[3,1.9981147646903992,1,14],[11,-1.422118902206421,2,7],[5,-0.1564522683620453,3,4],[-1.173235948402033],[2,-0.4932499825954437,5,6],[-0.8728794222020938],[-0.06773955846761302],[2,0.8464206159114838,8,11],[4,-0.22058946639299393,9,10],[-0.15415916533060917],[-0.38213649624641277],[10,0.038322584703564644,12,13],[0.5123982585896395],[-0.05252148329952034],[25,-0.38486023247241974,15,16],[-1.3451143161350652],[-0.5103982496151307]],[[11,-1.6802605390548706,1,6],[13,-0.10999928414821625,2,3],[-1.3800709624245546],[9,0.7352814078330994,4,5],[-0.8577489255832144],[-0.18626397441635084],[16,-0.950100764632225,7,14],[1,0.5627262592315674,8,11],[24,0.04907642863690853,9,10],[-0.6922516972396738],[0.04302516636097315],[9,0.3576459288597107,12,13],[0.07096634220932645],[0.951626548631483],[0,1.6567806601524353,15,18],[12,1.0895785093307495,16,17],[-0.24425457420388258],[-0.5742383397869755],[14,-0.3920903950929642,19,20],[-1.4728748949479085],[-0.24093513307694212]],[[11,-1.0561370253562927,1,10],[0,0.6654667258262634,2,7],[20,0.46064265072345734,3,6],[0,-0.2787640690803528,4,5],[-0.9574956455029918],[-0.3960705056363799],[0.3151861744303386],[25,0.8689662516117096,8,9],[-0.6099120264509008],[-1.4209177480379767],[22,2.166019916534424,11,18],[24,-1.4012907147407532,12,15],[1,0.28227706253528595,13,14],[0.8128288480911539],[-0.1774910936616681],[24,-0.44675494730472565,16,17],[-0.5082295820990813],[-0.19241447837715603],[-1.1410123271591168]],[[27,-1.044478952884674,1,10],[26,-1.3690847158432007,2,5],[14,-0.7171744406223297,3,4],[-0.3861571167982903],[0.4752396878923034],[9,0.7261592149734497,6,9],[5,-0.19587888568639755,7,8],[-1.1143902294804136],[-0.026960824991128392],[-1.6351743881342398],[5,-0.6730644404888153,11,16],[9,0.5380570888519287,12,15],[25,0.2500974163413048,13,14],[-0.2321327311971931],[-0.5990693351643032],[-1.0935309980075791],[15,1.6399813890457153,17,20],[26,-1.1401538252830505,18,19],[0.38377854809002915],[-0.19160044255154693],[0.6885864884960243]],[[11,-1.0561227798461914,1,8],[8,2.2211891412734985,2,7],[29,0.7906284034252167,3,4],[-1.582867543813882],[27,-1.1827688217163086,5,6],[-0.8890411060282736],[-0.11184442407823739],[0.14563663165034516],[13,-1.9493831992149353,9,10],[0.7931687206931091],[13,-1.4787642359733582,11,12],[-0.9283376513698434],[22,1.9368038773536682,13,14],[-0.17010762548869218],[-0.8490628023365883]],[[15,1.7479467391967773,1,12],[23,-1.5756261348724365,2,5],[10,-2.143308162689209,3,4],[-0.25114101780512255],[-1.3084155865711409],[26,-1.3968623280525208,6,9],[5,0.2454363852739334,7,8],[0.032397935836276245],[0.8304608220129044],[9,1.6474210619926453,10,11],[-0.2825051795720024],[-1.2542399051091968],[0.6982532081447715]],[[13,-1.9493831992149353,1,2],[0.6395125042710181],[11,-1.063846468925476,3,8],[5,1.0091134309768677,4,7],[3,0.9018018841743469,5,6],[-1.0389885698954855],[-0.22595465868741144],[0.06477890319245351],[14,-0.40261878073215485,9,12],[26,-0.18435067683458328,10,11],[-0.789459754151594],[-0.24741177099389816],[9,0.7230203449726105,13,14],[-0.2647717371288063],[0.5125771379426965]],[[26,-0.36875104904174805,1,12],[24,-1.8780485391616821,2,5],[4,-0.22268198430538177,3,4],[0.6894964702857651],[-0.2452109254249914],[29,0.27901768684387207,6,9],[10,0.26475661993026733,7,8],[-0.24573319915752875],[-1.2572495629453524],[14,-1.3499958515167236,10,11],[-1.5912131249271968],[-0.7719367118045244],[8,0.20998366922140121,13,20],[6,0.7987982034683228,14,17],[9,0.4587949067354202,15,16],[-0.06311975298218939],[0.5977582880836876],[0,0.6975065767765045,18,19],[-0.1897997089899344],[-1.0550572769675013],[29,0.16246013343334198,21,24],[6,-0.012066794093698263,22,23],[-0.3858173788988406],[-1.2271961343294568],[2,0.7261772155761719,25,26],[0.029901823504425565],[-0.7170019335395335]],[[11,-0.422708660364151,1,10],[7,0.4914633482694626,2,7],[0,1.7227477431297302,3,6],[12,-1.5889265537261963,4,5],[-0.8986642395027985],[-0.20856110839967987],[-1.3486610679901285],[2,-0.2731168121099472,8,9],[-0.6605205140442549],[-1.5306387521684848],[23,0.09073488414287567,11,18],[11,0.2666880786418915,12,15],[9,0.8977617919445038,13,14],[-0.23315022478680061],[0.8878106586829767],[27,-0.06430710107088089,16,17],[0.8597810978548159],[0.1876114469376616],[9,0.882453203201294,19,22],[9,0.5693471133708954,20,21],[-0.2532079336325065],[0.47475044316255904],[7,0.4694061726331711,23,24],[-1.161718618093237],[0.1799737608223985]],[[8,-0.9386041164398193,1,14],[12,0.15556883811950684,2,9],[28,-0.6951351165771484,3,6],[11,0.5199312567710876,4,5],[-0.17940916164488485],[-0.6220908701481894],[28,0.03406916279345751,7,8],[0.3893879126282593],[-0.18867167391086256],[12,0.778850644826889,10,13],[7,0.007864041719585657,11,12],[0.2784687646027269],[0.7710087833404252],[-0.13150737107653626],[27,-1.0397565364837646,15,22],[26,-1.1982901096343994,16,19],[3,-0.4668061137199402,17,18],[-0.9445636582053176],[0.08348864893446523],[29,1.0465142130851746,20,21],[-1.7831699150811617],[-0.7105339209626851],[1,0.6849396228790283,23,26],[4,1.8260184526443481,24,25],[-0.36406405306953477],[0.1957581880896185],[20,1.1513403058052063,27,28],[0.015216057238385606],[-0.884714508397467]],[[11,-0.4013185501098633,1,16],[9,0.40037479996681213,2,9],[2,-0.012173410970717669,3,6],[25,0.3230973929166794,4,5],[0.46720969057791817],[-0.26110166129409507],[13,0.35052482783794403,7,8],[-0.46084010287257343],[-1.297624645066409],[6,0.3062574565410614,10,13],[15,-0.6243192553520203,11,12],[0.061122169454760206],[-0.8045233404701869],[4,-0.44816626608371735,14,15],[-0.5936757631558028],[-1.5448271915209668],[2,-0.8163410425186157,17,22],[0,1.2005905508995056,18,21],[1,0.09913050383329391,19,20],[-0.7378599439679553],[-0.2100518089622356],[-1.0108083864988475],[9,0.9184631109237671,23,26],[1,-1.8939122557640076,24,25],[-0.8922410339888948],[-0.11757762166542708],[0,1.2007160782814026,27,28],[-0.1449478578726777],[1.1328314993868367]]]}}}};

// Frozen synthetic inputs and expected outputs for offline regression checks.
const CHECK17=[{"d":1,"side":1,"bars":[[100,101.6,99.55,100.8,100000],[100.90902968936552,102.14127153406004,100.45902968936552,101.34127153406004,100800],[101.27650819877798,102.07650819877797,100.49359072954026,100.94359072954026,101600],[101.0587840056419,101.8587840056419,99.81679000836154,100.26679000836154,102400],[100.75023825328445,101.55023825328445,99.77732335659356,100.22732335659356,103200],[100.92875300773579,101.95568275610637,100.47875300773579,101.15568275610637,104000],[101.72440915126076,103.29254538058105,101.27440915126076,102.49254538058105,104800],[102.69989061910314,104.10301242257779,102.24989061910314,103.3030124225778,105600],[103.25255077263637,104.05255077263637,102.68615074558947,103.13615074558948,106400],[103.16848293966922,103.96848293966922,101.98957873016147,102.43957873016147,107200],[102.81918522237744,103.61918522237744,101.69792799911627,102.14792799911628,108000],[102.8200068554145,103.62354741380494,102.3700068554145,102.82354741380495,108800],[103.4643989573997,104.93948212438569,103.01439895739969,104.1394821243857,109600],[104.45411692577865,105.9800743509388,104.00411692577865,105.18007435093881,110400],[105.17342514898641,108.47342514898641,104.72342514898641,107.67342514898641,111200]],"n1":0.3,"n5":0.4,"sector":1,"peer":1,"x":[2.370554321656404,0.7866666666666674,0.6666666666666666,0.21333333333333257,0.12000000000000076,-0.006321731557457078,5.046104787246039,1.0220588235294117,1.816503734571339,3.4827535158384446,5.109203379888494,7.429213454998451,0.4,0.3,1,0.981772240454438,0,1,0,0,1.3364563724768026,1,80.11624659735617,1.1452838187066843,0.3603351135756326,49.43867946920803,3.142487670674843,4.881304815932452,2.568951340140463,7.600462865389347,0],"p":0.3528408158894841,"ev":-0.5614757097517978},{"d":-1,"side":-1,"bars":[[105.58902968936553,106.82127153406005,105.13902968936553,106.02127153406005,111000],[105.31650819877798,106.91650819877798,104.86650819877798,106.11650819877798,111800],[104.4587840056419,105.69102585033642,104.0087840056419,104.89102585033642,112600],[103.51023825328446,104.31023825328445,102.72732078404674,103.17732078404674,113400],[103.0487530077358,103.8487530077358,101.80675901045544,102.25675901045544,114200],[103.20440915126076,104.00440915126076,102.23149425456987,102.68149425456987,115000],[103.53989061910315,104.56682036747372,103.08989061910314,103.76682036747373,115800],[103.45255077263637,105.02068700195666,103.00255077263637,104.22068700195666,116600],[102.72848293966922,104.13160474314387,102.27848293966922,103.33160474314387,117400],[101.73918522237744,102.53918522237744,101.17278519533055,101.62278519533055,118200],[101.1000068554145,101.9000068554145,99.92110264590676,100.37110264590676,119000],[101.1043989573997,101.90439895739969,99.98314173413853,100.43314173413853,119800],[101.45411692577865,102.25765748416909,101.00411692577865,101.45765748416909,120600],[101.53342514898641,103.0085083159724,101.08342514898641,102.20850831597241,121400],[100.97520148810997,101.77520148810997,98.02520148810997,98.47520148810997,122200]],"n1":-0.3,"n5":0.30000000000000004,"sector":0.8,"peer":0.8,"x":[3.652638013580145,0.8799999999999992,-0.6666666666666666,0.21333333333333257,0.12000000000000076,-1.2066576923808858,5.087071205906535,1.020033388981636,2.174143542915139,3.80806532338274,-3.0973208431264387,-3.698100310375385,0.30000000000000004,-0.3,0.8,-1.8868856919073245,0,0,0,0,1.2350824408966528,-1,25.40267816166606,-0.9985935265485318,-0.14297331247732886,49.65069800227118,-2.1015402028634833,-3.927343503266001,-2.0978920374721115,7.488170855538047,0],"p":0.38264620914997205,"ev":-0.11295285036236957},{"d":1,"side":1,"bars":[[110.63650819877797,111.43650819877797,109.85359072954026,110.30359072954026,122000],[110.4187840056419,111.65102585033641,109.9687840056419,110.85102585033641,122800],[110.11023825328445,111.71023825328444,109.66023825328445,110.91023825328445,123600],[110.28875300773579,111.5209948524303,109.83875300773579,110.72099485243031,124400],[111.08440915126076,111.88440915126075,110.30149168202304,110.75149168202304,125200],[112.05989061910314,112.85989061910314,110.81789662182278,111.26789662182279,126000],[112.61255077263637,113.41255077263637,111.63963587594547,112.08963587594548,126800],[112.52848293966922,113.5554126880398,112.07848293966921,112.7554126880398,127600],[112.17918522237744,113.74732145169773,111.72918522237744,112.94732145169773,128400],[112.1800068554145,113.58312865888915,111.7300068554145,112.78312865888915,129200],[112.8243989573997,113.62439895739969,112.2579989303528,112.7079989303528,130000],[113.81411692577865,114.61411692577865,112.6352127162709,113.0852127162709,130800],[114.53342514898641,115.33342514898641,113.41216792572524,113.86216792572525,131600],[114.61520148810997,115.41874204650041,114.16520148810997,114.61874204650042,132400],[114.27846767833447,117.57846767833446,113.82846767833446,116.77846767833447,133200]],"n1":0.3,"n5":0.2,"sector":0.6,"peer":0.6,"x":[1.8842691808272027,0.7866666666666674,0.6666666666666666,0.21333333333333257,0.12000000000000076,-0.2968749805576265,5.124504224834283,1.018348623853211,1.6819840509269919,3.2112084312746343,3.5424970622415897,5.4418914858640255,0.2,0.3,0.6,0.8798231364145043,0,0,0,0,1.2820834624140762,1,94.1548634993866,0.9206313392021022,0.23657160561760665,71.29089034533897,2.2484354917803318,3.7286786075634515,2.533162048275223,5.887785363123114,0],"p":0.35253074187968253,"ev":-0.5753452212158214},{"d":-1,"side":-1,"bars":[[115.0987840056419,115.8987840056419,113.85679000836154,114.30679000836155,133000],[114.15023825328446,114.95023825328445,113.36732078404674,113.81732078404674,133800],[113.6887530077358,114.92099485243031,113.2387530077358,114.12099485243031,134600],[113.84440915126076,115.44440915126076,113.39440915126076,114.64440915126076,135400],[114.17989061910315,115.41213246379766,113.72989061910314,114.61213246379766,136200],[114.09255077263637,114.89255077263637,113.30963330339866,113.75963330339866,137000],[113.36848293966922,114.16848293966922,112.12648894238886,112.57648894238886,137800],[112.37918522237744,113.17918522237744,111.40627032568655,111.85627032568655,138600],[111.7400068554145,112.76693660378508,111.2900068554145,111.96693660378509,139400],[111.7443989573997,113.31253518671998,111.2943989573997,112.51253518671999,140200],[112.09411692577865,113.4972387292533,111.64411692577865,112.6972387292533,141000],[112.17342514898641,112.97342514898641,111.60702512193951,112.05702512193952,141800],[111.61520148810997,112.41520148810997,110.43629727860223,110.88629727860223,142600],[110.63846767833446,111.43846767833446,109.5172104550733,109.9672104550733,143400],[109.84702175568431,110.6470217556843,106.8970217556843,107.34702175568431,144200]],"n1":-0.3,"n5":0.10000000000000003,"sector":0.4,"peer":0.4,"x":[2.382699978062519,0.8799999999999992,-0.6666666666666666,0.21333333333333257,0.12000000000000076,-0.10929503339369706,5.15896526038341,1.0169252468265162,1.7806054423941882,3.493343307217955,-4.591055940978716,-6.3388670570353245,0.10000000000000003,-0.3,0.4,-2.1859970178412342,0,-1,0,0,1.3341100281719136,-1,16.20120358912973,-1.1418782358284023,-0.3512584978469613,58.71964928396942,-2.9332749724699014,-4.448261274994714,-2.6136436073085223,6.807754909745237,0],"p":0.381817101105805,"ev":-0.228373614283568},{"d":1,"side":1,"bars":[[119.47023825328445,120.27023825328445,118.49732335659355,118.94732335659356,144000],[119.64875300773579,120.44875300773579,118.40675901045543,118.85675901045543,144800],[120.44440915126076,121.24440915126075,119.66149168202304,120.11149168202304,145600],[121.41989061910314,122.65213246379766,120.96989061910314,121.85213246379766,146400],[121.97255077263637,123.57255077263636,121.52255077263636,122.77255077263636,147200],[121.88848293966922,123.12072478436373,121.43848293966921,122.32072478436373,148000],[121.53918522237744,122.33918522237744,120.75626775313972,121.20626775313973,148800],[121.5400068554145,122.3400068554145,120.29801285813414,120.74801285813415,149600],[122.1843989573997,122.98439895739969,121.2114840607088,121.6614840607088,150400],[123.17411692577865,124.20104667414923,122.72411692577865,123.40104667414923,151200],[123.89342514898641,125.4615613783067,123.4434251489864,124.6615613783067,152000],[123.97520148810997,125.37832329158462,123.52520148810997,124.57832329158462,152800],[123.63846767833446,124.43846767833446,123.07206765128757,123.52206765128757,153600],[123.48702175568431,124.28702175568431,122.30811754617656,122.75811754617656,154400],[123.95430892725983,127.25430892725983,123.50430892725983,126.45430892725983,155200]],"n1":0.3,"n5":0,"sector":0.19999999999999996,"peer":0.19999999999999996,"x":[3.010954757996287,0.7866666666666674,0.6666666666666666,0.21333333333333257,0.12000000000000076,0.9744295570786266,5.190891716922169,1.0157068062827226,1.750964153730713,2.9654979982984275,2.474259607516127,2.9988447185085754,0,0.3,0.19999999999999996,0.7013809867061573,0,0,0,0,1.2015567308247626,1,74.14741385241882,0.7680418708052066,0.10491397729564048,47.441592354578134,1.6555610958830291,3.2337348725016257,2.065240509251086,6.263163748757306,0],"p":0.36501918020702495,"ev":-0.4772543311320755},{"d":-1,"side":-1,"bars":[[124.3287530077358,125.35568275610638,123.8787530077358,124.55568275610638,155000],[124.48440915126076,125.28440915126076,123.51149425456987,123.96149425456987,155800],[124.81989061910315,125.61989061910315,123.57789662182279,124.02789662182279,156600],[124.73255077263637,125.53255077263637,123.94963330339866,124.39963330339866,157400],[124.00848293966922,125.24072478436374,123.55848293966922,124.44072478436374,158200],[123.01918522237744,124.61918522237744,122.56918522237744,123.81918522237744,159000],[122.3800068554145,123.61224870010902,121.9300068554145,122.81224870010902,159800],[122.3843989573997,123.1843989573997,121.60148148816198,122.05148148816198,160600],[122.73411692577865,123.53411692577865,121.49212292849829,121.94212292849829,161400],[122.81342514898641,123.61342514898641,121.84051025229552,122.29051025229552,162200],[122.25520148810998,123.28213123648055,121.80520148810997,122.48213123648056,163000],[121.27846767833447,122.84660390765475,120.82846767833446,122.04660390765476,163800],[120.48702175568431,121.89014355915896,120.03702175568431,121.09014355915896,164600],[120.31430892725983,121.11430892725983,119.74790890021293,120.19790890021294,165400],[120.62491404676406,121.42491404676406,117.67491404676406,118.12491404676406,166200]],"n1":-0.3,"n5":-0.09999999999999998,"sector":0,"peer":0,"x":[1.7246513457816137,0.8799999999999992,-0.6666666666666666,0.21333333333333257,0.12000000000000076,0.3552517264719057,5.220631019448092,1.0146520146520146,1.6349593813448535,3.1746054845935596,-3.4063119018290844,-5.075356760051008,-0.09999999999999998,-0.3,0,-1.4303621967514002,0,0,0,0,1.2299147335536074,-1,12.034587157530385,-0.9275072095067673,-0.25055192391273123,70.36756400464871,-2.2050359132449238,-3.4976166930686725,-2.5094061494469884,5.5752102047561465,0],"p":0.3821295631068103,"ev":-0.16405637531035006},{"d":1,"side":1,"bars":[[129.80440915126076,131.37254538058107,129.35440915126077,130.57254538058106,166000],[130.77989061910316,131.80682036747376,130.32989061910317,131.00682036747375,166800],[131.33255077263635,132.13255077263636,130.3596358759455,130.80963587594547,167600],[131.24848293966923,132.04848293966924,130.0064889423889,130.4564889423889,168400],[130.89918522237744,131.69918522237745,130.11626775313974,130.56626775313973,169200],[130.9000068554145,132.13224870010902,130.4500068554145,131.332248700109,170000],[131.5443989573997,133.14439895739972,131.0943989573997,132.3443989573997,170800],[132.53411692577865,133.76635877047318,132.08411692577866,132.96635877047316,171600],[133.25342514898642,134.05342514898643,132.47050767974872,132.9205076797487,172400],[133.33520148811,134.13520148811,132.09320749082966,132.54320749082964,173200],[132.99846767833444,133.79846767833445,132.02555278164357,132.47555278164356,174000],[132.84702175568432,133.87395150405493,132.39702175568434,133.07395150405492,174800],[133.31430892725982,134.88244515658013,132.86430892725983,134.08244515658012,175600],[134.26491404676406,135.6680358502387,133.81491404676407,134.8680358502387,176400],[135.11906167550933,138.41906167550934,134.66906167550934,137.61906167550933,177200]],"n1":0.3,"n5":-0.19999999999999996,"sector":-0.19999999999999996,"peer":-0.19999999999999996,"x":[2.0397908280694876,0.7866666666666636,0.6666666666666666,0.21333333333333637,0.11999999999999697,0.18612699717031056,5.248463717551032,1.0137299771167048,1.3902379520495152,2.7249132164860193,3.829584541351072,5.401696811694312,-0.19999999999999996,0.3,-0.19999999999999996,1.6651826151478752,0,1,0,0,1.3278153304905778,1,88.59501329459698,0.8834135681541218,0.2644278496084796,70.93999902865878,2.376998759608129,3.74795080650161,2.6539435469504102,5.6488779662375395,0],"p":0.35058220107941307,"ev":-0.5370534849598636},{"d":-1,"side":-1,"bars":[[135.45989061910316,136.8630124225778,135.00989061910317,136.0630124225778,177000],[135.37255077263637,136.9406870019567,134.92255077263638,136.14068700195668,177800],[134.64848293966924,135.67541268803984,134.19848293966925,134.87541268803983,178600],[133.65918522237743,134.45918522237744,132.68627032568656,133.13627032568655,179400],[133.0200068554145,133.8200068554145,131.77801285813416,132.22801285813415,180200],[133.0243989573997,133.82439895739972,132.241481488162,132.691481488162,181000],[133.37411692577865,134.60635877047318,132.92411692577866,133.80635877047317,181800],[133.4534251489864,135.05342514898643,133.00342514898642,134.25342514898642,182600],[132.89520148811,134.12744333280452,132.44520148811,133.3274433328045,183400],[131.91846767833445,132.71846767833446,131.13555020909675,131.58555020909674,184200],[131.12702175568432,131.92702175568434,129.885027758404,130.33502775840398,185000],[130.9543089272598,131.7543089272598,129.98139403056894,130.43139403056892,185800],[131.26491404676406,132.29184379513467,130.81491404676407,131.49184379513466,186600],[131.47906167550934,133.04719790482966,131.02906167550935,132.24719790482965,187400],[131.10565894697524,131.90565894697525,128.15565894697525,128.60565894697524,188200]],"n1":-0.3,"n5":-0.29999999999999993,"sector":-0.3999999999999999,"peer":-0.3999999999999999,"x":[2.753584964783151,0.880000000000003,-0.6666666666666666,0.21333333333333637,0.11999999999999697,-0.8631857430173362,5.274619619091238,1.0129171151776104,1.6405571499380676,2.915890350941823,-2.2646037177990186,-2.739475420420401,-0.29999999999999993,-0.3,-0.3999999999999999,-0.41021986244678166,0,0,0,0,1.2591933820075403,-1,25.925176686495277,-0.7476647196662126,-0.09890082512706526,46.04542678846513,-1.543815034634588,-2.9472748356217493,-2.0477181312489243,5.7571885322403675,0],"p":0.38242207025718294,"ev":-0.14754592341850295},{"d":1,"side":1,"bars":[[140.69255077263637,141.49255077263638,140.12615074558948,140.57615074558947,188000],[140.60848293966922,142.01160474314386,140.15848293966923,141.21160474314385,188800],[140.25918522237743,141.82732145169774,139.80918522237744,141.02732145169773,189600],[140.2600068554145,141.2869366037851,139.8100068554145,140.4869366037851,190400],[140.9043989573997,141.70439895739972,139.93148406070884,140.38148406070883,191200],[141.89411692577863,142.69411692577864,140.6521229284983,141.1021229284983,192000],[142.6134251489864,143.41342514898642,141.8305076797487,142.2805076797487,192800],[142.69520148811,143.92744333280453,142.24520148811,143.12744333280452,193600],[142.35846767833445,143.95846767833447,141.90846767833446,143.15846767833446,194400],[142.2070217556843,143.43926360037884,141.75702175568432,142.63926360037883,195200],[142.6743089272598,143.4743089272598,141.8913914580221,142.3413914580221,196000],[143.62491404676408,144.4249140467641,142.38292004948374,142.83292004948373,196800],[144.47906167550934,145.27906167550935,143.50614677881848,143.95614677881846,197600],[144.74565894697523,145.77258869534583,144.29565894697524,144.97258869534582,198400],[144.4738040834967,147.7738040834967,144.0238040834967,146.9738040834967,199200]],"n1":0.3,"n5":-0.4,"sector":-0.6000000000000001,"peer":-0.6000000000000001,"x":[1.3804095009687378,0.7866666666666636,0.6666666666666666,0.21333333333333637,0.11999999999999697,-0.34405442872879055,5.29928933408768,1.0121951219512195,1.4015396063832257,2.5514750899892356,3.0388129984052714,4.696003940189852,-0.4,0.3,-0.6000000000000001,1.8672118152923685,0,0,0,0,1.2965999658706207,1,83.00465445147215,0.759391990290634,0.21435401391768577,70.47765640578169,1.9127183644771062,3.0624342060171506,2.4791608522066078,4.941081904050538,0],"p":0.34519704313454,"ev":-0.5132638262111164},{"d":-1,"side":-1,"bars":[[145.28848293966922,146.08848293966923,144.1095787301615,144.5595787301615,199000],[144.29918522237745,145.09918522237746,143.73278519533056,144.18278519533055,199800],[143.6600068554145,145.06312865888916,143.21000685541452,144.26312865888914,200600],[143.6643989573997,145.23253518672,143.2143989573997,144.43253518672,201400],[144.01411692577864,145.04104667414924,143.56411692577865,144.24104667414923,202200],[144.09342514898643,144.89342514898644,143.12051025229556,143.57051025229555,203000],[143.53520148811,144.33520148811002,142.29320749082967,142.74320749082966,203800],[142.55846767833444,143.35846767833445,141.77555020909674,142.22555020909672,204600],[141.7670217556843,142.99926360037884,141.31702175568432,142.19926360037883,205400],[141.59430892725982,143.19430892725984,141.14430892725983,142.39430892725983,206200],[141.90491404676408,143.1371558914586,141.4549140467641,142.3371558914586,207000],[142.11906167550933,142.91906167550934,141.33614420627163,141.78614420627162,207800],[141.74565894697523,142.54565894697524,140.5036649496949,140.95366494969488,208600],[140.83380408349672,141.63380408349673,139.86088918680585,140.31088918680584,209400],[139.92764571707738,140.7276457170774,136.9776457170774,137.42764571707738,210200]],"n1":-0.3,"n5":-0.5,"sector":-0.8,"peer":-0.8,"x":[2.0548964420643023,0.880000000000003,-0.6666666666666666,0.21333333333333637,0.11999999999999697,-0.2731387933962992,5.322632711692224,1.0115495668912415,1.3864295168785274,2.728708609125222,-3.487964685947942,-4.723621406092404,-0.5,-0.3,-0.8,-0.5279776320641589,0,-1,0,0,1.3234591621411058,-1,5.545022837291569,-0.8755782365914593,-0.25377817595060076,84.91745921087116,-2.23063824958436,-3.466053430511795,-2.685348041323681,5.162911290714161,0],"p":0.38263190010977677,"ev":-0.2209284270797625},{"d":1,"side":1,"bars":[[149.61918522237744,150.41918522237745,148.49792799911629,148.94792799911627,210000],[149.6200068554145,150.4200068554145,148.44110264590677,148.89110264590676,210800],[150.2643989573997,151.0643989573997,149.6979989303528,150.1479989303528,211600],[151.25411692577865,152.6572387292533,150.80411692577866,151.85723872925328,212400],[151.97342514898642,153.54156137830674,151.52342514898643,152.74156137830673,213200],[152.05520148811,153.0821312364806,151.60520148811,152.28213123648058,214000],[151.71846767833443,152.51846767833445,150.74555278164357,151.19555278164356,214800],[151.56702175568432,152.36702175568433,150.325027758404,150.77502775840398,215600],[152.03430892725981,152.83430892725983,151.2513914580221,151.7013914580221,216400],[152.98491404676406,154.2171558914586,152.53491404676407,153.41715589145858,217200],[153.83906167550933,155.43906167550935,153.38906167550934,154.63906167550934,218000],[154.10565894697524,155.33790079166977,153.65565894697525,154.53790079166976,218800],[153.83380408349672,154.63380408349673,153.050886614259,153.500886614259,219600],[153.56764571707737,154.36764571707738,152.32565171979704,152.77565171979703,220400],[153.84609514659536,157.14609514659537,153.39609514659537,156.34609514659536,221200]],"n1":0.3,"n5":-0.6,"sector":-1,"peer":-1,"x":[2.3370500381479697,0.7866666666666636,0.6666666666666666,0.21333333333333637,0.11999999999999697,0.7006636298050983,5.34478512263266,1.0109689213893966,1.3831062930097755,2.3985248857567396,1.9091341109262805,2.3598906124581376,-0.6,0.3,-1,1.708141337037227,0,0,0,0,1.2324630132427912,1,74.38146254813945,0.6105122664353477,0.07961458969962196,44.04840453678311,1.286717411784899,2.5312138674542073,2.0459271472964145,4.948785924853816,0],"p":0.33996907792190556,"ev":-0.4895886631482592},{"d":-1,"side":-1,"bars":[[154.3000068554145,155.10354741380493,153.8500068554145,154.30354741380492,221000],[154.3043989573997,155.10439895739972,153.18314173413856,153.63314173413855,221800],[154.65411692577865,155.45411692577866,153.47521271627093,153.92521271627092,222600],[154.7334251489864,155.53342514898642,154.16702512193953,154.61702512193952,223400],[154.17520148811,155.57832329158464,153.72520148811,154.77832329158463,224200],[153.19846767833445,154.76660390765477,152.74846767833446,153.96660390765476,225000],[152.40702175568433,153.43395150405493,151.95702175568434,152.63395150405492,225800],[152.2343089272598,153.03430892725981,151.26139403056894,151.71139403056893,226600],[152.54491404676406,153.34491404676407,151.30292004948373,151.75292004948372,227400],[152.75906167550934,153.55906167550935,151.97614420627164,152.42614420627163,228200],[152.38565894697524,153.61790079166977,151.93565894697525,152.81790079166976,229000],[151.4738040834967,153.07380408349673,151.0238040834967,152.2738040834967,229800],[150.56764571707737,151.7998875617719,150.11764571707738,150.99988756177189,230600],[150.20609514659537,151.00609514659538,149.42317767735767,149.87317767735766,231400],[150.42735377493156,151.22735377493157,147.47735377493157,147.92735377493156,232200]],"n1":-0.3,"n5":-0.7000000000000001,"sector":-1.2000000000000002,"peer":-1.2000000000000002,"x":[1.298313635956272,0.880000000000003,-0.6666666666666666,0.21333333333333637,0.11999999999999697,0.3697633600369121,5.365862215402555,1.010443864229765,1.363763115272092,2.5350281096122007,-2.95145590329442,-4.426310720362714,-0.7000000000000001,-0.3,-1.2000000000000002,-0.03868612973846419,0,0,0,0,1.237426878013214,-1,20.696482135152515,-0.7680524503716102,-0.22519352383846947,68.30270543949565,-1.890901173105286,-2.9228336763248874,-2.44762327788964,4.776607091014397,0],"p":0.38267029339246544,"ev":-0.16333942946218855}];

const RISK17="Original versus ATR14 stops · 18,657 signals · Jun 2023–Jun 2026 · daily proxy\noriginal · target hit 37.8% · mean net -0.450%\nATR dynamic · target hit 28.2% · mean net -0.356%\n2 · target hit 52.4% · mean net -0.437%\n2.5 · target hit 46.1% · mean net -0.408%\n3 · target hit 40.2% · mean net -0.394%\n4 · target hit 30.3% · mean net -0.376%\n5 · target hit 23.2% · mean net -0.350%\nNumbers are fixed target percentages. ATR dynamic uses 1.5× ATR, bounded to 2–5%. None profitable after assumed costs. No live level changes.";

const RESULTS17="V17 held-out daily test · Sep–Nov 2026 · 0.34% estimated cost per round trip\nNext open · max 5 sessions · no historical F&O check.\nBUY · baseline · 698 · TG 31.5% · net -0.727%\nBUY · filtered · 10 · TG 40.0% · net -0.699%\nSELL · baseline · 837 · TG 41.3% · net -0.334%\nSELL · filtered · 3 · TG 33.3% · net -0.682%\nAll · baseline · 1535 · TG 36.9% · net -0.513%\nAll · filtered · 13 · TG 38.5% · net -0.695%\nExperimental cutoff · target probability ≥35% and expected net ≥0.10%. Both sides failed prior validation. No picks approved.\nMatched top halves · 752 each · V15 proxy −0.515% · V17 −0.572% net.";

// V18 independent intraday review. Candle arrays are [O,H,L,C,volume] in chronological order.
// A signal is an observation for paper evaluation only. No change to the original trade.
function direction18(d){return d===1?'BUY':'SELL';}
function indicators18(b,market,sector,d){
  if(!b||b.length<14||!market||!sector||b.length!==market.length||sector.length!==b.length)return null;
  const n=b.length,last=b[n-1],prev=b[n-2],c=last[3],p=prev[3];
  let value=0,volume=0,fast=b[0][3],slow=fast,sig=0;
  const vwap=[],hist=[];
  for(const bar of b){
    const [o,h,l,x,v]=bar;
    volume+=v;value+=v*(h+l+x)/3;
    vwap.push(volume?value/volume:NaN);
    fast+=(x-fast)/3;slow+=(x-slow)*2/11;sig+=.4*(fast-slow-sig);
    hist.push(fast-slow-sig);
  }
  if(!Number.isFinite(vwap[n-4])||volume<=0||!last[4])return null;
  const rsi=j=>{
    let gain=0,total=0;
    for(let i=j-6;i<=j;i++){
      const delta=b[i][3]-b[i-1][3];gain+=Math.max(0,delta);total+=Math.abs(delta);
    }
    return total?100*gain/total:50;
  };
  const r=rsi(n-1),r0=rsi(n-2);
  const above=d*(c-vwap[n-1])>0;
  let cross=false;
  for(let i=n-3;i<n;i++)if(d*(b[i-1][3]-vwap[i-1])<=0&&d*(b[i][3]-vwap[i])>0)cross=true;
  const earlier=b.slice(-7,-1);
  const brk=d>0?c>Math.max(...earlier.map(x=>x[1])):c<Math.min(...earlier.map(x=>x[2]));
  const body=d*(c-last[0])>0,range=last[1]-last[2];
  const engulf=body&&d*(p-prev[0])<0&&d*(last[0]-p)<=0&&d*(c-prev[0])>=0;
  const wick=d>0?Math.min(last[0],c)-last[2]:last[1]-Math.max(last[0],c);
  const reject=body&&range>0&&wick>=.5*range;
  const run=body&&d*(p-prev[0])>0&&d*(c-p)>0&&d*(p-b[n-3][3])>0;
  const pattern=engulf?'engulfing':reject?'wick rejection':run?'two-bar move':'none';
  const sum=a=>a.reduce((z,v)=>z+v[4],0),old=sum(b.slice(-9,-3));
  const vol=old>0?2*sum(b.slice(-3))/old:0;
  const pct=a=>100*(a[n-1][3]/a[n-4][3]-1);
  const m=pct(market),s=pct(sector),change=pct(b);
  const h=hist[n-1],mac=d*h>0&&d*(h-hist[n-2])>0;
  const rs=d*(r-50)>=2&&d*(r-r0)>=-1e-8;
  const trend=d*change>=.15&&above&&d*(c-p)>0;
  const broken=trend&&(brk||cross)&&(rs||mac);
  const tests=[['price',trend],['VWAP cross or breakout',cross||brk],['candle',pattern!=='none'],
    ['RSI',rs],['MACD',mac],['volume',vol>=1.2],['Nifty',d*m>0],['sector',d*s>0],
    ['liquidity',c>=50&&volume*c>=5e7]];
  const fail=tests.filter(t=>!t[1]).map(t=>t[0]);
  return {confirm:!fail.length,broken,support:!above&&d*h<0&&d*(r-50)<0&&d*change<0,
    fail,pattern,cross,brk,vol,r,h,m,s,change};
}
function decide18(x,q){
  const own=direction18(x.d),opp=direction18(-x.d);
  const answer=(action,reason)=>({action,reason});
  if(!x.fresh)return answer('WAIT','No fresh NSE quote');
  if(x.newPick)return answer(own,'New original paper signal');
  if(x.stopped&&x.cut<=x.stopped)return answer('EXIT','Original stopped • awaiting a later candle');
  if(!q)return answer('WAIT',x.problem||'Insufficient completed candles');
  if(q.confirm&&(!x.stopped||x.cut-300000>=x.stopped)&&(-x.d>0||x.fo)){
    return answer('REVERSE TO '+opp,'Opposite pattern confirmed • paper only');
  }
  if(x.stopped)return answer('WAIT',q.confirm&&-x.d<0&&!x.fo?'SELL requires F&O eligibility':'Post-stop watch • no eligible reversal');
  if(q.broken)return answer('EXIT',-x.d<0&&!x.fo?'Bullish setup invalid • SELL ineligible':'Original direction invalidated');
  if(x.legacy===own&&q.support)return answer(own,'Original entry filters still qualify');
  if(q.support)return answer('HOLD','Direction supported without a new entry');
  return answer('WAIT','Mixed evidence');
}

// V18 uses a read-only Analytics Token stored only as a Script property.
// Owner-only worker runs after normal scan delivery and cannot mutate s.items or history.
const FIVE18=300000,HALF18=1800000,MARKET18='NSE_INDEX|Nifty 50',LIMIT18=80;
let pending18=null,committed18=null;
function secret18(){
  const raw=(STORE().getProperty('UPSTOX_ANALYTICS_TOKEN')||'').trim().replace(/^Bearer\s+/i,'');
  return raw&&!/\s|\.\.\.|…/.test(raw)?raw:'';
}
function rememberStop18(s,x,t){
  if(!s.live||!s.reversalOn||dateIST(t)!==dateIST(x.mark)||t>=sessionClose(dateIST(t)))return;
  const a=s.stops18||(s.stops18=[]);
  if(!a.some(v=>v.sym===x.sym))a.push({sym:x.sym,dir:x.dir,stopped:Math.max(t,x.mark)});
}
function plan18(s,t,rows,fo){
  const day=dateIST(t),cut=Math.floor(t/FIVE18)*FIVE18;
  const work=[],known=new Set(fo.names);
  for(const x of [...(s.stops18||[]),...s.items]){
    const b=rows.get(x.sym),mark=b?b[6]:0;
    const fresh=!!b&&mark<=Date.now()&&Date.now()-mark<MAX_AGE_MS&&dateIST(mark)===day&&mark>=cut-MAX_AGE_MS&&Math.abs(mark-t)<=MAX_AGE_MS;
    work.push({sym:x.sym,d:x.dir,stopped:x.stopped||0,newPick:!x.stopped&&x.start>=t,
      start:x.start||0,fo:known.has(x.sym),legacy:x.view?x.view.action:'',fresh,mark,ref:b?b[3]:0,cut});
  }
  return {day,t,cut,owner:s.owner,work,rows};
}
function candles18(data,cut,index){
  const open=sessionClose(dateIST(cut))-375*60000,n=(cut-open)/FIVE18;
  if(!Number.isInteger(n)||n<1||n>75||!Array.isArray(data))return null;
  const bars=Array(n).fill(null);
  for(const r of data){
    if(!Array.isArray(r))continue;
    const stamp=Date.parse(r[0]),i=(stamp-open)/FIVE18;
    if(!Number.isInteger(i)||i<0||i>=n)continue;
    const b=r.slice(1,5).map(Number);b.push(index?0:Number(r[5]));
    if(b.length!==5||!valid(b.slice(0,4))||!Number.isFinite(b[4])||b[4]<0||(!index&&r[5]==null))return null;
    if(bars[i]&&bars[i].some((v,j)=>v!==b[j]))return null;
    bars[i]=b;
  }
  return bars.every(Boolean)?bars:null;
}
function fetch18(keys,cut,token){
  const bars=new Map(),start=Date.now();let note='',calls=0;
  for(let i=0;i<keys.length;i+=20){
    if(Date.now()-start>24000){note='Review time budget reached';break;}
    const group=keys.slice(i,i+20);
    if(i)Utilities.sleep(1050);
    const req=group.map(k=>({url:'https://api.upstox.com/v3/historical-candle/intraday/'+encodeURIComponent(k)+'/minutes/5',
      method:'get',headers:{Accept:'application/json',Authorization:'Bearer '+token},muteHttpExceptions:true,followRedirects:false,timeoutSeconds:7}));
    let answers;
    try{calls+=req.length;answers=UrlFetchApp.fetchAll(req);}catch(e){note='Candle feed unavailable';break;}
    let stop=false;
    for(let j=0;j<group.length;j++){
      const r=answers[j],code=r.getResponseCode();
      if([401,403,429].includes(code)){note='Upstox HTTP '+code;stop=true;break;}
      if(code!==200)continue;
      try{
        const data=JSON.parse(r.getContentText());
        const a=candles18(data.data.candles,cut,group[j].startsWith('NSE_INDEX|'));
        if(a)bars.set(group[j],a);
      }catch(e){}
    }
    if(stop)break;
  }
  return {bars,note,calls};
}
function select18(job){
  const pool=job.work.filter(x=>x.fresh&&!x.newPick&&(!x.stopped||x.cut>x.stopped)&&MAP18[x.sym]);
  const stopped=pool.filter(x=>x.stopped),active=pool.filter(x=>!x.stopped);
  const rotate=a=>{
    if(a.length<=1)return a;
    const k=(Math.floor(job.cut/HALF18)*23)%a.length;return a.slice(k).concat(a.slice(0,k));
  };
  const chosen=[...rotate(stopped),...rotate(active)].slice(0,LIMIT18);
  const keys=chosen.length?Array.from(new Set([MARKET18,...chosen.flatMap(x=>MAP18[x.sym])])):[];
  return {keys,excess:Math.max(0,pool.length-chosen.length)};
}
function classify18(job,data){
  const out=[],warm=job.cut<sessionClose(job.day)-305*60000;
  for(const x of job.work){
    const pair=MAP18[x.sym];
    let q=null;
    if(!pair)x.problem='No mapped equity or sector';
    else if(warm)x.problem='Warming up • first regular full review 10:30 IST';
    else if(x.fresh&&!x.newPick){
      q=indicators18(data.bars.get(pair[0]),data.bars.get(MARKET18),data.bars.get(pair[1]),-x.d);
      if(!q)x.problem=data.note||'Missing bars, zero volume or scan cap';
    }
    const view=decide18(x,q);
    const detail=q?[q.pattern,Number(q.cross),Number(q.brk),+q.r.toFixed(1),+q.h.toFixed(4),+q.vol.toFixed(2),+q.m.toFixed(3),+q.s.toFixed(3),q.fail.join(', ')]:null;
    out.push({sym:x.sym,d:x.d,post:!!x.stopped,mark:x.mark,ref:x.ref,...view,detail});
  }
  return out;
}
function blank18(){return {n:0,sum:0,wins:0,miss:0};}
function update18(s,job,views){
  const book=s.book18||(s.book18={BUY:blank18(),SELL:blank18()});
  const hold=[];
  for(const a of s.open18||[]){
    const b=job.rows.get(a.sym),elapsed=job.cut-a.cut;
    if(elapsed>=0&&elapsed<HALF18&&job.day===dateIST(a.cut)){hold.push(a);continue;}
    const m=book[direction18(a.d)];
    if(!b||elapsed!==HALF18||dateIST(b[6])!==dateIST(a.mark)||Math.abs(b[6]-(job.t||job.cut))>MAX_AGE_MS||b[6]>(job.observedAt||Date.now())||
       Math.abs(b[6]-a.mark-HALF18)>2*MAX_AGE_MS||!(b[3]>0)){m.miss++;continue;}
    const net=100*a.d*(b[3]/a.ref-1)-cost16();
    m.n++;m.sum+=net;m.wins+=Number(net>0);
    if(!a.filtered){
      m.shown=(m.shown||0)+1;m.shownSum=(m.shownSum||0)+net;
      m.shownPositive=(m.shownPositive||0)+Number(net>0);
    }
    s.closed18=[[a.cut,a.sym,a.d,+net.toFixed(4),a.post,!!a.filtered],...(s.closed18||[])].slice(0,30);
  }
  for(const v of views){
    if(!v.action.startsWith('REVERSE'))continue;
    const m=book[direction18(-v.d)];
    // Freeze the estimate as of this scan. Never count the result it is predicting.
    v.estimate=m.n>=20?+(m.sum/m.n).toFixed(4):null;v.samples=m.n;
    if(v.estimate!==null&&v.estimate<=0){
      v.action=v.post?'WAIT':'EXIT';
      v.reason='Opposite pattern confirmed • net estimate is not positive. Tracking for research only.';
    }
    if(job.cut+HALF18>=sessionClose(job.day)||hold.some(a=>a.sym===v.sym))continue;
    if(v.mark<job.cut||Math.abs(v.mark-(job.t||job.cut))>MAX_AGE_MS){m.miss++;continue;}
    hold.push({sym:v.sym,d:-v.d,cut:job.cut,mark:v.mark,ref:v.ref,post:v.post,filtered:!v.action.startsWith('REVERSE')});
  }
  s.open18=hold;
}
function worker18(job){
  const token=secret18();
  const {keys,excess}=select18(job);
  const early=job.cut<sessionClose(job.day)-305*60000;
  let result={bars:new Map(),calls:0,note:''};
  const pause=+(STORE().getProperty('pause18')||0);
  if(!token)result.note='Analytics Token missing';
  else if(pause>Date.now())result.note='Cooling down after a rate limit';
  else if(!early&&keys.length&&Date.now()-job.t<MAX_AGE_MS){
    result=fetch18(keys,job.cut,token);
    if(result.note==='Upstox HTTP 429')STORE().setProperty('pause18',String(Date.now()+HALF18));
  }
  for(const x of job.work)if(Date.now()-x.mark>=MAX_AGE_MS||Date.now()-job.t>=MAX_AGE_MS||Date.now()>=sessionClose(job.day))x.fresh=false;
  const views=classify18(job,result);
  const lock=LockService.getScriptLock();if(!lock.tryLock(3500))return;
  try{
    const s=loadState();
    if(!s.reversalOn||s.owner!==job.owner||s.scanLease||s.revTicket!==job.id)return;
    update18(s,job,views);
    const priority=v=>v.action.startsWith('REVERSE')?0:v.action==='EXIT'?1:v.post?2:3;
    s.r18={at:job.cut,scan:job.t,views:views.sort((a,b)=>priority(a)-priority(b)||a.sym.localeCompare(b.sym)),
      scored:views.filter(v=>v.detail).length,calls:result.calls,excess,note:result.note};
    if(job.notify&&s.alerts&&!s.quiet&&views.length&&Date.now()-job.t<MAX_AGE_MS){
      const until=Math.min(job.t+MAX_AGE_MS,sessionClose(job.day),
        ...s.r18.views.slice(0,14).filter(v=>v.action!=='WAIT'&&v.mark).map(v=>v.mark+MAX_AGE_MS));
      private18(s,viewPage18(s,1,Date.now()),until);
    }
    saveState(s);
    if(s.queue.length){flush(s,Date.now()+5000);saveState(s);}
  }finally{lock.releaseLock();}
}
function private18(s,text,expires=0){
  s.queue.push([s.owner,text,Date.now(),null,null,0,expires,'Private18']);
}
function number18(v){return Number.isFinite(v)?v.toFixed(3)+'%':'insufficient data';}
function viewPage18(s,arg,t){
  const r=s.r18;
  if(!r||!r.views.length)return 'V18 • no private views yet. Check /v18. Original reviews remain under /legacyupdates.';
  const n=Math.ceil(r.views.length/14),p=Math.max(1,Math.min(n,parseInt(arg,10)||1));
  const stale=t>=r.scan+MAX_AGE_MS||t>=sessionClose(dateIST(r.at));
  const lines=['V18 • private paper reviews • '+ist(r.at)+' IST'+(stale?' • STALE':'')+' • '+p+'/'+n];
  for(const v of r.views.slice((p-1)*14,p*14)){
    lines.push(v.sym+' '+direction18(v.d)+(v.post?' [stopped]':'')+' → '+v.action+(t-v.mark>=MAX_AGE_MS?' • STALE':''));
  }
  return lines.concat(r.note||'Original levels unchanged. No orders.', 'Reasons /view SYMBOL • /revstats'+(p<n?' • /updates '+(p+1):'')).join('\n');
}
function detail18(s,arg,t){
  const r=s.r18,v=r&&r.views.find(x=>x.sym===String(arg||'').toUpperCase());
  if(!v)return 'No V18 review for this symbol in the last snapshot.';
  const lines=[v.sym+' • '+direction18(v.d)+(v.post?' [original stopped]':'')+' → '+v.action,
    'Review cutoff '+ist(r.at)+' IST • quote '+(v.mark?ist(v.mark).slice(11)+' IST at ₹'+num(v.ref):'missing')+(t>=Math.min(r.scan+MAX_AGE_MS,v.mark+MAX_AGE_MS,sessionClose(dateIST(r.at)))?' • STALE':''),
    v.reason];
  if(v.detail){
    const [pat,cross,brk,rsi,hist,vol,m,se,fail]=v.detail;
    lines.push('Testing '+direction18(-v.d)+' • '+pat+' • VWAP cross '+(cross?'yes':'no')+' • breakout '+(brk?'yes':'no'),
      'RSI7 '+rsi+' • MACD histogram '+hist+' • volume '+vol+'×',
      '15m Nifty '+m+'% • sector '+se+'% ('+MAP18[v.sym][1].split('|')[1]+')');
    if(fail)lines.push('Unmet • '+fail);
  }
  if(v.samples!==undefined)lines.push('30m net estimate at signal • '+number18(v.estimate)+' • '+v.samples+' prior '+direction18(-v.d)+' reversals');
  return lines.concat('Paper review only. Original tracking unchanged.').join('\n');
}
function stats18(s){
  const lines=['V18 • opposite patterns, including filtered signals • next 30m spot move less '+number18(cost16())+' estimated cost'];
  for(const side of ['BUY','SELL']){
    const m=(s.book18||{})[side]||blank18();
    lines.push('To '+side+' • '+m.n+' measured • '+m.wins+' positive • '+m.miss+' missed',
      'Passed filter '+(m.shown||0)+' • '+(m.shownPositive||0)+' positive • mean '+number18(m.shownSum/m.shown),
      'All patterns mean '+number18(m.sum/m.n)+' • next estimate '+(m.n>=20?number18(m.sum/m.n):'needs '+(20-m.n)+' more'));
  }
  return lines.concat('15:00 or later excluded. Separate from /live and /revised.',
    ...(s.closed18||[]).slice(0,7).map(a=>ist(a[0])+' '+a[1]+' → '+direction18(a[2])+' '+number18(a[3])+(a[4]?' post-stop':'')+(a[5]?' filtered':''))).join('\n');
}
function status18(s){
  const r=s.r18;
  return ['NSE Signal Lab • V18 • owner paper reviews '+(s.reversalOn?'ON':'OFF')+' • Analytics Token '+(secret18()?'configured':'missing'),
    'Upstox coverage map '+Object.keys(MAP18).length+' symbols • 5m candles • 30m scans',
    r?ist(r.at)+' IST • '+r.scored+'/'+r.views.length+' with full indicators • '+r.calls+' calls • '+r.excess+' beyond cap'+(r.note?' • '+r.note:''):'No completed private review yet.',
    'Post-stop watch until close. Up to 80 symbols per review. First scheduled full review at 10:30 IST.',
    '/reversal on or off • /updates • /view SYMBOL • /revstats • /legacyupdates'].join('\n');
}

const MAP18={"360ONE":["NSE_EQ|INE466L01038","NSE_INDEX|Nifty Fin Service"],"ABB":["NSE_EQ|INE117A01022","NSE_INDEX|NIFTY INDIA MFG"],"ACC":["NSE_EQ|INE012A01025","NSE_INDEX|Nifty Commodities"],"ACMESOLAR":["NSE_EQ|INE622W01025","NSE_INDEX|Nifty Energy"],"AIAENG":["NSE_EQ|INE212H01026","NSE_INDEX|NIFTY INDIA MFG"],"APLAPOLLO":["NSE_EQ|INE702C01027","NSE_INDEX|NIFTY INDIA MFG"],"AUBANK":["NSE_EQ|INE949L01017","NSE_INDEX|Nifty Bank"],"AWL":["NSE_EQ|INE699H01024","NSE_INDEX|Nifty FMCG"],"AADHARHFC":["NSE_EQ|INE883F01010","NSE_INDEX|Nifty Fin Service"],"AARTIIND":["NSE_EQ|INE769A01020","NSE_INDEX|Nifty Commodities"],"AAVAS":["NSE_EQ|INE216P01012","NSE_INDEX|Nifty Fin Service"],"ABBOTINDIA":["NSE_EQ|INE358A01014","NSE_INDEX|NIFTY HEALTHCARE"],"ACE":["NSE_EQ|INE731H01025","NSE_INDEX|NIFTY INDIA MFG"],"ACUTAAS":["NSE_EQ|INE00FF01025","NSE_INDEX|NIFTY HEALTHCARE"],"ADANIENSOL":["NSE_EQ|INE931S01010","NSE_INDEX|Nifty Energy"],"ADANIENT":["NSE_EQ|INE423A01024","NSE_INDEX|Nifty Metal"],"ADANIGREEN":["NSE_EQ|INE364U01010","NSE_INDEX|Nifty Energy"],"ADANIPORTS":["NSE_EQ|INE742F01042","NSE_INDEX|Nifty Serv Sector"],"ADANIPOWER":["NSE_EQ|INE814H01029","NSE_INDEX|Nifty Energy"],"ATGL":["NSE_EQ|INE399L01023","NSE_INDEX|NIFTY OIL AND GAS"],"ABCAPITAL":["NSE_EQ|INE674K01013","NSE_INDEX|Nifty Fin Service"],"ABREL":["NSE_EQ|INE055A01016","NSE_INDEX|Nifty Realty"],"ABSLAMC":["NSE_EQ|INE404A01024","NSE_INDEX|Nifty Fin Service"],"CPPLUS":["NSE_EQ|INE819V01029","NSE_INDEX|NIFTY INDIA MFG"],"AEGISLOG":["NSE_EQ|INE208C01025","NSE_INDEX|NIFTY OIL AND GAS"],"AEGISVOPAK":["NSE_EQ|INE0INX01018","NSE_INDEX|NIFTY OIL AND GAS"],"AETHER":["NSE_EQ|INE0BWX01014","NSE_INDEX|Nifty Commodities"],"AFCONS":["NSE_EQ|INE101I01011","NSE_INDEX|Nifty Infra"],"AFFLE":["NSE_EQ|INE00WC01027","NSE_INDEX|Nifty IT"],"AJANTPHARM":["NSE_EQ|INE031B01049","NSE_INDEX|NIFTY HEALTHCARE"],"ALKEM":["NSE_EQ|INE540L01014","NSE_INDEX|NIFTY HEALTHCARE"],"ABDL":["NSE_EQ|INE552Z01027","NSE_INDEX|Nifty FMCG"],"ARE&M":["NSE_EQ|INE885A01032","NSE_INDEX|Nifty Auto"],"AMBER":["NSE_EQ|INE371P01015","NSE_INDEX|NIFTY CONSR DURBL"],"AMBUJACEM":["NSE_EQ|INE079A01024","NSE_INDEX|Nifty Commodities"],"ANANDRATHI":["NSE_EQ|INE463V01026","NSE_INDEX|Nifty Fin Service"],"ANANTRAJ":["NSE_EQ|INE242C01024","NSE_INDEX|Nifty Realty"],"ANGELONE":["NSE_EQ|INE732I01021","NSE_INDEX|Nifty Fin Service"],"ANTHEM":["NSE_EQ|INE0CZ201020","NSE_INDEX|NIFTY HEALTHCARE"],"ANURAS":["NSE_EQ|INE930P01018","NSE_INDEX|Nifty Commodities"],"APARINDS":["NSE_EQ|INE372A01015","NSE_INDEX|NIFTY INDIA MFG"],"APOLLOHOSP":["NSE_EQ|INE437A01024","NSE_INDEX|NIFTY HEALTHCARE"],"APOLLOTYRE":["NSE_EQ|INE438A01022","NSE_INDEX|Nifty Auto"],"APTUS":["NSE_EQ|INE852O01025","NSE_INDEX|Nifty Fin Service"],"ASAHIINDIA":["NSE_EQ|INE439A01020","NSE_INDEX|Nifty Auto"],"ASHOKLEY":["NSE_EQ|INE208A01029","NSE_INDEX|NIFTY INDIA MFG"],"ASIANPAINT":["NSE_EQ|INE021A01026","NSE_INDEX|NIFTY CONSR DURBL"],"ASTERDM":["NSE_EQ|INE914M01019","NSE_INDEX|NIFTY HEALTHCARE"],"ASTRAL":["NSE_EQ|INE006I01046","NSE_INDEX|NIFTY INDIA MFG"],"ATHERENERG":["NSE_EQ|INE0LEZ01016","NSE_INDEX|Nifty Auto"],"ATUL":["NSE_EQ|INE100A01010","NSE_INDEX|Nifty Commodities"],"AUROPHARMA":["NSE_EQ|INE406A01037","NSE_INDEX|NIFTY HEALTHCARE"],"AIIL":["NSE_EQ|INE206F01022","NSE_INDEX|Nifty Fin Service"],"AVANTIFEED":["NSE_EQ|INE871C01038","NSE_INDEX|Nifty FMCG"],"DMART":["NSE_EQ|INE192R01011","NSE_INDEX|Nifty Consumption"],"AXISBANK":["NSE_EQ|INE238A01034","NSE_INDEX|Nifty Bank"],"AZAD":["NSE_EQ|INE02IJ01035","NSE_INDEX|NIFTY INDIA MFG"],"BEML":["NSE_EQ|INE258A01024","NSE_INDEX|NIFTY INDIA MFG"],"BLS":["NSE_EQ|INE153T01027","NSE_INDEX|Nifty Consumption"],"BSE":["NSE_EQ|INE118H01025","NSE_INDEX|Nifty Fin Service"],"BAJAJ-AUTO":["NSE_EQ|INE917I01010","NSE_INDEX|Nifty Auto"],"BAJFINANCE":["NSE_EQ|INE296A01032","NSE_INDEX|Nifty Fin Service"],"BAJAJFINSV":["NSE_EQ|INE918I01026","NSE_INDEX|Nifty Fin Service"],"BAJAJHLDNG":["NSE_EQ|INE118A01012","NSE_INDEX|Nifty Fin Service"],"BAJAJHFL":["NSE_EQ|INE377Y01014","NSE_INDEX|Nifty Fin Service"],"BALKRISIND":["NSE_EQ|INE787D01026","NSE_INDEX|Nifty Auto"],"BALRAMCHIN":["NSE_EQ|INE119A01028","NSE_INDEX|Nifty FMCG"],"BANDHANBNK":["NSE_EQ|INE545U01014","NSE_INDEX|Nifty Bank"],"BANKBARODA":["NSE_EQ|INE028A01039","NSE_INDEX|Nifty Bank"],"BANKINDIA":["NSE_EQ|INE084A01016","NSE_INDEX|Nifty Bank"],"MAHABANK":["NSE_EQ|INE457A01014","NSE_INDEX|Nifty Bank"],"BATAINDIA":["NSE_EQ|INE176A01028","NSE_INDEX|NIFTY CONSR DURBL"],"BELRISE":["NSE_EQ|INE894V01022","NSE_INDEX|Nifty Auto"],"BERGEPAINT":["NSE_EQ|INE463A01038","NSE_INDEX|NIFTY CONSR DURBL"],"BHARATCOAL":["NSE_EQ|INE05XR01022","NSE_INDEX|NIFTY OIL AND GAS"],"BDL":["NSE_EQ|INE171Z01026","NSE_INDEX|NIFTY INDIA MFG"],"BEL":["NSE_EQ|INE263A01024","NSE_INDEX|NIFTY INDIA MFG"],"BHARATFORG":["NSE_EQ|INE465A01025","NSE_INDEX|Nifty Auto"],"BHEL":["NSE_EQ|INE257A01026","NSE_INDEX|NIFTY INDIA MFG"],"BPCL":["NSE_EQ|INE029A01011","NSE_INDEX|NIFTY OIL AND GAS"],"BHARTIARTL":["NSE_EQ|INE397D01024","NSE_INDEX|Nifty Serv Sector"],"BHARTIHEXA":["NSE_EQ|INE343G01021","NSE_INDEX|Nifty Serv Sector"],"GROWW":["NSE_EQ|INE0HOQ01053","NSE_INDEX|Nifty Fin Service"],"BIOCON":["NSE_EQ|INE376G01013","NSE_INDEX|NIFTY HEALTHCARE"],"BSOFT":["NSE_EQ|INE836A01035","NSE_INDEX|Nifty IT"],"BBOX":["NSE_EQ|INE676A01027","NSE_INDEX|Nifty IT"],"BLUESTARCO":["NSE_EQ|INE472A01039","NSE_INDEX|NIFTY CONSR DURBL"],"BOSCHLTD":["NSE_EQ|INE323A01034","NSE_INDEX|Nifty Auto"],"FIRSTCRY":["NSE_EQ|INE02RE01045","NSE_INDEX|Nifty Consumption"],"BRIGADE":["NSE_EQ|INE791I01019","NSE_INDEX|Nifty Realty"],"BRITANNIA":["NSE_EQ|INE216A01030","NSE_INDEX|Nifty FMCG"],"CCL":["NSE_EQ|INE421D01022","NSE_INDEX|Nifty FMCG"],"CESC":["NSE_EQ|INE486A01021","NSE_INDEX|Nifty Energy"],"CGPOWER":["NSE_EQ|INE067A01029","NSE_INDEX|NIFTY INDIA MFG"],"CIEINDIA":["NSE_EQ|INE536H01010","NSE_INDEX|Nifty Auto"],"CRISIL":["NSE_EQ|INE007A01025","NSE_INDEX|Nifty Fin Service"],"CANFINHOME":["NSE_EQ|INE477A01020","NSE_INDEX|Nifty Fin Service"],"CANBK":["NSE_EQ|INE476A01022","NSE_INDEX|Nifty Bank"],"CANHLIFE":["NSE_EQ|INE01TY01017","NSE_INDEX|Nifty Fin Service"],"CAPLIPOINT":["NSE_EQ|INE475E01026","NSE_INDEX|NIFTY HEALTHCARE"],"CGCL":["NSE_EQ|INE180C01042","NSE_INDEX|Nifty Fin Service"],"CARBORUNIV":["NSE_EQ|INE120A01034","NSE_INDEX|NIFTY INDIA MFG"],"CARTRADE":["NSE_EQ|INE290S01011","NSE_INDEX|Nifty Consumption"],"CASTROLIND":["NSE_EQ|INE172A01027","NSE_INDEX|NIFTY OIL AND GAS"],"CEATLTD":["NSE_EQ|INE482A01020","NSE_INDEX|Nifty Auto"],"CEMPRO":["NSE_EQ|INE686A01026","NSE_INDEX|Nifty Infra"],"CENTRALBK":["NSE_EQ|INE483A01010","NSE_INDEX|Nifty Bank"],"CDSL":["NSE_EQ|INE736A01011","NSE_INDEX|Nifty Fin Service"],"CMPDI":["NSE_EQ|INE05HV01027","NSE_INDEX|Nifty Serv Sector"],"CHAMBLFERT":["NSE_EQ|INE085A01013","NSE_INDEX|Nifty Commodities"],"CHENNPETRO":["NSE_EQ|INE178A01016","NSE_INDEX|NIFTY OIL AND GAS"],"CHOICEIN":["NSE_EQ|INE102B01014","NSE_INDEX|Nifty Fin Service"],"CHOLAHLDNG":["NSE_EQ|INE149A01033","NSE_INDEX|Nifty Fin Service"],"CHOLAFIN":["NSE_EQ|INE121A01024","NSE_INDEX|Nifty Fin Service"],"CIPLA":["NSE_EQ|INE059A01026","NSE_INDEX|NIFTY HEALTHCARE"],"CUB":["NSE_EQ|INE491A01021","NSE_INDEX|Nifty Bank"],"CLEANMAX":["NSE_EQ|INE647U01026","NSE_INDEX|Nifty Energy"],"CLEAN":["NSE_EQ|INE227W01023","NSE_INDEX|Nifty Commodities"],"COALINDIA":["NSE_EQ|INE522F01014","NSE_INDEX|NIFTY OIL AND GAS"],"COCHINSHIP":["NSE_EQ|INE704P01025","NSE_INDEX|NIFTY INDIA MFG"],"COFORGE":["NSE_EQ|INE591G01025","NSE_INDEX|Nifty IT"],"COHANCE":["NSE_EQ|INE03QK01018","NSE_INDEX|NIFTY HEALTHCARE"],"COLPAL":["NSE_EQ|INE259A01022","NSE_INDEX|Nifty FMCG"],"CAMS":["NSE_EQ|INE596I01020","NSE_INDEX|Nifty Fin Service"],"CONCORDBIO":["NSE_EQ|INE338H01029","NSE_INDEX|NIFTY HEALTHCARE"],"CONCOR":["NSE_EQ|INE111A01025","NSE_INDEX|Nifty Serv Sector"],"COROMANDEL":["NSE_EQ|INE169A01031","NSE_INDEX|Nifty Commodities"],"CRAFTSMAN":["NSE_EQ|INE00LO01017","NSE_INDEX|Nifty Auto"],"CREDITACC":["NSE_EQ|INE741K01010","NSE_INDEX|Nifty Fin Service"],"CROMPTON":["NSE_EQ|INE299U01018","NSE_INDEX|NIFTY CONSR DURBL"],"CUMMINSIND":["NSE_EQ|INE298A01020","NSE_INDEX|NIFTY INDIA MFG"],"CUPID":["NSE_EQ|INE509F01029","NSE_INDEX|Nifty FMCG"],"CYIENT":["NSE_EQ|INE136B01020","NSE_INDEX|Nifty IT"],"DLF":["NSE_EQ|INE271C01023","NSE_INDEX|Nifty Realty"],"DOMS":["NSE_EQ|INE321T01012","NSE_INDEX|Nifty FMCG"],"DABUR":["NSE_EQ|INE016A01026","NSE_INDEX|Nifty FMCG"],"DALBHARAT":["NSE_EQ|INE00R701025","NSE_INDEX|Nifty Commodities"],"DATAPATTNS":["NSE_EQ|INE0IX101010","NSE_INDEX|NIFTY INDIA MFG"],"DEEPAKFERT":["NSE_EQ|INE501A01019","NSE_INDEX|Nifty Commodities"],"DEEPAKNTR":["NSE_EQ|INE288B01029","NSE_INDEX|Nifty Commodities"],"DELHIVERY":["NSE_EQ|INE148O01028","NSE_INDEX|Nifty Serv Sector"],"DEVYANI":["NSE_EQ|INE872J01023","NSE_INDEX|Nifty Consumption"],"DIVISLAB":["NSE_EQ|INE361B01024","NSE_INDEX|NIFTY HEALTHCARE"],"DIXON":["NSE_EQ|INE935N01020","NSE_INDEX|NIFTY CONSR DURBL"],"LALPATHLAB":["NSE_EQ|INE600L01024","NSE_INDEX|NIFTY HEALTHCARE"],"DRREDDY":["NSE_EQ|INE089A01031","NSE_INDEX|NIFTY HEALTHCARE"],"EIDPARRY":["NSE_EQ|INE126A01031","NSE_INDEX|Nifty FMCG"],"EIHOTEL":["NSE_EQ|INE230A01023","NSE_INDEX|Nifty Consumption"],"EICHERMOT":["NSE_EQ|INE066A01021","NSE_INDEX|Nifty Auto"],"ELECON":["NSE_EQ|INE205B01031","NSE_INDEX|NIFTY INDIA MFG"],"ELGIEQUIP":["NSE_EQ|INE285A01027","NSE_INDEX|NIFTY INDIA MFG"],"EMAMILTD":["NSE_EQ|INE548C01032","NSE_INDEX|Nifty FMCG"],"EMCURE":["NSE_EQ|INE168P01015","NSE_INDEX|NIFTY HEALTHCARE"],"EMMVEE":["NSE_EQ|INE1C6T01020","NSE_INDEX|NIFTY INDIA MFG"],"ENDURANCE":["NSE_EQ|INE913H01037","NSE_INDEX|Nifty Auto"],"ENGINERSIN":["NSE_EQ|INE510A01028","NSE_INDEX|Nifty Infra"],"ESCORTS":["NSE_EQ|INE042A01014","NSE_INDEX|NIFTY INDIA MFG"],"ETERNAL":["NSE_EQ|INE758T01015","NSE_INDEX|Nifty Consumption"],"EXIDEIND":["NSE_EQ|INE302A01020","NSE_INDEX|Nifty Auto"],"NYKAA":["NSE_EQ|INE388Y01029","NSE_INDEX|Nifty Consumption"],"FEDERALBNK":["NSE_EQ|INE171A01029","NSE_INDEX|Nifty Bank"],"FACT":["NSE_EQ|INE188A01015","NSE_INDEX|Nifty Commodities"],"FINCABLES":["NSE_EQ|INE235A01022","NSE_INDEX|NIFTY INDIA MFG"],"FSL":["NSE_EQ|INE684F01012","NSE_INDEX|Nifty Serv Sector"],"FIVESTAR":["NSE_EQ|INE128S01021","NSE_INDEX|Nifty Fin Service"],"FORCEMOT":["NSE_EQ|INE451A01017","NSE_INDEX|Nifty Auto"],"FORTIS":["NSE_EQ|INE061F01013","NSE_INDEX|NIFTY HEALTHCARE"],"FRACTAL":["NSE_EQ|INE212S01015","NSE_INDEX|Nifty IT"],"GAIL":["NSE_EQ|INE129A01019","NSE_INDEX|NIFTY OIL AND GAS"],"GVT&D":["NSE_EQ|INE200A01026","NSE_INDEX|NIFTY INDIA MFG"],"GMRAIRPORT":["NSE_EQ|INE776C01039","NSE_INDEX|Nifty Serv Sector"],"GABRIEL":["NSE_EQ|INE524A01029","NSE_INDEX|Nifty Auto"],"GALLANTT":["NSE_EQ|INE297H01019","NSE_INDEX|NIFTY INDIA MFG"],"GRSE":["NSE_EQ|INE382Z01011","NSE_INDEX|NIFTY INDIA MFG"],"GICRE":["NSE_EQ|INE481Y01014","NSE_INDEX|Nifty Fin Service"],"GILLETTE":["NSE_EQ|INE322A01010","NSE_INDEX|Nifty FMCG"],"GLAND":["NSE_EQ|INE068V01023","NSE_INDEX|NIFTY HEALTHCARE"],"GLAXO":["NSE_EQ|INE159A01016","NSE_INDEX|NIFTY HEALTHCARE"],"GLENMARK":["NSE_EQ|INE935A01035","NSE_INDEX|NIFTY HEALTHCARE"],"MEDANTA":["NSE_EQ|INE474Q01031","NSE_INDEX|NIFTY HEALTHCARE"],"GPIL":["NSE_EQ|INE177H01039","NSE_INDEX|NIFTY INDIA MFG"],"GODFRYPHLP":["NSE_EQ|INE260B01028","NSE_INDEX|Nifty FMCG"],"GODREJCP":["NSE_EQ|INE102D01028","NSE_INDEX|Nifty FMCG"],"GODREJIND":["NSE_EQ|INE233A01035","NSE_INDEX|Nifty Commodities"],"GODREJPROP":["NSE_EQ|INE484J01027","NSE_INDEX|Nifty Realty"],"GRANULES":["NSE_EQ|INE101D01020","NSE_INDEX|NIFTY HEALTHCARE"],"GRAPHITE":["NSE_EQ|INE371A01025","NSE_INDEX|NIFTY INDIA MFG"],"GRASIM":["NSE_EQ|INE047A01021","NSE_INDEX|Nifty Commodities"],"GRAVITA":["NSE_EQ|INE024L01027","NSE_INDEX|Nifty Metal"],"GESHIP":["NSE_EQ|INE017A01032","NSE_INDEX|Nifty Serv Sector"],"FLUOROCHEM":["NSE_EQ|INE09N301011","NSE_INDEX|Nifty Commodities"],"GMDCLTD":["NSE_EQ|INE131A01031","NSE_INDEX|Nifty Metal"],"HBLENGINE":["NSE_EQ|INE292B01021","NSE_INDEX|NIFTY INDIA MFG"],"HCLTECH":["NSE_EQ|INE860A01027","NSE_INDEX|Nifty IT"],"HDBFS":["NSE_EQ|INE756I01012","NSE_INDEX|Nifty Fin Service"],"HDFCAMC":["NSE_EQ|INE127D01025","NSE_INDEX|Nifty Fin Service"],"HDFCBANK":["NSE_EQ|INE040A01034","NSE_INDEX|Nifty Bank"],"HDFCLIFE":["NSE_EQ|INE795G01014","NSE_INDEX|Nifty Fin Service"],"HEGAM":["NSE_EQ|INE545A01024","NSE_INDEX|NIFTY INDIA MFG"],"HFCL":["NSE_EQ|INE548A01028","NSE_INDEX|Nifty Serv Sector"],"HAVELLS":["NSE_EQ|INE176B01034","NSE_INDEX|NIFTY CONSR DURBL"],"HEROMOTOCO":["NSE_EQ|INE158A01026","NSE_INDEX|Nifty Auto"],"HEXT":["NSE_EQ|INE093A01041","NSE_INDEX|Nifty IT"],"HSCL":["NSE_EQ|INE019C01026","NSE_INDEX|Nifty Commodities"],"HINDALCO":["NSE_EQ|INE038A01020","NSE_INDEX|Nifty Metal"],"HAL":["NSE_EQ|INE066F01020","NSE_INDEX|NIFTY INDIA MFG"],"HINDCOPPER":["NSE_EQ|INE531E01026","NSE_INDEX|Nifty Metal"],"HINDPETRO":["NSE_EQ|INE094A01015","NSE_INDEX|NIFTY OIL AND GAS"],"HINDUNILVR":["NSE_EQ|INE030A01027","NSE_INDEX|Nifty FMCG"],"HINDZINC":["NSE_EQ|INE267A01025","NSE_INDEX|Nifty Metal"],"POWERINDIA":["NSE_EQ|INE07Y701011","NSE_INDEX|NIFTY INDIA MFG"],"HOMEFIRST":["NSE_EQ|INE481N01025","NSE_INDEX|Nifty Fin Service"],"HONASA":["NSE_EQ|INE0J5401028","NSE_INDEX|Nifty FMCG"],"HONAUT":["NSE_EQ|INE671A01010","NSE_INDEX|NIFTY INDIA MFG"],"HUDCO":["NSE_EQ|INE031A01017","NSE_INDEX|Nifty Fin Service"],"HYUNDAI":["NSE_EQ|INE0V6F01027","NSE_INDEX|Nifty Auto"],"ICICIBANK":["NSE_EQ|INE090A01021","NSE_INDEX|Nifty Bank"],"ICICILIFE":["NSE_EQ|INE726G01019","NSE_INDEX|Nifty Fin Service"],"ICICIGI":["NSE_EQ|INE765G01017","NSE_INDEX|Nifty Fin Service"],"ICICIAMC":["NSE_EQ|INE346A01027","NSE_INDEX|Nifty Fin Service"],"IDBI":["NSE_EQ|INE008A01015","NSE_INDEX|Nifty Bank"],"IDFCFIRSTB":["NSE_EQ|INE092T01019","NSE_INDEX|Nifty Bank"],"IFCI":["NSE_EQ|INE039A01010","NSE_INDEX|Nifty Fin Service"],"IIFL":["NSE_EQ|INE530B01024","NSE_INDEX|Nifty Fin Service"],"INOXINDIA":["NSE_EQ|INE616N01034","NSE_INDEX|NIFTY INDIA MFG"],"IRB":["NSE_EQ|INE821I01022","NSE_INDEX|Nifty Infra"],"IRCON":["NSE_EQ|INE962Y01021","NSE_INDEX|Nifty Infra"],"ITCHOTELS":["NSE_EQ|INE379A01028","NSE_INDEX|Nifty Consumption"],"ITC":["NSE_EQ|INE154A01025","NSE_INDEX|Nifty FMCG"],"ITI":["NSE_EQ|INE248A01017","NSE_INDEX|Nifty Serv Sector"],"INDIACEM":["NSE_EQ|INE383A01012","NSE_INDEX|Nifty Commodities"],"INDIAMART":["NSE_EQ|INE933S01016","NSE_INDEX|Nifty Consumption"],"INDIANB":["NSE_EQ|INE562A01011","NSE_INDEX|Nifty Bank"],"IEX":["NSE_EQ|INE022Q01020","NSE_INDEX|Nifty Fin Service"],"INDHOTEL":["NSE_EQ|INE053A01029","NSE_INDEX|Nifty Consumption"],"IOC":["NSE_EQ|INE242A01010","NSE_INDEX|NIFTY OIL AND GAS"],"IOB":["NSE_EQ|INE565A01014","NSE_INDEX|Nifty Bank"],"IRCTC":["NSE_EQ|INE335Y01020","NSE_INDEX|Nifty Consumption"],"IRFC":["NSE_EQ|INE053F01010","NSE_INDEX|Nifty Fin Service"],"IREDA":["NSE_EQ|INE202E01016","NSE_INDEX|Nifty Fin Service"],"IGL":["NSE_EQ|INE203G01027","NSE_INDEX|NIFTY OIL AND GAS"],"INDUSTOWER":["NSE_EQ|INE121J01017","NSE_INDEX|Nifty Serv Sector"],"INDUSINDBK":["NSE_EQ|INE095A01012","NSE_INDEX|Nifty Bank"],"NAUKRI":["NSE_EQ|INE663F01032","NSE_INDEX|Nifty Consumption"],"INFY":["NSE_EQ|INE009A01021","NSE_INDEX|Nifty IT"],"INOXWIND":["NSE_EQ|INE066P01011","NSE_INDEX|NIFTY INDIA MFG"],"INTELLECT":["NSE_EQ|INE306R01017","NSE_INDEX|Nifty IT"],"INDIGO":["NSE_EQ|INE646L01027","NSE_INDEX|Nifty Serv Sector"],"IGIL":["NSE_EQ|INE0Q9301021","NSE_INDEX|Nifty Serv Sector"],"IKS":["NSE_EQ|INE115Q01022","NSE_INDEX|Nifty IT"],"IPCALAB":["NSE_EQ|INE571A01038","NSE_INDEX|NIFTY HEALTHCARE"],"JKCEMENT":["NSE_EQ|INE823G01014","NSE_INDEX|Nifty Commodities"],"JBMA":["NSE_EQ|INE927D01051","NSE_INDEX|Nifty Auto"],"JKTYRE":["NSE_EQ|INE573A01042","NSE_INDEX|Nifty Auto"],"JMFINANCIL":["NSE_EQ|INE780C01023","NSE_INDEX|Nifty Fin Service"],"JSWCEMENT":["NSE_EQ|INE718I01012","NSE_INDEX|Nifty Commodities"],"JSWENERGY":["NSE_EQ|INE121E01018","NSE_INDEX|Nifty Energy"],"JSWINFRA":["NSE_EQ|INE880J01026","NSE_INDEX|Nifty Serv Sector"],"JSWSTEEL":["NSE_EQ|INE019A01038","NSE_INDEX|Nifty Metal"],"JAINREC":["NSE_EQ|INE0YD401026","NSE_INDEX|Nifty Metal"],"JPPOWER":["NSE_EQ|INE351F01018","NSE_INDEX|Nifty Energy"],"J&KBANK":["NSE_EQ|INE168A01041","NSE_INDEX|Nifty Bank"],"JINDALSAW":["NSE_EQ|INE324A01032","NSE_INDEX|NIFTY INDIA MFG"],"JSL":["NSE_EQ|INE220G01021","NSE_INDEX|Nifty Metal"],"JINDALSTEL":["NSE_EQ|INE749A01030","NSE_INDEX|Nifty Metal"],"JIOFIN":["NSE_EQ|INE758E01017","NSE_INDEX|Nifty Fin Service"],"JUBLFOOD":["NSE_EQ|INE797F01020","NSE_INDEX|Nifty Consumption"],"JUBLINGREA":["NSE_EQ|INE0BY001018","NSE_INDEX|Nifty Commodities"],"JWL":["NSE_EQ|INE209L01016","NSE_INDEX|NIFTY INDIA MFG"],"JYOTICNC":["NSE_EQ|INE980O01024","NSE_INDEX|NIFTY INDIA MFG"],"KPRMILL":["NSE_EQ|INE930H01031","NSE_INDEX|Nifty Consumption"],"KEI":["NSE_EQ|INE878B01027","NSE_INDEX|NIFTY INDIA MFG"],"KPITTECH":["NSE_EQ|INE04I401011","NSE_INDEX|Nifty IT"],"KSB":["NSE_EQ|INE999A01023","NSE_INDEX|NIFTY INDIA MFG"],"KAJARIACER":["NSE_EQ|INE217B01036","NSE_INDEX|NIFTY CONSR DURBL"],"KPIL":["NSE_EQ|INE220B01022","NSE_INDEX|Nifty Infra"],"KALYANKJIL":["NSE_EQ|INE303R01014","NSE_INDEX|NIFTY CONSR DURBL"],"KARURVYSYA":["NSE_EQ|INE036D01028","NSE_INDEX|Nifty Bank"],"KAYNES":["NSE_EQ|INE918Z01012","NSE_INDEX|NIFTY INDIA MFG"],"KEC":["NSE_EQ|INE389H01022","NSE_INDEX|Nifty Infra"],"KFINTECH":["NSE_EQ|INE138Y01010","NSE_INDEX|Nifty Fin Service"],"KIRLOSBROS":["NSE_EQ|INE732A01036","NSE_INDEX|NIFTY INDIA MFG"],"KIRLOSENG":["NSE_EQ|INE146L01010","NSE_INDEX|NIFTY INDIA MFG"],"KOTAKBANK":["NSE_EQ|INE237A01036","NSE_INDEX|Nifty Bank"],"KIMS":["NSE_EQ|INE967H01025","NSE_INDEX|NIFTY HEALTHCARE"],"LTF":["NSE_EQ|INE498L01015","NSE_INDEX|Nifty Fin Service"],"LTTS":["NSE_EQ|INE010V01017","NSE_INDEX|Nifty IT"],"LGEINDIA":["NSE_EQ|INE324D01010","NSE_INDEX|NIFTY CONSR DURBL"],"LICHSGFIN":["NSE_EQ|INE115A01026","NSE_INDEX|Nifty Fin Service"],"LTFOODS":["NSE_EQ|INE818H01020","NSE_INDEX|Nifty FMCG"],"LTM":["NSE_EQ|INE214T01019","NSE_INDEX|Nifty IT"],"LT":["NSE_EQ|INE018A01030","NSE_INDEX|Nifty Infra"],"LAURUSLABS":["NSE_EQ|INE947Q01028","NSE_INDEX|NIFTY HEALTHCARE"],"LEMONTREE":["NSE_EQ|INE970X01018","NSE_INDEX|Nifty Consumption"],"LENSKART":["NSE_EQ|INE956O01016","NSE_INDEX|Nifty Consumption"],"LICI":["NSE_EQ|INE0J1Y01017","NSE_INDEX|Nifty Fin Service"],"LINDEINDIA":["NSE_EQ|INE473A01011","NSE_INDEX|Nifty Commodities"],"LLOYDSME":["NSE_EQ|INE281B01032","NSE_INDEX|Nifty Metal"],"LODHA":["NSE_EQ|INE670K01029","NSE_INDEX|Nifty Realty"],"LUPIN":["NSE_EQ|INE326A01037","NSE_INDEX|NIFTY HEALTHCARE"],"MMTC":["NSE_EQ|INE123F01029","NSE_INDEX|Nifty Serv Sector"],"MRF":["NSE_EQ|INE883A01011","NSE_INDEX|Nifty Auto"],"MTARTECH":["NSE_EQ|INE864I01014","NSE_INDEX|NIFTY INDIA MFG"],"MGL":["NSE_EQ|INE002S01010","NSE_INDEX|NIFTY OIL AND GAS"],"M&MFIN":["NSE_EQ|INE774D01024","NSE_INDEX|Nifty Fin Service"],"M&M":["NSE_EQ|INE101A01026","NSE_INDEX|Nifty Auto"],"MANAPPURAM":["NSE_EQ|INE522D01027","NSE_INDEX|Nifty Fin Service"],"MRPL":["NSE_EQ|INE103A01014","NSE_INDEX|NIFTY OIL AND GAS"],"MANKIND":["NSE_EQ|INE634S01028","NSE_INDEX|NIFTY HEALTHCARE"],"MARICO":["NSE_EQ|INE196A01026","NSE_INDEX|Nifty FMCG"],"MARUTI":["NSE_EQ|INE585B01010","NSE_INDEX|Nifty Auto"],"MFSL":["NSE_EQ|INE180A01020","NSE_INDEX|Nifty Fin Service"],"MAXHEALTH":["NSE_EQ|INE027H01010","NSE_INDEX|NIFTY HEALTHCARE"],"MAZDOCK":["NSE_EQ|INE249Z01020","NSE_INDEX|NIFTY INDIA MFG"],"MEESHO":["NSE_EQ|INE0VDM01015","NSE_INDEX|Nifty Consumption"],"MINDACORP":["NSE_EQ|INE842C01021","NSE_INDEX|Nifty Auto"],"MSUMI":["NSE_EQ|INE0FS801015","NSE_INDEX|Nifty Auto"],"MOTILALOFS":["NSE_EQ|INE338I01027","NSE_INDEX|Nifty Fin Service"],"MPHASIS":["NSE_EQ|INE356A01018","NSE_INDEX|Nifty IT"],"MCX":["NSE_EQ|INE745G01043","NSE_INDEX|Nifty Fin Service"],"MUTHOOTFIN":["NSE_EQ|INE414G01012","NSE_INDEX|Nifty Fin Service"],"NATCOPHARM":["NSE_EQ|INE987B01026","NSE_INDEX|NIFTY HEALTHCARE"],"NBCC":["NSE_EQ|INE095N01031","NSE_INDEX|Nifty Infra"],"NCC":["NSE_EQ|INE868B01028","NSE_INDEX|Nifty Infra"],"NHPC":["NSE_EQ|INE848E01016","NSE_INDEX|Nifty Energy"],"NLCINDIA":["NSE_EQ|INE589A01014","NSE_INDEX|Nifty Energy"],"NMDC":["NSE_EQ|INE584A01023","NSE_INDEX|Nifty Metal"],"NSLNISP":["NSE_EQ|INE0NNS01018","NSE_INDEX|Nifty Metal"],"NTPCGREEN":["NSE_EQ|INE0ONG01011","NSE_INDEX|Nifty Energy"],"NTPC":["NSE_EQ|INE733E01010","NSE_INDEX|Nifty Energy"],"NH":["NSE_EQ|INE410P01011","NSE_INDEX|NIFTY HEALTHCARE"],"NATIONALUM":["NSE_EQ|INE139A01034","NSE_INDEX|Nifty Metal"],"NAVA":["NSE_EQ|INE725A01030","NSE_INDEX|Nifty Energy"],"NAVINFLUOR":["NSE_EQ|INE048G01026","NSE_INDEX|Nifty Commodities"],"NESTLEIND":["NSE_EQ|INE239A01024","NSE_INDEX|Nifty FMCG"],"NETWEB":["NSE_EQ|INE0NT901020","NSE_INDEX|Nifty IT"],"NEULANDLAB":["NSE_EQ|INE794A01010","NSE_INDEX|NIFTY HEALTHCARE"],"NAM-INDIA":["NSE_EQ|INE298J01013","NSE_INDEX|Nifty Fin Service"],"NUVAMA":["NSE_EQ|INE531F01023","NSE_INDEX|Nifty Fin Service"],"NUVOCO":["NSE_EQ|INE118D01016","NSE_INDEX|Nifty Commodities"],"OBEROIRLTY":["NSE_EQ|INE093I01010","NSE_INDEX|Nifty Realty"],"ONGC":["NSE_EQ|INE213A01029","NSE_INDEX|NIFTY OIL AND GAS"],"OIL":["NSE_EQ|INE274J01014","NSE_INDEX|NIFTY OIL AND GAS"],"OLAELEC":["NSE_EQ|INE0LXG01040","NSE_INDEX|Nifty Auto"],"OLECTRA":["NSE_EQ|INE260D01016","NSE_INDEX|Nifty Auto"],"PAYTM":["NSE_EQ|INE982J01020","NSE_INDEX|Nifty Fin Service"],"ONESOURCE":["NSE_EQ|INE013P01021","NSE_INDEX|NIFTY HEALTHCARE"],"OFSS":["NSE_EQ|INE881D01027","NSE_INDEX|Nifty IT"],"POLICYBZR":["NSE_EQ|INE417T01026","NSE_INDEX|Nifty Fin Service"],"PCBL":["NSE_EQ|INE602A01031","NSE_INDEX|Nifty Commodities"],"PGEL":["NSE_EQ|INE457L01029","NSE_INDEX|NIFTY CONSR DURBL"],"PIIND":["NSE_EQ|INE603J01030","NSE_INDEX|Nifty Commodities"],"PNBHOUSING":["NSE_EQ|INE572E01012","NSE_INDEX|Nifty Fin Service"],"PTCIL":["NSE_EQ|INE596F01018","NSE_INDEX|NIFTY INDIA MFG"],"PVRINOX":["NSE_EQ|INE191H01014","NSE_INDEX|Nifty Media"],"PAGEIND":["NSE_EQ|INE761H01022","NSE_INDEX|Nifty Consumption"],"PARADEEP":["NSE_EQ|INE088F01024","NSE_INDEX|Nifty Commodities"],"PATANJALI":["NSE_EQ|INE619A01035","NSE_INDEX|Nifty FMCG"],"PERSISTENT":["NSE_EQ|INE262H01021","NSE_INDEX|Nifty IT"],"PETRONET":["NSE_EQ|INE347G01014","NSE_INDEX|NIFTY OIL AND GAS"],"PHOENIXLTD":["NSE_EQ|INE211B01039","NSE_INDEX|Nifty Realty"],"PWL":["NSE_EQ|INE0LP301011","NSE_INDEX|Nifty Consumption"],"PIDILITIND":["NSE_EQ|INE318A01026","NSE_INDEX|Nifty Commodities"],"PINELABS":["NSE_EQ|INE15B701018","NSE_INDEX|Nifty Fin Service"],"PIRAMALFIN":["NSE_EQ|INE202B01038","NSE_INDEX|Nifty Fin Service"],"PPLPHARMA":["NSE_EQ|INE0DK501011","NSE_INDEX|NIFTY HEALTHCARE"],"POLYMED":["NSE_EQ|INE205C01021","NSE_INDEX|NIFTY HEALTHCARE"],"POLYCAB":["NSE_EQ|INE455K01017","NSE_INDEX|NIFTY INDIA MFG"],"POONAWALLA":["NSE_EQ|INE511C01022","NSE_INDEX|Nifty Fin Service"],"PFC":["NSE_EQ|INE134E01011","NSE_INDEX|Nifty Fin Service"],"POWERGRID":["NSE_EQ|INE752E01010","NSE_INDEX|Nifty Energy"],"PREMIERENE":["NSE_EQ|INE0BS701011","NSE_INDEX|NIFTY INDIA MFG"],"PRESTIGE":["NSE_EQ|INE811K01011","NSE_INDEX|Nifty Realty"],"PFOCUS":["NSE_EQ|INE367G01038","NSE_INDEX|Nifty Media"],"PRIVISCL":["NSE_EQ|INE959A01019","NSE_INDEX|Nifty Commodities"],"PNB":["NSE_EQ|INE160A01022","NSE_INDEX|Nifty Bank"],"RRKABEL":["NSE_EQ|INE777K01022","NSE_INDEX|NIFTY INDIA MFG"],"RBLBANK":["NSE_EQ|INE976G01028","NSE_INDEX|Nifty Bank"],"RECLTD":["NSE_EQ|INE020B01018","NSE_INDEX|Nifty Fin Service"],"RHIM":["NSE_EQ|INE743M01012","NSE_INDEX|NIFTY INDIA MFG"],"RITES":["NSE_EQ|INE320J01015","NSE_INDEX|Nifty Infra"],"RADICO":["NSE_EQ|INE944F01028","NSE_INDEX|Nifty FMCG"],"RVNL":["NSE_EQ|INE415G01027","NSE_INDEX|Nifty Infra"],"RAILTEL":["NSE_EQ|INE0DD101019","NSE_INDEX|Nifty Serv Sector"],"RAINBOW":["NSE_EQ|INE961O01016","NSE_INDEX|NIFTY HEALTHCARE"],"RKFORGE":["NSE_EQ|INE399G01023","NSE_INDEX|Nifty Auto"],"REDINGTON":["NSE_EQ|INE891D01026","NSE_INDEX|Nifty Serv Sector"],"RELIANCE":["NSE_EQ|INE002A01018","NSE_INDEX|NIFTY OIL AND GAS"],"RPOWER":["NSE_EQ|INE614G01033","NSE_INDEX|Nifty Energy"],"RUBICON":["NSE_EQ|INE506V01022","NSE_INDEX|NIFTY HEALTHCARE"],"SBICARD":["NSE_EQ|INE018E01016","NSE_INDEX|Nifty Fin Service"],"SBILIFE":["NSE_EQ|INE123W01016","NSE_INDEX|Nifty Fin Service"],"SJVN":["NSE_EQ|INE002L01015","NSE_INDEX|Nifty Energy"],"SHRIPISTON":["NSE_EQ|INE526E01018","NSE_INDEX|Nifty Auto"],"SRF":["NSE_EQ|INE647A01010","NSE_INDEX|Nifty Commodities"],"SAGILITY":["NSE_EQ|INE0W2G01015","NSE_INDEX|Nifty IT"],"SAILIFE":["NSE_EQ|INE570L01029","NSE_INDEX|NIFTY HEALTHCARE"],"SAMMAANCAP":["NSE_EQ|INE148I01020","NSE_INDEX|Nifty Fin Service"],"MOTHERSON":["NSE_EQ|INE775A01035","NSE_INDEX|Nifty Auto"],"SANSERA":["NSE_EQ|INE953O01021","NSE_INDEX|Nifty Auto"],"SARDAEN":["NSE_EQ|INE385C01021","NSE_INDEX|Nifty Metal"],"SCHAEFFLER":["NSE_EQ|INE513A01022","NSE_INDEX|Nifty Auto"],"SCHNEIDER":["NSE_EQ|INE839M01018","NSE_INDEX|NIFTY INDIA MFG"],"SCI":["NSE_EQ|INE109A01011","NSE_INDEX|Nifty Serv Sector"],"SHREECEM":["NSE_EQ|INE070A01015","NSE_INDEX|Nifty Commodities"],"SHRIRAMFIN":["NSE_EQ|INE721A01047","NSE_INDEX|Nifty Fin Service"],"SHYAMMETL":["NSE_EQ|INE810G01011","NSE_INDEX|NIFTY INDIA MFG"],"ENRIN":["NSE_EQ|INE1NPP01017","NSE_INDEX|NIFTY INDIA MFG"],"SIEMENS":["NSE_EQ|INE003A01024","NSE_INDEX|NIFTY INDIA MFG"],"SIGNATURE":["NSE_EQ|INE903U01023","NSE_INDEX|Nifty Realty"],"SOBHA":["NSE_EQ|INE671H01015","NSE_INDEX|Nifty Realty"],"SOLARINDS":["NSE_EQ|INE343H01029","NSE_INDEX|Nifty Commodities"],"SONACOMS":["NSE_EQ|INE073K01018","NSE_INDEX|Nifty Auto"],"STARHEALTH":["NSE_EQ|INE575P01011","NSE_INDEX|Nifty Fin Service"],"SBIN":["NSE_EQ|INE062A01020","NSE_INDEX|Nifty Bank"],"SAIL":["NSE_EQ|INE114A01011","NSE_INDEX|Nifty Metal"],"SUMICHEM":["NSE_EQ|INE258G01013","NSE_INDEX|Nifty Commodities"],"SUNPHARMA":["NSE_EQ|INE044A01036","NSE_INDEX|NIFTY HEALTHCARE"],"SUNTV":["NSE_EQ|INE424H01027","NSE_INDEX|Nifty Media"],"SUNDARMFIN":["NSE_EQ|INE660A01013","NSE_INDEX|Nifty Fin Service"],"SUPREMEIND":["NSE_EQ|INE195A01028","NSE_INDEX|NIFTY INDIA MFG"],"SUZLON":["NSE_EQ|INE040H01021","NSE_INDEX|NIFTY INDIA MFG"],"SWANCORP":["NSE_EQ|INE665A01038","NSE_INDEX|Nifty Commodities"],"SWIGGY":["NSE_EQ|INE00H001014","NSE_INDEX|Nifty Consumption"],"SYNGENE":["NSE_EQ|INE398R01022","NSE_INDEX|NIFTY HEALTHCARE"],"SYRMA":["NSE_EQ|INE0DYJ01015","NSE_INDEX|NIFTY INDIA MFG"],"TBOTEK":["NSE_EQ|INE673O01025","NSE_INDEX|Nifty Consumption"],"TDPOWERSYS":["NSE_EQ|INE419M01035","NSE_INDEX|NIFTY INDIA MFG"],"TVSMOTOR":["NSE_EQ|INE494B01023","NSE_INDEX|Nifty Auto"],"TATACAP":["NSE_EQ|INE976I01016","NSE_INDEX|Nifty Fin Service"],"TATACHEM":["NSE_EQ|INE092A01019","NSE_INDEX|Nifty Commodities"],"TATACOMM":["NSE_EQ|INE151A01013","NSE_INDEX|Nifty Serv Sector"],"TCS":["NSE_EQ|INE467B01029","NSE_INDEX|Nifty IT"],"TATACONSUM":["NSE_EQ|INE192A01025","NSE_INDEX|Nifty FMCG"],"TATAELXSI":["NSE_EQ|INE670A01012","NSE_INDEX|Nifty IT"],"TATAINVEST":["NSE_EQ|INE672A01026","NSE_INDEX|Nifty Fin Service"],"TMCV":["NSE_EQ|INE1TAE01010","NSE_INDEX|NIFTY INDIA MFG"],"TMPV":["NSE_EQ|INE155A01022","NSE_INDEX|Nifty Auto"],"TATAPOWER":["NSE_EQ|INE245A01021","NSE_INDEX|Nifty Energy"],"TATASTEEL":["NSE_EQ|INE081A01020","NSE_INDEX|Nifty Metal"],"TATATECH":["NSE_EQ|INE142M01025","NSE_INDEX|Nifty IT"],"TTML":["NSE_EQ|INE517B01013","NSE_INDEX|Nifty Serv Sector"],"TECHM":["NSE_EQ|INE669C01036","NSE_INDEX|Nifty IT"],"TECHNOE":["NSE_EQ|INE285K01026","NSE_INDEX|Nifty Infra"],"TEGA":["NSE_EQ|INE011K01018","NSE_INDEX|NIFTY INDIA MFG"],"TEJASNET":["NSE_EQ|INE010J01012","NSE_INDEX|Nifty Serv Sector"],"TENNIND":["NSE_EQ|INE19RI01016","NSE_INDEX|Nifty Auto"],"THANGAMAYL":["NSE_EQ|INE085J01014","NSE_INDEX|NIFTY CONSR DURBL"],"NIACL":["NSE_EQ|INE470Y01017","NSE_INDEX|Nifty Fin Service"],"RAMCOCEM":["NSE_EQ|INE331A01037","NSE_INDEX|Nifty Commodities"],"THERMAX":["NSE_EQ|INE152A01029","NSE_INDEX|NIFTY INDIA MFG"],"TIMKEN":["NSE_EQ|INE325A01013","NSE_INDEX|NIFTY INDIA MFG"],"TITAGARH":["NSE_EQ|INE615H01020","NSE_INDEX|NIFTY INDIA MFG"],"TITAN":["NSE_EQ|INE280A01028","NSE_INDEX|NIFTY CONSR DURBL"],"TORNTPHARM":["NSE_EQ|INE685A01028","NSE_INDEX|NIFTY HEALTHCARE"],"TORNTPOWER":["NSE_EQ|INE813H01021","NSE_INDEX|Nifty Energy"],"TARIL":["NSE_EQ|INE763I01026","NSE_INDEX|NIFTY INDIA MFG"],"TRENT":["NSE_EQ|INE849A01020","NSE_INDEX|Nifty Consumption"],"TRIDENT":["NSE_EQ|INE064C01022","NSE_INDEX|Nifty Consumption"],"TRITURBINE":["NSE_EQ|INE152M01016","NSE_INDEX|NIFTY INDIA MFG"],"TIINDIA":["NSE_EQ|INE974X01010","NSE_INDEX|Nifty Auto"],"UCOBANK":["NSE_EQ|INE691A01018","NSE_INDEX|Nifty Bank"],"UNOMINDA":["NSE_EQ|INE405E01023","NSE_INDEX|Nifty Auto"],"UPL":["NSE_EQ|INE628A01036","NSE_INDEX|Nifty Commodities"],"UTIAMC":["NSE_EQ|INE094J01016","NSE_INDEX|Nifty Fin Service"],"ULTRACEMCO":["NSE_EQ|INE481G01011","NSE_INDEX|Nifty Commodities"],"UNIONBANK":["NSE_EQ|INE692A01016","NSE_INDEX|Nifty Bank"],"UBL":["NSE_EQ|INE686F01025","NSE_INDEX|Nifty FMCG"],"UNITDSPR":["NSE_EQ|INE854D01024","NSE_INDEX|Nifty FMCG"],"URBANCO":["NSE_EQ|INE0CAZ01013","NSE_INDEX|Nifty Consumption"],"USHAMART":["NSE_EQ|INE228A01035","NSE_INDEX|NIFTY INDIA MFG"],"VTL":["NSE_EQ|INE825A01020","NSE_INDEX|Nifty Consumption"],"VBL":["NSE_EQ|INE200M01039","NSE_INDEX|Nifty FMCG"],"VAML":["NSE_EQ|INE1CDF01017","NSE_INDEX|Nifty Metal"],"VISL":["NSE_EQ|INE1CLE01013","NSE_INDEX|Nifty Metal"],"VEDL":["NSE_EQ|INE205A01025","NSE_INDEX|Nifty Metal"],"VOGL":["NSE_EQ|INE704J01044","NSE_INDEX|NIFTY OIL AND GAS"],"VEDPOWER":["NSE_EQ|INE694L01019","NSE_INDEX|Nifty Energy"],"VIJAYA":["NSE_EQ|INE043W01024","NSE_INDEX|NIFTY HEALTHCARE"],"VMM":["NSE_EQ|INE01EA01019","NSE_INDEX|Nifty Consumption"],"IDEA":["NSE_EQ|INE669E01016","NSE_INDEX|Nifty Serv Sector"],"VOLTAS":["NSE_EQ|INE226A01021","NSE_INDEX|NIFTY CONSR DURBL"],"WAAREEENER":["NSE_EQ|INE377N01017","NSE_INDEX|NIFTY INDIA MFG"],"WELCORP":["NSE_EQ|INE191B01025","NSE_INDEX|NIFTY INDIA MFG"],"WELSPUNLIV":["NSE_EQ|INE192B01031","NSE_INDEX|Nifty Consumption"],"WHIRLPOOL":["NSE_EQ|INE716A01013","NSE_INDEX|NIFTY CONSR DURBL"],"WIPRO":["NSE_EQ|INE075A01022","NSE_INDEX|Nifty IT"],"WOCKPHARMA":["NSE_EQ|INE049B01025","NSE_INDEX|NIFTY HEALTHCARE"],"YESBANK":["NSE_EQ|INE528G01035","NSE_INDEX|Nifty Bank"],"ZFCVINDIA":["NSE_EQ|INE342J01019","NSE_INDEX|Nifty Auto"],"ZEEL":["NSE_EQ|INE256A01028","NSE_INDEX|Nifty Media"],"ZENTEC":["NSE_EQ|INE251B01027","NSE_INDEX|NIFTY INDIA MFG"],"ZENSARTECH":["NSE_EQ|INE520A01027","NSE_INDEX|Nifty IT"],"ZYDUSLIFE":["NSE_EQ|INE010B01027","NSE_INDEX|NIFTY HEALTHCARE"],"ZYDUSWELL":["NSE_EQ|INE768C01028","NSE_INDEX|Nifty FMCG"],"ECLERX":["NSE_EQ|INE738I01010","NSE_INDEX|Nifty Serv Sector"],"AXISCADES":["NSE_EQ|INE555B01013","NSE_INDEX|NIFTY INDIA MFG"],"AARTIPHARM":["NSE_EQ|INE0LRU01027","NSE_INDEX|NIFTY HEALTHCARE"],"ABFRL":["NSE_EQ|INE647O01011","NSE_INDEX|Nifty Consumption"],"ABLBL":["NSE_EQ|INE14LE01019","NSE_INDEX|Nifty Consumption"],"AVL":["NSE_EQ|INE679V01027","NSE_INDEX|Nifty Consumption"],"ADVENZYMES":["NSE_EQ|INE837H01020","NSE_INDEX|NIFTY HEALTHCARE"],"AEQUS":["NSE_EQ|INE947N01017","NSE_INDEX|NIFTY INDIA MFG"],"AEROFLEX":["NSE_EQ|INE024001021","NSE_INDEX|NIFTY INDIA MFG"],"AKUMS":["NSE_EQ|INE09XN01023","NSE_INDEX|NIFTY HEALTHCARE"],"ALKYLAMINE":["NSE_EQ|INE150B01039","NSE_INDEX|Nifty Commodities"],"AMAGI":["NSE_EQ|INE121R01077","NSE_INDEX|Nifty IT"],"APOLLO":["NSE_EQ|INE713T01028","NSE_INDEX|NIFTY INDIA MFG"],"ACI":["NSE_EQ|INE128X01021","NSE_INDEX|Nifty Commodities"],"ARVINDFASN":["NSE_EQ|INE955V01021","NSE_INDEX|Nifty Consumption"],"ARVIND":["NSE_EQ|INE034A01011","NSE_INDEX|Nifty Consumption"],"ASHAPURMIN":["NSE_EQ|INE348A01023","NSE_INDEX|Nifty Metal"],"ASHOKA":["NSE_EQ|INE442H01029","NSE_INDEX|Nifty Infra"],"ASTRAMICRO":["NSE_EQ|INE386C01029","NSE_INDEX|NIFTY INDIA MFG"],"ATLANTAELE":["NSE_EQ|INE0Z4F01028","NSE_INDEX|NIFTY INDIA MFG"],"AURIONPRO":["NSE_EQ|INE132H01018","NSE_INDEX|Nifty IT"],"AVALON":["NSE_EQ|INE0LCL01028","NSE_INDEX|NIFTY INDIA MFG"],"BAJAJCON":["NSE_EQ|INE933K01021","NSE_INDEX|Nifty FMCG"],"BALAMINES":["NSE_EQ|INE050E01027","NSE_INDEX|Nifty Commodities"],"BALUFORGE":["NSE_EQ|INE011E01029","NSE_INDEX|NIFTY INDIA MFG"],"BANCOINDIA":["NSE_EQ|INE213C01025","NSE_INDEX|Nifty Auto"],"BIRLACORPN":["NSE_EQ|INE340A01012","NSE_INDEX|Nifty Commodities"],"BLACKBUCK":["NSE_EQ|INE0UIZ01018","NSE_INDEX|Nifty Serv Sector"],"BLUEJET":["NSE_EQ|INE0KBH01020","NSE_INDEX|NIFTY HEALTHCARE"],"BLUESTONE":["NSE_EQ|INE304W01038","NSE_INDEX|NIFTY CONSR DURBL"],"BORORENEW":["NSE_EQ|INE666D01022","NSE_INDEX|NIFTY INDIA MFG"],"MAPMYINDIA":["NSE_EQ|INE0BV301023","NSE_INDEX|Nifty IT"],"CMRGREEN":["NSE_EQ|INE00WV01027","NSE_INDEX|NIFTY INDIA MFG"],"CMSINFO":["NSE_EQ|INE925R01014","NSE_INDEX|Nifty Serv Sector"],"CSBBANK":["NSE_EQ|INE679A01013","NSE_INDEX|Nifty Bank"],"CAMPUS":["NSE_EQ|INE278Y01022","NSE_INDEX|NIFTY CONSR DURBL"],"CRAMC":["NSE_EQ|INE218I01013","NSE_INDEX|Nifty Fin Service"],"CAPILLARY":["NSE_EQ|INE0ILV01024","NSE_INDEX|Nifty IT"],"CEIGALL":["NSE_EQ|INE0AG901020","NSE_INDEX|Nifty Infra"],"CELLO":["NSE_EQ|INE0LMW01024","NSE_INDEX|NIFTY CONSR DURBL"],"CENTUM":["NSE_EQ|INE320B01020","NSE_INDEX|NIFTY INDIA MFG"],"CERA":["NSE_EQ|INE739E01017","NSE_INDEX|NIFTY CONSR DURBL"],"CHALET":["NSE_EQ|INE427F01016","NSE_INDEX|Nifty Consumption"],"DCBBANK":["NSE_EQ|INE503A01015","NSE_INDEX|Nifty Bank"],"DATAMATICS":["NSE_EQ|INE365B01017","NSE_INDEX|Nifty IT"],"DIACABS":["NSE_EQ|INE989C01038","NSE_INDEX|NIFTY INDIA MFG"],"DBL":["NSE_EQ|INE917M01012","NSE_INDEX|Nifty Infra"],"DYNAMATECH":["NSE_EQ|INE221B01012","NSE_INDEX|NIFTY INDIA MFG"],"E2E":["NSE_EQ|INE255Z01027","NSE_INDEX|Nifty IT"],"EPL":["NSE_EQ|INE255A01020","NSE_INDEX|NIFTY INDIA MFG"],"EDELWEISS":["NSE_EQ|INE532F01054","NSE_INDEX|Nifty Fin Service"],"EMIL":["NSE_EQ|INE02YR01019","NSE_INDEX|Nifty Consumption"],"ELECTCAST":["NSE_EQ|INE086A01029","NSE_INDEX|NIFTY INDIA MFG"],"ELLEN":["NSE_EQ|INE236E01022","NSE_INDEX|Nifty Commodities"],"EMBDL":["NSE_EQ|INE069I01010","NSE_INDEX|Nifty Realty"],"ENTERO":["NSE_EQ|INE010601016","NSE_INDEX|Nifty Consumption"],"EQUITASBNK":["NSE_EQ|INE063P01018","NSE_INDEX|Nifty Bank"],"ERIS":["NSE_EQ|INE406M01024","NSE_INDEX|NIFTY HEALTHCARE"],"FEDFINA":["NSE_EQ|INE007N01010","NSE_INDEX|Nifty Bank"],"FIEMIND":["NSE_EQ|INE737H01014","NSE_INDEX|Nifty Auto"],"FINPIPE":["NSE_EQ|INE183A01024","NSE_INDEX|NIFTY INDIA MFG"],"UTLSOLAR":["NSE_EQ|INE12UR01024","NSE_INDEX|NIFTY INDIA MFG"],"GMRP&UI":["NSE_EQ|INE0CU601026","NSE_INDEX|Nifty Energy"],"EBGNG":["NSE_EQ|INE18JU01028","NSE_INDEX|Nifty IT"],"GRWRHITECH":["NSE_EQ|INE291A01017","NSE_INDEX|NIFTY INDIA MFG"],"GENUSPOWER":["NSE_EQ|INE955D01029","NSE_INDEX|NIFTY INDIA MFG"],"GODREJAGRO":["NSE_EQ|INE850D01014","NSE_INDEX|Nifty FMCG"],"GOKEX":["NSE_EQ|INE887G01027","NSE_INDEX|Nifty Consumption"],"GOKULAGRO":["NSE_EQ|INE314T01033","NSE_INDEX|Nifty FMCG"],"GOLDIAM":["NSE_EQ|INE025B01025","NSE_INDEX|NIFTY CONSR DURBL"],"GREAVESCOT":["NSE_EQ|INE224A01026","NSE_INDEX|NIFTY INDIA MFG"],"GRINDWELL":["NSE_EQ|INE536A01023","NSE_INDEX|NIFTY INDIA MFG"],"GUJALKALI":["NSE_EQ|INE186A01019","NSE_INDEX|Nifty Commodities"],"GAEL":["NSE_EQ|INE036B01030","NSE_INDEX|Nifty FMCG"],"GNFC":["NSE_EQ|INE113A01013","NSE_INDEX|Nifty Commodities"],"GPPL":["NSE_EQ|INE517F01014","NSE_INDEX|Nifty Serv Sector"],"GSFC":["NSE_EQ|INE026A01025","NSE_INDEX|Nifty Commodities"],"HGINFRA":["NSE_EQ|INE926X01010","NSE_INDEX|Nifty Infra"],"HAPPSTMNDS":["NSE_EQ|INE419U01012","NSE_INDEX|Nifty IT"],"HAPPYFORGE":["NSE_EQ|INE330T01021","NSE_INDEX|NIFTY INDIA MFG"],"HCG":["NSE_EQ|INE075I01017","NSE_INDEX|NIFTY HEALTHCARE"],"HERITGFOOD":["NSE_EQ|INE978A01027","NSE_INDEX|Nifty FMCG"],"HCC":["NSE_EQ|INE549A01026","NSE_INDEX|Nifty Infra"],"IFBIND":["NSE_EQ|INE559A01017","NSE_INDEX|NIFTY CONSR DURBL"],"IIFLCAPS":["NSE_EQ|INE489L01022","NSE_INDEX|Nifty Fin Service"],"INDGN":["NSE_EQ|INE065X01017","NSE_INDEX|NIFTY HEALTHCARE"],"INDIAGLYCO":["NSE_EQ|INE560A01023","NSE_INDEX|Nifty FMCG"],"IMFA":["NSE_EQ|INE919H01018","NSE_INDEX|Nifty Metal"],"INDIGOPNTS":["NSE_EQ|INE09VQ01012","NSE_INDEX|NIFTY CONSR DURBL"],"ICIL":["NSE_EQ|INE483B01026","NSE_INDEX|Nifty Consumption"],"JAIBALAJI":["NSE_EQ|INE091G01026","NSE_INDEX|Nifty Metal"],"JAMNAAUTO":["NSE_EQ|INE039C01032","NSE_INDEX|Nifty Auto"],"JSFB":["NSE_EQ|INE953L01027","NSE_INDEX|Nifty Bank"],"JAYNECOIND":["NSE_EQ|INE854B01010","NSE_INDEX|NIFTY INDIA MFG"],"JSLL":["NSE_EQ|INE0J5801029","NSE_INDEX|Nifty Consumption"],"JUBLPHARMA":["NSE_EQ|INE700A01033","NSE_INDEX|NIFTY HEALTHCARE"],"JUSTDIAL":["NSE_EQ|INE599M01018","NSE_INDEX|Nifty Consumption"],"JYOTHYLAB":["NSE_EQ|INE668F01031","NSE_INDEX|Nifty FMCG"],"KNRCON":["NSE_EQ|INE634I01029","NSE_INDEX|Nifty Infra"],"KPIGREEN":["NSE_EQ|INE542W01025","NSE_INDEX|Nifty Energy"],"KRBL":["NSE_EQ|INE001B01026","NSE_INDEX|Nifty FMCG"],"KRN":["NSE_EQ|INE0Q3J01015","NSE_INDEX|NIFTY INDIA MFG"],"KANSAINER":["NSE_EQ|INE531A01024","NSE_INDEX|NIFTY CONSR DURBL"],"KTKBANK":["NSE_EQ|INE614B01018","NSE_INDEX|Nifty Bank"],"KSCL":["NSE_EQ|INE455I01029","NSE_INDEX|Nifty FMCG"],"KIRLPNU":["NSE_EQ|INE811A01038","NSE_INDEX|NIFTY INDIA MFG"],"KITEX":["NSE_EQ|INE602G01020","NSE_INDEX|Nifty Consumption"],"KMEW":["NSE_EQ|INE0CJD01037","NSE_INDEX|Nifty Serv Sector"],"KWIL":["NSE_EQ|INE2KCE01013","NSE_INDEX|Nifty FMCG"],"LATENTVIEW":["NSE_EQ|INE0I7C01011","NSE_INDEX|Nifty IT"],"LXCHEM":["NSE_EQ|INE576O01020","NSE_INDEX|Nifty Commodities"],"IXIGO":["NSE_EQ|INE0HV901016","NSE_INDEX|Nifty Consumption"],"THELEELA":["NSE_EQ|INE0AQ201015","NSE_INDEX|Nifty Consumption"],"LLOYDSENGG":["NSE_EQ|INE093R01011","NSE_INDEX|NIFTY INDIA MFG"],"LLOYDSENT":["NSE_EQ|INE080I01025","NSE_INDEX|Nifty Metal"],"LUMAXTECH":["NSE_EQ|INE872H01027","NSE_INDEX|Nifty Auto"],"LUMAXIND":["NSE_EQ|INE162B01018","NSE_INDEX|Nifty Auto"],"MOIL":["NSE_EQ|INE490G01020","NSE_INDEX|Nifty Metal"],"MSTCLTD":["NSE_EQ|INE255X01014","NSE_INDEX|Nifty Serv Sector"],"MBAPL":["NSE_EQ|INE900L01028","NSE_INDEX|Nifty Commodities"],"MANORAMA":["NSE_EQ|INE00VM01036","NSE_INDEX|Nifty FMCG"],"MARKSANS":["NSE_EQ|INE750C01026","NSE_INDEX|NIFTY HEALTHCARE"],"MASTEK":["NSE_EQ|INE759A01021","NSE_INDEX|Nifty IT"],"MEDPLUS":["NSE_EQ|INE804L01022","NSE_INDEX|Nifty Consumption"],"METROPOLIS":["NSE_EQ|INE112L01020","NSE_INDEX|NIFTY HEALTHCARE"],"MIDHANI":["NSE_EQ|INE099Z01011","NSE_INDEX|NIFTY INDIA MFG"],"BECTORFOOD":["NSE_EQ|INE495P01020","NSE_INDEX|Nifty FMCG"],"NEOGEN":["NSE_EQ|INE136S01016","NSE_INDEX|Nifty Commodities"],"NFL":["NSE_EQ|INE870D01012","NSE_INDEX|Nifty Commodities"],"NAZARA":["NSE_EQ|INE418L01047","NSE_INDEX|Nifty Media"],"NEPHROPLUS":["NSE_EQ|INE428V01029","NSE_INDEX|NIFTY HEALTHCARE"],"NETWORK18":["NSE_EQ|INE870H01013","NSE_INDEX|Nifty Media"],"NEWGEN":["NSE_EQ|INE619B01017","NSE_INDEX|Nifty IT"],"NIVABUPA":["NSE_EQ|INE995S01015","NSE_INDEX|Nifty Fin Service"],"NORTHARC":["NSE_EQ|INE850M01015","NSE_INDEX|Nifty Fin Service"],"KISSHT":["NSE_EQ|INE12F801023","NSE_INDEX|Nifty Fin Service"],"OSWALPUMPS":["NSE_EQ|INE0BYP01024","NSE_INDEX|NIFTY INDIA MFG"],"PNGJL":["NSE_EQ|INE953R01016","NSE_INDEX|NIFTY CONSR DURBL"],"PCJEWELLER":["NSE_EQ|INE785M01021","NSE_INDEX|NIFTY CONSR DURBL"],"PDSL":["NSE_EQ|INE111Q01021","NSE_INDEX|Nifty Consumption"],"PNCINFRA":["NSE_EQ|INE195J01029","NSE_INDEX|Nifty Infra"],"PTC":["NSE_EQ|INE877F01012","NSE_INDEX|Nifty Energy"],"PAISALO":["NSE_EQ|INE420C01059","NSE_INDEX|Nifty Fin Service"],"PARAS":["NSE_EQ|INE045601023","NSE_INDEX|NIFTY INDIA MFG"],"PARKHOSPS":["NSE_EQ|INE119201023","NSE_INDEX|NIFTY HEALTHCARE"],"PGIL":["NSE_EQ|INE940H01022","NSE_INDEX|Nifty Consumption"],"PFIZER":["NSE_EQ|INE182A01018","NSE_INDEX|NIFTY HEALTHCARE"],"PICCADIL":["NSE_EQ|INE546C01010","NSE_INDEX|Nifty FMCG"],"POWERMECH":["NSE_EQ|INE211R01019","NSE_INDEX|Nifty Infra"],"POWERICA":["NSE_EQ|INE921L01032","NSE_INDEX|NIFTY INDIA MFG"],"PRAJIND":["NSE_EQ|INE074A01025","NSE_INDEX|NIFTY INDIA MFG"],"PRECWIRE":["NSE_EQ|INE372C01037","NSE_INDEX|NIFTY INDIA MFG"],"PRICOLLTD":["NSE_EQ|INE726V01018","NSE_INDEX|Nifty Auto"],"PGHL":["NSE_EQ|INE199A01012","NSE_INDEX|NIFTY HEALTHCARE"],"PURVA":["NSE_EQ|INE323I01011","NSE_INDEX|Nifty Realty"],"QPOWER":["NSE_EQ|INE0SII01026","NSE_INDEX|NIFTY INDIA MFG"],"QUESS":["NSE_EQ|INE615P01015","NSE_INDEX|Nifty Serv Sector"],"RAIN":["NSE_EQ|INE855B01025","NSE_INDEX|Nifty Commodities"],"RALLIS":["NSE_EQ|INE613A01020","NSE_INDEX|Nifty Commodities"],"RCF":["NSE_EQ|INE027A01015","NSE_INDEX|Nifty Commodities"],"RATEGAIN":["NSE_EQ|INE0CLI01024","NSE_INDEX|Nifty IT"],"RATNAMANI":["NSE_EQ|INE703B01027","NSE_INDEX|NIFTY INDIA MFG"],"RTNPOWER":["NSE_EQ|INE399K01017","NSE_INDEX|Nifty Energy"],"RAYMONDLSL":["NSE_EQ|INE02ID01020","NSE_INDEX|Nifty Consumption"],"RELAXO":["NSE_EQ|INE131B01039","NSE_INDEX|NIFTY CONSR DURBL"],"RELIGARE":["NSE_EQ|INE621H01010","NSE_INDEX|Nifty Fin Service"],"RESPONIND":["NSE_EQ|INE688D01026","NSE_INDEX|NIFTY CONSR DURBL"],"RBA":["NSE_EQ|INE07T201019","NSE_INDEX|Nifty Consumption"],"ROUTE":["NSE_EQ|INE450U01017","NSE_INDEX|Nifty Serv Sector"],"SJS":["NSE_EQ|INE284S01014","NSE_INDEX|Nifty Auto"],"SBFC":["NSE_EQ|INE423Y01016","NSE_INDEX|Nifty Fin Service"],"SEDEMAC":["NSE_EQ|INE00XB01019","NSE_INDEX|Nifty Auto"],"SGMART":["NSE_EQ|INE385F01024","NSE_INDEX|Nifty Metal"],"SKYGOLD":["NSE_EQ|INE01IU01018","NSE_INDEX|NIFTY CONSR DURBL"],"SMLMAH":["NSE_EQ|INE294B01019","NSE_INDEX|NIFTY INDIA MFG"],"LOTUSDEV":["NSE_EQ|INE0V9Q01010","NSE_INDEX|Nifty Realty"],"SAFARI":["NSE_EQ|INE429E01023","NSE_INDEX|NIFTY CONSR DURBL"],"SAMHI":["NSE_EQ|INE08U801020","NSE_INDEX|Nifty Consumption"],"SANDUMA":["NSE_EQ|INE149K01016","NSE_INDEX|Nifty Metal"],"SAPPHIRE":["NSE_EQ|INE806T01020","NSE_INDEX|Nifty Consumption"],"SAREGAMA":["NSE_EQ|INE979A01025","NSE_INDEX|Nifty Media"],"SENCO":["NSE_EQ|INE602W01027","NSE_INDEX|NIFTY CONSR DURBL"],"SENORES":["NSE_EQ|INE0RB801010","NSE_INDEX|NIFTY HEALTHCARE"],"SHADOWFAX":["NSE_EQ|INE12UN01015","NSE_INDEX|Nifty Serv Sector"],"SHAILY":["NSE_EQ|INE151G01028","NSE_INDEX|NIFTY CONSR DURBL"],"SHAKTIPUMP":["NSE_EQ|INE908D01010","NSE_INDEX|NIFTY INDIA MFG"],"SHARDACROP":["NSE_EQ|INE221J01015","NSE_INDEX|Nifty Commodities"],"SHAREINDIA":["NSE_EQ|INE932X01026","NSE_INDEX|Nifty Fin Service"],"SFL":["NSE_EQ|INE916U01025","NSE_INDEX|NIFTY CONSR DURBL"],"SHILCTECH":["NSE_EQ|INE024F01011","NSE_INDEX|NIFTY INDIA MFG"],"SHILPAMED":["NSE_EQ|INE790G01031","NSE_INDEX|NIFTY HEALTHCARE"],"RENUKA":["NSE_EQ|INE087H01022","NSE_INDEX|Nifty FMCG"],"SHREEJISPG":["NSE_EQ|INE1B6101010","NSE_INDEX|Nifty Serv Sector"],"SKIPPER":["NSE_EQ|INE439E01022","NSE_INDEX|NIFTY INDIA MFG"],"SONATSOFTW":["NSE_EQ|INE269A01021","NSE_INDEX|Nifty IT"],"SOUTHBANK":["NSE_EQ|INE683A01023","NSE_INDEX|Nifty Bank"],"SWSOLAR":["NSE_EQ|INE00M201021","NSE_INDEX|Nifty Infra"],"STAR":["NSE_EQ|INE939A01011","NSE_INDEX|NIFTY HEALTHCARE"],"STYLAMIND":["NSE_EQ|INE239C01020","NSE_INDEX|NIFTY CONSR DURBL"],"SUBROS":["NSE_EQ|INE287B01021","NSE_INDEX|NIFTY INDIA MFG"],"SUDARSCHEM":["NSE_EQ|INE659A01023","NSE_INDEX|Nifty Commodities"],"SUDEEPPHRM":["NSE_EQ|INE0QPI01025","NSE_INDEX|Nifty Commodities"],"SPARC":["NSE_EQ|INE232I01014","NSE_INDEX|NIFTY HEALTHCARE"],"SUNDRMFAST":["NSE_EQ|INE387A01021","NSE_INDEX|Nifty Auto"],"SUNFLAG":["NSE_EQ|INE947A01014","NSE_INDEX|NIFTY INDIA MFG"],"SUNTECK":["NSE_EQ|INE805D01034","NSE_INDEX|Nifty Realty"],"SPLPETRO":["NSE_EQ|INE663A01033","NSE_INDEX|Nifty Commodities"],"SUPRIYA":["NSE_EQ|INE07RO01027","NSE_INDEX|NIFTY HEALTHCARE"],"SURYAROSNI":["NSE_EQ|INE335A01020","NSE_INDEX|NIFTY INDIA MFG"],"SUVEN":["NSE_EQ|INE495B01038","NSE_INDEX|NIFTY HEALTHCARE"],"TARC":["NSE_EQ|INE0EK901012","NSE_INDEX|Nifty Realty"],"TTKPRESTIG":["NSE_EQ|INE690A01028","NSE_INDEX|NIFTY CONSR DURBL"],"TVSSCS":["NSE_EQ|INE395N01027","NSE_INDEX|Nifty Serv Sector"],"TMB":["NSE_EQ|INE668A01016","NSE_INDEX|Nifty Bank"],"TANLA":["NSE_EQ|INE483C01032","NSE_INDEX|Nifty IT"],"TEXRAIL":["NSE_EQ|INE621L01012","NSE_INDEX|NIFTY INDIA MFG"],"THOMASCOOK":["NSE_EQ|INE332A01027","NSE_INDEX|Nifty Consumption"],"THYROCARE":["NSE_EQ|INE594H01019","NSE_INDEX|NIFTY HEALTHCARE"],"TI":["NSE_EQ|INE133E01013","NSE_INDEX|Nifty FMCG"],"TIMETECHNO":["NSE_EQ|INE508G01029","NSE_INDEX|NIFTY INDIA MFG"],"TIMEX":["NSE_EQ|INE064A01026","NSE_INDEX|NIFTY CONSR DURBL"],"TIPSMUSIC":["NSE_EQ|INE716B01029","NSE_INDEX|Nifty Media"],"TRANSRAILL":["NSE_EQ|INE454P01035","NSE_INDEX|NIFTY INDIA MFG"],"UJJIVANSFB":["NSE_EQ|INE551W01018","NSE_INDEX|Nifty Bank"],"UNIMECH":["NSE_EQ|INE0U3I01011","NSE_INDEX|NIFTY INDIA MFG"],"VGUARD":["NSE_EQ|INE951I01027","NSE_INDEX|NIFTY CONSR DURBL"],"VMART":["NSE_EQ|INE665J01013","NSE_INDEX|Nifty Consumption"],"VIPIND":["NSE_EQ|INE054A01027","NSE_INDEX|NIFTY CONSR DURBL"],"V2RETAIL":["NSE_EQ|INE945H01021","NSE_INDEX|Nifty Consumption"],"DBREALTY":["NSE_EQ|INE879I01012","NSE_INDEX|Nifty Realty"],"VAIBHAVGBL":["NSE_EQ|INE884A01027","NSE_INDEX|NIFTY CONSR DURBL"],"MANYAVAR":["NSE_EQ|INE825V01034","NSE_INDEX|Nifty Consumption"],"VESUVIUS":["NSE_EQ|INE386A01023","NSE_INDEX|NIFTY INDIA MFG"],"VIKRAMSOLR":["NSE_EQ|INE078V01014","NSE_INDEX|NIFTY INDIA MFG"],"VIYASH":["NSE_EQ|INE807F01027","NSE_INDEX|NIFTY HEALTHCARE"],"VOLTAMP":["NSE_EQ|INE540H01012","NSE_INDEX|NIFTY INDIA MFG"],"WAAREERTL":["NSE_EQ|INE299N01021","NSE_INDEX|NIFTY INDIA MFG"],"WAKEFIT":["NSE_EQ|INE0E7301029","NSE_INDEX|NIFTY CONSR DURBL"],"WEWORK":["NSE_EQ|INE085001019","NSE_INDEX|Nifty Serv Sector"],"WEBELSOLAR":["NSE_EQ|INE855C01023","NSE_INDEX|NIFTY INDIA MFG"],"WELENT":["NSE_EQ|INE625G01013","NSE_INDEX|Nifty Infra"],"WESTLIFE":["NSE_EQ|INE274F01020","NSE_INDEX|Nifty Consumption"],"YATHARTH":["NSE_EQ|INE0JO301016","NSE_INDEX|NIFTY HEALTHCARE"],"ZAGGLE":["NSE_EQ|INE07K301024","NSE_INDEX|Nifty IT"]};
function testV18(){
  testV17();
  const check=(v,name)=>{if(!v)throw Error('V18 test failed '+name);};
  const t=Date.parse('2026-12-30T10:30:00+05:30');
  for(const d of [1,-1]){
    const bars=sample18(d);
    const q=indicators18(bars,bars,bars,d);
    check(q&&q.confirm&&q.cross&&q.brk,'full reversal '+d);
    const x={fresh:true,d:-d,fo:true,cut:t};
    check(decide18(x,q).action==='REVERSE TO '+direction18(d),'direction '+d);
    check(decide18({...x,stopped:t},q).action==='EXIT','stop first');
    check(decide18({...x,stopped:t-HALF18},q).action==='REVERSE TO '+direction18(d),'post-stop');
    check(decide18({...x,fresh:false},q).action==='WAIT','stale');
    check(!indicators18(bars,null,bars,d),'missing index');
    check(decide18(x,indicators18(bars,bars,bars,-d)).action==='HOLD','hold');
    check(decide18({...x,legacy:direction18(-d)},indicators18(bars,bars,bars,-d)).action===direction18(-d),'same direction');
    if(d<0)check(decide18({...x,fo:false},q).action==='EXIT','F&O guard');
  }
  const s={};const view={sym:'TEST',d:1,action:'REVERSE TO SELL',ref:100,mark:t};
  const job={cut:t,day:dateIST(t),rows:new Map()};
  update18(s,job,[view]);update18(s,job,[view]);
  check(s.open18.length===1,'duplicate');
  job.cut+=HALF18;job.observedAt=job.cut;job.rows.set('TEST',[100,101,99,99,100,1,job.cut]);
  update18(s,job,[]);check(s.book18.SELL.n===1&&Math.abs(s.book18.SELL.sum-.66)<1e-6,'opposite-direction cost');
  const b={book18:{BUY:blank18(),SELL:{n:20,sum:-2,wins:5,miss:0}}};
  const blocked={...view,mark:job.cut};
  update18(b,job,[blocked]);
  check(blocked.action==='EXIT'&&blocked.estimate===-.1&&b.open18[0].filtered,'loss filter');
  const opposite={...view,d:-1,action:'REVERSE TO BUY',sym:'ANOTHER',mark:job.cut};
  update18(b,job,[opposite]);
  check(opposite.action==='REVERSE TO BUY'&&opposite.samples===0,'separate BUY estimate');
  const raw=sample18(1).map((row,i)=>[new Date(t-(15-i)*FIVE18).toISOString(),...row]);
  check(candles18(raw,t,false).length===15&&!candles18(raw.slice(1),t,false),'complete candle grid');
  check(!indicators18(sample18(1),sample18(-1),sample18(1),1).confirm,'market conflict');
  check(!indicators18(sample18(1),sample18(1),sample18(-1),1).confirm,'sector conflict');
  check(!indicators18(sample18(1).map(a=>[...a.slice(0,4),100000]),sample18(1),sample18(1),1).confirm,'volume conflict');
  console.log('V18 offline reversal checks passed. Existing timer unchanged. /v18 for status.');
}
function sample18(d){
  return [0,-.05,-.1,-.15,-.2,-.25,-.3,-.35,-.4,-.45,-.5,-.55,-.1,.2,.6].map((a,i,all)=>{
    const p=100+d*(all[i-1]||0),c=100+d*a;
    return [p,Math.max(p,c)+.02,Math.min(p,c)-.02,c,i<12?100000:200000];
  });
}

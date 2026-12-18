/* Quantower L1 feed adapter. Source: Quantower indicator -> localhost bridge -> WebSocket. NQ only. */
const QT={url:'ws://127.0.0.1:8788/ws',ws:null,ready:false,connecting:null,retry:null,lastMessage:0,lastTrade:0,lastQuote:0,error:'',sourceId:'',sequence:0,tradeCount:0,quoteCount:0,unknownSide:0,ring:[],maxRing:250000,manualClose:false,closeCode:0,closeReason:''};
const QTS={ws:null,ready:false,ep:null,pend:new Map(),id:0,hb:null,acc:1,symbols:[{symbolId:1,symbolName:'NQ',digits:2,tickSize:0.25,enabled:true}],sym:{id:1,name:'NQ',req:'NQ',digits:2,tickSize:0.25},bid:0,ask:0,liveBar:null,barDirty:false,quoteDirty:false,epoch:0,dirtyAt:0,lastSpot:0,lastMsg:0,subs:new Set([1]),info:{source:'Quantower L1',symbol:'NQ'}};
C.sym='NQ';try{localStorage.setItem('tp_sym','NQ')}catch{}
const BTE=new Map(),BTG={gap:300},FPD={trunc:0,bad:0};
const FPL={ready:true,q:[],st:{bid:0,ask:0,side:0,run:null},min:0,map:null,last:0,dirty:false,pend:null,pendAt:0};
const qtReady=()=>QT.ready&&QTS.ready&&QTS.sym&&QTS.sym.name==='NQ';
const qtHasKey=()=>false,qtCfg=()=>({}),qtSaveCfg=()=>{},qtClearCfg=()=>{};
const qtTime=x=>{const n=typeof x==='number'?x:Date.parse(x||'');return Number.isFinite(n)?(n>1e12?n: n*1000):Date.now()};
const qtSide=x=>{const s=String(x||'').toLowerCase();if(['buy','buyer','b','1','aggressorbuy'].includes(s))return 1;if(['sell','seller','s','-1','aggressorsell'].includes(s))return -1;return 0};
function qtStatus(text,kind){try{status(text,kind||'')}catch{}}
function qtClose(){
  QT.manualClose=true;clearTimeout(QT.retry);QT.retry=null;QT.ready=false;QTS.ready=false;
  const ws=QT.ws;QT.ws=QTS.ws=null;if(ws){try{ws.close(1000,'User disconnected')}catch{}}
  qtStatus('Quantower bridge disconnected','bad');window.dispatchEvent(new CustomEvent('quantower:disconnected'));
}
function qtEnsure(){
  if(qtReady())return Promise.resolve();if(QT.connecting)return QT.connecting;
  QT.manualClose=false;QT.error='';
  QT.connecting=new Promise((resolve,reject)=>{
    let ws,settled=false;try{ws=new WebSocket(QT.url)}catch(e){QT.error=e.message||String(e);reject(e);return}
    QT.ws=QTS.ws=ws;
    const finishError=(message)=>{QT.error=message;if(!settled){settled=true;clearTimeout(timer);reject(new Error(message))}};
    const timer=setTimeout(()=>{if(!settled){finishError('Timeout khi kết nối '+QT.url+'. Hãy mở Terminal qua http://127.0.0.1 (không dùng trang HTTPS) và cho phép trình duyệt truy cập mạng nội bộ nếu được hỏi.');try{ws.close()}catch{}}},8000);
    ws.onopen=()=>{if(settled)return;settled=true;clearTimeout(timer);QT.ready=QTS.ready=true;QTS.epoch++;QT.error='';QT.lastMessage=0;QTS.info={source:'Quantower Rithmic L1',symbol:'NQ'};qtStatus('Quantower WebSocket CONNECTED · chờ L1 NQ','ok');window.dispatchEvent(new CustomEvent('quantower:connected'));resolve()};
    ws.onmessage=e=>{try{const msg=JSON.parse(e.data);qtMessage(msg)}catch(err){console.warn('[Quantower] invalid message',err)}};
    ws.onerror=()=>{finishError('Không mở được WebSocket '+QT.url+'. Kiểm tra Local Bridge, quyền Local Network của trình duyệt và xem Terminal có đang chạy trên cùng máy không.')};
    ws.onclose=e=>{
      QT.ready=QTS.ready=false;QT.closeCode=e.code||0;QT.closeReason=e.reason||'';
      if(!QT.manualClose){QT.error='Bridge disconnected'+(e.code?' (code '+e.code+')':'')+(e.reason?': '+e.reason:'');qtStatus('Quantower bridge disconnected','bad');window.dispatchEvent(new CustomEvent('quantower:disconnected'));finishError(QT.error);clearTimeout(QT.retry);QT.retry=setTimeout(()=>qtEnsure().catch(()=>{}),2500)}
    };
  }).finally(()=>{QT.connecting=null;QTS.ep=null});QTS.ep=QT.connecting;return QT.connecting;
}
function qtConnect(){return qtEnsure()}
function qtUseSymbol(name){if(String(name).toUpperCase()!=='NQ')throw new Error('Terminal này chỉ hỗ trợ symbol NQ.');return Promise.resolve()}
function qtFind(name){return String(name).toUpperCase()==='NQ'?QTS.symbols[0]:null}
function qtBars(lo,hi){return Promise.resolve((typeof m1!=='undefined'?m1:[]).filter(b=>{const t=typeof s2u==='function'?s2u(b[0]):b[0];return t>=lo&&t<hi}).map(x=>x.slice()))}
function qtTicks(type,lo,hi){return Promise.resolve(QT.ring.filter(x=>x.time>=lo&&x.time<=hi).map(x=>[x.time,Math.round(x.price*1e5)]))}
function qtFpIdle(){}
function qtFpFlush(){}
function qtFpReset(){if(typeof FPL!=='undefined'){FPL.ready=true;FPL.q=[];FPL.st={bid:0,ask:0,side:0,run:null};FPL.min=0;FPL.map=null;FPL.last=0;FPL.dirty=false;FPL.pend=null}}
function qtBarTime(ts){const sec=Math.floor(ts/1000);return typeof u2s==='function'?u2s(sec):sec}
function qtMessage(m){
  if(m.type==='bridge_status'||m.type==='latest_message'){if(m.type==='latest_message'&&m.payload)qtMessage(m.payload);return}
  if(m.type==='indicator_status'){if(m.status==='started')qtStatus('Quantower Indicator started · NQ','ok');return}
  if(m.type==='bridge_error'){QT.error=m.message||'Bridge error';qtStatus('Quantower: '+QT.error,'bad');return}
  if(!m.symbol||String(m.symbol.name||'').toUpperCase()!=='NQ')return;
  QT.lastMessage=Date.now();QTS.lastMsg=QT.lastMessage;
  if(m.sourceId&&m.sourceId!==QT.sourceId){QT.sourceId=m.sourceId;QT.sequence=0}
  if(Number.isFinite(+m.sequence)){if(QT.sequence&&+m.sequence>QT.sequence+1)console.warn('[Quantower] sequence gap',+m.sequence-QT.sequence-1);QT.sequence=+m.sequence}
  if(m.type==='quote'||m.type==='quote_snapshot')qtQuote(m);
  else if(m.type==='trade')qtTrade(m);
}
function qtQuote(m){const q=m.quote||{},bid=Number(q.bid),ask=Number(q.ask);if(bid>0)QTS.bid=Math.round(bid*1e5);if(ask>0)QTS.ask=Math.round(ask*1e5);QTS.lastSpot=QT.lastQuote=Date.now();QTS.quoteDirty=true;QT.quoteCount++;QTS.dirtyAt=Date.now();try{window.dispatchEvent(new CustomEvent('quantower:quote',{detail:m}))}catch{}}
function qtTrade(m){const t=m.trade||{},price=Number(t.price),size=Number(t.size)||0;if(!(price>0)||!(size>0))return;const ms=qtTime(m.tradeTime||m.receivedAtUtc),sec=Math.floor(ms/1000),minute=Math.floor(sec/60)*60,st=qtBarTime(ms),side=qtSide(t.aggressor);QT.lastTrade=Date.now();QT.tradeCount++;QTS.lastSpot=QT.lastTrade;QTS.dirtyAt=Date.now();
  const last=typeof m1!=='undefined'&&m1.length?m1[m1.length-1]:null;
  if(last&&last[0]===st){last[2]=Math.max(last[2],price);last[3]=Math.min(last[3],price);last[4]=price;last[5]+=size;QTS.liveBar=last.slice()}
  else if(!last||st>last[0]){const b=[st,price,price,price,price,size];if(typeof m1!=='undefined')m1.push(b);QTS.liveBar=b.slice();if(typeof rebuild==='function')rebuild(!last)}
  else { // Out-of-order print: update matching minute without disturbing chart order.
    const b=typeof m1!=='undefined'?m1.find(x=>x[0]===st):null;if(b){b[2]=Math.max(b[2],price);b[3]=Math.min(b[3],price);b[5]+=size}
  }
  if(QTS.liveBar){QTS.barDirty=true;QTS.liveU=sec;}
  if(typeof FPM!=='undefined'&&side){const key=qtBarTime(minute*1000),p=Math.round(price*1e5);let rows=FPM.get(key);if(!rows){rows=[];FPM.set(key,rows)}let row=rows.find(x=>Math.round(x[0]*1e5)===p);if(!row){row=[price,0,0];rows.push(row)}if(side>0)row[1]+=size;else row[2]+=size;rows.sort((a,b)=>a[0]-b[0]);FPV++;FPLV++;if(typeof FPL!=='undefined')FPL.dirty=true;
    let trades=BTE.get(key);if(!trades){trades=[];BTE.set(key,trades)}trades.push([ms,price,side,size]);if(trades.length>20000)trades.splice(0,trades.length-20000);
  }else QT.unknownSide++;
  QT.ring.push({time:ms,price,size,side,aggressor:t.aggressor||'None',tradeId:t.tradeId||null});if(QT.ring.length>QT.maxRing)QT.ring.splice(0,QT.ring.length-QT.maxRing);
  if(typeof SUB==='function'&&SUB()){if(typeof SB!=='undefined'&&SB.ready)sbPush(ms,price);else if(typeof SB!=='undefined'&&SB.q.length<100000)SB.q.push([ms,Math.round(price*1e5)])}
  try{window.dispatchEvent(new CustomEvent('quantower:trade',{detail:m}))}catch{}
}
function qtConnect(){return qtEnsure()}
window.QuantowerFeed={connect:qtConnect,disconnect:qtClose,state:()=>({connected:qtReady(),url:QT.url,symbol:'NQ',trades:QT.tradeCount,quotes:QT.quoteCount,unknownAggressor:QT.unknownSide,lastTrade:QT.lastTrade,lastQuote:QT.lastQuote,error:QT.error,closeCode:QT.closeCode,closeReason:QT.closeReason,lastMessage:QT.lastMessage})};

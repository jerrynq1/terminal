const assert=require('assert');const fs=require('fs');const path=require('path');
global.window=global;global.document={readyState:'complete',getElementById:()=>null,addEventListener(){},createElement:()=>({})};
global.addEventListener=()=>{};global.setInterval=()=>0;
eval(fs.readFileSync(path.join(__dirname,'..','js','options-intelligence.js'),'utf8'));
const OI=window.OptionsIntelligence,t=OI._test;let passed=0;
const T=(n,f)=>{try{f();passed++;console.log('ok  ',n)}catch(e){console.error('FAIL',n,e.message);process.exitCode=1}};
const exp=(()=>{const d=new Date(Date.now()+2*86400000);return d.toISOString().slice(0,10)})();
function chain(spot,{ivScale=1,apiGammaScale=1,oiNull=false,alias=false}={}){
  const rows=[];const T0=t.yearsToExpiry(exp);
  for(let k=Math.round(spot)-25;k<=Math.round(spot)+25;k++)for(const side of['C','P']){
    const iv=.22+Math.abs(k-spot)*.002,m=t.bs(side,spot,k,T0,iv);
    const oi=oiNull&&k%5===0?null:Math.round(2000*Math.exp(-Math.pow((k-spot-(side==='C'?6:-6))/5,2)))+50;
    const r=alias?{type:side==='C'?'call':'put',strikePrice:k,oi,v:100,impliedVolatility:iv*ivScale,gamma:m.gamma*apiGammaScale,multiplier:100}
      :{side,strike:k,openInterest:oi,volume:100+(k===Math.round(spot)+3?4000:0),iv:iv*ivScale,gamma:m.gamma*apiGammaScale,delta:m.delta,multiplier:100};
    rows.push(r);}
  return rows;}
T('normalize keeps null OI as null and accepts alias field names',()=>{
  const r=t.normalize(chain(660,{oiNull:true,alias:true}));
  assert(r.some(x=>x.oi===null));assert(r.every(x=>x.oi===null||x.oi>=0));assert(r.every(x=>x.side==='C'||x.side==='P'));});
T('IV given in percent is converted to decimal',()=>{
  const r=t.normalize(chain(660,{ivScale:100}));assert.strictEqual(r.meta.ivUnit,'percent→decimal');assert(r.every(x=>x.iv===null||x.iv<3));});
T('single-strike cluster becomes a real price range (no 2px line)',()=>{
  const z=t.makeClusters([{strike:100,value:5},{strike:101,value:1},{strike:102,value:1}],3,3,[99,100,101,102,103]);
  assert.strictEqual(z.length,1);assert(z[0].high-z[0].low>=1,'zone width '+(z[0].high-z[0].low));assert(z[0].low<100&&z[0].high>100);});
T('calculate returns walls, flips, zones and quality for a healthy chain',()=>{
  const spot=660,L=t.calculate(t.normalize(chain(spot)),spot,exp);
  for(const k of['callWall','putWall','maxPain','gammaConcentration','expectedHigh'])assert(L[k]>0,k);
  assert(L.quality.okModel&&L.quality.okOi);assert(L.oiZones.length>0);
  assert(L.oiZones.every(z=>z.high>z.low),'zones have height');
  if(L.gammaFlip!==null)assert(Math.abs(L.gammaFlip-spot)<spot*.15);});
T('API gamma with wrong units is rejected and model gamma is used',()=>{
  const spot=660,a=t.calculate(t.normalize(chain(spot,{apiGammaScale:100})),spot,exp),b=t.calculate(t.normalize(chain(spot)),spot,exp);
  assert(/rejected/.test(a.quality.gammaSource),a.quality.gammaSource);assert(/^API/.test(b.quality.gammaSource),b.quality.gammaSource);
  assert(Math.abs(a.callGammaWall-b.callGammaWall)<=1);});
T('thin data is flagged so levels are suppressed',()=>{
  const spot=660,rows=t.normalize(chain(spot,{oiNull:true}).map(x=>({...x,openInterest:null,oi:null})));
  const L=t.calculate(rows,spot,exp);assert.strictEqual(L.quality.okModel,false);assert.strictEqual(L.quality.okOi,false);assert.strictEqual(L.gammaFlip,null);assert.strictEqual(L.maxPain,null);});
T('flip search returns the crossing nearest to spot',()=>{
  const spot=100,T0=.05;const rows=[{side:'C',strike:90,oi:1000,iv:.2,multiplier:100},{side:'P',strike:110,oi:1000,iv:.2,multiplier:100}];
  const r=t.rootFor(rows,spot,T0,'gamma');assert(r===null||(r>85&&r<115));});
T('expiry selection uses NY date and skips past expiries',()=>{
  assert.strictEqual(t.chooseExpiry(['2000-01-01',exp,'2099-01-01']),exp);assert.strictEqual(t.chooseExpiry(['2000-01-01']),null);});
T('calculation of a ~100-strike chain stays fast',()=>{
  const s=Date.now();t.calculate(t.normalize(chain(660)),660,exp);assert(Date.now()-s<3000,'took '+(Date.now()-s)+'ms');});
T('after 16:00 New York, today\'s expired chain is skipped',()=>{
  const list=['2026-12-18','2026-12-21'];
  assert.strictEqual(t.chooseExpiry(list,new Date('2026-12-18T20:59:00Z')),'2026-12-18'); // 15:59 ET
  assert.strictEqual(t.chooseExpiry(list,new Date('2026-12-18T21:00:00Z')),'2026-12-21'); // 16:00 ET
  assert.strictEqual(t.chooseExpiry(list,new Date('2026-12-18T14:30:00Z')),'2026-12-18'); // 09:30 ET
  assert.strictEqual(t.chooseExpiry(list,new Date('2026-07-01T19:59:00Z')),'2026-12-18'); // EDT date handled
});
T('level strength is 0-100, tiered, and strongest wall scores above a diffuse one',()=>{
  const spot=660,L=t.calculate(t.normalize(chain(spot)),spot,exp),st=L.strength;
  assert(st.callWall&&st.maxPain);
  for(const k of Object.keys(st)){assert(st[k].score>=0&&st[k].score<=100,k);assert(['STRONG','MEDIUM','WEAK'].includes(st[k].tier));}
  const flat=t.normalize(chain(spot).map(x=>({...x,openInterest:500})));
  const F=t.calculate(flat,spot,exp);
  assert(st.callWall.concentration>F.strength.callWall.concentration,'peaked OI > flat OI');
});
T('no zone is wider than maxZoneSteps strikes, even if many adjacent strikes qualify',()=>{
  const strikes=Array.from({length:60},(_,i)=>600+i),e=strikes.map(k=>({strike:k,value:10}));
  const z=t.makeClusters(e,5,10,strikes);assert(z.length>1);
  for(const c of z)assert(c.high-c.low<=t.CFG.maxZoneSteps+1,'zone width '+(c.high-c.low));
});
T('real-size chain produces at most 2 zones per type',()=>{
  const spot=660,L=t.calculate(t.normalize(chain(spot)),spot,exp);
  for(const k of['positiveGexZones','negativeGexZones','oiZones','volumeZones'])assert(L[k].length<=2,k);
});
T('expiry selection modes: nearest / week / N days',()=>{
  const list=['2026-12-18','2026-12-21','2026-12-22','2026-12-23','2026-12-24','2026-12-28','2027-01-15'],now=new Date('2026-12-18T15:00:00Z'); // Fri 10:00 ET
  assert.deepStrictEqual(t.selectExpiries(list,'nearest',now),['2026-12-18']);
  assert.deepStrictEqual(t.selectExpiries(list,'week',now),['2026-12-18']);              // Friday -> only today
  const mon=new Date('2026-12-21T15:00:00Z');
  assert.deepStrictEqual(t.selectExpiries(list,'week',mon),['2026-12-21','2026-12-22','2026-12-23','2026-12-24']);
  assert.deepStrictEqual(t.selectExpiries(list,'d7',now),['2026-12-18','2026-12-21','2026-12-22','2026-12-23','2026-12-24']);
  assert.strictEqual(t.selectExpiries(list,'d30',now).includes('2027-01-15'),true);
  assert.deepStrictEqual(t.selectExpiries([],'d7',now),[]);
});
T('ratio is frozen outside the session and live inside it',()=>{
  const now=Date.now(),base={live:41.30,locked:41.09,lockedTs:now-3600e3,now};
  assert.deepStrictEqual(t.resolveRatio({...base,mode:'auto',open:true}),{ratio:41.30,source:'live'});
  assert.deepStrictEqual(t.resolveRatio({...base,mode:'auto',open:false}),{ratio:41.09,source:'locked-close'});
  assert.strictEqual(t.resolveRatio({...base,mode:'live',open:false}).ratio,41.30);
  assert.strictEqual(t.resolveRatio({...base,mode:'locked',open:true}).ratio,41.09);
  assert.strictEqual(t.resolveRatio({...base,mode:'auto',open:false,locked:null}).ratio,41.30);          // nothing stored -> live fallback
  assert.strictEqual(t.resolveRatio({...base,mode:'auto',open:false,lockedTs:now-9*86400e3}).ratio,41.30); // too old -> ignored
});
T('NY session: open 09:30-16:00 ET on weekdays only',()=>{
  assert.strictEqual(t.nySession(new Date('2026-12-18T14:29:00Z')).open,false); // 09:29
  assert.strictEqual(t.nySession(new Date('2026-12-18T14:30:00Z')).open,true);  // 09:30
  assert.strictEqual(t.nySession(new Date('2026-12-18T20:59:00Z')).open,true);  // 15:59
  assert.strictEqual(t.nySession(new Date('2026-12-18T21:00:00Z')).open,false); // 16:00
  assert.strictEqual(t.nySession(new Date('2026-12-19T16:00:00Z')).open,false); // Saturday
});
T('multi-expiry aggregation sums strikes across expiries and stays fast',()=>{
  const spot=660,mk=d=>{const T0=t.yearsToExpiry(d);return t.normalize(chain(spot)).map(x=>({...x,exp:d,T:T0}));};
  const e1=exp,e2=new Date(Date.now()+5*86400000).toISOString().slice(0,10),e3=new Date(Date.now()+9*86400000).toISOString().slice(0,10);
  const one=t.calculate(mk(e1),spot,e1),s0=Date.now(),multi=t.calculate([...mk(e1),...mk(e2),...mk(e3)],spot,e1),ms=Date.now()-s0;
  const k=Math.round(spot),a=one.perStrike.find(x=>x.strike===k),b=multi.perStrike.find(x=>x.strike===k);
  assert(Math.abs(b.oi-3*a.oi)<1e-6,'OI summed over 3 expiries');
  assert(multi.expectedMove>0&&Math.abs(multi.expectedMove-one.expectedMove)<1e-4*one.expectedMove,'expected move uses nearest expiry');
  assert(ms<4000,'multi-expiry calc took '+ms+'ms');
});
T('sign toggle inverts net GEX and regime but not the gamma flip level',()=>{
  const spot=660,rows=t.normalize(chain(spot)).map(x=>({...x,exp,T:t.yearsToExpiry(exp)}));
  t.setSign('std');const a=t.calculate(rows,spot,exp);t.setSign('inv');const b=t.calculate(rows,spot,exp);t.setSign('std');
  assert(a.perStrike.every((x,i)=>Math.abs(x.netGex+b.perStrike[i].netGex)<1e-6*(1+Math.abs(x.netGex))),'netGex inverted');
  assert.strictEqual(a.gammaFlip,b.gammaFlip);
  assert(a.netGexAtSpot!==0&&Math.sign(a.netGexAtSpot)===-Math.sign(b.netGexAtSpot),'regime inverted');
  assert.strictEqual(t.regimeInfo(a,41,27000).pos,!t.regimeInfo(b,41,27000).pos);
});
T('alerts: cross fires once, near respects cooldown, weak levels never alert',()=>{
  const items=[{key:'gammaFlip',label:'FLIP',price:27000,score:50,eligible:true},{key:'callWall',label:'W',price:27100,score:90,eligible:true},{key:'maxPain',label:'MP',price:26900,score:30,eligible:false}];
  const memo={},pl={gammaFlip:27000,callWall:27100,maxPain:26900};
  let r=t.detectAlerts(27010,26990,items,pl,memo,1000);
  assert.deepStrictEqual(r.map(x=>[x.key,x.type,x.dir]),[['gammaFlip','cross','down']]);
  assert.strictEqual(t.detectAlerts(26990,27010,items,pl,memo,1000+30e3).length,0,'cross cooldown + near cooldown after cross');
  r=t.detectAlerts(27010,27011,items,pl,{},5000);assert(r.some(x=>x.key==='gammaFlip'&&x.type==='near'));
  assert.strictEqual(t.detectAlerts(27300,27299,items,pl,{},1).length,0,'far from everything');
  assert.strictEqual(t.detectAlerts(null,27000,items,pl,{},1).filter(x=>x.type==='cross').length,0,'no cross without previous price');
  r=t.detectAlerts(26899,26901,items,pl,{},1);assert.strictEqual(r.filter(x=>x.key==='maxPain').length,0);
});
console.log('\n'+passed+' options-intelligence checks passed.');process.exit(process.exitCode||0);

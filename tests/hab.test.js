const assert=require('assert');
const fs=require('fs');
const path=require('path');
const vm=require('vm');
const src=fs.readFileSync(path.join(__dirname,'..','js','orderflow-absorption.js'),'utf8');
const pure=src.split('/* ===== vẽ ===== */')[0];
const env={Math,Number,Array,Map,Set,Float64Array,Object,fpQ:(p,s)=>Math.floor(p/s+1e-9)};
vm.createContext(env);vm.runInContext(pure,env);
const run=code=>vm.runInContext(code,env);
const stats=a=>({n:a.length,sum:a.reduce((x,v)=>x+v,0),sq:a.reduce((x,v)=>x+v*v,0),sl:a.reduce((x,v)=>x+Math.log(v),0),sql:a.reduce((x,v)=>x+Math.log(v)**2,0)});
let passed=0;const T=(name,fn)=>{try{fn();passed++;console.log('ok  ',name)}catch(e){console.error('FAIL',name,e.message);process.exitCode=1}};
T('haBar aggregates bid/ask prints into integer price rows',()=>{
  env.mins=[[[1.1,3,2],[1.2,4,1]],[[1.1,2,5]]];const r=run('haBar(mins,0.1)');
  assert.deepStrictEqual(Array.from(r.B,x=>Array.from(x)),[[11,5],[12,4]]);assert.deepStrictEqual(Array.from(r.S,x=>Array.from(x)),[[11,7],[12,1]]);assert.strictEqual(r.n,4);assert.strictEqual(r.sum,17);
});
T('haThrs computes normal/log rolling thresholds without look-ahead',()=>{
  const b=stats([5,15,10,30]);env.bars=[b,b,null];
  const normal=run('haThrs(bars,2,1,2,"sd",true)');assert.strictEqual(normal.length,3);assert.strictEqual(normal[0],null);assert.ok(normal[2]&&normal[2].n===8&&normal[2].thr>0);
  const log=run('haThrs(bars,2,1,2,"log",true)');assert.ok(log[2]&&log[2].log&&Number.isFinite(log[2].thr));
});
T('haClusters merges adjacent qualifying rows and ranks by total cluster volume',()=>{
  env.rows=[[1,10],[2,12],[4,15],[8,50]];const out=run('haClusters(rows,10,1,3)');
  assert.deepStrictEqual(Array.from(out,x=>({q:x.q,v:x.v,lo:x.lo,hi:x.hi})),[{q:8,v:50,lo:8,hi:8},{q:4,v:37,lo:1,hi:4}]);
});
T('haJudge distinguishes run-through, later failure, pending and confirmed absorption',()=>{
  env.barsJudge=[{high:109,low:100,close:106},{high:111,low:101,close:108},{high:110,low:100,close:107},{high:109,low:99,close:102}];
  assert.strictEqual(run('haJudge(barsJudge,0,1,100,110,1,{rej:"ext",ext:0,conf:1,wick:true,len:2},3).st'),'fail');
  assert.strictEqual(run('haJudge(barsJudge,1,1,100,110,1,{rej:"ext",ext:0,conf:1,wick:true,len:2},3).st'),'run');
  assert.strictEqual(run('haJudge(barsJudge,2,-1,100,110,1,{rej:"none",ext:0,conf:2,wick:false,len:2},2).st'),'pend');
  assert.strictEqual(run('haJudge(barsJudge,2,-1,100,110,1,{rej:"none",ext:0,conf:1,wick:false,len:2},3).st'),'ok');
});
T('haHvn detects resistance/support role, alignment and POC overlap',()=>{
  env.zones=[{zb:100,zt:110,pp:105,t1:10,te:20}];const r=run('haHvn(zones,15,104,107,102,1,0)');
  assert.deepStrictEqual({role:r.role,aligned:r.aligned,poc:r.poc},{role:'R',aligned:true,poc:true});
  const s=run('haHvn(zones,15,104,107,108,-1,0)');assert.deepStrictEqual({role:s.role,aligned:s.aligned,poc:s.poc},{role:'S',aligned:true,poc:true});assert.strictEqual(run('haHvn(zones,21,104,107,102,1,0)'),null);
});
console.log('\n'+passed+' Heavy Absorption checks passed.');

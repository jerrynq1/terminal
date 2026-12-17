const assert=require('assert');
const fs=require('fs');
const path=require('path');
const vm=require('vm');
const root=path.join(__dirname,'..'),js=path.join(root,'js');
const src=fs.readFileSync(path.join(js,'vsa.js'),'utf8');
const pure=src.split('/* ---- Full text tooltip')[0];
const env={Math,Number,Array,Object,JSON,localStorage:{getItem:()=>null,setItem:()=>{}}};vm.createContext(env);vm.runInContext(pure,env);const run=code=>vm.runInContext(code,env);
let passed=0;const T=(name,fn)=>{try{fn();passed++;console.log('ok  ',name)}catch(e){console.error('FAIL',name,e.message);process.exitCode=1}};
T('VSA module is loaded and its indicator definition is registered',()=>{
  const html=fs.readFileSync(path.join(root,'index.html'),'utf8');const defs=fs.readFileSync(path.join(js,'indicators-defs.js'),'utf8');
  assert(/<script src="js\/vsa\.js"><\/script>/.test(html));assert(/vsa:\{n:"VSA Wyckoff Volume"/.test(defs));assert.strictEqual(run('VSA.options.maLen'),20);
});
T('Wilder volume moving average uses recursive smoothing',()=>assert.deepStrictEqual(Array.from(env.vsaWilderMA([10,20,30],2)),[10,15,22.5]));
T('volume tiers distinguish ultra, very high, normal and very low',()=>{
  const o=run('VSA.options');assert.strictEqual(env.vsaTier(25,10,o),'ultra');assert.strictEqual(env.vsaTier(19,10,o),'veryHigh');assert.strictEqual(env.vsaTier(9,10,o),'normal');assert.strictEqual(env.vsaTier(3,10,o),'veryLow');
});
T('VSA detects buying/selling climax and no-demand/no-supply',()=>{
  const d=env.vsaDetect;assert.strictEqual(d({open:0,high:22,low:0,close:21},null,'ultra',null,10).id,'BUYING_CLIMAX');
  assert.strictEqual(d({open:20,high:21,low:-1,close:0},null,'ultra',null,10).id,'SELLING_CLIMAX');
  assert.strictEqual(d({open:5,high:6,low:0,close:5.8},null,'low',null,10).id,'NO_DEMAND');
  assert.strictEqual(d({open:5,high:6,low:0,close:0.2},null,'low',null,10).id,'NO_SUPPLY');
});

T('Wyckoff/VSA canvas labels require the user to opt in through Indicator Library',()=>{
  const engine=fs.readFileSync(path.join(js,'indicators-engine.js'),'utf8');
  assert(/VSA_EXPLICIT_OPTIN_KEY/.test(engine));
  assert(/a\.key==="vsa"&&a\.on\)\{a\.on=false;changed=true\}/.test(engine));
  assert(/qtIsIndicatorEnabledForChart=\(chartKey="main",indicatorKey="vsa"\)=>withIndicatorPanel\(chartKey,\(\)=>ACT\.some\(a=>a\.key===indicatorKey&&isOn\(a\)\)\)/.test(engine));
  assert(/!window\.qtIsIndicatorEnabledForChart\?\.\(chartKey, "vsa"\)/.test(src));
});

T('legacy VSA is migrated to OFF on all charts but remains explicitly re-enableable',()=>{
  const engine=fs.readFileSync(path.join(js,'indicators-engine.js'),'utf8');
  const start=engine.indexOf('const VSA_EXPLICIT_OPTIN_KEY=');
  const end=engine.indexOf('let ACT=readIndicatorsForPanel("main")',start);
  assert(start>=0&&end>start,'VSA opt-in migration snippet exists before active indicators load');
  const values=new Map([
    ['tp_ind',JSON.stringify([{key:'vsa',on:true},{key:'ema',on:true}])],
    ['tp_ind_panel-0',JSON.stringify([{key:'vsa',on:true}])]
  ]);
  const storage={get length(){return values.size},getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,String(v)),key:i=>[...values.keys()][i]??null};
  const env={localStorage:storage,JSON,ld:(k,d)=>storage.getItem(k)??d,sv:(k,v)=>storage.setItem(k,v)};
  vm.createContext(env);vm.runInContext(engine.slice(start,end),env);
  assert.equal(JSON.parse(values.get('tp_ind')).find(x=>x.key==='vsa').on,false);
  assert.equal(JSON.parse(values.get('tp_ind')).find(x=>x.key==='ema').on,true);
  assert.equal(JSON.parse(values.get('tp_ind_panel-0')).find(x=>x.key==='vsa').on,false);
  assert.equal(values.get('qt_vsa_explicit_optin_v2'),'1');
});
console.log('\n'+passed+' VSA checks passed.');

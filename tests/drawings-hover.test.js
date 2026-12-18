// Regression: curAt()/rdrag() were called by drawings-interact.js but never defined (ReferenceError on every pointer move).
const assert=require('assert'),fs=require('fs'),path=require('path');
const src=fs.readFileSync(path.join(__dirname,'..','js','drawings-interact.js'),'utf8');
const grab=n=>{const m=src.match(new RegExp('function '+n+'\\([^)]*\\)\\{[\\s\\S]*?\\n\\}\\n'));assert(m,n+' must be defined');return m[0];};
const make=env=>new Function('env',`const {plot,sel,hnd,tl,pickIdx,D,s2l}=env;${grab('curAt')}${grab('rdrag')}return{curAt,rdrag};`)(env);
let n=0;const T=(name,f)=>{f();n++;console.log('ok  ',name)};
T('curAt and rdrag are defined in drawings-interact.js',()=>{assert(/function curAt\(/.test(src));assert(/function rdrag\(/.test(src));});
const base={plot:()=>[800,500],tl:1,D:[{lk:false},{lk:true}],s2l:t=>t,pickIdx:(x,y)=>x===50?0:x===60?1:-1};
T('curAt: handles, body, locked, outside plot',()=>{
  const line={k:'trend',lk:false},rect={k:'rect',lk:false},lockedSel={k:'trend',lk:true};
  let o=make({...base,sel:line,hnd:()=>[[100,100,0],[200,200,1]]});
  assert.strictEqual(o.curAt(102,101),'grab');assert.strictEqual(o.curAt(50,10),'move');assert.strictEqual(o.curAt(60,10),'pointer');assert.strictEqual(o.curAt(300,300),null);assert.strictEqual(o.curAt(900,10),null);
  o=make({...base,sel:rect,hnd:()=>[[100,100,0],[200,100,4],[100,150,6]]});
  assert.strictEqual(o.curAt(200,100),'ns-resize');assert.strictEqual(o.curAt(100,150),'ew-resize');
  o=make({...base,sel:lockedSel,hnd:()=>[[100,100,0]]});assert.strictEqual(o.curAt(100,100),null,'locked selection exposes no handles');
});
T('rdrag: corner and edge handles change the right coordinates only',()=>{
  const {rdrag}=make({...base,sel:null,hnd:()=>[]}),mk=()=>({pts:[{t:10,p:100},{t:20,p:50}]});
  let s=mk();rdrag(s,{i:4},{t:99,p:120});assert.deepStrictEqual(s.pts,[{t:10,p:120},{t:20,p:50}]);
  s=mk();rdrag(s,{i:5},{t:99,p:40});assert.deepStrictEqual(s.pts,[{t:10,p:100},{t:20,p:40}]);
  s=mk();rdrag(s,{i:6},{t:5,p:999});assert.deepStrictEqual(s.pts,[{t:5,p:100},{t:20,p:50}]);
  s=mk();rdrag(s,{i:7},{t:30,p:999});assert.deepStrictEqual(s.pts,[{t:10,p:100},{t:30,p:50}]);
  s=mk();rdrag(s,{i:2},{t:25,p:110});assert.deepStrictEqual(s.pts,[{t:10,p:110},{t:25,p:50}]);
  s=mk();rdrag(s,{i:3},{t:8,p:45});assert.deepStrictEqual(s.pts,[{t:8,p:100},{t:20,p:45}]);
  s={pts:[{t:20,p:50},{t:10,p:100}]};rdrag(s,{i:4},{t:0,p:130});assert.strictEqual(s.pts[1].p,130,'works when points are in reverse order');
});
console.log('\n'+n+' drawing hover checks passed.');

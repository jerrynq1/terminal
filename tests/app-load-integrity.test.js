const assert=require('assert');
const fs=require('fs');
const path=require('path');
const root=path.join(__dirname,'..');
const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
let passed=0;
const T=(name,fn)=>{try{fn();passed++;console.log('ok  ',name)}catch(e){console.error('FAIL',name,e.message);process.exitCode=1}};

T('all local scripts and stylesheets in index.html resolve',()=>{
  const scripts=[...html.matchAll(/<script[^>]+src=["']([^"']+)["']/g)].map(m=>m[1]).map(x=>x.replace(/\?.*$/,'')).filter(x=>!/^https?:\/\//.test(x));
  const styles=[...html.matchAll(/<link[^>]+href=["']([^"']+\.css)(?:\?[^"']*)?["']/g)].map(m=>m[1]).filter(x=>!/^https?:\/\//.test(x));
  assert(scripts.length>0&&styles.length>0);
  for(const ref of [...scripts,...styles])assert(fs.existsSync(path.join(root,ref)),'missing asset: '+ref);
});
T('every drawing hook called by the canvas renderer has a loaded implementation',()=>{
  const refs=[...html.matchAll(/<script[^>]+src=["']([^"']+\.js)(?:\?[^"']*)?["']/g)].map(m=>m[1]).filter(x=>x.startsWith('js/'));
  const loaded=refs.map(ref=>fs.readFileSync(path.join(root,ref),'utf8')).join('\n');
  const drawing=fs.readFileSync(path.join(root,'js','drawings-interact.js'),'utf8');
  const calls=[...new Set([...drawing.matchAll(/\b(draw[A-Z][A-Za-z0-9_]*)\s*\(/g)].map(m=>m[1]))];
  for(const name of calls){const re=new RegExp('(?:function\\s+'+name+'\\s*\\(|window\\.'+name+'\\s*=)');assert(re.test(loaded),'drawing hook missing: '+name)}
});
T('chart-first toolbar keeps required controls and excludes removed extras',()=>{
  assert(/data-go="ind"/.test(html));assert(/data-go="conn"/.test(html));assert(/data-go="cs"/.test(html));assert(/qtLayoutBtn/.test(html));
  assert(!/Bảng biến thiên|Cross-Asset Map|Paper Trading/.test(html));
});
console.log('\n'+passed+' app-load integrity checks passed.');

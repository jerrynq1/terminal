/* ----- thông số: dựng ô nhập, đọc giá trị, chuẩn hóa dữ liệu cũ ----- */
const opts=o=>(o||[]).map(x=>Array.isArray(x)?x:[x,x]);
const pdef=d=>Object.fromEntries(d.p.map(x=>[x[0],x[2]]));
const pshow=(sp,p)=>!(sp[4]&&sp[4].on)||sp[4].on(p);
function pin(sp,val,pre,st){
  const k=sp[0],ty=sp[3]||"n",o=sp[4]||{},id=pre+k;
  if(ty==="b")return`<input type="checkbox" id="${id}" data-p="${k}"${val?" checked":""}>`;
  if(ty==="t")return`<input type="text" id="${id}" data-p="${k}" value="${String(val==null?"":val).replace(/&/g,"&amp;").replace(/"/g,"&quot;").replace(/</g,"&lt;")}" autocomplete="off" spellcheck="false"${st?` style="${st}"`:""}>`;
  if(ty==="ta")return`<textarea id="${id}" data-p="${k}" rows="${o.rows||5}" autocomplete="off" spellcheck="false" style="font-family:ui-monospace,Menlo,Consolas,monospace;font-size:13px">${String(val==null?"":val).replace(/&/g,"&amp;").replace(/</g,"&lt;")}</textarea>`;
  if(ty==="s")return`<select id="${id}" data-p="${k}"${st?` style="${st}"`:""}>${opts(o.o).map(([v,t])=>`<option value="${v}"${v===val?" selected":""}>${t}</option>`).join("")}</select>`;
  return`<input type="number" step="${o.step||(ty==="i"?1:"any")}"${o.min!==undefined?` min="${o.min}"`:""}${o.max!==undefined?` max="${o.max}"`:""} id="${id}" data-p="${k}" value="${val}"${st?` style="${st}"`:""}>`}
function setP(a,d,k,t){
  const sp=d.p.find(x=>x[0]===k);if(!sp)return;const ty=sp[3]||"n",o=sp[4]||{};let v;
  if(ty==="b")v=!!t.checked;
  else if(ty==="s")v=t.value;
  else if(ty==="t"||ty==="ta")v=String(t.value);
  else{v=parseFloat(t.value);const mn=o.min!==undefined?o.min:1e-9;if(!isFinite(v)||v<mn)v=sp[2];if(o.max!==undefined&&v>o.max)v=o.max;if(ty==="i")v=Math.round(v);t.value=v}
  a.p[k]=v}
/* NHỚ cài đặt theo từng loại indicator: thông số, màu, độ dày. Thêm lại indicator (sau khi xóa hoặc tải lại trang) sẽ dùng lại bộ cài đặt đã chỉnh gần nhất. Nút "Mặc định" trong hộp thoại vẫn đưa về mặc định gốc. */
const TPK="tp_ind_tpl";let TPL={};try{TPL=JSON.parse(ld(TPK,"{}"))||{}}catch{TPL={}}
function remTpl(a){if(!a||!IND[a.key])return;TPL[a.key]={ver:a.ver||0,p:{...a.p},c:[...a.c],w:a.w};sv(TPK,JSON.stringify(TPL))}
const mkA=key=>{const d=IND[key],a={id:Date.now().toString(36)+Math.random().toString(36).slice(2,5),key,ver:d.ver||0,p:pdef(d),c:[...d.c],on:true},t=TPL[key];
  if(t&&(t.ver||0)===(d.ver||0)){Object.entries(t.p||{}).forEach(([k,v])=>{if(k in a.p&&typeof v===typeof a.p[k])a.p[k]=v});a.c=d.c.map((x,j)=>(t.c&&t.c[j])||x);if(t.w)a.w=t.w}
  return a};
function normA(a){                                   // chuẩn hóa chỉ báo đã lưu: thêm thông số mới, giữ giá trị cũ; bản làm lại (ver mới) thì dùng bộ màu mặc định mới
  const d=IND[a.key],dp=pdef(d),old=a.p||{};
  a.p=Object.assign(dp,Object.fromEntries(Object.entries(old).filter(([k,v])=>k in dp&&typeof v===typeof dp[k])));
  if((d.ver||0)!==(a.ver||0)){a.c=[...d.c];a.ver=d.ver||0;delete a.w}
  else a.c=d.c.map((x,j)=>(a.c&&a.c[j])||x);
  return a}
let ACTIVE_IND_PANEL="main";
const readIndicatorsForPanel=key=>{try{return (JSON.parse(ld(key==="main"?"tp_ind":`tp_ind_${key}`,"[]"))||[]).filter(a=>a&&IND[a.key]).map(normA)}catch{return[]}};
// One-time migration: older builds could paint Wyckoff/VSA labels from a legacy
// canvas toggle even when the user had not intentionally enabled the indicator.
// Turn off only previously saved VSA instances; the library entry remains available
// and the user can explicitly enable it again on whichever chart they choose.
const VSA_EXPLICIT_OPTIN_KEY="qt_vsa_explicit_optin_v2";
(function migrateLegacyVSAOptIn(){
  if(ld(VSA_EXPLICIT_OPTIN_KEY,"0")==="1")return;
  const keys=["tp_ind"];
  try{for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(k&&/^tp_ind_panel-\d+$/.test(k))keys.push(k)}}catch{}
  keys.forEach(k=>{try{const list=JSON.parse(ld(k,"[]"))||[];let changed=false;if(Array.isArray(list))list.forEach(a=>{if(a&&a.key==="vsa"&&a.on){a.on=false;changed=true}});if(changed)sv(k,JSON.stringify(list))}catch{}});
  sv(VSA_EXPLICIT_OPTIN_KEY,"1");
})();
let ACT=readIndicatorsForPanel("main");
const saveInd=()=>sv(ACTIVE_IND_PANEL==="main"?"tp_ind":`tp_ind_${ACTIVE_IND_PANEL}`,JSON.stringify(ACT));
const isOn=a=>a.on&&(!a.vis||a.vis.includes(C.tf));
let SER={},LV={},SM={};
const conv=(t,s)=>{
  const a=s.d,o=[];
  if(s.sp){a.forEach(x=>o.push({time:x.t,value:x.v,color:x.c}));return o}
  a.forEach((v,i)=>{
    if(v==null||(typeof v==="number"&&!isFinite(v))){o.push({time:t[i]});return}
    if(s.k==="f"){if(v.top==null||v.bottom==null||!isFinite(v.top)||!isFinite(v.bottom))o.push({time:t[i]});else o.push({time:t[i],top:v.top,bottom:v.bottom,color:v.col,n:i})}
    else if(s.k==="c")o.push({time:t[i],open:v.o,high:v.h,low:v.l,close:v.v,color:v.col,borderColor:v.col,wickColor:v.col});
    else o.push(typeof v==="object"?{time:t[i],value:v.v,color:v.c}:{time:t[i],value:v})});
  return o};
function calcAll(){
  const A={t:agg.map(x=>x.time),s:agg.map(x=>x.st),o:agg.map(x=>x.open),h:agg.map(x=>x.high),l:agg.map(x=>x.low),c:agg.map(x=>x.close),v:agg.map(x=>x.v)},E=eff();
  return ACT.map(a=>{
    if(!isOn(a)||IND[a.key].t==="of"||IND[a.key].t==="mm")return null;
    const off=a.p.offset?Math.round(a.p.offset):0;
    return IND[a.key].f(A,a.p,E,a).map((s,j)=>{
      if(off&&!s.sp)s={...s,d:shiftA(s.d,off)};
      const ci=s.ci!==undefined?s.ci:(s.k==="l"&&!s.sp?j:null),lg=s.lg!==undefined?s.lg:(s.k!=="f"&&!s.sp);
      return{...s,ci,lg,raw:s.d,data:conv(A.t,s)}})});
}
/* Vùng tô giữa 2 đường (fill() của Pine) và gradient: vẽ bằng custom series của lightweight-charts */
class FillR{
  constructor(){this.d=null;this.o=null}
  update(d,o){this.d=d;this.o=o}
  draw(target,pc){
    target.useBitmapCoordinateSpace(({context:ctx,horizontalPixelRatio:hr,verticalPixelRatio:vr})=>{try{          // lỗi khi vẽ vùng tô không được làm hỏng cả chart
      const d=this.d,o=this.o;if(!d||!d.visibleRange||!d.bars.length)return;
      const B=d.bars,f=Math.max(0,d.visibleRange.from-1),t=Math.min(B.length-1,d.visibleRange.to+1);
      let run=[],rcol=null,pn=-9;
      const paint=()=>{
        if(run.length>1){
          ctx.beginPath();run.forEach((r,i)=>i?ctx.lineTo(r[0],r[1]):ctx.moveTo(r[0],r[1]));
          for(let i=run.length-1;i>=0;i--)ctx.lineTo(run[i][0],run[i][2]);
          ctx.closePath();
          if(o.gy1!=null&&o.gy2!=null&&o.gc1&&o.gc2){
            const y1=pc(o.gy1),y2=pc(o.gy2);
            if(y1!=null&&y2!=null&&y1!==y2){const g=ctx.createLinearGradient(0,y1*vr,0,y2*vr);g.addColorStop(0,o.gc1);g.addColorStop(1,o.gc2);ctx.fillStyle=g}else ctx.fillStyle=o.gc1;
          }else ctx.fillStyle=rcol||o.color;
          ctx.fill()}
        run=[];rcol=null};
      for(let i=f;i<=t;i++){
        const b=B[i],q=b.originalData;
        if(q.top==null||q.bottom==null){paint();continue}
        const y1=pc(q.top),y2=pc(q.bottom);if(y1==null||y2==null){paint();continue}
        if(run.length&&(q.n!==pn+1||(q.color||null)!==rcol))paint();     // đứt quãng hoặc đổi màu thì tô đoạn mới
        if(!run.length)rcol=q.color||null;
        run.push([b.x*hr,y1*vr,y2*vr]);pn=q.n}
      paint()}catch(e){}})}
}
class FillView{
  constructor(){this._r=new FillR()}
  renderer(){return this._r}
  update(d,o){this._r.update(d,o)}
  priceValueBuilder(p){return[p.top,p.bottom]}
  isWhitespace(p){return p.top===undefined}
  defaultOptions(){return{color:"rgba(139,124,255,.1)",gy1:null,gy2:null,gc1:"",gc2:""}}
}
/* ===== Pane riêng cho chỉ báo dao động (RSI, MACD, Stochastic, ATR, CCI) giống TradingView =====
   Mỗi chỉ báo dao động là 1 chart nhỏ xếp dưới chart giá; cuộn/zoom và crosshair được đồng bộ giữa các chart. */
const val=x=>x==null?null:typeof x==="object"?x.v:x;
const lastV=raw=>{for(let i=raw.length-1;i>=0;i--){const v=val(raw[i]);if(v!=null&&isFinite(v))return v}return null};
const idxOf=t=>{let lo=0,hi=agg.length-1;while(lo<=hi){const m=(lo+hi)>>1,x=agg[m].time;if(x===t)return m;if(x<t)lo=m+1;else hi=m-1}return -1};
let RAW={},HOV=null,RSYNC=false;
const paneOf=c=>Object.values(PN).find(x=>x.ch===c);
function xsync(src,p){                          // đưa crosshair từ chart đang rê chuột sang các chart còn lại
  allCh().forEach(c=>{if(c===src||typeof c.setCrosshairPosition!=="function")return;
    try{
      const t=p&&p.time;
      if(t==null){c.clearCrosshairPosition();return}
      const i=idxOf(t),pn=paneOf(c),s=pn?pn.series&&pn.series[0]:cs,pr=i<0?null:pn?(pn.raw&&pn.raw[0]?val(pn.raw[0][i]):null):agg[i].close;
      if(pr!=null&&s)c.setCrosshairPosition(pr,t,s);else c.clearCrosshairPosition();
    }catch{}});
}
function horzOnly(ch){                          // đường ngang + nhãn giá chỉ hiện ở chart đang rê chuột; các chart còn lại chỉ có đường dọc
  allCh().forEach(c=>{try{c.applyOptions({crosshair:{horzLine:{visible:c===ch,labelVisible:c===ch}}})}catch{}});
}
function bindChart(ch,box,chartKey="main"){
  const inChart=fn=>withIndicatorPanel(chartKey,fn);
  ch.subscribeCrosshairMove(p=>inChart(()=>{if(HOV&&HOV!==ch)return;legendCurrent(p);xsync(ch,p)}));   // sự kiện luôn dùng state của chart đã tạo pane
  ch.timeScale().subscribeVisibleLogicalRangeChange(r=>inChart(()=>{if(!r||RSYNC)return;RSYNC=true;try{allCh().forEach(x=>{if(x!==ch)x.timeScale().setVisibleLogicalRange(r)})}catch{}RSYNC=false}));
  box.addEventListener("pointerenter",()=>inChart(()=>{HOV=ch;horzOnly(ch)}));
  box.addEventListener("pointerleave",()=>inChart(()=>{if(HOV===ch)HOV=null;allCh().forEach(c=>{try{c.clearCrosshairPosition()}catch{}});legendCurrent()}));
}
function mkPane(a){
  const el=document.createElement("div");el.className="pn";el.dataset.pid=a.id;el.style.setProperty("--ph",(a.ph||130)+"px");
  el.innerHTML='<div class="rs" title="Kéo để đổi chiều cao" role="separator" aria-orientation="horizontal"></div><div class="pc"></div><div class="pl"></div>';
  const root=(typeof PNROOT!=="undefined"&&PNROOT?PNROOT:$("panes"));root.append(el);bindPaneRoot(root,ACTIVE_IND_PANEL);
  const c=COL(),g=eff().grid?c.gr:"rgba(0,0,0,0)",box=el.querySelector(".pc");
  const ch=LightweightCharts.createChart(box,{layout:{background:{color:"transparent"},textColor:c.tx,fontFamily:"Space Grotesk"},
    rightPriceScale:{borderColor:c.bd,scaleMargins:{top:.14,bottom:.14}},
    timeScale:{timeVisible:true,secondsVisible:SUB(),borderColor:c.bd,tickMarkFormatter:t=>tickFmt(t)},
    localization:{timeFormatter:t=>crossFmt(t)},grid:{vertLines:{color:g},horzLines:{color:g}},crosshair:{mode:0},autoSize:true});
  PN[a.id]={el,ch,lg:el.querySelector(".pl"),series:[],raw:[]};
  bindChart(ch,box,ACTIVE_IND_PANEL);
}
function syncPanes(list){
  const want=new Set(list.map(a=>a.id));
  Object.keys(PN).forEach(id=>{if(!want.has(id)){const p=PN[id];try{p.ch.remove()}catch{}p.el.remove();delete PN[id]}});
  const root=(typeof PNROOT!=="undefined"&&PNROOT)?PNROOT:$("panes");
  list.forEach(a=>{if(!PN[a.id])mkPane(a);root.append(PN[a.id].el)});   // append lại để pane xếp đúng thứ tự thêm vào
  const chs=allCh();                                                       // trục thời gian chỉ hiện ở chart dưới cùng
  chs.forEach((c,i)=>c.applyOptions({timeScale:{visible:i===chs.length-1}}));
  horzOnly(HOV);
}
function alignPanes(){                                                     // cho mọi thang giá bên phải rộng bằng nhau để nến và chỉ báo thẳng cột
  try{const cs_=allCh();if(cs_.length<2)return;let w=0;
    cs_.forEach(c=>{w=Math.max(w,c.priceScale("right").width())});
    cs_.forEach(c=>c.priceScale("right").applyOptions({minimumWidth:w}));
    const r=chart.timeScale().getVisibleLogicalRange();
    if(r){RSYNC=true;try{cs_.forEach(c=>{if(c!==chart)c.timeScale().setVisibleLogicalRange(r)})}catch{}RSYNC=false}
  }catch{}
}
bindChart(chart,$("chart"));
const paneResizeHandler=chartKey=>e=>withIndicatorPanel(chartKey,()=>{       // kéo thanh phân cách chỉ lưu chiều cao pane của chart tương ứng
  const hd=e.target.closest(".rs");if(!hd)return;
  const el=hd.parentElement,a=ACT.find(x=>x.id===el.dataset.pid);if(!a)return;
  e.preventDefault();const y0=e.clientY,h0=el.offsetHeight;hd.classList.add("on");try{hd.setPointerCapture(e.pointerId)}catch{}
  const mv=ev=>{const nh=Math.round(Math.max(70,Math.min(h0+(y0-ev.clientY),$("cw").clientHeight-180)));el.style.setProperty("--ph",nh+"px");a.ph=nh};
  const up=()=>{hd.classList.remove("on");hd.removeEventListener("pointermove",mv);hd.removeEventListener("pointerup",up);hd.removeEventListener("pointercancel",up);saveInd()};
  hd.addEventListener("pointermove",mv);hd.addEventListener("pointerup",up);hd.addEventListener("pointercancel",up);
});
const paneRootsBound=new WeakSet();
function bindPaneRoot(root,key="main"){if(root&&!paneRootsBound.has(root)){root.addEventListener("pointerdown",paneResizeHandler(key));paneRootsBound.add(root)}}
bindPaneRoot($("panes"),"main");
function pfOf(def,rs){                              // định dạng số trên trục của pane: tự chọn số lẻ cho chỉ báo tính theo đơn vị giá (ATR, MACD)
  if(def.pf==="vol")return{type:"volume"};
  if(def.pf!=="auto")return null;
  let s=0,c=0;
  rs.forEach(x=>{if(x.k==="f"||x.sp)return;const r=x.raw;for(let i=r.length-1,m=0;i>=0&&m<300;i--){const v=val(r[i]);if(v!=null&&isFinite(v)){s+=Math.abs(v);c++;m++}}});
  const m=c?s/c:1,pr=m>=1?2:m>=.1?3:m>=.01?4:m>=.001?5:6;
  return{type:"price",precision:pr,minMove:Math.pow(10,-pr)}}
function mkSer(ch,a,s,pf,E){
  const base={priceLineVisible:false,lastValueVisible:false};
  if(s.k==="f"){
    const o={...base,color:s.ci!=null&&!s.g?hexA(cres(a,s.ci,E),s.al==null?.1:s.al):"rgba(0,0,0,0)"};
    if(s.g){const c=cres(a,s.ci,E);o.gy1=s.g.y1;o.gy2=s.g.y2;o.gc1=hexA(c,s.g.a1);o.gc2=hexA(c,s.g.a2)}
    return ch.addCustomSeries(new FillView(),o)}
  if(pf)base.priceFormat=pf;
  if(s.k==="h")return ch.addHistogramSeries(base);
  if(s.k==="c")return ch.addCandlestickSeries({...base,borderVisible:true,wickVisible:true});
  if(s.ps)base.priceScaleId=s.ps;                    // thang giá riêng (overlay, ẩn): đường không kéo giãn thang giá của nến
  const ln=ch.addLineSeries({...base,color:s.ci!=null?cres(a,s.ci,E):"#ffffff",lineWidth:s.lw||a.w||2,lineStyle:s.ls||0,crosshairMarkerVisible:false});
  if(s.ps){try{ch.priceScale(s.ps).applyOptions({visible:false,scaleMargins:s.pm||{top:.7,bottom:.03}})}catch{}}
  return ln}
function applyColor(a,j){                           // đổi 1 ô màu: cập nhật thẳng vào series, không dựng lại
  const ss=SER[a.id],ms=SM[a.id];if(!ss||!ms)return;const c=cres(a,j);
  ms.forEach((m,x)=>{if(m.ci!==j||!ss[x])return;
    try{if(m.k==="l")ss[x].applyOptions({color:c});
      else if(m.k==="f"&&m.g)ss[x].applyOptions({gc1:hexA(c,m.g.a1),gc2:hexA(c,m.g.a2)});
      else if(m.k==="f"&&!m.pc)ss[x].applyOptions({color:hexA(c,m.al==null?.1:m.al)})}catch{}})}
let riq=0;const rIndSoon=()=>{if(!riq)riq=requestAnimationFrame(()=>{riq=0;renderInd()})};
function renderIndCurrent(){
  // Special orderflow indicators manage their own canvas layers and data sessions.
  if(ACTIVE_IND_PANEL==="main")try{window.crossAssetMapIndicatorSync?.()}catch(e){console.warn("cross asset indicator sync",e)}
  Object.entries(SER).forEach(([id,ss])=>{const pn=PN[id],ch=pn?pn.ch:chart;ss.forEach(s=>{if(s){try{ch.removeSeries(s)}catch{}}})});
  SER={};LV={};RAW={};SM={};
  chart.priceScale("right").applyOptions({scaleMargins:{top:.06,bottom:.15}});
  chart.priceScale("vol").applyOptions({scaleMargins:{top:.87,bottom:0}});
  syncPanes(ACT.filter(a=>isOn(a)&&IND[a.key].t==="osc"));
  if(!agg.length){legend();return}
  const R=calcAll(),E=eff(),tx=COL().tx;
  ACT.forEach((a,i)=>{
    if(!R[i])return;const def=IND[a.key],pn=def.t==="osc"?PN[a.id]:null,ch=pn?pn.ch:chart,rs=R[i],ss=new Array(rs.length).fill(null),pf=pfOf(def,rs)||(ch===chart&&def.t==="ov"?priceFmt():null);   // chỉ báo chồng lên giá: cùng số lẻ với mã
    const go=(s,j)=>{try{
      const ser=mkSer(ch,a,s,pf,E);ser.setData(s.data);
      if(s.mk&&s.mk.length)ser.setMarkers([...s.mk].sort((x,y)=>x.time-y.time));
      ss[j]=ser}catch(e){console.warn("indicator",a.key,e)}};
    rs.forEach((s,j)=>{if(s.k==="f")go(s,j)});      // vùng tô dựng trước để nằm dưới các đường
    rs.forEach((s,j)=>{if(s.k!=="f")go(s,j)});
    const m0=rs.findIndex(s=>s.k!=="f"&&!s.sp),main=m0>=0?ss[m0]:null;
    if(main)(def.hl||[]).forEach(h=>{try{main.createPriceLine({price:h.y,color:hexA(tx,h.al==null?.5:h.al),lineWidth:1,lineStyle:2,axisLabelVisible:false})}catch{}});
    SER[a.id]=ss;SM[a.id]=rs.map(s=>({k:s.k,ci:s.ci,lg:s.lg,al:s.al,g:s.g,pc:s.pc,sp:s.sp}));
    RAW[a.id]=rs.map(s=>s.raw);
    LV[a.id]=rs.map(s=>s.lg?lastV(s.raw):null);
    if(pn){pn.series=ss;pn.raw=RAW[a.id]}
  });
  legend();
  setTimeout(()=>withIndicatorChart(()=>alignPanes()),60);
}
function liveIndCurrent(){
  if(!ACT.length)return;
  const R=calcAll();
  ACT.forEach((a,i)=>{const ss=SER[a.id];if(!R[i]||!ss||R[i].length!==ss.length)return;
    R[i].forEach((s,j)=>{const ser=ss[j];if(!ser)return;
      try{if(s.sp)ser.setData(s.data);else{const q=s.data[s.data.length-1];if(q)ser.update(q)}
        if(s.mk)ser.setMarkers([...s.mk].sort((x,y)=>x.time-y.time))}catch{}});
    RAW[a.id]=R[i].map(s=>s.raw);LV[a.id]=R[i].map(s=>s.lg?lastV(s.raw):null);
    const pn=PN[a.id];if(pn)pn.raw=RAW[a.id];
  });
  legend();
}
const withIndicatorChart=fn=>window.qtMultiChartWithActiveContext?window.qtMultiChartWithActiveContext(fn):fn();
function renderInd(){return withIndicatorChart(()=>renderIndCurrent())}
function liveInd(){return withIndicatorChart(()=>liveIndCurrent())}
const fv=v=>Math.abs(v)<1?v.toFixed(5):v.toFixed(2);
const ICO={
 ey:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>',
 eo:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3l18 18"/><path d="M10.6 5.1A10 10 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.2 4M6.6 6.6A17 17 0 0 0 2 12s3.6 7 10 7a10 10 0 0 0 4-.8"/></svg>',
 gr:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M12 2l2 2.6 3.2-.6.9 3.1 3 1.2-1 3.1 1 3.1-3 1.2-.9 3.1-3.2-.6L12 22l-2-2.6-3.2.6-.9-3.1-3-1.2 1-3.1-1-3.1 3-1.2.9-3.1 3.2.6z"/></svg>',
 tr:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/></svg>'};
let LSIG="",LGC=ld("tp_lgc","")==="1";
ICO.up='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 15l6-6 6 6"/></svg>';
ICO.dn='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>';
// Hàng legend chỉ dựng lại khi danh sách/thông số đổi; còn lại chỉ cập nhật số, để nút bấm không bị mất khi chart cập nhật mỗi giây.
function lrow(a){
  const d=IND[a.key],on=isOn(a),hid=a.on&&!on?" (ẩn ở khung này)":"",lb=d.lab?d.lab(a.p):Object.values(a.p).join(" ");
  return `<div class="lr${on?"":" off"}" data-id="${a.id}"><span style="color:${cres(a,0)};font-weight:600">${d.n} ${lb}${hid}</span><span class="lvs"></span><span class="la"><button type="button" data-k="ey" title="${a.on?"Ẩn":"Hiện"}" aria-label="${a.on?"Ẩn":"Hiện"} ${d.n}">${a.on?ICO.ey:ICO.eo}</button><button type="button" data-k="gr" title="Cài đặt" aria-label="Cài đặt ${d.n}">${ICO.gr}</button><button type="button" data-k="tr" title="Xóa" aria-label="Xóa ${d.n}">${ICO.tr}</button></span></div>`;
}
const fmtV=v=>{const x=Math.abs(v);return x>=1e6?(v/1e6).toFixed(2)+"M":x>=1e3?(v/1e3).toFixed(2)+"K":v.toFixed(0)};
const lastI=raw=>{for(let i=raw.length-1;i>=0;i--){const x=raw[i];if(x!=null&&(typeof x!=="number"||isFinite(x)))return x}return null};
// Chỉ báo overlay (và chỉ báo đang ẩn) nằm ở góc trên chart giá; chỉ báo dao động đang bật nằm ở góc trên pane của nó.
// Hàng legend chỉ dựng lại khi danh sách/thông số đổi; còn lại chỉ cập nhật số, để nút bấm không bị mất khi chart cập nhật mỗi giây.
function legendCurrent(p){
  const el=$("legend"),sig=LGC+"#"+ACT.map(a=>[a.id,a.on,isOn(a),!!PN[a.id],JSON.stringify(a.p),a.c.join()].join(":")).join("|");
  if(sig!==LSIG){LSIG=sig;
    const mainL=ACT.filter(a=>!PN[a.id]);
    const head=mainL.length?`<div class="lh"><button type="button" data-k="col" title="${LGC?"Mở rộng":"Thu gọn"} chỉ báo" aria-label="${LGC?"Mở rộng":"Thu gọn"} danh sách chỉ báo" aria-expanded="${!LGC}">${LGC?ICO.dn:ICO.up}</button>${LGC?`<span data-k="col">${mainL.length} chỉ báo</span>`:""}</div>`:"";
    el.innerHTML=head+(LGC?"":mainL.map(lrow).join(""));
    ACT.forEach(a=>{const pn=PN[a.id];if(pn)pn.lg.innerHTML=lrow(a)});
  }
  const card=$("chartCard"),i=p&&p.time!=null?idxOf(p.time):-2;
  ACT.forEach(a=>{const r=card.querySelector(`[data-id="${a.id}"] .lvs`);if(!r)return;
    const ms=SM[a.id];if(!isOn(a)||!ms){r.innerHTML="";return}
    const F=IND[a.key].fm==="vol"?fmtV:IND[a.key].t==="ov"?(v=>(+v).toFixed(PDIG())):fv;
    r.innerHTML=ms.map((m,j)=>{if(!m.lg)return"";
      const raw=RAW[a.id]&&RAW[a.id][j],v=i===-2?(LV[a.id]||[])[j]:(i>=0&&raw?val(raw[i]):null),
        it=raw?(i===-2?lastI(raw):i>=0?raw[i]:null):null,col=m.ci!=null?cres(a,m.ci):(it&&(it.c||it.col))||"inherit";
      return `<b style="color:${col}">${v==null?"–":F(v)}</b>`}).join(" ")});
}
function legend(p){return withIndicatorPanel(ACTIVE_IND_PANEL,()=>legendCurrent(p))}
function legClick(e){
  const b=e.target.closest("[data-k]");if(!b)return;
  if(b.dataset.k==="col"){LGC=!LGC;sv("tp_lgc",LGC?"1":"0");legend();return}
  const id=b.closest("[data-id]").dataset.id,a=ACT.find(x=>x.id===id);if(!a)return;
  if(b.dataset.k==="ey"){a.on=!a.on;saveInd();renderInd()}
  else if(b.dataset.k==="gr")openSet(id);
  else{ACT=ACT.filter(x=>x.id!==id);saveInd();renderInd()}
}
$("legend").onclick=legClick;$("panes").addEventListener("click",legClick);
/* Hộp thoại cài đặt indicator (Thông số / Kiểu dáng / Hiển thị), áp dụng trực tiếp lên chart, Hủy sẽ hoàn lại */
function openSet(id){
  const a=ACT.find(x=>x.id===id);if(!a||document.querySelector(".mdl"))return;
  const d=IND[a.key],bak=JSON.parse(JSON.stringify(a)),back=document.activeElement;let tab="in";const hpo=new Set();
  const o=document.createElement("div");o.className="mdl";o.setAttribute("role","dialog");o.setAttribute("aria-modal","true");o.setAttribute("aria-labelledby","dlgT");
  const vis=()=>a.vis||allTfs().map(t=>t[1]);
  const draw=()=>{
    const sc0=(o.querySelector(".bd")||{}).scrollTop||0,advancedOpen=!!(o.querySelector(".ict-advanced-settings")&&o.querySelector(".ict-advanced-settings").open);const T=[["in","Thông số"],["st","Kiểu dáng"],["vi","Hiển thị"]];let b="";
    if(tab==="in"){
      const renderParams=list=>{let g=null;return list.filter(sp=>pshow(sp,a.p)).map(sp=>{const x=sp[4]||{};let h="";if(x.g&&x.g!==g){g=x.g;h=`<h4>${x.g}</h4>`}
        const q=x.hp?`<span class="lw"><label for="dp_${sp[0]}">${sp[1]}</label><button type="button" class="qh" data-help="${sp[0]}" title="${x.hp[0]}" aria-label="${x.hp[0]}">?</button></span>`:`<label for="dp_${sp[0]}">${sp[1]}</label>`;
        return h+`<div class="f">${q}${pin(sp,a.p[sp[0]],"dp_")}${x.tt?`<small>${x.tt}</small>`:""}${x.hp?`<small class="hp" data-hp="${sp[0]}"${hpo.has(sp[0])?"":" hidden"}>${x.hp.map(z=>`<span>${z}</span>`).join("")}</small>`:""}</div>`}).join("")};
      if(a.key==="ict22"){
        const coreKeys=new Set(["visualMode","dashboard","structure","prevLevels","eq","sweeps","fvg","blocks","range"]),core=d.p.filter(sp=>coreKeys.has(sp[0])),advanced=d.p.filter(sp=>!coreKeys.has(sp[0]));
        b=`<div class="ict-settings"><p class="msg ict-settings-intro">Chọn cách hiển thị và các lớp cốt lõi. Mặc định Gọn để chart dễ đọc; toàn bộ thông số chuyên sâu nằm bên dưới.</p><div class="ict-core-settings">${renderParams(core)}</div><details class="ict-advanced-settings"><summary>Nâng cao · toàn bộ mô hình và thông số</summary><div class="ict-advanced-body">${renderParams(advanced)}</div></details></div>`;
      }else b=renderParams(d.p)||`<p class="msg">Indicator này không có thông số.</p>`;
    }
    else if(tab==="st"){
      b=d.L.map((l,j)=>`<div class="f"><label for="dc_${j}">${l}</label><input type="color" id="dc_${j}" data-c="${j}" value="${cres(a,j)}"></div>`).join("");
      if(d.L.length&&!["vd","cvd","fpr","bt","dst","kinv"].includes(a.key))b+=`<div class="f"><label for="dw">Độ dày đường</label><select id="dw" data-w="1">${[1,2,3,4].map(n=>`<option value="${n}"${(a.w||2)===n?" selected":""}>${n}px</option>`).join("")}</select></div>`;
      if(d.c.some(x=>x[0]==="@"))b+=`<p class="msg">Một số màu mặc định lấy theo màu nến tăng/giảm (mục Chart Setting). Chọn màu khác để ghi đè; bấm Mặc định để quay lại.</p>`;
      if(a.key==="macd")b+=`<p class="msg">Histogram luôn lấy theo màu nến tăng/giảm (đậm khi động lượng mạnh lên, nhạt khi yếu đi).</p>`}
    else b=`<p class="msg">Chỉ hiện indicator trên các khung được chọn.</p><div class="bar">${allTfs().map(([n,s])=>`<label class="chk"><input type="checkbox" data-v="${s}"${vis().includes(s)?" checked":""}>${n}</label>`).join("")}</div>`;
    o.innerHTML=`<div class="box"><header><h3 id="dlgT">${d.n}</h3><button class="ib" type="button" data-act="cancel" aria-label="Đóng" style="width:36px;height:36px">✕</button></header><div class="tabs">${T.map(([k,n])=>`<button type="button" data-tab="${k}" class="${k===tab?"on":""}">${n}</button>`).join("")}</div><div class="bd">${b}</div><footer><button class="btn ghost sm" type="button" data-act="def">Mặc định</button><span style="flex:1"></span><button class="btn ghost sm" type="button" data-act="cancel">Hủy</button><button class="btn sm" type="button" data-act="ok">OK</button></footer></div>`;
    const bd0=o.querySelector(".bd");if(bd0)bd0.scrollTop=sc0;const ad0=o.querySelector(".ict-advanced-settings");if(ad0&&advancedOpen)ad0.open=true;
  };
  const close=ok=>{
    if(!ok){for(const k of Object.keys(a))delete a[k];Object.assign(a,bak)}else remTpl(a);
    o.remove();document.removeEventListener("keydown",kd,true);saveInd();renderInd();buildInd();
    if(back&&back.isConnected&&back.focus)back.focus();
  };
  const kd=e=>{if(e.key==="Escape"){e.preventDefault();close(false)}};
  document.addEventListener("keydown",kd,true);
  o.onclick=e=>{
    if(e.target===o)return close(false);
    const hb=e.target.closest("[data-help]");if(hb){const k=hb.dataset.help,el=o.querySelector(`[data-hp="${k}"]`);if(el){el.hidden=!el.hidden;el.hidden?hpo.delete(k):hpo.add(k)}return}
    const t=e.target.closest("[data-tab],[data-act]");if(!t)return;
    if(t.dataset.tab){tab=t.dataset.tab;draw();return}
    const k=t.dataset.act;
    if(k==="ok")close(true);else if(k==="cancel")close(false);
    else if(k==="def"){a.p=pdef(d);a.c=[...d.c];delete a.w;delete a.vis;saveInd();renderInd();draw()}
  };
  o.onchange=e=>{const t=e.target;
    if(t.dataset.p){setP(a,d,t.dataset.p,t);saveInd();renderInd();
      if(t.tagName==="SELECT"||t.type==="checkbox"){draw();const n=o.querySelector(`[data-p="${t.dataset.p}"]`);if(n)n.focus()}}   // vẽ lại để ẩn/hiện các ô phụ thuộc
    else if(t.dataset.w){a.w=+t.value;saveInd();renderInd()}
    else if(t.dataset.v){const l=[...o.querySelectorAll("[data-v]")].filter(x=>x.checked).map(x=>+x.dataset.v);if(!l.length){t.checked=true;return}if(l.length===allTfs().length)delete a.vis;else a.vis=l;saveInd();renderInd()}
  };
  o.oninput=e=>{const t=e.target,j=t.dataset.c;if(j===undefined)return;a.c[+j]=t.value;saveInd();if(d.rc)rIndSoon();else applyColor(a,+j);try{window.crossAssetMapIndicatorSync?.()}catch{}legend()};
  draw();document.body.append(o);o.querySelector("[data-act=ok]").focus();
}
legend();
let IF="all";
let IQ="";
const FAV_KEY="tp_ind_favs";
let FAVS=[];try{FAVS=JSON.parse(ld(FAV_KEY,"[]"))||[]}catch{FAVS=[]}
const saveFavs=()=>sv(FAV_KEY,JSON.stringify([...new Set(FAVS)]));
const LIB_META={
  fpr:{cat:"orderflow",tag:"BID / ASK"},bt:{cat:"orderflow",tag:"TICK / FLOW"},dst:{cat:"orderflow",tag:"VOLUME / DELTA"},hab:{cat:"orderflow",tag:"ABSORPTION"},dom:{cat:"orderflow",tag:"DOM / MBO"},vd:{cat:"orderflow",tag:"VOLUME DELTA"},cvd:{cat:"orderflow",tag:"CUMULATIVE DELTA"},vsa:{cat:"orderflow",tag:"WYCKOFF VOLUME"},
  xmap:{cat:"options",tag:"ETF / GEX"},
  hvn:{cat:"profile",tag:"VOLUME PROFILE"},
  ict22:{cat:"structure",tag:"ICT / MARKET STRUCTURE"},kz:{cat:"structure",tag:"SESSIONS"},crt:{cat:"structure",tag:"CRT"},gb:{cat:"structure",tag:"PO3 / LEVELS"},qt:{cat:"structure",tag:"QUARTERLY"},
  crtSoup:{cat:"scripts",tag:"PINE SCRIPT"},ssmtPlus:{cat:"scripts",tag:"PINE SCRIPT"},sdRangePlus:{cat:"scripts",tag:"PINE SCRIPT"},wyckoffPlus:{cat:"scripts",tag:"PINE SCRIPT"},po3Plus:{cat:"scripts",tag:"PINE SCRIPT"},mine:{cat:"mine",tag:"MY SCRIPT"}
};
const LIB_CATS=[
  ["favorites","Favorites","star"],["mine","My scripts","user"],
  ["all","All","grid"],["orderflow","Order flow","activity"],["options","Options / GEX","layers"],["profile","Profile","panel"],["structure","Price structure","sitemap"],["scripts","Script examples","code"],
  ["top","Top","trophy"],["trending","Trending","flame"],["newest","Newest","clock"]
];
const LIB_ICONS={
  star:'<svg viewBox="0 0 24 24"><path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9z"/></svg>',
  user:'<svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="3.5"/><path d="M5 20c.8-3.7 3.1-5.5 7-5.5s6.2 1.8 7 5.5"/></svg>',
  grid:'<svg viewBox="0 0 24 24"><rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><rect x="14" y="14" width="6" height="6" rx="1"/></svg>',
  activity:'<svg viewBox="0 0 24 24"><path d="M3 12h4l3-7 4 14 3-7h4"/></svg>',
  layers:'<svg viewBox="0 0 24 24"><path d="m12 3 9 5-9 5-9-5zM3 12l9 5 9-5M3 16l9 5 9-5"/></svg>',
  panel:'<svg viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="2"/><path d="M8 8h8M8 12h8M8 16h4"/></svg>',
  sitemap:'<svg viewBox="0 0 24 24"><rect x="9" y="3" width="6" height="5" rx="1"/><rect x="3" y="16" width="6" height="5" rx="1"/><rect x="15" y="16" width="6" height="5" rx="1"/><path d="M12 8v4M6 16v-4h12v4"/></svg>',
  code:'<svg viewBox="0 0 24 24"><path d="m8 7-5 5 5 5M16 7l5 5-5 5M14 4l-4 16"/></svg>',
  trophy:'<svg viewBox="0 0 24 24"><path d="M8 4h8v4a4 4 0 0 1-8 0zM8 6H4v2a4 4 0 0 0 4 4M16 6h4v2a4 4 0 0 1-4 4M12 12v5m-4 3h8m-7-3h6"/></svg>',
  flame:'<svg viewBox="0 0 24 24"><path d="M12 22c4 0 7-2.8 7-6.8 0-3.2-2-5.3-4.7-8.2-.2 2.6-1.2 3.8-2.4 4.4C11.7 7.9 10 5.7 8 3c.2 4.7-1.1 6.5-2.6 8.6A7 7 0 0 0 12 22z"/></svg>',
  clock:'<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>'
};
const LIB_NAMES={all:"BUILT-IN",orderflow:"ORDER FLOW",options:"OPTIONS / GEX",profile:"PROFILE",structure:"PRICE STRUCTURE",scripts:"SCRIPT EXAMPLES",mine:"PERSONAL SCRIPTS",favorites:"PERSONAL FAVORITES",top:"COMMUNITY · TOP (LOCAL)",trending:"COMMUNITY · TRENDING (LOCAL)",newest:"COMMUNITY · NEWEST (LOCAL)"};
const TL={ov:"Overlay",osc:"Oscillator",of:"Order Flow",mm:"Market Model"};
const DTT_ITEM={key:"dtt",name:"Digital Time Theory",desc:"DTT + Digital Root Engine · session/model boxes, Root Candle, profile và digital-root dashboard.",tag:"NY / SESSION",category:"structure"};
function libItems(){
  const entries=Object.entries(IND).map(([key,d])=>({key,name:d.n,desc:d.d||"",tag:LIB_META[key]?.tag||String(TL[d.t]||d.t||"INDICATOR").toUpperCase(),category:LIB_META[key]?.cat||(d.t==="of"?"orderflow":d.t==="mm"?"scripts":"all"),type:d.t}));
  entries.push(DTT_ITEM);
  return entries;
}
function libActive(key){if(key==="dtt")return ACTIVE_IND_PANEL==="main"&&typeof DTT!=="undefined"&&!!DTT.options.enabled;return ACT.some(x=>x.key===key&&x.on)}
function libToggle(key){
  const def=IND[key];if(ACTIVE_IND_PANEL!=="main"&&(key==="dtt"||def&&(def.t==="of"||def.t==="mm"))){const title=$("indTitle");if(title){title.textContent="This indicator currently requires the primary chart";setTimeout(()=>{if(title)buildInd()},1800)}return;}
  if(key==="dtt"){
    if(typeof DTT==="undefined")return;
    DTT.options.enabled=!DTT.options.enabled;dttSave();if(typeof dttBuildSettings==="function")dttBuildSettings();buildInd();return;
  }
  const matches=ACT.filter(x=>x.key===key);
  if(matches.length){const turnOn=!matches.some(x=>x.on);matches.forEach(x=>{x.on=turnOn});saveInd();renderInd();buildInd();return;}
  ACT.push(mkA(key));saveInd();renderInd();buildInd();
}
function libSettings(key){
  const def=IND[key];if(ACTIVE_IND_PANEL!=="main"&&(key==="dtt"||def&&(def.t==="of"||def.t==="mm"))){const title=$("indTitle");if(title){title.textContent="Settings require the primary chart";setTimeout(()=>{if(title)buildInd()},1800)}return;}
  if(key==="dtt"){
    const wrap=$("dttSettingsWrap");if(wrap){wrap.hidden=false;wrap.scrollIntoView({block:"nearest",behavior:"smooth"})}
    if(typeof dttBuildSettings==="function")dttBuildSettings();return;
  }
  let a=ACT.find(x=>x.key===key);
  if(!a){a=mkA(key);ACT.push(a);saveInd();renderInd();buildInd();}
  openSet(a.id);
}
function libCountOn(){return ACT.filter(a=>a.on).length+(ACTIVE_IND_PANEL==="main"&&typeof DTT!=="undefined"&&DTT.options.enabled?1:0)}
function categoryCount(cat){return libItems().filter(x=>(cat==="all"||x.category===cat)&&libActive(x.key)).length}
function navButton(id,label,icon,active,withCount=true){
  const count=withCount?categoryCount(id):0;
  return `<button type="button" data-lib-cat="${id}" class="${active===id?"active":""}">${LIB_ICONS[icon]}<span>${label}</span>${count?`<small class="nav-count">${count}</small>`:""}</button>`;
}
function buildNav(){
  const active=IF;
  $("indNav").innerHTML=`<div class="nav-caption">PERSONAL</div>${navButton("favorites","Favorites","star",active)}${navButton("mine","My scripts","user",active,false)}
    <div class="nav-caption">BUILT-IN</div>${navButton("all","All","grid",active)}${navButton("orderflow","Order flow","activity",active)}${navButton("options","Options / GEX","layers",active)}${navButton("profile","Profile","panel",active)}${navButton("structure","Price structure","sitemap",active)}${navButton("scripts","Script examples","code",active,false)}
    <div class="nav-caption">COMMUNITY</div>${navButton("top","Top","trophy",active,false)}${navButton("trending","Trending","flame",active,false)}${navButton("newest","Newest","clock",active,false)}`;
}
function visibleLibItems(){
  let list=libItems(),q=IQ.trim().toLowerCase();
  if(IF==="favorites")list=list.filter(x=>FAVS.includes(x.key));
  else if(IF!=="all"&&IF!=="top"&&IF!=="trending"&&IF!=="newest")list=list.filter(x=>x.category===IF);
  else if(IF==="all")list=list.filter(x=>x.category!=="mine");
  else if(IF==="top")list=list.filter(x=>["fpr","bt","ict22","vwap","rsi","hvn","dtt"].includes(x.key));
  else if(IF==="trending")list=list.filter(x=>["dtt","ict22","bt","crtSoup","ssmtPlus","xmap","hvn"].includes(x.key));
  else if(IF==="newest")list=list.slice().reverse();
  if(q)list=list.filter(x=>[x.name,x.desc,x.tag,x.key,x.category].join(" ").toLowerCase().includes(q));
  if(IF==="favorites")list.sort((a,b)=>FAVS.indexOf(a.key)-FAVS.indexOf(b.key));
  return list;
}
const libEsc=s=>String(s??"").replace(/[&<>\"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'\"':"&quot;","'":"&#39;"}[c]));
function rowMarkup(item){
  const active=libActive(item.key),fav=FAVS.includes(item.key),key=libEsc(item.key);
  const meta=item.tag?`<span class="qt-indicator-meta">${libEsc(item.tag)}</span>`:"";
  const primaryOnly=ACTIVE_IND_PANEL!=="main"&&(item.key==="dtt"||item.type==="of"||item.type==="mm");
  return `<div class="qt-indicator-row" data-lib-row="${key}">
    <div class="qt-indicator-info"><div class="qt-indicator-name-line"><strong class="qt-indicator-name">${libEsc(item.name)}</strong>${meta}</div><div class="qt-indicator-desc">${libEsc(item.desc)}</div></div>
    <button type="button" class="qt-indicator-action ${fav?"is-fav":""}" data-lib-fav="${key}" title="${fav?"Remove from Favorites":"Add to Favorites"}" aria-label="${fav?"Remove from Favorites":"Add to Favorites"}">${LIB_ICONS.star}</button>
    <button type="button" class="qt-indicator-action" data-lib-settings="${key}" title="${primaryOnly?"Primary chart only":"Settings"}" aria-label="Settings for ${item.name}"${primaryOnly?" disabled":""}><svg viewBox="0 0 24 24"><path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2.3"/><circle cx="8" cy="17" r="2.3"/></svg></button>
    <button type="button" class="qt-indicator-toggle" data-lib-toggle="${key}" aria-pressed="${active}"${primaryOnly?' disabled title="Primary chart only"':""}>${active?"ON":"OFF"}</button>
  </div>`;
}
function buildInd(){
  const n=ACTIVE_IND_PANEL==="main"?"MAIN CHART":`CHART ${Number(ACTIVE_IND_PANEL.split("-")[1])+2}`;
  const title=$("indTitle");if(title)title.textContent=`Indicators · ${n} · ${libCountOn()} on`;
  const target=$("indTarget");if(target)target.textContent=`APPLIES TO ${n} ONLY`;
  buildNav();
  const items=visibleLibItems(),list=$("indGrid");
  const searchNotice=(["top","trending","newest"].includes(IF))?`<div class="qt-indicator-section">LOCAL SUGGESTIONS · COMMUNITY FEED NOT CONNECTED</div>`:"";
  list.innerHTML=searchNotice+(items.length?items.map(rowMarkup).join(""):`<div class="qt-indicator-empty">${IF==="favorites"?"No favorite indicators yet. Tap the star on any indicator.":"No indicators found. Try another search."}</div>`);
  const wrap=$("dttSettingsWrap");if(wrap)wrap.hidden=true;
}
$("v-ind").addEventListener("click",e=>{
  const toggle=e.target.closest("[data-lib-toggle]"),fav=e.target.closest("[data-lib-fav]"),settings=e.target.closest("[data-lib-settings]"),cat=e.target.closest("[data-lib-cat]");
  if(toggle){libToggle(toggle.dataset.libToggle);return;}
  if(fav){const key=fav.dataset.libFav;FAVS=FAVS.includes(key)?FAVS.filter(x=>x!==key):[...FAVS,key];saveFavs();buildInd();return;}
  if(settings){libSettings(settings.dataset.libSettings);return;}
  if(cat){IF=cat.dataset.libCat;buildInd();return;}
});
const indSearch=$("indSearch");
if(indSearch){indSearch.addEventListener("input",()=>{IQ=indSearch.value||"";buildInd()});indSearch.addEventListener("keydown",e=>{if(e.key==="Escape"){indSearch.value="";IQ="";buildInd();e.stopPropagation()}})}

// Keep a separate indicator configuration and series/pane registry for each split chart.
const indicatorRenderStates=new Map();
function storeActiveIndicatorState(){indicatorRenderStates.set(ACTIVE_IND_PANEL,{ACT,SER,LV,SM,RAW,PN,LSIG});}
function loadIndicatorPanelState(key){
  const cached=indicatorRenderStates.get(key);
  if(cached){ACT=cached.ACT;SER=cached.SER;LV=cached.LV;SM=cached.SM;RAW=cached.RAW;PN=cached.PN;LSIG=cached.LSIG||"";}
  else{ACT=readIndicatorsForPanel(key);SER={};LV={};SM={};RAW={};PN={};LSIG="";}
}
function withIndicatorPanel(key,fn){
  key=String(key||"main");
  if(key!=="main"&&window.qtMultiChartHasChart&&!window.qtMultiChartHasChart(key))return undefined;
  const previousKey=ACTIVE_IND_PANEL;
  const previous={ACT,SER,LV,SM,RAW,PN,LSIG};
  const switched=key!==previousKey;
  if(switched){saveInd();storeActiveIndicatorState();ACTIVE_IND_PANEL=key;loadIndicatorPanelState(key);}
  try{
    const run=()=>fn();
    return window.qtMultiChartWithChartContext?window.qtMultiChartWithChartContext(key,run):run();
  }finally{
    if(switched){saveInd();storeActiveIndicatorState();ACTIVE_IND_PANEL=previousKey;({ACT,SER,LV,SM,RAW,PN,LSIG}=previous);}
  }
}
window.qtIsIndicatorEnabledForChart=(chartKey="main",indicatorKey="vsa")=>withIndicatorPanel(chartKey,()=>ACT.some(a=>a.key===indicatorKey&&isOn(a)));
function activateIndicatorPanel(key){
  key=String(key||"main");
  // Ignore a saved secondary key until its actual chart panel has been created.
  // This prevents its indicators being rendered into the primary chart during startup.
  const context=window.qtMultiChartGetActiveContext?.();
  if(key!=="main"&&(!context||context.main||context.key!==key))return false;
  if(key!==ACTIVE_IND_PANEL){
    saveInd();storeActiveIndicatorState();ACTIVE_IND_PANEL=key;
    loadIndicatorPanelState(key);
  }
  withIndicatorPanel(key,()=>renderIndCurrent());
  if($("v-ind")?.classList.contains("on"))buildInd();
  return true;
}
window.addEventListener("qt:activechartchange",e=>activateIndicatorPanel(e.detail?.key||"main"));
window.addEventListener("qt:chartdatachange",e=>{
  const key=String(e.detail?.key||window.qtMultiChartGetActiveKey?.()||"main");
  withIndicatorPanel(key,()=>{if(e.detail?.refresh)renderIndCurrent();else if(ACT.length)liveIndCurrent()});
});
window.qtRenderIndicatorsForChart=(key="main",full=false)=>withIndicatorPanel(key,()=>full?renderIndCurrent():liveIndCurrent());
const initialIndicatorPanel=window.qtMultiChartGetActiveKey?.()||"main";
if(initialIndicatorPanel!=="main"&&window.qtMultiChartHasChart?.(initialIndicatorPanel))activateIndicatorPanel(initialIndicatorPanel);
// Secondary oscillator pane controls are delegated here so each pane operates in its own chart context.
document.addEventListener("click",e=>{
  const root=e.target.closest(".qt-secondary-panes");if(!root)return;
  const cell=root.closest(".qt-secondary-cell"),key=cell?`panel-${cell.dataset.panel}`:"main";
  if(key!==ACTIVE_IND_PANEL)activateIndicatorPanel(key);
  withIndicatorChart(()=>legClick(e));
});


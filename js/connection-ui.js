/* ================= KẾT NỐI cTrader (nhập key trực tiếp, không qua worker) ================= */
const cMsg=(t,bad)=>{const e=$("cMsg");e.textContent=t;e.style.color=bad?"var(--loss)":""};
const FIELDS={cId:"clientId",cSec:"clientSecret",cTok:"accessToken",cAcc:"accountId",cEnv:"env"};
function fillConn(){
  const c=ctCfg();
  for(const [id,k] of Object.entries(FIELDS))$(id).value=c[k];
  const i=CT.info;
  const badge=$("ctSettingsState");
  if(CT.ready&&i){
    cMsg("Đang kết nối: tài khoản "+i.accounts.find(x=>x.includes("id "+i.id))+" · máy chủ "+i.host+" · "+(CT.symbols||[]).length+" mã.");
    if(badge){badge.textContent="CONNECTED · "+(i.isLive?"LIVE":"DEMO");badge.classList.add("is-connected")}
  }else{
    if(badge){badge.textContent="NOT CONNECTED";badge.classList.remove("is-connected")}
    cMsg(ctHasKey()?"Key đã lưu trong trình duyệt này. Bấm Lưu & kết nối để mở phiên cTrader.":"Chưa có key. Điền Client ID, Client Secret và Access Token rồi bấm Lưu & kết nối.");
  }
}
const readConn=()=>{const o={};for(const [id,k] of Object.entries(FIELDS))o[k]=$(id).value.trim();return o};
$("cSave").onclick=async()=>{
  const o=readConn();
  if(!o.clientId||!o.clientSecret||!o.accessToken){cMsg("Cần nhập đủ Client ID, Client Secret và Access Token.",true);return}
  ctSaveCfg(o);cMsg("Đang kết nối...");$("cSave").disabled=true;ctClose();
  try{
    await ctEnsure();
    const i=CT.info;cMsg("Kết nối được: tài khoản "+i.accounts.find(x=>x.includes("id "+i.id))+" · "+(CT.symbols||[]).length+" mã. Vào mục Chart để xem.");
    loadM1();
  }catch(e){cMsg("Không kết nối được: "+why(e),true)}
  finally{$("cSave").disabled=false;fillConn()}
};
$("cClear").onclick=()=>{ctClose();ctClearCfg();window.dispatchEvent(new Event("ctrader:symbols"));fillConn();for(const id of Object.keys(FIELDS))if(id!=="cEnv")$(id).value="";$("cEnv").value="auto";cMsg("Đã xoá key khỏi trình duyệt này.")};
/* Xoá cache của web: ép trình duyệt tải lại từng file của trang (cache:"reload" ghi đè bản cũ trong HTTP cache), xoá Cache Storage + Service Worker, rồi tải lại.
   Không đụng localStorage nên key cTrader và cài đặt vẫn còn. */
$("cacheClr").onclick=async()=>{
  const b=$("cacheClr"),m=$("cacheMsg");b.disabled=true;m.textContent="Đang xoá cache…";
  try{
    try{if(window.caches)for(const k of await caches.keys())await caches.delete(k)}catch{}
    try{if(navigator.serviceWorker)for(const r of await navigator.serviceWorker.getRegistrations())await r.unregister()}catch{}
    const u=new Set([location.pathname+location.search,location.href.split("#")[0]]);
    document.querySelectorAll("script[src],link[rel=stylesheet][href],link[rel~=icon][href],img[src]").forEach(e=>{const x=e.src||e.href;if(x&&x.startsWith(location.origin))u.add(x)});
    await Promise.all([...u].map(x=>fetch(x,{cache:"reload"}).catch(()=>{})));
    m.textContent="Xong, đang tải lại trang…";
    setTimeout(()=>{const q=new URL(location.href);q.searchParams.set("_",Date.now());q.hash="#conn";location.replace(q.toString())},300);
  }catch(e){m.textContent="Không xoá được: "+(e&&e.message||e);b.disabled=false}
};
document.querySelectorAll("[data-show]").forEach(b=>b.onclick=()=>{const i=$(b.dataset.show),h=i.type==="password";i.type=h?"text":"password";b.textContent=h?"Ẩn":"Hiện"});

/* ================= GIAO DIỆN: sidebar, theme, bầu trời sao ================= */
const IC={chart:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 4v16h16"/><path d="M8 15l3-4 3 2 5-6"/></svg>',conn:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 3v5M15 3v5M6 8h12v4a6 6 0 0 1-12 0z"/><path d="M12 18v3"/></svg>'};
IC.ind='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 17c3-8 5-8 8-3s5 3 10-8"/><path d="M3 21h18"/></svg>';
IC.elliott='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 18 8 12l4 3 8-10"/><path d="M3 5v14h18"/><circle cx="8" cy="12" r="1"/></svg>';
IC.quant='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19V5M4 19h16"/><path d="m7 15 3-4 3 2 5-7"/><circle cx="10" cy="11" r="1"/></svg>';
IC.stats='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19V5M4 19h16"/><rect x="7" y="12" width="2.5" height="5" rx=".5"/><rect x="11" y="8" width="2.5" height="9" rx=".5"/><rect x="15" y="5" width="2.5" height="12" rx=".5"/></svg>';
IC.options='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6h16M4 12h16M4 18h16"/><circle cx="8" cy="6" r="2"/><circle cx="15" cy="12" r="2"/><circle cx="10" cy="18" r="2"/></svg>';
IC.tpo='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 4v16M4 20h16"/><path d="M8 7h3M8 11h8M8 15h11M8 18h5"/></svg>';
IC.qqqOptions='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 18V6M4 18h16"/><path d="m7 15 3-4 3 2 5-7"/><circle cx="18" cy="6" r="1.5"/></svg>';
IC.gldOptions='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8.5"/><path d="M12 3.5v17M3.5 12h17"/><path d="m8 8 8 8m0-8-8 8"/></svg>';
IC.cs='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3a9 9 0 1 0 0 18c1.4 0 2-1 1.5-2.2-.5-1.2.3-2.3 1.6-2.3H17a4 4 0 0 0 4-4C21 6.6 17 3 12 3z"/><circle cx="7.5" cy="11" r="1"/><circle cx="10" cy="7" r="1"/><circle cx="15" cy="7.5" r="1"/></svg>';
const V=[["chart","Chart"],["elliott","Elliott Wave"],["quant","Quant Lab"],["stats","Market Stats"],["options","XAU Options"],["qqqOptions","QQQ Options"],["gldOptions","GLD Options"],["tpo","TPO Chart"],["ind","Indicator"],["cs","Chart Setting"],["conn","Kết nối"]];
let cur="chart";
const withSelectedChart=fn=>window.qtMultiChartWithActiveContext?window.qtMultiChartWithActiveContext(fn):fn();
function closeQtOverlay(){
  ["ind","conn","cs"].forEach(k=>$("v-"+k)?.classList.remove("on"));
  document.body.dataset.v="chart";
}
function show(v){
  /* Indicator, connection and chart appearance are overlays: the chart stays
     mounted full-screen underneath, so opening settings never resets the feed. */
  if(["ind","conn","cs"].includes(v)){
    closeQtOverlay();
    $("v-"+v).classList.add("on");
    document.body.dataset.v=v;
    try{
      if(v==="ind")withSelectedChart(()=>{buildInd();if(typeof dttBuildSettings==="function")dttBuildSettings()});
      if(v==="cs")withSelectedChart(()=>buildCS());
      if(v==="conn")fillConn();
    }catch(err){
      console.error("[Quant Terminal] Overlay render failed:",v,err);
      const host=v==="cs"?$("csBody"):v==="conn"?$("cMsg"):$("indTitle");
      if(host)host.textContent="Không thể tải nội dung cửa sổ: "+(err?.message||err);
    }
    return;
  }
  closeQtOverlay();
  const prev=cur;cur=v;document.body.dataset.v=v;
  if(typeof optionsSetActive==="function")optionsSetActive(v==="options");
  if(typeof stockOptionsSetActive==="function")stockOptionsSetActive(v==="qqqOptions"||v==="gldOptions"?v:null);
  if(prev==="tpo"&&v!=="tpo"&&typeof tpoActivate==="function")tpoActivate(false);
  if(v==="tpo"&&typeof tpoActivate==="function")tpoActivate(true);
  V.forEach(([k])=>$("v-"+k)?.classList.toggle("on",k===v));
  if(v==="tpo"){if(typeof tpoBuildSettings==="function")tpoBuildSettings();if(typeof tpoRenderStandalone==="function")tpoRenderStandalone(true)}
  if(v==="quant"||v==="elliott"||v==="stats")requestAnimationFrame(()=>window.dispatchEvent(new Event("resize")));
  if(v==="stats"&&typeof MarketStatistics!=="undefined")MarketStatistics.onOpen();
  document.body.classList.remove("so");
  try{history.replaceState(null,"","#"+v)}catch(e){}
}
$("nav").onclick=e=>{const b=e.target.closest("[data-v]");if(b)show(b.dataset.v)};
// Capture the toolbar action before chart/canvas handlers can swallow the click.
// Keep this delegated so it also works after the app rebuilds toolbar fragments.
document.addEventListener("click",e=>{
  const b=e.target.closest?.("[data-go]");if(!b)return;
  e.preventDefault();e.stopPropagation();
  try{show(b.dataset.go)}catch(err){
    console.error("[Quant Terminal] Could not open "+b.dataset.go,err);
    const target=$("v-"+b.dataset.go);
    if(target){target.classList.add("on");document.body.dataset.v=b.dataset.go;}
    const message=b.dataset.go==="cs"?$("csBody"):b.dataset.go==="conn"?$("cMsg"):$("indTitle");
    if(message)message.textContent="Không thể mở cửa sổ: "+(err?.message||err);
  }
},true);
window.qtOpenTerminalPanel=show;
/* Modal close affordances + Escape. The inner indicator parameter dialog keeps priority. */
document.querySelectorAll("[data-close-overlay]").forEach(b=>b.addEventListener("click",()=>closeQtOverlay()));
["v-ind","v-conn","v-cs"].forEach(id=>$(id).addEventListener("click",e=>{if(e.target.id===id)closeQtOverlay()}));
document.addEventListener("keydown",e=>{if(e.key==="Escape"&&!document.querySelector(".mdl")&&["ind","conn","cs"].some(k=>$("v-"+k).classList.contains("on"))){e.preventDefault();closeQtOverlay()}},true);
const mob=()=>matchMedia("(max-width:760px)").matches;
function setSide(){document.body.classList.toggle("sc",!mob()&&P.sc)}
const tgl=()=>{if(mob())document.body.classList.toggle("so");else{P.sc=!P.sc;sv("tp_sc",P.sc?"1":"0");setSide()}};
$("tg").onclick=tgl;$("tg2").onclick=tgl;$("scrim").onclick=()=>document.body.classList.remove("so");
function setTheme(){
  document.documentElement.dataset.theme=P.theme;sv("tp_theme",P.theme);sv("gx-theme",P.theme);
  $("th").innerHTML=P.theme==="dark"?'<span class="ic">☀</span><span class="lb">Sáng</span>':'<span class="ic">🌙</span><span class="lb">Tối</span>';
  themeChart();
}
$("th").onclick=()=>{P.theme=P.theme==="dark"?"light":"dark";setTheme()};

(function(){
  const cv=$("sky"),x=cv.getContext("2d"),rm=matchMedia("(prefers-reduced-motion:reduce)").matches;
  let W,H,st=[],col="255,255,255",f=0;
  function size(){const d=devicePixelRatio||1;W=innerWidth;H=innerHeight;cv.width=W*d;cv.height=H*d;x.setTransform(d,0,0,d,0,0);
    st=Array.from({length:Math.round(W*H/5000)},()=>({x:Math.random()*W,y:Math.random()*H,z:Math.random()*.9+.1,p:Math.random()*6.28,s:Math.random()*.004+.001}))}
  function frame(t){
    if(f++%30===0)col=getComputedStyle(document.documentElement).getPropertyValue("--star").trim()||"255,255,255";
    x.clearRect(0,0,W,H);
    st.forEach(s=>{const a=.3+.7*Math.abs(Math.sin(s.p+t*s.s));x.fillStyle=`rgba(${col},${a*s.z})`;x.beginPath();x.arc(s.x,(s.y+(rm?0:t*.006*s.z))%H,s.z*1.4+.2,0,6.283);x.fill()});
    if(!rm)requestAnimationFrame(frame)
  }
  size();addEventListener("resize",()=>{size();setSide();if(rm)frame(0)});requestAnimationFrame(frame);
})();

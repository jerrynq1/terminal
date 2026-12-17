/* ================= DANH SÁCH MÃ CHÍNH + Ô CHỌN MÃ (combobox tuỳ biến) =================
   Chỉ cho xem 10 mã chính. Gõ mã khác sẽ không được nhận. Gõ nhầm nhẹ (xau usd, dowjones, gold, EURUDS...) sẽ tự sửa về đúng mã.
   k  = tên mã dùng trong app (C.sym), al = tên gọi khác / tên thường gặp trên các broker cTrader.
   ctFind() (ctrader.js) tìm trong danh sách mã THẬT của broker theo k rồi lần lượt các al, nên NAS100 có thể là US100 / USTEC..., ES là US500..., DOWJONE là US30... tuỳ broker. */
const SYMS=[
  {k:"XAUUSD",n:"Gold · Vàng",al:["GOLD","XAU"]},
  {k:"XAGUSD",n:"Silver · Bạc",al:["SILVER","XAG"]},
  {k:"NAS100",n:"Nasdaq 100",al:["USTEC","US100","USTECH100","USTECH","NASDAQ100","NASDAQ","NDX100","NDX","NQ","NAS"]},
  {k:"ES",n:"S&P 500",al:["US500","SPX500","SP500","USSPX500","SPX","S&P500"]},
  {k:"DOWJONE",n:"Dow Jones 30",al:["US30","DJ30","DOWJONES","DOW30","DOW","DJI","WS30","USWALLSTREET30"]},
  {k:"EURUSD",n:"Euro / US Dollar",al:[]},
  {k:"GBPUSD",n:"British Pound / US Dollar",al:[]},
  {k:"USDJPY",n:"US Dollar / Japanese Yen",al:[]},
  {k:"AUDUSD",n:"Australian Dollar / US Dollar",al:[]},
  {k:"NZDUSD",n:"New Zealand Dollar / US Dollar",al:[]}
];
const symNorm=s=>String(s||"").toUpperCase().replace(/[^A-Z0-9]/g,"");
const symEntry=k=>SYMS.find(s=>s.k===k)||null;
/* danh sách tên (đã chuẩn hoá) để dò mã broker, ưu tiên k trước */
function symCands(k){const e=symEntry(k);return e?[e.k,...e.al].map(symNorm):[symNorm(k)]}
/* khoảng cách sửa chữ (có tính đổi chỗ 2 ký tự liền nhau) */
function symDist(a,b){
  const m=a.length,n=b.length,d=[];for(let i=0;i<=m;i++){d[i]=[i];for(let j=1;j<=n;j++)d[i][j]=i?0:j}
  for(let i=1;i<=m;i++)for(let j=1;j<=n;j++){
    d[i][j]=Math.min(d[i-1][j]+1,d[i][j-1]+1,d[i-1][j-1]+(a[i-1]===b[j-1]?0:1));
    if(i>1&&j>1&&a[i-1]===b[j-2]&&a[i-2]===b[j-1])d[i][j]=Math.min(d[i][j],d[i-2][j-2]+1)}
  return d[m][n]}
/* chữ người dùng gõ -> k của mã chính, hoặc null nếu không phải mã chính */
function symCanon(text){
  const n=symNorm(text);if(!n)return null;
  /* After cTrader authentication, only accept symbols that actually exist on this broker. */
  const broker=typeof CT!=="undefined"&&CT.ready&&Array.isArray(CT.symbols)?CT.symbols:[];
  if(broker.length){
    let hit=broker.filter(x=>symNorm(x.symbolName)===n);if(hit.length===1)return String(hit[0].symbolName);
    hit=broker.filter(x=>symNorm(x.symbolName).startsWith(n));if(hit.length===1)return String(hit[0].symbolName);
    const aliases=e=>[e.k,...e.al].map(symNorm);
    let r=SYMS.filter(e=>aliases(e).includes(n));
    if(r.length!==1)r=SYMS.filter(e=>aliases(e).some(x=>x.startsWith(n)));
    if(r.length!==1&&r.length===0&&(n.match(/[A-Z]/g)||[]).length>=4){
      const tol=n.length>=8?2:1;let best=9,hitKeys=[];
      for(const e of SYMS)for(const x of aliases(e)){if(x.length<4)continue;const d=symDist(n,x);if(d<best){best=d;hitKeys=[e]}else if(d===best&&!hitKeys.some(z=>z.k===e.k))hitKeys.push(e)}
      if(best<=tol&&hitKeys.length===1)r=hitKeys;
    }
    if(r.length===1&&typeof ctFind==="function"){const found=ctFind(r[0].k);return found?String(found.symbolName):null}
    return null;
  }
  const names=e=>[e.k,...e.al].map(symNorm);
  let r=SYMS.filter(e=>names(e).includes(n));if(r.length===1)return r[0].k;
  r=SYMS.filter(e=>names(e).some(x=>x.startsWith(n)));if(r.length===1)return r[0].k;
  if(r.length>1)return null;
  if((n.match(/[A-Z]/g)||[]).length<4)return null;
  const tol=n.length>=8?2:1;let best=9,hit=[];
  for(const e of SYMS)for(const x of names(e)){if(x.length<4)continue;const d=symDist(n,x);if(d<best){best=d;hit=[e.k]}else if(d===best&&!hit.includes(e.k))hit.push(e.k)}
  return best<=tol&&hit.length===1?hit[0]:null}
/* mã đang lưu (localStorage / ?sym=) mà không thuộc danh sách thì đưa về mã chính gần nhất, không có thì XAUUSD */
C.sym=symCanon(C.sym)||"XAUUSD";

(function(){
"use strict";
const inp=$("sym"),box=inp&&inp.closest(".symw");if(!inp||!box)return;
const dd=document.createElement("div");dd.id="symDd";dd.setAttribute("role","listbox");dd.setAttribute("data-no-i18n","");box.appendChild(dd);
let isOpen=false,hi=-1,items=[],filt=false,picking=false,pT=0;
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const brokerMode=()=>!!(typeof CT!=="undefined"&&CT.ready&&Array.isArray(CT.symbols)&&CT.symbols.length);
const sourceList=()=>brokerMode()?CT.symbols.map(s=>({k:String(s.symbolName||""),n:String(s.description||s.symbolCategory||"cTrader instrument"),id:String(s.symbolId??""),broker:true})).filter(x=>x.k).sort((a,b)=>a.k.localeCompare(b.k)):SYMS.map(e=>({...e,broker:false}));
function calc(){
  const q=filt?symNorm(inp.value):"",L=sourceList();
  items=q?L.filter(e=>symNorm([e.k,e.n,...(e.al||[]),e.id].join(" ")).includes(q)):L;
  if(q&&!items.length&&!brokerMode()){const c=symCanon(inp.value);if(c){const e=symEntry(c);if(e)items=[{...e,broker:false}]}}
}
function render(){
  const q=filt?symNorm(inp.value):"",none=q&&!items.length,L=items;
  const hint=brokerMode()?`<div class="sn qt-symbol-hint">${L.length} broker symbols · Search by symbol name</div>`:"";
  dd.innerHTML=(none?`<div class="sn">Không tìm thấy mã “${esc(inp.value)}” trong danh sách broker.</div>`:hint)
    +L.slice(0,1200).map((e,i)=>`<div class="so${e.k===C.sym?" on":""}${i===hi?" hi":""}" role="option" aria-selected="${e.k===C.sym}" data-k="${esc(e.k)}"${e.broker?' data-broker="1"':''}><b>${esc(e.k)}</b><span>${esc(e.n||"")}</span><small>${e.broker?"ID "+esc(e.id):"COMMON"}</small></div>`).join("");
  const h=dd.querySelector(".hi");if(h)h.scrollIntoView({block:"nearest"});
}
function placeDropdown(){
  const r=box.getBoundingClientRect();
  dd.style.position="fixed";dd.style.left=Math.max(8,Math.min(r.left,innerWidth-300))+"px";dd.style.top=(r.bottom+6)+"px";
  dd.style.width=Math.max(290,Math.min(420,r.width+170))+"px";
}
function open(){calc();isOpen=true;box.classList.add("open");inp.setAttribute("aria-expanded","true");placeDropdown();render()}
function hide(){isOpen=false;box.classList.remove("open");inp.setAttribute("aria-expanded","false");hi=-1}
function commit(k){
  hide();picking=false;clearTimeout(pT);
  if(!k){inp.value=C.sym;return}
  const broker=brokerMode()?CT.symbols.find(x=>String(x.symbolName)===String(k)):null;
  const value=broker?String(broker.symbolName):(symCanon(k)||k);
  inp.value=value;
  if(value!==C.sym){C.sym=value;sv("tp_sym",value);$("bid").textContent=$("ask").textContent="–";try{window.qtMultiChartPrimarySymbolChange?.(value)}catch(e){console.warn("multi-chart symbol sync",e)}loadM1()}
  try{inp.blur()}catch(e){}
}
function visible(){return items}
inp.addEventListener("focus",()=>{filt=false;try{inp.select()}catch(e){}open()});
inp.addEventListener("click",()=>{if(!isOpen){filt=false;open()}});
inp.addEventListener("input",()=>{filt=true;open();hi=items.length?0:-1;render()});
inp.addEventListener("keydown",e=>{
  if(e.key==="ArrowDown"||e.key==="ArrowUp"){e.preventDefault();if(!isOpen){filt=false;open()}const n=visible().length;if(!n)return;hi=(hi+(e.key==="ArrowDown"?1:-1)+n)%n;render()}
  else if(e.key==="Enter"){e.preventDefault();const v=visible();commit(isOpen&&hi>=0&&v[hi]?v[hi].k:symCanon(inp.value))}
  else if(e.key==="Escape"){e.stopPropagation();commit(null)}
});
inp.addEventListener("blur",()=>{if(picking)return;setTimeout(()=>{if(picking||document.activeElement===inp)return;commit(symCanon(inp.value))},0)});
dd.addEventListener("pointerdown",e=>{if(e.target.closest(".so")){picking=true;clearTimeout(pT);pT=setTimeout(()=>{picking=false},800);if(e.pointerType!=="touch")e.preventDefault()}});
dd.addEventListener("click",e=>{const o=e.target.closest(".so");if(o)commit(o.dataset.k)});
document.addEventListener("pointerdown",e=>{if(isOpen&&!box.contains(e.target)){picking=false;commit(symCanon(inp.value))}},true);
window.addEventListener("ctrader:symbols",()=>{if(isOpen)open();else if(brokerMode()&&inp.value===C.sym)inp.value=C.sym});
window.addEventListener("resize",()=>{if(isOpen)placeDropdown()});
box.closest(".qt-toolbar")?.addEventListener("scroll",()=>{if(isOpen)placeDropdown()},{passive:true});
inp.value=C.sym;
})();

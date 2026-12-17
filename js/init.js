/* QUANT TERMINAL startup: always retain the full-screen chart as the primary view.
   Deep links may open one of the chart overlays without replacing the chart. */
buildTfs();applyTfOpts();applyTz();clk();setTheme();setSide();
{
  const hv=(location.hash||"").slice(1);
  const v0=["ind","cs","conn"].includes(hv)?hv:"chart";
  show(v0);
}
loadM1();
setInterval(poll,250);
setInterval(clk,1000);
requestAnimationFrame(()=>requestAnimationFrame(()=>document.body.classList.remove("nt")));

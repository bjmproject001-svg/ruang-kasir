/* POSTLY V9 — purposeful header controls and scroll-enter chart motion */
(function(){
  const css=document.createElement('style');
  css.textContent=`
  .hamb{width:42px;height:42px;min-width:42px;padding:0;border:1px solid #dcebe1;border-radius:14px;background:linear-gradient(145deg,#f5fbf7,#eaf6ee);color:#176b46;display:none;align-items:center;justify-content:center;box-shadow:0 3px 10px rgba(24,101,62,.07);transition:background .2s,border-color .2s,box-shadow .2s,transform .2s}
  .hamb:hover{background:#e3f4e9;border-color:#bfe2ca;box-shadow:0 5px 14px rgba(24,101,62,.12)}
  .hamb:active{transform:scale(.96)}
  .hamb svg{width:22px;height:22px;display:block}
  .top-right .iconbtn{display:grid;place-items:center;border:1px solid #e5eee8;background:#f7faf8;color:#527362;transition:background .2s,border-color .2s,transform .2s}
  .top-right .iconbtn:hover{background:#eaf7ef;border-color:#cfe8d8;transform:translateY(-1px)}
  .top-right .iconbtn svg{width:19px;height:19px;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}
  .rk-notify .dot{width:8px;height:8px;right:7px;top:6px;box-shadow:0 0 0 2px #f7faf8}
  .chart{overflow:hidden}
  .chart .bar{animation:none!important;transform:scaleY(0);transform-origin:bottom;will-change:transform}
  .chart.rk-chart-play .bar{transform:scaleY(1)}
  @media(max-width:760px){.hamb{display:inline-flex}.top-left{gap:10px}.topbar{padding:0 14px}.top-right{gap:7px}.top-right .iconbtn{width:36px;height:36px}}
  @media(prefers-reduced-motion:reduce){.chart .bar{transform:scaleY(1)!important;transition:none!important}}
  `;
  document.head.appendChild(css);
  const menu=document.querySelector('.hamb');
  if(menu){menu.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>';menu.setAttribute('aria-label','Buka menu');}
  const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function bindChart(){
    document.querySelectorAll('#view .chart').forEach(chart=>{
      if(chart.dataset.rkScrollBound)return;
      chart.dataset.rkScrollBound='1';
      const bars=chart.querySelectorAll('.bar');
      if(reduced){bars.forEach(b=>b.style.transform='scaleY(1)');return;}
      if(!('IntersectionObserver' in window)){bars.forEach(b=>b.style.transform='scaleY(1)');return;}
      const io=new IntersectionObserver(entries=>entries.forEach(entry=>{
        if(entry.isIntersecting){
          const items=[...bars];
          if(window.gsap){gsap.killTweensOf(items);gsap.fromTo(items,{scaleY:.03},{scaleY:1,duration:.85,stagger:.075,ease:'back.out(1.35)',transformOrigin:'bottom'});}
          else items.forEach((bar,i)=>{bar.style.transition=`transform .75s cubic-bezier(.2,.8,.2,1) ${i*65}ms`;bar.style.transform='scaleY(1)'});
          io.unobserve(chart);
        }
      }),{threshold:.28});
      io.observe(chart);
    });
  }
  const prior=window.render;
  if(typeof prior==='function')window.render=function(){prior();requestAnimationFrame(bindChart)};
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',bindChart);else bindChart();
})();

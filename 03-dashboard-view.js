(function(){
 const side=document.getElementById('sidebar'),veil=document.getElementById('veil'),hamb=document.querySelector('.hamb');
 if(!side||!veil||!hamb)return;
 function openDrawer(){side.classList.add('open');veil.classList.add('show');hamb.setAttribute('aria-expanded','true');hamb.setAttribute('aria-label','Tutup navigasi');document.body.style.overflow='hidden';}
 function closeDrawer(){side.classList.remove('open');veil.classList.remove('show');hamb.setAttribute('aria-expanded','false');hamb.setAttribute('aria-label','Buka navigasi');document.body.style.overflow='';}
 window.toggleNav=function(){side.classList.contains('open')?closeDrawer():openDrawer()};
 veil.onclick=closeDrawer;document.addEventListener('keydown',e=>{if(e.key==='Escape')closeDrawer()});
 side.addEventListener('click',e=>{if(e.target.closest('.navitem'))closeDrawer()});
 window.addEventListener('resize',()=>{if(innerWidth>760)closeDrawer()},{passive:true});
})();

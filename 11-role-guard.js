/* Postly v38 — role-aware navigation guard. Backend/RLS is the security boundary. */
(function(w,d){
 'use strict';
 const $=s=>d.querySelector(s);
 const policy={
  Owner:['*'],
  Admin:['dashboard','products','pos','transactions','categories','inventory','mutations','shifts','cashflow','expenses','suppliers','purchases','returns','employees','attendance','leave','reports','audit','settings','receipt','online-orders'],
  Kasir:['dashboard','pos','transactions','shifts','cashflow','attendance','leave','online-orders']
 };
 const session=()=>{try{return JSON.parse(RKStore.get('rk_access_session')||'null')}catch(_){return null}};
 const role=()=>session()?.role||'';
 const can=id=>(policy[role()]||[]).includes('*')||(policy[role()]||[]).includes(id);
 const denied=()=>{if(typeof w.toast==='function')w.toast('Akses ditolak. Peran '+(role()||'akun ini')+' tidak memiliki izin.');};
 const routeForAction={
  productModal:'products',rkEditProduct:'products',rkDeleteProduct:'products',deleteProduct:'products',
  rkAddCategory:'categories',rkEditCategory:'categories',rkDeleteCategory:'categories',categoryModal:'categories',
  editStock:'inventory',supplierModal:'suppliers',purchaseModal:'purchases',payPurchase:'purchases',receivePurchase:'purchases',returnModal:'returns',
  rkSettings:'settings',rkReports:'reports',rkExport:'reports',rkInviteMember:'employees',rkRemoveMember:'employees',
  rkAttendanceModal:'attendance',rk26AttendanceModal:'attendance',rk26LeaveModal:'leave',rk26DecideLeave:'leave',rkOpenShift:'shifts',rkCloseShift:'shifts',rkShiftCashFlow:'cashflow'
 };
 function filterNav(){
  const nav=$('#nav');if(!nav)return;
  nav.querySelectorAll('.navitem').forEach(btn=>{const m=btn.getAttribute('onclick')?.match(/go\(['"]([^'"]+)/);if(!m)return;const ok=can(m[1]);btn.hidden=!ok;btn.setAttribute('aria-hidden',String(!ok));});
  nav.querySelectorAll('.navlabel').forEach(label=>{let node=label.nextElementSibling,has=false;while(node&&!node.classList.contains('navlabel')){if(node.classList.contains('navitem')&&!node.hidden)has=true;node=node.nextElementSibling;}label.hidden=!has;});
 }
 if(typeof w.go==='function'){const old=w.go;w.go=function(id){if(!can(id)){denied();return;}w.__rkCurrentPage=id;return old(id)}}
 if(typeof w.render==='function'){const old=w.render;w.render=function(){const id=w.__rkCurrentPage||'';if(id&&!can(id)){denied();return;}const out=old();filterNav();return out}}
 Object.entries(routeForAction).forEach(([name,id])=>{const fn=w[name];if(typeof fn==='function')w[name]=function(...args){if(!can(id)){denied();return;}return fn.apply(this,args)}});
 if(typeof w.genericAction==='function'){const old=w.genericAction;w.genericAction=function(id,...args){if(!can(id)){denied();return;}return old.call(this,id,...args)}}
 if(typeof w.buildNav==='function'){const old=w.buildNav;w.buildNav=function(...args){const result=old.apply(this,args);filterNav();return result}}
 const s=session();if(s&&policy[s.role]){w.__rkCurrentPage='dashboard';setTimeout(()=>{filterNav();w.rkApplyRole?.()},0)}
 w.RKRoleGuard={can,role,filterNav};
})(window,document);

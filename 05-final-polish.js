/* Version 12: module pages now have a consistent information hierarchy and a native role popover. */
(function(){
 const moduleIcons={categories:'▦',inventory:'▤',mutations:'⇅',shifts:'◷',cashflow:'↔',expenses:'−',suppliers:'▣',purchases:'▧',returns:'↶',employees:'♙',permissions:'◇',attendance:'◷',leave:'▱',audit:'≡',subscription:'▤',receipt:'▤'};
 const moduleSummaries={
  categories:()=>[['Kategori',rkData('categories').length],['Produk',products.length],['Belum dikategorikan',products.filter(p=>!p.category).length]],
  inventory:()=>[['Total produk',products.length],['Stok tersedia',products.reduce((s,p)=>s+Number(p.stock||0),0)],['Stok menipis',products.filter(p=>Number(p.stock||0)<=5).length]],
  mutations:()=>[['Mutasi tercatat',rkData('mutations').length],['Stok masuk',rkData('mutations').filter(x=>x.kind==='Stok masuk').length],['Stok keluar',rkData('mutations').filter(x=>x.kind==='Stok keluar').length]],
  shifts:()=>{let a=JSON.parse(RKStore.get('rk_active_shift')||'null');return [['Status shift',a?'Aktif':'Tidak aktif'],['Riwayat shift',rkData('shift_history').length],['Kas awal',a?money(a.opening):money(0)]]},
  cashflow:()=>[['Catatan kas',rkData('cashflow').length],['Kas masuk',money(rkData('cashflow').filter(x=>x.kind==='Kas masuk').reduce((s,x)=>s+Number(x.amount||0),0))],['Kas keluar',money(rkData('cashflow').filter(x=>x.kind==='Kas keluar').reduce((s,x)=>s+Number(x.amount||0),0))]],
  expenses:()=>[['Catatan biaya',rkData('expenses').length],['Total pengeluaran',money(rkData('expenses').reduce((s,x)=>s+Number(x.amount||0),0))],['Kategori biaya',new Set(rkData('expenses').map(x=>x.category)).size]],
  suppliers:()=>[['Supplier',rkData('suppliers').length],['Memiliki nomor telepon',rkData('suppliers').filter(x=>x.phone).length],['Data tersimpan','Lokal']],
  purchases:()=>[['Pembelian',rkData('purchases').length],['Total pembelian',money(rkData('purchases').reduce((s,x)=>s+Number(x.amount||0),0))],['Belum lunas',rkData('purchases').filter(x=>x.status!=='Lunas').length]],
  returns:()=>[['Retur tercatat',rkData('returns').length],['Retur penjualan',rkData('returns').filter(x=>x.kind==='Retur penjualan').length],['Retur pembelian',rkData('returns').filter(x=>x.kind==='Retur pembelian').length]],
  employees:()=>[['Karyawan',rkData('employees').length],['Aktif',rkData('employees').filter(x=>x.status==='Aktif').length],['Nonaktif',rkData('employees').filter(x=>x.status==='Nonaktif').length]],
  permissions:()=>[['Peran tersedia',3],['Pengguna dengan catatan',rkData('permissions').length],['Mode','Demo']],
  attendance:()=>[['Catatan absensi',rkData('attendance').length],['Masuk',rkData('attendance').filter(x=>x.kind==='Masuk').length],['Pulang',rkData('attendance').filter(x=>x.kind==='Pulang').length]],
  leave:()=>[['Pengajuan',rkData('leave').length],['Menunggu keputusan',rkData('leave').filter(x=>!x.status||x.status==='Menunggu').length],['Disetujui',rkData('leave').filter(x=>x.status==='Disetujui').length]],
  audit:()=>[['Aktivitas tercatat',rkData('audit').length],['Hari ini',rkData('audit').filter(x=>(x.createdAt||'').includes(new Date().toLocaleDateString('id-ID'))).length],['Sumber','Perangkat ini']]
 };
 const originalGeneric=genericPage;
 genericPage=function(id){
  if(!rkModules[id])return originalGeneric(id);
  const m=rkModules[id],rows=(id==='inventory'?products:rkData(id==='mutations'?'mutations':id));
  const action=m.fields?`<button class="btn primary" onclick="rkAdd('${id}')">＋ Tambah Data</button>`:`<button class="btn soft" onclick="rkExport('${id}')">Ekspor CSV</button>`;
  const summary=(moduleSummaries[id]||(()=>[['Jumlah data',rows.length],['Status','Tersimpan'],['Penyimpanan','Lokal']]))();
  const kpis=summary.map(x=>`<div class="module-kpi"><span>${x[0]}</span><strong>${x[1]}</strong></div>`).join('');
  const empty=rows.length?rkTable(id):`<div class="module-empty"><div class="empty-art">${moduleIcons[id]||'▦'}</div><h3>Belum ada ${m.title.toLowerCase()}</h3><p>${m.desc} Data yang ditambahkan akan tampil dalam daftar ini.</p>${m.fields?`<button class="btn soft" onclick="rkAdd('${id}')">Tambah data pertama</button>`:''}</div>`;
  return `${pageHead(m.title,m.desc,action)}<div class="module-intro"><div class="intro-copy"><div class="module-symbol">${moduleIcons[id]||'▦'}</div><div><b>Ringkasan ${m.title}</b><p>Informasi operasional workspace bisnis.</p></div></div><span class="badge">Workspace</span></div><div class="module-kpis">${kpis}</div><div class="toolbar"><input class="search" style="display:block;width:min(280px,100%)" placeholder="Cari ${m.title.toLowerCase()}..." oninput="filterRows(this.value,'rktable')"><button class="btn ghost" onclick="rkExport('${id}')">Ekspor CSV</button></div><div class="card module-table-card" id="rktable"><div class="module-table-head"><div><h3>Daftar ${m.title}</h3><p>${rows.length} data tercatat</p></div><span class="muted" style="font-size:10px">Diperbarui saat data disimpan</span></div>${empty}</div>`;
 };
 // Rebuild profile selector as an application-styled popover instead of the browser's native select.
 rkApplyRole=function(){
  const u=rkUser();let slot=document.getElementById('rk-user-control');
  if(!slot){slot=document.createElement('div');slot.id='rk-user-control';document.querySelector('.top-right')?.appendChild(slot)}
  const initials=(u.name||'RK').split(/\s+/).slice(0,2).map(x=>x[0]).join('').toUpperCase();
  slot.className='rk-role-wrap';slot.innerHTML=`<button class="rk-role-trigger" type="button" aria-expanded="false" onclick="rkToggleRoleMenu()"><span class="rk-role-avatar">${initials}</span><span class="rk-role-meta"><b>${u.role}</b><small>${u.name}</small></span><svg viewBox="0 0 16 16"><path d="m3 6 5 5 5-5"/></svg></button><div class="rk-role-menu" id="rk-role-menu"><div class="rk-role-menu-label">Ganti tampilan peran</div>${['Owner','Admin','Kasir'].map(role=>`<button type="button" class="rk-role-option ${u.role===role?'active':''}" onclick="rkSwitchProfile('${role}')"><span class="role-dot"></span><span><b>${role}</b><small>${({Owner:'Pemilik usaha',Admin:'Pengelola operasional',Kasir:'Petugas transaksi'})[role]}</small></span>${u.role===role?'<span class="role-check">✓</span>':''}</button>`).join('')}</div>`;
  buildNav();if(!rkAllowed(current)){current='dashboard';const c=document.getElementById('crumb');if(c)c.textContent='Dashboard'}
 };
 window.rkToggleRoleMenu=function(){const menu=document.getElementById('rk-role-menu'),trigger=document.querySelector('.rk-role-trigger');if(!menu)return;menu.classList.toggle('open');trigger?.setAttribute('aria-expanded',menu.classList.contains('open')?'true':'false')};
 document.addEventListener('click',e=>{if(!e.target.closest('.rk-role-wrap')){document.getElementById('rk-role-menu')?.classList.remove('open');document.querySelector('.rk-role-trigger')?.setAttribute('aria-expanded','false')}});
 const priorRender=render;render=function(){priorRender();rkApplyRole()};
 render();
})();

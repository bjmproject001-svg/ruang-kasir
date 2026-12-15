/* POSTLY v24 — Sales returns linked to POS transactions.
   Demo/local data only. Production authorization and atomic stock/refund writes belong on the server. */
(function(w,d){
 'use strict';
 const $=s=>d.querySelector(s);
 const parse=(key, fallback=[])=>{try{return JSON.parse(RKStore.get(key)||JSON.stringify(fallback))}catch(_){return fallback}};
 const save=(key,val)=>RKStore.set(key,JSON.stringify(val));
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const num=v=>Math.max(0,Number(v)||0);
 const role=()=>{try{return JSON.parse(RKStore.get('rk_access_session')||'{}').role||''}catch(_){return ''}};
 const allowed=()=>['Owner','Admin'].includes(role());
 const deny=()=>w.toast('Akses ditolak. Retur penjualan hanya tersedia untuk Owner dan Admin.');
 const rows=()=>parse('rk_mod_returns');
 const returnedFor=(trxId,productId)=>rows().filter(r=>r.kind==='Retur penjualan'&&r.transactionId===trxId).reduce((s,r)=>s+(r.items||[]).filter(i=>String(i.productId)===String(productId)).reduce((a,i)=>a+num(i.qty),0),0);
 const dateNow=()=>new Date().toISOString();
 const productName=id=>products.find(p=>String(p.id)===String(id))?.name||'Produk';
 function page(){
  const all=rows(),sales=all.filter(x=>x.kind==='Retur penjualan'),purchases=all.filter(x=>x.kind==='Retur pembelian');
  const refunded=sales.reduce((s,r)=>s+num(r.amount),0);
  return `${pageHead('Retur','Kelola retur pembelian dan penjualan. Retur penjualan terhubung ke transaksi POS.',`<button class="btn primary" onclick="rkCreateSalesReturn()">Buat Retur Penjualan</button>`)}
   <div class="module-kpis"><div class="module-kpi"><span>Total retur</span><strong>${all.length}</strong></div><div class="module-kpi"><span>Retur penjualan</span><strong>${sales.length}</strong></div><div class="module-kpi"><span>Retur pembelian</span><strong>${purchases.length}</strong></div><div class="module-kpi"><span>Nilai pengembalian</span><strong>${money(refunded)}</strong></div></div>
   <div class="toolbar"><input class="search" style="display:block;width:min(280px,100%)" placeholder="Cari ID retur / transaksi..." oninput="filterRows(this.value,'rk-v24-returns')"><button class="btn ghost" onclick="rkExport('returns')">Ekspor CSV</button></div>
   <div class="card module-table-card" id="rk-v24-returns"><div class="module-table-head"><div><h3>Riwayat Retur</h3><p>${all.length} catatan retur tersimpan</p></div></div>
   ${all.length?`<div class="tablewrap"><table><thead><tr><th>ID RETUR</th><th>JENIS</th><th>REFERENSI</th><th>BARANG</th><th>NILAI</th><th>PENGEMBALIAN</th><th>TANGGAL</th></tr></thead><tbody>${all.map(r=>`<tr><td><b>${esc(r.id)}</b></td><td>${esc(r.kind)}</td><td>${esc(r.transactionId||r.reference||r.purchaseId||'—')}</td><td>${esc((r.items||[]).map(i=>`${i.name} × ${i.qty}`).join(', ')||r.productName||'—')}</td><td><b>${money(r.amount||0)}</b></td><td><span class="badge">${esc(r.refundMethod||'—')}</span></td><td>${esc(r.createdAt?new Date(r.createdAt).toLocaleString('id-ID'):'—')}</td></tr>`).join('')}</tbody></table></div>`:emptyState('','Belum ada retur','Retur pembelian dan retur penjualan akan muncul di sini.')}</div>`;
 }
 function createModal(){
  if(!allowed())return deny();
  const tx=transactions.filter(t=>Array.isArray(t.items)&&t.items.length);
  if(!tx.length){w.toast('Belum ada transaksi POS yang dapat diretur');return}
  const opts=tx.slice().reverse().map(t=>`<option value="${esc(t.id)}">${esc(t.id)} · ${esc(t.date||'')} · ${money(t.total)}</option>`).join('');
  openModal('Buat Retur Penjualan',`<form id="rk-v24-sales-return-form">
   <div class="field"><label>Transaksi asal</label><select name="transactionId" id="rk-v24-transaction" required onchange="rkSalesReturnLoadItems()"><option value="">Pilih transaksi</option>${opts}</select></div>
   <div id="rk-v24-return-lines"><div class="muted">Pilih transaksi untuk melihat barang yang dapat diretur.</div></div>
   <div class="field"><label>Alasan retur</label><select name="reason" required><option value="">Pilih alasan</option><option>Barang rusak</option><option>Barang tidak sesuai</option><option>Jumlah tidak sesuai</option><option>Pembatalan pembelian</option><option>Lainnya</option></select></div>
   <div class="field"><label>Catatan tambahan</label><textarea name="note" rows="2" placeholder="Opsional"></textarea></div>
   <div class="field"><label>Metode pengembalian dana</label><select name="refundMethod"><option>Tunai</option><option>Transfer Bank</option><option>QRIS</option><option>Saldo / Kredit Toko</option></select></div>
   <label class="rk-v24-check"><input type="checkbox" name="restock" checked> Barang layak jual kembali — masukkan ke stok</label>
   <div class="rk-v24-refund-total"><span>Estimasi pengembalian</span><strong id="rk-v24-refund-total">Rp0</strong></div>
   <p class="muted rk-v24-hint">Nilai pengembalian dihitung proporsional terhadap total transaksi, termasuk diskon dan pajak. Pastikan barang dan metode pengembalian sudah diperiksa.</p>
   <button class="btn primary" style="width:100%;justify-content:center">Proses Retur</button></form>`,processReturn);
 }
 function loadItems(){
  const id=$('#rk-v24-transaction')?.value,host=$('#rk-v24-return-lines');if(!host)return;
  const t=transactions.find(x=>String(x.id)===String(id));if(!t){host.innerHTML='<div class="muted">Pilih transaksi untuk melihat barang.</div>';updateEstimate();return}
  host.innerHTML=`<div class="rk-v24-lines"><div class="rk-v24-linehead"><b>Barang transaksi</b><small>Isi jumlah yang dikembalikan</small></div>${t.items.map((item,index)=>{const done=returnedFor(t.id,item.id),max=Math.max(0,num(item.qty)-done);return `<div class="rk-v24-item"><div><b>${esc(item.name)}</b><small>${money(item.price)} / unit · terjual ${num(item.qty)} · sudah diretur ${done}</small></div><label>Qty<input type="number" name="returnQty_${index}" data-index="${index}" min="0" max="${max}" value="0" ${max===0?'disabled':''} oninput="rkSalesReturnEstimate()"></label></div>`}).join('')}</div>`;
  host.querySelectorAll('input[type=number]').forEach(input=>input.addEventListener('change',()=>{const max=Number(input.max)||0;input.value=Math.min(max,Math.max(0,Number(input.value)||0));updateEstimate()}));updateEstimate();
 }
 function estimate(){
  const id=$('#rk-v24-transaction')?.value,t=transactions.find(x=>String(x.id)===String(id));if(!t)return 0;
  const f=$('#rk-v24-sales-return-form');if(!f)return 0;let gross=0;
  t.items.forEach((item,i)=>{const qty=num(f.querySelector(`[name="returnQty_${i}"]`)?.value);gross+=num(item.price)*qty});
  const originalGross=t.items.reduce((s,x)=>s+num(x.price)*num(x.qty),0);return originalGross?Math.round(gross*(num(t.total)/originalGross)):0;
 }
 function updateEstimate(){const el=$('#rk-v24-refund-total');if(el)el.textContent=money(estimate())}
 function processReturn(){
  if(!allowed())return deny();
  const form=$('#rk-v24-sales-return-form');if(!form)return;const fd=new FormData(form),id=fd.get('transactionId'),t=transactions.find(x=>String(x.id)===String(id));
  if(!t)return w.toast('Pilih transaksi yang valid');
  const items=[];t.items.forEach((item,i)=>{const qty=num(fd.get(`returnQty_${i}`));if(!qty)return;const max=num(item.qty)-returnedFor(t.id,item.id);if(qty>max){items.push({invalid:true,name:item.name});return}items.push({productId:item.id,name:item.name,qty,price:num(item.price)})});
  if(items.some(x=>x.invalid))return w.toast('Jumlah retur melebihi sisa barang yang dapat diretur');
  if(!items.length)return w.toast('Masukkan minimal satu barang yang diretur');
  const originalGross=t.items.reduce((s,x)=>s+num(x.price)*num(x.qty),0),gross=items.reduce((s,x)=>s+x.price*x.qty,0),amount=originalGross?Math.round(gross*(num(t.total)/originalGross)):0;
  if(!amount)return w.toast('Nilai pengembalian tidak valid');
  const restock=fd.get('restock')==='on',now=dateNow(),record={id:'RET-'+String(Date.now()).slice(-8),kind:'Retur penjualan',transactionId:t.id,reference:t.id,items,qty:items.reduce((s,x)=>s+x.qty,0),amount,reason:fd.get('reason'),note:fd.get('note').trim(),refundMethod:fd.get('refundMethod'),restocked:restock,status:'Selesai',createdAt:now,cashier:parse('rk_access_session',{})?.email||'Demo'};
  // Validate all stock targets before changing any product.
  const stockUpdates=[];if(restock){for(const item of items){const p=products.find(x=>String(x.id)===String(item.productId));if(!p)throw new Error('Produk '+item.name+' tidak ditemukan; retur dibatalkan');stockUpdates.push({p,item,before:num(p.stock)})}}
  try{
   if(restock){stockUpdates.forEach(({p,item,before})=>{p.stock=before+item.qty});save('rk_products',products);const logs=parse('rk_mod_mutations');stockUpdates.forEach(({p,item,before})=>logs.unshift({id:'MUT-'+Date.now()+'-'+item.productId,kind:'Stok masuk',product:item.productId,productName:p.name,qty:item.qty,before,after:p.stock,reference:record.id,note:'Retur penjualan · barang layak jual',createdAt:new Date().toLocaleString('id-ID')}));save('rk_mod_mutations',logs)}
   const all=rows();all.unshift(record);save('rk_mod_returns',all);
   t.refundedTotal=num(t.refundedTotal)+amount;t.returnStatus=t.refundedTotal>=num(t.total)?'Diretur penuh':'Diretur sebagian';save('rk_transactions',transactions);
   if(record.refundMethod==='Tunai'){const active=parse('rk_active_shift',null);if(active){active.refunds=num(active.refunds)+amount;RKStore.set('rk_active_shift',JSON.stringify(active))}const cash=parse('rk_mod_cashflow');cash.unshift({id:'CASH-'+Date.now(),kind:'Kas keluar',category:'Pengembalian dana retur',amount,reference:record.id,note:'Pengembalian transaksi '+t.id,shiftId:active?.id||null,createdAt:now});save('rk_mod_cashflow',cash)}
   const audit=parse('rk_mod_audit');audit.unshift({id:'LOG-'+Date.now(),name:'Retur penjualan diproses',note:`${record.id} · ${t.id} · ${money(amount)}`,createdAt:new Date().toLocaleString('id-ID')});save('rk_mod_audit',audit);
   closeModal();render();w.toast('Retur berhasil diproses · '+money(amount)+' dikembalikan');
  }catch(err){w.toast(err.message||'Retur gagal diproses')}
 }
 const previousGeneric=w.genericPage;w.genericPage=function(id){if(id==='returns')return page();return previousGeneric.call(this,id)};
 w.rkCreateSalesReturn=createModal;w.rkSalesReturnLoadItems=loadItems;w.rkSalesReturnEstimate=updateEstimate;
 if(['Owner','Admin'].includes(role())&&w.__rkCurrentPage==='returns')w.render();
})(window,document);

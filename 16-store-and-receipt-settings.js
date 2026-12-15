/* v28 — Store identity, tax preferences and thermal receipt configuration (demo/local adapter). */
(function(w,d){
 'use strict';
 const KEY='rk_settings';
 const $=s=>d.querySelector(s);
 const read=()=>{try{return JSON.parse(RKStore.get(KEY)||'{}')}catch(_){return {}}};
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const can=id=>typeof w.rkAllowed!=='function'||w.rkAllowed(id);
 const moneyLocal=v=>typeof w.money==='function'?w.money(Number(v||0)):'Rp '+Number(v||0).toLocaleString('id-ID');
 const oldGeneric=w.genericPage;
 function settingsPage(){
  if(!can('settings'))return '<div class="card panel">Akses tidak diizinkan.</div>';
  const c=read();
  return `${pageHead('Pengaturan Toko','Identitas usaha, informasi kontak, pajak, dan preferensi transaksi.')}
  <div class="rk-settings-grid">
   <section class="card panel"><div class="panelhead"><div><h3>Identitas toko</h3><p>Informasi yang tampil pada struk pelanggan.</p></div></div>
    <form id="rk-v28-settings-form">
     <div class="field"><label>Nama toko *</label><input name="store" required maxlength="90" value="${esc(c.store||'Postly')}"></div>
     <div class="field"><label>Tagline</label><input name="tagline" maxlength="120" value="${esc(c.tagline||'')}"></div>
     <div class="field"><label>Alamat toko</label><textarea name="address" rows="2" maxlength="240">${esc(c.address||'')}</textarea></div>
     <div class="grid two"><div class="field"><label>Nomor telepon</label><input name="phone" type="tel" maxlength="30" value="${esc(c.phone||'')}"></div><div class="field"><label>Email toko</label><input name="email" type="email" maxlength="100" value="${esc(c.email||'')}"></div></div>
     <div class="field"><label>Logo toko</label><input name="logoFile" type="file" accept="image/png,image/jpeg,image/webp"><small class="muted">Logo akan diperkecil untuk demo lokal. Maksimal file 4 MB.</small><div class="rk-logo-preview">${c.logo?`<img src="${c.logo}" alt="Logo toko">`:'Belum ada logo'}</div><label class="rk-check"><input type="checkbox" name="removeLogo"> Hapus logo saat disimpan</label></div>
     <div class="grid two"><div class="field"><label>Mata uang</label><select name="currency"><option value="IDR" ${(!c.currency||c.currency==='IDR')?'selected':''}>IDR — Rupiah</option><option value="USD" ${c.currency==='USD'?'selected':''}>USD — Dollar</option></select></div><div class="field"><label>Zona waktu</label><select name="timezone"><option value="Asia/Jakarta" ${(!c.timezone||c.timezone==='Asia/Jakarta')?'selected':''}>WIB — Jakarta</option><option value="Asia/Makassar" ${c.timezone==='Asia/Makassar'?'selected':''}>WITA — Makassar</option><option value="Asia/Jayapura" ${c.timezone==='Asia/Jayapura'?'selected':''}>WIT — Jayapura</option></select></div></div>
     <div class="grid two"><div class="field"><label>Pajak (%)</label><input name="tax" type="number" min="0" max="100" step="0.01" value="${Number(c.tax||0)}"></div><div class="field"><label>Diskon default (%)</label><input name="discount" type="number" min="0" max="100" step="0.01" value="${Number(c.discount||0)}"></div></div>
     <div class="field"><label>Catatan footer struk</label><textarea name="footer" rows="2" maxlength="180">${esc(c.footer||'Terima kasih telah berbelanja.')}</textarea></div>
     <button class="btn primary" type="submit">Simpan Pengaturan Toko</button>
    </form>
   </section>
   <section class="card panel"><div class="panelhead"><div><h3>Pratinjau identitas</h3><p>Contoh informasi toko pada struk.</p></div></div><div class="rk-store-preview"><div class="rk-preview-logo">${c.logo?`<img src="${c.logo}" alt="Logo">`:''}</div><h2>${esc(c.store||'Postly')}</h2><p>${esc(c.tagline||'')}</p><p>${esc(c.address||'Alamat toko belum diisi')}</p><p>${esc(c.phone||'')}</p><p>${esc(c.email||'')}</p><hr><small>Pajak ${Number(c.tax||0)}% · Diskon default ${Number(c.discount||0)}%</small></div><div class="rk-note">Pengaturan tersimpan pada perangkat ini melalui RKStore. Integrasi database belum diaktifkan.</div></section>
  </div>`;
 }
 function receiptPage(){
  if(!can('receipt'))return '<div class="card panel">Akses tidak diizinkan.</div>';
  const c=read();
  return `${pageHead('Struk & Printer','Atur ukuran kertas thermal dan tampilan struk.')}
   <div class="rk-settings-grid"><section class="card panel"><h3>Preferensi cetak</h3><form id="rk-v28-receipt-form">
    <div class="field"><label>Lebar kertas</label><select name="receipt"><option ${c.receipt==='58 mm'?'selected':''}>58 mm</option><option ${(!c.receipt||c.receipt==='80 mm')?'selected':''}>80 mm</option></select></div>
    <div class="field"><label>Ukuran teks</label><select name="receiptFont"><option value="compact" ${c.receiptFont==='compact'?'selected':''}>Ringkas</option><option value="normal" ${(!c.receiptFont||c.receiptFont==='normal')?'selected':''}>Normal</option><option value="large" ${c.receiptFont==='large'?'selected':''}>Besar</option></select></div>
    <label class="rk-check"><input type="checkbox" name="showLogo" ${c.showLogo===false?'':'checked'}> Tampilkan logo pada struk</label>
    <label class="rk-check"><input type="checkbox" name="showAddress" ${c.showAddress===false?'':'checked'}> Tampilkan alamat dan kontak</label>
    <label class="rk-check"><input type="checkbox" name="showCashier" ${c.showCashier===false?'':'checked'}> Tampilkan nama kasir</label>
    <label class="rk-check"><input type="checkbox" name="autoPrint"> Buka dialog cetak otomatis setelah transaksi</label>
    <button class="btn primary" type="submit">Simpan Preferensi Struk</button>
   </form><div class="rk-note">Printer thermal menggunakan dialog cetak browser. Pemilihan printer dan pemotongan kertas bergantung pada driver/perangkat.</div></section>
   <section class="card panel"><div class="panelhead"><div><h3>Contoh struk</h3><p>Pratinjau ukuran dan susunan informasi.</p></div></div><div class="rk-receipt-preview" id="rk-v28-receipt-preview" data-width="${c.receipt==='58 mm'?'58':'80'}"><div class="rk-rp-brand">${c.logo&&c.showLogo!==false?`<img src="${c.logo}" alt="Logo">`:''}<b>${esc(c.store||'Postly')}</b></div>${c.showAddress===false?'':`<small>${esc(c.address||'Alamat toko')}<br>${esc(c.phone||'')}</small>`}<hr><small>CONTOH TRANSAKSI · TRX-000001</small><div class="rk-rp-line"><span>Produk contoh × 2</span><b>Rp 20.000</b></div><div class="rk-rp-line"><span>Subtotal</span><b>Rp 20.000</b></div><div class="rk-rp-line"><span>Diskon</span><b>Rp 0</b></div><div class="rk-rp-line"><span>Pajak</span><b>Rp 0</b></div><div class="rk-rp-line total"><span>TOTAL</span><b>Rp 20.000</b></div><hr><small>${esc(c.footer||'Terima kasih telah berbelanja.')}</small></div></section></div>`;
 }
 w.genericPage=function(id){if(id==='settings')return settingsPage();if(id==='receipt')return receiptPage();return oldGeneric(id)};
 function compress(file){return new Promise((resolve,reject)=>{if(!file)return resolve(null);if(file.size>4*1024*1024)return reject(new Error('Logo maksimal 4 MB.'));const img=new Image(),url=URL.createObjectURL(file);img.onload=()=>{const scale=Math.min(1,500/Math.max(img.width,img.height)),canvas=d.createElement('canvas');canvas.width=Math.max(1,Math.round(img.width*scale));canvas.height=Math.max(1,Math.round(img.height*scale));canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);URL.revokeObjectURL(url);resolve(canvas.toDataURL('image/jpeg',.78))};img.onerror=()=>{URL.revokeObjectURL(url);reject(new Error('File logo tidak dapat dibaca.'))};img.src=url})}
 let activePage='dashboard';const priorGo=w.go;if(priorGo)w.go=function(id){activePage=id;return priorGo(id)};
 const priorRender=w.render;
 w.render=function(){priorRender();if(activePage==='settings'){const f=$('#rk-v28-settings-form');if(f)f.onsubmit=async e=>{e.preventDefault();try{const fd=new FormData(f),old=read(),logo=fd.get('removeLogo')==='on'?null:(await compress(fd.get('logoFile')))||old.logo||null;const cfg={...old,store:String(fd.get('store')||'').trim(),tagline:String(fd.get('tagline')||'').trim(),address:String(fd.get('address')||'').trim(),phone:String(fd.get('phone')||'').trim(),email:String(fd.get('email')||'').trim(),logo,currency:fd.get('currency'),timezone:fd.get('timezone'),tax:Number(fd.get('tax')||0),discount:Number(fd.get('discount')||0),footer:String(fd.get('footer')||'').trim()};if(cfg.tax<0||cfg.tax>100||cfg.discount<0||cfg.discount>100)throw new Error('Pajak dan diskon harus di antara 0–100%.');RKStore.set(KEY,JSON.stringify(cfg));w.toast('Pengaturan toko berhasil disimpan');w.render()}catch(err){w.toast(err.message||'Gagal menyimpan pengaturan')}}}
 if(activePage==='receipt'){const f=$('#rk-v28-receipt-form');if(f)f.onsubmit=e=>{e.preventDefault();const fd=new FormData(f),cfg=read();cfg.receipt=fd.get('receipt');cfg.receiptFont=fd.get('receiptFont');cfg.showLogo=fd.get('showLogo')==='on';cfg.showAddress=fd.get('showAddress')==='on';cfg.showCashier=fd.get('showCashier')==='on';cfg.autoPrint=fd.get('autoPrint')==='on';RKStore.set(KEY,JSON.stringify(cfg));w.toast('Preferensi struk berhasil disimpan');w.render()}}
 };
 const previousPrint=w.printReceipt;
 w.printReceipt=function(){const source=$('#receipt');if(!source)return previousPrint?.();const c=read(),width=c.receipt==='58 mm'? '58mm':'80mm',font=c.receiptFont==='compact'?'10px':c.receiptFont==='large'?'13px':'11px';const content=source.innerHTML;const win=w.open('','_blank','width=420,height=700');if(!win){w.toast('Izinkan pop-up untuk mencetak struk.');return}win.document.open();win.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Struk ${esc(c.store||'Postly')}</title><style>@page{size:${width} auto;margin:3mm}*{box-sizing:border-box}body{font-family:Arial,sans-serif;width:${width};max-width:100%;margin:0 auto;padding:2mm;color:#111;font-size:${font};line-height:1.4}.receipt-logo{display:block;max-width:35mm;max-height:18mm;object-fit:contain;margin:0 auto 5px}.totalrow{display:flex;justify-content:space-between;gap:8px;padding:2px 0}.final{font-weight:bold;border-top:1px dashed #777;margin-top:5px;padding-top:6px}.receipt-head{text-align:center;margin-bottom:10px}.receipt-head h2{font-size:1.3em;margin:3px 0}.receipt-foot{text-align:center;margin-top:12px;white-space:pre-wrap}hr{border:0;border-top:1px dashed #777;margin:8px 0}@media screen{body{margin:12px auto;padding:8px;border:1px solid #ddd}}</style></head><body>${c.showLogo!==false&&c.logo?`<img class="receipt-logo" src="${c.logo}" alt="Logo">`:''}<div class="receipt-head"><h2>${esc(c.store||'Postly')}</h2>${c.tagline?`<div>${esc(c.tagline)}</div>`:''}${c.showAddress!==false?`<div>${esc(c.address||'')}</div><div>${esc(c.phone||'')}</div><div>${esc(c.email||'')}</div>`:''}</div>${content}<script>window.onload=()=>setTimeout(()=>window.print(),250)<\/script></body></html>`);win.document.close()};
})(window,document);

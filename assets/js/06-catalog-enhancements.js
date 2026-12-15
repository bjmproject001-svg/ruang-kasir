/* POSTLY V19 — catalog categories and product image workflow */
(function(){
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const categoryKey='rk_categories';
  function categories(){
    let rows=JSON.parse(RKStore.get(categoryKey)||'[]');
    if(!rows.length){
      const names=[...new Set(products.map(p=>p.category).filter(Boolean))];
      rows=names.map((name,i)=>({id:'CAT-'+(i+1),name,description:''}));
      RKStore.set(categoryKey,JSON.stringify(rows));
    }
    return rows;
  }
  function saveCategories(rows){RKStore.set(categoryKey,JSON.stringify(rows))}
  function imageMarkup(p){
    return p.image
      ? `<img class="rk-product-thumb" src="${p.image}" alt="${esc(p.name)}">`
      : `<div class="rk-product-thumb rk-product-placeholder" aria-label="Tidak ada foto"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9" r="1.5"/><path d="m21 15-5-5L5 20"/></svg></div>`;
  }
  async function compressImage(file){
    if(!file || !file.type.startsWith('image/')) return '';
    if(file.size>8*1024*1024) throw new Error('Foto maksimal 8 MB sebelum diproses.');
    const url=URL.createObjectURL(file);
    try{
      const img=await new Promise((resolve,reject)=>{const x=new Image();x.onload=()=>resolve(x);x.onerror=reject;x.src=url});
      const max=720,scale=Math.min(1,max/Math.max(img.width,img.height));
      const canvas=document.createElement('canvas');
      canvas.width=Math.max(1,Math.round(img.width*scale));canvas.height=Math.max(1,Math.round(img.height*scale));
      canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);
      return canvas.toDataURL('image/jpeg',.72);
    } finally {URL.revokeObjectURL(url)}
  }
  function productForm(existing){
    const p=existing||{}, cats=categories();
    const opts=cats.map(c=>`<option value="${esc(c.name)}" ${p.category===c.name?'selected':''}>${esc(c.name)}</option>`).join('');
    return `<form id="rk-product-form">
      <div class="field"><label>Nama produk</label><input name="name" required maxlength="90" value="${esc(p.name||'')}" placeholder="Contoh: Kopi Susu"></div>
      <div class="field"><label>Kategori</label><select name="category" required>${opts}<option value="Umum" ${!p.category||p.category==='Umum'?'selected':''}>Umum</option></select><small class="muted">Kategori dapat dikelola dari menu Kategori Produk.</small></div>
      <div class="grid rk-product-form-grid">
        <div class="field"><label>Harga jual (Rp)</label><input name="price" type="number" min="0" step="1" required value="${Number(p.price||0)}"></div>
        <div class="field"><label>Stok ${existing?'saat ini':'awal'}</label><input name="stock" type="number" min="0" step="1" required value="${Number(p.stock||0)}"></div>
      </div>
      <div class="field"><label>Harga pokok / modal per unit (Rp)</label><input name="costPrice" type="number" min="0" step="1" value="${p.costPrice==null?'':Number(p.costPrice)}" placeholder="Opsional — isi untuk menghitung laba"><small class="muted">Disalin ke item transaksi saat penjualan. Kosong berarti HPP belum diketahui.</small></div>
      <div class="field"><label>Foto produk</label><input id="rk-product-image" name="image" type="file" accept="image/*"><small class="muted">Foto otomatis diperkecil agar penyimpanan browser lebih hemat.</small></div>
      <div class="rk-image-preview" id="rk-image-preview">${p.image?`<img src="${p.image}" alt="Pratinjau foto produk">`:'<span>Pratinjau foto produk</span>'}</div>
      <button class="btn primary" style="width:100%;justify-content:center">${existing?'Simpan Perubahan':'Simpan Produk'}</button>
    </form>`;
  }
  function bindImagePreview(){
    const input=document.getElementById('rk-product-image'),preview=document.getElementById('rk-image-preview');
    if(!input||!preview)return;
    input.addEventListener('change',async()=>{
      const file=input.files?.[0];if(!file)return;
      if(!file.type.startsWith('image/')){toast('Pilih file gambar yang valid');input.value='';return}
      const url=URL.createObjectURL(file);preview.innerHTML=`<img src="${url}" alt="Pratinjau foto produk">`;
    });
  }
  window.productModal=function(){
    openModal('Tambah Produk',productForm(null),async()=>{
      const form=document.getElementById('rk-product-form');if(!form.reportValidity())return;
      const fd=new FormData(form);let image='';
      try{image=await compressImage(fd.get('image'))}catch(e){toast(e.message);return}
      const price=Number(fd.get('price')),stock=Number(fd.get('stock'));
      if(price<0||stock<0){toast('Harga dan stok tidak boleh negatif');return}
      products.push({id:'PRD-'+String(Date.now()).slice(-7),name:fd.get('name').trim(),price,stock,costPrice:fd.get('costPrice')===''?null:Number(fd.get('costPrice')),category:fd.get('category'),image});
      save();closeModal();render();toast('Produk berhasil ditambahkan');
    });
    bindImagePreview();
  };
  window.rkEditProduct=function(index){
    const existing=products[index];if(!existing)return;
    openModal('Edit Produk',productForm(existing),async()=>{
      const form=document.getElementById('rk-product-form');if(!form.reportValidity())return;
      const fd=new FormData(form);let image=existing.image||'';
      try{if(fd.get('image')?.size)image=await compressImage(fd.get('image'))}catch(e){toast(e.message);return}
      const price=Number(fd.get('price')),stock=Number(fd.get('stock'));
      if(price<0||stock<0){toast('Harga dan stok tidak boleh negatif');return}
      products[index]={...existing,name:fd.get('name').trim(),price,stock,costPrice:fd.get('costPrice')===''?null:Number(fd.get('costPrice')),category:fd.get('category'),image};
      save();closeModal();render();toast('Produk berhasil diperbarui');
    });
    bindImagePreview();
  };
  window.productsPage=function(){
    return `${pageHead('Produk','Kelola katalog, harga jual, foto, dan stok produk.',`<button class="btn primary" onclick="productModal()">Tambah Produk</button>`)}
      <div class="toolbar"><input class="search" style="display:block;width:260px" placeholder="Cari nama produk..." oninput="filterRows(this.value,'productrows')"><button class="btn ghost" onclick="go('categories')">Kelola Kategori</button><button class="btn ghost" onclick="rkExport('products')">Ekspor CSV</button></div>
      <div class="card panel">${products.length?`<div class="tablewrap"><table id="productrows"><thead><tr><th>PRODUK</th><th>KATEGORI</th><th>HARGA JUAL</th><th>HPP / UNIT</th><th>STOK</th><th>STATUS</th><th>AKSI</th></tr></thead><tbody>
      ${products.map((p,i)=>`<tr><td><div class="rk-product-cell">${imageMarkup(p)}<div><b>${esc(p.name)}</b><small>${esc(p.id)}</small></div></div></td><td>${esc(p.category||'Umum')}</td><td>${money(p.price)}</td><td>${p.costPrice==null?'Belum diisi':money(p.costPrice)}</td><td>${p.stock}</td><td><span class="badge ${p.stock<5?'amber':''}">${p.stock<1?'Habis':p.stock<5?'Stok menipis':'Tersedia'}</span></td><td><button class="btn soft" style="padding:6px 9px" onclick="rkEditProduct(${i})">Edit</button> <button class="btn ghost" style="padding:6px 9px" onclick="editStock(${i})">Stok</button> <button class="btn danger" style="padding:6px 9px" onclick="deleteProduct(${i})">Hapus</button></td></tr>`).join('')}
      </tbody></table></div>`:emptyState('','Belum ada produk','Mulai dengan menambahkan produk pertama tokomu.')}</div>`;
  };
  window.rkCategoriesPage=function(){
    const rows=categories();
    return `${pageHead('Kategori Produk','Buat kategori agar katalog lebih teratur.',`<button class="btn primary" onclick="rkAddCategory()">Tambah Kategori</button>`)}
      <div class="card panel">${rows.length?`<div class="tablewrap"><table><thead><tr><th>NAMA KATEGORI</th><th>DESKRIPSI</th><th>JUMLAH PRODUK</th><th>AKSI</th></tr></thead><tbody>
      ${rows.map((c,i)=>`<tr><td><b>${esc(c.name)}</b></td><td>${esc(c.description||'—')}</td><td>${products.filter(p=>p.category===c.name).length}</td><td><button class="btn soft" onclick="rkEditCategory(${i})">Edit</button> <button class="btn danger" onclick="rkDeleteCategory(${i})">Hapus</button></td></tr>`).join('')}
      </tbody></table></div>`:emptyState('','Belum ada kategori','Tambahkan kategori untuk mengelompokkan produk.')}</div>`;
  };
  function categoryModal(title,record,callback){
    openModal(title,`<form id="rk-category-form"><div class="field"><label>Nama kategori</label><input name="name" required maxlength="60" value="${esc(record?.name||'')}" placeholder="Contoh: Minuman"></div><div class="field"><label>Deskripsi</label><textarea name="description" rows="3" maxlength="180" placeholder="Keterangan kategori">${esc(record?.description||'')}</textarea></div><button class="btn primary" style="width:100%;justify-content:center">Simpan Kategori</button></form>`,callback);
  }
  window.rkAddCategory=function(){categoryModal('Tambah Kategori',null,()=>{const f=document.getElementById('rk-category-form');if(!f.reportValidity())return;const fd=new FormData(f),name=fd.get('name').trim(),rows=categories();if(rows.some(x=>x.name.toLowerCase()===name.toLowerCase()))return toast('Nama kategori sudah digunakan');rows.push({id:'CAT-'+Date.now(),name,description:fd.get('description').trim()});saveCategories(rows);closeModal();render();toast('Kategori berhasil ditambahkan')})};
  window.rkEditCategory=function(i){const rows=categories(),old=rows[i];if(!old)return;categoryModal('Edit Kategori',old,()=>{const f=document.getElementById('rk-category-form');if(!f.reportValidity())return;const fd=new FormData(f),name=fd.get('name').trim();if(rows.some((x,j)=>j!==i&&x.name.toLowerCase()===name.toLowerCase()))return toast('Nama kategori sudah digunakan');products.forEach(p=>{if(p.category===old.name)p.category=name});rows[i]={...old,name,description:fd.get('description').trim()};saveCategories(rows);save();closeModal();render();toast('Kategori diperbarui')})};
  window.rkDeleteCategory=function(i){const rows=categories(),item=rows[i];if(!item)return;const used=products.some(p=>p.category===item.name);if(used){toast('Kategori masih digunakan produk. Pindahkan produk terlebih dahulu.');return}if(!confirm(`Hapus kategori "${item.name}"?`))return;rows.splice(i,1);saveCategories(rows);render();toast('Kategori dihapus')};
  const priorGeneric=window.genericPage;
  window.genericPage=function(id){if(id==='categories')return rkCategoriesPage();return priorGeneric(id)};
  // Keep category rows available for the first visit, without overwriting existing data.
  categories();
})();

// Product export intentionally excludes base64 image payloads to keep CSV compact.
const rkExportBeforeCatalog=window.rkExport;
window.rkExport=function(id){
  if(id!=='products')return rkExportBeforeCatalog(id);
  if(!products.length)return toast('Belum ada produk untuk diekspor');
  const rows=products.map(({image,...p})=>({...p,hasPhoto:image?'Ya':'Tidak'}));
  const keys=[...new Set(rows.flatMap(x=>Object.keys(x)))];
  const csv=[keys.join(','),...rows.map(row=>keys.map(k=>'"'+String(row[k]??'').replaceAll('"','""')+'"').join(','))].join('\n');
  const link=document.createElement('a');link.href=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));link.download='postly-products.csv';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000);
};

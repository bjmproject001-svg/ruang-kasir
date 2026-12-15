/* Postly v34 — Supabase production bridge. */
(function(w,d){
'use strict';
const cfg=w.RK_SUPABASE_CONFIG||{}, url=String(cfg.url||'').replace(/\/$/,'');
const $=s=>d.querySelector(s), keys=['rk_products','rk_transactions','rk_categories','rk_settings','rk_mod_categories','rk_mod_suppliers','rk_mod_purchases','rk_mod_employees','rk_mod_attendance','rk_mod_leave','rk_mod_expenses','rk_mod_cashflow','rk_mod_mutations','rk_mod_returns','rk_mod_audit','rk_mod_shifts','rk_mod_shift_history','rk_mod_permissions','rk_mod_receipt','rk_mod_settings','rk_online_orders','rk_storefront'];
const roles={owner:'Owner',admin:'Admin',manager:'Admin',cashier:'Kasir',warehouse:'Admin'};
const base={get:w.RKStore.get.bind(w.RKStore),set:w.RKStore.set.bind(w.RKStore),remove:w.RKStore.remove.bind(w.RKStore)};
let sb=null,businessId=null,branchId=null,user=null,active=false,hydrating=false,queue=Promise.resolve();
const parse=(v,f=null)=>{try{return typeof v==='string'?JSON.parse(v):(v??f)}catch(_){return f}};
const configured=()=>!!(url&&cfg.anonKey&&w.supabase?.createClient);
function client(){if(!configured())throw Error('Konfigurasi Supabase belum tersedia.');return sb||(sb=w.supabase.createClient(url,cfg.anonKey,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}}))}
function status(msg){const el=$('#rk32-message')||$('#rk-auth-message');if(el)el.textContent=msg;else w.toast?.(msg)}
async function activate(authUser){
 active=false;const c=client();
 const {data:m,error:me}=await c.from('business_members').select('business_id,role,status').eq('user_id',authUser.id).eq('status','active').limit(1).maybeSingle();
 if(me)throw me;if(!m)throw Error('Akun belum menjadi anggota toko. Minta Owner mengirim undangan ke email ini.');
 const [{data:b,error:be},{data:br,error:bre}]=await Promise.all([
  c.from('businesses').select('id,name,slug').eq('id',m.business_id).single(),
  c.from('branches').select('id,name').eq('business_id',m.business_id).eq('is_active',true).order('created_at').limit(1).maybeSingle()
 ]);
 if(be)throw be;if(bre)throw bre;
 businessId=b.id;branchId=br?.id||null;user=authUser;
 const role=roles[String(m.role).toLowerCase()]||'Kasir';
 base.set('rk_tenant_context',{id:b.id,name:b.name,slug:b.slug});
 base.set('rk_access_session',{email:authUser.email,name:authUser.user_metadata?.full_name||authUser.user_metadata?.name||authUser.email,role,tenantId:b.id,mode:'supabase',verified:true,userId:authUser.id});
 base.set('rk_role_user',{name:authUser.user_metadata?.full_name||authUser.email,role,email:authUser.email});
 hydrating=true;
 try{
  const {data,error}=await c.from('rk_workspace_records').select('record_key,payload').eq('business_id',businessId);
  if(error)throw error;
  const found=new Set();
  for(const row of data||[]){if(keys.includes(row.record_key)){base.set(row.record_key,JSON.stringify(row.payload));found.add(row.record_key)}}
  hydrating=false;
  // Enable the tenant-scoped writer before migrating unsynced local workspace records.
  active=true;
  // Preserve local work not yet present in the cloud, then let the cloud become authoritative.
  for(const key of keys){if(!found.has(key)){const value=base.get(key,null);if(value!==null)await push(key,value)}}
 }catch(error){active=false;throw error}finally{hydrating=false}
 active=true;
 base.set('rk_backend_status',{connected:true,businessId,role,syncedAt:new Date().toISOString()});
 w.dispatchEvent(new CustomEvent('rk:backend-ready',{detail:{businessId,branchId,userId:user.id}}));
 return {role,businessId,branchId};
}
async function push(key,value){
 if(!active||hydrating||!keys.includes(key)||!businessId||!user)return;
 const payload=parse(value,value);
 const {error}=await client().from('rk_workspace_records').upsert({business_id:businessId,record_key:key,payload,updated_by:user.id,updated_at:new Date().toISOString()},{onConflict:'business_id,record_key'});
 if(error){console.warn('[Postly] Sinkronisasi gagal:',key,error.message);w.dispatchEvent(new CustomEvent('rk:sync-error',{detail:{key,message:error.message}}))}
}
w.RKStore.get=(k,f=null)=>base.get(k,f);
w.RKStore.set=(k,v)=>{const r=base.set(k,v);if(active&&keys.includes(k)&&!hydrating)queue=queue.then(()=>push(k,v)).catch(e=>console.warn(e));return r};
w.RKStore.remove=k=>{const r=base.remove(k);if(active&&keys.includes(k))queue=queue.then(async()=>{const {error}=await client().from('rk_workspace_records').delete().eq('business_id',businessId).eq('record_key',k);if(error)console.warn(error)});return r};
async function login(email,password){
 const {data,error}=await client().auth.signInWithPassword({email:String(email).trim().toLowerCase(),password});if(error)throw error;
 if(!data.user?.email_confirmed_at)throw Error('Email belum diverifikasi. Periksa inbox terlebih dahulu.');
 const invite=sessionStorage.getItem('rk_invite_token');
 if(invite){const {error:ie}=await client().rpc('pos_accept_business_invitation',{p_token:invite});if(ie)throw ie;sessionStorage.removeItem('rk_invite_token')}
 await activate(data.user);return data.user;
}
async function register(name,email,password){
 const token=new URLSearchParams(location.search).get('invite');
 const options={data:{full_name:String(name).trim()}};
 if(token){options.emailRedirectTo=location.origin+location.pathname+'?invite='+encodeURIComponent(token);sessionStorage.setItem('rk_invite_token',token)}
 const {data,error}=await client().auth.signUp({email:String(email).trim().toLowerCase(),password,options});
 if(error)throw error;
 return data;
}
async function google(){const {error}=await client().auth.signInWithOAuth({provider:'google',options:{redirectTo:location.origin+location.pathname+location.search}});if(error)throw error}
async function logout(){active=false;businessId=null;branchId=null;user=null;await client().auth.signOut();['rk_access_session','rk_role_user','rk_backend_status','rk_tenant_context'].forEach(k=>base.remove(k));location.reload()}
async function restore(){if(!configured())return false;const {data,error}=await client().auth.getSession();if(error)throw error;if(!data.session?.user)return false;
 const inviteToken=new URLSearchParams(location.search).get('invite')||sessionStorage.getItem('rk_invite_token');
 if(inviteToken){const {error:ie}=await client().rpc('pos_accept_business_invitation',{p_token:inviteToken});if(ie)throw ie;sessionStorage.removeItem('rk_invite_token');history.replaceState({},'',location.pathname)}
 await activate(data.session.user);return true}
async function invite(email,role){const {data,error}=await client().rpc('pos_create_business_invitation',{p_email:String(email).trim().toLowerCase(),p_role:String(role).toLowerCase(),p_branch_id:branchId});if(error)throw error;return {...data,url:location.origin+location.pathname+'?invite='+encodeURIComponent(data.token)}}
async function storefront(slug){const {data,error}=await client().rpc('pos_public_storefront',{p_slug:slug});if(error)throw error;return data}
async function createPublicOrder(p){const {data,error}=await client().rpc('pos_create_online_order',{p_slug:p.slug,p_branch_id:p.branchId,p_customer_name:p.customer.name,p_customer_phone:p.customer.phone,p_fulfillment_method:'delivery',p_delivery_address:p.address,p_customer_note:p.customer.note||'',p_items:p.items.map(x=>({product_id:x.id,quantity:x.qty}))});if(error)throw error;return data}
async function fetchOnlineOrders(){if(!businessId)throw Error('Workspace belum aktif');const {data,error}=await client().from('online_orders').select('*,online_order_items(*)').eq('business_id',businessId).order('created_at',{ascending:false});if(error)throw error;
 const rows=(data||[]).map(o=>({id:o.order_number,backendId:o.id,createdAt:o.created_at,source:'online',customer:{name:o.customer_name,phone:o.customer_phone,address:o.delivery_address,district:'',city:'',note:o.customer_note},items:(o.online_order_items||[]).map(i=>({id:i.product_id,name:i.product_name,price:Number(i.unit_price),qty:Number(i.quantity)})),subtotal:Number(o.subtotal),deliveryFee:Number(o.delivery_fee),discount:0,tax:0,total:Number(o.total_amount),paymentMethod:o.payment_method==='cod'?'Bayar di tempat (COD)':'Bayar di toko',paymentStatus:o.payment_status==='paid'?'paid':'pending',orderStatus:({pending:'awaiting_payment',confirmed:'new',preparing:'processing',ready:'shipping',completed:'completed',cancelled:'cancelled'})[o.status]||o.status,stockReserved:true}));
 base.set('rk_online_orders',JSON.stringify(rows));return rows}
async function updateOnlineOrder(id,status){const row=parse(base.get('rk_online_orders','[]'),[]).find(x=>x.id===id||x.backendId===id);if(!row)throw Error('Pesanan tidak ditemukan');const next=({new:'confirmed',processing:'preparing',shipping:'ready',completed:'completed',cancelled:'cancelled'})[status]||status;
 const {data,error}=await client().rpc('pos_update_online_order',{p_business_id:businessId,p_order_id:row.backendId,p_status:next,p_payment_status:null});if(error)throw error;await fetchOnlineOrders();return data}

async function loadPublicStorefront(slug){const data=await storefront(slug);const products=(data.products||[]).map(p=>{let image='';if(p.image_path){const {data:u}=client().storage.from('postly-products').getPublicUrl(p.image_path);image=u?.publicUrl||''}return{id:p.id,name:p.name,sku:p.sku,price:Number(p.price)||0,stock:Number(p.stock)||0,image,active:true}});base.set('rk_products',JSON.stringify(products));base.set('rk_settings',JSON.stringify({store:data.business_name,tagline:'Belanja mudah dari rumah'}));base.set('rk_live_storefront',{slug:data.slug,businessId:data.business_id,branchId:data.branch_id,name:data.business_name});w.RKBackend.publicCheckoutActive=true;return data}

async function onlineOrder(p){const {data,error}=await client().rpc('pos_create_online_order',{p_slug:p.slug,p_branch_id:p.branchId,p_customer_name:p.name,p_customer_phone:p.phone,p_fulfillment_method:p.fulfillment,p_delivery_address:p.address,p_customer_note:p.note||'',p_items:p.items});if(error)throw error;return data}
w.RKBackend={configured,activate,restore,login,register,google,logout,invite,storefront,onlineOrder,createPublicOrder,loadPublicStorefront,fetchOnlineOrders,updateOnlineOrder,flush:()=>queue,get status(){return{active,businessId,branchId,userId:user?.id}}};
w.RKAuthProvider=Object.assign(w.RKAuthProvider||{},{configured,signInWithGoogle:google,getUser:async()=>{const {data,error}=await client().auth.getUser();if(error)throw error;return data.user},signOut:logout,getClient:client});
w.rkGoogleSignIn=async()=>{try{await google()}catch(e){status(e.message)}};
w.rkSignOut=async()=>{try{await logout()}catch(e){status(e.message)}};
w.rkCreateBackendInvitation=async(email,role)=>{try{const v=await invite(email,role);w.prompt('Bagikan tautan undangan ini secara pribadi:',v.url);return v}catch(e){status(e.message);throw e}};
d.addEventListener('submit',async e=>{
 const f=e.target;if(!['rk32-login-form','rk32-register-form'].includes(f?.id)||!configured())return;
 e.preventDefault();e.stopImmediatePropagation();const fd=new FormData(f),btn=f.querySelector('button[type=submit],button:not([type])');if(btn){btn.disabled=true;btn.textContent='Memproses…'}
 try{
  if(f.id==='rk32-login-form'){
   const u=await login(fd.get('email'),fd.get('password')),s=parse(base.get('rk_access_session'),{});
   const root=$('#rk-auth-screen');if(root)root.innerHTML=`<div class="rk32-card"><div class="rk32-landing"><span class="rk-auth-eyebrow">AKUN TERVERIFIKASI</span><h1>Selamat datang, ${String(s.name||u.email).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]))}</h1><p>${u.email}</p><div class="rk32-note">Backend Supabase aktif · ${s.role}</div><button class="btn primary rk32-full" onclick="rk32EnterWorkspace()">Masuk ke Dashboard ${s.role}</button><button class="btn ghost rk32-full" onclick="rkSignOut()">Keluar</button></div></div>`;
  }else{
   const name=String(fd.get('name')||'').trim(),password=String(fd.get('password')||'');if(password!==String(fd.get('confirm')||''))throw Error('Konfirmasi kata sandi tidak sama.');
   const result=await register(name,fd.get('email'),password);
   status(result.session?'Akun dibuat. Mengaktifkan workspace…':'Akun berhasil dibuat. Periksa email untuk verifikasi. Jika anggota, gunakan tautan undangan Owner saat mendaftar.');
   if(!result.session)setTimeout(()=>w.rk32ShowAuth?.('login'),2200);
  }
 }catch(err){status(err.message||'Autentikasi gagal.')}
 finally{if(btn){btn.disabled=false;btn.textContent=f.id==='rk32-login-form'?'Masuk':'Lanjutkan verifikasi'}}
},true);
if(configured()){
 const app=$('.app');app?.classList.add('rk-auth-hidden');
 restore().then(ok=>{if(ok){const s=parse(base.get('rk_access_session'),{}),top=$('.topbar');if(top&&!$('#rk32-session-banner')){const b=d.createElement('div');b.id='rk32-session-banner';b.className='rk32-banner';b.textContent=`BACKEND AKTIF · ${s.role} · ${s.email}`;top.after(b)}w.rk32EnterWorkspace?.()}else{base.remove('rk_access_session');base.remove('rk_role_user');w.rk32ShowAuth?.('login')}}).catch(e=>{console.error('[Postly] Pemulihan sesi:',e);base.remove('rk_access_session');base.remove('rk_role_user');w.rk32ShowAuth?.('login',e.message);status(e.message)});
}
})(window,document);

// Production mode must not allow local demo-role bypass.
if(configured()){
 const hideDemo=()=>{const g=$('.rk32-demo-grid');if(g)g.remove();const note=$('.rk32-note');if(note&&note.textContent.includes('simulasi'))note.textContent='Autentikasi dan verifikasi email diproses oleh Supabase.'};
 new MutationObserver(hideDemo).observe(d.body,{childList:true,subtree:true});
}

if(configured() && new URLSearchParams(location.search).has('shop')){
 const params=new URLSearchParams(location.search),slug=(params.get('store')||((params.get('shop')&&params.get('shop')!=='1')?params.get('shop'):'kopi'));
 w.RKBackend.loadPublicStorefront(slug).then(()=>{if(w.RKOnlineCheckout?.renderShop)w.RKOnlineCheckout.renderShop()}).catch(e=>{console.error('[Postly] Storefront:',e);const root=$('#oc-root');if(root)root.innerHTML='<main class="oc-main"><div class="oc-empty"><b>Toko belum dapat dimuat</b><p>'+String(e.message||'Periksa alamat toko.').replace(/[&<>]/g,'')+'</p></div></main>'});
}

// Staff order list and status actions are routed to normalized server tables/RPCs.
if(w.rkOpenOnlineOrders){const originalOpen=w.rkOpenOnlineOrders;w.rkOpenOnlineOrders=async()=>{try{if(w.RKBackend.status.active)await fetchOnlineOrders();originalOpen()}catch(e){status(e.message)}}}
w.rkOnlineNext=async id=>{try{const row=parse(base.get('rk_online_orders','[]'),[]).find(x=>x.id===id);if(!row)return;const flow={awaiting_payment:'new',new:'processing',processing:'shipping',shipping:'completed'};const next=flow[row.orderStatus];if(!next)return;await updateOnlineOrder(id,next);w.render?.();}catch(e){status(e.message)}};
w.rkOnlineCancel=async id=>{if(!confirm('Batalkan pesanan ini? Stok akan dikembalikan oleh backend.'))return;try{await updateOnlineOrder(id,'cancelled');w.render?.()}catch(e){status(e.message)}};
w.rkOnlineConfirmPayment=()=>status('Status pembayaran hanya dapat berubah setelah diverifikasi oleh payment gateway/webhook. Fitur ini belum diaktifkan.');

/* Postly v35 — structured domain repositories and transactional workflows. */
(function(w,d){
'use strict';
const parse=(v,f)=>{try{return typeof v==='string'?JSON.parse(v):(v??f)}catch(_){return f}};
const id=()=>crypto.randomUUID();
const money=v=>Math.max(0,Number(v)||0);
const state=()=>w.RKBackend?.status||{};
const client=()=>w.RKAuthProvider?.getClient?.();
const context=()=>({businessId:state().businessId||parse(w.RKStore.get('rk_tenant_context'),{})?.id,branchId:state().branchId,userId:state().userId});
let domainQueue=Promise.resolve(),domainReady=false,syncingCatalog=false;
const local=(key,fallback=[])=>parse(w.RKStore.get(key),fallback);
function requireContext(){const c=context();if(!state().active||!c.businessId||!c.branchId)throw Error('Workspace backend belum aktif atau cabang belum dipilih.');return c}
async function unwrap(q){const {data,error}=await q;if(error)throw error;return data}
async function uploadDataUrl(dataUrl,path){if(!dataUrl||!String(dataUrl).startsWith('data:'))return dataUrl||null;const c=client(),blob=await (await fetch(dataUrl)).blob();const {data,error}=await c.storage.from('postly-products').upload(path,blob,{upsert:true,contentType:blob.type||'image/jpeg'});if(error)throw error;return data.path}
async function hydrateCatalog(){
 const ctx=requireContext(),c=client();
 const [cats,prods,stock,settings]=await Promise.all([
  unwrap(c.from('product_categories').select('id,local_ref,name,description').eq('business_id',ctx.businessId).order('name')),
  unwrap(c.from('products').select('id,local_ref,category_id,name,sku,barcode,unit,cost_price,selling_price,is_active,minimum_stock,image_path,description').eq('business_id',ctx.businessId).eq('is_active',true).order('name')),
  unwrap(c.from('product_inventory').select('product_id,quantity').eq('business_id',ctx.businessId).eq('branch_id',ctx.branchId)),
  unwrap(c.from('pos_settings').select('store_name,address,phone,currency,tax_rate,discount_enabled,receipt_width,receipt_footer,logo_path').eq('business_id',ctx.businessId).maybeSingle())
 ]);
 const catById=new Map(cats.map(x=>[x.id,x]));
 const catRows=cats.map(x=>({id:x.local_ref||x.id,backendId:x.id,name:x.name,description:x.description||''}));
 const stockById=new Map(stock.map(x=>[x.product_id,Number(x.quantity)||0]));
 const productRows=prods.map(p=>({id:p.local_ref||p.id,backendId:p.id,name:p.name,sku:p.sku,barcode:p.barcode||'',unit:p.unit||'pcs',price:Number(p.selling_price)||0,costPrice:Number(p.cost_price)||0,stock:stockById.get(p.id)||0,minimumStock:Number(p.minimum_stock)||0,category:catById.get(p.category_id)?.name||'Umum',image:p.image_path?c.storage.from('postly-products').getPublicUrl(p.image_path).data.publicUrl:'',imagePath:p.image_path,description:p.description||''}));
 const priorSyncing=syncingCatalog;syncingCatalog=true;
 try{w.RKStore.set('rk_categories',JSON.stringify(catRows));w.RKStore.set('rk_products',JSON.stringify(productRows));
 if(settings)w.RKStore.set('rk_settings',JSON.stringify({store:settings.store_name,address:settings.address,phone:settings.phone,currency:settings.currency,tax:Number(settings.tax_rate)||0,discount:0,discountEnabled:settings.discount_enabled,receiptWidth:settings.receipt_width,footer:settings.receipt_footer,logoPath:settings.logo_path}));}finally{syncingCatalog=priorSyncing}
 try{products=productRows}catch(_){}
 return {categories:catRows,products:productRows};
}
async function syncCategories(rows){
 const ctx=requireContext(),c=client();
 for(const row of rows||[]){const ref=String(row.id||id());const payload={business_id:ctx.businessId,local_ref:ref,name:String(row.name||'').trim(),description:String(row.description||'')};
  if(!payload.name)continue;
  const {error}=await c.from('product_categories').upsert(payload,{onConflict:'business_id,local_ref'});if(error)throw error;
 }
}
async function syncProducts(rows){
 if(syncingCatalog)return;syncingCatalog=true;
 try{
 const ctx=requireContext(),c=client();
 await syncCategories(local('rk_categories',[]));
 const cats=await unwrap(c.from('product_categories').select('id,local_ref,name').eq('business_id',ctx.businessId));
 const catId=new Map(cats.map(x=>[x.name,x.id]));
 const existing=await unwrap(c.from('products').select('id,local_ref').eq('business_id',ctx.businessId));
 const activeRefs=new Set();
 for(const p of rows||[]){
  const ref=String(p.id||id());activeRefs.add(ref);
  let imagePath=p.imagePath||null;
  if(p.image&&String(p.image).startsWith('data:'))imagePath=await uploadDataUrl(p.image,`${ctx.businessId}/products/${ref}.jpg`);
  const payload={business_id:ctx.businessId,local_ref:ref,category_id:catId.get(p.category)||null,name:String(p.name||'').trim(),sku:String(p.sku||ref).slice(0,80),barcode:p.barcode||null,unit:p.unit||'pcs',cost_price:Math.round(money(p.costPrice)),selling_price:Math.round(money(p.price)),is_active:true,minimum_stock:money(p.minimumStock),image_path:imagePath,description:String(p.description||'')};
  if(!payload.name)continue;
  const saved=await unwrap(c.from('products').upsert(payload,{onConflict:'business_id,local_ref'}).select('id,local_ref').single());
  if(imagePath&&!p.imagePath){p.imagePath=imagePath;p.image=c.storage.from('postly-products').getPublicUrl(imagePath).data.publicUrl}
  p.backendId=saved.id;
  const inv=await unwrap(c.from('product_inventory').select('quantity').eq('business_id',ctx.businessId).eq('branch_id',ctx.branchId).eq('product_id',saved.id).maybeSingle());
  const current=Number(inv?.quantity)||0,target=money(p.stock);
  if(Math.abs(current-target)>0.0001){const {error}=await c.rpc('pos_adjust_stock',{p_business_id:ctx.businessId,p_branch_id:ctx.branchId,p_product_id:saved.id,p_movement_type:'adjustment',p_quantity:target,p_reason:'Sinkronisasi data produk dari Postly'});if(error)throw error;}
 }
 // Soft-disable removed catalog entries; never physically delete historical references.
 for(const old of existing){if(old.local_ref&&!activeRefs.has(old.local_ref)){const {error}=await c.from('products').update({is_active:false}).eq('business_id',ctx.businessId).eq('id',old.id);if(error)throw error}}
 w.RKStore.set('rk_products',JSON.stringify(rows||[]));try{products=rows||[]}catch(_){}
 }finally{syncingCatalog=false}
}
async function fetchTransactions(){const ctx=requireContext(),c=client();const rows=await unwrap(c.from('sales').select('id,invoice_number,subtotal,discount_amount,total_amount,tax_rate,tax_amount,payment_method,paid_amount,change_amount,profit,created_at,cashier_email,shift_id,sale_items(id,product_id,product_name,sku,quantity,unit_price,line_total,unit_cost)').eq('business_id',ctx.businessId).eq('branch_id',ctx.branchId).order('created_at',{ascending:false}).limit(500));
 const normalized=(rows||[]).map(s=>({id:s.invoice_number,backendId:s.id,date:new Date(s.created_at).toLocaleString('id-ID'),createdISO:s.created_at,items:(s.sale_items||[]).map(i=>({id:i.product_id,backendId:i.product_id,name:i.product_name,sku:i.sku,qty:Number(i.quantity),price:Number(i.unit_price),costPrice:Number(i.unit_cost)})),subtotal:Number(s.subtotal),discount:Number(s.discount_amount),tax:Number(s.tax_amount)||0,taxRate:Number(s.tax_rate)||0,total:Number(s.total_amount),method:({cash:'Tunai',transfer:'Transfer Bank',qris:'QRIS',debit:'Debit',credit:'Kartu Kredit',other:'Lainnya'})[s.payment_method]||s.payment_method,paid:Number(s.paid_amount),change:Number(s.change_amount),profit:Number(s.profit),cashier:s.cashier_email,shiftId:s.shift_id}));
 w.RKStore.set('rk_transactions',JSON.stringify(normalized));try{transactions=normalized}catch(_){}return normalized;
}
async function createSale({items,discount=0,paid=0,method='cash',requestId=id()}){
 const ctx=requireContext(),c=client();if(!Array.isArray(items)||!items.length)throw Error('Keranjang kosong.');
 const products=local('rk_products',[]),payload=items.map(x=>{const p=products.find(z=>String(z.id)===String(x.id)||String(z.backendId)===String(x.backendId));const pid=p?.backendId||p?.id;if(!pid||!/^[0-9a-f-]{36}$/i.test(pid))throw Error(`Produk ${x.name||''} belum tersinkron ke backend. Simpan ulang katalog terlebih dahulu.`);return{product_id:pid,quantity:Number(x.qty||x.quantity)}});
 const payment=({Tunai:'cash','Transfer Bank':'transfer',QRIS:'qris',Debit:'debit','Kartu Kredit':'credit'})[method]||method||'cash';
 const result=await unwrap(c.rpc('pos_create_sale',{p_business_id:ctx.businessId,p_branch_id:ctx.branchId,p_request_id:requestId,p_items:payload,p_discount_amount:money(discount),p_amount_paid:money(paid),p_payment_method:payment}));
 await Promise.all([fetchTransactions(),hydrateCatalog()]);
 return result;
}
async function dashboard(){const ctx=requireContext();return unwrap(client().rpc('pos_dashboard',{p_business_id:ctx.businessId,p_branch_id:ctx.branchId}))}
async function financialReport(start,end){const ctx=requireContext();return unwrap(client().rpc('pos_financial_report',{p_business_id:ctx.businessId,p_branch_id:ctx.branchId,p_start_date:start,p_end_date:end}))}
async function openShift(opening,note=''){const ctx=requireContext();return unwrap(client().rpc('pos_open_shift',{p_business_id:ctx.businessId,p_branch_id:ctx.branchId,p_opening_cash:money(opening),p_note:String(note||'')}))}
async function closeShift(shiftId,counted,note=''){const ctx=requireContext();return unwrap(client().rpc('pos_close_shift',{p_business_id:ctx.businessId,p_shift_id:shiftId,p_counted_cash:money(counted),p_note:String(note||'')}))}
async function cashMovement(shiftId,type,amount,reason){const ctx=requireContext();return unwrap(client().rpc('pos_record_shift_cash_movement',{p_business_id:ctx.businessId,p_shift_id:shiftId,p_movement_type:type,p_amount:money(amount),p_reason:String(reason||'')}))}
async function adjustStock(productId,type,qty,reason){const ctx=requireContext();return unwrap(client().rpc('pos_adjust_stock',{p_business_id:ctx.businessId,p_branch_id:ctx.branchId,p_product_id:productId,p_movement_type:type,p_quantity:money(qty),p_reason:String(reason||'Penyesuaian stok')}))}
async function uploadExpenseEvidence(file){const ctx=requireContext();if(!file)return null;if(!/^image\/(jpeg|png|webp)$|^application\/pdf$/.test(file.type))throw Error('Bukti pengeluaran harus JPG, PNG, WEBP, atau PDF.');if(file.size>10*1024*1024)throw Error('Ukuran bukti maksimal 10 MB.');const ext=(file.name.split('.').pop()||'bin').toLowerCase().replace(/[^a-z0-9]/g,'');const path=`${ctx.businessId}/expenses/${ctx.userId}/${id()}.${ext}`;const {data,error}=await client().storage.from('postly-documents').upload(path,file,{upsert:false,contentType:file.type});if(error)throw error;return data.path}
async function recordExpense({requestId=id(),categoryId=null,amount,paymentMethod='cash',date=new Date().toISOString().slice(0,10),description,receiptPath=null}){const ctx=requireContext();return unwrap(client().rpc('pos_record_expense',{p_business_id:ctx.businessId,p_request_id:requestId,p_branch_id:ctx.branchId,p_category_id:categoryId,p_amount:money(amount),p_payment_method:paymentMethod,p_expense_date:date,p_description:String(description||''),p_receipt_path:receiptPath}))}
async function recordPurchase({requestId=id(),supplierId,items,paid=0,paymentMethod='cash',note=''}){const ctx=requireContext();return unwrap(client().rpc('pos_record_purchase',{p_business_id:ctx.businessId,p_request_id:requestId,p_branch_id:ctx.branchId,p_supplier_id:supplierId,p_items:items,p_paid_amount:money(paid),p_payment_method:paymentMethod,p_note:String(note||'')}))}
async function updateSettings(s){const ctx=requireContext();return unwrap(client().rpc('pos_update_store_settings',{p_business_id:ctx.businessId,p_store_name:s.store||s.store_name||'Postly',p_address:s.address||'',p_phone:s.phone||'',p_currency:s.currency||'IDR',p_tax_rate:money(s.taxRate??s.tax_rate??s.tax),p_discount_enabled:s.discountEnabled??s.discount_enabled??true,p_receipt_width:Number(s.receiptWidth||s.receipt_width||58),p_receipt_footer:s.receiptFooter||s.receipt_footer||'',p_logo_path:s.logoPath||s.logo_path||null}))}
async function fetchDashboardData(){const [dash,tx]=await Promise.all([dashboard(),fetchTransactions()]);w.RKStore.set('rk_backend_dashboard',dash);return{dashboard:dash,transactions:tx}}
async function initialSync(){if(!state().active||domainReady)return;try{
 const c=client(),ctx=requireContext();
 const [products,categories]=await Promise.all([unwrap(c.from('products').select('id').eq('business_id',ctx.businessId).limit(1)),unwrap(c.from('product_categories').select('id').eq('business_id',ctx.businessId).limit(1))]);
 const localProducts=local('rk_products',[]),localCategories=local('rk_categories',[]);
 if(!products.length&&localProducts.length)await syncProducts(localProducts);else await hydrateCatalog();
 if(!categories.length&&localCategories.length)await syncCategories(localCategories);
 const settingsRow=await unwrap(c.from('pos_settings').select('business_id').eq('business_id',ctx.businessId).maybeSingle());
 if(!settingsRow){const cached=local('rk_settings',{});if(cached.store)await updateSettings(cached);}
 await fetchTransactions();
 const open=await unwrap(c.from('cashier_shifts').select('id,opening_cash,opened_at,status').eq('business_id',ctx.businessId).eq('branch_id',ctx.branchId).eq('cashier_id',state().userId).eq('status','open').order('opened_at',{ascending:false}).limit(1).maybeSingle());
 if(open)w.RKStore.set('rk_active_shift',JSON.stringify({id:open.id,backendId:open.id,opening:Number(open.opening_cash),cashier:parse(w.RKStore.get('rk_access_session'),{}).name||'Kasir',startedAt:open.opened_at,sales:0,cashSales:0,cashIn:0,cashOut:0}));
 await hydrateOperational();
 domainReady=true;
 if(typeof current!=='undefined'&&current==='dashboard')setTimeout(refreshDashboardUI,0);
 w.RKStore.set('rk_backend_status',{...parse(w.RKStore.get('rk_backend_status'),{}),domainReady:true,domainSyncedAt:new Date().toISOString()});
 }catch(e){console.error('[Postly] Initial domain sync failed',e);w.dispatchEvent(new CustomEvent('rk:sync-error',{detail:{key:'domain-init',message:e.message}}));}}

// Remaining normalized business repositories. UI modules can call these without touching raw SQL.
async function fetchSuppliers(){const ctx=requireContext();return unwrap(client().from('suppliers').select('*').eq('business_id',ctx.businessId).order('name'))}
async function saveSupplier(row){const ctx=requireContext(),payload={business_id:ctx.businessId,name:String(row.name||'').trim(),phone:String(row.phone||''),email:String(row.email||''),address:String(row.address||''),notes:String(row.notes||''),is_active:row.is_active!==false};if(row.id&&/^[0-9a-f-]{36}$/i.test(row.id))payload.id=row.id;return unwrap(client().from('suppliers').upsert(payload).select().single())}
async function deleteSupplier(supplierId){const ctx=requireContext();return unwrap(client().from('suppliers').update({is_active:false}).eq('business_id',ctx.businessId).eq('id',supplierId).select().single())}
async function fetchPurchases(){const ctx=requireContext();return unwrap(client().from('purchases').select('*,purchase_items(*),purchase_payments(*)').eq('business_id',ctx.businessId).eq('branch_id',ctx.branchId).order('purchased_at',{ascending:false}))}
async function recordPurchasePayment(purchaseId,amount,method,note=''){const ctx=requireContext();return unwrap(client().rpc('pos_record_purchase_payment',{p_business_id:ctx.businessId,p_request_id:id(),p_purchase_id:purchaseId,p_amount:money(amount),p_payment_method:method,p_note:String(note||'')}))}
async function fetchExpenses(startDate,endDate){const ctx=requireContext();let q=client().from('expenses').select('*,expense_categories(name)').eq('business_id',ctx.businessId).eq('branch_id',ctx.branchId).order('expense_date',{ascending:false});if(startDate)q=q.gte('expense_date',startDate);if(endDate)q=q.lte('expense_date',endDate);return unwrap(q)}
async function fetchExpenseCategories(){const ctx=requireContext();return unwrap(client().from('expense_categories').select('*').eq('business_id',ctx.businessId).order('name'))}
async function saveExpenseCategory(name){const ctx=requireContext();return unwrap(client().from('expense_categories').insert({business_id:ctx.businessId,name:String(name||'').trim()}).select().single())}
async function deleteExpense(expenseId){const ctx=requireContext();return unwrap(client().rpc('pos_delete_expense',{p_business_id:ctx.businessId,p_expense_id:expenseId}))}
async function fetchEmployees(){const ctx=requireContext();return unwrap(client().rpc('pos_list_employees',{p_business_id:ctx.businessId}))}
async function manageEmployee(email,role,active=true,permissions={}){const ctx=requireContext();return unwrap(client().rpc('pos_manage_employee',{p_business_id:ctx.businessId,p_email:String(email||'').trim().toLowerCase(),p_role:role,p_active:!!active,p_permissions:permissions}))}
async function fetchAttendance(startDate,endDate){const ctx=requireContext();let q=client().from('attendance_records').select('*').eq('business_id',ctx.businessId).eq('branch_id',ctx.branchId).order('check_in_at',{ascending:false});if(startDate)q=q.gte('attendance_date',startDate);if(endDate)q=q.lte('attendance_date',endDate);return unwrap(q)}
async function checkIn({note='',photoFile=null,latitude=null,longitude=null}){const ctx=requireContext(),c=client();let photoPath=null;if(photoFile){const path=`${ctx.businessId}/${ctx.userId}/${id()}.${(photoFile.name.split('.').pop()||'jpg').toLowerCase()}`;const uploaded=await unwrap(c.storage.from('postly-attendance').upload(path,photoFile,{upsert:false,contentType:photoFile.type||'image/jpeg'}));photoPath=uploaded.path;}return unwrap(c.from('attendance_records').insert({business_id:ctx.businessId,branch_id:ctx.branchId,user_id:ctx.userId,note:String(note||''),photo_path:photoPath,latitude,longitude}).select().single())}
async function checkOut(attendanceId,note){const ctx=requireContext();return unwrap(client().from('attendance_records').update({check_out_at:new Date().toISOString(),...(note!==undefined?{note:String(note)}:{})}).eq('business_id',ctx.businessId).eq('user_id',ctx.userId).eq('id',attendanceId).select().single())}
async function fetchLeaveRequests(){const ctx=requireContext();return unwrap(client().from('leave_requests').select('*').eq('business_id',ctx.businessId).order('created_at',{ascending:false}))}
async function requestLeave(startDate,endDate,reason){const ctx=requireContext();return unwrap(client().from('leave_requests').insert({business_id:ctx.businessId,user_id:ctx.userId,start_date:startDate,end_date:endDate,reason:String(reason||'').trim()}).select().single())}
async function reviewLeave(leaveId,status,note=''){const ctx=requireContext();if(!['approved','rejected'].includes(status))throw Error('Status persetujuan tidak valid.');return unwrap(client().from('leave_requests').update({status,review_note:String(note||''),reviewed_by:ctx.userId,reviewed_at:new Date().toISOString()}).eq('business_id',ctx.businessId).eq('id',leaveId).select().single())}
async function returnSale(saleId,items,reason,refundMethod='cash',restock=true){const ctx=requireContext();return unwrap(client().rpc('pos_return_sale',{p_business_id:ctx.businessId,p_sale_id:saleId,p_items:items,p_reason:String(reason||''),p_refund_method:refundMethod,p_restock:!!restock}))}
async function returnPurchase(purchaseId,items,reason,refundMethod='other'){const ctx=requireContext();return unwrap(client().rpc('pos_return_purchase',{p_business_id:ctx.businessId,p_purchase_id:purchaseId,p_items:items,p_reason:String(reason||''),p_refund_method:refundMethod}))}
async function fetchAudit(){const ctx=requireContext();return unwrap(client().from('business_audit_logs').select('*').eq('business_id',ctx.businessId).order('created_at',{ascending:false}).limit(500))}


async function hydrateOperational(){const ctx=requireContext(),c=client();const jobs=[
 ['rk_mod_suppliers',fetchSuppliers().then(rows=>rows.map(x=>({...x,note:x.notes,status:x.is_active?'Aktif':'Nonaktif'})))],
 ['rk_mod_purchases',fetchPurchases().then(rows=>rows.map(x=>({...x,id:x.id,invoice:x.purchase_number,amount:Number(x.subtotal),status:x.payment_status,items:x.purchase_items||[],createdAt:x.purchased_at})))],
 ['rk_mod_expenses',fetchExpenses().then(rows=>rows.map(x=>({...x,id:x.id,amount:Number(x.amount),date:x.expense_date,category:x.expense_categories?.name||'',note:x.description,createdAt:x.created_at})))],
 ['rk_mod_attendance',fetchAttendance().then(rows=>rows.map(x=>({...x,id:x.id,kind:x.check_out_at?'Pulang':'Masuk',time:x.check_in_at,createdAt:x.check_in_at,note:x.note,latitude:x.latitude,longitude:x.longitude,photoPath:x.photo_path})))],
 ['rk_mod_leave',fetchLeaveRequests()],
 ['rk_mod_audit',fetchAudit().then(rows=>rows.map(x=>({id:x.id,name:x.action,note:x.entity+' · '+(x.entity_id||''),createdAt:x.created_at,details:x.details})))],
 ['rk_online_orders',fetchOnlineOrders()],
 ['rk_mod_mutations',unwrap(c.from('stock_movements').select('id,product_id,movement_type,quantity_delta,reason,created_at').eq('business_id',ctx.businessId).eq('branch_id',ctx.branchId).order('created_at',{ascending:false}).limit(500)).then(rows=>rows.map(x=>({id:x.id,product:x.product_id,kind:x.movement_type,qty:Number(x.quantity_delta),note:x.reason,createdAt:x.created_at}))) ]
 ];
 const results=await Promise.allSettled(jobs.map(x=>x[1]));results.forEach((r,i)=>{if(r.status==='fulfilled')w.RKStore.set(jobs[i][0],JSON.stringify(r.value));else console.warn('[Postly] Module read skipped:',jobs[i][0],r.reason?.message)});
}

// Core catalog changes are persisted to normalized SQL tables, not only JSON workspace snapshots.
const oldSet=w.RKStore.set.bind(w.RKStore);
w.RKStore.set=function(key,value){const out=oldSet(key,value);if(!syncingCatalog&&state().active&&key==='rk_settings'){domainQueue=domainQueue.then(()=>updateSettings(parse(value,{}))).catch(e=>{console.error('[Postly] Settings write failed',e);w.dispatchEvent(new CustomEvent('rk:sync-error',{detail:{key,message:e.message}}))});}if(!syncingCatalog&&state().active&&!['rk_transactions','rk_online_orders'].includes(key)&&['rk_products','rk_categories'].includes(key)){domainQueue=domainQueue.then(async()=>{if(!domainReady&&key==='rk_products')return;const rows=parse(value,[]);if(key==='rk_products')await syncProducts(rows);else await syncCategories(rows)}).catch(e=>{console.error('[Postly] Domain write failed',key,e);w.dispatchEvent(new CustomEvent('rk:sync-error',{detail:{key,message:e.message}}));});}return out};
// A successful backend sale replaces the former browser-only checkout transaction path.
const oldCheckout=w.checkout;
w.checkout=function(){if(!state().active)return oldCheckout?.();if(typeof w.rkShift==='function'&&!w.rkShift())return w.toast('Buka shift kasir terlebih dahulu');const totals=w.posTotals();w.openModal('Pembayaran',`<form id="rk-backend-pay"><div class="totalrow"><span>Subtotal</span><b>${w.money(totals.subtotal)}</b></div><div class="totalrow"><span>Diskon</span><b>− ${w.money(totals.discount)}</b></div><div class="totalrow"><span>Pajak</span><b>${w.money(totals.tax)}</b></div><div class="totalrow final"><span>Total pembayaran</span><span>${w.money(totals.total)}</span></div><div class="field"><label>Metode pembayaran</label><select name="method"><option value="cash">Tunai</option><option value="transfer">Transfer Bank</option><option value="qris">QRIS</option></select></div><div class="field" id="rk-backend-cash"><label>Uang diterima (Rp)</label><input name="paid" type="number" min="${totals.total}" value="${totals.total}" required></div><div class="field"><label>Catatan transaksi</label><input name="note" placeholder="Opsional"></div><button class="btn primary" style="width:100%">Selesaikan Transaksi</button></form>`,async()=>{const f=document.getElementById('rk-backend-pay'),fd=new FormData(f),method=fd.get('method'),paid=method==='cash'?money(fd.get('paid')):totals.total;if(method==='cash'&&paid<totals.total)return w.toast('Uang diterima kurang dari total');const btn=f.querySelector('button[type=submit],button:not([type])'),requestId=id();if(btn){btn.disabled=true;btn.textContent=navigator.onLine?'Menyimpan ke server…':'Menyimpan di perangkat…'}const saveOffline=async()=>{await w.RKOfflineQueue.enqueueSale({requestId,items:cart.map(x=>({...x})),discount:totals.discount,paid,method,subtotal:totals.subtotal,tax:totals.tax,total:totals.total,createdAt:new Date().toISOString(),businessId:state().businessId,branchId:state().branchId});cart.length=0;w.closeModal();w.render();w.toast('Transaksi tersimpan di perangkat. Belum masuk database pusat; sinkronisasi menunggu verifikasi backend.');};if(!navigator.onLine&&w.RKOfflineQueue){try{await saveOffline()}catch(queueError){if(btn){btn.disabled=false;btn.textContent='Selesaikan Transaksi'}w.toast('Gagal menyimpan antrean offline: '+queueError.message)}}else{try{const result=await createSale({items:cart,discount:totals.discount,paid,method,requestId});cart.length=0;w.closeModal();w.render();w.toast(`Transaksi ${result.sale_number||'berhasil'} tersimpan di server`);if(typeof w.transactionDetail==='function')w.transactionDetail(result.sale_number)}catch(e){if(btn){btn.disabled=false;btn.textContent='Selesaikan Transaksi'}w.toast(e.message||'Transaksi gagal disimpan ke server')}}});const method=d.querySelector('#rk-backend-pay [name=method]');method?.addEventListener('change',()=>{const cash=d.querySelector('#rk-backend-cash');cash.style.display=method.value==='cash'?'':'none'})};

// Shift and cash movements are server-authoritative; local state is only a UI cache.
const priorAdd=w.rkAdd;
w.rkAdd=async function(moduleId){
 if(!state().active)return priorAdd?.(moduleId);
 if(moduleId==='inventory'){
  const opts=local('rk_products',[]).map(p=>`<option value="${p.backendId||p.id}">${String(p.name).replace(/[&<>]/g,'')}</option>`).join('');
  w.openModal('Penyesuaian Stok',`<form id="rk-backend-stock"><div class="field"><label>Produk</label><select name="product" required>${opts}</select></div><div class="field"><label>Jenis mutasi</label><select name="kind"><option value="in">Stok masuk</option><option value="out">Stok keluar</option><option value="adjustment">Atur jumlah stok akhir</option></select></div><div class="field"><label>Jumlah</label><input name="qty" type="number" min="0.001" step="0.001" required></div><div class="field"><label>Catatan</label><input name="reason" required maxlength="500"></div><button class="btn primary" style="width:100%">Simpan ke Backend</button></form>`,async()=>{const fd=new FormData(d.getElementById('rk-backend-stock'));try{const result=await adjustStock(fd.get('product'),fd.get('kind'),fd.get('qty'),fd.get('reason'));await hydrateCatalog();const rows=local('rk_mod_mutations',[]);rows.unshift({id:id(),kind:fd.get('kind'),qty:Number(fd.get('qty')),note:fd.get('reason'),createdAt:new Date().toISOString(),after:result.quantity});w.RKStore.set('rk_mod_mutations',JSON.stringify(rows));w.closeModal();w.render();w.toast('Stok dan mutasi tersimpan di server')}catch(e){w.toast(e.message)}});return;
 }
 if(moduleId==='suppliers'){
  w.openModal('Tambah Supplier',`<form id="rk-backend-supplier"><div class="field"><label>Nama supplier</label><input name="name" required></div><div class="field"><label>Telepon</label><input name="phone" type="tel"></div><div class="field"><label>Email</label><input name="email" type="email"></div><div class="field"><label>Alamat</label><textarea name="address"></textarea></div><div class="field"><label>Catatan</label><textarea name="notes"></textarea></div><button class="btn primary" style="width:100%">Simpan Supplier</button></form>`,async()=>{const fd=new FormData(d.getElementById('rk-backend-supplier'));try{await saveSupplier(Object.fromEntries(fd.entries()));await hydrateOperational();w.closeModal();w.render();w.toast('Supplier tersimpan di database')}catch(e){w.toast(e.message)}});return;
 }
 if(moduleId==='expenses'){
  w.openModal('Tambah Pengeluaran',`<form id="rk-backend-expense"><div class="field"><label>Kategori</label><input name="category" placeholder="Operasional, listrik, transportasi"></div><div class="field"><label>Jumlah (Rp)</label><input name="amount" type="number" min="1" required></div><div class="field"><label>Tanggal</label><input name="date" type="date" value="${new Date().toISOString().slice(0,10)}" required></div><div class="field"><label>Metode pembayaran</label><select name="method"><option value="cash">Tunai</option><option value="transfer">Transfer Bank</option><option value="qris">QRIS</option></select></div><div class="field"><label>Catatan</label><textarea name="note" required></textarea></div><div class="field"><label>Bukti pengeluaran (opsional)</label><input name="evidence" type="file" accept="image/jpeg,image/png,image/webp,application/pdf"></div><button class="btn primary" style="width:100%">Simpan Pengeluaran</button></form>`,async()=>{const fd=new FormData(d.getElementById('rk-backend-expense'));try{const categoryName=String(fd.get('category')||'').trim();let categoryId=null;if(categoryName){const cats=await fetchExpenseCategories();const match=cats.find(x=>x.name.toLowerCase()===categoryName.toLowerCase());categoryId=match?.id||(await saveExpenseCategory(categoryName)).id;}const receiptPath=await uploadExpenseEvidence(fd.get('evidence')?.size?fd.get('evidence'):null);await recordExpense({amount:fd.get('amount'),categoryId,paymentMethod:fd.get('method'),date:fd.get('date'),description:fd.get('note'),receiptPath});await hydrateOperational();w.closeModal();w.render();w.toast('Pengeluaran tersimpan di database')}catch(e){w.toast(e.message)}});return;
 }
 if(moduleId==='purchases'){
  try{const suppliers=await fetchSuppliers(),products=local('rk_products',[]);if(!suppliers.length)throw Error('Tambahkan supplier terlebih dahulu.');if(!products.length)throw Error('Tambahkan produk terlebih dahulu.');
   w.openModal('Catat Pembelian',`<form id="rk-backend-purchase"><div class="field"><label>Supplier</label><select name="supplier" required>${suppliers.map(x=>`<option value="${x.id}">${String(x.name).replace(/[&<>]/g,'')}</option>`).join('')}</select></div><div class="field"><label>Produk</label><select name="product" required>${products.map(x=>`<option value="${x.backendId||x.id}">${String(x.name).replace(/[&<>]/g,'')}</option>`).join('')}</select></div><div class="grid two"><div class="field"><label>Jumlah</label><input name="qty" type="number" min="0.001" step="0.001" required></div><div class="field"><label>Harga modal / unit</label><input name="cost" type="number" min="0" required></div></div><div class="field"><label>Pembayaran awal</label><input name="paid" type="number" min="0" value="0"></div><div class="field"><label>Metode pembayaran</label><select name="method"><option value="cash">Tunai</option><option value="transfer">Transfer Bank</option><option value="qris">QRIS</option></select></div><div class="field"><label>Catatan</label><input name="note"></div><button class="btn primary" style="width:100%">Simpan Pembelian</button></form>`,async()=>{const fd=new FormData(d.getElementById('rk-backend-purchase'));try{await recordPurchase({supplierId:fd.get('supplier'),items:[{product_id:fd.get('product'),quantity:Number(fd.get('qty')),unit_cost:Number(fd.get('cost'))}],paid:Number(fd.get('paid')),paymentMethod:fd.get('method'),note:fd.get('note')});await Promise.all([hydrateCatalog(),hydrateOperational()]);w.closeModal();w.render();w.toast('Pembelian dan stok masuk tersimpan di server')}catch(e){w.toast(e.message)}});
  }catch(e){w.toast(e.message)}return;
 }
 if(moduleId==='leave'){
  w.openModal('Pengajuan Izin / Cuti',`<form id="rk-backend-leave"><div class="field"><label>Tanggal mulai</label><input name="start" type="date" required></div><div class="field"><label>Tanggal selesai</label><input name="end" type="date" required></div><div class="field"><label>Alasan</label><textarea name="reason" required></textarea></div><button class="btn primary" style="width:100%">Kirim Pengajuan</button></form>`,async()=>{const fd=new FormData(d.getElementById('rk-backend-leave'));try{await requestLeave(fd.get('start'),fd.get('end'),fd.get('reason'));await hydrateOperational();w.closeModal();w.render();w.toast('Pengajuan izin terkirim ke server')}catch(e){w.toast(e.message)}});return;
 }
 if(moduleId==='attendance'){
  const today=new Date().toISOString().slice(0,10);try{const rows=await fetchAttendance(today,today),open=rows.find(x=>x.user_id===state().userId&&!x.check_out_at);if(open){w.openModal('Check-out',`<form id="rk-backend-checkout"><div class="field"><label>Catatan pulang (opsional)</label><input name="note"></div><button class="btn primary" style="width:100%">Selesaikan Absensi</button></form>`,async()=>{const fd=new FormData(d.getElementById('rk-backend-checkout'));try{await checkOut(open.id,fd.get('note'));await hydrateOperational();w.closeModal();w.render();w.toast('Check-out tersimpan di server')}catch(e){w.toast(e.message)}})}else{w.openModal('Check-in',`<form id="rk-backend-checkin"><div class="field"><label>Selfie (opsional)</label><input name="photo" type="file" accept="image/*" capture="user"></div><div class="field"><label>Catatan</label><textarea name="note"></textarea></div><div class="field"><label>Lokasi GPS</label><button type="button" class="btn ghost" id="rk-backend-gps">Ambil Lokasi</button><small id="rk-backend-gps-status">Belum diambil</small></div><button class="btn primary" style="width:100%">Check-in</button></form>`,async()=>{const fd=new FormData(d.getElementById('rk-backend-checkin')),gps=local('rk_gps',null);try{await checkIn({note:fd.get('note'),photoFile:fd.get('photo')?.size?fd.get('photo'):null,latitude:gps?.latitude??null,longitude:gps?.longitude??null});await hydrateOperational();w.closeModal();w.render();w.toast('Check-in tersimpan di server')}catch(e){w.toast(e.message)}});d.getElementById('rk-backend-gps').onclick=()=>{const el=d.getElementById('rk-backend-gps-status');if(!navigator.geolocation){el.textContent='GPS tidak didukung';return}navigator.geolocation.getCurrentPosition(pos=>{w.RKStore.set('rk_gps',JSON.stringify({latitude:pos.coords.latitude,longitude:pos.coords.longitude,accuracy:pos.coords.accuracy}));el.textContent='Lokasi berhasil diambil'},err=>el.textContent=err.message,{enableHighAccuracy:true,timeout:12000})}}}catch(e){w.toast(e.message)}return;
 }
 if(!['shifts','cashflow'].includes(moduleId))return priorAdd?.(moduleId);
 if(moduleId==='shifts'){
  const activeShift=local('rk_active_shift',null);
  if(activeShift?.backendId||activeShift?.id&&/^[0-9a-f-]{36}$/i.test(activeShift.id)){
   const shiftId=activeShift.backendId||activeShift.id;
   w.openModal('Tutup Shift',`<form id="rk-backend-close-shift"><p>Shift kasir tersimpan di server.</p><div class="field"><label>Uang fisik saat ini (Rp)</label><input name="counted" type="number" min="0" required></div><div class="field"><label>Catatan penutupan</label><input name="note"></div><button class="btn primary" style="width:100%">Tutup Shift</button></form>`,async()=>{const fd=new FormData(d.getElementById('rk-backend-close-shift'));try{const result=await closeShift(shiftId,fd.get('counted'),fd.get('note'));const history=local('rk_mod_shift_history',[]);history.unshift({...activeShift,closedAt:new Date().toISOString(),counted:Number(fd.get('counted')),expected:Number(result.expected_cash),difference:Number(result.difference)});w.RKStore.set('rk_mod_shift_history',JSON.stringify(history));w.RKStore.remove('rk_active_shift');w.closeModal();w.render();w.toast(`Shift ditutup. Selisih kas: ${w.money(result.difference)}`)}catch(e){w.toast(e.message)}});return;
  }
  w.openModal('Buka Shift Kasir',`<form id="rk-backend-open-shift"><div class="field"><label>Modal awal (Rp)</label><input name="opening" type="number" min="0" required value="0"></div><div class="field"><label>Catatan pembukaan</label><input name="note"></div><button class="btn primary" style="width:100%">Buka Shift</button></form>`,async()=>{const fd=new FormData(d.getElementById('rk-backend-open-shift'));try{const row=await openShift(fd.get('opening'),fd.get('note'));const current={id:row.id,backendId:row.id,opening:Number(row.opening_cash),cashier:parse(w.RKStore.get('rk_access_session'),{}).name||'Kasir',startedAt:row.opened_at,sales:0,cashSales:0,cashIn:0,cashOut:0};w.RKStore.set('rk_active_shift',JSON.stringify(current));w.closeModal();w.render();w.toast('Shift berhasil dibuka dan tersimpan di server')}catch(e){w.toast(e.message)}});return;
 }
 const activeShift=local('rk_active_shift',null);if(!activeShift?.backendId&&!/^[0-9a-f-]{36}$/i.test(activeShift?.id||''))return w.toast('Buka shift kasir terlebih dahulu.');
 w.openModal('Kas Masuk / Keluar',`<form id="rk-backend-cash-movement"><div class="field"><label>Jenis</label><select name="kind"><option value="cash_in">Kas Masuk</option><option value="cash_out">Kas Keluar</option></select></div><div class="field"><label>Jumlah (Rp)</label><input name="amount" type="number" min="1" required></div><div class="field"><label>Alasan</label><input name="reason" required maxlength="300"></div><button class="btn primary" style="width:100%">Simpan Pergerakan Kas</button></form>`,async()=>{const fd=new FormData(d.getElementById('rk-backend-cash-movement'));try{await cashMovement(activeShift.backendId||activeShift.id,fd.get('kind'),fd.get('amount'),fd.get('reason'));const rows=local('rk_mod_cashflow',[]);rows.unshift({id:id(),kind:fd.get('kind')==='cash_in'?'Kas masuk':'Kas keluar',amount:Number(fd.get('amount')),note:fd.get('reason'),shiftId:activeShift.id,createdAt:new Date().toISOString()});w.RKStore.set('rk_mod_cashflow',JSON.stringify(rows));w.closeModal();w.render();w.toast('Kas tersimpan di server')}catch(e){w.toast(e.message)}});
};


function dateInput(d){return d.toISOString().slice(0,10)}
async function refreshDashboardUI(){try{const data=await dashboard(),s=data.summary||{},vals=d.querySelectorAll('.stats .statval');if(vals[0])vals[0].textContent=w.money(s.today_sales||0);if(vals[1])vals[1].textContent=(s.today_transactions||0)+' transaksi';if(vals[2])vals[2].textContent=(s.product_count||0)+' produk';if(vals[3])vals[3].textContent=(Number(s.low_stock_count)||0)+' stok menipis';const bars=d.querySelectorAll('.chart .barwrap .bar:first-child');const daily=data.daily_sales||[],max=Math.max(1,...daily.map(x=>Number(x.total)||0));bars.forEach((bar,i)=>{const row=daily[i];bar.style.height=row?Math.max(3,(Number(row.total)||0)/max*100)+'%':'3%';});}catch(e){console.warn('[Postly] Dashboard backend tidak tersedia:',e.message)}}
w.rkLoadBackendReport=async function(){const root=d.getElementById('rk-backend-report-data'),start=d.getElementById('rk-report-start')?.value,end=d.getElementById('rk-report-end')?.value;if(!root||!start||!end||end<start)return w.toast('Periksa rentang tanggal laporan.');root.textContent='Mengambil laporan dari server…';try{const exclusiveEnd=new Date(end+'T00:00:00');exclusiveEnd.setDate(exclusiveEnd.getDate()+1);const data=await financialReport(start,dateInput(exclusiveEnd)),s=data.summary||{},net=Number(s.gross_profit||0)-Number(s.expenses_total||0);root.innerHTML=`<div class="grid stats">${[['Penjualan Bersih',w.money(Number(s.sales_total||0)-Number(s.refund_total||0))],['Pengembalian',w.money(s.refund_total||0)],['Laba Kotor',w.money(s.gross_profit||0)],['Pengeluaran',w.money(s.expenses_total||0)],['Laba Bersih',w.money(net)]].map(x=>`<div class="card stat"><div class="stathead">${x[0]}</div><div class="statval">${x[1]}</div></div>`).join('')}</div><div class="card panel"><div class="panelhead"><h3>Rincian Harian</h3><button class="btn soft" onclick="window.print()">Cetak / PDF</button></div><div class="tablewrap"><table><thead><tr><th>TANGGAL</th><th>PENJUALAN</th><th>PENGELUARAN</th><th>LABA</th></tr></thead><tbody>${(data.daily_sales||[]).map(x=>`<tr><td>${x.date}</td><td>${w.money(x.sales||0)}</td><td>${w.money(x.expenses||0)}</td><td>${w.money(x.profit||0)}</td></tr>`).join('')}</tbody></table></div></div>`}catch(e){root.textContent=e.message||'Laporan gagal dimuat.'}};
const priorReports=w.rkReports;
w.rkReports=function(){const end=new Date(),start=new Date();start.setDate(start.getDate()-6);return `<div class="card panel" style="margin-bottom:16px"><div class="toolbar"><div class="field" style="margin:0"><label>Dari tanggal</label><input id="rk-report-start" type="date" value="${dateInput(start)}"></div><div class="field" style="margin:0"><label>Sampai tanggal</label><input id="rk-report-end" type="date" value="${dateInput(end)}"></div><button class="btn primary" onclick="rkLoadBackendReport()">Tampilkan Laporan</button></div></div><div id="rk-backend-report-data"><div class="empty"><b>Laporan backend</b><p>Pilih periode lalu tampilkan laporan.</p></div></div>`};
const priorRenderBackend=w.render;
w.render=function(){priorRenderBackend?.();if(state().active&&typeof current!=='undefined'&&current==='dashboard')refreshDashboardUI()};

w.RKBackend=Object.assign(w.RKBackend||{},{hydrateCatalog,syncProducts,syncCategories,fetchTransactions,createSale,dashboard,financialReport,openShift,closeShift,cashMovement,adjustStock,recordExpense,recordPurchase,updateSettings,fetchDashboardData,fetchSuppliers,saveSupplier,deleteSupplier,fetchPurchases,recordPurchasePayment,fetchExpenses,fetchExpenseCategories,saveExpenseCategory,deleteExpense,fetchEmployees,manageEmployee,fetchAttendance,checkIn,checkOut,fetchLeaveRequests,requestLeave,reviewLeave,returnSale,returnPurchase,fetchAudit,uploadExpenseEvidence,hydrateOperational,refreshDashboardUI,initialSync,flushDomain:()=>domainQueue});
let realtimeChannel=null;
function subscribeRealtime(){if(!state().active)return;const ctx=context(),c=client();if(realtimeChannel)c.removeChannel(realtimeChannel);realtimeChannel=c.channel('rk-domain-'+ctx.businessId+'-'+ctx.branchId).on('postgres_changes',{event:'*',schema:'public',table:'products',filter:'business_id=eq.'+ctx.businessId},()=>hydrateCatalog().catch(console.error)).on('postgres_changes',{event:'*',schema:'public',table:'product_categories',filter:'business_id=eq.'+ctx.businessId},()=>hydrateCatalog().catch(console.error)).on('postgres_changes',{event:'*',schema:'public',table:'product_inventory',filter:'business_id=eq.'+ctx.businessId},()=>hydrateCatalog().catch(console.error)).on('postgres_changes',{event:'*',schema:'public',table:'sales',filter:'business_id=eq.'+ctx.businessId},()=>fetchTransactions().catch(console.error)).subscribe();}
w.addEventListener('rk:backend-ready',()=>{domainReady=false;initialSync().then(subscribeRealtime)});
w.addEventListener('online',()=>{if(state().active){domainReady=false;initialSync()}});
w.addEventListener('rk:sync-error',e=>{const msg=e.detail?.message;if(msg&&d.visibilityState==='visible')console.warn('Sinkronisasi backend:',msg)});
if(state().active)initialSync().then(subscribeRealtime);
})(window,document);

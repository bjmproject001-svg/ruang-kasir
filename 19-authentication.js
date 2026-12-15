/* Postly v38 — production authentication shell; no local/demo account path. */
(function(w,d){
 'use strict';
 const $=s=>d.querySelector(s), esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const configured=()=>!!(w.RKBackend?.configured?.() || w.RKAuthProvider?.configured?.());
 function ensureRoot(){let root=$('#rk-auth-screen');if(!root){root=d.createElement('div');root.id='rk-auth-screen';d.body.appendChild(root)}return root}
 function authShell(html){ensureRoot().innerHTML=`<div class="rk32-card"><div class="rk32-landing"><div class="rk-auth-eyebrow">POSTLY · OPERASIONAL BISNIS</div><h1 style="font-size:27px;margin:10px 0">Kelola bisnis lebih mudah</h1>${html}</div></div>`;$('.app')?.classList.add('rk-auth-hidden')}
 function showAuth(tab='login',message=''){
  const tabs=`<div class="rk32-tabs"><button type="button" class="${tab==='login'?'active':''}" onclick="rk32ShowAuth('login')">Masuk</button><button type="button" class="${tab==='register'?'active':''}" onclick="rk32ShowAuth('register')">Buat akun</button></div>`;
  const unavailable=!configured();
  const login=`${tabs}<h2 style="margin:8px 0">Masuk ke Postly</h2><p class="muted" style="font-size:12px">Gunakan akun yang terdaftar pada workspace bisnis Anda.</p><form class="rk32-form" id="rk32-login-form"><div class="field"><label>Email</label><input name="email" type="email" placeholder="nama@email.com" autocomplete="username" required></div><div class="field"><label>Kata sandi</label><input name="password" type="password" autocomplete="current-password" required></div><button class="btn primary rk32-full" type="submit" ${unavailable?'disabled':''}>Masuk</button></form><button class="rk-google-btn rk32-full" type="button" onclick="rkGoogleSignIn()" ${unavailable?'disabled':''}>Lanjutkan dengan Google</button>`;
  const register=`${tabs}<h2 style="margin:8px 0">Buat akun Postly</h2><p class="muted" style="font-size:12px">Pendaftaran menggunakan Supabase Auth. Untuk bergabung ke toko, gunakan undangan Owner.</p><form class="rk32-form" id="rk32-register-form"><div class="field"><label>Nama lengkap</label><input name="name" placeholder="Nama lengkap" required></div><div class="field"><label>Email</label><input name="email" type="email" placeholder="nama@email.com" autocomplete="username" required></div><div class="field"><label>Kata sandi (minimal 8 karakter)</label><input name="password" type="password" minlength="8" autocomplete="new-password" required></div><div class="field"><label>Ulangi kata sandi</label><input name="confirm" type="password" minlength="8" required></div><button class="btn primary rk32-full" type="submit" ${unavailable?'disabled':''}>Daftar</button></form>`;
  const setup=unavailable?'<div class="rk32-note" role="alert">Backend belum siap. Lengkapi konfigurasi Supabase dan pastikan migrasi database sudah diterapkan sebelum login diaktifkan.</div>':'';
  authShell(`${tab==='register'?register:login}${setup}<p class="rk32-note" role="status" id="rk32-message">${esc(message)}</p><p class="rk32-note">Akun dan hak akses diverifikasi oleh server. Tidak tersedia mode masuk sebagai Owner/Admin/Kasir tanpa autentikasi.</p>`);
  d.querySelectorAll('#rk32-login-form,#rk32-register-form').forEach(form=>form.addEventListener('submit',e=>{if(!configured()){e.preventDefault();e.stopImmediatePropagation();status('Backend Supabase belum dikonfigurasi.');}},true));
 }
 function status(msg){const el=$('#rk32-message');if(el)el.textContent=msg;else w.toast?.(msg)}
 function enterWorkspace(){const s=(()=>{try{return JSON.parse(RKStore.get('rk_access_session')||'{}')}catch(_){return {}}})();if(!s.userId||s.mode!=='supabase'){showAuth('login','Sesi akun tidak valid. Silakan masuk kembali.');return}$('#rk-auth-screen')?.remove();$('.app')?.classList.remove('rk-auth-hidden');w.__rkCurrentPage='dashboard';w.rkApplyRole?.();w.buildNav?.();w.render?.()}
 async function signOut(){try{if(w.RKBackend?.logout)await w.RKBackend.logout();else await w.RKAuthProvider?.signOut?.()}catch(e){status(e.message||'Gagal keluar.')}}
 w.rk32ShowAuth=showAuth;w.rk32EnterWorkspace=enterWorkspace;w.rkSignOut=signOut;
 w.rkGoogleSignIn=async()=>{try{if(!configured())throw Error('Backend Supabase belum dikonfigurasi.');await w.RKBackend.google()}catch(e){status(e.message)}};
 if(configured()){$('.app')?.classList.add('rk-auth-hidden');} else showAuth('login');
 // 21-supabase-backend.js restores a valid session and opens the workspace when configured.
 w.RKFinalization={version:38,mode:'production-auth-shell',enterWorkspace,showAuth,signOut};
})(window,document);

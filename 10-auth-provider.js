/* Supabase Auth provider bridge. Fill rk-config.js only at deployment time. */
(function(w){
 'use strict';
 const cfg=w.RK_SUPABASE_CONFIG||{};
 let client=null;
 function ready(){
  if(!cfg.url||!cfg.anonKey||!w.supabase?.createClient)return false;
  if(!client)client=w.supabase.createClient(cfg.url,cfg.anonKey,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
  return true;
 }
 w.RKAuthProvider={
  configured:()=>ready(),
  async signInWithGoogle(){if(!ready())throw new Error('Konfigurasi Supabase belum diisi.');const {data,error}=await client.auth.signInWithOAuth({provider:'google',options:{redirectTo:location.origin+location.pathname}});if(error)throw error;return {redirected:true,data};},
  async getUser(){if(!ready())return null;const {data,error}=await client.auth.getUser();if(error)throw error;return data.user||null;},
  async signOut(){if(ready())await client.auth.signOut();},
  getClient(){return ready()?client:null;}
 };
})(window);

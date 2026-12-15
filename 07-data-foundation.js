/*
 * POSTLY — DATA FOUNDATION
 * One access point for persistence, authentication, tenant context and domain repositories.
 * Current adapter: browser Local Storage (demo mode). No remote database is connected.
 * Future adapter contract: get/set/remove/list + domain services. Supabase credentials belong
 * in a deployment environment, never hard-coded in this file.
 */
(function (w) {
  'use strict';

  const CONFIG = Object.freeze({
    adapter: 'local', // Change to 'supabase' only after configuring a real adapter.
    environment: 'demo',
    tenantMode: 'ready',
    schemaVersion: 1
  });

  const safeParse = (value, fallback = null) => {
    if (value == null) return fallback;
    try { return JSON.parse(value); } catch (_) { return fallback; }
  };

  class LocalStorageAdapter {
    get(key, fallback = null) { const value = w.localStorage.getItem(key); return value === null ? fallback : value; }
    set(key, value) { w.localStorage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value)); return value; }
    remove(key) { w.localStorage.removeItem(key); }
    list(prefix = '') {
      const out = {};
      for (let i = 0; i < w.localStorage.length; i++) {
        const key = w.localStorage.key(i);
        if (key && key.startsWith(prefix)) out[key] = this.get(key);
      }
      return out;
    }
  }

  // Contract scaffold only. Implement methods when a provider is selected and configured.
  class SupabaseAdapter {
    constructor(config = {}) { this.config = config; this.client = null; }
    connect() {
      if (!this.config.url || !this.config.anonKey) {
        throw new Error('Konfigurasi Supabase belum diisi.');
      }
      if (!w.supabase || typeof w.supabase.createClient !== 'function') {
        throw new Error('Supabase SDK belum dimuat.');
      }
      this.client = w.supabase.createClient(this.config.url, this.config.anonKey);
      return this.client;
    }
    get() { throw new Error('Repository Supabase belum diaktifkan.'); }
    set() { throw new Error('Repository Supabase belum diaktifkan.'); }
    remove() { throw new Error('Repository Supabase belum diaktifkan.'); }
    list() { throw new Error('Repository Supabase belum diaktifkan.'); }
  }

  const adapters = { local: new LocalStorageAdapter() };
  let activeAdapter = adapters[CONFIG.adapter];

  const Store = {
    config: CONFIG,
    get(key, fallback = null) { return activeAdapter.get(key, fallback); },
    set(key, value) { return activeAdapter.set(key, value); },
    remove(key) { return activeAdapter.remove(key); },
    list(prefix = '') { return activeAdapter.list(prefix); },
    use(adapter) {
      if (!adapter || !['get', 'set', 'remove', 'list'].every(k => typeof adapter[k] === 'function')) {
        throw new TypeError('Adapter wajib menyediakan get, set, remove, dan list.');
      }
      activeAdapter = adapter;
      return true;
    },
    createSupabaseAdapter(config) { return new SupabaseAdapter(config); }
  };

  const Tenant = {
    current() { return safeParse(Store.get('rk_tenant_context'), { id: 'demo-store', name: 'Usaha Saya' }); },
    set(context) {
      if (!context || !context.id) throw new Error('Tenant harus memiliki ID.');
      return Store.set('rk_tenant_context', { id: String(context.id), name: context.name || 'Toko' });
    },
    // Every future remote query must include this tenant ID in its authorization scope.
    scope() { return { tenantId: this.current().id }; }
  };

  const Auth = {
    current() { return safeParse(Store.get('rk_auth_session'), null); },
    setSession(session) { return Store.set('rk_auth_session', session); },
    clearSession() { Store.remove('rk_auth_session'); },
    isAuthenticated() { return Boolean(this.current()); }
  };

  const Repository = (collection) => ({
    all() { return safeParse(Store.get(collection), []); },
    byId(id) { return this.all().find(row => String(row.id) === String(id)) || null; },
    insert(row) {
      const rows = this.all();
      const value = { ...row, id: row.id || `${collection}-${Date.now()}` };
      rows.unshift(value); Store.set(collection, rows); return value;
    },
    update(id, changes) {
      const rows = this.all(); const index = rows.findIndex(row => String(row.id) === String(id));
      if (index < 0) return null;
      rows[index] = { ...rows[index], ...changes, id: rows[index].id };
      Store.set(collection, rows); return rows[index];
    },
    remove(id) {
      const rows = this.all(); const next = rows.filter(row => String(row.id) !== String(id));
      Store.set(collection, next); return next.length !== rows.length;
    }
  });

  const Services = Object.freeze({
    products: Repository('rk_products'),
    transactions: Repository('rk_transactions'),
    categories: Repository('rk_categories'),
    suppliers: Repository('rk_mod_suppliers'),
    purchases: Repository('rk_mod_purchases'),
    employees: Repository('rk_mod_employees'),
    attendance: Repository('rk_mod_attendance'),
    expenses: Repository('rk_mod_expenses'),
    audit: Repository('rk_mod_audit')
  });

  w.RKStore = Store;
  w.RKTenant = Tenant;
  w.RKAuth = Auth;
  w.RKServices = Services;
  w.RKDataFoundationReady = true;
  console.info('Postly Data Foundation aktif · adapter:', CONFIG.adapter);
})(window);

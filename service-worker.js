const CACHE_NAME = 'postly-shell-v42';
const APP_SHELL = [
  "./",
  "./index.html",
  "./manifest.json",
  "./assets/css/01-tokens-and-base.css",
  "./assets/css/02-navigation-and-layout.css",
  "./assets/css/03-controls.css",
  "./assets/css/04-cards-and-dashboard.css",
  "./assets/css/05-module-pages.css",
  "./assets/css/06-responsive-and-overrides.css",
  "./assets/css/07-refinement.css",
  "./assets/css/08-refinement.css",
  "./assets/css/09-refinement.css",
  "./assets/css/10-refinement.css",
  "./assets/css/11-refinement.css",
  "./assets/css/12-refinement.css",
  "./assets/css/13-refinement.css",
  "./assets/css/14-icon-and-ui-fix.css",
  "./assets/css/15-catalog-enhancements.css",
  "./assets/css/16-procurement-workflow.css",
  "./assets/css/17-access-and-shifts.css",
  "./assets/css/18-role-guard.css",
  "./assets/css/19-sales-returns.css",
  "./assets/css/20-finance-workflows.css",
  "./assets/css/21-attendance-workflows.css",
  "./assets/css/22-attendance-reports.css",
  "./assets/css/23-store-and-receipt-settings.css",
  "./assets/css/24-employee-profiles.css",
  "./assets/css/25-platform-completion.css",
  "./assets/css/26-authentication.css",
  "./assets/css/27-online-checkout.css",
  "./assets/css/28-offline-sync.css",
  "./assets/css/postly-v42.bundle.css",
  "./assets/icons/apple-touch-icon.png",
  "./assets/icons/icon-192.png",
  "./assets/icons/icon-512-maskable.png",
  "./assets/icons/icon-512.png",
  "./assets/js/01-app-core.js",
  "./assets/js/02-header-and-navigation.js",
  "./assets/js/03-dashboard-view.js",
  "./assets/js/04-module-enhancements.js",
  "./assets/js/05-final-polish.js",
  "./assets/js/06-catalog-enhancements.js",
  "./assets/js/07-data-foundation.js",
  "./assets/js/08-procurement-workflow.js",
  "./assets/js/09-access-and-shifts.js",
  "./assets/js/10-auth-provider.js",
  "./assets/js/11-role-guard.js",
  "./assets/js/12-sales-returns.js",
  "./assets/js/13-finance-workflows.js",
  "./assets/js/14-attendance-workflows.js",
  "./assets/js/15-attendance-reports.js",
  "./assets/js/16-store-and-receipt-settings.js",
  "./assets/js/17-employee-profiles.js",
  "./assets/js/18-platform-completion.js",
  "./assets/js/19-authentication.js",
  "./assets/js/20-online-checkout.js",
  "./assets/js/21-supabase-backend.js",
  "./assets/js/22-offline-sync.js",
  "./assets/js/rk-config.example.js",
  "./assets/js/rk-config.js"
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((key) => key.startsWith('postly-shell-') && key !== CACHE_NAME).map((key) => caches.delete(key)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  event.respondWith(caches.match(request).then((cached) => {
    if (cached) return cached;
    return fetch(request).then((response) => {
      if (response && response.ok && ['script','style','image','font'].includes(request.destination)) {
        const copy = response.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
      }
      return response;
    }).catch(() => {
      if (request.mode === 'navigate') return caches.match('./index.html');
      throw new Error('Resource tidak tersedia saat offline.');
    });
  }));
});

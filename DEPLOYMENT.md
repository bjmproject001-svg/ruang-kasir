# Ruang Kasir deployment

## Connected services

- Git repository: bjmproject001-svg/ruang-kasir
- Production branch: main
- Hosting: Cloudflare Pages project `ruang-kasir`
- Production URL: https://ruang-kasir.pages.dev
- Supabase project: `ruang-kasir` (ref: `ybqkunrdcgoafknfimtr`)
- Supabase region: ap-northeast-1

## Deployment

Cloudflare Pages is connected to the GitHub repository. Commits pushed to `main` trigger production deployments. Preview deployments are enabled for other branches.

The repository's current `index.html` already contains the Supabase project URL and a browser-safe publishable key. Never place a Supabase service-role/secret key in browser code or Git.

## Database

The linked Supabase project already contains the Ruang Kasir operational schema and migration history, including product catalog, inventory, POS sales, employees/attendance, and online storefront/order workflows.

Do not apply the prototype ZIP's `001_online_checkout_schema.sql` to this project: it defines a different `rk_*` schema and is not the migration history used by the connected application.

## Verification checklist

- Confirm the first Cloudflare Pages deployment succeeds.
- Test the deployed URL on desktop and Android.
- Test Google OAuth redirect URLs against the Pages domain in Supabase Auth.
- Test public storefront at `/store/<business-slug>`.
- Test checkout, order status, stock reservation/restore, and authenticated staff dashboard.
- Review Supabase security advisories before production payments.

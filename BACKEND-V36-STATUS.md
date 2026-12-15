# Postly v36 — Backend verification update

## v36.1 — hardening pass
- Fixed first-login migration of locally cached workspace records: the tenant-scoped writer is now enabled before queued records are uploaded.
- Added expense evidence upload to the private `postly-documents` bucket with MIME and 10 MB validation; database stores only the private object path.
- Confirmed private document bucket upload/read policies and attendance/product bucket policies exist.

## Verified against the connected Supabase project
- Supabase project responds as `ACTIVE_HEALTHY` (Postgres 17.12).
- Runtime RPC signatures checked against PostgreSQL: `pos_create_sale`, `pos_adjust_stock`, `pos_dashboard`, `pos_financial_report`, shift RPCs, purchase/expense RPCs, employee management, online ordering, and sales/purchase return RPCs.
- Verified normalized table columns for catalog, stock, sales, shifts, suppliers, purchases, expenses, attendance, leave, online orders, returns, and store settings.
- Fixed transaction hydration to include server-calculated `tax_rate` and `tax_amount` instead of displaying tax as zero.
- Fixed dashboard low-stock count display so it is rendered as a count, not currency.
- Verified all JavaScript files parse with `node --check`, JSON manifests parse, and the ZIP archive passes integrity checks.

## What is connected
- Authentication and membership gate; tenant and branch context.
- Catalog, product categories, product photos, branch inventory, stock movement ledger.
- POS checkout through the database transaction RPC and server-side stock validation.
- Transaction history, cashier shifts and cash movement.
- Store settings, dashboard and financial report RPCs.
- Online storefront and customer order creation/status updates.
- Backend repository methods for suppliers, purchases, expenses, employee management, attendance, leave and returns.

## Remaining acceptance tests / integrations
- A real authenticated browser test for Owner, Admin and Cashier is still required; this environment has no user credentials/session and the current business has no products or sales to exercise checkout.
- Several secondary modules have backend repository methods but their complete screen actions are not all connected yet (notably returns, employee profile detail, and some HR workflows).
- QRIS and bank transfer are stored as payment methods only; no payment gateway/webhook is configured.
- Delivery fee in online order SQL is currently a fixed server-side amount; courier/rate integration is not configured.
- Thermal receipt printing still depends on browser/OS printer support; no direct printer SDK integration is configured.
- This build has not been deployed to Cloudflare or pushed to GitHub.

## Preview
Run a static server from this folder: `python -m http.server 8000`, then open `http://localhost:8000`. For a public storefront preview, use `index.html?shop=1&store=<business-slug>` after that store has active products and inventory.

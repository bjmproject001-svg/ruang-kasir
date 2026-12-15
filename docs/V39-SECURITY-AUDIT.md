# Postly v39 — Backend Security & Data Integrity Audit

## Scope
Static review of the supplied v38 archive only. No live Supabase project was accessed and no migration was executed against production.

## Verified from source
- The frontend uses a Supabase publishable/anon key. This key is expected to be visible in a browser; security must come from RLS and restricted RPCs. No service-role key was found in `assets/js/rk-config.js`.
- The backend adapter uses `businesses` / `business_members` / `branches`. Migration `001` also defines a separate `rk_tenants` model; their relationship is not established by the supplied migrations.
- Migration `002` creates invitation and public storefront RPCs and grants anonymous execution to the public online-order RPC.
- Migration `003` revokes direct table access to `business_invitations`.
- `rk_workspace_records` is used by the browser adapter, but its base table definition and complete RLS policies are absent from this archive. Tenant isolation therefore cannot be certified from this ZIP alone.
- The adapter directly accesses normalized tables and storage buckets whose complete RLS/storage policies are not included in the supplied migration set.

## v39 changes
- Added `supabase/migrations/004_security_privilege_hardening.sql`.
- Fixed `rk_is_tenant_member` to use an empty `search_path` and explicitly restrict execution to authenticated users.
- Made intended execution grants explicit for invitation, storefront, and public-order RPCs, avoiding implicit `PUBLIC` execution.
- Bumped the Service Worker cache to `postly-shell-v39`.

## Important limitation / not certified
This does not certify security of the main `businesses` data model. Earlier schema and policies for `businesses`, `business_members`, `rk_workspace_records`, `products`, `sales`, employee/attendance tables, storage buckets, and the body of `pos_create_online_order` are not fully present here. Cross-business isolation must be tested before production.

## Required checks in Supabase
1. Confirm the deployed signature of `pos_create_online_order` matches the exact signature in migration 004.
2. Run Supabase Security Advisor and resolve exposed tables, permissive RLS policies, and SECURITY DEFINER warnings.
3. Test two separate businesses with Owner, Admin, and Cashier accounts. Verify no account can read, update, or delete another business's rows through REST, RPC, or Storage.
4. Verify cashiers cannot invite users, change roles/permissions, change store settings, or access owner-only financial data unless explicitly allowed.
5. Inspect every SECURITY DEFINER function: fixed `search_path`, fully qualified object names, authorization checks inside the function, and explicit EXECUTE grants.
6. Verify Storage policies for `postly-products`, `postly-documents`, and `postly-attendance` enforce business and user boundaries.
7. Enable leaked-password protection and configure suitable MFA/session policies.
8. Confirm backups and a tested restore procedure before applying migrations.

## Apply procedure
Apply migration 004 only after confirming deployed function signatures and reviewing the SQL. It changes function execution privileges. Test in staging and keep a database backup before production use.

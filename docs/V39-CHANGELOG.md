# Postly v39 — Backend Security & Data Integrity

## Changes
- Added migration `004_security_privilege_hardening.sql` to tighten EXECUTE grants on security-sensitive RPCs and pin the tenant helper search path.
- Updated Service Worker cache to `postly-shell-v39`.
- Added `V39-SECURITY-AUDIT.md` with verified findings, unknowns, and required live Supabase tests.

## Not done in this release
- No live Supabase migration was executed.
- RLS on the core `businesses` model is not certified because its original schema/policies are not included in this archive.
- Offline transaction queue, idempotent POS checkout, account deletion, Android packaging, and hardware bridges remain future work.

## Important
Do not deploy migration 004 until the exact deployed RPC signatures are confirmed and the migration is tested in staging.

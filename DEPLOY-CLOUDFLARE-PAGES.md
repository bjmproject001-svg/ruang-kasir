# Postly — Cloudflare Pages deployment

This is a static PWA build. Deploy the CONTENTS of this folder as the Pages asset directory.
The entry point is `index.html`; do not upload the enclosing ZIP as a nested folder.

## Configuration
The browser client uses the Supabase publishable/anon key in `assets/js/rk-config.js`.
This key is intended for browser use; never put a Supabase `service_role` key in frontend files.
The Supabase project URL and public key are already configured in this build.

## Cloudflare Pages
Create a Pages project named `postly`, choose Direct Upload, and upload/extract this folder's contents.
No build command is required. Set the build output directory to `/` only if using a Git-connected setup with this folder as the repository root.
After deployment, open the `*.pages.dev` URL, verify login and storefront, then test an authenticated checkout with a test product.

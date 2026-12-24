# Shared Apps repository

This is the PUBLIC repository `AbirAz204/Apps`. Every committed file is public, including files not deployed by Pages. Never commit personal records, credentials, recovery keys, household sync documents or encrypted user vaults here.

## Ownership

- Osh agent: `osh/`
- MMP agent: `mmp/` (not `mpp/`)
- HomeStock agent: `homestock/`
- Italy-Trip agent: `italy-trip/`

Each app agent owns its folder and its app-specific source/deployment work. No additional app agent is required. The person performing the shared setup maintains this contract and the common workflow. Changes to root files, `apps.json`, `tools/`, shared tests, or `.github/` require explicit user authorization. Never edit another app folder.

## Source and data

The target organization is ONE shared public `Apps` repository for the sites and published browser assets, and ONE private repository per app named `<appname>-priv` for its private source and data. Do not create an additional repository or move private content into this public repository without the user's explicit authorization. Existing private data repositories must be preserved until a specific data consolidation is designed and explicitly authorized; the target organization alone does not authorize moving user data or deleting repositories. Each app agent owns its source and data migration, including updating and verifying references when a repository is renamed. Public development files may live in that app's `.dev/` folder only after review for public release; that folder is public on GitHub but excluded from Pages.

Hosting migration does NOT authorize moving, re-encrypting, deleting or consolidating live user data. In particular, preserve HomeStock's separate household paths, photographs, sync revisions/tombstones and notification workflows unless a specific change is designed and authorized. Base64 is not encryption. Do not describe currently unencrypted data as application-encrypted.

## Publication

Read `PUBLISHING.md` before adapting an app publisher. Use an isolated checkout of this public repo for each app publisher; do not concurrently mutate a shared checkout. Prepare an explicit browser-asset allowlist. `tools/publish-app.mjs` only updates the assigned app folder and preserves its `.dev/` support files. It neither commits nor pushes.

Inspect the diff; commit ONLY your assigned app folder; rebase your committed app change onto current `origin/main`; then push. Never force push, overwrite a remote branch, copy a private repository wholesale, or use `git add --all` on a private source checkout.

The SINGLE shared workflow `.github/workflows/pages.yml` builds and deploys the combined site. Do not add another Pages workflow, change Pages settings, or deploy a standalone app artifact to this repository's Pages site. Do not modify shared infrastructure as part of an app release.

## Migration safety

Use `/Apps/<slug>/` for routing, asset URLs, manifest, canonical URLs, update checks and service-worker scope. Each app owns only its service worker scope and cache-name prefix; never unregister another app's worker or delete other apps' caches/storage. The root portal has no service worker.

Keep existing IndexedDB/localStorage names and user data intact unless an explicitly tested migration requires changes. Same-origin storage is not a per-app security boundary; path changes alone do not prove installed-PWA or service-worker compatibility.

Use isolated dummy data for tests; never add, remove or rewrite real user records for verification. Preserve unrelated/unpublished local work. Check the app under the actual `/Apps/<slug>/` path, both phone and desktop, offline/update flows where supported, and the deployed `.app-release.json` version. Do not claim offline support where none exists.

Do not migrate an app, change its live hosting or redirect its old URL just because infrastructure exists. The user must authorize that app's publication/cutover. Keep old sites, repos and backups until verified and explicitly approved for retirement.

## Legacy URLs

The four old hosting repositories and their redirects have been retired at the user's request. The `/Apps/<slug>/` URLs are canonical; see `LEGACY-REDIRECTS.md`. Do not recreate the old sites or redirects without explicit authorization. Preserve app source, backups, and private data; moving user data requires separate explicit authorization.

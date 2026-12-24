# Publishing one app

Public repo: `https://github.com/AbirAz204/Apps`
Shared site: `https://abiraz204.github.io/Apps/`

Reserved paths: `osh/`, `mmp/`, `homestock/`, `italy-trip/`. MMP uses **mmp**, not mpp.

All four apps are published under the shared site. Each app agent owns its release and publishes only its assigned folder. Legacy hosting and redirects have been retired; see `LEGACY-REDIRECTS.md`.

## 1. Prepare assets in the app's development checkout

Build and test your app at `/Apps/<slug>/`. Keep its data, browser storage, profiles and sync behavior unchanged during hosting work. Render `version.txt` or other previously Jekyll-generated files into their FINAL content yourself: the shared site uses `.nojekyll` and performs no Liquid/Jekyll transformation.

Create a JSON allowlist containing only the files required by browsers, with forward-slash paths relative to a dedicated build output directory. Example:

```json
["index.html", "app.js", "styles.css", "manifest.webmanifest", "sw.js", "version.json", "icons/icon-192.png"]
```

This is an example, not a universal file list. An app may publish JSON research snapshots or a public catalog only after its agent reviews that content as safe to publish. Exclude user records, vaults, household data, credentials, private documents, archives, tests, tooling and source maps. Ordinary browser JavaScript is publicly readable even when development source/history stays private.

The target is one private repository named `<appname>-priv` per app for its source and data. Do not create an additional repository without the user's explicit authorization. Public development files may be maintained under the app's `.dev/` folder only after review for public release; they are preserved by the publisher and excluded from Pages, but remain public on GitHub. Do not publish private content here. Existing data repositories are not to be consolidated or deleted without a specifically authorized migration.

## 2. Use your own public-repository checkout

Use a separate ignored `.apps-publish/` checkout within each app's development workspace, or another isolated checkout. Do not share one mutable checkout between app agents.

```sh
git clone https://github.com/AbirAz204/Apps.git .apps-publish
cd .apps-publish
git pull --ff-only origin main
node tools/publish-app.mjs --app mmp --assets-dir /absolute/path/to/build --allowlist /absolute/path/to/public-assets.json --version 1.28.3
```

Optionally add `--source-commit` with the full 40-character source commit SHA. If the source contains unpublished work, preserve it and publish only the authorized changes; do not mislabel an uncommitted build as a clean source release.

The helper validates all listed assets before replacing your app's previous published files. It rejects path traversal, escaping symlinks, common private files, source maps, archives and recognizable credential strings. It writes `<slug>/.app-release.json` with the version and SHA-256 asset checksums. These checks supplement the agent's content review; they cannot establish that arbitrary JSON contains no personal data.

## 3. Review, commit and publish only your app folder

```sh
git status --short
git diff --stat -- mmp/
npm run check
npm test
npm run build
git add -- mmp/
git commit -m 'Publish MMP 1.28.3'
git pull --rebase origin main
git push origin main
```

Use your own slug/version. Your commit must contain no changes outside that app folder. If another agent pushed first, rebase your committed change and retry a normal push. Resolve a conflict only within your own app folder; ask before touching shared files. Never force push.

## 4. Shared deployment and verification

The Pages artifact explicitly includes hidden files because `.app-release.json` and `.nojekyll` are intentional public outputs. Only the validated `.site/` tree is uploaded; private checkouts and `.dev/` directories are never upload inputs.

One serialized Pages workflow checks out CURRENT main, validates every released app and publishes the complete combined `.site/` directory. App agents do not deploy separate app-only artifacts. An app without a release remains labelled unpublished on the portal.

Wait for that workflow to succeed. Check the live `<slug>/.app-release.json`, app UI version, paths, navigation, update behavior and app-specific smoke tests. Test under the real Pages prefix, not only at localhost root. Preserve user data and backups.

Shared workflow, registry and tools are maintained centrally. If an app needs a new shared capability, propose it rather than modifying shared configuration during an app release.

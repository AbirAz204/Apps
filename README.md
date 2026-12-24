# Apps

Shared public hosting for Osh, MMP, HomeStock and Italy-Trip.

- [Publishing contract](PUBLISHING.md)
- [Agent ownership and safety rules](AGENTS.md)
- [Public site](https://abiraz204.github.io/Apps/)

Each app agent owns its folder: `osh/`, `mmp/`, `homestock/`, or `italy-trip/`. All four apps are live under these paths. One shared GitHub Pages workflow deploys their combined assets. The old hosting repositories and their redirects have been retired; see [legacy URLs](LEGACY-REDIRECTS.md).

The target is one private repository per app for its source and data. Do not create extra repositories without explicit user authorization. Never put private source, user sync data or credentials in this public repo. Existing data repositories require a separately authorized migration before consolidation.

No dependencies or framework: `npm run check`, `npm test`, then `npm run build`. Output is `.site/`. Optional public app-specific development files in `<slug>/.dev/` are excluded from Pages.
